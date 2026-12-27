// Every texture is generated here: data textures (asphalt, ground, waves) and canvas atlases (foliage, signs).
import * as THREE from 'three';
import { GAME_NAME } from '../config.js';
import { rng, clamp, lerp, TAU } from './util.js';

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

// slopes of a tileable height field, encoded around 0.5
function slopes(h, n, k, out, ch) {
  for (let y = 0, i = 0; y < n; y++) {
    const yu = ((y + n - 1) % n) * n, yd = ((y + 1) % n) * n, yy = y * n;
    for (let x = 0; x < n; x++, i += 4) {
      const xl = (x + n - 1) % n, xr = (x + 1) % n;
      out[i + ch] = 255 * clamp(0.5 + (h[yy + xr] - h[yy + xl]) * k * n / 512); out[i + ch + 1] = 255 * clamp(0.5 + (h[yd + x] - h[yu + x]) * k * n / 512);
    }
  }
}

// [albedo: R aggregate, G height, B large stains, A cracks]  [normal: RG slopes]
export function asphaltTextures(n = 512) {
  const r = rng(5), d = new Uint8Array(n * n * 4), N = new Uint8Array(n * n * 4).fill(255), h = new Float32Array(n * n);
  const stones = worley(96, r), crack = worley(5, r), l1 = lattice(8, r), l2 = lattice(23, r), l3 = lattice(3, r), l4 = lattice(170, r), o = [0, 0];
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i += 4) {
    const u = x / n, v = y / n;
    stones(u, v, o);
    const st = clamp(1 - o[0] * 1.45), id = Math.sin(Math.floor(o[1] * 40) * 12.9 + Math.floor(u * 96) * 7.1 + Math.floor(v * 96) * 78.2) * 0.5 + 0.5;
    const g = r(), f = l4(u, v);
    const big = l3(u, v) * 0.45 + l1(u, v) * 0.35 + l2(u, v) * 0.2;
    crack(u + (l2(u, v) - 0.5) * 0.09, v + (l1(u, v) - 0.5) * 0.12, o);
    h[i / 4] = Math.sqrt(st) * 0.6 + f * 0.4;
    d[i] = 255 * clamp(0.27 + st * 0.30 * (0.35 + id) + (f - 0.5) * 0.16 + (g - 0.5) * 0.13);
    d[i + 1] = 255 * clamp(h[i / 4]);
    d[i + 2] = 255 * clamp((big - 0.5) * 1.8 + 0.5);
    d[i + 3] = 255 * clamp(1 - (o[1] - o[0]) * 60);
  }
  slopes(h, n, 0.55, N, 0);
  return [dataTex(d, n), dataTex(N, n)];
}

// chiselled fracture planes: every cell is a tilted facet, so edges are sharp and never look like tiles
function facets(nx, ny, r) {
  const n = nx * ny, px = new Float32Array(n), py = new Float32Array(n), a = new Float32Array(n), b = new Float32Array(n), c = new Float32Array(n);
  for (let i = 0; i < n; i++) { px[i] = r(); py[i] = r(); a[i] = (r() - 0.5) * 1.5; b[i] = (r() - 0.62) * 1.6; c[i] = r(); }
  return (x, y, out) => {
    x = (((x % 1) + 1) % 1) * nx; y = (((y % 1) + 1) % 1) * ny; const xi = Math.floor(x), yi = Math.floor(y); let m = 9, m2 = 9, k0 = 0, dx0 = 0, dy0 = 0;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const k = ((yi + j + ny) % ny) * nx + (xi + i + nx) % nx, dx = x - (xi + i + px[k]), dy = y - (yi + j + py[k]), d = Math.max(Math.abs(dx) * 0.8 + Math.abs(dy) * 0.35, Math.abs(dy)) + (Math.abs(dx) + Math.abs(dy)) * 0.18;
      if (d < m) { m2 = m; m = d; k0 = k; dx0 = dx; dy0 = dy; } else if (d < m2) m2 = d;
    }
    out[0] = c[k0] * 0.7 + dx0 * a[k0] * 0.55 + dy0 * b[k0] * 0.55; out[1] = m2 - m; out[2] = c[k0];
  };
}

// colour: R grass/soil, G rock albedo with cavities, B wind ripples, A soft clumps (canopy, clouds)
// normal: RG rock slopes, BA ground slopes
export function groundTextures(n = 512) {
  const r = rng(11), d = new Uint8Array(n * n * 4), N = new Uint8Array(n * n * 4), hr = new Float32Array(n * n), hg = new Float32Array(n * n);
  const a = [3, 7, 17, 41, 97, 190].map((k) => lattice(k, r)), w2 = worley(24, r), w3 = worley(7, r), o = [0, 0];
  const f1 = facets(4, 6, r), f2 = facets(11, 17, r), f3 = facets(29, 41, r), q = [0, 0, 0];
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i += 4) {
    const u = x / n, v = y / n, g = r(), j = i / 4;
    const n0 = a[0](u, v), n1 = a[1](u, v), n2 = a[2](u, v), n3 = a[3](u, v), n4 = a[4](u, v), n5 = a[5](u, v);
    w2(u, v, o); const tuft = clamp(1 - o[0]);
    const gr = n1 * 0.16 + n2 * 0.2 + n3 * 0.24 + n4 * 0.24 + n5 * 0.16;
    hg[j] = gr + tuft * 0.18;
    d[i] = 255 * clamp(0.02 + (gr - 0.5) * 1.5 + 0.44 + (tuft - 0.5) * 0.16 + (g - 0.5) * 0.14);
    // rock
    const uu = u + (n1 - 0.5) * 0.10 + (n2 - 0.5) * 0.03, vv = v + (n0 - 0.5) * 0.10 + (n2 - 0.5) * 0.035 + (n3 - 0.5) * 0.012;
    f1(uu, vv, q); let h = q[0] * 0.46, tone = q[2] * 0.4, gap = clamp(q[1] * 7) * 0.4;
    f2(uu + 0.37, vv, q); h += q[0] * 0.27; tone += q[2] * 0.35; gap += clamp(q[1] * 5) * 0.35;
    f3(uu, vv + 0.21, q); h += q[0] * 0.12; tone += q[2] * 0.25; gap += clamp(q[1] * 4) * 0.25;
    h += n3 * 0.07 + n4 * 0.05 + n5 * 0.035 + n2 * 0.08; hr[j] = h;
    d[i + 1] = 255 * clamp(0.10 + gap * 0.17 + h * 0.36 + tone * 0.20 + (n4 - 0.5) * 0.22 + (n5 - 0.5) * 0.16 + (g - 0.5) * 0.09);
    d[i + 2] = 255 * clamp(0.5 + 0.36 * Math.sin((v * 34 + n0 * 3.2 + n1 * 1.4) * TAU) * (0.5 + n1) + (g - 0.5) * 0.16);
    w3(u, v, o); const c1 = clamp(1 - o[0]);
    w2(u + 0.3, v + 0.7, o);
    d[i + 3] = 255 * clamp(c1 * 0.5 + clamp(1 - o[0]) * 0.28 + n2 * 0.16 + n3 * 0.12);
  }
  slopes(hr, n, 3.0, N, 0); slopes(hg, n, 2.6, N, 2);
  return [dataTex(d, n), dataTex(N, n)];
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
export const LEAF = { broad: 0, dense: 1, conifer: 2, palm: 3, blossom: 4, grass: 5, dry: 6, fern: 7, sprig: 8, needle: 9, creeper: 10, bark: 11, petals: 12, flower: 13, snow: 14, reed: 15 };
export function leafUV(cell, u, v) {
  const e = 0.006, x = cell % 4, y = Math.floor(cell / 4);
  return [(x + e + u * (1 - 2 * e)) / 4, 1 - (y + 1 - e - v * (1 - 2 * e)) / 4];
}
// All drawing happens in 256 px units; px is the real cell size.
export function foliageAtlas(px = 512) {
  const S = 256, c = canvas(px * 4, px * 4), g = c.getContext('2d', { willReadFrequently: true }), r = rng(31);
  const cell = (k, fn) => { g.save(); g.scale(px / S, px / S); g.beginPath(); g.rect((k % 4) * S, Math.floor(k / 4) * S, S, S); g.clip(); g.translate((k % 4) * S, Math.floor(k / 4) * S); fn(); g.restore(); };
  const leaf = (x, y, l, w, a, col) => {
    const ca = Math.cos(a), sa = Math.sin(a), tx = x + sa * l, ty = y - ca * l, mx = x + sa * l * 0.45, my = y - ca * l * 0.45;
    g.fillStyle = col; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(mx + ca * w, my + sa * w, tx, ty); g.quadraticCurveTo(mx - ca * w, my - sa * w, x, y); g.fill();
  };
  // natural greens: olive hue, low saturation, wide value range
  const green = (l, hue = 82, sat = 27) => `hsl(${hue + (r() - 0.5) * 26},${sat + (r() - 0.5) * 16}%,${Math.max(5, l)}%)`;
  // forked twigs carrying leaves; back layer dark, front layer light
  const spray = (n, spread, len, wid, per, hue, l0, l1) => {
    for (let layer = 0; layer < 3; layer++) for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU + r() * 0.7, R = spread * (0.62 + 0.42 * r()); let x = 128 + (r() - 0.5) * 34, y = 128 + (r() - 0.5) * 34, a = a0; const st = R / per;
      g.strokeStyle = 'rgba(52,42,28,.9)'; g.lineWidth = 1.7 - layer * 0.35;
      for (let k = 0; k < per; k++) {
        const nx = x + Math.cos(a) * st, ny = y + Math.sin(a) * st; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); x = nx; y = ny; a += (r() - 0.5) * 0.55;
        const t = k / per, L = lerp(l0, l1, layer / 2 * 0.62 + t * 0.2 + r() * 0.24) * (1.12 - y / 256 * 0.3);
        for (const s of [-1, 1, r() < 0.5 ? -0.3 : 0.3]) leaf(x, y, len * (0.65 + r() * 0.6), wid * (0.7 + r() * 0.5), a + Math.PI / 2 + s * (0.75 + r() * 0.6), green(L, hue));
      }
    }
  };
  cell(LEAF.broad, () => spray(12, 118, 17, 6, 11, 80, 9, 37));
  cell(LEAF.dense, () => spray(17, 120, 11.5, 4.6, 14, 84, 7, 33));
  cell(LEAF.sprig, () => spray(8, 120, 15, 5, 12, 74, 11, 41));
  cell(LEAF.creeper, () => { // hanging vines for rock walls
    for (let i = 0; i < 26; i++) { let x = 14 + r() * 228, y = 2, a = Math.PI / 2; const n = 10 + r() * 24; for (let k = 0; k < n; k++) { x += Math.cos(a) * 7; y += Math.sin(a) * 7; a = Math.PI / 2 + Math.sin(k * 0.6 + i) * 0.35; const w = 1 - k / n; for (let q = 0; q < 3; q++) leaf(x + (r() - 0.5) * 13 * w, y, 9 + r() * 8, 4.6, Math.PI + (r() - 0.5) * 2.4, green(9 + r() * 24, 86)); } }
  });
  cell(LEAF.blossom, () => {
    for (let i = 0; i < 13; i++) { const a = i / 13 * TAU + r() * 0.5; let x = 128, y = 128, b = a; g.strokeStyle = '#3c2c29'; g.lineWidth = 2.2; for (let k = 0; k < 11; k++) { const nx = x + Math.cos(b) * 10, ny = y + Math.sin(b) * 10; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); x = nx; y = ny; b += (r() - 0.5) * 0.6;
      for (let q = 0; q < 9; q++) { const l = 58 + r() * 34, px0 = x + (r() - 0.5) * 21, py = y + (r() - 0.5) * 21, s = 2.2 + r() * 2.1; g.fillStyle = `hsl(${342 + r() * 14},${30 + r() * 28}%,${l}%)`; for (let p = 0; p < 4; p++) { const e = p / 4 * TAU + q; g.beginPath(); g.arc(px0 + Math.cos(e) * s * 0.7, py + Math.sin(e) * s * 0.7, s * 0.72, 0, TAU); g.fill(); } } } }
  });
  cell(LEAF.petals, () => { for (let i = 0; i < 210; i++) { const a = r() * TAU, q = Math.pow(r(), 0.62) * 124; g.fillStyle = `hsl(${342 + r() * 12},${34 + r() * 24}%,${66 + r() * 22}%)`; g.beginPath(); g.ellipse(128 + Math.cos(a) * q, 128 + Math.sin(a) * q, 3.4, 2.1, r() * 3, 0, TAU); g.fill(); } });
  // fir bough from above, root at the bottom centre; snow only rests on top of the twigs
  const bough = (snow) => {
    g.strokeStyle = '#33271b'; g.lineWidth = 4; g.beginPath(); g.moveTo(128, 256); g.lineTo(128, 12); g.stroke();
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < 44; i++) {
      const t = i / 44, y = 252 - t * 236, L = Math.sin(Math.min(1, t * 1.5 + 0.28) * Math.PI * 0.5) * (1 - t) * 118 * (0.78 + r() * 0.32) + 9;
      for (const s of [-1, 1]) {
        const n = Math.max(4, Math.round(L / 3.4)); const bend = 0.55 + r() * 0.25;
        for (let j = 0; j < n; j++) {
          const q = j / n, x = 128 + s * L * q, yy = y - L * bend * q, l = 5 + pass * 7 + r() * 12 + q * 4;
          g.strokeStyle = `hsl(${128 + r() * 34},${16 + r() * 16}%,${l}%)`; g.lineWidth = 1.5; const e = 9 + r() * 6;
          for (const k of [-1, 1]) { g.beginPath(); g.moveTo(x, yy); g.lineTo(x + s * e * 0.62, yy - e * (k > 0 ? 0.95 : -0.22)); g.stroke(); }
          if (snow && pass && r() < 0.30 * (0.4 + noiseAt(x, yy))) { g.fillStyle = `hsla(214,${18 + r() * 14}%,${80 + r() * 13}%,.95)`; g.beginPath(); g.ellipse(x + s * 3, yy - 3, 4.5 + r() * 5, 2.5 + r() * 2.4, -s * 0.6, 0, TAU); g.fill(); }
        }
      }
    }
  };
  const nl = lattice(7, r), noiseAt = (x, y) => (nl(x / 256, y / 256) > 0.5 ? 1.7 : 0.35);
  cell(LEAF.conifer, () => bough(false)); cell(LEAF.snow, () => bough(true));
  cell(LEAF.needle, () => { for (let i = 0; i < 46; i++) { const a = r() * TAU, q = Math.sqrt(r()) * 92, x = 128 + Math.cos(a) * q, y = 128 + Math.sin(a) * q; for (let k = 0; k < 34; k++) { const e = r() * TAU, l = 15 + r() * 14; g.strokeStyle = `hsl(${88 + r() * 34},${18 + r() * 18}%,${8 + i / 46 * 14 + r() * 12}%)`; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(e) * l, y + Math.sin(e) * l); g.stroke(); } } });
  const frond = (cx, cy, len, ang, w, lw, hue = 72) => {
    const N = Math.round(len / 2.6); let x = cx, y = cy, a = ang;
    for (let i = 0; i < N; i++) {
      const t = i / N, L = w * Math.sin(Math.min(1, t * 1.25 + 0.12) * Math.PI) + 3;
      for (const s of [-1, 1]) { const b = a + s * (0.85 + r() * 0.2); g.strokeStyle = `hsl(${hue + r() * 20},${24 + r() * 18}%,${12 + r() * 24}%)`; g.lineWidth = lw; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(b) * L * 0.6, y + Math.sin(b) * L * 0.6, x + Math.cos(b) * L, y + Math.sin(b) * L + L * 0.12); g.stroke(); }
      x += Math.cos(a) * 2.6; y += Math.sin(a) * 2.6;
    }
    g.strokeStyle = '#6d6a3a'; g.lineWidth = lw * 0.9; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke();
  };
  cell(LEAF.palm, () => frond(128, 253, 246, -Math.PI / 2, 92, 2.3));
  cell(LEAF.fern, () => { for (let i = 0; i < 17; i++) { const a = -Math.PI / 2 + (i / 16 - 0.5) * 2.5; frond(128, 250, 118 + r() * 110 * Math.cos((a + Math.PI / 2) * 0.8), a, 21, 1.9, 78); } });
  const blades = (n, hue, sat, l0, l1, seed, top = 1) => {
    for (let i = 0; i < n; i++) {
      const x = 16 + r() * 224, h = (90 + r() * 155) * top * (1 - Math.abs(x - 128) / 250), b = (r() - 0.5) * 105, k = i / n, w = 1.3 + r() * 1.7, y = 257;
      const gr = g.createLinearGradient(0, 256, 0, 256 - h), hh = hue + (r() - 0.5) * 24, dead = r() < 0.14 ? 1 : 0; gr.addColorStop(0, `hsl(${hh},${sat}%,${l0 * 0.55}%)`); gr.addColorStop(1, dead ? `hsl(44,34%,${l1}%)` : `hsl(${hh},${sat + r() * 8}%,${l0 + (l1 - l0) * (0.25 + 0.75 * k)}%)`);
      g.fillStyle = gr; g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x - w * 0.2, 256 - h * 0.62, x + b, 256 - h); g.quadraticCurveTo(x + w * 1.6, 256 - h * 0.5, x + w, y); g.fill();
      if (seed && r() < 0.35) { g.fillStyle = `hsl(${hue - 4},${sat}%,${l1 + 4}%)`; g.beginPath(); g.ellipse(x + b, 256 - h, 1.9, 8, b * 0.012, 0, TAU); g.fill(); }
    }
  };
  cell(LEAF.grass, () => blades(230, 76, 30, 13, 36));
  cell(LEAF.dry, () => blades(210, 46, 20, 24, 52, true));
  cell(LEAF.reed, () => blades(120, 58, 28, 16, 44, true));
  cell(LEAF.flower, () => { blades(170, 80, 30, 13, 34, false, 0.8); for (let i = 0; i < 40; i++) { const x = 26 + r() * 204, y = 74 + r() * 120, s = 2.4 + r() * 2.4; g.fillStyle = `hsl(${[48, 285, 2, 212, 52][(r() * 5) | 0]},${44 + r() * 26}%,${58 + r() * 26}%)`; for (let p = 0; p < 5; p++) { const e = p / 5 * TAU; g.beginPath(); g.arc(x + Math.cos(e) * s, y + Math.sin(e) * s, s * 0.75, 0, TAU); g.fill(); } } });
  cell(LEAF.bark, () => { g.fillStyle = '#5f5145'; g.fillRect(0, 0, S, S); for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${r() < 0.55 ? '22,16,12' : '164,150,132'},${0.10 + r() * 0.28})`; g.fillRect(r() * S, r() * S, 1 + r() * 4, 9 + r() * 48); } });

  // fill transparent texels with the cell's mean colour: no dark fringes in the mip chain
  const W = px * 4, img = g.getImageData(0, 0, W, W).data, out = new Uint8Array(img.length);
  for (let k = 0; k < 16; k++) {
    const ox = (k % 4) * px, oy = Math.floor(k / 4) * px; let R = 0, G = 0, B = 0, n = 1;
    for (let y = 0; y < px; y += 3) for (let x = 0; x < px; x += 3) { const i = ((oy + y) * W + ox + x) * 4; if (img[i + 3] > 128) { R += img[i]; G += img[i + 1]; B += img[i + 2]; n++; } }
    R /= n; G /= n; B /= n;
    for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) {
      const i = ((oy + y) * W + ox + x) * 4, j = ((W - 1 - oy - y) * W + ox + x) * 4, a = img[i + 3];
      if (a > 40) { out[j] = img[i]; out[j + 1] = img[i + 1]; out[j + 2] = img[i + 2]; } else { out[j] = R; out[j + 1] = G; out[j + 2] = B; }
      out[j + 3] = a;
    }
  }
  const t = dataTex(out, W, true); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4;
  return t;
}

// ---- signs and billboards atlas ---------------------------------------------------------------
// rect = [u, v, w, h] in uv space (v up)
export const SIGN = {};
export function signAtlas(scale = 1) {
  const W = 1024, H = 2048, c = canvas(W * scale, H * scale), g = c.getContext('2d'); g.scale(scale, scale);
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
