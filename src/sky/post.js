// World -> HDR target -> bloom, light shafts, motion blur, slow-motion ghosting, grade -> canvas,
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

const FINAL = /* glsl */`
varying vec2 vUv;
uniform sampler2D tSrc, tDepth, tBloom, tRays, tGhost;
uniform vec2 uTexel, uVP;
uniform int uTaps;
uniform float uFxaa, uWarp, uHeat;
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
  }
  }
  return m;
}

void main() {
  vec2 v = vUv - uVP;
  float r = length(v * vec2(uAspect, 1.0));
  // at the top end the picture itself stretches away from the vanishing point
  vec2 uv = vUv - v * uWarp * smoothstep(0.12, 1.0, r);
  // hot asphalt: the air shimmers in a thin band above the vanishing point
  if (uHeat > 0.001) {
    float b = (uv.y - uVP.y + 0.035) / 0.055, w = uv.y * 190.0 - uTime * 7.0;
    uv += uHeat * exp(-b * b) * vec2(sin(w + sin(uv.x * 37.0 + uTime * 2.0) * 1.7), 0.6 * sin(w * 0.7 + uv.x * 60.0)) * 0.0028;
  }
  v = uv - uVP;
  float zb = texture2D(tDepth, uv).x;
  float z = uNear * uFar / (uFar - zb * (uFar - uNear));
  float solid = step(z, uFar * 0.98);

  // Exact smear of a static world when the camera advances uTravel metres, plus a lens-like
  // smear towards the edges.
  float amt = uTravel / (z + uTravel) * smoothstep(0.02, 0.22, r);
  amt += uEdge * smoothstep(0.24, 0.95, r) * mix(0.35, 1.0, solid);
  amt = min(amt, 0.34);
  vec2 stepv = v * amt;
  float px = length(stepv / uTexel);

  vec3 col;
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * floor(uTime * 60.0), vec2(0.06711056, 0.00583715))));
  if (px < 1.5) col = crisp(uv);
  else {
    vec3 sum = vec3(0.0), wsum = vec3(0.0);
    float ca = 0.45 * uSlow + 1.2 * uImpact;
    for (int i = 0; i < 16; i++) {
      if (i >= uTaps) break;
      float t = (float(i) + n) / float(uTaps);
      vec3 w = max(vec3(1.0) + ca * vec3(0.5 - t, -abs(t - 0.5), t - 0.5) * 2.0, 0.02);
      sum += min(texture2D(tSrc, uv - stepv * t).rgb, vec3(16.0)) * w; wsum += w;
    }
    col = sum / wsum;
  }

  if (uGhostMix > 0.001) col = mix(col, texture2D(tGhost, vUv).rgb, uGhostMix * (0.35 + 0.65 * smoothstep(0.05, 0.6, r)));
  col += texture2D(tBloom, vUv).rgb * uBloom;
  if (uRays > 0.001) col += texture2D(tRays, vUv).rgb * uRayCol * uRays;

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
  float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.7, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  col += g * (0.010 + 0.014 * uDark + 0.006 * uSlow);
  gl_FragColor = vec4(col, 1.0);
}`;

// One ladder from 'alta' (0) to 'baixa' (4). 'media' is 2; 'auto' moves along it.
// ratio: cap of the canvas pixel ratio | scale: world resolution relative to the canvas | mips: bloom levels
// taps: motion blur samples | clouds: ray-march steps | shadow: map size, 0 off | fx: particle level | env: seconds between refreshes
export const TIERS = {
  desktop: [
    { ratio: 2, scale: 1, samples: 4, mips: 5, taps: 14, clouds: 11, fxaa: 0, rays: 1, ghost: 1, shadow: 2048, fx: 2, env: 3 },
    { ratio: 1.75, scale: 0.85, samples: 4, mips: 5, taps: 12, clouds: 9, fxaa: 0, rays: 1, ghost: 1, shadow: 2048, fx: 2, env: 4 },
    { ratio: 1.5, scale: 0.75, samples: 2, mips: 4, taps: 9, clouds: 6, fxaa: 0, rays: 1, ghost: 1, shadow: 1024, fx: 1, env: 6 },
    { ratio: 1.25, scale: 0.72, samples: 0, mips: 3, taps: 8, clouds: 5, fxaa: 1, rays: 0, ghost: 1, shadow: 0, fx: 1, env: 8 },
    { ratio: 1, scale: 0.72, samples: 0, mips: 2, taps: 8, clouds: 4, fxaa: 0, rays: 0, ghost: 0, shadow: 0, fx: 0, env: 12 },
  ],
  mobile: [
    { ratio: 2, scale: 0.9, samples: 0, mips: 4, taps: 10, clouds: 8, fxaa: 1, rays: 1, ghost: 1, shadow: 0, fx: 2, env: 3 },
    { ratio: 1.75, scale: 0.85, samples: 0, mips: 4, taps: 9, clouds: 7, fxaa: 1, rays: 1, ghost: 1, shadow: 0, fx: 2, env: 5 },
    { ratio: 1.5, scale: 0.8, samples: 0, mips: 3, taps: 8, clouds: 5, fxaa: 1, rays: 1, ghost: 1, shadow: 0, fx: 1, env: 7 },
    { ratio: 1.25, scale: 0.74, samples: 0, mips: 3, taps: 8, clouds: 4, fxaa: 1, rays: 0, ghost: 1, shadow: 0, fx: 1, env: 9 },
    { ratio: 1, scale: 0.7, samples: 0, mips: 2, taps: 8, clouds: 3, fxaa: 0, rays: 0, ghost: 0, shadow: 0, fx: 0, env: 14 },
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
  const mDown = make('BloomDown', DOWN, { tSrc: n(null), uTexel: v2() });
  const mUp = make('BloomUp', UP, { tSrc: n(null), uTexel: v2(), uGain: n(1) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  const mRays = make('Rays', RAYS, { tSrc: n(null), uSunUv: v2(), uAspect: n(1) });
  const mGhost = make('Ghost', GHOST, { tSrc: n(null), tHist: n(null), uVP: v2(), uKeep: n(0) });
  const U = {
    tSrc: n(null), tDepth: n(null), tBloom: n(null), tRays: n(null), tGhost: n(null), uTexel: v2(), uVP: v2(),
    uAspect: n(1), uNear: n(0.1), uFar: n(6000), uTravel: n(), uEdge: n(), uSlow: n(), uImpact: n(), uGhostMix: n(), uBloom: n(0.2), uRays: n(), uTime: n(), uDark: n(), uTaps: n(8), uFxaa: n(0), uWarp: n(0), uHeat: n(0),
    uRayCol: { value: new THREE.Vector3(1, 1, 1) }, toneMappingExposure: n(1),
  };
  const mFinal = make('Composite', FINAL, U);

  let W = 1, H = 1, tier = first;
  let scene = null, mips = [], rays = null, ghost = [null, null], ghostLive = false;

  const rt = (w, h) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type, depthBuffer: false, generateMipmaps: false });

  function free() {
    if (scene) { scene.depthTexture.dispose(); scene.dispose(); }
    mips.forEach((m) => m.dispose()); rays?.dispose(); ghost[0]?.dispose(); ghost[1]?.dispose();
    scene = null; rays = null; ghost = [null, null]; mips = []; ghostLive = false;
  }

  function build() {
    free();
    const t = tiers[tier], w = Math.max(2, Math.round(W * t.scale)), h = Math.max(2, Math.round(H * t.scale));
    const depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    depthTexture.minFilter = depthTexture.magFilter = THREE.NearestFilter;
    scene = new THREE.WebGLRenderTarget(w, h, { type, samples: t.samples, depthBuffer: true, stencilBuffer: false, depthTexture, generateMipmaps: false });
    for (let i = 0; i < t.mips; i++) mips.push(rt(w >> (i + 2), h >> (i + 2)));
    rays = rt(w >> 2, h >> 2);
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
    // p: { slow, rays, sunUv, near, far, vp }
    composite(p) {
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      const tex = scene.texture, w = scene.width, h = scene.height;

      mPre.uniforms.tSrc.value = tex; mPre.uniforms.uTexel.value.set(1 / w, 1 / h);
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
      U.tGhost.value = ghostLive ? ghost[0].texture : null;
      U.uTexel.value.set(1 / w, 1 / h); U.uVP.value.copy(p.vp); U.uAspect.value = W / H;
      U.uNear.value = p.near; U.uFar.value = p.far; U.uRays.value = p.rays; U.uSlow.value = p.slow;
      U.uGhostMix.value = ghostLive ? p.slow * 0.30 : 0; U.uTaps.value = tiers[tier].taps; U.uFxaa.value = tiers[tier].fxaa; U.toneMappingExposure.value = renderer.toneMappingExposure;
      renderer.setRenderTarget(null);
      renderer.clear();
      blit(mFinal, null);
      renderer.autoClear = auto;
    },
  };
}
