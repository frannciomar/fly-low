// Flying fragments, sparks and dust. Everything lives in road space (s, lat, h) so it stays on the road while the rider moves on.
import * as THREE from 'three';

const N = 90, S = 120, K = 40, G = 9.8;
const rnd = (a, b) => a + Math.random() * (b - a);
// kinds: 0 panel shard, 1 glass, 2 red lamp, 3 clear lamp, 4 black plastic
const COL = [null, [0.62, 0.72, 0.74], [0.55, 0.02, 0.02], [0.85, 0.87, 0.88], [0.02, 0.02, 0.022]];

export function createDebris(scene, ctx, fx) {
  const { road, state } = ctx;
  // an irregular folded sliver, seen from both sides
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, -0.35, 0.35, 0.05, -0.5, 0.1, 0.16, 0.05, 0.5, 0, 0.3, -0.15, 0.02, 0.5, -0.45, 0.05, 0.15]), 3)); g.setIndex([0, 2, 1, 1, 2, 3, 3, 2, 4, 4, 2, 5, 5, 2, 0]); g.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.25, side: THREE.DoubleSide, flatShading: true }), N);
  mesh.name = 'traffic-debris'; mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.setColorAt(0, new THREE.Color(1, 1, 1)); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage); scene.add(mesh);
  const make = (n) => Array.from({ length: n }, () => ({ t: 0, life: 0, s: 0, lat: 0, h: 0, vs: 0, vl: 0, vh: 0, size: 0, kind: 0, r: 1, g: 1, b: 1, ax: new THREE.Vector3(), w: 0, a: 0 }));
  const P = make(N), Q = make(S), D = make(K); let ip = 0, iq = 0, id = 0, live = 0;

  // velocities in m/s: base (vs along the road, vl across) plus a random burst
  function shards(s, lat, h, vs, vl, n, burst, paint, mix, size = 0.12, life = 4) {
    for (let i = 0; i < n; i++) {
      const p = P[ip = (ip + 1) % N], k = mix[(Math.random() * mix.length) | 0], c = COL[k] || paint;
      p.t = 0; p.life = life * rnd(0.7, 1.3); p.s = s + rnd(-0.25, 0.25); p.lat = lat + rnd(-0.5, 0.5); p.h = h + rnd(-0.3, 0.3);
      p.vs = vs + rnd(-1, 1) * burst; p.vl = vl + rnd(-1, 1) * burst * 0.6; p.vh = rnd(0.2, 1) * burst * 0.7; p.size = size * rnd(0.4, 1.5) * (k === 1 ? 0.5 : 1); p.kind = k; p.r = c[0]; p.g = c[1]; p.b = c[2];
      p.ax.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(); p.w = rnd(6, 22); p.a = rnd(0, 6);
    }
    live = Math.max(live, life * 1.4);
  }
  function sparks(s, lat, h, vs, vl, n, burst, life = 0.7) {
    for (let i = 0; i < n; i++) {
      const p = Q[iq = (iq + 1) % S]; p.t = 0; p.life = life * rnd(0.4, 1.4); p.s = s; p.lat = lat + rnd(-0.2, 0.2); p.h = h; p.vs = vs + rnd(-1, 1) * burst; p.vl = vl + rnd(-1, 1) * burst; p.vh = rnd(0.1, 1) * burst * 0.8; p.size = rnd(0.022, 0.055); p.r = rnd(0.75, 1.2);
    }
    live = Math.max(live, life * 1.5);
  }
  function smoke(s, lat, h, vs, vl, n, size, life, shade = 0.45, alpha = 0.4) {
    for (let i = 0; i < n; i++) { const p = D[id = (id + 1) % K]; p.t = 0; p.life = life * rnd(0.7, 1.3); p.s = s + rnd(-0.4, 0.4); p.lat = lat + rnd(-0.4, 0.4); p.h = h; p.vs = vs + rnd(-1.5, 1.5); p.vl = vl + rnd(-1, 1); p.vh = rnd(0.4, 1.3); p.size = size * rnd(0.7, 1.3); p.r = shade * rnd(0.85, 1.15); p.a = alpha; }
    live = Math.max(live, life * 1.4);
  }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  function draw(dt) {
    let n = 0; mesh.visible = false; if (live <= 0) return; live -= dt;
    for (const p of P) {
      if (p.t >= p.life) continue; p.t += dt;
      p.vh -= G * dt; p.s += p.vs * dt; p.lat += p.vl * dt; p.h += p.vh * dt; p.a += p.w * dt;
      if (p.h < 0.03) { p.h = 0.03; if (p.vh < -1) { p.vh *= -0.35; p.w *= 0.6; } else { p.vh = 0; p.w *= Math.exp(-8 * dt); } const f = Math.exp(-2.2 * dt); p.vs *= f; p.vl *= f; }
      const e = Math.max(0.03, Math.min(1, (p.life - p.t) * 3)) * p.size; _p.set(road.x(p.s) + p.lat, road.y(p.s) + p.h, -(p.s - state.s)); _q.setFromAxisAngle(p.ax, p.a); _s.set(e, e, e); _m.compose(_p, _q, _s); mesh.setMatrixAt(n, _m); mesh.setColorAt(n++, _c.setRGB(p.r, p.g, p.b));
    }
    for (const p of Q) {
      if (p.t >= p.life) continue; p.t += dt; p.vh -= G * dt; p.s += p.vs * dt; p.lat += p.vl * dt; p.h += p.vh * dt; if (p.h < 0.03) { p.h = 0.03; p.vh = Math.abs(p.vh) * 0.4; }
      const k = Math.max(0, 1 - p.t / p.life) ** 0.6, x = road.x(p.s) + p.lat, y = road.y(p.s) + p.h, z = -(p.s - state.s);
      for (let j = 0; j < 2; j++) { const u = j * 0.012; fx.glow(x - p.vl * u, y - p.vh * u, z + (p.vs - state.speed) * u, p.size * (1 + Math.abs(z) * 0.05) * (1 - j * 0.35), 7 * k * p.r, 3.4 * k * p.r, 0.9 * k); }
    }
    for (const p of D) {
      if (p.t >= p.life) continue; p.t += dt; const f = Math.exp(-1.4 * dt); p.vs *= f; p.vl *= f; p.s += p.vs * dt; p.lat += p.vl * dt; p.h += p.vh * dt;
      const u = Math.min(1, p.t / p.life); fx.puff(road.x(p.s) + p.lat, road.y(p.s) + p.h, -(p.s - state.s), p.size * (0.5 + 2.2 * Math.sqrt(u)), p.r, p.r, p.r * 1.02, p.a * Math.min(1, p.t * 9) * (1 - u) ** 1.4);
    }
    mesh.count = n; mesh.visible = n > 0; if (n) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; }
  }
  return { shards, sparks, smoke, draw, mesh, clear() { live = 0; mesh.visible = false; for (const L of [P, Q, D]) for (const p of L) p.t = p.life = 0; } };
}
