// Tiny mesh builder: every vehicle becomes ONE geometry, material properties live in vertex attributes.
// Vehicle space: metres, forward = -Z, right = +X, origin on the ground at the middle of the vehicle.
import * as THREE from 'three';

const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
// c colour, r roughness, m metalness, p paint mask (multiplied by the instance colour), l light code, map atlas region
export const mat = (h, r = 0.6, m = 0, o = {}) => ({ c: hex(h), r, m, p: o.p || 0, l: o.l || 0, map: o.map || null });
// light codes: 1 head, 2 tail/brake, 3 left indicator, 4 right indicator, 5 red strobe, 6 blue strobe, 7 sign, 8 cabin
export const M = {
  paint: mat('#ffffff', 0.3, 0.12, { p: 1 }),
  paintDark: mat('#8a8a8a', 0.4, 0.1, { p: 1 }),
  glass: mat('#1c2a33', 0.07, 0.75),
  busGlass: mat('#1c2a33', 0.1, 0.7, { l: 8 }),
  trim: mat('#0b0c0d', 0.55, 0.05),
  under: mat('#050506', 0.95, 0),
  rubber: mat('#0a0a0b', 0.88, 0),
  rim: mat('#a9adb3', 0.28, 0.85),
  rimDark: mat('#17181a', 0.5, 0.6),
  chrome: mat('#d5d8dc', 0.12, 0.95),
  steel: mat('#5d6267', 0.5, 0.7),
  head: mat('#dfe8ee', 0.12, 0.3, { l: 1 }),
  tail: mat('#5a0406', 0.2, 0.1, { l: 2 }),
  indL: mat('#8a4306', 0.25, 0.1, { l: 3 }),
  indR: mat('#8a4306', 0.25, 0.1, { l: 4 }),
  red: mat('#6a0508', 0.2, 0.1, { l: 5 }),
  blue: mat('#06146a', 0.2, 0.1, { l: 6 }),
  white: mat('#e9ebec', 0.35, 0.05),
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Builder {
  constructor() {
    this.pos = []; this.nor = []; this.uv = []; this.col = []; this.mat = []; this.wheel = [];
    this.spin = [0, 0, 0]; // axle y, axle z, mode (0 fixed, 1 spins about x, 2 spins about y by time)
  }

  vert(p, n, m) {
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]);
    this.col.push(m.c[0], m.c[1], m.c[2]); this.mat.push(m.r, m.m, m.p, m.l);
    this.wheel.push(this.spin[0], this.spin[1], this.spin[2]);
    const k = m.map;
    if (!k) { this.uv.push(0.004, 0.004); return; }
    // side projection; text reads correctly from both sides. axis 'x' projects front/rear faces instead
    let u, v = (p[1] - k.y0) / (k.y1 - k.y0);
    if (k.axis === 'x') { u = (p[0] - k.a0) / (k.a1 - k.a0); if (n[2] < 0) u = 1 - u; }
    else { u = (p[2] - k.a0) / (k.a1 - k.a0); if (p[0] > 0) u = 1 - u; }
    u = Math.min(1, Math.max(0, u)); v = Math.min(1, Math.max(0, v));
    const R = k.region;
    this.uv.push(R[0] + (R[2] - R[0]) * u, R[1] + (R[3] - R[1]) * v);
  }

  tri(a, b, c, na, nb, nc, m) {
    const f = cross(sub(b, a), sub(c, a));
    if (dot(f, f) < 1e-12) return;
    this.vert(a, na, m); this.vert(b, nb, m); this.vert(c, nc, m);
  }

  // smooth grid of points; center(i, j) gives an interior point used to orient the surface; matFn(i, j, mid) per cell
  grid(P, matFn, center, flat = false) {
    const R = P.length, C = P[0].length;
    const N = P.map((r) => r.map(() => [0, 0, 0]));
    let sign = 0;
    const faces = [];
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++) {
      const a = P[i][j], b = P[i][j + 1], c = P[i + 1][j + 1], d = P[i + 1][j];
      const f = cross(sub(c, a), sub(d, b));
      const mid = [0, 1, 2].map((k) => (a[k] + b[k] + c[k] + d[k]) / 4);
      sign += dot(f, sub(mid, center(i, j)));
      faces.push([i, j, f, mid]);
      for (const [x, y] of [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]]) for (let k = 0; k < 3; k++) N[x][y][k] += f[k];
    }
    const s = sign < 0 ? -1 : 1;
    for (const r of N) for (let j = 0; j < C; j++) r[j] = norm(r[j].map((v) => v * s));
    // a closed ring shares its seam normal
    if (Math.hypot(...sub(P[0][0], P[0][C - 1])) < 1e-6) for (const r of N) { const n = norm([0, 1, 2].map((k) => r[0][k] + r[C - 1][k])); r[0] = n; r[C - 1] = n; }
    for (const [i, j, f, mid] of faces) {
      const m = matFn(i, j, mid);
      if (!m) continue;
      const a = P[i][j], b = P[i][j + 1], c = P[i + 1][j + 1], d = P[i + 1][j];
      const fn = flat ? norm(f.map((v) => v * s)) : null;
      const na = fn || N[i][j], nb = fn || N[i][j + 1], nc = fn || N[i + 1][j + 1], nd = fn || N[i + 1][j];
      if (s > 0) { this.tri(a, b, c, na, nb, nc, m); this.tri(a, c, d, na, nc, nd, m); }
      else { this.tri(a, c, b, na, nc, nb, m); this.tri(a, d, c, na, nd, nc, m); }
    }
  }

  // right-half section [[x,y,z]...] bottom -> top centre, mirrored into a full arch
  static mirror(h) {
    const l = h.slice(0, h[h.length - 1][0] === 0 ? -1 : undefined).reverse().map((p) => [-p[0], p[1], p[2]]);
    return [...h, ...l];
  }

  // box with chamfered long edges
  box(x0, x1, y0, y1, z0, z1, m, bevel = 0) {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, b = bevel;
    const face = (pts) => this.grid([[pts[0], pts[1]], [pts[3], pts[2]]], () => m, () => [cx, cy, cz], true);
    if (!b) {
      face([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]]);
      face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
      face([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]]);
      face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]);
      face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]);
      face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]);
      return;
    }
    const ring = (z, i) => [[x0 + b + i, y0 + i], [x1 - b - i, y0 + i], [x1 - i, y0 + b + i], [x1 - i, y1 - b - i], [x1 - b - i, y1 - i], [x0 + b + i, y1 - i], [x0 + i, y1 - b - i], [x0 + i, y0 + b + i], [x0 + b + i, y0 + i]].map((p) => [p[0], p[1], z]);
    const c = () => [cx, cy, cz];
    this.grid([ring(z0, b), ring(z0 + b, 0), ring(z1 - b, 0), ring(z1, b)], () => m, c, true);
    for (const z of [z0, z1]) { const r = ring(z, b); this.grid([r, r.map(() => [cx, cy, z])], () => m, c, true); }
  }

  // flat quad facing front (-Z) or back (+Z)
  plate(cx, cy, z, w, h, m, dir) {
    const p = [[cx - w / 2, cy - h / 2, z], [cx + w / 2, cy - h / 2, z], [cx + w / 2, cy + h / 2, z], [cx - w / 2, cy + h / 2, z]];
    this.grid([[p[0], p[1]], [p[3], p[2]]], () => m, () => [cx, cy, z - dir], true);
  }

  tube(a, b, ra, rb, m, seg = 8, cap = true) {
    const d = norm(sub(b, a)), t = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = norm(cross(d, t)), v = cross(d, u);
    const ring = (c, r) => Array.from({ length: seg + 1 }, (_, i) => { const k = (i % seg) / seg * 6.2832, x = Math.cos(k) * r, y = Math.sin(k) * r; return [0, 1, 2].map((q) => c[q] + u[q] * x + v[q] * y); });
    const mid = [0, 1, 2].map((k) => (a[k] + b[k]) / 2);
    const A = ring(a, ra), B = ring(b, rb);
    this.grid([A, B], () => m, () => mid);
    if (cap) { this.grid([A, A.map(() => a)], () => m, () => mid, true); this.grid([B, B.map(() => b)], () => m, () => mid, true); }
  }

  ellipsoid(c, r, m, seg = 12, rows = 8, matFn = null) {
    const P = [];
    for (let i = 0; i <= rows; i++) {
      const t = i / rows * Math.PI;
      P.push(Array.from({ length: seg + 1 }, (_, j) => { const k = (j % seg) / seg * 6.2832; return [c[0] + Math.sin(t) * Math.cos(k) * r[0], c[1] + Math.cos(t) * r[1], c[2] + Math.sin(t) * Math.sin(k) * r[2]]; }));
    }
    this.grid(P, matFn ? (i, j, p) => matFn(p) : () => m, () => c);
  }

  // side = +1 outer face towards +X
  wheel4(side, x, z, r, w, seg = 18, spokes = 5, rimMat = M.rim) {
    this.spin = [r, z, 1];
    const prof = [[-0.035, 0.0, M.rimDark], [-0.02, 0.2, M.rimDark], [-0.075, 0.24, M.rimDark], [-0.06, 0.6, rimMat], [0, 0.66, M.rubber], [0.004, 0.8, M.rubber], [-0.03, 0.975, M.rubber], [-0.07, 1, M.rubber], [-w + 0.05, 1, M.rubber], [-w, 0.9, M.rubber], [-w, 0.5, M.rubber]];
    const P = prof.map(([dx, k]) => Array.from({ length: seg + 1 }, (_, i) => { const a = (i % seg) / seg * 6.2832; return [x + side * dx, r + Math.cos(a) * r * k, z + Math.sin(a) * r * k]; }));
    this.grid(P, (i) => prof[i][2], () => [x - side * w / 2, r, z]);
    for (let i = 0; i < spokes; i++) {
      const a = i / spokes * 6.2832, c = Math.cos(a), s = Math.sin(a), h = r * 0.075;
      const q = (k, o, dx) => [x + side * dx, r + c * r * k - s * o, z + s * r * k + c * o];
      this.grid([[q(0.1, -h, -0.05), q(0.64, -h * 0.7, -0.05)], [q(0.1, -h * 0.6, -0.008), q(0.64, -h * 0.4, -0.008)], [q(0.1, h * 0.6, -0.008), q(0.64, h * 0.4, -0.008)], [q(0.1, h, -0.05), q(0.64, h * 0.7, -0.05)]], () => rimMat, () => q(0.37, 0, -0.06));
    }
    this.spin = [0, 0, 0];
  }

  build() {
    const g = new THREE.BufferGeometry();
    const f = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), k));
    f('position', this.pos, 3); f('normal', this.nor, 3); f('uv', this.uv, 2);
    f('aCol', this.col, 3); f('aMat', this.mat, 4); f('aWheel', this.wheel, 3);
    return index(g);
  }
}

// merge identical vertices so smooth panels share them
function index(g) {
  const names = Object.keys(g.attributes), n = g.attributes.position.count, seen = new Map(), idx = [], keep = [];
  for (let i = 0; i < n; i++) {
    let key = '';
    for (const k of names) { const a = g.attributes[k], z = a.itemSize; for (let j = 0; j < z; j++) key += Math.round(a.array[i * z + j] * 2000) + ','; }
    let id = seen.get(key);
    if (id === undefined) { id = keep.length; seen.set(key, id); keep.push(i); }
    idx.push(id);
  }
  const o = new THREE.BufferGeometry();
  for (const k of names) {
    const a = g.attributes[k], z = a.itemSize, arr = new Float32Array(keep.length * z);
    keep.forEach((s, d) => { for (let j = 0; j < z; j++) arr[d * z + j] = a.array[s * z + j]; });
    o.setAttribute(k, new THREE.BufferAttribute(arr, z));
  }
  o.setIndex(idx);
  return o;
}
