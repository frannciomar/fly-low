// Summits on the horizon. A tree of ridges (aretes, spurs, secondary tops) gives the skeleton and the shared
// eroded relief adds buttresses and gullies; the material continues the same relief per pixel.
import * as THREE from 'three';
import { rng, smooth, clamp, noise, fbm, rgb, TAU } from './util.js';
import { reliefAt } from './relief.js';

// [x0, z0, h0, x1, z1, h1, slope]
function skeleton(seed, o) {
  const r = rng(seed), S = [], { R, H } = o, n = o.ridges, k = o.steep;
  const walk = (x, z, h, a, steps, len, drop, lvl) => {
    for (let i = 0; i < steps; i++) {
      a += (r() - 0.5) * 0.75; const x1 = x + Math.cos(a) * len, z1 = z + Math.sin(a) * len, top = r() < o.tops && i > 0 && lvl === 0;
      const h1 = Math.max(-0.1 * H, h - drop * (0.45 + 1.1 * r()) * (top ? -0.35 : 1)); S.push([x, z, h, x1, z1, h1, k * (0.9 + 0.3 * r())]);
      if (lvl < 2 && i < steps - 1) { const sd = r() < 0.5 ? 1 : -1; walk(x1, z1, h1, a + sd * (0.85 + 0.5 * r()), lvl ? 2 : 3, len * 0.72, drop * 1.25, lvl + 1); }
      x = x1; z = z1; h = h1;
    }
  };
  for (let i = 0; i < n; i++) walk(0, 0, H, (i + 0.25 + 0.5 * r()) / n * TAU, 6, R * 0.155, H * o.drop, 0);
  return S;
}

// N x N grid, denser in the middle; hf(x, z) in metres, cells far below the ground are left out
function* gridMesh(R, N, hf, paint) {
  const V = N * N, P = new Float32Array(V * 3), Nr = new Float32Array(V * 3), C = new Float32Array(V * 3), K = new Float32Array(V * 3), A = new Float32Array(V * 4), I = [];
  const ax = (i) => { const u = i / (N - 1) * 2 - 1; return Math.sign(u) * Math.pow(Math.abs(u), 1.22) * R; };
  for (let j = 0; j < N; j++) { for (let i = 0; i < N; i++) { const k = (j * N + i) * 3; P[k] = ax(i); P[k + 2] = ax(j); P[k + 1] = hf(P[k], P[k + 2]); } if (j % 6 === 5) yield; }
  const y = (i, j) => P[(clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)) * 3 + 1], out = { c: [0, 0, 0], k: [0, 0, 0], a: [0, 0, 0, 0] };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const q = j * N + i, k = q * 3, dx = (y(i + 1, j) - y(i - 1, j)) / (ax(Math.min(N - 1, i + 1)) - ax(Math.max(0, i - 1))), dz = (y(i, j + 1) - y(i, j - 1)) / (ax(Math.min(N - 1, j + 1)) - ax(Math.max(0, j - 1))), l = 1 / Math.hypot(dx, dz, 1);
    Nr[k] = -dx * l; Nr[k + 1] = l; Nr[k + 2] = -dz * l;
    const hollow = (y(i + 2, j) + y(i - 2, j) + y(i, j + 2) + y(i, j - 2)) / 4 - y(i, j);
    paint(P[k], P[k + 1], P[k + 2], l, hollow, out); C.set(out.c, k); K.set(out.k, k); A.set(out.a, q * 4);
    if (i < N - 1 && j < N - 1) {
      const a = q, b = q + 1, c = q + N, d = c + 1; if (Math.max(P[a * 3 + 1], P[b * 3 + 1], P[c * 3 + 1], P[d * 3 + 1]) < -40) continue;
      if (Math.abs(P[a * 3 + 1] - P[d * 3 + 1]) < Math.abs(P[b * 3 + 1] - P[c * 3 + 1])) I.push(a, c, d, a, d, b); else I.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry(), at = (n, v, s) => g.setAttribute(n, new THREE.BufferAttribute(v, s));
  at('position', P, 3); at('normal', Nr, 3); at('color', C, 3); at('aRock', K, 3); at('aMat', A, 4); g.setIndex(new THREE.BufferAttribute(new Uint16Array(I), 1)); g.computeBoundingSphere();
  return g;
}
const mix3 = (o, a, b, t) => { for (let i = 0; i < 3; i++) o[i] = a[i] + (b[i] - a[i]) * t; };

// o: { seed, R, H, kind: 'crag' | 'cone', snow (line, 0..1 of H, > 1 none), rock, rock2, base (plants / soil), wood (tree line 0..1) }
// aMat = snow potential, woods, shade, 1
export function* mountain(o, N) {
  const { R, H, seed } = o, cone = o.kind === 'cone', S = cone ? null : skeleton(seed, o), rock = rgb(o.rock), rock2 = rgb(o.rock2 || o.rock), base = rgb(o.base), base2 = rgb(o.base2 || o.base), W = R * 0.05, amp = o.relief ?? 1;
  const hf = (x, z) => {
    const d = Math.hypot(x, z) / R; let h;
    if (cone) {
      const a = Math.atan2(z, x), n1 = noise(Math.cos(a) * 3 + seed, Math.sin(a) * 3 + 5), rim = o.crater || 0;
      h = H * Math.pow(Math.max(0, 1 - d), o.cone) * (1 + 0.10 * (n1 - 0.5) * smooth(0, 0.3, d));
      const g = Math.abs(noise(a * 9 + 40, d * 2.2) * 2 - 1) * 0.6 + Math.abs(noise(a * 21 + 9, d * 4) * 2 - 1) * 0.4; h -= H * (o.gully || 0.05) * (1 - g) * smooth(0.02, 0.2, d) * (1 - smooth(0.5, 0.95, d));
      if (rim && d < rim) h = H * Math.pow(1 - rim, o.cone) * (0.985 + 0.035 * noise(a * 3 + 7, 2)) - H * 0.10 * (1 - Math.pow(d / rim, 3));
      h += reliefAt(x, z) * amp * smooth(0.05, 0.3, d);
    } else {
      const wx = x + (noise(x / W / 3 + seed, z / W / 3) - 0.5) * W * 2.4 + (noise(x / W + 9, z / W + seed) - 0.5) * W * 0.8, wz = z + (noise(x / W / 3 + 31, z / W / 3 + seed) - 0.5) * W * 2.4 + (noise(x / W + seed, z / W + 17) - 0.5) * W * 0.8;
      h = -1e9; let h2 = -1e9;
      for (const s of S) {
        const ex = s[3] - s[0], ez = s[4] - s[1], t = clamp(((wx - s[0]) * ex + (wz - s[1]) * ez) / (ex * ex + ez * ez)), dx = wx - s[0] - ex * t, dz = wz - s[1] - ez * t, q = Math.sqrt(dx * dx + dz * dz);
        const v = s[2] + (s[5] - s[2]) * t - s[6] * q * (1 - 0.30 * Math.min(1, q / (R * 0.5))); if (v > h) { h2 = h; h = v; } else if (v > h2) h2 = v;
      }
      if (o.soft) h += Math.max(0, o.soft - (h - h2)) ** 2 / (4 * o.soft); // round the grooves between two flanks
      h += reliefAt(x, z) * amp * (0.45 + 0.55 * smooth(0, 0.5, 1 - h / H));
    }
    const e = smooth(0.62, 0.97, d); return h * (1 - e) - 140 * e;
  };
  return yield* gridMesh(R, N, hf, (x, y, z, ny, hollow, out) => {
    const t = y / H, n = fbm(x / R * 13 + seed, z / R * 13), st = smooth(0.35, 0.7, noise(y / H * 17 + n * 3, seed)); mix3(out.k, rock, rock2, clamp(st * 0.7 + n * 0.5)); mix3(out.c, base, base2, smooth(0.35, 0.65, n));
    if (cone) mix3(out.c, out.c, rock2, smooth(0.10, 0.34, t + (n - 0.5) * 0.15));
    out.a[0] = o.snow > 1 ? -9 : (t - o.snow + (n - 0.5) * 0.10) / 0.16; out.a[1] = 1 - smooth(o.wood - 0.05, o.wood + 0.05, t + (n - 0.5) * 0.12); out.a[2] = clamp(1 - hollow / (R * 0.05), 0.55, 1.12); out.a[3] = o.cliff ?? 1;
  });
}

