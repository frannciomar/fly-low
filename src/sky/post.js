// World -> HDR target -> half-size copy -> contact shading, eye adaptation, bloom, light shafts,
// motion blur, slow-motion ghosting, grade -> canvas,
// then the cockpit (layer 1) drawn sharp on top.
import * as THREE from 'three';

const VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const PREFILTER = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel;
vec3 pick(vec2 o) {
  vec3 c = min(texture2D(tSrc, vUv + o * uTexel).rgb, vec3(24.0));
  float l = max(c.r, max(c.g, c.b));
  float k = max(l - 0.85, 0.0); k = k * k / (k + 0.6);
  return c * k / (max(l, 1e-4) * (1.0 + 0.10 * l));
}
void main() {
  gl_FragColor = vec4(0.25 * (pick(vec2(-1.0, -1.0)) + pick(vec2(1.0, -1.0)) + pick(vec2(-1.0, 1.0)) + pick(vec2(1.0, 1.0))), 1.0);
}`;
const HALF = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc;
void main() { gl_FragColor = vec4(clamp(texture2D(tSrc, vUv).rgb, 0.0, 60.0), 1.0); }`;
// Ambient occlusion from depth alone, half size: grounds cars, rails, kerbs, walls and leaves.
const AO = /* glsl */`
varying vec2 vUv; uniform sampler2D tDepth; uniform vec2 uTexel, uTan, uNF; uniform float uAspect; uniform int uCount;
float lin(vec2 uv) { float d = textureLod(tDepth, uv, 0.0).x; return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }
vec3 at(vec2 uv) { uv = (floor(uv / uTexel) + 0.5) * uTexel; float z = lin(uv); return vec3((uv * 2.0 - 1.0) * uTan * z, z); }
void main() {
  vec2 tc = (floor(vUv / uTexel - 0.25) + 0.5) * uTexel; // the centre of one depth texel, never the corner between four
  vec3 p = at(tc);
  if (p.z > 75.0) { gl_FragColor = vec4(1.0); return; }
  vec3 l = p - at(tc - vec2(uTexel.x, 0.0)), r = at(tc + vec2(uTexel.x, 0.0)) - p, d = p - at(tc - vec2(0.0, uTexel.y)), u = at(tc + vec2(0.0, uTexel.y)) - p;
  vec3 dx = abs(l.z) < abs(r.z) ? l : r, dy = abs(d.z) < abs(u.z) ? d : u;
  vec3 n = normalize(cross(dy, dx)); // towards the eye
  float R = 0.55 + 0.022 * p.z;                          // metres, a little wider far away
  float reach = min(R / (p.z * uTan.y) * 0.5, 0.11);      // in picture heights
  float a = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), sum = 0.0, count = float(uCount);
  for (int i = 0; i < 12; i++) {
    if (i >= uCount) break;
    float t = (float(i) + 0.5) / count; a += 2.3999632;
    vec3 v = at(tc + vec2(cos(a) / uAspect, sin(a)) * reach * (0.08 + 0.92 * t)) - p;
    float q = dot(v, v), c = dot(v, n) - 0.012 * p.z * R;
    sum += max(c, 0.0) / (sqrt(q) + 0.02) * clamp(1.6 - q / (R * R), 0.0, 1.0);
  }
  float ao = clamp(1.0 - sum / count * 2.1, 0.0, 1.0);
  gl_FragColor = vec4(mix(ao, 1.0, smoothstep(30.0, 75.0, p.z)));
}`;
// The eye: one pixel that follows the brightness of the road ahead.
const EYE = /* glsl */`
uniform sampler2D tSrc, tHist; uniform float uRate;
void main() {
  float s = 0.0, w = 0.0;
  for (int i = 0; i < 40; i++) {
    float r = sqrt((float(i) + 0.5) / 40.0), a = float(i) * 2.3999632;
    vec2 uv = vec2(0.5 + 0.46 * r * cos(a), 0.56 + 0.34 * r * sin(a));
    vec3 c = texture2D(tSrc, uv).rgb; float k = 1.3 - r;
    s += k * log(0.004 + min(dot(c, vec3(0.2126, 0.7152, 0.0722)), 6.0)); w += k;
  }
  float l = exp(s / w), h = texture2D(tHist, vec2(0.5)).r;
  if (!(l > 0.0 && l < 100.0)) l = 0.15;
  if (!(h > 0.0 && h < 100.0)) h = l; // never let one bad pixel blind the eye
  gl_FragColor = vec4(mix(h, l, uRate), 0.0, 0.0, 1.0);
}`;
const DOWN = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel;
void main() {
  vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
  c += texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb;
  c += texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;
const UP = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uGain;
void main() {
  vec3 c = vec3(0.0);
  c += texture2D(tSrc, vUv + uTexel * vec2(-1.0, 0.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, 0.0)).rgb;
  c += texture2D(tSrc, vUv + uTexel * vec2(0.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(0.0, 1.0)).rgb;
  c += 2.0 * (texture2D(tSrc, vUv + uTexel * vec2(-0.5, -0.5)).rgb + texture2D(tSrc, vUv + uTexel * vec2(0.5, -0.5)).rgb);
  c += 2.0 * (texture2D(tSrc, vUv + uTexel * vec2(-0.5, 0.5)).rgb + texture2D(tSrc, vUv + uTexel * vec2(0.5, 0.5)).rgb);
  gl_FragColor = vec4(c / 12.0 * uGain, 1.0);
}`;
// light shafts: smear the bright pass away from the sun
const RAYS = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uSunUv; uniform float uAspect;
void main() {
  vec2 d = (uSunUv - vUv) / 20.0 * 0.85;
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec2 p = vUv + d * j; vec3 s = vec3(0.0); float w = 1.0;
  for (int i = 0; i < 20; i++) { s += min(texture2D(tSrc, p).rgb, vec3(2.0)) * w; w *= 0.94; p += d; }
  float r = length((uSunUv - vUv) * vec2(uAspect, 1.0));
  gl_FragColor = vec4(s / 11.8 * exp(-r * 1.6), 1.0);
}`;
const GHOST = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc, tHist; uniform vec2 uVP; uniform float uKeep;
void main() {
  vec2 v = vUv - uVP;
  vec3 c = vec3(0.0);
  for (int i = 0; i < 6; i++) c += min(texture2D(tSrc, vUv - v * (0.018 * float(i))).rgb, vec3(8.0));
  vec3 h = texture2D(tHist, vUv - v * 0.012).rgb;
  gl_FragColor = vec4(mix(c / 6.0, h, uKeep), 1.0);
}`;

export const ADAPT = 'clamp(pow(uKey / max(texture2D(tEye, vec2(0.5)).r, 1e-3), 0.46), 0.52, 1.45)';

const FINAL = /* glsl */`
varying vec2 vUv;
uniform sampler2D tSrc, tDepth, tBloom, tRays, tGhost, tHalf, tAO, tEye;
uniform vec2 uTexel, uVP;
uniform int uTaps;
uniform vec3 uAngel; // where the mascot is on the picture: centre, radius in picture heights (0 = not there)
uniform float uFxaa, uWarp, uHeat, uTanY, uAO, uKey;
uniform float uAspect, uNear, uFar, uTravel, uEdge, uSlow, uImpact, uGhostMix, uBloom, uRays, uTime, uDark;
uniform vec3 uRayCol;
#include <tonemapping_pars_fragment>

float luma(vec3 c) { return dot(c / (1.0 + max(c.r, max(c.g, c.b))), vec3(0.299, 0.587, 0.114)); }

vec3 crisp(vec2 uv) {
  vec3 m = texture2D(tSrc, uv).rgb;
  if (uFxaa > 0.5) {
  vec3 a = texture2D(tSrc, uv + uTexel * vec2(-1.0, -1.0)).rgb, b = texture2D(tSrc, uv + uTexel * vec2(1.0, -1.0)).rgb;
  vec3 c = texture2D(tSrc, uv + uTexel * vec2(-1.0, 1.0)).rgb, d = texture2D(tSrc, uv + uTexel * vec2(1.0, 1.0)).rgb;
  float lm = luma(m), la = luma(a), lb = luma(b), lc = luma(c), ld = luma(d);
  float lo = min(lm, min(min(la, lb), min(lc, ld))), hi = max(lm, max(max(la, lb), max(lc, ld)));
  if (hi - lo > max(0.02, hi * 0.10)) {
    vec2 dir = vec2(-((la + lb) - (lc + ld)), (la + lc) - (lb + ld));
    float k = 1.0 / (min(abs(dir.x), abs(dir.y)) + max((la + lb + lc + ld) * 0.03, 0.004));
    dir = clamp(dir * k, -6.0, 6.0) * uTexel;
    vec3 p = 0.5 * (texture2D(tSrc, uv - dir * 0.1667).rgb + texture2D(tSrc, uv + dir * 0.1667).rgb);
    vec3 q = 0.5 * p + 0.25 * (texture2D(tSrc, uv - dir * 0.5).rgb + texture2D(tSrc, uv + dir * 0.5).rgb);
    float lq = luma(q);
    m = (lq < lo || lq > hi) ? p : q;
  } else m = max(m + (m - 0.25 * (a + b + c + d)) * 0.30, 0.0); // away from edges: bring back texture detail
  }
  return m;
}

float viewZ(vec2 uv) { return uNear * uFar / (uFar - texture2D(tDepth, uv).x * (uFar - uNear)); }

// The mascot flies with the rider, so it must not smear. Its pixels carry a depth nothing else has (power/rig.js,
// 'mascot-depth': just short of the far plane; the sky itself stays at 1).
bool angel(vec2 uv) { float e = 1.0 - texture2D(tDepth, uv).x; return e > 1.5e-7 && e < 1.0e-6; }

float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  #define VH(c) fract(sin(dot(mod(c, 289.0), vec2(12.9898, 78.233))) * 43758.5453)
  return mix(mix(VH(i), VH(i + vec2(1.0, 0.0)), f.x), mix(VH(i + vec2(0.0, 1.0)), VH(i + 1.0), f.x), f.y);
}

float shade(vec2 uv) {
  vec2 o = uTexel * 2.6;
  return 0.25 * (texture2D(tAO, uv + vec2(-o.x, -o.y * 0.5)).r + texture2D(tAO, uv + vec2(o.x * 0.5, -o.y)).r + texture2D(tAO, uv + vec2(o.x, o.y * 0.5)).r + texture2D(tAO, uv + vec2(-o.x * 0.5, o.y)).r);
}

void main() {
  vec2 v = vUv - uVP;
  float r = length(v * vec2(max(uAspect, 0.95), 1.0)); // in portrait the sides of the picture count as its edges too
  // at the top end the picture itself stretches away from the vanishing point
  vec2 uv = vUv - v * uWarp * smoothstep(0.12, 1.0, r);
  // Hot asphalt. Only what is far away and close to the horizon trembles: small, irregular, flattened cells of
  // air rising, mostly bending the picture up and down. Near road, sky and cockpit side stay still.
  float mirage = 0.0; vec2 mirageUv = uv;
  if (uHeat > 0.001) {
    float dy = uVP.y - uv.y; // above 0: below the horizon
    float band = smoothstep(-0.014, -0.002, dy) * (1.0 - smoothstep(0.018, 0.055, dy));
    if (band > 0.0) {
      float zh = viewZ(uv);
      float far = smoothstep(35.0, 210.0, zh) * (1.0 - smoothstep(900.0, 1600.0, zh));
      vec2 p = vec2(uv.x * uAspect * 95.0, uv.y * 330.0 - uTime * 2.6);
      vec2 wob = vec2(vnoise(p + 17.3) + 0.5 * vnoise(p * 2.1 - vec2(0.0, uTime * 3.1)), vnoise(p) + 0.5 * vnoise(p * 2.1 + vec2(5.2, -uTime * 3.7))) / 1.5 - 0.5;
      float gust = 0.65 + 0.7 * vnoise(vec2(uv.x * 7.0 - uTime * 0.35, uTime * 0.8));
      vec2 q = uv + uHeat * band * far * gust * wob * vec2(0.0022, 0.0056);
      float zq = viewZ(q);
      if (zq > zh * 0.6) uv = q; // never drag something close into the distance
      // inferior mirage: patches of the far road turn into a mirror of what stands above it, the "puddle" that runs away
      float ground = smoothstep(0.03, 0.16, (zh - viewZ(uv - vec2(0.0, 0.004))) / zh);
      float onRoad = 1.0 - smoothstep(9.0, 16.0, abs(uv.x - uVP.x) * 2.0 * uTanY * uAspect * zh);
      float patchy = smoothstep(0.30, 0.72, vnoise(vec2(uv.x * uAspect * 38.0 + uTime * 0.25, uv.y * 420.0 - uTime * 1.4)));
      mirage = uHeat * ground * onRoad * patchy * smoothstep(75.0, 170.0, zh) * (1.0 - smoothstep(600.0, 1100.0, zh)) * step(0.0, dy);
      mirageUv = vec2(uv.x + wob.x * 0.004, uVP.y + dy * 1.4 + 0.002 + wob.y * 0.003);
    }
  }
  v = uv - uVP;
  float zb = texture2D(tDepth, uv).x;
  float z = uNear * uFar / (uFar - zb * (uFar - uNear));
  float solid = step(z, uFar * 0.98);

  // Exact smear of a static world when the camera advances uTravel metres, plus a lens-like
  // smear towards the edges.
  float amt = uTravel / (z + uTravel) * smoothstep(0.02, 0.22, r);
  amt += uEdge * smoothstep(0.24, 0.95, r) * mix(0.14, 1.0, solid); // the sky is too far away to smear much
  amt = min(amt, 0.40);
  vec2 stepv = v * amt;
  float px = length(stepv / uTexel);

  vec3 col; float ao = 1.0;
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * floor(uTime * 60.0), vec2(0.06711056, 0.00583715))));
  // only where the smear can reach the mascot is every sample checked against it
  bool close = false;
  if (uAngel.z > 0.0) {
    vec2 asp = vec2(uAspect, 1.0), a = (uAngel.xy - uv) * asp, b = -stepv * asp;
    close = length(a - b * clamp(dot(a, b) / max(dot(b, b), 1e-9), 0.0, 1.0)) < uAngel.z;
  }
  if (px < 1.5 || (close && angel(uv))) { col = crisp(uv); if (uAO > 0.0) ao = shade(uv); }
  else {
    bool wide = px > 2.2 * float(uTaps); // long smears read the half-size copy: no weave between the samples
    vec3 sum = vec3(0.0), wsum = vec3(0.0);
    float ca = 0.45 * uSlow + 1.2 * uImpact;
    for (int i = 0; i < 16; i++) {
      if (i >= uTaps) break;
      float t = (float(i) + n) / float(uTaps);
      vec3 w = max(vec3(1.0) + ca * vec3(0.5 - t, -abs(t - 0.5), t - 0.5) * 2.0, 0.02);
      vec2 q = uv - stepv * t;
      if (close) { // leave out the mascot and its soft outline
        vec2 m = uTexel * (wide ? 2.0 : 1.0), c = vec2(m.x, -m.y); // the half-size copy bleeds further
        if (angel(q) || angel(q + m) || angel(q - m) || (wide && (angel(q + c) || angel(q - c)))) continue;
      }
      sum += min(wide ? texture2D(tHalf, q).rgb : texture2D(tSrc, q).rgb, vec3(16.0)) * w; wsum += w;
    }
    col = wsum.g > 0.0 ? sum / wsum : texture2D(tSrc, uv).rgb;
    if (uAO > 0.0) ao = (texture2D(tAO, uv - stepv * (0.17 * n)).r + texture2D(tAO, uv - stepv * (0.33 + 0.33 * n)).r + texture2D(tAO, uv - stepv * (0.67 + 0.33 * n)).r) / 3.0;
  }

  if (mirage > 0.001) col = mix(col, min(texture2D(tSrc, mirageUv).rgb, vec3(16.0)), mirage * 0.8);

  if (uAO > 0.0) { ao = 1.0 - (1.0 - ao) * uAO; col *= mix(vec3(ao), vec3(1.0), 0.45 * (1.0 - ao) * col / (col + 0.35)); } // bright, lit surfaces bounce light back

  if (uGhostMix > 0.001) col = mix(col, texture2D(tGhost, vUv).rgb, uGhostMix * (0.35 + 0.65 * smoothstep(0.05, 0.6, r)));
  col += texture2D(tBloom, vUv).rgb * uBloom;
  if (uRays > 0.001) col += texture2D(tRays, vUv).rgb * uRayCol * uRays;

  // the eye adapts within one stop, slowly: snow glare, tunnels, the depth of night
  col *= ${ADAPT};

  // grade
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = max(mix(vec3(l), col, 1.06 - 0.10 * uSlow), 0.0);
  vec3 tint = mix(vec3(0.86, 0.99, 1.14), vec3(1.10, 1.0, 0.88), smoothstep(0.02, 0.7, l));
  col *= mix(vec3(1.0), tint, 0.18 + 0.35 * uSlow);
  float vig = length((vUv - 0.5) * vec2(mix(1.0, uAspect, 0.5), 1.0));
  col *= 1.0 - (0.35 + 0.35 * uSlow) * smoothstep(0.32, 1.0, vig);

  col = ACESFilmicToneMapping(col);
  col = mix(col * 12.92, 1.055 * pow(max(col, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
  // film grain, which also hides banding in dark skies
  vec3 p3 = fract(vec3(gl_FragCoord.xyx) * 0.1031 + fract(uTime * 7.13)); p3 += dot(p3, p3.yzx + 33.33);
  vec2 g = fract((p3.xx + p3.yz) * p3.zy);
  float mid = dot(col, vec3(0.333)); mid = mid * (1.0 - mid) * 4.0;
  col += (g.x + g.y - 1.0) * (0.0045 + (0.006 + 0.012 * uDark + 0.006 * uSlow) * mid);
  gl_FragColor = vec4(col, 1.0);
}`;

// One ladder from 'alta' (0) to 'baixa' (4). 'media' is 2; 'auto' moves along it.
// ratio: cap of the canvas pixel ratio | scale: world resolution relative to the canvas | mips: bloom levels
// taps: motion blur samples | clouds: ray-march steps | shadow: map size, 0 off | ao: contact shading samples, 0 off | fx: particle level | env: seconds between refreshes
export const TIERS = {
  desktop: [
    { ratio: 2, scale: 1, samples: 4, mips: 5, taps: 14, clouds: 11, fxaa: 0, rays: 1, ghost: 1, shadow: 2048, fx: 2, ao: 12, env: 3 },
    { ratio: 1.75, scale: 0.85, samples: 4, mips: 5, taps: 12, clouds: 9, fxaa: 0, rays: 1, ghost: 1, shadow: 2048, fx: 2, ao: 10, env: 4 },
    { ratio: 1.5, scale: 0.75, samples: 2, mips: 4, taps: 9, clouds: 6, fxaa: 0, rays: 1, ghost: 1, shadow: 1024, fx: 1, ao: 7, env: 6 },
    { ratio: 1.25, scale: 0.72, samples: 0, mips: 3, taps: 8, clouds: 5, fxaa: 1, rays: 0, ghost: 1, shadow: 0, fx: 1, ao: 0, env: 8 },
    { ratio: 1, scale: 0.72, samples: 0, mips: 2, taps: 8, clouds: 4, fxaa: 0, rays: 0, ghost: 0, shadow: 0, fx: 0, ao: 0, env: 12 },
  ],
  mobile: [
    { ratio: 2, scale: 0.9, samples: 0, mips: 4, taps: 10, clouds: 8, fxaa: 1, rays: 1, ghost: 1, shadow: 0, fx: 2, ao: 8, env: 3 },
    { ratio: 1.75, scale: 0.85, samples: 0, mips: 4, taps: 9, clouds: 7, fxaa: 1, rays: 1, ghost: 1, shadow: 0, fx: 2, ao: 7, env: 5 },
    { ratio: 1.5, scale: 0.8, samples: 0, mips: 3, taps: 8, clouds: 5, fxaa: 1, rays: 1, ghost: 1, shadow: 0, fx: 1, ao: 0, env: 7 },
    { ratio: 1.25, scale: 0.74, samples: 0, mips: 3, taps: 8, clouds: 4, fxaa: 1, rays: 0, ghost: 1, shadow: 0, fx: 1, ao: 0, env: 9 },
    { ratio: 1, scale: 0.58, samples: 0, mips: 2, taps: 8, clouds: 3, fxaa: 0, rays: 0, ghost: 0, shadow: 0, fx: 0, ao: 0, env: 14 },
  ],
};

export function createPost(renderer, mobile, first) {
  const tiers = mobile ? TIERS.mobile : TIERS.desktop;
  const ext = renderer.extensions;
  const hdr = ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float');
  const type = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const cam = new THREE.Camera();
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const quad = new THREE.Mesh(tri, null);
  quad.frustumCulled = false;

  const n = (value = 0) => ({ value }), v2 = () => ({ value: new THREE.Vector2() });
  const make = (name, fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({
    name, vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, fog: false, ...extra,
  });
  const mPre = make('BloomPrefilter', PREFILTER, { tSrc: n(null), uTexel: v2() });
  const mHalf = make('Half', HALF, { tSrc: n(null) });
  const mAO = make('AO', AO, { tDepth: n(null), uTexel: v2(), uTan: v2(), uNF: v2(), uAspect: n(1), uCount: n(8) });
  const mEye = make('Eye', EYE, { tSrc: n(null), tHist: n(null), uRate: n(1) });
  const mDown = make('BloomDown', DOWN, { tSrc: n(null), uTexel: v2() });
  const mUp = make('BloomUp', UP, { tSrc: n(null), uTexel: v2(), uGain: n(1) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  const mRays = make('Rays', RAYS, { tSrc: n(null), uSunUv: v2(), uAspect: n(1) });
  const mGhost = make('Ghost', GHOST, { tSrc: n(null), tHist: n(null), uVP: v2(), uKeep: n(0) });
  const U = {
    tSrc: n(null), tDepth: n(null), tBloom: n(null), tRays: n(null), tGhost: n(null), uTexel: v2(), uVP: v2(), uAngel: { value: new THREE.Vector3() },
    uAspect: n(1), uNear: n(0.1), uFar: n(6000), uTravel: n(), uEdge: n(), uSlow: n(), uImpact: n(), uGhostMix: n(), uBloom: n(0.2), uRays: n(), uTime: n(), uDark: n(), uTaps: n(8), uFxaa: n(0), uWarp: n(0), uHeat: n(0), uTanY: n(1), tHalf: n(null), tAO: n(null), tEye: n(null), uAO: n(0), uKey: n(0.16),
    uRayCol: { value: new THREE.Vector3(1, 1, 1) }, toneMappingExposure: n(1),
  };
  const mFinal = make('Composite', FINAL, U);

  let W = 1, H = 1, tier = first;
  let scene = null, mips = [], rays = null, half = null, ao = null, ghost = [null, null], ghostLive = false;
  const eye = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
  let eyeLive = false;

  const rt = (w, h) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type, depthBuffer: false, generateMipmaps: false });

  function free() {
    if (scene) { scene.depthTexture.dispose(); scene.dispose(); }
    mips.forEach((m) => m.dispose()); rays?.dispose(); half?.dispose(); ao?.dispose(); ghost[0]?.dispose(); ghost[1]?.dispose();
    scene = null; rays = half = ao = null; ghost = [null, null]; mips = []; ghostLive = false;
  }

  function build() {
    free();
    const t = tiers[tier], w = Math.max(2, Math.round(W * t.scale)), h = Math.max(2, Math.round(H * t.scale));
    const depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    depthTexture.minFilter = depthTexture.magFilter = THREE.NearestFilter;
    scene = new THREE.WebGLRenderTarget(w, h, { type, samples: t.samples, depthBuffer: true, stencilBuffer: false, depthTexture, generateMipmaps: false });
    for (let i = 0; i < t.mips; i++) mips.push(rt(w >> (i + 2), h >> (i + 2)));
    rays = rt(w >> 2, h >> 2); half = rt(w >> 1, h >> 1);
    if (t.ao) ao = new THREE.WebGLRenderTarget(w >> 1, h >> 1, { depthBuffer: false, generateMipmaps: false });
  }

  function blit(material, target) { quad.material = material; renderer.setRenderTarget(target); renderer.render(quad, cam); }

  return {
    tiers,
    get tier() { return tier; },
    get spec() { return tiers[tier]; },
    setTier(t) { t = Math.min(tiers.length - 1, Math.max(0, t)); if (t !== tier) { tier = t; if (scene) build(); } },
    setSize(w, h) { if (w !== W || h !== H || !scene) { W = w; H = h; build(); } },
    get target() { return scene; },
    uniforms: U,
    // the eye is somewhere new: adapt at once
    blink() { eyeLive = false; },
    // p: { slow, rays, sunUv, near, far, vp, dt, tanY }
    composite(p) {
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      const tex = scene.texture, w = scene.width, h = scene.height;

      mHalf.uniforms.tSrc.value = tex; blit(mHalf, half);
      const e = mEye.uniforms;
      e.tSrc.value = half.texture; e.tHist.value = eye[0].texture; e.uRate.value = eyeLive ? 1 - Math.exp(-p.dt * 1.3) : 1;
      blit(mEye, eye[1]); eye.reverse(); eyeLive = true;
      if (ao) {
        const a = mAO.uniforms;
        a.tDepth.value = scene.depthTexture; a.uTexel.value.set(1 / w, 1 / h); a.uTan.value.set(p.tanY * W / H, p.tanY); a.uNF.value.set(p.near, p.far); a.uAspect.value = W / H; a.uCount.value = tiers[tier].ao;
        blit(mAO, ao);
      }
      mPre.uniforms.tSrc.value = half.texture; mPre.uniforms.uTexel.value.set(1 / half.width, 1 / half.height);
      blit(mPre, mips[0]);
      if (p.rays > 0.001) {
        mRays.uniforms.tSrc.value = mips[0].texture; mRays.uniforms.uSunUv.value.copy(p.sunUv); mRays.uniforms.uAspect.value = W / H;
        blit(mRays, rays);
      }
      for (let i = 1; i < mips.length; i++) {
        mDown.uniforms.tSrc.value = mips[i - 1].texture; mDown.uniforms.uTexel.value.set(1 / mips[i - 1].width, 1 / mips[i - 1].height);
        blit(mDown, mips[i]);
      }
      for (let i = mips.length - 1; i > 0; i--) {
        mUp.uniforms.tSrc.value = mips[i].texture; mUp.uniforms.uTexel.value.set(1 / mips[i].width, 1 / mips[i].height);
        mUp.uniforms.uGain.value = 0.85;
        blit(mUp, mips[i - 1]);
      }

      if (p.slow > 0.001 && tiers[tier].ghost) {
        if (!ghost[0]) { ghost = [rt(w >> 1, h >> 1), rt(w >> 1, h >> 1)]; ghostLive = false; }
        const g = mGhost.uniforms;
        g.tSrc.value = tex; g.tHist.value = ghost[0].texture; g.uVP.value.copy(p.vp); g.uKeep.value = ghostLive ? 0.86 : 0;
        blit(mGhost, ghost[1]);
        ghost.reverse(); ghostLive = true;
      } else ghostLive = false;

      U.tSrc.value = tex; U.tDepth.value = scene.depthTexture; U.tBloom.value = mips[0].texture; U.tRays.value = rays.texture;
      U.tHalf.value = half.texture; U.tEye.value = eye[0].texture; U.tAO.value = ao ? ao.texture : null; U.uAO.value = ao ? 0.85 : 0;
      U.tGhost.value = ghostLive ? ghost[0].texture : null;
      U.uTexel.value.set(1 / w, 1 / h); U.uVP.value.copy(p.vp); U.uAspect.value = W / H;
      U.uNear.value = p.near; U.uFar.value = p.far; U.uRays.value = p.rays; U.uSlow.value = p.slow; U.uTanY.value = p.tanY;
      U.uGhostMix.value = ghostLive ? p.slow * 0.30 : 0; U.uTaps.value = tiers[tier].taps; U.uFxaa.value = tiers[tier].fxaa; U.toneMappingExposure.value = renderer.toneMappingExposure;
      renderer.setRenderTarget(null);
      renderer.clear();
      blit(mFinal, null);
      renderer.autoClear = auto;
    },
  };
}
