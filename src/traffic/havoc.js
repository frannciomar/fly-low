// Arcade powers: what happens to a vehicle when it is destroyed. Six ways, one shader variant (see material.js), a small pool.
// Fragments move on the graphics card; here only the bodies, the halves and the lights around them are driven.
import * as THREE from 'three';
import { vehicleMaterial } from './material.js';
import { frag, bareBike } from './models.js';
import { EMBER as E } from './debris.js';

export const KINDS = { corte: 0, grito: 1, raio: 2, garra: 3, agua: 4, missil: 5 };
const LIFE = [1.7, 1.6, 1.15, 1.6, 1.7, 1.7]; // seconds on screen
const WATER = [0.62, 0.82, 0.92], HOT = [7, 2.7, 0.55], MOLTEN = [7, 2.0, 0.28], ASH = [6, 1.9, 0.35], VOLT = [2.6, 4.2, 10], FIELD = [4.2, 2.4, 9], SPRAY = [1.1, 1.35, 1.5], MAXR = 10, CAP = 8;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, rnd = (a, b) => a + Math.random() * (b - a);
const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

export function createHavoc(scene, ctx, { atlas, mobile, uniforms, models, fx, debris, frameAt, F, extra, write }) {
  const { road, state } = ctx, { material } = vehicleMaterial(atlas, mobile, null, uniforms), units = {}, todo = Object.keys(models).filter((t) => !t.startsWith('heli'));
  const attr = () => new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4).setUsage(THREE.DynamicDrawUsage);
  let shadows = !mobile, prime = 0;
  function build(type) {
    if (units[type]) return units[type];
    const geo = frag(type === 'moto' || type === 'policeMoto' ? bareBike(type) : models[type].lods[1].geo, models[type]);
    const mesh = new THREE.InstancedMesh(geo, material, CAP), u = { mesh, n: 0, cap: CAP, paint: attr(), state: attr(), body: attr(), fx: attr() };
    mesh.name = 'traffic-debris-havoc-' + type; mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false; mesh.castShadow = false; mesh.receiveShadow = shadows; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPaint', u.paint); geo.setAttribute('iState', u.state); geo.setAttribute('iBody', u.body); geo.setAttribute('iFx', u.fx);
    scene.add(mesh); return (units[type] = u);
  }
  // one model per frame after loading; drawn once with zero opacity so that nothing compiles or uploads in the middle of the action
  function warm() {
    const t = todo.pop() || (prime > 0 ? 'sedan' : ''); if (!t) return; const u = build(t); prime--;
    _m.makeTranslation(0, 1, -14); _m.toArray(u.mesh.instanceMatrix.array, 0); u.paint.setXYZW(0, 1, 1, 1, 0); u.fx.setXYZW(0, 1, 0, 0, 1); u.n = 1;
  }
  const pool = Array.from({ length: MAXR }, () => ({ on: false, kind: 0, t: 0, type: '', trailer: '', paint: [1, 1, 1], trailerPaint: [1, 1, 1], s: 0, lat: 0, h: 0, vs: 0, vl: 0, vh: 0, dir: 1, yaw0: 0, yaw: 0, pitch: 0, roll: 0, ry: 0, rp: 0, rr: 0, seed: 0, id: 0, W: 1.8, H: 1.5, L: 4.5, burst: false, next: 0, side: 0, away: 1, moto: false, police: false, blink: 0 }));
  let next = 0, live = 0;

  // a burst of small things out of the wreck r. They leave with its speed and the air holds them back, so they stream past the rider.
  // o: h0..h1 height, w half width, l half length of the source | out: speed away from the middle, up: [min, max], fwd: speed along the road
  const em = debris.embers, sq = (v) => v * v;
  function burst(r, kind, n, c, o) {
    const w = o.w ?? r.W * 0.4, l = o.l ?? Math.min(r.L, 9) * 0.45, h0 = o.h0 ?? 0.1, h1 = o.h1 ?? r.H, out = o.out ?? 8, up = o.up || [1, 9], fwd = o.fwd ?? 5, life = o.life ?? 0.8, size = o.size ?? 0.025;
    for (let i = em.some(n * (r.L > 6 ? 1.5 : 1)); i > 0; i--) {
      const a = rnd(-1, 1), k = rnd(0.65, 1.25);
      em.emit(kind, r.s + (o.ds || 0) + rnd(-l, l), r.lat + (o.dl || 0) + a * w, r.h + rnd(h0, h1), r.vs * (o.keep ?? 1) + rnd(-0.6, 1) * fwd, r.vl * 0.6 + (o.vl || 0) + Math.sign(a || 1) * out * sq(Math.random()) + rnd(-0.25, 0.25) * out, rnd(up[0], up[1]), life * rnd(0.45, 1.25), size * rnd(0.55, 1.5), c[0] * k, c[1] * k, c[2] * k, o.drag ?? 0.65);
    }
  }
  const H_ = (r) => r.H * 0.9, metal = (r) => r.paint.map((v) => 0.15 + v * 0.8);

  function take(c, kindName) {
    const k = KINDS[kindName] ?? 5, ds = c.s - state.s, dl = c.lat - state.x, r = pool[next = (next + 1) % MAXR], m = models[c.type === 'truck' ? 'tractor' : c.type], v = state.speed;
    const near = clamp(1 - Math.abs(ds) / 16, 0, 1), beside = Math.abs(dl) > c.halfW * 0.7 && ds < c.halfL + 3, away = Math.sign(dl) || (state.x > 0 ? -1 : 1);
    Object.assign(r, { on: true, kind: k, t: 0, type: c.type, trailer: c.trailer, s: c.s, lat: c.lat, h: 0, dir: c.dir, yaw0: c.yaw || 0, yaw: 0, pitch: 0, roll: 0, ry: 0, rp: 0, rr: 0, vh: 0, seed: Math.random(), id: c.id, W: m.W, H: c.type === 'truck' ? 3.9 : m.H, L: c.halfL * 2, burst: false, next: 0, side: beside ? away : 0, away, moto: c.kindMoto || c.type === 'moto' || c.type === 'policeMoto', police: c.police });
    for (let i = 0; i < 3; i++) { r.paint[i] = c.paint[i]; r.trailerPaint[i] = c.trailerPaint[i]; }
    // touching the rider: everything is thrown clear ahead of him or to the side, never into his eyes
    // farther away: hurled along the road so that it closes to about ten metres in three quarters of a second, hangs in view and then streams past
    r.vs = lerp(clamp(v - (ds - 9 - c.halfL) / 0.72, c.v * c.dir, v), beside ? v * 0.93 : v * 1.03 + 6, near * near);
    r.vl = beside ? away * 11 : near > 0.75 ? away * 3 : 0; if (!beside && ds < 7) r.s = state.s + 7 + c.halfL * 0.4; else if (beside) r.lat += away * 0.4;
    if (k === 3) { r.vh = 0; r.ry = rnd(2, 4) * away; r.rr = -away * rnd(3, 5) * c.dir; r.rp = rnd(-1.6, 1.6); }
    live = Math.max(live, LIFE[k] + 0.1);
    // first instant: loose pieces
    const s = r.s, lat = r.lat, h = r.H * 0.5, vs = r.vs, vl = r.vl, big = r.L > 6 ? 1.5 : 1, few = mobile ? 0.6 : 1, n = (q) => Math.ceil(q * big * few);
    const vs2 = vs * 0.985;
    if (k === 0) { // the blade: a curtain of white sparks out of the cut, molten steel thrown from it, smoke off the hot edge
      burst(r, E.spark, 150, HOT, { w: 0.10, out: 15, up: [-1, 13], fwd: 12, life: 0.95, size: 0.026 }); burst(r, E.spark, 50, HOT, { w: 0.05, h0: H_(r), h1: H_(r) + 0.2, out: 5, up: [9, 19], fwd: 6, life: 1.1, size: 0.022 }); // and a plume over the roof
      burst(r, E.drop, 46, MOLTEN, { w: 0.08, out: 7, up: [0, 7], fwd: 4, life: 1.5, size: 0.042 }); burst(r, E.ember, 44, ASH, { w: 0.5, out: 4, up: [1, 6], fwd: 5, life: 1.5, size: 0.022 }); burst(r, E.shard, 26, MOLTEN, { w: 0.2, out: 10, up: [2, 10], fwd: 8, life: 1.3, size: 0.085 });
      debris.comets(s, lat, h, vs, vl, em.some(4 * big), 9, HOT, 0.8); debris.shards(s, lat, h, vs, vl, n(10), 7, r.paint, [0, 1, 4], 0.15, 1.6); debris.smoke(s, lat, h, vs2, vl, n(6), 0.8, 1.2, 0.13, 0.5);
    } else if (k === 1) { // the scream: glass and panels to powder, blown forward; a wall of dust
      burst(r, E.shard, 110, [0.85, 0.95, 1.0], { out: 15, up: [0, 11], fwd: 24, life: 1.2, size: 0.05 }); burst(r, E.shard, 46, metal(r), { out: 12, up: [1, 12], fwd: 20, life: 1.3, size: 0.10 }); burst(r, E.spark, 46, HOT, { out: 13, up: [0, 9], fwd: 20, life: 0.7 }); burst(r, E.dust, 50, [0.42, 0.38, 0.33], { h1: 0.3, out: 14, up: [1, 6], fwd: 18, life: 0.9, size: 0.045 });
      debris.shards(s, lat, h, vs + 14, vl, n(26), 16, r.paint, [0, 1, 1, 2, 3, 4], 0.18, 1.7); debris.smoke(s, lat, 0.5, vs + 6, vl, n(7), 1.9, 1.0, 0.72, 0.34); debris.comets(s, lat, h, vs + 12, vl, em.some(3), 10, HOT, 0.3);
    } else if (k === 2) { // lightning: blue fire, metal boiling off the skin
      burst(r, E.spark, 150, VOLT, { out: 16, up: [0, 14], fwd: 12, life: 0.9, size: 0.024 }); burst(r, E.spark, 40, HOT, { out: 9, up: [1, 10], fwd: 8, life: 0.9 }); burst(r, E.drop, 34, VOLT, { out: 8, up: [1, 9], life: 1.3, size: 0.036 }); burst(r, E.ember, 40, ASH, { out: 4, up: [1, 7], life: 1.4, size: 0.022 });
      debris.comets(s, lat, h, vs, vl, em.some(4 * big), 10, VOLT, 0.7); debris.shards(s, lat, h, vs, vl, n(8), 8, [0.03, 0.03, 0.035], [0, 4], 0.15, 1.5); debris.smoke(s, lat, h, vs2, vl, n(4), 1.2, 1.1, 0.08, 0.45);
    } else if (k === 3) { // the claw bites: metal squeals, and the loose bits are drawn in by the field
      burst(r, E.spark, 90, HOT, { w: r.W * 0.5, out: 9, up: [0, 9], fwd: 6, life: 0.8 }); burst(r, E.spark, 40, FIELD, { out: 10, up: [1, 10], life: 0.9 });
      for (let i = em.some(54); i > 0; i--) { const q = rnd(0, 6.283), R = rnd(2.2, 4.2), v = -R / 0.34; em.emit(E.ember, s + rnd(-1.5, 1.5), lat + Math.cos(q) * R, h + 0.8 + Math.sin(q) * R * 0.7 + 0.6, vs, vl + Math.cos(q) * v, Math.sin(q) * v * 0.7, rnd(0.26, 0.36), rnd(0.02, 0.045), FIELD[0], FIELD[1], FIELD[2], 0.3); }
      debris.shards(s, lat, 0.4, vs, vl, n(10), 6, r.paint, [4, 1, 0], 0.13, 1.3); debris.smoke(s, lat, 0.3, vs2, vl, n(3), 0.9, 0.8, 0.5, 0.25);
    } else if (k === 4) { // the jet: a crown of water, and for an instant the sparks of steel being cut
      burst(r, E.water, 190, SPRAY, { w: r.W * 0.5, h0: r.H * 0.35, h1: r.H * 0.75, out: 15, up: [0, 12], fwd: 9, life: 1.1, size: 0.030, drag: 1.0 }); burst(r, E.spark, 44, HOT, { h0: r.H * 0.45, h1: r.H * 0.55, out: 12, up: [0, 8], life: 0.55 }); burst(r, E.shard, 20, metal(r), { out: 9, up: [2, 9], life: 1.3, size: 0.08 });
      debris.shards(s, lat, h, vs, vl, n(10), 7, r.paint, [0, 1, 4], 0.15, 1.6); debris.smoke(s, lat, h, vs2, vl, n(5), 1.5, 0.7, 1.0, 0.3);
    } else { // missiles: fire, steel and everything that burns
      burst(r, E.spark, 170, HOT, { out: 24, up: [1, 20], fwd: 18, life: 1.1, size: 0.030 }); burst(r, E.ember, 90, ASH, { out: 9, up: [2, 12], fwd: 9, life: 1.8, size: 0.030 }); burst(r, E.drop, 40, MOLTEN, { out: 12, up: [2, 12], fwd: 9, life: 1.5, size: 0.048 }); burst(r, E.shard, 44, MOLTEN, { out: 17, up: [3, 15], fwd: 14, life: 1.5, size: 0.11 });
      debris.comets(s, lat, h, vs + 3, vl, em.some(9 * big), 16, MOLTEN, 1, 1.5); debris.shards(s, lat, h, vs + 6, vl, n(18), 15, r.paint, [0, 4, 4, 1], 0.2, 1.8); debris.smoke(s, lat, h, vs * 0.95, vl, n(9), 2.2, 1.6, 0.09, 0.72);
    }
    r.acc = 0; r.puff = 0; ctx.struck = r; // the attack draws its light where the wreck goes (power/attacks.js)
    return r;
  }

  // what a wreck leaves behind while it is still in sight, so many a second
  function wake(r, t, k, dt) {
    r.acc += dt * 60 * em.few; const beat = Math.min(4, Math.floor(r.acc)); r.acc -= beat; r.puff += dt; const puff = r.puff > (mobile ? 0.10 : 0.055); if (puff) r.puff = 0;
    const L = Math.min(r.L, 9) * 0.45;
    for (let b = 0; b < beat; b++) {
      if (k === 0) { // both halves grind along the asphalt on their outer edge while the cut drips
        if (t < 1.25) for (const q of [-1, 1]) {
          const edge = r.lat + q * (r.W * 0.46 + 3.6 * t), cut = r.lat + q * (0.12 + 3.6 * t), low = Math.cos(Math.min(1.5, 0.12 + 0.35 * t + 1.7 * t * t));
          if (t > 0.10) for (let i = 0; i < 3; i++) em.emit(E.spark, r.s + rnd(-L, L), edge, 0.03, r.vs * rnd(0.72, 0.96), r.vl + q * rnd(-2, 6), rnd(0.5, 5.5), rnd(0.25, 0.65), rnd(0.014, 0.03), HOT[0], HOT[1], HOT[2], 1.1);
          if (Math.random() < 0.8 - t * 0.5) em.emit(E.drop, r.s + rnd(-L, L), cut, rnd(0.2, r.H) * low + 0.1, r.vs * 0.99, r.vl + q * rnd(0, 2.5), rnd(-1, 1.5), rnd(0.6, 1.2), rnd(0.02, 0.045), MOLTEN[0], MOLTEN[1], MOLTEN[2], 0.5);
          if (Math.random() < 0.35) em.emit(E.ember, r.s + rnd(-L, L), cut, rnd(0.2, r.H) * low + 0.1, r.vs * 0.97, r.vl + rnd(-1, 1), rnd(1, 3), rnd(0.6, 1.3), rnd(0.014, 0.026), ASH[0], ASH[1], ASH[2], 0.9);
        }
      } else if (k === 1) { if (t < 0.5) burst(r, E.shard, 2 / em.few, [0.8, 0.9, 1], { out: 7, up: [0, 5], life: 0.9, size: 0.045 }); }
      else if (k === 2) { if (t < 0.9) { burst(r, E.ember, 3 / em.few, ASH, { h0: 0.3, out: 2, up: [1, 5], life: 1.1, size: 0.020, keep: 0.98 }); if (Math.random() < 0.6) burst(r, E.spark, 2 / em.few, VOLT, { out: 7, up: [0, 8], life: 0.5, size: 0.02 }); } }
      else if (k === 3) { if (t < 0.2 || r.h < 0.3) burst(r, E.spark, 3 / em.few, t < 0.2 ? FIELD : HOT, { h1: 0.3, out: 6, up: [0, 6], life: 0.5, size: 0.022 }); }
      else if (k === 4) { if (t < 0.8) burst(r, E.water, 5 / em.few, SPRAY, { h0: r.H * 0.3, h1: r.H * 0.6, w: r.W * 0.5 + 2 * t, out: 7, up: [0, 6], life: 0.8, size: 0.032, keep: 0.97 }); }
      else if (t < 1.2) { burst(r, E.ember, 3 / em.few, ASH, { h0: 0.4, out: 3, up: [2, 8], life: 1.3, size: 0.026, keep: 0.98 }); if (Math.random() < 0.5) burst(r, E.spark, 2 / em.few, HOT, { out: 8, up: [2, 10], life: 0.6 }); }
    }
    if (!puff) return;
    if (k === 0 && t < 0.9) { const q = Math.random() < 0.5 ? -1 : 1; debris.smoke(r.s + rnd(-L, L), r.lat + q * (0.2 + 3.6 * t), r.H * 0.5 * (1 - t * 0.6), r.vs * 0.96, 0, 1, 0.6, 1.0, 0.15, 0.42); }
    else if (k === 2 && t < 0.9) debris.smoke(r.s, r.lat, r.H * 0.7, r.vs * 0.96, 0, 1, 0.9, 0.9, 0.06, 0.4);
    else if (k === 5 && t < 1.1) debris.smoke(r.s + rnd(-L, L), r.lat, r.H * 0.6, r.vs * 0.95, 0, 1, 1.3, 1.1, 0.06, 0.6);
  }

  function step(dt) {
    if (live <= 0) return; live -= dt;
    for (const r of pool) {
      if (!r.on) continue; r.t += dt; const t = r.t, k = r.kind;
      if (t > LIFE[k] || r.s < state.s - 30) { r.on = false; continue; }
      const drag = Math.exp(-(t < 0.55 ? 0 : 0.85) * dt); r.vs *= drag; r.vl *= Math.exp(-1.1 * dt);
      r.s += r.vs * dt; r.lat += r.vl * dt; if (r.s > state.s - 1) wake(r, t, k, dt);
      if (k === 3) { // held by the claw for an instant, then hurled over the edge of the road
        if (t < 0.2) { r.h += (1.7 - r.h) * Math.min(1, dt * 14); r.roll = Math.sin(t * 70) * 0.05; }
        else { if (!r.burst) { r.burst = true; r.vl = r.away * 34; r.vh = 9; burst(r, E.spark, 90, HOT, { out: 14, up: [0, 9], fwd: 8, life: 0.8 }); burst(r, E.spark, 40, FIELD, { out: 12, up: [0, 10], life: 0.8 }); burst(r, E.shard, 24, metal(r), { out: 10, up: [2, 9], life: 1.2, size: 0.09 }); debris.comets(r.s, r.lat, r.h + 0.6, r.vs, r.away * 9, em.some(4), 9, HOT, 0.7); } r.vh -= 13 * dt; r.h = Math.max(0, r.h + r.vh * dt); r.yaw += r.ry * dt; r.roll += r.rr * dt; r.pitch += r.rp * dt; }
      } else if (k === 4 && r.next < 3 && t > r.next * 0.13) { // the jet keeps tearing water out of the cut while the halves part
        r.next++; const q = mobile ? 7 : 12; debris.shards(r.s, r.lat, r.H * 0.55, r.vs + 5, r.vl, q, 11, WATER, [0], 0.055, 0.9); debris.smoke(r.s, r.lat, r.H * 0.5, r.vs * 0.96, r.vl, mobile ? 1 : 2, 1.3, 0.6, 1.0, 0.26);
      }
    }
  }

  const _m = new THREE.Matrix4(), _b = new THREE.Matrix4(), _r = new THREE.Matrix4(), _e = new THREE.Euler();
  // unit of record r with its centre at s; half: -1, 1 the two sides of a cut, 0 whole
  function put(r, type, paint, s, half, vis) {
    const u = build(type), m = models[type]; if (u.n >= CAP) return;
    frameAt(s, r.lat, r.dir, 1, 0, 0, 0);
    let px = 0, py = m.H * 0.45, dx = 0, up = r.h + py, yaw = r.yaw0 + r.yaw, pitch = r.pitch, roll = r.roll;
    if (half && r.kind === 4) { // sliced level: the top slides off one way, the bottom the other, both turning
      const t = r.t, w = r.away * r.dir, slow = r.L > 8 ? 0.6 : 1;
      if (half > 0) { py = m.H * 0.72; dx = w * (0.12 + 4.6 * t); roll = -w * Math.min(1.35, 2.6 * t * t) * slow; yaw += w * 0.5 * t * slow; up = Math.max(m.H * 0.24 + m.W * 0.3 * Math.abs(Math.sin(roll)), py + 0.06 + 1.6 * t - 5 * t * t); }
      else { py = m.H * 0.25; up = py; dx = -w * (0.05 + 3.4 * t); yaw -= w * 0.7 * t * slow; }
    } else if (half) { // each side falls outwards, its cut face turned to the rider
      const t = r.t, a = Math.min(1.5, 0.12 + 0.35 * t + 1.7 * t * t); px = half * m.W * 0.25; roll = -half * a; dx = half * (0.2 + 3.6 * t); yaw += half * r.dir * 0.32 * Math.min(1, t * 1.6) * (r.L > 8 ? 0 : 1); up = Math.cos(a) * py + Math.sin(a) * m.W * 0.27 + 0.6 * Math.max(0, t * (0.7 - t));
    } else if (r.kind === 3) up = r.h + Math.max(py * Math.abs(Math.cos(roll)), 0.5 * m.W * Math.abs(Math.sin(roll)));
    _b.set(F.rx, F.ux, -F.fx, 0, F.ry, F.uy, -F.fy, 0, F.rz, F.uz, -F.fz, 0, 0, 0, 0, 1); _b.multiply(_r.makeRotationFromEuler(_e.set(pitch, -yaw, roll, 'YXZ')));
    const e = _b.elements, ox = F.x + F.rx * (px + dx) + F.ux * up, oy = F.y + F.ry * (px + dx) + F.uy * up, oz = F.z + F.rz * (px + dx) + F.uz * up;
    F.rx = e[0]; F.ry = e[1]; F.rz = e[2]; F.ux = e[4]; F.uy = e[5]; F.uz = e[6]; F.fx = -e[8]; F.fy = -e[9]; F.fz = -e[10];
    F.x = ox - F.rx * px - F.ux * py; F.y = oy - F.ry * px - F.uy * py; F.z = oz - F.rz * px - F.uz * py;
    const i = u.n++; write(u, i, paint, vis, r.t * 20, 0, 0, 0, 0, 0, 0, 2 * (r.id % 8)); u.fx.setXYZW(i, r.kind, r.t, r.kind === 4 ? m.H * 0.5 : r.seed, half || r.dir);
  }
  function draw() {
    if (live > 0) for (const r of pool) {
      if (!r.on) continue;
      const t = r.t, k = r.kind, cut = k === 0 || k === 4, vis = smooth(LIFE[k], LIFE[k] - 0.35, t), truck = r.type === 'truck'; fx.gain = 1;
      for (let half = cut ? -1 : 0; half < 2; half += cut ? 2 : 9) {
        if (truck) { put(r, 'tractor', r.paint, r.s + r.dir * 6, half, vis); put(r, r.trailer, r.trailerPaint, r.s - r.dir * 2.1, half, vis); } else put(r, r.type, r.paint, r.s, half, vis);
        if (k === 4) { frameAt(r.s, r.lat + (half > 0 ? r.away * (0.12 + 4.6 * t) : -r.away * (0.05 + 3.4 * t)), r.dir, 1, 0, 0, 0); fx.shadow(F.x, F.y + 0.03, F.z, F.fx, F.fy, F.fz, r.L * 0.5, r.W * 0.55, (half > 0 ? 0.3 : 0.5) * vis); }
        if (k === 0 || k === 3) { frameAt(r.s, r.lat + (half ? half * r.dir * (r.W * 0.25 + 0.2 + 3.6 * t + r.H * 0.3 * Math.min(1, t * 1.4)) : 0), r.dir, 1, 0, 0, 0); fx.shadow(F.x, F.y + 0.03, F.z, F.fx, F.fy, F.fz, r.L * 0.52, r.W * (half ? 0.38 : 0.6), 0.5 * vis * Math.max(0, 1 - r.h * 0.12)); }
      }
      if (r.moto) rider(r);
      lights(r);
    }
    fx.gain = 1;
    for (const t in units) { const u = units[t], n = u.n; if (!n && !u.mesh.count) continue; u.mesh.count = n; u.mesh.visible = n > 0; if (n) { u.mesh.instanceMatrix.needsUpdate = u.paint.needsUpdate = u.state.needsUpdate = u.body.needsUpdate = u.fx.needsUpdate = true; } u.n = 0; }
  }
  // nobody is hurt: whoever rides is lifted off inside a bubble of light, carried to the verge and gone
  function rider(r) {
    const u = r.police ? extra.officer : extra.rider, t = r.t; if (t > 0.9 || u.n >= u.cap) return;
    const lat = r.lat + r.away * (1.2 + 13 * t), h = 0.3 + 6 * t - 2.2 * t * t; frameAt(r.s + 1.5 * t, lat, r.dir, 1, 0, 0, 0); F.y += h;
    write(u, u.n++, r.paint, smooth(0.9, 0.5, t), 0, 0, 0, 0, 0, 0, 0, 0);
    const a = 0.5 * smooth(0.9, 0.45, t); fx.glow(F.x, F.y + 1.05, F.z, 1.7, 0.35 * a, 0.75 * a, a);
  }

  function lights(r) {
    const t = r.t, k = r.kind, x = road.x(r.s) + r.lat, y = road.y(r.s), z = -(r.s - state.s), d = Math.abs(z), far = 1 + d * 0.01, L = Math.min(r.L, 9), H = r.H, night = ctx.night, amb = 0.25 + 0.75 * night;
    const pool_ = (R, a, cr, cg, cb) => { if (a > 0.01) fx.pool(x, y + 0.06, z, F.fx, F.fy, F.fz, R, R, cr * a, cg * a, cb * a, 0); };
    if (k === 0) { // the blade's trace, bottom to top
      const a = 0.45 * Math.max(0, 1 - t / 0.12); if (a > 0) { for (let i = 0; i < 7; i++) { const u = i / 6; fx.glow(x + (u - 0.5) * 0.7, y + 0.1 + u * (H + 0.7), z + L * 0.5 + 0.2, (0.5 + 0.5 * Math.sin(u * 3.14)) * far, 5 * a, (0.6 + 2.4 * a) * a, (0.5 + 1.8 * a) * a); } } pool_(5, a * amb, 1.2, 0.2, 0.15);
    } else if (k === 1) { // pressure rings running through it
      const a = Math.max(0, 1 - t / 0.35); if (a > 0) for (let i = 0; i < 10; i++) { const q = i / 10 * 6.283 + r.seed * 6, R = 0.8 + t * 17; fx.glow(x + Math.cos(q) * R, y + H * 0.5 + Math.max(-H * 0.45, Math.sin(q) * R * 0.7), z, 0.8 * far, 0.9 * a, 1.3 * a, 0.5 * a); }
    } else if (k === 2) { // arcs crawling over the body
      const a = smooth(1.0, 0.5, t) * (0.6 + 0.4 * Math.random()), f = Math.max(0, 1 - t / 0.12);
      for (let i = 0; i < 9; i++) { const q = r.seed * 90 + i * 2.4 + Math.floor(t * 34) * 1.7; fx.glow(x + Math.sin(q) * r.W * 0.6, y + H * (0.5 + 0.5 * Math.sin(q * 1.7)), z + Math.cos(q * 2.3) * L * 0.5, 0.85 * far, 1.6 * a, 2.4 * a, 6 * a); }
      if (f > 0) fx.glow(x, y + H * 0.5, z + L * 0.4, 2.6, 1.8 * f, 2.4 * f, 5 * f); pool_(6, a * amb * 0.6, 0.35, 0.5, 1.3); if (Math.random() < 0.25) debris.smoke(r.s, r.lat, H * 0.8, r.vs, 0, 1, 0.9, 0.8, 0.07, 0.35);
    } else if (k === 3) { // magnetic field: points circling the prey
      const a = smooth(1.2, 0.5, t); frameAt(r.s, r.lat, 1, 1, 0, 0, 0); for (let i = 0; i < 6; i++) { const q = i * 1.047 + t * 15, R = r.W * 0.75 + 0.35; fx.glow(x + Math.cos(q) * R, y + r.h + H * 0.5 + Math.sin(q) * (H * 0.5 + 0.3), z, 0.36 * far, 0.9 * a, 1.1 * a, 5 * a); } pool_(4.5, a * amb * 0.6 * Math.max(0, 1 - r.h * 0.2), 0.3, 0.35, 1.3);
    } else if (k === 4) { // a sheet of spray fanning out from the cut, drops falling back, wet shine on the asphalt
      const f = Math.max(0, 1 - t / 0.6), n = mobile ? 9 : 15, wide = r.W * 0.5;
      if (f > 0) for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n * 2 - 1, v = 0.5 + 0.5 * ((i * 0.618 + r.seed) % 1), c = 1 - u * u, X = x + u * (wide + 9 * v * t), Y = y + Math.max(0.2, H * 0.5 + (2 + 6 * c) * v * t - 5 * t * t), Z = z + L * 0.25 + (v - 0.75) * 2;
        fx.puff(X, Y, Z, (0.5 + 2.6 * Math.sqrt(t)) * (0.7 + 0.5 * v), 0.86, 0.95, 1.0, 0.42 * f);
        for (let j = 1; j < 4; j++) { const q = 1 + j * 0.22; fx.glow(x + (X - x) * q, y + H * 0.5 + (Y - y - H * 0.5) * q + 0.1 * j, Z, (0.022 + 0.022 * v) * far, 1.1 * f, 1.4 * f, 1.6 * f); } // drops running ahead of the mist
      }
      const g = Math.max(0, 1 - t / 0.1); if (g > 0) for (let i = -4; i < 5; i++) fx.glow(x + i * wide * 0.3, y + H * 0.5 - i * 0.05 * r.away, z + L * 0.5 + 0.2, 0.2 * r.W * far, 1.0 * g, 1.5 * g, 1.8 * g);
      pool_(5.5, smooth(1.2, 0.3, t) * 0.16, 0.45, 0.75, 0.95);
    }
    else { // fireball: white core, orange billows that rise and go out
      const f = Math.max(0, 1 - t / 0.13), a = Math.max(0, 1 - t / 0.6), slim = ctx.height > ctx.width ? 0.66 : 1; if (f > 0) fx.glow(x, y + H * 0.6, z + L * 0.3, 4.6, 5 * f, 3.4 * f, 1.6 * f);
      if (a > 0) for (let i = 0; i < 8; i++) { const q = i * 2.4 + r.seed * 6, R = slim * (0.5 + 5.2 * Math.sqrt(t)) * (0.45 + 0.55 * ((i * 0.37 + r.seed) % 1)); fx.glow(x + Math.cos(q) * R, y + H * 0.45 + Math.abs(Math.sin(q)) * R * 0.75 + t * 2.4, z + Math.sin(q * 1.3) * R * 0.6, slim * (1.2 + 3.2 * Math.sqrt(t)) * (0.75 + 0.4 * ((i * 0.61) % 1)), 3.4 * a, 1.15 * a * a, 0.2 * a * a); }
      pool_(11, a * a * amb, 2.6, 1.05, 0.25);
    }
  }
  return { take, step, draw, warm, pool, units, material, get ready() { return !todo.length && prime <= 0; }, quality(q) { shadows = q > 1 && !mobile; prime = 2; for (const t in units) units[t].mesh.receiveShadow = shadows; }, clear() { live = 0; for (const r of pool) r.on = false; for (const t in units) { units[t].mesh.visible = false; units[t].n = 0; } } };
}
