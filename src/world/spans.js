// What crosses over the avenue in the cities: motorway overpasses, elevated railways, stone bridges, footbridges, arcades.
// Local frame: x along the deck, y up from the road surface, road centre at the origin. Clear height over the lanes is at least 5.4 m and
// no support comes closer than 2.6 m to the asphalt (half width 9.5).
import { Geo, rng, lerp, smooth, clamp } from './util.js';
import { hash } from './util.js';
import { route } from '../core/road.js';
import { isCity, zonesOf } from './biomes.js';

const G = (fn) => { const g = new Geo(); fn(g, rng(11)); return g.free().build(); };
const CAR = ['#c9ccd0', '#2b2e33', '#8b1f1c', '#e9e7e1', '#29456b', '#d9a621', '#5a5f63'];
// small traffic on a deck: kind 6 runs along x and wraps every 260 m
function cars(g, r, y, zs, n) {
  for (const [z, dir] of zs) for (let i = 0; i < n; i++) {
    const ph = (i + 0.2 + 0.6 * r()) / n * 260 + 0.5, big = r() < 0.18, L = big ? 9.5 : 4.4, W = big ? 2.4 : 1.8, c = CAR[(r() * 7) | 0]; g.move(6, dir * ph);
    if (big) { g.col('#d9dbdc').at(-dir * 1, y + 0.7, z).box(L - 2.4, 2.7, W); g.col(c).at(dir * (L / 2 - 1), y + 0.5, z).box(2, 2.2, W); }
    else { g.col(c).at(0, y + 0.32, z).box(L, 0.62, W); g.col('#14181c', -0.3).at(-dir * 0.2, y + 0.92, z).box(L * 0.52, 0.5, W * 0.86); }
    g.col('#111').at(0, y, z).box(L * 0.8, 0.4, W * 0.96); g.col('#fff2cc', 12); for (const e of [1, -1]) g.at(dir * (L / 2 + 0.01), y + 0.6, z + e * W * 0.36).box(0.05, 0.18, 0.3); g.col('#ff2a1a', 9); for (const e of [1, -1]) g.at(-dir * (L / 2 + 0.01), y + 0.65, z + e * W * 0.38).box(0.05, 0.16, 0.3);
  }
  g.move();
}
// deck profile: level, then ramps down to the street far behind the buildings
const ramp = (y, l0, l1) => (x) => lerp(y, 0.2, smooth(l0, l1, Math.abs(x)));

function overpass({ y = 7.2, w = 13, conc = '#a7a39a', edge = '#bdb9b0', skin = '#8f8b83', wall = null, T = 1.5, xs = [15.2, 46, 78, 110, 142], col2 = false, traffic = 9, l0 = 128 }) {
  return G((g, r) => {
    const H = ramp(y + T, l0, 232), X = [-232, -205, -180, -155, -l0, -96, -64, -32, 0, 32, 64, 96, l0, 155, 180, 205, 232];
    for (let i = 0; i < X.length - 1; i++) {
      const a = X[i], b = X[i + 1], p = H(a), q = H(b), z = w / 2, B = w * 0.27; g.at();
      const S = (h0, h1, z0, z1, up = 1) => { const Q = [[a, p + h0, z1], [b, q + h0, z1], [b, q + h1, z0], [a, p + h1, z0]]; return Q; };
      g.col('#3b3c3e').quad([a, p, z], [b, q, z], [b, q, -z], [a, p, -z]); g.col('#d8d6cd', 0, 0.8); g.quad([a, p + 0.02, 0.1], [b, q + 0.02, 0.1], [b, q + 0.02, -0.1], [a, p + 0.02, -0.1]);
      for (const s of [1, -1]) { // fascia, wing slab, box girder side
        const f = (A, B2, C, D) => (s > 0 ? g.quad(A, B2, C, D) : g.quad(B2, A, D, C));
        g.col(edge); f([a, p - 0.45, s * z], [b, q - 0.45, s * z], [b, q + 0.95, s * z], [a, p + 0.95, s * z]); f([b, q, s * (z - 0.3)], [a, p, s * (z - 0.3)], [a, p + 0.95, s * (z - 0.3)], [b, q + 0.95, s * (z - 0.3)]); f([a, p + 0.95, s * z], [b, q + 0.95, s * z], [b, q + 0.95, s * (z - 0.3)], [a, p + 0.95, s * (z - 0.3)]);
        g.col(skin, 0, 0.82); f([b, q - 0.45, s * z], [a, p - 0.45, s * z], [a, p - 0.65, s * (B + 0.4)], [b, q - 0.65, s * (B + 0.4)]); g.col(conc); f([a, p - T, s * B], [b, q - T, s * B], [b, q - 0.6, s * (B + 0.4)], [a, p - 0.6, s * (B + 0.4)]);
        g.col('#9aa0a4', -0.6).beam(a, p + 1.25, s * (z - 0.12), b, q + 1.25, s * (z - 0.12), 0.09);
        if (wall) { g.col(wall, 0, 0.9); f([a, p + 0.95, s * (z + 0.02)], [b, q + 0.95, s * (z + 0.02)], [b, q + 3.4, s * (z + 0.02)], [a, p + 3.4, s * (z + 0.02)]); f([b, q + 0.95, s * (z - 0.05)], [a, p + 0.95, s * (z - 0.05)], [a, p + 3.4, s * (z - 0.05)], [b, q + 3.4, s * (z - 0.05)]); }
      }
      g.col(conc, 0, 0.8).quad([b, q - T, w * 0.27], [a, p - T, w * 0.27], [a, p - T, -w * 0.27], [b, q - T, -w * 0.27]);
      if (Math.abs(a) >= l0 - 1 && Math.min(p, q) < 6) for (const s of [1, -1]) { const lo = -3; if (s > 0) g.quad([a, lo, z - 0.4], [b, lo, z - 0.4], [b, q - 0.4, z - 0.4], [a, p - 0.4, z - 0.4]); else g.quad([b, lo, -z + 0.4], [a, lo, -z + 0.4], [a, p - 0.4, -z + 0.4], [b, q - 0.4, -z + 0.4]); } // embankment walls
    }
    for (const x of xs) for (const s of [1, -1]) { // hammerhead piers
      const X0 = s * x, h = H(x) - T; g.col(conc); if (h < 3) continue;
      if (col2) for (const z of [-w * 0.3, w * 0.3]) g.at(X0, -5, z).cyl(0.85, 0.85, h + 4.2, 14); else { g.at(X0, -5, 0, 0, 0, 0, 0.62, 1, 1.35).cyl(1.25, 1.25, h + 3.6, 16); }
      g.col(conc, 0, 1.06); if (col2) g.at(X0, h - 1.1, 0).box(1.9, 1.1, w * 0.86); else { // cap widening upwards to carry both edges of the girder
        const u = 0.85, b0 = 1.5, b1 = w * 0.42, y0 = h - 2.1, y1 = h - 0.55; g.at(X0, y1, 0).box(u * 2, 0.55, b1 * 2); g.at(X0, 0, 0);
        for (const e of [1, -1]) { const F = [[e * u, y0, b0], [e * u, y0, -b0], [e * u, y1, -b1], [e * u, y1, b1]]; if (e < 0) F.reverse(); g.quad(...F); const Q = [[-u, y0, e * b0], [u, y0, e * b0], [u, y1, e * b1], [-u, y1, e * b1]]; if (e < 0) Q.reverse(); g.quad(...Q); }
      }
      g.col('#2a2b2c'); for (const z of [-w * 0.2, w * 0.2]) g.at(X0, h - 0.06, z).box(0.8, 0.1, 0.8);
      g.col('#d9b02c'); if (x < 20) for (const e of [0.5, 1.1, 1.7]) g.at(X0, e, 0, 0, 0, 0, 0.62, 1, 1.35).cyl(1.28, 1.28, 0.28, 16);
    }
    // lights in the soffit, joints, streaks of rain at the drains
    for (const x of [-11.5, -6.9, -2.3, 2.3, 6.9, 11.5]) for (const s of [1, -1]) { g.col('#4a4c4e').at(x, y + T - 0.92, s * w * 0.40).box(1.1, 0.16, 0.5); g.col('#ffe0b0', 14.0 - 4).at(x, y + T - 0.97, s * w * 0.40).box(0.95, 0.06, 0.36); }
    g.col('#4d4a45', 0, 0.8); for (const x of [-13.2, 13.2]) for (const s of [1, -1]) g.at(x, y + T - 1.6, s * (w * 0.27 + 0.42)).box(0.14, 1.0, 0.05);
    for (const x of [-96, -60, -26, 26, 60, 96]) { const s = x % 52 ? 1 : -1; g.col('#5a5f63', -0.5).at(x, H(x), s * (w / 2 - 0.5)).cyl(0.11, 0.07, 7.5, 6); g.at().beam(x, H(x) + 7.4, s * (w / 2 - 0.5), x, H(x) + 7.8, s * (w / 2 - 2.6), 0.09); g.col('#ffd9a0', 9).at(x, H(x) + 7.72, s * (w / 2 - 2.6)).box(0.3, 0.07, 0.8); }
    if (traffic) cars(g, r, y + T, [[-w * 0.24, 1], [w * 0.24, -1]], traffic);
    // clearance beam
    g.col('#e0b52a').at(0, y + T - 0.38, w / 2 + 0.02).box(6.5, 0.5, 0.05); g.col('#17181a'); for (let i = 0; i < 6; i++) g.at(-2.75 + i * 1.1, y + T - 0.38, w / 2 + 0.05).box(0.5, 0.5, 0.04);
  });
}

// elevated railway: riveted plate girders on steel or stone supports, a train comes by now and then (kind 7)
function railway({ steel = '#3f5a50', stone = null, body = '#aab2b8', band = '#2c5c94', end = '#7d4f3c' }) {
  return G((g, r) => {
    const y = 6.1, D = 1.7, w = 8.4, L = 186, top = y + D; g.at();
    for (const s of [1, -1]) {
      g.col(steel).at(0, y, s * w / 2).box(L * 2, D, 0.14); g.col(steel, 0, 1.15); for (const q of [0, D - 0.12]) g.at(0, y + q, s * w / 2).box(L * 2, 0.12, 0.62); g.col(steel, 0, 0.8); for (let x = -L; x <= L; x += Math.abs(x) < 26 ? 2 : 6) g.at(x, y + 0.1, s * (w / 2 + 0.08)).box(0.12, D - 0.2, 0.16);
      g.col(steel, 0, 0.9); g.at(0, top + 1.05, s * (w / 2 + 0.15)).box(L * 2, 0.08, 0.08); g.at(0, top + 0.55, s * (w / 2 + 0.15)).box(L * 2, 0.05, 0.05); for (let x = -L; x <= L; x += 4) g.at(x, top, s * (w / 2 + 0.15)).box(0.07, 1.1, 0.07);
      g.col('#8a7a6a', -0.5); for (const q of [-0.72, 0.72]) g.at(0, top + 0.12, s * w * 0.25 + q).box(L * 2, 0.16, 0.08);
    }
    g.col('#4a3a2c'); for (let x = -40; x <= 40; x += 0.9) g.at(x, top - 0.12, 0).box(0.28, 0.24, w - 0.2); g.at(-113, top - 0.12, 0).box(146, 0.2, w - 0.2); g.at(113, top - 0.12, 0).box(146, 0.2, w - 0.2);
    g.col(steel, 0, 0.75); for (let x = -45; x <= 45; x += 5) { g.at(x, y + 0.25, 0).box(0.3, 0.7, w); g.at().beam(x, y + 0.2, -w / 2, x + 5, y + 0.2, w / 2, 0.14); g.beam(x, y + 0.2, w / 2, x + 5, y + 0.2, -w / 2, 0.14); }
    for (const x of [14.2, 38, 62, 86, 110, 134, 158, 182]) for (const s of [1, -1]) for (const z of [-1, 1]) {
      const X = s * x, Z = z * w * 0.42;
      if (stone) { g.col(stone, 0, 0.95 + 0.1 * r()).at(X, -4, Z).box(1.9, 9.2, 1.9); g.col(stone, 0, 1.12).at(X, 4.9, Z).box(2.3, 0.45, 2.3); g.at(X, -1, Z).box(2.4, 1.7, 2.4); g.col(steel).at(X, 5.35, Z).box(0.9, 0.75, 0.9); }
      else { g.col(steel, 0, 1.05); for (const e of [-0.3, 0.3]) g.at(X + e, -4, Z).box(0.1, 10.1, 0.62); g.at(X, -4, Z).box(0.6, 10.1, 0.08); g.col('#77736c').at(X, -4, Z).box(1.3, 4.5, 1.3); g.col(steel, 0, 0.9).at(); g.beam(X, 4.4, Z, X + 1.9, 6.1, Z, 0.22); g.beam(X, 4.4, Z, X - 1.9, 6.1, Z, 0.22); }
      if (z > 0) { g.col(steel).at(X, 5.35, 0).box(0.5, 0.75, w * 0.84); if (stone) { g.at(); let p = null; for (let i = 0; i <= 8; i++) { const q = [X, 5.3 - 1.1 * Math.pow(Math.abs(i / 4 - 1), 2.2), (i / 4 - 1) * w * 0.3]; if (p) g.beam(...p, ...q, 0.2); p = q; } } else { g.at().beam(X, 5.4, -w * 0.4, X, 3.6, -w * 0.41, 0.15); } }
    }
    g.col('#ffd9a0', 9); for (const x of [-10, -5, 0, 5, 10]) for (const s of [1, -1]) g.at(x, y - 0.16, s * (w / 2 - 0.5)).box(0.5, 0.12, 0.3);
    for (const s of [1, -1]) { g.col(end).at(s * (L + 9), -3, 0).box(22, 17, 15); g.col('#4b4f52').at(s * (L + 9), 14, 0).box(24, 0.8, 17); g.col('#ffc987', 15); for (let k = -2; k < 3; k++) { g.at(s * (L - 2.05), 9.4, k * 2.7).box(0.06, 2, 1.5); } }
    // the train
    for (const [z, dir, ph] of [[-w * 0.25, 1, 80], [w * 0.25, -1, 430]]) {
      g.move(7, dir * ph); for (let c = 0; c < 4; c++) {
        const x = (c - 1.5) * 17.2; g.col(body, -0.35).at(x, top + 0.75, z).box(16.6, 2.55, 2.7); g.col('#54595d').at(x, top + 3.3, z).box(16.2, 0.3, 2.2); g.col('#1a1c1f').at(x, top + 0.2, z).box(15, 0.6, 2.2); g.col(band).at(x, top + 1.1, z).box(16.65, 0.3, 2.74);
        g.col('#ffe9c4', 15); for (let i = 0; i < 6; i++) g.at(x - 6.6 + i * 2.64, top + 1.85, z).box(1.7, 0.95, 2.76); g.col('#8d959b', -0.4); for (const q of [-4, 4]) g.at(x + q, top + 0.85, z).box(1.2, 2.2, 2.78);
      }
      const n = dir * 34.2; g.col('#0f1114').at(n, top + 1.9, z).box(0.1, 1.1, 2.2); g.col('#fff4d8', 18).at(n + dir * 0.05, top + 1.1, z).box(0.08, 0.24, 1.9); g.col('#ff2a1a', 12).at(-n - dir * 0.05, top + 1.1, z).box(0.08, 0.24, 1.9); g.move();
    }
  });
}

// masonry bridge: one wide low arch over the avenue, small ones at its sides
const stone = () => G((g, r) => {
  const w = 13.5, Z = w / 2, c = '#cdbf9f', D = 9.9, arcs = [[0, 12.7, 3.9, 4.6], [-19.4, 4.4, 2.6, 4.4], [19.4, 4.4, 2.6, 4.4]], L = 150, H = ramp(D, 60, L);
  const under = (x) => { for (const [m, R, y0, h] of arcs) if (Math.abs(x - m) < R) return y0 + h * Math.sqrt(1 - ((x - m) / R) ** 2); return -4; };
  const X = []; for (const [m, R] of arcs) for (let i = 0; i <= (R > 6 ? 26 : 12); i++) X.push(m - R * Math.cos(Math.PI * i / (R > 6 ? 26 : 12))); for (const x of [26, 32, 40, 50, 60, 75, 90, 105, 120, 135, L]) X.push(x, -x); X.sort((a, b) => a - b);
  for (let i = 0; i < X.length - 1; i++) {
    const a = X[i], b = X[i + 1]; if (b - a < 1e-3) continue; const m = (a + b) / 2, open = under(m) > -3, e = 1e-4, ya = open ? under(clamp(a + e, a, b)) : -4, yb = open ? under(b - e) : -4, p = H(a), q = H(b); g.at();
    for (const s of [1, -1]) { const uv = [a, ya, b, yb, b, q, a, p]; g.col(c, 0, 0.94 + 0.12 * r()); if (s > 0) g.quad([a, ya, Z], [b, yb, Z], [b, q, Z], [a, p, Z], uv); else g.quad([b, yb, -Z], [a, ya, -Z], [a, p, -Z], [b, q, -Z], uv); }
    if (open) { g.col('#b9ab8b', 0, 0.9); g.quad([b, yb, Z], [a, ya, Z], [a, ya, -Z], [b, yb, -Z]); for (const s of [1, -1]) { const v = i % 2 ? 0.86 : 1.16, n = (x, y, mm, R, y0, h) => { const dx = (x - mm) / (R * R), dy = (y - y0) / (h * h), l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; }, A = arcs.find((t) => Math.abs(m - t[0]) < t[1]), k = A[1] > 6 ? 1.15 : 0.7, na = n(a, ya, ...A), nb = n(b, yb, ...A), zz = s * (Z + 0.12); g.col(c, 0, v); const P = [a, ya, zz], Q = [b, yb, zz], S = [b + nb[0] * k, yb + nb[1] * k, zz], T = [a + na[0] * k, ya + na[1] * k, zz]; if (s > 0) g.quad(P, Q, S, T); else g.quad(Q, P, T, S); } }
    g.col('#4a4844').quad([a, p + 0.02, Z], [b, q + 0.02, Z], [b, q + 0.02, -Z], [a, p + 0.02, -Z]);
    for (const s of [1, -1]) { g.col('#dccfb0'); g.beam(a, p + 0.1, s * (Z + 0.15), b, q + 0.1, s * (Z + 0.15), 0.75, 0.42); g.beam(a, p + 1.2, s * Z, b, q + 1.2, s * Z, 0.5, 0.2); if (Math.abs(m) > 60) g.beam(a, p + 0.7, s * Z, b, q + 0.7, s * Z, 0.3, 0.9); }
  }
  g.col('#d6c8a7'); for (let x = -59; x <= 59; x += Math.abs(x) < 27 ? 0.62 : 1.4) for (const s of [1, -1]) g.at(x, D + 0.28, s * Z).cyl(0.13, 0.10, 0.86, 5);
  for (const x of [-26, -13.9, 13.9, 26]) for (const s of [1, -1]) { g.col('#d2c4a3').at(x, -3, s * (Z + 0.25)).box(1.5, D + 4.4, 1.0); g.col('#e0d3b4').at(x, D + 1.3, s * Z).box(1.7, 0.25, 1.4); if (Math.abs(x) < 20) { g.col('#24302b', -0.4).at(x, D + 1.5, s * Z).cyl(0.16, 0.07, 3.2, 7); for (const e of [-0.45, 0, 0.45]) { g.col('#ffdcae', 8).at(x + e, D + (e ? 4.5 : 4.9), s * Z).ball(0.2, 8, 6); } g.col('#24302b', -0.4).at(x, D + 4.4, s * Z).box(1.1, 0.07, 0.07); } else { g.col('#7d8a78').at(x, D + 1.55, s * Z).box(0.8, 0.5, 0.8); g.at(x, D + 2.05, s * Z).cyl(0.36, 0.2, 1.5, 9); g.at(x, D + 3.75, s * Z).ball(0.24, 8, 6); g.at().beam(x, D + 3.2, s * Z, x + 0.7, D + 4.1, s * Z, 0.16); } }
  g.col('#c5b592').at(0, 7.9, Z + 0.35).box(1.5, 1.9, 0.6); g.at(0, 7.9, -Z - 0.35).box(1.5, 1.9, 0.6); g.col('#ffd9a0', 9); for (const x of [-9, 9]) for (const z of [-4, 0, 4]) g.at(x, under(x) - 0.2, z).box(0.6, 0.12, 0.35);
  cars(g, r, D, [[-2.4, 1], [2.4, -1]], 0);
});

// light footbridge with a bowstring arch, stairs folded at both ends
const foot = (paint, deckC) => G((g) => {
  const y = 6.0, w = 3.4, X = 15.6; g.col(deckC).at(0, y, 0).box(X * 2 + 3, 0.35, w); g.col('#6b6a66').at(0, y + 0.35, 0).box(X * 2 + 3, 0.04, w - 0.2);
  for (const s of [1, -1]) {
    let p = null; for (let i = 0; i <= 18; i++) { const t = i / 18 * 2 - 1, q = [t * X, y + 0.2 + 5.2 * (1 - t * t), s * (w / 2 + 0.1 - 0.35 * (1 - t * t))]; if (p) g.col(paint).at().beam(...p, ...q, 0.3, 0.42); if (i % 2 === 0 && i && i < 18) { g.col('#cfd4d6', -0.5).beam(q[0], y + 0.3, s * (w / 2), ...q, 0.05); } p = q; }
    g.col(paint, 0, 0.85).at(0, y - 0.25, s * w / 2).box(X * 2 + 3, 0.62, 0.24); g.col('#b9cdd3', 0, 0.9).at(0, y + 0.5, s * (w / 2 - 0.06)).box(X * 2 + 3, 0.85, 0.03); g.col('#d9dcdd', -0.6).at(0, y + 1.45, s * (w / 2 - 0.06)).box(X * 2 + 3, 0.07, 0.09); g.col('#fff0d0', 10).at(0, y + 0.42, s * (w / 2 - 0.12)).box(X * 2 + 2, 0.05, 0.04);
  }
  g.col('#fff0d0', 9); for (const x of [-9, -3, 3, 9]) g.at(x, y - 0.12, 0).box(1.4, 0.08, 0.18); g.col(paint, 0, 0.8); for (let x = -15; x <= 15; x += 3) g.at(x, y - 0.22, 0).box(0.18, 0.22, w);
  for (const s of [1, -1]) {
    g.col('#a8a59d').at(s * X, -5, 0).box(0.9, 10.9, 1.5); g.col('#a8a59d').at(s * (X + 2.2), -5, 0).box(0.7, 10.9, 1.2);
    for (const q of [1, -1]) { // two flights with a landing, one each way along the pavement
      const x = s * (X + 1.1); let py = y + 0.2; for (let i = 0; i < 26; i++) { const z = q * (w / 2 + 0.16 + i * 0.32 + (i > 12 ? 1.2 : 0)); g.col('#8d8b85').at(x, py - 0.16, z).box(1.9, 0.12, 0.36); py -= y / 26; }
      const e0 = w / 2, e1 = w / 2 + 13 * 0.32, e2 = e1 + 1.2, e3 = e2 + 13 * 0.32; g.col('#8d8b85').at(x, y / 2 - 0.05, q * (e1 + 0.6)).box(1.9, 0.18, 1.4); g.col('#a8a59d').at(x, -4, q * (e1 + 0.6)).box(0.5, y / 2 + 4, 0.5);
      for (const o of [-0.95, 0.95]) { g.col(paint, 0, 0.9).at(); for (const [a, b, u, v] of [[e0, e1, y, y / 2], [e1, e2, y / 2, y / 2], [e2, e3, y / 2, 0]]) { g.beam(x + o, u - 0.1, q * a, x + o, v - 0.1, q * b, 0.08, 0.34); g.col('#d9dcdd', -0.5).beam(x + o, u + 1.0, q * a, x + o, v + 1.0, q * b, 0.06); g.col(paint, 0, 0.9); for (let k = 0; k <= 4; k++) { const t = k / 4; g.beam(x + o, lerp(u, v, t), q * lerp(a, b, t), x + o, lerp(u, v, t) + 1, q * lerp(a, b, t), 0.04); } } }
    }
  }
});

// white two-storey arcade of a hillside tramway; ends at a lookout tower on the beach side
const arcade = () => G((g, r) => {
  const c = '#e9e4d6', w = 4.4, Z = w / 2, X0 = -150, X1 = 15.2, y1 = 10.6, y2 = 17.4;
  const wall = (m, R, base, spring, top, seg) => { const h = Math.min(top - spring - 0.7, R); let p = [m - R, spring]; for (let i = 1; i <= seg; i++) { const a = Math.PI * (1 - i / seg), q = [m + R * Math.cos(a), spring + h * Math.sin(a)]; g.at(); for (const s of [1, -1]) { const Q = [[p[0], p[1], s * Z], [q[0], q[1], s * Z], [q[0], top, s * Z], [p[0], top, s * Z]]; g.col(c, 0, 0.97); if (s > 0) g.quad(...Q); else g.quad(Q[1], Q[0], Q[3], Q[2]); const k = 0.4, o = (v) => [m + (v[0] - m) * (1 + k / R), spring + (v[1] - spring) * (1 + k / h), s * (Z + 0.08)]; const E = [[p[0], p[1], s * (Z + 0.08)], [q[0], q[1], s * (Z + 0.08)], o(q), o(p)]; g.col('#cbbf9f'); if (s > 0) g.quad(...E); else g.quad(E[1], E[0], E[3], E[2]); } g.col(c, 0, 0.7).quad([q[0], q[1], Z], [p[0], p[1], Z], [p[0], p[1], -Z], [q[0], q[1], -Z]); p = q; } };
  const pier = (x, W, b, t) => { g.col(c, 0, 0.95).at(x, b, 0).box(W, t - b, w); g.col('#d9d0ba').at(x, t - 0.28, 0).box(W + 0.24, 0.28, w + 0.3); };
  wall(0, 12.3, 0, 3.6, y1, 24); pier(13.75, 2.9, -5, y1); pier(-13.6, 2.6, -5, y1); let x = -14.9; while (x > X0) { const R = 3.6; wall(x - R, R, 0, 5.4, y1, 10); pier(x - 2 * R - 0.8, 1.6, -7, y1); x -= 2 * R + 1.6; }
  g.col('#d9d0ba').at((X0 + X1) / 2, y1, 0).box(X1 - X0, 0.35, w + 0.5); for (x = X1; x > X0 + 4; x -= 5.4) { wall(x - 2.7, 2.1, y1, y1 + 3.6, y2, 8); pier(x - 5.4, 1.2, y1 + 0.35, y2); } pier(X1 - 0.3, 0.6, y1, y2);
  g.col('#d9d0ba').at((X0 + X1) / 2, y2, 0).box(X1 - X0, 0.4, w + 0.7); g.col('#4c4a46', -0.4); for (const z of [-0.6, 0.6]) g.at((X0 + X1) / 2, y2 + 0.4, z).box(X1 - X0, 0.12, 0.08); g.col('#3e5a48'); for (const s of [1, -1]) { for (const h of [0.75, 1.25]) g.at((X0 + X1) / 2, y2 + h, s * (Z + 0.15)).box(X1 - X0, 0.06, 0.06); for (x = X1; x > -70; x -= 2.7) g.at(x, y2 + 0.4, s * (Z + 0.15)).box(0.07, 0.9, 0.07); }
  // open tram
  g.col('#e3b21f').at(-7, y2 + 1.0, 0).box(8.2, 0.9, 2.2); g.col('#2f4a6a').at(-7, y2 + 0.6, 0).box(7.6, 0.4, 1.9); g.col('#f3efe2').at(-7, y2 + 3.1, 0).box(9, 0.25, 2.5); g.col('#8a5a30'); for (let i = 0; i <= 6; i++) for (const s of [1, -1]) g.at(-10.9 + i * 1.3, y2 + 1.9, s * 1.02).box(0.09, 1.25, 0.09); for (let i = 0; i < 6; i++) g.at(-10.2 + i * 1.3, y2 + 1.7, 0).box(0.12, 0.7, 1.9); g.col('#ffe2b0', 9); for (let i = 0; i < 4; i++) g.at(-9.7 + i * 1.8, y2 + 3.02, 0).box(0.3, 0.08, 0.3);
  // tower
  g.col(c).at(17.2, -9, 0).box(5.4, 30, 6.2); g.col('#d9d0ba'); for (const y of [y1, y2]) g.at(17.2, y, 0).box(5.8, 0.4, 6.6); g.at(17.2, 21, 0).box(6.4, 0.5, 7.2); g.col(c); for (const x2 of [-2.4, 2.4]) for (const z of [-2.8, 2.8]) g.at(17.2 + x2, 21.5, z).box(0.5, 2.6, 0.5); g.col('#a4512e', -0.010).at(17.2, 24.1, 0, Math.PI / 4).cyl(5.4, 0.1, 2.2, 4);
  g.col('#ffc987', 15); for (const y of [3, 7, 12.5]) for (const s of [1, -1]) { g.at(17.2, y, s * 3.12).box(1.1, 1.9, 0.05); g.at(19.92, y, s * 1.3).box(0.05, 1.9, 1); } g.col('#ffd9a0', 9); for (const x2 of [-10, -5, 0, 5, 10]) for (const s of [1, -1]) g.at(x2, 3.6 + 6.3 * Math.sqrt(1 - (x2 / 12.3) ** 2) - 0.35, s * 1.5).box(0.4, 0.15, 0.3);
});

export const SPANS = {
  spanVia: () => overpass({}), spanHigh: () => overpass({ y: 14.2, w: 10.5, xs: [15.8, 47, 79, 111, 143], T: 1.7, traffic: 7, conc: '#b3afa6', l0: 100 }), spanExp: () => overpass({ y: 6.9, w: 15, col2: true, wall: '#5e8378', conc: '#8f9a97', edge: '#c9cfcc', skin: '#7f8a88', traffic: 11 }),
  spanRail: () => railway({}), spanMetro: () => railway({ steel: '#6d7f74', stone: '#cbbd9c', body: '#e6ece6', band: '#2f8f72', end: '#cdbd9c' }), spanStone: stone, spanFoot: () => foot('#c23f2c', '#b7b3aa'), spanWalk: () => foot('#dfe6ea', '#a9adb0'), spanArc: arcade,
};
// kind, turn against the square crossing, half width kept free of buildings
const LIST = {
  metro_ny: [[['spanRail', 0.10, 8]], [['spanVia', 0.17, 10.5], ['spanHigh', -0.19, 9]], [['spanWalk', 0, 12]], [['spanRail', -0.14, 8]], [['spanVia', -0.12, 10.5]], [['spanHigh', 0.16, 9]]],
  paris: [[['spanStone', 0, 10.5]], [['spanMetro', 0.12, 8]], [['spanWalk', 0, 12]], [['spanStone', 0.1, 10.5]], [['spanMetro', -0.1, 8]]],
  japan: [[['spanExp', -0.14, 11.5]], [['spanFoot', 0, 12]], [['spanExp', 0.16, 11.5], ['spanHigh', -0.17, 9]], [['spanRail', 0.08, 8]], [['spanHigh', -0.1, 9]]],
  coast_rio: [[['spanFoot', 0, 12]], [['spanArc', 0, 6]], [['spanWalk', 0, 12]]],
};
// blk counts blocks of 96 m from the start of the route; the crossing is in the middle of the block
// null where there is no room for one: outside the city, at a river, on a bridge, in the blend into the next stage
const free = (id, s) => { const z = zonesOf(id, s); return !(z.br > 0) && !(id === 'metro_ny' && z.riv > 0) && !(id === 'paris' && (z.seine > 0 || Math.abs((((s % 12096) + 12096) % 12096) - 2976) < 150)); };
export function spansAt(id, blk) {
  const l = LIST[id]; if (!l) return null; const n = Math.floor(blk / 11), at = 2 + Math.floor(hash(n, 77) * 8); if (blk - n * 11 !== at) return null;
  const s = blk * 96 + 48, q = route.at(s); if (q.stage.biome !== id || q.blend > 0 || isCity(id, s) < 0.95 || !free(id, s) || zonesOf(id, s - 48).br > 0 || zonesOf(id, s + 48).br > 0) return null;
  return l[(n % l.length + l.length) % l.length];
}
