// Crash cinematic. Every loose part carries its own trajectory in vertex attributes (see fracture() in geo.js and
// slotted() in themes.js), so nothing is created at the impact and a single uniform restores the bike.
// Times are state.phaseT, real seconds: cracks 1.2, screen shatters 2.2, plastic bursts .45 / 1.75 / 3.0,
// debris rushes in 3.4 to 5.0, visor breaks at 5.0, black at 5.2.
import * as THREE from 'three';
import { V, lerp, clamp, smooth, blob, lathe, Batch, setFrag } from './geo.js';
import { SLOT, slotted, crashUniform, wallUniform } from './themes.js';
import { glassPoint } from './chassis.js';

const rng = (s) => () => ((s = (s * 48271) % 2147483647) / 2147483647);
const BURSTS = [0.45, 1.75, 3.0];

/** Which parts come loose, and how. Returned to Batch.add for each part. */
export function breakRules(kind) {
  const q = rng(kind === 'body' ? 71 : 137);
  const fly = (c, out = 0.10) => { // mostly forwards and outwards with the bike's momentum, some up at the rider
    const back = q() < 0.42, s = Math.sign(c.x) || 1;
    return [s * (0.03 + q() * out) + (q() - 0.5) * 0.06, 0.02 + q() * 0.09, back ? 0.04 + q() * 0.10 : -0.05 - q() * 0.14];
  };
  return (key, size, c, tag) => {
    if (tag === 'reservoir') return { cells: 1, pivot: tag, rel: () => 1.95, vel: () => [-0.035, 0.085, 0.055], spin: 1.1 };
    if (kind === 'body') {
      if (key === 'paint') return { cells: Math.max(2, Math.min(13, Math.round(size / 0.05))), rel: () => BURSTS[Math.floor(q() * 3)] + q() * 0.3, vel: (p) => fly(p), spin: 0.5 + q() * 1.6 };
      if (key === 'carbon') return { cells: 4, rel: () => 0.95 + q() * 0.9, vel: (p) => fly(p, 0.16), spin: 1.4 };
      if (key === 'rubber') return { cells: 7, rel: () => 2.3 + q() * 0.6, vel: (p) => fly(p), spin: 0.8 };
      return { cells: 9, rel: () => 3.0 + q() * 0.4, vel: (p) => fly(p, 0.07), spin: 0.8 };
    }
    return size < 0.05 && q() < 0.62 ? { cells: 1, rel: () => 1.0 + q() * 2.3, vel: (p) => fly(p, 0.08), spin: 1 + q() * 3 } : null;
  };
}

function crackCanvas(size, seed, cx, cy, rays) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), q = rng(seed);
  g.lineCap = 'round'; const X = cx * size, Y = cy * size, angs = [], R = [0.045, 0.10, 0.17, 0.27, 0.40, 0.58, 0.85];
  const line = (pts, w, a) => { for (const [dx, col, k] of [[1.4, '#000', 0.45], [0, '#fff', 1]]) { g.strokeStyle = col; g.globalAlpha = a * k; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x + dx, y + dx) : g.moveTo(x + dx, y + dx))); g.stroke(); } };
  for (let i = 0; i < rays; i++) angs.push((i + q() * 0.7) / rays * Math.PI * 2);
  const at = (a, r) => [X + Math.cos(a) * r * size, Y + Math.sin(a) * r * size];
  angs.forEach((a) => { let t = a; const pts = [[X, Y]], end = 0.35 + q() * 1.0; for (let r = 0.03; r < end; r += 0.035 + q() * 0.04) { t += (q() - 0.5) * 0.13; pts.push(at(t, r)); if (q() < 0.16) { const b = t + (q() - 0.5) * 1.3, e = at(t, r); line([e, [e[0] + Math.cos(b) * size * 0.1, e[1] + Math.sin(b) * size * 0.1]], size / 900, 0.6); } } line(pts, size / (420 + q() * 500), 0.95); });
  R.forEach((r) => { for (let i = 0; i < rays; i++) if (q() < 0.72 - r * 0.45) { const a = angs[i], b = angs[(i + 1) % rays] + (i === rays - 1 ? Math.PI * 2 : 0), k = r * (0.85 + q() * 0.3); line([at(a, k), at((a + b) / 2, k * 0.95), at(b, r * (0.85 + q() * 0.3))], size / 900, 0.75); } });
  const f = g.createRadialGradient(X, Y, 0, X, Y, size * 0.05); f.addColorStop(0, 'rgba(255,255,255,0.95)'); f.addColorStop(0.5, 'rgba(230,240,245,0.5)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.globalAlpha = 1; g.fillStyle = f; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}
const crackMaterial = (map, x, y) => new THREE.ShaderMaterial({ // cracks run outwards from the point of impact
  uniforms: { map: { value: map }, uHit: { value: new THREE.Vector2(x, y) }, uGrow: { value: 0 }, uAmb: { value: 1 } }, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3,
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D map; uniform vec2 uHit; uniform float uGrow, uAmb; varying vec2 vUv; void main(){ vec4 c = texture2D(map, vUv); c.a *= smoothstep(uGrow, uGrow - 0.05, distance(vUv, uHit)) * step(0.001, uGrow); gl_FragColor = vec4(c.rgb * uAmb, c.a); }',
});

export function createWreck(ctx, mats, camera) {
  const amb = { value: 1 };
  const shardMat = slotted(new THREE.MeshPhysicalMaterial({ color: 0xa9c9c6, vertexColors: true, roughness: 0.04, metalness: 0, transparent: true, opacity: 1, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 2.4, flatShading: true, specularIntensity: 1 }), (s) => {
    // clear faces that flash as they turn, bright cut edges (vertex colour)
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float fr = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.5);
      float sp = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
      diffuseColor.a = clamp(0.20 + fr * 0.60 + sp * 0.7 + vColor.r * 0.22, 0.0, 0.92);
#include <opaque_fragment>`);
  });
  const liquidMat = slotted(new THREE.MeshPhysicalMaterial({ color: 0xc27a1c, vertexColors: true, roughness: 0.03, clearcoat: 1, transparent: true, opacity: 0.82, envMapIntensity: 1.8 }));
  const dashCrack = crackCanvas(512, 9, 0.62, 0.42, 13), mirrorCrack = crackCanvas(256, 31, 0.4, 0.5, 9), visorCrack = crackCanvas(1024, 77, 0.53, 0.47, 23);
  const glassCracks = new THREE.ShaderMaterial({
    uniforms: { uGrow: { value: 0 }, uAmb: amb }, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    vertexShader: 'attribute float dist; varying float vD; void main(){ vD = dist; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uGrow, uAmb; varying float vD; void main(){ if (vD > uGrow) discard; gl_FragColor = vec4(vec3(0.88, 0.95, 1.0) * uAmb, 0.72); }',
  });
  const sparkMat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: -1 }, uAsp: { value: 1 } }, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 vel; attribute vec4 seed; uniform float uT, uAsp; varying float vK, vS;
      vec4 at(float t){ return projectionMatrix * modelViewMatrix * vec4(position + vel * t + vec3(0.0, -0.10, 0.0) * t * t, 1.0); }
      void main(){ float life = 0.5 + seed.x * 0.9, t = uT - seed.y * 4.4, n = floor(t / life); t = mod(t, life); vS = seed.w; vK = 1.0 - t / life;
        vec4 a = at(max(0.0, t - seed.w * 0.07)), b = at(max(0.0, t - seed.w * 0.07) + 0.01); vec2 d = normalize((b.xy / b.w - a.xy / a.w) * vec2(uAsp, 1.0) + 1e-5);
        a.xy += vec2(-d.y / uAsp, d.x) * seed.z * 0.0042 * (0.3 + vK) * a.w; if (uT < seed.y * 4.4 || uT > 4.9 || a.w < 0.1) a = vec4(2.0, 2.0, 2.0, 1.0); gl_Position = a; }`,
    fragmentShader: 'varying float vK, vS; void main(){ gl_FragColor = vec4(mix(vec3(1.0, 0.28, 0.04), vec3(1.0, 0.86, 0.5), vK) * 2.2 * vK, (1.0 - vS) * vK + 0.05); }',
  });

  // ---- windshield: radial web of cells round the impact, as thin prisms ----
  function web() {
    const q = rng(1234), U = 0.56, W = 0.55, rings = [0, 0.045, 0.10, 0.165, 0.245, 0.34, 0.46, 0.62, 0.95], n = 20, node = [];
    rings.forEach((r, i) => { node.push(Array.from({ length: n }, (_, k) => { const a = (k + (q() - 0.5) * 0.55 + (i & 1) * 0.35) / n * Math.PI * 2, rr = i ? r * (0.86 + q() * 0.28) : 0; return [clamp(U + Math.cos(a) * rr * 0.72, 0, 1), clamp(W + Math.sin(a) * rr, 0, 1)]; })); });
    const cells = [];
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < n; k++) {
      const c = [node[i][k], node[i][(k + 1) % n], node[i + 1][(k + 1) % n], node[i + 1][k]].slice(i ? 0 : 1), area = Math.abs(c.reduce((s, p, j) => { const r = c[(j + 1) % c.length]; return s + p[0] * r[1] - r[0] * p[1]; }, 0)) / 2;
      if (area > 0.00025) { if (c.length === 4 && q() < 0.5) cells.push([c[0], c[1], c[2]], [c[0], c[2], c[3]]); else cells.push(c); }
    }
    return { cells: cells.sort(() => q() - 0.5), U, W };
  }
  const w = web();
  function glassGeometries(bodyX) {
    const q = rng(55), pos = [], col = [], frag = [], vel = [], cp = [], cd = [], P = V(0, 0, 0), C0 = V(0, 0, 0); glassPoint(w.U * 2 - 1, w.W, C0); C0.x *= bodyX;
    for (const c of w.cells) {
      const f = c.map(([u, v]) => { glassPoint(u * 2 - 1, v, P); return V(P.x * bodyX, P.y, P.z); }), m = f.reduce((s, p) => s.add(p), V(0, 0, 0)).divideScalar(f.length);
      const N = V(0, 0, 0).crossVectors(f[1].clone().sub(f[0]), f[2].clone().sub(f[0])).normalize().multiplyScalar(0.0009), a = f.map((p) => p.clone().add(N)), b = f.map((p) => p.clone().sub(N));
      const d = m.clone().sub(C0), rel = 1 + 2.2 + d.length() * 0.9 + q() * 0.12, back = q() < 0.6; d.normalize();
      const v = [d.x * (0.05 + q() * 0.10) + (q() - 0.5) * 0.03, d.y * 0.07 + 0.01 + q() * 0.05, back ? 0.06 + q() * 0.15 : -0.04 - q() * 0.10], spin = 0.35 + q() * 1.5;
      const tri = (x, y, z, k) => { for (const p of [x, y, z]) { pos.push(p.x, p.y, p.z); col.push(k, k, k); frag.push(m.x, m.y, m.z, rel); vel.push(...v, spin); } };
      for (let i = 1; i < f.length - 1; i++) { tri(a[0], a[i], a[i + 1], 0.05); tri(b[0], b[i + 1], b[i], 0.05); }
      f.forEach((_, i) => { const j = (i + 1) % f.length; tri(a[i], b[i], b[j], 1); tri(a[i], b[j], a[j], 1); });
      c.forEach((p, i) => { // crack line along each cell edge
        const r = c[(i + 1) % c.length], A = f[i], B = f[(i + 1) % f.length], s = B.clone().sub(A).cross(N).normalize().multiplyScalar(0.0005 + q() * 0.0004), o = N.clone().multiplyScalar(0.7), dA = Math.hypot((p[0] - w.U) / 0.72, p[1] - w.W), dB = Math.hypot((r[0] - w.U) / 0.72, r[1] - w.W);
        for (const [x, sg, dd] of [[A, 1, dA], [A, -1, dA], [B, 1, dB], [A, -1, dA], [B, -1, dB], [B, 1, dB]]) { cp.push(x.x + s.x * sg + o.x, x.y + s.y * sg + o.y, x.z + s.z * sg + o.z); cd.push(dd); }
      });
    }
    const F = (x, n) => new THREE.BufferAttribute(new Float32Array(x), n), g = new THREE.BufferGeometry(), k = new THREE.BufferGeometry();
    g.setAttribute('position', F(pos, 3)); g.setAttribute('color', F(col, 3)); g.setAttribute('frag', F(frag, 4)); g.setAttribute('fragV', F(vel, 4)); g.setAttribute('slot', F(new Array(pos.length / 3).fill(0), 1)); g.setAttribute('uv', F(new Array(pos.length / 3 * 2).fill(0), 2)); g.computeVertexNormals();
    k.setAttribute('position', F(cp, 3)); k.setAttribute('dist', F(cd, 1)); return [g, k];
  }

  // ---- loose bits: each batch is one draw call ----
  function swarm(seed, n, make, place) {
    const q = rng(seed), b = new Batch();
    for (let i = 0; i < n; i++) { const p = place(q, i); b.add('x', setFrag(make(q), p.at, p.rel, p.vel, -p.spin), { p: p.at, r: [q() * 6, q() * 6, q() * 6] }, p.color); }
    return b;
  }
  const chip = (q) => { const s = 0.003 + q() * q() * 0.012, g = new THREE.TetrahedronGeometry(s); g.scale(1, 0.35 + q() * 0.4, 0.25); return g; };
  const screw = () => lathe([[0, 0.004], [0.0034, 0.004], [0.0034, 0.001], [0.0016, 0.001], [0.0016, -0.011], [0, -0.012]], 8, 0.4);
  const front = (q, s = 1) => [(q() - 0.5) * 0.46 * s, -0.12 - q() * 0.16, -0.62 - q() * 0.22];

  const group = new THREE.Group(), face = new THREE.Group(); group.name = 'wreck'; face.name = 'visor'; camera.add(face);
  const add = (g, m, parent, order = 0) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; parent.add(o); return o; };
  const swarms = [];
  const addSwarm = (b, m, order) => { const [o] = b.build(group, { x: m }); o.frustumCulled = false; o.renderOrder = order || 0; swarms.push(o); };
  const tints = [SLOT.body, SLOT.tank, SLOT.accent, SLOT.under, SLOT.housing];
  addSwarm(swarm(3, 90, chip, (q, i) => ({ at: front(q), rel: BURSTS[i % 3] + q() * 0.25, vel: [(q() - 0.5) * 0.34, 0.02 + q() * 0.16, q() < 0.55 ? 0.08 + q() * 0.16 : -0.1 * q()], spin: 1 + q() * 5, color: { slot: tints[i % 5] } })), mats.paint);
  addSwarm(swarm(8, 26, screw, (q) => ({ at: front(q, 0.8), rel: 0.5 + q() * 2.7, vel: [(q() - 0.5) * 0.22, 0.03 + q() * 0.12, 0.05 + q() * 0.12], spin: 2 + q() * 5, color: 0xc4c8cc })), mats.metal);
  addSwarm(swarm(17, 150, (q) => new THREE.TetrahedronGeometry(0.0016 + q() * q() * 0.006), (q) => { const P = V(0, 0, 0); glassPoint((q() - 0.45) * 1.3, 0.2 + q() * 0.7, P); return { at: P.toArray(), rel: 2.2 + q() * 0.25, vel: [(q() - 0.5) * 0.30, (q() - 0.3) * 0.16, 0.05 + q() * 0.26], spin: 1 + q() * 5, color: 0x9a9a9a }; }), shardMat, 8);
  addSwarm(swarm(29, 34, (q) => { const s = 0.0016 + q() * q() * 0.0065; return blob(s, s * (0.8 + q() * 0.5), s, { n: 2, m: 2, nu: 10, nv: 7 }); }, (q) => ({ at: [0.17 + (q() - 0.5) * 0.02, -0.21 + (q() - 0.5) * 0.02, -0.47], rel: 2.0 + q() * 0.7, vel: [-0.02 - q() * 0.13, 0.03 + q() * 0.13, 0.02 + q() * 0.12], spin: 0.4, color: 0xffffff })), liquidMat, 7);
  { // sparks off the asphalt
    const q = rng(91), n = 150, p = [], v = [], s = [], ix = [];
    for (let i = 0; i < n; i++) {
      const sd = q() < 0.5 ? -1 : 1, at = [sd * (0.20 + q() * 0.22), -0.62 - q() * 0.1, -0.75 - q() * 0.4], vel = [sd * q() * 0.35, 0.22 + q() * 0.55, 0.05 + q() * 0.45], sx = q(), sy = q() * 0.9, sz = 0.5 + q();
      for (const [side, tail] of [[1, 0], [-1, 0], [1, 1], [-1, 1]]) { p.push(...at); v.push(...vel); s.push(sx, sy, side * sz, tail); } const k = i * 4; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    const g = new THREE.BufferGeometry(), F = (x, m) => new THREE.BufferAttribute(new Float32Array(x), m); g.setAttribute('position', F(p, 3)); g.setAttribute('vel', F(v, 3)); g.setAttribute('seed', F(s, 4)); g.setIndex(ix); swarms.push(add(g, sparkMat, group, 9));
  }
  // the shard that ends it, and the visor
  const heroGeo = (() => {
    const o = [[-0.030, -0.016], [0.004, -0.024], [0.040, 0.006], [0.010, 0.022], [-0.018, 0.012]], pos = [], col = [], tri = (a, b, c, k) => { pos.push(...a, ...b, ...c); for (let i = 0; i < 9; i++) col.push(k); }, z = 0.0015;
    for (let i = 1; i < 4; i++) { tri([...o[0], z], [...o[i], z], [...o[i + 1], z], 0.12); tri([...o[0], -z], [...o[i + 1], -z], [...o[i], -z], 0.12); }
    o.forEach((a, i) => { const b = o[(i + 1) % 5]; tri([...a, z], [...a, -z], [...b, -z], 1); tri([...a, z], [...b, -z], [...b, z], 1); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2)); g.computeVertexNormals(); return setFrag(g, [0, 0, 0], 0, [0, 0, 0], 0, true);
  })();
  const hero = add(heroGeo, shardMat, face, 40), visorMat = crackMaterial(visorCrack, 0.53, 0.53); visorMat.depthTest = false;
  const visor = add(new THREE.PlaneGeometry(1, 1), visorMat, face, 50); visor.position.z = -0.07;

  let shards = null, cracks = null, screens = [], live = false, warm = 5, nodes = null;
  const saved = new Map();
  const loose = (o, t, rel, vel, spin, g = -0.012) => { // rigid part snapping off its mount
    if (!saved.has(o)) saved.set(o, [o.position.clone(), o.quaternion.clone()]);
    const [p, r] = saved.get(o), k = Math.max(0, t - rel), d = (1 - Math.exp(-k * 0.4)) / 0.4; o.position.copy(p); o.quaternion.copy(r); if (k <= 0) return;
    o.position.x += vel[0] * d; o.position.y += vel[1] * d + g * k * k; o.position.z += vel[2] * d; o.rotateX(spin[0] * k); o.rotateY(spin[1] * k); o.rotateZ(spin[2] * k);
  };
  // the vehicle in front, as a flat face the debris cannot cross (ctx.crashTarget, world space, set by the traffic module)
  const wc = V(0, 0, 0), wn = V(0, 0, 0), wr = V(0, 0, 0), view = new THREE.Matrix4();
  function wall() {
    const c = ctx.crashTarget, st = ctx.state; wallUniform.uWallN.value.w = 0;
    if (!c || c.kind !== 'front' || st.crashCause !== 'front') return;
    camera.updateWorldMatrix(true, false); view.copy(camera.matrixWorld).invert();
    const h = Math.atan(ctx.road.dx(st.s)), to = Math.sign(-c.z) || 1; // towards the rider, along the road
    wn.set(-Math.sin(h) * to, 0, Math.cos(h) * to); wr.set(Math.cos(h) * to, 0, Math.sin(h) * to);
    wc.set(c.x, c.y, c.z).addScaledVector(wn, c.halfL).applyMatrix4(view); wn.transformDirection(view); wr.transformDirection(view);
    wallUniform.uWallC.value.set(wc.x, wc.y, wc.z, c.halfW); wallUniform.uWallN.value.set(wn.x, wn.y, wn.z, c.height); wallUniform.uWallR.value.copy(wr);
  }
  function show(on) { group.visible = face.visible = on; }

  return {
    group,
    /** Called at the end of a cockpit build: glass pieces follow the layout, cracks sit on the displays and mirrors. */
    fit(root, parts, bodyX, mirrors, gauges, digital) {
      root.add(group); [shards, cracks].forEach((m) => { if (m) { group.remove(m); m.geometry.dispose(); } });
      const [g, k] = glassGeometries(bodyX); shards = add(g, shardMat, group, 8); cracks = add(k, glassCracks, group, 6); shards.userData.verts = g.attributes.position.count;
      screens.forEach((m) => m.removeFromParent()); screens = [];
      for (const s of [parts.tftDigital, gauges.tft]) { const m = add(s.geometry, crackMaterial(dashCrack, 0.62, 0.58), s, 5); m.position.z = 0.0006; m.userData.at = 1.2; m.userData.speed = 1.1; screens.push(m); }
      mirrors.heads.forEach((h, i) => { const s = h.children.find((c) => c.name === 'mirrorGlass'), gg = s.geometry.clone(), p = gg.attributes.position, uv = gg.attributes.uv; for (let j = 0; j < p.count; j++) uv.setXY(j, p.getX(j) / 0.14 + 0.5, p.getY(j) / 0.09 + 0.5); const m = add(gg, crackMaterial(mirrorCrack, 0.4, 0.5), h, 5); m.position.z = 0.0008; m.userData.at = 0.35 + i * 0.4; m.userData.speed = 1.6; screens.push(m); });
      nodes = { heads: mirrors.heads, levers: parts.levers.map((l) => l.holder), pods: [digital, gauges.pod], glass: parts.glass, edge: parts.edge };
      saved.clear(); live = false; warm = 5; show(true);
    },
    get active() { return live; },
    update(dt) {
      const st = ctx.state, on = st.phase === 'crash';
      if (!nodes) return;
      if (!on) {
        if (live) { // put everything back
          live = false; crashUniform.value = -1; wallUniform.uWallN.value.w = 0; sparkMat.uniforms.uT.value = -1; for (const [o, [p, q]] of saved) { o.position.copy(p); o.quaternion.copy(q); } saved.clear();
          nodes.glass.visible = nodes.edge.visible = true; screens.forEach((m) => { m.material.uniforms.uGrow.value = 0; m.visible = false; }); show(false);
        } else if (warm > 0 && --warm === 0) { show(false); screens.forEach((m) => { m.visible = false; }); } // the first frames compiled every material
        return;
      }
      const t = st.phaseT, level = ctx.gfx?.level ?? 2, share = [0.4, 0.7, 1][level] ?? 1;
      if (!live) { live = true; show(true); screens.forEach((m) => { m.visible = true; }); swarms.forEach((o) => { const n = o.geometry.index.count; o.geometry.setDrawRange(0, Math.floor(n * share / 6) * 6); }); }
      wall(); crashUniform.value = t; sparkMat.uniforms.uT.value = t; sparkMat.uniforms.uAsp.value = ctx.width / ctx.height;
      amb.value = lerp(1, 0.25, ctx.night);
      // glass: a first hit, the web creeping, then it lets go
      glassCracks.uniforms.uGrow.value = t < 1.2 ? 0 : 0.10 + 0.26 * smooth(1.2, 1.32, t) + 0.70 * smooth(1.5, 2.15, t); cracks.visible = t < 2.2; shards.visible = t >= 2.2;
      nodes.glass.visible = nodes.edge.visible = t < 2.2;
      screens.forEach((m) => { m.material.uniforms.uGrow.value = Math.max(0, t - m.userData.at) * m.userData.speed; m.material.uniforms.uAmb.value = amb.value; });
      // mirrors and levers snap off whole, the instruments hang from their loom
      nodes.heads.forEach((h, i) => { const s = h.userData.sd; loose(h, t, 0.75 + i * 0.55, [s * 0.045, 0.035, i ? 0.05 : -0.05], [0.35, s * 0.55, s * -0.4]); });
      nodes.levers.forEach((h, i) => loose(h, t, 1.5 + i * 1.15, [(i ? -1 : 1) * 0.03, 0.055, 0.06], [0.5, 0.9, 0.3]));
      nodes.pods.forEach((p) => loose(p, t, 2.6, [0.012, 0.012, 0.045], [-0.10, 0.07, 0.13], -0.006));
      // last act: one shard crosses the whole view and meets the visor
      const k = clamp((t - 3.4) / 1.6), z = lerp(-0.62, -0.085, Math.pow(k, 1.7)); hero.visible = t > 3.4;
      hero.position.set(lerp(-0.10, 0.004, k) + (t > 5 ? 0.004 : 0), lerp(-0.03, 0.002, k), z); hero.rotation.set(lerp(4.2, 0.25, k), lerp(-5.5, 0.35, k), lerp(2.4, 0.6, k));
      const h = 2 * 0.07 * Math.tan(camera.fov * Math.PI / 360); visor.scale.setScalar(h * Math.max(1, camera.aspect)); visor.visible = t >= 5;
      visorMat.uniforms.uGrow.value = t < 5 ? 0 : 0.16 + (t - 5) * 5.5; visorMat.uniforms.uAmb.value = lerp(1, 0.55, ctx.night);
    },
  };
}
