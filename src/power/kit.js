// Small mesh builder for the mechanical birds: armour shells, blades (feathers), rods and joints in one buffer.
// Every triangle carries a colour slot and a bone. Forward = -Z, up = +Y, right wing on +X.
import * as THREE from 'three';
import { SLOT } from './palette.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const WIDTH = { // half width along the blade, t = 0..1
  point: (t) => (0.5 + 0.5 * Math.min(1, t / 0.3)) * (t < 0.55 ? 1 : Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 1.5))),
  round: (t) => (0.55 + 0.45 * Math.min(1, t / 0.35)) * (t < 0.72 ? 1 : Math.sqrt(Math.max(0, 1 - ((t - 0.72) / 0.28) ** 2))),
  slot: (t) => (t < 0.45 ? 0.6 + 0.4 * Math.min(1, t / 0.2) : t < 0.6 ? 1 - (t - 0.45) * 2.6 : 0.61) * (t < 0.86 ? 1 : Math.sqrt(Math.max(0, 1 - ((t - 0.86) / 0.14) ** 2))),
};

export class Kit {
  constructor() { this.pos = []; this.nor = []; this.rig = []; }

  tri(a, b, c, na, nb, nc, slot, bone, fa = 0, fb = 0, fc = 0) {
    if (dot(cross(sub(b, a), sub(c, a)), na) < 0) { [b, c] = [c, b]; [nb, nc] = [nc, nb]; [fb, fc] = [fc, fb]; }
    this.pos.push(...a, ...b, ...c); this.nor.push(...na, ...nb, ...nc);
    this.rig.push(slot, bone, fa, slot, bone, fb, slot, bone, fc);
  }
  quad(a, b, c, d, n, slot, bone, f0 = 0, f1 = 0) { this.tri(a, b, c, n, n, n, slot, bone, f0, f0, f1); this.tri(a, c, d, n, n, n, slot, bone, f0, f1, f1); }

  // tube through rings { c, rx, ry }; slot: number or (segment, side fraction 0..1 from +X over the top) => number
  loft(rings, slot, bone, { sides = 12, caps = true } = {}) {
    const R = rings.map((r, i) => {
      const T = norm(sub(rings[Math.min(rings.length - 1, i + 1)].c, rings[Math.max(0, i - 1)].c));
      const up = Math.abs(T[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], S = norm(cross(T, up)), U = cross(S, T), pts = [], ns = [];
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        pts.push(mad(mad(r.c, S, c * r.rx), U, s * r.ry)); ns.push(norm(mad(mad([0, 0, 0], S, c / Math.max(r.rx, 1e-3)), U, s / Math.max(r.ry, 1e-3))));
      }
      return { pts, ns, T };
    });
    const at = typeof slot === 'function' ? slot : () => slot;
    const lean = (p, q, n) => { const d = norm(sub(q, p)); return norm(mad(n, d, -dot(n, d))); }; // the normal follows the slope of the shell
    for (let i = 0; i < R.length - 1; i++) {
      const A = R[i], B = R[i + 1];
      for (let j = 0; j < sides; j++) {
        const s = at(i, (j + 0.5) / sides), a = A.pts[j], b = A.pts[j + 1], c = B.pts[j + 1], d = B.pts[j];
        const na = lean(a, d, A.ns[j]), nb = lean(b, c, A.ns[j + 1]), nc = lean(b, c, B.ns[j + 1]), nd = lean(a, d, B.ns[j]);
        this.tri(a, b, c, na, nb, nc, s, bone); this.tri(a, c, d, na, nc, nd, s, bone);
      }
    }
    if (caps) for (const [r, k, i] of [[R[0], -1, 0], [R[R.length - 1], 1, R.length - 2]]) {
      const n = [r.T[0] * k, r.T[1] * k, r.T[2] * k], c = k < 0 ? rings[0].c : rings[rings.length - 1].c;
      for (let j = 0; j < sides; j++) this.tri(c, r.pts[j], r.pts[j + 1], n, n, n, at(i, (j + 0.5) / sides), bone);
    }
  }
  rod(a, b, r0, r1, slot, bone, sides = 7) { this.loft([{ c: a, rx: r0, ry: r0 }, { c: b, rx: r1, ry: r1 }], slot, bone, { sides }); }
  ball(c, r, slot, bone, sides = 9) {
    const rings = []; for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI, q = Math.max(0.02, Math.sin(a)) * r; rings.push({ c: [c[0], c[1], c[2] - Math.cos(a) * r], rx: q, ry: q }); }
    this.loft(rings, slot, bone, { sides, caps: false });
  }
  // a joint: metal hub with a lit ring around it, axis d
  joint(c, d, r, bone) {
    d = norm(d); this.rod(mad(c, d, -r * 0.75), mad(c, d, r * 0.75), r, r, SLOT.metal, bone, 9);
    this.rod(mad(c, d, -r * 0.22), mad(c, d, r * 0.22), r * 1.1, r * 1.1, SLOT.glow, bone, 9);
    this.rod(mad(c, d, -r * 0.95), mad(c, d, r * 0.95), r * 0.5, r * 0.5, SLOT.dark, bone, 7);
  }
  disc(c, n, r, slot, bone, sides = 10, k = 1) {
    n = norm(n); const s = norm(cross(n, Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), u = cross(s, n), p = (a) => mad(mad(c, s, Math.cos(a) * r), u, Math.sin(a) * r * k);
    for (let i = 0; i < sides; i++) this.tri(c, p((i / sides) * 6.2832), p(((i + 1) / sides) * 6.2832), n, n, n, slot, bone);
  }

  // overlapping armour: every segment of the profile [z, y, rx, ry] is a shell whose rear lip covers the next one
  armour(profile, slots, belly, bone, { sides = 14, lip = 1.07, seam = [] } = {}) {
    for (let i = 0; i < profile.length - 1; i++) {
      const [z0, y0, a0, b0] = profile[i], [z1, y1, a1, b1] = profile[i + 1], e = (z1 - z0) * 0.12;
      const top = slots[i % slots.length], low = Array.isArray(belly) ? belly[i % belly.length] : belly;
      this.loft([
        { c: [0, y0, z0], rx: a0 * 0.96, ry: b0 * 0.96 }, { c: [0, (y0 + y1) / 2, (z0 + z1) / 2], rx: ((a0 + a1) / 2) * 1.04, ry: ((b0 + b1) / 2) * 1.04 },
        { c: [0, y1, z1], rx: a1 * lip, ry: b1 * lip }, { c: [0, y1, z1 + e], rx: a1 * 0.93, ry: b1 * 0.93 },
      ], (s, f) => (s === 2 ? (seam.includes(i) ? SLOT.glow : SLOT.dark) : f > 0.56 && f < 0.94 ? low : top), bone, { sides, caps: i === 0 || i === profile.length - 2 });
    }
  }

  // a metal feather: ridged blade; slots = colour bands from root to tip
  feather(root, dir, up, L, W, slots, bone, { shape = 'point', bend = 0, droop = 0, ridge = 0.1, flex = [0, 0], spine = false, seg = 5 } = {}) {
    dir = norm(dir); const side = norm(cross(dir, up)), n = norm(cross(side, dir)), w = WIDTH[shape];
    const S = [], N = Math.max(seg, slots.length);
    for (let i = 0; i <= N; i++) {
      const t = i / N, c = mad(mad(mad(root, dir, L * t), side, bend * L * t * t), n, -droop * L * t * t), h = w(t) * W;
      S.push({ l: mad(c, side, -h), r: mad(c, side, h * 0.8), m: mad(c, n, h * ridge * 2), f: flex[0] + (flex[1] - flex[0]) * t * t });
    }
    for (let i = 0; i < N; i++) {
      const a = S[i], b = S[i + 1], s = slots[Math.min(slots.length - 1, Math.floor((i / N) * slots.length))];
      for (const k of ['l', 'r']) {
        let q = norm(cross(sub(b.m, a.m), sub(a[k], a.m))); if (dot(q, n) < 0) q = [-q[0], -q[1], -q[2]];
        this.tri(a[k], a.m, b.m, q, q, q, s, bone, a.f, a.f, b.f); this.tri(a[k], b.m, b[k], q, q, q, s, bone, a.f, b.f, b.f);
      }
    }
    if (spine) { // lit circuit along the quill
      const a = S[0], b = S[Math.ceil(N * 0.6)], e = W * 0.07, h = 0.004;
      this.quad(mad(mad(a.m, side, -e), n, h), mad(mad(a.m, side, e), n, h), mad(mad(b.m, side, e * 0.4), n, h), mad(mad(b.m, side, -e * 0.4), n, h), n, SLOT.glow, bone, a.f, b.f);
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aRig', new THREE.Float32BufferAttribute(this.rig, 3)); // slot, bone, flex
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0.2), 2.6);
    return g;
  }
}
