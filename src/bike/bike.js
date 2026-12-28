// First-person cockpit: assembles fairing, controls, hands, instruments, mirrors and headlight.
import * as THREE from 'three';
import { GAME_NAME } from '../config.js';
import { drawLogo } from '../core/logo.js';
import { V, lerp, clamp, smooth, mat4, grid, sweep, Batch, bakeAO, setDetail } from './geo.js';
import { createMaterials } from './materials.js';
import { TFT_W, TFT_H, FORK_X, buildFairing, buildFrame, buildGlassEdge, glassGeometry, glassMaterial, buildNacelle, buildTank, buildYoke, DROPS } from './chassis.js';
import { LEVER_AT, leverGeometry, buildControls, buildGrip, buildHand, buildArm, WRIST, ELBOW, buildReachFingers } from './controls.js';
import { createMirrors } from './mirrors.js';
import { createDash } from './dash.js';
import { createGauges, LCD_W, LCD_H } from './gauges.js';
import { createWreck, breakRules } from './wreck.js';
import { createVisor } from './visor.js';
import { createKeychain } from './keychain.js';
import { themeOf, applySlots, slotted } from './themes.js';
import { D, setDesign } from './designs.js';
import { createVolts } from './volts.js';
import { BIKES } from '../core/garage.js';

// Layout keys: portrait phone (0) -> 16:9 desktop (1). Camera space, metres.
const LAYOUT = {
  pitch: [0, 0.085], bodyX: [1, 1.1],
  dash: [[0, -0.200, -0.555], [0, -0.200, -0.555]], dashScale: [0.52, 0.50], // life size: a 145 mm wide display
  yoke: [[0, -0.298, -0.452], [0, -0.284, -0.44]], yokeScale: [0.88, 1.0],
  hand: [[0.205, -0.312, -0.466], [0.30, -0.290, -0.44]], handScale: [0.88, 1.0],
  handRot: [[0.1, 0.40, 0.12], [0.06, 0.32, 0.10]], // tilt, sweep, droop
  mirror: [[0.252, -0.094, -0.5], [0.57, -0.125, -0.52]], mirrorScale: [0.9, 1.15],
};
const mix = (k, p) => (Array.isArray(LAYOUT[k][0]) ? LAYOUT[k][0].map((a, i) => lerp(a, LAYOUT[k][1][i], p)) : lerp(LAYOUT[k][0], LAYOUT[k][1], p));

const classicUp = (p) => lerp(0.036, 0.050, p), CLASSIC_SCALE = 0.91;

const decalMat0 = (map) => new THREE.MeshStandardMaterial({ map, color: 0xf2f2ee, transparent: true, roughness: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide });
function decalTexture(name) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; writeDecal(t, name); return t;
}
function writeDecal(t, name) {
  const c = t.image;
  const g = c.getContext('2d'); g.clearRect(0, 0, 512, 96);
  g.font = 'italic 900 88px -apple-system, "Helvetica Neue", Roboto, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  if (name === GAME_NAME) drawLogo(g, 256, 48, 370); else g.fillText(name, 256, 52, 490);
  t.needsUpdate = true;
}

export function create(ctx) {
  const { events, camera, scene, rig } = ctx;
  const mats = createMaterials();
  mats.edge = new THREE.MeshStandardMaterial({ color: 0xcfe4f2, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.30, depthWrite: false, envMapIntensity: 1.6 });
  mats.volt = slotted(new THREE.MeshStandardMaterial({ color: 0x0a0c10, roughness: 0.3, metalness: 0, vertexColors: true, emissive: 0xffffff, emissiveIntensity: 1 })); // lit strips of the electric machine
  setDesign(ctx.state.options?.tema);
  const nameTex = decalTexture(' '), nameMat = decalMat0(nameTex);
  const glassMat = glassMaterial(), gu = glassMat.userData.u;
  const decalMat = decalMat0(decalTexture(GAME_NAME));
  const dash = createDash(ctx);
  const tftMat = new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.62, metalness: 0, emissive: 0xffffff, emissiveMap: dash.texture, emissiveIntensity: 1, toneMapped: false, envMapIntensity: 0.25 });

  // water beading on the display: each drop is a small lens over the lit pixels
  const wet = { uWet: { value: 0 } };
  tftMat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, wet);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uWet;\n${DROPS}`).replace('#include <emissivemap_fragment>', `
      vec2 eUv = vEmissiveMapUv; float glint = 0.0;
      if (uWet > 0.01) { vec4 a = drops(eUv * vec2(0.15, 0.094) + 0.31, 0.0140, 0.0, uWet * 0.30, 1.0), b = drops(eUv * vec2(0.15, 0.094) + 0.77, 0.0075, 0.0, uWet * 0.34, 1.0);
        vec2 o = a.z > 0.01 ? a.xy : b.xy; float c = max(a.z, b.z); eUv -= o * c * (a.z > 0.01 ? 0.020 : 0.010); glint = c * (1.0 - smoothstep(0.0, 0.40, length(o - vec2(-0.3, 0.4)))); totalEmissiveRadiance *= 1.0 - c * 0.25 * smoothstep(0.6, 1.0, length(o)); }
      totalEmissiveRadiance *= texture2D(emissiveMap, clamp(eUv, 0.001, 0.999)).rgb; totalEmissiveRadiance += glint * 0.35;`);
  };
  const visor = createVisor(ctx, camera);
  const gauges = createGauges(ctx, mats, tftMat), digital = new THREE.Group(); digital.name = 'digital'; dash.dialFace = gauges.face;
  const keychain = createKeychain(ctx, mats);
  const reflective = [...keychain.materials, ...Object.values(mats).filter((m) => m.isMaterial), glassMat, tftMat, decalMat, nameMat, ...gauges.materials]; reflective.forEach((m) => { m.userData.env = m.envMapIntensity; m.envMap = scene.environment; });
  const classic = () => ctx.state.options?.painel === 'classico';

  const root = new THREE.Group(); root.name = 'cockpit'; camera.add(root);
  const mirrors = createMirrors(ctx, mats), volts = createVolts();
  const wreck = createWreck(ctx, mats, camera);
  const glow = new THREE.PointLight(0xbfdcff, 0, 0.9, 2);

  // ---- headlight: always in the light list (intensity 0 when off) so toggling never recompiles shaders ----
  const head = new THREE.SpotLight(0xfff0d8, 0, 190, 0.5, 0.85, 1.15);
  head.position.set(0, -0.35, -1.1); head.target.position.set(0, -2.0, -34);
  rig.add(head, head.target);

  let parts = null, builtP = -1, wantP = 0, settle = 0, dirty = false;

  // ---- graphics quality: the sky module measures and decides, everyone follows ctx.gfx.level ----
  const LEVEL = { baixa: 0, media: 1, alta: 2 };
  let level = -1, lowMesh = false;
  function applyQuality() {
    const q = ctx.state.quality ?? 'auto', l = clamp(ctx.gfx?.level ?? LEVEL[q] ?? (ctx.quality.mobile ? 1 : 2), 0, 2);
    if (l !== level) { level = l; mirrors.setLevel(l); dash.setRate([10, 15, 20][l]); }
    const low = q === 'baixa'; // meshes and clearcoat change only on an explicit choice, never by themselves mid-ride
    if (low !== lowMesh) { lowMesh = low; mats.paint.clearcoat = mats.carbon.clearcoat = low ? 0 : 1; settle = 0.05; dirty = true; }
  }
  events.on('quality', () => { applyQuality(); dash.qualityChanged(ctx.state.qualityDir); });

  // ---- panel and theme: both panels are always built, so a change is instant ----
  let pop = 0;
  function applyPanel() {
    const c = classic(); gauges.pod.visible = c; digital.visible = !c;
    if (parts) { parts.tft = c ? gauges.tft : parts.tftDigital; parts.lcd = c ? [LCD_W, LCD_H] : [TFT_W, TFT_H]; }
  }
  function applyTheme() {
    const t = themeOf(ctx.state); applySlots(t); keychain.setTheme(t.id, t.glow); gauges.setTheme(); mats.chrome.roughness = t.bezel[1];
    decalMat.color.set(0xf0eee8); nameMat.color.set(t.decal); writeDecal(nameTex, (BIKES[t.id]?.name || '').toUpperCase()); mats.volt.emissive.set(t.glow);  glow.color.set(t.glow); glassMat.color.set(t.tint);
  }
  events.on('option', (e) => { if (e.key === 'painel') { applyPanel(); pop = 1; } if (e.key === 'pintura') applyTheme(); if (e.key === 'tema') { if (setDesign(e.value)) { dirty = true; settle = Math.max(settle, 0.12); } applyTheme(); pop = 1; } });

  function build(p) {
    setDetail(lowMesh ? 0.55 : 1); dirty = false;
    if (parts) { root.traverse((o) => { if (o.isMesh && !mirrors.heads.includes(o.parent) && !o.name.startsWith('keep')) o.geometry.dispose(); }); }
    root.clear();
    const chassis = new THREE.Group(), steer = new THREE.Group(), bodyX = mix('bodyX', p);
    root.add(chassis, steer);

    // chassis (fixed to the fairing)
    const S = new THREE.Matrix4().makeScale(bodyX, 1, 1);
    const cb = new Batch(S);
    const loose = breakRules('body');
    cb.rules = loose; buildFairing(cb); cb.rules = null; buildFrame(cb); buildGlassEdge(cb);
    const decals = [], addDecal = (g, m, mat = decalMat) => {
      const u = g.attributes.uv; let a = 0, b = 0;
      for (let i = 0; i < u.count; i++) { a = Math.max(a, u.getX(i)); b = Math.max(b, u.getY(i)); }
      for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / a, u.getY(i) / b);
      if (m) g.applyMatrix4(m);
      const d = new THREE.Mesh(g, mat); d.renderOrder = 3; decals.push(d); chassis.add(d);
    };
    cb.root = null;
    buildTank(cb, (g) => addDecal(g, null, nameMat));
    const dp = mix('dash', p), dm = mat4({ p: dp, r: [-0.33, 0, 0], s: mix('dashScale', p) });
    for (const pod of [digital, gauges.pod]) { dm.decompose(pod.position, pod.quaternion, pod.scale); chassis.add(pod); }
    gauges.pod.position.y += classicUp(p); gauges.pod.scale.multiplyScalar(CLASSIC_SCALE); // the tall dial stands clear of the bars
    cb.root = null; digital.clear(); const nb = new Batch();
    buildNacelle(nb, (g) => { addDecal(g); digital.add(decals[decals.length - 1]); });
    const podMeshes = nb.build(digital, mats), dialMeshes = gauges.buildBody(mats);

    mirrors.fit();
    const mp = mix('mirror', p), ms = mix('mirrorScale', p);
    mirrors.heads.forEach((h) => {
      const sd = h.userData.sd;
      h.position.set(sd * mp[0], mp[1], mp[2]); h.rotation.set(0.05, -sd * Math.atan(mp[0] / -mp[2]) * 0.8, -sd * 0.05); h.scale.setScalar(ms);
      chassis.add(h);
      cb.rules = loose; mirrors.wing(cb, sd, h, bodyX); cb.rules = null;
    });
    const chassisMeshes = cb.build(chassis, mats);
    chassisMeshes.forEach((m) => { if (m.name === 'edge') { m.renderOrder = 6; m.castShadow = false; } });

    const tft = new THREE.Mesh(new THREE.PlaneGeometry(TFT_W, TFT_H), tftMat);
    tft.name = 'tft'; tft.position.z = 0.0005; digital.add(tft);
    const gg = glassGeometry(); gg.applyMatrix4(S); gu.uMid.value = gg.attributes.uv.getX(56) / 2;
    const glass = new THREE.Mesh(gg, glassMat); glass.name = 'glass'; glass.renderOrder = 5; chassis.add(glass);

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
    sb.rules = breakRules('controls'); sb.root = HR; buildControls(sb, true);
    sb.root = HL; buildControls(sb, false); sb.rules = null; buildGrip(sb); buildHand(sb);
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
    keychain.mount(steer, yokeM);

    // right hand + grip roll with the throttle
    const twistBase = new THREE.Group(), twist = new THREE.Group();
    HR.decompose(twistBase.position, twistBase.quaternion, twistBase.scale); twistBase.add(twist); steer.add(twistBase);
    const tb = new Batch(); buildGrip(tb); buildHand(tb);
    const twistMeshes = tb.build(twist, mats);
    // forearms: hinged at the wrist, aimed at the elbow every frame
    const arms = [1, -1].map((sd) => {
      const holder = new THREE.Group(), pivot = new THREE.Group(), ab = new Batch(new THREE.Matrix4().makeTranslation(...WRIST.map((x) => -x))); buildArm(ab);
      (sd > 0 ? HR : HL).decompose(holder.position, holder.quaternion, holder.scale); steer.add(holder); holder.add(pivot); pivot.position.set(...WRIST);
      const meshes = ab.build(pivot, mats), rest = V(...ELBOW).sub(pivot.position);
      return { sd, holder, pivot, meshes, rest, len: rest.length(), dir: rest.clone().normalize(), elbow: V(...ELBOW).applyMatrix4(sd > 0 ? HR : HL).add(steer.position) };
    });
    const fR = buildReachFingers(null, twist, mats), fL = buildReachFingers(HL, steer, mats);

    const levers = [-1, 1].map((sd) => {
      const pivot = new THREE.Group(), b = new Batch(sd < 0 ? mir : null);
      leverGeometry().forEach((g) => b.add('metal', g)); const [m] = b.build(pivot, mats);
      const q = new THREE.Quaternion(), pos = V(...LEVER_AT).applyMatrix4(sd > 0 ? HR : HL);
      q.setFromEuler(new THREE.Euler(hr[0], -sd * hr[1], -sd * hr[2]));
      const holder = new THREE.Group(); holder.position.copy(pos); holder.quaternion.copy(q); holder.scale.setScalar(hs);
      holder.add(pivot); steer.add(holder);
      return { pivot, holder, mesh: m, sd };
    });

    glow.position.set(0, dp[1] + 0.01, dp[2] + 0.17); root.add(glow);
    root.scale.set(1, 1, 1); root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.updateMatrixWorld(true);
    bakeAO(root, [...chassisMeshes.filter((m) => m.name !== 'edge'), ...steerMeshes, ...twistMeshes, ...arms.flatMap((a) => a.meshes), ...fR, ...fL, ...levers.map((l) => l.mesh)], podMeshes);
    bakeAO(root, podMeshes); bakeAO(root, dialMeshes);

    parts = { arms, chassis, steer, twist, fR, fL, levers, tft, tftDigital: tft, glass, axis: V(0, Math.sin(-YR), Math.cos(YR)), yokeM };
    chassis.add(volts.group); volts.group.visible = false;
    parts.edge = chassisMeshes.find((m) => m.name === 'edge');
    wreck.fit(root, parts, bodyX, mirrors, gauges, digital);
    camera.traverse((o) => { o.layers.set(1); if (o.isMesh) o.frustumCulled = false; }); camera.layers.enable(0);
    builtP = p; applyPanel();
  }

  // ---- animation state ----
  const XAXIS = V(1, 0, 0), LAYOUT_DASH = V(0, 0, 0), MENU_LCD = V(0, 0, 0), AIM = V(0, 0, 0), ELB = V(0, 0, 0), MENU_AT = V(0, 0, 0);
  let boost = 0, menu = 0, squat = 0, squatV = 0, lastV = 0, steerA = 0, twistA = 0, brake = 0, clutch = 0, clutchT = 0, gear = 1, flow = 0, rain = 0, kick = 0, on = 0, t = 0;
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
    if (settle > 0 && (settle -= dt) <= 0 && (dirty || Math.abs(wantP - builtP) > 0.015)) build(wantP);
    if (!parts) return;
    if (ctx.gfx && ctx.gfx.level !== level) applyQuality();
    t += dt;
    const k = st.speed / 117, engine = st.phase === 'starting' || st.phase === 'riding';
    const slow = st.timeScale ?? 1;

    // keep the framing nearly constant while the camera fov breathes with speed
    const base = ctx.baseFov || (ctx.portrait ? 98 : 74), hang = ctx.hang || 0;
    const ratio = Math.min(1, Math.tan(base * DEG / 2) / Math.tan(camera.fov * DEG / 2));
    root.scale.z = lerp(1, ratio, 0.65);
    root.scale.x = Math.min(1, ctx.width / Math.max(1, ctx.height) / 0.45);

    // engine and road vibration
    kick = Math.max(0, kick - dt * 1.8);
    const amp = engine ? (0.00022 + 0.00055 * st.rpm + 0.0014 * k * k * k + kick * 0.0022 + (st.offroad ? 0.004 : 0)) * lerp(0.35, 1, slow) : 0;
    const w = t * slow;
    root.position.set(Math.sin(w * 151) * amp, Math.sin(w * 187 + 1) * amp + Math.sin(w * 23) * amp * 0.8, Math.sin(w * 97) * amp * 0.5);
    // at very high speed the rider tucks behind the screen: the machine comes up to meet the eye, buffeted by the wind
    const tuck = ctx.tuck || 0, gust = tuck * lerp(0.3, 1, slow) * 0.0016;
    root.position.y += tuck * 0.030 + gust * Math.sin(w * 11.3) * Math.sin(w * 4.1); root.position.x += gust * Math.sin(w * 7.7) * Math.sin(w * 2.9); root.position.z += tuck * 0.022;
    if (!engine) root.position.y += Math.sin(t * 1.5) * 0.0012; // breathing at rest
    // weight transfer: squat on the gas, dive when the throttle closes
    const acc = simDt > 1e-5 ? clamp((st.speed - lastV) / simDt, -14, 17) : 0; lastV = st.speed;
    squatV += ((acc * 0.0021 - squat) * 60 - squatV * 9) * simDt; squat += squatV * simDt;
    root.rotation.set(mix('pitch', builtP) + kick * 0.012 * Math.sin(t * 30) + squat, hang * 0.20, -(st.lean + camera.rotation.z) * 0.96);
    // The rider hangs off: seen from the helmet, the machine swings out to the outside of the corner, tilted, half out of frame.
    const wide = Math.abs(hang) / 0.75, half = Math.tan(camera.fov * DEG / 2) * Math.min(1.1, ctx.width / Math.max(1, ctx.height)) * 0.555;
    root.position.x -= hang / 0.75 * (half * 0.68 - 0.10); root.position.y += wide * wide * 0.018 - squat * 0.10; root.position.z += squat * 0.12;

    // crash: the front stops, the tail lifts, the bars are torn sideways
    const hurt = st.phase === 'crash' ? st.phaseT : 0, fall = hurt ? 1 - Math.exp(-hurt * 0.7) : 0, side = ctx.crashSide || 1;
    if (hurt) {
      let hit = 0; for (const b of [0, 0.45, 1.75, 2.2, 3.0]) if (hurt > b) hit += Math.exp(-(hurt - b) * 5) * Math.sin((hurt - b) * 46);
      // head-on: the nose is driven in and the tail rises; hit from the side: the machine goes down that way
      const front = ctx.crashFront ? 1 : 0, ram = front * (Math.exp(-hurt * 1.1) - Math.exp(-hurt * 9));
      root.rotation.z += st.lean * 0.96 * 0.8 * fall * front; // the hit stands the machine up
      root.rotation.x += lerp(0.10, 0.24, front) * fall + hit * 0.010; root.rotation.z -= side * lerp(0.34, 0.09, front) * fall; root.rotation.y += side * lerp(0.13, 0.05, front) * fall;
      root.position.y += hit * 0.005 - lerp(0.035, -0.012, front) * fall + ram * 0.02; root.position.z += 0.05 * fall + ram * 0.075; root.position.x += side * (1 - front) * 0.05 * fall;
    }

    // Panel menu (state.menuOpen): the rider leans in and the display goes to a fixed place and size on screen, level and
    // still, so every target is finger sized and the road stays in view above it.
    menu += ((st.menuOpen ? 1 : 0) - menu) * rate(st.menuOpen ? 7 : 8, dt); if (menu < 0.002) menu = 0;
    pop = Math.max(0, pop - dt * 4);
    gauges.setOpen(smooth(0, 1, menu)); dash.slide = menu;
    if (menu > 0) {
      const c = classic(), m = smooth(0, 1, menu), tan = Math.tan(camera.fov * DEG / 2), asp = ctx.width / Math.max(1, ctx.height), [lw, lh] = parts.lcd, tall = ctx.portrait;
      const high = ctx.height < 500 ? 0.54 : 0.42; // landscape: share of the height taken by the menu
      const fill = tall ? 0.92 : high * lw / lh / asp, at = tall ? -0.55 : high - 0.945, face = 0.30;
      const s = mix('dashScale', builtP) * (c ? CLASSIC_SCALE : 1), dist = (lw / 2) * s * root.scale.x / (fill * tan * asp) * (1 + 0.05 * Math.sin(pop * Math.PI));
      root.scale.z = lerp(root.scale.z, 1, m);
      const dp = MENU_LCD.set(0, c ? gauges.lcdY : 0, c ? gauges.menuZ : 0).multiplyScalar(s).applyAxisAngle(XAXIS, -0.33).add(LAYOUT_DASH.fromArray(mix('dash', builtP))); if (c) dp.y += classicUp(builtP); dp.applyAxisAngle(XAXIS, face);
      root.position.lerp(MENU_AT.set(-dp.x, at * tan * dist - dp.y, -dist - dp.z), m);
      root.rotation.set(lerp(root.rotation.x, face, m), root.rotation.y * (1 - m), root.rotation.z * (1 - m));
    }

    // bars: counter-steer against the lean
    const target = clamp(st.lean * 0.10 - (st.steer || 0) * 0.02 * (1 - k), -0.11, 0.11) + side * 0.42 * fall + (engine ? 0 : 0.015 * Math.sin(t * 0.5));
    steerA += (target - steerA) * rate(7, dt);
    parts.steer.quaternion.setFromAxisAngle(parts.axis, steerA + Math.sin(w * 61) * amp * 1.2);

    // forearms: hands stay on the grips, elbows stay with the body. Inner elbow drops out, outer arm reaches across.
    root.updateMatrixWorld(true);
    for (const a of parts.arms) {
      const inside = clamp(hang * a.sd / 0.75, -1, 1);
      AIM.copy(a.elbow); AIM.x += a.sd * (0.05 * Math.max(0, inside) - 0.10 * Math.max(0, -inside)); AIM.y += -0.06 * Math.max(0, inside) + 0.05 * Math.max(0, -inside); AIM.lerp(root.worldToLocal(ELB.copy(AIM).applyMatrix4(camera.matrixWorld)), 0.72 * (1 - menu)).applyMatrix4(root.matrixWorld);
      if (a.sd > 0) { const c = Math.cos(twistA), n = Math.sin(twistA); a.pivot.position.set(WRIST[0], WRIST[1] * c - WRIST[2] * n, WRIST[1] * n + WRIST[2] * c); } // the wrist drops as the throttle opens
      a.holder.worldToLocal(AIM).sub(a.pivot.position); const len = AIM.length();
      a.pivot.quaternion.setFromUnitVectors(a.dir, AIM.divideScalar(len)); a.pivot.scale.setScalar(1).z = clamp(len / a.len, 0.85, 1.3);
    }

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

    keychain.update(simDt, dt, acc, engine ? 1.2 + 5 * st.rpm + 9 * k * k + (st.offroad ? 40 : 0) + kick * 14 : 0, k * k * (0.35 + 0.65 * tuck));

    // rain on the screen
    rain += (clamp(ctx.weather.rain) * (1 - (ctx.weather.shelter || 0)) - rain) * Math.min(1, dt * 0.8);
    flow += simDt * (1 - 0.85 * (st.slowmo || 0)) * (0.12 + 5.5 * k) * (k > 0.04 ? 1 : -1);
    if (Math.abs(flow) > 4000) flow = 0;
    gu.uRain.value = rain; gu.uFlow.value = flow; gu.uSpeed.value = k; gu.uAmb.value = lerp(0.85, 0.07, ctx.night) * lerp(1, 0.6, clamp(ctx.weather.cloud)) * (1 + 0.35 * (st.slowmo || 0)); // drops hang on the glass and catch the light

    visor.update(simDt, rain, k, gu.uAmb.value);
    wet.uWet.value = rain * (1 - menu);
    mats.wind.uWindT.value = (mats.wind.uWindT.value + simDt) % 1000; mats.wind.uWind.value = engine ? clamp(k * 1.5 - 0.12) * (0.75 + 0.25 * Math.sin(w * 3.1) * Math.sin(w * 1.7)) : 0;
    { const q = glow.color, z = (hurt ? 0 : 0.10 * ctx.night + 0.012) * (1 - menu); gu.uGlow.value.set(q.r * z, q.g * z, q.b * z); }
    // lights. Reflections: every material keeps its own strength, and at dusk and night the cockpit is lifted
    // (the eye adapts to what is close), so hands and controls never sink into a black mass.
    const dusk = 1 - clamp(ctx.sunDir.y * 3.2), fill = 1 + 0.55 * dusk * (1 - ctx.night) + 1.9 * ctx.night + 0.35 * clamp(ctx.weather.cloud) * (1 - ctx.night);
    for (let i = 0; i < reflective.length; i++) { const m = reflective[i]; m.envMap = scene.environment; m.envMapIntensity = m.userData.env * scene.environmentIntensity * fill; }
    on += ((engine ? 1 : 0) - on) * rate(10, dt);
    head.intensity = 95 * on * smooth(0.2, 0.45, ctx.night);
    wreck.update(dt);
    glow.intensity = hurt && hurt < 4.9 ? 0.10 + 0.14 * Math.abs(Math.sin(hurt * 37) * Math.sin(hurt * 23)) : 0.045 * ctx.night + 0.010 * dusk * (1 - ctx.night); // sparks light the wreck
    const pale = themeOf(st).pale; tftMat.emissiveIntensity = pale ? lerp(0.82, 0.34, ctx.night) : lerp(0.95, 0.62, ctx.night);
    if (hurt > 1.2) tftMat.emissiveIntensity *= hurt > 3.1 ? 0 : Math.sin(hurt * 61) * Math.sin(hurt * 17) > 0.1 * (3.1 - hurt) ? 0.12 : 1.1; // the display dies
    boost += ((engine && st.throttle ? 0.35 + 2.0 * st.rpm : engine ? -0.35 : 0) - boost) * rate(st.throttle ? 5 : 9, simDt); ctx.boost = boost;
    ctx.kw = engine ? (ctx.kw || 0) + ((st.throttle ? 45 + 235 * Math.pow(k, 0.8) : -40 * Math.min(1, k * 3)) - (ctx.kw || 0)) * rate(6, simDt) : 0; ctx.battery = 92 + 6 * Math.cos(st.odometer / 7000); // the charge never runs out
    { const pw = ctx.power?.active && engine ? 1 : 0; mats.volt.emissiveIntensity = (engine ? 0.55 + 0.9 * k : 0.25) * lerp(1, 0.6, ctx.night) + pw * (2.2 + 1.4 * Math.sin(w * 47) * Math.sin(w * 31)); volts.update(D.electric && pw, simDt); }
    gauges.update(dt, simDt);
    const span = classic() ? gauges.visible : 1; dash.texture.repeat.y = span; dash.texture.offset.y = 1 - span;

    dash.update(dt);
  }

  // panel menu: screen point -> LCD coordinates -> button
  const ro = V(0, 0, 0), rd = V(0, 0, 0), inv = new THREE.Matrix4(), hitAt = V(0, 0, 0);
  function pick(node, cx, cy) { // screen point -> point on the node's z = 0 plane, in its own space
    const b = ctx.renderer.domElement.getBoundingClientRect();
    rd.set(((cx - b.left) / b.width) * 2 - 1, 1 - ((cy - b.top) / b.height) * 2, 0.5).unproject(camera);
    inv.copy(node.matrixWorld).invert(); camera.getWorldPosition(ro).applyMatrix4(inv); rd.applyMatrix4(inv).sub(ro);
    const k = -ro.z / rd.z; return k > 0 ? hitAt.copy(ro).addScaledVector(rd, k) : null;
  }
  // 'panel' on the closed cluster; with the menu open an option key, 'close', or null outside
  ctx.state.dashHit = (cx, cy) => {
    const st = ctx.state; if (!parts || !(st.phase === 'idle' ? dash.ready() : st.slowOn || (st.phase === 'riding' && st.speed < 0.5))) return null; // stopped with the engine on counts too
    const c = classic();
    if (!st.menuOpen) { const p = pick(c ? gauges.pod : digital, cx, cy); return p && Math.abs(p.x) < (c ? 0.34 : 0.21) && p.y > -0.29 && p.y < 0.21 ? 'panel' : null; }
    const p = pick(parts.tft, cx, cy); if (!p) return null;
    return dash.hit(p.x / parts.lcd[0] + 0.5, (0.5 - p.y / parts.lcd[1]) * (c ? gauges.visible : 1)) ?? (Math.abs(p.x) < parts.lcd[0] / 2 && p.y < 0 ? 'menu' : null);
  };
  // a finger sliding along a volume bar: the level under it, however it drifts up or down
  ctx.state.dashLevel = (cx, cy) => { const p = parts && pick(parts.tft, cx, cy); return p ? dash.level(p.x / parts.lcd[0] + 0.5) : null; };
  // the right grip with its hand on screen: touching it with the bike stopped revs the engine
  const corner = V(0, 0, 0);
  ctx.state.gripHit = (cx, cy) => {
    if (!parts) return false;
    parts.twist.getWorldPosition(corner).project(ctx.camera); // the grip the right hand holds
    const x = (corner.x + 1) / 2 * innerWidth, y = (1 - corner.y) / 2 * innerHeight;
    return Math.hypot(cx - x, cy - y) < Math.max(62, Math.min(innerWidth, innerHeight) * 0.13); // a thumb-sized circle on the hand
  };
  applyQuality(); applyTheme();

  // no hitch on the first frame: the instrument is painted before it is seen
  dash.draw();
  return {
    update, resize,
    preRender() { if (parts && !(menu > 0.9 && ctx.portrait)) mirrors.preRender(); /* off screen behind the menu */ },
    debug: { root, get parts() { return parts; }, mirrors, dash, gauges, head, wreck },
  };
}
