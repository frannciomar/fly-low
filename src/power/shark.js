// The shark: the only mascot without wings and the only one with turbines. A racing machine in the shape of a great white, built like
// the Fjord it escorts: planes cut from ice, a fairing over a carbon hull, open flanks with the dampers in sight, ram-air gills,
// winglets with endplates, LED headlights and a tail light. Drawn from arte/fichas/v2/tubarao.jpg.
import * as THREE from 'three';
import { Kit, norm } from './kit.js';
import { SLOT as S } from './palette.js';

// Same bone ids as BONE in birds.js (repeated here so that the two files can import each other). Three of them have a job of their own:
// `neck` spins the right fan, `pelvicL` the left one, and `pelvicR` carries both pelvic fins, which only pitch together.
const B = { body: 0, fanR: 1, head: 2, jaw: 3, wingR: 4, spine1: 5, spine2: 6, wingL: 7, pelvic: 8, fanL: 9, tail: 10, caudal: 11 };
const PI = Math.PI, lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// straight segments through [x, ...values] rows
const poly = (rows) => (x) => { let i = 0; while (i < rows.length - 2 && x > rows[i + 1][0]) i++; const a = rows[i], b = rows[i + 1], t = clamp((x - a[0]) / (b[0] - a[0]), 0, 1); return a.slice(1).map((v, c) => lerp(v, b[c + 1], t)); };

// stations of the hull: z, half width, back, belly, height of the crease that runs along the flank, depth of the open bay behind it (1 = closed)
const HULL = poly([
  [-0.990, 0.006, 0.040, 0.030, 0.034, 1], [-0.900, 0.100, 0.105, -0.031, 0.012, 1], [-0.785, 0.171, 0.153, -0.099, 0.000, 1], [-0.660, 0.219, 0.201, -0.220, -0.020, 1],
  [-0.500, 0.255, 0.253, -0.274, -0.054, 1], [-0.300, 0.278, 0.290, -0.294, -0.086, 1], [-0.090, 0.276, 0.304, -0.294, -0.104, 1], [0.000, 0.260, 0.288, -0.279, -0.096, 1], [0.120, 0.241, 0.268, -0.260, -0.076, 0.7],
  [0.352, 0.173, 0.192, -0.186, -0.034, 0.66], [0.480, 0.135, 0.153, -0.133, -0.012, 0.66], [0.600, 0.104, 0.117, -0.090, 0.000, 0.72], [0.720, 0.074, 0.087, -0.054, 0.006, 1], [0.840, 0.045, 0.061, -0.027, 0.010, 1], [0.900, 0.030, 0.050, -0.016, 0.012, 1],
]);
const GUM = -0.073, MOUTH = [-0.800, -0.600]; // height of the upper lip; front and corner of the mouth
const JOINT = { head: -0.47, spine1: 0.16, spine2: 0.36, tail: 0.60, caudal: 0.84 };
const boneAt = (z) => (z < JOINT.head ? B.head : z < JOINT.spine1 ? B.body : z < JOINT.spine2 ? B.spine1 : z < JOINT.tail ? B.spine2 : z < JOINT.caudal ? B.tail : B.caudal);
// Cross-section: ten corners from the spine (0) to the keel (9). 1-2 stripe, 4 shoulder, 5 crease, 6 undercut of the fairing, 8 belly pan
const KEEL = 9, SX = [0, 0.15, 0.24, 0.55, 0.90, 1, 0.84, 0.54, 0.20, 0], section = (z) => {
  const [w, t, b, l, bay] = HULL(z), c = (t + b) / 2, h = (t - b) / 2 || 1e-4, m = clamp((l - c) / h, -0.6, 0.2);
  return { w, c, h, x: SX.map((v, i) => (i === 5 ? v * bay : v)), y: [1, 0.975, 0.95, 0.79, lerp(m, 0.79, 0.50), m, lerp(m, -1, 0.42), lerp(m, -1, 0.81), -0.985, -1] };
};
// a point of the skin at corner position a (0..9), q = side
function skin(z, a, q, k = 1) { const s = section(z), i = Math.min(8, Math.floor(a)), f = a - i; return [q * s.w * k * lerp(s.x[i], s.x[i + 1], f), s.c + s.h * k * lerp(s.y[i], s.y[i + 1], f), z]; }
function skinN(z, a, q) {
  const r = Math.round(a), edge = Math.abs(a - r) < 0.02, i = clamp(Math.floor(a), 0, 8), lo = edge ? Math.max(0, r - 0.35) : i + 0.1, hi = edge ? Math.min(9, r + 0.35) : i + 0.9;
  const n = norm(cross(sub(skin(z + 0.006, a, 1), skin(z - 0.006, a, 1)), sub(skin(z, hi, 1), skin(z, lo, 1)))), s = section(z), d = sub(skin(z, hi, 1), skin(z, lo, 1)), k = dot(n, [-d[1], d[0], 0]) < 0 ? -1 : 1;
  return [n[0] * k * q, n[1] * k, n[2] * k];
}
const angleOf = (z, y) => { const s = section(z), v = clamp((y - s.c) / s.h, -1, 1); let i = 0; while (i < 8 && v < s.y[i + 1]) i++; return i + clamp((v - s.y[i]) / ((s.y[i + 1] - s.y[i]) || -1), 0, 1); }; // the `a` at a height

class Shell extends Kit {
  // panes through a grid of points: soft inside a panel, hard on every crease. out(p, i, j) points away from the solid. Slot per cell, bone per row
  grid(G, slot, bone, { wrap = false, out, flex } = {}) {
    const n = G.length, m = G[0].length, w = wrap ? m : m - 1, at = typeof slot === 'function' ? slot : () => slot, bo = typeof bone === 'function' ? bone : () => bone, fl = flex || (() => 0);
    const F = []; for (let i = 0; i < n - 1; i++) { F.push([]); for (let j = 0; j < w; j++) { const k = (j + 1) % m, c = cross(sub(G[i + 1][k], G[i][j]), sub(G[i + 1][j], G[i][k])); if (Math.hypot(...c) < 1e-9) { F[i].push(null); continue; } const N = norm(c); F[i].push(dot(N, out(G[i][j], i, j)) < 0 ? [-N[0], -N[1], -N[2]] : N); } }
    const soft = (N, i, j) => { let s = [0, 0, 0]; for (const a of [i - 1, i]) for (const b of [j - 1, j]) { const f = F[a]?.[wrap ? (b + w) % w : b]; if (f && dot(f, N) > 0.90) s = add(s, f); } return norm(s); };
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < w; j++) {
      const N = F[i][j], s = at(i, j); if (!N || s === null) continue;
      const v = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]].map(([a, b]) => ({ p: G[a][b % m], n: soft(N, a, b), b: bo(a), f: fl(a) }));
      this.pane(v[0], v[1], v[2], N, s); this.pane(v[0], v[2], v[3], N, s);
    }
  }
  pane(a, b, c, N, slot) {
    const x = cross(sub(b.p, a.p), sub(c.p, a.p)); if (Math.hypot(...x) < 1e-9) return;
    for (const o of dot(x, N) < 0 ? [a, c, b] : [a, b, c]) { this.pos.push(...o.p); this.nor.push(...o.n); this.rig.push(slot, o.b, o.f); }
  }
  // paint or an inlay laid on the hull: corners [z, a] front edge A-C, rear edge E-D
  decal(q, [A, C, D, E_], slot, na = 1, nz = 1, lift = 0.003) {
    const at = (i, j) => { const u = i / nz, v = j / na; return [lerp(lerp(A[0], C[0], v), lerp(E_[0], D[0], v), u), lerp(lerp(A[1], C[1], v), lerp(E_[1], D[1], v), u)]; };
    const G = [], Z = []; for (let i = 0; i <= nz; i++) { G.push(Array.from({ length: na + 1 }, (_, j) => { const [z, a] = at(i, j); return add(skin(z, a, q), skinN(z, a, q), lift); })); Z.push(at(i, na / 2)[0]); }
    this.grid(G, slot, (i) => boneAt(Z[i]), { out: (_, i, j) => skinN(...at(i + 0.5, j + 0.5), q) });
  }
  seam(path, q, w = 0.0032, slot = S.dark, lift = 0.0032) { // a panel gap along [z, a] points
    for (let i = 1; i < path.length; i++) {
      const [z0, a0] = path[i - 1], [z1, a1] = path[i], n = Math.max(1, Math.ceil(Math.max(Math.abs(z1 - z0) / 0.12, Math.abs(a1 - a0) / 1.01))), G = [], Z = [], M = [];
      const d = norm(sub(skin(z1, a1, q), skin(z0, a0, q)));
      for (let s = 0; s <= n; s++) { const z = lerp(z0, z1, s / n), a = lerp(a0, a1, s / n), N = skinN(z, a, q), t = norm(cross(N, d)), c = add(skin(z, a, q), N, lift); G.push([add(c, t, -w), add(c, t, w)]); Z.push(z); M.push(N); }
      this.grid(G, slot, (k) => boneAt(Z[k]), { out: (_, k) => M[k] });
    }
  }
  // a fairing panel floating over the hull: rows of [z, a from, a to, lift], closed by a carbon edge
  fairing(q, rows, na, slot, bone) {
    const top = rows.map(([z, a0, a1, h]) => Array.from({ length: na + 1 }, (_, j) => { const a = lerp(a0, a1, j / na); return add(skin(z, a, q), skinN(z, a, q), h); }));
    const low = rows.map(([z, a0, a1]) => Array.from({ length: na + 1 }, (_, j) => skin(z, lerp(a0, a1, j / na), q, 0.97))), n = rows.length - 1;
    this.grid(top, slot, bone, { out: (_, i, j) => skinN(rows[i][0], lerp(rows[i][1], rows[i][2], (j + 0.5) / na), q) });
    for (const j of [0, na]) this.grid(top.map((r, i) => [r[j], low[i][j]]), S.dark, bone, { out: () => [0, j ? -1 : 1, 0] });
    for (const i of [0, n]) this.grid([top[i], low[i]], S.dark, bone, { out: () => [0, 0, i ? 1 : -1] });
  }
  // winglet: straight edges, wedge profile, hard ridges. lead / trail: points from root to tip
  fin(lead, trail, up, th, slot, bone, { flex = 0, U = [0, 0.10, 0.46, 0.50, 0.90, 1], H = [0, 0.62, 1, 0.95, 0.24, 0.06] } = {}) {
    up = norm(up); const n = lead.length - 1, fl = flex ? (i) => flex * (i / n) ** 2 : null, tip = [];
    for (const f of [1, -1]) {
      const G = lead.map((a, i) => { const b = trail[i], c = Math.min(0.24, Math.hypot(...sub(b, a))); return U.map((u, j) => add(add(a, sub(b, a), u), up, f * H[j] * th * c * 0.5)); });
      this.grid(G, (i, j) => slot(i, j, f), bone, { out: () => [up[0] * f, up[1] * f, up[2] * f], flex: fl }); tip.push(G[n], G.map((r) => r[r.length - 1]));
    }
    this.grid([tip[0], tip[2]], S.dark, bone, { out: () => norm(sub(lead[n], lead[0])), flex: fl && (() => flex) });
    this.grid(tip[1].map((p, i) => [p, tip[3][i]]), slot(-1, -1, 0) ?? S.dark, bone, { out: () => sub(trail[0], lead[0]), flex: fl });
  }
  // body of revolution about an axis parallel to z: profile [z, r], one slot per segment
  lathe(x, y, prof, slots, bone, sides, inner = false) {
    for (let i = 0; i < prof.length - 1; i++) {
      const [z0, r0] = prof[i], [z1, r1] = prof[i + 1], ring = (z, r) => Array.from({ length: sides }, (_, j) => { const a = ((j + 0.5) / sides) * PI * 2; return [x + Math.cos(a) * r, y + Math.sin(a) * r, z]; });
      const k = inner ? -1 : 1, sl = (r1 - r0) / ((z1 - z0) || 1e-4);
      this.grid([ring(z0, r0), ring(z1, r1)], slots[i], bone, { wrap: true, out: (p) => { const d = norm([p[0] - x, p[1] - y, 0]); return norm([d[0] * k, d[1] * k, -sl * k]); } });
    }
  }
  tooth(p, r, h, bone, lean = 0) { // three-sided blade, h < 0 hangs from the gum
    const q = [0, 1, 2].map((i) => [p[0] + Math.cos(i * 2.094 + 0.5) * r, p[1], p[2] + Math.sin(i * 2.094 + 0.5) * r]), t = [p[0] * 0.97, p[1] + h, p[2] + lean];
    for (let i = 0; i < 3; i++) { const a = q[i], b = q[(i + 1) % 3], n = norm([(a[0] + b[0]) / 2 - p[0], 0, (a[2] + b[2]) / 2 - p[2]]); this.tri(a, b, t, n, n, n, S.beak, bone); }
  }
  strut(a, b, r, slot, ba, bb = ba) { // a rod whose ends ride on two bones: the dampers of the spine
    const d = norm(sub(b, a)), s = norm(cross(d, [0, 1, 0])), u = cross(s, d), ring = (p) => [0, 1, 2, 3, 4].map((i) => add(add(p, s, Math.cos(i * 1.2566) * r), u, Math.sin(i * 1.2566) * r));
    this.grid([ring(a), ring(b)], slot, (i) => (i ? bb : ba), { wrap: true, out: (p, i) => sub(p, i ? b : a) });
  }
}

export function buildShark() {
  const k = new Shell();
  // ---- hull -------------------------------------------------------------------------------------------------------------
  const ring = (z, s = 1) => {
    const half = (q) => SX.map((_, a) => { const p = skin(z, a, q, s); if (z > MOUTH[0] && z < MOUTH[1] + 0.001 && p[1] < GUM) p[1] = GUM; return p; });
    return [...half(1), ...half(-1).slice(1, -1).reverse()];
  };
  const axis = (p) => { const s = section(p[2]); return [p[0], p[1] - s.c, 0]; }, col = (j) => (j < KEEL ? j : 2 * KEEL - 1 - j); // column of the section, both sides
  // fjord blue above the crease with a copper line on each side of the spine, ice below, a carbon keel
  const PAINT = [S.main, S.second, S.main, S.main, S.main, S.face, S.face, S.face, S.dark];
  const plate = (rows, bones, cut) => k.grid(rows.map(([z, s]) => ring(z, s)), (i, j) => (cut && cut(i, col(j))) ?? PAINT[col(j)], bones, { wrap: true, out: (p, i, j) => { const n = skinN(Math.max(-0.95, rows[i][0]), col(j) + 0.5, j < KEEL ? 1 : -1); return n; } });
  const Z1 = [-0.990, -0.900, -0.801, -0.799, -0.785, -0.660, -0.600, -0.598, -0.500, -0.440, -0.300, -0.090, 0.000, 0.120, 0.200, 0.352].map((z) => [z, 1]); Z1.push([0.374, 1.02]);
  const bay = (z, c) => z > -0.001 && z < 0.70 && (c === 4 || c === 5); // the flank is open here: carbon, with the machinery on it
  plate(Z1, (i) => (i > 13 ? B.spine1 : boneAt(Z1[i][0])), (i, c) => { const z = Z1[i][0]; return bay(z, c) || (i === 6 && c >= 5) ? S.dark : c === 1 && z < -0.45 ? S.main : c === 8 && z < -0.45 ? S.face : undefined; });
  const later = [[0.36, B.spine1, B.spine2, [0.374, 0.420, 0.480, 0.600, 0.614]], [0.60, B.spine2, B.tail, [0.614, 0.650, 0.720, 0.840, 0.852]], [0.84, B.tail, B.caudal, [0.852, 0.880, 0.900]]];
  for (const [z, from, to, zs] of later) { // carbon gaiter tucked under the lip, then the next shell slides out of it
    k.grid([ring(z + 0.014, 1.02), ring(z - 0.004, 0.86), ring(z + 0.022, 0.86), ring(z + 0.034, 0.93)], S.dark, (i) => (i < 2 ? from : to), { wrap: true, out: axis });
    plate(zs.map((q, i) => [q + (i ? 0 : 0.020), i === 0 ? 0.94 : i === zs.length - 1 && z < 0.8 ? 1.04 : 1]), () => to, (i, c) => (bay(zs[i], c) ? S.dark : undefined));
  }
  for (const [z, w, b] of [[0.325, 0.040, B.spine1], [0.572, 0.026, B.spine2]]) { // hinge housings over the joints, with a light looking back
    const y = HULL(z)[1]; k.grid([[z - 0.060, 0.30, 0], [z, 1, 0.022], [z + 0.040, 0.86, 0.020], [z + 0.042, 0.80, 0.009]].map(([c, s, h]) => [[-w * s * 1.25, y - 0.020, c], [-w * s, y + h, c], [w * s, y + h, c], [w * s * 1.25, y - 0.020, c]]), (i, j) => (i === 2 && j === 1 ? S.glow : S.dark), b, { out: (p, i, j) => (i === 2 ? [0, 0.2, 1] : [j - 1, j === 1 ? 1 : 0.4, 0]) });
  }
  // ---- fairing, both sides ----------------------------------------------------------------------------------------------
  for (const q of [1, -1]) {
    // side fairing: floats over the carbon hull in front of the open flank, cut like a blade
    k.fairing(q, [[-0.215, 4.15, 5.0, 0.008], [-0.120, 3.95, 5.35, 0.022], [0.000, 3.95, 5.60, 0.026], [0.085, 4.05, 4.95, 0.022]], 2, (i, j) => (i === 2 && j === 1 ? S.second : S.main), B.body);
    // jagged ice plates that climb into the bay, and a blade of blue that comes down from above
    k.decal(q, [[0.105, 5.98], [0.215, 5.42], [0.300, 5.42], [0.340, 5.98]], S.face, 1, 1, 0.010); k.decal(q, [[0.405, 5.98], [0.440, 5.25], [0.560, 5.10], [0.590, 5.98]], S.face, 1, 1, 0.010);
    k.decal(q, [[0.150, 4.02], [0.225, 4.42], [0.330, 4.42], [0.340, 4.02]], S.main, 1, 1, 0.010); k.decal(q, [[0.405, 4.02], [0.420, 4.36], [0.520, 4.48], [0.590, 4.02]], S.main, 1, 1, 0.010);
    // machinery: copper dampers, ribs, a hub with a lit ring where the tail begins to bend
    const G = (z, a, up) => add(skin(z, a, q), [q, 0, 0], up), damper = (a, b, r, f, t) => { k.strut(a, add(a, sub(b, a), 0.58), r, S.second, f); k.strut(a, b, r * 0.58, S.metal, f, t); const e = add(a, sub(b, a), 0.10); k.strut(add(a, sub(b, a), 0.04), e, r * 1.25, S.metal, f); };
    damper(G(0.035, 5.35, 0.012), G(0.205, 4.72, 0.014), 0.0165, B.body, B.spine1); damper(G(0.225, 4.80, 0.012), G(0.405, 5.10, 0.010), 0.0145, B.spine1, B.spine2); damper(G(0.450, 4.75, 0.008), G(0.640, 5.00, 0.006), 0.0100, B.spine2, B.tail);
    k.joint(G(0.318, 5.0, 0.010), [q, 0, 0], 0.030, B.spine1); k.joint(G(0.560, 5.0, 0.006), [q, 0, 0], 0.018, B.spine2);
    for (const z of [0.105, 0.135, 0.250, 0.275, 0.440, 0.465, 0.490]) k.seam([[z, 4.15], [z + 0.012, 5], [z, 5.9]], q, 0.0035, S.metal, 0.004);
    // paint on the shoulder and under the crease, where the rider looks
    k.decal(q, [[-0.300, 3.03], [-0.400, 3.97], [-0.372, 3.97], [-0.262, 3.03]], S.second); k.decal(q, [[-0.245, 3.03], [-0.345, 3.97], [-0.335, 3.97], [-0.230, 3.03]], S.tip);
    k.decal(q, [[-0.300, 6.03], [-0.215, 6.97], [-0.130, 6.97], [-0.215, 6.03]], S.main); k.decal(q, [[-0.185, 6.03], [-0.100, 6.97], [-0.075, 6.97], [-0.160, 6.03]], S.second);
    k.decal(q, [[0.150, 6.03], [0.230, 6.97], [0.300, 6.97], [0.230, 6.03]], S.main); k.decal(q, [[0.430, 6.03], [0.490, 6.97], [0.550, 6.97], [0.500, 6.03]], S.main); k.decal(q, [[0.655, 5.03], [0.715, 6.97], [0.750, 6.97], [0.700, 5.03]], S.second, 2);
    k.decal(q, [[0.215, 0], [0.205, 0.97], [0.275, 0.97], [0.262, 0]], S.dark); // vent behind the dorsal fin
    k.decal(q, [[-0.250, 8.35], [-0.300, 8.92], [0.040, 8.92], [-0.010, 8.35]], S.glow, 1, 4, 0.004); // running light on the keel
    // armour: a stepped mantle over the shoulders, a brow ridge that runs back from the lights, a strake of light low on the flank
    k.fairing(q, [[-0.600, 0.03, 1.90, 0.004], [-0.480, 0.03, 2.70, 0.020], [-0.400, 0.03, 2.30, 0.030]], 2, (i) => (i ? S.second : S.main), B.body);
    k.fairing(q, [[-0.420, 0.03, 1.80, 0.006], [-0.300, 0.03, 2.75, 0.024], [-0.215, 0.03, 2.20, 0.034]], 2, () => S.main, B.body);
    k.fairing(q, [[-0.250, 6.15, 7.60, 0.006], [-0.130, 6.05, 7.90, 0.024], [0.020, 6.20, 7.40, 0.030]], 2, (i) => (i ? S.main : S.second), B.body);
    k.decal(q, [[0.030, 6.25], [0.010, 6.60], [0.140, 6.60], [0.155, 6.25]], S.glow, 1, 2, 0.006); k.decal(q, [[0.400, 6.10], [0.400, 6.50], [0.590, 6.50], [0.590, 6.10]], S.glow, 1, 2, 0.006);
    // ram-air gills: raised louvres, open towards the tail, with the light of the machine inside
    for (let i = 0; i < 4; i++) {
      const z = -0.470 + i * 0.058, as = [3.30 + i * 0.10, 4, 5, 6, 6.55 - i * 0.12], n = 4, front = [], up = [], dn = [], back = [];
      for (let j = 0; j <= n; j++) { const v = j / n, a = as[j], y = z + Math.abs(v - 0.45) * 0.085, N = skinN(y, a, q), h = 0.004 + 0.026 * Math.sin(PI * (0.10 + 0.80 * v)); front.push(add(skin(y - 0.014, a, q), N, 0.003)); up.push(add(skin(y + 0.022, a, q), N, h)); dn.push(add(skin(y + 0.024, a, q), N, 0.004)); back.push(add(skin(y + 0.040, a, q), N, 0.004)); }
      const O = skinN(z, 4.6, q), lit = (j) => (j === 1 && i % 2 === 0 ? S.glow : S.dark);
      k.grid([front, up], (_, j) => (j < 2 ? S.main : S.face), B.body, { out: () => O }); k.grid([up, dn], S.dark, B.body, { out: () => [q * 0.2, 0, 1] }); k.grid([dn, dn.map((p, j) => add(p, sub(back[j], p), 0.60)), back], (r, j) => (r ? S.dark : lit(j)), B.body, { out: () => O });
    }
    // panel gaps
    const line = (path) => k.seam(path, q);
    line([[-0.785, 0], [-0.785, 2], [-0.700, 3.1]]); line([[-0.700, 3.1], [-0.540, 3], [-0.500, 0]]); line([[-0.540, 3], [-0.505, 4.4]]); line([[-0.560, 5.3], [-0.500, 6], [-0.480, 8]]); line([[0.150, 0], [0.150, 3], [0.180, 4]]); line([[0.120, 6], [0.080, 7], [0.080, 8]]); line([[0.480, 0], [0.500, 3], [0.480, 4]]);
    // headlights: a carbon housing, the main LED blade and a position light under it, below a hard brow
    const P = (z, y, up) => { const a = angleOf(z, y); return add(skin(z, a, q), skinN(z, clamp(a, 3.2, 4.8), q), up); }, bar = (pts, slot, up) => k.grid(pts.map(([z, y0, y1]) => [P(z, y0, up), P(z, y1, up)]), slot, B.head, { out: () => [q, 0.3, -0.4] });
    bar([[-0.885, 0.040, 0.034], [-0.820, 0.062, 0.018], [-0.740, 0.086, 0.028], [-0.620, 0.108, 0.078]], S.dark, 0.004);
    bar([[-0.870, 0.040, 0.037], [-0.795, 0.056, 0.042], [-0.680, 0.084, 0.073]], S.eye, 0.0085); bar([[-0.800, 0.029, 0.025], [-0.730, 0.045, 0.040], [-0.645, 0.085, 0.080]], S.glow, 0.0075);
    k.grid([[-0.890, 0.040, 0.004], [-0.810, 0.064, 0.020], [-0.720, 0.088, 0.024], [-0.600, 0.114, 0.006]].map(([z, y, h]) => [P(z, y + 0.040, 0.001), P(z, y, h), P(z, y - 0.004, h * 0.4)]), (i, j) => (j ? S.dark : S.main), B.head, { out: () => [q, 0.7, -0.2] });
    k.grid([[-0.930, 0.030, 0.024], [-0.888, 0.034, 0.016], [-0.866, 0.028, 0.018]].map(([z, a, b]) => [P(z, a, 0.004), P(z, b, 0.004)]), S.dark, B.head, { out: () => [q, 0, -0.4] }); // nostril: a small duct
  }
  // ---- mouth ------------------------------------------------------------------------------------------------------------
  const plan = (z) => 0.170 * Math.sqrt(clamp(1 - ((MOUTH[1] - z) / 0.190) ** 2, 0, 1)); // half width of the bite
  const lip = (z) => (z < MOUTH[1] ? lerp(-0.106, -0.092, (z + 0.79) / 0.19) : lerp(-0.092, -0.120, (z - MOUTH[1]) / 0.13)), ACROSS = 8, zs = [-0.790, -0.775, -0.735, -0.670, -0.600, -0.480];
  const row = (f) => zs.map((z) => Array.from({ length: ACROSS + 1 }, (_, i) => f(z, (i / ACROSS) * 2 - 1)));
  k.grid(row((z, t) => [t * plan(Math.min(z, MOUTH[1])) * 0.99, GUM - 0.003, z]).slice(0, 5), S.dark, B.head, { out: () => [0, -1, 0] }); // roof
  const deep = poly([[-0.79, -0.112], [-0.775, -0.140], [-0.735, -0.170], [-0.67, -0.200], [-0.60, -0.222], [-0.46, -0.250]]);
  const jaw = (z, t) => { const e = Math.round(Math.abs(t) * 4), s = Math.sign(t) || 1; return z >= MOUTH[1] ? skin(z, lerp(KEEL, angleOf(z, lip(z)), e / 4), s, 1.022) : [s * plan(z) * [0, 0.42, 0.76, 0.98, 1][e], lerp(lip(z), deep(z)[0], [1, 0.97, 0.72, 0.30, 0][e]), z]; };
  k.grid(row(jaw), (i, j) => (i > 0 && Math.abs(j + 0.5 - ACROSS / 2) < 1 ? S.dark : S.face), B.jaw, { out: (p) => [p[0], p[1] + 0.09, p[2] < -0.77 ? -0.08 : 0] }); // carbon splitter under the chin
  k.grid(row((z, t) => [t * plan(Math.min(z, MOUTH[1])) * 0.96, lip(z) - 0.006 - 0.022 * (1 - t * t) * clamp((z + 0.785) / 0.07, 0, 1), z]), S.dark, B.jaw, { out: () => [0, 1, 0] });
  const arc = (t, r) => { const a = t * 1.42; return [Math.sin(a) * 0.170 * r, MOUTH[1] - Math.cos(a) * 0.190 * r]; };
  for (let i = 0; i < 15; i++) { const t = i / 7 - 1, [x, z] = arc(t, 0.95); k.tooth([x, GUM - 0.001, z], 0.0125, -(0.036 - 0.014 * Math.abs(t)), B.head, 0.006); }
  for (let i = 0; i < 14; i++) { const t = (i + 0.5) / 7 - 1, [x, z] = arc(t, 0.88); k.tooth([x, lip(z) - 0.006, z], 0.011, 0.030 - 0.010 * Math.abs(t), B.jaw, 0.004); }
  k.rod([0, -0.082, -0.60], [0, -0.082, -0.735], 0.022, 0.015, S.second, B.head, 6); k.disc([0, -0.082, -0.7355], [0, 0, -1], 0.012, S.glow, B.head, 6); // water nozzle
  // ---- winglets ---------------------------------------------------------------------------------------------------------
  // chord: 0 leading edge (copper near the root, carbon outside), 1 front plane, 2 panel gap, 3 rear plane with an ice inlay, 4 trailing edge
  const wing = (i, j) => (i < 0 ? S.dark : j === 0 ? (i < 2 ? S.second : S.dark) : j === 2 ? S.dark : j === 3 && i === 1 ? S.face : S.main);
  for (const q of [1, -1]) {
    const m = (a) => a.map(([x, y, z]) => [x * q, y, z]), w = q > 0 ? B.wingR : B.wingL;
    k.fin(m([[0.195, -0.130, -0.385], [0.400, -0.170, -0.285], [0.550, -0.222, -0.155], [0.690, -0.290, 0.030]]), m([[0.195, -0.140, 0.045], [0.400, -0.186, 0.040], [0.550, -0.236, 0.075], [0.690, -0.298, 0.150]]), [0.32 * q, 1, 0], 0.22, wing, w, { flex: 0.9 });
    k.fin(m([[0.692, -0.322, 0.090], [0.690, -0.294, 0.045], [0.681, -0.262, 0.115]]), m([[0.692, -0.328, 0.150], [0.690, -0.296, 0.168], [0.681, -0.258, 0.180]]), [1, 0, 0], 0.09, (i, j) => (j === 0 || i < 0 ? S.dark : S.main), w); // endplate
    k.grid([[0.176, 0.90], [0.206, 1.04], [0.246, 0.80]].map(([x, s]) => [[-0.172, 0], [-0.110, 0.034], [0.100, 0.030], [0.172, 0], [0.100, -0.030], [-0.110, -0.034]].map(([z, y]) => [q * x, -0.132 - (x - 0.195) * 0.2 + y * s, -0.170 + z * s])), (i) => (i ? S.second : S.dark), w, { wrap: true, out: (p) => [q * 0.3, p[1] + 0.135, (p[2] + 0.170) * 0.15] }); // machined root
    k.fin(m([[0.080, -0.100, 0.390], [0.165, -0.215, 0.505]]), m([[0.072, -0.092, 0.510], [0.165, -0.218, 0.560]]), [q, 0.55, 0], 0.12, (i, j) => (j === 1 || j === 3 ? S.face : S.dark), B.pelvic);
    k.fin(m([[0.060, 0.012, 0.655], [0.150, -0.004, 0.752]]), m([[0.046, 0.014, 0.790], [0.150, -0.004, 0.808]]), [0, 1, 0], 0.11, (i, j) => (j === 3 ? S.main : j === 1 ? S.second : S.dark), B.tail); // stabilisers on the stem
  }
  const sx = [1, 0, 0], at = (l) => l.map(([z, y]) => [0, y, z]);
  k.fin(at([[-0.190, 0.255], [-0.075, 0.385], [0.030, 0.475], [0.140, 0.545]]), at([[0.150, 0.225], [0.110, 0.370], [0.128, 0.462], [0.186, 0.540]]), sx, 0.26, (i, j) => (wing(i, j) === S.face ? S.main : wing(i, j)), B.body);
  k.fin(at([[0.440, 0.146], [0.560, 0.218]]), at([[0.560, 0.114], [0.592, 0.214]]), sx, 0.14, (i, j) => (j === 1 || j === 3 ? S.main : S.dark), B.spine2);
  k.fin(at([[0.640, -0.066], [0.730, -0.146]]), at([[0.735, -0.044], [0.758, -0.142]]), sx, 0.13, (i, j) => (j === 1 || j === 3 ? S.face : S.dark), B.tail);
  // tail fin: a blade with copper on its front plane and a tail light along both trailing edges
  const edge = { U: [0, 0.10, 0.46, 0.50, 0.84, 1], H: [0, 0.62, 1, 0.95, 0.40, 0.10] }, rear = (i, j) => (i < 0 ? S.dark : j === 4 && i > 0 ? S.glow : j === 0 || j === 2 ? S.dark : j === 1 && i === 1 ? S.second : S.main);
  k.fin(at([[0.822, 0.018], [0.900, 0.128], [1.050, 0.285], [1.225, 0.440]]), at([[1.000, 0.016], [1.034, 0.128], [1.130, 0.270], [1.262, 0.425]]), sx, 0.34, rear, B.caudal, edge);
  k.fin(at([[0.822, 0.018], [0.872, -0.090], [0.975, -0.205], [1.090, -0.300]]), at([[1.000, 0.016], [1.012, -0.080], [1.062, -0.188], [1.130, -0.286]]), sx, 0.34, rear, B.caudal, edge);
  // ---- turbines: set into the shoulders, copper at both ends ------------------------------------------------------------
  const X = 0.345, Y = 0.112;
  for (const q of [1, -1]) {
    const x = q * X, f = q > 0 ? B.fanR : B.fanL, big = 1.14, at = k.pos.length;
    k.lathe(x, Y, [[-0.158, 0.076], [-0.178, 0.088], [-0.160, 0.102], [-0.118, 0.106], [-0.112, 0.100], [-0.104, 0.104], [0.000, 0.108], [0.006, 0.103], [0.016, 0.103], [0.022, 0.108], [0.092, 0.099], [0.098, 0.088], [0.150, 0.084], [0.206, 0.068]], [S.second, S.second, S.second, S.dark, S.dark, S.face, S.dark, S.main, S.dark, S.face, S.dark, S.second, S.second], B.body, 12);
    k.lathe(x, Y, [[-0.158, 0.076], [-0.144, 0.075], [0.000, 0.070], [0.190, 0.062], [0.206, 0.068]], [S.glow, S.dark, S.dark, S.glow], B.body, 12, true);
    k.lathe(x, Y, [[-0.100, 0.002], [-0.100, 0.056], [-0.099, 0.073]], [S.dark, S.glow], B.body, 12); k.lathe(x, Y, [[0.150, 0.064], [0.151, 0.048], [0.151, 0.002]], [S.glow, S.dark], B.body, 12); // a ring of fire behind each fan
    for (const [z, r, d, t] of [[-0.130, 0.071, -1, 0.022], [0.176, 0.060, 1, 0.014]]) {
      for (let i = 0; i < 12; i++) { // twisted blades; one in three is dark, so that the spin can be read
        const a = (i / 12) * 2 * PI, p = (rr, o, dz) => [x + Math.cos(a + o) * rr, Y + Math.sin(a + o) * rr, z + dz], n = norm([Math.sin(a) * 0.4, -Math.cos(a) * 0.4, d]);
        k.quad(p(0.018, -0.20, -t * 0.5), p(r, -0.15, -t), p(r, 0.16, t * 0.6), p(0.018, 0.26, t * 0.5), n, i % 3 ? S.metal : S.dark, f);
      }
      k.rod([x, Y, z - d * 0.012], [x, Y, z + d * 0.030], 0.022, 0.004, S.second, f, 6); k.quad([x + 0.004, Y + 0.017, z + d * 0.0055], [x + 0.014, Y + 0.012, z + d * 0.0055], [x + 0.005, Y + 0.003, z + d * 0.032], [x, Y + 0.004, z + d * 0.032], norm([0.4, 0.7, d]), S.glow, f);
    }
    k.fin([[q * (X + 0.102), Y, -0.070], [q * (X + 0.185), Y + 0.030, 0.030]], [[q * (X + 0.098), Y, 0.075], [q * (X + 0.185), Y + 0.030, 0.110]], [0, 1, 0], 0.12, (i, j) => (j === 3 ? S.main : S.dark), B.body); // small wing outside the nacelle
    for (let i = at; i < k.pos.length; i += 3) { k.pos[i] = x + (k.pos[i] - x) * big; k.pos[i + 1] = Y + (k.pos[i + 1] - Y) * big; k.pos[i + 2] *= 1.10; }
  }
  return {
    swim: true, geometry: k.geometry(), kit: undefined, beak: [0, -0.078, -0.74], // the jet is born in the mouth, on the head bone, as before
    pivots: { neck: [X, Y, 0], head: [0, 0, JOINT.head], jaw: [0, -0.100, -0.545], S: [0.195, -0.130, -0.185], pelvic: [0, -0.092, 0.440], fan: [X, Y, 0],
      spine1: [0, 0.008, JOINT.spine1], spine2: [0, 0.008, JOINT.spine2], tail: [0, 0.014, JOINT.tail], caudal: [0, 0.018, JOINT.caudal] },
    pose: { rate: 1.05, amp: 1.0, dihedral: 0.0, sweep: 0.0, attackSweep: 0.30, scale: 0.98 },
  };
}

const E = new THREE.Euler();
// Pose of the shark for this frame. Writes the matrices of all 12 bones and u.uFlex; allocates nothing.
//   o     pose written by power.js: phase, amp, sweep, incidence, cut, cutSide, headP, headY, jaw, tailP, tailY
//   P     pivots returned by buildShark()
//   bones the rig's array of 12 THREE.Matrix4 (bones[0] = body)
//   bone  the rig's bone(id, parentId, pivot, side, x, y, z): rotation YXZ about the pivot, whose x is multiplied by side
//   u     the rig's uniforms (only uFlex is touched)
export function swimShark(o, P, bones, bone, u) {
  const f = o.phase, A = 0.38 + 0.62 * o.amp, w = (lag, a) => Math.sin(f - lag) * a * A, turn = o.tailY;
  // the body answers the stroke of the tail: a little yaw and drift against it, a slow lean into it
  bones[0].makeRotationFromEuler(E.set(Math.sin(f * 0.5) * 0.018, w(-0.6, 0.055), w(-0.2, 0.060) + Math.sin(f * 0.25) * 0.045 - turn * 0.35, 'YXZ')); bones[0].setPosition(w(0.5, 0.014), Math.sin(f * 0.5 - 0.8) * 0.010, 0);
  bone(B.head, B.body, P.head, 1, o.headP * 0.45, o.headY * 0.40 + w(-1.1, 0.075), 0); bone(B.jaw, B.head, P.jaw, 1, -0.04 - 0.50 * o.jaw + Math.sin(f * 0.5) * 0.012, 0, 0);
  // the wave leaves the shoulders small and arrives at the fin large and late
  bone(B.spine1, B.body, P.spine1, 1, o.tailP * 0.15, w(0.35, 0.13) + turn * 0.30, 0);
  bone(B.spine2, B.spine1, P.spine2, 1, o.tailP * 0.20, w(0.95, 0.25) + turn * 0.40, w(1.2, 0.03));
  bone(B.tail, B.spine2, P.tail, 1, 0, w(1.65, 0.36) + turn * 0.40, w(1.9, 0.05));
  bone(B.caudal, B.tail, P.caudal, 1, 0, w(2.55, 0.50), w(2.2, 0.07)); // the fin trails its own stem: that is what pushes
  bone(B.pelvic, B.spine2, P.pelvic, 1, 0.07 * Math.sin(f * 0.5 - 0.8) + 0.05 * o.incidence, 0, 0);
  for (const q of [1, -1]) { // pectorals: slow trim, opposite incidence to hold the bank, folded back in the attack
    const k = o.cut * (q === o.cutSide ? 1 : 0.3);
    bone(q > 0 ? B.wingR : B.wingL, B.body, P.S, q, 0.07 * Math.sin(f * 0.5) + o.incidence * 0.45 + q * (w(0.2, 0.07) + turn * 0.5), q * -(o.sweep + k * 0.4) * 0.9, q * (0.09 * Math.sin(f * 0.5 + 0.6) - 0.02));
    bone(q > 0 ? B.fanR : B.fanL, B.body, P.fan, q, 0, 0, q * f * 2); // whole turns per stroke: the phase can wrap without a jump, and the attack revs them
  }
  u.uFlex.value = Math.cos(f * 0.5 + 0.6) * -0.045;
}
