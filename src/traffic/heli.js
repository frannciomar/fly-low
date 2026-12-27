// Police and news helicopters. Origin at the cabin centre; the fuselage is an unwrapped loft with painted glazing.
import { Builder, M, mat, lerp, clamp } from './builder.js';
import { curve } from './surface.js';
import { regions, round, rect, ell } from './atlas.js';
import { skin, INK } from './cars.js';

const { GLASS, FRIT, BLACK, GLOSS, DRL } = INK, SD = [-1, 1], TAU = Math.PI * 2, no = (o) => ({ ...o, mk: false });
// stations: half width, bottom, top, height of the widest point
const Z = [-2.62, -2.5, -2.3, -2.0, -1.6, -1.1, -0.5, 0.2, 0.9, 1.5, 2.0, 2.5, 3.1, 4.2, 5.4, 6.25];
const wF = curve([[-2.62, 0.02], [-2.5, 0.36], [-2.3, 0.56], [-2.0, 0.74], [-1.6, 0.88], [-1.1, 0.96], [-0.4, 0.98], [0.6, 0.95], [1.3, 0.78], [2.0, 0.46], [2.6, 0.27], [4.2, 0.19], [6.25, 0.12]]);
const bF = curve([[-2.62, -0.4], [-2.5, -0.6], [-2.2, -0.76], [-1.6, -0.88], [-0.6, -0.92], [0.8, -0.88], [1.6, -0.62], [2.3, -0.12], [3.0, 0.18], [4.2, 0.36], [6.25, 0.56]]);
const tF = curve([[-2.62, -0.36], [-2.5, -0.14], [-2.2, 0.16], [-1.8, 0.5], [-1.3, 0.86], [-0.8, 1.03], [0, 1.08], [0.9, 1.05], [1.6, 0.92], [2.3, 0.78], [3.0, 0.76], [4.2, 0.8], [6.25, 0.86]]);
const mF = (z) => lerp(bF(z), tF(z), 0.44), Q = 0.8;
const at = (z, t) => { const a = (t - 0.5) * Math.PI, c = Math.cos(a), s = Math.sin(a), m = mF(z); return [wF(z) * Math.max(0, c) ** Q, m + (s > 0 ? tF(z) - m : m - bF(z)) * Math.sign(s) * Math.abs(s) ** Q, z]; };
const tAt = (z, y) => { const m = mF(z), h = y > m ? tF(z) - m : m - bF(z), k = clamp((y - m) / (h || 1), -1, 1); return 0.5 + Math.asin(Math.sign(k) * Math.abs(k) ** (1 / Q)) / Math.PI; };
const surf = { U: 8.87, vmin: 0, vmax: 2.4, yref: 0, side: (z, y) => [z + 2.62, tAt(z, y) * 2.4], at: (u, v) => [u, v], raw: (z, t) => [z + 2.62, t * 2.4] };
const PANEL = [-1.0, 1.55];

function paint(p, news, text) {
  const col = news ? ['#d01226', '#9c0a1a'] : ['#123a9c', '#0a2468'], line = news ? '#14181f' : '#d8c21a';
  p.shade('at', 0, 0, surf.U, 0.7, [0, 0.3]);
  // sweeping colour from the belly to the tail
  p.fill('raw', [[-2.7, 0], [-2.7, 0.2], [-1.9, 0.27], [-0.4, 0.3], [0.9, 0.36], [1.7, 0.6], [2.4, 1], [6.3, 1], [6.3, 0]], { c: col, k: 1 });
  p.line('raw', [[-2.4, 0.215], [-1.9, 0.29], [-0.4, 0.325], [0.85, 0.385], [1.6, 0.62], [2.25, 1]], 0.045, { c: line, k: 1 });
  if (text) p.text('side', [0.2, -0.26], news ? 'TV NEWS' : 'POLICE', 0.27, { c: news ? '#14181f' : '#0a2468', k: 0.8 }, news ? '900 italic' : '900', 1.9);
  // canopy, chin windows, door and cabin glazing
  const W = (P, r = 0.08) => { const O = round(P, r); p.fill('side', O, GLOSS); const cz = O.reduce((s, q) => s + q[0], 0) / O.length, cy = O.reduce((s, q) => s + q[1], 0) / O.length; p.fill('side', O.map(([z, y]) => [z + Math.sign(cz - z) * Math.min(0.035, Math.abs(cz - z)), y + Math.sign(cy - y) * Math.min(0.03, Math.abs(cy - y))]), { ...GLASS, c: ['#20303a', '#0f181e', '#0a1014'] }); };
  p.fill('raw', [[-2.45, 1.02], [-2.42, 0.62], [-1.95, 0.5], [-1.42, 0.53], [-1.18, 0.72], [-1.02, 1.02]], GLOSS); p.fill('raw', [[-2.36, 0.955], [-2.33, 0.655], [-1.94, 0.55], [-1.48, 0.575], [-1.27, 0.74], [-1.12, 0.955]], { ...GLASS, c: ['#20303a', '#0f181e', '#0a1014'] });
  p.fill('raw', round([[-2.32, 0.5], [-2.22, 0.27], [-1.75, 0.27], [-1.7, 0.42], [-1.98, 0.455]], 0.05), GLASS);
  W([[-1.08, 0.72], [-1.28, 0.36], [-1.22, 0.22], [-0.42, 0.22], [-0.42, 0.76], [-0.9, 0.8]], 0.09); W([[-0.27, 0.22], [0.42, 0.22], [0.42, 0.76], [-0.27, 0.76]], 0.1); W([[0.6, 0.26], [1.06, 0.3], [1.0, 0.68], [0.6, 0.74]], 0.1);
  p.gap('side', [[-0.35, 0.86], [-0.35, -0.72]], 0.014); p.gap('side', [[-1.34, 0.2], [-1.2, -0.3], [-1.1, -0.7], [-0.35, -0.74]], 0.014); p.gap('side', [[-0.35, -0.74], [0.52, -0.72], [0.52, 0.86]], 0.014);
  p.fill('side', rect(-0.62, 0.08, -0.46, 0.115, 0.01), BLACK); p.fill('side', rect(-0.24, 0.08, -0.08, 0.115, 0.01), BLACK);
  p.fill('side', rect(1.55, 0.42, 1.95, 0.6, 0.03), BLACK); for (let i = 0; i < 5; i++) p.line('side', [[1.57, 0.45 + i * 0.032], [1.93, 0.45 + i * 0.032]], 0.012, { c: '#4a4e52', k: 0.4 });
  p.line('side', [[2.9, 0.5], [6.0, 0.72]], 0.01, no({ c: '#000', a: 0.3 }));
}

const heli = (news) => (lod) => {
  const b = new Builder(lod), n = news ? 'heliN' : 'heliP', fine = lod < 1, nT = [22, 14, 8][lod];
  skin(n, surf, (p) => paint(p, news, true)); skin(n + 'L', surf, (p) => paint(p, news, true), { side: -1, z0: PANEL[0], z1: PANEL[1] });
  // fuselage
  const zs = [...new Set([...Z, ...PANEL])].sort((a, c) => a - c), rows = []; for (let i = 0; i < zs.length - 1; i++) { rows.push(zs[i]); if (fine && zs[i + 1] - zs[i] > 0.25) rows.push((zs[i] + zs[i + 1]) / 2); } rows.push(zs[zs.length - 1]);
  const uv = (R, u0, u1, z, t) => [lerp(R[0], R[2], (z - u0) / (u1 - u0)), lerp(R[1], R[3], t)], full = [Z[0], Z[Z.length - 1]];
  for (const s of SD) {
    const segs = s > 0 ? [[full[0], full[1], n, full]] : [[full[0], PANEL[0], n, full], [PANEL[0], PANEL[1], n + 'L', PANEL], [PANEL[1], full[1], n, full]];
    for (const [a, c, R, d] of segs) {
      const zz = rows.filter((z) => z > a - 1e-6 && z < c + 1e-6), id = zz.map((z) => Array.from({ length: nT + 1 }, (_, j) => {
        const t = j / nT, e = 0.01, q = at(z, t), A = at(z + e, t), B = at(z - e, t), C = at(z, Math.min(1, t + e)), D = at(z, Math.max(0, t - e));
        let N = [(C[1] - D[1]) * (A[2] - B[2]) - (C[2] - D[2]) * (A[1] - B[1]), (C[2] - D[2]) * (A[0] - B[0]) - (C[0] - D[0]) * (A[2] - B[2]), (C[0] - D[0]) * (A[1] - B[1]) - (C[1] - D[1]) * (A[0] - B[0])];
        if (j === 0) N = [0, -1, (A[1] - B[1]) / (2 * e)]; if (j === nT) N = [0, 1, -(A[1] - B[1]) / (2 * e)];
        const l = Math.hypot(...N) || 1; return b.vert([s * q[0], q[1], z], [s * N[0] / l, N[1] / l, N[2] / l], M.skin, ...uv(regions[R], d[0], d[1], z, t));
      }));
      for (let i = 0; i < id.length - 1; i++) for (let j = 0; j < nT; j++) { const [p0, p1, p2, p3] = [id[i][j], id[i][j + 1], id[i + 1][j + 1], id[i + 1][j]]; if (s > 0) { b.face(p0, p1, p2); b.face(p0, p2, p3); } else { b.face(p0, p2, p1); b.face(p0, p3, p2); } }
    }
  }
  const tint = { ...M.paint, id: 90001 + (news ? 1 : 0), c: mat(news ? '#a80d1d' : '#0f2f82').c }, mir = (h) => [...h, ...h.slice(0, -1).reverse().map((q) => [-q[0], q[1], q[2]])];
  // engine cowling with intakes and exhausts that grow out of it
  const deck = [[-0.78, 0.18, 1.02, 1.05], [-0.55, 0.36, 0.95, 1.22], [-0.1, 0.44, 0.92, 1.38], [0.7, 0.45, 0.9, 1.42], [1.4, 0.38, 0.8, 1.32], [2.0, 0.26, 0.66, 1.1], [2.6, 0.1, 0.66, 0.86]];
  b.grid(deck.map(([z, w, y0, y1]) => mir([[w * 1.22, y0 - 0.06, z], [w * 1.12, lerp(y0, y1, 0.55), z], [w * 0.82, y1 - 0.05, z], [w * 0.4, y1, z], [0, y1 + 0.01, z]])), (i, j) => (i === 0 ? M.trim : tint), (i) => [0, 0.7, lerp(deck[i][0], 0.7, 0.2)]);
  for (const s of SD) { b.blob([s * 0.47, 1.17, -0.32], [0.07, 0.13, 0.16], M.trim, 10, 8, 0.6); b.sweep([[s * 0.3, 1.12, 1.35], [s * 0.4, 1.16, 1.75], [s * 0.52, 1.24, 2.02]], [0.13, 0.13, 0.12], M.steel, 12, 2); b.ellipsoid([s * 0.525, 1.243, 2.03], [0.1, 0.1, 0.025], M.under, 10, 6); }
  b.sweep([[0, 1.3, 0.1], [0, 1.52, 0.1], [0, 1.84, 0.1]], [0.2, 0.11, 0.08], M.trim, 12, 2);
  // tail: swept fin, ventral fin, stabiliser with end plates; every blade has a rounded section
  const wing = (P, t, ax, m) => { const S = P.map(([a, l, e]) => Array.from({ length: 9 }, (_, i) => { const k = (i % 8) / 8 * TAU, c = Math.cos(k), z = lerp(l, e, 0.5 - 0.5 * c), h = Math.sin(k) * t * (0.55 + 0.45 * c * -1 + 0.25); return ax ? [a, ax[1] + h, z] : [h, a, z]; })); const mid = S.map((r) => r.slice(0, 8).reduce((o, q) => [o[0] + q[0] / 8, o[1] + q[1] / 8, o[2] + q[2] / 8], [0, 0, 0])); b.grid([S[0].map(() => mid[0]), ...S, S[0].map(() => mid[S.length - 1])], () => m, (i) => mid[clamp(i - 1, 0, S.length - 1)]); };
  wing([[0.62, 5.35, 6.35], [1.2, 5.85, 6.66], [1.95, 6.35, 6.95], [2.05, 6.5, 6.95]], 0.045, null, tint); wing([[0.7, 5.6, 6.35], [0.15, 6.02, 6.48], [0.02, 6.2, 6.5]], 0.035, null, tint);
  wing([[-1.18, 4.72, 5.14], [0, 4.6, 5.16], [1.18, 4.72, 5.14]], 0.03, [0, 0.66], tint);
  for (const s of SD) { b.grid([[[s * 1.18, 0.36, 4.8], [s * 1.2, 0.66, 4.62], [s * 1.18, 1.0, 4.84]], [[s * 1.18, 0.4, 5.26], [s * 1.2, 0.66, 5.24], [s * 1.18, 0.98, 5.32]]], () => tint, () => [0, 0.6, 5]); b.grid([[[s * 1.16, 0.36, 4.8], [s * 1.17, 0.66, 4.62], [s * 1.16, 1.0, 4.84]], [[s * 1.16, 0.4, 5.26], [s * 1.17, 0.66, 5.24], [s * 1.16, 0.98, 5.32]]], () => tint, () => [s * 3, 0.6, 5]); }
  // skids with curved cross tubes
  for (const s of SD) { b.sweep([[s * 1.12, -1.24, -2.32], [s * 1.12, -1.44, -1.95], [s * 1.12, -1.48, -1.2], [s * 1.12, -1.48, 0.8], [s * 1.12, -1.47, 1.75]], [0.03, 0.048, 0.05, 0.05, 0.04], M.trim, 8, 3); if (lod < 2) b.box(s * 0.98, s * 1.1, -1.17, -1.13, -0.9, 0.5, M.dark); }
  for (const z of [-0.95, 0.85]) b.sweep([[-1.12, -1.47, z], [-0.95, -1.2, z], [-0.55, -0.92, z], [0, -0.86, z], [0.55, -0.92, z], [0.95, -1.2, z], [1.12, -1.47, z]], [0.04, 0.042, 0.045, 0.045, 0.045, 0.042, 0.04], M.trim, 7, 2);
  // tail rotor (about x) and main rotor (about y)
  b.tube([0.02, 1.15, 6.4], [0.2, 1.15, 6.4], 0.06, 0.05, M.steel, 8); b.spin = [1.15, 6.4, 3, 0];
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU, c = Math.cos(a), s = Math.sin(a), w = 0.065; for (const x of [0.17, 0.18]) b.grid([0.06, 0.6, 0.68, 0.85].map((k) => [[x, 1.15 + s * k - c * w, 6.4 + c * k + s * w], [x, 1.15 + s * k + c * w, 6.4 + c * k - s * w]]), (q) => (q === 1 ? M.white : M.trim), () => [0.175 + (x > 0.175 ? -1 : 1), 1.15, 6.4], true); }
  b.spin = [0, 0.1, 2, 0]; b.ellipsoid([0, 1.86, 0.1], [0.23, 0.09, 0.23], M.steel, 12, 6); b.tube([0, 1.9, 0.1], [0, 1.99, 0.1], 0.07, 0.04, M.steel, 8);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU, c = Math.cos(a), s = Math.sin(a), q = (k, o, y) => [c * k - s * o, y - 0.02 * (k / 5) ** 2, 0.1 + s * k + c * o];
    b.tube(q(0.12, 0, 1.86), q(0.62, 0, 1.86), 0.045, 0.035, M.steel, 6);
    for (const y of [1.84, 1.868]) b.grid([[0.5, 0.06], [0.75, 0.14], [4.5, 0.135], [4.82, 0.13], [5.1, 0.08]].map(([k, w]) => [q(k, -w, y), q(k, w, y)]), (j) => (j === 2 ? M.white : M.trim), () => q(2.5, 0, 1.854), true);
  }
  b.spin = [0, 0, 0, 0];
  // belly equipment
  if (news) { b.tube([0, -0.7, -1.75], [0, -0.92, -1.75], 0.13, 0.11, M.trim, 12); b.ellipsoid([0, -1.03, -1.75], [0.24, 0.24, 0.24], M.white, 16, 10); b.tube([0, -1.05, -1.93], [0, -1.07, -2.0], 0.13, 0.115, M.trim, 14); b.ellipsoid([0, -1.07, -1.985], [0.1, 0.1, 0.03], M.mirror, 12, 6); b.tube([0, -0.9, 1.0], [0, -1.18, 1.1], 0.05, 0.035, M.white, 8); }
  else { b.tube([0.55, -0.78, -1.45], [0.55, -0.9, -1.45], 0.05, 0.06, M.trim, 8); b.tube([0.55, -0.93, -1.32], [0.55, -0.95, -1.72], 0.17, 0.22, M.trim, 16); b.ellipsoid([0.55, -0.95, -1.71], [0.2, 0.2, 0.05], M.head, 14, 6); b.box(-0.36, -0.12, -0.99, -0.88, -0.4, -0.1, M.red, 0.03); b.box(0.12, 0.36, -0.99, -0.88, -0.4, -0.1, M.blue, 0.03); b.ellipsoid([-0.45, -0.92, -1.75], [0.16, 0.17, 0.16], M.dark, 12, 8); b.ellipsoid([-0.45, -0.95, -1.88], [0.08, 0.08, 0.04], M.mirror, 10, 6); }
  b.tube([0, 1.05, -1.0], [0.0, 1.3, -0.85], 0.012, 0.006, M.trim, 5);
  return { geo: b.build(), L: 9, W: 2, wb: 2, r: 1, H: 2 };
};
export const heliPolice = heli(false), heliNews = heli(true);
