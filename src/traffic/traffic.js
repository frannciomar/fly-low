// Traffic module entry: owns the instanced meshes, collisions and the police/helicopter directors.
import * as THREE from 'three';
import { builders } from './models.js';
import { createAtlas } from './atlas.js';
import { vehicleMaterial } from './material.js';
import { createEffects } from './effects.js';
import { createSim, sweptHit } from './sim.js';
import { createPolice } from './police.js';
import { createHelis } from './helis.js';

const RIDER_L = 0.95, RIDER_W = 0.33;
const CAPACITY = { police: 2, heliPolice: 1, heliNews: 1, truck: 4, tractor: 4, trailer: 4, bus: 4 };
const FLASH_RED = [5, 0.05, 0.04], FLASH_BLUE = [0.08, 0.25, 6];

export function create(ctx) {
  const { scene, road, state, events, police } = ctx;
  const mobile = !!ctx.quality?.mobile;
  const atlas = createAtlas(ctx.renderer);
  const { material, uniforms } = vehicleMaterial(atlas, mobile);
  const models = {}, meshes = {};
  for (const type in builders) {
    const m = (models[type] = builders[type]());
    const cap = CAPACITY[type] || 14;
    const mesh = new THREE.InstancedMesh(m.geo, material, cap);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.paint = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    m.state = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    m.geo.setAttribute('iPaint', m.paint); m.geo.setAttribute('iState', m.state);
    m.cap = cap; m.n = 0;
    mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false;
    mesh.castShadow = true; mesh.receiveShadow = !mobile;
    mesh.name = 'traffic-' + type;
    scene.add(mesh); meshes[type] = mesh;
  }
  const fx = createEffects(scene, mobile);
  ctx.stageTraffic = 0.3; ctx.lampsOn = 0;
  const sim = createSim(ctx, models);
  const chase = createPolice(ctx, sim, models);
  const helis = createHelis(ctx, fx);

  let prevS = state.s, prevX = state.x, wipe = true, clock = 0;
  events.on('crash', () => { wipe = true; });
  events.on('respawn', () => { wipe = true; });
  const quality = () => { sim.applyQuality(); for (const t in meshes) meshes[t].castShadow = state.quality !== 'baixa'; };
  events.on('quality', quality); quality();

  function resetAll() {
    wipe = false;
    chase.respawn(); helis.clear(); sim.reset();
    prevS = state.s; prevX = state.x;
  }

  // ---- collision and near misses ---------------------------------------------------------------
  function contact() {
    const s = state.s, x = state.x, riding = state.phase === 'riding';
    const slope = Math.sqrt(1 + road.dx(s) ** 2); // the road is sheared in lat, so widths grow with heading
    // the bike's own footprint turns with it: heading is its angle to the road
    const h = Math.min(0.5, Math.abs(state.heading || 0)), bikeL = RIDER_L * Math.cos(h) + 0.1 * h, bikeW = RIDER_W * Math.cos(h) + 0.62 * Math.sin(h);
    for (const c of sim.pool) {
      if (!c.active || c.fade < 0) continue; // a dissolving car can no longer hurt
      const d0 = c.prevS - prevS, d1 = c.s - s;
      if (Math.min(d0, d1) > 30 || Math.max(d0, d1) < -30) continue;
      const l0 = c.prevLat - prevX, l1 = c.lat - x;
      if (riding && sweptHit(d0, d1, l0, l1, (c.halfL - 0.08 + bikeL) / slope, (c.halfW - 0.04 + bikeW) * slope)) {
        ctx.crash('car');
        if (state.phase !== 'riding') return true;
        continue;
      }
      // the moment the two centres pass each other
      if (riding && !c.near && !c.police && d0 > 0 && d1 <= 0) {
        const k = d0 / (d0 - d1), lat = l0 + (l1 - l0) * k, gap = Math.abs(lat) / slope - c.halfW - RIDER_W, rel = state.speed - c.v * c.dir;
        if (gap < (c.dir < 0 ? 1.7 : 1.35) && rel > 11) { c.near = true; events.emit('nearMiss', { side: Math.sign(lat) || 1, speed: rel }); }
      }
    }
    return false;
  }

  // ---- drawing ---------------------------------------------------------------------------------
  const F = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0 };
  // frame resting on both axles at s (centre), forward along travel direction
  function frameAt(s, lat, dir, wb, latV, v, lean) {
    const a = s + wb / 2, b = s - wb / 2;
    const xa = road.x(a), xb = road.x(b), ya = road.y(a), yb = road.y(b);
    let x = (xa - xb) * dir + (v > 2 ? (latV / v) * wb : 0), y = (ya - yb) * dir, z = -wb * dir;
    const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
    F.x = (xa + xb) / 2 + lat; F.y = (ya + yb) / 2; F.z = -(s - state.s);
    let rx = -z, rz = x; const q = Math.hypot(rx, rz); rx /= q; rz /= q; // forward x worldUp
    const ux = -rz * y, uy = rz * x - rx * z, uz = rx * y; // right x forward
    const c = Math.cos(lean), n = Math.sin(lean);
    F.fx = x; F.fy = y; F.fz = z;
    F.rx = rx * c - ux * n; F.ry = -uy * n; F.rz = rz * c - uz * n;
    F.ux = ux * c + rx * n; F.uy = uy * c; F.uz = uz * c + rz * n;
  }
  const PX = (r, u, f) => F.x + F.rx * r + F.ux * u + F.fx * f, PY = (r, u, f) => F.y + F.ry * r + F.uy * u + F.fy * f, PZ = (r, u, f) => F.z + F.rz * r + F.uz * u + F.fz * f;

  function put(type, paint, spin, brake, lights, ind) {
    const m = models[type], i = m.n; if (i >= m.cap) return;
    m.n++;
    const e = meshes[type].instanceMatrix.array, o = i * 16;
    e[o] = F.rx; e[o + 1] = F.ry; e[o + 2] = F.rz; e[o + 3] = 0;
    e[o + 4] = F.ux; e[o + 5] = F.uy; e[o + 6] = F.uz; e[o + 7] = 0;
    e[o + 8] = -F.fx; e[o + 9] = -F.fy; e[o + 10] = -F.fz; e[o + 11] = 0;
    e[o + 12] = F.x; e[o + 13] = F.y; e[o + 14] = F.z; e[o + 15] = 1;
    m.paint.setXYZW(i, paint[0], paint[1], paint[2], fx.gain);
    m.state.setXYZW(i, (spin / m.r) % 6.283185, brake, lights, ind);
  }

  // glow sprites and light pools of the vehicle standing in frame F
  function lamps(m, c, head, tail) {
    const night = ctx.night, on = c.lights, tx = road.x(state.s) + state.x - F.x, tz = -F.z, d = Math.hypot(tx, tz) || 1;
    const face = (tx * F.fx + tz * F.fz) / d; // +1: we look at its nose
    const far = 1 + d * 0.012;
    if (head && m.head && face > 0.05) {
      const k = Math.pow(face, 2.5) * (0.12 + on * (0.5 + night * 1.6)), [hx, hy, hz] = m.head;
      const size = (0.34 + on * 0.4) * far * (hx ? 1 : 1.15);
      if (d > 45 || !hx) fx.glow(PX(0, hy, -hz), PY(0, hy, -hz), PZ(0, hy, -hz), size * 1.35, k * 1.5, k * 1.42, k * 1.28);
      else for (let q = -1; q < 2; q += 2) fx.glow(PX(q * hx, hy, -hz), PY(q * hx, hy, -hz), PZ(q * hx, hy, -hz), size, k * 1.2, k * 1.14, k * 1.02);
    }
    if (tail && m.tail && face < 0.05) {
      const k = on * (0.3 + night * 0.5) + c.brake * 1.5;
      if (k > 0.05) {
        const [hx, hy, hz] = m.tail, size = (0.26 + c.brake * 0.2) * far;
        if (d > 90 || !hx) fx.glow(PX(0, hy, -hz), PY(0, hy, -hz), PZ(0, hy, -hz), size * 1.4, k * 1.8, k * 0.04, k * 0.03);
        else for (let q = -1; q < 2; q += 2) fx.glow(PX(q * hx, hy, -hz), PY(q * hx, hy, -hz), PZ(q * hx, hy, -hz), size, k * 1.4, k * 0.03, k * 0.02);
      }
    }
    if (night > 0.12 && on > 0.3 && d < 260) {
      const k = night * 0.42;
      if (head && m.head) { const z = -m.head[2] + 9.5; fx.pool(PX(0, 0.05, z), PY(0, 0.05, z), PZ(0, 0.05, z), F.fx, F.fy, F.fz, 10, 3.6, k, k * 0.92, k * 0.76, 1); }
      if (tail && m.tail && d < 140) { const z = -m.tail[2] - 1.4, r = (0.1 + c.brake * 0.45) * night; fx.pool(PX(0, 0.04, z), PY(0, 0.04, z), PZ(0, 0.04, z), F.fx, F.fy, F.fz, 2.2, 1.7, r, r * 0.03, r * 0.02, 0); }
    }
  }

  function lightbar(m, c) {
    const [hx, hy, hz] = m.bar, night = ctx.night, ph = (clock * 2.4) % 1, st = (clock * 14) % 1 > 0.35 ? 1 : 0.12;
    const L = ph < 0.5 ? FLASH_RED : FLASH_BLUE, q = ph < 0.5 ? -1 : 1, k = st * (0.55 + night * 0.6);
    const d = Math.abs(F.z), size = 1.5 * (1 + d * 0.012);
    fx.glow(PX(q * hx, hy, -hz), PY(q * hx, hy, -hz), PZ(q * hx, hy, -hz), size, L[0] * k, L[1] * k, L[2] * k);
    fx.glow(PX(q * 0.36, 0.58, 2.6), PY(q * 0.36, 0.58, 2.6), PZ(q * 0.36, 0.58, 2.6), size * 0.45, L[0] * k * 0.6, L[1] * k * 0.6, L[2] * k * 0.6);
    const g = st * (0.02 + night * 0.16); // wash on the asphalt around the car
    fx.pool(PX(q * 2.4, 0.06, 0), PY(q * 2.4, 0.06, 0), PZ(q * 2.4, 0.06, 0), F.fx, F.fy, F.fz, 8, 5.5, L[0] * g, L[1] * g, L[2] * g, 0);
  }

  function draw() {
    for (const t in models) models[t].n = 0;
    fx.begin();
    const shade = 0.34 + 0.3 * Math.max(0, 1 - ctx.night);
    for (const c of sim.pool) {
      if (!c.active) continue;
      fx.gain = c.vis;
      if (c.type === 'truck') {
        // articulated: each unit rests on its own axles, the trailer cuts the corner like a real one
        frameAt(c.s + c.dir * 6.0, c.lat, c.dir, models.tractor.wb, c.latV, c.v, 0);
        put('tractor', c.paint, c.spin, c.brake, c.lights, c.ind); lamps(models.tractor, c, true, false);
        fx.shadow(PX(0, 0.03, 0), PY(0, 0.03, 0), PZ(0, 0.03, 0), F.fx, F.fy, F.fz, 3.4, 1.55, shade);
        frameAt(c.s - c.dir * 2.1, c.lat, c.dir, models.trailer.wb, c.latV * 0.5, c.v, 0);
        put('trailer', c.trailerPaint, c.spin, c.brake, c.lights, c.ind); lamps(models.trailer, c, false, true);
        fx.shadow(PX(0, 0.03, 0), PY(0, 0.03, 0), PZ(0, 0.03, 0), F.fx, F.fy, F.fz, 7.2, 1.6, shade);
        continue;
      }
      const m = models[c.type];
      frameAt(c.s, c.lat, c.dir, m.wb, c.latV * c.dir * c.dir, c.v, c.lean);
      put(c.type, c.paint, c.spin, c.brake, c.lights, c.ind); lamps(m, c, true, true);
      if (c.type === 'police') lightbar(m, c);
      fx.shadow(PX(0, 0.03, 0), PY(0, 0.03, 0), PZ(0, 0.03, 0), F.fx, F.fy, F.fz, m.L / 2 + 0.25, m.W / 2 + 0.28, shade * (c.type === 'moto' ? 0.7 : 1));
    }
    drawHeli(helis.cop, 'heliPolice'); drawHeli(helis.tv, 'heliNews');
    fx.discs.count = 0;
    for (const h of [helis.cop, helis.tv]) if (h.active && h.vis > 0.5) { _o.set(0, 1.82, 0.1).applyQuaternion(h.quat).add(h.pos); _m.compose(_o, h.quat, _one); fx.discs.setMatrixAt(fx.discs.count++, _m); }
    fx.discs.visible = fx.discs.count > 0; if (fx.discs.visible) fx.discs.instanceMatrix.needsUpdate = true;
    helis.lights(clock, ctx.night);
    fx.end();
    for (const t in models) {
      const m = models[t], mesh = meshes[t];
      mesh.count = m.n; mesh.visible = m.n > 0;
      if (m.n) { mesh.instanceMatrix.needsUpdate = true; m.paint.needsUpdate = true; m.state.needsUpdate = true; }
    }
  }
  const _m = new THREE.Matrix4(), _one = new THREE.Vector3(1, 1, 1), _o = new THREE.Vector3(), HP = [0.88, 0.88, 0.88];
  function drawHeli(h, type) {
    if (!h.active) return;
    const m = models[type];
    _m.compose(h.pos, h.quat, _one); _m.toArray(meshes[type].instanceMatrix.array, 0);
    m.paint.setXYZW(0, HP[0], HP[1], HP[2], h.vis); m.state.setXYZW(0, 0, 0, Math.max(0.2, ctx.night), 0); m.n = 1;
  }

  return {
    sim, chase, helis, models, meshes, fx, // exposed for debugging
    update(_, dt, real = dt) {
      // teleports (dev ?km=, game over) and respawns start from a clean road
      if ((wipe && state.phase !== 'crash') || Math.abs(state.s - prevS) > 150) resetAll();
      if (state.options) { sim.setLevel(state.options.transito); chase.setMode(state.options.policia); }
      sim.fades(real);
      const w = ctx.weather;
      const dark = ctx.night > 0.22 || w.rain > 0.25 || w.fog > 0.3 || w.snow > 0.25 ? 1 : 0;
      ctx.lampsOn += (dark - ctx.lampsOn) * Math.min(1, dt * 1.5);
      clock = (clock + dt) % 3600;
      uniforms.uT.value = clock % 120; uniforms.uNight.value = ctx.night;
      // same haze as the atmosphere (its shared fog uniform when present); lamps carry further than paint
      const a = THREE.UniformsLib.fog.flSky?.value;
      fx.fog.value = a && a[15] > 0.5 ? 0.6 * (a[3] + a[7] * Math.exp(Math.min(2.4, -road.y(state.s) * a[11]))) : 0.0006 + w.fog * 0.004;

      if (state.phase === 'crash') { // screen is going black: silence the chase, freeze the road
        if (chase.P.on) chase.stop();
        police.heli = 0;
      } else if (dt > 0) {
        sim.step(dt);
        chase.step(dt);
        helis.step(dt, chase.P, real);
        contact();
      }
      prevS = state.s; prevX = state.x;
      draw();
    },
  };
}
