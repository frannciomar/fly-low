// Every texture is generated here: data textures (asphalt, ground, waves) and canvas atlases (foliage, signs).
import * as THREE from 'three';
import { GAME_NAME } from '../config.js';
import { rng, clamp, TAU } from './util.js';

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

function dataTex(data, n, srgb = false) {
  const t = new THREE.DataTexture(data, n, data.length / 4 / n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// tileable value-noise lattice, returns a sampler over [0,1)^2
function lattice(n, r) {
  const v = new Float32Array(n * n); for (let i = 0; i < v.length; i++) v[i] = r();
  return (x, y) => {
    x *= n; y *= n;
    const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % n) + n) % n, x1 = (x0 + 1) % n, y0 = (((yi % n) + n) % n) * n, y1 = ((y0 / n + 1) % n) * n;
    const a = v[y0 + x0], b = v[y0 + x1], c = v[y1 + x0], d = v[y1 + x1];
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  };
}
// distance to nearest / second nearest feature point, tileable
function worley(n, r) {
  const px = new Float32Array(n * n), py = new Float32Array(n * n);
  for (let i = 0; i < px.length; i++) { px[i] = r(); py[i] = r(); }
  return (x, y, out) => {
    x *= n; y *= n; const xi = Math.floor(x), yi = Math.floor(y); let a = 9, b = 9;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const cx = (((xi + i) % n) + n) % n, k = ((((yi + j) % n) + n) % n) * n + cx;
      const dx = xi + i + px[k] - x, dy = yi + j + py[k] - y, d = dx * dx + dy * dy;
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    out[0] = Math.sqrt(a); out[1] = Math.sqrt(b);
  };
}

// R aggregate albedo, G height, B large stains, A cracks
export function asphaltTexture(n = 512) {
  const r = rng(5), d = new Uint8Array(n * n * 4);
  const stones = worley(88, r), crack = worley(5, r), l1 = lattice(8, r), l2 = lattice(23, r), l3 = lattice(3, r), o = [0, 0];
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i += 4) {
    const u = x / n, v = y / n;
    stones(u, v, o);
    const st = clamp(1 - o[0] * 1.5), id = Math.sin(o[0] * 900 + Math.floor(u * 88) * 12.9 + Math.floor(v * 88) * 78.2) * 0.5 + 0.5;
    const g = r();
    const big = l3(u, v) * 0.45 + l1(u, v) * 0.35 + l2(u, v) * 0.2;
    crack(u + (l2(u, v) - 0.5) * 0.09, v + (l1(u, v) - 0.5) * 0.12, o);
    d[i] = 255 * clamp(0.26 + st * 0.34 * (0.4 + id) + (g - 0.5) * 0.24);
    d[i + 1] = 255 * clamp(st * 0.85 + g * 0.15);
    d[i + 2] = 255 * clamp((big - 0.5) * 1.8 + 0.5);
    d[i + 3] = 255 * clamp(1 - (o[1] - o[0]) * 26);
  }
  return dataTex(d, n);
}

// R grass/soil, G rock strata and cracks, B wind ripples, A soft clumps (forest canopy, clouds)
export function groundTexture(n = 512) {
  const r = rng(11), d = new Uint8Array(n * n * 4);
  const a = [4, 9, 19, 41, 90].map((k) => lattice(k, r)), w1 = worley(9, r), w2 = worley(24, r), w3 = worley(7, r), o = [0, 0];
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i += 4) {
    const u = x / n, v = y / n, g = r();
    const n0 = a[0](u, v), n1 = a[1](u, v), n2 = a[2](u, v), n3 = a[3](u, v), n4 = a[4](u, v);
    w2(u, v, o); const tuft = clamp(1 - o[0]);
    d[i] = 255 * clamp(0.1 + n1 * 0.18 + n2 * 0.16 + n3 * 0.2 + n4 * 0.22 + tuft * 0.22 + (g - 0.5) * 0.25);
    const uu = u + (n1 - 0.5) * 0.1, vv = v + (n0 - 0.5) * 0.14;
    w1(uu, vv, o); const cr = clamp((o[1] - o[0]) * 5), face = clamp(o[0]);
    const strata = Math.sin((vv * 14 + n1 * 0.8) * TAU) * 0.5 + 0.5;
    d[i + 1] = 255 * clamp(0.12 + cr * 0.34 + face * 0.2 + strata * 0.14 + n3 * 0.18 + n4 * 0.14 + (g - 0.5) * 0.12);
    d[i + 2] = 255 * clamp(0.5 + 0.36 * Math.sin((v * 34 + n0 * 3.2 + n1 * 1.4) * TAU) * (0.5 + n1) + (g - 0.5) * 0.16);
    w3(u, v, o); const c1 = clamp(1 - o[0]);
    w2(u + 0.3, v + 0.7, o);
    d[i + 3] = 255 * clamp(c1 * 0.5 + clamp(1 - o[0]) * 0.28 + n2 * 0.16 + n3 * 0.12);
  }
  return dataTex(d, n);
}

// tileable sum of directional waves: xy = slope, z = height
export function waveTexture(n = 256) {
  const r = rng(21), W = [];
  for (let k = 0; k < 34; k++) {
    const len = 1 + Math.floor(Math.pow(r(), 1.5) * 15), th = (r() - 0.5) * 2.5 + 0.7;
    const kx = Math.round(Math.cos(th) * len), ky = Math.round(Math.sin(th) * len), m = Math.hypot(kx, ky);
    if (m) W.push([kx * TAU, ky * TAU, 0.55 / Math.pow(m, 1.25), r() * TAU]);
  }
  const d = new Uint8Array(n * n * 4);
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i += 4) {
    let h = 0, sx = 0, sy = 0; const u = x / n, v = y / n;
    for (const [kx, ky, a, p] of W) { const t = kx * u + ky * v + p, c = Math.cos(t) * a; h += Math.sin(t) * a; sx += kx * c; sy += ky * c; }
    d[i] = 255 * clamp(0.5 + sx * 0.02); d[i + 1] = 255 * clamp(0.5 + sy * 0.02); d[i + 2] = 255 * clamp(0.5 + h * 0.22); d[i + 3] = 255;
  }
  return dataTex(d, n);
}

// ---- foliage atlas, 4 x 4 cells -------------------------------------------------------------
export const LEAF = { broad: 0, dense: 1, conifer: 2, palm: 3, blossom: 4, grass: 5, dry: 6, fern: 7, iBroad: 8, iConifer: 9, iPalm: 10, bark: 11, iSnow: 12, flower: 13, snow: 14, iBlossom: 15 };
export function leafUV(cell, u, v) {
  const e = 0.006, x = cell % 4, y = Math.floor(cell / 4);
  return [(x + e + u * (1 - 2 * e)) / 4, 1 - (y + 1 - e - v * (1 - 2 * e)) / 4];
}
export function foliageAtlas() {
  const S = 256, c = canvas(S * 4, S * 4), g = c.getContext('2d', { willReadFrequently: true }), r = rng(31);
  const cell = (k, fn) => { g.save(); g.beginPath(); g.rect((k % 4) * S, Math.floor(k / 4) * S, S, S); g.clip(); g.translate((k % 4) * S, Math.floor(k / 4) * S); fn(); g.restore(); };
  const leaf = (x, y, l, w, a, col) => {
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = col;
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(w, -l * 0.45, 0, -l); g.quadraticCurveTo(-w, -l * 0.45, 0, 0); g.fill();
    g.strokeStyle = 'rgba(255,255,210,.16)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -l * 0.9); g.stroke();
    g.restore();
  };
  const green = (l, warm = 0) => `hsl(${78 + r() * 26 - warm},${34 + r() * 22}%,${l}%)`;
  const cluster = (n, rad, l, w, tone) => {
    for (let i = 0; i < n; i++) {
      const k = i / n, a = r() * TAU, q = Math.sqrt(r()) * rad * (1.02 - 0.12 * k), x = 128 + Math.cos(a) * q, y = 128 + Math.sin(a) * q * 0.94;
      leaf(x, y, l * (0.7 + r() * 0.6), w * (0.7 + r() * 0.6), r() * TAU, tone(k, y / 256));
    }
  };
  cell(LEAF.broad, () => cluster(330, 104, 30, 11, (k, y) => green(20 + k * 34 - y * 10)));
  cell(LEAF.dense, () => cluster(620, 114, 20, 8, (k, y) => green(17 + k * 34 - y * 9)));
  cell(LEAF.blossom, () => {
    g.strokeStyle = '#4b3530'; g.lineWidth = 3; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(128, 140); g.lineTo(128 + (r() - 0.5) * 190, 128 + (r() - 0.5) * 190); g.stroke(); }
    for (let i = 0; i < 900; i++) { const a = r() * TAU, q = Math.sqrt(r()) * 112, k = i / 900; g.fillStyle = `hsl(${338 + r() * 14},${55 + r() * 25}%,${66 + k * 24}%)`; g.beginPath(); g.arc(128 + Math.cos(a) * q, 128 + Math.sin(a) * q, 3.4 + r() * 3.6, 0, TAU); g.fill(); }
  });
  const needles = (snow) => {
    // a drooping branch seen from above, root at the bottom centre
    g.strokeStyle = '#3a2c1f'; g.lineWidth = 5; g.beginPath(); g.moveTo(128, 254); g.lineTo(128, 14); g.stroke();
    for (let i = 0; i < 46; i++) {
      const t = i / 46, y = 250 - t * 232, L = (1 - t) * 104 * (0.75 + r() * 0.4) + 12;
      for (const s of [-1, 1]) {
        const ex = 128 + s * L, ey = y - L * 0.42; g.strokeStyle = '#2f3a22'; g.lineWidth = 2; g.beginPath(); g.moveTo(128, y); g.lineTo(ex, ey); g.stroke();
        for (let j = 0; j < 15; j++) {
          const q = j / 15, x = 128 + s * L * q, yy = y - L * 0.42 * q;
          g.strokeStyle = snow && r() < 0.45 ? `rgba(${228 + r() * 20},${236 + r() * 15},250,.95)` : `hsl(${108 + r() * 30},${24 + r() * 16}%,${15 + r() * 19}%)`;
          g.lineWidth = snow ? 3.4 : 2.2; g.beginPath(); g.moveTo(x, yy); g.lineTo(x + s * (4 + r() * 8), yy - 8 - r() * 8); g.stroke(); g.beginPath(); g.moveTo(x, yy); g.lineTo(x + s * 9, yy + 4 + r() * 4); g.stroke();
        }
      }
    }
  };
  cell(LEAF.conifer, () => needles(false));
  cell(LEAF.snow, () => needles(true));
  const frond = (cx, cy, len, ang, w, lw) => {
    // curved rib with hanging leaflets
    const N = Math.round(len / 3.4); let x = cx, y = cy, a = ang;
    for (let i = 0; i < N; i++) {
      const t = i / N, L = w * Math.sin(Math.min(1, t * 1.25 + 0.12) * Math.PI) + 3;
      for (const s of [-1, 1]) { g.strokeStyle = `hsl(${74 + r() * 22},${36 + r() * 16}%,${20 + r() * 24}%)`; g.lineWidth = lw; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a + s * 0.95) * L, y + Math.sin(a + s * 0.95) * L); g.stroke(); }
      x += Math.cos(a) * 3.4; y += Math.sin(a) * 3.4;
    }
    g.strokeStyle = '#8b8a4a'; g.lineWidth = lw; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke();
  };
  cell(LEAF.palm, () => frond(128, 253, 246, -Math.PI / 2, 92, 3.4));
  cell(LEAF.fern, () => { for (let i = 0; i < 17; i++) { const a = -Math.PI / 2 + (i / 16 - 0.5) * 2.5; frond(128, 250, 118 + r() * 110 * Math.cos((a + Math.PI / 2) * 0.8), a, 22, 2.6); } });
  const blades = (n, hue, sat, l0, l1, seed) => {
    for (let i = 0; i < n; i++) {
      const x = 22 + r() * 212, h = (120 + r() * 125) * (1 - Math.abs(x - 128) / 230), b = (r() - 0.5) * 95, k = i / n, w = 2.6 + r() * 3;
      const gr = g.createLinearGradient(0, 256, 0, 256 - h); gr.addColorStop(0, `hsl(${hue},${sat}%,${l0 * 0.6}%)`); gr.addColorStop(1, `hsl(${hue + r() * 18},${sat}%,${l0 + (l1 - l0) * k}%)`);
      g.fillStyle = gr; g.beginPath(); g.moveTo(x - w, 257); g.quadraticCurveTo(x, 256 - h * 0.6, x + b, 256 - h); g.quadraticCurveTo(x + w * 1.5, 256 - h * 0.5, x + w, 257); g.fill();
      if (seed && r() < 0.4) { g.fillStyle = `hsl(${hue - 6},${sat}%,${l1 + 6}%)`; g.beginPath(); g.ellipse(x + b, 256 - h, 3, 10, b * 0.01, 0, TAU); g.fill(); }
    }
  };
  cell(LEAF.grass, () => blades(125, 74, 42, 22, 48));
  cell(LEAF.dry, () => blades(110, 41, 44, 34, 66, true));
  cell(LEAF.flower, () => { blades(80, 82, 38, 20, 42); for (let i = 0; i < 46; i++) { g.fillStyle = `hsl(${[48, 285, 0, 212, 54][(r() * 5) | 0]},${70 + r() * 20}%,${64 + r() * 22}%)`; g.beginPath(); g.arc(30 + r() * 196, 62 + r() * 130, 4 + r() * 4, 0, TAU); g.fill(); } });
  cell(LEAF.bark, () => { g.fillStyle = '#6d5a48'; g.fillRect(0, 0, S, S); for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '28,20,14' : '176,156,132'},${0.12 + r() * 0.3})`; g.fillRect(r() * S, r() * S, 2 + r() * 5, 14 + r() * 60); } });
  // whole-tree impostors reuse the cluster cells so both LODs share their colours
  const stamp = (src, x, y, s, a) => { g.save(); g.translate(x, y); g.rotate(a); g.drawImage(c, (src % 4) * S, Math.floor(src / 4) * S, S, S, -s / 2, -s / 2, s, s); g.restore(); };
  const crown = (k, src) => cell(k, () => {
    g.fillStyle = '#54453a'; g.beginPath(); g.moveTo(118, 256); g.lineTo(138, 256); g.lineTo(132, 130); g.lineTo(124, 130); g.fill();
    for (let i = 0; i < 44; i++) { const a = r() * TAU, q = Math.sqrt(r()), y = 98 + Math.sin(a) * q * 66; g.globalAlpha = 1; g.filter = `brightness(${(1.16 - (y - 30) / 330).toFixed(2)})`; stamp(src, 128 + Math.cos(a) * q * 84, y, 74 + r() * 26, r() * TAU); }
    g.filter = 'none';
  });
  crown(LEAF.iBroad, LEAF.dense); crown(LEAF.iBlossom, LEAF.blossom);
  const spruce = (k, snow) => cell(k, () => {
    g.fillStyle = '#3d3026'; g.fillRect(123, 60, 10, 196);
    for (let t = 0; t < 1; t += 0.021) { const y = 12 + t * 222, w = 7 + t * 88; for (let j = 0; j < 14; j++) { const x = 128 + (r() * 2 - 1) * w, d = Math.abs(x - 128) * 0.3; g.strokeStyle = snow && r() < 0.45 ? `rgb(${222 + r() * 25},${232 + r() * 18},248)` : `hsl(${108 + r() * 30},${24 + r() * 14}%,${11 + r() * 18}%)`; g.lineWidth = 3.4; g.beginPath(); g.moveTo(x, y + d); g.lineTo(x + Math.sign(x - 128) * (6 + r() * 9), y + d + 9 + r() * 8); g.stroke(); } }
  });
  spruce(LEAF.iConifer, false); spruce(LEAF.iSnow, true);
  cell(LEAF.iPalm, () => { g.strokeStyle = '#7d6a55'; g.lineWidth = 7; g.beginPath(); g.moveTo(126, 256); g.quadraticCurveTo(122, 160, 128, 74); g.stroke(); for (let i = 0; i < 13; i++) { const a = -Math.PI / 2 + (i / 12 - 0.5) * 4.6; frond(128, 74, 84, a, 17, 2.4); } });

  // fill transparent texels with the cell's mean colour: no dark fringes in the mip chain
  const img = g.getImageData(0, 0, S * 4, S * 4).data, out = new Uint8Array(img.length);
  for (let k = 0; k < 16; k++) {
    const ox = (k % 4) * S, oy = Math.floor(k / 4) * S; let R = 0, G = 0, B = 0, n = 1;
    for (let y = 0; y < S; y += 2) for (let x = 0; x < S; x += 2) { const i = ((oy + y) * S * 4 + ox + x) * 4; if (img[i + 3] > 128) { R += img[i]; G += img[i + 1]; B += img[i + 2]; n++; } }
    R /= n; G /= n; B /= n;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = ((oy + y) * S * 4 + ox + x) * 4, j = ((S * 4 - 1 - oy - y) * S * 4 + ox + x) * 4, a = img[i + 3];
      if (a > 40) { out[j] = img[i]; out[j + 1] = img[i + 1]; out[j + 2] = img[i + 2]; } else { out[j] = R; out[j + 1] = G; out[j + 2] = B; }
      out[j + 3] = a;
    }
  }
  const t = dataTex(out, S * 4, true); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4;
  return t;
}

// ---- signs and billboards atlas ---------------------------------------------------------------
// rect = [u, v, w, h] in uv space (v up)
export const SIGN = {};
export function signAtlas() {
  const W = 1024, H = 2048, c = canvas(W, H), g = c.getContext('2d');
  const F = '"Helvetica Neue", Arial, sans-serif';
  const cell = (name, x, y, w, h, fn) => {
    SIGN[name] = [(x + 1.5) / W, 1 - (y + h - 1.5) / H, (w - 3) / W, (h - 3) / H];
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); fn(w, h); g.restore();
  };
  const text = (s, x, y, px, col, o = {}) => {
    g.font = `${o.i ? 'italic ' : ''}${o.w || 800} ${px}px ${F}`; g.textAlign = o.a || 'center'; g.textBaseline = 'middle'; g.fillStyle = col;
    if (o.sp !== undefined && 'letterSpacing' in g) g.letterSpacing = o.sp + 'px';
    if (o.glow) { g.shadowColor = o.glow; g.shadowBlur = o.blur || 18; }
    g.fillText(s, x, y, o.max); g.shadowBlur = 0; if ('letterSpacing' in g) g.letterSpacing = '0px';
  };
  const grad = (w, h, a, b, v = true) => { const q = g.createLinearGradient(0, 0, v ? 0 : w, v ? h : 0); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.fillRect(0, 0, w, h); };
  const r = rng(8);
  // 8 billboards, 512 x 256
  const bb = [
    ['bbHero', (w, h) => {
      grad(w, h, '#0b1020', '#e2622a'); g.fillStyle = '#ffd27a'; g.beginPath(); g.arc(w * 0.72, h * 0.74, 48, 0, TAU); g.fill();
      g.fillStyle = '#0a0b10'; g.beginPath(); g.moveTo(0, h); g.lineTo(0, 190); g.lineTo(90, 150); g.lineTo(170, 196); g.lineTo(300, 160); g.lineTo(w, 214); g.lineTo(w, h); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.moveTo(w * 0.46, h); g.lineTo(w * 0.6, 200); g.stroke();
      text(GAME_NAME, w / 2, 92, 104, '#fff', { i: 1, w: 900, sp: 2, max: w - 40 }); text('AROUND THE WORLD IN TWO DAYS', w / 2, 158, 20, '#ffd9ae', { w: 600, sp: 3 });
    }],
    ['bbWhite', (w, h) => { g.fillStyle = '#f3f1ec'; g.fillRect(0, 0, w, h); g.fillStyle = '#d8231f'; g.fillRect(0, h - 44, w, 44); text(GAME_NAME, w / 2, 98, 112, '#121212', { i: 1, w: 900, max: w - 40 }); text('THE ROAD NEVER ENDS', w / 2, h - 21, 22, '#fff', { w: 700, sp: 5 }); }],
    ['bbNight', (w, h) => { g.fillStyle = '#05060c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 9; i++) { g.strokeStyle = `rgba(${i % 2 ? '255,60,120' : '50,200,255'},.6)`; g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2, 150); g.lineTo((i / 8) * w * 1.6 - w * 0.3, h); g.stroke(); } text(GAME_NAME, w / 2, 96, 108, '#ffffff', { i: 1, w: 900, glow: '#ff2f7d', blur: 30, max: w - 50 }); }],
    ['bbCoffee', (w, h) => { grad(w, h, '#3b2015', '#1c0e09'); g.fillStyle = '#f0e2cc'; g.beginPath(); g.arc(120, 128, 66, 0, TAU); g.fill(); g.fillStyle = '#5a2f1c'; g.beginPath(); g.arc(120, 128, 52, 0, TAU); g.fill(); g.fillStyle = '#c98f5a'; g.beginPath(); g.ellipse(120, 128, 24, 40, 0.5, 0, TAU); g.fill(); text('MADRUGA', 345, 98, 60, '#f6e7cf', { w: 800, max: 300 }); text('coffee before sunrise', 345, 156, 25, '#d8b48c', { w: 400, i: 1 }); }],
    ['bbTyre', (w, h) => { g.fillStyle = '#f2c811'; g.fillRect(0, 0, w, h); g.strokeStyle = '#141414'; g.lineWidth = 40; g.beginPath(); g.arc(w - 60, h - 20, 118, 0, TAU); g.stroke(); text('GRIPZEN', 190, 98, 68, '#141414', { i: 1, w: 900, max: 320 }); text('hold on to the horizon', 190, 156, 24, '#141414', { w: 500 }); }],
    ['bbAir', (w, h) => { grad(w, h, '#0f5e9c', '#8fd3ee'); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(330, 170); g.lineTo(480, 88); g.lineTo(440, 176); g.lineTo(405, 164); g.fill(); text('LUMEN AIR', 175, 100, 54, '#fff', { w: 300, sp: 2, max: 320 }); text('or just take the road', 175, 150, 24, '#e7f6ff', { w: 400, i: 1 }); }],
    ['bbHotel', (w, h) => { grad(w, h, '#142b26', '#0b1512'); g.strokeStyle = '#d9b36a'; g.lineWidth = 3; g.strokeRect(18, 18, w - 36, h - 36); text('HOTEL AURORA', w / 2, 104, 52, '#e8c987', { w: 300, sp: 5, max: w - 80 }); text('NEXT EXIT  ·  ROOMS WITH A VIEW', w / 2, 164, 19, '#cfe0d6', { w: 500, sp: 2 }); }],
    ['bbSound', (w, h) => { g.fillStyle = '#101014'; g.fillRect(0, 0, w, h); for (let i = 0; i < 44; i++) { const q = 16 + Math.abs(Math.sin(i * 0.7) * Math.cos(i * 0.23)) * 110; g.fillStyle = `hsl(${180 + i * 3},85%,58%)`; g.fillRect(24 + i * 10.6, 208 - q, 6, q); } text('VOLTA RADIO 98.7', w / 2, 50, 38, '#fff', { w: 800, max: w - 60 }); }],
  ];
  bb.forEach(([n, fn], i) => cell(n, (i % 2) * 512, (i >> 1) * 256, 512, 256, fn));
  // direction signs, 512 x 160 from y = 1024
  const dir = (n, x, y, bg, fg, a, b) => cell(n, x, y, 512, 160, (w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.lineWidth = 5; g.strokeRect(9, 9, w - 18, h - 18); text(a, w / 2, 58, 58, fg, { w: 700, max: w - 50 }); text(b, w / 2, 114, 32, fg, { w: 500, max: w - 50 }); });
  dir('dirGreen', 0, 1024, '#0c5a36', '#f4f7f4', GAME_NAME, '2000 km  ↑');
  dir('dirBlue', 512, 1024, '#114a94', '#f4f7fb', GAME_NAME, 'WORLD TOUR  ↑');
  dir('dirWhite', 0, 1184, '#f3f3ee', '#1b1b1b', 'MIRADOR', 'SCENIC VIEW  →');
  dir('dirBrown', 512, 1184, '#5b3716', '#f7efe3', 'HORIZON', 'KEEP GOING  ↑');
  // small signs, 128 px from y = 1344
  const small = (n, i, fn) => cell(n, i * 128, 1344, 128, 128, fn);
  const tri = (inner) => () => { g.fillStyle = '#c8201c'; g.beginPath(); g.moveTo(64, 6); g.lineTo(124, 114); g.lineTo(4, 114); g.fill(); g.fillStyle = '#f6f6f2'; g.beginPath(); g.moveTo(64, 28); g.lineTo(105, 102); g.lineTo(23, 102); g.fill(); inner(); };
  small('curve', 0, tri(() => { g.strokeStyle = '#111'; g.lineWidth = 7; g.beginPath(); g.moveTo(56, 98); g.bezierCurveTo(56, 74, 78, 78, 70, 54); g.stroke(); }));
  small('limit', 1, () => { g.fillStyle = '#c8201c'; g.beginPath(); g.arc(64, 64, 60, 0, TAU); g.fill(); g.fillStyle = '#f6f6f2'; g.beginPath(); g.arc(64, 64, 46, 0, TAU); g.fill(); text('80', 64, 67, 52, '#111'); });
  small('diamond', 2, () => { g.fillStyle = '#151515'; g.beginPath(); g.moveTo(64, 2); g.lineTo(126, 64); g.lineTo(64, 126); g.lineTo(2, 64); g.fill(); g.fillStyle = '#f0b90f'; g.beginPath(); g.moveTo(64, 9); g.lineTo(119, 64); g.lineTo(64, 119); g.lineTo(9, 64); g.fill(); g.strokeStyle = '#111'; g.lineWidth = 9; g.beginPath(); g.moveTo(54, 92); g.bezierCurveTo(54, 64, 78, 66, 72, 36); g.stroke(); });
  small('chevron', 3, (w, h) => { g.fillStyle = '#15161a'; g.fillRect(0, 0, w, h); g.fillStyle = '#f5f5f0'; for (const x of [10, 66]) { g.beginPath(); g.moveTo(x, 12); g.lineTo(x + 24, 12); g.lineTo(x + 50, 64); g.lineTo(x + 24, 116); g.lineTo(x, 116); g.lineTo(x + 26, 64); g.fill(); } });
  small('km', 4, (w, h) => { g.fillStyle = '#0c5a36'; g.fillRect(0, 0, w, h); text('KM', 64, 36, 34, '#fff'); text(GAME_NAME, 64, 88, 27, '#fff', { max: 112 }); });
  small('grey', 5, (w, h) => { grad(w, h, '#74787b', '#595d60'); });
  small('white', 6, (w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); });
  small('dark', 7, (w, h) => { g.fillStyle = '#20242a'; g.fillRect(0, 0, w, h); });
  // vertical neon, 128 x 512 from y = 1472
  const neon = [['FLY LOW', '#ff2d6f'], ['ラーメン', '#ff8a1f'], ['ホテル', '#2ad1ff'], ['カラオケ', '#ff3df0'], ['居酒屋', '#ffdc3a'], ['OPEN 24', '#38ff9c'], ['夜の道', '#8a6bff'], ['喫茶', '#ff5a36']];
  neon.forEach(([s, col], i) => cell('neon' + i, i * 128, 1472, 128, 512, (w, h) => {
    g.fillStyle = i % 3 === 1 ? '#f4efe4' : '#0c0d13'; g.fillRect(0, 0, w, h); g.strokeStyle = col; g.lineWidth = 7; g.strokeRect(9, 9, w - 18, h - 18);
    const ch = i === 0 ? GAME_NAME.replace(' ', '') : s.replace(' ', ''), L = [...ch], st = (h - 60) / L.length;
    L.forEach((q, k) => text(q, w / 2, 30 + st * (k + 0.5), Math.min(76, st * 0.92), i % 3 === 1 ? '#c51c1c' : col, { w: 900, glow: i % 3 === 1 ? 0 : col, blur: 14 }));
  }));
  // shop fronts strip 1024 x 64 from y = 1984
  cell('shops', 0, 1984, 1024, 64, (w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = `hsl(${r() * 360},45%,28%)`; g.fillRect(i * 128, 0, 128, h); text(['CAFÉ', 'LIVROS', 'BAKERY', GAME_NAME, 'MOTO', 'FLOWERS', 'PHARMA', 'DELI'][i], i * 128 + 64, 34, 28, '#fdf6e6', { w: 700, max: 112 }); } });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
