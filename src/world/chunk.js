// Builds one 192 m slice of the world (road, terrain, roadside furniture, instance lists) in small steps.
import * as THREE from 'three';
import { road, route } from '../core/road.js';
import { Geo, rng, clamp, lerp, mod, rgb, hash } from './util.js';
import { SIGN } from './textures.js';
import { EDGE, makeRow, height, colour, isCity, tunnelAt, galleryAt } from './biomes.js';

export const L = 192;
// lateral grid and rows per 192 m for each detail level
const COLS = [
  [2.4, 2.75, 4, 6, 9, 11, 14.5, 21, 31, 45, 65, 92, 121.5, 170, 235, 335, 480, 720],
  [2.4, 2.75, 3.6, 4.8, 6.2, 9, 11, 14, 18.5, 25, 34, 47, 65, 90, 121.5, 165, 225, 310, 420, 560, 720],
  [2.4, 2.75, 3.4, 4.2, 5.2, 6.4, 7.8, 9.4, 11.2, 13.6, 16.6, 20.5, 26, 34, 45, 60, 82, 112, 122, 150, 200, 265, 340, 440, 560, 720],
], ROWS = [24, 32, 48];
const ROAD_ROWS = 48;

function buffers(nv, ni, extra) {
  const g = new THREE.BufferGeometry();
  const add = (n, k) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(nv * k), k));
  add('position', 3); add('normal', 3); add('color', 3);
  for (const [n, k] of extra) add(n, k);
  g.setIndex(new THREE.BufferAttribute(nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), 1));
  g.boundingSphere = new THREE.Sphere();
  return g;
}
const dirty = (g) => { for (const k in g.attributes) g.attributes[k].needsUpdate = true; };

function roadGeo() {
  const W = 7, g = buffers((ROAD_ROWS + 1) * W, ROAD_ROWS * (W - 1) * 6, [['aRoad', 4], ['aRoad2', 4], ['aDir', 1]]), ix = g.index.array;
  let q = 0;
  for (let j = 0; j < ROAD_ROWS; j++) for (let i = 0; i < W - 1; i++) { const a = j * W + i, b = a + W; ix[q++] = a; ix[q++] = a + 1; ix[q++] = b + 1; ix[q++] = a; ix[q++] = b + 1; ix[q++] = b; }
  return g;
}
function terrainGeo(rows, cols) {
  const nc = cols, full = rows * (nc - 1) * 6, g = buffers((rows + 1) * nc * 2, full * 3, [['aMat', 4], ['aRock', 3]]), ix = g.index.array; let q = 0;
  for (const st of [1, 2]) for (let sd = 0; sd < 2; sd++) {
    const o = sd * (rows + 1) * nc;
    for (let j = 0; j < rows; j += st) for (let i = 0; i < nc - 1; i++) { const a = o + j * nc + i, b = a + nc * st; if (sd) { ix[q++] = a; ix[q++] = a + 1; ix[q++] = b + 1; ix[q++] = a; ix[q++] = b + 1; ix[q++] = b; } else { ix[q++] = a; ix[q++] = b + 1; ix[q++] = a + 1; ix[q++] = a; ix[q++] = b; ix[q++] = b + 1; } }
  }
  g.userData = { full, box: [new THREE.Box3(), new THREE.Box3()] };
  return g;
}

const GIRTH = { rock: 1.2, rock2: 1.3, boulder: 1.15, bush: 1.7, snowbank: 1.2 }; // widest reach from the pivot at scale 1
const OPEN = new Set(['jungle', 'tree', 'bush', 'araucaria', 'palm', 'conifer', 'snowfir', 'birch']);
const _o = [0, 0, 0, 0, 0, 0, 0, 0];
// shared by near chunks and far tiles: fills position/normal/colour from the height function
function* fillTerrain(g, s0, len, rows, cols, H, R, far) {
  const nc = cols.length, P = g.attributes.position.array, N = g.attributes.normal.array, C = g.attributes.color.array, M = g.attributes.aMat.array, K = g.attributes.aRock.array, ds = len / rows;
  for (let j = -1; j <= rows + 1; j++) {
    const r = R[j + 1] = makeRow(s0 + j * ds);
    for (let sd = 0; sd < 2; sd++) for (let i = 0; i < nc; i++) H[((j + 1) * 2 + sd) * nc + i] = height(r, sd ? 1 : -1, cols[i]);
    if (j % (far ? 5 : 7) === 0) yield;
  }
  let lo = 1e9, hi = -1e9;
  for (let sd = 0; sd < 2; sd++) {
    const side = sd ? 1 : -1; let bx0 = 1e9, bx1 = -1e9, by0 = 1e9, by1 = -1e9;
    for (let j = 0; j <= rows; j++) {
      const r = R[j + 1], o = (sd * (rows + 1) + j) * nc, h = (j * 2 + 2 + sd) * nc, slope = (R[j + 2].rx - R[j].rx) / (2 * ds);
      for (let i = 0; i < nc; i++) {
        const k = o + i, y = H[h + i], i0 = Math.max(0, i - 1), i1 = Math.min(nc - 1, i + 1);
        const dy = (H[h + i1] - H[h + i0]) / (cols[i1] - cols[i0]) * side;          // d/dx
        const dsy = (H[h + 2 * nc + i] - H[h - 2 * nc + i]) / (2 * ds) - dy * slope;  // d/ds at constant x
        const inv = 1 / Math.sqrt(dy * dy + dsy * dsy + 1);
        P[k * 3] = r.rx + side * (r.half + cols[i]); P[k * 3 + 1] = y; P[k * 3 + 2] = -j * ds;
        N[k * 3] = -dy * inv; N[k * 3 + 1] = inv; N[k * 3 + 2] = dsy * inv;
        colour(r, side, cols[i], y, inv, _o);
        C[k * 3] = _o[0]; C[k * 3 + 1] = _o[1]; C[k * 3 + 2] = _o[2]; K[k * 3] = _o[5]; K[k * 3 + 1] = _o[6]; K[k * 3 + 2] = _o[7];
        M[k * 4] = _o[3]; M[k * 4 + 1] = y - r.waterY; M[k * 4 + 2] = cols[i]; M[k * 4 + 3] = _o[4];
        if (y < by0) by0 = y; if (y > by1) by1 = y;
      }
      bx0 = Math.min(bx0, P[o * 3], P[(o + nc - 1) * 3]); bx1 = Math.max(bx1, P[o * 3], P[(o + nc - 1) * 3]);
      if (j % 16 === 15) yield;
    }
    g.userData.box[sd].min.set(bx0, by0, -len); g.userData.box[sd].max.set(bx1, by1, 0); lo = Math.min(lo, by0); hi = Math.max(hi, by1);
  }
  const w = cols[nc - 1] + 20, c = g.boundingSphere;
  c.center.set(R[(rows >> 1) + 1].rx, (lo + hi) / 2, -len / 2); c.radius = Math.hypot(w, (hi - lo) / 2, len / 2) + 30;
  dirty(g);
}

const REC = 23, GRASSY = new Set(['grass', 'dry', 'fern', 'flower', 'reed', 'petals']);
// instances ordered by distance along the road, so passes can draw just a prefix
function sorted(a) {
  const n = a.length / REC, ix = Array.from({ length: n }, (_, i) => i).sort((p, q) => a[q * REC + 14] - a[p * REC + 14]), out = new Float32Array(a.length);
  ix.forEach((k, i) => { for (let e = 0; e < REC; e++) out[i * REC + e] = a[k * REC + e]; });
  return out;
}

export class Chunk {
  constructor(M, T) {
    this.T = T; this.cols = COLS[T.detail]; this.rows = ROWS[T.detail];
    this.group = new THREE.Group(); this.group.visible = false;
    this.road = new THREE.Mesh(roadGeo(), M.road); this.road.receiveShadow = true;
    this.terrain = new THREE.Mesh(terrainGeo(this.rows, this.cols.length), M.terrain); this.terrain.receiveShadow = true;
    this.extra = new THREE.Mesh(new THREE.BufferGeometry(), M.solid); this.extra.castShadow = T.cast; this.extra.receiveShadow = true; this.extra.visible = false;
    this.group.add(this.road, this.terrain, this.extra);
    this.H = new Float32Array((this.rows + 3) * 2 * this.cols.length); this.R = [];
    this.inst = {}; this.idx = null; this.ready = false;
  }

  put(type, sl, x, y, ry, sx, sy, sz, c, ex) {
    const a = (this.inst[type] ||= []), co = Math.cos(ry), si = Math.sin(ry);
    a.push(co * sx, 0, -si * sx, 0, 0, sy, 0, 0, si * sz, 0, co * sz, 0, x, y, -sl, 1, c ? c[0] : 1, c ? c[1] : 1, c ? c[2] : 1, ex ? ex[0] : 0, ex ? ex[1] : 0, ex ? ex[2] : 0, ex ? ex[3] : 0);
  }
  // height of the rendered terrain mesh
  ground(sl, side, d) {
    const c = this.cols, nc = c.length, f = clamp(sl / L * this.rows, 0, this.rows - 0.001), j = Math.floor(f), t = f - j; let i = 0;
    while (i < nc - 2 && c[i + 1] < d) i++;
    const u = clamp((d - c[i]) / (c[i + 1] - c[i])), a = ((j + 1) * 2 + (side > 0 ? 1 : 0)) * nc + i, b = a + 2 * nc, H = this.H;
    const y0 = lerp(H[a], H[a + 1], u), y1 = lerp(H[b], H[b + 1], u);
    this.slopeY = 1 / Math.hypot(1, (H[a + 1] - H[a]) / (c[i + 1] - c[i]), (y1 - y0) / (L / this.rows));
    this.row = this.R[j + 1 + (t > 0.5 ? 1 : 0)];
    return lerp(y0, y1, t);
  }
  xAt(sl, lat) { return road.x(this.s0 + sl) + lat; }

  *build(idx) {
    this.idx = idx; this.s0 = idx * L; this.ready = false; this.group.visible = false; this.inst = {};
    this.buildRoad(); yield;
    yield* fillTerrain(this.terrain.geometry, this.s0, L, this.rows, this.cols, this.H, this.R, false);
    yield;
    yield* this.scatter();
    this.city(); yield;
    this.furniture(); yield;
    for (const k in this.inst) this.inst[k] = sorted(this.inst[k]);
    this.ready = true; this.group.visible = true;
  }

  buildRoad() {
    const g = this.road.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, C = g.attributes.color.array, A = g.attributes.aRoad.array, B = g.attributes.aRoad2.array, D = g.attributes.aDir.array;
    let k = 0, lo = 1e9, hi = -1e9; const ca = [0, 0, 0];
    const solid = hash(this.idx >> 1, 5) < 0.45 ? 1 : 0;
    for (let j = 0; j <= ROAD_ROWS; j++) {
      const sl = j * L / ROAD_ROWS, s = this.s0 + sl, q = route.at(s), a = makeRow(s), x = a.rx, y = a.ry, h = a.half, dy = road.dy(s), inv = 1 / Math.hypot(1, dy);
      const lamp = lerp(a.a.lamps ? isCity(a.a.id, s) : 0, a.b.lamps ? isCity(a.b.id, s) : 0, a.t), tun = tunnelAt(a.a.id, s, 4), gal = galleryAt(a.a.id, s);
      const shade = tun ? 0.35 : gal ? 0.6 : 1, yel = lerp(a.a.yellow, a.b.yellow, a.t), sn = tun || gal ? 0 : lerp(a.a.snow || 0, a.b.snow || 0, a.t);
      for (let i = 0; i < 3; i++) ca[i] = lerp(a.a.shoulder[i], a.b.shoulder[i], a.t);
      colour(a, 1, EDGE + 0.1, y, 1, _o); const nat = _o[4] > 0.5 ? 0 : 0.75, deck = Math.max(a.za.br || 0, (a.zb && a.zb.br) || 0) > 0.5 || tun || gal;
      if (deck) { ca[0] = 0.115; ca[1] = 0.115; ca[2] = 0.112; _o[0] = _o[1] = _o[2] = 0.115; } // verge fades into the local ground colour
      const lat = [-h - EDGE - 0.12, -h - EDGE - 0.12, -h, 0, h, h + EDGE + 0.12, h + EDGE + 0.12];
      for (let i = 0; i < 7; i++, k++) {
        const sk = i === 0 || i === 6;
        P[k * 3] = x + lat[i]; P[k * 3 + 1] = y - (sk ? 1.5 : i === 1 || i === 5 ? 0.03 : 0); P[k * 3 + 2] = -sl;
        N[k * 3] = sk ? Math.sign(lat[i]) * 0.9 : 0; N[k * 3 + 1] = sk ? 0.4 : inv; N[k * 3 + 2] = sk ? 0 : dy * inv;
        const nk = i < 2 || i > 4 ? nat : 0; for (let e = 0; e < 3; e++) C[k * 3 + e] = lerp(ca[e], _o[e], nk);
        D[k] = road.dx(s); A[k * 4] = lat[i]; A[k * 4 + 1] = sl; A[k * 4 + 2] = h; A[k * 4 + 3] = solid;
        B[k * 4] = tun ? 1 : lamp; B[k * 4 + 1] = shade; B[k * 4 + 2] = yel; B[k * 4 + 3] = sn;
      }
      lo = Math.min(lo, y); hi = Math.max(hi, y); if (j === ROAD_ROWS / 2) g.boundingSphere.center.set(x, y, -L / 2);
    }
    g.boundingSphere.radius = L / 2 + 40 + (hi - lo); dirty(g);
  }

  *scatter() {
    const r = rng(this.idx * 7 + 13), T = this.T; let work = 0;
    const mid = this.R[(this.rows >> 1) + 1];
    for (const which of [0, 1]) {
      const B = which ? mid.b : mid.a; if (which && this.R[this.rows + 1].t <= 0) break;
      if (!which && this.R[1].t >= 1) continue;
      for (const [type, n, d0, d1, pw, sc, o] of B.scatter) {
        if (!n) continue;
        const tint = rgb(o.tint || '#ffffff');
        if (o.over) { if (r() < n * (which ? mid.t : 1 - mid.t)) { const sl = 40 + r() * 100, s = this.s0 + sl; this.put(type, sl, road.x(s), road.y(s), -Math.atan(road.dx(s)), (road.halfWidth(s) + 2.8) / 9, 1, 1); } continue; }
        for (const side of o.side ? [o.side] : [-1, 1]) {
          const dens = GRASSY.has(type) ? T.grass : T.dens, cnt = n < 6 ? (r() < n % 1 ? 1 : 0) + Math.floor(n) : Math.round(n * dens);
          for (let i = 0; i < cnt; i++) {
            const sl = o.grid ? (i + 0.5) / cnt * L : r() * L, d = d0 + (d1 - d0) * Math.pow(r(), pw), y = this.ground(sl, side, d), R = this.row, z = which ? R.zb : R.za, rq = r();
            if (++work % 400 === 0) yield;
            if (!z || (which ? rq > R.t : rq < R.t)) continue;
            if (y < R.waterY + (type.startsWith('rock') ? -1 : 0.9)) continue;
            if (o.city && (o.city > 0 ? z.city < 0.95 : z.city > 0.05)) continue;
            if (o.br && z.br > 0.02) continue;
            if (o.riv === 0 && side > 0 && z.riv > 0) continue;
            if (o.tun === 0 && tunnelAt(R.a.id, R.s, 12) && d < 26) continue;
            if (o.gal === 0 && galleryAt(R.a.id, R.s, 8) && d < 16) continue;
            if (z.vr !== undefined && d < (this.idx < 5 ? 75 : 13) && d > 3 && (side > 0 ? z.vr : 1 - z.vr) > 0.5 && OPEN.has(type) && (this.idx < 5 || r() < 0.86)) continue; // keep the drop open
            if (o.seine && z.seine < 0.9) continue;
            if (o.oasis && hash(this.idx >> 2, 9) < 0.6) continue;
            if ((type === 'rock' || type === 'rock2' || type === 'boulder') && this.slopeY < 0.55) continue;
            if (o.slope && this.slopeY < o.slope) continue;
            if (o.steep && this.slopeY > o.steep) continue;
            if (o.low && y > R.waterY + o.low) continue;
            const k = sc[0] + (sc[1] - sc[0]) * r() * r(), v = 0.78 + r() * 0.44, w = (r() - 0.5) * 0.14;
            let c = [tint[0] * v * (1 + w), tint[1] * v, tint[2] * v * (1 - w)], ex = null, rot = r() * 6.283, sy = k * (0.85 + r() * 0.3);
            if (type === 'parasol') c = rgb(['#d8342c', '#f2c230', '#2a78c0', '#2f9e5b', '#f07a2a'][(r() * 5) | 0]);
            if (type === 'neon') { const t = 'neon' + ((r() * 8) | 0); ex = SIGN[t]; rot = 0; sy = k; c = null; }
            if (['cabin', 'chalet', 'minka', 'mudhouse'].includes(type)) { rot = side * (0.2 + r() * 0.5) + (r() < 0.5 ? Math.PI / 2 : 0); c = null; sy = k; }
            if (type === 'creeper') rot = -side * (Math.PI / 2) + (r() - 0.5) * 0.5;
            if (type === 'bench') { rot = side > 0 ? Math.PI : 0; c = null; }
            if (type === 'snowbank') rot = (r() - 0.5) * 0.3;
            const sink = type.startsWith('rock') || type === 'boulder' ? 0.25 * k : type === 'jungle' || type === 'conifer' || type === 'snowfir' ? 0.25 : 0;
            const dd = Math.max(d, 2.05 + (GIRTH[type] || 0) * k), yy = dd > d ? this.ground(sl, side, dd) : y; // nothing may lean into the verge the rider can reach
            this.put(type, sl, this.xAt(sl, side * (R.half + dd)), yy - sink, rot, k, sy, k, c, ex);
          }
        }
      }
      yield;
    }
  }

  city() {
    const r = rng(this.idx * 31 + 5);
    for (const which of [0, 1]) for (let blk = 0; blk < 2; blk++) {
      const mid = this.R[Math.round((blk + 0.5) * this.rows / 2) + 1], B = which ? mid.b : mid.a, b = B.build, z = which ? mid.zb : mid.za;
      if (!b || !z || (which ? mid.t < 0.6 : mid.t > 0.6) || ('city' in z && z.city < 0.95)) continue;
      const base = blk * 96, id = B.id, br = Math.max(this.R[blk * this.rows / 2 + 1].za.br || 0, this.R[(blk + 1) * this.rows / 2 + 1].za.br || 0);
      for (const side of b.side ? [b.side] : [-1, 1]) {
        const open = br > 0 ? 1 : id === 'metro_ny' ? (side > 0 && z.riv > 0 ? 1 : 0) : id === 'paris' ? (side < 0 && z.seine > 0 ? 1 : 0) : 0;
        const rows = open ? b.sky || [] : id === 'metro_ny' ? b.rows.concat(b.sky) : b.rows;
        rows.forEach(([d0, h0, h1, w0 = 24, w1 = 44], ri) => {
          const first = ri === 0 && !open; let p = first ? 0 : r() * 8;
          const lim = first ? 84 : 92; let guard = 0;
          while (p < lim - 8 && guard++ < 14) {
            let w = Math.min(lim - p, w0 + (w1 - w0) * r()); if (lim - p - w < 8) w = lim - p;
            const dep = id === 'paris' ? 13 + r() * 3 : id === 'japan' ? 12 + r() * 8 : 16 + r() * 14, sl = base + p + w / 2, s = this.s0 + sl;
            const H = h0 + (h1 - h0) * Math.pow(r(), id === 'metro_ny' ? 1.7 : 1.2), glass = b.glass && r() < b.glass + (ri ? 0.12 : -0.15), st = glass ? 3 : b.style;
            const c = rgb(b.pal[(r() * b.pal.length) | 0]), v = 0.85 + r() * 0.3; c[0] *= v; c[1] *= v; c[2] *= v;
            const ang = -Math.atan(road.dx(s)), lat = side * (road.halfWidth(s) + d0 + dep / 2 + (first ? 0 : r() * 5)), x = road.x(s) + lat, y = road.y(s) - 2 - Math.abs(road.dy(s)) * w / 2;
            const ex = [r(), st, id === 'paris' ? 0.35 : 0.3 + r() * 0.35, first && id !== 'coast_rio' ? 1 : 0];
            const ww = w - (first && id !== 'japan' ? 0.15 : id === 'japan' ? 0.8 : 5);
            this.put('building', sl, x, y, ang, dep, H + 2, ww, c, ex);
            if (b.mansard) this.put('mansard', sl, x, y + H + 1.9, ang, dep + 0.5, 5.4, ww + 0.3);
            else if (H > 74 && r() < 0.75) {
              const k = 0.62 + r() * 0.16, h2 = H * (0.2 + r() * 0.3); this.put('building', sl, x, y + H, ang, dep * k, h2 + 2, ww * k, c, [ex[0], st, ex[2], 0]);
              if (r() < 0.4) this.put('spire', sl, x, y + H + h2 + 1.6, ang, dep * k * 0.8, 12 + r() * 16, ww * k * 0.8);
            } else if (id === 'metro_ny' && r() < 0.5) this.put('tank', sl, x + (r() - 0.5) * 5, y + H + 1.9, r() * 6, 1, 1, 1);
            else this.put('building', sl, x + (r() - 0.5) * dep * 0.4, y + H, ang, 5, 5, 5, c, [ex[0], 3, 0, 0]);
            // giant screens on the corner facing the traffic
            if (first && p === 0 && dep > 13 && id !== 'paris' && id !== 'coast_rio' && r() < 0.8) {
              const y0 = 6 + r() * Math.max(0, Math.min(H - 14, 18)), t = this.ad(r); this.put('screen', base - 0.35, road.x(this.s0 + base) + side * (road.halfWidth(s) + d0 + dep / 2), road.y(s) + y0, ang, Math.min(1.25, dep / 12.8), 1.15, 1, null, SIGN[t]);
            }
            p += w;
          }
        });
      }
    }
  }
  ad(r) { const q = r(); return q < 0.24 ? 'bbHero' : q < 0.4 ? 'bbWhite' : q < 0.55 ? 'bbNight' : ['bbCoffee', 'bbTyre', 'bbAir', 'bbHotel', 'bbSound'][(r() * 5) | 0]; }

  furniture() {
    const g = new Geo(), r = rng(this.idx * 17 + 3), R = this.R, rows = this.rows, stp = L / rows;
    const at = (sl) => R[Math.round(sl / stp) + 1];
    const own = (row) => (row.t > 0.5 ? [row.b, row.zb] : [row.a, row.za]);
    const pt = (sl, side, d, h) => { const s = this.s0 + sl; return [road.x(s) + side * (road.halfWidth(s) + d), road.y(s) + h, -sl]; };
    const face = (a, b, c, d, side) => (side > 0 ? g.quad(a, b, c, d) : g.quad(b, a, d, c));
    const STEP = 6; // guard rail, parapet, fence, wires
    for (const side of [-1, 1]) for (let sl = 0; sl < L; sl += STEP) {
      const row = at(sl), [B, z] = own(row), v = z.vr === undefined ? 0 : side > 0 ? z.vr : 1 - z.vr, a1 = sl + STEP;
      row.z = z;
      if (B.rail(row, v, side)) {
        g.col('#a9afb3', -0.75); const pr = [[0.44, 0], [0.52, -0.07], [0.6, 0], [0.68, -0.07], [0.76, 0]];
        for (let i = 0; i < 4; i++) face(pt(a1, side, 2.24 + pr[i][1], pr[i][0]), pt(sl, side, 2.24 + pr[i][1], pr[i][0]), pt(sl, side, 2.24 + pr[i + 1][1], pr[i + 1][0]), pt(a1, side, 2.24 + pr[i + 1][1], pr[i + 1][0]), side);
        g.col('#7d8387', -0.5); face(pt(sl, side, 2.26, 0.44), pt(a1, side, 2.26, 0.44), pt(a1, side, 2.26, 0.76), pt(sl, side, 2.26, 0.76), side);
        const q = pt(sl, side, 2.34, -0.7), t = pt(sl, side, 2.34, 0.74); g.beam(...q, ...t, 0.12);
        if (sl % 24 === 0) { g.col(side > 0 ? '#ffb040' : '#ff4a30', 3); const m = pt(sl, side, 2.15, 0.6); g.at(...m).box(0.02, 0.09, 0.09, false); g.at(); }
      }
      if (B.parapet && side < 0 && z.seine > 0.5) { g.col('#bfb297'); const lo = -0.2, hi = 1.05, a = 9.7, b = 10.25; face(pt(a1, side, a, lo), pt(sl, side, a, lo), pt(sl, side, a, hi), pt(a1, side, a, hi), side); face(pt(sl, side, b, -7), pt(a1, side, b, -7), pt(a1, side, b, hi), pt(sl, side, b, hi), side); face(pt(a1, side, a, hi), pt(sl, side, a, hi), pt(sl, side, b, hi), pt(a1, side, b, hi), side); }
      if (B.fence === side && !(z.br > 0.02)) {
        g.col('#8a7258'); const y0 = this.ground(sl, side, 3.6) - road.y(this.s0 + sl), y1 = this.ground(Math.min(a1, L - 0.01), side, 3.6) - road.y(this.s0 + a1);
        g.beam(...pt(sl, side, 3.6, y0 - 0.3), ...pt(sl, side, 3.6, y0 + 1.15), 0.13); for (const h of [0.45, 0.95]) g.beam(...pt(sl, side, 3.6, y0 + h), ...pt(a1, side, 3.6, y1 + h), 0.05, 0.11);
      }
      if (B.stones && v > 0.3) { g.col(sl % 12 ? '#e4e0d6' : '#b8433a'); const m = pt(sl + 2, side, 2.6, -0.06); g.at(m[0], m[1], m[2], r() * 0.5).box(0.32, 0.34 + r() * 0.2, 0.62); g.at(); }
    }
    // poles with sagging wires
    for (let k = 0; k < 4; k++) {
      const sl = k * 48, row = at(sl), [B, z] = own(row); if (!B.poles || z.br > 0 || z.city > 0.5) continue;
      const side = B.poles === 1 ? (z.vr !== undefined ? (z.vr > 0.5 ? -1 : 1) : 1) : B.poles, nx = at(sl + 48), z2 = own(nx)[1]; const d = 3.5, yo = (q) => Math.max(-0.6, this.ground(Math.min(q, L - 0.01), side, d) - road.y(this.s0 + q));
      const p = pt(sl, side, d, 0); this.put('pole', sl, p[0], p[1] + yo(sl), -Math.atan(road.dx(this.s0 + sl)), 1, 1, 1);
      if (z2.br > 0 || z2.city > 0.5 || (z.vr !== undefined && (z.vr > 0.5) !== (z2.vr > 0.5))) continue;
      g.col('#1b1c1e'); const h0 = yo(sl), h1 = yo(sl + 48);
      for (const [o, h] of [[-0.95, 7.95], [-0.45, 7.95], [0.45, 7.95], [0.95, 7.95]]) { let a = null; for (let i = 0; i <= 6; i++) { const t = i / 6, q = pt(sl + 48 * t, side, d + o * side, lerp(h0, h1, t) + h - Math.sin(t * Math.PI) * 0.9); if (a) { g.quad([a[0], a[1] - 0.018, a[2]], [q[0], q[1] - 0.018, q[2]], [q[0], q[1] + 0.018, q[2]], [a[0], a[1] + 0.018, a[2]]); g.quad([q[0], q[1] - 0.018, q[2]], [a[0], a[1] - 0.018, a[2]], [a[0], a[1] + 0.018, a[2]], [q[0], q[1] + 0.018, q[2]]); } a = q; } }
    }
    // reflector posts, snow stakes, lamps, curve chevrons
    for (let sl = 0; sl < L; sl += 8) {
      const row = at(sl), [B, z] = own(row), s = this.s0 + sl, tun = tunnelAt(B.id, s, 8);
      if (!tun) for (const side of [-1, 1]) {
        if (B.stakes && sl % 16 === 0) { const p = pt(sl, side, 2.55, 0); this.put('stake', sl, ...p.slice(0, 2), 0, 1, 1, 1); }
        else if (B.post && sl % B.post === 0 && !(z.city > 0.5) && !(z.br > 0)) { const p = pt(sl, side, 2.62, 0); this.put('post', sl, p[0], p[1] - 0.05, 0, 1, 1, 1); }
        if (B.lamps && sl % 32 === 16 && !('city' in z && z.city < 0.5) && (B.lamps === 2 || side < 0)) { const p = pt(sl, side, 2.95, 0); this.put(B.id === 'paris' ? 'lantern' : 'lamp', sl, p[0], p[1], side > 0 ? 0 : Math.PI, 1, 1, 1); }
      }
      const cv = road.curvature(s); if (!tun && !B.lamps && Math.abs(cv) > 0.0042 && sl % 16 === 8 && !(z.br > 0)) { const side = cv > 0 ? -1 : 1, p = pt(sl, side, 2.85, 0), q = SIGN.chevron; this.put('warn', sl, p[0], p[1], 0, 1, 0.85, 1, null, cv > 0 ? q : [q[0] + q[2], q[1], -q[2], q[3]]); }
    }
    // signs
    const row = at(96), [B, z] = own(row), s = this.s0 + 96, clear = !(z.br > 0) && !tunnelAt(B.id, s, 110) && !galleryAt(B.id, s, 110), city = B.lamps && z.city !== 0 && !('city' in z && z.city < 0.5);
    if (clear) {
      const i = mod(this.idx, 1 << 20);
      if (i % 14 === 6) { const h = road.halfWidth(s); this.put('gantry', 96, road.x(s), road.y(s), -Math.atan(road.dx(s)), (h + 2.8) / 8.6, 1, 1, null, SIGN[['serra', 'coast_rio', 'coast_california', 'metro_ny', 'brasil'].includes(B.id) ? 'dirGreen' : 'dirBlue']); }
      else if ((i % 3 === 0 || i === 1) && !city) {
        for (const side of r() < 0.5 ? [1, -1] : [-1, 1]) for (const d of [10.5, 14]) {
          const sl = 60 + r() * 70, y = this.ground(sl, side, d), ry = road.y(this.s0 + sl); if (y < ry - 4.5 || y > ry + 5 || y < this.row.waterY + 0.5) continue;
          this.put('board', sl, this.xAt(sl, side * (this.row.half + d)), Math.max(y, ry - 2.2), -side * 0.22 - Math.atan(road.dx(this.s0 + sl)), 1, 1, 1, null, SIGN[i === 1 ? 'bbHero' : this.ad(r)]); return this.finish(g);
        }
      } else if (i % 5 === 2) { const p = pt(70, 1, 4.4, 0); this.put('dirsign', 70, p[0], p[1], -0.1, 1, 1, 1, null, SIGN[['dirGreen', 'dirWhite', 'dirBrown', 'dirBlue'][(r() * 4) | 0]]); }
      else if (i % 4 === 1) { const p = pt(40, 1, 2.9, 0); this.put('warn', 40, p[0], p[1], 0, 0.95, 1, 1, null, SIGN[B.yellow ? ['diamond', 'km'][(r() * 2) | 0] : ['curve', 'limit', 'km'][(r() * 3) | 0]]); }
    }
    this.finish(g);
  }
  finish(g) {
    const old = this.extra.geometry; g.at(); this.extra.visible = !g.empty;
    if (!g.empty) { this.extra.geometry = g.build(); this.extra.geometry.computeBoundingSphere(); old.dispose(); }
  }
}

// ---- far terrain: coarse 2304 m tiles reaching +/- 5.4 km, drawn only where near chunks are absent ----
export const FL = 2304;
const FCOLS = [-6, 60, 150, 260, 390, 540, 680, 780, 880, 990, 1110, 1240, 1380, 1530, 1690, 1860, 2050, 2260, 2500, 2780, 3100, 3500, 4050, 4700, 5400];
export class FarTile {
  constructor(M, T) {
    this.rows = [20, 28, 36][T.detail]; this.mesh = new THREE.Mesh(terrainGeo(this.rows, FCOLS.length), M.far); this.mesh.visible = false;
    this.H = new Float32Array((this.rows + 3) * 2 * FCOLS.length); this.R = []; this.idx = null; this.ready = false;
  }
  *build(idx) { this.idx = idx; this.s0 = idx * FL; this.ready = false; this.mesh.visible = false; yield* fillTerrain(this.mesh.geometry, this.s0, FL, this.rows, FCOLS, this.H, this.R, true); this.ready = true; this.mesh.visible = true; }
}
