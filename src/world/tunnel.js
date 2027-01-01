// Road tunnels: lining with lamps, fans and lay-bys, portals at both ends, and the piece of mountain that closes over the road.
// Everything keeps clear of the carriageway plus verge (half + 2.3 m) up to 6 m.
import * as THREE from 'three';
import { road } from '../core/road.js';
import { Geo, rng, noise, smooth, lerp, clamp, rgb } from './util.js';
import { makeRow, massif, colour, EDGE } from './biomes.js';

const IN = -0.017, ROCK = -0.018;   // interior surfaces: vertex colour already holds the lamp light
const TOP = 14.4, CROWN = 8.9, WALL = 3.2, STEP = 6, NA = 14;
const LOOK = {
  serra: { lamp: '#ffc98c', wall: '#cfc8b4', face: '#8d887c', stone: 1 }, coast_rio: { lamp: '#ffd9a6', wall: '#e4ddcb', face: '#b9b1a0' }, desert_atacama: { lamp: '#ffd9a6', wall: '#d9c3a0', face: '#b08a63', stone: 1 },
  coast_california: { lamp: '#ffc887', wall: '#e2dccd', face: '#b7a88f' }, fjord_norway: { lamp: '#fff0d8', raw: 1, face: '#8b8b88', stone: 1 }, alps_snow: { lamp: '#ffe2b5', wall: '#d5d6d2', face: '#8b8d90', stone: 1 },
  egypt: { lamp: '#ffd9a6', wall: '#d8c39b', face: '#c0a069', stone: 1 }, himalaya: { lamp: '#ffcf94', raw: 1, face: '#8f8371', stone: 1 }, japan: { lamp: '#eaf2ff', wall: '#e6e8e4', face: '#a3a39e' }, brasil: { lamp: '#ffc887', wall: '#d9d2c0', face: '#99907f' },
};

export function tunnel(t, M, detail) {
  const { a, b } = t, o = LOOK[t.id], s0 = Math.floor(a / 192) * 192, g = new Geo(), r = rng((a / 24) | 0), P = (s, lat, h) => [road.x(s) + lat, road.y(s) + h, -(s - s0)], W = (s) => road.halfWidth(s) + 2.38, lamp = rgb(o.lamp);
  const len = b - a, mid = (a + b) / 2, cave = o.raw && len > 900 ? [mid - 42, mid + 42] : null, bays = [];
  for (let s = a + 200; s < b - 130; s += 264) if (!cave || Math.abs(s - mid) > 130) bays.push(Math.round((s - a) / STEP) * STEP + a);
  const bay = (s) => { let k = 0; for (const c of bays) k = Math.max(k, smooth(-6, 0, s - c) * (1 - smooth(36, 42, s - c))); return k; };
  const big = (s) => (cave ? smooth(cave[0], cave[0] + 18, s) * (1 - smooth(cave[1] - 18, cave[1], s)) : 0);
  // ring of points from the right foot over the crown to the left foot
  const ring = (s) => {
    const w = W(s), K = bay(s), B = big(s), out = [[w + 3.4 * K + 4 * B, -0.35], [w + 3.4 * K + 4 * B, 1.1], [w + 3.4 * K + 4 * B, WALL]];
    for (let i = 0; i <= NA; i++) { const q = Math.PI * i / NA, c = Math.cos(q); out.push([c * w + (c > 0 ? c * c * 3.4 * K : 0) + c * 4 * B, WALL + Math.sin(q) * (CROWN - WALL + 3 * B)]); }
    out.push([-w - 4 * B, WALL], [-w - 4 * B, 1.1], [-w - 4 * B, -0.35]);
    if (o.raw) for (const p of out) { const e = p === out[0] || p === out[out.length - 1] ? 0 : 1; if (s > a + 7 && s < b - 7) { const n = noise(s / 4.1 + p[1], p[0] / 2.7 + p[1] * 0.4) * 1.1 + noise(s / 13, p[0] / 5) * 0.8; p[0] += Math.sign(p[0]) * n * e * smooth(0, 4, Math.abs(p[0])); p[1] += (p[1] > WALL ? n * 0.9 : 0) * e; } }
    return out;
  };
  // lamp light on the lining: pulses along the tunnel, falls off towards the floor; lay-bys and the cavern have their own colour
  const light = (s, h, i, n) => {
    const p = 0.62 + 0.38 * Math.cos((s - a - 3) / 24 * Math.PI * 2), up = 0.55 + 0.45 * Math.sin(Math.PI * i / n), B = big(s), K = bay(s) * (i < n / 2 ? 1 : 0.3), k = p * up * (h < 0.4 ? 0.55 : 1) * (0.92 + 0.16 * r());
    const c = [lamp[0] * k, lamp[1] * k, lamp[2] * k], bl = [0.10, 0.42, 1.0], wh = [0.85, 1.05, 0.95], y = 0.35 + 0.65 * smooth(9, 0, h);
    for (let e = 0; e < 3; e++) c[e] = lerp(lerp(c[e], bl[e] * y * 1.2, B), wh[e] * (0.5 + 0.5 * up), K * 0.75);
    return c;
  };
  const wall = rgb(o.wall || '#7d7a74'), conc = rgb('#6f6c66'), rockC = rgb('#77736c'), dirty = rgb('#4b4843'), alb = (h) => (o.raw ? rockC : h < 0.7 ? dirty : h < WALL + 0.2 ? wall : conc);
  let A = ring(a), S = a;
  for (let s = a + STEP; s <= b + 0.1; s += STEP) {
    const C = ring(s), n = A.length - 1; g.at();
    const L0 = A.map((p, i) => light(S, p[1], i, n)), L1 = C.map((p, i) => light(s, p[1], i, n));
    for (let i = 0; i < n; i++) {
      const c = alb((A[i][1] + A[i + 1][1]) / 2), v = 0.94 + 0.1 * r(), k = g.c.length, u = [i, (S - a) / 3, i, (s - a) / 3]; g.col([1, 1, 1], o.raw ? ROCK : IN);
      g.quad(P(S, ...A[i + 1]), P(s, ...C[i + 1]), P(s, ...C[i]), P(S, ...A[i]), [u[0] + 1, u[1], u[0] + 1, u[3], u[0], u[3], u[0], u[1]]);
      [L0[i + 1], L1[i + 1], L1[i], L0[i]].forEach((l, q) => { for (let e = 0; e < 3; e++) g.c[k + q * 3 + e] = c[e] * l[e] * v; });
    }
    A = C; S = s;
  }
  // smooth shading on natural rock and on the vault
  const bar = (s, n, lat, h, t0, t1) => g.at().beam(...P(s, lat, h), ...P(n, lat, h), t0, t1);
  for (let s = a + 3; s < b - 4; s += 24) {
    if (!big(s)) for (const d of [1, -1]) { g.col('#3a3c3e'); bar(s - 0.2, s + 3.2, d * W(s) * 0.42, 8.12, 0.7, 0.16); g.col(o.lamp, 20); bar(s, s + 3, d * W(s) * 0.42, 8.01, 0.5, 0.08); }
    else { g.col('#4aa0ff', 20); for (const d of [1, -1]) bar(s, s + 8, d * (W(s) + 1.5), 0.25, 0.25, 0.12); }
  }
  for (let s = a + 15; s < b - 8; s += 24) if (!big(s) && !bay(s) && !bay(s + 1)) { // a hoop of light between the lamps: rings rushing at the rider
    const R0 = ring(s).slice(2, -2), R1 = ring(s + 0.5).slice(2, -2), inn = (p) => [p[0] - Math.sign(p[0]) * 0.07, p[1] - (p[1] > WALL + 0.1 ? 0.07 : 0)]; g.at().col(o.lamp, 20, 0.9);
    for (let i = 0; i < R0.length - 1; i++) g.quad(P(s, ...inn(R0[i + 1])), P(s + 0.5, ...inn(R1[i + 1])), P(s + 0.5, ...inn(R1[i])), P(s, ...inn(R0[i])));
  }
  for (let s = a + 6; s < b - 8; s += 12) { // cable trays, joints, reflectors
    if (!o.raw) for (const d of [1, -1]) { if (d > 0 && bay(s) + bay(s + 12) > 0) continue; const w = W(s); g.col('#4c4a45', IN, 0.7); bar(s, s + 12, d * (w - 0.12), 4.15, 0.22, 0.10); g.col('#38505e', IN, 0.8); bar(s, s + 12, d * (w - 0.03), WALL - 0.1, 0.05, 0.12); bar(s, s + 12, d * (w - 0.03), 0.95, 0.05, 0.08); }
    for (const d of [1, -1]) if (!(d > 0 && bay(s))) { g.col(d > 0 ? '#ffd27a' : '#ff5a3c', 20, 0.8).at(...P(s, d * (W(s) + 4 * big(s) - 0.06), 0.7)).box(0.06, 0.12, 0.22, false); }
  }
  for (let s = a + 60; s < b - 40; s += 96) if (!big(s)) for (const lat of [-2.1, 2.1]) { // jet fans, 7 m above the road
    g.col('#8f9498', IN, 0.55).at(...P(s, lat, 7.55), 0, Math.PI / 2).cyl(0.5, 0.5, 3.4, 12); g.col('#1c1d1f', IN).at(...P(s - 0.02, lat, 7.55), 0, Math.PI / 2).cyl(0.4, 0.4, 0.02, 12); g.col('#55595c', IN, 0.6); for (const q of [0.6, 2.8]) g.at().beam(...P(s + q, lat, 7.9), ...P(s + q, lat, 8.9), 0.08);
  }
  const ry = (s) => -Math.atan(road.dx(s));
  for (let s = a + 78; s < b - 40; s += 72) { const d = -1, w = W(s) + 4 * big(s); g.within(...P(s, d * (w - 0.1), 0), ry(s)); g.col('#0d6b3c', 20, 0.55).at(0, 2.35, 0).box(0.08, 0.62, 1.5); g.col('#e8fff0', 20, 0.8).at(0.05, 2.6, 0.2).box(0.04, 0.12, 0.8); g.at(0.05, 2.52, -0.25, 0, 0.7).box(0.04, 0.12, 0.34); g.free(); } // escape signs
  for (const c of bays) { // emergency lay-by
    const w = W(c + 18), F = (s, d) => P(s, road.halfWidth(s) + d, 0.012);
    g.at().col('#46453f', IN, 0.55); for (let s = c - 6; s < c + 42; s += 6) { const e = 2.3 + 3.6 * bay(s), f = 2.3 + 3.6 * bay(s + 6); g.quad(F(s, 2.2), F(s, e), F(s + 6, f), F(s + 6, 2.2)); }
    g.col('#e0b040', IN, 0.8); for (let s = c; s < c + 36; s += 3) g.quad(F(s, 2.32), F(s, 2.46), F(s + 1.8, 2.46), F(s + 1.8, 2.32));
    g.within(...P(c + 18, w + 3.3, 0), ry(c + 18));
    g.col('#d85a1c', 20, 0.42).at(-0.45, 0, 0).box(0.9, 2.5, 1.5); g.col('#fff3da', 20, 0.7).at(-0.92, 1.0, 0).box(0.06, 1.2, 1.1); g.col('#f7f4ea', 20, 0.8).at(-0.5, 2.6, 0).box(0.12, 0.7, 1.6); g.col('#0f7a45', 20, 0.6).at(-0.5, 3.5, 0).box(0.12, 0.9, 0.9); g.col('#ffffff', 20, 0.8).at(-0.58, 3.7, 0).box(0.04, 0.5, 0.14); g.at(-0.58, 3.88, 0).box(0.04, 0.14, 0.5);
    g.col('#c4241f', 20, 0.5).at(-0.25, 0.8, 1.6).cyl(0.13, 0.13, 0.62, 8); g.free();
    g.col('#eafff4', 20); bar(c + 8, c + 28, w + 1.6, 6.2, 0.35, 0.1);
  }
  portal(g, P, a, 1, o, W, ry, r); portal(g, P, b, -1, o, W, ry, r);
  const inside = new THREE.Mesh(g.free().build(), M.solid), grp = new THREE.Group(); grp.add(inside, new THREE.Mesh(cover(t, s0, detail), M.terrain));
  grp.children[1].receiveShadow = true; inside.castShadow = inside.receiveShadow = true;
  return { mesh: grp, s0 };
}

function portal(g, P, s, f, o, W, ry, r) {
  // local frame: x across the road, +z towards the oncoming rider
  const w = W(s), h = w - 2.38, X = h + 15.5, [x, y, z] = P(s, 0, 0); g.within(x, y, z, f < 0 ? Math.PI : 0); // square to the terrain rows and the lining, also in a bend
  const face = o.face, N = 22, arc = (i, k = 0) => { const q = Math.PI * i / N; return [Math.cos(q) * (w + k), WALL + Math.sin(q) * (CROWN - WALL + k)]; }, zf = 0.7; g.at(); g.col(face, 0);
  for (let i = 0; i < N; i++) { const p = arc(i), q = arc(i + 1); g.quad([p[0], p[1], zf], [p[0], TOP, zf], [q[0], TOP, zf], [q[0], q[1], zf]); g.col(face, 0, 0.55).quad([q[0], q[1], zf], [q[0], q[1], -0.02], [p[0], p[1], -0.02], [p[0], p[1], zf]); g.col(face, 0); }
  for (const d of [1, -1]) {
    const L = X - w, cx = d * (w + L / 2); g.col(face, 0).at(cx, -3, 0).box(L, TOP + 3, zf * 2); g.col(face, 0, 0.55).at(d * (w + 0.02), -1, 0.34).box(0.06, WALL + 1, 0.72);
    // pilasters and coping
    g.col(face, 0, 1.12); for (const q of [w + 1.7, X - 1]) g.at(d * q, -3, 0.35).box(1.7, TOP + 3.5, 1.7);
    if (o.stone) { // coursed ashlar, block by block
      for (let k = 0; k < 12; k++) for (let u = w + 0.2 - (k % 2) * 1.1; u < X; u += 2.2) { const u0 = Math.max(u, w + 0.1), u1 = Math.min(u + 2.13, X); if (u1 - u0 < 0.3) continue; const A = d * u0, B = d * u1; g.at().col(face, 0, 0.78 + 0.42 * r()); const l = Math.min(A, B), h1 = Math.max(A, B), y0 = 0.1 + k * 1.15; g.quad([l, y0, zf + 0.05], [h1, y0, zf + 0.05], [h1, y0 + 1.08, zf + 0.05], [l, y0 + 1.08, zf + 0.05]); }
    } else { g.col(face, 0, 0.7); for (let k = 1; k < 5; k++) g.at(cx, k * 2.7, zf + 0.004).box(L, 0.09, 0.02); g.at(cx, 1.4, zf).box(L - 4.6, 10.2, 0.06); g.col(face, 0, 1.08); for (let k = 0; k < 9; k++) g.at(d * (w + 3.4 + k * (L - 5.6) / 8), 1.4, zf).box(0.34, 10.2, 0.28); }
    // wing walls along the cutting
    let p = null; for (let i = 0; i <= 5; i++) { const t = i / 5, sw = s - f * (zf + t * 28), dy = road.y(sw) - road.y(s), q = [d * (h + 2.78) + f * (road.x(sw) - road.x(s)), lerp(6.4, 0.7, Math.pow(t, 0.8)) + dy, zf + t * 28]; if (p) { const n = [p, q]; g.at().col(face, 0, 0.95); const A = [p[0], p[1] - 9, p[2]], B = [q[0], q[1] - 9, q[2]], C = [q[0], q[1], q[2]], D = [p[0], p[1], p[2]], e = d * 0.55, sh = (v) => [v[0] + e, v[1], v[2]]; if (d > 0) { g.quad(B, A, D, C); g.col(face, 0, 1.15).quad(D, sh(D), sh(C), C); g.col(face, 0, 0.8).quad(sh(A), sh(B), sh(C), sh(D)); } else { g.quad(A, B, C, D); g.col(face, 0, 1.15).quad(C, sh(C), sh(D), D); g.col(face, 0, 0.8).quad(sh(B), sh(A), sh(D), sh(C)); } } p = q; }
  }
  g.col(face, 0, 1.18).at(0, TOP, 0.25).box(X * 2 + 0.8, 0.7, 2.1); g.col(face, 0, 0.9).at(0, TOP - 0.55, 0.3).box(X * 2, 0.4, 1.4);
  // collar: dressed stones or a smooth concrete ring
  const Q = o.stone ? 25 : 40; for (let i = 0; i < Q; i++) { const q0 = Math.PI * i / Q, q1 = Math.PI * (i + 1) / Q, m = (q0 + q1) / 2, k = o.stone && i === (Q - 1) / 2 ? 1.75 : 1.25, C = (q, e) => [Math.cos(q) * (w + e), WALL + Math.sin(q) * (CROWN - WALL + e)], v = o.stone ? (i % 2 ? 0.82 : 1.25) + 0.12 * r() : 1.3, gap = o.stone ? 0.012 : 0; g.at().col(face, 0, v); const A = C(q0 + gap, 0), B = C(q0 + gap, k), D = C(q1 - gap, k), E = C(q1 - gap, 0), zz = zf + (k > 1.5 ? 0.75 : 0.5); g.quad([...A, zz], [...B, zz], [...D, zz], [...E, zz]); g.col(face, 0, v * 0.8); g.quad([...B, zf], [...D, zf], [...D, zz], [...B, zz]); g.quad([...E, zf], [...A, zf], [...A, zz], [...E, zz]); }
  for (const d of [1, -1]) g.col(face, 0, 1.15).at(d * (w + 0.66), -2, zf + 0.2).box(1.22, WALL + 2, 0.7);
  // lane signals, name plate, lamps over the mouth
  for (const lat of [-0.75, -0.25, 0.25, 0.75].map((k) => k * h)) { g.col('#17191b').at(lat, 11.0, zf + 0.35).box(1.15, 1.15, 0.35); const go = lat * f > 0 === (f > 0); g.col(lat * f > 0 ? '#35ff7a' : '#ff3b2a', 20, 0.9); if (lat * f > 0) { g.at(lat, 11.45, zf + 0.54).box(0.13, 0.55, 0.04); for (const e of [1, -1]) g.at(lat + e * 0.14, 11.22, zf + 0.54, 0, 0, e * 0.75).box(0.13, 0.42, 0.04); } else for (const e of [1, -1]) g.at(lat, 11.58, zf + 0.54, 0, 0, e * 0.785).box(0.13, 0.85, 0.04, false); }
  g.col('#23272a').at(0, 12.55, zf + 0.12).box(5.4, 1.05, 0.2); g.col('#e9e4d2', 2.5); for (let i = 0; i < 9; i++) g.at(-2 + i * 0.5, 12.85, zf + 0.24).box(0.3, 0.42, 0.03);
  for (const lat of [-w * 0.8, w * 0.8]) { g.col('#3a3c3e').at(lat, 10.7, zf + 0.6).box(0.9, 0.3, 1.0); g.col(o.lamp, 9).at(lat, 10.62, zf + 0.7).box(0.7, 0.08, 0.7); }
  g.free();
}

// the mountain above the bore, same surface and same material as the terrain on both sides
function cover(t, s0, detail) {
  const st = [8, 6, 4][detail], n = (t.b - t.a) / st, LAT = [-1, -0.8, -0.55, -0.27, 0, 0.27, 0.55, 0.8, 1], nc = LAT.length + 2, P = [], N = [], C = [], A = [], K = [], I = [], o = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let j = 0; j <= n; j++) {
    const s = t.a + j * st, r = makeRow(s); r.tn = t; r.tp = Math.max(0.01, r.tp); const w = r.half + EDGE;
    for (let i = 0; i < nc; i++) {
      const sk = i === 0 || i === nc - 1, lat = sk ? Math.sign(i - 1) * (w + 1.6) : LAT[i - 1] * w, y = r.ry + massif(r, lat), e = 1.5, q = { ...r, s: s + 2, tp: Math.min(r.tp + 2, r.tp + 2) };
      const dx = (massif(r, lat + e) - massif(r, lat - e)) / (2 * e), ds = clamp((massif(q, lat) - y + r.ry) / 2, -2, 2) * (s > (t.a + t.b) / 2 ? -1 : 1), v = 1 / Math.hypot(dx, ds, 1);
      P.push(r.rx + lat, y - (sk ? 0.6 : 0), -(s - s0)); N.push(-dx * v, v, ds * v); colour(r, 1, 30, y, v, o); C.push(o[0], o[1], o[2]); K.push(o[5], o[6], o[7]); A.push(o[3], y - r.waterY, 30, o[4]);
      if (j && i) { const k = j * nc + i; I.push(k - nc - 1, k - nc, k, k - nc - 1, k, k - 1); }
    }
  }
  const g = new THREE.BufferGeometry(); for (const [k, a, z] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['aRock', K, 3], ['aMat', A, 4]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, z)); g.setIndex(I); return g;
}
