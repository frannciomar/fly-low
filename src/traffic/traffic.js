// Traffic module entry: owns the instanced meshes, collisions and the police/helicopter directors.
import * as THREE from 'three';
import { builders, extras, allPaints } from './models.js';
import { createAtlas } from './atlas.js';
import { vehicleMaterial } from './material.js';
import { createEffects } from './effects.js';
import { createSim, sweptHit, hitInfo } from './sim.js';
import { createPolice } from './police.js';
import { createHelis, inTunnel } from './helis.js';
import { createDebris } from './debris.js';
import { createWreck } from './wreck.js';
import { createHavoc } from './havoc.js';

const RIDER_L = 0.95, RIDER_W = 0.33;
// instances kept per level of detail (near, middle, far)
const CAPACITY = { police: [3, 5, 6], policeMoto: [3, 3, 3], heliPolice: [1, 1, 1], heliNews: [1, 1, 1] }, USUAL = [5, 10, 14];
const NAME = { container: 'trailer-container', tanker: 'trailer-tanker' }; // rain spray and sound read the vehicle class from the mesh name
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const FLASH_RED = [5, 0.05, 0.04], FLASH_BLUE = [0.08, 0.25, 6];

export function create(ctx) {
  const { scene, road, state, events, police } = ctx;
  const mobile = !!ctx.quality?.mobile;
  const models = {}, meshes = {}, extra = {};
  for (const type in builders) models[type] = { lods: [0, 1, 2].map((l) => builders[type](l)) };
  const atlas = createAtlas(ctx.renderer, allPaints(), mobile ? 0.5 : 1);
  const { material, uniforms } = vehicleMaterial(atlas, mobile);
  const attr = (n) => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
  function instanced(geo, name, cap) {
    const mesh = new THREE.InstancedMesh(geo, material, cap);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const u = { mesh, cap, n: 0, paint: attr(cap), state: attr(cap), body: attr(cap) };
    geo.setAttribute('iPaint', u.paint); geo.setAttribute('iState', u.state); geo.setAttribute('iBody', u.body);
    mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false; mesh.receiveShadow = !mobile; mesh.name = name;
    scene.add(mesh); return u;
  }
  for (const type in models) {
    const m = models[type], cap = CAPACITY[type] || USUAL;
    Object.assign(m, m.lods[0]); // sizes, lamp positions
    m.lod = m.lods.map((g, l) => instanced(g.geo, 'traffic-' + (NAME[type] || type) + (l ? '-l' + l : ''), cap[l]));
    meshes[type] = m.lod[0].mesh;
  }
  for (const k in extras) extra[k] = instanced(extras[k]().geo, 'traffic-debris-' + k, 3);
  const fx = createEffects(scene, mobile), debris = createDebris(scene, ctx, fx), wreck = createWreck(scene, atlas, mobile, uniforms);
  ctx.stageTraffic = 0.3; ctx.lampsOn = 0;
  const sim = createSim(ctx, models);
  const chase = createPolice(ctx, sim, models, debris); chase.P.roofed = inTunnel;
  const helis = createHelis(ctx, fx);

  let prevS = state.s, prevX = state.x, wipe = true, clock = 0, warm = 4, near2 = 32 * 32, far2 = 110 * 110, realDt = 0.016, simDt = 0.016;
  events.on('crash', () => { wipe = true; });
  events.on('respawn', () => { wipe = true; });
  const quality = () => {
    sim.applyQuality();
    const q = state.quality === 'baixa' ? 0 : state.quality === 'media' ? 1 : state.quality === 'alta' ? 2 : mobile ? 1 : 2, a = [12, 20, 27][q], b = [55, 80, 115][q];
    near2 = a * a; far2 = b * b;
    for (const t in models) models[t].lod.forEach((u, l) => { u.mesh.castShadow = q > 0 && l < 2; });
    for (const k in extra) extra[k].mesh.castShadow = q > 0;
    havoc.quality(q); wreck.mesh.castShadow = q > 0; debris.mesh.castShadow = false;
  };
  events.on('quality', () => { quality(); if (!wreck.on && state.phase !== 'crash') warm = 3; }); // the shaders change with the shadows: compile now, not at the next crash

  function resetAll() {
    wipe = false; hit = null; ctx.crashTarget = null; wreck.drop(); debris.clear(); havoc.clear();
    chase.respawn(); helis.clear(); sim.reset();
    prevS = state.s; prevX = state.x;
  }

  // ---- impact: the vehicle that was hit stays exactly where the machines touched ------------------
  const target = { x: 0, y: 0, z: 0, halfW: 0.9, halfL: 2.3, height: 1.5, type: 'sedan', dir: 1, kind: 'front' };
  let hit = null;
  function strike(c, d0, d1, l0, l1, H, W) {
    if (ctx.power?.active && (ctx.power.guard?.(uid(c)) ?? true)) { smash(c, ctx.power.kind); return; } // arcade: whatever is touched is destroyed, while the angel has energy for it
    const kind = hitInfo.side || (c.police && (d0 < 0 || Math.abs(state.speed - c.v) < 14)) ? 'side' : 'front', s = c.s, lat = c.lat, k = hitInfo.t; // a pursuer from behind only ever leans on the rider
    // at speed one frame covers metres: put it back at the moment of contact
    if (kind === 'front') { c.s = state.s + Math.sign(d0 + (d1 - d0) * k || 1) * H; c.lat = state.x + l0 + (l1 - l0) * k; }
    else c.lat = state.x + Math.sign(l0 + (l1 - l0) * k || 1) * Math.max(Math.abs(l1), W);
    hit = c; aim(kind); ctx.crashTarget = target;
    ctx.crash(kind);
    if (state.phase !== 'crash') { c.s = s; c.lat = lat; hit = null; return; }
    harm(c, kind);
  }

  const F = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0 };
  // ---- arcade power: targets for the guardian angel, and the destruction itself -----------------------------
  const havoc = createHavoc(scene, ctx, { atlas, mobile, uniforms, models, fx, debris, frameAt, F, extra, write });
  const uid = (c) => c.gen * 64 + c.id, slots = sim.pool.map(() => ({ id: 0, s: 0, lat: 0, x: 0, y: 0, z: 0, halfL: 2, halfW: 1, height: 1.5, type: '', police: false, barricade: false, d: 0 })), list = [];
  const gone = { id: 0, kind: '', x: 0, y: 0, z: 0, type: '', police: false, barricade: false, side: 0 };
  // nearest first; also whoever rides alongside or just behind. The array and its entries are reused: read them, do not keep them
  function targets(maxAhead = 160) {
    list.length = 0; if (state.phase !== 'riding') return list;
    for (const c of sim.pool) {
      const ds = c.s - state.s; if (!c.active || c.down || c.fade < 0 || c.vis < 0.3 || ds > maxAhead + c.halfL || ds < -6 - c.halfL) continue;
      const o = slots[c.id]; o.id = uid(c); o.s = c.s; o.lat = c.lat; o.x = road.x(c.s) + c.lat; o.y = road.y(c.s); o.z = -ds; o.halfL = c.halfL; o.halfW = c.halfW; o.height = c.H; o.type = c.type; o.police = c.police; o.barricade = c.block; o.v = c.v * c.dir; o.d = Math.abs(ds);
      let i = list.length; list.push(o); while (i > 0 && list[i - 1].d > o.d) { list[i] = list[i - 1]; i--; } list[i] = o;
    }
    return list;
  }
  function smash(c, kind) {
    if (!c.active || c.down || c.fade < 0 || state.phase !== 'riding') return false;
    havoc.take(c, kind);
    gone.id = uid(c); gone.kind = kind; gone.x = road.x(c.s) + c.lat; gone.y = road.y(c.s); gone.z = -(c.s - state.s); gone.type = c.type; gone.police = c.police; gone.barricade = c.block; gone.side = Math.sign(c.lat - state.x) || 1;
    c.active = false; chase.smashed(c); events.emit('destroyed', gone); return true;
  }
  const destroy = (id, kind) => { const c = sim.pool[id % 64]; return !!c && uid(c) === id && smash(c, kind || ctx.power?.kind || 'missil'); };
  quality();

  // ---- damage of the vehicle that was hit, in slow motion on the clock of the crash scene ----------
  const D = { s0: 0, s: 0, lat: 0, dir: 1, next: 0, h: 0.8, tall: false, side: false, body: null, flank: 1 };
  const BURST = [0, 0.3, 0.75, 1.3, 2.0, 2.9, 3.8];
  function harm(c, kind) {
    const along = (state.s - c.s) * c.dir, side = kind === 'side'; // rider's place in the vehicle's own frame (forward positive)
    let unit = c.type, off = 0; // which rigid body was struck, and where its centre lies
    if (c.type === 'truck') { const front = along > 2.8; unit = front ? 'tractor' : c.trailer; off = front ? 6 : -2.1; }
    if (c.yaw) { // parked across the road: struck on its flank
      const a = c.yaw, m = models[c.type], ds = state.s - c.s, dl = state.x - c.lat, rx = Math.sign(dl * Math.cos(a) - ds * Math.sin(a)) || 1, f = clamp(dl * Math.sin(a) + ds * Math.cos(a), -m.L / 2, m.L / 2);
      D.h = 0.7; D.tall = false; D.side = side; D.s0 = c.s; D.next = 0; D.dir = 1; D.flank = rx; D.s = c.s + Math.sign(ds) * c.halfL; D.lat = state.x; D.towards = Math.sign(ds) || -1; wreck.take(c, unit, m, rx * m.W / 2, D.h, -f, true); return;
    }
    const m = models[unit], x = clamp((state.x - c.lat) * c.dir, -m.W / 2, m.W / 2), f = clamp(along - off, -m.L / 2, m.L / 2);
    D.h = side ? 0.85 : m.H > 2.2 ? 1.05 : 0.8; D.tall = m.H > 2.2; D.side = side; D.s0 = c.s; D.next = 0; D.dir = c.dir; D.flank = Math.sign(x) || 1;
    D.s = side ? state.s + 0.3 : c.s + Math.sign(state.s - c.s) * c.halfL; D.lat = side ? c.lat + Math.sign(state.x - c.lat) * c.halfW : state.x; D.towards = Math.sign(state.s - c.s) || -1;
    wreck.take(c, unit, m, side ? Math.sign(x || 1) * m.W / 2 : x, D.h, side ? -f : -Math.sign(f || -1) * m.L / 2, side);
  }
  function suffer(real) {
    const t = state.phaseT, c = hit, u = wreck.uniforms, soft = D.side ? 0.75 : 1;
    // most of the metal folds at once, the rest keeps giving way while the shot lasts
    u.uDmg.value.x = soft * (0.62 * (1 - Math.exp(-t * 8)) + 0.38 * (1 - Math.exp(-t * 0.8)));
    u.uCrack.value = 0.16 + 0.34 * (1 - Math.exp(-t * 3)) + t * 0.16;
    // a short shove, then the body rocks on its springs
    if (!D.side) c.s = D.s0 - D.towards * 0.2 * (1 - Math.exp(-t * 2.4)); else c.lat += Math.sign(c.lat - state.x) * 0.03 * real * Math.exp(-t * 2);
    const rock = Math.exp(-t * 0.42) * Math.sin(t * 2.6 + 0.35), k = c.halfL > 3 ? 0.35 : 1;
    c.pitch = D.side ? 0 : 0.05 * k * rock * (D.towards * c.dir < 0 ? -1 : 1); c.roll = (D.side ? 0.075 * D.flank : 0.02 * Math.sin(t * 1.9)) * k * rock;
    const P = c.type === 'truck' && D.dir > 0 ? c.trailerPaint : c.paint, to = D.side ? 0 : D.towards;
    while (D.next < BURST.length && t >= BURST[D.next]) {
      const i = D.next++, big = i < 2 && !D.side, n = big ? 18 : D.side ? 5 : 8, lat = lerp(D.lat, c.lat, 0.4);
      debris.shards(D.s, lat, D.h, to * (1.6 - i * 0.15), D.side ? Math.sign(state.x - c.lat) * 2 : 0, n, big ? 4.2 : 2.4, P, i === 0 ? [2, 3, 4, 0, 1] : i < 4 ? [1, 1, 1, 0, 4] : [1, 0], big ? 0.1 : 0.075, 5);
      if (i < 3) debris.sparks(D.s, lat, D.h * 0.8, to * 2, 0, D.side ? 14 : 22, 5, 1.0);
      if (!D.side && (i === 1 || i === 3 || i === 5)) debris.smoke(D.s - to * 0.4, c.lat, D.h + 0.25, 0, 0, 2, 0.5, 3.5, 0.75, 0.2);
    }
  }
  function aim(kind) {
    const c = hit;
    const base = c.s;
    target.x = road.x(base) + c.lat; target.y = road.y(c.s); target.z = -(c.s - state.s);
    target.halfW = c.halfW; target.halfL = c.halfL; target.height = c.H; target.type = c.type; target.dir = c.dir; if (kind) target.kind = kind;
  }

  // ---- collision and near misses ---------------------------------------------------------------
  function contact() {
    const s = state.s, x = state.x, riding = state.phase === 'riding';
    const slope = Math.sqrt(1 + road.dx(s) ** 2); // the road is sheared in lat, so widths grow with heading
    // the bike's own footprint turns with it: heading is its angle to the road
    const h = Math.min(0.5, Math.abs(state.heading || 0)), bikeL = RIDER_L * Math.cos(h) + 0.1 * h, bikeW = RIDER_W * Math.cos(h) + 0.62 * Math.sin(h);
    for (const c of sim.pool) {
      if (!c.active || c.fade < 0 || c.down) continue; // a dissolving car can no longer hurt
      const d0 = c.prevS - prevS, d1 = c.s - s;
      if (Math.min(d0, d1) > 30 || Math.max(d0, d1) < -30) continue;
      const l0 = c.prevLat - prevX, l1 = c.lat - x;
      if (riding && sweptHit(d0, d1, l0, l1, (c.halfL - 0.08 + bikeL) / slope, (c.halfW - 0.04 + bikeW) * slope)) {
        strike(c, d0, d1, l0, l1, (c.halfL - 0.08 + bikeL) / slope, (c.halfW - 0.04 + bikeW) * slope);
        if (state.phase !== 'riding') return true;
        ctx.crashTarget = null; // the rider was invulnerable
        continue;
      }
      // the moment the two centres pass each other
      if (riding && !c.near && !c.police && d0 > 0 && d1 <= 0) {
        const k = d0 / (d0 - d1), lat = l0 + (l1 - l0) * k, gap = Math.abs(lat) / slope - c.halfW - RIDER_W, rel = state.speed - c.v * c.dir;
        if (gap < (c.dir < 0 ? 1.7 : 1.35) && rel > 11) { c.near = true; events.emit('nearMiss', { side: Math.sign(lat) || 1, speed: rel, gap: Math.max(0, gap) }); }
      }
    }
    return false;
  }

  // ---- drawing ---------------------------------------------------------------------------------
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
  function turn(a) { const c = Math.cos(a), n = Math.sin(a), x = F.fx, y = F.fy, z = F.fz; F.fx = x * c + F.rx * n; F.fy = y * c + F.ry * n; F.fz = z * c + F.rz * n; F.rx = F.rx * c - x * n; F.ry = F.ry * c - y * n; F.rz = F.rz * c - z * n; } // to the right
  const PX = (r, u, f) => F.x + F.rx * r + F.ux * u + F.fx * f, PY = (r, u, f) => F.y + F.ry * r + F.uy * u + F.fy * f, PZ = (r, u, f) => F.z + F.rz * r + F.uz * u + F.fz * f;

  // body on its springs: dives under braking, leans out of bends and lane changes; front wheels point where it is going
  function sprung(c, dt) {
    if (dt <= 0 || c.down) return;
    const heavy = c.halfL > 3.2, moto = c.type === 'moto' || c.type === 'policeMoto', acc = clamp((c.v - c.oldV) / dt, -14, 8), la = road.curvature(c.s) * c.dir * c.v * c.v + clamp((c.latV - c.oldLatV) / dt, -9, 9) * c.dir;
    c.oldV = c.v; c.oldLatV = c.latV;
    const steer = clamp(la * 0.028 + road.curvature(c.s) * c.dir * 18, -0.3, 0.3) * Math.min(1, 14 / (c.v + 4) + 0.35); c.steer += (steer - c.steer) * Math.min(1, dt * 7);
    if (moto) { c.pitch = c.roll = 0; return; }
    const w = heavy ? 5 : 8.5, z = heavy ? 0.24 : 0.3, bump = c.v > 3 ? Math.sin(c.s * 0.31 + c.id) * 0.0022 + Math.sin(c.s * 0.83 + c.id * 2) * 0.0014 : 0, h = Math.min(dt, 0.03);
    c.pitchV += ((acc * (heavy ? 0.0028 : 0.0052) + bump - c.pitch) * w * w - 2 * z * w * c.pitchV) * h; c.pitch += c.pitchV * h;
    c.rollV += ((la * (heavy ? 0.0075 : 0.0088) + bump * 0.8 - c.roll) * w * w - 2 * z * w * c.rollV) * h; c.roll += c.rollV * h;
    c.pitch = clamp(c.pitch, -0.07, 0.07); c.roll = clamp(c.roll, -0.09, 0.09);
  }

  function write(u, i, paint, vis, spin, brake, lights, ind, steer, pitch, roll, blur) {
    const e = u.mesh.instanceMatrix.array, o = i * 16;
    e[o] = F.rx; e[o + 1] = F.ry; e[o + 2] = F.rz; e[o + 3] = 0;
    e[o + 4] = F.ux; e[o + 5] = F.uy; e[o + 6] = F.uz; e[o + 7] = 0;
    e[o + 8] = -F.fx; e[o + 9] = -F.fy; e[o + 10] = -F.fz; e[o + 11] = 0;
    e[o + 12] = F.x; e[o + 13] = F.y; e[o + 14] = F.z; e[o + 15] = 1;
    u.paint.setXYZW(i, paint[0], paint[1], paint[2], vis); u.state.setXYZW(i, spin % 6.283185, brake, lights, ind); u.body.setXYZW(i, steer, pitch, roll, blur);
  }
  function put(type, paint, c, tail = false) {
    const m = models[type], dx = F.x - road.x(state.s) - state.x, d2 = dx * dx + F.z * F.z, behind = F.z > 7 ? 5 : 1; // mirrors are small: what is behind needs less
    const blur = (Math.abs(c.v / m.r) * simDt > 0.42 ? 1 : 0) + 2 * (c.id % 8), ind = c.police ? (c.down ? 0 : 0.3) : c.ind;
    if (wreck.on && wreck.owner === c && wreck.unit === type) {
      write(wreck, 0, paint, 1, c.spin / m.r, c.brake, c.lights, ind, c.steer, c.pitch, c.roll, blur); wreck.paint.needsUpdate = wreck.state.needsUpdate = wreck.body.needsUpdate = wreck.mesh.instanceMatrix.needsUpdate = true; wreck.mesh.visible = true; return;
    }
    let l = d2 * behind < near2 ? 0 : d2 * behind < far2 ? 1 : 2; while (l < 2 && m.lod[l].n >= m.lod[l].cap) l++;
    const u = m.lod[l]; if (u.n >= u.cap) return;
    write(u, u.n++, paint, fx.gain, c.spin / m.r, c.brake, c.lights, ind, tail ? 0 : c.steer, c.pitch, tail ? c.roll * 1.1 : c.roll, blur);
  }

  // a wrecked police vehicle: turned about its middle, resting on whatever part touches the ground
  const _e = new THREE.Euler(), _r = new THREE.Quaternion(), _b = new THREE.Matrix4(), _w = new THREE.Vector3();
  function fallen(c) {
    const w = c.w, moto = c.kind === 'moto', m = models[c.type], pivot = moto ? 0.5 : 0.62, cr = Math.abs(Math.cos(w.roll)), sr = Math.abs(Math.sin(w.roll)), up = moto ? 0.5 * cr * Math.max(0.3, Math.abs(Math.cos(w.tip))) + 0.36 * sr + 0.62 * Math.abs(Math.sin(w.tip)) : 0.62 * cr + 0.9 * sr + (Math.cos(w.roll) < 0 ? 0.2 * cr : 0);
    frameAt(c.s, c.lat, 1, 1, 0, 0, 0);
    _b.set(F.rx, F.ux, -F.fx, 0, F.ry, F.uy, -F.fy, 0, F.rz, F.uz, -F.fz, 0, 0, 0, 0, 1); _b.multiply(_m.makeRotationFromEuler(_e.set(w.tip, -w.yaw, -w.roll, 'YXZ')));
    const e = _b.elements; const y = F.y + w.h + up;
    F.rx = e[0]; F.ry = e[1]; F.rz = e[2]; F.ux = e[4]; F.uy = e[5]; F.uz = e[6]; F.fx = -e[8]; F.fy = -e[9]; F.fz = -e[10];
    F.x -= F.ux * pivot; F.z -= F.uz * pivot; F.y = y - F.uy * pivot;
    if (!moto) { put('police', c.paint, c); return; }
    const u = extra.bike; if (u.n < u.cap) write(u, u.n++, c.paint, fx.gain, c.spin / m.r, 0, c.lights, 0, 0.5 * Math.sin(w.t * 3) * Math.exp(-w.t), 0, 0, 0);
    // the officer, sitting up and sliding to a stop
    frameAt(w.rs, w.rl, 1, 1, 0, 0, 0); const a = w.ryaw, cs = Math.cos(a), sn = Math.sin(a), fx0 = F.fx, fz0 = F.fz, lean = -0.9;
    F.fx = fx0 * cs + F.rx * sn; F.fz = fz0 * cs + F.rz * sn; F.rx = F.rx * cs - fx0 * sn; F.rz = F.rz * cs - fz0 * sn;
    const cl = Math.cos(lean), sl = Math.sin(lean), ux = F.ux, uy = F.uy, uz = F.uz; F.ux = ux * cl + F.fx * sl; F.uy = uy * cl + F.fy * sl; F.uz = uz * cl + F.fz * sl; F.fx = F.fx * cl - ux * sl; F.fy = F.fy * cl - uy * sl; F.fz = F.fz * cl - uz * sl;
    const H = 0.88, B = 0.32; F.x += -F.ux * H + F.fx * B; F.z += -F.uz * H + F.fz * B; F.y += w.rh + 0.17 - F.uy * H + F.fy * B; const q = extra.officer; if (q.n < q.cap) write(q, q.n++, c.paint, fx.gain, 0, 0, 0, 0, 0, 0, 0, 0);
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
    const g0 = fx.gain; fx.gain *= clamp(Math.hypot(F.x - road.x(state.s) - state.x, F.z) / 11, 0.16, 1); strobes(m, c); fx.gain = g0; // alongside, the lamps must not blind the rider
  }
  function strobes(m, c) {
    if (c.type === 'policeMoto') { bikeLights(m); return; }
    const [hx, hy, hz] = m.bar, night = ctx.night, ph = (clock * 2.4) % 1, st = (clock * 14) % 1 > 0.35 ? 1 : 0.12;
    const L = ph < 0.5 ? FLASH_RED : FLASH_BLUE, q = ph < 0.5 ? -1 : 1, k = st * (0.55 + night * 0.6);
    const d = Math.abs(F.z), size = 1.5 * (1 + d * 0.012);
    fx.glow(PX(q * hx, hy, -hz), PY(q * hx, hy, -hz), PZ(q * hx, hy, -hz), size, L[0] * k, L[1] * k, L[2] * k);
    fx.glow(PX(q * 0.17, 0.38, 2.33), PY(q * 0.17, 0.38, 2.33), PZ(q * 0.17, 0.38, 2.33), size * 0.45, L[0] * k * 0.6, L[1] * k * 0.6, L[2] * k * 0.6);
    const g = st * (0.02 + night * 0.16); // wash on the asphalt around the car
    fx.pool(PX(q * 2.4, 0.06, 0), PY(q * 2.4, 0.06, 0), PZ(q * 2.4, 0.06, 0), F.fx, F.fy, F.fz, 8, 5.5, L[0] * g, L[1] * g, L[2] * g, 0);
  }

  // beacon behind the seat, and lamps alternating at the nose and the tail
  function bikeLights(m) {
    const night = ctx.night, ph = (clock * 2.4) % 1, st = (clock * 14) % 1 > 0.35 ? 1 : 0.12, L = ph < 0.5 ? FLASH_RED : FLASH_BLUE, q = ph < 0.5 ? -1 : 1, k = st * (0.5 + night * 0.6), size = 0.85 * (1 + Math.abs(F.z) * 0.016), [bx, by, bz] = m.bar;
    const b = ((clock * 3.1) % 1 < 0.45 ? 1 : 0.08) * (0.5 + night * 0.6); fx.glow(PX(bx, by, -bz), PY(bx, by, -bz), PZ(bx, by, -bz), size, FLASH_BLUE[0] * b, FLASH_BLUE[1] * b, FLASH_BLUE[2] * b);
    fx.glow(PX(q * 0.1, 0.97, 0.93), PY(q * 0.1, 0.97, 0.93), PZ(q * 0.1, 0.97, 0.93), size * 0.9, L[0] * k, L[1] * k, L[2] * k); fx.glow(PX(q * 0.09, 0.92, -1.05), PY(q * 0.09, 0.92, -1.05), PZ(q * 0.09, 0.92, -1.05), size * 0.7, L[0] * k * 0.7, L[1] * k * 0.7, L[2] * k * 0.7);
    const g = st * (0.02 + night * 0.12); fx.pool(PX(q * 1.2, 0.05, 0.5), PY(q * 1.2, 0.05, 0.5), PZ(q * 1.2, 0.05, 0.5), F.fx, F.fy, F.fz, 5, 3.6, L[0] * g, L[1] * g, L[2] * g, 0);
  }

  const eachUnit = (f) => { for (const t in models) for (const u of models[t].lod) f(u); for (const k in extra) f(extra[k]); }, zero = (u) => { u.n = 0; };
  function flush(u) { u.mesh.count = u.n; u.mesh.visible = u.n > 0; if (u.n) { u.mesh.instanceMatrix.needsUpdate = true; u.paint.needsUpdate = true; u.state.needsUpdate = true; u.body.needsUpdate = true; } }
  function draw() {
    eachUnit(zero); if (!warm) wreck.mesh.visible = false;
    fx.begin();
    const shade = 0.34 + 0.3 * Math.max(0, 1 - ctx.night);
    for (const c of sim.pool) {
      if (!c.active) continue;
      fx.gain = c.vis; sprung(c, simDt);
      if (c.down) {
        fallen(c); if (c.flash > 0) fx.glow(F.x, F.y + 0.7, F.z, (1.8 + Math.abs(F.z) * 0.07) * (c.flash / 0.35), 6, 3.6, 1.6);
        frameAt(c.s, c.lat, 1, 1, 0, 0, 0); fx.shadow(F.x, F.y + 0.03, F.z, F.fx, F.fy, F.fz, c.kind === 'moto' ? 1 : 2.2, c.kind === 'moto' ? 0.8 : 1.5, shade * 0.75 * Math.max(0, 1 - c.w.h * 0.5));
        continue;
      }
      if (c.type === 'truck') {
        // articulated: each unit rests on its own axles, the trailer cuts the corner like a real one
        frameAt(c.s + c.dir * 6.0, c.lat, c.dir, models.tractor.wb, c.latV, c.v, 0);
        put('tractor', c.paint, c); lamps(models.tractor, c, true, false);
        fx.shadow(PX(0, 0.03, 0), PY(0, 0.03, 0), PZ(0, 0.03, 0), F.fx, F.fy, F.fz, 3.4, 1.55, shade);
        frameAt(c.s - c.dir * 2.1, c.lat, c.dir, models[c.trailer].wb, c.latV * 0.5, c.v, 0);
        put(c.trailer, c.trailerPaint, c, true); lamps(models[c.trailer], c, false, true);
        fx.shadow(PX(0, 0.03, 0), PY(0, 0.03, 0), PZ(0, 0.03, 0), F.fx, F.fy, F.fz, 7.2, 1.6, shade);
        continue;
      }
      const m = models[c.type];
      frameAt(c.s, c.lat, c.dir, m.wb, c.latV * c.dir * c.dir, c.v, c.lean); if (c.yaw) turn(c.yaw);
      put(c.type, c.paint, c); lamps(m, c, true, true);
      if (c.police) lightbar(m, c);
      fx.shadow(PX(0, 0.03, 0), PY(0, 0.03, 0), PZ(0, 0.03, 0), F.fx, F.fy, F.fz, m.L / 2 + 0.25, m.W / 2 + 0.28, shade * (m.W < 1 ? 0.7 : 1));
    }
    havoc.draw(); chase.flares(fx, clock); fx.gain = 1;
    drawHeli(helis.cop, 'heliPolice'); drawHeli(helis.tv, 'heliNews');
    fx.discs.count = 0;
    for (const h of [helis.cop, helis.tv]) if (h.active && h.vis > 0.5) { _o.set(0, 1.82, 0.1).applyQuaternion(h.quat).add(h.pos); _m.compose(_o, h.quat, _one); fx.discs.setMatrixAt(fx.discs.count++, _m); }
    fx.discs.visible = fx.discs.count > 0; if (fx.discs.visible) fx.discs.instanceMatrix.needsUpdate = true;
    helis.lights(clock, ctx.night);
    debris.draw(state.phase === 'crash' ? realDt * 0.2 : simDt);
    fx.end();
    eachUnit(flush);
  }
  const _m = new THREE.Matrix4(), _one = new THREE.Vector3(1, 1, 1), _o = new THREE.Vector3(), HP = [0.88, 0.88, 0.88];
  function drawHeli(h, type) {
    if (!h.active) return;
    const u = models[type].lod[h.dist < 70 ? 0 : 1];
    _m.compose(h.pos, h.quat, _one); _m.toArray(u.mesh.instanceMatrix.array, 0);
    u.paint.setXYZW(0, HP[0], HP[1], HP[2], h.vis); u.state.setXYZW(0, 0, 0, Math.max(0.2, ctx.night), 0.3); u.body.setXYZW(0, 0, 0, 0, 0); u.n = 1;
  }

  const api = {
    targets, destroy, sim, chase, helis, havoc, models, meshes, fx, wreck, debris, // exposed for debugging
    update(_, dt, real = dt) {
      realDt = real; simDt = dt; if (warm && !--warm) wreck.drop(); else if (warm) wreck.warm(models.sedan); if (!havoc.ready) havoc.warm();
      // teleports (dev ?km=, game over) and respawns start from a clean road
      if ((wipe && state.phase !== 'crash') || Math.abs(state.s - prevS) > 150) resetAll();
      if (state.options) { sim.setLevel(state.options.transito); chase.setMode(state.options.policia); }
      sim.fades(real);
      const w = ctx.weather;
      const dark = ctx.night > 0.22 || w.rain > 0.25 || w.fog > 0.3 || w.snow > 0.25 || inTunnel(ctx.route.at(state.s + 40).stage.biome, state.s + 40) ? 1 : 0;
      ctx.lampsOn += (dark - ctx.lampsOn) * Math.min(1, dt * 1.5);
      clock = (clock + dt) % 3600;
      uniforms.uT.value = clock % 120; uniforms.uNight.value = ctx.night;
      // same haze as the atmosphere (its shared fog uniform when present); lamps carry further than paint
      const a = THREE.UniformsLib.fog.flSky?.value;
      fx.day.value = 0.12 + 0.88 * (1 - ctx.night);
      fx.fog.value = a && a[15] > 0.5 ? 0.6 * (a[3] + a[7] * Math.exp(Math.min(2.4, -road.y(state.s) * a[11]))) : 0.0006 + w.fog * 0.004;

      if (state.phase === 'crash') { // screen is going black: silence the chase, freeze the road
        if (chase.P.on) chase.stop(undefined, true);
        if (hit) { hit.active = true; hit.fade = hit.vis = 1; }
        police.heli = 0;
        if (hit) { suffer(real); aim(); }
      } else if (dt > 0) {
        sim.step(dt);
        chase.step(dt);
        // a police car that has just crashed shows its crushed nose
        if (wreck.on && wreck.owner.down && !wreck.owner.active) wreck.drop();
        for (const c of sim.cops) if (c.down === 1) { c.down = 2; if (c.kind === 'car' && c.active) { wreck.take(c, 'police', models.police, 0.35 * c.side, 0.7, -models.police.L / 2, false, false); wreck.uniforms.uDmg.value.x = 0.9; wreck.uniforms.uCrack.value = 0.75; } }
        helis.step(dt, chase.P, real);
        contact(); havoc.step(dt);
      }
      prevS = state.s; prevX = state.x;
      draw();
    },
  };
  ctx.traffic = api; return api;
}
