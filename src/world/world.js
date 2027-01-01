// Streaming world. Pools chunks around the rider, gathers what the camera can see into one InstancedMesh per
// prop type and level of detail, and drives water, clouds, landmarks and shared shader uniforms.
import * as THREE from 'three';
import { route, road } from '../core/road.js';
import { smooth, lerp, mod, rgb } from './util.js';
import { createMaterials, U } from './materials.js';
import { createProps } from './props.js';
import { Chunk, FarTile, L, FL } from './chunk.js';
import { Landmarks } from './landmarks.js';
import { waterLevel, BIOMES, tunnelSpan } from './biomes.js';
import { pickTier, Governor } from './quality.js';
import { bakeRelief } from './relief.js';

const REC = 23; // matrix 16 + colour 3 + extra 4

// ---- view volumes ---------------------------------------------------------------------------
// One frustum per camera and frame, shared by every mesh that culls itself while it is being drawn.
let stamp = 0;
const views = new Map(), _m = new THREE.Matrix4(), _b = new THREE.Box3();
function frustumOf(cam) {
  let v = views.get(cam); if (!v) views.set(cam, v = { f: new THREE.Frustum(), at: -1 });
  if (v.at !== stamp) { v.at = stamp; v.f.setFromProjectionMatrix(_m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth); }
  return v.f;
}

// all visible instances of one prop at one level of detail: [behind the rider (mirrors only) | near .. far]
class Batch {
  constructor(parent, geo, mat, o) { this.parent = parent; this.geo = geo; this.mat = mat; this.o = o; this.cap = 0; this.mesh = null; this.origin = 0; this.n = this.back = this.shade = 0; }
  reserve(n) {
    if (n <= this.cap) return;
    const cap = Math.ceil(Math.max(32, n * 1.4)); this.drop();
    const g = this.geo.clone(); // own geometry object: per-instance attributes differ
    if (this.o.extra) { this.ex = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.ex.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aB', this.ex); }
    const m = this.mesh = new THREE.InstancedMesh(g, this.mat, cap); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; // culled per instance in gather()
    m.castShadow = !!this.o.cast; m.receiveShadow = !!this.o.receive; this.cap = cap; this.parent.add(m);
    const main = this.o.camera; // other cameras look backwards: they only get the short prefix behind the rider
    m.onBeforeRender = (r, sc, cam) => { m.count = cam === main ? this.n : this.back; };
    m.onAfterRender = () => { m.count = this.n; };
    m.onBeforeShadow = () => { m.count = this.shade; };
    m.onAfterShadow = () => { m.count = this.n; };
  }
  drop() { if (this.mesh) { this.parent.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.dispose(); this.mesh = null; this.cap = 0; } }
  flush(n, back, shade, origin) {
    this.origin = origin; this.n = n; this.back = back; this.shade = shade; if (!this.mesh) return;
    this.mesh.count = n; this.mesh.visible = n > 0; if (!n) return;
    for (const [a, k] of [[this.mesh.instanceMatrix, 16], [this.mesh.instanceColor, 3], [this.o.extra ? this.ex : null, 4]]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, n * k); a.needsUpdate = true; }
  }
}

export function create(ctx) {
  const mobile = !!ctx.quality.mobile, { scene, state, camera } = ctx;
  let T = pickTier(state.quality, mobile);
  let relief = bakeRelief(ctx.renderer, T.detail ? 1024 : 512); U.uRelief.value = relief.texture;
  const M = createMaterials(T), root = new THREE.Group(); root.name = 'world'; scene.add(root);
  const gov = new Governor(); let clock = performance.now();
  const landmarks = new Landmarks(root, M, () => T);
  const jobs = [];

  // ---- everything whose size depends on the quality level -----------------------------------
  let props, chunks = [], fars = [], types = [], clouds = [], cg = null;
  const CELL = 96;
  // draw only the halves of a tile (left / right of the road) that the current camera can see
  const cullTile = (mesh, len, lod) => {
    mesh.frustumCulled = false;
    mesh.onBeforeRender = (r, sc, cam) => {
      const g = mesh.geometry, u = g.userData, f = frustumOf(cam), z = mesh.matrixWorld.elements[14]; let a = false, b = false;
      if (!mesh.userData.hidden) { _b.copy(u.box[0]); _b.min.z += z; _b.max.z += z; a = f.intersectsBox(_b); _b.copy(u.box[1]); _b.min.z += z; _b.max.z += z; b = f.intersectsBox(_b); }
      const h = u.full, c = lod && -z > lod ? 1 : 0; // far chunks use every other row
      if (c) g.setDrawRange(h * 2 + (a ? 0 : h / 2), ((a ? 1 : 0) + (b ? 1 : 0)) * h / 2); else g.setDrawRange(a ? 0 : h, ((a ? 1 : 0) + (b ? 1 : 0)) * h);
      mesh.userData.tris = g.drawRange.count / 3;
    };
  };
  function assemble() {
    jobs.length = 0;
    for (const c of chunks) { root.remove(c.group); c.road.geometry.dispose(); c.terrain.geometry.dispose(); c.extra.geometry.dispose(); }
    for (const f of fars) { root.remove(f.mesh); f.mesh.geometry.dispose(); }
    for (const q of types) { q.near.drop(); q.far?.drop(); }
    if (props) for (const k in props) { props[k].near.dispose(); props[k].far?.dispose(); }
    for (const c of clouds) root.remove(c); cg?.dispose();
    M.setTier(T); props = createProps(M, T, ctx.renderer);
    chunks = Array.from({ length: T.back + T.ahead + 1 }, () => { const c = new Chunk(M, T); root.add(c.group); cullTile(c.terrain, L, 480); return c; });
    fars = Array.from({ length: T.farN }, () => { const f = new FarTile(M, T); root.add(f.mesh); cullTile(f.mesh, FL, 0); return f; });
    types = Object.entries(props).map(([name, p]) => {
      p.near.computeBoundingSphere(); const bs = p.near.boundingSphere, leafy = p.mat === M.leaf;
      const near = new Batch(root, p.near, p.mat, { extra: p.extra, cast: p.shadow && T.cast, receive: !leafy, camera });
      const far = p.far ? new Batch(root, p.far, p.farMat || p.mat, { cast: false, receive: false, camera }) : null;
      return { name, p, near, far, rad: bs.radius + bs.center.length(), soft: p.nearDist === p.maxDist && leafy, nd: p.far ? p.nearDist : p.maxDist, md: p.maxDist, dirty: true, at: -1e9, yaw: 9 };
    });
    // sea of clouds, two shells snapped to their own grid
    cg = new THREE.PlaneGeometry(CELL * T.cn, CELL * T.cn, T.cn, T.cn); cg.rotateX(-Math.PI / 2);
    clouds = [M.cloud, M.cloudTop].slice(0, T.clouds).map((mat, i) => { const m = new THREE.Mesh(cg, mat); m.frustumCulled = false; m.renderOrder = 1 + i; m.visible = false; m.onBeforeRender = (r, sc, cam) => cg.setDrawRange(0, cam === camera ? Infinity : 0); root.add(m); return m; });
  }
  assemble();

  // water: rows follow waterLevel(s) so shorelines stay put while biomes change
  const WZ = [-700, -300, -100, 0, 100, 220, 360, 520, 700, 900, 1120, 1360, 1620, 1900, 2200, 2550, 2950, 3400, 3900, 4500, 5200, 5900], WX = [-5800, -3000, -1400, -600, -200, 0, 200, 600, 1400, 3000, 5800];
  const water = (() => {
    const W = WX.length, id = (j, i) => (WZ.length - 1 - j) * W + i, n = W * WZ.length, P = new Float32Array(n * 3), N = new Float32Array(n * 3), ix = [];
    for (let j = 0; j < WZ.length; j++) for (let i = 0; i < W; i++) { const k = id(j, i) * 3; P[k] = WX[i]; P[k + 2] = -WZ[j]; N[k + 1] = 1; }
    for (let j = 0; j < WZ.length - 1; j++) for (let i = 0; i < W - 1; i++) ix.push(id(j, i), id(j, i + 1), id(j + 1, i + 1), id(j, i), id(j + 1, i + 1), id(j + 1, i));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(ix); const m = new THREE.Mesh(g, M.water); m.frustumCulled = false; root.add(m); m.userData.id = id; return m;
  })();
  const DEEP = {}; for (const k in BIOMES) if (BIOMES[k].sea) DEEP[k] = [rgb(BIOMES[k].sea[0]), rgb(BIOMES[k].sea[1])];
  const dry = [rgb('#16343c'), rgb('#2c5c60')];

  // ---- streaming ----------------------------------------------------------------------------
  let lastS = null, sun = null;
  const cancel = (o) => { for (let i = jobs.length - 1; i >= 0; i--) if (jobs[i].o === o) jobs.splice(i, 1); };
  let wantC = null, wantF = null;
  const want = (s) => {
    const c0 = Math.floor(s / L) - T.back, f0 = Math.floor((s - 600) / FL); if (c0 === wantC && f0 === wantF) return; wantC = c0; wantF = f0;
    const need = new Set(); for (let i = c0; i <= c0 + T.back + T.ahead; i++) need.add(i);
    const free = []; for (const c of chunks) if (c.idx !== null && need.has(c.idx)) need.delete(c.idx); else free.push(c);
    for (const i of [...need].sort((a, b) => a - b)) { const c = free.pop(); if (!c) break; cancel(c); c.idx = i; c.ready = false; c.group.visible = false; jobs.push({ o: c, it: c.build(i) }); }
    const nf = new Set(); for (let i = 0; i < T.farN; i++) nf.add(f0 + i);
    const ff = []; for (const f of fars) if (f.idx !== null && nf.has(f.idx)) nf.delete(f.idx); else ff.push(f);
    for (const i of [...nf].sort((a, b) => a - b)) { const f = ff.pop(); if (!f) break; cancel(f); f.idx = i; f.ready = false; f.mesh.visible = false; jobs.push({ o: f, it: f.build(i) }); }
  };
  const run = (ms) => {
    const t = performance.now();
    while (jobs.length) { if (jobs[0].it.next().done) { jobs.shift(); for (const q of types) q.dirty = true; } if (performance.now() - t > ms) break; }
  };

  // ---- what the rider sees --------------------------------------------------------------------
  const cam4 = new THREE.Vector3(), PL = new Float64Array(16), fr = new THREE.Frustum(); let yaw = 0, tun = null, rx = 0;
  function look(s) {
    camera.updateWorldMatrix(true, false); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    fr.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    for (let i = 0; i < 4; i++) { const p = fr.planes[i]; PL[i * 4] = p.normal.x; PL[i * 4 + 1] = p.normal.y; PL[i * 4 + 2] = p.normal.z; PL[i * 4 + 3] = p.constant; } // four sides
    cam4.setFromMatrixPosition(camera.matrixWorld); const e = camera.matrixWorld.elements; yaw = Math.atan2(e[8], e[10]) + e[1] * 0.5 + camera.fov * 0.02;
    // deep inside a tunnel nothing beside it is visible
    tun = tunnelSpan(route.at(s).stage.biome, s, -14); rx = road.x(s);
  }
    function gather(q, s) {
    const origin = Math.floor(s / L) * L, { near, far, name, soft, rad } = q, k = gov.k, nd = q.nd * (0.5 + 0.5 * k), md = q.md * (0.35 + 0.65 * k); let nn = 0, nf = 0, bn = 0, bf = 0, sh = 0;
    if (name === 'snowbank' && sw[0] + sw[1] + sw[2] > 0.5) { near.flush(0, 0, 0, origin); q.dirty = false; q.at = s; q.yaw = yaw; return; } // melted
    const cast = near.o.cast, shadeS = s + 75, thin = k < 0.999 && (soft || (far && !near.o.extra)), back = Math.min(T.mirror, md);
    for (const pass of [0, 1]) {
      if (pass) { near.reserve(nn); if (far) far.reserve(nf); nn = nf = 0; }
      const nm = near.mesh, fm = far && far.mesh;
      for (let ci = 0; ci < order.length; ci++) {
        const c = order[ci], a = c.ready && c.inst[name]; if (!a || c.s0 > s + md || c.s0 + L < s - back) continue;
        const dz = c.s0 - origin, zs = s - c.s0;
        for (let j = 0; j < a.length; j += REC) {
          const ps = c.s0 - a[j + 14], d = ps - s; if (d < -back) continue; if (d > md) break;
          const h = a[j + 12] * 7.31, hf = h - Math.floor(h);
          if (thin && hf > k + 0.05) continue;
          if (soft && d > md * 0.45 && hf > 1.12 - (d / md - 0.45) * 1.6) continue;                      // plants thin out before they end
          if (tun && ps < tun.b && ps > tun.a) { const lx = a[j + 12] - road.x(ps); if (lx > 14 || lx < -14 || a[j + 13] > road.y(ps) + 9) continue; }
          let isFar = far && d > nd;
          if (d < -6) { // behind: mirrors, plus shadow casters right beside the bike
            const lx = a[j + 12] - rx; if (Math.abs(lx) > 16 - d * 0.6) continue;
            if (far && (d < -26 || !cast)) isFar = true;
            if (!pass) { if (isFar) bf++; else bn++; }
          } else {
            const x = a[j + 12], y = a[j + 13], z = a[j + 14] + zs, r = rad * Math.max(a[j], -a[j], Math.abs(a[j + 2]), a[j + 5], Math.abs(a[j + 8]), Math.abs(a[j + 10])) + 6 + d * 0.05;
            if (!(cast && d < 40)) { // sides of the view, with room for the bike to turn before the next refresh
              if (PL[0] * x + PL[1] * y + PL[2] * z + PL[3] < -r || PL[4] * x + PL[5] * y + PL[6] * z + PL[7] < -r || PL[8] * x + PL[9] * y + PL[10] * z + PL[11] < -r || PL[12] * x + PL[13] * y + PL[14] * z + PL[15] < -r) continue;
            }
          }
          if (!pass) { if (isFar) nf++; else { nn++; if (ps < shadeS) sh++; } continue; }
          const m = isFar ? fm : nm, i = isFar ? nf++ : nn++, D = m.instanceMatrix.array, o = i * 16;
          for (let e = 0; e < 16; e++) D[o + e] = a[j + e];
          D[o + 14] -= dz;
          const C = m.instanceColor.array; C[i * 3] = a[j + 16]; C[i * 3 + 1] = a[j + 17]; C[i * 3 + 2] = a[j + 18];
          if (!isFar && near.o.extra) { const E = near.ex.array; E[i * 4] = a[j + 19]; E[i * 4 + 1] = a[j + 20]; E[i * 4 + 2] = a[j + 21]; E[i * 4 + 3] = a[j + 22]; }
        }
      }
    }
    near.flush(nn, bn, sh, origin); if (far) far.flush(nf, bf, 0, origin);
    q.dirty = false; q.at = s; q.yaw = yaw;
  }

  const order = []; let cursor = 0;
  function refresh(s, all) {
    look(s); order.length = 0; for (const c of chunks) order.push(c); order.sort((a, b) => a.idx - b.idx);
    let left = all ? types.length : Math.ceil(types.length / 6);
    for (let i = 0; i < types.length && left > 0; i++) { const q = types[cursor = (cursor + 1) % types.length]; if (all || q.dirty || Math.abs(s - q.at) > 8 || Math.abs(yaw - q.yaw) > 0.03) { gather(q, s); left--; } }
    for (const q of types) { const a = q.near, b = q.far; if (a.mesh) a.mesh.position.z = s - a.origin; if (b && b.mesh) b.mesh.position.z = s - b.origin; }
    for (const c of chunks) c.terrain.userData.hidden = !!tun && c.s0 >= tun.a - 1 && c.s0 + L <= tun.b + 1;
  }

  const tmp = new THREE.Vector3();
  // seasons chosen on the dashboard: pure shader weights, so they cross-fade without rebuilding anything
  const SEASONS = ['primavera', 'verao', 'outono', 'inverno'], sw = [0, 0, 0, 0];
  const COLD = { serra: 0.55, coast_rio: 0.12, desert_atacama: 0.3, coast_california: 0.4, metro_ny: 0.95, fjord_norway: 1, alps_snow: 1, paris: 0.9, egypt: 0.08, himalaya: 1, japan: 0.9, brasil: 0.18 };
  let frost = 0;
  function seasons(q, dt) {
    const o = state.options || {}, want = SEASONS.indexOf(o.estacao), k = first ? 1 : 1 - Math.exp(-dt * 1.4); let same = true;
    for (let i = 0; i < 4; i++) { const t = i === want ? 1 : 0; if (Math.abs(sw[i] - t) < 0.004) sw[i] = t; else { sw[i] += (t - sw[i]) * k; same = false; } }
    U.uSeason.value.set(sw[0], sw[1], sw[2], sw[3]);
    const base = lerp(q.stage.weather.snow, q.next.weather.snow, q.blend), cold = lerp(COLD[q.stage.biome], COLD[q.next.biome], q.blend);
    const goal = Math.min(1, Math.max(o.clima === 'neve' ? 1 : 0, ((ctx.weather.snow || 0) - base) * 1.6, sw[3] * cold * 0.85, 0));
    if (first) frost = goal; else frost += Math.max(-0.10 * dt, Math.min(0.16 * dt, goal - frost)); // settles and melts over a few seconds
    U.uFrost.value = frost; first = false;
  }
  let first = true;
  function uniforms(s, dt, realDt) {
    const w = ctx.weather, storm = w.storm || 0;
    U.uRush.value = smooth(38, 108, state.speed) * (1 - 0.8 * (state.slowmo || 0));
    U.uTime.value = (U.uTime.value + dt) % 3600; U.uNight.value = ctx.night || 0; U.uWet.value = w.wetness || 0; U.uRain.value = w.rain || 0; U.uS.value = mod(s, 7680);
    U.uWind.value += (0.30 + 0.35 * (w.rain || 0) + 1.0 * storm + 0.25 * (w.snow || 0) - U.uWind.value) * Math.min(1, dt * 0.7);
    const q = route.at(s), a = BIOMES[q.stage.biome], b = BIOMES[q.next.biome];
    U.uSnow.value = (q.stage.biome === 'alps_snow' ? 1 - q.blend : 0) + (q.next.biome === 'alps_snow' ? q.blend : 0);
    const ca = a.clouds ? 1 - smooth(0.05, 0.75, q.blend) : 0, cb = b.clouds ? smooth(0.35, 1, q.blend) : 0, amt = Math.max(ca, cb);
    seasons(q, realDt);
    U.uCloudAmt.value = amt; U.uCloudY.value = a.clouds && ca >= cb ? a.clouds : b.clouds || -999;
    let last = Math.floor(s / L); for (const c of order) if (c.idx === last && c.ready) last++; // chunks ready without a gap
    U.uNearEnd.value = last * L - s - 1;
    for (const c of clouds) { c.visible = amt > 0.01; c.position.set(0, U.uCloudY.value, mod(s, CELL) - 1200); }
    if (!sun) scene.traverse((o) => { if (o.isDirectionalLight && (!sun || o.intensity > sun.intensity)) sun = o; });
    if (sun) U.uSunCol.value.copy(sun.color).multiplyScalar(sun.visible ? sun.intensity : 0);
    if (ctx.sunDir) U.uSunView.value.copy(tmp.copy(ctx.sunDir)).transformDirection(camera.matrixWorldInverse);
    // water
    const wet = (x) => { const r = route.at(x); return (BIOMES[r.stage.biome].water ? 1 : 0) + (BIOMES[r.next.biome].water && r.blend > 0 ? 1 : 0); };
    water.visible = !tun && wet(s) + wet(s + 2000) + wet(s + 5800) > 0;
    if (water.visible) {
      const P = water.geometry.attributes.position, C = water.geometry.attributes.color, W = WX.length;
      for (let j = 0; j < WZ.length; j++) {
        const x = s + WZ[j], r = route.at(x), y = waterLevel(x), da = DEEP[r.stage.biome] || dry, db = DEEP[r.next.biome] || da, k = water.userData.id(j, 0);
        for (let i = 0; i < W; i++) { P.array[(k + i) * 3 + 1] = y; const sh = Math.abs(WX[i]) < 250 ? 0.55 : 0; for (let e = 0; e < 3; e++) { const A = lerp(da[0][e], da[1][e], sh), B = lerp(db[0][e], db[1][e], sh); C.array[(k + i) * 3 + e] = lerp(A, B, r.blend); } }
      }
      P.needsUpdate = true; C.needsUpdate = true;
    }
  }

  function step(s, dt, sync, realDt = dt) {
    stamp++; want(s);
    if (sync) run(1e9); else run(jobs.length > 3 ? 4 : 1.8);
    for (const c of chunks) c.group.position.z = s - c.s0;
    for (const f of fars) if (f.ready) f.mesh.position.z = s - f.s0;
    landmarks.update(s, sync); refresh(s, sync); uniforms(s, dt, realDt);
  }
  // draw every material once behind the opening curtain so no shader compiles mid-ride
  let warm = null, warmN = 0;
  function warmUp() {
    if (warm) root.remove(warm); warm = new THREE.Group(); warmN = 0; root.add(warm);
    const add = (m) => { m.frustumCulled = false; m.scale.setScalar(1e-5); m.castShadow = m.receiveShadow = m.material === M.solid || m.material === M.building || m.material === M.leaf; warm.add(m); };
    for (const k of ['solid', 'hero', 'water', 'fall', 'cloud', 'cloudTop', 'peak']) add(new THREE.Mesh(props.hydrant.near, M[k]));
    const one = (k) => { const g = props[k].near.clone(); if (props[k].extra) g.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(4), 4)); return new THREE.InstancedMesh(g, props[k].mat, 1); };
    for (const k of ['rock', 'tree', 'building', 'board']) { const m = one(k); m.setMatrixAt(0, new THREE.Matrix4()); m.setColorAt(0, new THREE.Color(1, 1, 1)); add(m); }
  }
  warmUp(); step(state.s, 0, true); lastS = state.s;

  ctx.events?.on('option', ({ key }) => { if (key === 'estacao') setTimeout(() => { for (const x of types) if (x.name === 'snowbank') x.dirty = true; }, 900); });
  ctx.events?.on('quality', (q) => { const t = pickTier(q, mobile); gov.k = 1; gov.raises = 0; if (t === T) { for (const x of types) x.dirty = true; return; } T = t; assemble(); wantC = null; warmUp(); step(state.s, 0, true); });

  return {
    update(c, simDt, realDt) {
      const s = state.s, jump = Math.abs(s - lastS) > 400; lastS = s;
      const now = performance.now(), took = (now - clock) / 1000; clock = now;
      if (gov.step(took, state.quality === 'auto' || !state.quality)) for (const q of types) q.dirty = true;
      step(s, simDt, jump, realDt ?? simDt);
      if (warm && ++warmN > 8) { root.remove(warm); warm = null; }
    },
    // submitted to the main camera, counted from the lists (tests read renderer.info for the real thing)
    stats() { let draws = 0, tris = 0; root.traverseVisible((o) => { if (!o.isMesh) return; const g = o.geometry, n = o.userData.tris ?? (g.index ? g.index.count : g.attributes.position?.count || 0) / 3 * (o.isInstancedMesh ? o.count : 1); if (n) { draws++; tris += n; } }); return { draws, tris: Math.round(tris), jobs: jobs.length, tier: T.name, k: gov.k }; },
    root, gov, get types() { return types; }, get tier() { return T; },
  };
}
