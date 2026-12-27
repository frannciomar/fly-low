// Tiny mesh builder: every vehicle becomes ONE geometry, material properties live in vertex attributes.
// Vehicle space: metres, forward = -Z, right = +X, origin on the ground at the middle of the vehicle.
import * as THREE from 'three';

const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
// c colour, r roughness, m metalness, p paint mask (multiplied by the instance colour), l light code, map projected atlas region
let ids = 0;
export const mat = (h, r = 0.6, m = 0, o = {}) => ({ id: ++ids, c: hex(h), r, m, p: o.p || 0, l: o.l || 0, map: o.map || null });
export const mapped = (base, map, l) => ({ ...base, id: ++ids, map, l: l ?? base.l });
// light codes: 1 head, 2 tail/brake, 3 left indicator, 4 right indicator, 5 red strobe, 6 blue strobe, 7 sign, 8 marker (small, always on at night),
// 9 painted skin (surface class and lamps come from the mask texture), 10 wheel face, 11 number plate, 12 painted skin with lit cabin (bus)
export const M = {
  paint: mat('#ffffff', 0.3, 0.12, { p: 1 }),
  paintDark: mat('#8a8a8a', 0.4, 0.1, { p: 1 }),
  glass: mat('#0d1418', 0.05, 0.6),
  trim: mat('#0c0d0e', 0.5, 0.05),
  gloss: mat('#060708', 0.12, 0.2),
  under: mat('#040405', 0.95, 0),
  rubber: mat('#0b0b0c', 0.86, 0),
  chrome: mat('#d5d8dc', 0.14, 0.95),
  alloy: mat('#9ba0a6', 0.32, 0.8),
  steel: mat('#4d5257', 0.5, 0.6),
  dark: mat('#1b1d20', 0.6, 0.3),
  mirror: mat('#9fb0ba', 0.03, 1),
  head: mat('#dfe8ee', 0.12, 0.3, { l: 1 }),
  tail: mat('#5a0406', 0.2, 0.1, { l: 2 }),
  indL: mat('#8a4306', 0.25, 0.1, { l: 3 }),
  indR: mat('#8a4306', 0.25, 0.1, { l: 4 }),
  red: mat('#6a0508', 0.12, 0.1, { l: 5 }),
  blue: mat('#06146a', 0.12, 0.1, { l: 6 }),
  markA: mat('#7a3c06', 0.3, 0.1, { l: 8 }),
  white: mat('#dfe1e2', 0.4, 0.05),
  skin: mat('#ffffff', 0.3, 0.12, { p: 1, l: 9 }),
};

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const TAU = Math.PI * 2;
const add3 = (o, f) => { o[0] += f[0]; o[1] += f[1]; o[2] += f[2]; };

export class Builder {
  constructor(lod = 0) {
    this.lod = lod; this.n = 0;
    this.pos = []; this.nor = []; this.uv = []; this.col = []; this.mat = []; this.wheel = []; this.idx = [];
    this.spin = [0, 0, 0, 0]; // axle y, axle z, mode, axle x. modes: 0 body, 1 spins, 2 rotor (y, time), 3 tail rotor (x, time), 4 spins and steers, 5 steers, 6 fixed to the ground (no body roll)
  }

  vert(p, n, m, u = 0.002, v = 0.998, k = 1) {
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]);
    this.col.push(m.c[0] * k, m.c[1] * k, m.c[2] * k); this.mat.push(m.r, m.m, m.p, m.l);
    const s = this.spin; this.wheel.push(s[0], s[1], s[2], s[3]);
    if (m.map) { // flat projection; text reads correctly from both sides. axis 'x' projects front/rear faces instead
      const q = m.map; let a, b = (p[1] - q.y0) / (q.y1 - q.y0);
      if (q.axis === 'x') { a = (p[0] - q.a0) / (q.a1 - q.a0); if (n[2] < 0) a = 1 - a; }
      else { a = (p[2] - q.a0) / (q.a1 - q.a0); if (p[0] > 0) a = 1 - a; }
      a = clamp(a, 0, 1); b = clamp(b, 0, 1);
      const R = q.region; u = R[0] + (R[2] - R[0]) * a; v = R[1] + (R[3] - R[1]) * b;
    }
    this.uv.push(u, v);
    return this.n++;
  }
  face(a, b, c) { if (a !== b && b !== c && a !== c) this.idx.push(a, b, c); }

  // smooth grid of points; center(i, j) gives an interior point used to orient the surface; matFn(i, j, mid) per cell
  grid(P, matFn, center, flat = false) {
    const R = P.length, C = P[0].length;
    const N = P.map((r) => r.map(() => [0, 0, 0])), F = [];
    let sign = 0;
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++) {
      const a = P[i][j], b = P[i][j + 1], c = P[i + 1][j + 1], d = P[i + 1][j];
      const f = cross(sub(c, a), sub(d, b)), mid = [0, 1, 2].map((k) => (a[k] + b[k] + c[k] + d[k]) / 4);
      sign += dot(f, sub(mid, center(i, j)));
      F.push([i, j, f, mid]);
      add3(N[i][j], f); add3(N[i][j + 1], f); add3(N[i + 1][j + 1], f); add3(N[i + 1][j], f);
    }
    const s = sign < 0 ? -1 : 1;
    const wrap = Math.hypot(...sub(P[0][0], P[0][C - 1])) < 1e-6 && Math.hypot(...sub(P[R - 1][0], P[R - 1][C - 1])) < 1e-6;
    for (const r of N) { if (wrap) { add3(r[0], r[C - 1]); r[C - 1] = r[0]; } for (let j = 0; j < C; j++) r[j] = norm(r[j]).map((v) => v * s); }
    const seen = new Map();
    for (const [i, j, f, mid] of F) {
      const m = matFn(i, j, mid); if (!m || dot(f, f) < 1e-14) continue;
      const q = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]];
      const fn = flat ? norm(f).map((v) => v * s) : null;
      const id = q.map(([x, y]) => {
        if (fn) return this.vert(P[x][y], fn, m);
        const key = m.id * 65536 + x * C + y; let k = seen.get(key);
        if (k === undefined) seen.set(key, k = this.vert(P[x][y], N[x][y], m));
        return k;
      });
      if (s > 0) { this.face(id[0], id[1], id[2]); this.face(id[0], id[2], id[3]); } else { this.face(id[0], id[2], id[1]); this.face(id[0], id[3], id[2]); }
    }
  }

  // box with chamfered long edges
  box(x0, x1, y0, y1, z0, z1, m, bevel = 0) {
    if (x0 > x1) [x0, x1] = [x1, x0];
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, b = bevel;
    const face = (pts) => this.grid([[pts[0], pts[1]], [pts[3], pts[2]]], () => m, () => [cx, cy, cz], true);
    if (!b || this.lod > 0) {
      face([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]]);
      face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
      face([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]]);
      face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]);
      face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]);
      face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]);
      return;
    }
    const ring = (z, i) => [[x0 + b + i, y0 + i], [x1 - b - i, y0 + i], [x1 - i, y0 + b + i], [x1 - i, y1 - b - i], [x1 - b - i, y1 - i], [x0 + b + i, y1 - i], [x0 + i, y1 - b - i], [x0 + i, y0 + b + i], [x0 + b + i, y0 + i]].map((p) => [p[0], p[1], z]);
    const c = () => [cx, cy, cz], k = b * 0.7;
    this.grid([ring(z0, k), ring(z0 + b, 0), ring(z1 - b, 0), ring(z1, k)], () => m, c, true);
    for (const z of [z0, z1]) { const r = ring(z, k); this.grid([r, r.map(() => [cx, cy, z])], () => m, c, true); }
  }

  // rounded blob: superellipsoid with optional taper, e < 1 is boxier
  blob(c, r, m, seg = 12, rows = 8, e = 0.6, shape = null) {
    if (this.lod) { seg = Math.max(6, seg >> 1); rows = Math.max(4, rows >> 1); }
    const pw = (v) => Math.sign(v) * Math.abs(v) ** e, P = [];
    for (let i = 0; i <= rows; i++) {
      const t = i / rows * Math.PI, st = i === 0 || i === rows ? 0 : Math.sin(t) ** e, ct = pw(Math.cos(t));
      P.push(Array.from({ length: seg + 1 }, (_, j) => { const k = (j % seg) / seg * TAU; const q = [st * pw(Math.cos(k)), ct, st * pw(Math.sin(k))]; const w = shape ? shape(q) : q; return [c[0] + w[0] * r[0], c[1] + w[1] * r[1], c[2] + w[2] * r[2]]; }));
    }
    this.grid(P, typeof m === 'function' ? (i, j, p) => m(p) : () => m, () => c);
  }
  ellipsoid(c, r, m, seg = 12, rows = 8, matFn = null) { this.blob(c, r, matFn || m, seg, rows, 1); }

  // flat quad facing front (-Z) or back (+Z)
  plate(cx, cy, z, w, h, m, dir, tilt = 0) {
    const p = [[cx - w / 2, cy - h / 2, z], [cx + w / 2, cy - h / 2, z], [cx + w / 2, cy + h / 2, z + tilt], [cx - w / 2, cy + h / 2, z + tilt]];
    this.grid([[p[0], p[1]], [p[3], p[2]]], () => m, () => [cx, cy, z - dir], true);
  }

  tube(a, b, ra, rb, m, seg = 8, cap = true) {
    if (this.lod) seg = Math.max(4, seg >> 1);
    const d = norm(sub(b, a)), t = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = norm(cross(d, t)), v = cross(d, u);
    const ring = (c, r) => Array.from({ length: seg + 1 }, (_, i) => { const k = (i % seg) / seg * TAU, x = Math.cos(k) * r, y = Math.sin(k) * r; return [0, 1, 2].map((q) => c[q] + u[q] * x + v[q] * y); });
    const mid = [0, 1, 2].map((k) => (a[k] + b[k]) / 2), A = ring(a, ra), B = ring(b, rb);
    this.grid([A, B], () => m, () => mid);
    if (cap) { this.grid([A, A.map(() => a)], () => m, () => mid, true); this.grid([B, B.map(() => b)], () => m, () => mid, true); }
  }

  // swept limb or pipe through points, one radius (or [rx, ry] pair) per point; rounded by the spline in between
  sweep(pts, rad, m, seg = 10, steps = 3) {
    if (this.lod) { seg = Math.max(5, seg >> 1); steps = Math.max(1, steps >> 1); }
    const n = pts.length - 1, Q = [], RR = [];
    const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    const at = (i) => pts[clamp(i, 0, n)], ra = (i) => { const r = rad[clamp(i, 0, n)]; return Array.isArray(r) ? r : [r, r]; };
    for (let i = 0; i < n; i++) for (let k = 0; k < steps + (i === n - 1 ? 1 : 0); k++) {
      const t = k / steps; Q.push([0, 1, 2].map((q) => cr(at(i - 1)[q], at(i)[q], at(i + 1)[q], at(i + 2)[q], t)));
      RR.push([0, 1].map((q) => Math.max(0.001, cr(ra(i - 1)[q], ra(i)[q], ra(i + 1)[q], ra(i + 2)[q], t))));
    }
    let ref = Math.abs(norm(sub(Q[1], Q[0]))[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
    const P = Q.map((c, i) => {
      const d = norm(sub(Q[Math.min(Q.length - 1, i + 1)], Q[Math.max(0, i - 1)])), u = norm(cross(d, ref)), v = cross(u, d); ref = v;
      return Array.from({ length: seg + 1 }, (_, j) => { const k = (j % seg) / seg * TAU, x = Math.cos(k) * RR[i][0], y = Math.sin(k) * RR[i][1]; return [0, 1, 2].map((q) => c[q] + u[q] * x + v[q] * y); });
    });
    const full = [P[0].map(() => Q[0]), ...P, P[0].map(() => Q[Q.length - 1])];
    this.grid(full, typeof m === 'function' ? (i, j, p) => m(p, i) : () => m, (i) => Q[clamp(i - 1 + (i === 0 ? 1 : 0), 0, Q.length - 1)]);
  }

  // road wheel. side = +1: outer face towards +X. face = { region, blur: du }: painted rim; steer: turns with the steering
  wheel4(side, x, z, r, w, face, steer = false, o = {}) {
    const seg = [26, 14, 8][this.lod], rim = o.rim ?? 0.69, dish = o.dish ?? 0.035;
    this.spin = [r, z, steer ? 4 : 1, x - side * w / 2];
    const ring = ([dx, k]) => Array.from({ length: seg + 1 }, (_, i) => { const a = (i % seg) / seg * TAU; return [x + side * dx, r + Math.cos(a) * r * k, z + Math.sin(a) * r * k]; });
    const c = () => [x - side * w / 2, r, z];
    // tyre: bulged sidewall, shoulder, tread
    const T = o.round ? (this.lod > 1 ? [[-0.004, rim], [-0.02, 0.92], [-w, 1]] : [[-0.014, rim], [-0.002, 0.78], [-0.002, 0.86], [-0.014, 0.925], [-w * 0.45, 0.965], [-w * 0.75, 0.99], [-w, 1]]) : this.lod > 1 ? [[-0.004, rim], [-0.012, 0.95], [-0.04, 1], [-w, 1]] : this.lod ? [[-0.012, rim], [0, 0.82], [-0.02, 0.97], [-0.05, 1], [-w + 0.03, 1], [-w, 0.8]]
      : [[-0.016, rim], [-0.002, 0.735], [0.001, 0.82], [-0.004, 0.91], [-0.018, 0.965], [-0.045, 0.995], [-w * 0.5, 1], [-w + 0.045, 0.995], [-w + 0.01, 0.94], [-w, 0.7]];
    this.grid(T.map(ring), () => M.rubber, c);
    // rim: lip, barrel and painted dished face
    const m = { ...M.skin, id: ++ids, l: 10 }, G = face.region, uv = (k, a) => [G[0] + (G[2] - G[0]) * (0.5 + 0.5 * Math.sin(a) * k), G[1] + (G[3] - G[1]) * (0.5 + 0.5 * Math.cos(a) * k)];
    const prof = this.lod > 1 ? [[-0.004, 1], [-0.02, 0]] : this.lod ? [[-0.012, 1], [-dish, 0.86], [-dish * 0.55, 0.25], [-dish * 0.55, 0]] : [[-0.016, 1], [-0.004, 0.985], [-0.006, 0.95], [-dish, 0.88], [-dish * 0.9, 0.6], [-dish * 0.5, 0.28], [-dish * 0.35, 0.14], [-dish * 0.35, 0]];
    const id = prof.map(([dx, k], p) => Array.from({ length: seg + 1 }, (_, i) => {
      const a = i / seg * TAU, q = prof[Math.min(p + 1, prof.length - 1)], b = prof[Math.max(p - 1, 0)], dr = (b[1] - q[1]) * r * rim || 1e-3, s = (b[0] - q[0]) / dr;
      const n = norm([1, -s * Math.cos(a), -s * Math.sin(a)]); n[0] *= side;
      return this.vert([x + side * dx, r + Math.cos(a) * r * rim * k, z + Math.sin(a) * r * rim * k], n, m, ...uv(k * 0.985, a));
    }));
    for (let p = 0; p < id.length - 1; p++) for (let i = 0; i < seg; i++) {
      const a = id[p][i], b = id[p][i + 1], d = id[p + 1][i], e = id[p + 1][i + 1];
      if (side > 0) { this.face(a, b, d); this.face(b, e, d); } else { this.face(a, d, b); this.face(b, d, e); }
    }
    this.spin = [0, 0, 0, 0];
  }

  build() {
    const g = new THREE.BufferGeometry();
    const f = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), k));
    f('position', this.pos, 3); f('normal', this.nor, 3); f('uv', this.uv, 2);
    f('aCol', this.col, 3); f('aMat', this.mat, 4); f('aWheel', this.wheel, 4);
    g.setIndex(this.n > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.idx), 1) : new THREE.BufferAttribute(new Uint16Array(this.idx), 1));
    return g;
  }
}