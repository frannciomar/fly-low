// Geometry toolkit for the cockpit: smooth parametric surfaces, sweeps, batching by material, baked AO.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const spow = (x, p) => Math.sign(x) * Math.pow(Math.abs(x), p);

export function mat4({ p = [0, 0, 0], r = [0, 0, 0], s = 1 } = {}) {
  const sc = Array.isArray(s) ? V(...s) : V(s, s, s);
  return new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), sc);
}

/** Smooth surface from fn(u, v, out). Outward normal is dP/du x dP/dv. UVs are in metres. */
export function grid(fn, nu, nv, { wrap = false, flip = false, toward = null } = {}) {
  const w = nu + 1, pos = new Float32Array(w * (nv + 1) * 3), nor = new Float32Array(pos.length), uv = new Float32Array(w * (nv + 1) * 2);
  const p = V(0, 0, 0);
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    fn(i / nu, j / nv, p); p.toArray(pos, (j * w + i) * 3);
  }
  const at = (i, j, o) => o.fromArray(pos, (j * w + i) * 3);
  const a = V(0, 0, 0), b = V(0, 0, 0), du = V(0, 0, 0), dv = V(0, 0, 0), n = V(0, 0, 0);
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const i0 = i > 0 ? i - 1 : wrap ? nu - 1 : 0, i1 = i < nu ? i + 1 : wrap ? 1 : nu;
    du.subVectors(at(i1, j, a), at(i0, j, b));
    dv.subVectors(at(i, Math.min(nv, j + 1), a), at(i, Math.max(0, j - 1), b));
    if (du.lengthSq() < 1e-13) { // pole: borrow the neighbouring ring
      const k = j < nv / 2 ? j + 1 : j - 1;
      n.set(0, 0, 0);
      for (let q = 0; q < nu; q++) n.add(a.subVectors(at(q, j, a), at(q, k, b)));
      if (flip) n.negate();
    } else n.crossVectors(du, dv);
    n.normalize(); if (flip) n.negate();
    n.toArray(nor, (j * w + i) * 3);
  }
  if (toward) { // open panels: orient the visible side to a point (usually the rider's eye)
    let k = 0;
    for (let q = 0; q < pos.length; q += 3) k += nor[q] * (toward.x - pos[q]) + nor[q + 1] * (toward.y - pos[q + 1]) + nor[q + 2] * (toward.z - pos[q + 2]);
    flip = k < 0;
    if (flip) for (let q = 0; q < nor.length; q++) nor[q] = -nor[q];
  }
  const mj = nv >> 1, mi = nu >> 1;
  const cu = [0], cv = [0];
  for (let i = 1; i <= nu; i++) cu[i] = cu[i - 1] + at(i, mj, a).distanceTo(at(i - 1, mj, b));
  for (let j = 1; j <= nv; j++) cv[j] = cv[j - 1] + at(mi, j, a).distanceTo(at(mi, j - 1, b));
  const idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    uv[(j * w + i) * 2] = cu[i]; uv[(j * w + i) * 2 + 1] = cv[j];
    if (i < nu && j < nv) {
      const q = j * w + i;
      if (flip) idx.push(q, q + w, q + 1, q + 1, q + w, q + w + 1);
      else idx.push(q, q + 1, q + w, q + 1, q + w + 1, q + w);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/**
 * Tube along a spline. r(t) -> [a, b] half-sizes along `side` and its perpendicular; n = superellipse exponent.
 * disp(t, phi, sideCos, upSin) adds metres along the radius. Ends are rounded unless cap is false.
 */
export function sweep(points, { r, side = V(1, 0, 0), seg = 24, rad = 16, n = 2, cap = true, disp = null, tension = 0.5, closed = false }) {
  const curve = new THREE.CatmullRomCurve3(points.map((q) => (q.isVector3 ? q : V(...q))), closed, 'catmullrom', tension);
  const radius = typeof r === 'function' ? r : () => (Array.isArray(r) ? r : [r, r]);
  const capN = cap === 'flat' ? 2 : cap ? 3 : 0, rows = seg + capN * 2, e = 2 / n;
  const T = V(0, 0, 0), S = V(0, 0, 0), N = V(0, 0, 0), C = V(0, 0, 0);
  return grid((u, v, o) => {
    const k = Math.round(v * rows);
    let t = clamp((k - capN) / seg), shrink = 1, push = 0;
    if (cap && k < capN) { const a = (1 - k / capN) * Math.PI / 2; shrink = Math.cos(a); push = -Math.sin(a); }
    if (cap && k > seg + capN) { const a = ((k - seg - capN) / capN) * Math.PI / 2; shrink = Math.cos(a); push = Math.sin(a); }
    if (shrink < 1e-6) shrink = 0;
    curve.getPoint(t, C); curve.getTangent(t, T);
    S.copy(side).addScaledVector(T, -side.dot(T)).normalize(); N.crossVectors(T, S);
    const [a, b] = radius(t), phi = u * Math.PI * 2;
    const c = spow(Math.cos(phi), e), s = spow(Math.sin(phi), e);
    const d = disp ? disp(t, phi, c, s) : 0;
    o.copy(C).addScaledVector(S, (a + d) * c * shrink).addScaledVector(N, (b + d) * s * shrink)
      .addScaledVector(T, push * Math.min(a, b) * (cap === 'flat' ? 0.25 : 0.9));
  }, rad, rows, { wrap: true });
}

/** Lathe profile [[radius, height], ...] around +Z; hard edges are split where the profile turns sharply. */
export function lathe(profile, seg = 28, sharp = 0.6) {
  // orient outwards whichever way the profile was written
  let area = 0; const mz = profile.reduce((a, q) => a + q[1], 0) / profile.length;
  for (let i = 1; i < profile.length; i++) {
    const [r0, z0] = profile[i - 1], [r1, z1] = profile[i];
    area += (z1 - z0) * (r0 + r1) / 2 - (r1 - r0) * ((z0 + z1) / 2 - mz);
  }
  if (area < 0) profile = profile.slice().reverse();
  const parts = []; let run = [profile[0]];
  for (let i = 1; i < profile.length; i++) {
    run.push(profile[i]);
    const a = profile[i - 1], b = profile[i], c = profile[i + 1];
    if (!c) break;
    const t = Math.abs(Math.atan2(Math.sin(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])), Math.cos(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]))));
    if (t > sharp) { parts.push(run); run = [b]; }
  }
  parts.push(run);
  return mergeGeometries(parts.map((q) => grid((u, v, o) => {
    const k = Math.round(v * (q.length - 1)), a = u * Math.PI * 2;
    o.set(Math.cos(a) * q[k][0], Math.sin(a) * q[k][0], q[k][1]);
  }, seg, q.length - 1, { wrap: true })));
}

/** Superellipsoid blob: rounded pads, armour, buttons. */
export function blob(rx, ry, rz, { n = 2.6, m = 2.6, nu = 16, nv = 8, warp = null } = {}) {
  return grid((u, v, o) => {
    const a = u * Math.PI * 2, b = (v - 0.5) * Math.PI;
    const cb = v === 0 || v === 1 ? 0 : Math.pow(Math.cos(b), 2 / m);
    o.set(spow(Math.cos(a), 2 / n) * cb * rx, spow(Math.sin(a), 2 / n) * cb * ry, spow(Math.sin(b), 2 / m) * rz);
    if (warp) warp(o);
  }, nu, nv, { wrap: true });
}

/** Bevelled plate from a closed list of 2D points; smooth outline, crisp chamfer. */
export function plate(pts, depth, { bevel = 0.003, spline = true, holes = [], curve = 48, bevelSegments = 3, tess = 0 } = {}) {
  const v2 = pts.map((q) => new THREE.Vector2(...q));
  const shape = spline ? new THREE.Shape(new THREE.SplineCurve([...v2, v2[0]]).getPoints(curve).slice(0, -1)) : new THREE.Shape(v2);
  holes.forEach(([x, y, a, b]) => shape.holes.push(new THREE.Path().absellipse(x, y, a, b, 0, Math.PI * 2, true)));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments, curveSegments: 20 });
  return creased(tess ? new TessellateModifier(tess, 5).modify(g) : g, 0.75); // even vertices keep the baked AO clean
}

export function roundRectPts(w, h, r, k = 6, taper = 0) {
  const out = [];
  [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], c) => {
    for (let i = 0; i <= k; i++) {
      const a = (c + i / k) * Math.PI / 2;
      const y = sy * (h / 2 - r) + Math.sin(a) * r;
      out.push([(sx * (w / 2 - r) + Math.cos(a) * r) * (1 + taper * (y / h)), y]);
    }
  });
  return out;
}

// smooth normals across shallow edges, keep hard ones (indexed output)
function creased(g, angle) {
  g = g.index ? g.toNonIndexed() : g;
  const p = g.attributes.position, n = p.count, fn = new Float32Array(n * 3), map = new Map();
  const a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0), key = new Array(n);
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    b.sub(a); c.sub(a); a.crossVectors(b, c);
    for (let k = 0; k < 3; k++) {
      a.toArray(fn, (i + k) * 3);
      const q = i + k, h = `${Math.round(p.getX(q) * 2e4)},${Math.round(p.getY(q) * 2e4)},${Math.round(p.getZ(q) * 2e4)}`;
      key[q] = h; (map.get(h) || map.set(h, []).get(h)).push(q);
    }
  }
  const out = new Float32Array(n * 3), cos = Math.cos(angle);
  for (let i = 0; i < n; i++) {
    a.fromArray(fn, i * 3); const la = a.length() || 1; c.set(0, 0, 0);
    for (const q of map.get(key[i])) { b.fromArray(fn, q * 3); if (b.dot(a) >= cos * la * b.length()) c.add(b); }
    c.normalize().toArray(out, i * 3);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return g;
}

const white = new THREE.Color(1, 1, 1);
function prep(g, m, color, uvScale) {
  g = g.clone();
  if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  if (uvScale) { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * uvScale[0], u.getY(i) * uvScale[1]); }
  if (m) {
    g.applyMatrix4(m);
    if (m.determinant() < 0) { const q = g.index.array; for (let i = 0; i < q.length; i += 3) { const t = q[i]; q[i] = q[i + 1]; q[i + 1] = t; } }
  }
  if (!g.attributes.color) {
    const c = color ? new THREE.Color(color) : white, n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  }
  return g;
}

/** Collects parts per material and emits one mesh per material. */
export class Batch {
  constructor(root = null) { this.map = new Map(); this.root = root; }
  add(key, geo, t = null, color = null, uvScale = null) {
    let m = t ? (t.isMatrix4 ? t : mat4(t)) : null;
    if (this.root) m = m ? this.root.clone().multiply(m) : this.root;
    (this.map.get(key) || this.map.set(key, []).get(key)).push(prep(geo, m, color, uvScale));
    return this;
  }
  build(group, mats) {
    const out = [];
    for (const [k, list] of this.map) {
      const mesh = new THREE.Mesh(mergeGeometries(list), mats[k]);
      mesh.name = k; group.add(mesh); out.push(mesh);
    }
    return out;
  }
}

/** Occupancy-grid ambient occlusion baked into vertex colours. `meshes` in camera space. */
export function bakeAO(root, meshes) {
  const cell = 0.007, min = V(-0.62, -0.62, -1.15), dim = [178, 104, 166], occ = new Uint8Array(dim[0] * dim[1] * dim[2]);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), M = new THREE.Matrix4(), NM = new THREE.Matrix3();
  const id = (x, y, z) => {
    const i = ((x - min.x) / cell) | 0, j = ((y - min.y) / cell) | 0, k = ((z - min.z) / cell) | 0;
    return i < 0 || j < 0 || k < 0 || i >= dim[0] || j >= dim[1] || k >= dim[2] ? -1 : i + dim[0] * (j + dim[1] * k);
  };
  const a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0), p = V(0, 0, 0), n = V(0, 0, 0);
  for (const m of meshes) {
    M.multiplyMatrices(inv, m.matrixWorld);
    const q = m.geometry.attributes.position, ix = m.geometry.index.array;
    for (let i = 0; i < ix.length; i += 3) {
      a.fromBufferAttribute(q, ix[i]).applyMatrix4(M); b.fromBufferAttribute(q, ix[i + 1]).applyMatrix4(M); c.fromBufferAttribute(q, ix[i + 2]).applyMatrix4(M);
      b.sub(a); c.sub(a);
      const s = Math.min(40, Math.ceil(Math.max(b.length(), c.length()) / 0.006));
      for (let u = 0; u <= s; u++) for (let v = 0; v <= s - u; v++) {
        const k = id(a.x + (b.x * u + c.x * v) / s, a.y + (b.y * u + c.y * v) / s, a.z + (b.z * u + c.z * v) / s);
        if (k >= 0) occ[k] = 1;
      }
    }
  }
  const dirs = [];
  for (let i = 0; i < 26; i++) { const y = 1 - (2 * i + 1) / 26, r = Math.sqrt(1 - y * y), t = i * 2.39996; dirs.push([Math.cos(t) * r, y, Math.sin(t) * r]); }
  const steps = [0.012, 0.022, 0.036, 0.056, 0.085];
  for (const m of meshes) {
    M.multiplyMatrices(inv, m.matrixWorld); NM.getNormalMatrix(M);
    const q = m.geometry.attributes.position, nn = m.geometry.attributes.normal, col = m.geometry.attributes.color;
    for (let i = 0; i < q.count; i++) {
      p.fromBufferAttribute(q, i).applyMatrix4(M); n.fromBufferAttribute(nn, i).applyMatrix3(NM).normalize();
      p.addScaledVector(n, 0.011);
      let sum = 0, tot = 0;
      for (const d of dirs) {
        const w = d[0] * n.x + d[1] * n.y + d[2] * n.z;
        if (w < 0.25) continue;
        tot += w;
        for (let k = 0; k < 5; k++) {
          const h = id(p.x + d[0] * steps[k], p.y + d[1] * steps[k], p.z + d[2] * steps[k]);
          if (h >= 0 && occ[h]) { sum += w * (1 - k * 0.15); break; }
        }
      }
      const f = Math.max(0.22, 1 - 0.95 * (tot ? sum / tot : 0));
      col.setXYZ(i, col.getX(i) * f, col.getY(i) * f, col.getZ(i) * f);
    }
    col.needsUpdate = true;
  }
}
