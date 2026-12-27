// Paints: three for each of the six machines. Each one dresses the bike, the rider, the display and the dials.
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

const SERIF = '"Hiragino Mincho ProN", "Noto Serif", Georgia, serif', SLAB = 'Rockwell, "Roboto Slab", "American Typewriter", Georgia, serif';
const GEO = 'Futura, "Century Gothic", "Avenir Next", Roboto, sans-serif', HELV = '"Helvetica Neue", Roboto, Arial, sans-serif', THIN = '"Avenir Next", "HelveticaNeue-Light", Roboto, Arial, sans-serif', BLOCK = '"DIN Condensed", "Avenir Next Condensed", "Roboto Condensed", Impact, sans-serif';

const css = (h) => `#${h.toString(16).padStart(6, '0')}`;
const rgb = (h) => [h >> 16 & 255, h >> 8 & 255, h & 255];
const blend = (a, b, k) => { const x = rgb(a), y = rgb(b); return x.reduce((s, v, i) => s * 256 + Math.round(v + (y[i] - v) * k), 0); };
const lum = (h) => { const [r, g, b] = rgb(h); return (r * 0.3 + g * 0.59 + b * 0.11) / 255; };
const rgba = (h, a) => `rgba(${rgb(h).join(',')},${a})`;

// ---- one graphic language per machine; the paint gives it its colours ----
const feather = (g, x, y, len, w, a, col) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = col; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(-w, -len * 0.55, 0, -len); g.quadraticCurveTo(w, -len * 0.55, 0, 0); g.fill(); g.restore(); };
const star = (g, x, y, r, col) => { g.fillStyle = col; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i & 1 ? r * 0.40 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); };
const bolt = (g, x, y, s, col) => { g.fillStyle = col; g.beginPath(); [[0.18, -1], [-0.46, 0.12], [-0.06, 0.12], [-0.20, 1], [0.46, -0.22], [0.05, -0.22]].forEach(([a, b]) => g.lineTo(x + a * s, y + b * s)); g.closePath(); g.fill(); };
const STYLE = {
  japao: { rev: 'brush', font: SERIF, weight: 700, tick: 'wedge',
    paint(g, R, p) { radial(g, R, [[0, css(p.hi)], [0.6, css(p.bg)], [1, css(p.lo)]]); brushRing(g, R, 0.43, css(p.accent)); },
    art(g, W, H, p) { g.save(); g.translate(W * 0.83, H * 0.46); brushRing(g, H, 0.40, css(blend(p.bg, p.accent, 0.45))); g.restore(); } },
  brasil: { rev: 'petals', font: GEO, weight: 700, tick: 'petal',
    paint(g, R, p) { radial(g, R, [[0, css(p.hi)], [0.7, css(p.bg)], [1, css(p.lo)]]); for (let i = 0; i < 15; i++) feather(g, 0, R * 0.06, R * (i & 1 ? 0.42 : 0.50), R * 0.07, (i - 7) * 0.40, rgba([p.accent, p.b, p.t][i % 3], 0.42)); },
    art(g, W, H, p) { for (let i = 0; i < 9; i++) feather(g, W * 1.02, H * 0.62, H * 0.62, H * 0.075, -2.1 + i * 0.27, rgba([p.accent, p.b, p.t][i % 3], 0.24)); } },
  italia: { rev: 'watts', font: HELV, weight: 800, italic: true, tick: 'block',
    paint(g, R, p) { weave(g, -R, -R, 2 * R, 2 * R, R / 22, css(p.hi), css(p.lo)); const f = g.createRadialGradient(0, 0, R * 0.3, 0, 0, R); f.addColorStop(0, rgba(p.bg, 0.8)); f.addColorStop(0.6, rgba(p.bg, 0.25)); f.addColorStop(1, rgba(p.lo, 0.9)); g.fillStyle = f; g.fillRect(-R, -R, 2 * R, 2 * R); bolt(g, 0, -R * 0.10, R * 0.40, rgba(p.accent, 0.42)); },
    art(g, W, H, p) { g.globalAlpha = 0.5; weave(g, 0, 0, W, H, 16, css(p.hi), css(p.bg)); g.globalAlpha = 1; } },
  eua: { rev: 'ticks', font: SLAB, weight: 700, tick: 'baton',
    paint(g, R, p) { radial(g, R, [[0, css(p.hi)], [0.75, css(p.bg)], [1, css(p.lo)]]); g.strokeStyle = rgba(p.ink, 0.10); g.lineWidth = R * 0.004; for (let r = 0.06; r < 0.5; r += 0.02) { g.beginPath(); g.arc(0, 0, R * r, 0, 7); g.stroke(); } star(g, 0, -R * 0.02, R * 0.36, rgba(p.accent, 0.34)); },
    art(g, W, H, p) { star(g, W * 0.86, H * 0.40, H * 0.36, rgba(p.accent, 0.13)); } },
  noruega: { rev: 'glow', font: THIN, weight: 500, tick: 'glow',
    paint(g, R, p) { radial(g, R, [[0, css(p.hi)], [0.55, css(p.bg)], [1, css(p.lo)]]); curtain(g, -R, R, R * 0.45, R * 1.0, rgba(p.b, 0.30), rgba(p.accent, 0.32), 2); g.strokeStyle = rgba(p.ink, 0.25); g.lineWidth = R * 0.008; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * R * 0.46, Math.sin(a) * R * 0.46); for (const k of [0.24, 0.34]) for (const s of [-0.6, 0.6]) { g.moveTo(Math.cos(a) * R * k, Math.sin(a) * R * k); g.lineTo(Math.cos(a) * R * k + Math.cos(a + s) * R * 0.09, Math.sin(a) * R * k + Math.sin(a + s) * R * 0.09); } g.stroke(); } },
    art(g, W, H, p) { curtain(g, W * 0.45, W, H * 0.62, H * 0.6, rgba(p.b, 0.18), rgba(p.accent, 0.16), 3); } },
  russia: { rev: 'blocks', font: BLOCK, weight: 700, tick: 'line',
    paint(g, R, p) { g.fillStyle = css(p.bg); g.fillRect(-R, -R, 2 * R, 2 * R); g.save(); g.beginPath(); g.arc(0, 0, R * 0.50, 0, 7); g.clip(); for (let i = 1; i < 12; i += 2) { const a = i * Math.PI / 6; g.fillStyle = rgba(p.accent, 0.34); g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, a, a + Math.PI / 6); g.fill(); } g.restore(); g.strokeStyle = css(p.ink); g.lineWidth = R * 0.012; g.beginPath(); g.arc(0, 0, R * 0.50, 0, 7); g.stroke(); },
    art(g, W, H, p) { for (let i = 1; i < 9; i += 2) { const a = Math.PI + i * Math.PI / 18; g.fillStyle = rgba(p.accent, 0.11); g.beginPath(); g.moveTo(W, H); g.arc(W, H, W, a, a + Math.PI / 18); g.fill(); } } },
};

// Eighteen paints: [body, tank, accent, under, frame, fork] [glove, cuff, sleeve, pads] [display ground, ink, accent] bezel
const PAINT = {
  japao: {
    seria: [[0x15161a, 0x0e0f12, 0xc4102a, 0x08090a, 0x2a2c31, 0xc4102a], [0x17171a, 0x1e1e22, 0x141417, 0x0a0a0b], [0x0d0c0d, 0xf4ece4, 0xe8283c], 0x8c1020],
    colorida: [[0x5a22c4, 0x240a5c, 0xb8f014, 0x160738, 0xb8f014, 0xff5a14], [0x240a5c, 0xb8f014, 0x34128a, 0x160738], [0x12082c, 0xf4f0ff, 0xc2f52a], 0xb8f014],
    feminina: [[0xf7c0d0, 0xfff4f4, 0xd8245e, 0xe890aa, 0xf4e6e6, 0xf08cac], [0xfdeef0, 0xf09ab6, 0xfbe4e8, 0xd8245e], [0xfbeaee, 0x4c1a30, 0xc81e58], 0xf0a0b4],
  },
  brasil: {
    seria: [[0x0c4a26, 0x08361b, 0xf0b90a, 0x04200f, 0x14181a, 0xf0b90a], [0x0a3a1e, 0xf0b90a, 0x0c2a18, 0x061a0e], [0x07170d, 0xf3f4e0, 0xf6c81a], 0x1a5a32],
    colorida: [[0xffc400, 0x0a50c8, 0x10a048, 0x08357e, 0x0a50c8, 0x10a048], [0x0a50c8, 0xffc400, 0x0b3c96, 0x10a048], [0xffe173, 0x10264e, 0x0a50c8], 0x10a048],
    feminina: [[0xe4147c, 0xa80a62, 0x12c8c0, 0x6c063e, 0x12c8c0, 0xffa03c], [0x12b0aa, 0xe4147c, 0xd0106e, 0xffa03c], [0x2c0620, 0xffeef6, 0x26e0d6], 0x12c8c0],
  },
  italia: {
    seria: [[0xcc0a0c, 0xb40608, 0xf4f2ec, 0x141414, 0xb40608, 0xc89a3a], [0x1a1a1c, 0xcc0a0c, 0xb80a0c, 0x0e0e10], [0x0e0f11, 0xf6f6f4, 0xff3326], 0x3a3d42],
    colorida: [[0xff6a08, 0xf25a00, 0x18344c, 0x0c1c2a, 0xe8ecee, 0x18344c], [0x18344c, 0xff6a08, 0xf4f4f0, 0x18344c], [0x0c1a26, 0xfdf4ea, 0xff8424], 0xe8ecee],
    feminina: [[0x5e0c2c, 0x480820, 0xe8a888, 0x2a0412, 0xe0a084, 0xe8a888], [0x5e0c2c, 0xe8a888, 0x3a0a1e, 0xc07c64], [0x24060f, 0xfbe9e0, 0xf0b092], 0xe8a888],
  },
  eua: {
    seria: [[0x0e2450, 0x0a1a3c, 0xd4d8dc, 0x060f24, 0xc4c8cc, 0xe4e8ec], [0x12182a, 0xd4d8dc, 0x101a30, 0x0a0e1a], [0xe9e4d4, 0x101c38, 0x1e4488], 0xf2f4f6],
    colorida: [[0x0a8c88, 0xf6ecd0, 0xe8402a, 0x06504e, 0xe8ecee, 0xf2f4f4], [0xf6ecd0, 0xe8402a, 0x0a6e6c, 0xe8402a], [0xf6ecd0, 0x0c3c3c, 0xd0321e], 0xf2f4f6],
    feminina: [[0xc4a8f0, 0xf4eefc, 0x7a2cc0, 0x9a78d0, 0xf0ecf6, 0xb890f0], [0xf4eefc, 0xb890f0, 0xdccaf6, 0x7a2cc0], [0xf0e8fb, 0x32155a, 0x7a2cc0], 0xf0ecfa],
  },
  noruega: {
    seria: [[0x8adcf2, 0x5a6a74, 0x0a6c94, 0x26323a, 0xb4c0c8, 0x8adcf2], [0x2a363e, 0x8adcf2, 0x3e4c56, 0x1a2228], [0x0a1a22, 0xeafaff, 0x7ae2fc], 0xa8dcea],
    colorida: [[0x2cf09a, 0x141a48, 0xf02cb0, 0x0c1030, 0x2cf09a, 0xf02cb0], [0x141a48, 0x2cf09a, 0x1c2464, 0xf02cb0], [0x080c26, 0xecfff6, 0x3cf8a4], 0x2cf09a],
    feminina: [[0xffb48e, 0xffe6d2, 0x1a9e98, 0xe08a68, 0xfff0e4, 0x1a9e98], [0xffe6d2, 0x1a9e98, 0xffcfb4, 0xe08a68], [0xffeee2, 0x4a2418, 0x0e7e7a], 0xffc4a4],
  },
  russia: {
    seria: [[0xf2f4f6, 0xb0b6bc, 0x3a4046, 0x565c62, 0x8a9096, 0x3a4046], [0x4a5056, 0xe4e8ea, 0xc4cace, 0x2a2e32], [0xe6eaec, 0x1a1e22, 0xb41e14], 0xc4cace],
    colorida: [[0x1c50e0, 0xf6f8fc, 0xe01c1c, 0x0e2c84, 0xf6f8fc, 0xe01c1c], [0xf6f8fc, 0x1c50e0, 0x163eb0, 0xe01c1c], [0xf4f7fd, 0x0e2466, 0xd41818], 0x1c50e0],
    feminina: [[0xe0b860, 0xfbf4e2, 0xa80e4c, 0xa88238, 0xe8c878, 0xa80e4c], [0xfbf4e2, 0xe0b860, 0xa80e4c, 0xa88238], [0xfbf3df, 0x40240a, 0xa80e4c], 0xe8c878],
  },
};
const cache = new Map();
function make(id, skin) {
  const s = STYLE[id], [[body, tank, accent, under, frame, fork], [hand, cuff, sleeve, pads], [bg, ink, act], bezel] = PAINT[id][skin], pale = lum(bg) > 0.5;
  const p = { bg, ink, accent: act, b: body, t: tank, hi: blend(bg, pale ? 0xffffff : ink, pale ? 0.5 : 0.10), lo: pale ? blend(bg, 0x000000, 0.14) : blend(bg, 0x000000, 0.55) }, housing = blend(blend(tank, body, 0.3), 0x0a0a0c, 0.86);
  return {
    id, skin, pale, colors: [body, tank, accent],
    lcd: { bg: css(bg), ink: css(ink), dim: css(blend(ink, bg, 0.34)), line: css(blend(ink, bg, 0.80)), accent: css(act), on: lum(act) > 0.52 ? '#0c0c0e' : '#ffffff', rev: s.rev },
    art: (g, W, H) => s.art(g, W, H, p),
    dial: { font: s.font, weight: s.weight, italic: s.italic, ink: css(ink), big: css(ink), red: pale ? '#b81c12' : '#ff4030', warn: css(act), tick: s.tick, logo: css(ink), ring: css(act), paint: (g, R) => s.paint(g, R, p) },
    needle: pale ? 0xb81408 : blend(act, 0xffffff, 0.15), cap: pale ? 0x1a1a1c : blend(bg, 0x000000, 0.3), bezel: [bezel, id === 'eua' ? 0.06 : 0.2], light: rgb(blend(act, 0xffffff, 0.65)).map((v) => v / 255), glow: blend(act, 0xffffff, 0.45),
    bike: { accent, glove: accent, fork, body, tank, housing, hand, cuff, sleeve, under, pads, frame }, tint: 0x0b0d10, decal: lum(tank) > 0.45 ? 0x1a1c20 : 0xf4f1e8,
  };
}
/** Theme of a machine in one paint. Unknown ids fall back, so an old save never breaks the panel. */
export function themeFor(id, skin) {
  if (!PAINT[id]) id = 'japao'; if (!PAINT[id][skin]) skin = 'seria'; const k = `${id}.${skin}`;
  if (!cache.has(k)) cache.set(k, make(id, skin)); return cache.get(k);
}
export const themeOf = (state) => themeFor(state.options?.tema, state.options?.pintura);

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
