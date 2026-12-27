// Panel themes. Each one is a full identity: LCD palette, dial art, numerals, needle, bezel, backlight, paint accents.
import * as THREE from 'three';

export const SLOT = { accent: 1, glove: 2, fork: 3, body: 4, tank: 5, bezel: 6, housing: 7, hand: 8, cuff: 9, sleeve: 10, under: 11, pads: 12, frame: 13 };
const rnd = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

// ---- original art, drawn in a unit disc scaled by R (y down) ----
const brushRing = (g, R, r, col) => { // dry-brush circle
  const q = rnd(11); g.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const o = (i / 45 - 0.5) * 0.13, a = -0.9 + q() * 0.25 + Math.abs(o) * 2, len = 5.2 + q() * 0.45 - Math.abs(o) * 3;
    g.strokeStyle = col; g.globalAlpha = 0.10 + q() * 0.30; g.lineWidth = R * (0.004 + q() * 0.006);
    g.beginPath(); g.arc(0, 0, R * (r + o), a, a + len); g.stroke();
  }
  g.globalAlpha = 1;
};
const petal = (g, x, y, s, a, col, alpha) => {
  g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s); g.globalAlpha = alpha; g.fillStyle = col;
  g.beginPath(); g.moveTo(0, 0.55); g.bezierCurveTo(-0.62, 0.2, -0.5, -0.5, -0.13, -0.55); g.lineTo(0, -0.38); g.lineTo(0.13, -0.55); g.bezierCurveTo(0.5, -0.5, 0.62, 0.2, 0, 0.55); g.fill(); g.restore();
};
const blossom = (g, x, y, s, a, alpha) => {
  for (let i = 0; i < 5; i++) { const t = a + i * Math.PI * 0.4; petal(g, x + Math.sin(t) * s * 0.52, y - Math.cos(t) * s * 0.52, s, t, i & 1 ? '#f0a3bb' : '#f5b9ca', alpha); }
  g.globalAlpha = alpha; g.fillStyle = '#c93e6e'; g.beginPath(); g.arc(x, y, s * 0.10, 0, 7); g.fill(); g.globalAlpha = 1;
};
const weave = (g, x0, y0, w, h, c, a, b) => {
  for (let y = 0; y < h; y += c) for (let x = 0; x < w; x += c) {
    const over = (((x / c) + (y / c)) & 3) < 2; const l = over ? g.createLinearGradient(x0 + x, 0, x0 + x + c, 0) : g.createLinearGradient(0, y0 + y, 0, y0 + y + c);
    l.addColorStop(0, b); l.addColorStop(0.5, over ? a : b); l.addColorStop(1, b); g.fillStyle = l; g.fillRect(x0 + x, y0 + y, c, c);
  }
};
const radial = (g, R, stops) => { const f = g.createRadialGradient(0, 0, 0, 0, 0, R); stops.forEach(([k, c]) => f.addColorStop(k, c)); g.fillStyle = f; g.fillRect(-R, -R, 2 * R, 2 * R); };
const curtain = (g, x0, x1, y, h, c1, c2, seed) => { // soft vertical light curtain
  const q = rnd(seed), n = 60, w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const t = i / n, yy = y + Math.sin(t * 5 + seed) * h * 0.22, hh = h * (0.55 + 0.45 * Math.sin(t * 9 + seed * 2)) * (0.8 + q() * 0.3);
    const l = g.createLinearGradient(0, yy - hh, 0, yy); l.addColorStop(0, 'rgba(0,0,0,0)'); l.addColorStop(0.6, c1); l.addColorStop(1, c2);
    g.fillStyle = l; g.fillRect(x0 + i * w, yy - hh, w + 1, hh);
  }
};

const SERIF = '"Hiragino Mincho ProN", "Noto Serif", Georgia, serif', DIDONE = 'Didot, "Bodoni 72", "Playfair Display", "Noto Serif Display", Georgia, serif';
const GEO = 'Futura, "Century Gothic", "Avenir Next", Roboto, sans-serif', HELV = '"Helvetica Neue", Roboto, Arial, sans-serif', THIN = '"Avenir Next", "HelveticaNeue-Light", Roboto, Arial, sans-serif';

export const THEMES = {
  samurai: {
    name: 'Samurai',
    lcd: { bg: '#100c0b', ink: '#f6ead2', dim: '#b09f86', line: '#3a2d27', accent: '#e0382a', on: '#fff4e2', rev: 'brush' },
    art(g, W, H) { g.save(); g.translate(W * 0.83, H * 0.46); brushRing(g, H, 0.40, '#7e1610'); g.restore(); },
    dial: {
      font: SERIF, weight: 700, ink: '#f3dfb4', big: '#f6ead2', red: '#e8321f', warn: '#b98a3a', tick: 'wedge', logo: '#f3dfb4',
      paint(g, R) { radial(g, R, [[0, '#1c1110'], [0.6, '#0c0808'], [1, '#050303']]); brushRing(g, R, 0.43, '#c81f14'); },
    },
    needle: 0xf0c566, cap: 0x14100e, bezel: [0xd8a648, 0.2], light: [1, 0.62, 0.32], glow: 0xffa050,
    bike: { accent: 0xc8963a, glove: 0xc8963a, fork: 0xc08a2c, body: 0x9a0c10, tank: 0x8a0a0e, housing: 0x120c0b, hand: 0x5a0c0e, cuff: 0x1a1210, sleeve: 0x1c1413, under: 0x160d0c, pads: 0x141010, frame: 0xb8862e }, tint: 0x160a08, decal: 0xf0d9a0,
  },
  carbono: {
    name: 'Carbono',
    lcd: { bg: '#0b0e11', ink: '#f2f6f7', dim: '#93a0a6', line: '#29323a', accent: '#c4f221', on: '#0b0e11', rev: 'bars' },
    art(g, W, H) { g.globalAlpha = 0.5; weave(g, 0, 0, W, H, 16, '#161b20', '#0b0e11'); g.globalAlpha = 1; },
    dial: {
      font: HELV, weight: 800, italic: true, ink: '#eef3f5', big: '#ffffff', red: '#ff3a22', warn: '#c4f221', tick: 'block', logo: '#ffffff', ring: '#c4f221',
      paint(g, R) { weave(g, -R, -R, 2 * R, 2 * R, R / 22, '#262b30', '#0a0c0e'); const f = g.createRadialGradient(0, 0, R * 0.3, 0, 0, R); f.addColorStop(0, 'rgba(6,8,10,0.75)'); f.addColorStop(0.55, 'rgba(6,8,10,0.15)'); f.addColorStop(1, 'rgba(2,3,4,0.85)'); g.fillStyle = f; g.fillRect(-R, -R, 2 * R, 2 * R); },
    },
    needle: 0xc4f221, cap: 0x101215, bezel: [0x34383d, 0.34], light: [0.86, 0.96, 1], glow: 0xcfeaff,
    bike: { accent: 0xa9d616, glove: 0xa9d616, fork: 0xa9d616, body: 0x5a636b, tank: 0x33393f, housing: 0x101214, hand: 0x1a1c1f, cuff: 0x2b2f34, sleeve: 0x23272b, under: 0x16181b, pads: 0x0f1012, frame: 0xa9d616 }, tint: 0x0a0d10, decal: 0xf2f2ee,
  },
  heritage: {
    name: 'Heritage',
    lcd: { bg: '#d8cdb0', ink: '#231a12', dim: '#6d5f49', line: '#b6a983', accent: '#8e1f12', on: '#fbf3dd', rev: 'ticks' },
    art() {},
    dial: {
      font: GEO, weight: 600, ink: '#2a2018', big: '#1d150e', red: '#a81f10', warn: '#c98b2e', tick: 'line', logo: '#2a2018',
      paint(g, R) { radial(g, R, [[0, '#f3e8cc'], [0.75, '#eaddbb'], [1, '#c9b78c']]); g.strokeStyle = 'rgba(70,45,20,0.35)'; g.lineWidth = R * 0.006; for (const r of [0.46, 0.475]) { g.beginPath(); g.arc(0, 0, R * r, 0, 7); g.stroke(); } },
    },
    needle: 0xa81408, cap: 0x1a1512, bezel: [0xf6f7f8, 0.07], light: [1, 0.74, 0.42], glow: 0xffc070,
    bike: { accent: 0xd8b468, glove: 0xe0cfa4, fork: 0xc4c7ca, body: 0xddcfa8, tank: 0x16442a, housing: 0x4a2815, hand: 0x7a4322, cuff: 0x5c3018, sleeve: 0x3f2413, under: 0x123520, pads: 0x4a2815, frame: 0xb9bdc0 }, tint: 0x12100a, decal: 0xe9dcb8,
  },
  sakura: {
    name: 'Sakura',
    lcd: { bg: '#f3e6e2', ink: '#43192d', dim: '#8d5f70', line: '#e0c3c6', accent: '#cf3f70', on: '#fff6f4', rev: 'petals' },
    art(g, W, H) { blossom(g, W * 0.93, H * 0.10, H * 0.17, 0.3, 0.42); blossom(g, W * 0.80, H * 0.02, H * 0.11, 1, 0.34); petal(g, W * 0.70, H * 0.2, H * 0.06, 0.8, '#f0a3bb', 0.4); },
    dial: {
      font: SERIF, weight: 600, ink: '#5a2740', big: '#43192d', red: '#d32f5f', warn: '#efa3b9', tick: 'petal', logo: '#8a3557',
      paint(g, R) {
        radial(g, R, [[0, '#fdf4f0'], [0.7, '#f8e6e3'], [1, '#edc9cf']]);
        blossom(g, -R * 0.24, R * 0.20, R * 0.24, 0.2, 0.85); blossom(g, R * 0.26, R * 0.30, R * 0.17, 0.9, 0.75); blossom(g, R * 0.30, -R * 0.13, R * 0.12, 0.5, 0.6);
        const q = rnd(5); for (let i = 0; i < 9; i++) { const a = q() * 6.28, r = R * (0.2 + q() * 0.33); petal(g, Math.cos(a) * r, Math.sin(a) * r, R * 0.07, q() * 6, '#f0a3bb', 0.5); }
      },
    },
    needle: 0xc2184f, cap: 0xf0d8d6, bezel: [0xf0b4be, 0.14], light: [1, 0.62, 0.66], glow: 0xffb0c0,
    bike: { accent: 0xc02a60, glove: 0xd13a70, fork: 0xe08aa4, body: 0xf0cdd2, tank: 0xe58fab, housing: 0x3a1c2a, hand: 0xf0dcd8, cuff: 0xe3a3b6, sleeve: 0xefdfda, under: 0xc85f84, pads: 0xc85f84, frame: 0xd64a7c }, tint: 0x1c0c14, decal: 0xb02c5c,
  },
  aurora: {
    name: 'Aurora',
    lcd: { bg: '#0e0b26', ink: '#f1efff', dim: '#a39cd0', line: '#2e2861', accent: '#5fe6d4', on: '#0e0b26', rev: 'glow' },
    art(g, W, H) { g.globalAlpha = 0.6; curtain(g, W * 0.45, W, H * 0.62, H * 0.6, 'rgba(98,60,200,0.28)', 'rgba(60,215,195,0.20)', 3); g.globalAlpha = 1; },
    dial: {
      font: THIN, weight: 500, ink: '#cfc8ff', big: '#ffffff', red: '#ff5fa8', warn: '#a274ff', tick: 'glow', logo: '#ffffff', ring: '#5fe6d4',
      paint(g, R) { radial(g, R, [[0, '#241a5c'], [0.55, '#130e38'], [1, '#070517']]); curtain(g, -R, R, R * 0.45, R * 1.0, 'rgba(130,80,245,0.42)', 'rgba(70,235,210,0.45)', 2); curtain(g, -R, R, R * 0.05, R * 0.7, 'rgba(60,220,200,0.20)', 'rgba(150,90,255,0.28)', 7); },
    },
    needle: 0x7ff5e6, cap: 0x1a1440, bezel: [0x7a58e0, 0.2], light: [0.86, 0.84, 1], glow: 0xa98cff,
    bike: { accent: 0x22cdb9, glove: 0x22cdb9, fork: 0x2cc9b8, body: 0x5a38d0, tank: 0x4526b4, housing: 0x110d28, hand: 0x2c1c70, cuff: 0x1a7f86, sleeve: 0x1c1450, under: 0x1b1250, pads: 0x130e34, frame: 0x22cdb9 }, tint: 0x100a26, decal: 0xe8e4ff,
  },
  perola: {
    name: 'Pérola',
    lcd: { bg: '#ece3d8', ink: '#3d2c27', dim: '#8a7468', line: '#d3c3b4', accent: '#a9583f', on: '#fff8f0', rev: 'ticks' },
    art() {},
    dial: {
      font: DIDONE, weight: 600, ink: '#6d4a3e', big: '#3d2c27', red: '#b3392c', warn: '#cf9a80', tick: 'baton', logo: '#6d4a3e',
      paint(g, R) { // mother-of-pearl: overlapping pale tints
        radial(g, R, [[0, '#fffaf4'], [0.7, '#f3e8dc'], [1, '#d9c4b2']]);
        const q = rnd(23), tint = ['#dfeef0', '#f6dfe4', '#f8efd6', '#e6e0f2'];
        for (let i = 0; i < 70; i++) { const x = (q() - 0.5) * 1.9 * R, y = (q() - 0.5) * 1.9 * R, s = R * (0.12 + q() * 0.26), f = g.createRadialGradient(x, y, 0, x, y, s); f.addColorStop(0, tint[i & 3]); f.addColorStop(1, 'rgba(255,255,255,0)'); g.globalAlpha = 0.5; g.fillStyle = f; g.fillRect(x - s, y - s, 2 * s, 2 * s); }
        g.globalAlpha = 1; g.strokeStyle = 'rgba(169,88,63,0.45)'; g.lineWidth = R * 0.005; g.beginPath(); g.arc(0, 0, R * 0.46, 0, 7); g.stroke();
      },
    },
    needle: 0xa8452e, cap: 0xc58a72, bezel: [0xe6a88e, 0.10], light: [1, 0.80, 0.62], glow: 0xffd0a8,
    bike: { accent: 0xb06a50, glove: 0xb06a50, fork: 0xc98f78, body: 0xf0e6d8, tank: 0xeadfd0, housing: 0x362a26, hand: 0xd8c0a8, cuff: 0xb88a74, sleeve: 0xe6d8c8, under: 0xc9a48c, pads: 0xa8745e, frame: 0xc98f78 }, tint: 0x140f0c, decal: 0x9a5640,
  },
};
export const themeOf = (state) => THEMES[state.options?.tema] || THEMES.samurai;

// Accent colours live in a uniform table indexed by a vertex attribute: changing theme never rebuilds or recompiles.
export const slotUniform = { value: Array.from({ length: 14 }, () => new THREE.Vector3(1, 1, 1)) };
const C = new THREE.Color();
export function applySlots(t) {
  const set = (k, hex) => { C.set(hex); slotUniform.value[SLOT[k]].set(C.r, C.g, C.b); };
  for (const k of Object.keys(t.bike)) set(k, t.bike[k]);
  set('bezel', t.bezel[0]);
}

// Crash clock (state.phaseT, or -1). frag = pivot xyz, 1 + release time; fragV = velocity xyz, spin (negative: hidden until released).
export const crashUniform = { value: -1 };
// Face of the vehicle that was hit, in view space: centre at road level + half width; normal towards the rider + height (0 = no wall).
export const wallUniform = { uWallC: { value: new THREE.Vector4() }, uWallN: { value: new THREE.Vector4(0, 0, 1, 0) }, uWallR: { value: new THREE.Vector3(1, 0, 0) } };
const FRAG_HEAD = `attribute float slot; attribute vec4 frag, fragV; attribute vec3 fragE; uniform vec3 uSlot[14]; uniform float uCrash; uniform vec4 uWallC, uWallN; uniform vec3 uWallR;
mat3 fragRot(vec3 a, float t){ float c = cos(t), s = sin(t), k = 1.0 - c; return mat3(k*a.x*a.x+c, k*a.x*a.y+s*a.z, k*a.x*a.z-s*a.y, k*a.x*a.y-s*a.z, k*a.y*a.y+c, k*a.y*a.z+s*a.x, k*a.x*a.z+s*a.y, k*a.y*a.z-s*a.x, k*a.z*a.z+c); }`;
const FRAG_NORMAL = `bool isFrag = uCrash >= 0.0 && frag.w > 1.01; float fragT = isFrag ? max(0.0, uCrash - frag.w + 1.0) : 0.0;
mat3 fragR = mat3(1.0); if (fragT > 0.0) { fragR = fragRot(normalize(sin(frag.xyz * 517.0 + frag.w * 31.0) + 0.01), fragT * abs(fragV.w)); objectNormal = fragR * objectNormal; }`;
const FRAG_POS = `if (fragT > 0.0) {
  float drift = (1.0 - exp(-fragT * 0.45)) / 0.45, rush = max(0.0, uCrash - 3.4); // debris keeps coming while the bike stops
  transformed = frag.xyz + fragR * (transformed + fragE - frag.xyz) + fragV.xyz * drift; transformed.y -= 0.011 * fragT * fragT;
  if (uWallN.w > 0.0) { // debris meets the bodywork: it bounces back slower and is thrown aside, whole pieces at a time
    vec3 q = (modelViewMatrix * vec4(frag.xyz + fragV.xyz * drift - vec3(0.0, 0.011 * fragT * fragT, 0.0), 1.0)).xyz - uWallC.xyz; float d = dot(q, uWallN.xyz) - 0.02;
    if (d < 0.0 && abs(dot(q, uWallR)) < uWallC.w && dot(q, cross(uWallN.xyz, uWallR)) < uWallN.w) {
      vec3 n = (vec4(uWallN.xyz, 0.0) * modelViewMatrix).xyz; transformed -= n / dot(n, n) * d * (1.35 + 0.4 * fract(frag.w * 57.0));
      transformed.x += d * sign(frag.x + 0.0001) * -0.5; transformed.y -= d * 0.35 * fract(frag.w * 91.0);
    }
  }
  if (fragV.z > 0.0) { transformed.z += rush * rush * (0.05 + fragV.z * 0.9); transformed.y += rush * rush * 0.035; transformed.x *= 1.0 - rush * 0.12; }
} else if (isFrag) transformed += fragE * step(0.45, uCrash) + sin(uCrash * vec3(71.0, 83.0, 67.0) + frag.w * 50.0) * 0.0005 * exp(-uCrash * 1.3);
if (fragV.w < 0.0 && fragT <= 0.0) transformed = frag.xyz;`;
/** Material patch shared by the whole cockpit: theme colours and break-up. */
export function slotted(m, more = null) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uSlot = slotUniform; s.uniforms.uCrash = crashUniform; Object.assign(s.uniforms, wallUniform);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${FRAG_HEAD}`)
      .replace('#include <color_vertex>', '#include <color_vertex>\nif (slot > 0.5) vColor.rgb *= uSlot[int(slot + 0.5)];')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${FRAG_NORMAL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${FRAG_POS}`);
    more?.(s);
  };
  m.customProgramCacheKey = () => (more ? `slot+${m.uuid}` : 'slot');
  return m;
}
