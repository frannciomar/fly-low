// Shared materials. All are three.js lit materials patched with small GLSL additions, so they
// follow the scene's lights, shadows, environment and fog automatically.
import * as THREE from 'three';
import { asphaltTextures, groundTextures, waveTexture, foliageAtlas, signAtlas } from './textures.js';

// uS*: rider distance wrapped to the tile sizes used by shaders that live in rider space
export const U = {
  uTime: { value: 0 }, uNight: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 }, uRain: { value: 0 }, uWind: { value: 0.35 }, uSeason: { value: new THREE.Vector4() }, uFrost: { value: 0 }, uCloudY: { value: -999 }, uCloudAmt: { value: 0 },
  uNearEnd: { value: 2000 }, uS: { value: 0 }, uFogCap: { value: 0.86 }, uFarCap: { value: 0.60 }, uHeroCap: { value: 0.50 }, uSunCol: { value: new THREE.Color(0, 0, 0) }, uSunView: { value: new THREE.Vector3(0, 1, 0) },
  uAsphalt: { value: null }, uAsphaltN: { value: null }, uGround: { value: null }, uGroundN: { value: null }, uWaves: { value: null },
};

const HEAD = /* glsl */`
uniform float uTime, uNight, uWet, uRain, uWind, uFrost, uSnow, uCloudY, uCloudAmt, uNearEnd, uS, uFogCap, uFarCap, uHeroCap;
uniform vec3 uSunCol, uSunView; uniform vec4 uSeason; // spring, summer, autumn, winter weights; uFrost = fresh snow cover
uniform sampler2D uAsphalt, uAsphaltN, uGround, uGroundN, uWaves;
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;
// tilt a world-space normal by surface gradient g
const BUMP = /* glsl */`
vec3 tilt(vec3 n, vec3 g){ return normalize(n - (g - n * dot(g, n))); }
vec3 toView(vec3 n){ return normalize((viewMatrix * vec4(n, 0.0)).xyz); }
`;

// Shader detail level, 0 plain .. 2 full. Materials keep their identity; only their programs change.
let FX = 2;
const patched = [];
function patch(mat, key, spec) {
  patched.push(mat);
  mat.customProgramCacheKey = () => 'fl-' + key + FX;
  mat.onBeforeCompile = (sh) => {
    const { vHead = '', vMain = '', vEnd = '', fHead = '', repl = {}, capFog = false } = typeof spec === 'function' ? spec(FX) : spec;
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + HEAD + vHead)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vMain)
      .replace('#include <fog_vertex>', '#include <fog_vertex>\n' + vEnd);
    let f = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD + BUMP + fHead);
    for (const k in repl) if (repl[k]) f = f.replace(`#include <${k}>`, repl[k].includes('@') ? repl[k].replace('@', `#include <${k}>`) : repl[k]);
    if (capFog) f = f.replace('#include <fog_fragment>', THREE.ShaderChunk.fog_fragment.replace('gl_FragColor.rgb = mix(', (capFog === 'uFogCap' ? '' : 'flFogCol *= mix(1.0, 0.68, smoothstep(0.3, 0.9, fogFactor));\n\t') + 'fogFactor = min(fogFactor, ' + capFog + ');\n\tgl_FragColor.rgb = mix('));
    sh.fragmentShader = f;
  };
  return mat;
}

// soft white blanket near the sea-of-clouds level
const MIST = /* glsl */`
float mist = uCloudAmt * smoothstep(uCloudY + 20.0, uCloudY - 5.0, vPos.y);
`;

export function createMaterials(T) {
  const M = {}; let texN = 0, leafPx = 0, signK = 0; const own = {};
  const swap = (k, tex) => { own[k]?.dispose(); own[k] = tex; return tex; };
  // textures and shader detail for a quality level; anything already right is kept
  M.setTier = (q) => {
    if (texN !== q.texN) {
      texN = q.texN; const a = asphaltTextures(texN), g = groundTextures(texN);
      U.uAsphalt.value = swap('a', a[0]); U.uAsphaltN.value = swap('an', a[1]); U.uGround.value = swap('g', g[0]); U.uGroundN.value = swap('gn', g[1]);
      for (const k of ['a', 'an', 'g', 'gn']) own[k].anisotropy = [2, 4, 8][q.fx];
      if (!U.uWaves.value) U.uWaves.value = waveTexture(256);
    }
    if (leafPx !== q.leafPx) { leafPx = q.leafPx; M.leafTex = swap('leaf', foliageAtlas(leafPx)); if (M.leaf) M.leaf.map = M.leafTex; }
    if (signK !== q.signK) { signK = q.signK; M.signTex = swap('sign', signAtlas(signK)); if (M.sign) M.sign.map = M.signTex; }
    if (FX !== q.fx) { FX = q.fx; for (const m of patched) m.needsUpdate = true; }
  };
  M.setTier(T); FX = T.fx;

  // ---- road ----
  M.road = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.9, metalness: 0 }), 'road', (fx) => ({
    vHead: 'attribute vec4 aRoad; attribute vec4 aRoad2; attribute float aDir; varying vec4 vRoad; varying vec4 vRoad2; varying vec3 vPos; varying float vDir;',
    vMain: 'vRoad = aRoad; vRoad2 = aRoad2; vPos = position; vDir = aDir;',
    fHead: /* glsl */`
      varying vec4 vRoad; varying vec4 vRoad2; varying vec3 vPos; varying float vDir;
      float rRough, rWet, rPud; vec2 rN;
      // rings of falling drops: slope of expanding circles, one drop per cell and beat
      vec2 rings(vec2 p, float seed){
        vec2 c = floor(p), f = fract(p) - 0.5; float h = h21(c + seed), t = uTime * 1.6 + h * 7.0, k = fract(t); vec2 o = (vec2(h21(c + seed + floor(t)), h21(c - seed - floor(t))) - 0.5) * 0.5;
        vec2 d = f - o; float l = length(d) + 1e-3, x = (l - k * 0.42) * 26.0; return d / l * sin(x) * exp(-x * x * 0.10) * (1.0 - k) * step(h, 0.25 + 0.75 * uRain);
      }
      float stripe(float x, float w){ float f = max(fwidth(x), 1e-4); return (1.0 - smoothstep(w - f, w + f, abs(x))) * min(1.0, 2.0 * w / f); }
    `,
    repl: {
      color_fragment: /* glsl */`
        float lat = vRoad.x, sl = vRoad.y, hf = vRoad.z, al = abs(lat);
        float dist = length(vViewPosition);
        vec4 a1 = texture2D(uAsphalt, vec2(lat, sl) / 2.0);
        vec4 a2 = texture2D(uAsphalt, vec2(lat, sl) / 48.0 + vec2(0.37, 0.0));
        vec4 a3 = texture2D(uAsphalt, vec2(lat, sl) / 12.0 + vec2(0.11, 0.5));
        float grain = mix(a1.r, 0.45, smoothstep(12.0, 90.0, dist) * 0.8);
        vec3 asp = mix(vec3(0.030, 0.031, 0.034), vec3(0.175, 0.170, 0.162), grain);
        asp *= 0.72 + 0.62 * a2.b;                                   // large tonal stains
        asp *= 0.90 + 0.20 * a3.b;
        // polished wheel tracks and the oily band between them
        float multi = step(7.9, hf);
        float lc = multi > 0.5 ? abs(mod(al, hf * 0.5) - hf * 0.25) : abs(al - hf * 0.5);
        float track = exp(-pow((lc - 0.82) / 0.34, 2.0));
        float oil = exp(-pow(lc / 0.42, 2.0));
        asp *= 1.0 - 0.20 * track * (0.5 + a2.b) - 0.17 * oil * a3.b;
        // rectangular repairs with a sealed joint
        float cellS = floor(sl / 24.0), hs = h21(vec2(cellS + 3.0, floor(hf * 4.0)));
        if (hs > 0.52) {
          float s0 = cellS * 24.0 + 4.0 + 7.0 * fract(hs * 17.0), L = 3.0 + 6.0 * fract(hs * 31.0);
          float c0 = (fract(hs * 7.0) - 0.5) * hf * 1.2, w = 0.9 + fract(hs * 13.0) * 1.1;
          vec2 q = abs(vec2(lat - c0, sl - s0 - L * 0.5)) - vec2(w, L * 0.5);
          float e = max(q.x, q.y), fe = fwidth(e) + 0.01;
          asp = mix(asp, asp * (0.74 + 0.22 * fract(hs * 5.0)), 1.0 - smoothstep(-fe, fe, e));
          asp *= 1.0 - 0.38 * (1.0 - smoothstep(0.01, 0.03 + fe, abs(e)));
        }
        float near = 1.0 - smoothstep(30.0, 110.0, dist);
        asp *= 1.0 - 0.5 * a3.a * smoothstep(0.55, 0.75, a2.b) * near;   // cracks
        asp *= 1.0 - 0.5 * stripe(lat - 0.16, 0.012) * near;              // paving joint
        // markings
        float wear = smoothstep(0.12, 0.55, a1.r * 0.55 + a3.b * 0.65) * (0.72 + 0.28 * a2.b);
        float dash = smoothstep(0.0, 0.06 + fwidth(sl), mod(sl, 12.0) - 1.0) * (1.0 - smoothstep(5.0, 5.06 + fwidth(sl), mod(sl, 12.0)));
        float solid = step(0.5, vRoad.w);
        float centre = mix(stripe(lat, 0.075) * dash, max(stripe(lat - 0.13, 0.06), stripe(lat + 0.13, 0.06)), solid);
        float edge = max(stripe(al - (hf - 0.38), 0.075), multi * stripe(al - hf * 0.5, 0.07) * dash);
        vec3 paintC = mix(vec3(0.74, 0.74, 0.70), vec3(0.78, 0.46, 0.045), vRoad2.z);
        asp = mix(asp, paintC, centre * wear * 0.94);
        asp = mix(asp, vec3(0.74, 0.74, 0.70), edge * wear * 0.9);
        // ragged asphalt border fading into the gravel shoulder
        float bord = smoothstep(-0.05, 0.13, al - hf - (a3.b - 0.5) * 0.5);
        vec3 grav = mix(vColor.rgb, vec3(0.115, 0.105, 0.090), smoothstep(0.35, 0.5, vColor.b) * uSnow * min(1.0, uSeason.x * 0.75 + uSeason.y + uSeason.z * 0.7)) * (0.45 + 1.15 * a1.r) * (0.75 + 0.5 * a3.b);
        vec3 alb = mix(asp, grav, bord);
        // snow: ploughed tracks, white elsewhere
        float snw = max(vRoad2.w * (1.0 - min(1.0, uSeason.x * 0.7 + uSeason.y + uSeason.z * 0.7)), uFrost * 0.92 * step(0.9, vRoad2.y));
        float sn = snw * smoothstep(0.30, 0.62, a2.b * 0.5 + a3.b * 0.3 + a1.r * 0.2 + smoothstep(hf * 0.62, hf + 0.4, al) * 0.6 - track * 0.42 - oil * 0.12);
        alb = mix(alb, vec3(0.80, 0.84, 0.90) * (0.82 + 0.25 * a1.r), sn);
        // water: film everywhere, puddles in the wheel ruts and in low spots
        float pud = smoothstep(0.50, 0.60, a2.b * 0.62 + a3.b * 0.30 + track * 0.13 - bord * 0.25 - 0.06 + 0.10 * uWet * uRain);
        rWet = uWet * (1.0 - sn); pud *= smoothstep(0.35, 0.8, rWet); rPud = pud;
        alb *= mix(1.0, 0.42, rWet * (0.7 + 0.3 * pud));
        rRough = mix(mix(0.93, 0.74, track * 0.6 + oil * 0.3), mix(0.30 - 0.12 * track, 0.025, pud), rWet);
        rRough = mix(rRough, 0.8, sn);
        ${fx ? `rN = (texture2D(uAsphaltN, vec2(lat, sl) / 2.0).rg - 0.5) * (1.0 - rWet * mix(0.70, 1.0, pud)) * (1.0 - smoothstep(4.0, 26.0, dist));
        if (uRain * rWet > 0.02 && dist < 26.0) {
          vec2 rp = vec2(lat, sl); rN += (rings(rp * 2.3, 1.0) + rings(rp * 3.7 + 0.4, 5.0)${fx > 1 ? ' + rings(rp * 5.9 + 0.7, 11.0) * 0.8' : ''}) * mix(0.05, 0.20, pud) * uRain * (1.0 - smoothstep(10.0, 26.0, dist));
        }
        if (rWet > 0.02) rN += (texture2D(uWaves, vec2(lat, sl) / 3.0 + uTime * vec2(0.03, 0.10) * (0.4 + uWind)).rg - 0.5) * 0.10 * pud * uWind * (1.0 - smoothstep(20.0, 80.0, dist));` : ''}
        diffuseColor.rgb = alb * vRoad2.y;
      `,
      roughnessmap_fragment: 'float roughnessFactor = rRough;',
      normal_fragment_maps: fx ? `@
        normal = normalize(normal - (viewMatrix * vec4(rN.x, 0.0, -rN.y, 0.0)).xyz * 0.42);` : '',
      emissivemap_fragment: /* glsl */`@
        {
          // pools of light under the lamps, every 32 m on both sides
          float ls = mod(sl, 32.0) - 16.0, la = al - hf + 1.0;
          float pool = exp(-(ls * ls) / 95.0 - (la * la) / 34.0) + 0.10;
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.72, 0.42) * pool * 3.0 * vRoad2.x * uNight;
          float refl = rWet * vRoad2.x * uNight;
          if (refl > 0.02) {
            vec3 vd = normalize((vec4(-vViewPosition, 0.0) * viewMatrix).xyz), wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
            float fr = 0.03 + 0.97 * pow(1.0 - clamp(-dot(vd, wn), 0.0, 1.0), 5.0);
            vec3 rr = reflect(vd, wn); float rs = -rr.z; vec2 rl = vec2(rr.x - vDir * rs, max(rr.y, 0.01));     // reflected ray in road space: across, up
            float gloss = mix(0.075, 0.012, rPud), sg = rs < 0.0 ? -1.0 : 1.0, l0 = floor((sl - 16.0) / 32.0) + (sg > 0.0 ? 1.0 : 0.0);
            vec3 sum = vec3(0.0);
            for (int i = 0; i < ${fx > 1 ? 5 : 3}; i++) {                                               // the lamps ahead, both kerbs
              float t = ((l0 + float(i) * sg) * 32.0 + 16.0 - sl) / (abs(rs) < 0.02 ? 0.02 * sg : rs); vec2 q = vec2(lat, 0.0) + rl * t; float w = 0.35 + gloss * t, v = 0.5 + gloss * 7.0 * t;
              float dy = (q.y - 9.0) / v, dx = (abs(q.x) - hf - 0.55) / w; sum += vec3(1.0, 0.72, 0.42) * exp(-dx * dx - dy * dy) * 0.35 / (0.35 + gloss * t * 0.35);
            }
            // shop fronts and signs behind the kerb smeared towards the eye
            float ts = (sign(rl.x) * (hf + 7.0) - lat) / (abs(rl.x) < 0.01 ? 0.01 : rl.x); vec2 sq = vec2(sl + rs * ts, rl.y * ts);
            vec2 sc = vec2(floor(sq.x / 5.6), step(0.0, rl.x)); float hh = h21(sc), hq = h21(sc + 9.0);
            vec3 nc = mix(vec3(1.0, 0.72, 0.42), vec3(0.72, 0.86, 1.0), step(0.72, hh)); nc = mix(nc, hq > 0.5 ? vec3(1.0, 0.16, 0.12) : vec3(0.12, 0.42, 1.0), step(0.90, hh));
            sum += nc * step(0.3, hh) * smoothstep(12.0 + 30.0 * hq, 2.0, sq.y) * smoothstep(0.0, 0.25, fract(sq.x / 5.6)) * smoothstep(1.0, 0.75, fract(sq.x / 5.6)) * 0.22 * step(0.0, ts) * exp(-ts * 0.012);
            totalEmissiveRadiance += sum * fr * mix(1.6, 5.0, rPud) * refl;
          }
        }`,
    },
  }));

  // ---- terrain: soil / plants / snow (vertex colour) blended with a chiselled rock layer (aRock) ----
  const terrain = (far) => patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'terrain' + far, (fx) => ({
    capFog: far && 'uFarCap',
    vHead: 'attribute vec4 aMat; attribute vec3 aRock; varying vec4 vMat; varying vec3 vRock; varying vec3 vPos; varying vec3 vON; varying float vWZ;',
    vMain: 'vMat = aMat; vRock = aRock; vPos = position; vON = normal; vWZ = (modelMatrix * vec4(position, 1.0)).z;',
    fHead: 'varying vec4 vMat; varying vec3 vRock; varying vec3 vPos; varying vec3 vON; varying float vWZ; vec3 tG;',
    repl: {
      color_fragment: /* glsl */`
        ${far ? 'if (abs(vMat.z) < 690.0 && vWZ > -uNearEnd) discard;' : ''}
        float dist = length(vViewPosition);
        vec3 on = normalize(vON);
        vec2 ru = vec2(vPos.z + vPos.x * 0.6, vPos.y);
        vec4 t2 = texture2D(uGround, vPos.xz / ${far ? '768.0' : '64.0'});
        vec4 t1 = texture2D(uGround, vPos.xz / ${far ? '192.0' : '6.0'});
        float fd = ${far ? '1.0' : 'smoothstep(25.0, 170.0, dist)'};
        float gd = mix(t1.r, mix(t2.r, t2.a, 0.6), ${far ? '0.5' : 'fd * 0.8'});
        tG = vec3(0.0);
        float rk = vMat.x, kind = vMat.w;
        vec3 rockC = vRock;
        ${fx === 0 ? /* glsl */`
        vec4 r1 = texture2D(uGround, ru / ${far ? '256.0' : '24.0'});
        float rg = r1.g; rk = smoothstep(0.30, 0.62, rk + (rg - 0.45) * 0.6);
        rockC *= 0.22 + 1.75 * rg;` : /* glsl */`
        {
          vec4 r1 = texture2D(uGround, ru / ${far ? '192.0' : '16.0'}), r2 = texture2D(uGround, ru / ${far ? '768.0' : '64.0'} + 0.31);
          vec2 g1 = texture2D(uGroundN, ru / ${far ? '192.0' : '16.0'}).rg - 0.5, g2 = texture2D(uGroundN, ru / ${far ? '768.0' : '64.0'} + 0.31).rg - 0.5;
          vec2 g = g1 * ${far ? '1.5' : 'mix(1.7, 0.9, fd)'} + g2 * 2.0;
          float rg = r1.g * 0.55 + r2.g * 0.45;
          ${fx > 1 && !far ? 'float nr = 1.0 - smoothstep(12.0, 55.0, dist); if (nr > 0.0 && rk > 0.05) { rg = mix(rg, rg * (0.45 + 1.15 * texture2D(uGround, ru / 3.0).g), nr); g += (texture2D(uGroundN, ru / 3.0).rg - 0.5) * 1.3 * nr; }' : ''}
          // ledges facing the sky gather soil, plants or snow; overhangs stay bare
          float ledge = clamp(-g.y * 1.15, -0.4, 0.75);
          rk = smoothstep(0.26, 0.60, rk * (1.0 + 0.3 * step(0.9, rk)) + (rg - 0.45) * 0.55 - ledge * 0.55 * (1.0 - 0.5 * rk));
          ${far ? 'float bright = smoothstep(0.35, 0.6, vColor.g); g *= 1.0 + 0.5 * bright; rk = max(rk, smoothstep(0.90, 0.62, tilt(on, vec3(0.6 * g.x, g.y, g.x)).y + (rg - 0.45) * 0.4) * bright);' : ''}
          float stain = smoothstep(0.52, 0.80, texture2D(uGround, vec2(ru.x / ${far ? '384.0' : '32.0'}, ru.y / ${far ? '3072.0' : '256.0'})).r);
          float bed = sin(vPos.y * ${far ? '0.09' : '0.55'} + r2.a * 5.0 + r1.b * 0.6);
          rockC *= (0.16 + 1.75 * rg) * (1.0 - 0.42 * stain) * (1.0 + 0.10 * bed);
          rockC = mix(rockC, rockC.gbr * 0.25 + rockC * 0.75, smoothstep(0.55, 0.8, r2.a));     // slight mineral hue shifts
          tG = vec3(0.6 * g.x, g.y, g.x) * rk;
          vec2 gs = (texture2D(uGroundN, vPos.xz / ${far ? '192.0' : '6.0'}).ba - 0.5) * (1.0 - fd * ${far ? '0.0' : '0.75'});
          tG += vec3(gs.x, 0.0, gs.y) * (1.0 - rk) * mix(1.5, 0.5, uSnow) * step(kind, 0.5);
        }`}
        float soil = mix(0.34 + 1.32 * gd, 0.82 + 0.34 * t1.b, uSnow * 0.8) * (0.80 + 0.4 * t2.a);
        soil = mix(soil, (0.62 + 0.62 * t1.b * (1.0 - fd * 0.6) + 0.18 * fd) * (0.78 + 0.44 * t2.a), step(0.2, kind) * step(kind, 0.5));    // wind-rippled sand
        vec3 gc = vColor.rgb;
        float shown = 1.0;
        if (dot(uSeason, vec4(1.0)) > 0.002) {
          float melt = min(1.0, uSeason.x * 0.75 + uSeason.y + uSeason.z * 0.7) * uSnow * smoothstep(0.42, 0.62, gc.b) * smoothstep(520.0, 300.0, vPos.y + t2.a * 160.0);
          gc = mix(gc, vec3(0.085, 0.105, 0.036) * (0.7 + 0.6 * t2.a), melt); soil = mix(soil, 0.34 + 1.32 * gd, melt); shown -= melt;
          float green = smoothstep(0.0, 0.012, gc.g - gc.r) * step(kind, 0.5);
          gc *= mix(vec3(1.0), vec3(0.95, 1.22, 0.75) * uSeason.x + vec3(0.72, 1.06, 0.58) * uSeason.y + vec3(1.0) * (uSeason.z + uSeason.w) + (1.0 - dot(uSeason, vec4(1.0))), green);
          gc = mix(gc, mix(vec3(0.125, 0.085, 0.030), vec3(0.17, 0.062, 0.018), t2.a), green * uSeason.z * (0.35 + 0.5 * t2.r));
          gc = mix(gc, vec3(0.085, 0.070, 0.045), green * uSeason.w * 0.6);
        }
        vec3 alb = mix(gc * soil, rockC, rk);
        // paving: 1 = slabs, 2 = black and white wave mosaic
        if (kind > 0.5) {
          vec2 q = vec2(vMat.z, vPos.z);
          if (kind > 1.5) {
            float w = q.x + 0.55 * sin(q.y * 0.5236), f = fract(w / 1.5), e = fwidth(w / 1.5) * 1.2;
            float m = smoothstep(0.5 - e, 0.5 + e, abs(f - 0.5) * 2.0);
            alb = mix(vec3(0.56, 0.53, 0.47), vec3(0.055, 0.055, 0.06), mix(m, 0.5, smoothstep(0.4, 1.0, e))) * (0.72 + 0.45 * t1.r) * (0.75 + 0.4 * t2.r);
          } else {
            vec2 cq = q / vec2(1.2, 1.6), g = abs(fract(cq) - 0.5), fg = fwidth(cq);
            float nearK = 1.0 - smoothstep(20.0, 60.0, dist);
            float j = max(smoothstep(0.47 - fg.x, 0.5, g.x), smoothstep(0.47 - fg.y, 0.5, g.y)) * nearK;
            float slab = mix(0.5, h21(floor(cq)), nearK);
            float grime = smoothstep(0.35, 0.75, t2.r * 0.7 + t1.a * 0.3);
            alb = vColor.rgb * (0.72 + 0.28 * slab) * (0.80 + 0.36 * t1.r) * (1.0 - 0.38 * grime) * (1.0 - 0.5 * j);
          }
        }
        if (uFrost > 0.002) { // fresh snow settles on flat ground first, then everywhere but steep rock
          float up = ${fx ? 'tilt(on, tG * 0.8).y' : 'on.y'}, cov = smoothstep(0.95, 0.35, (1.0 - uFrost) * 0.75 + (1.0 - up) * 0.9 + (t2.a - 0.45) * 0.35 * (1.0 - uFrost) + (gd - 0.5) * 0.2) * uFrost * step(0.4, vMat.y);
          alb = mix(alb, vec3(0.78, 0.82, 0.89) * (0.86 + 0.24 * t1.b) * (kind > 0.5 ? 0.9 : 1.0), min(1.0, cov * 1.15)); tG *= 1.0 - 0.6 * cov;
        }
        // shoreline: wet band and running foam
        float ab = vMat.y;
        alb *= mix(0.42, 1.0, smoothstep(0.1, 1.9, ab + t2.r * 0.8));
        float sw = 0.35 + 0.42 * sin(uTime * 0.55 + vPos.z * 0.06544985 + t2.a * 5.0);
        float foam = smoothstep(sw + 0.42, sw, ab) * smoothstep(-1.4, -0.1, ab) * smoothstep(0.30, 0.62, t1.r * 0.7 + 0.3 * t2.a + 0.12);
        alb = mix(alb, vec3(0.86, 0.90, 0.92), foam * 0.9);
        alb *= 1.0 - 0.35 * uWet * (1.0 - uSnow);
        ${MIST}
        mist *= 0.75 + 0.5 * t2.a;
        mist = clamp(mist, 0.0, 1.0);
        alb = mix(alb, vec3(0.88, 0.90, 0.94), mist);
        diffuseColor.rgb = alb;
      `,
      normal_fragment_maps: fx ? `@
        normal = toView(mix(tilt(on, tG), vec3(0.0, 1.0, 0.0), mist * 0.8));` : '',
      emissivemap_fragment: /* glsl */`@
        if (kind > 0.5) {
          ${far ? `vec2 cc = floor(vPos.xz / 26.0); float hc = h21(cc); vec2 cf = fract(vPos.xz / 26.0) - 0.5;
          totalEmissiveRadiance += mix(vec3(1.0, 0.62, 0.28), vec3(0.75, 0.85, 1.0), step(0.75, fract(hc * 9.0))) * step(0.45, hc) * smoothstep(0.32, 0.05, length(cf)) * 1.6 * uNight;`
          : `float ls = mod(-vPos.z, 32.0) - 16.0; float ld = abs(vMat.z) - 0.5;
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.72, 0.42) * (exp(-ls * ls / 95.0 - ld * ld / 80.0) + 0.12) * 2.6 * uNight;`}
        }`,
    },
  }));
  M.terrain = terrain(false);
  M.far = terrain(true);
  // heroes use the solid material with capped fog so they stay readable as hazy silhouettes

  // ---- foliage ----
  const leafMat = (map) => patch(new THREE.MeshLambertMaterial({ color: new THREE.Color(1.65, 1.6, 1.5), map, vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide }), 'leaf', {
    vHead: 'attribute float aGlow; varying vec3 vPos; varying vec2 vKind;',
    vMain: /* glsl */`
      vKind = vec2(aGlow, 0.3);
      #ifdef USE_INSTANCING
        vKind.y = fract(instanceMatrix[3].x * 7.31);
        vec4 ip = instanceMatrix * vec4(position, 1.0);
        float ph = instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.17;
        float gust = 0.55 + 0.45 * sin(uTime * (0.7 + uWind) + instanceMatrix[3].x * 0.035 + instanceMatrix[3].z * 0.022) + 0.25 * sin(uTime * 2.3 + ph);
        float bend = position.y * min(1.0, 0.25 + position.y * 0.10) * 0.10 * uWind * gust;
        vec3 wd = vec3(0.86 * bend, -0.16 * bend * uWind, 0.5 * bend);
        wd += vec3(sin(uTime * 6.1 + ph * 3.0 + position.z * 2.0 + position.y), sin(uTime * 7.3 + position.x * 2.0 + ph), cos(uTime * 5.3 + position.x * 2.0)) * 0.05 * min(1.0, position.y * 0.6) * (0.25 + uWind);
        float is2 = dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
        transformed += vec3(dot(wd, instanceMatrix[0].xyz), dot(wd, instanceMatrix[1].xyz), dot(wd, instanceMatrix[2].xyz)) / is2 * sqrt(is2);
        vPos = ip.xyz;
      #else
        vPos = position;
      #endif`,
    fHead: 'varying vec3 vPos; varying vec2 vKind;',
    repl: {
      alphatest_fragment: /* glsl */`
        // kind: 0 bark / palm, 1 deciduous, 2 blossom tree, 3 evergreen, 4 grass and low plants, 5 snowy fir
        if (dot(uSeason, vec4(1.0)) > 0.002) {
          vec3 c = diffuseColor.rgb; float l = dot(c, vec3(0.3, 0.6, 0.1)), h = vKind.y; int k = int(vKind.x + 0.5);
          if (k == 1 || k == 2) {
            float lk = k == 2 ? l * 0.30 : l, twig = k == 2 ? smoothstep(0.10, 0.04, l) : smoothstep(0.004, -0.004, c.g - c.r);
            vec3 spring = k == 2 || h > 0.66 ? mix(vec3(0.95, 0.50, 0.60), vec3(0.98, 0.86, 0.84), fract(h * 9.0)) * lk * (k == 2 ? 6.0 : 5.0) : vec3(1.05, 1.42, 0.42) * lk;
            vec3 summer = vec3(0.62, 1.12, 0.32) * lk;
            vec3 fall = mix(mix(vec3(2.6, 1.02, 0.10), vec3(2.1, 0.42, 0.10), smoothstep(0.25, 0.75, h)), vec3(2.4, 1.65, 0.20), step(0.80, h)) * lk * 1.15;
            vec3 t = c * (1.0 - dot(uSeason, vec4(1.0))) + spring * uSeason.x + summer * uSeason.y + fall * uSeason.z + mix(vec3(0.085, 0.068, 0.055), c, twig) * uSeason.w;
            diffuseColor.rgb = mix(t, c, twig * (1.0 - uSeason.w));
            diffuseColor.a *= 1.0 - uSeason.w * (1.0 - twig) * step(0.05 + 0.08 * h, h21(floor(vMapUv * 150.0)));     // leaves drop, twigs stay
          } else if (k == 4) diffuseColor.rgb = c * (1.0 - dot(uSeason, vec4(1.0))) + vec3(0.95, 1.38, 0.42) * l * uSeason.x + vec3(0.66, 1.12, 0.34) * l * uSeason.y + vec3(1.75, 1.02, 0.34) * l * uSeason.z + vec3(1.35, 1.05, 0.70) * l * uSeason.w;
          else if (k == 5) { float white = smoothstep(0.10, 0.22, c.r) * min(1.0, uSeason.x * 0.75 + uSeason.y + uSeason.z * 0.75); diffuseColor.rgb = mix(c, vec3(0.020, 0.034, 0.018) * (0.7 + l), white); }
        }
        if (uFrost > 0.002 && vKind.x < 4.5) { float up = (vec4(normalize(vNormal), 0.0) * viewMatrix).y; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.66, 0.72), uFrost * smoothstep(0.15, 0.85, up + (h21(floor(vMapUv * 300.0)) - 0.5) * 0.7) * (vKind.x > 3.5 ? 0.62 : 0.72)); }
        { vec2 tx = vMapUv * vec2(textureSize(map, 0)); vec2 a = dFdx(tx), b = dFdy(tx); float lod = 0.5 * log2(max(dot(a, a), dot(b, b)) + 1e-6);
          diffuseColor.a *= 1.0 + max(0.0, lod) * 0.25; }
        ${MIST}
        mist = clamp(mist, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.90, 0.94), mist * 0.85);
        diffuseColor.rgb *= 1.0 - 0.22 * uWet;
        @`,
      normal_fragment_begin: 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;',
      emissivemap_fragment: /* glsl */`@
        totalEmissiveRadiance += diffuseColor.rgb * uSunCol * 0.07 * pow(max(0.0, dot(-normalize(vViewPosition), uSunView)), 5.0);`,
    },
  });
  M.leaf = leafMat(M.leafTex);
  M.tree = leafMat(null); // far trees: pictures of the real trees, baked by props.js

  // ---- painted solids: rails, rocks, posts, monuments. aGlow > 0 emissive at night, < 0 metal ----
  const solid = (hero) => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, side: hero ? THREE.DoubleSide : THREE.FrontSide }), 'solid' + hero, (fx) => ({
    capFog: hero && 'uHeroCap',
    vHead: 'attribute float aGlow; varying float vGlow; varying vec3 vPos; varying vec3 vON;',
    vMain: /* glsl */`
      vGlow = aGlow; vON = normal;
      #ifdef USE_INSTANCING
        vPos = (instanceMatrix * vec4(position, 1.0)).xyz;
      #else
        vPos = position;
      #endif`,
    fHead: 'varying float vGlow; varying vec3 vPos; varying vec3 vON; vec3 sG;',
    repl: {
      color_fragment: /* glsl */`@
        {
          vec3 on = abs(normalize(vON));
          vec2 q = on.y > 0.7 ? vPos.xz : (on.x > on.z ? vPos.zy : vPos.xy);
          float k = ${hero ? '96.0' : '4.0'};
          vec4 d = texture2D(uGround, q / k), e = texture2D(uGround, q / (k * 8.0));
          float stone = step(-0.0075, vGlow) * step(vGlow, -0.001);                                // rocks carry aGlow = -0.004
          float m = max(stone, step(0.0, vGlow) * step(vGlow, 0.001)); sG = vec3(0.0);
          diffuseColor.rgb *= mix(1.0, ${hero ? '0.48 + 0.80 * d.g + 0.34 * e.r' : 'mix(0.70 + 0.34 * d.r + 0.26 * e.r, (0.18 + 1.45 * d.g) * (0.62 + 0.75 * e.g), stone)'}, m);
          ${fx ? `vec2 g = texture2D(uGroundN, q / k).rg - 0.5; sG = (on.y > 0.7 ? vec3(g.x, 0.0, g.y) : (on.x > on.z ? vec3(0.0, g.y, g.x) : vec3(g.x, g.y, 0.0))) * ${hero ? '1.1 * m' : 'stone * 1.7'};
          ${hero ? 'vec3 hn = tilt(normalize(vON), sG * 1.5); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.077, 0.085) * (0.5 + 1.2 * d.g), smoothstep(0.60, 0.40, hn.y + (d.g - 0.45) * 0.5) * smoothstep(0.35, 0.6, vColor.g));' : 'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45 + vec3(0.012, 0.018, 0.006) * (1.0 - uSnow), stone * smoothstep(0.52, 0.72, e.a) * 0.7);'}` : ''}
          diffuseColor.rgb *= 1.0 - 0.25 * uWet * m;
          if (uFrost > 0.002) { float up = (vec4(normalize(vNormal), 0.0) * viewMatrix).y; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.78, 0.85), uFrost * step(vGlow, 0.001) * smoothstep(${hero ? '0.35, 0.65' : '0.45, 0.8'}, up + (e.r - 0.5) * 0.4) * 0.92); }
        }`,
      normal_fragment_maps: fx ? `@
        if (dot(sG, sG) > 0.0) { vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz); normal = toView(tilt(wn, sG)); }` : '',
      roughnessmap_fragment: 'float roughnessFactor = vGlow < -0.01 ? 0.38 : mix(0.86, 0.5, uWet);',
      metalnessmap_fragment: 'float metalnessFactor = clamp(-vGlow, 0.0, 1.0);',
      emissivemap_fragment: '@\n totalEmissiveRadiance += diffuseColor.rgb * max(vGlow, 0.0) * (0.04 + uNight);',
    },
  }));
  M.solid = solid(false);
  M.hero = solid(true);

  // ---- buildings: one instanced unit box, facade drawn in the shader ----
  // aB = (seed, style, lit fraction, ground floor type)
  M.building = patch(new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 }), 'building', (fx) => ({
    vHead: 'attribute vec4 aB; varying vec4 vB; varying vec3 vP; varying vec3 vLN; varying vec3 vDim; varying vec3 vEye;',
    vMain: /* glsl */`
      vB = aB; vLN = normal; vDim = vec3(1.0); vEye = vec3(0.0, 0.0, 1.0);
      #ifdef USE_INSTANCING
        vDim = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        { vec3 toE = cameraPosition - (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
          vEye = vec3(dot(toE, instanceMatrix[0].xyz), dot(toE, instanceMatrix[1].xyz), dot(toE, instanceMatrix[2].xyz)) / vDim; }
      #endif
      vP = position * vDim;`,
    fHead: /* glsl */`
      varying vec4 vB; varying vec3 vP; varying vec3 vLN; varying vec3 vDim; varying vec3 vEye;
      float bR; vec3 bE;
      float box1(float x, float a, float b, float f){ return smoothstep(a - f, a + f, x) * (1.0 - smoothstep(b - f, b + f, x)); }
    `,
    repl: {
      color_fragment: /* glsl */`@
        {
          vec3 wall = diffuseColor.rgb; bR = 0.88; bE = vec3(0.0);
          bool sideX = abs(vLN.x) > 0.5;
          vec2 wq = sideX ? vP.zy : vP.xy;
          vec4 sm = texture2D(uGround, wq / 24.0 + vB.x), sb = texture2D(uGround, wq / 96.0 + vB.x * 3.0);
          if (abs(vLN.y) > 0.5) { diffuseColor.rgb = mix(vec3(0.075, 0.073, 0.07) * (0.6 + 0.8 * sm.r), vec3(0.74, 0.78, 0.85), uFrost * 0.95); }
          else {
            float W = sideX ? vDim.z : vDim.x, u = (sideX ? vP.z : vP.x) + W * 0.5, y = vP.y - 2.0, H = vDim.y - 2.0;
            float st = floor(vB.y + 0.5), seed = vB.x * 97.0 + (sideX ? 0.0 : 31.0) + (vLN.x + vLN.z > 0.0 ? 0.0 : 57.0), sv = fract(vB.x * 57.31);
            // per style: window pitch, floor height, window half width, half height
            vec4 wp = st < 0.5 ? vec4(2.3 + 0.9 * sv, 3.45, 0.22 + 0.06 * sv, 0.29) : st < 1.5 ? vec4(2.45, 3.35, 0.205, 0.36) : st < 2.5 ? vec4(4.6, 3.1, 0.45, 0.33) : st < 3.5 ? vec4(1.5, 3.8, 0.465, 0.44) : vec4(2.6 + sv, 3.2, 0.34, 0.26);
            vec3 ev = normalize(vEye); float en = max(0.08, abs(sideX ? ev.x : ev.z)); vec2 et = vec2(sideX ? ev.z : ev.x, ev.y) / en;
            float n = max(1.0, floor(W / wp.x)), cw = W / n, gf = 4.6;
            vec2 cell = vec2(cw, wp.y), pq = vec2(u, y - gf) / cell, id = floor(pq), f = fract(pq) - 0.5;
            vec2 fw = fwidth(pq) * 0.7 + 0.001; float far = smoothstep(0.22, 0.62, max(fw.x, fw.y));
            vec2 e = fw * 0.6, hw = wp.zw;
            float top = 1.0 - smoothstep(H - 1.3, H - 1.1, y);
            float hole = (1.0 - smoothstep(hw.x - e.x, hw.x + e.x, abs(f.x))) * (1.0 - smoothstep(hw.y - e.y, hw.y + e.y, abs(f.y)));
            hole = mix(hole, 4.0 * hw.x * hw.y, far) * top;
            // the glass sits back in the wall: shift it with the view so the reveals open up
            float deep = st < 0.5 ? 0.32 : st < 1.5 ? 0.38 : st < 2.5 ? 1.25 : st < 3.5 ? 0.07 : 0.24;
            vec2 fi = f - ${fx ? 'et * deep / cell * (1.0 - far)' : 'vec2(0.0)'};
            float gl = (1.0 - smoothstep(hw.x - e.x, hw.x + e.x, abs(fi.x))) * (1.0 - smoothstep(hw.y - e.y, hw.y + e.y, abs(fi.y)));
            gl = mix(gl, 1.0, far) * hole;
            // wall: soot, rain streaks under the sills, brighter towards the top
            float dirt = smoothstep(0.35, 0.75, sb.r * 0.6 + sm.r * 0.4), run = texture2D(uGround, vec2(u / 7.0, y / 60.0 + seed)).r;
            vec3 col = wall * (0.86 + 0.28 * sm.r) * (1.0 - 0.34 * dirt) * (1.0 - 0.30 * smoothstep(0.5, 0.85, run)) * (0.72 + 0.28 * smoothstep(0.0, 22.0, y));
            float lod = 1.0 - smoothstep(18.0, 70.0, length(vViewPosition)), relief = 0.0;
            if (st < 0.5) {
              vec2 bq = vec2(u / 0.44, y / 0.15); bq.x += 0.5 * mod(floor(bq.y), 2.0); vec2 bf = abs(fract(bq) - 0.5);
              float br = max(smoothstep(0.40, 0.47, bf.x), smoothstep(0.34, 0.44, bf.y)), bl = h21(floor(bq));
              col *= mix(1.0, (0.80 + 0.34 * bl) * mix(1.0, 0.72, br), lod);
              relief = box1(fract(pq.y / 6.0) * 6.0, 0.0, 0.17, fw.y) + 0.8 * box1(f.y, -hw.y - 0.07, -hw.y, e.y) * step(abs(f.x), hw.x + 0.07) + 0.6 * box1(f.y, hw.y, hw.y + 0.09, e.y) * step(abs(f.x), hw.x + 0.05);
              col = mix(col, wall * 0.35 + vec3(0.17, 0.155, 0.13), min(1.0, relief) * (1.0 - far));
            } else if (st < 1.5) { // haussmann: ashlar, moulded frames, iron balconies on the 2nd and 5th floor
              col *= 1.0 - 0.22 * lod * smoothstep(0.90, 0.95, fract(y / 0.52)) * step(y, gf + wp.y);
              relief = box1(abs(f.x), hw.x, hw.x + 0.055, e.x) * step(abs(f.y), hw.y + 0.05) + box1(f.y, hw.y, hw.y + 0.07, e.y) * step(abs(f.x), hw.x + 0.09);
              col = mix(col, wall * 1.10, min(1.0, relief) * (1.0 - far));
              float bal = (abs(id.y - 1.0) < 0.5 || abs(id.y - 4.0) < 0.5) ? 1.0 : 0.35 * step(abs(f.x), hw.x + 0.06);
              float slab = box1(f.y, -0.5, -0.45, e.y); col = mix(col, wall * 1.05, slab * step(0.9, bal) * (1.0 - far));
              col *= 1.0 - 0.35 * box1(f.y, -0.5 - 0.10, -0.5, 0.05) * (1.0 - far);
              float ir = box1(f.y, -0.45, -0.17, e.y) * step(0.3, bal) * (max(step(0.62, fract(u * 6.0)), max(box1(f.y, -0.19, -0.165, e.y), box1(f.y, -0.45, -0.425, e.y))) * lod + 0.42 * (1.0 - lod));
              col = mix(col, vec3(0.018), ir * (1.0 - far)); gl *= 1.0 - 0.85 * ir;
            } else if (st < 2.5) { // beachfront: deep balconies behind glass or concrete parapets
              float slab = box1(f.y, -0.5, -0.40, e.y), par = box1(f.y, -0.40, -0.13, e.y), gp = step(0.45, sv);
              hole *= 1.0 - max(slab, par * (1.0 - gp)); gl *= 1.0 - max(slab, par * mix(1.0, 0.35, gp));
              col = mix(col, wall * 1.08, max(slab, par * (1.0 - gp)) * (1.0 - far));
            } else if (st < 3.5) { col = wall * 0.22 + 0.02; }  // curtain wall mullions
            else { col *= 0.90 + 0.18 * step(0.5, fract(pq.y * 0.5)); col *= mix(1.0, 0.86 + 0.2 * h21(floor(vec2(u, y) / vec2(0.30, 0.15))), lod); }
            // reveals in shade, glass with frames, blinds and rooms
            vec3 inner = wall * (st < 2.5 && st > 1.5 ? 0.34 : 0.40) * (fi.y > f.y ? 0.55 : 1.0);
            float hsh = h21(id + seed), hf2 = h21(vec2(id.y, seed)), hb = fract(hsh * 7.31), hc = fract(hsh * 23.7);
            vec2 gq = fi / hw;                                                                      // -1..1 over the pane
            float blind = step(1.0 - 1.7 * hb, gq.y * 0.5 + 0.5) * step(0.30, hc) * (st > 2.5 && st < 3.5 ? 0.35 : 1.0);
            vec3 glass = vec3(0.012, 0.016, 0.020) + 0.020 * hc;
            vec3 cloth = mix(vec3(0.34, 0.32, 0.28), wall * 0.6, step(0.7, hc)) * (0.75 + 0.25 * abs(sin(fi.x * cell.x * 22.0)));
            glass = mix(glass, cloth * 0.42, blind);
            if (st > 2.5 && st < 3.5) glass = mix(glass, wall * 0.16 + vec3(0.0, 0.008, 0.012), 0.8);
            glass = mix(glass, vec3(0.055, 0.058, 0.06) + 0.05 * hb, far * 0.7);
            float fr = max(smoothstep(0.90 - e.x * 2.0, 0.93, abs(gq.x)), smoothstep(0.93 - e.y * 2.0, 0.95, abs(gq.y)));
            if (st < 1.5 || st > 3.5) fr = max(fr, max(1.0 - smoothstep(0.035, 0.05 + e.x * 2.0, abs(gq.x)), st < 0.5 ? 1.0 - smoothstep(0.02, 0.035 + e.y * 2.0, abs(gq.y)) : 0.0));
            fr *= 1.0 - far;
            float lit = step(1.0 - vB.z, mix(hsh, hf2, st > 2.5 && st < 3.5 ? 0.45 : 0.12));
            lit = mix(lit, vB.z * 0.8, far);
            vec3 lc = mix(vec3(1.0, 0.63, 0.30), vec3(0.85, 0.92, 1.0), step(0.70, hb));
            float room = (0.45 + 0.75 * smoothstep(-1.0, 0.9, gq.y)) * (0.7 + 0.3 * sm.r) * mix(1.0, 0.55, blind);
            col = mix(col, inner, hole * (1.0 - far));
            col = mix(col, glass, gl);
            col = mix(col, st < 0.5 ? vec3(0.06, 0.058, 0.055) : st < 1.5 || st > 3.5 ? vec3(0.42, 0.41, 0.38) : vec3(0.05), fr * gl * 0.9);
            bE += lc * gl * (1.0 - fr) * lit * uNight * room * (0.30 + 0.75 * fract(hsh * 3.7)) * 1.25;
            bE += lc * hole * (1.0 - gl) * lit * uNight * 0.10;
            bR = mix(0.88, blind > 0.5 ? 0.28 : 0.09, gl * (1.0 - fr));
            if (y < gf && vB.w > 0.5) { // shops: piers, stall riser, awning or sign board, lit interior
              float sp = u / 5.6, sf = fract(sp), sh = h21(vec2(floor(sp), seed + 5.0)), fs = fwidth(sp), fy = 0.03 + fwidth(y);
              float g = box1(sf, 0.08, 0.92, fs) * box1(y, 0.55, 3.1, fy), door = box1(sf, 0.42, 0.58, fs) * box1(y, 0.0, 2.7, fy);
              float mul = max(1.0 - smoothstep(0.012, 0.018 + fs, abs(fract(sf * 3.0) - 0.5) / 3.0 * 1.0), 1.0 - smoothstep(0.03, 0.05 + fy, abs(y - 2.55)));
              vec3 tint = mix(vec3(0.10, 0.028, 0.022), vec3(0.018, 0.045, 0.038), step(0.33, sh)); tint = mix(tint, vec3(0.022, 0.028, 0.05), step(0.62, sh)); tint = mix(tint, vec3(0.13, 0.10, 0.06), step(0.85, sh));
              vec3 front = mix(wall * 0.55, tint, step(0.35, fract(sh * 9.0)));
              vec2 iq = vec2(sf * 5.6, y) - ${fx ? 'et * 1.2' : 'vec2(0.0)'};
              vec2 gi = iq / vec2(0.62, 0.85), gf2 = fract(gi) - 0.5; float gh = h21(floor(gi) + sh * 40.0);
              float goods = 0.80 - 0.40 * step(0.35, gh) * smoothstep(0.42, 0.30, abs(gf2.x)) * smoothstep(0.02 + 0.3 * gh, -0.08 + 0.3 * gh, gf2.y) + 0.25 * smoothstep(2.0, 3.0, y);
              float board = box1(sf, 0.04, 0.96, fs) * box1(y, 3.2, 3.95, fy);
              col = mix(front, vec3(0.02, 0.022, 0.024) + 0.05 * goods * goods * lod, max(g, door)); bR = mix(0.7, 0.10, max(g, door));
              col = mix(col, vec3(0.03), mul * g); col = mix(col, tint * 1.15 + 0.015, board);
              float open = step(0.28, sh);
              bE += uNight * open * (max(g, door) * (1.0 - mul * g) * mix(vec3(1.0, 0.74, 0.44), vec3(0.85, 0.95, 1.0), step(0.8, sh)) * mix(0.42, goods * (0.45 + 0.35 * smoothstep(0.5, 3.0, y)), lod) + board * box1(sf, 0.2, 0.8, fs) * box1(y, 3.42, 3.72, fy) * vec3(1.0, 0.86, 0.66) * step(0.5, fract(u * 1.7 + sh)) * 1.2);
            } else if (y < 60.0) bE += col * vec3(1.0, 0.62, 0.34) * uNight * 0.30 * exp(-max(y, 0.0) / 9.0);
            diffuseColor.rgb = col;
          }
          bR = mix(bR, bR * 0.6, uWet);
        }`,
      roughnessmap_fragment: 'float roughnessFactor = bR;',
      emissivemap_fragment: '@\n totalEmissiveRadiance += bE;',
    },
  }));

  // ---- signs, billboards, neon: aRect picks the atlas cell for vertices with uv2 flag aK = 1 ----
  M.sign = patch(new THREE.MeshStandardMaterial({ map: M.signTex, alphaTest: 0.5, roughness: 0.55, metalness: 0, side: THREE.DoubleSide }), 'sign', {
    vHead: 'attribute vec4 aB; attribute float aGlow; varying float vGlow; varying float vLit;',
    vMain: '\n#ifdef USE_MAP\n if (aGlow > 0.5) vMapUv = aB.xy + uv * aB.zw;\n#endif\n vGlow = aGlow; vLit = aB.w > 0.2 ? 1.6 : 0.75;',
    fHead: 'varying float vGlow; varying float vLit;',
    repl: { emissivemap_fragment: '@\n if (vGlow > 0.5) totalEmissiveRadiance += diffuseColor.rgb * vLit * (0.03 + uNight);' },
  });

  // ---- water ----
  M.water = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.1, metalness: 0 }), 'water', {
    capFog: 'uFogCap',
    vHead: 'varying vec3 vW;',
    vEnd: 'vW = (modelMatrix * vec4(transformed, 1.0)).xyz;',
    fHead: 'varying vec3 vW; float wF; vec3 wN;',
    repl: {
      color_fragment: /* glsl */`@
        float dist = length(vViewPosition);
        {
          vec2 p = vec2(vW.x, vW.z - uS);
          vec3 w1 = texture2D(uWaves, p / 96.0 + uTime * vec2(-0.011, 0.007)).xyz - 0.5;
          vec3 w2 = texture2D(uWaves, p.yx / 24.0 + uTime * vec2(0.021, 0.027)).xyz - 0.5;
          vec3 w3 = texture2D(uWaves, p / 6.0 + uTime * vec2(-0.06, 0.05)).xyz - 0.5;
          vec3 w0 = texture2D(uWaves, p / 768.0 + uTime * vec2(-0.0016, 0.001)).xyz - 0.5;
          float k = 1.0 / (1.0 + dist * 0.0035);
          vec2 sl = (1.0 + 0.55 * uWind * uRain) * w0.xy * 0.30 + w1.xy * 0.62 * mix(0.45, 1.0, k) + w2.yx * 0.42 * k + w3.xy * 0.34 * k * k;
          wN = normalize(vec3(-sl.x, 1.0, -sl.y));
          float crest = w1.z + w2.z * 0.45 + w0.z * 0.8;
          float cap = smoothstep(0.52 - 0.22 * uWind * uRain, 0.80, crest) * smoothstep(0.42, 0.7, texture2D(uGround, p / 12.0 + uTime * 0.01).r) * (1.0 - smoothstep(300.0, 1400.0, dist));
          diffuseColor.rgb *= 0.75 + 0.9 * max(0.0, crest);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.86, 0.88), cap * 0.8);
          wF = cap;
        }`,
      roughnessmap_fragment: 'float roughnessFactor = mix(0.07 + 0.20 * smoothstep(100.0, 2500.0, dist), 0.9, wF);',
      normal_fragment_maps: '@\n normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz);',
    },
  });

  // ---- sea of clouds ----
  const cloud = (top) => patch(new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, depthWrite: !top }), 'cloud' + top, {
    capFog: 'uFogCap',
    vHead: `varying vec3 vW; varying float vCA;
      float cH(vec2 p){ return (textureLod(uGround, p / 1536.0 + uTime * 0.00035, 2.0).a - 0.45) * 46.0 + (textureLod(uGround, p.yx / 512.0 - uTime * 0.0007, 2.0).a - 0.45) * 17.0; }`,
    vMain: /* glsl */`
      vec3 w0 = (modelMatrix * vec4(position, 1.0)).xyz;
      vec2 cp = vec2(w0.x, w0.z - uS);
      float aside = smoothstep(105.0, 430.0, abs(w0.x));            // calm and low under the road, billowing over the valley
      transformed.y += cH(cp) * (0.12 + 0.88 * aside) + 24.0 * smoothstep(140.0, 1100.0, abs(w0.x)) ${top ? '+ 7.0 * aside' : ''};`,
    vEnd: `vW = (modelMatrix * vec4(transformed, 1.0)).xyz; vCA = 1.0 - smoothstep(4200.0, 5600.0, length(vW.xz));`,
    fHead: `varying vec3 vW; varying float vCA;
      float cF(vec2 p){ return (texture2D(uGround, p / 1536.0 + uTime * 0.00035).a - 0.45) * 46.0 + (texture2D(uGround, p.yx / 512.0 - uTime * 0.0007).a - 0.45) * 17.0 + (texture2D(uGround, p / 192.0 + uTime * 0.002).a - 0.45) * 7.0 + (texture2D(uGround, p.yx / 48.0).a - 0.45) * 1.8; }`,
    repl: {
      color_fragment: /* glsl */`@
        vec2 cp = vec2(vW.x, vW.z - uS);
        float c0 = cF(cp), cd = length(vViewPosition), ce = 5.0 + cd * 0.01;
        vec3 cN = normalize(vec3(c0 - cF(cp + vec2(ce, 0.0)), ce * 1.1, c0 - cF(cp + vec2(0.0, ce))));
        diffuseColor.rgb = mix(vec3(0.62, 0.66, 0.74), vec3(0.95, 0.95, 0.96), smoothstep(-18.0, 16.0, c0));
        diffuseColor.a = uCloudAmt * vCA * ${top ? '0.55 * smoothstep(0.0, 16.0, c0)' : 'smoothstep(-26.0, -10.0, c0)'};`,
      normal_fragment_maps: '@\n normal = normalize((viewMatrix * vec4(cN, 0.0)).xyz);',
      emissivemap_fragment: '@\n totalEmissiveRadiance += diffuseColor.rgb * uSunCol * 0.10 * pow(max(0.0, dot(-normalize(vViewPosition), uSunView)), 4.0);',
    },
  });
  M.cloud = cloud(false);
  M.cloudTop = cloud(true);

  // ---- waterfalls ----
  M.fall = patch(new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide }), 'fall', {
    vHead: 'varying vec2 vF;', vMain: 'vF = uv;', fHead: 'varying vec2 vF;',
    repl: { color_fragment: /* glsl */`@
      float fa = texture2D(uGround, vec2(vF.x * 0.35, vF.y * 0.035 + uTime * 0.42)).r, fb = texture2D(uGround, vec2(vF.x * 1.1 + 0.3, vF.y * 0.09 + uTime * 0.75)).r;
      float ed = smoothstep(0.0, 0.3, vF.x) * smoothstep(1.0, 0.7, vF.x);
      diffuseColor.rgb = vec3(0.78, 0.86, 0.92) * (0.7 + 0.5 * fb);
      diffuseColor.a = clamp(ed * (0.25 + 1.3 * smoothstep(0.3, 0.65, fa * 0.6 + fb * 0.4)), 0.0, 0.93);` },
  });
  return M;
}
