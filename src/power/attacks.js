// The six powers. A shot leaves the mascot, meets its target after `dur` seconds of game time and leaves something behind.
// All of it runs on game time, so slow motion shows every stage.
import * as THREE from 'three';
import { BONE } from './birds.js';
import { SHAPE as F } from './fx.js';

// travel time in seconds | what remains on screen after the hit
export const TIMING = { corte: [0.30, 0.60], grito: [0.30, 0.26], raio: [0.17, 0.75], garra: [0.32, 0.36], agua: [0.24, 0.60], missil: [0.42, 0.10] };
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), TAU = Math.PI * 2, lerp = (a, b, t) => a + (b - a) * t;
const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

export function createAttacks(fx, mascot, glow) {
  const P = new THREE.Vector3(), D = new THREE.Vector3(), Qt = new THREE.Quaternion(), Sc = new THREE.Vector3(), FWD = new THREE.Vector3(0, 0, -1), q2 = new THREE.Quaternion(), K = new THREE.Color();
  // what a blow leaves in the air travels with the wreck and is slowly held back by the air, so that it hangs in view before it streams past the rider
  let carry = 0, drift = 0;
  const emit = (...a) => { const p = fx.emit(...a); p.vz = -carry; p.vx = drift; p.dz = 0.35; return p; };
  const many = (n) => Math.floor(n * (0.35 + 0.65 * fx.few) + Math.random());
  const flash = (s, size, r, g, b, life = 0.16) => {
    const p = emit(F.glow, s.x, s.y, s.z + 1.5, size * 0.6, size, life, r, g, b, 0); p.a = 0.8; const q = emit(F.star, s.x, s.y, s.z + 1.6, size * 0.5, size * 0.9, life * 1.3, r, g, b, 0); q.rot = rnd(-0.4, 0.4);
    const w = emit(F.glow, s.x, s.y, s.z + 1.7, size * 0.10, size * 0.05, life * 1.9, r * 1.4, g * 1.4, b * 1.4, 0); w.wide = 34; w.a = 0.9; // the flare a lens draws across the frame
  };
  const wash = (s, size, r, g, b, life) => { const p = emit(F.glow, s.x, s.ground + 0.08, s.z, size, size, life, r, g, b, 0); p.plane = 2; p.a = 0.5; };
  // billows of fire or smoke thrown out of the target: shape, number, colour, opacity, sizes, life, speeds
  const billow = (s, sc, shape, n, r, g, b, op, s0, s1, life, out, up, alpha, delay = 0) => {
    if (fx.ctx.height > fx.ctx.width) { s1 *= 0.68; out *= 0.7; alpha *= 0.85; } // upright phones see a narrow strip: the cloud must not close the road
    for (let i = many(n); i > 0; i--) { const p = emit(shape, s.x + rnd(-0.9, 0.9) * sc, s.y + rnd(-0.3, 0.9) * sc, s.z + rnd(-1.5, 1), s0 * sc, s1 * sc * rnd(0.7, 1.2), life * rnd(0.7, 1.25), r, g, b, op); p.vx += rnd(-1, 1) * out * sc; p.vy = rnd(0.2, 1) * up; p.vz += rnd(-1, 1) * out; p.drag = 2.4; p.rot = rnd(0, TAU); p.spin = rnd(-1.6, 1.6); p.a = alpha; p.delay = delay + i * 0.010; }
  };

  // where the shot leaves the machine
  function muzzle(s, m, out) {
    const b = mascot.bird;
    if (s.kind === 'missil') return mascot.point(m, s.pod > 0 ? BONE.wingR : BONE.wingL, 0.3 * s.pod, -0.02, -0.36, out);
    if (s.kind === 'garra') return mascot.point(m, BONE.legs, 0, b.pivots.legs[1] - 0.12, b.pivots.legs[2] + 0.12, out);
    if (s.kind === 'corte') return mascot.point(m, s.side > 0 ? BONE.tipL : BONE.tipR, b.pivots.W[0] * -s.side, b.pivots.W[1], b.pivots.W[2] - 0.1, out);
    return mascot.point(m, BONE.head, b.beak[0], b.beak[1], b.beak[2] - 0.04, out);
  }

  const G = { r: 1, g: 1, b: 1 }; // light of the power: the glow of the paint
  const tint = (k) => { G.r = glow.x * k; G.g = glow.y * k; G.b = glow.z * k; return G; };

  const draw = {
    corte(s, k, x, y, z, sc) { // a spinning crescent that arrives upright and opens the target from top to bottom
      const c = tint(3.4), e = Math.min(1, k), px = s.ax + (x - s.ax) * e, py = s.ay + (y - s.ay) * e, pz = s.az + (z - s.az) * e;
      if (!s.hit) {
        const h = (0.5 + 1.9 * Math.sqrt(e)) * sc, rot = -s.side * (1 - e) * 5.2;
        fx.across(F.blade, px, py, pz, h, h, rot, c.r, c.g, c.b, 1, 0.55); fx.across(F.blade, px, py, pz + 0.4 * sc, h * 0.8, h * 0.8, rot + s.side * 0.45, c.r, c.g, c.b, 0.4, 0.2);
        const b = Math.max(0, e - 0.35), w = 0.34 * sc; fx.ribbon(2, px, py, pz, s.ax + (x - s.ax) * b, s.ay + (y - s.ay) * b, s.az + (z - s.az) * b, w, c.r * 0.5, c.g * 0.5, c.b * 0.5, 0.15, 0, 0, 1, 1);
        fx.ground(F.glow, px, s.ground + 0.06, pz, 1.2 * sc, 6 * sc, 0, c.r, c.g, c.b, 0.35, 0);
      } else { // the seam of the cut keeps burning for a moment
        const a = (1 - s.after) ** 1.5, H = s.h * 1.25 + 0.4, t = s.after * s.post, low = Math.min(1, t / 0.07); // it opens from the roof to the road
        fx.ribbon(2, x, s.ground + H, z + 0.3, x, s.ground + H * (1 - low), z + 0.3, 0.07 * sc * a + 0.02, 7 * a, 3.2 * a, 0.9 * a, 0.3 * a, 0, 0);
        fx.ground(F.glow, x, s.ground + 0.07, z, 0.40 * sc, 7 * sc * (0.5 + s.after), 0, 5 * a, 2 * a, 0.6 * a, a, 0); // the line it burnt into the asphalt
        if (t < 0.16) { const b = 1 - t / 0.16, h = (2.2 + t * 14) * sc; fx.across(F.blade, x - s.side * t * 5, y + 0.2, z - 1, h, h * 0.9, -s.side * 0.4, c.r * b, c.g * b, c.b * b, b, 0.3); }
      }
    },
    grito(s, k, x, y, z, sc) { // fronts of sound, one after another, that grow until they swallow the target
      const c = tint(1.5);
      for (let i = 0; i < 6; i++) {
        const e = (s.t - i * 0.034) / s.dur; if (e <= 0 || e > 1.18) continue;
        const px = s.ax + (x - s.ax) * e, py = s.ay + (y - s.ay) * e, pz = s.az + (z - s.az) * e, r = 0.18 + (0.5 + 1.9 * sc) * Math.pow(e, 0.85), a = (1 - i * 0.1) * (e > 0.95 ? Math.max(0, 1 - (e - 0.95) / 0.23) : 1) * Math.min(1, e * 8);
        fx.across(F.shock, px, py, pz, r, r, i * 1.3, 0.9 + c.r * 0.6, 0.9 + c.g * 0.6, 0.9 + c.b * 0.6, a * 0.8, 0.55, hash(s.seed + i)); fx.across(F.ring, px, py, pz + 0.1, r * 1.04, r * 1.04, 0, c.r * 2, c.g * 2, c.b * 2, a * 0.7, 0.2, 0);
      }
    },
    raio(s, k, x, y, z, sc) { // forked lightning: a leader reaches out, then the full discharge flickers along the same path
      const c = tint(1), wr = 0.42 + c.r * 0.22, wg = 0.62 + c.g * 0.2, wb = 1.55 + c.b * 0.2; // electric blue touched by the paint
      const L = Math.hypot(x - s.ax, y - s.ay, z - s.az), amp = clamp(L * 0.045, 0.12, 3);
      if (!s.hit) {
        const e = Math.min(1, k * 1.15), se = s.seed * 40;
        fx.sprite(F.star, s.ax, s.ay, s.az, 0.16 + 0.2 * k, 0.16 + 0.2 * k, s.t * 9, wr * 3, wg * 3, wb * 3, 0.55, 0);
        fx.ribbon(0, s.ax, s.ay, s.az, x, y, z, 0.05 + 0.03 * sc, wr * 2.6, wg * 2.6, wb * 2.6, 0.2, se, amp, e, -1);
        for (let i = 0; i < 5; i++) fx.ribbon(3 + i, s.ax, s.ay, s.az, x, y, z, 0.03 + 0.02 * sc, wr * 2, wg * 2, wb * 2, 0.1, se, amp, e, -1);
      } else {
        const t = s.after * s.post, n = Math.floor(t / 0.045), main = t < 0.24, se = s.seed * 40 + n * 0 + (n >> 1) * 17.3, fl = 0.55 + 0.45 * hash(n + s.seed);
        if (main) {
          const a = fl * (1 - t / 0.30), w = (0.10 + 0.07 * sc) * (0.6 + a);
          fx.ribbon(0, s.ax, s.ay, s.az, x, y, z, w, wr * 6 * a, wg * 6 * a, wb * 6 * a, 0.45 * a, se, amp, 1, -1);
          fx.ribbon(0, s.ax, s.ay, s.az, x, y, z, w * 0.4, wr * 3 * a, wg * 3 * a, wb * 3 * a, 0.1, se + 5.5, amp * 1.5, 1, -1);
          for (let i = 0; i < 9; i++) fx.ribbon(3 + i, s.ax, s.ay, s.az, x, y, z, w * 0.5, wr * 4 * a, wg * 4 * a, wb * 4 * a, 0.15, se, amp, 1, -1);
          for (let i = 0; i < 2; i++) fx.ribbon(0, x + 9 * (hash(s.seed + 3) - 0.5), s.ground + 42, z - 6, x, s.ground + (i ? 0 : s.h), z, w * (i ? 0.8 : 1.7), wr * 5 * a, wg * 5 * a, wb * 5 * a, 0.3 * a, se + i * 4.1, 2.6, 1, 0); // the sky answers
          for (let i = 0; i < 4; i++) fx.ribbon(3 + i, x + 9 * (hash(s.seed + 3) - 0.5), s.ground + 42, z - 6, x, s.ground + s.h, z, w * 0.5, wr * 3 * a, wg * 3 * a, wb * 3 * a, 0.1, se, 2.6, 1, 0);
          fx.sprite(F.glow, s.ax, s.ay, s.az, 0.42, 0.42, 0, wr * 2, wg * 2, wb * 2, a * 0.5, 0);
        }
        // current still crawling over what is left, jumping to the asphalt
        for (let i = 0; i < 6; i++) {
          const h = s.seed * 9 + i * 3.7 + Math.floor(t / 0.06) * 1.9, r = 1.3 * sc + s.hw, a = (1 - s.after) * (hash(h) > 0.25 ? 1 : 0.15);
          fx.ribbon(0, x + (hash(h + 1) - 0.5) * r * 2, s.ground + hash(h + 2) * s.h * 1.5, z + (hash(h + 3) - 0.5) * 4, x + (hash(h + 4) - 0.5) * r * 3, s.ground + (hash(h + 5) > 0.5 ? 0.03 : hash(h + 6) * s.h * 1.7), z + (hash(h + 7) - 0.5) * 6, 0.025 + 0.022 * sc, wr * 3.5 * a, wg * 3.5 * a, wb * 3.5 * a, 0.1, h, 0.35 * sc);
        }
      }
    },
    garra(s, k, x, y, z, sc) { // magnetic claw on a coiled field: opens on the way, snaps shut, hauls back
      const c = tint(2.2), back = s.hit ? 1 - s.after : Math.min(1, k), e = s.hit ? back * back : 1 - (1 - back) * (1 - back) * (1 - 0.35 * back);
      P.set(s.ax + (x - s.ax) * e, s.ay + (y - s.ay) * e, s.az + (z - s.az) * e); D.set(x - s.ax, y - s.ay, z - s.az).normalize();
      const size = 0.35 + (0.5 + 0.75 * sc) * e, open = s.hit ? 0 : k < 0.86 ? Math.min(1, k * 4) : Math.max(0, 1 - (k - 0.86) / 0.14);
      Qt.setFromUnitVectors(FWD, D).multiply(q2.setFromAxisAngle(FWD, s.t * 9)); K.setRGB(0.7 + c.r * 0.3, 0.7 + c.g * 0.3, 0.7 + c.b * 0.3); fx.solid(1, P, Qt, Sc.setScalar(size), open, K);
      const L = P.distanceTo(D.set(s.ax, s.ay, s.az)), am = clamp(0.05 + L * 0.004, 0.05, 0.34);
      fx.ribbon(2, s.ax, s.ay, s.az, P.x, P.y, P.z, 0.03 + 0.01 * sc, c.r, c.g, c.b, 0.4, 0, 0, 1, -1); for (let i = 0; i < 2; i++) fx.ribbon(1, s.ax, s.ay, s.az, P.x, P.y, P.z, 0.04 + 0.012 * sc, c.r * 1.5, c.g * 1.5, c.b * 1.5, 0.2, -s.t * 40 + i * Math.PI, am, 1, -1);
      fx.sprite(F.glow, P.x, P.y, P.z, size * 1.6, size * 1.6, 0, c.r, c.g, c.b, 0.6, 0);
      for (let i = 0; i < 4; i++) { // field lines closing on the target
        const u = (s.t * 3.2 + i / 4) % 1, r = (1.6 * sc + s.hw) * (1.15 - u), a = Math.sin(u * Math.PI) * (s.hit ? 1 - s.after : clamp((k - 0.3) * 2, 0, 1));
        if (a > 0.02) fx.across(F.ring, x, y, z + (1 - u) * 2.5 * sc, r, r, 0, c.r * 1.4, c.g * 1.4, c.b * 1.4, a, 0.25, 0.1);
      }
    },
    agua(s, k, x, y, z, sc) { // water at cutting pressure: a hair-thin jet that arrives, then is drawn down through the target and along the road
      const c = tint(0.35), day = 0.35 + 0.65 * fx.day.value, wr = (0.62 + c.r * 0.2) * day + c.r * 0.5, wg = (0.95 + c.g * 0.2) * day + c.g * 0.5, wb = (1.15 + c.b * 0.2) * day + c.b * 0.5;
      const cutK = s.hit ? s.after : 0, off = s.hit ? clamp((1 - s.after) / 0.35, 0, 1) : 1, e = s.hit ? 1 : 1 - (1 - Math.min(1, k)) ** 1.6;
      // the point where the water bites: from the roof to the asphalt in the first half of the cut, then on towards the rider
      const down = Math.min(1, cutK * 2.2), tx = x + s.side * s.hw * (0.5 - down) * 0.7, ty = s.hit ? s.ground + (s.h * 1.15) * (1 - down) : y + s.h * 0.6, tz = z + Math.max(0, cutK - 0.45) * 26;
      const px = s.ax + (tx - s.ax) * e, py = s.ay + (ty - s.ay) * e, pz = s.az + (tz - s.az) * e, w = 0.035 + 0.035 * sc, L = Math.hypot(px - s.ax, py - s.ay, pz - s.az);
      fx.ribbon(2, s.ax, s.ay, s.az, px, py, pz, w * 2.6, wr * 0.55 * off, wg * 0.6 * off, wb * 0.65 * off, 0.35 * off, 0, 0, 1, -1); // haze torn off the jet
      fx.ribbon(2, s.ax, s.ay, s.az, px, py, pz, w, wr * 1.9 * off, wg * 1.9 * off, wb * 1.9 * off, 0.9 * off, 0, 0, 1, -1);
      for (let i = 0; i < 2; i++) fx.ribbon(1, s.ax, s.ay, s.az, px, py, pz, w * 0.5, wr * 1.4 * off, wg * 1.5 * off, wb * 1.6 * off, 0.5 * off, -s.t * 95 + i * Math.PI, clamp(0.03 + L * 0.0028, 0.03, 0.24), 1, -1);
      for (let i = 0; i < 16; i++) { // drops and mist carried along it
        const h = hash(i * 7.7 + s.seed * 31), u = (i / 16 + s.t * 3.1 + h * 0.04) % 1; if (u < 0.12) continue;
        const r = (0.05 + 0.45 * sc * u) * (0.4 + h), a = h * TAU + s.t * 14, qx = s.ax + (px - s.ax) * u + Math.cos(a) * r, qy = Math.max(s.ay + (py - s.ay) * u + Math.sin(a) * r, s.ground + 0.05), qz = s.az + (pz - s.az) * u, n = (0.035 + 0.075 * h) * (0.3 + sc) * u;
        fx.sprite(F.shard, qx, qy, qz, n * 3.2, n * 0.8, Math.atan2(py - s.ay, px - s.ax), wr * 1.5, wg * 1.6, wb * 1.7, off, 0.75, 0.6); if (i % 4 === 0) fx.sprite(F.mist, qx, qy, qz, n * 7, n * 7, a, wr, wg, wb, off * 0.35, 0.5, h);
      }
      fx.sprite(F.star, s.ax, s.ay, s.az, 0.11, 0.11, s.t * 11, wr * 2, wg * 2, wb * 2, 0.6 * off, 0);
      if (e > 0.75) { // spray fanning out of the bite
        const g = (s.hit ? off : (e - 0.75) * 4), n = 10;
        for (let i = 0; i < n; i++) { const h = hash(i * 3.3 + s.seed * 17 + Math.floor(s.t / 0.03) * 1.7), a = lerp(0.12, Math.PI - 0.12, i / (n - 1)) + (h - 0.5) * 0.3, r = (0.7 + 1.7 * h) * sc; fx.sprite(F.shard, px + Math.cos(a) * r * 0.55, py + Math.sin(a) * r * 0.55, pz + 0.3, r * 0.6, 0.045 * sc, a, wr * 1.7, wg * 1.8, wb * 1.9, g * 0.9, 0.7, 0.8); }
        fx.sprite(F.glow, px, py, pz + 0.4, 0.7 * sc, 0.7 * sc, 0, wr * 1.6, wg * 1.8, wb * 2, g * 0.8, 0.2);
      }
      if (s.hit) { // the wet cut left on the asphalt
        const l = 4 * sc * (0.4 + cutK); fx.ground(F.glow, x, s.ground + 0.06, z + 2 * sc * cutK, 0.55 * sc, l, 0, wr * 1.1, wg * 1.3, wb * 1.5, (1 - s.after * s.after) * 0.9, 0.45);
        fx.ribbon(2, x + s.side * s.hw * 0.35, s.ground + s.h * 1.2, z + 0.2, x + s.side * s.hw * (0.5 - down) * 0.7, s.ground + s.h * 1.2 * (1 - down), z + 0.2, 0.07 * sc, wr * 2.6 * off, wg * 2.9 * off, wb * 3.2 * off, 0.4 * off, 0, 0);
      }
    },
    missil(s, k, x, y, z, sc, dt) { // two micro missiles, each on its own arc
      if (s.hit) return;
      for (const q of [1, -1]) {
        const at = (u, out) => { const b = Math.sin(u * Math.PI), w = u * u * (1.6 - 0.6 * u); return out.set(s.ax + (x - s.ax) * w + q * b * (0.35 + 0.9 * sc) * 0.8 + Math.sin(u * 13 + q) * 0.12 * b, s.ay + (y - s.ay) * w + b * (0.25 + 0.5 * sc) * (q > 0 ? 1 : 0.35), s.az + (z - s.az) * w); };
        const e = clamp(k * 1.06 - (q < 0 ? 0.06 : 0), 0, 1); if (e <= 0) continue;
        at(Math.max(0, e - 0.02), D); at(Math.min(1, e + 0.02), P); D.subVectors(P, D).normalize(); at(e, P);
        const size = 0.30 + e * (0.35 + 0.65 * sc); Qt.setFromUnitVectors(FWD, D); fx.solid(0, P, Qt, Sc.setScalar(size), 0, null);
        const bx = P.x - D.x * size * 0.55, by = P.y - D.y * size * 0.55, bz = P.z - D.z * size * 0.55;
        fx.sprite(F.star, bx, by, bz, size * 1.1, size * 1.1, 0, 5, 2.4, 0.9, 1, 0); fx.sprite(F.glow, bx, by, bz, size * 0.8, size * 0.8, 0, 5, 2, 0.6, 1, 0);
        fx.ribbon(2, bx, by, bz, bx - D.x * size * 3, by - D.y * size * 3, bz - D.z * size * 3, size * 0.16, 5, 2.2, 0.7, 0.2, 0, 0, 1, 1);
        const n = q > 0 ? 'ea' : 'eb', from = s[n] || 0, steps = Math.min(6, Math.floor((e - from) / 0.028)); // smoke laid evenly along the path
        for (let i = 1; i <= steps; i++) { if (from + i * 0.028 < 0.3) continue; at(from + i * 0.028, P); const p = fx.emit(F.smoke, P.x, P.y, P.z + size * 0.6, size * 0.16, size * 0.75, 0.55, 0.75, 0.75, 0.78, 0.8); p.a = 0.6; p.rot = rnd(0, TAU); p.follow = 0.0; p.vz = -40; p.drag = 3; }
        if (steps > 0) s[n] = from + steps * 0.028;
      }
    },
  };

  const blow = {
    corte(s, sc) { // white heat where the blade went through, a veil of smoke lit from inside
      const c = tint(3); flash(s, 1.9 * sc, 3.6, 1.9, 0.7, 0.13); flash(s, 1.2 * sc, c.r, c.g, c.b, 0.10); wash(s, 5 * sc, 2.6, 0.9, 0.2, 0.7);
      billow(s, sc, F.smoke, 5, 0.20, 0.19, 0.19, 1, 0.4, 1.7, 1.1, 2.5, 3.5, 0.42, 0.06);
    },
    grito(s, sc) { // the front bursts on the target, another runs along the ground, dust and mist are torn forward
      const c = tint(1.6); flash(s, 2.0 * sc, 1.5 + c.r, 1.5 + c.g, 1.5 + c.b, 0.13);
      for (let i = 0; i < 3; i++) { const p = emit(F.shock, s.x, s.y, s.z + 0.5, (1.0 - i * 0.2) * sc, (5.6 - i * 1.2) * sc, 0.34 + i * 0.06, 0.9 + c.r, 0.9 + c.g, 0.9 + c.b, 0.25); p.plane = 1; p.delay = i * 0.055; p.vz -= 22; p.a = 0.7 - i * 0.18; }
      const p = emit(F.shock, s.x, s.ground + 0.1, s.z, 1.5 * sc, 5 * sc, 0.34, 0.7 + c.r, 0.7 + c.g, 0.7 + c.b, 0.3); p.plane = 2; wash(s, 5 * sc, c.r, c.g, c.b, 0.4);
      billow(s, sc, F.mist, 6, 0.95, 0.93, 0.9, 0.7, 0.5, 1.9, 0.7, 7, 4, 0.38);
      for (let i = many(7); i > 0; i--) { const q = emit(F.smoke, s.x + rnd(-1, 1) * 2 * sc, s.ground + 0.3, s.z, 0.5 * sc, 1.9 * sc, 0.9, 0.55, 0.5, 0.44, 0.9); q.vx += rnd(-1, 1) * 12; q.vy = rnd(0.5, 2); q.vz -= rnd(4, 20); q.drag = 2; q.a = 0.3; q.rot = rnd(0, TAU); }
    },
    raio(s, sc) { // the discharge whites out the spot, then it smoulders
      const p = emit(F.glow, s.x, s.y + 1, s.z + 2, 5 * sc, 7 * sc, 0.11, 1.4, 1.9, 4, 0); p.a = 0.4; flash(s, 2.4 * sc, 1.9, 2.6, 5.5, 0.14); wash(s, 8 * sc, 0.8, 1.1, 2.4, 0.4);
      for (let i = 0; i < 2; i++) { const r = emit(F.ring, s.x, s.ground + 0.12, s.z, 0.8 * sc, (4 + i * 1.5) * sc, 0.34 + i * 0.1, 0.7, 1.1, 2.8, 0.1); r.plane = 2; r.delay = i * 0.05; }
      billow(s, sc, F.fire, 6, 1.1, 1.8, 4.6, 0.4, 0.3, 1.2, 0.3, 4, 4, 0.7); billow(s, sc, F.smoke, 7, 0.10, 0.10, 0.115, 1, 0.5, 2.1, 1.3, 2.5, 5, 0.55, 0.06);
    },
    garra(s, sc) {
      const c = tint(2.2); flash(s, 2.2 * sc, c.r, c.g, c.b); wash(s, 5 * sc, c.r, c.g, c.b, 0.45);
      for (let i = 0; i < 3; i++) { const p = emit(F.ring, s.x, s.y, s.z + 1, (4.4 + i) * sc, 0.5 * sc, 0.26, c.r * 1.5, c.g * 1.5, c.b * 1.5, 0.2); p.plane = 1; p.delay = i * 0.06; }
      const p = emit(F.shock, s.x, s.y, s.z, 1.0 * sc, 4.2 * sc, 0.3, 0.8 + c.r, 0.8 + c.g, 0.8 + c.b, 0.2); p.plane = 1; p.a = 0.6; p.delay = 0.20; // it lets go
      billow(s, sc, F.smoke, 4, 0.34, 0.33, 0.36, 1, 0.4, 1.6, 0.9, 4, 3, 0.35, 0.18);
    },
    agua(s, sc) { // the spray itself comes from the wreck; here the burst, the mist and the ring on the road
      const d = 0.3 + 0.7 * fx.day.value, r = 0.8 * d, g = 1.05 * d, b = 1.2 * d; flash(s, 1.8 * sc, r * 1.6, g * 1.8, b * 2);
      billow(s, sc, F.mist, 10, 0.85, 1.0, 1.08, 0.7, 0.5, 1.9, 0.8, 6, 7, 0.45); billow(s, sc, F.mist, 6, 0.9, 1.05, 1.12, 0.6, 0.3, 1.1, 0.7, 2, 13, 0.6);
      for (let i = 0; i < 2; i++) { const p = emit(F.ring, s.x, s.ground + 0.1, s.z, 0.6 * sc, (3.0 + 1.6 * i) * sc, 0.42 + 0.1 * i, r * 1.1, g * 1.2, b * 1.3, 0.3); p.plane = 2; p.a = 0.8 - 0.3 * i; p.delay = i * 0.08; }
    },
    missil(s, sc) { // two blasts, the second from the tank
      flash(s, 4.2 * sc, 4.6, 2.4, 0.9, 0.15); wash(s, 9 * sc, 2.2, 0.8, 0.2, 0.7);
      billow(s, sc, F.fire, 11, 3.6, 1.5, 0.42, 0.75, 0.6, 1.9, 0.5, 5, 6, 0.9); billow(s, sc, F.fire, 7, 3.4, 1.25, 0.3, 0.75, 0.5, 2.1, 0.55, 4, 9, 0.9, 0.17);
      const q = emit(F.glow, s.x, s.y + 0.6, s.z + 1, 1.8 * sc, 3.2 * sc, 0.16, 3.4, 1.6, 0.5, 0); q.delay = 0.17; q.a = 0.6;
      billow(s, sc, F.smoke, 10, 0.075, 0.07, 0.068, 1, 0.9, 3.2, 1.6, 4, 8, 0.72, 0.16);
      for (let i = 0; i < 2; i++) { const p = emit(i ? F.shock : F.ring, s.x, s.ground + 0.12, s.z, 1 * sc, (5.5 + i * 1.5) * sc, 0.34 + i * 0.08, 1.7, 1.0, 0.5, 0.15); p.plane = 2; }
    },
  };
  // the blow lands: from here on the light of the attack rides on the wreck it made
  const hit = {}, show = {};
  for (const kind in blow) {
    hit[kind] = (s, sc) => { const r = fx.struck; s.rec = r?.on ? r : null; s.rid = r?.id; carry = s.rec ? r.vs : fx.ctx.state.speed * 0.85; drift = s.rec ? r.vl * 0.6 : 0; blow[kind](s, sc); };
    show[kind] = (s, k, x, y, z, sc, dt) => {
      const r = s.rec, st = fx.ctx.state;
      if (s.hit && r && r.on && r.id === s.rid && r.s > st.s && (kind !== 'garra' || r.t < 0.2)) { s.z = z = st.s - r.s; s.x = x = fx.ctx.road.x(r.s) + r.lat; s.ground = fx.ctx.road.y(r.s); s.y = y = s.ground + r.h + s.h * 0.45; }
      draw[kind](s, k, x, y, z, sc, dt);
    };
  }
  return { muzzle, draw: show, hit };
}
