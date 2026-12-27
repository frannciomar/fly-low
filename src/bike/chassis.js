// Fairing, windshield, instrument nacelle, tank. All in camera space (rider's eye at 0,0,0).
import * as THREE from 'three';
import { V, lerp, smooth, grid, sweep, lathe, blob, plate, roundRectPts } from './geo.js';

export const RED = 0x9c0a10, BLACK = 0x17181b, DARK = 0x0c0d0f, GUN = 0x4a4d52, SILVER = 0xb9bdc2, GOLD = 0xc08a35, WHITE = 0xe8e8e4;
export const TFT_W = 0.28, TFT_H = 0.175;

// Lower/side rim of the screen, where glass meets fairing. u in [-1, 1].
const rim = (u, o) => {
  const a = u * 1.54, c = Math.cos(a);
  return o.set(0.262 * Math.sin(a), -0.295 - 0.05 * c, -0.5 - 0.46 * Math.pow(c, 0.85));
};
const top = (u, o) => {
  const a = u * 1.54, c = Math.cos(a);
  return o.set(0.25 * Math.sin(a), -0.287 + 0.196 * Math.pow(c, 0.62), -0.51 - 0.235 * c);
};
const EYE = { toward: V(0, 0, 0) };
const A = V(0, 0, 0), B = V(0, 0, 0), C = V(0, 0, 0);
export function glassPoint(u, v, o) {
  rim(u, A); top(u, B);
  const c = Math.cos(u * 1.54), bubble = 0.012 * Math.exp(-u * u * 9);
  C.copy(A).add(B).multiplyScalar(0.5); C.y += 0.055 * c + bubble; C.z -= 0.03 * c; C.x *= 1.05;
  const i = 1 - v;
  return o.set(0, 0, 0).addScaledVector(A, i * i).addScaledVector(C, 2 * i * v).addScaledVector(B, v * v);
}

export function buildFairing(b) {
  // painted cheeks: roll over the rim, then sweep out, down and back towards the rider
  for (const sd of [-1, 1]) {
    const cheek = (v0, v1) => (u, v, o) => {
      const q = lerp(0.1, 1, u) * sd, w = lerp(v0, v1, v), a = q * 1.54;
      rim(q, o);
      const roll = Math.sin(Math.min(1, w * 5) * Math.PI / 2) * 0.007;
      const out = Math.pow(w, 0.9);
      o.x += sd * out * 0.21 * Math.pow(Math.abs(Math.sin(a)), 0.7);
      o.y += roll - 0.015 * w - 0.15 * w * w * w + 0.022 * Math.sin(w * Math.PI) * Math.abs(Math.sin(a));
      o.z += 0.07 * w - 0.10 * w * Math.cos(a);
    };
    b.add('paint', grid(cheek(0, 0.44), 28, 10, EYE), null, RED);
    b.add('paint', grid(cheek(0.44, 0.475), 28, 1, EYE), null, WHITE);
    b.add('paint', grid(cheek(0.475, 1), 28, 9, EYE), null, 0x24262b);
    // flank running back beside the tank: carbon ledge + painted shoulder
    const back = (x0, y0, x1, y1) => (u, v, o) => {
      const z = lerp(-0.52, -0.06, v), k = smooth(0, 0.35, v);
      o.set(sd * lerp(x0, x1, u) * (1 - 0.18 * k), lerp(y0, y1, Math.pow(u, 1.5)) - 0.05 * k - 0.012 * Math.sin(u * Math.PI) * -1, z);
    };
    b.add('carbon', grid(back(0.06, -0.415, 0.205, -0.36), 14, 20, EYE));
    b.add('paint', grid(back(0.205, -0.36, 0.262, -0.315), 8, 20, EYE), null, 0x24262b);
    b.add('paint', grid(back(0.262, -0.315, 0.34, -0.52), 14, 20, EYE), null, RED);
    b.add('rubber', sweep([[sd * 0.205, -0.358, -0.515], [sd * 0.175, -0.392, -0.36], [sd * 0.168, -0.408, -0.2], [sd * 0.168, -0.408, -0.07]], { r: 0.0035, side: V(1, 0, 0), seg: 14, rad: 6 }), null, BLACK);
    // inner cowl: from the rim down to the instruments, ribbed satin black
    b.add('satin', grid((u, v, o) => {
      const q = u * sd; rim(q, A);
      const a = q * 1.54; B.set(0.135 * Math.sin(a), -0.40, -0.585 - 0.13 * Math.cos(a));
      o.lerpVectors(A, B, v);
      o.y -= 0.045 * Math.sin(v * Math.PI) - 0.0025 * Math.pow(Math.max(0, Math.sin(v * 25)), 4);
    }, 20, 26, EYE), null, BLACK);
  }
  // airbox shroud between instruments and tank: nothing below shows the road
  b.add('satin', grid((u, v, o) => { const q = u * 2 - 1; o.set(q * 0.19, lerp(-0.325, -0.415, Math.pow(v, 0.6)) - 0.02 * Math.cos(q * 1.5), lerp(-0.8, -0.33, v)); }, 14, 12, EYE), null, 0x0b0c0e);
  // rubber edge trim around the base of the screen
  b.add('rubber', sweep(Array.from({ length: 25 }, (_, i) => rim(-1 + i / 12, V(0, 0, 0)).clone().add(V(0, 0.002, 0))), { r: 0.0042, side: V(0, 1, 0), seg: 48, rad: 6 }), null, 0x101113);
}

export function buildGlassEdge(b) {
  const pts = Array.from({ length: 33 }, (_, i) => top(-1 + i / 16, V(0, 0, 0)).clone());
  b.add('edge', sweep(pts, { r: [0.0026, 0.002], side: V(0, 1, 0.3), seg: 64, rad: 6 }), null, 0xffffff);
}

export function glassGeometry() { return grid((u, v, o) => glassPoint(u * 2 - 1, v, o), 56, 20, {}); }

export function glassMaterial() {
  const u = { uRain: { value: 0 }, uFlow: { value: 0 }, uSpeed: { value: 0 }, uAmb: { value: 1 } };
  const m = new THREE.MeshPhysicalMaterial({
    color: 0x0a0d12, roughness: 0.06, metalness: 0, envMapIntensity: 1.3, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide,
  });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGuv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGuv = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vGuv;
uniform float uRain, uFlow, uSpeed, uAmb;
float gh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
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
}`).replace('#include <opaque_fragment>', `
  float nv = abs(dot(normalize(normal), normalize(vViewPosition)));
  float fr = pow(1.0 - nv, 3.0);
  float spec = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
  diffuseColor.a = clamp(0.17 + fr * 0.5 + spec * 0.35, 0.0, 0.88);
  if (uRain > 0.01) {
    float st = 1.0 + uSpeed * 2.2;
    vec4 a = drops(vGuv, 0.017, uFlow, uRain * 0.75, st);
    vec4 b = drops(vGuv + 0.37, 0.0085, uFlow * 0.45, uRain * 0.85, 1.0 + uSpeed);
    vec4 e = drops(vGuv + 0.71, 0.0042, 0.0, uRain * 0.6, 1.0);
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

/** Instrument nacelle, origin at the TFT centre, facing +Z. */
export function buildNacelle(b) {
  const w = TFT_W, h = TFT_H;
  b.add('carbon', plate(roundRectPts(w + 0.062, h + 0.056, 0.032, 6, 0.1), 0.02, { spline: false, bevel: 0.006, tess: 0.035 }), { p: [0, -0.004, -0.034] });
  // bezel ring with a real opening
  const ring = (ew, eh, r, z) => { const pts = roundRectPts(ew, eh, r, 8); return (k) => [...pts[k % pts.length], z]; };
  const loops = [ring(w + 0.034, h + 0.034, 0.02, -0.012), ring(w + 0.034, h + 0.034, 0.02, 0.0), ring(w + 0.03, h + 0.03, 0.018, 0.0055), ring(w + 0.022, h + 0.022, 0.014, 0.0075), ring(w + 0.012, h + 0.012, 0.01, 0.0068), ring(w + 0.003, h + 0.003, 0.006, 0.0015), ring(w + 0.001, h + 0.001, 0.005, -0.004)];
  b.add('satin', grid((u, v, o) => { const k = Math.round(u * 36), j = Math.round(v * 6); o.set(...loops[j](k)); }, 36, 6, { wrap: true }), null, 0x131417);
  // sun hood
  b.add('satin', grid((u, v, o) => {
    const q = u * 2 - 1, e = Math.pow(Math.abs(q), 5);
    o.set(q * (w / 2 + 0.024 - v * 0.006), h / 2 + 0.018 + 0.006 * Math.sin(v * Math.PI) - e * 0.012 + v * 0.004, lerp(-0.026, 0.026 - e * 0.02, v));
  }, 36, 8), null, 0x101114);
  b.add('satin', sweep(Array.from({ length: 15 }, (_, i) => { const q = -1 + i / 7, e = Math.pow(Math.abs(q), 5); return [q * (w / 2 + 0.018), h / 2 + 0.022 - e * 0.012, 0.026 - e * 0.02]; }), { r: 0.0022, side: V(0, 1, 0), seg: 40, rad: 8 }), null, 0x1b1c20);
  for (const x of [-1, 1]) for (const y of [-1, 1]) {
    b.add('metal', lathe([[0, 0.0005], [0.0018, 0.0005], [0.002, 0.002], [0.0038, 0.0018], [0.0044, 0.0004], [0.0044, -0.002]], 18), { p: [x * (w / 2 + 0.0235), y * (h / 2 + 0.006) - 0.004, -0.007] }, SILVER);
  }
}

// ---- tank ----
const TZ0 = -0.425, TZ1 = -0.015;
function tankPoint(a, v, o, lift = 0) { // a in [-1,1] across, v front -> back
  const z = lerp(TZ0, TZ1, v);
  const w = 0.098 + 0.05 * smooth(0, 0.4, v) - 0.035 * smooth(0.55, 1, v);
  const nose = v < 0.12 ? 1 - Math.sqrt(1 - Math.pow(1 - v / 0.12, 2)) : 0;
  const crest = -0.306 + 0.026 * smooth(0, 0.35, v) - 0.085 * smooth(0.45, 1, v) - 0.075 * nose;
  const an = a * Math.PI / 2, s = Math.sin(an), c = Math.cos(an), h = 0.15;
  const x = Math.sign(s) * w * Math.pow(Math.abs(s), 0.72) * (1 - 0.12 * nose);
  const chan = 0.0045 * Math.exp(-Math.pow((Math.abs(a) - 0.42) / 0.05, 2)) * smooth(0.05, 0.3, v);
  return o.set(x, crest - h + h * Math.pow(Math.max(0, c), 0.72) - chan + lift, z + 0.01 * nose);
}
export function buildTank(b, decal) {
  b.add('paint', grid((u, v, o) => tankPoint(u * 2 - 1, v, o), 44, 30, EYE), null, RED);
  // twin racing stripe laid on the paint
  for (const s of [-1, 1]) b.add('paint', grid((u, v, o) => tankPoint(s * lerp(0.2, 0.245, u), lerp(0.14, 0.99, v), o, 0.0006), 2, 36, EYE), null, WHITE);
  const cv = 0.245; tankPoint(0, cv, A); tankPoint(0, cv + 0.02, B);
  const t = { p: [0, A.y + 0.0035, A.z], r: [-Math.PI / 2 - Math.atan2(B.y - A.y, B.z - A.z), 0, 0] };
  b.add('metal', lathe([[0.041, -0.012], [0.041, 0.003], [0.039, 0.0052], [0.0335, 0.0055], [0.032, 0.004], [0.032, 0.002]], 56), t, 0x33363b);
  b.add('metal', lathe([[0, 0.0065], [0.021, 0.006], [0.0225, 0.0046], [0.0245, 0.0046], [0.026, 0.006], [0.0305, 0.0052], [0.0315, 0.0025]], 56), t, SILVER);
  const M = new THREE.Matrix4().compose(V(...t.p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...t.r)), V(1, 1, 1));
  const on = (x, y, z, rz = 0) => M.clone().multiply(new THREE.Matrix4().makeRotationZ(rz).setPosition(x, y, z));
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + 0.2; b.add('metal', lathe([[0, 0.0005], [0.0012, 0.0005], [0.0014, 0.0016], [0.0026, 0.0014], [0.0028, -0.001]], 12), on(Math.cos(a) * 0.0362, Math.sin(a) * 0.0362, 0.0056), 0x8d9197); }
  b.add('satin', blob(0.0065, 0.013, 0.003, { n: 5, m: 4 }), on(0, -0.004, 0.0065), 0x111214);
  b.add('metal', blob(0.0009, 0.0055, 0.0012, { nu: 8, nv: 4 }), on(0, -0.004, 0.0092), 0x050505);
  // rubber tank protector near the rider
  b.add('rubber', grid((u, v, o) => tankPoint(lerp(-0.13, 0.13, u) * (1 - 0.5 * v * v), lerp(0.62, 0.98, v), o, 0.0016), 14, 18, EYE), null, 0x141518);
  decal(grid((u, v, o) => tankPoint(lerp(-0.17, 0.17, u), lerp(0.47, 0.40, v), o, 0.0009), 20, 6, EYE), true);
}

/** Top yoke; local x right, y forward, z up the steering axis. */
export const FORK_X = 0.098;
export function buildYoke(b) {
  const half = [[0.034, 0.03], [0.064, 0.026], [0.098, 0.0365], [0.128, 0.022], [0.128, -0.022], [0.098, -0.0365], [0.07, -0.027], [0.04, -0.036]];
  const pts = [[0, 0.034], ...half, [0, -0.052], ...half.slice().reverse().map(([x, y]) => [-x, y])];
  b.add('metal', plate(pts, 0.013, { bevel: 0.0035, curve: 90, tess: 0.02, holes: [[0.055, -0.002, 0.013, 0.010], [-0.055, -0.002, 0.013, 0.010]] }), { p: [0, 0, -0.013] }, 0x7d8187);
  b.add('satin', plate([[0.05, 0.02], [-0.05, 0.02], [-0.05, -0.02], [0.05, -0.02]], 0.002, { spline: false, bevel: 0 }), { p: [0, 0, -0.022] }, 0x050506);
  // steering stem nut: flanged ring, castle nut, hollow stem
  b.add('metal', lathe([[0.025, 0.002], [0.025, 0.006], [0.0235, 0.0078], [0.0205, 0.008], [0.0195, 0.0072]], 44), null, 0x2b2d31);
  b.add('metal', lathe([[0.0205, 0.006], [0.0205, 0.015], [0.0192, 0.0168], [0.0132, 0.017], [0.012, 0.0155], [0.012, -0.004]], 6, 0.3), { r: [0, 0, 0.26] }, SILVER);
  b.add('metal', lathe([[0.0145, 0.0165], [0.0145, 0.0185], [0.0118, 0.0192], [0.0108, 0.018], [0.0108, 0.002], [0, 0.0015]], 32), null, GUN);
  for (const s of [-1, 1]) {
    const p = [s * FORK_X, 0, 0];
    b.add('metal', lathe([[0.0285, 0.003], [0.0285, 0.011], [0.027, 0.0128], [0.0235, 0.013]], 44), { p }, 0x24262a);
    b.add('metal', lathe([[0.0236, 0.011], [0.0236, 0.0165], [0.022, 0.018], [0.0135, 0.0185], [0.0128, 0.0165]], 40), { p }, GOLD);
    b.add('metal', lathe([[0.0118, 0.015], [0.0118, 0.022], [0.0106, 0.0235], [0.006, 0.0235], [0.0052, 0.0205], [0, 0.0205]], 6, 0.3), { p }, s > 0 ? 0x2f58a8 : GOLD);
    // pinch bolts and the clip-on clamp under the plate
    b.add('metal', lathe([[0, 0.002], [0.0028, 0.002], [0.003, 0.0052], [0.0046, 0.005], [0.005, 0.0035], [0.005, -0.003]], 16), { p: [s * 0.075, -0.029, 0.004], r: [1.2, 0, 0] }, SILVER);
    b.add('metal', lathe([[0.027, -0.05], [0.034, -0.048], [0.034, -0.024], [0.031, -0.021], [0.026, -0.021]], 32), { p }, 0x1c1d20);
  }
  // ignition barrel + key
  b.add('satin', lathe([[0.0185, -0.01], [0.0185, 0.009], [0.017, 0.0112], [0.0105, 0.0115], [0.0098, 0.0095], [0, 0.0095]], 32), { p: [0, 0.047, 0] }, 0x151619);
  b.add('metal', lathe([[0.0098, 0.009], [0.0092, 0.0118], [0.004, 0.012], [0, 0.0118]], 28), { p: [0, 0.047, 0] }, 0x9b9fa5);
  b.add('satin', blob(0.0014, 0.0055, 0.001, { n: 5, m: 4, nu: 8, nv: 4 }), { p: [0, 0.047, 0.012], r: [0, 0, 0.35] }, 0x050506);
}
