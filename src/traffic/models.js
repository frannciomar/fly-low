// Procedural vehicle models. Each function returns { geo, L, W, wb, r, head:[..], tail:[..] } for the simulation.
import { Builder, M, mat } from './builder.js';
import { regions } from './atlas.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// piecewise interpolation with eased joints
function curve(pts, z) {
  if (z <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (z <= pts[i][0]) { const t = (z - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]); return lerp(pts[i - 1][1], pts[i][1], t); }
  return pts[pts.length - 1][1];
}
function stationsFor(z0, z1, wheels, Ra, extra) {
  const L = [z0, z0 + 0.05, z0 + 0.13, z0 + 0.26, z0 + 0.45, z1 - 0.45, z1 - 0.26, z1 - 0.13, z1 - 0.05, z1, ...extra];
  for (const w of wheels) for (let i = 0; i <= 8; i++) L.push(w - Math.cos(i / 8 * Math.PI) * Ra);
  for (let z = z0 + 0.8; z < z1 - 0.6; z += 0.5) L.push(z);
  L.sort((a, b) => a - b);
  const must = new Set([z0, z1, ...extra]);
  const out = [];
  for (const z of L) {
    if (z < z0 || z > z1) continue;
    if (out.length && z - out[out.length - 1] < 0.045) { if (must.has(z) && !must.has(out[out.length - 1])) out[out.length - 1] = z; else if (!must.has(z) || z - out[out.length - 1] < 0.004) continue; else out.push(z); continue; }
    out.push(z);
  }
  return out;
}
const archY = (z, wheels, r, Ra, base) => {
  let y = base;
  for (const w of wheels) { const d = Math.abs(z - w); if (d < Ra) y = Math.max(y, r + Math.sqrt(Ra * Ra - d * d)); }
  return y;
};

// ---- passenger cars -------------------------------------------------------------------------
function car(o) {
  const b = new Builder();
  const { L, W, r } = o, z0 = -L / 2, z1 = L / 2, hw = W / 2;
  const wf = z0 + o.fo, wr = z1 - o.ro, wheels = [wf, wr], Ra = r + 0.055;
  const topPts = [[z0, o.nose], [z0 + 0.35, o.hood], [o.cowl, o.cowlH], [o.cowl + 0.5, o.belt], [o.backZ, o.belt + 0.02], [z1 - 0.25, o.deck], [z1, o.tailH]];
  const top = (z) => {
    const e = Math.min(1, (z - z0) / 0.28), q = Math.min(1, (z1 - z) / 0.2);
    return curve(topPts, z) - 0.085 * (1 - e) ** 2 - 0.05 * (1 - q) ** 2;
  };
  const half = (z) => {
    const e = Math.min(1, (z - z0) / 0.75), q = Math.min(1, (z1 - z) / 0.6);
    let w = hw * (1 - 0.17 * (1 - e) ** 2.4 - 0.12 * (1 - q) ** 2.4);
    for (const c of wheels) w += 0.022 * Math.exp(-(((z - c) / 0.42) ** 2));
    return w - 0.022;
  };
  const base = (z) => o.clear + 0.1 * (1 - Math.min(1, (z - z0) / 0.3)) ** 2 + 0.12 * (1 - Math.min(1, (z1 - z) / 0.35)) ** 2;
  const inBed = (z) => o.bed && z > o.bed[0] + 0.01 && z < o.bed[1] - 0.01;
  const section = (z) => {
    const t = top(z), y0 = Math.min(archY(z, wheels, r, Ra, base(z)), t - 0.12), w = half(z), h = t - y0;
    const s = [[w * 0.93, y0], [w * 0.985, y0 + Math.min(0.08, h * 0.2)], [w, y0 + h * 0.5], [w * 0.985, y0 + h * 0.76], [w * 0.955, t - Math.min(0.06, h * 0.15)], [w * 0.9, t - 0.012]];
    if (inBed(z)) s.push([w * 0.86, t - 0.012], [w * 0.85, t - 0.46], [0, t - 0.46]);
    else s.push([w * 0.72, t + 0.012], [w * 0.4, t + 0.028], [0, t + 0.034]);
    return Builder.mirror(s.map(([x, y]) => [x, y, z]));
  };
  const extra = [o.cowl, ...(o.bed ? [o.bed[0], o.bed[0] + 0.02, o.bed[1] - 0.02, o.bed[1]] : []), ...(o.livery ? [o.livery.a0, o.livery.a1] : [])];
  const Z = stationsFor(z0, z1, wheels, Ra, extra), C = 17;
  const side = o.livery ? { ...M.paint, map: o.livery } : null;
  const row = (j) => (j < 8 ? j : C - 2 - j);
  b.grid(Z.map(section), (i, j, p) => {
    const k = row(j), z = p[2];
    if (k === 0) return M.trim;
    if (o.cladding && k === 1 && Math.min(Math.abs(z - wf), Math.abs(z - wr)) < Ra + 0.02) return M.trim;
    if (z < z0 + 0.4 && k === 2) return z < z0 + 0.3 ? M.head : (p[0] > 0 ? M.indR : M.indL);
    if (z > z1 - 0.3 && k === 2) return M.tail;
    if (inBed(z) && k >= 6) return M.trim;
    if (side && k >= 1 && k <= 3 && z > side.map.a0 && z < side.map.a1) return side;
    if (o.hoodMat && k >= 6 && z < o.cowl) return o.hoodMat;
    return M.paint;
  }, (i) => [0, (top(Z[i]) + o.clear) / 2, clamp(Z[i], z0 + 0.5, z1 - 0.5)]);

  // bulged front and rear fascias: rows follow the section, columns run across
  for (const d of [-1, 1]) {
    const ze = d < 0 ? z0 : z1, s = section(ze).slice(0, 9), K = 10, bulge = d < 0 ? 0.13 : 0.06;
    const P = s.map((q, j) => Array.from({ length: K + 1 }, (_, i) => { const u = i / K * 2 - 1; return [q[0] * u, q[1], ze + d * bulge * (1 - u * u) * (1 - 0.45 * (j / 8) ** 3)]; }));
    b.grid(P, (j, i) => {
      const u = Math.abs((i + 0.5) / K * 2 - 1);
      if (j === 0) return M.trim;
      if (d < 0) {
        if (j === 2 && u > 0.55) return M.head;
        if (o.grille && j >= 1 && j <= 2 && u < o.grille) return M.trim;
        if (j === 1 && u < 0.8) return M.trim;
      } else {
        if (j === 2 && u > 0.55) return M.tail;
        if (j === 1 && s[2][1] - s[1][1] > 0 && u < 0.99) return M.trim;
        if (o.tailBar && j === 2) return M.tail;
      }
      return M.paint;
    }, () => [0, 0.5, 0]);
    const y = lerp(s[1][1], s[2][1], 0.8);
    b.plate(0, y + (d > 0 ? 0.08 : -0.04), ze + d * (bulge + 0.02), 0.5, 0.13, { ...M.white, map: { axis: 'x', region: regions.plate, a0: -0.25, a1: 0.25, y0: y + (d > 0 ? 0.015 : -0.105), y1: y + (d > 0 ? 0.145 : 0.025) } }, d);
    if (d < 0) b.box(-0.12, 0.12, s[3][1] - 0.02, s[3][1] + 0.03, ze - bulge - 0.025, ze - bulge + 0.02, M.chrome);
  }

  // greenhouse
  const G = o.house; // [z, roof height, belt half width, roof half width]
  const gs = ([z, h, wb, wt], bow) => {
    const y0 = top(z) - 0.015, hh = Math.max(0.004, h - y0), k = Math.min(1, hh / 0.35);
    const x1 = lerp(wb, wt, k), q = (x, y) => [x, y, z + bow * (1 - (x / wb) ** 2)];
    return Builder.mirror([q(wb, y0), q(lerp(wb, x1, 0.1), y0 + hh * 0.08), q(lerp(wb, x1, 0.86), y0 + hh * 0.84), q(x1, y0 + hh * 0.93), q(x1 * 0.9, y0 + hh * 0.995), q(x1 * 0.5, y0 + hh + 0.025 * k), q(0, y0 + hh + 0.034 * k)]);
  };
  const ks = G.kinds; // per interval: w windshield, g side glass, p pillar, r rear glass, b paint
  b.grid(G.st.map((q, i) => gs(q, i <= G.front ? -0.1 : i >= G.back ? 0.08 : 0)), (i, j) => {
    const k = j < 6 ? j : 11 - j, t = ks[i];
    if (k === 0) return M.trim;
    if (t === 'w' || t === 'r') return k >= 3 ? M.glass : k === 1 ? (t === 'w' ? M.glass : M.paint) : M.paint;
    if (k === 1) return t === 'g' ? M.glass : t === 'p' ? M.trim : M.paint;
    if (o.sunroof && k >= 4 && t === 'g') return M.glass;
    return M.paint;
  }, (i) => [0, 0.7, clamp(G.st[i][0], -0.6, 0.9)]);

  // details: underbody, mirrors, handles, exhaust, wipers
  b.box(-hw * 0.72, hw * 0.72, o.clear - 0.03, Math.min(0.72, o.belt - 0.2), z0 + 0.2, z1 - 0.2, M.under);
  for (const s of [-1, 1]) {
    for (const w of wheels) b.wheel4(s, s * (hw - 0.03), w, r, o.tw || 0.22, 18, o.spokes || 5);
    b.ellipsoid([s * (hw + 0.09), o.belt + 0.09, o.cowl + 0.52], [0.105, 0.072, 0.07], M.paint, 8, 5);
    b.box(s > 0 ? hw - 0.1 : -hw - 0.04, s > 0 ? hw + 0.04 : -hw + 0.1, o.belt + 0.03, o.belt + 0.06, o.cowl + 0.5, o.cowl + 0.56, M.trim);
    for (const hz of o.handles) b.box(s * (hw - 0.005) - 0.018, s * (hw - 0.005) + 0.018, o.belt - 0.14, o.belt - 0.11, hz, hz + 0.17, M.chrome);
    b.tube([s * hw * 0.55, o.clear + 0.06, z1 - 0.3], [s * hw * 0.55, o.clear + 0.06, z1 + 0.05], 0.035, 0.038, M.chrome, 7);
  }
  if (o.rails) for (const s of [-1, 1]) b.tube([s * o.rails[0], o.rails[1], o.rails[2]], [s * o.rails[0], o.rails[1], o.rails[3]], 0.022, 0.022, M.steel, 5);
  o.extra?.(b);
  const hy = lerp(base(z0), top(z0), 0.6), ty = lerp(base(z1), top(z1), 0.6);
  return { geo: b.build(), L: L + 0.16, W, wb: wr - wf, r, head: [hw * 0.72, hy, z0 - 0.06], tail: [hw * 0.72, ty, z1 + 0.05], H: o.H || 1.45, bar: o.bar };
}

const sedanSpec = (x = {}) => car({
  L: 4.72, W: 1.84, r: 0.335, fo: 0.9, ro: 1.02, clear: 0.2, nose: 0.75, hood: 0.83, cowl: -0.98, cowlH: 0.93, belt: 0.95, backZ: 1.55, deck: 0.99, tailH: 0.95,
  grille: 0.42, handles: [0.12, 1.02], tailBar: true,
  house: { front: 2, back: 8, kinds: 'wwgpgpgrr', st: [[-1.0, 0.94, 0.8, 0.8], [-0.6, 1.2, 0.8, 0.66], [-0.22, 1.4, 0.8, 0.59], [0.3, 1.445, 0.81, 0.6], [0.38, 1.446, 0.81, 0.6], [0.98, 1.4, 0.8, 0.59], [1.05, 1.39, 0.8, 0.585], [1.12, 1.375, 0.79, 0.58], [1.5, 1.2, 0.77, 0.62], [1.86, 1.0, 0.74, 0.7]] }, ...x,
});
const suv = () => car({
  L: 4.75, W: 1.94, r: 0.385, tw: 0.25, fo: 0.92, ro: 0.95, clear: 0.27, nose: 0.97, hood: 1.05, cowl: -1.0, cowlH: 1.1, belt: 1.1, backZ: 1.9, deck: 1.1, tailH: 1.06,
  grille: 0.5, handles: [0.1, 1.0], cladding: true, spokes: 6, H: 1.72, rails: [0.6, 1.71, -0.1, 1.7],
  house: { front: 2, back: 8, kinds: 'wwgpgpgpr', st: [[-1.02, 1.1, 0.86, 0.86], [-0.7, 1.37, 0.86, 0.75], [-0.38, 1.6, 0.86, 0.68], [0.24, 1.69, 0.87, 0.69], [0.34, 1.695, 0.87, 0.69], [1.08, 1.69, 0.87, 0.69], [1.18, 1.685, 0.87, 0.69], [1.78, 1.65, 0.85, 0.67], [1.95, 1.62, 0.84, 0.66], [2.27, 1.1, 0.8, 0.76]] },
});
const hatch = () => car({
  L: 4.02, W: 1.77, r: 0.31, tw: 0.2, fo: 0.8, ro: 0.68, clear: 0.19, nose: 0.79, hood: 0.88, cowl: -0.88, cowlH: 0.97, belt: 0.98, backZ: 1.6, deck: 1.0, tailH: 0.96,
  grille: 0.34, handles: [0.16, 0.98], spokes: 7, H: 1.5, sunroof: true,
  house: { front: 2, back: 7, kinds: 'wwgpgppr', st: [[-0.9, 0.97, 0.77, 0.77], [-0.56, 1.24, 0.77, 0.66], [-0.22, 1.43, 0.77, 0.59], [0.34, 1.49, 0.78, 0.6], [0.42, 1.49, 0.78, 0.6], [1.1, 1.45, 0.77, 0.59], [1.35, 1.42, 0.76, 0.58], [1.55, 1.38, 0.75, 0.57], [1.93, 0.98, 0.73, 0.68]] },
});
const pickup = () => car({
  L: 5.4, W: 1.96, r: 0.4, tw: 0.26, fo: 0.98, ro: 1.2, clear: 0.33, nose: 1.07, hood: 1.13, cowl: -1.14, cowlH: 1.16, belt: 1.17, backZ: 1.1, deck: 1.17, tailH: 1.16,
  grille: 0.56, handles: [-0.1, 0.62], cladding: true, spokes: 6, H: 1.82, bed: [1.12, 2.62],
  house: { front: 2, back: 8, kinds: 'wwgpgpr', st: [[-1.16, 1.16, 0.87, 0.87], [-0.82, 1.47, 0.87, 0.76], [-0.5, 1.7, 0.87, 0.69], [0.12, 1.78, 0.88, 0.7], [0.22, 1.78, 0.88, 0.7], [0.78, 1.77, 0.88, 0.7], [0.92, 1.76, 0.87, 0.69], [1.08, 1.17, 0.85, 0.82]] },
});
const taxi = () => sedanSpec({
  livery: { region: regions.taxi, a0: -0.75, a1: 1.05, y0: 0.4, y1: 0.93 },
  extra: (b) => b.box(-0.3, 0.3, 1.45, 1.63, 0.02, 0.16, { ...mat('#ffffff', 0.4, 0, { l: 7 }), map: { axis: 'x', region: regions.sign, a0: -0.28, a1: 0.28, y0: 1.475, y1: 1.62 } }),
});
const police = () => sedanSpec({
  livery: { region: regions.police, a0: -1.05, a1: 1.15, y0: 0.36, y1: 0.95 }, hoodMat: { ...M.paint, c: mat('#0b2a86').c }, bar: [0.42, 1.58, 0.25],
  extra: (b) => {
    b.box(-0.6, 0.6, 1.47, 1.51, 0.12, 0.38, M.trim);
    b.box(-0.6, -0.12, 1.51, 1.62, 0.11, 0.39, M.red, 0.025); b.box(0.12, 0.6, 1.51, 1.62, 0.11, 0.39, M.blue, 0.025);
    b.box(-0.12, 0.12, 1.51, 1.6, 0.13, 0.37, M.white);
    // push bar
    for (const s of [-1, 1]) b.tube([s * 0.3, 0.3, -2.55], [s * 0.3, 0.72, -2.52], 0.03, 0.03, M.trim, 6);
    b.tube([-0.5, 0.68, -2.54], [0.5, 0.68, -2.54], 0.03, 0.03, M.trim, 6); b.tube([-0.5, 0.42, -2.55], [0.5, 0.42, -2.55], 0.03, 0.03, M.trim, 6);
    b.box(-0.42, -0.3, 0.55, 0.62, -2.58, -2.5, M.red); b.box(0.3, 0.42, 0.55, 0.62, -2.58, -2.5, M.blue);
    b.tube([0.4, 1.0, 1.95], [0.42, 1.75, 2.15], 0.008, 0.005, M.trim, 4);
  },
});

// ---- boxy vehicles ----------------------------------------------------------------------------
// o: z0,z1,W,rows [[heightLow..]], top(z), wheels, matFn(row, p, d) with d = 0 side/top, -1 front, 1 rear
function shell(b, o) {
  const hw = o.W / 2, Ra = o.r + 0.09, w = o.wheels || [];
  const Z = stationsFor(o.z0, o.z1, w, Ra, o.extra || []);
  const e = o.round ?? 0.16, n = o.rows.length;
  const section = (z) => {
    const a = clamp((z - o.z0) / 0.45, 0, 1), q = clamp((o.z1 - z) / 0.3, 0, 1);
    const wz = hw - (o.nose ?? 0.1) * (1 - a) ** 2.2 - (o.tail ?? 0.05) * (1 - q) ** 2.2;
    const T = o.top ? o.top(z) : o.rows[n - 1], low = archY(z, w, o.r, Ra, o.rows[0]);
    const s = o.rows.map((y, i) => [i === 0 ? wz * 0.975 : wz - (o.lean || 0) * Math.max(0, y - 1.1), Math.min(Math.max(y, low), T - e)]);
    const x = s[n - 1][0];
    s.push([x - e * 0.12, T - e * 0.6], [x - e * 0.45, T - e * 0.16], [x - e, T], [x * 0.4, T + 0.02], [0, T + 0.025]);
    return Builder.mirror(s.map(([x1, y]) => [x1, y, z]));
  };
  const C = section(0).length, half = (C - 1) / 2;
  b.grid(Z.map(section), (i, j, p) => o.mat(j < half ? j : C - 2 - j, p, 0), (i) => [0, (o.rows[0] + o.rows[n - 1]) / 2, clamp(Z[i], o.z0 + 0.6, o.z1 - 0.6)]);
  for (const d of [-1, 1]) {
    const ze = d < 0 ? o.z0 : o.z1, s = section(ze).slice(0, half + 1), K = 8, bow = d < 0 ? (o.bow ?? 0.12) : 0.02;
    b.grid(s.map((q) => Array.from({ length: K + 1 }, (_, i) => { const u = i / K * 2 - 1; return [q[0] * u, q[1], ze + d * bow * (1 - u * u)]; })), (j, i, p) => o.mat(j, p, d, Math.abs((i + 0.5) / K * 2 - 1)), () => [0, 1, (o.z0 + o.z1) / 2]);
  }
}

const van = () => {
  const b = new Builder(), z0 = -2.75, z1 = 2.75, r = 0.35, W = 2.02, wheels = [-1.78, 1.72];
  const topY = (z) => curve([[-2.75, 1.02], [-2.45, 1.14], [-2.05, 1.32], [-1.25, 2.28], [-0.95, 2.4], [2.75, 2.42]], z);
  const map = { region: regions.van, a0: -0.5, a1: 2.5, y0: 1.15, y1: 1.95 };
  // the windshield is the sloped part of the roof line; side glass sits on the front doors
  shell(b, { z0, z1, W, r, wheels, rows: [0.28, 0.62, 0.92, 1.18, 1.32, 1.95, 2.3], top: topY, lean: 0.07, nose: 0.2, round: 0.13, extra: [-2.05, -1.65, -1.25, -0.95, -0.55, 2.5],
    mat: (j, p, d, u) => {
      if (j === 0) return M.trim;
      if (d < 0) return j === 1 ? (u > 0.6 ? M.head : M.trim) : j === 2 ? (u > 0.6 ? M.head : M.trim) : M.paint;
      if (d > 0) return (j === 2 || j === 3) && u > 0.75 ? M.tail : j === 4 && u < 0.7 ? M.glass : M.paint;
      if (j >= 6 && p[2] > -2.05 && p[2] < -1.1) return j >= 8 ? M.glass : M.paint;
      if (p[2] < -2.4 && j === 2) return M.head;
      if (j === 4 && p[2] > -1.9 && p[2] < -0.6) return M.glass;
      if (j === 3 && p[2] > -1.4 && p[2] < -0.6) return M.glass;
      if (p[2] > 2.5 && (j === 2 || j === 3)) return M.tail;
      if (p[2] > -0.5 && p[2] < 2.5 && j === 4) return { ...M.paint, map };
      return M.paint;
    } });
  b.box(-0.72, 0.72, 0.22, 0.75, z0 + 0.2, z1 - 0.15, M.under);
  for (const s of [-1, 1]) {
    for (const w of wheels) b.wheel4(s, s * (W / 2 - 0.03), w, r, 0.22, 18, 6, M.steel);
    b.box(s > 0 ? 1.0 : -1.24, s > 0 ? 1.24 : -1.0, 1.28, 1.62, -1.62, -1.5, M.trim, 0.03);
  }
  b.plate(0, 0.62, z0 - 0.15, 0.5, 0.13, M.white, -1); b.plate(0, 0.72, z1 + 0.04, 0.5, 0.13, M.white, 1);
  return { geo: b.build(), L: 5.7, W, wb: 3.5, r, head: [0.76, 0.76, z0 - 0.05], tail: [0.9, 1.05, z1 + 0.05], H: 2.4 };
};

const bus = () => {
  const b = new Builder(), z0 = -5.9, z1 = 5.9, r = 0.48, W = 2.52, wheels = [-3.3, 2.85];
  const map = { region: regions.bus, a0: -4.8, a1: 4.8, y0: 0.72, y1: 1.32 };
  const pillars = []; for (let z = -4.7; z < 5.4; z += 1.45) pillars.push(z - 0.05, z + 0.05);
  const isP = (z) => pillars.some((q, i) => i % 2 === 0 && z > q - 0.001 && z < pillars[i + 1] + 0.001);
  shell(b, { z0, z1, W, r, wheels, rows: [0.34, 0.7, 1.32, 1.42, 2.35, 2.62, 2.95], round: 0.2, nose: 0.13, bow: 0.16, extra: pillars,
    mat: (j, p, d, u) => {
      if (j === 0) return M.trim;
      if (d < 0) return j === 1 ? (u > 0.6 ? M.head : M.paint) : j === 2 || j === 3 ? M.glass : j === 4 ? M.trim : M.paint;
      if (d > 0) return j === 1 ? (u > 0.75 ? M.tail : M.trim) : j === 3 ? M.busGlass : M.paint;
      if (j === 3 || (j === 2)) return isP(p[2]) ? M.trim : M.busGlass;
      if (j === 1 && p[2] > -4.8 && p[2] < 4.8) return { ...M.paint, map };
      return M.paint;
    } });
  b.box(-0.9, 0.9, 0.3, 0.95, z0 + 0.3, z1 - 0.3, M.under);
  b.box(-0.85, 0.85, 2.93, 3.2, 0.6, 3.4, M.white, 0.08);
  for (const s of [-1, 1]) {
    for (const w of wheels) b.wheel4(s, s * (W / 2 - 0.03), w, r, 0.3, 20, 8, M.steel);
    b.box(s > 0 ? 1.24 : -1.46, s > 0 ? 1.46 : -1.24, 1.75, 2.25, z0 - 0.22, z0 - 0.08, M.trim, 0.03);
  }
  return { geo: b.build(), L: 12.1, W, wb: 6.15, r, head: [0.95, 0.85, z0 - 0.06], tail: [1.05, 1.0, z1 + 0.05], H: 3 };
};

function cab(b, z0, len, W, roof, r) {
  shell(b, { z0, z1: z0 + len, W, r, wheels: [z0 + 1.38], rows: [0.5, 0.82, 1.25, 1.72, 2.62, 2.9, roof - 0.25], top: (z) => roof - 0.28 * (1 - clamp((z - z0) / 1.1, 0, 1)) ** 2, round: 0.18, nose: 0.12, bow: 0.12, extra: [z0 + 0.3, z0 + 0.42, z0 + 1.35],
    mat: (j, p, d, u) => {
      if (j === 0) return M.trim;
      if (d < 0) return j === 1 ? (u > 0.62 ? M.head : M.trim) : j === 2 ? (u < 0.8 ? M.trim : M.paint) : j === 3 ? M.glass : M.paint;
      if (d > 0) return M.paint;
      if (j === 3) return p[2] < z0 + 0.3 ? M.paint : p[2] < z0 + 1.35 ? M.glass : M.paint;
      return M.paint;
    } });
  b.box(-0.45, 0.45, 1.6, 1.66, z0 - 0.14, z0 - 0.08, M.chrome);
  b.box(-1.0, 1.0, 2.66, 2.72, z0 - 0.3, z0 - 0.02, M.trim); // sun visor
  for (const s of [-1, 1]) { b.box(s > 0 ? 1.28 : -1.52, s > 0 ? 1.52 : -1.28, 1.8, 2.5, z0 + 0.06, z0 + 0.18, M.trim, 0.04); b.box(s * 1.2 - 0.12, s * 1.2 + 0.12, 2.52, 2.56, z0 + 0.08, z0 + 0.14, M.trim); }
}

const tractor = () => {
  const b = new Builder(), z0 = -3.0, r = 0.5, W = 2.5;
  cab(b, z0, 2.35, W, 3.6, r);
  b.box(-0.45, 0.45, 0.62, 0.92, -1.2, 3.0, M.steel); b.box(-0.6, 0.6, 0.92, 1.12, 1.2, 2.3, M.trim);
  b.box(-0.95, 0.95, 0.4, 0.75, z0 + 0.3, z0 + 2.2, M.under);
  for (const s of [-1, 1]) {
    b.wheel4(s, s * 1.22, z0 + 1.38, r, 0.3, 20, 8, M.steel);
    b.wheel4(s, s * 1.22, 2.05, r, 0.56, 20, 8, M.steel);
    b.tube([s * 0.88, 0.75, -0.45], [s * 0.88, 0.75, 1.1], 0.33, 0.33, M.chrome, 14);
    b.tube([s * 1.0, 1.0, -0.5], [s * 1.0, 3.5, -0.5], 0.07, 0.07, M.chrome, 8);
    b.box(s > 0 ? 0.62 : -1.24, s > 0 ? 1.24 : -0.62, 1.06, 1.1, 1.5, 2.65, M.trim);
    b.box(s * 0.9 - 0.18, s * 0.9 + 0.18, 0.72, 0.86, 2.96, 3.02, M.tail);
  }
  return { geo: b.build(), L: 6.1, W, wb: 3.67, r, head: [0.95, 0.72, z0 - 0.06], tail: [0.9, 0.8, 3.05], H: 3.6 };
};

const trailer = () => {
  const b = new Builder(), z0 = -6.6, z1 = 6.6, r = 0.48, W = 2.54;
  const map = { region: regions.trailer, a0: -5.2, a1: 5.2, y0: 1.5, y1: 3.75 };
  const x = W / 2;
  // one large panel per side so the livery stays crisp, framed by rails
  for (const s of [-1, 1]) {
    b.grid([[[s * x, 1.2, z0 + 0.1], [s * x, 3.9, z0 + 0.1]], [[s * x, 1.2, -5.2], [s * x, 3.9, -5.2]], [[s * x, 1.2, 5.2], [s * x, 3.9, 5.2]], [[s * x, 1.2, z1 - 0.1], [s * x, 3.9, z1 - 0.1]]].map((c) => { const [q, t] = c; return [q, [q[0], 1.5, q[2]], [q[0], 3.75, q[2]], t]; }), (i, j) => (i === 1 && j === 1 ? { ...M.paint, map } : M.paint), () => [0, 2, 0], true);
    b.box(s * x - 0.03, s * x + 0.03, 1.08, 1.22, z0, z1, M.steel); b.box(s * x - 0.03, s * x + 0.03, 3.88, 4.0, z0, z1, M.steel);
    for (const z of [z0 + 0.05, z1 - 0.05]) b.box(s * x - 0.03, s * x + 0.03, 1.1, 4.0, z - 0.06, z + 0.06, M.steel);
    b.box(s * 1.18 - 0.02, s * 1.18 + 0.02, 0.45, 1.02, -3.2, 2.0, M.paintDark);
    for (const z of [2.75, 3.95, 5.15]) b.wheel4(s, s * 1.23, z, r, 0.34, 18, 6, M.steel);
    b.box(s * 0.95 - 0.24, s * 0.95 + 0.24, 0.82, 0.98, z1 + 0.0, z1 + 0.05, M.tail);
    b.box(s * 1.15 - 0.07, s * 1.15 + 0.07, 3.84, 3.92, z1 + 0.0, z1 + 0.04, M.tail);
    for (let z = -5; z < 6; z += 2.5) b.box(s * x - 0.045, s * x + 0.045, 1.12, 1.18, z, z + 0.12, s > 0 ? M.indR : M.indL);
    b.box(s * 0.6 - 0.05, s * 0.6 + 0.05, 0.1, 1.05, -3.9, -3.75, M.steel);
    b.tube([s * 0.4, 1.15, z1 + 0.05], [s * 0.4, 3.85, z1 + 0.05], 0.025, 0.025, M.chrome, 5);
  }
  b.box(-x + 0.02, x - 0.02, 1.15, 3.97, z0, z1, M.paint);
  b.box(-0.5, 0.5, 0.8, 1.12, z0 + 0.6, z1 - 0.3, M.under);
  b.box(-1.15, 1.15, 0.5, 0.62, z1 - 0.25, z1 - 0.15, M.steel);
  b.box(-0.02, 0.02, 1.2, 3.9, z1, z1 + 0.02, M.trim);
  b.box(-0.8, 0.8, 2.3, 3.5, z0 - 0.42, z0, M.white, 0.08); // reefer unit
  return { geo: b.build(), L: 13.4, W, wb: 7, r, head: null, tail: [0.95, 0.9, z1 + 0.09], H: 4 };
};

const boxtruck = () => {
  const b = new Builder(), z0 = -3.8, z1 = 3.8, r = 0.44, W = 2.4;
  cab(b, z0, 2.0, 2.3, 2.95, r);
  b.box(-W / 2, W / 2, 1.0, 3.35, -1.65, z1, M.white, 0.07);
  b.box(-0.45, 0.45, 0.6, 1.0, -2, z1 - 0.1, M.under);
  b.box(-0.9, 0.9, 0.4, 0.7, z0 + 0.3, z0 + 1.9, M.under);
  for (const s of [-1, 1]) {
    b.wheel4(s, s * 1.12, z0 + 1.38, r, 0.26, 18, 6, M.steel); b.wheel4(s, s * 1.16, 2.1, r, 0.5, 18, 6, M.steel);
    b.box(s * 0.95 - 0.16, s * 0.95 + 0.16, 0.78, 0.95, z1 - 0.02, z1 + 0.05, M.tail);
    b.box(s * 1.12 - 0.02, s * 1.12 + 0.02, 0.55, 0.95, -1.4, 1.3, M.paintDark);
    b.box(s * 1.21 - 0.01, s * 1.21 + 0.01, 1.5, 1.75, -1.5, z1 - 0.2, M.paint);
  }
  return { geo: b.build(), L: 7.9, W, wb: 4.52, r, head: [0.85, 0.72, z0 - 0.06], tail: [0.95, 0.86, z1 + 0.08], H: 3.35 };
};

// ---- motorcycle with rider --------------------------------------------------------------------
const moto = () => {
  const b = new Builder(), r = 0.31, zf = -0.72, zr = 0.7;
  const jacket = mat('#1a1c20', 0.7), jeans = mat('#1c2636', 0.85), boot = mat('#0c0c0c', 0.6), glove = mat('#111', 0.7);
  for (const [z, w] of [[zf, 0.12], [zr, 0.18]]) { b.wheel4(1, w / 2, z, r, w / 2, 18, 5, M.rimDark); b.wheel4(-1, -w / 2, z, r, w / 2, 18, 5, M.rimDark); }
  const sec = (z, w, y0, y1) => { const m = (y0 + y1) / 2, h = (y1 - y0) / 2; return Array.from({ length: 13 }, (_, i) => { const a = i % 12 / 12 * 6.2832; return [Math.cos(a) * w, m + Math.sin(a) * h, z]; }); };
  // fairing, tank and tail in one smooth loft
  b.grid([sec(-1.0, 0.03, 0.8, 0.9), sec(-0.94, 0.13, 0.72, 1.0), sec(-0.75, 0.2, 0.62, 1.1), sec(-0.45, 0.23, 0.4, 1.05), sec(-0.15, 0.2, 0.32, 1.03), sec(0.12, 0.16, 0.34, 0.9), sec(0.4, 0.15, 0.62, 0.84), sec(0.75, 0.11, 0.78, 0.95), sec(1.02, 0.04, 0.9, 1.0)], (i, j, p) => (p[2] < -0.93 ? M.head : p[2] > 0.95 ? M.tail : i === 2 && p[1] > 0.98 ? M.glass : p[1] < 0.5 ? M.trim : M.paint), (i) => [0, 0.8, [-0.8, -0.8, -0.7, -0.45, -0.15, 0.12, 0.4, 0.7, 0.8][i]]);
  b.box(-0.17, 0.17, 0.25, 0.6, -0.35, 0.25, M.steel, 0.05);
  b.box(-0.14, 0.14, 0.86, 0.95, 0.15, 0.75, M.trim, 0.04);
  for (const s of [-1, 1]) {
    b.tube([s * 0.09, r, zf], [s * 0.1, 0.92, -0.5], 0.028, 0.03, M.chrome, 7);
    b.tube([s * 0.08, r, zr], [s * 0.1, 0.45, 0.15], 0.03, 0.04, M.steel, 6);
    b.tube([s * 0.1, 1.0, -0.5], [s * 0.34, 0.99, -0.42], 0.016, 0.016, M.trim, 6);
    b.box(s * 0.36 - 0.06, s * 0.36 + 0.06, 1.16, 1.24, -0.62, -0.59, M.trim); b.tube([s * 0.22, 1.04, -0.62], [s * 0.34, 1.18, -0.6], 0.01, 0.01, M.trim, 4);
    b.tube([s * 0.13, 0.95, 0.34], [s * 0.25, 0.78, -0.08], 0.1, 0.075, jeans, 9); // thigh
    b.tube([s * 0.25, 0.78, -0.08], [s * 0.2, 0.38, 0.22], 0.075, 0.05, jeans, 9);
    b.ellipsoid([s * 0.25, 0.78, -0.08], [0.08, 0.08, 0.08], jeans, 8, 6);
    b.ellipsoid([s * 0.2, 0.34, 0.16], [0.05, 0.05, 0.14], boot, 8, 5);
    b.tube([s * 0.2, 1.42, 0.02], [s * 0.34, 1.16, -0.16], 0.065, 0.05, jacket, 8); // arms
    b.tube([s * 0.34, 1.16, -0.16], [s * 0.31, 1.02, -0.43], 0.05, 0.036, jacket, 8);
    b.ellipsoid([s * 0.34, 1.16, -0.16], [0.052, 0.052, 0.052], jacket, 7, 5);
    b.ellipsoid([s * 0.2, 1.42, 0.03], [0.085, 0.08, 0.08], jacket, 8, 6);
    b.ellipsoid([s * 0.31, 1.02, -0.43], [0.04, 0.045, 0.05], glove, 7, 5);
  }
  b.tube([0.17, 0.4, 0.1], [0.2, 0.62, 0.85], 0.04, 0.055, M.chrome, 9);
  const tor = (c, w, d) => Array.from({ length: 13 }, (_, i) => { const a = i % 12 / 12 * 6.2832; return [Math.cos(a) * w, c[0] + Math.sin(a) * d * 0.45, c[1] + Math.sin(a) * d]; });
  b.grid([tor([0.92, 0.36], 0.15, 0.13), tor([1.1, 0.3], 0.16, 0.125), tor([1.3, 0.16], 0.2, 0.135), tor([1.43, 0.05], 0.18, 0.11), tor([1.51, -0.01], 0.07, 0.06)], () => jacket, (i) => [0, [0.92, 1.1, 1.3, 1.43, 1.5][i], [0.36, 0.3, 0.16, 0.05, 0][i]]);
  b.ellipsoid([0, 1.63, -0.07], [0.13, 0.145, 0.155], M.paint, 14, 10, (p) => (p[2] < -0.14 && p[1] > 1.58 && p[1] < 1.7 ? M.glass : M.paint));
  b.plate(0, 0.72, 1.0, 0.2, 0.14, M.white, 1);
  return { geo: b.build(), L: 2.2, W: 0.75, wb: 1.42, r, head: [0, 0.86, -1.02], tail: [0, 0.95, 1.05], H: 1.75 };
};

// ---- helicopter --------------------------------------------------------------------------------
// origin at the cabin centre; news = rounder nose camera ball, police = searchlight + lightbar colours
const heli = (news) => {
  const b = new Builder();
  const map = news ? { region: regions.tv, a0: -1.0, a1: 2.0, y0: -0.6, y1: 0.35 } : { region: regions.heliPolice, a0: -1.0, a1: 2.0, y0: -0.55, y1: 0.2 };
  const S = [[-2.55, 0.05, -0.42, 0.1], [-2.42, 0.42, -0.4, 0.28], [-2.05, 0.68, -0.3, 0.52], [-1.5, 0.88, -0.14, 0.82], [-1.0, 0.95, -0.02, 0.98], [-0.2, 0.97, 0.02, 1.04], [0.6, 0.95, 0.02, 1.02], [1.3, 0.8, 0.08, 0.88], [2.0, 0.5, 0.28, 0.6], [2.6, 0.27, 0.46, 0.34], [4.2, 0.2, 0.56, 0.23], [6.1, 0.13, 0.68, 0.15], [6.2, 0.02, 0.7, 0.03]];
  const seg = 22;
  const ring = ([z, w, cy, h]) => Array.from({ length: seg + 1 }, (_, i) => { const a = i % seg / seg * 6.2832, c = Math.cos(a), s = Math.sin(a), q = 0.78; return [Math.sign(c) * Math.abs(c) ** q * w, cy + Math.sign(s) * Math.abs(s) ** q * h, z]; });
  const stripe = news ? { ...M.paint, c: mat('#c40d1e').c } : { ...M.paint, c: mat('#0b1c50').c };
  b.grid(S.map(ring), (i, j, p) => {
    const [x, y, z] = p;
    if (z < -1.25 && y > -0.12 - (z + 1.25) * -0.12 && Math.abs(x) > 0.05) return M.glass;
    if (z < -1.2 && y > -0.1) return M.trim;
    if (z > -1.1 && z < 0.7 && y > 0.32 && y < 0.8) return z > -0.25 && z < -0.15 ? M.trim : M.glass;
    if (z > -1.05 && z < 2.0 && y < 0.36 && y > -0.62 && Math.abs(x) > 0.3) return { ...M.paint, map };
    if (z > 2.6 || y < -0.62) return stripe;
    return M.paint;
  }, (i) => [0, S[i][2], S[i][0] < -2.3 ? -2 : S[i][0] > 6 ? 5.8 : S[i][0]]);
  // engine deck, mast, tail surfaces
  const deck = [[-0.7, 0.3, 1.02], [-0.3, 0.42, 1.32], [0.6, 0.42, 1.38], [1.4, 0.32, 1.2], [2.1, 0.12, 0.85]];
  b.grid(deck.map(([z, w, y]) => Builder.mirror([[w * 1.25, 0.7, z], [w, y - 0.12, z], [w * 0.6, y, z], [0, y + 0.02, z]])), (i, j) => (i === 0 ? M.trim : stripe), (i) => [0, 0.6, 0.6]);
  b.tube([0, 1.3, 0.1], [0, 1.82, 0.1], 0.09, 0.07, M.steel, 8);
  const fin = (pts, t) => { for (const s of [-1, 1]) b.grid([[[s * t, ...pts[0]], [s * t, ...pts[1]]], [[s * t, ...pts[3]], [s * t, ...pts[2]]]], () => stripe, () => [0, pts[0][0], pts[0][1]], true); };
  fin([[0.6, 5.5], [2.0, 6.35], [2.0, 6.85], [0.6, 6.3]], 0.035); fin([[0.6, 5.7], [0.05, 6.25], [0.05, 6.6], [0.6, 6.3]], 0.03);
  b.box(-1.15, 1.15, 0.6, 0.65, 4.7, 5.15, stripe);
  for (const s of [-1, 1]) {
    b.box(s * 1.15 - 0.02, s * 1.15 + 0.02, 0.4, 0.95, 4.65, 5.3, stripe);
    b.tube([s * 1.05, -1.42, -1.9], [s * 1.05, -1.42, 1.7], 0.05, 0.05, M.trim, 7); b.tube([s * 1.05, -1.42, -1.9], [s * 1.05, -1.22, -2.3], 0.05, 0.035, M.trim, 7);
    for (const z of [-1.0, 0.9]) b.tube([s * 1.05, -1.42, z], [s * 0.4, -0.7, z], 0.045, 0.045, M.trim, 6);
    b.box(s * 0.35 - 0.12, s * 0.35 + 0.12, 1.0, 1.18, 1.75, 2.2, M.steel); // exhausts
  }
  // tail rotor (spins about x) and main rotor (about y, driven by time)
  b.spin = [1.15, 6.35, 3];
  for (let i = 0; i < 4; i++) { const a = i / 4 * 6.2832, c = Math.cos(a), s = Math.sin(a); b.grid([[[0.16, 1.15 + s * 0.08 - c * 0.07, 6.35 + c * 0.08 + s * 0.07], [0.16, 1.15 + s * 0.85 - c * 0.07, 6.35 + c * 0.85 + s * 0.07]], [[0.16, 1.15 + s * 0.08 + c * 0.07, 6.35 + c * 0.08 - s * 0.07], [0.16, 1.15 + s * 0.85 + c * 0.07, 6.35 + c * 0.85 - s * 0.07]]], () => M.trim, () => [0, 1.15, 6.35], true); }
  b.spin = [0, 0.1, 2];
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * 6.2832, c = Math.cos(a), s = Math.sin(a);
    const q = (k, o, y) => [c * k - s * o, y, 0.1 + s * k + c * o];
    const m = (j) => (j > 0.5 ? M.white : M.trim);
    for (const [k0, k1, t] of [[0.2, 4.7, 0], [4.7, 5.1, 1]]) for (const y of [1.79, 1.83]) b.grid([[q(k0, -0.13, y), q(k1, -0.13, y - 0.02)], [q(k0, 0.13, y), q(k1, 0.13, y - 0.02)]], () => m(t), () => [0, 1.81, 0.1], true);
  }
  b.spin = [0, 0, 0];
  b.ellipsoid([0, 1.84, 0.1], [0.24, 0.1, 0.24], M.steel, 10, 5);
  if (news) { b.ellipsoid([0.0, -0.95, -1.75], [0.26, 0.26, 0.26], M.white, 12, 8, (p) => (p[2] < -1.92 ? M.glass : M.white)); b.tube([0, -0.75, -1.75], [0, -0.45, -1.75], 0.1, 0.12, M.trim, 8); }
  else { b.tube([0.55, -0.88, -1.35], [0.55, -0.95, -1.72], 0.2, 0.24, M.trim, 12, false); b.ellipsoid([0.55, -0.95, -1.7], [0.22, 0.22, 0.05], M.head, 12, 6); b.box(-0.35, -0.1, -0.98, -0.86, -0.4, -0.1, M.red); b.box(0.1, 0.35, -0.98, -0.86, -0.4, -0.1, M.blue); }
  return { geo: b.build(), L: 9, W: 2, wb: 2, r: 1 };
};

export const builders = { sedan: () => sedanSpec(), suv, hatch, pickup, van, tractor, trailer, boxtruck, bus, taxi, moto, police, heliPolice: () => heli(false), heliNews: () => heli(true) };
