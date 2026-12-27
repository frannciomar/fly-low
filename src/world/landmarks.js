// Monuments. rate 1 = anchored to the road; rate < 1 = distant layer drifting with stage progress.
import * as THREE from 'three';
import { road, route } from '../core/road.js';
import { STAGES } from '../config.js';
import { Geo, rng, smooth, clamp, lerp, ridged, fbm, noise, rgb, TAU } from './util.js';
import { bridgeAt, TUNNEL, GALLERY, makeRow, height, EDGE } from './biomes.js';

const stageOf = (b) => STAGES.findIndex((s) => s.biome === b);
const geo = (fn) => { const g = new Geo(); fn(g); return g.free().build(); };

// radial mountain mesh: h(angle, k) with k = 0 summit .. 1 foot
function peak(R, rings, segs, h, colour) {
  const g = new THREE.BufferGeometry(), P = [], C = [], I = [], c = [0, 0, 0];
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= segs; i++) {
    const k = j / rings, a = (i / segs) * TAU, y = h(a % TAU, k), r = R * k; P.push(Math.cos(a) * r, y, Math.sin(a) * r);
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < segs; i++) { const a = j * (segs + 1) + i, b = a + segs + 1; I.push(a, a + 1, b, a + 1, b + 1, b); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  const N = g.attributes.normal;
  for (let i = 0; i <= segs; i++) N.setXYZ(i, 0, 1, 0); // summit ring has no area of its own
  for (let q = 0; q < P.length / 3; q++) { if (q % (segs + 1) === segs) { const f = q - segs; N.setXYZ(q, N.getX(f), N.getY(f), N.getZ(f)); } colour(P[q * 3], P[q * 3 + 1], P[q * 3 + 2], N.getY(q), c); C.push(...c); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(P.length / 3), 1));
  return g;
}
const mix3 = (o, a, b, t) => { for (let i = 0; i < 3; i++) o[i] = a[i] + (b[i] - a[i]) * t; };

function snowPeak(R, H, o) {
  const rock = rgb(o.rock), rock2 = rgb(o.rock2 || o.rock), snow = rgb('#f2f6fd'), base = rgb(o.base);
  return peak(R, 46, 96, (a, k) => {
    // o.ridges sharp aretes, plus fractal gullies
    const x = Math.cos(a) * k, z = Math.sin(a) * k; let rd = 0;
    if (o.ridges) { const q = Math.abs(((a * o.ridges / TAU + 0.12 + k * 0.10) % 1) - 0.5) * 2; rd = (Math.pow(q, 1.5) - 0.45) * o.sharp * Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.62) * (1 - k * 0.65); }
    const gul = (ridged(x * 5 + o.seed, z * 5) - 0.45) * o.rough * smooth(0, 0.16, k) * (1 - k * 0.7);
    const prof = o.cone ? Math.pow(1 - k, o.cone) : Math.pow(1 - k, 1.25) * 0.72 + 0.28 * Math.exp(-k * k * 26);
    return H * Math.max(0, prof * (1 + rd) + gul * 0.5) * (o.crater && k < 0.045 ? 0.985 - (0.045 - k) * 0.5 : 1);
  }, (x, y, z, ny, c) => {
    const n = fbm(x / R * 14 + 3, z / R * 14), t = y / H; mix3(c, base, rock, smooth(0.08, 0.3, t + (n - 0.5) * 0.16)); mix3(c, c, rock2, smooth(0.4, 0.7, n) * 0.6 * smooth(0.12, 0.3, t));
    mix3(c, c, snow, smooth(o.snow - 0.06, o.snow + 0.12, t + (n - 0.5) * (o.streak || 0.35)) * smooth(o.steep, o.steep + 0.16, ny + 0.08 * n));
  });
}

function dome(R, H, seed) { // granite monolith (Sugarloaf-like)
  const green = rgb('#39502a'), gr = rgb('#80766d'), dark = rgb('#565049');
  return peak(R, 34, 56, (a, k) => { const n = noise(Math.cos(a) * 1.6 + seed, Math.sin(a) * 1.6) - 0.5, q = clamp(k * (1 + n * 0.35)); return H * (q < 0.62 ? Math.pow(1 - Math.pow(q / 0.62, 2.7) * 0.80, 0.9) : lerp(0.225, -0.05, (q - 0.62) / 0.38)) + n * H * 0.05; },
    (x, y, z, ny, c) => { const n = fbm(x / R * 9, y / H * 3 + z / R * 9); mix3(c, gr, dark, smooth(0.42, 0.62, noise(Math.atan2(z, x) * 9, y / H * 1.5)) * 0.8); mix3(c, c, green, Math.max(smooth(0.72, 0.86, ny + (n - 0.5) * 0.3), smooth(0.30, 0.18, y / H))); });
}

const christ = (g, s) => { // arms along x, facing +z
  const k = g; k.col('#d9d4c8', 0.35); const T = (y) => y * s;
  k.at(0, 0, 0, 0, 0, 0, s).box(9, 8, 9); k.col('#cfcabd', 0.35);
  k.at(0, T(8), 0, 0, 0, 0, s, s, s * 0.72).lathe([[3.7, 0], [3.4, 4], [3.0, 10], [2.8, 16], [3.1, 20], [3.3, 23], [2.6, 25.4], [1.0, 26.6], [0.9, 27.6]], 16);
  for (const d of [1, -1]) { k.beam(d * 1.5 * s, T(8 + 23.4), 0, d * 13.4 * s, T(8 + 23.2), 0, 2.4 * s, 2.0 * s); k.beam(d * 13.2 * s, T(31.3), 0, d * 15 * s, T(31.1), 0, 1.3 * s, 0.8 * s); k.at(d * 7 * s, T(27.6), 0).box(9 * s, 3.4 * s, 1.1 * s); }
  k.at(0, T(37.0), T(0.05), 0, 0, 0, s * 0.95, s * 1.2, s).ball(1.45, 12, 9); k.free();
};

// tapering lattice tower (Eiffel-like); c = colours by height
function lattice(H, half, c1, c2, glow) {
  return geo((g) => {
    const w = (y) => half * (0.085 + 0.915 * Math.pow(1 - y, 2.55)) * (1 - 0.55 * smooth(0.7, 1, y)), leg = (y) => half * lerp(0.40, 0.09, smooth(0, 0.40, y));
    const lv = [0, 0.035, 0.07, 0.105, 0.14, 0.175, 0.21, 0.25, 0.29, 0.33, 0.37, 0.41, 0.45, 0.50, 0.55, 0.60, 0.65, 0.70, 0.75, 0.80, 0.845, 0.885];
    const th = (y) => half * lerp(0.042, 0.014, Math.min(1, y * 1.3));
    for (let k = 0; k < lv.length - 1; k++) {
      const y0 = lv[k], y1 = lv[k + 1], a = w(y0), b = w(y1), Y0 = y0 * H, Y1 = y1 * H, t = th(y0); g.col(k % 4 < 2 ? c1 : c2, glow);
      const split = y0 < 0.40;
      for (const sx of [1, -1]) for (const sz of [1, -1]) {
        g.beam(sx * a, Y0, sz * a, sx * b, Y1, sz * b, t * 1.5);
        if (split) { // four-chord legs with X bracing
          const la = leg(y0) * 0.8, lb = leg(y1) * 0.8, ia = a - la, ib = b - lb;
          g.beam(sx * ia, Y0, sz * a, sx * ib, Y1, sz * b, t); g.beam(sx * a, Y0, sz * ia, sx * b, Y1, sz * ib, t); g.beam(sx * ia, Y0, sz * ia, sx * ib, Y1, sz * ib, t);
          g.beam(sx * a, Y0, sz * a, sx * ib, Y1, sz * b, t * 0.55); g.beam(sx * ia, Y0, sz * a, sx * b, Y1, sz * b, t * 0.55); g.beam(sx * a, Y0, sz * a, sx * b, Y1, sz * ib, t * 0.55); g.beam(sx * a, Y0, sz * ia, sx * b, Y1, sz * b, t * 0.55);
          g.beam(sx * ib, Y1, sz * b, sx * b, Y1, sz * b, t * 0.6); g.beam(sx * b, Y1, sz * ib, sx * b, Y1, sz * b, t * 0.6);
          g.beam(sx * ia, Y0, sz * ia, sx * b, Y1, sz * ib, t * 0.45); g.beam(sx * ia, Y0, sz * ia, sx * ib, Y1, sz * b, t * 0.45);
        }
      }
      if (!split) for (const s of [1, -1]) { g.beam(-a, Y0, s * a, b, Y1, s * b, t * 0.6); g.beam(a, Y0, s * a, -b, Y1, s * b, t * 0.6); g.beam(s * a, Y0, -a, s * b, Y1, b, t * 0.6); g.beam(s * a, Y0, a, s * b, Y1, -b, t * 0.6); g.beam(-b, Y1, s * b, b, Y1, s * b, t * 0.6); g.beam(s * b, Y1, -b, s * b, Y1, b, t * 0.6); }
    }
    for (const [y, e, h] of [[0.175, 1.12, 0.022], [0.37, 1.18, 0.018], [0.845, 1.7, 0.012]]) { const q = w(y) * e; g.col(c2, glow * 1.4).at(0, y * H, 0).box(q * 2, h * H, q * 2); g.col(c1, glow).at(0, (y + h) * H, 0).box(q * 2.08, 0.004 * H, q * 2.08); }
    g.at(); // arches under the first floor
    for (const s of [1, -1]) for (const ax of [0, 1]) { let p = null; for (let i = 0; i <= 14; i++) { const a = Math.PI * i / 14, x = Math.cos(a) * half * 0.60, y = H * (0.055 + 0.105 * Math.sin(a)), z = s * lerp(w(0.06), w(0.17), Math.sin(a)); const q = ax ? [z, y, x] : [x, y, z]; if (p) { g.col(c1, glow).beam(...p, ...q, th(0) * 1.1); if (i % 1 === 0) { const top = ax ? [z, H * 0.175, x] : [x, H * 0.175, z]; g.beam(...q, ...top, th(0) * 0.4); } } p = q; } }
    g.col(c2, glow).at(0, 0.885 * H, 0).box(w(0.87) * 2.4, 0.022 * H, w(0.87) * 2.4); g.at(0, 0.907 * H, 0).cyl(w(0.9) * 0.9, w(0.9) * 0.5, 0.03 * H, 10); g.at(0, 0.93 * H, 0).cyl(half * 0.022, half * 0.006, 0.075 * H, 6); g.col('#ff5a40', 7).at(0, 1.003 * H, 0).ball(half * 0.02, 6, 5);
    g.col('#a59b86'); for (const sx of [1, -1]) for (const sz of [1, -1]) g.at(sx * half * 0.80, -6, sz * half * 0.80).box(half * 0.52, 8.5, half * 0.52);
  });
}

const pyramid = (S, H, cap) => geo((g) => { const n = 62, r = rng(S | 0); for (let i = 0; i < n; i++) { const a = S * (1 - i / n) / 2, y = H * i / n, h = H / n, v = 0.88 + r() * 0.2; g.col(cap && i > n * 0.80 ? '#ddcaa2' : '#c9a468', 0, v); g.at(0, y, 0).box(a * 2, h, a * 2); } });

const sphinx = () => geo((g) => {
  g.col('#c9a268'); g.at(0, -2, 0).box(24, 4, 78); g.at(0, 2, -6, 0, 0, 0, 7.5, 8, 26).ball(1, 14, 10); g.at(0, 2, -28, 0, 0, 0, 9.5, 9.5, 9).ball(1, 12, 9);
  for (const s of [1, -1]) { g.at(s * 6, 2, 22).box(4.6, 4.6, 32); g.at(s * 6, 2, 38, 0, 0, 0, 2.6, 4.4, 2.6).ball(1, 9, 6); g.at(s * 9, 2, -28, 0, 0, 0, 3.4, 7, 9).ball(1, 9, 7); }
  g.at(0, 2, 14).box(12, 11, 9); g.at(0, 10, 13, 0, 0, 0, 5.5, 6, 5).ball(1, 12, 8);
  g.col('#d0ab72'); for (let i = 0; i < 9; i++) { const y = 11 + i * 1.35, w = 7.4 - i * 0.42; g.col(i % 2 ? '#c89e62' : '#d6b27a').at(0, y, 13).box(w * 2, 1.36, 7.4 - i * 0.2); } // headdress
  g.col('#d2ab70').at(0, 17, 16.6, 0, 0, 0, 3.7, 4.9, 3.4).ball(1, 14, 10); g.at(0, 21.8, 14).box(8.4, 2.4, 7); g.at(0, 11.2, 18.4).box(1.6, 2.8, 1.4);
  g.col('#8d6a3e'); for (const s of [1, -1]) g.at(s * 1.45, 17.9, 19.4).box(1.3, 0.55, 0.7); g.at(0, 15, 19.7).box(2.0, 0.35, 0.6); g.col('#c79f65').at(0, 16.2, 19.9).box(0.9, 1.2, 0.5);
});

const arch = () => geo((g) => { // triumphal arch straddling the road
  const W = 46, D = 23, H = 52, ow = 25, oh = 30; g.col('#cdbf9f');
  for (const s of [1, -1]) { const w = (W - ow) / 2; g.at(s * (ow / 2 + w / 2), -1, 0).box(w, 34, D); }
  // barrel vault
  const N = 16; for (let i = 0; i < N; i++) { const a = Math.PI * i / N, b = Math.PI * (i + 1) / N, R = ow / 2, y = oh - R; const p = (t, z) => [Math.cos(t) * R, y + Math.sin(t) * R, z]; g.at(); g.col('#b9ab8b', 0.5); g.quad(p(a, -D / 2), p(a, D / 2), p(b, D / 2), p(b, -D / 2)); g.col('#cdbf9f', 0.12);
    for (const s of [1, -1]) { const q = [p(a, s * D / 2), [Math.cos(a) * R, 33, s * D / 2], [Math.cos(b) * R, 33, s * D / 2], p(b, s * D / 2)]; if (s < 0) q.reverse(); g.quad(...q); } }
  g.at(0, 33, 0).box(W, 8, D); g.col('#d8cbab', 0.2).at(0, 41, 0).box(W + 2.4, 1.6, D + 2.4); g.at(0, 33, 0).box(W + 1, 0.8, D + 1); g.col('#cdbf9f', 0.12).at(0, 42.6, 0).box(W - 1, 7, D - 1); g.col('#d8cbab', 0.2).at(0, 49.6, 0).box(W + 0.6, 1.4, D + 0.6);
  g.col('#b5a685', 0.1); for (const s of [1, -1]) for (const x of [-17.8, 17.8]) { g.at(x, 6, s * (D / 2 + 0.3)).box(6.4, 12, 0.9); g.at(x, 21, s * (D / 2 + 0.2)).box(7, 6, 0.5); for (let i = 0; i < 5; i++) g.at(x - 2.4 + i * 1.2, 8, s * (D / 2 + 0.9), 0, 0, 0, 0.6, 3.6 + (i % 2) * 1.2, 0.5).ball(1, 7, 6); } g.at(0, 34.2, 0).box(W + 0.7, 5.4, D + 0.7);
  for (let i = 0; i < 20; i++) for (const s of [1, -1]) g.col('#a99a79', 0.1).at(-21 + i * 2.2, 44, s * (D / 2 - 0.35)).box(1.3, 3.6, 0.4);
});

const torii = (W, H) => geo((g) => {
  g.col('#c23a1e', 0.25); for (const s of [1, -1]) { g.at(s * W / 2, -1, 0, 0, 0, s * 0.03).cyl(1.05, 0.85, H, 16); g.col('#20201f').at(s * W / 2, -1, 0).cyl(1.35, 1.25, 2.6, 16); g.col('#c23a1e', 0.25); }
  g.at(0, H * 0.74, 0).box(W + 5.5, 1.3, 1.0); g.at(0, H * 0.79, 0).box(1.4, H * 0.14, 0.7);
  const N = 14; for (let i = 0; i < N; i++) { const a = i / N * 2 - 1, b = (i + 1) / N * 2 - 1, X = W / 2 + 5, y = (t) => H - 1.6 + 1.5 * t * t; g.col('#c23a1e', 0.25).at().beam(a * X, y(a), 0, b * X, y(b), 0, 1.5, 1.5); g.col('#1d1e20').beam(a * X * 1.03, y(a) + 1.15, 0, b * X * 1.03, y(b) + 1.15, 0, 2.2, 0.8); }
  g.col('#e9dfc4', 0.5).at(0, H * 0.80, 0.55).box(2.4, 2.6, 0.25);
});

const pagoda = () => geo((g) => {
  g.col('#8a8378').at(0, -3, 0).box(16, 4.4, 16); let y = 1.4, w = 10;
  for (let i = 0; i < 5; i++) {
    g.col('#a8301f', 0.08).at(0, y, 0).box(w, 4, w); g.col('#efe6d2', 0.3); for (const s of [1, -1]) for (let k = -1; k < 2; k++) { g.at(k * w * 0.3, y + 0.8, s * w / 2).box(w * 0.2, 2.4, 0.12); g.at(s * w / 2, y + 0.8, k * w * 0.3).box(0.12, 2.4, w * 0.2); }
    const e = w * 0.5 + 3.1, q = w * 0.36, Y = y + 4, P = (a, h, lift) => [[-a, h + lift, a], [0, h, a], [a, h + lift, a], [a, h, 0], [a, h + lift, -a], [0, h, -a], [-a, h + lift, -a], [-a, h, 0]], lo = P(e, Y, 0.8), hi = P(q, Y + 2.2, 0); g.at(); g.col('#3a4046');
    for (let k = 0; k < 8; k++) { const n = (k + 1) % 8; g.quad(lo[k], lo[n], hi[n], hi[k]); g.quad([lo[n][0], lo[n][1] - 0.3, lo[n][2]], [lo[k][0], lo[k][1] - 0.3, lo[k][2]], [0, Y - 0.1, 0], [0, Y - 0.1, 0]); }
    y += 6; w *= 0.87;
  }
  g.col('#b98d3a', -0.6).at(0, y - 0.6, 0).cyl(0.3, 0.12, 9, 7); for (let i = 0; i < 7; i++) g.at(0, y + 1.2 + i * 0.8, 0).cyl(0.8 - i * 0.07, 0.8 - i * 0.07, 0.14, 10);
});

const liberty = () => geo((g) => {
  const cu = '#6fa58f', cd = '#5b8e7b'; g.col('#a89c86').at(0, -14, 0).cyl(64, 60, 16, 11); g.col('#9a8f7b').at(0, 2, 0).cyl(34, 32, 9, 10); g.col('#b9ad96', 0.15).at(0, 11, 0).box(20, 10, 20); g.at(0, 21, 0).box(15, 17, 15); g.col('#cabfa8', 0.2).at(0, 37, 0).box(18, 2.4, 18);
  g.col(cu, 0.3).at(0, 39, 0, 0, 0, 0, 1, 1, 0.85).lathe([[5.6, 0], [5.2, 6], [4.6, 14], [4.3, 21], [4.6, 26], [4.2, 30], [2.2, 32.6], [1.3, 33.6], [1.2, 35]], 18);
  g.col(cd, 0.25); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; g.at().beam(Math.cos(a) * 5.7, 39, Math.sin(a) * 4.9, Math.cos(a + 0.25) * 4.4, 63, Math.sin(a + 0.25) * 3.7, 0.75); }
  g.col(cu, 0.3).at(0, 76, 0.2, 0, 0, 0, 1.9, 2.5, 2.1).ball(1, 12, 9); g.col(cd, 0.35).at(0, 77.4, 0.1).cyl(2.2, 2.3, 0.8, 14); for (let i = 0; i < 7; i++) { const a = Math.PI * (i / 6); g.at().beam(Math.cos(a) * 2.1, 78, 0.5, Math.cos(a) * 5.4, 78 + Math.sin(a) * 4.6 + 0.6, 0.7, 0.32); }
  g.col(cu, 0.3).at().beam(-3.4, 69.5, 0, -5.8, 78, 0.6, 2.3); g.beam(-5.8, 77.6, 0.6, -6.4, 88, 1.0, 1.5); g.at(-6.5, 88, 1).cyl(0.7, 1.8, 2, 10); g.col('#ffcf6a', 7).at(-6.5, 91.6, 1, 0, 0, 0, 1.3, 2.1, 1.3).ball(1, 9, 7);
  g.col(cu, 0.3).at().beam(3.5, 69, 0, 6, 61.5, 1.8, 2.3); g.at(6.1, 61, 3, 0.2, -0.15, 0.2).box(3.6, 6.2, 1.1);
});

const lighthouse = () => geo((g) => { g.col('#f2efe8').at(0, -6, 0).cyl(4, 2.6, 32, 18); g.col('#b9281e'); for (const y of [4, 14]) g.at(0, y, 0).cyl(3.55 - y * 0.044, 3.4 - y * 0.044, 4, 18); g.col('#2b2f33', -0.4).at(0, 26, 0).cyl(3.6, 3.6, 0.5, 16); g.col('#ffe9b0', 12).at(0, 26.5, 0).cyl(1.7, 1.7, 3, 12); g.col('#a02318').at(0, 29.5, 0).cyl(2.5, 0.2, 2.2, 14); g.col('#efe9dc').at(9, -4, 0).box(10, 8, 7); g.col('#a8402c').at(9, 4, 0, 0, 0, 0, 1, 0.5, 1).cyl(7, 1, 5, 4); });

const dishes = () => geo((g) => { for (let i = 0; i < 6; i++) { const x = (i % 3) * 34 - 30 + (i > 2 ? 14 : 0), z = i > 2 ? -34 : 0; g.within(x, 0, z, 0.5); g.col('#dfe3e6').at(0, -2, 0).cyl(3, 2.2, 6, 10); g.at(0, 4, 0).box(3.4, 4, 3.4); g.col('#f3f5f7').at(0, 10, 1.4, 0, 0.75, 0).lathe([[0.1, 0], [2.4, 0.35], [4.5, 1.25], [6.3, 2.6]], 22); g.at(0, 9.8, 1.2, 0, 0.75, 0).lathe([[6.3, 2.55], [4.5, 1.15], [2.4, 0.2], [0.1, -0.15]], 22); g.stack = null; } });

// ---- builders that follow the road at a given place ----
const pr = (s0) => (s, lat, h) => [road.x(s) + lat, road.y(s) + h, -(s - s0)];
function bridge(b, M) {
  const s0 = b.c - b.len / 2, P = pr(s0), g = new Geo(), H2 = b.len / 2, half = road.halfWidth(b.c), e = half + 2.55, gate = b.kind === 'gate', stay = b.kind === 'stay';
  const paint = gate ? '#b8391f' : stay ? '#e4e6e6' : '#8b7760', steel = gate ? '#a83219' : stay ? '#cfd3d4' : '#4a4d50', T = gate ? 145 : stay ? 118 : 84, span = gate ? 290 : stay ? 0 : 230;
  const wy = -60 - road.y(b.c);
  // deck, railings
  for (let s = s0; s < s0 + b.len - 0.1; s += 8) {
    const n = s + 8; g.col(steel);
    for (const d of [1, -1]) {
      g.beam(...P(s, d * e, -1.6), ...P(n, d * e, -1.6), 0.7, 3.2); g.beam(...P(s, d * e, 1.25), ...P(n, d * e, 1.25), 0.14); g.beam(...P(s, d * e, 0.7), ...P(n, d * e, 0.7), 0.08); g.beam(...P(s, d * e, 0.25), ...P(n, d * e, 0.25), 0.08);
      for (let k = 0; k < 4; k++) g.beam(...P(s + k * 2, d * e, 0), ...P(s + k * 2, d * e, 1.25), k ? 0.07 : 0.16);
      g.beam(...P(s, d * e, -0.3), ...P(n, d * e, -3.1), 0.3);
    }
    const a = P(s, -e, -2.6), q = P(s, e, -2.6), c = P(n, e, -2.6), f = P(n, -e, -2.6); g.quad(a, f, c, q);
  }
  const heading = (s) => -Math.atan(road.dx(s));
  if (!stay) {
    for (const ts of [b.c - span, b.c + span]) { // towers
      const [x, y, z] = P(ts, 0, 0), ry = heading(ts); g.within(x, y, z, ry);
      if (gate) {
        for (const d of [1, -1]) { let y0 = wy; for (const [y1, w] of [[0, 6.2], [38, 5.6], [76, 5.0], [112, 4.3], [T, 3.6]]) { g.col(paint, 0.10).at(d * (e + 3), y0, 0).box(w * 0.72, y1 - y0, w); g.col(paint, 0.10, 0.8).at(d * (e + 3), y0, 0).box(w * 0.4, y1 - y0, w * 1.14); y0 = y1; } }
        for (const [y1, h] of [[16, 7], [52, 7], [88, 6], [120, 6], [T - 5, 5]]) { g.col(paint, 0.12).at(0, y1, 0).box((e + 3) * 2, h, 2.6); g.col(paint, 0.05, 0.7); for (let i = -3; i <= 3; i++) g.at(i * (e + 1) / 4, y1 + 0.8, 0).box(1, h - 1.6, 3); }
      } else { // granite tower with twin pointed arches
        g.col(paint, 0.12); for (const d of [1, -1]) g.at(d * (e + 3.2), wy, 0).box(5.6, T - 12 - wy, 9); g.at(0, 42, 0).box(4.2, T - 54, 9);
        g.at(0, T - 13, 0).box((e + 6) * 2, 11, 9.4); g.col(paint, 0.16, 1.15).at(0, T - 2, 0).box((e + 7) * 2, 2.4, 11); g.at(0, 38, 0).box((e + 3) * 2, 4, 8);
        g.col(paint, 0.1, 0.9); for (const d of [1, -1]) for (let i = 0; i < 5; i++) { const w = (e + 1) / 2 * (i + 1) / 5; for (const q of [1, -1]) { const cx = d * (e + 1.5) / 2; g.at(cx + q * ((e + 1) / 2 - w / 2 + 0.6), T - 14 - (5 - i) * 0 - i * 0 - 2.2 * (5 - i), 0).box(w * 0.9, 2.3, 8.4); } }
      }
      g.stack = null; g.at();
    }
    const cable = (s) => { const u = Math.abs(s - b.c), top = T - 2; return u < span ? lerp(6, top, Math.pow(u / span, 2)) : lerp(top, 2, Math.pow((u - span) / (H2 - span), 0.85)); };
    const ce = gate ? e + 3 : e + 0.6, st = 12;
    for (const d of [1, -1]) for (let s = s0; s < s0 + b.len - 1; s += st) { g.col(steel, 0.05); g.beam(...P(s, d * ce, cable(s)), ...P(Math.min(s + st, s0 + b.len), d * ce, cable(Math.min(s + st, s0 + b.len))), 0.95); g.beam(...P(s, d * e, 0.4), ...P(s, d * ce, cable(s)), 0.16); if (s % 24 < 12) { g.col('#ffdca8', 6).at(...P(s, d * ce, cable(s) + 0.6)).ball(0.3, 5, 4); g.at(); } }
  } else {
    // one tall leaning A pylon with a fan of yellow stays
    const [x, y, z] = P(b.c, 0, 0); g.within(x, y, z, heading(b.c)); g.col(paint, 0.35);
    for (const d of [1, -1]) { g.beam(d * (e + 9), wy, 0, d * (e + 4), 0, 0, 6.5); g.beam(d * (e + 4), -1, 0, d * 1.6, T * 0.62, 0, 5); } g.at(0, T * 0.6, 0).box(6.4, T * 0.4, 5.2); g.at(0, -5, 0).box((e + 5) * 2, 3.4, 5); g.col('#ff4030', 8).at(0, T + 0.5, 0).ball(0.8, 6, 5); g.stack = null; g.at();
    for (const d of [1, -1]) for (const q of [1, -1]) for (let i = 1; i <= 15; i++) { const s = b.c + q * (14 + i * 22); if (Math.abs(s - b.c) > H2) continue; const a = P(s, d * e, 0.2), t = P(b.c, d * 1.6, T * (0.62 + 0.36 * i / 15)); g.col('#f0c62c', 0.35).beam(...a, ...t, 0.26); }
  }
  // piers
  g.col('#8f8b84'); for (const u of [-0.86, -0.66, 0.66, 0.86]) { const s = b.c + u * H2, [x, y, z] = P(s, 0, 0); g.at(x, y - 62, z, heading(s)).box(e * 1.7, 60, 4); } g.at();
  return { mesh: new THREE.Mesh(g.build(), M.solid), s0 };
}

function tunnel(s0, M) {
  const P = pr(s0), g = new Geo(), half = road.halfWidth(s0 + 200), w = half + 2.36, N = 12, a0 = s0 - 7, a1 = s0 + TUNNEL.len + 7, H = 7.6, ST = 9;
  const prof = []; prof.push([w, -0.4]); for (let i = 0; i <= N; i++) { const a = Math.PI * i / N; prof.push([Math.cos(a) * w, 2.4 + Math.sin(a) * (H - 2.4)]); } prof.push([-w, -0.4]);
  for (let s = a0; s < a1 - 0.1; s += ST) {
    const n = Math.min(a1, s + ST), k = ((s - a0) / ST) | 0;
    for (let i = 0; i < prof.length - 1; i++) { g.col('#6d6a63', 0.05, (i < 2 || i > prof.length - 4 ? 1.25 : 0.62) * (k % 2 ? 1 : 0.92)); g.quad(P(s, ...prof[i + 1]), P(n, ...prof[i + 1]), P(n, ...prof[i]), P(s, ...prof[i])); }
    if (k % 2 === 0) for (const d of [1, -1]) { g.col('#ffb45c', 7); g.beam(...P(s + 2, d * w * 0.55, 6.35), ...P(s + 5, d * w * 0.55, 6.35), 0.5, 0.14); }
    if (k % 3 === 0) for (const d of [1, -1]) { g.col(d > 0 ? '#ffd27a' : '#ff5a3c', 3).at(...P(s, d * (w - 0.08), 0.8)).box(0.06, 0.16, 0.2, false); g.at(); }
  }
  // rock cover between both slopes
  const r = rng(s0 | 0), lift = (s, l) => 13.2 + 3 * noise(s / 14, l / 9) - Math.abs(l) * 0.02; const W = [-1, -0.5, 0, 0.5, 1].map((q) => q * (half + 3.2));
  for (let s = a0; s < a1 - 1; s += 14) for (let i = 0; i < 4; i++) { const n = Math.min(a1, s + 14); g.col('#565a50', 0, 0.8 + r() * 0.3); g.quad(P(s, W[i], lift(s, W[i])), P(s, W[i + 1], lift(s, W[i + 1])), P(n, W[i + 1], lift(n, W[i + 1])), P(n, W[i], lift(n, W[i]))); }
  for (const [s, f] of [[a0, 1], [a1, -1]]) { // portals
    const X = half + 15, top = 14.5; const q = (a, b, c, d) => (f > 0 ? g.quad(a, b, c, d) : g.quad(b, a, d, c));
    g.col('#8b877e'); for (const d of [1, -1]) { const A = P(s, d * w, -2), B = P(s, d * X, -2), C = P(s, d * X, top - 5), D = P(s, d * w, top); if (d > 0) q(A, B, C, D); else q(B, A, D, C); }
    for (let i = 1; i < prof.length - 2; i++) q(P(s, ...prof[i]), P(s, prof[i][0], top), P(s, prof[i + 1][0], top), P(s, ...prof[i + 1]));
    g.col('#a5a198'); for (let i = 0; i < prof.length - 1; i++) { const o = (p) => [p[0] * 1.045, p[1] * 1.03 + 0.1], z = -f * 0.5; g.beam(...P(s + z, ...o(prof[i])), ...P(s + z, ...o(prof[i + 1])), 1.0, 0.8); }
    g.beam(...P(s - f * 0.3, -w - 1, top), ...P(s - f * 0.3, w + 1, top), 1.2, 0.8);
    g.col('#ffb45c', 5); g.beam(...P(s - f * 0.7, -2.5, 10), ...P(s - f * 0.7, 2.5, 10), 0.3, 0.2);
  }
  return { mesh: new THREE.Mesh(g.build(), M.solid), s0 };
}
function gallery(s0, M) { // avalanche shelter: open colonnade on the valley (right) side
  const P = pr(s0), g = new Geo(), half = road.halfWidth(s0 + 100), w = half + 2.38;
  for (let s = s0; s < s0 + GALLERY.len; s += 8) {
    const n = s + 8; g.col('#77756f'); g.quad(P(s, -w, 7.4), P(n, -w, 7.4), P(n, w + 1.5, 6.2), P(s, w + 1.5, 6.2)); g.quad(P(n, -w, -0.3), P(n, -w, 7.4), P(s, -w, 7.4), P(s, -w, -0.3));
    g.col('#e9eef6'); g.quad(P(s, -w - 1, 9.2), P(s, w + 2.4, 7.6), P(n, w + 2.4, 7.6), P(n, -w - 1, 9.2)); g.col('#8d8b85'); g.quad(P(s, w + 2.4, 6.1), P(n, w + 2.4, 6.1), P(n, w + 2.4, 7.6), P(s, w + 2.4, 7.6));
    g.beam(...P(s, w + 0.5, -1), ...P(s, w + 0.5, 6.4), 0.95); g.beam(...P(s, w, 6.1), ...P(s, -w, 7.2), 0.5, 0.7); g.beam(...P(s, w + 0.5, 0.85), ...P(n, w + 0.5, 0.85), 0.3, 0.16);
    if ((s - s0) % 16 === 0) { g.col('#ffe0ae', 5); g.beam(...P(s + 3, -w * 0.4, 6.75), ...P(s + 5.4, -w * 0.4, 6.75), 0.35, 0.12); }
  }
  for (const [s, f] of [[s0, 1], [s0 + GALLERY.len, -1]]) { g.col('#99968f'); const a = P(s, -w - 1, 6.3), b = P(s, w + 2.4, 6.0), c = P(s, w + 2.4, 7.9), d = P(s, -w - 1, 9.6); if (f > 0) g.quad(a, b, c, d); else g.quad(b, a, d, c); }
  return { mesh: new THREE.Mesh(g.build(), M.solid), s0 };
}
// ribbon of water glued to the slope of the terrain
function waterfall(s0, M, side) {
  const row = makeRow(s0), v = side > 0 ? row.za.vr : 1 - row.za.vr; if (v > 0.15) return null;
  const P = [], N = [], T = [], I = []; const D = [150, 128, 108, 92, 78, 66, 56, 47, 39, 32, 26, 21, 17, 13.5, 10.5, 8, 6, 4.6, 3.6]; let L = 0, py = null;
  D.forEach((d, i) => { const y = height(row, side, d) + 0.7, w = lerp(3.6, 6.5, i / D.length) * (1 + 0.3 * Math.sin(i * 1.7)); if (py !== null) L += Math.hypot(py - y, D[i - 1] - d); py = y; const c = 5 * Math.sin(i * 0.55) * (d / 100);
    for (const e of [-1, 1]) { P.push(row.rx + side * (row.half + d), y, -(c + e * w)); N.push(-side * 0.6, 0.8, 0); T.push(e * 0.5 + 0.5, -L / 6); } if (i) { const q = i * 2; I.push(q - 2, q, q - 1, q - 1, q, q + 1); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I);
  const m = new THREE.Mesh(g, M.fall); m.renderOrder = 3; return { mesh: m, s0 };
}

const SERRA = (seed, ridges) => ({ seed, ridges, sharp: 0.5, rough: 0.3, rock: '#3f5a2b', rock2: '#5d5a50', base: '#33491f', snow: 9, steep: 0.4 });
// near [a, b]: a peak ahead that closes in from a to b metres across the whole stage.
// def: b biome, make() static geometry | at(s0) road-following builder, first/every (m from stage start), lat, y(row), rate
const DEFS = [
  { b: 'serra', first: 420, every: 1740, at: (s, M) => waterfall(s, M, -1) || waterfall(s, M, 1), vis: 1800 },
  { b: 'serra', first: 1290, every: 2310, at: (s, M) => waterfall(s, M, 1) || waterfall(s, M, -1), vis: 1800 },
  { b: 'fjord_norway', first: 900, every: 1470, at: (s, M) => waterfall(s, M, -1) || waterfall(s, M, 1), vis: 2000 },
  // jagged green massifs around the opening valley
  { b: 'serra', hero: 1, near: [3300, 1900], lat: 1150, y: -215, ry: 1.1, make: () => snowPeak(1150, 1150, SERRA(3, 5)) },
  { b: 'serra', hero: 1, near: [4200, 2300], lat: -350, y: -215, ry: 0.2, make: () => snowPeak(1400, 1350, SERRA(7, 4)) },
  { b: 'serra', hero: 1, near: [4800, 3200], lat: 2700, y: -215, ry: 2.3, make: () => snowPeak(1900, 1700, SERRA(12, 6)) },
  // Guanabara
  { b: 'coast_rio', hero: 1, rate: 0.13, first: 1900, every: 7000, lat: 640, y: -20, make: () => { const g = dome(330, 395, 1.7); return g; } },
  { b: 'coast_rio', hero: 1, rate: 0.13, first: 1700, every: 7000, lat: 1080, y: -20, make: () => dome(400, 215, 6.1) },
  { b: 'coast_rio', hero: 1, rate: 0.13, first: 2900, every: 7000, lat: -960, y: -30, make: () => dome(760, 560, 3.3) },
  { b: 'coast_rio', hero: 1, rate: 0.13, first: 2900, every: 7000, lat: -960, y: 522, ry: 0.55, make: () => geo((g) => christ(g, 2.5)) },
  // deserts, coast
  { b: 'desert_atacama', hero: 1, near: [4900, 2900], lat: 1500, y: -40, make: () => snowPeak(2300, 1150, { seed: 4, cone: 1.35, rough: 0.10, rock: '#6d4a3a', rock2: '#8d6248', base: '#a87650', snow: 0.72, steep: 0.35, crater: 1 }) },
  { b: 'desert_atacama', hero: 1, near: [5200, 2600], lat: -2300, y: -40, make: () => snowPeak(2700, 1240, { seed: 9, cone: 1.2, rough: 0.16, rock: '#75503e', rock2: '#5b4136', base: '#a87650', snow: 0.78, steep: 0.4, crater: 1 }) },
  { b: 'desert_atacama', first: 9000, every: 16000, lat: 130, y: 'g', make: dishes },
  { b: 'coast_california', first: 4300, every: 13300, lat: 46, y: 'r', dy: -8, make: lighthouse },
  { bridge: 'coast_california', b: 'coast_california' }, { bridge: 'metro_ny', b: 'metro_ny' }, { bridge: 'brasil', b: 'brasil' },
  { b: 'metro_ny', zoneS: [12096, 9400], lat: 235, y: 'w', dy: 8, ry: -0.55, make: liberty },
  { b: 'fjord_norway', zoneS: [TUNNEL.period, TUNNEL.at], at: tunnel }, { b: 'alps_snow', zoneS: [GALLERY.period, GALLERY.at], at: gallery },
  // the Alps
  { b: 'alps_snow', hero: 1, near: [4300, 2200], lat: 1350, y: -150, ry: 0.5, make: () => snowPeak(1900, 1950, { seed: 2, ridges: 4, sharp: 0.62, rough: 0.20, rock: '#4d5058', rock2: '#686a70', base: '#dfe6f0', snow: 0.16, steep: 0.44, streak: 0.5 }) },
  // Paris
  { b: 'paris', zoneS: [12096, 7600], lat: -235, y: 'r', make: () => lattice(330, 62, '#5d4b3b', '#6d5946', 1.1) },
  { b: 'paris', zoneS: [12096, 2976], lat: 0, y: 'r', turn: 1, make: arch },
  // Giza
  { b: 'egypt', first: 2600, every: 11000, lat: 250, y: 'r', dy: -12, make: () => pyramid(230, 147, true) }, { b: 'egypt', first: 3080, every: 11000, lat: 330, y: 'r', dy: -12, make: () => pyramid(215, 138, false) }, { b: 'egypt', first: 2350, every: 11000, lat: -185, y: 'r', dy: -8, make: () => pyramid(105, 65, false) },
  { b: 'egypt', first: 2140, every: 11000, lat: 70, y: 'r', dy: -4, ry: -0.6, make: sphinx },
  { b: 'egypt', hero: 1, rate: 0.12, first: 3800, every: 6500, lat: -1500, y: -14, make: () => pyramid(460, 293, true) }, { b: 'egypt', hero: 1, rate: 0.12, first: 4150, every: 6500, lat: -2050, y: -14, make: () => pyramid(430, 276, false) },
  // Himalaya
  { b: 'himalaya', hero: 1, near: [5000, 3400], lat: 1100, y: -260, make: () => snowPeak(2900, 3050, { seed: 5, ridges: 3, sharp: 0.42, rough: 0.24, rock: '#4b4a4e', rock2: '#5e5a58', base: '#6b5d49', snow: 0.20, steep: 0.40, streak: 0.4 }) },
  { b: 'himalaya', hero: 1, near: [5200, 2700], lat: -2100, y: -260, make: () => snowPeak(2700, 2550, { seed: 8, ridges: 5, sharp: 0.36, rough: 0.26, rock: '#504f54', rock2: '#625d5a', base: '#6b5d49', snow: 0.18, steep: 0.38, streak: 0.4 }) },
  // Japan
  { b: 'japan', hero: 1, near: [5300, 4200], lat: 1000, y: -150, make: () => snowPeak(3400, 1500, { seed: 3, cone: 1.9, rough: 0.05, rock: '#4a4a55', rock2: '#5b5257', base: '#3f5138', snow: 0.56, steep: 0.2, streak: 0.55, crater: 1 }) },
  { b: 'japan', first: 1500, every: 5200, until: 0.48, lat: 0, y: 'r', turn: 1, make: () => torii(23, 19) },
  { b: 'japan', first: 2900, every: 7400, until: 0.48, lat: -52, y: 'g', ry: 0.3, make: pagoda },
  { b: 'japan', first: 99000, every: 9000, lat: 235, y: 'r', make: () => lattice(333, 48, '#c8451f', '#e9e4da', 1.5) },
];

export class Landmarks {
  constructor(scene, M) {
    this.M = M; this.group = new THREE.Group(); scene.add(this.group);
    this.items = DEFS.map((d) => { const i = stageOf(d.b); return { d, i, start: route.starts[i], len: STAGES[i].km * 1000, obj: null, key: null }; });
    this.geoWait = 0;
  }
  // next placement (absolute s, in slow space for heroes)
  place(it, s, lap) {
    const d = it.d, start = it.start + lap, rate = d.rate || 1, back = d.hero ? 1400 : 700, ps = d.hero ? start + (s - start) * rate : s;
    if (d.bridge) { const b = bridgeAt(d.b, s + 1500); return b.c - b.len / 2 > start + 500 && b.c + b.len / 2 < start + it.len - 1600 ? b.c : null; }
    let c;
    if (d.zoneS) { const [p, a] = d.zoneS; c = Math.ceil((ps - back - a) / p) * p + a; if (c < start + 200) c += p * Math.ceil((start + 200 - c) / p); }
    else { c = start + d.first + Math.max(0, Math.ceil((ps - back - start - d.first) / d.every)) * d.every; }
    if (!d.hero && (c > start + it.len * (d.until || 1) - 1700)) return null;
    return c;
  }
  build(it, c, allowHeavy) {
    const d = it.d, M = this.M;
    if (d.make) {
      if (!it.obj) { if (!allowHeavy) return false; const g = d.make(); g.computeBoundingSphere(); it.obj = new THREE.Mesh(g, d.hero ? M.hero : M.solid); it.obj.castShadow = !d.hero; it.obj.receiveShadow = !d.hero; this.group.add(it.obj); }
    } else {
      if (!allowHeavy) return false;
      if (it.obj) { this.group.remove(it.obj); it.obj.geometry.dispose(); it.obj = null; }
      const r = d.bridge ? bridge(bridgeAt(d.b, c), M) : d.at(c, M); it.key = c; if (!r) { it.s0 = c; return true; }
      it.obj = r.mesh; it.s0 = r.s0; it.obj.geometry.computeBoundingSphere(); if (it.obj.material === M.solid) { it.obj.castShadow = true; it.obj.receiveShadow = true; } this.group.add(it.obj);
    }
    it.key = c; return true;
  }
  update(s, sync) {
    const lap = Math.floor(s / route.total) * route.total; let heavy = true;
    for (const it of this.items) {
      const d = it.d, start = it.start + lap, near = s > start - 5200 && s < start + it.len + 1500;
      if (!near) { if (it.obj) { this.group.remove(it.obj); it.obj.geometry.dispose(); it.obj = null; } it.key = null; continue; }
      const c = d.near ? start : this.place(it, Math.max(s, start), lap);
      if (c === null) { if (it.obj) it.obj.visible = false; continue; }
      const ps = d.near ? c - lerp(d.near[0], d.near[1], clamp((s - start) / it.len)) : d.hero ? start + (s - start) * (d.rate || 1) : s;
      const dist = c - ps;
      if (dist > (d.vis || 5400)) { if (it.obj) it.obj.visible = false; continue; }
      if (it.key !== c) { if (!this.build(it, c, heavy || sync)) continue; heavy = false; if (d.make) this.fix(it, c); }
      const o = it.obj; if (!o) continue;
      if (d.make) {
        // heroes rise and sink at the borders of their stage
        const u = d.hero ? smooth(start - 2600, start - 300, s) * (1 - smooth(start + it.len - 2200, start + it.len - 200, s)) : 1;
        o.visible = u > 0.01; o.position.set(it.x, d.hero ? it.y - (1 - u) * 1600 : it.y, -(c - ps));
        if (d.hero && !d.near && s < start) o.position.z = -(c - start);
      } else { o.visible = true; o.position.z = s - it.s0; }
    }
  }
  fix(it, c) {
    const d = it.d;
    if (d.hero) { it.x = d.lat; it.y = d.y; it.obj.rotation.y = d.ry || 0; return; }
    const r = makeRow(c), sd = Math.sign(d.lat) || 1, h = r.half;
    it.x = r.rx + d.lat; it.y = (d.y === 'g' ? height(r, sd, Math.max(EDGE, Math.abs(d.lat) - h)) : d.y === 'w' ? r.wy : r.ry) + (d.dy || 0);
    it.obj.rotation.y = (d.ry || 0) - (d.turn || d.ry === undefined ? Math.atan(road.dx(c)) : 0);
  }
}
