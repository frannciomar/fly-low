// The six mascots: five birds on one skeleton, and a shark (shark.js). The birds are drawn from arte/fichas/v2: superbikes with wings,
// faceted fairings, carbon and exposed suspension. They fly on their wings alone: the grilles are cooling fins, no engine anywhere.
import { mix } from './kit.js';
import { Plumage } from './plumage.js';
import { SLOT as S } from './palette.js';
import { buildShark } from './shark.js';

export const BONE = { body: 0, neck: 1, head: 2, jaw: 3, wingR: 4, midR: 5, tipR: 6, wingL: 7, midL: 8, tipL: 9, tail: 10, legs: 11,
  spine1: 5, spine2: 6, pelvicR: 8, pelvicL: 9, caudal: 11 }; // the shark has a jointed spine where the birds have wing tips
export const BONES = 12;
const B = BONE, TAU = Math.PI * 2, lerp = (a, b, t) => a + (b - a) * t;

// half cross sections [x, y, rake]; strips of the body: 0 spine, 1 back, 2 shoulder, 3 flank, 4 breast, 5 keel
const BODY = [[0, 1, 0.045], [0.24, 0.98, 0.030], [0.74, 0.66, 0.005], [1, 0.16, -0.015], [0.86, -0.36, -0.008], [0.42, -0.84, 0.020], [0, -1.02, 0.045]];
const HEAD = [[0, 1], [0.40, 0.97], [0.98, 0.52], [1, -0.18], [0.62, -0.82], [0, -1]]; // 0 crown, 1 brow, 2 cheek, 3 jaw, 4 throat
const E3 = (q, p) => [p[0] * q, p[1], p[2]];

// LED headlight: a narrow slit that falls towards the bill, in a dark bezel. z0 rear end, z1 front end (more negative), s0 height on the cheek
function led(k, at, q, z0, z1, s0, w = 0.20, fall = 0.34) {
  const P = (e, f) => [[z0 + e, s0 - f], [z1 - e, s0 + fall - f * 0.6], [z1 - e * 0.6, s0 + fall + w * 0.9 + f], [lerp(z0, z1, 0.35), s0 + w + f + fall * 0.35]];
  k.badge(at, q, P(0.010, 0.09), S.dark, B.head, { h: 0.003, k: 0.6 }); k.badge(at, q, P(0, 0), S.eye, B.head, { h: 0.0055 });
}
// swept horn over the eye, like the edge of a visor
const horn = (k, q, P, slot, th = 0.012, up = [0.45, 1, 0]) => k.slab(P.map((p) => E3(q, p)), [up[0] * q, up[1], up[2]], th, slot, B.head, { crown: 0.008 });
// pinstripe along one strip of a fairing
const stripe = (k, at, z0, z1, s0, s1, w, slot, bone = B.body) => { for (const q of [1, -1]) k.badge(at, q, [[z0, s0], [z1, s1], [z1, s1 + w], [z0, s0 + w]], slot, bone, { h: 0.003, rim: slot }); };

// armoured thigh on a swingarm, shank, piston and foot, folded back under the tail in flight
function claws(k, { hip, knee, foot, r, toe, thigh, trim = S.second, shank, claw }) {
  for (const q of [1, -1]) {
    const H = E3(q, hip), K = E3(q, knee), F = E3(q, foot), P = (t, a, b, w, h) => { const c = mix(a, b, t); return [c[2], c[1], w, h, c[0]]; };
    k.prism([P(-0.15, H, K, r * 0.7, r * 0.8), P(0.22, H, K, r * 1.02, r * 1.2), P(0.62, H, K, r * 0.9, r * 1.0), P(0.92, H, K, r * 0.55, r * 0.6)], (i, j) => (i === 2 && j < 3 ? trim : thigh), B.legs, { caps: true });
    k.hinge(K, [1, 0, 0], r * 0.50, B.legs); k.prism([P(0.05, K, F, r * 0.36, r * 0.42), P(0.5, K, F, r * 0.30, r * 0.34), P(1, K, F, r * 0.24, r * 0.26)], shank, B.legs, { sides: 5 }); k.fork([K[0], K[1] - r * 0.45, K[2] + r * 0.1], [F[0], F[1] - r * 0.28, F[2] - r * 0.2], r * 0.17, B.legs); k.hinge(F, [1, 0, 0], r * 0.32, B.legs);
    for (const [dx, dy, dz] of [[-0.55, -0.35, 0.8], [0, -0.35, 1], [0.55, -0.35, 0.8], [0, -0.85, -0.25]]) { // toes half closed
      const l = Math.hypot(dx, dy, dz), a = [F[0] + (dx / l) * toe * 0.7, F[1] + (dy / l) * toe * 0.7, F[2] + (dz / l) * toe * 0.7], b = [a[0] + dx * toe * 0.2, a[1] - toe * 0.42, a[2] + dz * toe * 0.42], c = [b[0], b[1] - toe * 0.50, b[2] - toe * 0.10];
      k.rod(F, a, r * 0.22, r * 0.18, shank, B.legs, 5); k.rod(a, b, r * 0.19, r * 0.15, shank, B.legs, 5); k.rod(b, c, r * 0.15, 0.001, claw, B.legs, 5);
    }
  }
}
// ring of swept blades around an axis: ruffs and manes. y, r: centre and radii; tilt: how far they stand off
function ruff(k, bone, n, z, y, rx, ry, L, W, tilt, slot, { turn = 0, from = -1.1, shape = 'chisel', tip = null } = {}) {
  for (let i = 0; i < n; i++) { const a = ((i + turn) / n) * TAU + Math.PI / 2, x = Math.cos(a), v = Math.sin(a); if (v < from) continue; k.blade([x * rx, y + v * ry, z], [x * tilt, v * tilt, 1], [x, v, 0], L, W, { slots: [slot], tip, shape, bone, base: 0.75, q: x < 0 ? -1 : 1, ridge: 0.30 }); }
}

// what every bird wears over its fairing: pectoral lames that wrap from the shoulder to the keel, thigh guards, a finned spine, a lit core in the keel, a tail light
function dress(k, at, { chest, lames, spine, core }) {
  for (const q of [1, -1]) {
    for (let i = 0; i < 3; i++) { const z = chest + i * 0.085; k.armor(at, q, { z0: z, z1: z + 0.125, s0: 3.02 + i * 0.10, s1: 5.72, rake: 0.085, cut: 0.075, h: 0.030 - i * 0.004, slot: lames[i] }, B.body); }
    k.armor(at, q, { z0: chest + 0.03, z1: chest + 0.20, s0: 1.05, s1: 2.95, rake: -0.02, cut: 0.05, h: 0.022, slot: lames[2] }, B.body); // shoulder blade
    k.slab([[q * 0.004, -0.008, 0.45], [q * 0.095, 0.008, 0.385], [q * 0.100, 0.010, 0.400], [q * 0.004, -0.004, 0.475]], [0, -1, 0.5], 0.008, S.glow, B.tail, { rim: S.dark });
  }
  k.spines(at, chest + 0.02, 0.22, 5, 0.052, spine, B.body); k.core(at(core[0], 5.98, 1, 0.006).p, core[1], B.body);
}
// how massive each one is: chest width and depth, neck, head, legs; out: how far the wings move apart to make room
const MASS = {
  japao: { w: 1.44, h: 1.38, neck: 1.45, head: 1.22, legs: 1.22, out: 0.046 }, brasil: { w: 1.44, h: 1.38, neck: 1.22, head: 1.20, legs: 1.30, out: 0.048 }, italia: { w: 1.44, h: 1.36, neck: 1.25, head: 1.20, legs: 1.28, out: 0.050 },
  eua: { w: 1.40, h: 1.36, neck: 1.18, head: 1.18, legs: 1.25, out: 0.054 }, russia: { w: 1.32, h: 1.28, neck: 1.12, head: 1.10, legs: 1.25, out: 0.046 },
};
function bulk(b, m) {
  const p = b.kit.pos, r = b.kit.rig, V = b.pivots, J = [B.wingR, B.midR, B.tipR], K = [B.wingL, B.midL, B.tipL], k01 = (v) => Math.min(1, Math.max(0, v));
  for (let i = 0; i < p.length; i += 3) {
    const n = r[i + 1], z = p[i + 2];
    if (n === B.body) { const f = k01((0.42 - z) / 0.34) * 0.8 + 0.2; p[i] *= 1 + (m.w - 1) * f; p[i + 1] = V.neck[1] * 0.4 + (p[i + 1] - V.neck[1] * 0.4) * (1 + (m.h - 1) * f); } // the chest takes it, the waist stays slim
    else if (n === B.neck) { const y = lerp(V.neck[1], V.head[1], k01((z - V.neck[2]) / (V.head[2] - V.neck[2]))); p[i] *= m.neck; p[i + 1] = y + (p[i + 1] - y) * m.neck; }
    else if (n === B.head || n === B.jaw) for (let c = 0; c < 3; c++) p[i + c] = V.head[c] + (p[i + c] - V.head[c]) * m.head;
    else if (n === B.legs) for (let c = 0; c < 3; c++) { const o = [0, V.legs[1] + 0.03, V.legs[2]][c]; p[i + c] = o + (p[i + c] - o) * (c < 2 ? m.legs : 1 + (m.legs - 1) * 0.5) - (c === 1 ? 0.022 : 0); }
    else if (J.includes(n)) p[i] += m.out; else if (K.includes(n)) p[i] -= m.out;
  }
  for (const v of [V.jaw, b.beak]) for (let c = 0; c < 3; c++) v[c] = V.head[c] + (v[c] - V.head[c]) * m.head;
  for (const j of [V.S, V.E, V.W, V.H]) j[0] += m.out;
}

const BIRDS = {
  // Kaze's crane: black blades, crimson nape and crest, gold forks; long neck ahead, long legs trailing
  grou() {
    const k = new Plumage(), at = k.cowl([[-0.40, 0.045, 0.052, 0.060], [-0.31, 0.030, 0.100, 0.104], [-0.16, 0.008, 0.134, 0.140], [0.00, 0.000, 0.124, 0.128], [0.02, 0.002, 0.112, 0.114], [0.17, 0.014, 0.086, 0.082], [0.19, 0.018, 0.076, 0.072], [0.38, 0.040, 0.030, 0.026]], BODY, B.body,
      { panels: [[0, 1], [1, 3], [4, 5], [6, 7]], slot: (j, p) => (p === 0 && j < 2 ? S.second : p === 3 && j === 2 ? S.second : j === 5 || (p === 2 && j < 1) ? S.dark : S.main) });
    stripe(k, at, -0.28, -0.03, 1.15, 1.75, 0.13, S.metal); stripe(k, at, -0.29, -0.10, 4.10, 4.55, 0.12, S.metal); stripe(k, at, 0.05, 0.16, 1.3, 1.6, 0.14, S.metal);
    for (const q of [1, -1]) { k.louvres(at, q, -0.25, -0.12, 3.25, 3.80, 4, B.body, S.main); k.fork([q * 0.070, 0.105, 0.03], [q * 0.050, 0.085, 0.20], 0.012, B.body); }
    // neck: carbon vertebrae, flared like stacked collars, in a shallow S
    const N = (t) => [-0.34 - t * 0.44, 0.045 + t * 0.085 - Math.sin(t * Math.PI) * 0.030];
    for (let i = 0; i < 9; i++) { const [z0, y0] = N(i / 9), [z1, y1] = N((i + 1) / 9), r = lerp(0.050, 0.027, Math.pow(i / 8, 0.7)); k.prism([[z0 + 0.010, y0, r * 1.10, r * 1.16], [z1 + 0.006, y1, r * 0.80, r * 0.84]], (_, j) => (i === 0 && (j === 0 || j === 5) ? S.second : i % 3 === 2 ? S.dark : S.main), B.neck, { sides: 6, caps: true }); }
    for (const q of [1, -1]) k.rod([q * 0.030, 0.016, -0.38], [q * 0.020, 0.080, -0.70], 0.0055, 0.0045, S.metal, B.neck, 5);
    const hd = k.cowl([[-0.752, 0.126, 0.026, 0.028], [-0.79, 0.136, 0.041, 0.043], [-0.85, 0.138, 0.043, 0.044], [-0.905, 0.130, 0.027, 0.028]], HEAD, B.head, { slot: (j) => (j < 1 ? S.second : j === 2 ? S.face : S.main) });
    for (const q of [1, -1]) { led(k, hd, q, -0.832, -0.900, 2.16, 0.26, 0.24); k.hinge([q * 0.040, 0.134, -0.795], [1, 0, 0], 0.013, B.head); }
    k.slab([[0, 0.168, -0.900], [0.026, 0.176, -0.850], [0.030, 0.186, -0.780], [0, 0.206, -0.690], [-0.030, 0.186, -0.780], [-0.026, 0.176, -0.850]], [0, 1, 0.15], 0.012, S.second, B.head, { crown: 0.010, rim: S.dark }); // crest
    k.prism([[-0.895, 0.134, 0.021, 0.018], [-0.99, 0.122, 0.012, 0.011], [-1.17, 0.094, 0.001, 0.001]], S.beak, B.head, { sides: 6 }); k.prism([[-0.895, 0.112, 0.016, 0.009], [-1.0, 0.106, 0.009, 0.006], [-1.15, 0.090, 0.001, 0.001]], S.beak, B.jaw, { sides: 5, k: 0.7 });
    dress(k, at, { chest: -0.28, lames: [S.main, S.second, S.main], spine: S.second, core: [-0.10, 0.034] });
    const J = { S: [0.115, 0.080, -0.17], E: [0.40, 0.100, -0.12], W: [0.76, 0.120, -0.32], H: [1.00, 0.115, -0.40] };
    k.wing({ ...J, r: 0.036, mass: 1.75, cutter: 1.5, n: [11, 11, 4], chord: [1.1, 1.9],
      ang: [[0, -12], [0.3, 6], [0.7, 34], [1, 58], [1.5, 79], [2, 89], [3, 97]], len: [[0, 0.70], [0.35, 0.76], [0.8, 0.64], [1, 0.54], [2, 0.44], [3, 0.34]],
      primary: { W: 0.047, shape: 'katana', slots: [S.flight], tip: S.tip, bend: 0.05 }, secondary: { W: 0.046, slots: [S.flight], tip: S.tip },
      rows: [{ n: 15, f: 0.48, W: 0.060, y: 0.012, back: 0.04, slots: [S.main] }, { n: 11, f: 0.21, W: 0.070, y: 0.024, back: 0.045, slots: [S.main], s: [0.35, 2.9] }, { n: 13, f: 0.55, W: 0.066, y: -0.014, slots: [S.main], tip: S.second, droop: 0.08 }, { n: 9, f: 0.28, W: 0.078, y: -0.026, droop: 0.05, slots: [S.dark] }],
      arm: { fore: S.main, stripe: S.second, hand: S.metal, nose: S.main, handNose: S.metal, tube: S.metal, spring: S.second, joint: S.metal } }, B);
    k.fan({ n: 9, L: [0.36, 0.27], W: 0.036, spread: 27, z: 0.31, y: 0.03, slots: [S.main, S.flight], tip: S.tip, covers: [S.main], shape: 'katana' }, B.tail);
    for (const q of [1, -1]) { // legs held straight behind, pistons along the bone
      k.prism([[0.05, -0.050, 0.030, 0.034, q * 0.058], [0.14, -0.064, 0.036, 0.040, q * 0.058], [0.30, -0.066, 0.017, 0.020, q * 0.052], [0.36, -0.064, 0.012, 0.013, q * 0.050]], (i, j) => (i === 1 && j < 3 ? S.metal : S.main), B.legs);
      k.prism([[0.35, -0.064, 0.012, 0.014, q * 0.050], [0.58, -0.064, 0.009, 0.010, q * 0.047]], S.dark, B.legs, { sides: 5 }); k.fork([q * 0.050, -0.048, 0.36], [q * 0.047, -0.050, 0.57], 0.0065, B.legs); k.hinge([q * 0.047, -0.062, 0.585], [1, 0, 0], 0.020, B.legs);
      k.prism([[0.59, -0.062, 0.011, 0.012, q * 0.047], [0.72, -0.060, 0.008, 0.009, q * 0.045], [0.90, -0.056, 0.009, 0.009, q * 0.042]], S.main, B.legs, { sides: 5 }); k.hinge([q * 0.042, -0.056, 0.905], [1, 0, 0], 0.013, B.legs);
      for (const d of [-0.045, 0, 0.045]) { const m = [q * 0.042 + d, -0.058, 0.965]; k.rod([q * 0.042, -0.056, 0.905], m, 0.0068, 0.0055, S.main, B.legs, 5); k.rod(m, [q * 0.042 + d * 1.5, -0.075, 1.03], 0.0055, 0.0008, S.metal, B.legs, 5); }
    }
    return { kit: k, pivots: { neck: [0, 0.04, -0.34], head: [0, 0.128, -0.77], jaw: [0, 0.114, -0.89], ...J, tail: [0, 0.03, 0.31], legs: [0, -0.05, 0.12] }, beak: [0, 0.094, -1.17],
      pose: { rate: 1.35, amp: 0.86, down: 0.42, fold: 0.42, droop: 0.95, lag: 0.55, flex: 0.15, bob: 0.055, glide: 0.45, dihedral: 0.10, sweep: 0.10, attackSweep: 0.34, scale: 0.94 } };
  },
  // Arara's macaw: green fairings with yellow edges, graphite blades, steel bill, long stepped tail
  arara() {
    const k = new Plumage(), at = k.cowl([[-0.38, 0.055, 0.088, 0.092], [-0.29, 0.036, 0.122, 0.128], [-0.14, 0.008, 0.138, 0.144], [0.00, 0.000, 0.122, 0.128], [0.02, 0.002, 0.098, 0.100], [0.13, 0.010, 0.080, 0.080], [0.15, 0.012, 0.084, 0.080], [0.28, 0.030, 0.060, 0.052], [0.42, 0.040, 0.020, 0.018]], BODY, B.body,
      { panels: [[0, 1], [1, 3], [4, 5], [6, 8]], slot: (j, p) => (p === 2 ? S.dark : j === 5 || (j === 4 && p > 1) ? S.dark : S.main) });
    stripe(k, at, -0.34, -0.05, 0.40, 0.55, 0.40, S.second); stripe(k, at, -0.27, -0.14, 4.02, 4.10, 0.13, S.second); stripe(k, at, 0.17, 0.34, 1.05, 1.1, 0.16, S.second);
    for (const q of [1, -1]) { k.louvres(at, q, -0.21, -0.07, 1.25, 1.85, 4, B.body, S.main); k.louvres(at, q, -0.24, -0.09, 3.25, 3.85, 4, B.body, S.main); k.fork([q * 0.088, 0.045, -0.01], [q * 0.070, 0.050, 0.16], 0.013, B.body); k.hinge([q * 0.092, 0.040, 0.0], [1, 0, 0], 0.020, B.body); }
    // neck: stacked scales over a carbon core
    k.prism([[-0.31, 0.050, 0.092, 0.094], [-0.46, 0.092, 0.080, 0.084]], S.dark, B.neck, { sides: 8 });
    for (let r = 0; r < 3; r++) { const z = -0.45 + r * 0.055, y = 0.098 - r * 0.018; for (const t of [0, 0.42, -0.42, 0.84, -0.84]) { const a = Math.PI / 2 + t * 1.25, x = Math.cos(a), v = Math.sin(a), R = 0.090 + r * 0.007; k.blade([x * R * 0.92, y + v * R, z - 0.03], [x * 0.22, v * 0.22, 1], [x, v, 0], 0.098, 0.040, { slots: [Math.abs(t) > 0.8 ? S.second : S.main], shape: 'plate', bone: B.neck, base: 0.8, q: x < 0 ? -1 : 1 }); } }
    const hd = k.cowl([[-0.42, 0.098, 0.072, 0.078], [-0.47, 0.114, 0.090, 0.098], [-0.56, 0.122, 0.094, 0.102], [-0.635, 0.114, 0.076, 0.086], [-0.68, 0.106, 0.050, 0.060]], HEAD, B.head, { slot: (j) => (j < 2 ? S.main : j === 2 ? S.face : j === 3 ? S.face : S.dark) });
    for (const q of [1, -1]) {
      led(k, hd, q, -0.560, -0.660, 2.14, 0.22, 0.22); k.badge(hd, q, [[-0.455, 2.12], [-0.545, 2.24], [-0.560, 2.62], [-0.520, 2.95], [-0.455, 2.80]], S.second, B.head, { h: 0.010 }); // yellow cheek guard
      horn(k, q, [[0.030, 0.196, -0.665], [0.070, 0.178, -0.655], [0.098, 0.186, -0.540], [0.092, 0.226, -0.400], [0.048, 0.224, -0.500]], S.main, 0.012, [0.5, 1, 0]);
    }
    k.slab([[0, 0.200, -0.675], [0.036, 0.206, -0.62], [0.040, 0.226, -0.52], [0, 0.258, -0.38], [-0.040, 0.226, -0.52], [-0.036, 0.206, -0.62]], [0, 1, -0.12], 0.010, S.main, B.head, { crown: 0.012, rim: S.second }); // crest
    k.prism([[-0.650, 0.126, 0.056, 0.058], [-0.725, 0.140, 0.048, 0.056], [-0.790, 0.114, 0.036, 0.046], [-0.826, 0.060, 0.022, 0.030], [-0.822, -0.034, 0.001, 0.002]], S.beak, B.head, { sides: 6 }); k.prism([[-0.640, 0.050, 0.048, 0.034], [-0.710, 0.036, 0.038, 0.030], [-0.780, 0.056, 0.004, 0.006]], S.beak, B.jaw, { sides: 6, k: 0.7 });
    dress(k, at, { chest: -0.27, lames: [S.main, S.second, S.main], spine: S.main, core: [-0.09, 0.040] });
    const J = { S: [0.130, 0.085, -0.18], E: [0.36, 0.100, -0.13], W: [0.66, 0.110, -0.32], H: [0.88, 0.105, -0.38] };
    k.wing({ ...J, r: 0.039, n: [11, 11, 4], chord: [1.15, 2.6],
      ang: [[0, -4], [0.3, 10], [0.7, 34], [1, 57], [1.5, 78], [2, 89], [3, 97]], len: [[0, 0.64], [0.3, 0.68], [0.8, 0.58], [1, 0.52], [2, 0.42], [3, 0.36]],
      primary: { W: 0.043, shape: 'katana', slots: [S.flight], bend: 0.05 }, secondary: { W: 0.046, slots: [S.flight] },
      rows: [{ n: 16, f: 0.50, W: 0.052, y: 0.012, back: 0.04, slots: [S.main], tip: (s) => (s > 0.9 ? S.tip : null) }, { n: 11, f: 0.26, W: 0.066, y: 0.024, back: 0.045, slots: [S.main], s: [0.15, 2.9] }, { n: 14, f: 0.54, W: 0.060, y: -0.014, slots: [S.main], tip: S.tip, droop: 0.08 }, { n: 9, f: 0.30, W: 0.076, y: -0.027, droop: 0.05, slots: [S.dark] }],
      arm: { upper: S.main, fore: S.main, hand: S.main, nose: S.main, tube: S.metal, spring: S.second, joint: S.metal } }, B);
    k.fan({ n: 9, L: [1.06, 0.34], W: 0.033, spread: 13, z: 0.32, y: 0.034, x: 0.048, lc: 0.85, shape: 'katana', slots: (e) => (e < 0.1 ? [S.flight] : e < 0.3 ? [S.flight, S.main] : e < 0.6 ? [S.second] : [S.main]), tip: (e) => (e < 0.3 ? S.main : null), covers: [S.main], coverL: 0.30, droop: 0.05 }, B.tail);
    claws(k, { hip: [0.068, -0.075, 0.03], knee: [0.086, -0.128, 0.13], foot: [0.080, -0.118, 0.225], r: 0.044, toe: 0.055, thigh: S.main, shank: S.metal, claw: S.dark });
    return { kit: k, pivots: { neck: [0, 0.045, -0.32], head: [0, 0.10, -0.47], jaw: [0, 0.07, -0.64], ...J, tail: [0, 0.03, 0.32], legs: [0, -0.085, 0.03] }, beak: [0, 0.0, -0.84], tuck: 0.05,
      pose: { rate: 2.7, amp: 0.74, down: 0.46, fold: 0.34, droop: 0.75, lag: 0.45, flex: 0.11, bob: 0.030, glide: 0.12, dihedral: 0.08, sweep: 0.14, attackSweep: 0.30, scale: 1.0 } };
  },
  // Fulmine's peregrine: red panels with cooling fins, carbon spine, horned visor, graphite scythes dipped in red
  falcao() {
    const k = new Plumage(), at = k.cowl([[-0.40, 0.044, 0.082, 0.080], [-0.30, 0.026, 0.138, 0.130], [-0.14, 0.002, 0.156, 0.148], [0.02, 0.000, 0.134, 0.124], [0.04, 0.002, 0.112, 0.102], [0.17, 0.014, 0.082, 0.072], [0.19, 0.016, 0.086, 0.074], [0.42, 0.040, 0.022, 0.018]], BODY, B.body,
      { panels: [[0, 1], [1, 3], [4, 5], [6, 7]], slot: (j, p) => (j === 0 && p < 3 ? S.second : p === 2 && j < 3 ? S.second : j === 5 && p > 0 ? S.dark : S.main) });
    for (const q of [1, -1]) {
      k.louvres(at, q, -0.22, -0.06, 1.25, 1.85, 5, B.body, S.main); k.louvres(at, q, -0.25, -0.09, 3.2, 3.85, 4, B.body, S.main); k.badge(at, q, [[-0.27, 4.2], [-0.20, 4.2], [-0.13, 4.75], [-0.17, 4.75]], S.dark, B.body, { k: 0.3 });
      k.fork([q * 0.100, 0.040, 0.0], [q * 0.074, 0.045, 0.19], 0.013, B.body); k.shock([q * 0.094, -0.005, 0.02], [q * 0.070, 0.010, 0.17], 0.015, B.body, S.metal);
    }
    k.prism([[-0.31, 0.036, 0.104, 0.098], [-0.44, 0.070, 0.082, 0.078]], (_, j) => (j > 2 && j < 6 ? S.face : S.dark), B.neck, { sides: 8 });
    for (let r = 0; r < 2; r++) for (const t of [0, 0.5, -0.5, 1, -1]) { const a = Math.PI / 2 + t * 1.35, x = Math.cos(a), v = Math.sin(a), R = 0.086 + r * 0.012; k.blade([x * R, 0.070 - r * 0.016 + v * R * 0.94, -0.455 + r * 0.07], [x * 0.24, v * 0.24, 1], [x, v, 0], 0.115, 0.050, { slots: [t ? S.main : S.second], shape: 'plate', bone: B.neck, base: 0.85, q: x < 0 ? -1 : 1 }); }
    const hd = k.cowl([[-0.38, 0.066, 0.070, 0.066], [-0.43, 0.080, 0.090, 0.084], [-0.51, 0.088, 0.088, 0.082], [-0.575, 0.080, 0.066, 0.062], [-0.615, 0.070, 0.042, 0.042]], HEAD, B.head, { slot: (j) => (j < 2 ? S.second : j === 4 ? S.face : S.main) });
    for (const q of [1, -1]) {
      led(k, hd, q, -0.512, -0.604, 2.16, 0.27, 0.26);
      horn(k, q, [[0.026, 0.126, -0.612], [0.056, 0.120, -0.610], [0.094, 0.144, -0.500], [0.112, 0.198, -0.325], [0.062, 0.178, -0.450]], S.main, 0.012, [0.7, 1, 0]);
    }
    k.prism([[-0.595, 0.078, 0.040, 0.038], [-0.645, 0.080, 0.030, 0.034], [-0.680, 0.054, 0.017, 0.022], [-0.686, 0.000, 0.001, 0.002]], (i) => (i > 1 ? S.dark : S.beak), B.head, { sides: 6 }); k.prism([[-0.59, 0.042, 0.030, 0.018], [-0.665, 0.040, 0.004, 0.004]], S.beak, B.jaw, { sides: 5, k: 0.7 });
    dress(k, at, { chest: -0.29, lames: [S.main, S.second, S.main], spine: S.main, core: [-0.09, 0.042] });
    const J = { S: [0.140, 0.075, -0.19], E: [0.37, 0.090, -0.16], W: [0.68, 0.098, -0.33], H: [0.92, 0.092, -0.31] };
    k.wing({ ...J, r: 0.041, cutter: 1.0, n: [11, 10, 4], chord: [1.2, 2.9],
      ang: [[0, 24], [0.3, 33], [0.7, 52], [1, 68], [1.5, 83], [2, 91], [3, 98]], len: [[0, 0.84], [0.25, 0.82], [0.7, 0.62], [1, 0.50], [2, 0.38], [3, 0.33]],
      primary: { W: 0.039, shape: 'scythe', slots: [S.flight], tip: (s) => (s > 0.35 ? S.tip : null), bend: 0.08 }, secondary: { W: 0.043, slots: [S.flight], tip: S.tip },
      rows: [{ n: 15, f: 0.52, W: 0.056, y: 0.012, back: 0.04, slots: [S.flight] }, { n: 10, f: 0.30, W: 0.072, y: 0.024, back: 0.045, slots: [S.second], s: [0.3, 2.9] }, { n: 14, f: 0.56, W: 0.060, y: -0.014, slots: [S.flight], tip: S.tip, droop: 0.08 }, { n: 9, f: 0.32, W: 0.074, y: -0.027, droop: 0.05, slots: [S.main] }],
      arm: { upper: S.main, fore: S.main, hand: S.main, nose: S.main, tube: S.metal, spring: S.metal, joint: S.metal } }, B);
    k.fan({ n: 11, L: [0.52, 0.46], W: 0.040, spread: 26, z: 0.32, y: 0.03, slots: [S.flight], tip: S.tip, covers: [S.second], droop: 0.04 }, B.tail);
    claws(k, { hip: [0.074, -0.075, 0.03], knee: [0.094, -0.130, 0.14], foot: [0.086, -0.115, 0.25], r: 0.050, toe: 0.062, thigh: S.main, trim: S.dark, shank: S.beak, claw: S.dark });
    return { kit: k, pivots: { neck: [0, 0.035, -0.32], head: [0, 0.066, -0.40], jaw: [0, 0.048, -0.585], ...J, tail: [0, 0.03, 0.32], legs: [0, -0.085, 0.03] }, beak: [0, 0.02, -0.70], tuck: 0.03,
      pose: { rate: 3.3, amp: 0.66, down: 0.45, fold: 0.44, droop: 0.70, lag: 0.40, flex: 0.09, bob: 0.024, glide: 0.35, dihedral: 0.05, sweep: 0.10, attackSweep: 0.34, scale: 1.02 } };
  },
  // Liberty's eagle: navy cowls with twin silver stripes, billet arms, open graphite fingers, white swept helmet and tail
  aguia() {
    const k = new Plumage(), at = k.cowl([[-0.42, 0.040, 0.096, 0.098], [-0.31, 0.020, 0.160, 0.156], [-0.14, 0.000, 0.176, 0.170], [0.03, 0.000, 0.150, 0.142], [0.05, 0.002, 0.120, 0.112], [0.18, 0.014, 0.090, 0.080], [0.20, 0.016, 0.098, 0.086], [0.32, 0.032, 0.070, 0.058], [0.46, 0.044, 0.018, 0.016]], BODY, B.body,
      { panels: [[0, 1], [1, 3], [4, 5], [6, 8]], slot: (j, p) => (p < 2 && j === 5 ? S.second : p === 2 && j > 2 ? S.metal : p === 0 && j === 4 ? S.second : S.main) });
    stripe(k, at, -0.30, 0.00, 0.45, 0.55, 0.30, S.second); stripe(k, at, -0.27, -0.02, 4.32, 4.42, 0.16, S.second); stripe(k, at, 0.22, 0.38, 0.5, 0.5, 0.35, S.second);
    for (const q of [1, -1]) { k.louvres(at, q, -0.21, -0.07, 1.30, 1.85, 5, B.body, S.main); k.louvres(at, q, -0.25, -0.08, 3.25, 3.85, 5, B.body, S.main); k.fork([q * 0.108, 0.040, 0.0], [q * 0.082, 0.045, 0.20], 0.016, B.body); k.hinge([q * 0.112, 0.036, 0.005], [1, 0, 0], 0.024, B.body); }
    k.prism([[-0.32, 0.036, 0.118, 0.112], [-0.50, 0.090, 0.082, 0.080]], S.dark, B.neck, { sides: 8 });
    ruff(k, B.neck, 11, -0.42, 0.064, 0.094, 0.090, 0.20, 0.036, 0.30, S.face, { turn: 0.5 }); ruff(k, B.neck, 10, -0.50, 0.086, 0.086, 0.082, 0.17, 0.036, 0.24, S.face);
    const hd = k.cowl([[-0.49, 0.096, 0.076, 0.074], [-0.55, 0.114, 0.093, 0.088], [-0.62, 0.120, 0.090, 0.084], [-0.675, 0.112, 0.068, 0.066], [-0.715, 0.104, 0.048, 0.050]], HEAD, B.head, { slot: () => S.face });
    ruff(k, B.head, 9, -0.57, 0.116, 0.080, 0.080, 0.17, 0.036, 0.26, S.face, { turn: 0.5, from: -0.75 });
    for (const q of [1, -1]) {
      led(k, hd, q, -0.618, -0.708, 2.16, 0.25, 0.26);
      horn(k, q, [[0.030, 0.158, -0.712], [0.058, 0.150, -0.706], [0.097, 0.176, -0.600], [0.104, 0.206, -0.440], [0.060, 0.204, -0.560]], S.face, 0.014, [0.6, 1, 0]);
    }
    k.slab([[0, 0.180, -0.70], [0.034, 0.188, -0.64], [0.044, 0.206, -0.55], [0, 0.222, -0.42], [-0.044, 0.206, -0.55], [-0.034, 0.188, -0.64]], [0, 1, -0.1], 0.010, S.face, B.head, { crown: 0.010, rim: S.dark });
    k.prism([[-0.69, 0.118, 0.050, 0.048], [-0.755, 0.126, 0.040, 0.046], [-0.815, 0.100, 0.027, 0.036], [-0.848, 0.050, 0.013, 0.020], [-0.842, -0.006, 0.001, 0.002]], S.beak, B.head, { sides: 6 }); k.prism([[-0.68, 0.068, 0.038, 0.022], [-0.80, 0.064, 0.005, 0.005]], S.beak, B.jaw, { sides: 5, k: 0.7 });
    dress(k, at, { chest: -0.30, lames: [S.second, S.main, S.metal], spine: S.second, core: [-0.08, 0.048] });
    const J = { S: [0.155, 0.085, -0.18], E: [0.44, 0.105, -0.13], W: [0.80, 0.120, -0.35], H: [1.04, 0.115, -0.44] };
    k.wing({ ...J, r: 0.048, mass: 2.0, lip: S.flight, n: [11, 12, 4], chord: [1.1, 2.4],
      ang: [[0, -14], [0.3, 4], [0.7, 32], [1, 57], [1.5, 79], [2, 89], [3, 96]], len: [[0, 0.66], [0.3, 0.76], [0.8, 0.70], [1, 0.62], [2, 0.54], [3, 0.42]],
      primary: { W: 0.048, shape: 'katana', slots: [S.flight], tip: S.tip, bend: 0.05 }, secondary: { W: 0.052, slots: [S.flight], tip: S.tip },
      rows: [{ n: 16, f: 0.52, W: 0.064, y: 0.012, back: 0.04, slots: [S.second] }, { n: 11, f: 0.28, W: 0.082, y: 0.024, back: 0.045, slots: [S.main], s: [0.15, 2.9] }, { n: 14, f: 0.54, W: 0.072, y: -0.016, slots: [S.second], droop: 0.08 }, { n: 9, f: 0.32, W: 0.090, y: -0.030, droop: 0.05, slots: [S.main] }],
      arm: { fore: S.main, hand: S.main, nose: S.second, handNose: S.main, tube: S.metal, spring: S.metal, joint: S.metal } }, B);
    k.fan({ n: 11, L: [0.48, 0.42], W: 0.045, spread: 38, z: 0.34, y: 0.034, x: 0.06, slots: [S.face], covers: [S.main], droop: 0.05 }, B.tail);
    claws(k, { hip: [0.088, -0.092, 0.0], knee: [0.112, -0.160, 0.13], foot: [0.104, -0.144, 0.27], r: 0.060, toe: 0.088, thigh: S.main, shank: S.metal, claw: S.dark });
    return { kit: k, pivots: { neck: [0, 0.035, -0.34], head: [0, 0.095, -0.52], jaw: [0, 0.075, -0.665], ...J, tail: [0, 0.03, 0.34], legs: [0, -0.10, 0.02] }, beak: [0, 0.02, -0.86], tuck: 0.075,
      pose: { rate: 1.25, amp: 0.82, down: 0.42, fold: 0.40, droop: 0.90, lag: 0.55, flex: 0.14, bob: 0.060, glide: 0.45, dihedral: 0.10, sweep: 0.06, attackSweep: 0.26, scale: 0.92 } };
  },
  // Buran's snowy owl: armoured interceptor, white bolted plates over dark seams, round helmet with a disc face and horned brow
  coruja() {
    const k = new Plumage(), at = k.cowl([[-0.36, 0.044, 0.130, 0.132], [-0.25, 0.018, 0.176, 0.172], [-0.09, 0.000, 0.182, 0.176], [0.05, 0.000, 0.152, 0.146], [0.07, 0.002, 0.120, 0.112], [0.16, 0.012, 0.096, 0.086], [0.18, 0.014, 0.102, 0.090], [0.28, 0.028, 0.072, 0.058], [0.42, 0.040, 0.018, 0.016]], BODY, B.body,
      { panels: [[0, 1], [1, 3], [4, 5], [6, 8]], slot: (j, p) => (p === 2 && j !== 0 ? S.second : j === 5 && p === 1 ? S.second : S.main), lip: 0.08 });
    for (const q of [1, -1]) {
      k.louvres(at, q, -0.20, -0.04, 1.25, 1.85, 5, B.body, S.main); k.louvres(at, q, -0.21, -0.06, 3.25, 3.85, 4, B.body, S.main); k.badge(at, q, [[-0.05, 5.35], [0.02, 5.35], [0.035, 5.85], [-0.04, 5.85]], S.dark, B.body, { k: 0.4 });
      k.fork([q * 0.110, 0.040, 0.02], [q * 0.084, 0.045, 0.19], 0.016, B.body); k.hinge([q * 0.116, 0.036, 0.025], [1, 0, 0], 0.022, B.body); for (const [z, s] of [[-0.24, 2.2], [0.0, 2.3], [-0.24, 2.8], [0.0, 1.2]]) { const o = at(z, s, q, 0.002); k.disc(o.p, o.n, 0.007, S.dark, B.body, 6); }
    }
    k.prism([[-0.24, 0.040, 0.140, 0.136], [-0.36, 0.070, 0.130, 0.126]], S.dark, B.neck, { sides: 8 });
    for (const t of [0, 0.55, -0.55, 1.1, -1.1]) { const a = Math.PI / 2 + t * 1.2, x = Math.cos(a), v = Math.sin(a); k.blade([x * 0.142, 0.066 + v * 0.138, -0.36], [x * 0.16, v * 0.16, 1], [x, v, 0], 0.17, 0.078, { slots: [S.main], shape: 'plate', bone: B.neck, base: 0.85, q: x < 0 ? -1 : 1 }); }
    const O = [[0, 1, 0], [0.42, 0.93, 0], [0.80, 0.66, 0], [1, 0.22, 0], [0.98, -0.28, 0], [0.68, -0.76, 0], [0, -0.96, 0]], hd = k.cowl([[-0.27, 0.078, 0.104, 0.104], [-0.32, 0.096, 0.156, 0.152], [-0.40, 0.108, 0.180, 0.172], [-0.42, 0.109, 0.178, 0.170], [-0.51, 0.108, 0.170, 0.162], [-0.565, 0.104, 0.140, 0.136]], O, B.head, { panels: [[0, 2], [3, 5]], slot: (j, p) => (p === 0 && j === 0 ? S.second : S.main) });
    // disc face: a dished ring of flat panels, the lights sunk in it
    for (const q of [1, -1]) {
      const C = [q * 0.062, 0.106, -0.600], ring = (r, z, n = 10) => Array.from({ length: n + 1 }, (_, i) => { const a = ((i + 0.5) / n) * TAU, c = Math.cos(a), s = Math.sin(a); return [C[0] + c * r * (c * q < 0 ? 0.80 : 1), C[1] + s * r * 1.14, C[2] + z + Math.max(0, c * q) * r * 0.42]; });
      const R = [[ring(0.106, 0.030), S.main, 0.95], [ring(0.092, -0.004), S.dark, 0.7], [ring(0.084, -0.006), S.face, 0.85], [ring(0.052, 0.014), S.dark, 0.5]];
      for (let r = 0; r < 3; r++) for (let i = 0; i < 10; i++) { const a = R[r][0][i], b = R[r][0][i + 1], c = R[r + 1][0][i + 1], d = R[r + 1][0][i]; k.facet([a, b, c, d], [0, 0, -1], R[r][1], B.head, { k: R[r][2] }); }
      k.facet(R[3][0].slice(0, 10), [0, 0, -1], S.dark, B.head, { k: 0.5 });
      const L = (P, z, s) => k.facet(P.map(([x, y]) => [C[0] + x * q, C[1] + y, C[2] + z + Math.max(0, x) * 0.42]), [0, 0, -1], s, B.head);
      L([[-0.036, -0.014], [-0.024, -0.026], [0.012, -0.030], [0.036, -0.012], [0.044, 0.020]], 0.006, S.eye); L([[-0.006, -0.026], [0.008, -0.028], [0.012, 0.005], [-0.002, 0.000]], 0.004, S.dark);
      k.slab([[0.006, 0.118, -0.630], [0.018, 0.092, -0.626], [0.110, 0.132, -0.580], [0.176, 0.216, -0.500], [0.104, 0.186, -0.580]].map((p) => E3(q, p)), [0.1 * q, 0.55, -1], 0.014, S.main, B.head, { crown: 0.008, rim: S.dark }); // horned brow
    }
    k.prism([[-0.592, 0.112, 0.016, 0.015], [-0.630, 0.086, 0.019, 0.020], [-0.646, 0.052, 0.011, 0.014], [-0.638, 0.024, 0.001, 0.002]], S.beak, B.head, { sides: 6 }); k.prism([[-0.595, 0.052, 0.014, 0.011], [-0.630, 0.034, 0.001, 0.001]], S.beak, B.jaw, { sides: 5, k: 0.7 });
    for (const q of [1, -1]) k.slab([[0, 0.010, -0.606], [0, 0.034, -0.612], [0.066, 0.002, -0.590], [0.110, -0.022, -0.545], [0.040, -0.034, -0.575]].map((p) => E3(q, p)), [0, -0.3, -1], 0.012, S.main, B.jaw, { rim: S.dark }); // chin bar
    dress(k, at, { chest: -0.24, lames: [S.main, S.second, S.main], spine: S.second, core: [-0.04, 0.050] });
    const J = { S: [0.160, 0.090, -0.15], E: [0.42, 0.105, -0.10], W: [0.74, 0.118, -0.31], H: [0.96, 0.112, -0.39] };
    k.wing({ ...J, r: 0.047, mass: 2.0, lip: S.tip, n: [11, 11, 4], chord: [1.1, 2.7],
      ang: [[0, -12], [0.3, 7], [0.7, 35], [1, 59], [1.5, 80], [2, 89], [3, 96]], len: [[0, 0.60], [0.35, 0.69], [0.8, 0.64], [1, 0.58], [2, 0.50], [3, 0.40]],
      primary: { W: 0.051, shape: 'broad', slots: [S.flight], tip: S.tip, bend: 0.05 }, secondary: { W: 0.053, shape: 'broad', slots: [S.flight], tip: S.second },
      rows: [{ n: 16, f: 0.54, W: 0.062, y: 0.012, back: 0.04, slots: [S.main] }, { n: 12, f: 0.30, W: 0.076, y: 0.024, back: 0.045, slots: [S.main], s: [0.15, 2.9] }, { n: 14, f: 0.56, W: 0.070, y: -0.015, slots: [S.main], droop: 0.08 }, { n: 9, f: 0.33, W: 0.088, y: -0.029, droop: 0.05, slots: [S.second] }],
      arm: { upper: S.main, fore: S.main, hand: S.main, nose: S.main, tube: S.metal, spring: S.metal, joint: S.metal } }, B);
    k.fan({ n: 9, L: [0.42, 0.36], W: 0.047, spread: 34, z: 0.31, y: 0.03, x: 0.055, shape: 'broad', slots: [S.flight], tip: S.second, covers: [S.main] }, B.tail);
    claws(k, { hip: [0.084, -0.098, 0.0], knee: [0.102, -0.152, 0.115], foot: [0.094, -0.134, 0.225], r: 0.056, toe: 0.060, thigh: S.main, trim: S.dark, shank: S.main, claw: S.dark });
    return { kit: k, pivots: { neck: [0, 0.04, -0.27], head: [0, 0.075, -0.30], jaw: [0, 0.055, -0.59], ...J, tail: [0, 0.03, 0.31], legs: [0, -0.10, 0.02] }, beak: [0, 0.03, -0.65],
      pose: { rate: 1.6, amp: 0.74, down: 0.45, fold: 0.34, droop: 0.80, lag: 0.65, flex: 0.17, bob: 0.045, glide: 0.30, dihedral: 0.12, sweep: 0.08, attackSweep: 0.28, scale: 0.98 } };
  },
};
export const BIRD_OF = { japao: 'grou', brasil: 'arara', italia: 'falcao', eua: 'aguia', noruega: 'tubarao', russia: 'coruja' };
export function buildBird(bike) {
  if (BIRD_OF[bike] === 'tubarao') return buildShark();
  const b = (BIRDS[BIRD_OF[bike]] || BIRDS.grou)();
  if (b.tuck) { // draw the head back towards the shoulders
    const p = b.kit.pos, r = b.kit.rig, z0 = b.pivots.neck[2] + 0.04, f = 1 - b.tuck / (z0 - b.pivots.head[2]);
    for (let i = 0; i < p.length; i += 3) { const n = r[i + 1]; if (n === B.neck && p[i + 2] < z0) p[i + 2] = z0 + (p[i + 2] - z0) * f; else if (n === B.head || n === B.jaw) p[i + 2] += b.tuck; }
    for (const v of [b.pivots.head, b.pivots.jaw, b.beak]) v[2] += b.tuck;
  }
  if (MASS[bike]) bulk(b, MASS[bike]);
  return { ...b, geometry: b.kit.geometry(), kit: undefined };
}
