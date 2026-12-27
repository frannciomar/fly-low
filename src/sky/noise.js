// Tileable noise used by clouds, aurora, moon and milky way.
import * as THREE from 'three';

const SIZE = 256;

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function perlin(freq, rand) {
  const gx = new Float32Array(freq * freq), gy = new Float32Array(freq * freq);
  for (let i = 0; i < gx.length; i++) { const a = rand() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
  const f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  return (u, v) => {
    const x = u * freq, y = v * freq, xi = Math.floor(x), yi = Math.floor(y), dx = x - xi, dy = y - yi;
    const x0 = xi % freq, y0 = yi % freq, x1 = (x0 + 1) % freq, y1 = (y0 + 1) % freq;
    const g = (a, b, p, q) => gx[b * freq + a] * p + gy[b * freq + a] * q;
    const a = g(x0, y0, dx, dy), b = g(x1, y0, dx - 1, dy), c = g(x0, y1, dx, dy - 1), d = g(x1, y1, dx - 1, dy - 1);
    const s = f(dx), t = f(dy);
    return a + (b - a) * s + (c - a) * t + (a - b - c + d) * s * t; // about -0.7..0.7
  };
}

function worley(freq, rand) {
  const px = new Float32Array(freq * freq), py = new Float32Array(freq * freq);
  for (let i = 0; i < px.length; i++) { px[i] = rand(); py[i] = rand(); }
  return (u, v) => {
    const x = u * freq, y = v * freq, xi = Math.floor(x), yi = Math.floor(y);
    let m = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const k = ((yi + j + freq) % freq) * freq + ((xi + i + freq) % freq);
      const dx = xi + i + px[k] - x, dy = yi + j + py[k] - y, d = dx * dx + dy * dy;
      if (d < m) m = d;
    }
    return 1 - Math.min(1, Math.sqrt(m)); // bright at cell centres
  };
}

// Replace values by their rank, so that `value > 1 - c` covers exactly the fraction c.
function equalize(a) {
  let lo = Infinity, hi = -Infinity;
  for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const B = 4096, hist = new Float32Array(B + 1), k = (B - 1) / (hi - lo);
  for (const v of a) hist[((v - lo) * k | 0) + 1]++;
  for (let i = 1; i <= B; i++) hist[i] += hist[i - 1];
  for (let i = 0; i < a.length; i++) { const x = (a[i] - lo) * k, j = x | 0; a[i] = (hist[j] + (hist[j + 1] - hist[j]) * (x - j)) / a.length; }
}

export function noiseData() {
  const r = rng(20260), n = SIZE * SIZE;
  const p = [3, 6, 12, 24, 48].map((f) => perlin(f, r));
  const q = [4, 8, 16, 32, 64].map((f) => perlin(f, r));
  const w = [7, 14, 28].map((f) => worley(f, r)), e = [16, 32, 64].map((f) => worley(f, r));
  const fine = perlin(96, r);
  const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), A = new Float32Array(n);
  for (let y = 0, i = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, i++) {
    const u = x / SIZE, v = y / SIZE;
    // large shapes with billowed edges
    R[i] = p[0](u, v) + 0.55 * p[1](u, v) + 0.3 * p[2](u, v) + 0.14 * p[3](u, v) + 0.07 * p[4](u, v)
      + 0.3 * w[0](u, v) + 0.2 * w[1](u, v) + 0.1 * w[2](u, v);
    G[i] = 0.5 * e[0](u, v) + 0.3 * e[1](u, v) + 0.2 * e[2](u, v);
    let s = 0, k = 1;
    for (const f of q) { s += k * f(u, v); k *= 0.55; }
    B[i] = s;
    A[i] = fine(u, v);
  }
  equalize(R); equalize(G); equalize(B); equalize(A);
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { data[i * 4] = R[i] * 255; data[i * 4 + 1] = G[i] * 255; data[i * 4 + 2] = B[i] * 255; data[i * 4 + 3] = A[i] * 255; }
  return data;
}

export function createNoise() {
  const t = new THREE.DataTexture(noiseData(), SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
