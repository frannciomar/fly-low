// Terrain shape, ground colour and scatter rules of the 12 biomes.
// d = metres beyond the asphalt edge, side = -1 left / +1 right, y = absolute world height.
import { road, route } from '../core/road.js';
import { STAGES } from '../config.js';
import { clamp, lerp, smooth, mod, noise, fbm, ridged, rgb } from './util.js';
import { reliefAt } from './relief.js';

export const EDGE = 2.4;          // terrain mesh starts here; the road mesh covers everything before
const C = (h) => rgb(h);

// ---- zones, all in absolute s ---------------------------------------------------------------
const zone = (s, period, a, b, f) => { const q = mod(s, period); return smooth(a, a + f, q) * (1 - smooth(b - f, b, q)); };
// 0..1: which side holds the valley (1 = right)
const valleyRight = (s, period, phase) => smooth(-0.12, 0.12, Math.sin((s / period + phase) * Math.PI * 2));

// bridges sit on crests of the road profile so the deck arches over the water
const BRIDGES = {
  coast_california: { every: 6, first: 2, len: 1000, kind: 'gate' },
  metro_ny: { every: 7, first: 3, len: 900, kind: 'stone' },
  brasil: { every: 7, first: 3, len: 800, kind: 'stay' },
};
export function bridgeAt(id, s) {
  const b = BRIDGES[id]; if (!b) return null;
  const k = Math.round((s + 190.3) / 1900), n = Math.round((k - b.first) / b.every) * b.every + b.first;
  return { c: 1900 * n - 190.3, len: b.len, kind: b.kind, period: b.every * 1900 };
}
const bridgeW = (id, s) => { const b = bridgeAt(id, s); return b ? 1 - smooth(b.len / 2 - 30, b.len / 2 + 25, Math.abs(s - b.c)) : 0; };

export const TUNNEL = { period: 9600, at: 5760, len: 576 };      // Norway
export const GALLERY = { period: 7680, at: 3840, len: 384 };     // Alps
const inBox = (s, z, pad = 0) => { const q = mod(s, z.period) - z.at; return q >= -pad && q <= z.len + pad; };
// tunnels: [period, [start, length], ...] in absolute metres, height of the mountain over the road. All open-country stages have them.
const TUNNELS = {
  serra: { H: 125, p: 12960, at: [[4320, 528], [9120, 744]] }, coast_rio: { H: 95, p: 12096, at: [[8160, 480], [10224, 600]] }, desert_atacama: { H: 105, p: 11520, at: [[1440, 480], [7200, 336]] },
  coast_california: { H: 85, p: 11400, at: [[6600, 504], [10008, 648]] }, fjord_norway: { H: 170, p: 9600, at: [[5760, 576], [1200, 1008]] }, alps_snow: { H: 150, p: 7680, at: [[6336, 528]] }, egypt: { H: 48, p: 11000, at: [[7600, 312]] },
  himalaya: { H: 180, p: 10560, at: [[2400, 408], [7680, 600]] }, japan: { H: 85, p: 9600, at: [[8400, 624], [1800, 456]] }, brasil: { H: 62, p: 13300, at: [[9000, 480], [1500, 360]] },
};
const SPAN = {}; // starts sit on multiples of 24 m, a row of every terrain mesh
function bore(id, j, k) {
  const t = TUNNELS[id], key = id + j + ':' + k; if (key in SPAN) return SPAN[key];
  const a = Math.round((k * t.p + t.at[j][0]) / 24) * 24, len = t.at[j][1], i = STAGES.findIndex((q) => q.biome === id), st = route.starts[i] + Math.floor(a / route.total) * route.total;
  const ok = a > st + (i ? 2000 : 15600) && a + len < st + STAGES[i].km * 1000 * (id === 'japan' ? 0.48 : 1) - 2400; return SPAN[key] = ok ? { id, a, b: a + len, len, H: t.H } : null;
}
export function tunnelSpan(id, s, pad = 0) {
  const t = TUNNELS[id]; if (!t) return null;
  for (let j = 0; j < t.at.length; j++) { const q = t.at[j], b = bore(id, j, Math.round((s - q[0] - q[1] / 2) / t.p)); if (b && s >= b.a - pad && s <= b.b + pad) return b; }
  return null;
}
export function nextTunnel(id, s) { // first one that ends after s
  const t = TUNNELS[id]; let n = null; if (t) t.at.forEach((q, j) => { const k = Math.floor((s - q[0]) / t.p); for (const e of [-1, 0, 1, 2]) { const b = bore(id, j, k + e); if (b && b.b > s && (!n || b.a < n.a)) n = b; } }); return n;
}
export const tunnelAt = (id, s, pad = 0) => !!tunnelSpan(id, s, pad);
// what shelters the road at s: [start, end] of a tunnel or gallery, or null (rain and snow stop there)
export function roofAt(s, pad = 0) {
  const id = route.at(s).stage.biome, t = tunnelSpan(id, s, pad); if (t) return [t.a, t.b];
  if (id === 'alps_snow' && inBox(s, GALLERY, pad)) { const a = s - (mod(s + pad, GALLERY.period) - pad - GALLERY.at); return [a, a + GALLERY.len]; } return null;
}
// the mountain a tunnel goes through, height over the road at `lat` metres from the centre line
export function massif(r, lat) {
  const d = Math.abs(lat) - r.half, p = r.tp + clamp(d - 9, 0, 130) * 0.8, T = p < 0 ? 13 + p * 1.5 : 13 + 4 * smooth(0, 30, p) + r.tn.H * Math.pow(smooth(0, 330, p), 0.85), ac = smooth(110, 540, d);
  const n = ridged(r.s / 210 + 3, lat / 190 + 1) - 0.42, n2 = noise(r.s / 23, lat / 19 + 40) - 0.5, n3 = noise(r.s / 7.3, lat / 6.7 + 9) - 0.5;
  const y = T * (1 - ac) - 320 * ac + n * clamp(T, 0, 60) * smooth(10, 90, p) + (n2 * 9 + n3 * 2.6) * smooth(2, 40, p); return r.tp > 0 && d < 17 ? Math.max(y, 12.8 + n2 * 1.6) : y;
}
function hill(r, side, d, y) {
  let e = massif(r, side * (r.half + d)); if (r.tp <= 0) e = Math.min(e, (d > 3.3 ? 6.1 * smooth(-29, -3, r.tp) : -0.3) + (d - 3.4) * 1.35 + (noise(r.s / 8, d / 5 + side * 3) - 0.5) * 4 * smooth(5, 12, d)); e += r.ry;
  const k = 7 * smooth(6, 24, d), h = k > 0 ? Math.max(0, k - Math.abs(y - e)) / k : 0; return Math.max(y, e) + h * h * k * 0.25;
}
export const galleryAt = (id, s, pad = 0) => (id === 'alps_snow' && inBox(s, GALLERY, pad)) || false;
export const isCity = (id, s) => {
  if (id === 'metro_ny' || id === 'paris') return 1;
  if (id === 'coast_rio') return 1 - zone(s, 12096, 7296, 12000, 200);
  if (id === 'japan') return smooth(0.50, 0.502, route.at(s).t);
  return 0;
};

const mixc = (o, c, t) => { o[0] += (c[0] - o[0]) * t; o[1] += (c[1] - o[1]) * t; o[2] += (c[2] - o[2]) * t; };
const set = (o, c, k = 1) => { o[0] = c[0] * k; o[1] = c[1] * k; o[2] = c[2] * k; };

// rock layer: its own colour (blended in the shader, not per vertex) and weight
const rock = (o, c, w) => { o[3] = w; o[5] = c[0]; o[6] = c[1]; o[7] = c[2]; };
const rockTint = (o, c, t) => { for (let i = 0; i < 3; i++) o[5 + i] += (c[i] - o[5 + i]) * t; };
const cover = (o, c, t) => { mixc(o, c, t); rockTint(o, c, t); };

// buttresses, gullies and ledges close to the road, where a smooth slope would give the mesh away
function rockRelief(s, d, side, amp) {
  const k = smooth(EDGE + 0.4, 6, d) * (1 - smooth(26, 60, d));
  if (k <= 0) return 0;
  const but = noise(s / 11 + side * 40, 1.7) - 0.5, bl = noise(s / 4.6, d / 2.3 + side * 7) - 0.5, led = Math.abs(noise(s / 23, d / 3.4 + 5) * 2 - 1);
  return k * amp * (but * 0.34 + bl * 0.15 - led * 0.13);
}
// Mountain road cut in a slope: rock wall on one side, drop on the other.
function mountain(r, side, d, o) {
  const s = r.s, lx = side * d;
  const v = side > 0 ? r.z.vr : 1 - r.z.vr;                 // valley amount on this side
  const n1 = fbm(s / 46 + side * 9, d / 40), n2 = noise(s / 9, d / 7 + side * 5);
  // wall
  const cut = o.cut * (0.45 + 0.95 * noise(s / 70 + side * 31, 3));
  let wall = r.ry + cut * smooth(EDGE, 5.5 + 7 * n2, d) * (0.75 + 0.5 * n1) + (d > 8 ? (d - 8) * o.slope * (0.55 + 0.9 * n1) : 0);
  if (d < 60) wall += rockRelief(s, d, side, o.cut);
  const crag = d > 500 ? smooth(500, 1500, d) * o.far * 0.34 * (ridged(s / 540 + 3, lx / 610) - 0.4) : 0;
  wall = Math.min(wall, r.ry * 0.3 + o.top * (0.55 + 0.6 * ridged(s / 620 + 4, lx / 620)) + smooth(300, 2600, d) * o.far * ridged(s / 2300 + 9, lx / 2300) + crag);
  // drop
  const lip = 1.2 * n2 * smooth(EDGE, 8, d);
  const fall = smooth(4 + 5 * n1, o.reach, d);
  let val = lerp(r.ry - lip, o.base + 46 * n1, Math.pow(fall, 0.72));
  val += (n1 - 0.45) * 26 * smooth(10, 60, d) * (1 - fall * 0.5);
  const other = smooth(o.reach * 0.95, o.reach * 2.4, d);
  val += other * (o.opp * ridged(s / 760 + 2, lx / 760 + 5)) + smooth(900, 3400, d) * o.far * Math.pow(ridged(s / 2700 + 1, lx / 2500 + 8), 1.3);
  const y = lerp(wall, val + crag, v);
  // the distant range ignores which side the valley is on, or it would be cut by a cliff wherever that changes
  return d > 560 ? lerp(y, r.ry * 0.3 + o.base * 0.25 + o.far * (0.30 + 0.75 * smooth(700, 3000, d)) * Math.pow(ridged(s / 3100 + 1, lx / 2900 + 8), 1.2) + crag * 0.7, smooth(560, 1700, d)) : y;
}

function seaside(r, d, opt) {
  const s = r.s, W = r.wy;
  const n = noise(s / 60, 7), n2 = noise(s / 8, d / 6);
  const reach = opt.reach * (0.65 + 0.7 * n);
  const k = smooth(opt.start, opt.start + reach, d);
  const shore = lerp(r.ry - 0.05, W - 1.2, opt.cliff ? Math.pow(k, 0.6) : k);
  const rocks = opt.cliff ? (n2 - 0.35) * 5 * smooth(EDGE + 1, 9, d) * (1 - smooth(reach, reach + 40, d)) : 0;
  let y = shore + rocks - smooth(opt.start + reach, opt.start + reach + 60, d) * 9;
  // islands far out
  if (d > 900) y += smooth(1100, 1700, d) * Math.max(0, ridged(s / 1900 + 3, d / 1500) - 0.52) * opt.isl;
  return y;
}

const cityFlat = (r, d) => r.ry + (d > EDGE + 0.2 ? 0.14 : -0.03);

export const BIOMES = {
  // ------------------------------------------------------------------------------------------
  serra: {
    rel: 0.75, yellow: 1, solid: 1, shoulder: C('#5a4a35'), clouds: -60, water: false,
    zones: (s, z) => { z.vr = valleyRight(s, 11520, 0.055); },
    h: (r, side, d) => mountain(r, side, d, { cut: 13, slope: 0.68, top: 190, far: 760, base: -215, reach: 170, opp: 360 }),
    color(r, side, d, y, ny, o) {
      const n = fbm(r.s / 30, d / 26 + side * 3), wet = noise(r.s / 11, d / 9);
      set(o, C1.jungle); mixc(o, C1.jungleDark, n); mixc(o, C1.moss, wet * 0.5);
      const cut = smooth(0.80, 0.52, ny) * (1 - smooth(24, 70, d) * 0.8);
      rock(o, C1.basalt, cut * (0.72 + 0.4 * wet)); rockTint(o, C1.moss, 0.35 * smooth(0.45, 0.7, n));
      if (d < 5) mixc(o, C1.grass, 0.6 * (1 - cut));
      o[4] = d > 100 ? 0.12 : 0;
    },
    scatter: [
      ['creeper', 26, 3.4, 11, 1.1, [0.7, 1.5], { tint: '#d6dfb8', steep: 0.72 }], ['casa', 0.45, 15, 60, 1, [0.95, 1.1], { slope: 0.88 }], ['casa2', 0.35, 15, 60, 1, [0.95, 1.1], { slope: 0.88 }], ['jungle', 32, 7, 48, 1.3, [0.8, 1.35], { tint: '#c6d8a8', slope: 0.42 }], ['jungle2', 14, 9, 60, 1.2, [0.7, 1.15], { tint: '#bcd19c', slope: 0.42 }], ['shrub', 26, 5, 40, 1.4, [0.6, 1.2], { tint: '#cadc9e', slope: 0.5 }], ['araucaria', 5, 9, 90, 1.2, [0.85, 1.3], { tint: '#b9cfa2', slope: 0.5 }], ['tree', 39, 6, 70, 1.4, [0.7, 1.25], { tint: '#c3d79c', slope: 0.42 }],
      ['jungle', 140, 60, 640, 1.2, [0.9, 1.9], { tint: '#aec796', slope: 0.4 }], ['jungle2', 66, 60, 640, 1.2, [0.8, 1.5], { tint: '#a6bf8c', slope: 0.4 }], ['bush', 135, 3.2, 26, 1.6, [0.6, 1.5], { tint: '#bcd38f' }], ['fern', 153, 2.7, 14, 1.4, [0.6, 1.3], { tint: '#c8dd9a' }],
      ['grass', 693, 2.45, 9, 2, [0.5, 1.15], { tint: '#b7cc7d' }], ['flower', 33, 2.6, 7, 1.2, [0.6, 1], { tint: '#ffffff' }], ['rock', 12, 3.4, 26, 1.5, [0.4, 1.7], { tint: '#6f6a60' }], ['palm', 4, 8, 60, 1.2, [0.7, 1.1], { tint: '#bcd39a', slope: 0.5 }], ['bush', 34, 2.9, 5, 1, [0.45, 0.95], { tint: '#bcd38f' }],
    ],
    rail: (r, v) => v > 0.35, poles: 1, post: 24,
  },
  // ------------------------------------------------------------------------------------------
  coast_rio: {
    rel: 0.45, yellow: 1, solid: 0, shoulder: C('#8d8371'), water: true, sea: ['#0b4a58', '#1c7f86'],
    zones: (s, z) => { z.city = isCity('coast_rio', s); },
    h(r, side, d) {
      const c = r.z.city, s = r.s;
      if (side > 0) {
        const beach = c > 0 ? (d < 8.5 ? cityFlat(r, d) : seaside(r, d, { start: 8.5, reach: 74, isl: 420 })) : 0;
        const cliff = c < 1 ? seaside(r, d, { start: 3.5, reach: 26, cliff: 1, isl: 420 }) : 0;
        return lerp(cliff, beach, c);
      }
      const morro = smooth(120, 330, d) * 190 * Math.pow(ridged(s / 820 + 1, d / 640), 1.15) + smooth(700, 2600, d) * 430 * ridged(s / 2300, d / 1900 + 2);
      const flat = c > 0 ? cityFlat(r, d) + morro : 0;
      const n = noise(s / 38, 2), wall = c < 1 ? r.ry + smooth(EDGE, 7 + 9 * n, d) * (7 + 20 * n) * (0.7 + 0.6 * fbm(s / 17, d / 9)) + rockRelief(s, d, 3, 15) + 9 * (noise(s / 13, d / 11) - 0.5) * smooth(6, 20, d) + smooth(8, 150, d) * (70 + 60 * fbm(s / 120, d / 90)) + morro * 0.8 : 0;
      return lerp(wall, flat, c);
    },
    color(r, side, d, y, ny, o) {
      const n = fbm(r.s / 26, d / 22), c = r.z.city; rock(o, C1.granite, 0); o[4] = 0;
      if (side > 0 && c > 0.5 && !(d > 130 && y > r.wy + 3)) { if (d < 9) { set(o, C1.paving); o[4] = d > 2.8 && d < 8.8 ? 2 : 1; } else { set(o, C1.sand); mixc(o, C1.sand2, n * 0.7); } return; }
      if (side < 0 && c > 0.5 && d < 110) { set(o, C1.paving, 0.8); o[4] = 1; return; }
      set(o, C1.jungle); mixc(o, C1.grass, n * 0.6);
      const rk = Math.max(smooth(0.74, 0.5, ny), side > 0 ? smooth(4, 7, d) : 0);
      o[3] = Math.max(rk * 0.95, side > 0 && y < r.wy + 1.5 ? 0.8 : 0); rockTint(o, C1.basalt, 0.5 * smooth(0.45, 0.7, n));
    },
    scatter: [
      ['morro', 1.7, 128, 330, 1, [0.95, 1.35], { side: -1, slope: 0.6 }], ['sailboat', 0.8, 130, 520, 1, [0.9, 1.6], { side: 1, sea: 1 }], ['hut', 0.7, 10, 13, 1, [1, 1.1], { side: 1, city: 1 }], ['bin', 1, 3.3, 3.5, 1, [1, 1], { city: 1 }], ['shelter', 0.5, 3.8, 4, 1, [1, 1], { city: 1, side: -1 }], ['palm', 9, 5.4, 7.6, 1, [0.85, 1.2], { side: 1, city: 1, tint: '#d2e0a0' }], ['palm', 10, 14, 34, 1, [0.7, 1.1], { side: 1, city: 1, tint: '#d2e0a0' }], ['parasol', 26, 22, 58, 1, [0.9, 1.15], { side: 1, city: 1 }],
      ['creeper', 22, 3.6, 16, 1.1, [0.7, 1.6], { side: -1, city: -1, tint: '#d6dfb8', steep: 0.72 }], ['shrub', 26, 5, 50, 1.3, [0.6, 1.2], { side: -1, city: -1, tint: '#cbdc9c', slope: 0.5 }], ['jungle', 40, 5, 60, 1.3, [0.6, 1.2], { side: -1, city: -1, tint: '#c4dca0', slope: 0.45 }], ['bush', 105, 3, 24, 1.5, [0.6, 1.5], { city: -1, tint: '#c4dc98' }], ['grass', 483, 2.45, 8, 2, [0.5, 1], { city: -1, tint: '#c0d488' }],
      ['rock', 34, 4, 34, 1.1, [0.8, 3.6], { side: 1, city: -1, tint: '#8c8279' }], ['jungle', 128, 170, 680, 1, [1, 1.8], { side: -1, tint: '#b2cb95', slope: 0.5 }], ['fern', 68, 2.7, 12, 1.4, [0.6, 1.2], { side: -1, city: -1, tint: '#c8dd9a' }], ['bush', 30, 2.9, 5, 1, [0.45, 0.9], { city: -1, tint: '#c4dc98' }],
    ],
    build: { style: 2, side: -1, rows: [[5.5, 26, 34, 14, 24], [34, 24, 48, 14, 22], [66, 22, 40, 14, 20]], pal: ['#e9e4da', '#dccfb8', '#cfd8dc', '#f1ece2', '#c9b8a2'] },
    rail: (r, v, side) => side > 0 && r.z.city < 0.5, lamps: 1, post: 0,
  },
  // ------------------------------------------------------------------------------------------
  desert_atacama: {
    rel: 0.8, yellow: 1, solid: 0, shoulder: C('#9a6a42'), water: false,
    zones: (s, z) => { z.cut = zone(s, 5760, 2500, 4300, 260); },
    h(r, side, d) {
      const s = r.s, lx = side * d, n = fbm(s / 90, lx / 70);
      let y = lerp(r.ry, r.ry * 0.35 - 7, smooth(6, 170, d)) + smooth(EDGE, 40, d) * (n - 0.45) * 8;
      // carved canyon walls close to the road
      if (r.z.cut > 0) y += r.z.cut * smooth(EDGE + 1, 9 + 12 * noise(s / 40, side), d) * (9 + 26 * noise(s / 85, side * 3)) * (0.8 + 0.4 * n) + r.z.cut * rockRelief(s, d, side, 17);
      const mesa = ridged(s / 700 + side, lx / 600 + 3);
      y += smooth(90, 420, d) * 105 * smooth(0.42, 0.66, mesa) * (0.7 + 0.5 * n);
      return y + smooth(900, 4200, d) * 760 * Math.pow(ridged(s / 3000 + 5, lx / 2600), 1.25);
    },
    color(r, side, d, y, ny, o) {
      const n = fbm(r.s / 120, d / 90 + side), b = 0.5 + 0.5 * Math.sin(y * 0.42 + n * 5);
      set(o, C1.atac); mixc(o, C1.atac2, n); const rk = smooth(0.93, 0.70, ny);
      rock(o, C1.atacPale, rk); rockTint(o, C1.atacRed, smooth(0.35, 0.7, b)); rockTint(o, C1.atac, 0.35); mixc(o, C1.salt, smooth(0.62, 0.72, noise(r.s / 210 + side * 7, d / 120)) * (1 - rk) * 0.7);
      if (y > 420) cover(o, C1.snow, smooth(430, 620, y + n * 120)); o[4] = 0;
    },
    scatter: [
      ['adobe', 0.35, 18, 70, 1, [0.95, 1.15], { slope: 0.9 }], ['posto', 0.09, 15, 16, 1, [1, 1], { slope: 0.9, flat: 1 }], ['turbine', 0.5, 180, 620, 1, [0.9, 1.2], { slope: 0.8 }],
      ['rock', 60, 2.8, 60, 1.6, [0.15, 1.3], { tint: '#a8764c' }], ['rock2', 46, 2.9, 80, 1.5, [0.12, 1.1], { tint: '#8f5f3f' }], ['boulder', 10, 14, 260, 1.3, [0.8, 3.4], { tint: '#9d6a44' }], ['cactus', 9, 5, 90, 1.3, [0.7, 1.4], { tint: '#ffffff' }],
      ['dry', 285, 2.45, 18, 2, [0.35, 0.8], { tint: '#d8cfbc' }], ['bush', 24, 4, 60, 1.3, [0.3, 0.7], { tint: '#cfc6ab' }], ['rock', 26, 2.7, 5, 1, [0.14, 0.42], { tint: '#a8764c' }], ['bush', 14, 2.9, 5, 1, [0.3, 0.55], { tint: '#cfc6ab' }],
    ],
    rail: () => false, poles: 1, post: 48,
  },
  // ------------------------------------------------------------------------------------------
  coast_california: {
    rel: 0.6, yellow: 1, solid: 1, shoulder: C('#8a7551'), water: true, sea: ['#0c3c50', '#2c7a86'],
    zones: (s, z) => { z.br = bridgeW('coast_california', s); },
    h(r, side, d) {
      const s = r.s, n = noise(s / 52, 5);
      let y;
      if (side > 0) y = seaside(r, d, { start: 4 + 10 * n, reach: 46, cliff: 1, isl: 0 });
      else {
        const f = fbm(s / 130, d / 110);
        y = r.ry + smooth(EDGE, 9 + 10 * n, d) * (2 + 12 * n) + smooth(10, 300, d) * (66 + 90 * f) + smooth(260, 1100, d) * 190 * ridged(s / 1300, d / 1100) + smooth(1200, 4000, d) * 430 * ridged(s / 2800, d / 2600);
      }
      return r.z.br > 0 ? lerp(y, r.wy - 9 + smooth(1500, 3000, d) * 260 * ridged(s / 2100, d / 1700 + side), r.z.br) : y;
    },
    color(r, side, d, y, ny, o) {
      const n = fbm(r.s / 46, d / 40 + side); set(o, C1.gold); mixc(o, C1.gold2, n); mixc(o, C1.sage, smooth(0.5, 0.75, fbm(r.s / 90 + 5, d / 60)));
      const rk = Math.max(smooth(0.80, 0.56, ny), side > 0 && y < r.wy + 2 ? 0.7 : 0); rock(o, C1.cliff, rk); rockTint(o, C1.gold2, 0.4 * n); if (side > 0 && y < r.wy + 2.4 && ny > 0.8) mixc(o, C1.sand2, 0.7);
      o[4] = 0;
    },
    scatter: [
      ['beach', 0.6, 22, 110, 1, [0.95, 1.2], { slope: 0.82, br: -1 }], ['posto', 0.1, 15, 16, 1, [1, 1], { slope: 0.9, flat: 1, side: -1, br: -1 }], ['turbine', 0.4, 300, 640, 1, [0.9, 1.2], { side: -1, slope: 0.7, br: -1 }], ['sailboat', 0.6, 150, 560, 1, [0.9, 1.7], { side: 1, sea: 1 }],
      ['shrub', 9, 6, 80, 1.3, [0.5, 1], { tint: '#a9b78a', br: -1 }], ['dry', 627, 2.45, 13, 2, [0.5, 1.1], { tint: '#e6dcc2', br: -1 }], ['grass', 147, 2.45, 9, 2, [0.4, 0.8], { tint: '#cfd094', br: -1 }], ['bush', 90, 3, 60, 1.5, [0.5, 1.3], { tint: '#a9b98a', br: -1 }], ['flower', 51, 2.6, 8, 1.2, [0.5, 0.9], { tint: '#ffe2a0', br: -1 }],
      ['cypress', 9, 8, 80, 1.2, [0.8, 1.3], { side: -1, tint: '#a9c08e', br: -1 }], ['cypress', 3, 4.5, 12, 1, [0.6, 1], { side: 1, tint: '#a9c08e', br: -1 }], ['cypress', 52, 90, 640, 1, [0.9, 1.7], { side: -1, tint: '#a2b988', br: -1 }],
      ['rock', 20, 4, 60, 1.1, [0.6, 3.2], { side: 1, tint: '#7d6a55', br: -1 }], ['rock2', 24, 4, 60, 1.1, [0.6, 3.6], { side: 1, tint: '#6f5f4d', br: -1 }], ['fence', 0], ['palm', 2, 5, 14, 1, [0.9, 1.4], { side: -1, tint: '#cfdca0', br: -1 }], ['bush', 26, 2.9, 5, 1, [0.4, 0.85], { tint: '#a9b98a', br: -1 }],
    ],
    rail: (r, v, side) => side > 0 && r.z.br < 0.5, fence: -1, poles: -1, post: 32,
  },
  // ------------------------------------------------------------------------------------------
  metro_ny: {
    yellow: 1, solid: 1, shoulder: C('#77736c'), water: true, sea: ['#0d2630', '#23505c'],
    zones: (s, z) => { z.br = bridgeW('metro_ny', s); z.riv = Math.max(zone(s, 12096, 7200, 10944, 120), z.br); },
    h(r, side, d) {
      let y = cityFlat(r, d);
      const w = side > 0 ? r.z.riv : r.z.br; if (w <= 0) return y;
      const start = r.z.br > 0 ? EDGE + 0.2 : 9;
      const river = smooth(start, start + 1.5, d) * (1 - smooth(330, 336, d));
      return lerp(y, lerp(y, r.wy - 5, river), w);
    },
    color(r, side, d, y, ny, o) { set(o, C1.concrete, 0.8 + 0.3 * noise(r.s / 40, d / 30)); rock(o, C1.slate, 0); o[4] = 1; if (d > 900) mixc(o, C1.asph, 0.6); },
    scatter: [['tree', 8, 4.4, 5.4, 1, [0.5, 0.72], { tint: '#cfd99a', riv: 0 }], ['hydrant', 3, 3.2, 3.6, 1, [1, 1], {}], ['bin', 1.4, 3.3, 3.5, 1, [1, 1], { riv: 0 }], ['shelter', 0.6, 3.7, 3.9, 1, [1, 1], { riv: 0 }], ['kiosk', 0.4, 4.4, 4.6, 1, [1, 1], { riv: 0 }]],
    build: { style: 0, side: 0, rows: [[6.5, 24, 74, 16, 30], [44, 50, 150, 20, 34], [92, 60, 210, 24, 40], [150, 80, 290, 28, 46]], sky: [[345, 90, 360], [430, 80, 300]], pal: ['#7d4434', '#8b6a52', '#a08f7a', '#5d5a58', '#6f3d30', '#b2a48f', '#3f5563', '#54616a'], glass: 0.38 },
    rail: (r, v, side) => side > 0 && r.z.riv > 0.5 && r.z.br < 0.5, lamps: 2, post: 0,
  },
  // ------------------------------------------------------------------------------------------
  fjord_norway: {
    rel: 0.9, yellow: 0, solid: 0, shoulder: C('#5d5e58'), water: true, sea: ['#062732', '#17505c'],
    zones: (s, z) => { z.vr = valleyRight(s, 19200, 0.08); },
    h(r, side, d) {
      const s = r.s, lx = side * d, v = side > 0 ? r.z.vr : 1 - r.z.vr, n = fbm(s / 60 + side * 4, d / 50), n2 = noise(s / 10, d / 8);
      const wall = r.ry + smooth(EDGE, 8 + 6 * n2, d) * 11 * (0.3 + noise(s / 66, side * 2)) + smooth(12, 420, d) * (330 + 240 * n) * (0.65 + 0.5 * noise(s / 340, 4)) + smooth(420, 1500, d) * 420 * ridged(s / 1300, lx / 1300);
      let sea = lerp(r.ry - 0.05, r.wy - 1.5, Math.pow(smooth(3 + 12 * noise(s / 44, 8), 34, d), 0.7)) + (n2 - 0.4) * 3 * smooth(EDGE + 1, 9, d) - smooth(34, 120, d) * 26;
      sea += smooth(760, 1500, d) * (430 + 720 * ridged(s / 1500 + 6, lx / 1300));
      let y = lerp(wall, sea, v);
      if (d > 700) y = lerp(y, 60 + 900 * ridged(s / 1500 + 6, lx / 1300) + 260 * (ridged(s / 520, lx / 560) - 0.4), smooth(700, 1500, d));
      return y;
    },
    color(r, side, d, y, ny, o) {
      const n = fbm(r.s / 34, d / 30 + side); set(o, C1.nordic); mixc(o, C1.nordic2, n); const rk = smooth(0.84, 0.60, ny + n * 0.12);
      rock(o, C1.slate, rk); rockTint(o, C1.nordic2, 0.3 * n); cover(o, C1.snow, smooth(330, 520, y + n * 160) * smooth(0.45, 0.75, ny)); o[4] = 0; if (y < r.wy + 2) o[3] = Math.max(o[3], 0.8);
    },
    scatter: [
      ['grass', 567, 2.45, 10, 2, [0.45, 1], { tint: '#a9b983' }], ['bush', 51, 3, 30, 1.4, [0.4, 1], { tint: '#a3b482' }], ['conifer', 42, 6, 60, 1.2, [0.6, 1.2], { tint: '#c0cdb4', slope: 0.5 }], ['conifer', 228, 50, 560, 1, [0.8, 1.5], { tint: '#aebfa6', slope: 0.52 }],
      ['rock', 34, 3, 40, 1.4, [0.3, 2.4], { tint: '#6d7173' }], ['rock2', 30, 3, 60, 1.3, [0.3, 2.8], { tint: '#62676a' }], ['cabin', 1.6, 12, 60, 1, [0.9, 1.2], { slope: 0.8 }], ['naust', 0.9, 8, 40, 1, [0.9, 1.15], { low: 5, slope: 0.6 }], ['sailboat', 0.5, 120, 480, 1, [0.8, 1.2], { sea: 1 }], ['birch', 20, 5, 40, 1.3, [0.6, 1], { tint: '#d5e0a6', slope: 0.5 }], ['bush', 26, 2.9, 5, 1, [0.4, 0.8], { tint: '#a3b482' }], ['rock', 12, 2.8, 5, 1, [0.2, 0.55], { tint: '#6d7173' }],
    ],
    rail: (r, v) => v > 0.4, post: 24,
  },
  // ------------------------------------------------------------------------------------------
  alps_snow: {
    rel: 1, yellow: 0, solid: 0, snow: 0.85, shoulder: C('#b9c2cf'), water: false,
    zones: (s, z) => { z.vr = valleyRight(s, 7680, -0.275); z.gal = inBox(s, GALLERY) ? 1 : 0; },
    h(r, side, d) {
      const y = mountain(r, side, d, { cut: 6, slope: 0.55, top: 260, far: 950, base: -170, reach: 330, opp: 300 });
      return r.z.gal && side < 0 ? Math.max(y, r.ry + 9 * smooth(EDGE, EDGE + 0.4, d) + 0.6 * Math.max(0, d - 3)) : y;
    },
    color(r, side, d, y, ny, o) {
      const n = fbm(r.s / 40, d / 34 + side); set(o, C1.snow, 0.94 + 0.08 * n); const rk = smooth(0.78, 0.52, ny + (n - 0.5) * 0.35);
      rock(o, C1.alpRock, rk); rockTint(o, C1.himRock, 0.4 * n); o[4] = 0; if (d < 4) mixc(o, C1.slush, 0.4);
    },
    scatter: [
      ['snowfir', 67, 5, 60, 1.25, [0.6, 1.35], { slope: 0.5, tint: '#b4b8bd', gal: 0 }], ['snowfir', 272, 50, 640, 1, [0.8, 1.7], { slope: 0.5, tint: '#b4b8bd' }], ['rock', 18, 3.5, 40, 1.3, [0.4, 2.2], { tint: '#8d929b' }],
      ['chalet', 1.8, 14, 90, 1, [0.9, 1.25], { slope: 0.86, gal: 0 }], ['dry', 114, 2.45, 8, 2, [0.3, 0.6], { tint: '#d8cdb8' }],
    ],
    rail: (r, v) => v > 0.35, post: 16, stakes: 1,
  },
  // ------------------------------------------------------------------------------------------
  paris: {
    yellow: 0, solid: 0, shoulder: C('#8b867c'), water: true, sea: ['#1d3530', '#4a6a5c'],
    zones: (s, z) => { z.seine = zone(s, 12096, 5184, 9984, 100); },
    h(r, side, d) {
      const y = cityFlat(r, d) + smooth(1200, 3500, d) * 70 * noise(r.s / 1500, d / 1200);
      if (side > 0 || r.z.seine <= 0) return y;
      const river = smooth(10.5, 11.2, d) * (1 - smooth(120, 121.5, d));
      return lerp(y, lerp(y, r.wy - 3, river), r.z.seine);
    },
    color(r, side, d, y, ny, o) { set(o, C1.pavingP, 0.85 + 0.25 * noise(r.s / 30, d / 20)); rock(o, C1.limestone, 0); o[4] = 1; if (y < r.ry - 0.6) { mixc(o, C1.limestone, 0.8); o[4] = 0; o[3] = 0.4; } if (side < 0 && r.z.seine > 0.5 && d > 126 && d < 420) { set(o, C1.lawn); o[4] = 0; } if (d > 900) mixc(o, C1.asph, 0.35); },
    scatter: [['plane', 9, 4.6, 5.2, 1, [0.72, 0.95], { tint: '#d8d08c', grid: 1 }], ['plane', 16, 124, 160, 1, [0.8, 1.1], { side: -1, tint: '#d2cc88', seine: 1 }], ['bench', 4, 3.4, 3.8, 1, [1, 1], {}], ['kiosk', 0.8, 4.5, 4.7, 1, [1, 1], {}], ['cafe', 3, 6.6, 7.0, 1, [1, 1], {}], ['bin', 1, 3.3, 3.5, 1, [1, 1], {}], ['shelter', 0.4, 3.8, 4, 1, [1, 1], {}]],
    build: { style: 1, side: 0, rows: [[8.5, 19, 24, 16, 26], [36, 19, 25, 18, 28], [72, 19, 25, 18, 28], [112, 19, 26, 20, 30], [170, 20, 30, 24, 34]], pal: ['#d8c9a8', '#cdbd9c', '#e0d4b8', '#c8b795'], mansard: 1, sky: [[440, 19, 26], [490, 22, 32]] },
    rail: () => false, parapet: 1, lamps: 2, post: 0,
  },
  // ------------------------------------------------------------------------------------------
  egypt: {
    yellow: 0, solid: 0, shoulder: C('#c79f62'), water: false,
    zones: () => {},
    h(r, side, d) {
      const s = r.s, lx = side * d, n = noise(s / 60 + side, lx / 44);
      const du = 1 - Math.abs(noise(s / 230 + lx / 420, lx / 190) * 2 - 1);
      let y = lerp(r.ry, r.ry * 0.25 - 4, smooth(8, 200, d)) + smooth(EDGE, 30, d) * (n - 0.42) * 4.5;
      y += smooth(24, 240, d) * 24 * du * du + smooth(420, 1500, d) * 46 * Math.pow(1 - Math.abs(noise(s / 620, lx / 520) * 2 - 1), 2);
      return y + smooth(1500, 4200, d) * 130 * ridged(s / 2600, lx / 2200);
    },
    color(r, side, d, y, ny, o) { const n = fbm(r.s / 70, d / 60 + side); set(o, C1.sahara); mixc(o, C1.sahara2, n * 0.8); mixc(o, C1.saharaDark, smooth(0.96, 0.82, ny) * 0.5); rock(o, C1.saharaDark, smooth(0.78, 0.6, ny)); o[4] = ny < 0.72 ? 0 : 0.35; },
    scatter: [
      ['rock', 34, 2.8, 70, 1.5, [0.12, 0.9], { tint: '#c39a63' }], ['rock2', 26, 2.9, 70, 1.5, [0.1, 0.8], { tint: '#b08753' }], ['palm', 14, 6, 70, 1.2, [0.7, 1.25], { tint: '#c9cf94', oasis: 1 }], ['dry', 200, 2.45, 14, 2, [0.3, 0.75], { tint: '#e0d6be' }], ['bush', 14, 4, 50, 1.3, [0.3, 0.6], { tint: '#c9c4a4' }], ['mudhouse', 5, 15, 80, 1.1, [0.8, 1.3], { oasis: 1, slope: 0.8 }], ['rock', 26, 2.7, 5, 1, [0.12, 0.38], { tint: '#c39a63' }], ['bush', 12, 2.9, 5, 1, [0.3, 0.5], { tint: '#c9c4a4' }],
    ],
    rail: () => false, poles: 1, post: 48,
  },
  // ------------------------------------------------------------------------------------------
  himalaya: {
    rel: 1.15, yellow: 0, solid: 0, snow: 0.12, shoulder: C('#7c6d59'), clouds: -78, water: false,
    zones: (s, z) => { z.vr = valleyRight(s, 7680, 0.07); },
    h: (r, side, d) => mountain(r, side, d, { cut: 16, slope: 0.72, top: 330, far: 1350, base: -290, reach: 300, opp: 420 }),
    color(r, side, d, y, ny, o) {
      const n = fbm(r.s / 50, d / 44 + side); set(o, C1.himal); mixc(o, C1.himal2, n); mixc(o, C1.alpine, smooth(0.5, 0.75, noise(r.s / 60, d / 50 + 8)) * 0.55); const rk = smooth(0.86, 0.60, ny);
      rock(o, C1.himRock, rk); rockTint(o, C1.himal2, 0.5 * smooth(0.4, 0.65, noise(r.s / 90, d / 30))); cover(o, C1.snow, smooth(210, 420, y + (n - 0.5) * 220) * smooth(0.42, 0.68, ny)); cover(o, C1.snow, smooth(0.52, 0.62, n) * smooth(-10, 60, y) * smooth(0.72, 0.9, ny)); o[4] = 0;
    },
    scatter: [
      ['rock', 90, 2.8, 60, 1.6, [0.2, 2], { tint: '#81766a' }], ['rock2', 90, 2.9, 110, 1.4, [0.25, 2.6], { tint: '#8b8176' }], ['boulder', 26, 7, 300, 1.2, [0.7, 3.2], { tint: '#776c61' }], ['dry', 323, 2.45, 12, 2, [0.35, 0.8], { tint: '#d6cdb8' }], ['bush', 51, 3, 40, 1.4, [0.35, 0.9], { tint: '#b9bda4' }], ['conifer', 76, 30, 420, 1, [0.7, 1.3], { tint: '#b1bfa6', slope: 0.62 }],
      ['lodge', 0.9, 13, 60, 1, [0.95, 1.2], { slope: 0.8 }], ['stupa', 0.7, 6, 14, 1, [0.8, 1.1], { slope: 0.7 }], ['flags', 0.8, 0, 0, 1, [1, 1], { over: 1 }], ['bush', 18, 2.9, 5, 1, [0.35, 0.7], { tint: '#b9bda4' }],
    ],
    rail: () => false, stones: 1, post: 0,
  },
  // ------------------------------------------------------------------------------------------
  japan: {
    rel: 0.35, yellow: 0, solid: 0, shoulder: C('#76746e'), water: true, sea: ['#0e3340', '#2b6a78'],
    zones: (s, z) => { z.city = isCity('japan', s); z.lake = zone(s, 9600, 3000, 7600, 260) * (1 - z.city); },
    h(r, side, d) {
      const s = r.s, c = r.z.city, lx = side * d, n = fbm(s / 80 + side, d / 66);
      let y = r.ry + smooth(EDGE, 12, d) * (n - 0.4) * 5 + smooth(14, 260, d) * (30 + 70 * n) * (side < 0 ? 1 : 0.6) + smooth(300, 1300, d) * 170 * ridged(s / 1000, lx / 900);
      if (side > 0 && r.z.lake > 0) y = lerp(y, seaside(r, d, { start: 5, reach: 40, isl: 300 }), r.z.lake);
      return c > 0 ? lerp(y, cityFlat(r, d), c) : y;
    },
    color(r, side, d, y, ny, o) {
      const n = fbm(r.s / 40, d / 34 + side); rock(o, C1.slate, 0); o[4] = 0;
      if (r.z.city > 0.5) { set(o, C1.concrete, 0.7 + 0.25 * n); o[4] = 1; return; }
      set(o, C1.teaGreen); mixc(o, C1.grass, n); const row = Math.sin(d * 1.9 + n * 3); if (d > 12 && d < 90 && side < 0) mixc(o, C1.jungleDark, smooth(0.1, 0.5, row) * 0.7);
      const rk = smooth(0.74, 0.5, ny); o[3] = rk; if (y < r.wy + 1.6) mixc(o, C1.sand2, 0.5);
    },
    scatter: [
      ['cherry', 15, 4.6, 9, 1, [0.75, 1.15], { city: -1 }], ['cherry', 24, 12, 90, 1.3, [0.7, 1.2], { city: -1 }], ['grass', 546, 2.45, 9, 2, [0.45, 1], { city: -1, tint: '#bccf86' }], ['reed', 44, 3.2, 10, 1.4, [0.5, 1], { side: 1, city: -1, tint: '#cfcf9c', low: 5 }], ['flower', 60, 2.6, 8, 1.2, [0.5, 1], { city: -1, tint: '#ffd9ea' }], ['bush', 75, 3, 40, 1.4, [0.5, 1.1], { city: -1, tint: '#b2c98c' }],
      ['conifer', 171, 70, 620, 1, [0.8, 1.5], { city: -1, tint: '#a9bfa0' }], ['petals', 60, 2.5, 7, 1, [0.6, 1.2], { city: -1, tint: '#ffe9ef' }], ['minka', 1.6, 14, 60, 1, [0.9, 1.2], { city: -1, slope: 0.86 }], ['cherry', 3, 4.4, 5, 1, [0.5, 0.7], { city: 1 }], ['bush', 28, 2.9, 5, 1, [0.45, 0.85], { city: -1, tint: '#b2c98c' }],
      ['vending', 2.4, 5.1, 5.3, 1, [1, 1], { city: 1 }], ['bin', 1, 3.3, 3.5, 1, [1, 1], { city: 1 }], ['shelter', 0.5, 3.8, 4, 1, [1, 1], { city: 1 }],
      ['neon', 34, 5.2, 5.5, 1, [0.9, 1.5], { city: 1 }],
    ],
    build: { style: 4, side: 0, rows: [[6, 16, 44, 9, 17], [28, 24, 70, 12, 22], [58, 30, 110, 16, 28], [100, 40, 170, 22, 36], [160, 50, 220, 26, 40]], pal: ['#b9b4ab', '#8f8c88', '#cfcac0', '#6e7276', '#a58f7c', '#5c6770'], glass: 0.3 },
    rail: (r, v, side) => side > 0 && r.z.lake > 0.5, lamps: 2, wires: 1, poles: -1, post: 24,
  },
  // ------------------------------------------------------------------------------------------
  brasil: {
    rel: 0.3, yellow: 1, solid: 0, shoulder: C('#8b4a2a'), water: true, sea: ['#2a2a18', '#5c5a35'],
    zones: (s, z) => { z.br = bridgeW('brasil', s); z.riv = Math.max(z.br, zone(s, 8640, 1200, 4300, 300)); },
    h(r, side, d) {
      const s = r.s, lx = side * d, n = fbm(s / 70 + side * 2, d / 60);
      let y = r.ry + smooth(EDGE, 9, d) * (n - 0.35) * 5 + smooth(10, 220, d) * (12 + 30 * n) + smooth(500, 2600, d) * 170 * ridged(s / 1900, lx / 1700);
      const w = side > 0 ? r.z.riv : r.z.br;
      if (w > 0) { const st = r.z.br > 0.5 ? EDGE + 0.4 : 9; const river = smooth(st, st + 30, d) * (1 - smooth(560, 640, d)); y = lerp(y, lerp(y, r.wy - 7, river), w); }
      return y;
    },
    color(r, side, d, y, ny, o) { const n = fbm(r.s / 30, d / 26 + side); set(o, C1.jungle); mixc(o, C1.jungleDark, n); const e = smooth(0.86, 0.66, ny) * (1 - smooth(20, 70, d)); mixc(o, C1.redEarth, Math.max(e, d < 4.5 ? 0.55 : 0)); if (y < r.wy + 2.2) mixc(o, C1.redEarth, 0.5); rock(o, C1.redEarth, e * 0.8); o[4] = 0; },
    scatter: [
      ['casa', 0.6, 14, 40, 1, [0.95, 1.1], { slope: 0.88, br: -1, dry: 1 }], ['casa2', 0.5, 14, 40, 1, [0.95, 1.1], { slope: 0.88, br: -1, dry: 1 }], ['posto', 0.12, 15, 16, 1, [1, 1], { slope: 0.9, flat: 1, side: -1, br: -1 }], ['jungle', 48, 5.5, 44, 1.35, [0.9, 1.5], { tint: '#bfd69a', br: -1, dry: 1 }], ['jungle2', 22, 8, 60, 1.3, [0.8, 1.3], { tint: '#b4cc90', br: -1, dry: 1 }], ['shrub', 26, 4.5, 30, 1.4, [0.7, 1.3], { tint: '#c4da98', br: -1, dry: 1 }], ['jungle', 165, 40, 620, 1.1, [1, 2], { tint: '#a8c28c', br: -1, dry: 1 }], ['jungle2', 75, 40, 620, 1.1, [0.9, 1.6], { tint: '#9db883', br: -1, dry: 1 }], ['palm', 12, 5, 60, 1.3, [0.8, 1.35], { tint: '#c9dc9c', br: -1, dry: 1 }], ['fern', 204, 2.7, 13, 1.4, [0.8, 1.7], { tint: '#c4da92', br: -1, dry: 1 }], ['reed', 60, 4, 16, 1.4, [0.7, 1.2], { side: 1, tint: '#cfcf9c', br: -1, low: 5 }],
      ['bush', 165, 3, 22, 1.5, [0.7, 1.7], { tint: '#b7cf8a', br: -1, dry: 1 }], ['grass', 567, 2.45, 9, 2, [0.6, 1.3], { tint: '#b4c878', br: -1 }], ['flower', 24, 2.6, 7, 1.2, [0.6, 1], { tint: '#ffb0a0', br: -1 }], ['bush', 34, 2.9, 5, 1, [0.5, 1], { tint: '#b7cf8a', br: -1 }],
    ],
    rail: (r, v, side) => side > 0 && r.z.riv > 0.5 && r.z.br < 0.5, poles: -1, post: 24,
  },
};

// linear ground palette
const C1 = {
  jungle: C('#39451f'), jungleDark: C('#263217'), moss: C('#4b5228'), basalt: C('#5b554d'), grass: C('#5a6130'), paving: C('#a39a8c'), pavingP: C('#aea594'), sand: C('#e2cfa6'), sand2: C('#c9ae7f'), granite: C('#7d746b'),
  atac: C('#ab7a52'), atac2: C('#94613d'), atacRed: C('#844a32'), atacPale: C('#cfa77c'), salt: C('#e4ddd2'), snow: C('#eef3fb'), gold: C('#a78c55'), gold2: C('#8b7239'), sage: C('#5f6a3e'), cliff: C('#7d6447'), concrete: C('#7f7d79'), asph: C('#3d3e41'),
  nordic: C('#4f5532'), nordic2: C('#38452a'), slate: C('#575b5e'), alpRock: C('#565a63'), slush: C('#a9b2be'), limestone: C('#b8aa8c'), lawn: C('#55652f'), sahara: C('#d3b382'), sahara2: C('#b9946a'), saharaDark: C('#9b7550'),
  himal: C('#7b6a4e'), himal2: C('#5f5240'), himRock: C('#675c52'), alpine: C('#6a6a3c'), teaGreen: C('#4b5a2c'), redEarth: C('#74412a'),
};

const BY_ID = {}; STAGES.forEach((s) => { BY_ID[s.biome] = BIOMES[s.biome]; BIOMES[s.biome].id = s.biome; });
const hillAt = (r) => r.stage.road.hill + (r.next.road.hill - r.stage.road.hill) * r.blend;

export function waterLevel(s) {
  const r = route.at(s), a = BY_ID[r.stage.biome], b = BY_ID[r.next.biome];
  const wet = (a.water ? 1 - r.blend : 0) + (b.water ? r.blend : 0);
  return -(hillAt(r) * 1.25 + 2.5) - (1 - wet) * 300;
}

// everything the profile functions need for one cross-section
export const zonesOf = (id, s) => { const z = {}; BY_ID[id].zones(s, z); return z; };
export function makeRow(s) {
  const q = route.at(s), a = BY_ID[q.stage.biome], b = BY_ID[q.next.biome];
  const r = { s, rx: road.x(s), ry: road.y(s), half: road.halfWidth(s), wy: -(hillAt(q) * 1.25 + 2.5), wet: 0, a, b, t: q.blend, za: {}, zb: null, z: null };
  r.waterY = r.wy - 300 * (1 - ((a.water ? 1 - q.blend : 0) + (b.water ? q.blend : 0)));
  r.tn = tunnelSpan(a.id, s, 320); r.tp = r.tn ? Math.min(s - r.tn.a, r.tn.b - s) : 0;
  a.zones(s, r.za);
  if (r.t > 0) { r.zb = {}; b.zones(s, r.zb); }
  return r;
}
export function height(r, side, d) {
  if (d < EDGE) return r.tn && r.tp > 0 ? r.ry + massif(r, side * (r.half + d)) : r.ry - 0.05;
  r.z = r.za; let y = r.t < 1 ? r.a.h(r, side, d) : 0;
  if (r.t > 0) { r.z = r.zb; y = lerp(y, r.b.h(r, side, d), r.t); }
  if (d > 130) { // water-cut relief on everything that rises or falls away from the road
    const k = lerp(r.a.rel || 0, r.b.rel || 0, r.t) * smooth(130, 900, d); if (k > 0) y += k * reliefAt(r.rx + side * (r.half + d), -r.s) * clamp((Math.abs(y - r.ry) - 25) / 160) * (r.a.water || r.b.water ? smooth(r.wy + 2, r.wy + 90, y) : 1);
  }
  return r.tn ? hill(r, side, d, y) : y;
}
const _o = [0, 0, 0, 0, 0, 0, 0, 0];
export function colour(r, side, d, y, ny, o) {
  if (r.tn && r.tp > 2 && d < 30) d = 30; // on top of a tunnel there is no verge
  r.z = r.za; r.a.color(r, side, d, y, ny, o);
  if (r.t > 0) {
    r.z = r.zb; r.b.color(r, side, d, y, ny, _o);
    const k = r.t; for (let i = 0; i < 4; i++) o[i] += (_o[i] - o[i]) * k; for (let i = 5; i < 8; i++) o[i] += (_o[i] - o[i]) * k; if (k > 0.5) o[4] = _o[4];
  }
}
export { clamp };
