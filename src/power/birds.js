// The six mascots: five birds on one skeleton, and a shark that swims in the air. Silhouette, plates, beak, wings and tail are their own.
import { Kit, mix } from './kit.js';
import { SLOT as S } from './palette.js';

export const BONE = { body: 0, neck: 1, head: 2, jaw: 3, wingR: 4, midR: 5, tipR: 6, wingL: 7, midL: 8, tipL: 9, tail: 10, legs: 11,
  spine1: 5, spine2: 6, pelvicR: 8, pelvicL: 9, caudal: 11 }; // the shark has a jointed spine where the birds have wing tips
export const BONES = 12;
const B = BONE, rad = Math.PI / 180, lerp = (a, b, t) => a + (b - a) * t;

// w: { S, E, W, H } joints of the right wing; hand / arm / near: rows of blades { n, L:[first, last], w, a:[deg from +X towards +Z] }
function wings(k, w) {
  for (const q of [1, -1]) {
    const m = (p) => [p[0] * q, p[1], p[2]], up = [0, 1, 0];
    const [b0, b1, b2] = q > 0 ? [B.wingR, B.midR, B.tipR] : [B.wingL, B.midL, B.tipL];
    const SH = m(w.S), E = m(w.E), W = m(w.W), H = m(w.H);
    const row = (o, from, to, bone, y, flex) => {
      for (let i = 0; i < o.n; i++) {
        const t = o.n > 1 ? i / (o.n - 1) : 0, a = lerp(o.a[0], o.a[1], Math.pow(t, o.curve || 1)) * rad, p = mix(from, to, t);
        k.feather([p[0], p[1] + y - i * 0.0016, p[2]], [Math.cos(a) * q, 0, Math.sin(a)], up, lerp(o.L[0], o.L[1], Math.pow(t, o.lc || 1)), o.w, o.slots, bone,
          { shape: o.shape || 'point', bend: (o.bend || 0) * q, droop: o.droop ?? 0.04, flex, spine: o.spine && i % 2 === 0, seg: o.seg || 5 });
      }
    };
    // flight feathers, then two rows of covering plates, each a little higher
    row({ ...w.hand, spine: true }, H, W, b2, 0, [0.25, 1]);
    row(w.arm, W, E, b1, 0.002, [0, 0.55]);
    row(w.near, E, SH, b0, 0.004, [0, 0.3]);
    const c = w.cover, short = (o, f, n, slots) => ({ ...o, n, L: o.L.map((l) => l * f), slots, shape: 'round', w: o.w * 1.12, seg: 3, droop: 0.035 });
    row(short(w.hand, c[0], Math.max(4, w.hand.n - 3), c[2]), H, W, b2, 0.016, [0.1, 0.3]); row(short(w.arm, c[0], w.arm.n - 1, c[2]), W, E, b1, 0.018, [0, 0.2]); row(short(w.near, c[0], w.near.n, c[2]), E, SH, b0, 0.02, [0, 0]);
    row(short(w.hand, c[1], 4, c[3]), H, W, b2, 0.03, [0, 0]); row(short(w.arm, c[1], w.arm.n - 2, c[3]), W, E, b1, 0.032, [0, 0]); row(short(w.near, c[1], w.near.n - 1, c[3]), E, SH, b0, 0.034, [0, 0]);
    // arm: armoured leading edge, pistons, joints
    const r = w.r || 0.036, arm = (a, b, r0, r1, bone, s) => k.loft([0, 0.12, 0.55, 1].map((t) => ({ c: mix(a, b, t), rx: lerp(r0, r1, t) * (t === 0 ? 0.6 : 1), ry: lerp(r0, r1, t) * (t === 0 ? 0.5 : 0.85) })), s, bone, { sides: 8 });
    arm(SH, E, r * 1.3, r, b0, S.main); arm(E, W, r, r * 0.8, b1, w.edge ?? S.main); arm(W, H, r * 0.8, r * 0.3, b2, w.edge ?? S.main);
    const add = (p) => [p[0], p[1] - 0.03, p[2] + 0.045];
    k.rod(add(mix(SH, E, 0.1)), add(mix(SH, E, 0.6)), 0.014, 0.014, S.dark, b0, 6); k.rod(add(mix(SH, E, 0.55)), add(E), 0.008, 0.008, S.metal, b0, 6);
    k.rod(add(mix(E, W, 0.1)), add(mix(E, W, 0.6)), 0.012, 0.012, S.dark, b1, 6); k.rod(add(mix(E, W, 0.55)), add(W), 0.007, 0.007, S.metal, b1, 6);
    k.joint(SH, [0, 0, 1], r * 1.5, b0); k.joint(E, [0, 1, 0], r * 1.15, b1); k.joint(W, [0, 1, 0], r * 0.95, b2);
  }
}

function tail(k, { n, L, w, spread, z, y = 0.02, slots, shape = 'point', lc = 1, layers = 1, droop = 0.02 }) {
  for (let r = 0; r < layers; r++) for (let i = 0; i < n; i++) {
    const t = n > 1 ? (i / (n - 1)) * 2 - 1 : 0, a = t * spread * rad, e = Math.abs(t);
    k.feather([t * 0.05, y - e * 0.016 + r * 0.014, z], [Math.sin(a), 0.02, Math.cos(a)], [0, 1, 0], lerp(L[0], L[1], Math.pow(e, lc)) * (r ? 0.45 : 1), w * (r ? 1.1 : 1), r ? [S.second] : slots, B.tail, { shape, droop, flex: [0, 0.35], seg: 6 });
  }
}
function eyes(k, x, y, z, r, tilt = 0.25) {
  for (const q of [1, -1]) { const n = [q, tilt, -0.35]; k.disc([q * x, y, z], n, r * 1.5, S.dark, B.head); k.disc([q * (x + 0.006), y + 0.002, z - 0.002], n, r, S.eye, B.head); }
}
// curved beak: path of [z, y, rx, ry]
const beak = (k, path, slot, bone, sides = 9) => k.loft(path.map(([z, y, rx, ry]) => ({ c: [0, y, z], rx, ry })), slot, bone, { sides });
function vents(k, y, z, x = 0.05, r = 0.026) { // small thrusters under the tail
  for (const q of [1, -1]) { k.rod([q * x, y, z - 0.1], [q * x, y, z], r, r * 1.25, S.metal, B.body, 9); k.disc([q * x, y, z + 0.002], [0, 0, 1], r, S.glow, B.body); }
}
function talons(k, y, z, len, claw, slot = S.beak) {
  for (const q of [1, -1]) {
    const a = [q * 0.075, y, z], b = [q * 0.085, y - len * 0.45, z + len * 0.75];
    k.rod(a, b, 0.022, 0.014, S.metal, B.legs); k.ball(b, 0.022, S.dark, B.legs, 7);
    for (const [dx, dz] of [[-0.5, 0.9], [0, 1.1], [0.5, 0.9], [0, -0.5]]) { const m = [b[0] + dx * claw * 0.6, b[1] - claw * 0.25, b[2] + dz * claw * 0.6]; k.rod(b, m, 0.012, 0.010, slot, B.legs, 6); k.rod(m, [m[0] + dx * claw * 0.2, m[1] - claw * 0.55, m[2] + dz * claw * 0.25], 0.010, 0.001, S.dark, B.legs, 6); }
  }
}

const BIRDS = {
  // Crane: long neck stretched ahead, long legs trailing, wide elegant wings, crown lamp
  grou() {
    const k = new Kit();
    k.armour([[-0.34, 0.03, 0.05, 0.05], [-0.22, 0.02, 0.105, 0.105], [-0.06, 0, 0.135, 0.13], [0.12, 0, 0.12, 0.115], [0.28, 0.015, 0.075, 0.07], [0.38, 0.03, 0.04, 0.035]], [S.main, S.main, S.second, S.main, S.main], S.main, B.body, { seam: [1, 3] });
    const neck = (t) => [0, 0.03 + Math.sin(t * Math.PI) * -0.03 + t * 0.10, -0.32 - t * 0.44];
    for (let i = 0; i < 8; i++) { const a = neck(i / 8), b = neck((i + 1) / 8), r = lerp(0.046, 0.027, i / 7); k.loft([{ c: a, rx: r * 0.85, ry: r * 0.85 }, { c: mix(a, b, 0.8), rx: r * 1.06, ry: r * 1.06 }, { c: b, rx: r * 0.7, ry: r * 0.7 }], i % 4 === 3 ? S.metal : i > 4 ? S.dark : S.main, B.neck, { sides: 9 }); }
    k.armour([[-0.90, 0.118, 0.02, 0.018], [-0.86, 0.132, 0.036, 0.036], [-0.79, 0.135, 0.042, 0.042], [-0.735, 0.13, 0.026, 0.026]], [S.main, S.face, S.main], S.dark, B.head, { sides: 10 });
    k.disc([0, 0.181, -0.825], [0, 1, 0.15], 0.032, S.glow, B.head, 10, 1.5);
    beak(k, [[-0.88, 0.128, 0.016, 0.014], [-1.0, 0.118, 0.010, 0.009], [-1.14, 0.104, 0.001, 0.001]], S.beak, B.head); beak(k, [[-0.88, 0.110, 0.014, 0.010], [-1.0, 0.104, 0.008, 0.006], [-1.12, 0.098, 0.001, 0.001]], S.beak, B.jaw);
    eyes(k, 0.036, 0.142, -0.85, 0.010);
    const J = { S: [0.11, 0.07, -0.14], E: [0.46, 0.09, -0.25], W: [0.88, 0.09, -0.24], H: [1.10, 0.09, -0.14] };
    wings(k, { ...J,
      hand: { n: 9, L: [0.70, 0.46], w: 0.043, a: [14, 80], slots: [S.flight, S.flight, S.flight, S.tip], shape: 'slot', bend: 0.05 },
      arm: { n: 8, L: [0.46, 0.44], w: 0.045, a: [82, 92], slots: [S.flight, S.flight, S.second] },
      near: { n: 5, L: [0.44, 0.34], w: 0.048, a: [92, 96], slots: [S.flight, S.second] }, cover: [0.55, 0.3, [S.main], [S.main, S.second]], r: 0.03 });
    tail(k, { n: 7, L: [0.30, 0.22], w: 0.036, spread: 26, z: 0.32, slots: [S.main, S.flight, S.second] });
    for (const q of [1, -1]) { // legs held straight behind
      k.rod([q * 0.05, -0.05, 0.2], [q * 0.045, -0.055, 0.5], 0.020, 0.012, S.metal, B.legs); k.joint([q * 0.045, -0.055, 0.5], [1, 0, 0], 0.017, B.legs); k.rod([q * 0.045, -0.055, 0.5], [q * 0.035, -0.045, 0.88], 0.010, 0.007, S.dark, B.legs);
      for (const d of [-0.04, 0, 0.04]) k.rod([q * 0.035, -0.045, 0.88], [q * 0.035 + d, -0.05, 1.02], 0.007, 0.002, S.metal, B.legs, 5);
    }
    vents(k, 0.0, 0.40, 0.035, 0.018);
    return { kit: k, pivots: { neck: [0, 0.03, -0.32], head: [0, 0.13, -0.74], jaw: [0, 0.11, -0.86], ...J, tail: [0, 0.02, 0.32], legs: [0, -0.05, 0.2] }, beak: [0, 0.10, -1.14],
      pose: { rate: 1.9, amp: 0.62, dihedral: 0.10, sweep: 0.10, attackSweep: 0.34, scale: 0.94 } };
  },
  // Macaw: big hooked bill, white mask, banded wings, very long tail streamers
  arara() {
    const k = new Kit();
    k.armour([[-0.36, 0.05, 0.07, 0.075], [-0.24, 0.035, 0.115, 0.12], [-0.08, 0.01, 0.135, 0.135], [0.10, 0.0, 0.115, 0.11], [0.26, 0.01, 0.075, 0.07], [0.38, 0.02, 0.045, 0.04]], [S.main, S.main, S.main, S.flight, S.flight], S.second, B.body, { seam: [1, 3] });
    k.loft([{ c: [0, 0.045, -0.30], rx: 0.085, ry: 0.09 }, { c: [0, 0.075, -0.42], rx: 0.09, ry: 0.10 }, { c: [0, 0.095, -0.48], rx: 0.07, ry: 0.08 }], (s, f) => (f > 0.55 && f < 0.95 ? S.second : S.main), B.neck, { sides: 12 });
    k.armour([[-0.68, 0.10, 0.045, 0.055], [-0.62, 0.115, 0.083, 0.092], [-0.52, 0.12, 0.097, 0.103], [-0.43, 0.10, 0.075, 0.085]], [S.main], S.second, B.head, { sides: 14 });
    for (const q of [1, -1]) { k.disc([q * 0.094, 0.105, -0.595], [q, 0.12, -0.42], 0.055, S.face, B.head, 12); for (let i = 0; i < 3; i++) k.rod([q * 0.099, 0.082 - i * 0.012, -0.575], [q * 0.089, 0.080 - i * 0.012, -0.635], 0.0028, 0.0028, S.dark, B.head, 4); k.disc([q * 0.102, 0.122, -0.60], [q, 0.15, -0.4], 0.019, S.dark, B.head); k.disc([q * 0.106, 0.123, -0.602], [q, 0.15, -0.4], 0.013, S.eye, B.head); }
    for (let i = 0; i < 3; i++) k.feather([(i - 1) * 0.03, 0.205, -0.56], [(i - 1) * 0.12, 0.35, 1], [0, 1, 0], 0.16 - Math.abs(i - 1) * 0.03, 0.022, [S.main, S.tip], B.head, { seg: 3 });
    beak(k, [[-0.64, 0.115, 0.055, 0.060], [-0.72, 0.125, 0.046, 0.054], [-0.79, 0.095, 0.034, 0.042], [-0.825, 0.04, 0.020, 0.026], [-0.82, -0.02, 0.003, 0.004]], S.beak, B.head, 10);
    beak(k, [[-0.63, 0.045, 0.045, 0.030], [-0.70, 0.030, 0.036, 0.026], [-0.755, 0.035, 0.012, 0.010]], S.dark, B.jaw, 9);
    const J = { S: [0.12, 0.08, -0.16], E: [0.40, 0.09, -0.29], W: [0.74, 0.09, -0.27], H: [0.95, 0.09, -0.14] };
    wings(k, { ...J,
      hand: { n: 9, L: [0.66, 0.40], w: 0.044, a: [22, 80], slots: [S.flight, S.flight, S.flight, S.tip], bend: 0.10 },
      arm: { n: 8, L: [0.40, 0.40], w: 0.044, a: [82, 92], slots: [S.flight, S.flight, S.tip] },
      near: { n: 4, L: [0.40, 0.34], w: 0.048, a: [92, 98], slots: [S.flight, S.flight, S.tip] }, cover: [0.60, 0.34, [S.second], [S.main]] });
    tail(k, { n: 9, L: [1.02, 0.36], w: 0.034, spread: 13, z: 0.32, lc: 0.8, slots: [S.main, S.flight, S.flight, S.second, S.tip], layers: 2, droop: 0.05 });
    talons(k, -0.08, 0.08, 0.14, 0.06, S.dark); vents(k, -0.035, 0.36, 0.045, 0.022);
    return { kit: k, pivots: { neck: [0, 0.04, -0.32], head: [0, 0.10, -0.46], jaw: [0, 0.06, -0.62], ...J, tail: [0, 0.02, 0.32], legs: [0, -0.08, 0.08] }, beak: [0, 0.03, -0.84],
      pose: { rate: 3.0, amp: 0.66, dihedral: 0.06, sweep: 0.16, attackSweep: 0.42, scale: 1.0 } };
  },
  // Falcon: short and dense, scythe wings, dark hood with moustache, barred tail, intakes
  falcao() {
    const k = new Kit();
    k.armour([[-0.36, 0.03, 0.06, 0.06], [-0.24, 0.02, 0.125, 0.115], [-0.06, 0, 0.145, 0.13], [0.12, 0, 0.115, 0.10], [0.28, 0.01, 0.07, 0.06], [0.40, 0.02, 0.045, 0.035]], [S.main, S.main, S.second, S.main, S.main], [S.face, S.main], B.body, { seam: [2], sides: 12 });
    k.armour([[-0.60, 0.055, 0.035, 0.035], [-0.55, 0.075, 0.074, 0.070], [-0.45, 0.075, 0.086, 0.078], [-0.33, 0.045, 0.085, 0.075]], [S.face, S.face, S.main], [S.metal, S.metal, S.main], B.head, { sides: 12 });
    for (const q of [1, -1]) {
      k.feather([q * 0.074, 0.075, -0.53], [q * 0.12, -1, -0.02], [q, 0, 0], 0.085, 0.022, [S.face], B.head, { seg: 3 }); k.feather([q * 0.05, 0.142, -0.55], [q * 0.35, 0.05, 1], [0, 1, 0], 0.13, 0.022, [S.main], B.head, { seg: 3 }); // moustache, brow
      k.loft([{ c: [q * 0.115, 0.03, -0.27], rx: 0.032, ry: 0.040 }, { c: [q * 0.125, 0.04, -0.12], rx: 0.040, ry: 0.046 }, { c: [q * 0.10, 0.045, 0.08], rx: 0.022, ry: 0.026 }], S.metal, B.body, { sides: 9 }); k.disc([q * 0.115, 0.03, -0.272], [0, 0, -1], 0.026, S.dark, B.body);
    }
    eyes(k, 0.074, 0.088, -0.545, 0.016);
    beak(k, [[-0.58, 0.068, 0.034, 0.034], [-0.635, 0.065, 0.024, 0.027], [-0.665, 0.04, 0.012, 0.016], [-0.665, 0.012, 0.002, 0.003]], S.beak, B.head); beak(k, [[-0.57, 0.036, 0.026, 0.014], [-0.63, 0.032, 0.010, 0.008]], S.beak, B.jaw);
    const J = { S: [0.13, 0.06, -0.18], E: [0.36, 0.07, -0.34], W: [0.70, 0.07, -0.33], H: [0.98, 0.07, -0.12] };
    wings(k, { ...J,
      hand: { n: 10, L: [0.74, 0.30], w: 0.036, a: [36, 84], curve: 0.8, lc: 0.8, slots: [S.flight, S.flight, S.flight, S.tip], bend: 0.16 },
      arm: { n: 8, L: [0.30, 0.30], w: 0.042, a: [86, 94], slots: [S.flight, S.tip] },
      near: { n: 4, L: [0.30, 0.30], w: 0.050, a: [94, 100], slots: [S.flight, S.tip] }, cover: [0.62, 0.36, [S.second], [S.main]], r: 0.034 });
    tail(k, { n: 8, L: [0.46, 0.42], w: 0.034, spread: 12, z: 0.34, slots: [S.main, S.flight, S.main, S.flight, S.main, S.tip], shape: 'round' });
    talons(k, -0.08, 0.10, 0.13, 0.06); vents(k, -0.005, 0.43, 0.036, 0.024);
    return { kit: k, pivots: { neck: [0, 0.03, -0.32], head: [0, 0.05, -0.36], jaw: [0, 0.04, -0.57], ...J, tail: [0, 0.02, 0.34], legs: [0, -0.08, 0.10] }, beak: [0, 0.03, -0.67],
      pose: { rate: 3.8, amp: 0.46, dihedral: 0.04, sweep: 0.20, attackSweep: 0.62, scale: 1.02 } };
  },
  // Eagle: broad plank wings with open fingers, white head with a mane, heavy bill and talons
  aguia() {
    const k = new Kit();
    k.armour([[-0.38, 0.04, 0.08, 0.08], [-0.24, 0.02, 0.145, 0.135], [-0.04, 0, 0.165, 0.15], [0.16, 0, 0.135, 0.12], [0.32, 0.015, 0.085, 0.075], [0.42, 0.025, 0.055, 0.045]], [S.main, S.main, S.second, S.main, S.main], S.main, B.body, { seam: [1, 3] });
    k.loft([{ c: [0, 0.03, -0.30], rx: 0.105, ry: 0.105 }, { c: [0, 0.06, -0.42], rx: 0.098, ry: 0.098 }, { c: [0, 0.08, -0.50], rx: 0.075, ry: 0.075 }], S.face, B.neck, { sides: 12 });
    for (let r = 0; r < 2; r++) for (let i = 0; i < 9; i++) { const a = ((i + r * 0.5) / 9) * 6.2832, x = Math.cos(a), y = Math.sin(a); k.feather([x * 0.085, 0.06 + y * 0.085, -0.45 + r * 0.07], [x * 0.38, y * 0.38, 1], [x, y, 0], 0.17, 0.034, [S.face], B.neck, { seg: 3 }); }
    k.armour([[-0.69, 0.095, 0.045, 0.045], [-0.63, 0.115, 0.078, 0.072], [-0.54, 0.115, 0.086, 0.078], [-0.46, 0.09, 0.07, 0.07]], [S.face], S.face, B.head, { sides: 12 });
    for (const q of [1, -1]) k.feather([q * 0.045, 0.165, -0.675], [q * 0.32, -0.02, 1], [0, 1, 0], 0.17, 0.024, [S.face], B.head, { seg: 3 });
    eyes(k, 0.078, 0.122, -0.632, 0.015);
    beak(k, [[-0.67, 0.105, 0.042, 0.044], [-0.755, 0.105, 0.032, 0.040], [-0.81, 0.075, 0.018, 0.026], [-0.815, 0.025, 0.002, 0.004]], S.beak, B.head, 10); beak(k, [[-0.66, 0.062, 0.032, 0.018], [-0.755, 0.054, 0.014, 0.010]], S.beak, B.jaw);
    const J = { S: [0.14, 0.07, -0.16], E: [0.50, 0.08, -0.28], W: [0.92, 0.08, -0.28], H: [1.14, 0.08, -0.16] };
    wings(k, { ...J,
      hand: { n: 8, L: [0.62, 0.52], w: 0.050, a: [6, 78], slots: [S.flight, S.flight, S.flight, S.tip], shape: 'slot', bend: 0.04 },
      arm: { n: 8, L: [0.52, 0.52], w: 0.052, a: [82, 92], slots: [S.flight, S.flight, S.tip], shape: 'round' },
      near: { n: 5, L: [0.50, 0.40], w: 0.056, a: [92, 96], slots: [S.flight, S.flight, S.tip], shape: 'round' }, cover: [0.56, 0.32, [S.second], [S.main]], r: 0.042 });
    tail(k, { n: 9, L: [0.40, 0.36], w: 0.044, spread: 34, z: 0.36, slots: [S.face, S.face, S.tip], shape: 'round' });
    talons(k, -0.10, 0.10, 0.20, 0.10); vents(k, -0.02, 0.44, 0.045, 0.026);
    return { kit: k, pivots: { neck: [0, 0.03, -0.32], head: [0, 0.08, -0.50], jaw: [0, 0.065, -0.65], ...J, tail: [0, 0.02, 0.36], legs: [0, -0.10, 0.10] }, beak: [0, 0.03, -0.82],
      pose: { rate: 1.7, amp: 0.56, dihedral: 0.10, sweep: 0.06, attackSweep: 0.26, scale: 0.92 } };
  },
  // Shark: it swims in the air. Articulated hull that bends from the gills to the tail, long pectoral fins, a water nozzle in the mouth
  tubarao() {
    const k = new Kit(), body = { sides: 14, lip: 1.05 };
    const sub = (p, back, bone, seam) => k.armour(p, back, S.face, bone, { ...body, seam });
    // hull: each group of plates rides on its own joint
    sub([[-0.98, 0.030, 0.012, 0.010], [-0.88, 0.022, 0.066, 0.036], [-0.74, 0.016, 0.112, 0.066], [-0.58, 0.010, 0.145, 0.104], [-0.44, 0.004, 0.166, 0.136]], [S.main, S.main, S.second, S.main], B.head, []);
    sub([[-0.46, 0.004, 0.162, 0.134], [-0.30, 0, 0.184, 0.164], [-0.10, 0, 0.188, 0.172], [0.08, 0, 0.170, 0.156]], [S.main, S.second, S.main], B.body, [1]);
    k.ball([0, 0, 0.09], 0.135, S.dark, B.body, 12); sub([[0.07, 0, 0.158, 0.146], [0.20, 0.002, 0.142, 0.130], [0.34, 0.006, 0.112, 0.104]], [S.main, S.second], B.spine1, [1]);
    k.ball([0, 0.006, 0.35], 0.088, S.dark, B.spine1, 12); sub([[0.33, 0.006, 0.102, 0.096], [0.45, 0.010, 0.082, 0.078], [0.58, 0.014, 0.056, 0.058]], [S.main, S.second], B.spine2, [1]);
    k.ball([0, 0.014, 0.59], 0.044, S.dark, B.spine2, 10); sub([[0.57, 0.014, 0.050, 0.052], [0.70, 0.018, 0.036, 0.036], [0.84, 0.022, 0.026, 0.040]], [S.main, S.main], B.tail, [1]);
    for (const q of [1, -1]) k.rod([q * 0.060, 0.02, 0.60], [q * 0.034, 0.022, 0.80], 0.010, 0.006, S.metal, B.tail, 6); // tail tendons
    // a fin is a fan of steel blades: root line a-b, first and last direction, lengths
    const fin = (bone, a, b, d0, d1, L0, L1, n, w, face, slots, flex, lap) => {
      for (let i = 0; i < n; i++) {
        const t = n > 1 ? i / (n - 1) : 0, p = mix(a, b, t), o = [0, 1, 2].map((c) => face[c] * i * lap);
        k.feather([p[0] - o[0], p[1] - o[1], p[2] - o[2]], mix(d0, d1, t), face, lerp(L0, L1, Math.pow(t, 0.8)), w, slots, bone, { bend: 0.0, flex, seg: 6, spine: i === 0 || i === 2, ridge: 0.07 });
      }
      k.rod(mix(a, b, -0.04), mix(a, b, 1.04), w * 0.34, w * 0.22, S.metal, bone, 8);
    };
    const blade = [S.main, S.flight, S.flight, S.tip];
    for (const q of [1, -1]) {
      fin(q > 0 ? B.wingR : B.wingL, [q * 0.150, -0.055, -0.27], [q * 0.150, -0.060, -0.04], [q, -0.10, 0.42], [q * 0.62, -0.08, 0.80], 0.72, 0.30, 5, 0.070, [0, 1, 0], blade, [0, 0.7], 0.004);
      k.joint([q * 0.158, -0.058, -0.20], [q, 0, 0], 0.045, q > 0 ? B.wingR : B.wingL);
      fin(q > 0 ? B.pelvicR : B.pelvicL, [q * 0.075, -0.085, 0.22], [q * 0.072, -0.082, 0.31], [q, -0.35, 0.75], [q * 0.5, -0.25, 1], 0.24, 0.14, 3, 0.042, [0, 1, 0], [S.main, S.flight, S.tip], [0, 0.2], 0.003);
      // gills: five lit slits that wrap under the throat; ram jets behind them
      for (let i = 0; i < 5; i++) { const z = -0.425 + i * 0.038, rx = 0.171 + i * 0.0035, ry = 0.142 + i * 0.006, P = (a) => [q * Math.cos(a) * rx, 0.002 + Math.sin(a) * ry, z + Math.sin(a) * 0.02]; for (let j = 0; j < 4; j++) k.rod(P(0.42 - j * 0.33), P(0.42 - (j + 1) * 0.33), 0.0075, 0.0075, S.glow, B.body, 5); }
      k.loft([{ c: [q * 0.165, 0.055, -0.02], rx: 0.026, ry: 0.030 }, { c: [q * 0.172, 0.055, 0.10], rx: 0.036, ry: 0.038 }, { c: [q * 0.158, 0.050, 0.20], rx: 0.024, ry: 0.026 }], S.metal, B.body, { sides: 10 }); k.disc([q * 0.158, 0.050, 0.203], [0, 0, 1], 0.021, S.glow, B.body);
      // eye under a hard brow, nostril, sensor pores under the snout
      k.disc([q * 0.128, 0.040, -0.655], [q, 0.12, -0.42], 0.026, S.dark, B.head, 12); k.disc([q * 0.133, 0.041, -0.658], [q, 0.12, -0.42], 0.0165, S.eye, B.head, 12); k.feather([q * 0.112, 0.068, -0.70], [q * 0.26, 0.05, 1], [q * 0.5, 1, 0], 0.15, 0.022, [S.dark, S.second], B.head, { seg: 3 });
      k.disc([q * 0.056, -0.012, -0.895], [q * 0.4, -1, -0.5], 0.009, S.dark, B.head, 7); for (let i = 0; i < 4; i++) k.disc([q * (0.022 + i * 0.016), -0.0285 - i * 0.006, -0.85 + i * 0.030], [q * 0.2, -1, -0.25], 0.0055, S.glow, B.head, 6);
    }
    // dorsal fins, keel light, tail fin with a long upper lobe
    for (const f of [1, -1]) {
      fin(B.body, [0, 0.155, -0.20], [0, 0.150, 0.02], [0, 1, 0.62], [0, 0.62, 1], 0.38, 0.16, 4, 0.075, [f, 0, 0], blade, [0, 0], 0.0015);
      fin(B.spine2, [0, 0.078, 0.42], [0, 0.072, 0.48], [0, 0.8, 1], [0, 0.5, 1], 0.13, 0.08, 2, 0.032, [f, 0, 0], [S.main, S.tip], [0, 0], 0.001);
      fin(B.caudal, [0, 0.045, 0.80], [0, 0.030, 0.86], [0, 1, 0.72], [0, 0.55, 1], 0.50, 0.20, 4, 0.060, [f, 0, 0], blade, [0, 0], 0.0015);
      fin(B.caudal, [0, 0.005, 0.81], [0, 0.015, 0.86], [0, -1, 0.62], [0, -0.45, 1], 0.32, 0.16, 3, 0.052, [f, 0, 0], blade, [0, 0], 0.0015);
    }
    k.joint([0, 0.022, 0.835], [0, 1, 0], 0.040, B.caudal);
    k.loft([{ c: [0, -0.171, -0.16], rx: 0.016, ry: 0.006 }, { c: [0, -0.178, -0.06], rx: 0.020, ry: 0.007 }, { c: [0, -0.164, 0.04], rx: 0.010, ry: 0.005 }], S.glow, B.body, { sides: 6 });
    // mouth: dark throat with the nozzle, two arcs of steel teeth, hinged jaw
    const arc = (t) => { const a = lerp(-1.25, 1.25, t); return [Math.sin(a) * 0.108, -Math.cos(a) * 0.150 - 0.585]; }; // x, z along the gum
    k.loft([{ c: [0, -0.052, -0.735], rx: 0.045, ry: 0.012 }, { c: [0, -0.066, -0.66], rx: 0.096, ry: 0.022 }, { c: [0, -0.088, -0.53], rx: 0.112, ry: 0.026 }], S.dark, B.head, { sides: 12 });
    k.rod([0, -0.078, -0.62], [0, -0.078, -0.755], 0.024, 0.017, S.metal, B.head, 10); k.rod([0, -0.078, -0.735], [0, -0.078, -0.745], 0.026, 0.026, S.glow, B.head, 10);
    k.loft([{ c: [0, -0.098, -0.725], rx: 0.030, ry: 0.010 }, { c: [0, -0.108, -0.68], rx: 0.080, ry: 0.018 }, { c: [0, -0.122, -0.57], rx: 0.112, ry: 0.024 }, { c: [0, -0.128, -0.46], rx: 0.122, ry: 0.022 }], (i, f) => (f < 0.5 ? S.dark : S.face), B.jaw, { sides: 12 });
    for (let i = 0; i < 15; i++) { const [x, z] = arc((i + 0.5) / 15), h = 0.030 + 0.012 * Math.cos((i / 14 - 0.5) * 3), y = lerp(-0.056, -0.080, Math.abs(i / 7 - 1)); k.rod([x, y, z], [x * 0.96, y - h, z + 0.006], 0.0105, 0.001, S.beak, B.head, 5); if (i < 14) { const [u, v] = arc((i + 1) / 15); k.rod([u * 0.92, y - 0.045, v + 0.012], [u * 0.9, y - 0.045 + h * 0.8, v + 0.014], 0.009, 0.001, S.beak, B.jaw, 5); } }
    return { kit: k, swim: true, pivots: { neck: [0, 0, -0.45], head: [0, 0, -0.45], jaw: [0, -0.115, -0.47], S: [0.150, -0.058, -0.17], pelvic: [0.075, -0.083, 0.24], spine1: [0, 0, 0.09], spine2: [0, 0.006, 0.35], tail: [0, 0.014, 0.59], caudal: [0, 0.022, 0.835] }, beak: [0, -0.078, -0.74],
      pose: { rate: 1.25, amp: 1.0, dihedral: 0.0, sweep: 0.0, attackSweep: 0.30, scale: 1.04 } };
  },
  // Snowy owl: huge round head with a facial dish, broad soft wings with bars, missile pods under them
  coruja() {
    const k = new Kit();
    k.armour([[-0.32, 0.04, 0.12, 0.12], [-0.20, 0.02, 0.165, 0.16], [-0.02, 0, 0.175, 0.165], [0.15, 0, 0.14, 0.13], [0.28, 0.01, 0.09, 0.08], [0.36, 0.02, 0.06, 0.05]], [S.main, S.main, S.second, S.main, S.second], S.face, B.body, { seam: [2] });
    k.armour([[-0.56, 0.085, 0.10, 0.10], [-0.50, 0.095, 0.155, 0.145], [-0.40, 0.095, 0.172, 0.16], [-0.29, 0.07, 0.14, 0.135], [-0.24, 0.05, 0.10, 0.10]], [S.main, S.main, S.second, S.main], [S.face, S.main], B.head, { sides: 16 });
    for (const q of [1, -1]) { // dish, lenses with a lit iris
      for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.2832, x = Math.cos(a), y = Math.sin(a); k.feather([q * 0.066 + x * 0.034, 0.095 + y * 0.034, -0.565], [x, y, 0.45], [0, 0, -1], 0.075, 0.018, [S.face, S.second], B.head, { seg: 3, shape: 'round' }); }
      k.rod([q * 0.066, 0.10, -0.55], [q * 0.066, 0.10, -0.595], 0.047, 0.040, S.dark, B.head, 12); k.disc([q * 0.066, 0.10, -0.597], [0, 0, -1], 0.034, S.eye, B.head, 12); k.disc([q * 0.066, 0.10, -0.60], [0, 0, -1], 0.014, S.dark, B.head, 10);
      k.feather([q * 0.07, 0.215, -0.50], [q * 0.35, 0.5, 1], [0, 1, 0], 0.13, 0.026, [S.main, S.tip], B.head, { seg: 3 });
      // pods, two missiles each
      const x = q * 0.30, b = q > 0 ? B.wingR : B.wingL; k.loft([{ c: [x, -0.02, -0.30], rx: 0.058, ry: 0.036 }, { c: [x, -0.02, -0.02], rx: 0.062, ry: 0.040 }, { c: [x, -0.015, 0.06], rx: 0.04, ry: 0.026 }], S.metal, b, { sides: 10 }); k.rod([x, 0.0, -0.14], [x, 0.07, -0.14], 0.016, 0.016, S.dark, b);
      for (const d of [-0.026, 0.026]) { k.rod([x + d, -0.02, -0.34], [x + d, -0.02, -0.30], 0.004, 0.021, S.tip, b, 8); k.disc([x + d, -0.018, 0.063], [0, 0, 1], 0.016, S.glow, b); }
    }
    beak(k, [[-0.56, 0.062, 0.024, 0.030], [-0.61, 0.045, 0.016, 0.022], [-0.615, 0.01, 0.002, 0.003]], S.beak, B.head); beak(k, [[-0.555, 0.028, 0.018, 0.012], [-0.595, 0.018, 0.006, 0.005]], S.beak, B.jaw);
    const bars = [S.flight, S.tip, S.flight, S.tip, S.flight, S.tip, S.flight], J = { S: [0.15, 0.08, -0.12], E: [0.47, 0.09, -0.24], W: [0.84, 0.09, -0.23], H: [1.02, 0.09, -0.13] };
    wings(k, { ...J,
      hand: { n: 8, L: [0.56, 0.48], w: 0.056, a: [18, 80], slots: bars, shape: 'round', bend: 0.05 },
      arm: { n: 8, L: [0.48, 0.48], w: 0.054, a: [82, 92], slots: bars, shape: 'round' },
      near: { n: 4, L: [0.46, 0.38], w: 0.062, a: [92, 98], slots: bars, shape: 'round' }, cover: [0.55, 0.32, [S.main, S.second, S.main], [S.main]], r: 0.04 });
    tail(k, { n: 8, L: [0.30, 0.26], w: 0.046, spread: 28, z: 0.31, slots: [S.flight, S.tip, S.flight, S.tip, S.flight], shape: 'round' });
    talons(k, -0.12, 0.06, 0.12, 0.06, S.main); vents(k, -0.01, 0.385, 0.045, 0.024);
    return { kit: k, pivots: { neck: [0, 0.03, -0.3], head: [0, 0.07, -0.30], jaw: [0, 0.03, -0.555], ...J, tail: [0, 0.02, 0.31], legs: [0, -0.12, 0.06] }, beak: [0, 0.03, -0.62],
      pose: { rate: 2.0, amp: 0.60, dihedral: 0.08, sweep: 0.08, attackSweep: 0.28, scale: 0.98 } };
  },
};
export const BIRD_OF = { japao: 'grou', brasil: 'arara', italia: 'falcao', eua: 'aguia', noruega: 'tubarao', russia: 'coruja' };
export function buildBird(bike) {
  const b = (BIRDS[BIRD_OF[bike]] || BIRDS.grou)();
  return { ...b, geometry: b.kit.geometry(), kit: undefined };
}
