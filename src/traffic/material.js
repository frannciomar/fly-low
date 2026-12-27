// One shared PBR material for all vehicles; wheel spin, lights and paint are per instance.
import * as THREE from 'three';

export function vehicleMaterial(atlas, mobile) {
  const uniforms = { uT: { value: 0 }, uNight: { value: 0 } };
  const m = mobile
    ? new THREE.MeshStandardMaterial({ map: atlas, envMapIntensity: 1.15 })
    : new THREE.MeshPhysicalMaterial({ map: atlas, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.1 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aCol; attribute vec4 aMat; attribute vec3 aWheel;
        attribute vec4 iPaint; attribute vec4 iState; // spin, brake, lights, indicator
        uniform float uT; uniform float uNight;
        varying vec3 vCol; varying vec3 vPbr; varying vec3 vEmi; varying float vVis;
        vec3 fl_spin(vec3 p, bool point) {
          float md = aWheel.z;
          if (md < 0.5) return p;
          float a = md < 1.5 ? iState.x : (md < 2.5 ? uT * 37.0 : uT * 61.0);
          float c = cos(a), s = sin(a);
          vec3 o = md < 1.5 || md > 2.5 ? vec3(0.0, aWheel.x, aWheel.y) : vec3(aWheel.x, 0.0, aWheel.y);
          if (point) p -= o;
          if (md < 1.5 || md > 2.5) p = vec3(p.x, c * p.y + s * p.z, -s * p.y + c * p.z);
          else p = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
          return point ? p + o : p;
        }`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = fl_spin(objectNormal, false);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed = fl_spin(transformed, true);
        vCol = aCol * mix(vec3(1.0), iPaint.rgb, aMat.z); vVis = iPaint.a;
        vPbr = aMat.xyz;
        float code = aMat.w, on = iState.z;
        float blink = step(0.5, fract(uT * 1.5));
        float ph = fract(uT * 2.4), st = step(0.35, fract(uT * 14.0));
        vEmi = vec3(0.0);
        if (code > 0.5) {
          if (code < 1.5) vEmi = vec3(1.0, 0.95, 0.86) * (0.25 + on * 5.0);
          else if (code < 2.5) vEmi = vec3(1.0, 0.02, 0.015) * (0.03 + on * 0.7 + iState.y * 4.0);
          else if (code < 3.5) vEmi = vec3(1.0, 0.32, 0.01) * (on * 0.12 + 3.5 * blink * step(iState.w, -0.5));
          else if (code < 4.5) vEmi = vec3(1.0, 0.32, 0.01) * (on * 0.12 + 3.5 * blink * step(0.5, iState.w));
          else if (code < 5.5) vEmi = vec3(1.0, 0.01, 0.01) * (0.1 + 9.0 * st * step(ph, 0.5));
          else if (code < 6.5) vEmi = vec3(0.02, 0.08, 1.0) * (0.1 + 11.0 * st * step(0.5, ph));
          else if (code < 7.5) vEmi = vec3(1.0, 0.75, 0.25) * on * 1.6;
          else vEmi = vec3(1.0, 0.72, 0.42) * on * 0.45;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCol; varying vec3 vPbr; varying vec3 vEmi; varying float vVis;')
      // screen-door dissolve for cars that come and go
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vVis < 0.995 && vVis <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 flTex = diffuseColor.rgb; diffuseColor.rgb *= vCol;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPbr.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPbr.y;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vEmi * flTex;')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= vPbr.z;
        #endif`);
  };
  m.customProgramCacheKey = () => 'flylow-vehicle2-' + (mobile ? 'm' : 'd');
  return { material: m, uniforms };
}
