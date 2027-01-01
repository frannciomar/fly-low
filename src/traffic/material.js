// One shared PBR material for all vehicles; wheel spin, steering, body attitude, lamps and paint are per instance.
import * as THREE from 'three';
import { regions, PLATES } from './atlas.js';

const wr = regions.wheel0, pr = regions.plates;
const VARY = 'varying vec3 vCol; varying vec4 vPbr; varying vec3 vEmi; varying vec4 vLamp; varying float vVis; varying vec3 vPaint;';
// damage: only the vehicle that was hit uses this variant (see wreck.js)
const BEND = `uniform vec4 uHit; uniform vec4 uDmg; // local impact point, side (0 front/rear, 1 flank) | crush 0..1, seed, half width, half length
  float dHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float dNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(dHash(i), dHash(i + vec3(1,0,0)), f.x), mix(dHash(i + vec3(0,1,0)), dHash(i + vec3(1,1,0)), f.x), f.y), mix(mix(dHash(i + vec3(0,0,1)), dHash(i + vec3(1,0,1)), f.x), mix(dHash(i + vec3(0,1,1)), dHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
  vec3 dBend(vec3 p) {
    float k = uDmg.x; if (k <= 0.0) return p;
    vec3 q = p; float n = dNoise(p * 5.5 + uDmg.y), n2 = dNoise(p * 13.0 + uDmg.y * 2.0);
    if (uHit.w < 0.5) {
      float s = sign(uHit.z), depth = s * (uHit.z - p.z), lx = (p.x - uHit.x) / 0.62, near = exp(-lx * lx), wide = 0.34 + 0.66 * near;
      float push = k * 0.62 * wide * (1.0 - smoothstep(0.0, 1.75, depth)) * (0.72 + 0.5 * n);
      q.z -= s * push;
      float fold = sin(depth * 8.5 - 1.2 + n * 2.0) * exp(-depth * 1.1) * smoothstep(0.45, 0.8, p.y);
      q.y += k * (0.13 * fold + 0.17 * near * exp(-pow((depth - 0.62) / 0.36, 2.0)) * smoothstep(0.5, 0.75, p.y));
      q.y -= k * 0.10 * near * (1.0 - smoothstep(0.0, 0.6, depth));
      q.x += k * (n - 0.5) * 0.17 * exp(-depth * 1.3) + k * sign(p.x) * 0.07 * exp(-pow((depth - 0.5) / 0.4, 2.0));
      q += k * (n2 - 0.5) * 0.055 * exp(-depth * 1.5);
    } else {
      float s = sign(uHit.x), d = length(vec2((p.z - uHit.z) / 1.15, (p.y - uHit.y) / 0.5)), in_ = smoothstep(0.35, 0.9, abs(p.x) / uDmg.z);
      q.x -= s * k * step(0.0, p.x * s) * in_ * (0.2 * exp(-d * d) * (0.7 + 0.6 * n) + (n2 - 0.5) * 0.05 * exp(-d * d * 0.5));
    }
    return q;
  }`;

// arcade destruction (see havoc.js): vehicle broken into rigid pieces, cut, burnt or gripped
const HAVOC_V = `attribute vec4 aChunk; attribute vec4 iFx; varying vec3 vLoc; varying vec4 vFx; varying vec3 vCam; varying vec3 vChunk;
  vec3 hRot(vec3 p, vec3 a, float w) { float c = cos(w), s = sin(w); return p * c + cross(a, p) * s + a * dot(a, p) * (1.0 - c); }
  vec3 hMove(vec3 p, float w) {
    float k = iFx.x, t = iFx.y; t = k < 0.5 || (k > 2.5 && k < 4.5) ? 0.0 : k > 1.5 && k < 2.5 ? max(0.0, t - 0.25) * 0.3 : t;
    if (t <= 0.0) return p;
    vec3 c = aChunk.xyz, h = fract(vec3(aChunk.w * 7.13, aChunk.w * 13.7, aChunk.w * 29.3) + iFx.z), ax = normalize(h - 0.5 + vec3(0.01, 0.02, 0.0));
    vec3 q = hRot(p - w * c, ax, t * (3.0 + 11.0 * h.y)); if (w < 0.5) return q;
    float pw = k < 1.5 ? 1.0 : k < 2.5 ? 0.4 : 1.15;
    vec3 o = c - vec3(0.0, 0.35, 0.0), v = vec3(o.x * 5.5 + sign(o.x) * 2.5, 2.0 + 6.0 * h.x + o.y * 2.2, o.z * 1.6) + (h - 0.5) * 6.0;
    if (k < 1.5) v.z -= iFx.w * (9.0 + 16.0 * h.z); if (k > 4.5) v.y += 2.5 + 3.0 * h.z;
    float run = (1.0 - exp(-1.6 * t)) / 1.6; vec3 m = c + v * pw * vec3(run, t, run); m.y -= 6.5 * t * t; q += m; q.y = max(q.y, 0.03 + 0.05 * h.x); return q;
  }`;
const HAVOC_F = `varying vec3 vLoc; varying vec4 vFx; varying vec3 vCam; varying vec3 vChunk; vec3 hGlow;
  float hH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float hN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(hH(i), hH(i + vec3(1,0,0)), f.x), mix(hH(i + vec3(0,1,0)), hH(i + vec3(1,1,0)), f.x), f.y), mix(mix(hH(i + vec3(0,0,1)), hH(i + vec3(1,0,1)), f.x), mix(hH(i + vec3(0,1,1)), hH(i + vec3(1,1,1)), f.x), f.y), f.z); }
  void hSurf(inout vec3 c, inout float r, inout float m, inout float paint, float glass) {
    float k = vFx.x, t = vFx.y; hGlow = vec3(0.0); bool back = !gl_FrontFacing;
    c = mix(c, vec3(0.012, 0.014, 0.016), glass); // lights out, cabins empty
    if (back) { c = vec3(0.05, 0.052, 0.056) + 0.05 * hN(vLoc * 9.0); r = 0.55; m = 0.5; paint = 0.0; }
    if (k < 0.5 || abs(k - 4.0) < 0.5) { // cut by the blade (upright, hot edge) or by the water jet (level, cold and wet); behind it the section of the body
      bool wet = k > 0.5; vec3 n = normalize(wet ? vec3(0.22, 1.0, 0.05) : vec3(1.0, (vFx.z - 0.5) * 0.7, 0.0)), o = vec3(0.0, wet ? vFx.z : 0.7, 0.0); float d = dot(vLoc - o, n) * vFx.w; if (d < 0.0) discard;
      float heat = exp(-t * 1.5); vec3 edge = wet ? vec3(0.75, 1.15, 1.35) : vec3(5.0, 0.75, 0.28); float lick = 0.55 + 0.9 * hN(vec3(vLoc.y * 7.0, vLoc.z * 7.0, t * 2.5)); // steel at the cut: white, then orange, then a dull red that creeps into the paint
      hGlow = wet ? edge * exp(-d * 24.0) * heat : (vec3(10.0, 6.4, 2.8) * exp(-d * 75.0 / lick) * exp(-t * 0.9) + vec3(6.0, 1.45, 0.24) * exp(-d * 24.0 / lick) + vec3(1.3, 0.09, 0.02) * exp(-d * 7.0 / lick)) * heat; if (!wet) { float s2 = smoothstep(0.34, 0.05, d / lick); c = mix(c, vec3(0.02), s2 * 0.85); r = mix(r, 0.9, s2); paint *= 1.0 - s2; }
      if (wet) { float s = hN(vec3(vLoc.x * 16.0, vLoc.y * 2.2 + t * 7.0, vLoc.z * 16.0)); c *= 0.62; r = mix(r, 0.06, 0.8); c = mix(c, vec3(0.7, 0.86, 0.92), smoothstep(0.6, 0.9, s) * exp(-t * 1.2) * 0.22); }
      if (back) { vec3 e = vLoc - vCam; float den = dot(e, n); vec3 p = vCam + e * (dot(o - vCam, n) / (abs(den) < 1e-4 ? 1e-4 : den)); float rim = length(p - vLoc);
        float rib = step(0.8, fract(p.z * 1.7)) + step(0.86, fract((wet ? p.x : p.y) * 4.0)), cab = wet ? 0.6 : smoothstep(0.55, 0.62, p.y); c = mix(vec3(0.2, 0.205, 0.215), vec3(0.055, 0.05, 0.048), cab) * (1.0 - 0.45 * min(1.0, rib)) * (0.75 + 0.5 * hN(p * 14.0)); r = wet ? 0.12 : 0.42; m = 0.65;
        hGlow = wet ? (edge * exp(-rim * 9.0) + vec3(0.02, 0.09, 0.13) * (0.25 + 0.75 * hN(p * 6.0))) * heat : (vec3(9.0, 4.6, 1.5) * exp(-rim * 16.0) + vec3(3.4, 0.6, 0.08) * exp(-rim * 8.0) + vec3(0.55, 0.05, 0.01) * (0.1 + 1.2 * hN(p * 6.0 + vec3(0.0, t * 1.5, 0.0))) + vec3(3.5, 1.2, 0.25) * rib * 0.35) * heat; }
    } else if (k < 1.5) { float f = exp(-t * 9.0); hGlow = vec3(0.55, 0.8, 0.3) * f * step(0.5, fract(length(vLoc) * 2.0 - t * 14.0)); }
    else if (k < 2.5) { // burnt from inside out
      float n = 0.65 * hN(vLoc * 3.4 + vFx.z * 9.0) + 0.35 * hN(vLoc * 12.0), b = t * 1.05 - 0.08, e = n - b; if (e < 0.0) discard;
      float ch = smoothstep(0.42, 0.1, e); c = mix(c, vec3(0.012), ch); r = mix(r, 0.95, ch); m *= 1.0 - ch; paint *= 1.0 - ch; hGlow = vec3(1.2, 2.2, 7.0) * smoothstep(0.045, 0.0, e) + vec3(3.4, 0.7, 0.08) * smoothstep(0.13, 0.04, e) * 0.5 + vec3(1.6, 2.2, 4.0) * exp(-t * 16.0);
    } else if (k < 3.5) { float f = smoothstep(1.3, 0.5, t), w = smoothstep(0.75, 1.0, sin(vLoc.y * 16.0 + vLoc.z * 5.0 - t * 38.0)); hGlow = vec3(0.16, 0.26, 1.7) * f * (0.12 + w); }
    else { float n = hN(vLoc * 5.0 + vFx.z * 5.0), ch = smoothstep(0.0, 0.12, t) * smoothstep(0.75, 0.3, n); c = mix(c, vec3(0.014), min(1.0, ch + 0.45)); r = mix(r, 0.95, 0.8); m *= 0.3; paint *= 0.3; hGlow = vec3(4.6, 1.0, 0.12) * (smoothstep(0.08, 0.0, abs(n - 0.5)) + (back ? 0.8 : 0.0)) * exp(-t * 2.3) + vec3(4.0, 2.2, 0.8) * exp(-t * 13.0); }
  }`;

export function vehicleMaterial(tex, mobile, wreck = null, havoc = null) {
  const uniforms = wreck || havoc || { uT: { value: 0 }, uNight: { value: 0 }, uMask: { value: tex.mask } };
  const m = mobile
    ? new THREE.MeshStandardMaterial({ map: tex.map, envMapIntensity: 1.15 })
    : new THREE.MeshPhysicalMaterial({ map: tex.map, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.1 });
  const W = !!wreck, V = !!havoc; if (V) m.side = THREE.DoubleSide;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aCol; attribute vec4 aMat; attribute vec4 aWheel;
        attribute vec4 iPaint; attribute vec4 iState; attribute vec4 iBody; // spin, brake, lights, indicator (+-1; 0.3 = police strobes on) | steer, pitch, roll, blur + 2 * seed
        uniform float uT; uniform float uNight; ${VARY}
        ${W ? BEND + 'varying vec3 vLoc;' : V ? HAVOC_V : ''}
        vec3 rx(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c * p.y + s * p.z, -s * p.y + c * p.z); }
        vec3 ry(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
        vec3 fl_pose(vec3 p, float w) { // w = 1 point, 0 direction
          float md = aWheel.z;
          if (md < 0.5) { p.y += w * 0.0; vec3 q = p - w * vec3(0.0, 0.35, 0.0); q = vec3(q.x - iBody.z * q.y, q.y + iBody.z * q.x - iBody.y * q.z, q.z + iBody.y * q.y); return q + w * vec3(0.0, 0.35, 0.0); }
          if (md > 5.5) return p;
          if (md > 1.5 && md < 3.5) { vec3 o = md > 2.5 ? vec3(0.0, aWheel.x, aWheel.y) : vec3(aWheel.x, 0.0, aWheel.y); p -= w * o; p = md > 2.5 ? rx(p, uT * 61.0) : ry(p, uT * 37.0); return p + w * o; }
          vec3 o = vec3(aWheel.w, aWheel.x, aWheel.y); p -= w * o;
          if (md < 4.5) p = rx(p, iState.x);
          if (md > 3.5) p = ry(p, iBody.x);
          return p + w * o;
        }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        ${W ? `vLoc = position; { vec3 t1 = normalize(abs(normal.y) < 0.9 ? cross(normal, vec3(0.0, 1.0, 0.0)) : cross(normal, vec3(1.0, 0.0, 0.0))), t2 = cross(normal, t1); vec3 a = dBend(position); objectNormal = normalize(cross(dBend(position + t1 * 0.03) - a, dBend(position + t2 * 0.03) - a)); if (dot(objectNormal, normal) < 0.0) objectNormal = -objectNormal; }` : ''}
        objectNormal = fl_pose(objectNormal, 0.0);${V ? ' objectNormal = hMove(objectNormal, 0.0);' : ''}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        if (aMat.w > 9.5 && aMat.w < 10.5) vMapUv.x += ${((wr[2] - wr[0] + 6 / 2048) / 2).toFixed(6)} * step(0.5, mod(iBody.w, 2.0));
        if (aMat.w > 10.5 && aMat.w < 11.5) vMapUv.y = ${pr[1].toFixed(6)} + ${((pr[3] - pr[1]) / PLATES).toFixed(6)} * ((vMapUv.y - ${pr[1].toFixed(6)}) / ${(pr[3] - pr[1]).toFixed(6)} * 0.94 + 0.03 + floor(iBody.w * 0.5));`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${W ? 'if (aWheel.z < 0.5) transformed = dBend(transformed);' : ''}
        transformed = fl_pose(transformed, 1.0);${V ? ' vLoc = transformed; vFx = iFx; vChunk = aChunk.xyz; vCam = transpose(mat3(instanceMatrix)) * (cameraPosition - instanceMatrix[3].xyz); transformed = hMove(transformed, 1.0);' : ''}
        vVis = iPaint.a; vPbr = vec4(aMat.xyz, 0.0); vCol = aCol; vPaint = mix(vec3(1.0), iPaint.rgb, aMat.z);
        float code = aMat.w, on = iState.z, front = step(position.z, 0.0);
        float blink = step(0.5, fract(uT * 1.5)), ind = blink * step(0.5, position.x > 0.0 ? iState.w : -iState.w);
        float ph = fract(uT * 2.4), st = step(0.35, fract(uT * 14.0));
        vEmi = vec3(0.0); vLamp = vec4(0.0);
        if (code > 8.5) {
          vPbr.w = 1.0;
          if (code < 9.5) vLamp = front > 0.5 ? vec4(0.55 + on * 0.7, on * 4.4, ind * 3.5 + on * 0.1, 1.0) : vec4(iState.y * 4.0, on * 0.75 + iState.y * 3.6, ind * 3.5 + on * 0.1, 0.0);
          else if (code > 11.5) vLamp = front > 0.5 ? vec4(0.55 + on * 0.7, on * 4.4, on * 0.5, 2.0) : vec4(iState.y * 4.0, on * 0.75 + iState.y * 3.6, on * 0.5, 3.0);
          if (code > 9.5 && code < 11.5) vPbr.w = 2.0;
          if (code > 10.5 && code < 11.5) vEmi = vec3(0.5, 0.48, 0.42) * on * 0.35 * (1.0 - front);
        } else if (code > 0.5) {
          if (code < 1.5) vEmi = vec3(1.0, 0.95, 0.86) * (0.25 + on * 4.6);
          else if (code < 2.5) vEmi = vec3(1.0, 0.02, 0.015) * (0.03 + on * 0.7 + iState.y * 4.0);
          else if (code < 4.5) vEmi = vec3(1.0, 0.32, 0.01) * (on * 0.1 + ind * 3.5);
          else if (code < 5.5) vEmi = vec3(1.0, 0.01, 0.01) * (0.05 + step(0.2, abs(iState.w)) * (0.05 + 9.0 * st * step(ph, 0.5)));
          else if (code < 6.5) vEmi = vec3(0.02, 0.08, 1.0) * (0.05 + step(0.2, abs(iState.w)) * (0.05 + 11.0 * st * step(0.5, ph)));
          else if (code < 7.5) vEmi = vec3(1.0, 0.75, 0.25) * on * 1.6;
          else vEmi = vec3(1.0, 0.36, 0.05) * on * 1.4;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D uMask; ${VARY} vec4 flMask; ${W ? 'varying vec3 vLoc; uniform vec4 uHit; uniform vec4 uDmg; uniform float uCrack; ' + CRACK : V ? HAVOC_F : ''}`)
      // screen-door dissolve for cars that come and go
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vVis < 0.995 && vVis <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 flTex = diffuseColor.rgb; flMask = texture2D(uMask, vMapUv);
        float skin = step(0.5, vPbr.w), fGloss = max(0.0, flMask.r * 2.0 - 1.0), fMatt = max(0.0, 1.0 - flMask.r * 2.0), body = step(vPbr.w, 1.5), fPaint = (1.0 - fGloss - fMatt) * body;
        diffuseColor.rgb *= vCol * mix(vPaint, mix(vPaint, vec3(1.0), max(1.0 - body, smoothstep(0.45, 1.0, fGloss))), skin);
        float flPaint = mix(vPbr.z, fPaint, skin), flRough = mix(vPbr.x, vPbr.x * fPaint + 0.07 * fGloss + 0.72 * fMatt, skin), flMetal = mix(vPbr.y, vPbr.y * fPaint + 0.62 * fGloss, skin);
        ${V ? 'hSurf(diffuseColor.rgb, flRough, flMetal, flPaint, fGloss * skin);' : ''}
        ${W ? 'flCrack(diffuseColor.rgb, flRough, flMetal, flPaint, fGloss * skin);' : ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = flRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = flMetal;')
      .replace('#include <emissivemap_fragment>', `
        if (vPbr.w > 0.5 && vPbr.w < 1.5) {
          float lo = smoothstep(0.05, 0.42, flMask.g), hi = smoothstep(0.58, 0.95, flMask.g), dead = ${W ? 'flDead()' : '1.0'};
          bool nose = vLamp.w == 1.0 || vLamp.w == 2.0;
          vec3 e = nose ? vec3(1.0, 0.95, 0.87) * (vLamp.x * lo + vLamp.y * hi) : vec3(1.0, 0.018, 0.012) * mix(vLamp.x * lo, vLamp.y, hi);
          e += (vLamp.w > 1.5 ? vec3(1.0, 0.76, 0.46) : vec3(1.0, 0.3, 0.01)) * vLamp.z * flMask.b;
          totalEmissiveRadiance += e * dead;
        } else totalEmissiveRadiance += vEmi * flTex${W ? ' * flDead()' : ''};${V ? '\ntotalEmissiveRadiance = totalEmissiveRadiance * 0.0 + hGlow;' : ''}`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= flPaint;
        #endif`);
  };
  m.customProgramCacheKey = () => 'flylow-vehicle4-' + (mobile ? 'm' : 'd') + (W ? 'w' : V ? 'h' : '');
  return { material: m, uniforms };
}
const CRACK = `
  float cH(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float cCell(vec2 p) { vec2 i = floor(p), f = fract(p); float a = 9.0, b = 9.0; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 g = vec2(float(x), float(y)), o = vec2(cH(i + g), cH(i + g + 17.0)); float d = length(g + o - f); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return b - a; }
  float flNear() { return uHit.w < 0.5 ? abs(uHit.z - vLoc.z) : length(vLoc - uHit.xyz); }
  float flDead() { return 1.0 - uDmg.x * (1.0 - smoothstep(0.5, 1.1, flNear())); }
  void flCrack(inout vec3 c, inout float r, inout float m, inout float paint, float glass) {
    float d = flNear(), k = uDmg.x;
    // glass: star from the impact side, then a fine net spreading with time
    if (glass > 0.5 && vLoc.y > 0.75) {
      vec2 q = uHit.w < 0.5 ? vLoc.xy : vLoc.zy, o = uHit.w < 0.5 ? vec2(uHit.x * 0.8, uHit.y + 0.55) : vec2(uHit.z, 1.15); vec2 v = q - o; float a = atan(v.y, v.x), l = length(v), reach = smoothstep(uCrack * 1.9, uCrack * 1.9 - 0.5, l + d * 0.12);
      float n = 13.0, ia = floor(a * n / 6.2832 + 0.5) / n * 6.2832, ray = abs(sin(a - ia - 0.12 * sin(l * 9.0 + ia * 5.0))) * l;
      float ring = abs(fract(l * 5.5 + 0.07 * sin(a * 7.0)) - 0.5) * 0.18, net = cCell(q * 17.0) * 0.06, px = fwidth(l) + 0.0015;
      float line = max(max(1.0 - smoothstep(px * 0.6, px * 2.0, ray), 0.5 * (1.0 - smoothstep(px * 0.3, px * 1.1, ring)) * step(cH(vec2(ia, floor(l * 5.5))), 0.7)), 0.55 * (1.0 - smoothstep(px * 0.4, px * 1.6, net)) * smoothstep(0.9, 0.15, l));
      line *= reach; float frost = reach * 0.16 * smoothstep(0.8, 0.0, l);
      c = mix(c, vec3(0.74, 0.8, 0.82), clamp(line * 0.85 + frost, 0.0, 1.0)); r = mix(r, 0.55, clamp(line + frost * 2.0, 0.0, 1.0)); m *= 1.0 - 0.8 * line;
    }
    // paint: scraped to primer and bare metal along the folds
    float s = k * (1.0 - smoothstep(0.1, 1.15, d)) * paint, w = cCell(vLoc.zy * vec2(3.0, 21.0) + vLoc.x * 4.0) + 0.6 * cH(floor(vLoc.xy * 90.0));
    float bare = s * smoothstep(0.32, 0.14, w); c = mix(c, mix(vec3(0.36, 0.35, 0.34), vec3(0.68), step(0.4, cH(floor(vLoc.xy * 34.0)))), bare); r = mix(r, 0.5, bare); m = mix(m, 0.7, bare); paint *= 1.0 - bare; r = mix(r, 0.45, s * 0.5);
  }`;
