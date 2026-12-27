// Body shells: one continuous half surface (nose -> side -> tail, sill -> roof centre line), mirrored.
// It is unwrapped into a strip: u = metres around the plan outline, v = height, then distance towards the centre line.
// The same functions tell the skin painter where every point of the side, nose, tail or bonnet lands on that strip.
import { M, sub, cross, dot, norm, lerp, clamp } from './builder.js';

// smooth monotone interpolation through [x, y] pairs (no overshoot)
export function curve(pts) {
  const n = pts.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0; while (x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, a = t * t, b = a * t;
    return (2 * b - 3 * a + 1) * pts[i][1] + (b - 2 * a + t) * h * m[i] + (3 * a - 2 * b) * pts[i + 1][1] + (b - a) * h * m[i + 1];
  };
}
const fn = (v) => (typeof v === 'function' ? v : () => v);

/* o: zf(y), zr(y)   nose and tail on the centre line at height y
      hw(z, y)       half width
      lf(y), lr(y)   length of the rounded corners, ef / er superellipse exponent (1 = ellipse, smaller = squarer)
      y0(z), y1(z)   bottom and top edge; re = radius of the top edge
      crown(z)       height of the centre line above the top edge; cp = its fullness
      arches [{ z, r, R }]   zs: extra side stations (absolute z)   slant: side stations follow the slope of both ends
      region, vmin, vmax     where the strip lives in the atlas and which heights it covers */
export function surface(o) {
  const zf = fn(o.zf), zr = fn(o.zr), lf = fn(o.lf ?? 0.5), lr = fn(o.lr ?? 0.4), y0 = fn(o.y0), y1 = fn(o.y1), crown = fn(o.crown ?? 0.03);
  const ef = o.ef ?? 0.8, er = o.er ?? 0.7, re = o.re ?? 0.04, hwf = o.hw, arches = o.arches || [], capK = o.capK ?? 0.35, cp = o.cp ?? 2.4;
  const nf = o.nf ?? 9, nr = o.nr ?? 8, ns = o.ns ?? 6;
  const zm = (o.zmid ?? 0), yref = o.yref ?? (y0(zm) + y1(zm)) / 2;

  const cols = (lod) => {
    const F = [nf, Math.max(4, nf >> 1), 3][lod], R = [nr, Math.max(4, nr >> 1), 2][lod], S = [ns, Math.max(2, ns >> 1), 1][lod], L = [];
    for (let i = 0; i <= F; i++) L.push({ k: 0, t: i / F * Math.PI / 2 });
    if (o.slant) { const ex = (o.ss || []).filter(() => lod < 2); for (let i = 1; i < S; i++) ex.push(i / S); ex.sort((a, b) => a - b); for (const s of ex) L.push({ k: 1, s }); }
    else {
      const a = zf(yref) + lf(yref), b = zr(yref) - lr(yref), zs = [];
      const need = new Set(lod < 2 ? o.zs || [] : (o.zs || []).filter((z) => o.zkeep?.includes(z)));
      if (lod < 2) for (const w of arches) { const n = lod ? 6 : 14; for (let i = 0; i <= n; i++) zs.push({ z: w.z - Math.cos(i / n * Math.PI) * w.R, a: w }); zs.push({ z: w.z - w.R }, { z: w.z + w.R }); }
      for (const z of need) zs.push({ z });
      for (let i = 1; i < S; i++) { const z = lerp(a, b, i / S); if (!zs.some((q) => Math.abs(q.z - z) < 0.09) && !arches.some((w) => lod < 2 && Math.abs(z - w.z) < w.R + 0.03)) zs.push({ z }); }
const key = (q) => q.z + (q.a ? 0 : arches.some((w) => Math.abs(w.z - w.R - q.z) < 1e-6) ? -1e-5 : arches.some((w) => Math.abs(w.z + w.R - q.z) < 1e-6) ? 1e-5 : 0);
      zs.sort((p, q) => key(p) - key(q));
      for (const q of zs) if (q.z > a + 0.004 && q.z < b - 0.004) L.push({ k: 1, z: q.z, a: q.a });
    }
    for (let i = R; i >= 0; i--) L.push({ k: 2, t: i / R * Math.PI / 2 });
    return L;
  };
  const cusp = (v, e) => Math.pow(Math.max(0, v), e);
  // point of a column at height y, moved inwards by `ins`
  const pt = (c, y, ins = 0) => {
    if (c.k === 1) {
      let z = c.z;
      if (o.shear && c.z !== undefined) { const a = zf(yref) + lf(yref); z += (zf(y) + lf(y) - a) * clamp(1 - (z - a) / o.shear, 0, 1); }
      if (z === undefined) { const A = zf(y) + lf(y), B = zr(y) - lr(y); z = lerp(A, B, c.s); }
      return [hwf(z, y) - ins, y, z];
    }
    const f = c.k === 0, l = f ? lf(y) : lr(y), e = f ? ef : er, zE = f ? zf(y) + l : zr(y) - l, w = hwf(zE, y) - ins;
    const s = c.t > 1.5707 ? 1 : cusp(Math.sin(c.t), e), q = c.t > 1.5707 ? 0 : cusp(Math.cos(c.t), e), L = l - ins;
    return [w * s, y, f ? zE - L * q : zE + L * q];
  };
  const topOf = (c) => { let y = y1(c.z ?? (c.k === 2 ? zr(1) : c.k === 0 ? zf(1) : 0)); for (let i = 0; i < 4; i++) y = y1(pt(c, y, re * 0.7)[2]); return y; };
  const botOf = (c) => { const z = pt(c, yref)[2]; let b = y0(z); if (c.a) { const w = c.a, d = Math.min(w.R, Math.abs(c.z - w.z)); b = Math.max(b, w.r + Math.sqrt(w.R * w.R - d * d)); } return b; };
  const rounded = (y, T) => { const q = clamp((y - (T - re)) / re, 0, 1); return re * (1 - Math.sqrt(1 - q * q)); };
  const column = (c, sideRows, capRows) => {
    const T = topOf(c), b = Math.min(botOf(c), T - 0.02), P = [], V = [];
    for (const k of sideRows) { const y = k <= 1 ? lerp(b, Math.max(b, T - re), k) : T - re + re * (k - 1); P.push(pt(c, y, rounded(y, T))); V.push(y); }
    const e = P[P.length - 1], h = crown(e[2]);
    for (const f of capRows) { const x = e[0] * (1 - f); P.push([x, e[1] + h * (1 - (1 - f) ** cp), e[2]]); V.push(e[1] + (e[0] - x) * capK); }
    return { P, V, e };
  };

  const ref = cols(0), us = [0]; { let p = pt(ref[0], yref); for (let i = 1; i < ref.length; i++) { const q = pt(ref[i], yref); us.push(us[i - 1] + Math.hypot(q[0] - p[0], q[2] - p[2])); p = q; } }
  const U = us[us.length - 1];
  // u of any column: by its position along the reference outline
  const uOfPoint = (p) => { // nearest on the reference polyline
    let best = 1e9, u = 0;
    for (let i = 1; i < ref.length; i++) {
      const a = refP[i - 1], b = refP[i], dx = b[0] - a[0], dz = b[2] - a[2], L = dx * dx + dz * dz || 1e-9, t = clamp(((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / L, 0, 1);
      const d = Math.hypot(p[0] - a[0] - dx * t, p[2] - a[2] - dz * t); if (d < best) { best = d; u = lerp(us[i - 1], us[i], t); }
    }
    return u;
  };
  const refP = ref.map((c) => pt(c, yref));
  const vmin = o.vmin, vmax = o.vmax;
  // projections used by the painter: every one returns [u, v] in metres
  const byZ = (y, z) => { let a = -1e9, ia = 0; for (let i = 0; i < ref.length; i++) { const q = pt(ref[i], y)[2]; if (q >= z) { if (!i) return 0; return lerp(us[ia], us[i], (z - a) / Math.max(1e-6, q - a)); } a = q; ia = i; } return U; };
  const byX = (y, x, front) => { const L = ref.map((c, i) => i).filter((i) => ref[i].k === (front ? 0 : 2)); if (!front) L.reverse(); if (x < 0) { const u = byX(y, -x, front); return front ? -u : 2 * U - u; } let a = 0, ia = L[0]; for (const i of L) { const q = pt(ref[i], y)[0]; if (q >= x) return lerp(us[ia], us[i], (x - a) / Math.max(1e-6, q - a)); a = q; ia = i; } return us[L[L.length - 1]]; };
  const S = {
    U, vmin, vmax, region: o.region, alts: o.alts || [], pt, hw: hwf, zf, zr, lf, lr, y0, y1, crown, arches,
    side: (z, y) => [byZ(y, z), y], front: (x, y) => [byX(y, x, true), y], rear: (x, y) => [byX(y, x, false), y], at: (u, y) => [u, y],
    cap: (z, x) => { const T = y1(z) - re * 0.05, w = hwf(z, T) - re; return [byZ(T - re, z), T + Math.max(0, w - Math.abs(x)) * capK]; },
    // surface point under a projected position, for attaching parts: x at (z, y)
    x: (z, y) => { const u = byZ(y, z); let i = 1; while (i < us.length - 1 && us[i] < u) i++; const a = pt(ref[i - 1], y), b = pt(ref[i], y); return lerp(a[0], b[0], clamp((u - us[i - 1]) / (us[i] - us[i - 1] || 1), 0, 1)); },
    top: (z, x = 0) => { const w = hwf(z, y1(z)) - re; return y1(z) + crown(z) * (1 - Math.pow(Math.min(1, Math.abs(x) / w), cp)); },
  };

  // adds both halves to a builder
  S.build = (b, q = {}) => {
    const lod = b.lod, C = cols(lod), sideRows = (o.rows || [[0, 0.1, 0.24, 0.4, 0.55, 0.7, 0.84, 0.93, 1, 1.5, 1.8, 1.97], [0, 0.22, 0.5, 0.78, 1, 1.9], [0, 0.5, 1, 1.9]])[lod];
    const capRows = o.cap === false ? [] : [[0.12, 0.3, 0.55, 0.78, 1], [0.3, 0.65, 1], [0.5, 1]][lod];
    const G = C.map((c) => column(c, sideRows, capRows)), R = sideRows.length + capRows.length, N = G.map((g) => g.P.map(() => [0, 0, 0]));
    const uc = C.map((c) => uOfPoint(pt(c, yref)));
    for (let i = 0; i < C.length - 1; i++) for (let j = 0; j < R - 1; j++) {
      const p = [G[i].P[j], G[i + 1].P[j], G[i + 1].P[j + 1], G[i].P[j + 1]], f = cross(sub(p[2], p[0]), sub(p[3], p[1]));
      if (dot(f, f) < 1e-14) continue;
      for (const [a, c] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]) for (let k = 0; k < 3; k++) N[a][c][k] += f[k];
    }
    // weld normals of coincident points, keep the centre line symmetric
    const W = new Map(), key = (p) => Math.round(p[0] * 4000) + ',' + Math.round(p[1] * 4000) + ',' + Math.round(p[2] * 4000);
    G.forEach((g, i) => g.P.forEach((p, j) => { const k = key(p), n = W.get(k); if (n) { for (let t = 0; t < 3; t++) n[t] += N[i][j][t]; N[i][j] = n; } else W.set(k, N[i][j]); }));
    for (const n of new Set(W.values())) { const l = norm(n); n[0] = l[0]; n[1] = l[1]; n[2] = l[2]; }
    // which way is out: the middle of the side must point to +X
    const ms = C.findIndex((c) => c.k === 1), flip = N[Math.max(0, ms)][Math.min(2, R - 1)][0] < 0 ? -1 : 1;
    const matOf = (i, j) => (q.mat ? q.mat(j >= sideRows.length - 1 ? 1 : 0, (G[i].P[j][2] + G[i + 1].P[j][2]) / 2) : null) || q.skin || M.skin;
    for (const sd of [1, -1]) {
      const alts = S.alts.filter((a) => a.side === sd), ids = new Map();
      for (let i = 0; i < C.length - 1; i++) {
        const zc = (G[i].P[1][2] + G[i + 1].P[1][2]) / 2, alt = lod < 2 && C[i].k === 1 && C[i + 1].k === 1 ? alts.find((a) => zc > a.z0 && zc < a.z1) : null;
        const Rg = alt ? alt.region : o.region, ua = alt ? S.side(alt.z0, yref)[0] : 0, ub = alt ? S.side(alt.z1, yref)[0] : U;
        for (let j = 0; j < R - 1; j++) {
          const m = matOf(i, j); if (!m) continue;
          const v = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, c]) => {
            const k = (alt ? alt.z0 + 50 : 0) * 1e6 + m.id * 1e9 + a * 64 + c; let id = ids.get(k);
            if (id === undefined) {
              const p = G[a].P[c], n = N[a][c], x0 = Math.abs(p[0]) < 1e-5;
              const nn = x0 ? norm([0, n[1], n[2]]) : n;
              id = b.vert([p[0] * sd, p[1], p[2]], [nn[0] * sd * flip, nn[1] * flip, nn[2] * flip], m, lerp(Rg[0], Rg[2], clamp((uc[a] - ua) / (ub - ua), 0, 1)), lerp(Rg[1], Rg[3], clamp((G[a].V[c] - vmin) / (vmax - vmin), 0, 1)));
              ids.set(k, id);
            }
            return id;
          });
          const P = [G[i].P[j], G[i + 1].P[j], G[i + 1].P[j + 1], G[i].P[j + 1]], f = cross(sub(P[2], P[0]), sub(P[3], P[1])); if (dot(f, f) < 1e-14) continue;
          if (sd * flip > 0) { b.face(v[0], v[1], v[2]); b.face(v[0], v[2], v[3]); } else { b.face(v[0], v[2], v[1]); b.face(v[0], v[3], v[2]); }
        }
      }
      // wheel housings: a lip turned inwards and a dark liner
      if (lod < 2 && q.liner !== false) for (const w of arches) {
        const E = C.map((c, i) => [c, G[i].P[0]]).filter(([c]) => c.a === w).map(([, p]) => p); if (E.length < 3) continue;
        const e = [[E[0][0], y0(E[0][2]), E[0][2]], ...E, [E[E.length - 1][0], y0(E[E.length - 1][2]), E[E.length - 1][2]]];
        const D = [0, 0.018, 0.02, w.d ?? 0.34];
        b.grid(D.map((d, k) => e.map((p) => [(p[0] - d) * sd, p[1] + (k > 1 ? 0.012 : 0), p[2]])), (k) => (k < 1 ? (o.lip || M.trim) : M.under), () => [0, w.r + 0.9 * 2, w.z + 1e-3].map((v, k) => (k === 1 ? 5 : v)));
      }
    }
    return S;
  };
  return S;
}