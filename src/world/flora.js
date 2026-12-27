// Plants: every tree is a trunk with real limbs that carry several overlapping lobes of leaf sprays.
import * as THREE from 'three';
import { Geo, rng, TAU } from './util.js';
import { LEAF, leafUV } from './textures.js';

const V = THREE.Vector3;
const _x = new V(), _y = new V(), _z = new V(), _t = new V();

// one leaf card centred on p, facing roughly along dir, with a soft "spherical" normal
function card(g, r, p, dir, w, h, cell, ao, nor, spin = r() * TAU) {
  _z.copy(dir).normalize(); _y.set(r() - 0.5, 1, r() - 0.5).normalize(); _x.crossVectors(_y, _z).normalize(); _y.crossVectors(_z, _x);
  const ca = Math.cos(spin), sa = Math.sin(spin), n = nor || dir, o = g.p.length / 3, nn = _t.copy(n).normalize(), c0 = g.C, warm = (r() - 0.5) * 0.26, val = 0.9 + 0.2 * r();
  g.C = [c0[0] * ao * val * (1 + warm), c0[1] * ao * val, c0[2] * ao * val * (1 - warm)];
  for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const q = (u - 0.5) * w, s = (v - 0.5) * h, i = q * ca - s * sa, j = q * sa + s * ca, t = leafUV(cell, u, v);
    g.vert(p.x + _x.x * i + _y.x * j, p.y + _x.y * i + _y.y * j, p.z + _x.z * i + _y.z * j, nn.x, nn.y, nn.z, t[0], t[1]);
  }
  g.C = c0; g.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
}
// tapered limb with the bark cell
function limb(g, a, b, r0, r1, seg = 5) {
  const d = _z.copy(b).sub(a).normalize(), up = Math.abs(d.y) > 0.9 ? new V(1, 0, 0) : new V(0, 1, 0);
  const x = new V().crossVectors(d, up).normalize(), y = new V().crossVectors(d, x), o = g.p.length / 3, L = a.distanceTo(b) / 6;
  for (let i = 0; i <= seg; i++) {
    const t = (i / seg) * TAU, nx = x.x * Math.cos(t) + y.x * Math.sin(t), ny = x.y * Math.cos(t) + y.y * Math.sin(t), nz = x.z * Math.cos(t) + y.z * Math.sin(t);
    const u0 = leafUV(LEAF.bark, i / seg, 0), u1 = leafUV(LEAF.bark, i / seg, Math.min(1, L));
    g.vert(a.x + nx * r0, a.y + ny * r0, a.z + nz * r0, nx, ny, nz, ...u0); g.vert(b.x + nx * r1, b.y + ny * r1, b.z + nz * r1, nx, ny, nz, ...u1);
    if (i) { const k = o + i * 2; g.i.push(k - 2, k, k - 1, k - 1, k, k + 1); }
  }
}
// crossed cards showing cell c of the baked tree atlas; w x h metres, normals bulge like a crown
export function impostor(c, w, h, y0) {
  const g = new Geo();
  for (let i = 0; i < 2; i++) {
    const a = i * Math.PI / 2 + 0.3, cx = Math.cos(a) * w / 2, s = Math.sin(a) * w / 2, o = g.p.length / 3;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const k = (u - 0.5) * 2, n = new V(cx * k * 0.6, h * (v - 0.25) * 0.5, s * k * 0.6).normalize(); g.col([1, 1, 1]);
      g.vert(cx * k, y0 + v * h, s * k, n.x, n.y, n.z, (c % 4 + u) / 4, (Math.floor(c / 4) + v) / 4);
    }
    g.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  return g.build();
}
// a few leaf sprays round the end of a branch; dark inside and below, light on top
function clump(g, r, c, R, n, cells, crown, k) {
  const p = new V(), d = new V(), nn = new V();
  for (let i = 0; i < n; i++) {
    const v = 1 - 2 * (i + 0.5) / n, a = i * 2.39996 + r() * 2, q = Math.sqrt(1 - v * v);
    p.set(Math.cos(a) * q, v * 0.8, Math.sin(a) * q).multiplyScalar(R * 0.5);
    d.set(r() - 0.5, (r() - 0.3) * 0.9, r() - 0.5).normalize().addScaledVector(p, 0.7 / R);
    nn.copy(p).normalize().multiplyScalar(0.55).addScaledVector(crown, 0.75); nn.y += 0.25; p.add(c);
    const s = R * (1.25 + 0.5 * r()); card(g, r, p, d, s, s, cells[(r() * cells.length) | 0], k * (0.68 + 0.36 * v + 0.10 * r()), nn);
  }
}
// H height, R reach, y0 height of the first limb, lobes: how many separate leaf masses, flat: umbrella crowns
export function broadleaf({ seed, H, R, y0 = 0.35, lobes = 6, trunk = 0.28, n = 24, per = 4, size = 1, cells = [LEAF.broad, LEAF.sprig, LEAF.dense], bark = '#8d7a68', flat = 0, lean = 0.5, weep = 0 }, dt) {
  const r = rng(seed), g = new Geo(), B = [], root = new V(0, -0.8, 0), lx = (r() - 0.5) * lean * 2, lz = (r() - 0.5) * lean * 2;
  const top = new V(lx, H * (flat ? 0.82 : 0.78), lz), mid = new V(lx * 0.25 + (r() - 0.5) * 0.3, H * y0, lz * 0.25 + (r() - 0.5) * 0.3), on = (t) => mid.clone().lerp(top, t);
  B.push({ c: top.clone().setY(H * (flat ? 0.88 : 0.80)), r: R * (flat ? 0.42 : 0.52), t: 1 });
  for (let i = 0; i < lobes; i++) {
    const t = flat ? 0.55 + 0.4 * r() : (i + 0.3 * r()) / lobes, a = i * 2.39996 + r() * 0.7, wide = flat ? 0.62 + 0.2 * r() : (0.42 + 0.32 * r()) * (1 - 0.45 * t), br = R * (flat ? 0.32 + 0.1 * r() : 0.40 + 0.14 * r());
    const y = flat ? H * (0.80 + 0.10 * r()) : H * (y0 + 0.13 + (0.78 - y0 - 0.13) * t) + 0.1 * R; B.push({ c: new V(lx * t + Math.cos(a) * R * wide, y, lz * t + Math.sin(a) * R * wide), r: br, t: t * 0.8 });
  }
  g.col(bark); limb(g, root, mid, trunk * 1.35, trunk * 0.78, dt ? 6 : 4); limb(g, mid, top, trunk * 0.72, trunk * 0.18, dt ? 5 : 3);
  if (dt > 1) for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + r(); limb(g, new V(Math.cos(a) * trunk * 2.4, -0.5, Math.sin(a) * trunk * 2.4), new V(Math.cos(a) * trunk * 0.4, 0.9 + r() * 0.5, Math.sin(a) * trunk * 0.4), trunk * 0.4, 0.03, 3); } // buttress roots
  const lo = Math.min(...B.map((b) => b.c.y - b.r)), hi = H, tot = B.reduce((a, b) => a + b.r * b.r, 0), N = n * [0.62, 0.85, 1.12][dt], P = [Math.max(3, per - 1), per, per + 1][dt], K = [1.25, 1.1, 1][dt], c = new V(), cr = new V(), mc = new V(lx, H * 0.62, lz);
  for (const b of B) {
    g.col(bark, 0, 0.85); if (dt) { const s = on(b.t * 0.75), e = b.c.clone(), k = s.clone().lerp(e, 0.55); k.y -= b.r * 0.12; limb(g, s, k, trunk * 0.36, trunk * 0.2, 4); limb(g, k, e, trunk * 0.2, 0.03, 3); }
    const m = Math.max(3, Math.round(N * b.r * b.r / tot)); g.col([1, 1, 1]);
    for (let i = 0; i < m; i++) {
      const v = 1 - (flat ? 1.25 : 1.6) * (i + 0.5) / m, a = i * 2.39996 + r() * 0.8, q = Math.sqrt(1 - v * v), k = 0.62 + 0.25 * r();
      cr.set(Math.cos(a) * q, v, Math.sin(a) * q); c.copy(b.c).addScaledVector(cr, b.r * k); if (flat) c.y = b.c.y + v * b.r * 0.42; if (weep && v < 0.1) c.y -= weep * r();
      let inside = 0; for (const o of B) if (o !== b) inside = Math.max(inside, 1 - c.distanceTo(o.c) / (o.r * 0.95)); if (inside > 0.35) continue;
      const h = (c.y - lo) / (hi - lo); cr.multiplyScalar(0.6).addScaledVector(_t.copy(c).sub(mc).normalize(), 0.55).normalize();
      clump(g, r, c, b.r * 0.62 * size * K * (0.85 + 0.4 * r()), P, cells, cr, (0.52 + 0.55 * h) * (0.86 + 0.2 * v) * (1 - 0.45 * Math.max(0, inside)));
    }
  }
  return g.build();
}
// layered boughs that droop with age, uneven like a wild fir
export function conifer(seed, H, R, cell, dt) {
  const r = rng(seed), g = new Geo(), tiers = [9, 14, 18][dt]; g.col('#5d4c3f'); limb(g, new V(0, -0.8, 0), new V(0, H * 0.97, 0), 0.24, 0.02, 5); g.col([1, 1, 1]);
  for (let t = 0; t < tiers; t++) {
    const k = t / tiers, y = H * (0.07 + 0.90 * Math.pow(k, 0.92)), L0 = R * Math.pow(1 - k, 0.82) * (0.86 + 0.28 * r()) + 0.16, n = Math.max(4, Math.round((dt ? 8 : 6.5) - k * 3.5));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + t * 2.4 + r() * 0.6, ca = Math.cos(a), sa = Math.sin(a), L = L0 * (0.62 + r() * 0.55), w = L * (1.0 + 0.25 * r()) + 0.12, dr = L * (0.66 - 0.55 * k + (r() - 0.5) * 0.22), yy = y + (r() - 0.5) * H * 0.045, o = g.p.length / 3, val = 0.86 + 0.28 * r();
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const q = (u - 0.5) * w, tt = leafUV(cell, u, v); g.col([1, 1, 1], 0, (0.24 + 0.66 * v + 0.14 * k) * val);
        const nn = _t.set(ca * 0.8 - sa * (u - 0.5) * 0.5, 0.62, sa * 0.8 + ca * (u - 0.5) * 0.5).normalize();
        g.vert(ca * L * v - sa * q, yy - dr * v * v - Math.abs(u - 0.5) * w * 0.34, sa * L * v + ca * q, nn.x, nn.y, nn.z, tt[0], tt[1]);
      }
      g.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  }
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI, o = g.p.length / 3; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const tt = leafUV(cell, 0.5 + (u - 0.5) * 0.35, v); g.col([1, 1, 1], 0, 0.9); g.vert(Math.cos(a) * (u - 0.5) * 0.42 * (1 - v), H * 0.90 + v * H * 0.12, Math.sin(a) * (u - 0.5) * 0.42 * (1 - v), 0, 0.8, 0.6, tt[0], tt[1]); } g.i.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  return g.build();
}
function frondCrown(g, r, c, n, L, w, up) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU * 1.618 + r() * 0.5, ca = Math.cos(a), sa = Math.sin(a), old = i < n * 0.22, e = old ? -0.55 - 0.5 * r() : up * (r() * 1.45 - 0.05), S = 5, l = L * (old ? 0.7 : 0.85 + 0.3 * r()), tw = (r() - 0.5) * 0.5;
    for (const side of [-1, 1]) { // two halves folded along the rib
      const o = g.p.length / 3;
      for (let k = 0; k <= S; k++) {
        const t = k / S, rad = l * (t - 0.16 * t * t) * (old ? 0.7 : 1), y = l * (e * t - (0.42 + Math.max(0, e) * 0.85) * t * t), hw = w * 0.5;
        for (const s of [0, side]) {
          const uv = leafUV(LEAF.palm, s * 0.5 + 0.5, t * 0.98), dy = -0.42 * hw * Math.abs(s) + tw * s * hw * t; g.col(old ? [1.25, 0.95, 0.6] : [1, 1, 1], 0, (0.5 + 0.42 * t) * (0.8 + 0.25 * Math.max(-0.4, e)));
          const nn = _t.set(ca * t * 0.6 - sa * s * 0.5, 0.9, sa * t * 0.6 + ca * s * 0.5).normalize(); g.vert(c.x + ca * rad - sa * hw * s, c.y + y + dy, c.z + sa * rad + ca * hw * s, nn.x, nn.y, nn.z, uv[0], uv[1]);
        }
        if (k) { const q = o + k * 2; g.i.push(q - 2, q - 1, q, q, q - 1, q + 1); }
      }
    }
  }
}
export function palm(seed, H, n, L = 3.6) {
  const r = rng(seed), g = new Geo(); g.col('#a08d78'); let p = new V(0, -0.6, 0); const b = 0.5 + r() * 0.8;
  for (let i = 1; i <= 5; i++) { const t = i / 5, q = new V(b * t * t, H * t, b * 0.3 * Math.sin(t * 2)); limb(g, p, q, 0.22 - t * 0.09 + (i === 1 ? 0.14 : 0), 0.22 - t * 0.1, 6); p = q; }
  g.col('#8a6a45'); limb(g, p.clone().add(new V(0, -0.45, 0)), p.clone().add(new V(0, 0.35, 0)), 0.13, 0.24, 6);           // boots of old leaves
  g.col('#6d5a2c'); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; limb(g, p.clone().add(new V(Math.cos(a) * 0.24, -0.28, Math.sin(a) * 0.24)), p.clone().add(new V(Math.cos(a) * 0.3, 0.02, Math.sin(a) * 0.3)), 0.13, 0.1, 4); } // coconuts
  frondCrown(g, r, p.clone().add(new V(0, 0.2, 0)), n, L, 1.5, 1); return g.build();
}
export function araucaria(seed, H) { // candelabra crown of southern Brazil
  const r = rng(seed), g = new Geo(); g.col('#6f5c4c'); limb(g, new V(0, -0.8, 0), new V(0.1, H, 0), 0.38, 0.16, 6);
  for (let t = 0; t < 4; t++) {
    const n = 10 - t * 2, y = H * (0.74 + t * 0.075), L = (4.7 - t * 1.05);
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + t + r() * 0.3, l = L * (0.8 + 0.35 * r()), ca = Math.cos(a), sa = Math.sin(a), m = new V(ca * l * 0.6, y + 0.35, sa * l * 0.6), e = new V(ca * l, y + 1.5 + t * 0.2, sa * l);
      g.col('#6f5c4c'); limb(g, new V(0, y, 0), m, 0.09, 0.06, 3); limb(g, m, e, 0.06, 0.03, 3); g.col([1, 1, 1]);
      card(g, r, e, new V(ca * 0.4, 1, sa * 0.4), 2.1, 2.1, LEAF.needle, 1.0, new V(ca, 1.6, sa)); card(g, r, e.clone().multiplyScalar(0.98), new V(ca, 0.2, sa), 1.9, 1.5, LEAF.needle, 0.72, new V(ca, 1, sa)); card(g, r, m.clone().lerp(e, 0.6), new V(-sa, 0.3, ca), 1.5, 1.3, LEAF.needle, 0.6, new V(ca, 1.2, sa));
    }
  }
  return g.build();
}
// a loose patch of blades: many small leaning cards instead of one cross, so no star shape shows
export function patch(cell, R, h, n, w = 0.8, seed = 3, lean = 0.3) {
  const g = new Geo(), r = rng(seed);
  for (let i = 0; i < n; i++) {
    const q = R * Math.sqrt((i + 0.4) / n), b = i * 2.39996, x = Math.cos(b) * q, z = Math.sin(b) * q, a = r() * Math.PI, ca = Math.cos(a), sa = Math.sin(a), hh = h * (0.65 + 0.55 * r()) * (1 - 0.35 * q / R), ww = w * (0.8 + 0.5 * r()), le = (r() - 0.5) * 2 * lean * hh, o = g.p.length / 3, t = 0.9 + 0.2 * r();
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const k = (u - 0.5) * ww, uv = leafUV(cell, u, v); g.col([1, 1, 1], 0, (0.42 + 0.66 * v) * t); g.vert(x + ca * k - sa * le * v, v * hh - 0.07, z + sa * k + ca * le * v, 0, 1, 0, uv[0], uv[1]); }
    g.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  return g.build();
}
export function bush(seed, cells, n, R, H) {
  const r = rng(seed), g = new Geo(), c = new V(), cr = new V(); g.col([1, 1, 1]);
  for (let i = 0; i < n; i++) { const a = i * 2.39996, q = i ? 0.3 + 0.7 * r() : 0; c.set(Math.cos(a) * R * 0.72 * q, H * (0.60 - 0.34 * q + 0.16 * r()), Math.sin(a) * R * 0.72 * q); cr.copy(c).setY(H * 0.7).normalize(); clump(g, r, c, R * (0.45 + 0.2 * r()), 4, cells, cr, 0.8 + 0.25 * r()); }
  return g.build();
}
// vines hanging down a rock face that looks towards +z: separate ragged strands and shrubs on top, no carpet edge
export function creeper(seed, n) {
  const r = rng(seed), g = new Geo(), c = new V(), cr = new V(0, 0.8, 0.6);
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * 4.4, h = 1.2 + r() * r() * 4.6, w = 0.8 + r() * 0.7, y = 0.4 + r() * 1.0 - Math.abs(x) * 0.25, z = r() * 0.3, le = 0.18 + r() * 0.35, rot = (r() - 0.5) * 0.5, o = g.p.length / 3, u0 = r() * 0.55;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const t = leafUV(LEAF.creeper, u0 + u * 0.45, v); g.col([1, 1, 1], 0, 0.55 + 0.5 * v); const nar = (u - 0.5) * w * (0.45 + 0.55 * v); g.vert(x + nar + rot * h * (1 - v), y - h * (1 - v), z + le * h * (1 - v), (u - 0.5) * 0.7, 0.5, 0.7, t[0], t[1]); }
    g.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
    if (i % 2 === 0) { c.set(x, y + 0.1, 0.2); clump(g, r, c, 0.42 + 0.3 * r(), 3, [LEAF.dense, LEAF.fern, LEAF.sprig], cr, 0.85); }
  }
  return g.build();
}
