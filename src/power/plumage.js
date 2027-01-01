// Racing bodywork for the birds, on top of the mesh kit: faceted fairings with creased shoulders and raked panel gaps, blades for
// feathers, forks and shocks for limbs, and a whole wing (arm, forearm, hand, primaries, secondaries, tertials, aero plates).
// Besides `aRig` every vertex carries `aSkin`: second bone, its weight, distance to the quill (twist), painted shade.
import * as THREE from 'three';
import { Kit, mix, norm } from './kit.js';
import { SLOT as S } from './palette.js';

const rad = Math.PI / 180, lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1);
const keys = (list, s) => { let i = 0; while (i < list.length - 2 && s > list[i + 1][0]) i++; const [a, x] = list[i], [b, y] = list[i + 1]; return lerp(x, y, clamp((s - a) / (b - a), 0, 1)); };
const pick = (v, ...a) => (typeof v === 'function' ? v(...a) : v);

// outlines of a blade: stations [t, leading edge, trailing edge] in half widths; the last one is the point
const BLADE = {
  katana: [[0, -0.5, 0.55], [0.22, -0.72, 0.95], [0.50, -0.70, 0.88], [0.80, -0.62, 0.62], [1, -0.56, -0.50]], // primaries: long, cut on the slant
  chisel: [[0, -0.6, 0.6], [0.28, -0.88, 0.95], [0.62, -0.88, 1], [0.84, -0.80, 0.84], [1, -0.40, 0.05]], // secondaries, tail
  scythe: [[0, -0.5, 0.55], [0.20, -0.75, 0.95], [0.48, -0.68, 0.84], [0.76, -0.52, 0.52], [1, -0.30, -0.24]],
  broad: [[0, -0.6, 0.6], [0.30, -0.92, 0.95], [0.64, -0.92, 1], [0.86, -0.72, 0.80], [1, -0.30, 0.10]], // the owl's quiet edge
  plate: [[0, -0.75, 0.75], [0.66, -0.95, 1], [1, -0.45, 0.10]], // aero panels over the arm
};

export class Plumage extends Kit {
  constructor() { super(); this.skin = []; this.shade = 1; }
  tri(...a) { super.tri(...a); for (let i = 0; i < 3; i++) this.skin.push(0, 0, 0, this.shade); }
  geometry() { const g = super.geometry(); g.setAttribute('aSkin', new THREE.Float32BufferAttribute(this.skin, 4)); return g; }
  // one flat facet facing `out`; vertices are points or { p, f: flex, e: distance to the quill, k: shade }
  facet(P, out, slot, bone, { k = 1, bone2 = 0, w = 0 } = {}) {
    for (let i = 1; i < P.length - 1; i++) {
      let v = [P[0], P[i], P[i + 1]].map((q) => (q.p ? q : { p: q })), c = cross(sub(v[1].p, v[0].p), sub(v[2].p, v[0].p));
      if (Math.hypot(...c) < 1e-10) continue;
      if (dot(c, out) < 0) { v = [v[0], v[2], v[1]]; c = [-c[0], -c[1], -c[2]]; } const n = norm(c);
      for (const o of v) { this.pos.push(...o.p); this.nor.push(...n); this.rig.push(slot, bone, o.f || 0); this.skin.push(bone2, w, o.e || 0, (o.k ?? 1) * k); }
    }
  }
  // solid plate: outline P (3D points, roughly flat), thickness th along n, a raised keel in the middle
  slab(P, n, th, slot, bone, { rim = slot, k = 1, crown = 0 } = {}) {
    n = norm(n); const c = P.reduce((a, p) => add(a, p, 1 / P.length), [0, 0, 0]), T = P.map((p) => add(p, n, th / 2)), L = P.map((p) => add(p, n, -th / 2)), top = add(c, n, th / 2 + crown);
    if (crown) T.forEach((p, i) => this.facet([top, p, T[(i + 1) % T.length]], n, slot, bone, { k })); else this.facet(T, n, slot, bone, { k });
    this.facet(L, [-n[0], -n[1], -n[2]], slot, bone, { k: k * 0.8 });
    P.forEach((p, i) => { const j = (i + 1) % P.length; this.facet([T[i], T[j], L[j], L[i]], sub(mix(p, P[j], 0.5), c), rim, bone, { k: k * 0.7 }); });
  }

  // fairing: rows [z, y, width, height] and half a cross section [x, y, rake], from the ridge of the back to the keel.
  // panels: [first row, last row]; each one flares over the next, with a dark gap between them. slot(strip, panel)
  // Returns the surface: (z, s along the section, side q, height) => { p, n }
  cowl(rows, sec, bone, { panels = [[0, rows.length - 1]], slot = () => S.main, lip = 0.06, gap = 0.012, k = [], caps = true } = {}) {
    const dir = Math.sign(rows[rows.length - 1][0] - rows[0][0]), pt = (r, j, q, g = 1) => [sec[j][0] * r[2] * g * q, r[1] + sec[j][1] * r[3] * g, r[0] + (sec[j][2] || 0)], axis = (a, b, y) => { const m = mix(a, b, 0.5); return [m[0], m[1] - y, 0]; };
    panels.forEach(([a, b], p) => {
      const G = (i) => 1 + lip * ((i - a) / Math.max(1, b - a));
      for (const q of [1, -1]) for (let j = 0; j < sec.length - 1; j++) {
        const s = slot(j, p); if (s === null) continue;
        for (let i = a; i < b; i++) { const A = pt(rows[i], j, q, G(i)), B_ = pt(rows[i], j + 1, q, G(i)), C = pt(rows[i + 1], j + 1, q, G(i + 1)), D = pt(rows[i + 1], j, q, G(i + 1)); this.facet([A, B_, C, D], axis(A, C, (rows[i][1] + rows[i + 1][1]) / 2), s, bone, { k: k[j] ?? 1 }); }
        const r = rows[b], A = pt(r, j, q, G(b)), B_ = pt(r, j + 1, q, G(b)), t = [r[0] - dir * gap, r[1], r[2], r[3]]; this.facet([A, B_, pt(t, j + 1, q, G(b) - 0.16), pt(t, j, q, G(b) - 0.16)], [0, 0, dir], S.dark, bone, { k: 0.6 });
      }
    });
    if (caps) for (const [r, d] of [[rows[0], -dir], [rows[rows.length - 1], dir]]) for (const q of [1, -1]) this.facet(sec.map((_, j) => pt(r, j, q)), [0, 0, d], S.dark, bone);
    return (z, s, q, h = 0) => {
      let i = 0; while (i < rows.length - 2 && (z - rows[i + 1][0]) * dir > 0) i++;
      const j = Math.min(sec.length - 2, Math.floor(s)), t = clamp((z - rows[i][0]) / (rows[i + 1][0] - rows[i][0]), 0, 1), u = rows[i].map((v, c) => lerp(v, rows[i + 1][c], t)); let g = 1;
      for (const [a, b] of panels) if (i >= a && i < b) g = 1 + lip * ((i + t - a) / Math.max(1, b - a));
      const n = norm([(sec[j][1] - sec[j + 1][1]) * u[3] * q, (sec[j + 1][0] - sec[j][0]) * u[2], 0]), p = mix(pt(u, j, q, g), pt(u, j + 1, q, g), s - j); return { p: [p[0] + n[0] * h, p[1] + n[1] * h, p[2]], n };
    };
  }
  // raised badge, lens or stripe on a fairing: outline of [z, s] inside one strip
  badge(at, q, P, slot, bone, { h = 0.004, k = 1, rim = S.dark } = {}) {
    const T = P.map(([z, s]) => at(z, s, q, h)), n = T.reduce((a, t) => add(a, t.n), [0, 0, 0]), L = P.map(([z, s]) => at(z, s, q, -0.004).p), c = T.reduce((a, t) => add(a, t.p, 1 / T.length), [0, 0, 0]);
    this.facet(T.map((t) => t.p), n, slot, bone, { k }); T.forEach((t, i) => { const j = (i + 1) % T.length; this.facet([t.p, T[j].p, L[j], L[i]], sub(mix(t.p, T[j].p, 0.5), c), rim, bone, { k: 0.7 }); });
  }
  // side panel with cooling fins: a dark slot in a raised frame, raked gills over it
  louvres(at, q, z0, z1, s0, s1, n, bone, slot = S.main, rake = 0.03) {
    const e = 0.10 * (s1 - s0); this.badge(at, q, [[z0 - 0.012, s0 - e], [z1 + 0.012, s0 - e], [z1 + rake + 0.012, s1 + e], [z0 + rake - 0.012, s1 + e]], slot, bone, { h: 0.005 }); this.badge(at, q, [[z0, s0], [z1, s0], [z1 + rake, s1], [z0 + rake, s1]], S.dark, bone, { h: 0.006, k: 0.25 });
    const d = (z1 - z0) / n;
    for (let i = 0; i < n; i++) { const z = z0 + d * i, a = (zz, s, h) => at(zz, s, q, h).p; this.facet([a(z, s0, 0.007), a(z + d * 0.55, s0, 0.014), a(z + d * 0.55 + rake, s1, 0.014), a(z + rake, s1, 0.007)], at(z, (s0 + s1) / 2, q, 0).n, S.metal, bone, { k: 0.35 }); }
  }
  // armour plate that wraps a fairing: from z0 to z1, s0 to s1 along the section, low in front and lifted behind, so that plates overlap like scales.
  // rake: how far the lower edge runs back; cut: same for the rear edge; edge: colour of the lip
  armor(at, q, { z0, z1, s0, s1, rake = 0, cut = rake, h = 0.016, slot = S.main, edge = S.dark, k = 1 }, bone) {
    const V = [s0]; for (let v = Math.floor(s0) + 1; v < s1 - 0.02; v++) V.push(v - 0.001, v + 0.001); V.push(s1);
    const N = 3, P = (i, v, lift) => { const t = i / N, u = (v - s0) / (s1 - s0), z = lerp(z0 + rake * u, z1 + cut * u, t); return at(z, v, q, lift ?? 0.004 + h * t); };
    for (let j = 0; j < V.length - 1; j++) {
      const a = V[j], b = V[j + 1];
      for (let i = 0; i < N; i++) this.facet([P(i, a).p, P(i, b).p, P(i + 1, b).p, P(i + 1, a).p], P(i, (a + b) / 2).n, slot, bone, { k });
      this.facet([P(N, a).p, P(N, b).p, P(N, b, -0.004).p, P(N, a, -0.004).p], [0, 0, 1], edge, bone, { k: 0.8 });
    }
    for (const [v, o] of [[s0, V[1]], [s1, V[V.length - 2]]]) for (let i = 0; i < N; i++) { const a = P(i, v).p, b = P(i + 1, v).p; this.facet([a, b, P(i + 1, v, -0.004).p, P(i, v, -0.004).p], sub(a, P(i, o).p), edge, bone, { k: 0.7 }); }
  }
  // sleeve of overlapping lames around a limb from a to b: the muscle of the wing. from, to: degrees, 0 ahead, 90 up, 180 behind
  sleeve(a, b, { n = 3, r0, r1, t0 = 0, t1 = 1, from = -75, to = 165, deep = 1.35, slots = [S.main], edge = S.dark, sides = 7 }, bone) {
    const axis = sub(b, a), arc = (c, r, i) => { const t = (from + ((to - from) * i) / sides) * rad, z = -Math.cos(t); return add([c[0], c[1] + Math.sin(t) * r, c[2] + z * r * (z > 0 ? deep : 1)], axis, 0.10 * Math.sin(t)); }; // skewed: the lames sweep back over the top
    const R_ = (t) => lerp(r0, r1, t) * (0.92 + 0.30 * Math.sin(Math.PI * Math.min(1, t * 1.15))); // a belly, like a muscle
    for (let m = 0; m < n; m++) {
      const u = lerp(t0, t1, m / n), v = lerp(t0, t1, (m + 1) / n) + 0.03, A = mix(a, b, u), C = mix(a, b, v), ra = R_(m / n), rb = R_((m + 1) / n) * 1.14, s = slots[m % slots.length];
      for (let i = 0; i < sides; i++) {
        const P = arc(A, ra, i), Q = arc(A, ra, i + 1), W = mix(a, b, lerp(u, v, 0.80)), rw = lerp(ra, rb, 0.80), X = arc(W, rw, i), Y = arc(W, rw, i + 1), R = arc(C, rb, i + 1), T = arc(C, rb, i), o = sub(mix(P, R, 0.5), mix(A, C, 0.5));
        this.facet([P, Q, Y, X], o, s, bone); this.facet([X, Y, R, T], o, edge, bone); // painted lip
        this.facet([T, R, arc(C, rb * 0.80, i + 1), arc(C, rb * 0.80, i)], axis, S.dark, bone, { k: 0.7 });
      }
    }
  }
  // light set in the keel: bezel, dark well, lit hexagon with a bar across it
  core(c, r, bone, n = [0, -1, 0]) { const o = (h) => add(c, n, h); this.disc(o(0.004), n, r, S.metal, bone, 6); this.disc(o(0.007), n, r * 0.80, S.dark, bone, 6); this.disc(o(0.010), n, r * 0.58, S.glow, bone, 6); this.facet([[-r * 0.9, 0, -r * 0.09], [r * 0.9, 0, -r * 0.09], [r * 0.9, 0, r * 0.09], [-r * 0.9, 0, r * 0.09]].map((p) => add(o(0.013), p)), n, S.metal, bone); }
  // row of swept fins along the spine, like the seat hump of a racer
  spines(at, z0, z1, n, h, slot, bone) { for (let i = 0; i < n; i++) { const z = lerp(z0, z1, i / Math.max(1, n - 1)), g = h * (1 - 0.45 * i / n), y = (zz) => at(zz, 0, 1).p[1] - 0.010; this.slab([[0, y(z), z], [0, y(z) + g * 0.75, z + g * 1.5], [0, y(z) + g, z + g * 2.5], [0, y(z + g * 1.7), z + g * 1.7]], [1, 0, 0], 0.016, i % 2 ? S.dark : slot, bone, { crown: 0.006 }); } }

  // faceted tube through [z, y, half width, half height, x]: bills, necks, legs
  prism(path, slot, bone, { sides = 6, k = 1, x = 0, caps = false } = {}) {
    const X = (r) => x + (r[4] || 0), V = path.map((r, i) => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let U = [0, -(b[0] - a[0]) / l, (b[1] - a[1]) / l]; if (U[1] < 0) U = [0, -U[1], -U[2]];
      return Array.from({ length: sides }, (_, j) => { const t = Math.PI / 2 + (j / sides) * Math.PI * 2, c = Math.cos(t) * r[2], s = Math.sin(t) * r[3]; return [X(r) + c, r[1] + U[1] * s, r[0] + U[2] * s]; });
    }), C = path.map((r) => [X(r), r[1], r[0]]);
    for (let i = 0; i < path.length - 1; i++) for (let j = 0; j < sides; j++) { const n = (j + 1) % sides; this.facet([V[i][j], V[i][n], V[i + 1][n], V[i + 1][j]], sub(mix(V[i][j], V[i + 1][n], 0.5), mix(C[i], C[i + 1], 0.5)), pick(slot, i, j), bone, { k }); }
    if (caps) for (const [i, o] of [[0, 1], [path.length - 1, path.length - 2]]) this.facet(V[i], sub(C[i], C[o]), S.dark, bone);
  }
  // machined hinge: hub, dark groove, bolt, axis d
  hinge(c, d, r, bone, slot = S.metal) {
    d = norm(d); const p = (h) => add(c, d, h * r), rod = (a, b, x, y, s, n) => this.loft([{ c: p(a), rx: x * r, ry: x * r }, { c: p(b), rx: y * r, ry: y * r }], s, bone, { sides: n });
    rod(-0.70, 0.70, 1, 1, slot, 10); this.shade = 0.5; rod(-0.78, 0.78, 0.72, 0.72, S.dark, 8); this.shade = 1; rod(-0.95, 0.95, 0.40, 0.34, slot, 6);
  }
  // inverted fork: bright tube, clamp, dark stanchion
  fork(a, b, r, bone, tube = S.metal, leg = S.dark) { this.rod(a, mix(a, b, 0.62), r, r, tube, bone, 8); this.rod(mix(a, b, 0.56), mix(a, b, 0.68), r * 1.25, r * 1.25, S.dark, bone, 8); this.rod(mix(a, b, 0.6), b, r * 0.62, r * 0.62, leg, bone, 7); }
  // coil-over shock: damper rod and spring
  shock(a, b, r, bone, spring = S.second, n = 5) {
    this.rod(a, b, r * 0.5, r * 0.42, S.metal, bone, 6);
    for (let i = 0; i < n; i++) { const p = mix(a, b, 0.14 + (0.74 * i) / n), q = mix(a, b, 0.14 + (0.74 * (i + 0.55)) / n); this.loft([{ c: p, rx: r, ry: r }, { c: q, rx: r * 1.05, ry: r * 1.05 }], spring, bone, { sides: 7, caps: false }); }
  }

  // a feather as a winglet: two flat facets that meet on a ridge, the tip in its own colour. q: which edge trails
  blade(root, dir, up, L, W, { slots = [S.main], tip = null, shape = 'chisel', bend = 0, droop = 0, ridge = 0.22, flex = [0, 0], q = 1, bone = 0, bone2 = 0, w = 0, k = 1, base = 0.5 }) {
    dir = norm(dir); const side = norm(cross(dir, up)), n = norm(cross(side, dir)), O = BLADE[shape], N = O.length - 1;
    const st = O.map(([t, a, b]) => {
      const c = add(add(add(root, dir, L * t), side, bend * L * t * t), n, -droop * L * t * t), f = flex[0] + (flex[1] - flex[0]) * t * t, sh = lerp(base, 1, clamp(t / 0.5, 0, 1));
      const v = (x, y) => ({ p: add(add(c, side, x * W * q), n, y * W), f, e: x * W * t, k: sh * k }); return { l: v(a, -ridge * 0.6), m: v(lerp(a, b, 0.36), t === 1 ? -ridge * 0.4 : ridge * 0.5), r: v(b, -ridge) };
    });
    for (let i = 0; i < N; i++) {
      const s = tip !== null && i === N - 1 ? tip : slots[Math.min(slots.length - 1, Math.floor((i / N) * slots.length))], a = st[i], b = st[i + 1], o = { bone2, w };
      this.facet([a.l, a.m, b.m, b.l], n, s, bone, o); this.facet([a.m, a.r, b.r, b.m], n, s, bone, { ...o, k: 0.70 });
    }
  }

  // w: joints S E W H (right side) | ang, len: keys over s, 0 tip of the hand, 1 wrist, 2 elbow, 3 shoulder (degrees from +X towards the tail)
  // n: [primaries, secondaries, tertials] | rows: aero plates above and below | arm: colours of the limb and of its fairing
  wing(w, B) {
    for (const q of [1, -1]) {
      const [b0, b1, b2] = q > 0 ? [B.wingR, B.midR, B.tipR] : [B.wingL, B.midL, B.tipL], m = (p) => [p[0] * q, p[1], p[2]];
      const at = (s) => { // place on the wing: a feather near a joint follows both bones, so the fan opens and closes
        const p = s < 1 ? mix(w.H, w.W, s) : s < 2 ? mix(w.W, w.E, s - 1) : mix(w.E, w.S, s - 2), a = keys(w.ang, s) * rad;
        const [bone, bone2, k] = s < 1.3 ? [b2, b1, ease((s - 0.3) / 1.0)] : s < 2.45 ? [b1, b0, ease((s - 1.6) / 0.8)] : [b0, B.body, 0.5 * ease((s - 2.6) / 0.4)];
        return { p, d: [Math.cos(a) * q, 0, Math.sin(a)], L: keys(w.len, s), bone, bone2, w: k };
      };
      const lay = (s, o) => {
        const c = at(s), p = add(m(c.p), c.d, o.back || 0), sd = norm(cross(c.d, [0, 1, 0]));
        this.blade([p[0], p[1] + o.y, p[2]], [c.d[0], o.lift || 0, c.d[2]], norm(add([0, 1, 0], sd, -(o.tilt ?? 0.10) * q)), c.L * (o.f ?? 1), o.W, { ...o, bend: (o.bend || 0) * q, q, bone: c.bone, bone2: c.bone2, w: c.w });
      };
      const [np, ns, nt] = w.n, F = [];
      for (let i = 0; i < np; i++) F.push(i / np); for (let i = 0; i < ns; i++) F.push(1 + i / ns); for (let i = 0; i < nt; i++) F.push(2 + (i + 0.3) / nt);
      F.forEach((s, i) => {
        const o = s < 1 ? w.primary : w.secondary;
        lay(s, { droop: s < 1 ? 0.05 : 0.10, ...o, slots: pick(o.slots, s, i), tip: pick(o.tip, s, i) ?? null, y: -0.002 * (i % 2), flex: s < 1 ? [0, lerp(1, 0.6, s)] : [0, lerp(0.6, 0.2, (s - 1) / 2)] });
      });
      for (const r of w.rows) for (let i = 0; i < r.n; i++) {
        const s = lerp(r.s?.[0] ?? 0.05, r.s?.[1] ?? 2.95, (i + 0.5) / r.n);
        lay(s, { droop: 0.10, shape: 'plate', base: 0.8, ridge: 0.14, tilt: 0.17 * Math.sign(r.y), ...r, slots: pick(r.slots, s, i), tip: pick(r.tip, s, i) ?? null, y: r.y, flex: s < 1 ? [0, 0.22 * (r.f || 0.3)] : [0, 0] });
      }
      const r = w.r || 0.034, A = w.arm, SH = m(w.S), E = m(w.E), W = m(w.W), H = m(w.H), off = (p, y, z = 0) => [p[0], p[1] + y, p[2] + z], [cf, cb] = w.chord || [1.1, 2.4];
      // fairing over the leading edge: a sharp nose, a high crease, a long flat back. a, b: ends; k0, k1: size
      const spar = (a, b, k0, k1, slot, nose, bone) => {
        const sec = (p, k) => [[0, -0.1, -cf], [0, 0.95, -cf * 0.25], [0, 0.75, cb * 0.45], [0, 0.25, cb], [0, -0.55, cb * 0.35]].map((o) => add(p, o, r * k)), X = sec(a, k0), Y = sec(b, k1), D = [[0, 1, -1.2], [0, 1, 0.1], [0, 1, 0.6], [0, -1, 0.4], [0, -1, -0.5]];
        for (let j = 0; j < 5; j++) { const n = (j + 1) % 5; this.facet([X[j], X[n], Y[n], Y[j]], D[j], j === 0 || (j === 2 && A.stripe !== undefined) ? (j ? A.stripe : nose) : slot, bone, { k: j === 2 ? 0.88 : j > 2 ? 0.8 : 1 }); }
        this.facet(X, sub(a, b), S.dark, bone); this.facet(Y, sub(b, a), S.dark, bone);
      };
      const U = A.upper !== undefined; if (U) spar(mix(SH, E, 0.12), mix(SH, E, 0.86), 1.15, 1.0, A.upper, A.nose, b0);
      spar(mix(E, W, 0.05), mix(E, W, 0.90), 1.05, 0.95, A.fore, A.nose, b1); spar(mix(W, H, 0.06), mix(W, H, 1.15), 0.95, 0.5, A.hand, A.handNose ?? A.nose, b2);
      // muscle: armoured deltoid over the upper arm, vambrace on the forearm, a cutter that runs out past the hand, a running light below the nose
      const Ms = w.muscle || [S.main], lip = w.lip ?? S.second, up = (p, z = 0) => off(p, r * 0.15, z), G = r * (w.mass || 1.9);
      this.sleeve(up(mix(SH, E, -0.20)), up(E), { r0: G * 1.15, r1: G * 0.74, t1: 0.90, slots: Ms, edge: lip }, b0); this.sleeve(up(E), up(W), { n: 3, r0: G * 0.82, r1: G * 0.58, t0: 0.10, t1: 0.90, from: -80, to: 110, slots: Ms, edge: lip }, b1);
      const out = add(H, sub(H, W), w.cutter ?? 0.75), ed = A.cutter ?? S.metal;
      this.slab([off(mix(W, H, -0.10), 0, -r * 1.5), off(mix(W, H, 0.7), 0, -r * 1.75), out, off(mix(W, H, 0.9), 0, r * 0.3), off(W, 0, r * 0.8)], [0, 1, 0], r * 0.42, ed, b2, { crown: r * 0.30, rim: ed });
      for (const [a, b, s0, s1, bn] of [[E, W, 0.16, 0.88, b1], [W, H, 0.12, 1.0, b2]]) { const u = mix(a, b, s0), v = mix(a, b, s1); this.slab([off(u, -r * 0.95, -r * 1.02), off(v, -r * 0.70, -r * 0.92), off(v, -r * 0.72, -r * 0.62), off(u, -r * 0.97, -r * 0.62)], [0, -1, -0.5], 0.006, S.glow, bn, { rim: S.dark }); }
      // exposed running gear: a fork along the upper arm, a coil-over and a thin rod under the forearm
      const y = U ? -r * 0.55 : r * 0.35; this.fork(off(SH, y, r * 0.2), off(E, y, r * 0.2), r * (U ? 0.55 : 0.85), b0, A.tube); this.fork(off(SH, y - r * 0.2, r * 1.6), off(E, y - r * 0.2, r * 1.1), r * 0.42, b0, S.metal);
      this.shock(off(mix(E, W, 0.02), -r * 0.85, r * 0.9), off(mix(E, W, 0.80), -r * 0.75, r * 0.7), r * 0.46, b1, A.spring); this.fork(off(mix(W, E, 0.02), -r * 0.8, -r * 0.1), off(mix(W, E, 0.85), -r * 0.85, -r * 0.1), r * 0.34, b1, A.tube);
      this.hinge(SH, [q * 0.25, 1, 0], r * 1.5, b0, A.joint); this.hinge(off(E, r * 0.25), [0, 1, 0], r * 1.35, b1, A.joint); this.hinge(off(W, r * 0.2), [0, 1, 0], r * 1.25, b2, A.joint);
    }
  }

  // tail: blades from the outer pair to the centre, with plates over and under their roots
  fan({ n, L, W, spread, z, y = 0.02, x = 0.05, slots, tip = null, shape = 'chisel', lc = 1, droop = 0.05, covers, coverL = 0.42 }, bone) {
    const one = (t, o) => { const a = t * spread * rad, e = Math.abs(t); this.blade([t * x, y - e * 0.02 + (o.dy || 0), z], [Math.sin(a), 0, Math.cos(a)], norm([t * 0.35, 1, 0]), lerp(L[0], L[1], Math.pow(e, lc)) * (o.f || 1), W * (o.w || 1), { slots: pick(slots, e), tip: pick(tip, e) ?? null, shape, droop, flex: [0, 0.4], q: t < 0 ? -1 : 1, bone, base: 0.6, ...o }); };
    for (let i = 0; i < n; i++) one(((i / (n - 1)) * 2 - 1), { dy: -Math.abs(i - (n - 1) / 2) * 0.003 });
    if (covers) for (const s of [1, -1]) for (let i = 0; i < 4; i++) one(((i / 3) * 2 - 1) * 0.7, { dy: s > 0 ? 0.016 : -0.030, f: coverL * Math.min(1, (L[1] / L[0]) * 1.6), w: 1.4, slots: covers, tip: null, shape: 'plate', flex: [0, 0.05] });
  }
}
