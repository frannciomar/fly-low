// Clip-ons, controls, gloved hands and jacket sleeves. Everything is modelled for the RIGHT side:
// +X runs outwards along the grip, -Z forward, +Y up, origin at the grip centre. Left is mirrored.
import * as THREE from 'three';
import { V, lerp, smooth, grid, sweep, lathe, blob, Batch } from './geo.js';
import { GUN, GOLD } from './chassis.js';
import { SLOT } from './themes.js';

const GLOVE = { slot: SLOT.hand }, GLOVE2 = { slot: SLOT.cuff }, ACC = { slot: SLOT.glove }, PAD = { slot: SLOT.pads };
const X90 = [0, Math.PI / 2, 0]; // lathe axis (+Z) -> +X

export function buildControls(b, right) {
  b.add('metal', sweep([[-0.135, 0, 0], [0.07, 0, 0]], { r: 0.011, side: V(0, 1, 0), seg: 2, rad: 16 }), null, 0x26282c);
  // switch block: two-piece housing with a parting line
  const block = (x, w) => b.add('satin', sweep([[x - w / 2, 0.001, 0], [x + w / 2, 0.001, 0]], { r: [0.0205, 0.0235], side: V(0, 1, 0), n: 3.6, seg: 2, rad: 28, cap: 'flat' }), null, 0x1a1b1f);
  block(-0.0745, 0.012); block(-0.0905, 0.0175);
  // buttons on the rider-facing side (+Z) and top
  const btn = (x, y, z, rx, ry, c, rot = 0) => {
    b.add('satin', blob(rx + 0.0016, ry + 0.0016, 0.0022, { n: 5, m: 4, nu: 14, nv: 4 }), { p: [x, y, z - 0.0012], r: [rot, 0, 0] }, 0x08090a);
    b.add('satin', blob(rx, ry, 0.0036, { n: 4.5, m: 3, nu: 14, nv: 5 }), { p: [x, y, z], r: [rot, 0, 0] }, c);
  };
  const T = -0.95; // facing up-back
  if (right) {
    btn(-0.0905, 0.0205, 0.0125, 0.0062, 0.0055, ACC, T);
    btn(-0.0905, 0.010, 0.0232, 0.0055, 0.0038, 0x3a3d43, -0.35);
    btn(-0.0905, -0.003, 0.0245, 0.0055, 0.0038, 0x202227, 0);
    btn(-0.0745, 0.012, 0.0222, 0.0032, 0.0045, 0xd8d8d4, -0.45);
  } else {
    btn(-0.0905, 0.0205, 0.0125, 0.0066, 0.0048, 0x3a3d43, T);
    btn(-0.0905, 0.0095, 0.0232, 0.0062, 0.0036, 0xd98a10, -0.35);
    btn(-0.0905, -0.0035, 0.0245, 0.0058, 0.0045, 0x24262b, 0);
    btn(-0.0745, 0.012, 0.0222, 0.0032, 0.0045, { slot: SLOT.fork }, -0.45);
  }
  // radial master cylinder / clutch perch
  b.add('metal', sweep([[-0.116, 0, 0], [-0.105, 0, 0]], { r: 0.0165, side: V(0, 1, 0), seg: 2, rad: 24, cap: 'flat' }), null, 0x1b1c1f);
  b.add('metal', sweep([[-0.112, 0.002, -0.012], [-0.108, 0.004, -0.03], [-0.098, 0.003, -0.048]], { r: (t) => [lerp(0.012, 0.008, t), lerp(0.010, 0.0075, t)], side: V(1, 0, 0), seg: 12, rad: 16, n: 3 }), null, 0x222428);
  if (right) {
    b.add('metal', sweep([[-0.104, 0.002, -0.048], [-0.132, 0.001, -0.040]], { r: [0.0095, 0.0095], side: V(0, 1, 0), seg: 4, rad: 20, cap: 'flat' }), null, 0x2c2e33);
    b.add('metal', sweep([[-0.132, 0.001, -0.040], [-0.140, 0.001, -0.0375]], { r: 0.0062, side: V(0, 1, 0), seg: 2, rad: 6, cap: 'flat' }), null, GOLD);
    // tall milky reservoir standing beside the instruments
    const p = [-0.110, 0.066, -0.052]; b.tag = 'reservoir';
    b.add('metal', sweep([[-0.112, 0.004, -0.03], [-0.114, 0.022, -0.042], [-0.110, 0.05, -0.052]], { r: 0.0045, side: V(1, 0, 0), seg: 8, rad: 8 }), null, GUN);
    b.add('satin', lathe([[0, -0.021], [0.013, -0.021], [0.0165, -0.018], [0.0185, 0.0], [0.0185, 0.004]], 30), { p, r: [-Math.PI / 2, 0, 0] }, 0xa88a4c);
    b.add('satin', lathe([[0.0185, 0.003], [0.019, 0.014]], 30), { p, r: [-Math.PI / 2, 0, 0] }, 0xc9c4b4);
    b.add('satin', grid((u, v, o) => {
      const a = u * Math.PI * 2, k = [[0.0215, 0], [0.0218, 0.0085], [0.0204, 0.0105], [0.0145, 0.0108], [0.0137, 0.0096], [0, 0.0096]][Math.round(v * 5)];
      const r = k[0] * (1 + (k[0] > 0.016 ? 0.035 * Math.sign(Math.sin(a * 16)) : 0)); o.set(Math.cos(a) * r, Math.sin(a) * r, k[1]);
    }, 64, 5, { wrap: true }), { p: [p[0], p[1] + 0.013, p[2]], r: [-Math.PI / 2, 0, 0] }, 0x4a4d53); b.tag = null;
  } else {
    b.add('metal', lathe([[0.0085, -0.006], [0.0085, 0.006], [0.007, 0.0075], [0.004, 0.0075]], 20), { p: [-0.122, 0.004, -0.03], r: X90 }, GOLD);
  }
  // bar-end weight with lever guard
  b.add('metal', lathe([[0.0165, 0.066], [0.0175, 0.068], [0.0175, 0.084], [0.0155, 0.0875], [0.006, 0.088], [0.005, 0.085], [0, 0.085]], 32), { r: X90 }, ACC);
  b.add('metal', sweep([[0.077, 0, -0.012], [0.081, -0.001, -0.045], [0.072, -0.003, -0.074], [0.05, -0.005, -0.088]], { r: (t) => [lerp(0.007, 0.0035, t), 0.005], side: V(0, 1, 0), seg: 18, rad: 10, n: 3 }), null, 0x1a1b1e);
}

export function leverGeometry() { // pivot at the origin
  const b = new Batch();
  b.add('metal', sweep([[-0.004, 0, 0.004], [0.012, 0, -0.010], [0.036, 0, -0.0195], [0.07, 0, -0.0215], [0.105, -0.001, -0.0195], [0.142, -0.002, -0.013]], {
    r: (t) => [0.0062 - 0.0012 * Math.sin(t * Math.PI), lerp(0.0066, 0.0042, t)], side: V(0, 1, 0), n: 2.8, seg: 24, rad: 10,
  }), null, 0x2e3136);
  b.add('metal', blob(0.0062, 0.0062, 0.0062, { n: 2, m: 2, nu: 14, nv: 8 }), { p: [0.146, -0.002, -0.012] }, 0x2e3136);
  b.add('metal', lathe([[0.0085, -0.007], [0.0085, 0.007], [0.0072, 0.0082], [0, 0.0082]], 20), { r: [-Math.PI / 2, 0, 0] }, 0x1b1c1f);
  b.add('metal', lathe([[0.0042, 0.008], [0.0042, 0.0105], [0, 0.0105]], 6, 0.3), { r: [-Math.PI / 2, 0, 0] }, GOLD);
  b.add('metal', lathe([[0.0065, -0.004], [0.0065, 0.004], [0, 0.0048]], 18), { p: [0.017, 0.001, 0.0005], r: X90 }, ACC);
  return b.map.get('metal');
}
export const LEVER_AT = [-0.098, 0.003, -0.0505];

export function buildGrip(b) {
  b.add('rubber', sweep([[-0.064, 0, 0], [0.066, 0, 0]], { r: (t) => { const q = 0.0163 + 0.0012 * Math.pow(Math.abs(t * 2 - 1), 8); return [q, q]; }, side: V(0, 1, 0), seg: 10, rad: 20 }), null, 0x1b1c1e);
  b.add('rubber', lathe([[0.016, -0.069], [0.0212, -0.068], [0.0212, -0.0655], [0.0165, -0.0635]], 28), { r: X90 }, 0x1b1c1e);
}

// ---- hand ----
const FINGERS = [ // x at knuckle, x on grip, radius, length factor
  { x: -0.0365, gx: -0.0395, r: 0.0106, l: 0.97 }, { x: -0.0125, gx: -0.0135, r: 0.0111, l: 1.04 },
  { x: 0.0115, gx: 0.0120, r: 0.0106, l: 1.0 }, { x: 0.0335, gx: 0.0355, r: 0.0094, l: 0.9 },
];
const wrapPath = (f) => { const l = f.l, x = (t) => lerp(f.x, f.gx, t); return [[x(0), 0.0325, 0.024], [x(0.2), 0.0385, 0.0], [x(0.5), 0.0335 * l, -0.0225 * l], [x(0.8), 0.010, -0.0345 * l], [x(1), -0.0145, -0.0275 * l], [x(1), -0.0255, -0.008]]; };
const reachPath = (f) => { const l = f.l, x = (t) => lerp(f.x, f.gx, t); return [[x(0), 0.0325, 0.024], [x(0.2), 0.0405, -0.002], [x(0.5), 0.0365, -0.033 * l], [x(0.8), 0.021, -0.066 * l], [x(1), 0.000, -0.0835 * l], [x(1), -0.0125, -0.074 * l]]; };

function finger(f, path, pads) {
  const sleeve = sweep(path, {
    r: (t) => {
      const j = 0.0009 * (Math.exp(-Math.pow((t - 0.47) / 0.05, 2)) + Math.exp(-Math.pow((t - 0.76) / 0.05, 2)));
      const q = f.r * lerp(1.06, 0.82, t) + j; return [q, q * 0.97];
    },
    side: V(1, 0, 0), seg: 26, rad: 13, n: 2.3,
    disp: (t, phi) => -0.00055 * Math.pow(Math.max(0, Math.cos((t - 0.47) * 46)), 6) * (Math.abs(t - 0.47) < 0.11 ? 1 : 0) - 0.0007 * Math.exp(-Math.pow((Math.abs(Math.cos(phi)) - 0.97) / 0.02, 2)),
  });
  if (!pads) return [sleeve, null];
  // moulded protector on the first phalanx (upper side is -N because the sweep heads forward)
  const c = new THREE.CatmullRomCurve3(path.map((q) => V(...q)));
  const pad = (t0, t1, w, h) => grid((u, v, o) => {
    const t = lerp(t0, t1, v), T = c.getTangent(t), X = V(1, 0, 0).addScaledVector(T, -T.x).normalize(), U = X.clone().cross(T);
    const a = (u * 2 - 1), e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(v * 2 - 1), 4)), 0.5), ang = a * w * (0.75 + 0.25 * e);
    const rr = f.r * lerp(1.06, 0.82, t) + (h * e * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(a), 4)), 0.5) - 0.0008);
    c.getPoint(t, o).addScaledVector(X, Math.sin(ang) * rr).addScaledVector(U, Math.cos(ang) * rr);
  }, 8, 8);
  return [sleeve, [pad(0.20, 0.40, 0.70, 0.0026)]];
}

function morphMesh(geos, mat) { // geos: [Batch-prepped base, reach]
  const [a, b] = geos;
  a.morphAttributes.position = [b.attributes.position]; a.morphAttributes.normal = [b.attributes.normal];
  a.morphTargetsRelative = false;
  const m = new THREE.Mesh(a, mat); m.morphTargetInfluences = [0]; m.frustumCulled = false;
  return m;
}

/** Index + middle finger; morph 0 reaches for the lever. */
export function buildReachFingers(root, group, mats) {
  const make = (path) => {
    const b = new Batch(root);
    FINGERS.slice(0, 2).forEach((f) => { const [s, p] = finger(f, path(f), true); b.add('glove', s, null, GLOVE); b.add('satin', p[0], null, GLOVE); });
    const g = new THREE.Group(); b.build(g, mats); return g.children.map((c) => c.geometry);
  };
  const w = make(wrapPath), r = make(reachPath);
  const meshes = [morphMesh([w[0], r[0]], mats.glove), morphMesh([w[1], r[1]], mats.satin)];
  meshes.forEach((m) => group.add(m));
  return meshes;
}

export function buildHand(b) {
  FINGERS.slice(2).forEach((f) => { const [s, p] = finger(f, wrapPath(f), true); b.add('glove', s, null, GLOVE); b.add('satin', p[0], null, GLOVE); });
  // thumb hooks under the grip beside the switch block
  b.add('glove', sweep([[-0.022, 0.020, 0.058], [-0.040, 0.017, 0.040], [-0.0535, 0.011, 0.0215], [-0.0545, -0.004, 0.0195], [-0.047, -0.019, 0.013]], { r: (t) => { const q = lerp(0.0155, 0.0102, t) + 0.0008 * Math.exp(-Math.pow((t - 0.58) / 0.07, 2)); return [q, q * 0.93]; }, side: V(0.4, 1, 0), seg: 22, rad: 13, n: 2.3 }), null, GLOVE);
  b.add('glove', blob(0.0150, 0.0125, 0.027, { n: 2.3, m: 2.3, nu: 16, nv: 10 }), { p: [-0.0335, 0.0165, 0.0455], r: [0.05, 0.45, 0.35] }, GLOVE); // web between thumb and palm
  // back of the hand, tendons and knuckle rise
  const body = sweep([[0.004, 0.004, 0.118], [0.001, 0.013, 0.094], [-0.002, 0.021, 0.066], [-0.002, 0.0265, 0.04], [-0.0015, 0.0285, 0.018], [-0.001, 0.0285, -0.001]], {
    r: (t) => [lerp(0.0285, 0.0475, smooth(0, 0.62, t)) - 0.002 * smooth(0.8, 1, t), lerp(0.0215, 0.0125, smooth(0.1, 0.95, t))],
    side: V(1, 0, 0), seg: 28, rad: 34, n: 2.7,
    disp: (t, phi, c, s) => {
      if (s > 0) return 0; // N points down here, so s < 0 is the back of the hand
      const x = c * 0.0465; let d = 0;
      for (const f of FINGERS) d += Math.exp(-Math.pow((x - f.x) / 0.0062, 2));
      return d * (0.0042 * smooth(0.55, 0.92, t) + 0.0012 * smooth(0.2, 0.5, t)) * -s - 0.0007 * Math.pow(Math.max(0, Math.cos(t * 60)), 8) * (t > 0.2 && t < 0.36 ? 1 : 0);
    },
  });
  b.add('glove', body, null, GLOVE);
  // hard knuckle guard
  b.add('carbon', grid((u, v, o) => {
    const a = u * 2 - 1, w = v * 2 - 1, e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(a), 5)), 0.5) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(w), 4)), 0.5);
    const x = a * 0.0435 * (1 - 0.06 * w), lip = Math.pow(e, 0.45); let k = 0;
    for (const f of FINGERS) k += Math.exp(-Math.pow((x - f.x) / 0.0075, 2));
    o.set(x - 0.0015, 0.0352 + 0.0088 * lip + 0.0035 * e + k * 0.0032 * e - 0.013 * Math.pow(Math.abs(a), 3.2) - 0.0025 * w * w - 0.0015 * w, 0.0195 - w * 0.0165 + 0.004 * a * a);
  }, 36, 9, { toward: V(0, 9, 3) }));
  // vented plate on the metacarpals and a coloured chevron
  b.add('satin', grid((u, v, o) => {
    const a = u * 2 - 1, e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(a), 6)), 0.5) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(v * 2 - 1), 6)), 0.5);
    o.set(a * lerp(0.026, 0.033, v), lerp(0.0335, 0.0402, v) + 0.0058 * Math.pow(e, 0.5) - 0.0075 * a * a + 0.0012 * Math.sin(v * 38) * e, lerp(0.074, 0.040, v) + 0.006 * Math.abs(a));
  }, 14, 26, { toward: V(0, 9, 3) }), null, 0x131417);
  // wrist strap with its buckle; the gauntlet itself belongs to the forearm, so the wrist can bend
  const w = V(...WRIST), d = V(0.011, -0.004, 0.024).normalize();
  b.add('satin', sweep([w.clone().addScaledVector(d, -0.013), w.clone().addScaledVector(d, 0.004)], { r: [0.0342, 0.0282], side: V(1, 0, 0), seg: 2, rad: 28, n: 2.3, cap: 'flat' }), null, 0x101114);
  b.add('satin', blob(0.0105, 0.0032, 0.0062, { n: 5, m: 5 }), { p: [0.004, 0.0372, 0.0985], r: [0.2, 0.3, 0] }, ACC);
  b.add('metal', blob(0.0036, 0.0016, 0.0044, { n: 5, m: 5, nu: 10, nv: 4 }), { p: [0.0125, 0.0365, 0.0975], r: [0.2, 0.3, -0.12] }, 0xb9bdc2);
}

export const WRIST = [0.007, 0.0075, 0.104], ELBOW = [0.17, -0.075, 0.39];
/** Forearm, separate from the hand so it can follow the rider's elbow. */
export function buildArm(b) {
  b.add('glove', blob(0.0325, 0.0268, 0.031, { n: 2.3, m: 2, nu: 26, nv: 12 }), { p: WRIST }, GLOVE); // wrist joint
  // gauntlet: starts at the strap, flares over the sleeve, piped at the edge
  const cuff = [WRIST, [0.014, 0.0045, 0.122], [0.024, 0.0002, 0.144], [0.037, -0.0052, 0.170]], cr = (t) => [lerp(0.0330, 0.0475, Math.pow(t, 1.3)), lerp(0.0272, 0.0410, Math.pow(t, 1.3))];
  b.add('glove', sweep(cuff, { r: cr, side: V(1, 0, 0), seg: 16, rad: 30, n: 2.3, cap: false, disp: (t, phi) => 0.0010 * Math.sin(t * 26 + Math.sin(phi * 2)) * t }), null, GLOVE2);
  const cc = new THREE.CatmullRomCurve3(cuff.map((q) => V(...q))), end = cc.getPoint(1), dir = cc.getTangent(1);
  b.add('satin', sweep([end.clone().addScaledVector(dir, -0.0035), end.clone().addScaledVector(dir, 0.0015)], { r: [0.0482, 0.0417], side: V(1, 0, 0), seg: 2, rad: 30, n: 2.3, cap: 'flat' }), null, ACC);
  const arm = [[0.021, 0.001, 0.138], [0.045, -0.007, 0.185], [0.080, -0.022, 0.245], [0.122, -0.044, 0.315], [0.17, -0.075, 0.39]];
  const ar = (t) => [lerp(0.0365, 0.060, t), lerp(0.0305, 0.054, t)];
  b.add('textile', sweep(arm, {
    r: ar, side: V(1, 0, 0), seg: 38, rad: 28, n: 2.2, cap: false,
    disp: (t, phi) => (0.0034 * Math.sin(t * 34 + Math.sin(phi * 2 + t * 5) * 1.5) * Math.exp(-t * 2.2) + 0.0022 * Math.sin(phi * 3 + t * 13) * t) * smooth(0.10, 0.24, t),
  }), null, { slot: SLOT.sleeve });
  const ac = new THREE.CatmullRomCurve3(arm.map((q) => V(...q)));
  const panel = (t0, t1, a0, a1, h, key, col) => b.add(key, grid((u, v, o) => {
    const t = lerp(t0, t1, v), T = ac.getTangent(t), X = V(1, 0, 0).addScaledVector(T, -T.x).normalize(), U = T.clone().cross(X);
    const e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u * 2 - 1), 6)), 0.5) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(v * 2 - 1), 8)), 0.5);
    const g = lerp(a0, a1, u), [ra, rb] = ar(t), k = h * e + 0.0012;
    ac.getPoint(t, o).addScaledVector(X, Math.sin(g) * (ra + k)).addScaledVector(U, Math.cos(g) * (rb + k));
  }, 10, 16, { flip: true }), null, col);
  panel(0.22, 0.85, -0.55, 0.55, 0.0065, 'satin', PAD);
  panel(0.15, 1, 0.72, 0.92, 0.0022, 'textile', ACC);
  panel(0.15, 1, -0.92, -0.72, 0.0022, 'textile', ACC);
}
