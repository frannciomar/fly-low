// Sky dome: physical sky tables, sun, moon, stars, milky way, aurora, cirrus and ray-marched
// clouds. Drawn last among the opaque objects at depth 1, so hidden pixels cost nothing.
import * as THREE from 'three';
import { FOG_GLSL, fogData } from './fog.js';
import { LUT_W, LUT_H, MIE_G } from './scatter.js';

const VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
}`;

export const DOME_FRAG = /* glsl */`
precision highp float;
#define PI 3.14159265
varying vec3 vDir;
uniform sampler2D uSky, uMie, uNoise;
uniform float uGain, uCover, uDark, uCirrus, uStars, uAurora, uTime, uFlash, uEyeY, uFrame, uDisc, uStorm, uRain, uVeil;
uniform vec4 uBolt; // direction, strength of the current flash
uniform int uSteps;
uniform vec3 uSun, uSunCol, uCloudDir, uCloudSun, uCloudAmb, uCirrusCol, uNightCol, uMoon, uMoonCol, uGround;
uniform vec2 uOff;
${FOG_GLSL}

float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }

vec3 atmosphere(vec3 d) {
  float e = asin(clamp(d.y, 0.0, 1.0));
  float cosAz = dot(d.xz, uSun.xz) / (length(d.xz) * length(uSun.xz) + 1e-5);
  vec2 uv = vec2(acos(clamp(cosAz, -1.0, 1.0)) / PI, sqrt(e / (0.5 * PI)));
  uv = (uv * vec2(${LUT_W - 1}.0, ${LUT_H - 1}.0) + 0.5) / vec2(${LUT_W}.0, ${LUT_H}.0);
  float c = dot(d, uSun);
  const float g = ${MIE_G};
  float ph = 0.1194 * (1.0 - g * g) * (1.0 + c * c) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * c, 1.5));
  return (texture2D(uSky, uv).rgb + texture2D(uMie, uv).rgb * min(ph, 1.6)) * uGain;
}

float hg(float c, float g) { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5); }

#ifndef ENV
vec3 stars(vec3 d) {
  // slow rotation of the celestial sphere
  float a = uTime * 0.0006; mat2 r = mat2(cos(a), -sin(a), sin(a), cos(a));
  vec3 q = vec3(d.x, r * d.yz);
  vec3 p = q * 150.0, id = floor(p), f = fract(p) - 0.5;
  float h = hash13(id), s = 0.0;
  if (h > 0.965) {
    vec3 o = vec3(hash13(id + 7.1), hash13(id + 3.7), hash13(id + 9.3)) - 0.5;
    float dist = length(f - o * 0.6);
    float mag = pow(fract(h * 977.0), 5.0);
    s = smoothstep(0.24, 0.02, dist) * (0.22 + 2.6 * mag);
    s *= 0.75 + 0.25 * sin(uTime * (3.0 + 6.0 * fract(h * 131.0)) + h * 900.0);
  }
  vec3 col = s * mix(vec3(1.0, 0.72, 0.5), vec3(0.65, 0.8, 1.0), fract(h * 313.0));
  // milky way, laid out along its own great circle
  const vec3 B = vec3(0.5493, 0.3495, 0.7590), T1 = vec3(-0.8101, 0.0, 0.5863); // its pole, and a direction inside it
  float band = dot(q, B), b2 = band * band;
  // faint dust of stars, thicker along the band
  p = q * 290.0; id = floor(p); h = hash13(id + 5.3);
  col += vec3(0.75, 0.85, 1.0) * step(0.975 - 0.035 * exp(-b2 * 10.0), h) * smoothstep(0.40, 0.05, length(fract(p) - 0.5)) * (0.10 + 0.30 * fract(h * 719.0));
  if (b2 < 0.3) {
    vec2 m = vec2(atan(dot(q, T1), dot(q, cross(B, T1))), band) / PI;
    float n = textureLod(uNoise, m * 2.0, 0.0).b, n2 = textureLod(uNoise, m * 7.0 + 0.3, 0.0).b, dust = textureLod(uNoise, m * 4.0 + vec2(0.6, 0.1), 0.0).b;
    float mw = exp(-b2 * 15.0) * (0.15 + 0.95 * n) * (0.55 + 0.65 * n2) * (1.0 - 0.85 * exp(-b2 * 90.0) * smoothstep(0.42, 0.78, dust));
    col += mw * mix(vec3(0.075, 0.090, 0.135), vec3(0.150, 0.115, 0.100), exp(-b2 * 45.0) * n);
  }
  return col * uStars;
}

vec3 moon(vec3 d) {
  float c = dot(d, uMoon);
  vec3 col = uMoonCol * (0.05 * pow(max(c, 0.0), 180.0) + 0.012 * pow(max(c, 0.0), 14.0));
  const float R = 0.021;
  if (c > 0.999) {
    vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), uMoon)), y = cross(uMoon, x);
    vec2 p = vec2(dot(d, x), dot(d, y)) / R;
    float r2 = dot(p, p);
    if (r2 < 1.0) {
      vec3 n = vec3(p, sqrt(1.0 - r2));
      float lit = smoothstep(-0.05, 0.35, dot(n, normalize(vec3(0.75, 0.3, 0.6))));
      float mare = smoothstep(0.35, 0.8, texture2D(uNoise, p * 0.09 + 0.21).b);
      float pit = texture2D(uNoise, p * 0.35).g;
      col += uMoonCol * lit * mix(1.0, 0.5, mare) * (0.75 + 0.4 * pit) * smoothstep(1.0, 0.93, r2) * 2.2;
    }
  }
  return col;
}
#endif

vec3 aurora(vec3 d, float dither) {
  if (uAurora < 0.004 || d.y < 0.03) return vec3(0.0);
  vec3 sum = vec3(0.0);
  float T = uTime * 0.004;
  int n = uSteps > 6 ? 16 : 10;
  float total = float(n);
  for (int i = 0; i < 16; i++) {
    if (i >= n) break;
    float h = (float(i) + dither) / total;                       // 0 bottom .. 1 top of the curtain
    vec2 p = d.xz / (d.y + 0.12) * (1.0 + h * 0.75);
    p.x += 0.35 * sin(p.y * 0.7 + T * 9.0);
    vec2 q = vec2(p.x * 0.16 + T, p.y * 0.05 - T * 0.4);
    float w = texture2D(uNoise, q * 0.5).b;
    float ridge = 1.0 - abs(w * 2.0 - 1.0);                       // thin folded sheets
    ridge = smoothstep(0.80, 1.0, ridge);
    float rays = 0.45 + 0.9 * texture2D(uNoise, vec2(p.x * 0.45 + T * 2.0, p.y * 0.1)).b;
    float fall = exp(-h * 3.2) * smoothstep(0.0, 0.1, h);
    vec3 c = mix(vec3(0.08, 1.0, 0.42), vec3(0.55, 0.16, 0.9), smoothstep(0.1, 0.75, h));
    c += vec3(0.9, 0.1, 0.45) * exp(-h * 26.0) * 0.35;
    sum += c * ridge * rays * fall;
  }
  return sum * (16.0 / total) * uAurora * 0.16 * smoothstep(0.03, 0.3, d.y);
}

const float CB = 1.5, CT = 2.6;                                    // cloud base and top, km

float cloudShape(vec2 p, float lod) { return textureLod(uNoise, p / 19.0, lod).r; }

float cloudDensity(vec2 p, float h, float lod) {
  float r = cloudShape(p, lod);
  float thr = 1.0 - uCover;
  float body = (r - thr) / (0.22 + 0.55 * uCover);                 // 0 at the edge, grows inwards
  float d = body + 0.55 * smoothstep(0.92, 1.12, uCover) - h * 0.75 - (1.0 - smoothstep(0.0, 0.08, h)) * 0.12;
  if (d < -0.1) return 0.0;
  vec2 e = p / 3.8 + vec2(h * 0.23, -h * 0.17);
  d -= (textureLod(uNoise, e, lod + 0.5).g - 0.35) * 0.34 * (1.0 - 0.45 * uDark);
  d -= (textureLod(uNoise, p / 1.1176 + h * 0.13, lod + 1.5).g - 0.5) * 0.16;
  return clamp(d * 1.9, 0.0, 1.0);
}

vec4 clouds(vec3 d, vec3 behind, float dither) {
  if (d.y < 0.012 || uCover < 0.01) return vec4(0.0, 0.0, 0.0, 1.0);
  float inv = 1.0 / (d.y + 0.035);
  float ds = (CT - CB) * inv / float(uSteps);
  float seg = min(ds, 0.55);                                        // optical length per step
  float thick = (CT - CB) * min(inv, 1.7) * 0.75;
  float cosT = dot(d, uCloudDir);
  float ph = 0.55 + min(hg(cosT, 0.7) * 0.3, 2.6);
  float trans = 1.0;
  vec3 sum = vec3(0.0);
  vec2 toSun = uCloudDir.xz / max(uCloudDir.y, 0.28);
  float lod = clamp(log2(CB * inv * 0.22), 0.0, 4.0);
  for (int i = 0; i < 12; i++) {
    if (i >= uSteps || trans < 0.03) break;
    float h = (float(i) + 0.40 + 0.2 * dither) / float(uSteps);
    float t = CB * inv + h * thick;                                  // limited parallax keeps edges crisp
    vec2 p = d.xz * t + uOff;
    float dn = cloudDensity(p, h, lod);
    if (dn < 0.004) continue;
    // light reaching this point: two samples towards the sun plus the cloud above
    float a = cloudShape(p + toSun * 0.28, lod) - (1.0 - uCover) - h * 0.25;
    float b = cloudShape(p + toSun * 0.85, lod + 1.0) - (1.0 - uCover) - h * 0.35;
    float tau = max(a, 0.0) * 9.0 + max(b, 0.0) * 8.0 + dn * (1.0 - h) * 1.1;
    float beam = exp(-tau) * 0.85 + exp(-tau * 0.28) * 0.24;
    float powder = 1.0 - 0.55 * exp(-dn * 5.0);
    vec3 L = uCloudSun * beam * powder * ph * 0.17;
    L += uCloudAmb * mix(0.52 - 0.30 * uDark, 1.05, h) * (1.0 - 0.35 * dn * (1.0 - h));
    L += vec3(0.75, 0.82, 1.0) * uFlash * smoothstep(0.55, 0.95, textureLod(uNoise, p / 31.0 + 0.4, 1.0).b);
    float st = exp(-dn * seg * 6.0);
    sum += trans * (1.0 - st) * L;
    trans *= st;
  }
  // dissolve in the haze of the horizon
  float haze = exp(-CB * inv * 0.045);
  float vis = smoothstep(0.012, 0.07, d.y);
  sum = mix(behind * (1.0 - trans), sum, haze);
  return vec4(sum * vis, mix(1.0, trans, vis));
}

// Thunderstorm deck: a low, churning ceiling with ragged scud and rain shafts under it.
// Five texture reads and no marching, so the heaviest weather is the cheapest sky.
vec3 stormDeck(vec3 d, vec3 fog) {
  float inv = 1.0 / (d.y + 0.06), T = uTime * 0.012;
  float lod = clamp(log2(inv * 0.45), 0.0, 4.0);
  vec2 p = d.xz * 1.15 * inv + uOff * 1.7;
  float a = textureLod(uNoise, p / 15.0 + vec2(T, -T * 0.6) * 0.25, lod).b;
  vec2 q = p / 6.3 + (a - 0.5) * 0.22 + vec2(-T, T * 0.4) * 0.4;
  float b = textureLod(uNoise, q, lod).r;
  float c = textureLod(uNoise, p / 2.1 + (b - 0.5) * 0.10 + vec2(T, T) * 0.7, lod + 0.5).g;
  float relief = b - textureLod(uNoise, q + vec2(0.012, -0.022), lod + 1.0).r;   // light creeping in from the front
  float thick = b * 0.60 + a * 0.45 - c * 0.18;
  float dark = smoothstep(0.12, 0.82, thick);
  vec3 col = uCloudAmb * (mix(1.25, 0.30, dark) + clamp(relief * 2.6, -0.22, 0.45));
  float scud = smoothstep(0.60, 0.92, textureLod(uNoise, p / 4.4 + vec2(T * 3.0, -T) + (c - 0.5) * 0.03, lod + 0.5).r);
  col = mix(col, uCloudAmb * 0.34, scud * 0.75 * smoothstep(0.05, 0.3, d.y));
  col = mix(col, fog * 1.08, exp(-max(d.y, 0.0) * 6.5) * 0.85);
  float az = atan(d.x, -d.z);
  float shaft = textureLod(uNoise, vec2(az * 0.85 + d.y * 0.22 + T * 0.5, 0.31 + d.y * 0.10), 0.0).b;
  col = mix(col, fog * 0.72, smoothstep(0.42, 0.85, shaft) * smoothstep(0.42, 0.04, d.y) * uRain * 0.7);
  float g = max(dot(d, uBolt.xyz), 0.0), near = pow(g, 6.0) * 1.6 + pow(g, 40.0) * 3.0;
  col += vec3(0.66, 0.78, 1.05) * uBolt.w * (near * (0.35 + 1.1 * (1.0 - dark)) + 0.22 * (0.3 + b));
  return col;
}

vec3 skyColor(vec3 dir, float dither) {
  vec3 d = dir;
  if (d.y < 0.0) d = normalize(vec3(d.x, 0.0, d.z));
  vec3 fog = flFogColor(d);
  float veil = 1.0 - exp(-uVeil / (max(d.y, 0.0) + 0.05)); // falling rain and snow hang in front of the clouds too
  if (uStorm > 0.985) {
    float m = 1.0 - exp(-flMistDepth(d * 20000.0, 20000.0, uEyeY));
    return mix(stormDeck(d, fog), fog, max(max(exp(-max(d.y, 0.0) * 26.0), m), veil));
  }
  vec3 col = atmosphere(d);
  col += uNightCol * (0.55 + 0.9 * pow(1.0 - d.y, 4.0));
#ifndef ENV
  if (uStars > 0.003) col += stars(d) * smoothstep(0.0, 0.18, d.y);
  col += moon(d);
#endif
  col += aurora(d, dither);

  // high ice clouds, the first to catch the light before sunrise
  if (uCirrus > 0.01 && d.y > 0.02) {
    vec2 p = d.xz * (8.5 / (d.y + 0.06)) + uOff * 0.6;
    float w = texture2D(uNoise, p * 0.017 + 0.13).b, v = texture2D(uNoise, p * 0.041 + 0.57).b;
    // combed by the wind: fibres that bend with the large pattern, in two sizes
    vec2 q = vec2(p.x * 0.86 + p.y * 0.51, p.y * 0.86 - p.x * 0.51) + vec2(0.0, (w - 0.5) * 3.2 + (v - 0.5) * 0.8);
    float s = texture2D(uNoise, q * vec2(0.026, 0.078)).b, t = texture2D(uNoise, q * vec2(0.074, 0.19) + 0.37).b;
    float body = smoothstep(1.02 - 0.62 * uCirrus, 1.35 - 0.35 * uCirrus, w * 0.72 + v * 0.38);
    float c = body * (0.30 + 0.70 * smoothstep(0.25, 0.95, s * 0.62 + t * 0.45)) * (0.72 + 0.42 * t) * smoothstep(0.02, 0.16, d.y);
    float cs = dot(d, uCloudDir);
    col = mix(col, uCirrusCol * (0.5 + 0.35 * hg(cs, 0.6)) + uCloudAmb * 0.7, clamp(c * 0.8, 0.0, 0.85));
  }

  float c = dot(d, uSun);
#ifdef ENV
  col = min(col, vec3(6.0));
#else
  float ang = acos(min(c, 1.0));
  col += uSunCol * (smoothstep(0.0175, 0.0145, ang) * 14.0 + 0.9 * exp(-ang * 34.0)) * uDisc;
#endif

  vec4 cl = clouds(d, col, dither);
  col = col * cl.a + cl.rgb;

  if (uStorm > 0.004) col = mix(col, stormDeck(d, fog), uStorm);

  // join with the fog colour used by the terrain at the horizon
  float join = exp(-max(d.y, 0.0) * 26.0);
  float mist = 1.0 - exp(-flMistDepth(d * 20000.0, 20000.0, uEyeY));
  col = mix(col, fog, max(max(join, mist), veil));
  return col;
}

void main() {
  vec3 d = normalize(vDir);
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uFrame, vec2(0.06711056, 0.00583715))));
  vec3 col = skyColor(d, dither);
#ifdef ENV
  col = mix(col, uGround, smoothstep(0.02, -0.12, d.y));
#endif
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

export function createDome(noise, scatter) {
  const mk = () => {
    const t = new THREE.DataTexture(new Uint16Array(LUT_W * LUT_H * 4), LUT_W, LUT_H, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.generateMipmaps = false;
    return t;
  };
  const sky = mk(), mie = mk();
  const v = () => ({ value: new THREE.Vector3() }), n = (x = 0) => ({ value: x });
  const uniforms = {
    uSky: { value: sky }, uMie: { value: mie }, uNoise: { value: noise }, flSky: { value: fogData },
    uGain: n(1), uCover: n(0.3), uDark: n(), uCirrus: n(0.5), uStars: n(), uAurora: n(), uTime: n(), uFlash: n(), uEyeY: n(), uFrame: n(), uDisc: n(1), uStorm: n(), uRain: n(), uVeil: n(), uBolt: { value: new THREE.Vector4(0, 1, 0, 0) },
    uSteps: n(8), uSun: v(), uSunCol: v(), uCloudDir: v(), uCloudSun: v(), uCloudAmb: v(), uCirrusCol: v(), uNightCol: v(),
    uMoon: v(), uMoonCol: v(), uGround: v(), uOff: { value: new THREE.Vector2() },
  };
  const material = (env) => new THREE.ShaderMaterial({
    name: env ? 'SkyEnv' : 'Sky', uniforms: env ? { ...uniforms, uSteps: n(5), uFrame: n(0) } : uniforms, defines: env ? { ENV: 1 } : {},
    vertexShader: VERT, fragmentShader: DOME_FRAG, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
  });
  const geo = new THREE.IcosahedronGeometry(10, 4);
  const mesh = new THREE.Mesh(geo, material(false));
  mesh.name = 'sky'; mesh.frustumCulled = false; mesh.renderOrder = 1000;
  const envMesh = new THREE.Mesh(geo, material(true));
  envMesh.frustumCulled = false;

  const half = THREE.DataUtils.toHalfFloat;
  return {
    mesh, envMesh, uniforms,
    upload(gain) {
      for (const [tex, src] of [[sky, scatter.sky], [mie, scatter.mie]]) {
        const d = tex.image.data;
        for (let i = 0, j = 0; i < src.length; i += 3, j += 4) {
          for (let k = 0; k < 3; k++) d[j + k] = half(Math.min(src[i + k] * gain, 6e4));
        }
        tex.needsUpdate = true;
      }
    },
  };
}
