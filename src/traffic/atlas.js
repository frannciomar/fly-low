// One atlas for every vehicle: a colour canvas and a mask canvas painted with the same strokes.
// Mask: red = surface class (0 matt, 0.5 body paint, 1 gloss: glass / lens / chrome; neighbours in this order blend cleanly), green = lamp (0.5 daylight LED or high brake light, 1 main lamp), blue = indicator or cabin light.
import * as THREE from 'three';

export const AW = 2048;
const L = { // [w, h]
  sedan: [2048, 170], hatch: [2048, 164], suv: [2048, 178], pickup: [2048, 178], coupe: [2048, 158], estate: [2048, 170],
  sedanG: [1022, 150], hatchG: [1022, 150], suvG: [1022, 156], pickupG: [1022, 156], coupeG: [1022, 146], estateG: [1022, 150],
  policeR: [680, 170], policeL: [680, 170], taxiR: [680, 170], taxiL: [680, 170],
  van: [1146, 150], vanT: [640, 150], vanG: [1400, 262], cabS: [642, 262], bus: [2048, 310], cabT: [1300, 400], busA: [240, 310], busB: [260, 310], moto: [740, 300],
  trailer: [1024, 224], container: [1022, 224], cargo: [780, 300], heliP: [1024, 242], heliN: [1022, 242], heliPL: [420, 242], heliNL: [420, 242], doors: [560, 242], plates: [200, 224], sign: [160, 44], dest: [250, 64],
};
for (let i = 0; i < 6; i++) L['wheel' + i] = [340, 170];
export const PLATES = 8;
export const px = {};
export let AH = 0;
{ // shelf packing, tallest first
  const E = Object.entries(L).sort((a, b) => b[1][1] - a[1][1] || b[1][0] - a[1][0]), S = [];
  for (const [k, [w, h]] of E) {
    let s = S.find((q) => q.x + w <= AW && h <= q.h);
    if (!s) { s = { x: 0, y: AH, h: h + 2 }; AH += h + 2; S.push(s); }
    px[k] = [s.x, s.y, w, h]; s.x += w + 2;
  }
}
const used = AH; AH = 4096;
if (used > AH) console.warn('vehicle atlas overflow', used);
export const atlasUse = used;
// [u0, v0, u1, v1], v up; inset avoids bleeding
export const regions = Object.fromEntries(Object.entries(px).map(([k, [x, y, w, h]]) => [k, [(x + 3) / AW, 1 - (y + h - 3) / AH, (x + w - 3) / AW, 1 - (y + 3) / AH]]));

const FONT = '"Helvetica Neue", Arial, sans-serif';
const densify = (P, closed, step = 0.05) => { const o = []; for (let i = 0; i < P.length - (closed ? 0 : 1); i++) { const a = P[i], b = P[(i + 1) % P.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 0; k < n; k++) o.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } if (!closed) o.push(P[P.length - 1]); return o; };
// polygon with rounded corners, radius in metres
export function round(P, r) {
  const o = [], n = P.length;
  P.forEach((p, i) => {
    const a = P[(i + n - 1) % n], b = P[(i + 1) % n], q = p[2] ?? r, la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), d = Math.min(q, la * 0.48, lb * 0.48);
    if (d < 1e-4) { o.push([p[0], p[1]]); return; }
    const s = [p[0] + (a[0] - p[0]) * d / la, p[1] + (a[1] - p[1]) * d / la], e = [p[0] + (b[0] - p[0]) * d / lb, p[1] + (b[1] - p[1]) * d / lb];
    for (let k = 0; k <= 5; k++) { const t = k / 5, u = 1 - t; o.push([u * u * s[0] + 2 * u * t * p[0] + t * t * e[0], u * u * s[1] + 2 * u * t * p[1] + t * t * e[1]]); }
  });
  return o;
}
export const rect = (x0, y0, x1, y1, r = 0) => (r ? round([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], r) : [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
export const ell = (x, y, a, b = a, n = 22) => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * 6.2832) * a, y + Math.sin(i / n * 6.2832) * b]);

// style: c colour (or [top, bottom] gradient), k material (0 matt, 0.5 gloss, 1 paint), h lamp, i indicator, a opacity, mk false = leave the mask alone
export class Painter {
  constructor(g, m, scale) { this.g = g; this.m = m; this.k = scale; }
  // work inside a region; surf gives the metric frame, alt = a door panel repeated for the left side
  on(name, surf, alt = null) {
    const [x, y, w, h] = px[name]; this.name = name; this.S = surf; this.flip = alt ? alt.side > 0 : true;
    let ua = 0, ub = w, va = 0, vb = h;
    if (surf) { ua = alt ? surf.side(alt.z0, surf.yref ?? (surf.vmin + surf.vmax) / 2)[0] : 0; ub = alt ? surf.side(alt.z1, surf.yref ?? (surf.vmin + surf.vmax) / 2)[0] : surf.U; va = surf.vmin; vb = surf.vmax; }
    this.sx = (w - 6) / (ub - ua); this.sy = (h - 6) / (vb - va);
    this.X = (u) => x + 3 + (u - ua) * this.sx; this.Y = surf ? (v) => y + h - 3 - (v - va) * this.sy : (v) => y + v;
    if (!surf) { this.X = (u) => x + u; this.sx = this.sy = 1; }
    for (const c of [this.g, this.m]) { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); }
    return this;
  }
  off() { this.g.restore(); this.m.restore(); return this; }
  P(q, p) { const r = q ? this.S[q](p[0], p[1]) : p; return [this.X(r[0]), this.Y(r[1])]; }
  path(c, q, pts, closed) { const D = this.S && q !== null ? densify(pts, closed) : pts; c.beginPath(); D.forEach((p, i) => { const r = this.P(q, p); if (i) c.lineTo(r[0], r[1]); else c.moveTo(r[0], r[1]); }); if (closed) c.closePath(); return D; }
  mask(o) { const k = o.k ?? 1, c = k < 0.2 ? 0 : k <= 0.6 ? 255 : 128; return `rgb(${c},${Math.round((o.h || 0) * 255)},${Math.round((o.i || 0) * 255)})`; }
  col(o, pts, q) { if (!Array.isArray(o.c)) return o.c; let a = 1e9, b = -1e9; for (const p of pts) { const y = this.P(q, p)[1]; a = Math.min(a, y); b = Math.max(b, y); } const G = this.g.createLinearGradient(0, a, 0, b); o.c.forEach((c, i) => G.addColorStop(i / (o.c.length - 1), c)); return G; }
  fill(q, pts, o) {
    const g = this.g, m = this.m; g.globalAlpha = o.a ?? 1; this.path(g, q, pts, true);
    if (o.c) { g.fillStyle = this.col(o, pts, q); g.fill(); }
    if (o.mk !== false) { m.globalAlpha = 1; this.path(m, q, pts, true); m.fillStyle = this.mask(o); m.fill(); }
    g.globalAlpha = 1; return this;
  }
  line(q, pts, w, o, closed = false) {
    const g = this.g, m = this.m, lw = w * (this.S ? (this.sx + this.sy) / 2 * (q === 'cap' ? 0.45 : 1) : 1); g.globalAlpha = o.a ?? 1; g.lineWidth = lw; g.lineJoin = g.lineCap = m.lineJoin = m.lineCap = o.cap || 'round';
    this.path(g, q, pts, closed); g.strokeStyle = this.col(o, pts, q); g.stroke();
    if (o.mk !== false) { m.lineWidth = lw; this.path(m, q, pts, closed); m.strokeStyle = this.mask(o); m.stroke(); }
    g.globalAlpha = 1; return this;
  }
  // shut line: dark gap with a thin light edge
  gap(q, pts, w = 0.0085, closed = false) { this.line(q, pts, w * 2.4, { c: '#000', a: 0.16, mk: false }, closed); return this.line(q, pts, w, { c: '#0c0d0e', k: 0.1 }, closed); }
  // soft shading band between two heights (or stations), alpha from a to b
  shade(q, x0, y0, x1, y1, stops, vertical = true, col = '0,0,0') {
    const g = this.g, A = this.P(q, [x0, y0]), B = this.P(q, [x1, y1]), G = vertical ? g.createLinearGradient(0, B[1], 0, A[1]) : g.createLinearGradient(A[0], 0, B[0], 0);
    stops.forEach((a, i) => G.addColorStop(i / (stops.length - 1), `rgba(${col},${a})`)); g.fillStyle = G; g.fillRect(Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.abs(B[0] - A[0]), Math.abs(B[1] - A[1])); return this;
  }
  // text of height h metres centred on a projected point, reading correctly on the side being painted
  text(q, p, s, h, o, font = '800', maxW = 0) {
    const r = this.P(q, p);
    for (const [c, st] of [[this.g, o.c], [this.m, this.mask(o)]]) {
      c.save(); c.translate(r[0], r[1]); c.scale(this.S ? (this.flip ? -1 : 1) * this.sx / this.sy : 1, 1); c.font = `${font} ${h * this.sy * 1.38}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = st;
      if (o.ol && c === this.g) { c.lineWidth = o.ol * this.sy; c.strokeStyle = o.oc || '#fff'; c.lineJoin = 'round'; c.strokeText(s, 0, 0, maxW ? maxW * this.sy : undefined); }
      c.fillText(s, 0, 0, maxW ? maxW * this.sy : undefined); c.restore();
    }
    return this;
  }
}

// paints: [regionName, surface | null, function(painter), alt?]
export function createAtlas(renderer, paints, scale = 1) {
  if (typeof document === 'undefined') { const t = () => { const d = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); d.needsUpdate = true; return d; }; return { map: t(), mask: t() }; }
  const mk = () => { const c = document.createElement('canvas'); c.width = AW * scale; c.height = AH * scale; const g = c.getContext('2d', { alpha: false }); g.scale(scale, scale); return [c, g]; };
  const [c, g] = mk(), [d, m] = mk();
  g.fillStyle = '#fff'; g.fillRect(0, 0, AW, AH); m.fillStyle = 'rgb(128,0,0)'; m.fillRect(0, 0, AW, AH);
  const p = new Painter(g, m, scale);
  for (const [name, surf, f, alt] of paints) { p.on(name, surf, alt); f(p); p.off(); }
  const tex = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(scale < 1 ? 4 : 8, renderer?.capabilities?.getMaxAnisotropy?.() || 1); return t; };
  return { map: tex(c, true), mask: tex(d, false), canvas: c, maskCanvas: d };
}
