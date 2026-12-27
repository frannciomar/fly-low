// Maths, seeded noise and a small merged-geometry builder shared by the world module.
import * as THREE from 'three';

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mod = (a, n) => ((a % n) + n) % n;
export const TAU = Math.PI * 2;

export function rng(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const P = new Uint8Array(512), V = new Float32Array(256);
{
  const r = rng(77);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  for (let i = 0; i < 256; i++) V[i] = r();
}
export const hash = (i, j = 0) => V[P[(i & 255) + P[j & 255]]];

// value noise 0..1
export function noise(x, y = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = P[yi & 255], b = P[(yi + 1) & 255], X = xi & 255, X1 = (xi + 1) & 255;
  const v00 = V[P[X + a]], v10 = V[P[X1 + a]], v01 = V[P[X + b]], v11 = V[P[X1 + b]];
  return (v00 + (v10 - v00) * fx) * (1 - fy) + (v01 + (v11 - v01) * fx) * fy;
}
export const fbm = (x, y) => noise(x, y) * 0.533 + noise(x * 2.1 + 7, y * 2.1) * 0.267 + noise(x * 4.3, y * 4.3 + 3) * 0.133 + noise(x * 8.7, y * 8.7) * 0.067;
// sharp mountain ridges 0..1
export function ridged(x, y) {
  let a = 0.55, f = 1, sum = 0, w = 1;
  for (let i = 0; i < 4; i++) {
    let n = 1 - Math.abs(noise(x * f + i * 17.3, y * f) * 2 - 1);
    n *= n * w;
    sum += n * a; w = clamp(n * 1.8); a *= 0.5; f *= 2.13;
  }
  return sum;
}

const _c = new THREE.Color();
export function rgb(hex) { _c.set(hex); return [_c.r, _c.g, _c.b]; }

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3();

// Accumulates coloured primitives in one geometry. glow > 0 lights up at night, glow < 0 = metal.
export class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.g = []; this.a = []; this.an = null; this.i = []; this.m = new THREE.Matrix4(); this.C = [1, 1, 1]; this.G = 0; this.stack = null; }
  col(hex, glow = 0, k = 1) { const c = Array.isArray(hex) ? hex : rgb(hex); this.C = [c[0] * k, c[1] * k, c[2] * k]; this.G = glow; return this; }
  at(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    this.m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
    if (this.stack) this.m.premultiply(this.stack);
    return this;
  }
  // shader animation of the next vertices: 1 spin about local z round (0, p) | 2 cloth, p = freedom | 3 floating hull | 4 blinking lamp, p = phase | 5 traffic light, p = 0 red 1 amber 2 green
  move(kind = 0, p = 0) { this.an = kind ? [kind, p] : null; return this; }
  within(x, y, z, ry = 0, s = 1) { this.stack = null; this.at(x, y, z, ry, 0, 0, s); this.stack = this.m.clone(); return this; }
  free() { this.stack = null; return this.at(); }
  vert(x, y, z, nx, ny, nz, u = 0, v = 0) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(this.C[0], this.C[1], this.C[2]); this.u.push(u, v); this.g.push(this.G); if (this.an) this.a[this.p.length / 3 - 1] = this.an;
    return this.p.length / 3 - 1;
  }
  tri(a, b, c) { this.i.push(a, b, c); }
  geom(g) {
    const o = this.p.length / 3, P0 = g.attributes.position, N = g.attributes.normal, T = g.attributes.uv;
    _nm.getNormalMatrix(this.m);
    for (let k = 0; k < P0.count; k++) {
      _v.fromBufferAttribute(P0, k).applyMatrix4(this.m);
      _n.fromBufferAttribute(N, k).applyMatrix3(_nm).normalize();
      this.vert(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z, T ? T.getX(k) : 0, T ? T.getY(k) : 0);
    }
    if (g.index) for (let k = 0; k < g.index.count; k++) this.i.push(g.index.getX(k) + o);
    else for (let k = 0; k < P0.count; k++) this.i.push(k + o);
    g.dispose();
    return this;
  }
  // box standing on the local origin
  box(w, h, d, base = true) { const g = new THREE.BoxGeometry(w, h, d), T = g.attributes.uv; for (let i = 0; i < 24; i++) { const f = i >> 2; T.setXY(i, T.getX(i) * (f < 2 ? d : w), T.getY(i) * (f === 2 || f === 3 ? d : h)); } if (base) g.translate(0, h / 2, 0); return this.geom(g); }
  cyl(r0, r1, h, seg = 8, open = false) { const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, open); g.translate(0, h / 2, 0); return this.geom(g); }
  ball(r, a = 10, b = 8) { return this.geom(new THREE.SphereGeometry(r, a, b)); }
  lathe(pts, seg = 14) { return this.geom(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg)); }
  // flat quad, counter clockwise
  quad(p0, p1, p2, p3, uv) {
    _a.set(...p0).applyMatrix4(this.m); _b.set(...p1).applyMatrix4(this.m); _d.set(...p2).applyMatrix4(this.m); _w.set(...p3).applyMatrix4(this.m);
    _n.copy(_b).sub(_a).cross(_u.copy(_d).sub(_a)).normalize();
    if (_n.lengthSq() < 0.5) _n.copy(_d).sub(_a).cross(_u.copy(_w).sub(_a)).normalize(); // first triangle has no area
    const t = uv || [0, 0, 1, 0, 1, 1, 0, 1];
    const i = this.vert(_a.x, _a.y, _a.z, _n.x, _n.y, _n.z, t[0], t[1]);
    this.vert(_b.x, _b.y, _b.z, _n.x, _n.y, _n.z, t[2], t[3]);
    this.vert(_d.x, _d.y, _d.z, _n.x, _n.y, _n.z, t[4], t[5]);
    this.vert(_w.x, _w.y, _w.z, _n.x, _n.y, _n.z, t[6], t[7]);
    this.i.push(i, i + 1, i + 2, i, i + 2, i + 3);
    return this;
  }
  // square bar between two points
  beam(ax, ay, az, bx, by, bz, t = 0.3, t2 = t) {
    _a.set(ax, ay, az).applyMatrix4(this.m); _b.set(bx, by, bz).applyMatrix4(this.m);
    _d.copy(_b).sub(_a).normalize();
    _u.set(0, 1, 0); if (Math.abs(_d.y) > 0.9) _u.set(1, 0, 0);
    _w.crossVectors(_d, _u).normalize(); _u.crossVectors(_w, _d);
    for (let k = 0; k < 4; k++) {
      const s = k < 2 ? 1 : -1, N = k & 1 ? _u : _w, T = k & 1 ? _w : _u;
      const hn = (k & 1 ? t2 : t) / 2 * s, ht = (k & 1 ? t : t2) / 2;
      const f = this.p.length / 3;
      for (const [e, q] of [[_a, -1], [_a, 1], [_b, 1], [_b, -1]]) {
        this.vert(e.x + N.x * hn + T.x * ht * q, e.y + N.y * hn + T.y * ht * q, e.z + N.z * hn + T.z * ht * q, N.x * s, N.y * s, N.z * s);
      }
      // orientation: make the face point along +N*s
      const cw = _v.crossVectors(T, _d).dot(N) * s > 0;
      if (cw) this.i.push(f, f + 1, f + 2, f, f + 2, f + 3); else this.i.push(f, f + 2, f + 1, f, f + 3, f + 2);
    }
    return this;
  }
  get empty() { return this.i.length === 0; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.u), 2));
    g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(this.g), 1));
    const n = this.p.length / 3;
    if (this.a.length) { const A = new Float32Array(n * 2); this.a.forEach((q, i) => { A[i * 2] = q[0]; A[i * 2 + 1] = q[1]; }); g.setAttribute('aAnim', new THREE.BufferAttribute(A, 2)); }
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1));
    return g;
  }
}
