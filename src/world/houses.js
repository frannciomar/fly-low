// Houses and roadside buildings. Fronts look towards +z; every body goes deep into the ground so slopes never show a gap.
import { Geo, rng, TAU } from './util.js';

export const TILE = -0.010, PLANK = -0.011, BRICK = -0.012, SHEET = -0.013, LIT = 15, DARK = 16;
const WARM = '#ffb56a', COOL = '#dbe8ff';

// gable roof along x with real thickness; [cover colour, skin], underside and barge boards in `trim`
export function gable(g, x, y, z, w, h, d, over, cover, skin, trim, t = 0.16, gab = null) {
  const W = w / 2 + (over.x ?? over), D = d / 2 + (over.z ?? over), dy = h * (D / (d / 2)) - h, L = Math.hypot(D, h + dy), P = (a, b, c) => [x + a, y + b, z + c];
  for (const s of [1, -1]) {
    const q = [P(-W, -dy, D * s), P(W, -dy, D * s), P(W, h, 0), P(-W, h, 0)], uv = [0, L, 2 * W, L, 2 * W, 0, 0, 0]; g.at();
    const up = q.map((p) => [p[0], p[1] + t, p[2]]); g.col(cover, skin); if (s > 0) g.quad(...up, uv); else g.quad(up[1], up[0], up[3], up[2], uv);
    g.col(trim); if (s > 0) g.quad(q[1], q[0], q[3], q[2]); else g.quad(...q);
    if (s > 0) g.quad(q[0], q[1], up[1], up[0]); else g.quad(q[1], q[0], up[0], up[1]);                                     // eaves
    for (const e of [-1, 1]) { const a = P(e * W, -dy, D * s), b = P(e * W, h, 0); g.beam(a[0], a[1] + t * 0.4, a[2], b[0], b[1] + t * 0.4, b[2], 0.09, t * 1.7); }
    if (gab) { g.col(gab[0], gab[1] || 0); const e = s * w / 2, A = [P(e, 0, d / 2), P(e, 0, -d / 2), P(e, h, 0), P(e, h, 0)], u = [0, 0, d, 0, d / 2, h, d / 2, h]; if (s > 0) g.quad(...A, u); else g.quad(A[1], A[0], A[2], A[2], [d, 0, 0, 0, d / 2, h, d / 2, h]); }
  }
  g.col(cover, skin === SHEET ? 0 : skin, 0.8).at(x, y + h + t * 0.4, z).box(2 * W, t * 1.1, 0.28);
}
// framed window; side 0 = +-z wall, 1 = +-x wall; the pane sits back between the frame bars
export function win(g, x, y, z, w, h, side = 0, o = {}) {
  const s = side ? Math.sign(x) : Math.sign(z), B = (dx, dy, dz, W, H, D) => (side ? g.at(x + dz * s, y + dy, z + dx).box(D, H, W) : g.at(x + dx, y + dy, z + dz * s).box(W, H, D)), f = 0.09, fr = o.frame || '#ece8dd';
  g.col(o.lit === false ? '#000000' : o.cool ? COOL : WARM, o.lit === false ? DARK : LIT); B(0, 0, 0.005, w, h, 0.03);
  g.col(fr); for (const e of [-1, 1]) B(e * w / 2, -f / 2, 0.05, f, h + f, 0.12); B(0, h - f / 2, 0.05, w, f, 0.12); B(0, -f, 0.08, w + 0.24, f, 0.2);
  if (!o.plain) { B(0, 0, 0.03, 0.05, h, 0.06); B(0, h * 0.55, 0.03, w, 0.05, 0.06); }
  if (o.shut) { g.col(o.shut); for (const e of [-1, 1]) B(e * (w * 0.76 + 0.06), 0, 0.06, w * 0.46, h, 0.06); }
}
const door = (g, x, y, z, w, h, col, side = 0) => { const s = side ? Math.sign(x) : Math.sign(z), B = (dz, W, H, D) => (side ? g.at(x + dz * s, y, z).box(D, H, W) : g.at(x, y, z + dz * s).box(W, H, D)); g.col('#e6e0d2'); B(0.02, w + 0.22, h + 0.11, 0.08); g.col(col, PLANK); B(0.06, w, h, 0.06); };
const steps = (g, x, z, w, n, c = '#8b867c') => { g.col(c); for (let i = 0; i < n; i++) g.at(x, -0.18 * (i + 1) - 1, z + 0.3 * i).box(w, 1.18, 0.32); };
const flowers = (g, x, y, z, w, r) => { g.col('#5b3a22').at(x, y, z).box(w, 0.2, 0.22); for (let i = 0; i < w * 4; i++) { g.col(['#c8283a', '#e2517a', '#f0d8d8', '#3f5a24', '#46662a'][(r() * 5) | 0]).at(x - w / 2 + (i + 0.5) / 4, y + 0.24, z, r() * 3).box(0.22, 0.2, 0.24); } };

const B = {
  // red Nordic cabin on a stone footing, porch, white corners
  cabin(g) {
    g.col('#6f6d68', -0.004).at(0, -6, 0).box(8.2, 6.25, 5.7); g.col('#8c2a1f', PLANK).at(0, 0.2, 0).box(8, 3.0, 5.5); g.col('#ece7dc'); for (const x of [-4, 4]) for (const z of [-2.75, 2.75]) g.at(x, 0.2, z).box(0.22, 3, 0.22); g.at(0, 0.2, 0).box(8.06, 0.16, 5.56);
    for (const x of [-2.7, 2.6]) win(g, x, 1.15, 2.75, 1.05, 1.15); door(g, 0, 0.2, 2.75, 1.0, 2.1, '#2f4a3b'); for (const x of [-2.4, 0, 2.4]) win(g, x, 1.15, -2.75, 0.95, 1.1, 0, { lit: x !== 0 }); win(g, 4, 1.2, 0, 1, 1.1, 1); win(g, -4, 1.2, 0.6, 1, 1.1, 1, { lit: false });
    gable(g, 0, 3.2, 0, 8, 2.5, 5.5, 0.45, '#3c4146', TILE, '#ddd8cc', 0.16, ['#8c2a1f', PLANK]);
    g.col('#7a5c42', PLANK).at(0, -0.1, 3.6).box(2.6, 0.2, 1.7); g.col('#ece7dc'); for (const x of [-1.2, 1.2]) g.at(x, 0, 4.3).box(0.12, 2.5, 0.12); g.col('#3c4146', SHEET).at(0, 2.5, 3.6, 0, 0.2).box(2.9, 0.08, 2.0); steps(g, 0, 4.55, 1.4, 3, '#77746c');
    g.col('#8a4a38', BRICK).at(1.9, 4.3, 0.7).box(0.72, 2.1, 0.72); g.col('#55524c').at(1.9, 6.4, 0.7).box(0.9, 0.14, 0.9); g.col('#8d6b48'); for (let i = 0; i < 3; i++) for (let k = 0; k < 7 - i; k++) g.at(-3.4 + k * 0.26 + i * 0.13, 0.2 + i * 0.24, 3.1, 0, Math.PI / 2).cyl(0.12, 0.12, 0.7, 6);
  },
  // boat houses on stilts are the same family, ochre, narrower
  naust(g) {
    g.col('#5c5a55'); for (const x of [-2.4, 0, 2.4]) for (const z of [-3.4, 0, 3.4]) g.at(x, -8, z).box(0.32, 8, 0.32); g.col('#77604a', PLANK).at(0, -0.15, 0.6).box(6.4, 0.22, 9.4); g.col('#b2762a', PLANK).at(0, 0, 0).box(5.4, 2.8, 7.2); g.col('#ece7dc'); for (const x of [-2.7, 2.7]) for (const z of [-3.6, 3.6]) g.at(x, 0, z).box(0.2, 2.8, 0.2);
    g.within(0, 0, 0, Math.PI / 2); gable(g, 0, 2.8, 0, 7.2, 2.3, 5.4, 0.4, '#4a4d50', SHEET, '#ddd8cc', 0.12, ['#b2762a', PLANK]); g.stack = null; door(g, 0, 0, 3.6, 2.2, 2.3, '#e9e4d8'); win(g, 0, 3.3, 3.6, 0.8, 0.8); win(g, 2.7, 1, 1.4, 0.9, 1, 1); win(g, 2.7, 1, -1.6, 0.9, 1, 1, { lit: false }); win(g, -2.7, 1, 0, 0.9, 1, 1);
  },
  chalet(g) {
    const r = rng(5); g.col('#7d786e', -0.004).at(0, -5, 0).box(10.3, 5.3, 8.3); g.col('#d6d0c2').at(0, 0.2, 0).box(10, 2.5, 8); g.col('#6a4328', PLANK).at(0, 2.6, 0).box(10.3, 3.1, 8.3);
    for (const x of [-3.4, 3.2]) win(g, x, 1, 4, 1.1, 1.1, 0, { shut: '#4b5a3a' }); door(g, 0, 0.2, 4, 1.2, 2.1, '#5a3a22'); for (const x of [-3.7, -1.3, 1.3, 3.7]) win(g, x, 3.5, 4.15, 1.0, 1.35, 0, { shut: '#8a2f24' }); for (const x of [-3, 0, 3]) win(g, x, 3.6, -4.15, 1, 1.1, 0, { lit: x < 1 });
    for (const s of [1, -1]) for (const z of [-2.2, 1.8]) { win(g, s * 5.15, 3.6, z, 1, 1.1, 1, { lit: z * s > 0 }); win(g, s * 5, 1, z, 1, 1, 1, { lit: z * s < 0 }); }
    g.col('#53331d', PLANK).at(0, 2.5, 4.95).box(10.6, 0.18, 1.5); g.col('#5d3b22'); for (let i = 0; i < 27; i++) g.at(-5.2 + i * 0.4, 2.68, 5.62).box(0.2, 0.78, 0.05); g.at(0, 3.46, 5.62).box(10.7, 0.12, 0.16); for (const x of [-5.1, 5.1]) g.at(x, 0, 5.5).box(0.2, 5.9, 0.2);
    for (const x of [-3.3, 0, 3.3]) flowers(g, x, 3.3, 5.82, 2.2, r); gable(g, 0, 5.7, 0, 10.3, 2.5, 8.3, { x: 1.2, z: 1.7 }, '#6b5a48', TILE, '#5b3a22', 0.2, ['#6a4328', PLANK]);
    // blanket of snow, thicker than the roof and a little shorter
    { const W = 6.15, D = 5.6, dy = 2.5 * (D / 4.15) - 2.5; for (const s of [1, -1]) { const a = [-W, 5.9 - dy, D * s], b = [W, 5.9 - dy, D * s], c = [W, 8.4, 0], d = [-W, 8.4, 0], u = (p, k) => [p[0] * 0.985, p[1] + k, p[2] * 0.985]; g.at(); g.col('#e9eff8'); const T = [u(a, 0.42), u(b, 0.42), u(c, 0.5), u(d, 0.5)]; if (s > 0) g.quad(...T); else g.quad(T[1], T[0], T[3], T[2]); if (s > 0) g.quad(a, b, T[1], T[0]); else g.quad(b, a, T[0], T[1]); for (const [p, q, P, Q] of [[b, c, T[1], T[2]], [d, a, T[3], T[0]]]) { if (s > 0) g.quad(p, q, Q, P); else g.quad(q, p, P, Q); } } }
    g.col('#8d8478', -0.004).at(2.6, 7, 1).box(0.9, 2.4, 0.9); g.col('#e9eff8').at(2.6, 9.4, 1).box(1.05, 0.2, 1.05); steps(g, 0, 4.3, 1.8, 3);
  },
  // country house with a hipped, flared tile roof and a raised veranda
  minka(g) {
    g.col('#6d6a62', -0.004).at(0, -5, 0).box(11.6, 5.3, 8.1); g.col('#7a5b3d', PLANK).at(0, 0.3, 0.55).box(11, 0.28, 7.6); g.col('#e9e2d0').at(0, 0.5, -0.4).box(10, 2.9, 5.7); g.col('#46362a');
    for (let i = 0; i <= 6; i++) { g.at(-5 + i * 10 / 6, 0.5, 2.5).box(0.17, 2.9, 0.12); if (i % 2 === 0) g.at(-5.3 + i * 10.6 / 6, 0.4, 4.1).box(0.16, 2.8, 0.16); } g.at(0, 2.9, 2.5).box(10, 0.16, 0.12); g.at(0, 3.05, 4.1).box(10.8, 0.16, 0.16);
    for (let i = 0; i < 6; i++) { const x = -5 + (i + 0.5) * 10 / 6; g.col('#ffdba4', i % 3 === 1 ? DARK : LIT).at(x, 0.62, 2.46).box(1.44, 2.2, 0.04); g.col('#f0e9d8'); for (let k = 0; k < 4; k++) g.at(x - 0.54 + k * 0.36, 0.62, 2.5).box(0.05, 2.2, 0.04); for (const y of [1.1, 1.7, 2.3]) g.at(x, y, 2.5).box(1.44, 0.05, 0.04); }
    win(g, -2.5, 1.2, -3.25, 1.4, 1); win(g, 2.5, 1.2, -3.25, 1.4, 1, 0, { lit: false }); win(g, 5, 1.2, -1, 1.4, 1, 1); win(g, -5, 1.2, -1, 1.4, 1, 1);
    // roof: skirt, curved slopes, gablet
    const ring = (a, b, y, e = 0) => [[-a, y + e, b], [0, y, b], [a, y + e, b], [a, y, 0], [a, y + e, -b], [0, y, -b], [-a, y + e, -b], [-a, y, 0]], L = [ring(7.1, 5.1, 3.0, 0.35), ring(5.8, 3.9, 3.85, 0.1), ring(4.7, 2.3, 5.0), ring(4.4, 0.25, 6.6)]; g.at();
    for (let q = 0; q < 3; q++) for (let k = 0; k < 8; k++) { const n = (k + 1) % 8, A = L[q], C = L[q + 1], w = Math.hypot(A[n][0] - A[k][0], A[n][2] - A[k][2]), h = 1.6; g.col('#3a3f45', TILE).quad(A[k], A[n], C[n], C[k], [0, h * (3 - q), w, h * (3 - q), w, h * (2 - q), 0, h * (2 - q)]); }
    const lo = ring(6.7, 4.7, 2.85, 0.3); for (let k = 0; k < 8; k++) { const n = (k + 1) % 8; g.col('#4b3a2c').quad(L[0][n], L[0][k], lo[k], lo[n]); g.quad(lo[n], lo[k], [0, 3.1, 0], [0, 3.1, 0]); }
    g.col('#2f3338').at(0, 6.5, 0).box(9.4, 0.42, 0.55); for (const s of [1, -1]) g.at(s * 4.7, 6.6, 0).box(0.2, 0.7, 0.8); g.col('#8b867c', -0.004).at(0, -0.9, 5.2).box(1.8, 1.05, 0.9);
    g.col('#a5a091', -0.004).at(5.6, -0.6, 5.6).box(0.5, 1.2, 0.5); g.at(5.6, 0.6, 5.6).box(0.34, 0.5, 0.34); g.col('#a5a091').at(5.6, 1.1, 5.6).cyl(0.52, 0.06, 0.36, 4); // stone lantern
  },
  // Brazilian country house: plaster over a painted skirting, clay roof, veranda with a hammock
  casa(g, wall = '#d9b25a', trim = '#2f6f9a') {
    g.col('#7d5a44').at(0, -5, 0.8).box(9.4, 5.1, 9); g.col(wall).at(0, 0, 0).box(9, 3.0, 6.6); g.col(trim, 0, 0.8).at(0, 0, 0).box(9.05, 0.7, 6.65);
    const o = { shut: trim, frame: '#eee9dc' }; win(g, -2.9, 1.15, 3.3, 1.05, 1.15, 0, o); win(g, 2.9, 1.15, 3.3, 1.05, 1.15, 0, o); door(g, 0.2, 0, 3.3, 1.0, 2.15, trim); for (const x of [-2.6, 2.4]) win(g, x, 1.2, -3.3, 1, 1.1, 0, { ...o, lit: x > 0 }); for (const s of [1, -1]) win(g, s * 4.5, 1.2, 0.4, 1, 1.1, 1, { ...o, lit: s > 0 });
    gable(g, 0, 3.0, 0, 9, 1.9, 6.6, { x: 0.5, z: 0.35 }, '#a4512e', TILE, '#6a4a34', 0.14, [wall]);
    g.col('#a4512e', TILE); g.at(); g.quad([-5, 2.25, 6.1], [5, 2.25, 6.1], [5, 3.0, 3.5], [-5, 3.0, 3.5], [0, 2.7, 10, 2.7, 10, 0, 0, 0]); g.col('#6a4a34'); g.quad([5, 2.17, 6.1], [-5, 2.17, 6.1], [-5, 2.9, 3.5], [5, 2.9, 3.5]); g.at(0, 2.05, 5.95).box(9.9, 0.16, 0.14); g.col('#efe9da'); for (const x of [-4.4, -1.5, 1.5, 4.4]) g.at(x, 0, 5.8).box(0.2, 2.1, 0.2);
    g.col('#b5462f').at(0, 0, 4.7).box(9.3, 0.1, 2.7); g.col('#d8cfb8'); let p = null; for (let i = 0; i <= 6; i++) { const t = i / 6, q = [-4.3 + 2.7 * t, 1.75 - Math.sin(t * Math.PI) * 0.75, 5.7]; if (p) g.at().beam(...p, ...q, 0.06, 0.5); p = q; }
    g.col('#8a4a38', BRICK).at(3.2, 3.5, -1.7).box(0.6, 1.9, 0.6); g.col('#2c6fa8').at(-3.6, 0, -4.4).cyl(0.75, 0.62, 1.2, 10); steps(g, 0.2, 6.1, 1.6, 2);
  },
  casa2(g) { B.casa(g, '#d7dcd4', '#4a7d53'); },
  // a handful of self-built homes climbing a hillside, bare brick next to bright paint
  morro(g) {
    const r = rng(9), P = ['#c9853f', '#3f8f95', '#c8504a', '#d9c06a', '#7a9f58', '#8f6aa0', '#e2d8c4'];
    for (const [x, y, z, w, d, n] of [[-6, -3, 2.5, 6, 6, 2], [0.4, -2, 2, 6.2, 6.5, 3], [6.6, -3.4, 2.6, 5.6, 6, 2], [-3.4, 2.6, -4, 6, 5.6, 2], [3.4, 3.6, -4.2, 6.6, 5.6, 2]]) {
      g.col('#8d8a83').at(x, y - 7, z).box(w, 7.1, d);
      for (let k = 0; k < n; k++) {
        const br = r() < 0.4, c = P[(r() * P.length) | 0], Y = y + k * 2.75, W = w - k * 0.5 * r(), D = d - k * 0.6 * r(), f = z + D / 2; g.col(br ? '#a4583a' : c, br ? BRICK : 0).at(x, Y, z).box(W, 2.75, D); g.col('#9a968c').at(x, Y + 2.6, z).box(W + 0.5, 0.17, D + 0.5);
        win(g, x - W * 0.25, Y + 1, f, 0.95, 1, 0, { lit: r() < 0.6, frame: '#cfcabd' }); if (r() < 0.6) win(g, x + W * 0.26, Y + 1, f, 0.95, 1, 0, { lit: r() < 0.6, frame: '#cfcabd', cool: r() < 0.4 }); else door(g, x + W * 0.24, Y, f, 0.85, 2, P[(r() * 7) | 0]);
        for (const s of [1, -1]) win(g, x + s * W / 2, Y + 1, z, 0.9, 0.9, 1, { lit: r() < 0.5, frame: '#cfcabd' });
      }
      const Y = y + n * 2.75; if (r() < 0.75) g.col('#2b6cb0').at(x + 1.2, Y, z - 1).cyl(0.72, 0.6, 1.15, 9); g.col('#9a968c'); for (const s of [1, -1]) for (const q of [1, -1]) g.at(x + s * (w / 2 - 0.3), Y, z + q * (d / 2 - 0.3)).box(0.12, 0.9, 0.12);
      g.move(2, 0.35); for (let i = 0; i < 4; i++) { g.col(P[(r() * 7) | 0]).at(x - 1.7 + i * 0.85, Y + 0.5, z + 1.4); g.quad([-0.3, -0.5, 0], [0.3, -0.5, 0], [0.3, 0.45, 0], [-0.3, 0.45, 0]); g.quad([0.3, -0.5, 0], [-0.3, -0.5, 0], [-0.3, 0.45, 0], [0.3, 0.45, 0]); } g.move();
    }
  },
  // low glass and cedar house on the Pacific hills
  beach(g) {
    g.col('#8f887b', -0.004).at(0, -6, 0).box(13, 6.1, 7.4); g.col('#8a5f3c', PLANK).at(-3, 0, 0).box(7, 3.1, 7); g.col('#e7e3da').at(3.4, 0, -0.4).box(6, 3.1, 6.2); g.col('#e7e3da').at(-1.6, 3.4, -0.8).box(7.6, 2.8, 5.2); g.col('#4b4b4a').at(0, 3.1, 0.2).box(14, 0.3, 8.4); g.at(-1.4, 6.2, -0.4).box(9, 0.28, 6.8);
    g.col('#ffcf96', LIT); g.at(3.4, 0.2, 2.72).box(5.2, 2.6, 0.05); g.at(-1.6, 3.7, 1.82).box(6.6, 2.2, 0.05); g.col('#2d2e30'); for (let i = 0; i <= 4; i++) { g.at(0.8 + i * 1.3, 0.1, 2.76).box(0.07, 2.8, 0.08); g.at(-4.9 + i * 1.65, 3.6, 1.86).box(0.07, 2.4, 0.08); } win(g, -3.4, 1, 3.5, 2.2, 1.2, 0, { plain: 1, frame: '#2d2e30' }); win(g, 6.4, 1, -0.6, 1.6, 1.2, 1, { plain: 1, frame: '#2d2e30' }); win(g, -6.5, 1, 0, 1.6, 1.2, 1, { plain: 1, frame: '#2d2e30', lit: false }); win(g, 0, 1, -3.5, 2, 1, 0, { plain: 1 });
    g.col('#9b7a55', PLANK).at(2.6, -0.1, 4.6).box(8, 0.16, 3.8); g.col('#2d2e30'); for (let i = 0; i <= 8; i++) g.at(-1.3 + i, 0, 6.4).box(0.05, 1, 0.05); g.at(2.6, 1, 6.4).box(8, 0.06, 0.08); g.at(2.6, 0.5, 6.4).box(8, 0.03, 0.03); g.col('#d8d2c2').at(0.6, 0, 5).box(0.7, 0.35, 1.8); g.at(2.2, 0, 5).box(0.7, 0.35, 1.8); g.col('#8c8274', -0.004).at(-6.1, 0, 1.6).box(1.1, 5.2, 1.4);
  },
  // Himalayan lodge: stone, blue windows, flat roof with firewood and flags
  lodge(g) {
    const r = rng(4); g.col('#8b8174', -0.004).at(0, -6, 0).box(10.4, 6.2, 7.2); g.col('#a79c8b', -0.004).at(0, 0, 0).box(10, 5.6, 6.8); g.col('#e8e2d3').at(0, 3.0, 0).box(10.05, 2.0, 6.85); g.col('#7a2f25').at(0, 5.0, 0).box(10.2, 0.45, 7); g.col('#6b5a46').at(0, 5.45, 0).box(10.8, 0.25, 7.6); g.col('#4a3826'); for (let i = 0; i < 11; i++) for (const s of [1, -1]) g.at(-4.8 + i * 0.96, 5.2, s * 3.7).box(0.16, 0.18, 0.6);
    const o = { frame: '#2f5f9c' }; for (const x of [-3.6, -1.2, 1.2, 3.6]) win(g, x, 3.3, 3.43, 1.15, 1.25, 0, o); win(g, -3.3, 0.9, 3.4, 1.2, 1.2, 0, o); win(g, 3.3, 0.9, 3.4, 1.2, 1.2, 0, { ...o, lit: false }); door(g, 0, 0, 3.4, 1.3, 2.2, '#8c2f27'); for (const s of [1, -1]) { win(g, s * 5.02, 3.3, 0, 1.2, 1.2, 1, o); win(g, s * 3, 3.3, -3.43, 1.1, 1.1, 0, o); }
    g.col('#7d5b3a'); for (let i = 0; i < 26; i++) g.at(-4.9 + (i % 13) * 0.76, 5.7 + (i > 12 ? 0.26 : 0), -3.3, 0, Math.PI / 2).cyl(0.14, 0.14, 0.7, 5); const F = ['#2b57a8', '#f1efe8', '#b3261e', '#2c7a3f', '#e0b32c']; g.col('#6b5540').at(4.6, 5.6, 3).cyl(0.06, 0.04, 4.6, 5); g.at(-4.6, 5.6, -3).cyl(0.06, 0.04, 3.6, 5);
    for (let i = 1; i < 14; i++) { const t = i / 14, x = 4.6 - 9.2 * t, z = 3 - 6 * t, y = 10 - t - Math.sin(t * Math.PI) * 1.1; g.col(F[i % 5]).at(x, y, z, 1.0).move(2, 0.25); g.quad([-0.2, -0.4, 0], [0.2, -0.4, 0], [0.2, 0, 0], [-0.2, 0, 0]); g.quad([0.2, -0.4, 0], [-0.2, -0.4, 0], [-0.2, 0, 0], [0.2, 0, 0]); } g.move(); steps(g, 0, 3.6, 2, 3, '#8b8174'); g.col('#3f6f9a').at(2.6, 5.7, 0.6).cyl(0.55, 0.5, 1, 9);
  },
  // filling station: canopy, pumps, kiosk
  posto(g) {
    g.col('#8a857b').at(0, -5, 1).box(24, 5.06, 17); g.col('#e8e6df').at(-1, 0, -4.6).box(13, 3.7, 5.6); g.col('#c4241f').at(-1, 3.7, -4.5).box(13.4, 0.7, 6); g.col('#e6f0ff', LIT).at(-1.6, 0.4, -1.76).box(8.6, 2.6, 0.06); g.col('#33363a'); for (let i = 0; i <= 5; i++) g.at(-5.9 + i * 1.72, 0.3, -1.73).box(0.08, 2.8, 0.1); door(g, 4.3, 0, -1.8, 1.1, 2.3, '#c4241f');
    g.col('#f0eee8').at(0, 5.0, 4).box(17, 0.85, 9); g.col('#c4241f').at(0, 5.12, 4).box(17.1, 0.36, 9.1); g.col('#fdf7e6', 5).at(0, 4.98, 4).box(12, 0.04, 6); g.col('#d9d7d0'); for (const x of [-6, 6]) for (const z of [1.6, 6.4]) g.at(x, 0, z).box(0.4, 5, 0.4);
    for (const x of [-4, 4]) { g.col('#a9a59b').at(x, 0, 4).box(1.5, 0.2, 5); for (const z of [2.7, 5.3]) { g.col('#c4241f').at(x, 0.2, z).box(0.8, 1.75, 0.5); g.col('#e8e6df').at(x, 0.7, z).box(0.84, 0.7, 0.54); g.col('#bfe0ff', 3).at(x, 1.42, z).box(0.86, 0.3, 0.34); g.col('#1c1c1e').at(x + 0.46, 0.8, z).box(0.08, 0.7, 0.1); } }
    g.col('#d9d7d0').at(11, -1, 9).box(0.35, 8, 0.35); g.at(13.6, -1, 9).box(0.35, 8, 0.35); g.col('#c4241f', 0.8).at(12.3, 5, 9).box(3.4, 2.6, 0.4); g.col('#fff6e0', 3.5); for (const s of [1, -1]) { g.at(12.3, 6.5, 9 + s * 0.22).box(2.6, 0.42, 0.04); g.at(12.3, 5.5, 9 + s * 0.22).box(1.8, 0.3, 0.04); }
    g.col('#8d9296', SHEET).at(4.9, 0, -5).box(1.6, 1.5, 3); g.col('#3c6b46').at(-9.2, 0, -3).cyl(0.45, 0.4, 1, 8);
  },
  // Adobe farm of the high desert: thick walls, reed roof, stone pen
  adobe(g) {
    g.col('#8a5a3c').at(0, -4, 0).box(9.6, 4.1, 6); g.col('#b07a52').at(0, 0, 0).box(9.4, 2.9, 5.8); win(g, -2.8, 1.1, 2.9, 0.8, 0.9, 0, { frame: '#3f7f8c' }); win(g, 2.9, 1.1, 2.9, 0.8, 0.9, 0, { frame: '#3f7f8c', lit: false }); door(g, 0, 0, 2.9, 1, 2, '#3f7f8c'); win(g, 4.7, 1.1, 0, 0.8, 0.9, 1, { frame: '#3f7f8c' });
    gable(g, 0, 2.9, 0, 9.4, 1.3, 5.8, 0.4, '#b49a62', PLANK, '#6d5232', 0.22, ['#b07a52']); g.col('#d8c9a8').at(6.9, 0, -0.6).box(2.8, 2.2, 2.8); g.at(6.9, 2.2, -0.6, 0, 0, 0, 1.4, 1.1, 1.4).ball(1, 10, 6); // bread oven
    const r = rng(2); for (let i = 0; i < 34; i++) { const a = i / 34 * TAU; if (a > 0.3 && a < 0.8) continue; g.col(r() < 0.5 ? '#8d6a4c' : '#a07a58', -0.004).at(-10 + Math.cos(a) * 4.6, -1.2, Math.sin(a) * 4, r() * 3).box(0.95, 1.9 + r() * 0.3, 0.6); }
    g.col('#6b5138'); for (const x of [-3.6, 0, 3.6]) g.at(x, -0.5, 5.2).cyl(0.09, 0.08, 3, 5); g.col('#a98f5c', PLANK).at(0, 2.45, 4.2, 0, 0.08).box(8.4, 0.12, 2.8);
  },
};
export function house(kind) { const g = new Geo(); B[kind](g); return g.free().build(); }
