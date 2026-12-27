// The key in the ignition and its keychain. One original charm per panel theme, hung on a small chain of masses
// (verlet) that feels gravity, throttle, brakes, corners, flicks, engine buzz and wind, and rests on the yoke, the
// stem nut and the fork caps instead of passing through them. Space: the yoke's own (x right, y forward, z up the axis).
import * as THREE from 'three';
import { V, clamp, smooth, blob, lathe, plate, sweep, loopTube, roundRectPts, Batch } from './geo.js';
import { SLOT } from './themes.js';

const LOCK = [0, 0.0425, 0.0045], HOLE = 0.0292, BIG = 1.28; // charms are a little generous: they are read at arm's length
const SEG = [0.0165, 0.0230]; // ring, leash; the charm brings its own length
const GOLDEN = 0xd8a648, BRASS = 0xc8973f, ROSE = 0xdc9a80, STEEL = 0xc9ced4;
const X90 = [-Math.PI / 2, 0, 0];

const torus = (r, t, a = 22, b = 8) => new THREE.TorusGeometry(r, t, b, a);
const disc = (r, h, bevel = 0.0008) => lathe([[0, h], [r - bevel, h], [r, h - bevel], [r, -h + bevel], [r - bevel, -h], [0, -h]], 40, 0.5);
const polar = (f, n = 90) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2, r = f(a); return [Math.cos(a) * r, Math.sin(a) * r]; });
const shift = (pts, dx, dy, k = 1) => pts.map(([x, y]) => [x * k + dx, y * k + dy]);
const slab = (pts, th, holes = []) => plate(pts, th - 0.0014, { spline: false, bevel: 0.0007, bevelSegments: 2, holes }); // z 0 .. th

// Each charm hangs from (0, 0, 0) down -Y, facing +Z. len = where its weight ends.
const CHARMS = {
  samurai: { // sword guard in blackened iron and gold, red silk cord and tassel
    bow: 0x1a1412, inlay: GOLDEN, ring: GOLDEN, len: 0.046, r: 0.0040,
    leash: (b) => { for (const s of [-1, 1]) b.add('textile', sweep([[0, 0, 0], [s * 0.0016, -0.008, s * 0.0008], [-s * 0.0014, -0.016, -s * 0.0008], [0, -0.024, 0]], { r: 0.0015, side: V(0, 0, 1), seg: 14, rad: 7 }), null, 0xc01820); },
    make(b) {
      const lobes = shift(polar((a) => 0.0158 * (1 + 0.055 * Math.cos(4 * a))), 0, -0.0165), y = -0.0165;
      b.add('metal', slab(lobes, 0.0030, [[0, y, 0.0026, 0.0068], [-0.0082, y, 0.0024, 0.0042], [0.0082, y, 0.0024, 0.0042]]), { p: [0, 0, -0.0015] }, 0x3a332e);
      b.add('chrome', loopTube(lobes, 0.0015, 0, 8), null, GOLDEN);
      for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; b.add('chrome', blob(0.0020, 0.0034, 0.0022, { n: 2, m: 2, nu: 10, nv: 6 }), { p: [Math.cos(a) * 0.0112, y + Math.sin(a) * 0.0112, 0.0004], r: [0, 0, a - Math.PI / 2] }, GOLDEN); }
      b.add('textile', blob(0.0032, 0.0032, 0.0030, { n: 2, m: 2, nu: 12, nv: 8 }), { p: [0, -0.0345, 0] }, 0xc01820);
      b.add('chrome', lathe([[0.0030, 0], [0.0034, 0.0012], [0.0034, 0.0032], [0.0026, 0.0040]], 18), { p: [0, -0.0375, 0], r: [Math.PI / 2, 0, 0] }, GOLDEN);
      b.add('textile', sweep([[0, -0.0400, 0], [0, -0.0480, 0], [0, -0.0580, 0]], { r: (t) => [0.0030 + 0.0022 * t, 0.0026 + 0.0012 * t], side: V(1, 0, 0), seg: 8, rad: 22, disp: (t, p) => 0.0006 * Math.sin(p * 11) }), null, 0xd01c24);
    },
  },
  carbono: { // carbon tag in an anodised frame, webbing strap
    bow: 0x101215, inlay: 0xb4e018, ring: 0x3a3e44, len: 0.040, r: 0.0036,
    leash: (b) => { b.add('textile', sweep([[0, 0.002, 0], [0, -0.012, 0.0004], [0, -0.025, 0]], { r: [0.0052, 0.0009], side: V(1, 0, 0), seg: 8, rad: 12, n: 5 }), null, 0xb4e018); b.add('metal', slab(roundRectPts(0.0135, 0.0050, 0.0012, 3), 0.0032), { p: [0, -0.0225, -0.0016] }, 0x24272b); },
    make(b) {
      const o = [[-0.0085, -0.002], [0.0085, -0.002], [0.0130, -0.0075], [0.0130, -0.0335], [0.0085, -0.039], [-0.0085, -0.039], [-0.0130, -0.0335], [-0.0130, -0.0075]].reverse();
      b.add('carbon', slab(o, 0.0030), { p: [0, 0, -0.0015] }, 0xffffff);
      b.add('metal', loopTube(o, 0.0014, 0, 8), null, 0xb4e018);
      for (const s of [-1, 0, 1]) b.add('paint', slab([[-0.0066, -0.0016], [0.0036, -0.0016], [0.0066, 0.0016], [-0.0036, 0.0016]], 0.0010), { p: [0, -0.0205 + s * 0.0056, 0.0012] }, s ? 0xb4e018 : 0xf2f6f7); // speed bars
      for (const y of [-0.0078, -0.0333]) b.add('metal', disc(0.0021, 0.0008, 0.0004), { p: [0, y, 0.0017] }, 0xd4d8dc);
    },
  },
  heritage: { // saddle-leather fob with a brass compass
    bow: 0x5a3018, inlay: BRASS, ring: BRASS, len: 0.043, r: 0.0036,
    leash: (b) => { b.add('glove', sweep([[0, 0.002, 0], [0, -0.012, 0.0003], [0, -0.025, 0]], { r: [0.0042, 0.0013], side: V(1, 0, 0), seg: 8, rad: 12, n: 4 }), null, 0x9c5426); b.add('chrome', disc(0.0020, 0.0022, 0.0006), { p: [0, -0.0195, 0] }, BRASS); },
    make(b) {
      const drop = [[-0.0050, -0.001], [0.0050, -0.001], [0.0085, -0.009], [0.0138, -0.021], [0.0138, -0.032], [0.0078, -0.0405], [0, -0.0428], [-0.0078, -0.0405], [-0.0138, -0.032], [-0.0138, -0.021], [-0.0085, -0.009]].reverse();
      const line = new THREE.SplineCurve([...drop, drop[0]].map((q) => new THREE.Vector2(...q))).getPoints(72).slice(0, -1).map((q) => [q.x, q.y]);
      b.add('glove', slab(line, 0.0036), { p: [0, 0, -0.0018] }, 0xa85c2a);
      line.forEach((q, i) => { if (i % 3 === 0) { const n = line[(i + 1) % 72]; b.add('satin', blob(0.0010, 0.00034, 0.0003, { nu: 6, nv: 4 }), { p: [q[0] * 0.86, -0.0225 + (q[1] + 0.0225) * 0.90, 0.0020], r: [0, 0, Math.atan2(n[1] - q[1], n[0] - q[0])] }, 0xf2e2bc); } }); // saddle stitch
      b.add('chrome', lathe([[0, 0.0012], [0.0072, 0.0012], [0.0078, 0.0024], [0.0092, 0.0022], [0.0096, 0], [0.0096, -0.001]], 36), { p: [0, -0.0265, 0.0016] }, BRASS);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; b.add('metal', slab([[-0.0013, 0], [0, -0.0006], [0.0013, 0], [0, 0.0064]], 0.0016), { p: [0, -0.0265, 0.0026], r: [0, 0, a] }, i ? 0x4a2c16 : 0xb8301a); }
    },
  },
  sakura: { // enamelled cherry blossom and a little bell
    bow: 0xf0d3d6, inlay: 0xd13a70, ring: 0xe8b0b8, len: 0.043, r: 0.0042,
    leash: (b) => { for (const s of [-1, 1]) b.add('textile', sweep([[0, 0, 0], [s * 0.0013, -0.008, 0], [s * 0.0013, -0.017, 0], [0, -0.024, 0]], { r: 0.0012, side: V(0, 0, 1), seg: 10, rad: 6 }), null, 0xe0487e); b.add('textile', blob(0.0028, 0.0024, 0.0024, { n: 2, m: 2, nu: 12, nv: 8 }), { p: [0, -0.0205, 0] }, 0xe0487e); },
    make(b) {
      const y = -0.0170, petal = (a) => { const t = ((a - Math.PI / 2) / (Math.PI * 2 / 5) % 1 + 1) % 1, k = Math.abs(t - 0.5) * 2; return 0.0170 * (0.56 + 0.44 * Math.pow(1 - k * k * k, 0.45) - 0.15 * Math.exp(-Math.pow((t - 0.5) / 0.055, 2))); };
      const o = shift(polar(petal, 120), 0, y);
      b.add('paint', slab(o, 0.0034), { p: [0, 0, -0.0017] }, 0xf49ab8);
      b.add('chrome', loopTube(o, 0.0008, 0.0008, 6), null, 0xf2c8b0);
      for (let i = 0; i < 5; i++) { const a = Math.PI / 2 + (i + 0.5) * Math.PI * 0.4; b.add('paint', blob(0.0022, 0.0052, 0.0009, { n: 2, m: 2, nu: 12, nv: 6 }), { p: [Math.cos(a) * 0.0072, y + Math.sin(a) * 0.0072, 0.0015], r: [0, 0, a - Math.PI / 2] }, 0xffe0ea); b.add('chrome', blob(0.0007, 0.0007, 0.0007, { n: 2, m: 2, nu: 6, nv: 4 }), { p: [Math.cos(a + 0.63) * 0.0052, y + Math.sin(a + 0.63) * 0.0052, 0.0024] }, GOLDEN); }
      b.add('chrome', blob(0.0026, 0.0026, 0.0018, { n: 2, m: 2, nu: 14, nv: 8 }), { p: [0, y, 0.0018] }, GOLDEN);
      b.add('chrome', torus(0.0014, 0.0004, 12, 5), { p: [0, -0.0350, 0] }, GOLDEN);
      b.add('chrome', blob(0.0050, 0.0050, 0.0050, { n: 2, m: 2, nu: 20, nv: 12 }), { p: [0, -0.0410, 0] }, GOLDEN);
      b.add('satin', blob(0.0034, 0.0006, 0.0010, { nu: 10, nv: 4 }), { p: [0, -0.0432, 0.0042] }, 0x2a1408); b.add('chrome', torus(0.0049, 0.0004, 20, 5), { p: [0, -0.0408, 0], r: X90 }, 0xf6d890);
    },
  },
  aurora: { // crystal that keeps a little of the northern lights
    bow: 0x2c1c70, inlay: 0x5fe6d4, ring: 0xbfc4e8, len: 0.043, r: 0.0050,
    leash: (b) => chain(b, 0xc8cdf0),
    make(b) {
      const p = [[0, 0.0415], [0.0056, 0.0330], [0.0098, 0.0215], [0.0092, 0.0110], [0.0050, 0.0050]].map(([x, y]) => new THREE.Vector2(x, -y)), g = new THREE.LatheGeometry(p, 6).toNonIndexed();
      const q = g.attributes.position, c = new Float32Array(q.count * 3), A = new THREE.Color(0x35f0d2), B = new THREE.Color(0x8a4cff), C = new THREE.Color();
      for (let i = 0; i < q.count; i += 3) { const ym = (q.getY(i) + q.getY(i + 1) + q.getY(i + 2)) / 3, face = 0.70 + 0.30 * Math.sin(i * 2.4); C.lerpColors(B, A, smooth(-0.010, -0.034, ym)).multiplyScalar(face); for (let k = 0; k < 3; k++) C.toArray(c, (i + k) * 3); }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals(); b.add('crystal', g);
      b.add('chrome', lathe([[0, 0.0012], [0.0040, 0.0010], [0.0058, -0.0012], [0.0070, -0.0052], [0.0064, -0.0056]], 18), { p: [0, -0.0012, 0], r: X90 }, 0xd4d8f4);
      for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + 0.5; b.add('chrome', sweep([[Math.cos(a) * 0.0058, -0.004, Math.sin(a) * 0.0058], [Math.cos(a) * 0.0100, -0.012, Math.sin(a) * 0.0100], [Math.cos(a) * 0.0102, -0.0205, Math.sin(a) * 0.0102]], { r: 0.0007, seg: 8, rad: 6 }), null, 0xd4d8f4); }
    },
  },
  perola: { // pearl held by a rose-gold ribbon, small pearl drop
    bow: 0xefe4d6, inlay: 0xdc9a80, ring: ROSE, len: 0.044, r: 0.0060,
    leash: (b) => chain(b, ROSE),
    make(b) {
      const y = -0.0165, R = 0.0112;
      b.add('pearl', blob(R, R, R, { n: 2, m: 2, nu: 28, nv: 18 }), { p: [0, y, 0] }, 0xfff4ea);
      b.add('chrome', torus(R + 0.0004, 0.0009, 40, 7), { p: [0, y, 0], r: [0, 0.55, 0] }, ROSE); b.add('chrome', torus(R + 0.0004, 0.0009, 40, 7), { p: [0, y, 0], r: [0, -0.95, 0] }, ROSE);
      b.add('chrome', lathe([[0, 0.0016], [0.0026, 0.0014], [0.0044, 0], [0.0052, -0.0022]], 20), { p: [0, y + R + 0.0012, 0], r: X90 }, ROSE);
      for (const s of [-1, 1]) b.add('chrome', sweep([[0, y - R - 0.0002, 0.001], [s * 0.0060, y - R + 0.0024, 0.002], [s * 0.0078, y - R - 0.0016, 0.001], [0, y - R - 0.0008, 0.001]], { r: [0.0016, 0.0005], side: V(0, 0, 1), seg: 14, rad: 7 }), null, ROSE); // bow
      b.add('chrome', torus(0.0013, 0.0004, 12, 5), { p: [0, y - R - 0.0024, 0] }, ROSE);
      b.add('pearl', blob(0.0054, 0.0062, 0.0054, { n: 2, m: 2, nu: 20, nv: 12 }), { p: [0, y - R - 0.0100, 0] }, 0xffe9e2);
    },
  },
};
function chain(b, c) { for (let i = 0; i < 5; i++) { const g = torus(0.0027, 0.00062, 14, 6); g.scale(0.72, 1.12, 1); b.add('chrome', g, { p: [0, -0.0024 - i * 0.0048, 0], r: [0, i & 1 ? Math.PI / 2 : 0, 0] }, c); } }

export function createKeychain(ctx, mats) {
  const own = {
    ...mats,
    crystal: new THREE.MeshPhysicalMaterial({ vertexColors: true, color: 0xffffff, roughness: 0.05, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.03, emissive: 0x46d8e0, emissiveIntensity: 0.2, envMapIntensity: 1.8, flatShading: true }),
    pearl: new THREE.MeshPhysicalMaterial({ vertexColors: true, color: 0xffffff, roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, sheen: 1, sheenColor: new THREE.Color(0xe8b8d8), sheenRoughness: 0.35, envMapIntensity: 1.3 }),
  };
  const group = new THREE.Group(), key = new THREE.Group(), sets = {}; group.name = 'keychain'; group.add(key); key.position.set(...LOCK);
  let cur = null, name = '';

  function build(id) {
    const c = CHARMS[id], out = { c, key: new THREE.Group(), ring: new THREE.Group(), leash: new THREE.Group(), charm: new THREE.Group() }, part = (g, f) => { const b = new Batch(); f(b); b.build(g, own); };
    part(out.key, (b) => { // bow and blade; modelled upright in XY, stood up along the lock axis
      const up = { r: [Math.PI / 2, 0, 0] }, o = [[-0.0048, 0.0050], [0.0048, 0.0050], [0.0118, 0.0105], [0.0132, 0.0215], [0.0100, 0.0320], [0, 0.0360], [-0.0100, 0.0320], [-0.0132, 0.0215], [-0.0118, 0.0105]];
      const M = (y, z = 0) => new THREE.Matrix4().makeRotationX(Math.PI / 2).multiply(new THREE.Matrix4().makeTranslation(0, y, z));
      b.add('paint', plate(o, 0.0030, { bevel: 0.0012, curve: 54, holes: [[0, HOLE, 0.0044, 0.0030]] }), M(0, -0.0015), c.bow);
      b.add('chrome', torus(0.0040, 0.0008, 22, 6).scale(1.1, 0.8, 1), M(HOLE, 0.0028), c.ring);
      for (const s of [-1, 1]) b.add('metal', slab(shift([[-0.0072, -0.0038], [0.0072, -0.0038], [0.0088, 0.0028], [0.0052, 0.0050], [-0.0052, 0.0050], [-0.0088, 0.0028]], 0, 0), 0.0012), M(0.0165, s > 0 ? 0.0024 : -0.0036), c.inlay);
      b.add('chrome', slab(roundRectPts(0.0074, 0.0170, 0.0010, 3), 0.0022), M(-0.0010, -0.0011), STEEL); void up;
    });
    part(out.ring, (b) => { b.add('chrome', torus(0.0088, 0.0008, 32, 7), { p: [0, -0.0078, 0] }, c.ring); b.add('chrome', torus(0.0086, 0.0007, 32, 7), { p: [0, -0.0079, 0.0012] }, c.ring); });
    part(out.leash, c.leash); part(out.charm, c.make); out.charm.scale.setScalar(BIG);
    for (const k of ['ring', 'leash', 'charm']) group.add(out[k]); key.add(out.key);
    group.traverse((o) => { o.layers.set(1); if (o.isMesh) { o.frustumCulled = false; o.name = 'keep-key'; } });
    return out;
  }
  function setTheme(id) {
    if (!CHARMS[id]) id = 'samurai'; if (id === name) return; name = id; cur = sets[id] ||= build(id);
    for (const k in sets) for (const p of ['key', 'ring', 'leash', 'charm']) sets[k][p].visible = k === id;
    len[2] = cur.c.len * BIG; rad[3] = Math.min(0.0062, cur.c.r * BIG); rad[2] = 0.0045;
  }

  // ---- physics: four points, the first one fixed to the key ----
  const P = [0, 1, 2, 3].map((i) => V(0.004 * i, LOCK[1] - 0.018 * i, 0.034 - 0.006 * i)), Q = P.map((p) => p.clone()), len = [...SEG, 0.05], rad = [0, 0.0020, 0.0040, 0.0060], inv = [0, 1, 1, 0.45];
  const F = V(0, 0, 0), D = V(0, 0, 0), N = V(0, 0, 0), S = V(0, 0, 0), M = new THREE.Matrix4(), IQ = new THREE.Quaternion();
  let turn = 0, turnV = 0, on = 0, kick = 0, leanWas = 0, leanV = 0, t = 0, twist = 0, twistV = 0;
  const BUMPS = [[0, 0, 0.0262, 0.0200], [0, LOCK[1], 0.0172, 0.0050], [0.104, 0, 0.0292, 0.0212], [-0.104, 0, 0.0292, 0.0212]]; // x, y, radius, height: nut, lock, fork caps
  function collide(p, q, r) {
    let hit = false;
    if (Math.abs(p.x) < 0.14 && p.y < 0.043 && p.y > -0.056 && p.z > -0.012 && p.z < 0.0038 + r) { p.z = 0.0038 + r; hit = true; }
    for (const [x, y, R, h] of BUMPS) {
      const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy) || 1e-5, reach = R + r;
      if (d < reach && p.z < h + r) { if (h + r - p.z < reach - d) p.z = h + r; else { p.x = x + dx / d * reach; p.y = y + dy / d * reach; } hit = true; }
    }
    if (hit) { q.x += (p.x - q.x) * 0.10; q.y += (p.y - q.y) * 0.10; q.z += (p.z - q.z) * 0.6; } // friction, no trampoline
  }
  function step(h) {
    for (let i = 1; i < 4; i++) { const p = P[i], q = Q[i], k = Math.exp(-h * 1.5), x = p.x, y = p.y, z = p.z; p.x += (x - q.x) * k + F.x * h * h; p.y += (y - q.y) * k + F.y * h * h; p.z += (z - q.z) * k + F.z * h * h; q.set(x, y, z); }
    for (let it = 0; it < 5; it++) {
      for (let i = 0; i < 3; i++) { D.subVectors(P[i + 1], P[i]); const l = D.length() || 1e-6, w = inv[i] + inv[i + 1]; D.multiplyScalar((l - len[i]) / l / w); P[i].addScaledVector(D, inv[i]); P[i + 1].addScaledVector(D, -inv[i + 1]); }
      for (let i = 1; i < 4; i++) collide(P[i], Q[i], rad[i]);
      D.lerpVectors(P[2], P[3], 0.5); S.copy(D); collide(D, S, rad[3]); D.sub(S.lerpVectors(P[2], P[3], 0.5)); P[2].addScaledVector(D, 0.6); P[3].addScaledVector(D, 0.6); // middle of the charm
    }
  }
  const place = (g, a, b, spin) => { // hang direction = a -> b, face kept towards the rider when it lies on the yoke
    D.subVectors(a, b).normalize(); N.set(0, -0.35, 1); N.addScaledVector(D, -N.dot(D)); if (N.lengthSq() < 0.02) N.set(0, 1, 0).addScaledVector(D, -D.y); N.normalize(); S.crossVectors(D, N);
    g.quaternion.setFromRotationMatrix(M.makeBasis(S, D, N)); if (spin) g.quaternion.multiply(IQ.setFromAxisAngle(Y, spin)); g.position.copy(a);
  };
  const Y = V(0, 1, 0), AX = V(0, 0, 0);
  ctx.events.on('engineStart', () => { kick = 1; });

  return {
    group, materials: [own.crystal, own.pearl], setTheme, get charm() { return cur?.charm; },
    /** yoke: matrix of the yoke inside the steering group. */
    mount(parent, yoke) { parent.add(group); yoke.decompose(group.position, group.quaternion, group.scale); },
    /** acc = longitudinal acceleration; wind 0..1; buzz = engine and road vibration (m/s²). */
    update(simDt, dt, acc, buzz, wind) {
      if (!cur) return; const st = ctx.state, run = st.phase === 'starting' || st.phase === 'riding', hurt = st.phase === 'crash' ? st.phaseT : 0;
      // key: off, past ON to START while the engine catches, back to ON
      kick = Math.max(0, kick - dt * 1.7); on = run || hurt ? 1 : 0;
      const want = on * -1.15 - (kick > 0.35 ? 0.42 : 0) + 0.62; turnV += ((want - turn) * 420 - turnV * 26) * Math.min(dt, 0.02); turn += turnV * Math.min(dt, 0.02);
      key.rotation.z = turn; P[0].set(0, 0, HOLE + LOCK[2]).add(AX.set(LOCK[0], LOCK[1], 0));
      // forces in the bike's frame (x right, y up, z back), then into the yoke's tilted one
      let h = hurt ? dt * 0.30 : simDt; const L = st.lean, g = 9.8, lat = run ? st.turn : 0, v = simDt > 1e-5 ? (L - leanWas) / simDt : 0, flick = simDt > 1e-5 ? clamp((v - leanV) / simDt, -30, 30) : 0; leanWas = L; leanV += (v - leanV) * 0.5;
      t += h; let fx = g * Math.sin(L) - lat * 0.85 * Math.cos(L) - flick * 0.55, fy = -(g * Math.cos(L) + lat * 0.85 * Math.sin(L)), fz = acc * 0.62;
      const n1 = Math.sin(t * 173) * Math.sin(t * 41.3), n2 = Math.sin(t * 131 + 2) * Math.sin(t * 29.7), n3 = Math.sin(t * 7.3) * Math.sin(t * 3.1 + 1), n4 = Math.sin(t * 9.1 + 2) * Math.sin(t * 4.3);
      fx += buzz * n1 + wind * (5.5 * n3 + 2 * Math.sin(t * 23)); fy += buzz * 1.6 * n2 + wind * 6.5 * Math.max(0, n4) * 1.2; fz += wind * (2.5 + 3.5 * n4);
      if (hurt) { // weightless and thrown about, first forwards
        const hit = 90 * Math.exp(-hurt * 6), side = ctx.crashSide || 1; fx = side * 16 * Math.sin(hurt * 2.1 + 0.4) + 9 * Math.sin(hurt * 5.3); fy = 9 * Math.sin(hurt * 1.7) + 6 * Math.cos(hurt * 4.1) + hit * 0.4; fz = -hit - 12 * Math.cos(hurt * 1.3) + 7 * Math.sin(hurt * 3.7);
      }
      F.set(fx, fy, fz).applyQuaternion(IQ.copy(group.quaternion).invert());
      // face twist: a loose torsion spring excited by sideways motion
      twistV += (-twist * 34 - twistV * 2.6 + (P[3].x - Q[3].x) / Math.max(h, 1e-3) * 16 + wind * 14 * n3) * Math.min(h, 0.03); twist = clamp(twist + twistV * Math.min(h, 0.03), -1.1, 1.1);
      const n = Math.min(8, Math.ceil(h / 0.0042)); for (let i = 0; i < n; i++) step(h / n);
      const lying = smooth(0.030, 0.008, P[3].z); // flat on the yoke it cannot turn on edge
      place(cur.ring, P[0], P[1], 0); place(cur.leash, P[1], P[2], twist * 0.3); place(cur.charm, P[2], P[3], twist * (1 - 0.85 * lying));
      own.crystal.emissiveIntensity = 0.16 + 0.55 * ctx.night + 0.10 * Math.sin(ctx.time * 1.7) * ctx.night;
    },
    debug: { P, F },
  };
}
