// Fairing, windshield, instrument nacelle, tank. All in camera space (rider's eye at 0,0,0).
import * as THREE from 'three';
import { V, lerp, smooth, grid, sweep, lathe, blob, plate, roundRectPts, loopTube } from './geo.js';
import { SLOT } from './themes.js';

export const RED = { slot: SLOT.accent }, BODY = { slot: SLOT.body }, BODY2 = { slot: SLOT.tank }, BLUE = { slot: SLOT.fork }, BLACK = 0x17181b, DARK = 0x0c0d0f, GUN = 0x4a4d52, SILVER = 0xb9bdc2, GOLD = 0xc08a35, WHITE = 0xe8e8e4;
export const TFT_W = 0.28, TFT_H = 0.175;

// Lower/side rim of the screen, where glass meets fairing. u in [-1, 1].
const rim = (u, o) => {
  const a = u * 1.54, c = Math.cos(a);
  return o.set(0.228 * Math.sin(a), -0.142 - 0.10 * c, -0.54 - 0.44 * Math.pow(c, 0.85));
};
const top = (u, o) => {
  const a = u * 1.54, c = Math.cos(a);
  return o.set(0.216 * Math.sin(a), -0.134 + 0.182 * Math.pow(c, 0.62), -0.55 - 0.20 * c);
};
const EYE = { toward: V(0, 0, 0) };
const A = V(0, 0, 0), B = V(0, 0, 0), C = V(0, 0, 0), D = V(0, 0, 0), E = V(0, 0, 0), F = V(0, 0, 0);
export function glassPoint(u, v, o) {
  rim(u, A); top(u, B);
  const c = Math.cos(u * 1.54), bubble = 0.012 * Math.exp(-u * u * 9);
  C.copy(A).add(B).multiplyScalar(0.5); C.y += 0.055 * c + bubble; C.z -= 0.03 * c; C.x *= 1.05;
  const i = 1 - v;
  return o.set(0, 0, 0).addScaledVector(A, i * i).addScaledVector(C, 2 * i * v).addScaledVector(B, v * v);
}

/** Outer skin of the fairing: q = 0 nose .. 1 beside the rider, w = 0 screen rim .. 1 lower edge. */
export function cheekPoint(sd, q, w, o) {
  const a = q * sd * 1.54, s = Math.pow(Math.abs(Math.sin(a)), 0.7);
  rim(q * sd, o);
  const ridge = w < 0.44 ? w / 0.44 : (1 - w) / 0.56; // hard shoulder line instead of a rounded cheek
  o.y += Math.sin(Math.min(1, w * 5) * Math.PI / 2) * 0.007 - 0.045 * w - 0.17 * w * w + 0.036 * ridge * s;
  o.x += sd * (Math.pow(w, 0.9) * 0.075 * s + 0.016 * ridge * Math.abs(Math.sin(a)));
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

export function buildFairing(b) {
  for (const sd of [-1, 1]) {
    const out = { toward: V(sd * 1.6, 0.9, 0.1) };
    const cheek = (v0, v1) => (u, v, o) => cheekPoint(sd, lerp(0.1, 1, u), lerp(v0, v1, v), o);
    b.add('paint', grid(cheek(0, 0.40), 28, 10, out), null, BODY);
    b.add('paint', grid(cheek(0.40, 0.435), 28, 1, out), null, RED);
    b.add('paint', grid(cheek(0.435, 0.86), 28, 8, out), null, BODY);
    b.add('paint', grid(cheek(0.86, 1), 28, 3, out), null, { slot: SLOT.under });
    // lining: satin panel with pressed louvres, a carbon insert and quarter-turn fasteners
    b.add('satin', grid((u, v, o) => { liningPoint(sd, u, v, o); const k = smooth(0.52, 0.58, v) * smooth(0.90, 0.84, v) * smooth(0.12, 0.2, u) * smooth(0.88, 0.8, u); o.z += k * 0.0075 * (((v - 0.52) * 18.5) % 1 - 0.5); }, 18, 44, EYE), null, 0x1c1e22);
    b.add('carbon', grid((u, v, o) => { liningPoint(sd, lerp(0.36, 0.86, u), lerp(0.20, 0.43, v), o); o.z += 0.0028 * Math.pow(Math.sin(u * Math.PI) * Math.sin(v * Math.PI), 0.3); o.y += 0.0008; }, 14, 8, EYE));
    for (const [u, v] of [[0.16, 0.53], [0.86, 0.53], [0.20, 0.93], [0.82, 0.92]]) {
      liningPoint(sd, u, v, D); b.add('metal', lathe([[0, 0.0012], [0.0030, 0.0012], [0.0034, 0.0026], [0.0056, 0.0022], [0.0064, 0.0002], [0.0064, -0.004]], 16), { p: [D.x, D.y, D.z + 0.001], r: [-0.55, sd * -0.35, 0] }, 0x8e9298);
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
    tube(inner(0), inner(1), 0.0088); tube(outer(0), outer(1), 0.0088);
    for (let i = 0; i < 5; i++) tube((i & 1 ? outer : inner)(0.06 + i * 0.18), (i & 1 ? inner : outer)(0.06 + (i + 1) * 0.18), 0.0062);
    for (let i = 0; i < 6; i++) b.add('paint', blob(0.0112, 0.0105, 0.0112, { n: 2, m: 2, nu: 10, nv: 6 }), { p: (i & 1 ? outer : inner)(0.06 + i * 0.18) }, { slot: SLOT.frame }); // weld nodes
  }
  // steering damper across the head: anodised body, chromed rod, adjuster knob, ball joints on the frame rails
  const dy = -0.350, dz = -0.392, X = [0, Math.PI / 2, 0];
  b.add('chrome', sweep([[-0.088, dy, dz], [0.090, dy, dz]], { r: 0.0036, side: V(0, 1, 0), seg: 2, rad: 12 }), null, 0xe6eaee);
  b.add('metal', lathe([[0, -0.046], [0.0095, -0.046], [0.0112, -0.044], [0.0112, -0.030], [0.0102, -0.029], [0.0102, 0.026], [0.0112, 0.027], [0.0112, 0.041], [0.0095, 0.043], [0, 0.043]], 26), { p: [-0.012, dy, dz], r: X }, { slot: SLOT.fork });
  b.add('metal', lathe([[0.0108, -0.004], [0.0116, -0.003], [0.0116, 0.003], [0.0108, 0.004]], 26), { p: [-0.022, dy, dz], r: X }, 0x1a1b1e);
  b.add('metal', lathe([[0.0070, -0.002], [0.0070, 0.008], [0.0060, 0.0095], [0, 0.0095]], 14, 0.3), { p: [0.022, dy + 0.0095, dz + 0.002], r: [-1.25, 0, 0] }, 0x101114);
  b.add('satin', blob(0.0008, 0.0050, 0.0006, { n: 5, m: 4, nu: 8, nv: 4 }), { p: [0.022, dy + 0.0186, dz + 0.0052], r: [-1.25, 0, 0.5] }, WHITE);
  for (const x of [-0.088, 0.090]) { b.add('metal', blob(0.0078, 0.0070, 0.0078, { n: 2, m: 2, nu: 14, nv: 8 }), { p: [x, dy, dz] }, GUN); b.add('metal', lathe([[0, 0.004], [0.0022, 0.004], [0.0024, 0.0066], [0.0042, 0.0062], [0.0046, 0.004]], 14), { p: [x, dy + 0.003, dz], r: [-Math.PI / 2, 0, 0] }, SILVER); }
  // wiring loom and coolant hose running back under the tank, tied together
  const run = (x, y, r, k, c) => b.add(k, sweep([[x * 0.6, y + 0.03, -0.52], [x, y, -0.45], [x * 1.1, y - 0.012, -0.39], [x * 0.8, y - 0.022, -0.32], [x, y - 0.03, -0.27]], { r, side: V(1, 0, 0), seg: 18, rad: 8 }), null, c);
  run(-0.012, -0.392, 0.0052, 'rubber', 0x17181b); run(-0.0005, -0.394, 0.0040, 'satin', 0x1d1f23); run(0.030, -0.390, 0.0088, 'rubber', 0x121315); run(0.008, -0.396, 0.0026, 'satin', { slot: SLOT.accent });
  for (const z of [-0.418, -0.366]) b.add('satin', blob(0.0155, 0.0080, 0.0020, { n: 3, m: 4, nu: 16, nv: 4 }), { p: [-0.004, z < -0.4 ? -0.3985 : -0.4085, z] }, 0x08090a);
  // compressor volute (left) and charge pipe into the plenum
  const c = [-0.128, -0.372, -0.315], turn = Array.from({ length: 20 }, (_, i) => { const a = -0.6 + i / 19 * 5.4, r = 0.030; return [c[0] + Math.cos(a) * r, c[1] + 0.004, c[2] + Math.sin(a) * r]; });
  b.add('metal', sweep(turn, { r: (t) => { const q = lerp(0.007, 0.0145, t); return [q, q]; }, side: V(0, 1, 0), seg: 40, rad: 14 }), null, SILVER);
  b.add('metal', lathe([[0, 0.010], [0.006, 0.010], [0.0075, 0.004], [0.017, 0.003], [0.020, 0.010], [0.024, 0.010], [0.024, -0.008]], 32), { p: [c[0], c[1] + 0.006, c[2]], r: [-Math.PI / 2, 0, 0] }, GUN);
  for (let i = 0; i < 7; i++) b.add('metal', blob(0.0012, 0.0075, 0.0022, { n: 4, nu: 8, nv: 4 }), { p: [c[0] + Math.cos(i * 0.898) * 0.0115, c[1] + 0.0105, c[2] + Math.sin(i * 0.898) * 0.0115], r: [-Math.PI / 2, 0, -i * 0.898 + 0.9] }, 0xd6d9dc);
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
  const pts = [[-0.128, -0.118], [0.128, -0.118], [0.176, -0.088], [0.192, 0.06], [0.176, 0.118], [0.118, 0.148], [-0.118, 0.148], [-0.176, 0.118], [-0.192, 0.06], [-0.176, -0.088]].reverse();
  b.add('satin', plate(pts, 0.022, { spline: false, bevel: 0.008, tess: 0.05 }), { p: [0, 0, -0.034] }, { slot: SLOT.housing });
  b.add('chrome', loopTube(roundRectPts(w + 0.036, h + 0.036, 0.023, 8), 0.0024, -0.0024), null, { slot: SLOT.bezel });
  const ring = (ew, eh, r, z) => { const p = roundRectPts(ew, eh, r, 8); return (k) => [...p[k % p.length], z]; };
  const loops = [ring(w + 0.030, h + 0.030, 0.020, -0.012), ring(w + 0.030, h + 0.030, 0.020, 0.0), ring(w + 0.026, h + 0.026, 0.018, 0.005), ring(w + 0.019, h + 0.019, 0.014, 0.0066), ring(w + 0.011, h + 0.011, 0.01, 0.006), ring(w + 0.003, h + 0.003, 0.006, 0.0015), ring(w + 0.001, h + 0.001, 0.005, -0.004)];
  b.add('satin', grid((u, v, o) => { const k = Math.round(u * 36), j = Math.round(v * 6); o.set(...loops[j](k)); }, 36, 6, { wrap: true }), null, 0x0b0c0e);
  for (const x of [-1, 1]) for (const y of [-0.066, 0.092]) {
    b.add('metal', lathe([[0, 0.0005], [0.002, 0.0005], [0.0022, 0.0024], [0.0046, 0.0022], [0.0052, 0.0004], [0.0052, -0.002]], 18), { p: [x * 0.168, y, -0.004] }, SILVER);
  }
  decal(grid((u, v, o) => o.set(lerp(-0.075, 0.075, u), lerp(0.110, 0.138, v), -0.0032), 1, 1));
}

// ---- tank ----
const TZ0 = -0.348, TZ1 = 0.05;
// faceted section: flat top, sharp shoulder, undercut knee recess. [a, x, drop]
const SECTION = [[0, 0, 0], [0.30, 0.46, 0.030], [0.56, 0.86, 0.25], [0.78, 1, 0.56], [1, 0.86, 1]];
function tankPoint(a, v, o, lift = 0) { // a in [-1,1] across, v front -> back
  const z = lerp(TZ0, TZ1, v), q = Math.min(1, Math.abs(a));
  const w = 0.102 + 0.052 * smooth(0, 0.4, v) - 0.035 * smooth(0.55, 1, v);
  const nose = v < 0.12 ? 1 - Math.sqrt(1 - Math.pow(1 - v / 0.12, 2)) : 0;
  const crest = -0.292 + 0.026 * smooth(0, 0.35, v) - 0.085 * smooth(0.45, 1, v) - 0.075 * nose;
  let i = 0; while (i < 3 && q > SECTION[i + 1][0]) i++;
  const [a0, x0, d0] = SECTION[i], [a1, x1, d1] = SECTION[i + 1], k = (q - a0) / (a1 - a0);
  const dome = 0.004 * (1 - Math.min(1, q / 0.30) ** 2);
  return o.set(Math.sign(a) * w * lerp(x0, x1, k) * (1 - 0.12 * nose), crest - 0.15 * lerp(d0, d1, k) + dome + lift, z + 0.01 * nose);
}
export function buildTank(b, decal) {
  b.add('paint', grid((u, v, o) => tankPoint((u * 2 - 1) * 0.30, v, o), 14, 30, EYE), null, BODY2);
  for (const sd of [-1, 1]) for (let i = 1; i < 4; i++) b.add('paint', grid((u, v, o) => tankPoint(sd * lerp(SECTION[i][0], SECTION[i + 1][0], u), v, o), 5, 30, EYE), null, i === 3 ? { slot: SLOT.under } : BODY2);
  // twin racing stripe laid on the paint
  for (const s of [-1, 1]) b.add('paint', grid((u, v, o) => tankPoint(s * lerp(0.262, 0.296, u), lerp(0.10, 0.99, v), o, 0.0007), 2, 36, EYE), null, RED);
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
export const FORK_X = 0.104;
export function buildYoke(b) {
  const half = [[0.034, 0.03], [0.064, 0.026], [0.104, 0.039], [0.137, 0.023], [0.137, -0.023], [0.104, -0.039], [0.07, -0.027], [0.04, -0.036]];
  const pts = [[0, 0.034], ...half, [0, -0.052], ...half.slice().reverse().map(([x, y]) => [-x, y])];
  b.add('metal', plate(pts, 0.013, { bevel: 0.0035, curve: 90, tess: 0.02, holes: [[0.055, -0.002, 0.013, 0.010], [-0.055, -0.002, 0.013, 0.010]] }), { p: [0, 0, -0.013] }, 0x4c5056);
  b.add('satin', plate([[0.05, 0.02], [-0.05, 0.02], [-0.05, -0.02], [0.05, -0.02]], 0.002, { spline: false, bevel: 0 }), { p: [0, 0, -0.022] }, 0x050506);
  // steering stem nut: flanged ring, castle nut, hollow stem
  b.add('metal', lathe([[0.025, 0.002], [0.025, 0.006], [0.0235, 0.0078], [0.0205, 0.008], [0.0195, 0.0072]], 44), null, 0x2b2d31);
  b.add('metal', lathe([[0.0205, 0.006], [0.0205, 0.015], [0.0192, 0.0168], [0.0132, 0.017], [0.012, 0.0155], [0.012, -0.004]], 6, 0.3), { r: [0, 0, 0.26] }, SILVER);
  b.add('metal', lathe([[0.0145, 0.0165], [0.0145, 0.0185], [0.0118, 0.0192], [0.0108, 0.018], [0.0108, 0.002], [0, 0.0015]], 32), null, GUN);
  for (const s of [-1, 1]) {
    const p = [s * FORK_X, 0, 0];
    b.add('metal', lathe([[0.0285, 0.003], [0.0285, 0.011], [0.027, 0.0128], [0.0235, 0.013]], 44), { p }, 0x24262a);
    // broad anodised cap with two damping adjusters
    b.add('metal', lathe([[0.0262, 0.010], [0.0262, 0.0185], [0.0245, 0.0205], [0.0205, 0.0208], [0.0195, 0.0196]], 44), { p }, BLUE);
    b.add('satin', lathe([[0.0196, 0.0198], [0.0186, 0.0192], [0, 0.0192]], 40), { p }, 0x1e2024);
    for (const q of [-1, 1]) {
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
