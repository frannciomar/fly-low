// First-person cockpit: assembles fairing, controls, hands, instruments, mirrors and headlight.
import * as THREE from 'three';
import { GAME_NAME } from '../config.js';
import { V, lerp, clamp, smooth, mat4, grid, sweep, Batch, bakeAO } from './geo.js';
import { createMaterials } from './materials.js';
import { TFT_W, TFT_H, FORK_X, buildFairing, buildGlassEdge, glassGeometry, glassMaterial, glassPoint, buildNacelle, buildTank, buildYoke, BLACK } from './chassis.js';
import { LEVER_AT, leverGeometry, buildControls, buildGrip, buildHand, buildReachFingers } from './controls.js';
import { createMirrors } from './mirrors.js';
import { createDash } from './dash.js';

// Layout keys: portrait phone (0) -> 16:9 desktop (1). Camera space, metres.
const LAYOUT = {
  pitch: [0, 0.07], bodyX: [0.74, 1.12],
  dash: [[0, -0.208, -0.605], [0, -0.223, -0.62]], dashScale: [0.95, 1.04],
  yoke: [[0, -0.318, -0.488], [0, -0.318, -0.50]], yokeScale: [0.86, 1.04],
  hand: [[0.152, -0.302, -0.45], [0.325, -0.275, -0.47]], handScale: [0.78, 1.0],
  handRot: [[0.1, 0.42, 0.12], [0.06, 0.30, 0.10]], // tilt, sweep, droop
  mirror: [[0.186, -0.056, -0.65], [0.385, -0.075, -0.68]], mirrorScale: [0.95, 1.3],
};
const mix = (k, p) => (Array.isArray(LAYOUT[k][0]) ? LAYOUT[k][0].map((a, i) => lerp(a, LAYOUT[k][1][i], p)) : lerp(LAYOUT[k][0], LAYOUT[k][1], p));

function decalTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const g = c.getContext('2d'); g.clearRect(0, 0, 512, 96);
  g.font = 'italic 900 88px -apple-system, "Helvetica Neue", Roboto, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  g.fillText(GAME_NAME, 256, 52, 490);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function create(ctx) {
  const { events, camera, scene, rig } = ctx;
  const mats = createMaterials();
  mats.edge = new THREE.MeshStandardMaterial({ color: 0xcfe4f2, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.5, depthWrite: false, envMapIntensity: 1.6 });
  const glassMat = glassMaterial(), gu = glassMat.userData.u;
  const decalMat = new THREE.MeshStandardMaterial({ map: decalTexture(), color: 0xf2f2ee, transparent: true, roughness: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide });
  const bannerMat = new THREE.MeshBasicMaterial({ map: decalMat.map, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide });
  const dash = createDash(ctx);
  const tftMat = new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.32, metalness: 0, emissive: 0xffffff, emissiveMap: dash.texture, emissiveIntensity: 1, toneMapped: false, envMapIntensity: 0.25 });

  const root = new THREE.Group(); root.name = 'cockpit'; camera.add(root);
  const mirrors = createMirrors(ctx, mats);
  const glow = new THREE.PointLight(0xbfdcff, 0, 0.9, 2);

  // ---- headlight: always in the light list (intensity 0 when off) so toggling never recompiles shaders ----
  const head = new THREE.SpotLight(0xfff0d8, 0, 190, 0.5, 0.85, 1.15);
  head.position.set(0, -0.35, -1.1); head.target.position.set(0, -2.0, -34);
  rig.add(head, head.target);

  let parts = null, builtP = -1, wantP = 0, settle = 0;

  function build(p) {
    if (parts) { root.traverse((o) => { if (o.isMesh && !mirrors.heads.includes(o.parent)) o.geometry.dispose(); }); }
    root.clear();
    const chassis = new THREE.Group(), steer = new THREE.Group(), bodyX = mix('bodyX', p);
    root.add(chassis, steer);

    // chassis (fixed to the fairing)
    const S = new THREE.Matrix4().makeScale(bodyX, 1, 1);
    const cb = new Batch(S);
    buildFairing(cb); buildGlassEdge(cb);
    const decals = [], addDecal = (g, m, mat = decalMat) => {
      const u = g.attributes.uv; let a = 0, b = 0;
      for (let i = 0; i < u.count; i++) { a = Math.max(a, u.getX(i)); b = Math.max(b, u.getY(i)); }
      for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / a, u.getY(i) / b);
      if (m) g.applyMatrix4(m);
      const d = new THREE.Mesh(g, mat); d.renderOrder = 3; decals.push(d); chassis.add(d);
    };
    cb.root = null;
    buildTank(cb, (g) => addDecal(g));
    const dp = mix('dash', p), dm = mat4({ p: dp, r: [-0.33, 0, 0], s: mix('dashScale', p) });
    cb.root = dm; buildNacelle(cb); cb.root = null;

    const mp = mix('mirror', p), ms = mix('mirrorScale', p);
    mirrors.heads.forEach((h) => {
      const sd = h.userData.sd;
      h.position.set(sd * mp[0], mp[1], mp[2]); h.rotation.set(0.05, -sd * Math.atan(mp[0] / -mp[2]) * 0.8, -sd * 0.05); h.scale.setScalar(ms);
      chassis.add(h);
      cb.add('satin', mirrors.stalk(sd, h.position, V(sd * 0.262 * bodyX, -0.33, -0.66), ms), null, BLACK);
    });
    const chassisMeshes = cb.build(chassis, mats);
    chassisMeshes.forEach((m) => { if (m.name === 'edge') { m.renderOrder = 6; m.castShadow = false; } });

    const tft = new THREE.Mesh(new THREE.PlaneGeometry(TFT_W, TFT_H), tftMat);
    tft.name = 'tft'; tft.applyMatrix4(dm.clone().multiply(mat4({ p: [0, 0, 0.0005] }))); chassis.add(tft);
    const gg = glassGeometry(); gg.applyMatrix4(S);
    const glass = new THREE.Mesh(gg, glassMat); glass.name = 'glass'; glass.renderOrder = 5; chassis.add(glass);
    // name along the top of the screen
    addDecal(grid((u, v, o) => { glassPoint(lerp(-0.17, 0.17, u) / Math.max(1, bodyX), lerp(0.86, 0.975, v), o); o.z += 0.002; }, 24, 6), S, bannerMat);
    decals[decals.length - 1].renderOrder = 7;

    // steering assembly: yoke, bars, controls, hands. Pivot on the steering axis.
    const yp = mix('yoke', p), ys = mix('yokeScale', p), YR = -1.12;
    steer.position.set(...yp);
    const off = mat4({ p: yp.map((x) => -x) });
    const yokeM = mat4({ r: [YR, 0, 0], s: ys });
    const hp = mix('hand', p), hr = mix('handRot', p), hs = mix('handScale', p);
    const HR = off.clone().multiply(mat4({ p: hp, r: [hr[0], -hr[1], -hr[2]], s: hs }));
    const mir = new THREE.Matrix4().makeScale(-1, 1, 1);
    const HL = mir.clone().multiply(HR);
    const sb = new Batch(yokeM); buildYoke(sb);
    sb.root = HR; buildControls(sb, true);
    sb.root = HL; buildControls(sb, false); buildGrip(sb); buildHand(sb);
    sb.root = null;
    for (const sd of [-1, 1]) {
      const H = sd > 0 ? HR : HL, h = (x, y, z) => V(x, y, z).applyMatrix4(H);
      const w = (x, y, z) => V(x - yp[0], y - yp[1], z - yp[2]);
      const fork = V(sd * FORK_X, 0, -0.036).applyMatrix4(yokeM);
      sb.add('metal', sweep([fork, h(-0.13, 0, 0)], { r: 0.0115 * hs, side: V(0, 1, 0), seg: 2, rad: 18 }), null, 0x26282c);
      const X = sd * 0.05, side = V(0, 1, 0.2);
      const hose = (pts, r, c, key = 'satin') => sb.add(key, sweep(pts, { r, side, seg: 22, rad: 7 }), null, c);
      hose([h(-0.139, 0.001, -0.038), h(-0.150, -0.003, -0.044), w(X * 1.5, yp[1] - 0.045, yp[2] - 0.085), w(X * 0.4, yp[1] - 0.09, yp[2] - 0.12)], 0.0037 * hs, 0x0d0e10);
      hose([h(-0.0905, -0.02, 0.004), h(-0.108, -0.029, -0.002), w(X * 1.6, yp[1] - 0.05, yp[2] - 0.05), w(X, yp[1] - 0.09, yp[2] - 0.10)], 0.0044 * hs, 0x131417, 'rubber');
      if (sd > 0) hose([h(-0.119, 0.008, -0.064), h(-0.128, -0.006, -0.072), h(-0.124, -0.012, -0.056), h(-0.118, -0.004, -0.046)], 0.0034 * hs, 0x17181a);
    }
    const steerMeshes = sb.build(steer, mats);

    // right hand + grip roll with the throttle
    const twistBase = new THREE.Group(), twist = new THREE.Group();
    HR.decompose(twistBase.position, twistBase.quaternion, twistBase.scale); twistBase.add(twist); steer.add(twistBase);
    const tb = new Batch(); buildGrip(tb); buildHand(tb);
    const twistMeshes = tb.build(twist, mats);
    const fR = buildReachFingers(null, twist, mats), fL = buildReachFingers(HL, steer, mats);

    const levers = [-1, 1].map((sd) => {
      const pivot = new THREE.Group(), b = new Batch(sd < 0 ? mir : null);
      leverGeometry().forEach((g) => b.add('metal', g)); const [m] = b.build(pivot, mats);
      const q = new THREE.Quaternion(), pos = V(...LEVER_AT).applyMatrix4(sd > 0 ? HR : HL);
      q.setFromEuler(new THREE.Euler(hr[0], -sd * hr[1], -sd * hr[2]));
      const holder = new THREE.Group(); holder.position.copy(pos); holder.quaternion.copy(q); holder.scale.setScalar(hs);
      holder.add(pivot); steer.add(holder);
      return { pivot, mesh: m, sd };
    });

    glow.position.set(0, dp[1] + 0.05, dp[2] + 0.13); root.add(glow);
    root.scale.set(1, 1, 1); root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.updateMatrixWorld(true);
    bakeAO(root, [...chassisMeshes.filter((m) => m.name !== 'edge'), ...steerMeshes, ...twistMeshes, ...fR, ...fL, ...levers.map((l) => l.mesh)]);
    root.traverse((o) => { o.layers.set(1); if (o.isMesh) o.frustumCulled = false; });
    parts = { chassis, steer, twist, fR, fL, levers, tft, glass, axis: V(0, Math.sin(-YR), Math.cos(YR)), yokeM };
    builtP = p;
  }

  // ---- animation state ----
  let steerA = 0, twistA = 0, brake = 0, clutch = 0, clutchT = 0, gear = 1, flow = 0, rain = 0, kick = 0, on = 0, t = 0;
  events.on('engineStart', () => { kick = 1; });
  const DEG = Math.PI / 180, rate = (r, d) => 1 - Math.exp(-r * d);

  function resize() {
    const a = ctx.width / Math.max(1, ctx.height);
    wantP = clamp((a - 0.462) / (1.7 - 0.462));
    if (builtP < 0) build(wantP); else settle = 0.25;
    root.scale.x = Math.min(1, a / 0.45);
  }

  function update(_, simDt, dt) {
    const st = ctx.state;
    if (settle > 0 && (settle -= dt) <= 0 && Math.abs(wantP - builtP) > 0.015) build(wantP);
    if (!parts) return;
    t += dt;
    const k = st.speed / 86, engine = st.phase === 'starting' || st.phase === 'riding';
    const slow = st.timeScale ?? 1;

    // keep the framing nearly constant while the camera fov breathes with speed
    const base = ctx.portrait ? 82 : 66;
    const ratio = Math.tan(base * DEG / 2) / Math.tan(camera.fov * DEG / 2);
    root.scale.z = lerp(1, ratio, 0.65);
    root.scale.x = Math.min(1, ctx.width / Math.max(1, ctx.height) / 0.45);

    // engine and road vibration
    kick = Math.max(0, kick - dt * 1.8);
    const amp = engine ? (0.00022 + 0.00055 * st.rpm + 0.0009 * k * k + kick * 0.0022 + (st.offroad ? 0.004 : 0)) * lerp(0.35, 1, slow) : 0;
    const w = t * slow;
    root.position.set(Math.sin(w * 151) * amp, Math.sin(w * 187 + 1) * amp + Math.sin(w * 23) * amp * 0.8, Math.sin(w * 97) * amp * 0.5);
    if (!engine) root.position.y += Math.sin(t * 1.5) * 0.0012; // breathing at rest
    root.rotation.set(mix('pitch', builtP) + kick * 0.012 * Math.sin(t * 30) - (st.throttle ? 0.006 : -0.006) * Math.min(1, k * 4), 0, -st.lean * 0.13);

    // bars: counter-steer against the lean
    const target = clamp(st.lean * 0.10 - (st.steer || 0) * 0.02 * (1 - k), -0.11, 0.11) + (engine ? 0 : 0.015 * Math.sin(t * 0.5));
    steerA += (target - steerA) * rate(7, dt);
    parts.steer.quaternion.setFromAxisAngle(parts.axis, steerA + Math.sin(w * 61) * amp * 1.2);

    // throttle hand, brake fingers and lever, clutch on gear change
    twistA += ((engine && st.throttle ? 0.30 : 0) + (engine ? 0.02 : 0) - twistA) * rate(9, dt);
    parts.twist.rotation.x = twistA;
    const slowing = st.phase === 'riding' && !st.throttle && st.speed > 2;
    brake += ((slowing ? 1 : 0) - brake) * rate(slowing ? 6 : 10, dt);
    if (st.gear !== gear) { gear = st.gear; clutchT = 0.26; }
    if (kick > 0.6) clutchT = 0.2;
    clutchT = Math.max(0, clutchT - dt);
    clutch += ((clutchT > 0 ? 1 : 0) - clutch) * rate(15, dt);
    parts.fR.forEach((m) => { m.morphTargetInfluences[0] = brake; });
    parts.fL.forEach((m) => { m.morphTargetInfluences[0] = Math.min(1, clutch * 1.2); });
    // the lever rotates towards the grip (+Z); mirrored on the left
    parts.levers[1].pivot.rotation.y = -0.09 * smooth(0.5, 1, brake);
    parts.levers[0].pivot.rotation.y = 0.13 * smooth(0.4, 1, clutch);

    // rain on the screen
    rain += (clamp(ctx.weather.rain) - rain) * Math.min(1, dt * 0.8);
    flow += simDt * (0.12 + 5.5 * k) * (k > 0.04 ? 1 : -1);
    if (Math.abs(flow) > 4000) flow = 0;
    gu.uRain.value = rain; gu.uFlow.value = flow; gu.uSpeed.value = k; gu.uAmb.value = lerp(0.85, 0.07, ctx.night) * lerp(1, 0.6, clamp(ctx.weather.cloud));

    // lights
    bannerMat.color.setScalar(lerp(0.8, 0.12, ctx.night));
    on += ((engine ? 1 : 0) - on) * rate(10, dt);
    head.intensity = 95 * on * smooth(0.2, 0.45, ctx.night);
    glow.intensity = 0.02 * ctx.night;
    tftMat.emissiveIntensity = lerp(1.0, 0.72, ctx.night);

    dash.update(dt);
  }

  // no hitch on the first frame: the instrument is painted before it is seen
  dash.draw();
  return {
    update, resize,
    preRender() { if (parts) mirrors.preRender(); },
    debug: { root, get parts() { return parts; }, mirrors, dash, head },
  };
}
