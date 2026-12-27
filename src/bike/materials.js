// PBR materials with textures synthesised in memory (no canvas needed).
import * as THREE from 'three';
import { slotted } from './themes.js';

const fract = (x) => x - Math.floor(x);
const hash = (x, y) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
const mod = (a, n) => ((a % n) + n) % n;
function noise(x, y, per) { // tileable value noise
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  const h = (a, b) => hash(mod(a, per), mod(b, per));
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
}
function cells(x, y, per) { // tileable F2-F1
  const i = Math.floor(x), j = Math.floor(y); let a = 9, b = 9;
  for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) {
    const cx = i + p, cy = j + q, mx = mod(cx, per), my = mod(cy, per);
    const d = Math.hypot(cx + hash(mx, my) - x, cy + hash(my + 17, mx + 5) - y);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return b - a;
}

function tex(size, fn, metres, srgb = false) {
  const d = new Uint8Array(size * size * 4), o = [0, 0, 0];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    fn(x / size, y / size, o); const i = (y * size + x) * 4;
    d[i] = o[0] * 255; d[i + 1] = o[1] * 255; d[i + 2] = o[2] * 255; d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(1 / metres);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
function normalTex(size, height, metres, k) {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = height(x / size, y / size);
  const at = (x, y) => h[mod(y, size) * size + mod(x, size)];
  return tex(size, (u, v, o) => {
    const x = Math.round(u * size), y = Math.round(v * size);
    const dx = (at(x - 1, y) - at(x + 1, y)) * k, dy = (at(x, y - 1) - at(x, y + 1)) * k, l = Math.hypot(dx, dy, 1);
    o[0] = dx / l / 2 + 0.5; o[1] = dy / l / 2 + 0.5; o[2] = 1 / l / 2 + 0.5;
  }, metres);
}

export function createMaterials() {
  const P = (o) => slotted(new THREE.MeshPhysicalMaterial({ vertexColors: true, ...o }));
  const S = (o, more) => slotted(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), more);
  const wind = { uWind: { value: 0 }, uWindT: { value: 0 } }; // sleeves: ripples that run back along the arm
  const flutter = (s) => {
    Object.assign(s.uniforms, wind);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind, uWindT;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float wp = position.z * 118.0 - uWindT * 46.0 + position.x * 60.0, wq = position.z * 61.0 - uWindT * 29.0 - position.y * 75.0, wa = uWind * smoothstep(0.0, 0.07, position.z);
        transformed += normal * wa * (sin(wp) * 0.0016 + sin(wq) * 0.0022);`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        { float a = uWind * smoothstep(0.0, 0.07, position.z); objectNormal.z -= a * (cos(position.z * 118.0 - uWindT * 46.0 + position.x * 60.0) * 0.20 + cos(position.z * 61.0 - uWindT * 29.0 - position.y * 75.0) * 0.16); }`);
  };
  const nv = (x) => new THREE.Vector2(x, x);

  const leather = normalTex(256, (u, v) => Math.min(1, cells(u * 26, v * 26, 26) * 3) * 0.7 + noise(u * 8, v * 8, 8) * 0.9, 0.05, 2.2);
  const grain = normalTex(128, (u, v) => noise(u * 48, v * 48, 48) * 0.7 + noise(u * 96, v * 96, 96) * 0.4, 0.028, 0.9);
  const knurl = normalTex(64, (u, v) => {
    const a = Math.abs(fract(u * 2 + v * 2) - 0.5) * 2, b = Math.abs(fract(u * 2 - v * 2) - 0.5) * 2;
    return Math.min(1, Math.min(a, b) * 2.4);
  }, 0.011, 2.6);
  const weave = normalTex(64, (u, v) => {
    const x = u * 8, y = v * 8, over = (Math.floor(x) + Math.floor(y)) & 1;
    return over ? Math.sin(fract(x) * Math.PI) : Math.sin(fract(y) * Math.PI);
  }, 0.011, 1.1);
  const flake = normalTex(128, (u, v) => hash(Math.floor(u * 128), Math.floor(v * 128)), 0.03, 0.09);
  const brushedR = tex(128, (u, v, o) => { const n = 0.55 + 0.4 * noise(u * 4, v * 64, 64) * hash(7, Math.floor(v * 128)); o[0] = o[1] = o[2] = n; }, 0.05);
  // 2x2 twill
  const tow = (u, v) => {
    const x = u * 8, y = v * 8, i = Math.floor(x), j = Math.floor(y), warp = mod(i + j, 4) < 2;
    return { warp, c: warp ? fract(x) : fract(y), k: hash(i, j) };
  };
  const carbonMap = tex(128, (u, v, o) => { const t = tow(u, v); const c = (t.warp ? 0.27 : 0.12) * (0.72 + 0.4 * Math.sin(t.c * Math.PI)) + t.k * 0.02; o[0] = c; o[1] = c * 1.01; o[2] = c * 1.05; }, 0.019, true);
  const carbonN = normalTex(128, (u, v) => { const t = tow(u, v); return Math.sin(t.c * Math.PI) * 0.8; }, 0.019, 1.2);

  return {
    paint: P({ color: 0xffffff, metalness: 0.45, roughness: 0.26, normalMap: flake, normalScale: nv(0.25), clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.35 }),
    carbon: P({ color: 0xffffff, map: carbonMap, normalMap: carbonN, normalScale: nv(0.35), metalness: 0.2, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.06 }),
    satin: S({ color: 0xffffff, roughness: 0.62, metalness: 0, normalMap: grain, normalScale: nv(0.35) }),
    metal: S({ color: 0xffffff, roughness: 0.52, metalness: 0.95, roughnessMap: brushedR, envMapIntensity: 1.2 }),
    chrome: S({ color: 0xffffff, roughness: 0.1, metalness: 1, envMapIntensity: 1.5 }),
    rubber: S({ color: 0xffffff, roughness: 0.88, metalness: 0, normalMap: knurl, normalScale: nv(0.9) }),
    glove: S({ color: 0xffffff, roughness: 0.55, metalness: 0, normalMap: leather, normalScale: nv(0.55) }),
    textile: S({ color: 0xffffff, roughness: 0.86, metalness: 0, normalMap: weave, normalScale: nv(0.7) }, flutter), wind,
  };
}
