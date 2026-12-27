// Streaming world. Pools chunks around the rider, gathers their instances in one InstancedMesh per
// prop type and level of detail, and drives water, clouds, landmarks and shared shader uniforms.
import * as THREE from 'three';
import { route } from '../core/road.js';
import { smooth, lerp, mod, rgb } from './util.js';
import { createMaterials, U } from './materials.js';
import { createProps } from './props.js';
import { Chunk, FarTile, L, FL } from './chunk.js';
import { Landmarks } from './landmarks.js';
import { waterLevel, BIOMES } from './biomes.js';

const REC = 23; // matrix 16 + colour 3 + extra 4

// all visible instances of one prop at one level of detail
class Batch {
  constructor(parent, geo, mat, o) { this.parent = parent; this.geo = geo; this.mat = mat; this.o = o; this.cap = 0; this.mesh = null; this.origin = 0; this.n = 0; }
  reserve(n) {
    if (n <= this.cap) return;
    const cap = Math.ceil(Math.max(32, n * 1.4)); if (this.mesh) { this.parent.remove(this.mesh); this.mesh.dispose(); }
    const g = this.geo.clone(); // own geometry object: per-instance attributes differ
    if (this.o.extra) { this.ex = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.ex.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aB', this.ex); }
    if (this.mesh) this.mesh.geometry.dispose();
    const m = this.mesh = new THREE.InstancedMesh(g, this.mat, cap); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; m.castShadow = !!this.o.cast; m.receiveShadow = !!this.o.receive; m.matrixAutoUpdate = true; this.cap = cap; this.parent.add(m);
  }
  flush(n, origin) {
    this.origin = origin; this.n = n; if (!this.mesh) return;
    this.mesh.count = n; this.mesh.visible = n > 0; if (!n) return;
    for (const [a, k] of [[this.mesh.instanceMatrix, 16], [this.mesh.instanceColor, 3], [this.o.extra ? this.ex : null, 4]]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, n * k); a.needsUpdate = true; }
  }
}

export function create(ctx) {
  const mobile = !!ctx.quality.mobile, { scene, state } = ctx;
  const M = createMaterials(mobile), props = createProps(M);
  const root = new THREE.Group(); root.name = 'world'; scene.add(root);
  const BACK = mobile ? 1 : 2, AHEAD = mobile ? 9 : 10, FAR_N = 4;

  const chunks = Array.from({ length: BACK + AHEAD + 1 }, () => { const c = new Chunk(M, mobile); root.add(c.group); return c; });
  const fars = Array.from({ length: FAR_N }, () => { const f = new FarTile(M, mobile); root.add(f.mesh); return f; });
  const landmarks = new Landmarks(root, M);

  const types = Object.entries(props).map(([name, p]) => {
    const near = new Batch(root, p.near, p.mat, { extra: p.extra, cast: p.shadow, receive: p.mat !== M.leaf });
    const far = p.far ? new Batch(root, p.far, p.mat, { cast: false }) : null;
    const k = mobile && p.mat === M.leaf ? 0.8 : 1;
    return { name, p, near, far, nd: p.nearDist * k, md: p.far ? p.maxDist : (p.nearDist || p.maxDist) * k, dirty: true, at: -1e9 };
  });

  // water: rows follow waterLevel(s) so shorelines stay put while biomes change
  const WZ = [-700, -300, -100, 0, 100, 220, 360, 520, 700, 900, 1120, 1360, 1620, 1900, 2200, 2550, 2950, 3400, 3900, 4500, 5200, 5900], WX = [-5800, -3000, -1400, -600, -200, 0, 200, 600, 1400, 3000, 5800];
  const water = (() => {
    const g = new THREE.PlaneGeometry(1, 1, WX.length - 1, WZ.length - 1), P = g.attributes.position, N = g.attributes.normal;
    for (let j = 0; j < WZ.length; j++) for (let i = 0; i < WX.length; i++) { const k = (WZ.length - 1 - j) * WX.length + i; P.setXYZ(k, WX[i], 0, -WZ[WZ.length - 1 - (WZ.length - 1 - j)]); N.setXYZ(k, 0, 1, 0); }
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(P.count * 3), 3)); P.setUsage(THREE.DynamicDrawUsage);
    // rebuild the index explicitly: x right, z towards the horizon, facing up
    const ix = []; const W = WX.length; const id = (j, i) => (WZ.length - 1 - j) * W + i;
    for (let j = 0; j < WZ.length - 1; j++) for (let i = 0; i < W - 1; i++) ix.push(id(j, i), id(j, i + 1), id(j + 1, i + 1), id(j, i), id(j + 1, i + 1), id(j + 1, i));
    g.setIndex(ix); const m = new THREE.Mesh(g, M.water); m.frustumCulled = false; m.receiveShadow = false; root.add(m); m.userData.id = id; return m;
  })();
  const DEEP = {}; for (const k in BIOMES) if (BIOMES[k].sea) DEEP[k] = [rgb(BIOMES[k].sea[0]), rgb(BIOMES[k].sea[1])];
  const dry = [rgb('#16343c'), rgb('#2c5c60')];

  // sea of clouds, two shells snapped to their own grid
  const CELL = 96, CN = mobile ? 90 : 116;
  const cg = new THREE.PlaneGeometry(CELL * CN, CELL * CN, CN, CN); cg.rotateX(-Math.PI / 2);
  const clouds = [M.cloud, M.cloudTop].map((mat, i) => { const m = new THREE.Mesh(cg, mat); m.frustumCulled = false; m.renderOrder = 1 + i; m.visible = false; root.add(m); return m; });
  if (mobile) clouds.pop().removeFromParent();

  const jobs = []; let lastS = null, sun = null, fogCol = null;
  const want = (s) => {
    const c0 = Math.floor(s / L) - BACK, c1 = c0 + BACK + AHEAD, need = new Set(); for (let i = c0; i <= c1; i++) need.add(i);
    const free = []; for (const c of chunks) if (c.idx !== null && need.has(c.idx)) need.delete(c.idx); else free.push(c);
    for (const i of [...need].sort((a, b) => a - b)) { const c = free.pop(); if (!c) break; cancel(c); c.idx = i; c.ready = false; c.group.visible = false; jobs.push({ o: c, it: c.build(i) }); }
    const f0 = Math.floor((s - 600) / FL), nf = new Set(); for (let i = 0; i < FAR_N; i++) nf.add(f0 + i);
    const ff = []; for (const f of fars) if (f.idx !== null && nf.has(f.idx)) nf.delete(f.idx); else ff.push(f);
    for (const i of [...nf].sort((a, b) => a - b)) { const f = ff.pop(); if (!f) break; cancel(f); f.idx = i; f.ready = false; f.mesh.visible = false; jobs.push({ o: f, it: f.build(i) }); }
  };
  const cancel = (o) => { for (let i = jobs.length - 1; i >= 0; i--) if (jobs[i].o === o) jobs.splice(i, 1); };
  const run = (ms) => {
    const t = performance.now();
    while (jobs.length) { if (jobs[0].it.next().done) { jobs.shift(); for (const q of types) q.dirty = true; } if (performance.now() - t > ms) break; }
  };

  function gather(q, s) {
    const origin = Math.floor(s / L) * L, { near, far, nd, md, name } = q; let nn = 0, nf = 0;
    const s0 = s - (mobile ? 60 : 240), sN = s + nd, s1 = s + md;
    for (const pass of [0, 1]) {
      if (pass) { near.reserve(nn); if (far) far.reserve(nf); nn = nf = 0; }
      const nm = near.mesh, fm = far && far.mesh;
      for (const c of chunks) {
        const a = c.ready && c.inst[name]; if (!a || c.s0 > s1 || c.s0 + L < s0) continue;
        const dz = c.s0 - origin;
        for (let k = 0; k < a.length; k += REC) {
          const ps = c.s0 - a[k + 14]; if (ps < s0 || ps > s1) continue;
          const isFar = far && ps > sN; if (!pass) { if (isFar) nf++; else nn++; continue; }
          const m = isFar ? fm : nm, i = isFar ? nf++ : nn++, D = m.instanceMatrix.array, o = i * 16;
          for (let e = 0; e < 16; e++) D[o + e] = a[k + e];
          D[o + 14] -= dz;
          const C = m.instanceColor.array; C[i * 3] = a[k + 16]; C[i * 3 + 1] = a[k + 17]; C[i * 3 + 2] = a[k + 18];
          if (!isFar && near.o.extra) { const E = near.ex.array; E[i * 4] = a[k + 19]; E[i * 4 + 1] = a[k + 20]; E[i * 4 + 2] = a[k + 21]; E[i * 4 + 3] = a[k + 22]; }
        }
      }
    }
    near.flush(nn, origin); if (far) far.flush(nf, origin);
    q.dirty = false; q.at = s;
  }

  let cursor = 0;
  function refresh(s, all) {
    let left = all ? types.length : 4;
    for (let i = 0; i < types.length && left > 0; i++) { const q = types[(cursor + i) % types.length]; if (all || q.dirty || Math.abs(s - q.at) > 40) { gather(q, s); left--; if (!all) cursor = (cursor + i + 1) % types.length; } }
    for (const q of types) { for (const b of [q.near, q.far]) if (b && b.mesh) b.mesh.position.z = s - b.origin; }
  }

  const tmp = new THREE.Vector3(), view = new THREE.Matrix4();
  function uniforms(s, dt) {
    U.uTime.value = (U.uTime.value + dt) % 3600; U.uNight.value = ctx.night || 0; U.uWet.value = ctx.weather.wetness || 0; U.uS.value = mod(s, 1536);
    const q = route.at(s), a = BIOMES[q.stage.biome], b = BIOMES[q.next.biome];
    U.uSnow.value = (q.stage.biome === 'alps_snow' ? 1 - q.blend : 0) + (q.next.biome === 'alps_snow' ? q.blend : 0);
    const ca = a.clouds ? 1 - smooth(0.05, 0.75, q.blend) : 0, cb = b.clouds ? smooth(0.35, 1, q.blend) : 0, amt = Math.max(ca, cb);
    U.uCloudAmt.value = amt; U.uCloudY.value = a.clouds && ca >= cb ? a.clouds : b.clouds || -999;
    let last = 0; const c0 = Math.floor(s / L); for (let i = 0; i <= AHEAD; i++) { if (chunks.some((c) => c.idx === c0 + i && c.ready)) last = (c0 + i + 1) * L - s; else break; }
    U.uNearEnd.value = last - 1;
    for (const c of clouds) { c.visible = amt > 0.01; c.position.set(0, U.uCloudY.value, mod(s, CELL) - 1200); }
    if (!sun) scene.traverse((o) => { if (o.isDirectionalLight && (!sun || o.intensity > sun.intensity)) sun = o; });
    if (sun) U.uSunCol.value.copy(sun.color).multiplyScalar(sun.visible ? sun.intensity : 0);
    if (ctx.sunDir) { view.copy(ctx.camera.matrixWorldInverse); U.uSunView.value.copy(tmp.copy(ctx.sunDir)).transformDirection(view); }
    // water
    const wet = (x) => { const r = route.at(x); return (BIOMES[r.stage.biome].water ? 1 : 0) + (BIOMES[r.next.biome].water && r.blend > 0 ? 1 : 0); };
    water.visible = wet(s) + wet(s + 2000) + wet(s + 5800) > 0;
    if (water.visible) {
      const P = water.geometry.attributes.position, C = water.geometry.attributes.color, W = WX.length;
      for (let j = 0; j < WZ.length; j++) {
        const x = s + WZ[j], r = route.at(x), y = waterLevel(x), da = DEEP[r.stage.biome] || dry, db = DEEP[r.next.biome] || da, k = water.userData.id(j, 0);
        for (let i = 0; i < W; i++) { P.array[(k + i) * 3 + 1] = y; const sh = Math.abs(WX[i]) < 250 ? 0.55 : 0; for (let e = 0; e < 3; e++) { const A = lerp(da[0][e], da[1][e], sh), B = lerp(db[0][e], db[1][e], sh); C.array[(k + i) * 3 + e] = lerp(A, B, r.blend); } }
      }
      P.needsUpdate = true; C.needsUpdate = true;
    }
  }

  function step(s, dt, sync) {
    want(s);
    if (sync) run(1e9); else run(jobs.length > 3 ? 5 : 2.2);
    for (const c of chunks) c.group.position.z = s - c.s0;
    for (const f of fars) if (f.ready) f.mesh.position.z = s - f.s0;
    landmarks.update(s, sync); refresh(s, sync); uniforms(s, dt);
  }
  // draw every material once behind the opening curtain so no shader compiles mid-ride
  let warm = new THREE.Group(), warmN = 0; root.add(warm);
  {
    const add = (m) => { m.frustumCulled = false; m.scale.setScalar(1e-5); m.castShadow = m.receiveShadow = m.material === M.solid || m.material === M.building || m.material === M.leaf; warm.add(m); };
    const plain = props.rock.near;
    for (const k of ['solid', 'hero', 'water', 'fall', 'cloud', 'cloudTop']) add(new THREE.Mesh(plain, M[k]));
    add(new THREE.Mesh(fars[0].mesh.geometry, M.far));
    for (const k of ['rock', 'tree', 'building', 'board']) {
      const g = props[k].near.clone(); if (props[k].extra) g.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(4), 4));
      const m = new THREE.InstancedMesh(g, props[k].mat, 1); m.setMatrixAt(0, new THREE.Matrix4()); m.setColorAt(0, new THREE.Color(1, 1, 1)); add(m);
    }
  }
  step(state.s, 0, true); lastS = state.s;

  return {
    update(c, simDt) {
      const s = state.s, jump = Math.abs(s - lastS) > 400; lastS = s;
      step(s, simDt, jump);
      if (warm && ++warmN > 8) { root.remove(warm); warm = null; }
    },
    // counters for tests
    stats() { let draws = 0, tris = 0; root.traverseVisible((o) => { if (!o.isMesh) return; const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position?.count || 0) / 3 * (o.isInstancedMesh ? o.count : 1); if (n) { draws++; tris += n; } }); return { draws, tris: Math.round(tris), jobs: jobs.length }; },
    root, types,
  };
}
