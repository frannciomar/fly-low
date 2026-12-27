// Fairing, windshield, instrument nacelle, tank. All in camera space (rider's eye at 0,0,0).
import * as THREE from 'three';
import { V, lerp, clamp, smooth, grid, sweep, lathe, blob, plate, roundRectPts, loopTube } from './geo.js';
import { SLOT } from './themes.js';
import { D as MODEL } from './designs.js';

export const RED = { slot: SLOT.accent }, BODY = { slot: SLOT.body }, BODY2 = { slot: SLOT.tank }, BLUE = { slot: SLOT.fork }, BLACK = 0x17181b, DARK = 0x0c0d0f, GUN = 0x4a4d52, SILVER = 0xb9bdc2, GOLD = 0xc08a35, WHITE = 0xe8e8e4;
export const TFT_W = 0.28, TFT_H = 0.175;

// Lower/side rim of the screen, where glass meets fairing. u in [-1, 1].
const narrow = (c) => 1 + (MODEL.glass.w - 1) * 1.5 * Math.sqrt(Math.max(0, c)); // the ends stay on the fairing
const curve = (fn) => { // smooth, or drawn with flat panes between a few knots
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  return (u, o) => { const n = MODEL.glass.facet; if (!n) return fn(u, o); const k = clamp((u + 1) / 2) * n, i = Math.min(n - 1, Math.floor(k)); fn(i / n * 2 - 1, p); fn((i + 1) / n * 2 - 1, q); return o.lerpVectors(p, q, k - i); };
};
const rim = curve((u, o) => {
  const a = u * 1.54, c = Math.cos(a);
  return o.set(0.228 * Math.sin(a) * narrow(c), -0.142 - MODEL.glass.base * c, -0.54 - 0.44 * Math.pow(c, 0.85));
});
const top = curve((u, o) => {
  const a = u * 1.54, c = Math.cos(a), G = MODEL.glass;
  return o.set(0.216 * Math.sin(a) * narrow(c), -0.134 + G.h * Math.pow(c, G.sq), -0.55 - G.rake * c);
});
const EYE = { toward: V(0, 0, 0) };
const A = V(0, 0, 0), B = V(0, 0, 0), C = V(0, 0, 0), D = V(0, 0, 0), E = V(0, 0, 0), F = V(0, 0, 0);
export function glassPoint(u, v, o) {
  rim(u, A); top(u, B);
  const c = Math.cos(u * 1.54), bubble = MODEL.glass.bubble * Math.exp(-u * u * 9);
  C.copy(A).add(B).multiplyScalar(0.5); C.y += 0.055 * c + bubble; C.z -= 0.03 * c; C.x *= 1.05;
  const i = 1 - v;
  return o.set(0, 0, 0).addScaledVector(A, i * i).addScaledVector(C, 2 * i * v).addScaledVector(B, v * v);
}

/** Outer skin of the fairing: q = 0 nose .. 1 beside the rider, w = 0 screen rim .. 1 lower edge. */
export function cheekPoint(sd, q, w, o) {
  const a = q * sd * 1.54, s = Math.pow(Math.abs(Math.sin(a)), 0.7);
  rim(q * sd, o);
  const K = MODEL.skin, ridge = w < K.at ? w / K.at : (1 - w) / (1 - K.at); // hard shoulder line instead of a rounded cheek
  o.y += Math.sin(Math.min(1, w * 5) * Math.PI / 2) * 0.007 - 0.045 * w - 0.17 * w * w + K.ridge * ridge * s;
  o.x += sd * (Math.pow(w, 0.9) * 0.075 * s + (0.016 * ridge + K.belly * Math.sin(Math.PI * w)) * Math.abs(Math.sin(a)));
  o.z += 0.07 * w - 0.10 * w * Math.cos(a);
  return o;
}
const COLLAR = [0.150, -0.262, -0.590]; // where the shelf meets the instruments, at the rider's side
/** Lining between the outer skin and the instruments: closes the fairing towards the rider. u inner .. outer, v top .. bottom. */
export function liningPoint(sd, u, v, o) {
  cheekPoint(sd, 1, v, B);
  if (v < 0.40) { const w = v / 0.40; rim(sd, A); A.lerp(C.set(sd * COLLAR[0], COLLAR[1], COLLAR[2]), w); A.y -= 0.045 * Math.sin(w * Math.PI); }
  else { const w = (v - 0.40) / 0.60; A.set(sd * lerp(COLLAR[0], 0.186, w), lerp(COLLAR[1], -0.392, w), lerp(COLLAR[2], -0.500, w) - 0.012 * Math.sin(w * Math.PI)); }
  o.lerpVectors(A, B, u);
  const e = Math.sin(Math.PI * Math.pow(u, 1.5)) * Math.sin(Math.PI * Math.pow(v, 0.8)) ** 0.8 || 0;
  o.z -= 0.050 * e; o.x += sd * 0.022 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v); return o;
}

// pressed relief of the lining, one per machine: metres along the view
const RELIEF = {
  louvre: (u, v) => smooth(0.52, 0.58, v) * smooth(0.90, 0.84, v) * smooth(0.12, 0.2, u) * smooth(0.88, 0.8, u) * 0.0075 * (((v - 0.52) * 18.5) % 1 - 0.5),
  feather: (u, v) => { const f = (v * 6) % 1; return 0.0150 * (f < 0.76 ? f / 0.76 : (1 - f) / 0.24) * smooth(0.0, 0.14, u) * smooth(1, 0.86, u); },
  smooth: (u, v) => 0.004 * Math.sin(v * 7) * Math.sin(u * Math.PI),
  duct: (u, v) => { const d = Math.hypot((u - 0.50) / 0.30, (v - 0.70) / 0.17); return -0.042 * smooth(1, 0.62, d) + 0.004 * smooth(1.35, 1.0, d) * smooth(0.9, 1, d); },
  facet: (u, v) => 0.026 * (0.5 - Math.abs(((u * 1.5 + v * 2) % 1) - 0.5)) + 0.016 * Math.abs(((v * 3 - u * 1.2 + 3) % 1) - 0.5),
  plate: (u, v) => { const n = (x, c, w = 0.018) => Math.exp(-(((x - c) / w) ** 2)); return 0.006 * smooth(0.06, 0.09, u) * smooth(0.95, 0.92, u) - 0.007 * Math.max(n(u, 0.5, 0.034) * (v > 0.45 ? 1 : 0), n(v, 0.4583), n(v, 0.7083)); },
};
/** Colour field laid on the tank: four corners in (across, along), or a closed outline. */
function graphic(b, sd, { c, q, poly }) {
  const colour = { slot: SLOT[c] }, lift = 0.0013;
  if (poly) { const n = poly.length, m = poly.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]); b.add('paint', grid((u, v, o) => { const k = u * n, i = Math.floor(k) % n, p = poly[i], r = poly[(i + 1) % n], f = k - Math.floor(k); tankPoint(sd * lerp(m[0], lerp(p[0], r[0], f), v), lerp(m[1], lerp(p[1], r[1], f), v), o, lift); }, n * 3, 5, { wrap: true, toward: EYE.toward }), null, colour); return; }
  b.add('paint', grid((u, v, o) => tankPoint(sd * lerp(lerp(q[0][0], q[1][0], u), lerp(q[3][0], q[2][0], u), v), lerp(lerp(q[0][1], q[1][1], u), lerp(q[3][1], q[2][1], u), v), o, lift), 12, 24, EYE), null, colour);
}

export function buildFairing(b) {
  const A0 = MODEL.skin.at, A1 = A0 + 0.035, relief = RELIEF[MODEL.lining];
  for (const sd of [-1, 1]) {
    const out = { toward: V(sd * 1.6, 0.9, 0.1) };
    const cheek = (v0, v1) => (u, v, o) => cheekPoint(sd, lerp(0.1, 1, u), lerp(v0, v1, v), o);
    b.add('paint', grid(cheek(0, A0), 28, 10, out), null, BODY);
    b.add('paint', grid(cheek(A0, A1), 28, 1, out), null, RED);
    b.add('paint', grid(cheek(A1, 0.86), 28, 8, out), null, BODY);
    b.add('paint', grid(cheek(0.86, 1), 28, 3, out), null, { slot: SLOT.under });
    // lining: satin panel with pressed louvres, a carbon insert and quarter-turn fasteners
    b.add('satin', grid((u, v, o) => { liningPoint(sd, u, v, o); o.z += relief(u, v); }, 22, 48, EYE), null, MODEL.id === 'japao' ? 0x1c1e22 : { slot: SLOT.under });
    if (['louvre', 'smooth', 'feather'].includes(MODEL.lining)) b.add('carbon', grid((u, v, o) => { liningPoint(sd, lerp(0.36, 0.86, u), lerp(0.20, 0.43, v), o); o.z += 0.0028 * Math.pow(Math.sin(u * Math.PI) * Math.sin(v * Math.PI), 0.3) + (MODEL.lining === 'feather' ? 0.007 : 0); o.y += 0.0008; }, 14, 8, EYE));
    if (MODEL.lining === 'duct') { // ram-air intake: ringed mouth over a dark mesh
      const ring = (k, dz) => Array.from({ length: 24 }, (_, i) => { const a = i / 24 * Math.PI * 2, o = V(0, 0, 0); liningPoint(sd, 0.50 + Math.cos(a) * 0.30 * k, 0.70 + Math.sin(a) * 0.17 * k, o); o.z += dz; return o; });
      b.add('paint', sweep(ring(1, 0.004), { r: 0.0040, side: V(0, 0, 1), seg: 48, rad: 8, closed: true, cap: false }), null, RED);
      b.add('satin', grid((u, v, o) => { const a = u * Math.PI * 2, k = 0.72 * v; liningPoint(sd, 0.50 + Math.cos(a) * 0.30 * k, 0.70 + Math.sin(a) * 0.17 * k, o); o.z += relief(0.50 + Math.cos(a) * 0.30 * k, 0.70 + Math.sin(a) * 0.17 * k) + 0.0015 + 0.0016 * Math.sin(k * 60); }, 30, 14, { wrap: true, toward: EYE.toward }), null, 0x08090a);
    }
    for (const [u, v] of MODEL.lining === 'plate' ? [[0.14, 0.51], [0.45, 0.51], [0.60, 0.51], [0.90, 0.51], [0.14, 0.68], [0.45, 0.68], [0.60, 0.68], [0.90, 0.68], [0.16, 0.76], [0.45, 0.76], [0.60, 0.76], [0.88, 0.76], [0.20, 0.93], [0.82, 0.92]] : [[0.16, 0.53], [0.86, 0.53], [0.20, 0.93], [0.82, 0.92]]) {
      liningPoint(sd, u, v, D); b.add('metal', lathe([[0, 0.0012], [0.0030, 0.0012], [0.0034, 0.0026], [0.0056, 0.0022], [0.0064, 0.0002], [0.0064, -0.004]], 16), { p: [D.x, D.y, D.z + 0.001 + relief(u, v)], r: [-0.55, sd * -0.35, 0] }, 0x8e9298);
    }
    // rolled edge of the skin, beside the rider, with a thin coloured piping inside it
    const edge = (k, dx, dz) => [...Array.from({ length: 13 }, (_, i) => cheekPoint(sd, k, i / 12, V(0, 0, 0)).add(V(sd * dx, 0.0005, dz))), V(sd * (0.300 + dx), -0.374, -0.476 + dz), V(sd * (0.284 + dx), -0.388, -0.492 + dz)];
    b.add('paint', sweep(edge(1, 0, 0.0015), { r: [0.0046, 0.0036], side: V(1, 0, 0), seg: 30, rad: 10 }), null, BODY);
    b.add('paint', sweep(edge(1, -0.0068, 0.0005), { r: 0.0016, side: V(1, 0, 0), seg: 30, rad: 6 }), null, RED);
    // flank running back beside the tank: carbon ledge + painted shoulder
    const back = (x0, y0, x1, y1) => (u, v, o) => {
      const z = lerp(-0.52, -0.06, v), k = smooth(0, 0.35, v);
      return o.set(sd * lerp(x0, x1, u) * (1 - 0.18 * k), lerp(y0, y1, Math.pow(u, 1.5)) - 0.05 * k - 0.012 * Math.sin(u * Math.PI) * -1, z);
    };
    b.add('carbon', grid(back(0.06, -0.415, 0.205, -0.36), 14, 20, EYE));
    b.add('paint', grid(back(0.205, -0.36, 0.262, -0.315), 8, 20, EYE), null, { slot: SLOT.under });
    b.add('paint', grid(back(0.262, -0.315, 0.34, -0.52), 14, 20, out), null, BODY);
    b.add('rubber', sweep([0, 0.2, 0.4, 0.7, 1].map((v) => back(0.06, -0.415, 0.205, -0.36)(0, v, V(0, 0, 0)).clone().add(V(0, 0.001, 0))), { r: 0.0036, side: V(1, 0, 0), seg: 14, rad: 6 }), null, BLACK); // hemmed edge of the carbon
    b.add('rubber', sweep([[sd * 0.205, -0.358, -0.515], [sd * 0.175, -0.392, -0.36], [sd * 0.168, -0.408, -0.2], [sd * 0.168, -0.408, -0.07]], { r: 0.0035, side: V(1, 0, 0), seg: 14, rad: 6 }), null, BLACK);
    // shoulders: light painted panel inside the rim beside the screen, then ribbed satin black down to the instruments
    const inner = (u0, v0, v1, lift) => (u, v, o) => {
      const q = lerp(u0, 1, u) * sd, w = lerp(v0, v1, v); rim(q, A);
      const a = q * 1.54; B.set(COLLAR[0] * Math.sin(a), COLLAR[1] + 0.040 * Math.cos(a), COLLAR[2] - 0.035 * Math.cos(a)); // the shelf ends in the collar behind the instruments
      o.lerpVectors(A, B, w);
      o.y += lift - 0.045 * Math.sin(w * Math.PI) + (lift ? 0 : 0.0025 * Math.pow(Math.max(0, Math.sin(w * 25)), 4));
    };
    b.add('satin', grid(inner(0, 0, 1, 0), 20, 26, EYE), null, BLACK);
    b.add('paint', grid(inner(0, 0, 0.34, 0.003), 24, 6, EYE), null, BODY);
    b.add('paint', grid(inner(0, 0.34, 0.365, 0.003), 24, 1, EYE), null, RED);
    // screen fasteners: button heads on rubber washers, following the rim
    for (const q of [0.34, 0.52, 0.68, 0.82, 0.94]) {
      glassPoint(q * sd, 0.050, D); glassPoint(q * sd, 0.11, E); E.sub(D).normalize(); F.set(-D.x * 0.9, 0.15, 0.55).addScaledVector(E, -E.dot(F)).normalize();
      const m = new THREE.Matrix4().compose(D.addScaledVector(F, 0.0012), new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), F), V(1, 1, 1));
      b.add('rubber', lathe([[0, 0.0006], [0.0062, 0.0006], [0.0068, -0.001]], 16), m, 0x0c0d0e);
      b.add('metal', lathe([[0, 0.0018], [0.0018, 0.0018], [0.0020, 0.0034], [0.0036, 0.0030], [0.0046, 0.0008]], 16), m, 0xaab0b6);
    }
  }
  // lower half of the binnacle: from the instrument collar down to the bars
  b.add('satin', grid((u, v, o) => { const q = u * 2 - 1, w = Math.sqrt(Math.max(0, 1 - q * q * 0.8)), c = Math.sqrt(Math.max(0, 1 - q * q)); o.set(q * lerp(COLLAR[0] + 0.001, 0.188, v), lerp(COLLAR[1] + 0.040 * c, -0.392, v) - 0.010 * Math.sin(v * Math.PI) * w, lerp(COLLAR[2] - 0.035 * c, -0.50, v) - 0.02 * w * Math.sin(Math.min(1, v * 2) * Math.PI / 2)); }, 24, 16, EYE), null, 0x202226);
  // airbox shroud between instruments and tank: nothing below shows the road
  b.add('satin', grid((u, v, o) => { const q = u * 2 - 1; o.set(q * 0.21, lerp(-0.335, -0.485, Math.pow(v, 0.6)) - 0.02 * Math.cos(q * 1.5), lerp(-0.8, -0.26, v)); }, 14, 12, EYE), null, 0x0a0b0c);
  // rubber edge trim around the base of the screen
  b.add('rubber', sweep(Array.from({ length: 25 }, (_, i) => rim(-1 + i / 12, V(0, 0, 0)).clone().add(V(0, 0.002, 0))), { r: 0.0042, side: V(0, 1, 0), seg: 48, rad: 6 }), null, 0x101113);
}

/** Exposed trellis frame beside the tank and the supercharger plumbing under the bars. */
export function buildFrame(b) {
  const tube = (p, q, r = 0.0072, c = { slot: SLOT.frame }, key = 'paint') => b.add(key, sweep([p, p.map((x, i) => (x + q[i]) / 2), q], { r, side: V(1, 0, 0), seg: 4, rad: 12 }), null, c);
  for (const sd of [-1, 1]) {
    const inner = (t) => [sd * lerp(0.086, 0.222, t), lerp(-0.366, -0.376, t), lerp(-0.500, -0.07, t)], outer = (t) => [sd * lerp(0.116, 0.296, t), lerp(-0.352, -0.356, t), lerp(-0.505, -0.09, t)]; // both rails leave the steering head
    const mid = (t) => inner(t).map((x, i) => (x + outer(t)[i]) / 2), kind = MODEL.frame;
    if (kind === 'spar') { // twin-spar: one broad pressed beam with machined pockets
      b.add('paint', sweep([mid(0), mid(0.35), mid(0.7), mid(1)], { r: (t) => [lerp(0.019, 0.032, t), 0.0125], side: V(1, 0, 0), seg: 18, rad: 20, n: 4.2 }), null, { slot: SLOT.frame });
      for (let i = 0; i < 4; i++) { const p = mid(0.14 + i * 0.22), q = mid(0.25 + i * 0.22); b.add('satin', sweep([p, q].map((x) => [x[0], x[1] + 0.0112, x[2]]), { r: [lerp(0.0085, 0.017, i / 3), 0.0024], side: V(1, 0, 0), seg: 4, rad: 14, n: 4 }), null, 0x0c0d0f); }
    } else {
      const big = kind === 'tubes', n = big ? 3 : kind === 'trellis3' ? 4 : 5, st = 0.90 / n, R = big ? 0.0122 : 0.0088; tube(inner(0), inner(1), R); tube(outer(0), outer(1), R);
      for (let i = 0; i < n; i++) tube((i & 1 ? outer : inner)(0.06 + i * st), (i & 1 ? inner : outer)(0.06 + (big ? i : i + 1) * st), big ? 0.0090 : 0.0062);
      for (let i = 0; i <= n; i++) b.add('paint', blob(R * 1.28, R * 1.2, R * 1.28, { n: 2, m: 2, nu: 10, nv: 6 }), { p: (i & 1 ? outer : inner)(0.06 + i * st) }, { slot: SLOT.frame }); // weld nodes
    }
  }
  // steering damper across the head: anodised body, chromed rod, adjuster knob, ball joints on the frame rails
  const dy = -0.350, dz = -0.392, X = [0, Math.PI / 2, 0];
  if (!MODEL.damper) tube([-0.092, dy - 0.004, dz], [0.092, dy - 0.004, dz], 0.0085);
  else {
  b.add('chrome', sweep([[-0.088, dy, dz], [0.090, dy, dz]], { r: 0.0036, side: V(0, 1, 0), seg: 2, rad: 12 }), null, 0xe6eaee);
  b.add('metal', lathe([[0, -0.046], [0.0095, -0.046], [0.0112, -0.044], [0.0112, -0.030], [0.0102, -0.029], [0.0102, 0.026], [0.0112, 0.027], [0.0112, 0.041], [0.0095, 0.043], [0, 0.043]], 26), { p: [-0.012, dy, dz], r: X }, { slot: SLOT.fork });
  b.add('metal', lathe([[0.0108, -0.004], [0.0116, -0.003], [0.0116, 0.003], [0.0108, 0.004]], 26), { p: [-0.022, dy, dz], r: X }, 0x1a1b1e);
  b.add('metal', lathe([[0.0070, -0.002], [0.0070, 0.008], [0.0060, 0.0095], [0, 0.0095]], 14, 0.3), { p: [0.022, dy + 0.0095, dz + 0.002], r: [-1.25, 0, 0] }, 0x101114);
  b.add('satin', blob(0.0008, 0.0050, 0.0006, { n: 5, m: 4, nu: 8, nv: 4 }), { p: [0.022, dy + 0.0186, dz + 0.0052], r: [-1.25, 0, 0.5] }, WHITE);
  for (const x of [-0.088, 0.090]) { b.add('metal', blob(0.0078, 0.0070, 0.0078, { n: 2, m: 2, nu: 14, nv: 8 }), { p: [x, dy, dz] }, GUN); b.add('metal', lathe([[0, 0.004], [0.0022, 0.004], [0.0024, 0.0066], [0.0042, 0.0062], [0.0046, 0.004]], 14), { p: [x, dy + 0.003, dz], r: [-Math.PI / 2, 0, 0] }, SILVER); }
  }
  // wiring loom and coolant hose running back under the tank, tied together
  const run = (x, y, r, k, c) => b.add(k, sweep([[x * 0.6, y + 0.03, -0.52], [x, y, -0.45], [x * 1.1, y - 0.012, -0.39], [x * 0.8, y - 0.022, -0.32], [x, y - 0.03, -0.27]], { r, side: V(1, 0, 0), seg: 18, rad: 8 }), null, c);
  run(-0.012, -0.392, 0.0052, 'rubber', 0x17181b); run(-0.0005, -0.394, 0.0040, 'satin', 0x1d1f23); run(0.030, -0.390, 0.0088, 'rubber', 0x121315); run(0.008, -0.396, 0.0026, 'satin', { slot: SLOT.accent });
  for (const z of [-0.418, -0.366]) b.add('satin', blob(0.0155, 0.0080, 0.0020, { n: 3, m: 4, nu: 16, nv: 4 }), { p: [-0.004, z < -0.4 ? -0.3985 : -0.4085, z] }, 0x08090a);
  if (MODEL.engine === 'volts') { // electric: finned inverter, orange high-voltage cables, lit terminals
    b.add('metal', blob(0.040, 0.013, 0.046, { n: 6, m: 5, nu: 24, nv: 8 }), { p: [-0.124, -0.374, -0.318] }, 0x5a5f66);
    for (let i = 0; i < 7; i++) b.add('metal', blob(0.036, 0.0050, 0.0016, { n: 5, m: 4, nu: 12, nv: 4 }), { p: [-0.124, -0.3595, -0.352 + i * 0.0105] }, 0x9aa0a8);
    for (const [x, z] of [[-0.142, -0.268], [-0.112, -0.268]]) b.add('volt', lathe([[0, 0.004], [0.0045, 0.004], [0.0052, 0.001], [0.0052, -0.004]], 16), { p: [x, -0.360, z], r: [-Math.PI / 2, 0, 0] });
    for (const o of [0, 0.017]) { b.add('rubber', sweep([[-0.096, -0.370, -0.300 - o], [-0.050, -0.362 - o * 0.3, -0.352 - o], [0.020, -0.364, -0.366 - o], [0.075, -0.366, -0.340 - o], [0.112, -0.372, -0.270 - o]], { r: 0.0064, side: V(0, 1, 0), seg: 30, rad: 12 }), null, 0xff6410); for (const x of [-0.040, 0.060]) b.add('satin', lathe([[0.0066, -0.005], [0.0082, -0.004], [0.0082, 0.004], [0.0066, 0.005]], 16), { p: [x, -0.3625 - (x < 0 ? o * 0.3 : -0.001 + 0.0035), x < 0 ? -0.3555 - o : -0.3495 - o], r: [0, Math.PI / 2, 0] }, 0x101114); }
    return;
  }
  // compressor volute (left) and charge pipe into the plenum
  const c = [-0.128, -0.372, -0.315]; if (MODEL.engine === 'volute') { const turn = Array.from({ length: 20 }, (_, i) => { const a = -0.6 + i / 19 * 5.4, r = 0.030; return [c[0] + Math.cos(a) * r, c[1] + 0.004, c[2] + Math.sin(a) * r]; });
  b.add('metal', sweep(turn, { r: (t) => { const q = lerp(0.007, 0.0145, t); return [q, q]; }, side: V(0, 1, 0), seg: 40, rad: 14 }), null, SILVER);
  b.add('metal', lathe([[0, 0.010], [0.006, 0.010], [0.0075, 0.004], [0.017, 0.003], [0.020, 0.010], [0.024, 0.010], [0.024, -0.008]], 32), { p: [c[0], c[1] + 0.006, c[2]], r: [-Math.PI / 2, 0, 0] }, GUN);
  for (let i = 0; i < 7; i++) b.add('metal', blob(0.0012, 0.0075, 0.0022, { n: 4, nu: 8, nv: 4 }), { p: [c[0] + Math.cos(i * 0.898) * 0.0115, c[1] + 0.0105, c[2] + Math.sin(i * 0.898) * 0.0115], r: [-Math.PI / 2, 0, -i * 0.898 + 0.9] }, 0xd6d9dc); }
  b.add('metal', sweep([[c[0] + 0.02, c[1], c[2] - 0.036], [-0.06, -0.372, -0.372], [0.02, -0.374, -0.378], [0.10, -0.372, -0.352]], { r: 0.0135, side: V(0, 1, 0), seg: 24, rad: 16 }), null, SILVER);
  for (const x of [-0.055, 0.045]) b.add('metal', lathe([[0.0152, -0.004], [0.0160, -0.003], [0.0160, 0.003], [0.0152, 0.004]], 24), { p: [x, -0.3725, -0.3745], r: [0, Math.PI / 2, 0] }, { slot: SLOT.fork });
}

export function buildGlassEdge(b) {
  const pts = Array.from({ length: 33 }, (_, i) => top(-1 + i / 16, V(0, 0, 0)).clone());
  b.add('edge', sweep(pts, { r: [0.0020, 0.0018], side: V(0, 1, 0.3), seg: 64, rad: 6 }), null, 0xffffff);
}

export function glassGeometry() { return grid((u, v, o) => glassPoint(u * 2 - 1, v, o), 56, 20, {}); }

/** Procedural drops: xy = offset inside the drop, z = coverage, w = streak. Shared by the screen and the display. */
export const DROPS = `float gh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// returns xy = lens offset, z = coverage, w = streak
vec4 drops(vec2 uv, float size, float flow, float amount, float stretch){
  vec2 p = uv / size; p.y = p.y / stretch - flow;
  float col = floor(p.x); p.y += gh(vec2(col, 3.0)) * 7.0 + flow * gh(vec2(col, 9.0)) * 0.6;
  vec2 c = floor(p), f = fract(p) - 0.5;
  float k = gh(c), on = step(1.0 - amount, gh(c + 41.0));
  vec2 o = (vec2(gh(c + 7.0), gh(c + 13.0)) - 0.5) * 0.45;
  o.x += sin(p.y * 5.0 + k * 6.0) * 0.04;
  float r = mix(0.10, 0.26, k * k);
  vec2 d = (f - o); float l = length(d) / r;
  float cov = on * (1.0 - smoothstep(0.8, 1.0, l));
  float tail = on * (1.0 - smoothstep(0.0, r * 0.55, abs(d.x))) * step(d.y, 0.0) * smoothstep(-0.5, 0.0, d.y);
  return vec4(d / r, cov, tail);
}`;

export function glassMaterial() {
  const u = { uRain: { value: 0 }, uFlow: { value: 0 }, uSpeed: { value: 0 }, uAmb: { value: 1 }, uMid: { value: 0.3 }, uGlow: { value: new THREE.Vector3() } };
  const m = new THREE.MeshPhysicalMaterial({
    color: 0x0a0d12, roughness: 0.06, metalness: 0, envMapIntensity: 1.3, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide,
  });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGuv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGuv = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vGuv;
uniform float uRain, uFlow, uSpeed, uAmb, uMid;
uniform vec3 uGlow;
${DROPS}`).replace('#include <opaque_fragment>', `
  float nv = abs(dot(normalize(normal), normalize(vViewPosition)));
  float fr = pow(1.0 - nv, 3.0);
  float spec = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
  // smoked at the base, clear where the rider looks through; the lit instruments mirror in the lower half
  diffuseColor.a = clamp(mix(0.40, 0.10, smoothstep(0.0, 0.24, vGuv.y)) + fr * 0.5 + spec * 0.35, 0.0, 0.88);
  vec2 rq = vec2((vGuv.x - uMid) / 0.115, (vGuv.y - 0.105) / 0.050);
  float ghost = exp(-pow(dot(rq, rq), 2.0)) * (0.75 + 0.25 * sin(vGuv.y * 900.0));
  outgoingLight += uGlow * ghost; diffuseColor.a = max(diffuseColor.a, ghost * min(0.35, dot(uGlow, vec3(1.5))));
  if (uRain > 0.01) {
    float st = 1.0 + uSpeed * 2.2;
    vec4 a = drops(vGuv, 0.026, uFlow, uRain * 0.75, st);
    vec4 b = drops(vGuv + 0.37, 0.0125, uFlow * 0.45, uRain * 0.85, 1.0 + uSpeed);
    vec4 e = drops(vGuv + 0.71, 0.0062, 0.0, uRain * 0.6, 1.0);
    float cov = max(a.z, max(b.z, e.z * 0.7));
    vec2 off = a.z > 0.01 ? a.xy : b.z > 0.01 ? b.xy : e.xy;
    // a drop is a tiny inverted lens: bright sky low, dark road high, plus a glint
    float lens = mix(0.75, 0.12, smoothstep(-0.8, 0.9, off.y));
    float rimD = smoothstep(0.55, 1.0, length(off));
    float glint = 1.0 - smoothstep(0.0, 0.35, length(off - vec2(-0.35, 0.45)));
    vec3 dc = vec3(0.82, 0.9, 1.0) * uAmb * (lens * (1.0 - rimD * 0.7) + glint * 1.4);
    float tail = max(a.w * 0.22, b.w * 0.12) * (1.0 - cov);
    outgoingLight = mix(outgoingLight, dc, cov);
    outgoingLight += vec3(0.7, 0.8, 0.9) * uAmb * tail;
    diffuseColor.a = max(diffuseColor.a, max(cov * 0.62, tail));
  }
#include <opaque_fragment>`);
  };
  m.userData.u = u;
  return m;
}

/** Compact instrument pod, origin at the LCD centre, facing +Z. Name plate above the glass. */
export function buildNacelle(b, decal) {
  const w = TFT_W, h = TFT_H;
  const P = MODEL.pod, pts = [...P.pts, ...P.pts.slice().reverse().map(([x, y]) => [-x, y])].reverse();
  b.add('satin', plate(pts, 0.022, { spline: !!P.spline, curve: 72, bevel: 0.008, tess: 0.05 }), { p: [0, 0, -0.034] }, { slot: SLOT.housing });
  b.add('chrome', loopTube(roundRectPts(w + 0.036, h + 0.036, 0.023, 8), 0.0024, -0.0024), null, { slot: SLOT.bezel });
  const ring = (ew, eh, r, z) => { const p = roundRectPts(ew, eh, r, 8); return (k) => [...p[k % p.length], z]; };
  const loops = [ring(w + 0.030, h + 0.030, 0.020, -0.012), ring(w + 0.030, h + 0.030, 0.020, 0.0), ring(w + 0.026, h + 0.026, 0.018, 0.005), ring(w + 0.019, h + 0.019, 0.014, 0.0066), ring(w + 0.011, h + 0.011, 0.01, 0.006), ring(w + 0.003, h + 0.003, 0.006, 0.0015), ring(w + 0.001, h + 0.001, 0.005, -0.004)];
  b.add('satin', grid((u, v, o) => { const k = Math.round(u * 36), j = Math.round(v * 6); o.set(...loops[j](k)); }, 36, 6, { wrap: true }), null, 0x0b0c0e);
  for (const x of [-1, 1]) for (const [sx, y] of P.screws) {
    b.add('metal', lathe([[0, 0.0005], [0.002, 0.0005], [0.0022, 0.0024], [0.0046, 0.0022], [0.0052, 0.0004], [0.0052, -0.002]], 18), { p: [x * sx, y, -0.004] }, SILVER);
  }
  for (const s of [-1, 1]) {
    const pod = (key, x, y, z, rx, ry, rz, rot, c, n = 4) => b.add(key, blob(rx, ry, rz, { n, m: 4, nu: 14, nv: 6 }), { p: [s * x, y, z], r: [0, 0, s * rot] }, c);
    if (P.extra === 'blade') { pod('paint', 0.196, -0.004, -0.014, 0.0044, 0.064, 0.012, 0.10, RED); pod('paint', 0.208, 0.010, -0.020, 0.0034, 0.044, 0.010, 0.16, RED); }
    if (P.extra === 'feathers') for (let i = 0; i < 4; i++) pod('paint', 0.200 + 0.004 * i, -0.060 + i * 0.036, -0.016 - i * 0.001, 0.0095, 0.034, 0.0055, -0.62, [RED, BODY, BLUE, RED][i], 2);
    if (P.extra === 'volts') { pod('volt', 0.176, 0.000, -0.0035, 0.0026, 0.030, 0.0022, -0.03); pod('satin', 0.192, -0.040, -0.018, 0.012, 0.016, 0.010, 0, 0xff6410); pod('satin', 0.193, 0.004, -0.018, 0.010, 0.014, 0.010, 0, 0xff6410); }
    if (P.extra === 'vents') for (let i = 0; i < 4; i++) { pod('metal', 0.183, -0.040 + i * 0.026, -0.0040, 0.0105, 0.0050, 0.0030, 0.35, SILVER); pod('satin', 0.183, -0.040 + i * 0.026, -0.0024, 0.0082, 0.0028, 0.0026, 0.35, 0x050506); }
    if (P.extra === 'bars') for (const k of [-1, 1]) pod('paint', 0.196, 0.006 + k * 0.052, -0.007, 0.0040, 0.030, 0.0050, k * 0.43, RED);
    if (P.extra === 'handles') b.add('metal', sweep([[s * 0.184, -0.086, -0.018], [s * 0.216, -0.076, -0.002], [s * 0.220, 0.010, 0.002], [s * 0.216, 0.096, -0.002], [s * 0.184, 0.106, -0.018]], { r: 0.0062, side: V(0, 0, 1), seg: 26, rad: 12 }), null, BLUE);
  }
  decal(grid((u, v, o) => o.set(lerp(-0.075, 0.075, u), lerp(0.110, 0.138, v), -0.0032), 1, 1));
}

// ---- tank ----
const TZ0 = -0.348, TZ1 = 0.05;
// section: [a, x, drop]
function tankPoint(a, v, o, lift = 0) { // a in [-1,1] across, v front -> back
  const K = MODEL.tank, S = K.section, z = lerp(TZ0, TZ1, v), q = Math.min(1, Math.abs(a));
  const w = (0.102 + 0.052 * smooth(0, 0.4, v) - 0.035 * smooth(0.55, 1, v)) * K.w;
  const nose = v < 0.12 ? 1 - Math.sqrt(1 - Math.pow(1 - v / 0.12, 2)) : 0;
  const crest = -0.292 + K.up + K.hump * smooth(0.12, 0.42, v) + 0.026 * smooth(0, 0.35, v) - 0.085 * smooth(0.45, 1, v) - 0.075 * nose;
  let x, d;
  if (K.round) { const t = q * Math.PI / 2; x = Math.pow(Math.sin(t), 0.86); d = 1 - Math.cos(t); }
  else { let i = 0; while (i < 3 && q > S[i + 1][0]) i++; const k = (q - S[i][0]) / (S[i + 1][0] - S[i][0]); x = lerp(S[i][1], S[i + 1][1], k); d = lerp(S[i][2], S[i + 1][2], k); }
  const dome = MODEL.glass.facet ? 0 : 0.004 * (1 - Math.min(1, q / S[1][0]) ** 2);
  return o.set(Math.sign(a) * w * x * (1 - 0.12 * nose), crest - 0.15 * d + dome + lift, z + 0.01 * nose);
}
export function buildTank(b, decal) {
  const S = MODEL.tank.section, kind = MODEL.tank.cap;
  for (const sd of [-1, 1]) for (let i = 0; i < 4; i++) b.add('paint', grid((u, v, o) => tankPoint(sd * lerp(S[i][0], S[i + 1][0], u), v, o), 6, 30, EYE), null, i === 3 ? { slot: SLOT.under } : BODY2);
  for (const sd of [-1, 1]) for (const q of MODEL.graphics) graphic(b, sd, q);
  const cv = 0.245; tankPoint(0, cv - 0.095, A); tankPoint(0, cv + 0.095, B); tankPoint(0, cv, C); A.y = (A.y + B.y) * 0.25 + C.y * 0.5; C.y = A.y; const slope = (() => { tankPoint(0, cv - 0.095, A); return Math.atan2(B.y - A.y, B.z - A.z); })(); // seated on the chord of the surface it covers
  const t = { p: [0, C.y + 0.0030, C.z], r: [-Math.PI / 2 - slope, 0, 0] };
  const M = new THREE.Matrix4().compose(V(...t.p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...t.r)), V(1, 1, 1));
  const on = (x, y, z, rz = 0) => M.clone().multiply(new THREE.Matrix4().makeRotationZ(rz).setPosition(x, y, z));
  if (kind === 'battery') { // sealed battery cover: cooling ribs, charge port with a lit ring, charge strips
    for (let i = 0; i < 6; i++) { const v = 0.085 + i * 0.022; b.add('metal', grid((u, w, o) => { tankPoint(lerp(-0.30, 0.30, u), v + (w - 0.5) * 0.013, o, 0.0010 + 0.0055 * Math.pow(Math.sin(w * Math.PI) * Math.sin(u * Math.PI), 0.35)); }, 18, 6, EYE), null, 0x30343a); }
    b.add('satin', grid((u, w, o) => tankPoint(lerp(-0.33, 0.33, u), lerp(0.070, 0.212, w), o, 0.0009), 18, 12, EYE), null, 0x0b0c0e);
    b.add('metal', lathe([[0.034, -0.012], [0.034, 0.003], [0.032, 0.0052], [0.0280, 0.0050]], 48), t, 0x24272b);
    b.add('volt', lathe([[0.0280, 0.0046], [0.0272, 0.0058], [0.0252, 0.0058], [0.0244, 0.0046]], 48), t);
    b.add('satin', lathe([[0, 0.0062], [0.022, 0.0060], [0.0244, 0.0046]], 48), t, 0x16181b);
    b.add('volt', plate([[0.0035, 0.0165], [-0.0090, -0.0020], [-0.0012, -0.0020], [-0.0040, -0.0165], [0.0090, 0.0035], [0.0010, 0.0035]], 0.0004, { spline: false, bevel: 0 }), on(0, 0, 0.0066));
    for (const s of [-1, 1]) for (let i = 0; i < 8; i++) b.add('volt', grid((u, w, o) => tankPoint(s * lerp(0.185, 0.215, u), 0.46 + i * 0.058 + w * 0.040, o, 0.0016), 3, 4, EYE));
  } else if (kind === 'billet') { // broad polished disc, turned rings, six bolts
    b.add('metal', lathe([[0.043, -0.012], [0.043, 0.004], [0.040, 0.0070], [0.034, 0.0074], [0.033, 0.0060]], 56), t, 0xd2d6da);
    b.add('metal', lathe([[0, 0.0105], [0.010, 0.0102], [0.0106, 0.0090], [0.0150, 0.0088], [0.0156, 0.0098], [0.0225, 0.0092], [0.0232, 0.0080], [0.0325, 0.0066]], 56), t, 0xe8ecef);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; b.add('metal', lathe([[0, 0.0006], [0.0014, 0.0006], [0.0016, 0.0020], [0.0030, 0.0018], [0.0032, -0.001]], 12), on(Math.cos(a) * 0.0372, Math.sin(a) * 0.0372, 0.0068), 0x3a3e44); }
    b.add('metal', blob(0.0010, 0.0050, 0.0010, { nu: 8, nv: 4 }), on(0, 0, 0.0104), 0x050505);
  } else if (kind === 'hex') { // hexagonal cap with a lift-up bar
    b.add('metal', lathe([[0.044, -0.012], [0.044, 0.003], [0.041, 0.0060], [0.034, 0.0062]], 6, 0.3), t, 0x2c3238); b.add('metal', lathe([[0, 0.0078], [0.030, 0.0072], [0.0345, 0.0050]], 6, 0.3), t, 0xb4c0c8);
    b.add('satin', blob(0.022, 0.0050, 0.0040, { n: 6, m: 4 }), on(0, 0, 0.0082), { slot: SLOT.accent }); b.add('metal', blob(0.0009, 0.0036, 0.0010, { nu: 8, nv: 4 }), on(0, 0, 0.0122), 0x050505);
  } else if (kind === 'lever') { // square armoured hatch with a locking lever
    b.add('metal', plate(roundRectPts(0.080, 0.078, 0.008, 4), 0.012, { spline: false, bevel: 0.0025 }), on(0, 0, -0.0085), 0x3a3f44); b.add('metal', plate(roundRectPts(0.060, 0.058, 0.006, 4), 0.004, { spline: false, bevel: 0.0016 }), on(0, 0, 0.0040), 0x7c838a);
    for (const x of [-1, 1]) for (const y of [-1, 1]) b.add('metal', lathe([[0, 0.0030], [0.0036, 0.0028], [0.0042, 0.0008], [0.0042, -0.002]], 6, 0.3), on(x * 0.0345, y * 0.0335, 0.0046), 0xc8cdd2);
    b.add('paint', blob(0.0055, 0.024, 0.0040, { n: 4, m: 4 }), on(0.006, 0.002, 0.0106, 0.28), RED); b.add('metal', lathe([[0, 0.006], [0.007, 0.006], [0.0085, 0.004], [0.0085, -0.002]], 20), on(0, -0.018, 0.0085), 0xc8cdd2);
  } else {
    b.add('metal', lathe([[0.041, -0.012], [0.041, 0.003], [0.039, 0.0052], [0.0335, 0.0055], [0.032, 0.004], [0.032, 0.002]], 56), t, 0x33363b);
    b.add('metal', lathe([[0, 0.0065], [0.021, 0.006], [0.0225, 0.0046], [0.0245, 0.0046], [0.026, 0.006], [0.0305, 0.0052], [0.0315, 0.0025]], 56), t, SILVER);
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + 0.2; b.add('metal', lathe([[0, 0.0005], [0.0012, 0.0005], [0.0014, 0.0016], [0.0026, 0.0014], [0.0028, -0.001]], 12), on(Math.cos(a) * 0.0362, Math.sin(a) * 0.0362, 0.0056), 0x8d9197); }
    b.add('satin', blob(0.0065, 0.013, 0.003, { n: 5, m: 4 }), on(0, -0.004, 0.0065), 0x111214);
    b.add('metal', blob(0.0009, 0.0055, 0.0012, { nu: 8, nv: 4 }), on(0, -0.004, 0.0092), 0x050505);
  }
  // rubber tank protector near the rider
  b.add('rubber', grid((u, v, o) => tankPoint(lerp(-0.13, 0.13, u) * (1 - 0.5 * v * v), lerp(0.62, 0.98, v), o, 0.0016), 14, 18, EYE), null, 0x141518);
  decal(grid((u, v, o) => tankPoint(lerp(-0.17, 0.17, u), lerp(0.47, 0.40, v), o, 0.0009), 20, 6, EYE), true);
}

/** Top yoke; local x right, y forward, z up the steering axis. */
export const FORK_X = 0.104;
export function buildYoke(b) {
  const half = MODEL.yoke, top = half[0][1] + (MODEL.spline ? 0.004 : 0), kind = MODEL.forkCap, sides = kind === 'hex' ? 6 : kind === 'block' ? 4 : 44, grow = kind === 'block' ? 1.22 : kind === 'hex' ? 1.08 : 1, turn = kind === 'block' ? Math.PI / 4 : 0;
  const pts = [[0, top], ...half, [0, MODEL.tail], ...half.slice().reverse().map(([x, y]) => [-x, y])];
  b.add('metal', plate(pts, 0.013, { spline: MODEL.spline, bevel: 0.0035, curve: 90, tess: 0.02, holes: [[0.055, -0.002, 0.013, 0.010], [-0.055, -0.002, 0.013, 0.010]] }), { p: [0, 0, -0.013] }, 0x4c5056);
  b.add('satin', plate([[0.05, 0.02], [-0.05, 0.02], [-0.05, -0.02], [0.05, -0.02]], 0.002, { spline: false, bevel: 0 }), { p: [0, 0, -0.022] }, 0x050506);
  // steering stem nut: flanged ring, castle nut, hollow stem
  b.add('metal', lathe([[0.025, 0.002], [0.025, 0.006], [0.0235, 0.0078], [0.0205, 0.008], [0.0195, 0.0072]], 44), null, 0x2b2d31);
  b.add('metal', lathe([[0.0205, 0.006], [0.0205, 0.015], [0.0192, 0.0168], [0.0132, 0.017], [0.012, 0.0155], [0.012, -0.004]], MODEL.nut, 0.3), { r: [0, 0, MODEL.nut === 4 ? Math.PI / 4 : 0.26] }, SILVER);
  b.add('metal', lathe([[0.0145, 0.0165], [0.0145, 0.0185], [0.0118, 0.0192], [0.0108, 0.018], [0.0108, 0.002], [0, 0.0015]], 32), null, GUN);
  for (const s of [-1, 1]) {
    const p = [s * FORK_X, 0, 0];
    b.add('metal', lathe([[0.0285, 0.003], [0.0285, 0.011], [0.027, 0.0128], [0.0235, 0.013]], 44), { p }, 0x24262a);
    // broad anodised cap with two damping adjusters
    b.add('metal', lathe([[0.0262, 0.010], [0.0262, 0.0185], [0.0245, 0.0205], [0.0205, 0.0208], [0.0195, 0.0196]].map(([q, z]) => [q * grow, z]), sides, sides < 9 ? 0.3 : 0.6), { p, r: [0, 0, turn] }, BLUE);
    if (kind === 'dome') { b.add('metal', lathe([[0, 0.0238], [0.008, 0.0232], [0.015, 0.0216], [0.0196, 0.0194]], 40), { p }, 0xdfe3e7); b.add('metal', lathe([[0.004, 0.0236], [0.0046, 0.0250], [0.0030, 0.0254], [0, 0.0254]], 6, 0.3), { p }, 0x2a2d32); }
    b.add('satin', lathe([[0.0196 * grow, 0.0198], [0.0186 * grow, 0.0192], [0, 0.0192]], sides < 9 ? sides : 40, 0.6), { p, r: [0, 0, turn] }, 0x1e2024);
    if (kind !== 'dome') for (const q of [-1, 1]) {
      const c = [p[0] + q * 0.0088, -0.002, 0.0196];
      b.add('metal', lathe([[0.0062, -0.001], [0.0062, 0.0034], [0.0052, 0.0044], [0, 0.0044]], 20), { p: c }, q > 0 ? 0x0d0e10 : SILVER);
      b.add('satin', blob(0.0040, 0.0007, 0.0006, { n: 6, m: 5, nu: 8, nv: 4 }), { p: [c[0], c[1], 0.0243], r: [0, 0, q * 0.7] }, q > 0 ? WHITE : 0x08090a);
    }
    // pinch bolts and the clip-on clamp under the plate
    b.add('metal', lathe([[0, 0.002], [0.0028, 0.002], [0.003, 0.0052], [0.0046, 0.005], [0.005, 0.0035], [0.005, -0.003]], 16), { p: [s * 0.075, -0.029, 0.004], r: [1.2, 0, 0] }, SILVER);
    b.add('metal', lathe([[0.027, -0.05], [0.034, -0.048], [0.034, -0.024], [0.031, -0.021], [0.026, -0.021]], 32), { p }, 0x1c1d20);
  }
  // ignition barrel + key
  b.add('satin', lathe([[0.0165, -0.014], [0.0165, 0.002], [0.0150, 0.0042], [0.0098, 0.0045], [0.0090, 0.0028], [0, 0.0028]], 32), { p: [0, 0.0425, 0] }, 0x151619);
  b.add('metal', lathe([[0.0090, 0.002], [0.0085, 0.0048], [0.004, 0.005], [0, 0.0048]], 28), { p: [0, 0.0425, 0] }, 0x9b9fa5);
  // the key itself lives in keychain.js
}
