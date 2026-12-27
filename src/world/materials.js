// Shared materials. All are three.js lit materials patched with small GLSL additions, so they
// follow the scene's lights, shadows, environment and fog automatically.
import * as THREE from 'three';
import { asphaltTexture, groundTexture, waveTexture, foliageAtlas, signAtlas } from './textures.js';

// uS*: rider distance wrapped to the tile sizes used by shaders that live in rider space
export const U = {
  uTime: { value: 0 }, uNight: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 }, uCloudY: { value: -999 }, uCloudAmt: { value: 0 },
  uNearEnd: { value: 2000 }, uS: { value: 0 }, uFogCap: { value: 0.86 }, uSunCol: { value: new THREE.Color(0, 0, 0) }, uSunView: { value: new THREE.Vector3(0, 1, 0) },
  uAsphalt: { value: null }, uGround: { value: null }, uWaves: { value: null },
};

const HEAD = /* glsl */`
uniform float uTime, uNight, uWet, uSnow, uCloudY, uCloudAmt, uNearEnd, uS, uFogCap;
uniform vec3 uSunCol, uSunView;
uniform sampler2D uAsphalt, uGround, uWaves;
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;
const BUMP = /* glsl */`
vec3 bumpN(vec3 N, vec3 P, float h, float k){
  vec3 dx = dFdx(P), dy = dFdy(P); vec3 r1 = cross(dy, N), r2 = cross(N, dx); float det = dot(dx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * N - k * g);
}
`;

function patch(mat, key, { vHead = '', vMain = '', vEnd = '', fHead = '', repl = {}, capFog = false }) {
  mat.customProgramCacheKey = () => 'fl-' + key;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + HEAD + vHead)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vMain)
      .replace('#include <fog_vertex>', '#include <fog_vertex>\n' + vEnd);
    let f = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD + BUMP + fHead);
    for (const k in repl) f = f.replace(`#include <${k}>`, repl[k].includes('@') ? repl[k].replace('@', `#include <${k}>`) : repl[k]);
    if (capFog) f = f.replace('#include <fog_fragment>', THREE.ShaderChunk.fog_fragment.replace('gl_FragColor.rgb = mix(', 'fogFactor = min(fogFactor, uFogCap);\n\tgl_FragColor.rgb = mix('));
    sh.fragmentShader = f;
  };
  return mat;
}

// soft white blanket near the sea-of-clouds level
const MIST = /* glsl */`
float mist = uCloudAmt * smoothstep(uCloudY + 20.0, uCloudY - 5.0, vPos.y);
`;

export function createMaterials(mobile) {
  U.uAsphalt.value = asphaltTexture(512);
  U.uGround.value = groundTexture(512);
  U.uWaves.value = waveTexture(256);
  const leaf = foliageAtlas(), signs = signAtlas();
  const M = { leafTex: leaf, signTex: signs };

  // ---- road ----
  M.road = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.9, metalness: 0 }), 'road', {
    vHead: 'attribute vec4 aRoad; attribute vec4 aRoad2; varying vec4 vRoad; varying vec4 vRoad2; varying vec3 vPos;',
    vMain: 'vRoad = aRoad; vRoad2 = aRoad2; vPos = position;',
    fHead: /* glsl */`
      varying vec4 vRoad; varying vec4 vRoad2; varying vec3 vPos;
      float rRough, rBump, rWet;
      float stripe(float x, float w){ float f = max(fwidth(x), 1e-4); return (1.0 - smoothstep(w - f, w + f, abs(x))) * min(1.0, 2.0 * w / f); }
    `,
    repl: {
      color_fragment: /* glsl */`
        float lat = vRoad.x, sl = vRoad.y, hf = vRoad.z, al = abs(lat);
        float dist = length(vViewPosition);
        vec4 a1 = texture2D(uAsphalt, vec2(lat, sl) / 4.0);
        vec4 a2 = texture2D(uAsphalt, vec2(lat, sl) / 48.0 + vec2(0.37, 0.0));
        vec4 a3 = texture2D(uAsphalt, vec2(lat, sl) / 12.0 + vec2(0.11, 0.5));
        float grain = mix(a1.r, 0.45, smoothstep(12.0, 90.0, dist) * 0.8);
        vec3 asp = mix(vec3(0.030, 0.031, 0.034), vec3(0.175, 0.170, 0.162), grain);
        asp *= 0.72 + 0.62 * a2.b;                                   // large tonal stains
        asp *= 0.90 + 0.20 * a3.b;
        // polished wheel tracks and the oily band between them
        float lc = abs(al - hf * 0.5);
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
          asp = mix(asp, asp * (0.62 + 0.25 * fract(hs * 5.0)), 1.0 - smoothstep(-fe, fe, e));
          asp *= 1.0 - 0.55 * (1.0 - smoothstep(0.02, 0.05 + fe, abs(e)));
        }
        float near = 1.0 - smoothstep(30.0, 110.0, dist);
        asp *= 1.0 - 0.75 * a3.a * smoothstep(0.42, 0.62, a2.b) * near;   // cracks
        asp *= 1.0 - 0.5 * stripe(lat - 0.16, 0.012) * near;              // paving joint
        // markings
        float wear = smoothstep(0.12, 0.55, a1.r * 0.55 + a3.b * 0.65) * (0.72 + 0.28 * a2.b);
        float dash = smoothstep(0.0, 0.06 + fwidth(sl), mod(sl, 12.0) - 1.0) * (1.0 - smoothstep(5.0, 5.06 + fwidth(sl), mod(sl, 12.0)));
        float solid = step(0.5, vRoad.w);
        float centre = mix(stripe(lat, 0.075) * dash, max(stripe(lat - 0.13, 0.06), stripe(lat + 0.13, 0.06)), solid);
        float edge = stripe(al - (hf - 0.38), 0.075);
        vec3 paintC = mix(vec3(0.74, 0.74, 0.70), vec3(0.78, 0.46, 0.045), vRoad2.z);
        asp = mix(asp, paintC, centre * wear * 0.94);
        asp = mix(asp, vec3(0.74, 0.74, 0.70), edge * wear * 0.9);
        // ragged asphalt border fading into the gravel shoulder
        float bord = smoothstep(-0.05, 0.13, al - hf - (a3.b - 0.5) * 0.5);
        vec3 grav = vColor.rgb * (0.45 + 1.15 * a1.r) * (0.75 + 0.5 * a3.b);
        vec3 alb = mix(asp, grav, bord);
        // snow: ploughed tracks, white elsewhere
        float sn = vRoad2.w * smoothstep(0.30, 0.62, a2.b * 0.5 + a3.b * 0.3 + a1.r * 0.2 + smoothstep(hf * 0.62, hf + 0.4, al) * 0.6 - track * 0.42 - oil * 0.12);
        alb = mix(alb, vec3(0.80, 0.84, 0.90) * (0.82 + 0.25 * a1.r), sn);
        // water film and puddles
        float pud = smoothstep(0.50, 0.66, a2.b * 0.75 + a3.b * 0.25 + track * 0.10 - bord * 0.25);
        rWet = uWet * (1.0 - sn);
        alb *= mix(1.0, 0.46, rWet * (0.75 + 0.25 * pud));
        rRough = mix(mix(0.93, 0.74, track * 0.6 + oil * 0.3), mix(0.34, 0.05, pud), rWet);
        rRough = mix(rRough, 0.8, sn);
        rBump = a1.g * (1.0 - rWet * mix(0.55, 1.0, pud));
        diffuseColor.rgb = alb * vRoad2.y;
      `,
      roughnessmap_fragment: 'float roughnessFactor = rRough;',
      normal_fragment_maps: `@
        normal = bumpN(normal, -vViewPosition, rBump, 0.010 * (1.0 - smoothstep(6.0, 40.0, dist)));`,
      emissivemap_fragment: /* glsl */`@
        {
          // pools of light under the lamps, every 32 m on both sides
          float ls = mod(sl, 32.0) - 16.0, la = al - hf + 1.0;
          float pool = exp(-(ls * ls) / 95.0 - (la * la) / 34.0) + 0.10;
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.72, 0.42) * pool * 3.0 * vRoad2.x * uNight;
          // wet streaks mirroring lamps and neon
          vec2 sc = vec2(floor(lat * 1.4), floor(sl / 16.0));
          float hh = h21(sc), hq = h21(sc + 9.0);
          vec3 nc = mix(vec3(1.0, 0.62, 0.28), 0.5 + 0.5 * cos(6.283 * (hq + vec3(0.0, 0.33, 0.67))), step(0.45, hh));
          float st = smoothstep(0.55, 1.0, hh) * (0.35 + 0.65 * a3.b) * smoothstep(0.0, 0.5, fract(lat * 1.4)) * smoothstep(1.0, 0.5, fract(lat * 1.4));
          float fr = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 4.0);
          totalEmissiveRadiance += nc * st * fr * 0.55 * rWet * vRoad2.x * uNight;
        }`,
    },
  });

  // ---- terrain ----
  const terrain = (far) => patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'terrain' + far, {
    capFog: far,
    vHead: 'attribute vec4 aMat; varying vec4 vMat; varying vec3 vPos; varying vec3 vON; varying float vWZ;',
    vMain: 'vMat = aMat; vPos = position; vON = normal; vWZ = (modelMatrix * vec4(position, 1.0)).z;',
    fHead: 'varying vec4 vMat; varying vec3 vPos; varying vec3 vON; varying float vWZ; float tH;',
    repl: {
      color_fragment: /* glsl */`
        ${far ? 'if (abs(vMat.z) < 690.0 && vWZ > -uNearEnd) discard;' : ''}
        float dist = length(vViewPosition);
        vec3 on = normalize(vON);
        vec4 t2 = texture2D(uGround, vPos.xz / 64.0);
        ${far ? 'vec4 t1 = texture2D(uGround, vPos.xz / 384.0); vec4 t3 = texture2D(uGround, vec2(abs(on.x) > abs(on.z) ? vPos.z : vPos.x, vPos.y) / 192.0);'
          : 'vec4 t1 = texture2D(uGround, vPos.xz / 6.0); vec4 t3 = texture2D(uGround, vec2(abs(on.x) > abs(on.z) ? vPos.z : vPos.x, vPos.y * 1.1) / 16.0);'}
        float fd = smoothstep(25.0, 170.0, dist);
        float gd = mix(t1.r, mix(t2.r, t2.a, 0.6), ${far ? '0.5' : 'fd * 0.8'});
        float rk = smoothstep(0.32, 0.68, vMat.x + (t3.g - 0.5) * 0.55);
        float tex = mix(0.42 + 1.16 * gd, 0.30 + 1.45 * t3.g, rk);
        tex = mix(tex, 0.80 + 0.40 * t1.b, uSnow * (1.0 - rk) * 0.75);
        vec3 alb = vColor.rgb * tex;
        tH = mix(gd, t3.g, rk);
        float kind = vMat.w;
        // paving: 1 = slabs, 2 = black and white wave mosaic
        if (kind > 0.5) {
          vec2 q = vec2(vMat.z, vPos.z);
          if (kind > 1.5) {
            float w = q.x + 0.55 * sin(q.y * 0.5236), f = fract(w / 1.5), e = fwidth(w / 1.5) * 1.2;
            float m = smoothstep(0.5 - e, 0.5 + e, abs(f - 0.5) * 2.0);
            alb = mix(vec3(0.62, 0.59, 0.53), vec3(0.055, 0.055, 0.06), mix(m, 0.5, smoothstep(0.4, 1.0, e))) * (0.8 + 0.3 * t1.r);
          } else {
            vec2 g = abs(fract(q / vec2(1.2, 1.6)) - 0.5), fg = fwidth(q / vec2(1.2, 1.6));
            float j = max(smoothstep(0.47 - fg.x, 0.5, g.x), smoothstep(0.47 - fg.y, 0.5, g.y)) * (1.0 - smoothstep(20.0, 60.0, dist));
            alb = vColor.rgb * (0.86 + 0.26 * t1.r) * (0.85 + 0.3 * t2.r) * (1.0 - 0.45 * j);
          }
          tH *= 0.2;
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
      normal_fragment_maps: `@
        normal = bumpN(normal, -vViewPosition, tH, ${far ? '9.0' : '(mix(0.10, 0.75, rk) + 1.4 * fd) * (1.0 - 0.8 * smoothstep(300.0, 1200.0, dist))'});
        normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), mist * 0.8));`,
      emissivemap_fragment: /* glsl */`@
        if (kind > 0.5) {
          ${far ? `vec2 cc = floor(vPos.xz / 26.0); float hc = h21(cc); vec2 cf = fract(vPos.xz / 26.0) - 0.5;
          totalEmissiveRadiance += mix(vec3(1.0, 0.62, 0.28), vec3(0.75, 0.85, 1.0), step(0.75, fract(hc * 9.0))) * step(0.45, hc) * smoothstep(0.32, 0.05, length(cf)) * 1.6 * uNight;`
          : `float ls = mod(-vPos.z, 32.0) - 16.0; float ld = abs(vMat.z) - 0.5;
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.72, 0.42) * (exp(-ls * ls / 95.0 - ld * ld / 80.0) + 0.12) * 2.6 * uNight;`}
        }`,
    },
  });
  M.terrain = terrain(false);
  M.far = terrain(true);
  // heroes use the solid material with capped fog so they stay readable as hazy silhouettes

  // ---- foliage ----
  M.leaf = patch(new THREE.MeshLambertMaterial({ map: leaf, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide }), 'leaf', {
    vHead: 'varying vec3 vPos;',
    vMain: /* glsl */`
      #ifdef USE_INSTANCING
        vec4 ip = instanceMatrix * vec4(position, 1.0);
        float sway = clamp(position.y * 0.12, 0.0, 1.0);
        float ph = instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.17;
        transformed.x += sway * (sin(uTime * 1.7 + ph) * 0.16 + sin(uTime * 4.3 + ph * 3.0 + position.z * 2.0) * 0.05);
        transformed.z += sway * cos(uTime * 1.3 + ph) * 0.12;
        vPos = ip.xyz;
      #else
        vPos = position;
      #endif`,
    fHead: 'varying vec3 vPos;',
    repl: {
      alphatest_fragment: /* glsl */`
        { vec2 tx = vMapUv * 1024.0; vec2 a = dFdx(tx), b = dFdy(tx); float lod = 0.5 * log2(max(dot(a, a), dot(b, b)) + 1e-6);
          diffuseColor.a *= 1.0 + max(0.0, lod) * 0.28; }
        ${MIST}
        mist = clamp(mist, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.90, 0.94), mist * 0.85);
        diffuseColor.rgb *= 1.0 - 0.22 * uWet;
        @`,
      normal_fragment_begin: 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;',
      emissivemap_fragment: /* glsl */`@
        totalEmissiveRadiance += diffuseColor.rgb * uSunCol * 0.16 * pow(max(0.0, dot(-normalize(vViewPosition), uSunView)), 5.0);`,
    },
  });

  // ---- painted solids: rails, rocks, posts, monuments. aGlow > 0 emissive at night, < 0 metal ----
  const solid = (hero) => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, side: hero ? THREE.DoubleSide : THREE.FrontSide }), 'solid' + hero, {
    capFog: hero,
    vHead: 'attribute float aGlow; varying float vGlow; varying vec3 vPos; varying vec3 vON;',
    vMain: /* glsl */`
      vGlow = aGlow; vON = normal;
      #ifdef USE_INSTANCING
        vPos = (instanceMatrix * vec4(position, 1.0)).xyz;
      #else
        vPos = position;
      #endif`,
    fHead: 'varying float vGlow; varying vec3 vPos; varying vec3 vON; float sD;',
    repl: {
      color_fragment: /* glsl */`@
        {
          vec3 on = abs(normalize(vON));
          vec2 q = on.y > 0.7 ? vPos.xz : (on.x > on.z ? vPos.zy : vPos.xy);
          float k = ${hero ? '96.0' : '4.0'};
          vec4 d = texture2D(uGround, q / k), e = texture2D(uGround, q / (k * 8.0));
          sD = d.g;
          float m = step(0.0, vGlow) * step(vGlow, 0.001);
          diffuseColor.rgb *= mix(1.0, 0.62 + 0.52 * d.g + 0.24 * e.r, m);
          diffuseColor.rgb *= 1.0 - 0.25 * uWet * m;
        }`,
      roughnessmap_fragment: 'float roughnessFactor = vGlow < -0.01 ? 0.38 : mix(0.86, 0.5, uWet);',
      metalnessmap_fragment: 'float metalnessFactor = clamp(-vGlow, 0.0, 1.0);',
      emissivemap_fragment: '@\n totalEmissiveRadiance += diffuseColor.rgb * max(vGlow, 0.0) * (0.04 + uNight);',
    },
  });
  M.solid = solid(false);
  M.hero = solid(true);

  // ---- buildings: one instanced unit box, facade drawn in the shader ----
  // aB = (seed, style, lit fraction, ground floor type)
  M.building = patch(new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 }), 'building', {
    vHead: 'attribute vec4 aB; varying vec4 vB; varying vec3 vP; varying vec3 vLN; varying vec3 vDim;',
    vMain: /* glsl */`
      vB = aB; vLN = normal; vDim = vec3(1.0);
      #ifdef USE_INSTANCING
        vDim = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      #endif
      vP = position * vDim;`,
    fHead: /* glsl */`
      varying vec4 vB; varying vec3 vP; varying vec3 vLN; varying vec3 vDim;
      float bR; vec3 bE;
      float box1(float x, float a, float b, float f){ return smoothstep(a - f, a + f, x) * (1.0 - smoothstep(b - f, b + f, x)); }
    `,
    repl: {
      color_fragment: /* glsl */`@
        {
          vec3 wall = diffuseColor.rgb; bR = 0.85; bE = vec3(0.0);
          vec4 sm = texture2D(uGround, (abs(vLN.x) > 0.5 ? vP.zy : vP.xy) / 24.0);
          if (abs(vLN.y) > 0.5) { diffuseColor.rgb = wall * 0.35 * (0.6 + sm.r); }
          else {
            bool sideX = abs(vLN.x) > 0.5;
            float W = sideX ? vDim.z : vDim.x, u = (sideX ? vP.z : vP.x) + W * 0.5, y = vP.y - 2.0, H = vDim.y - 2.0;
            float st = floor(vB.y + 0.5), seed = vB.x * 97.0 + (sideX ? 0.0 : 31.0) + (vLN.x + vLN.z > 0.0 ? 0.0 : 57.0);
            // per style: window pitch, floor height, window half width, half height, glass share
            vec4 wp = st < 0.5 ? vec4(2.7, 3.5, 0.25, 0.30) : st < 1.5 ? vec4(2.5, 3.4, 0.21, 0.37) : st < 2.5 ? vec4(4.6, 3.1, 0.46, 0.33) : st < 3.5 ? vec4(1.5, 3.8, 0.46, 0.42) : vec4(3.0, 3.2, 0.36, 0.27);
            float n = max(1.0, floor(W / wp.x)); float pu = u / W * n;
            float gf = 4.6;
            float py = (y - gf) / wp.y;
            vec2 id = vec2(floor(pu), floor(py)), f = vec2(fract(pu), fract(py)) - 0.5;
            vec2 fw = fwidth(vec2(pu, py)) * 0.7 + 0.001;
            float far = smoothstep(0.30, 0.85, max(fw.x, fw.y));
            vec2 e = fw * 0.6;
            float win = (1.0 - smoothstep(wp.z - e.x, wp.z + e.x, abs(f.x))) * (1.0 - smoothstep(wp.w - e.y, wp.w + e.y, abs(f.y)));
            float cov = 4.0 * wp.z * wp.w;
            float top = 1.0 - smoothstep(H - 1.3, H - 1.1, y);
            win = mix(win, cov, far) * top;
            vec3 col = wall * (0.70 + 0.45 * sm.r) * (0.86 + 0.14 * smoothstep(0.0, 14.0, y));
            col *= 1.0 - 0.25 * smoothstep(0.55, 0.9, texture2D(uGround, vec2(u / 9.0, y / 70.0)).r) ;    // rain streaks
            float line = 0.0;
            if (st < 0.5) { // masonry: brick courses and cornices
              col *= 1.0 - 0.18 * (1.0 - far) * step(0.86, fract(y * 3.2)) * (1.0 - smoothstep(20.0, 60.0, length(vViewPosition)));
              line = box1(fract(py / 7.0) * 7.0, 0.0, 0.16, fw.y); col = mix(col, wall * 1.35, line);
              col *= 1.0 - 0.35 * box1(f.y, wp.w, wp.w + 0.10, e.y) * step(abs(f.x), wp.z + 0.06) * (1.0 - far);
            } else if (st < 1.5) { // haussmann: ashlar joints, shutters, iron balconies on 2nd and 5th
              col *= 1.0 - 0.12 * (1.0 - far) * step(0.92, fract(y / 0.55));
              float fr = box1(abs(f.x), wp.z, wp.z + 0.07, e.x) * step(abs(f.y), wp.w + 0.04); col = mix(col, wall * 1.18, fr * (1.0 - far));
              float fl = id.y; float bal = (abs(fl - 1.0) < 0.5 || abs(fl - 4.0) < 0.5) ? 1.0 : 0.0;
              float rail = box1(f.y, -0.48, -0.18, e.y) * bal * (0.45 + 0.55 * step(0.5, fract(u * 5.0)));
              line = box1(f.y, -0.5, -0.45, e.y); col = mix(col, wall * 1.25, line * (0.4 + 0.6 * bal));
              win *= 1.0 - 0.75 * rail; col = mix(col, vec3(0.03), rail * 0.8);
            } else if (st < 2.5) { // beachfront balconies
              float slab = box1(f.y, -0.5, -0.17, e.y); win *= 1.0 - slab; col = mix(col, wall * 1.15, slab);
              col *= 1.0 - 0.45 * box1(f.y, 0.30, 0.5, e.y * 1.5);
            } else if (st < 3.5) { // curtain wall
              col = wall * 0.5;
            } else { // tiled mid-rise with bands
              col *= 0.92 + 0.14 * step(0.5, fract(py * 0.5));
            }
            float hsh = h21(id + seed), hf2 = h21(vec2(id.y, seed)), hb = fract(hsh * 7.31);
            vec3 glass = mix(vec3(0.020, 0.026, 0.032), vec3(0.10, 0.11, 0.115), hb * hb);     // curtains
            if (st > 2.5 && st < 3.5) glass = mix(vec3(0.015, 0.035, 0.05), wall * 0.35, 0.35);
            glass *= 1.0 - 0.5 * box1(f.y, wp.w - 0.12, wp.w, e.y);                               // reveal shadow
            float lit = step(1.0 - vB.z, mix(hsh, hf2, st > 2.5 && st < 3.5 ? 0.45 : 0.12));
            lit = mix(lit, vB.z * 0.8, far);
            vec3 lc = mix(vec3(1.0, 0.63, 0.30), vec3(0.85, 0.92, 1.0), step(0.70, hb));
            col = mix(col, glass, win);
            bE += lc * win * lit * uNight * (0.35 + 0.75 * fract(hsh * 3.7)) * 1.15;
            bR = mix(0.86, 0.10, win);
            // ground floor: shops
            if (y < gf && vB.w > 0.5) {
              float sp = u / 6.0, sf = fract(sp), sh = h21(vec2(floor(sp), seed + 5.0)), fs = fwidth(sp);
              float g = box1(sf, 0.07, 0.93, fs) * box1(y, 0.5, 3.1, 0.04 + fwidth(y));
              vec3 tint = 0.5 + 0.5 * cos(6.283 * (sh + vec3(0.0, 0.35, 0.65)));
              vec3 front = mix(wall * 0.45, tint * 0.22, 0.5);
              float board = box1(sf, 0.07, 0.93, fs) * box1(y, 3.25, 4.1, 0.04 + fwidth(y));
              col = mix(front, vec3(0.03, 0.035, 0.04), g); bR = mix(0.7, 0.12, g);
              col = mix(col, tint * 0.35 + 0.05, board);
              bE += uNight * (g * mix(vec3(1.0, 0.75, 0.45), tint + 0.35, 0.35) * 0.95 * step(0.25, sh) * (0.5 + 0.5 * sm.a) + board * tint * 1.1 * step(0.35, sh));
            } else if (y < 60.0) bE += col * vec3(1.0, 0.62, 0.34) * uNight * 0.30 * exp(-max(y, 0.0) / 9.0);
            diffuseColor.rgb = col;
          }
          bR = mix(bR, bR * 0.6, uWet);
        }`,
      roughnessmap_fragment: 'float roughnessFactor = bR;',
      emissivemap_fragment: '@\n totalEmissiveRadiance += bE;',
    },
  });

  // ---- signs, billboards, neon: aRect picks the atlas cell for vertices with uv2 flag aK = 1 ----
  M.sign = patch(new THREE.MeshStandardMaterial({ map: signs, alphaTest: 0.5, roughness: 0.55, metalness: 0, side: THREE.DoubleSide }), 'sign', {
    vHead: 'attribute vec4 aB; attribute float aGlow; varying float vGlow; varying float vLit;',
    vMain: '\n#ifdef USE_MAP\n if (aGlow > 0.5) vMapUv = aB.xy + uv * aB.zw;\n#endif\n vGlow = aGlow; vLit = aB.w > 0.2 ? 1.6 : 0.75;',
    fHead: 'varying float vGlow; varying float vLit;',
    repl: { emissivemap_fragment: '@\n if (vGlow > 0.5) totalEmissiveRadiance += diffuseColor.rgb * vLit * (0.03 + uNight);' },
  });

  // ---- water ----
  M.water = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.1, metalness: 0 }), 'water', {
    capFog: true,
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
          vec2 sl = w0.xy * 0.30 + w1.xy * 0.62 * mix(0.45, 1.0, k) + w2.yx * 0.42 * k + w3.xy * 0.34 * k * k;
          wN = normalize(vec3(-sl.x, 1.0, -sl.y));
          float crest = w1.z + w2.z * 0.45 + w0.z * 0.8;
          float cap = smoothstep(0.52, 0.80, crest) * smoothstep(0.42, 0.7, texture2D(uGround, p / 12.0 + uTime * 0.01).r) * (1.0 - smoothstep(300.0, 1400.0, dist));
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
    capFog: true,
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
  if (mobile) for (const k of ['road']) M[k].dithering = false;
  return M;
}
