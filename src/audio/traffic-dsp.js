// Everything that moves around the rider: cars, vans, lorries, motorcycles, police cars with their
// sirens and helicopters. The host sends positions once per frame; between frames each voice dead-reckons
// on its own, so a pass at 500 km/h of closing speed is still smooth and its Doppler curve is the true one.
// Pure DSP, no WebAudio dependency.

const TAU = Math.PI * 2, SOUND = 343;
export const SLOTS = 10, STRIDE = 9;
// fields of one slot in the message: kind (0 = off), x right, y up, z (negative = ahead), closing dz/dt in
// real time, dz/dt in game time (for Doppler), own speed, horn 0/1, siren style 0..4
export const KIND = { car: 1, van: 2, truck: 3, moto: 4, police: 5, heli: 6, heliNews: 7, policeMoto: 8 };
export const SIREN = { off: 0, wail: 1, hilo: 2, japan: 3 };

// f = firing frequency at cruise, eng / tyre / air = levels, low = weight of the slipstream, len = half length
const SPEC = [null,
  { f: 76, eng: 0.16, tyre: 0.62, air: 0.4, low: 1, len: 2.2, bright: 1, clat: 0.1, horn: [415, 522] },
  { f: 66, eng: 0.26, tyre: 0.62, air: 0.55, low: 1.5, len: 2.7, bright: 0.85, clat: 0.4, horn: [390, 490] },
  { f: 88, eng: 0.55, tyre: 0.85, air: 0.8, low: 2.6, len: 8, bright: 0.7, clat: 0.75, horn: [176, 221] },
  { f: 172, eng: 0.6, tyre: 0.28, air: 0.25, low: 0.5, len: 1, bright: 1.2, clat: 0.05, horn: [440, 554] },
  { f: 108, eng: 0.8, tyre: 0.62, air: 0.45, low: 1.1, len: 2.3, bright: 1.1, clat: 0, horn: [415, 522] },
  null, null,
  { f: 168, eng: 0.95, tyre: 0.3, air: 0.3, low: 0.6, len: 1.1, bright: 1.25, clat: 0.08, horn: [440, 554] },
];
const GEARS = [0, 19, 31, 44, 58, 73, 95]; // tops, m/s
const sin1 = (p) => { const x = 2 * p - 1, y = -4 * x * (1 - (x < 0 ? -x : x)); return y * (0.775 + 0.225 * (y < 0 ? -y : y)); };

class Voice {
  constructor(i) {
    this.i = i; this.kind = 0; this.next = 0; this.on = 0; this.amp = 0;
    this.x = this.y = 0; this.z = 100; this.vz = this.vs = 0; this.own = 25; this.horn = 0; this.siren = 0;
    this.tx = this.ty = 0; this.tz = 100; this.fresh = false;
    this.gl = this.gr = this.ge = 0; this.dop = 1; this.cut = 0.3; this.wake = 0; this.wakeT = -1; this.wasAhead = true;
    this.ph = Math.random(); this.h1 = this.h2 = 0; this.hornA = 0; this.sp = 0; this.sT = i * 1.7; this.sirA = 0;
    this.t1 = this.t2 = this.t3 = this.w1 = this.w2 = this.a1 = this.a2 = this.o = this.b1 = this.b2 = 0;
    this.s1 = this.s2 = this.s3 = this.s4 = 0; this.blade = 0; this.slap = 0; this.turb = this.tail = 0; this.k1 = this.k2 = 0;
    this.f = 1; this.f0 = 0; this.jit = 1; this.note = 1;
  }
}

export class TrafficDSP {
  constructor(sr, seed = 7) {
    this.sr = sr; this.seed = (seed * 104729) >>> 0; this.tape = 1; this.sTape = 1; this.level = 1; this.sLevel = 0;
    this.v = Array.from({ length: SLOTS }, (_, i) => new Voice(i));
    this.idle = true;
    const pole = (f) => 1 - Math.exp(-TAU * f / sr);
    this.k120 = pole(120); this.k320 = pole(320); this.k500 = pole(500); this.k900 = pole(900); this.k1700 = pole(1700); this.k3800 = pole(3800);
    this.kHorn = 1 - Math.exp(-1 / (0.012 * sr));
  }

  set(m) { // Float32Array: tape, level, then the slots
    this.tape = m[0]; this.level = m[1];
    for (let i = 0; i < SLOTS; i++) {
      const v = this.v[i], o = 2 + i * STRIDE, kind = m[o];
      if (kind !== v.next) { v.next = kind; v.fresh = true; }
      if (!kind) continue;
      v.tx = m[o + 1]; v.ty = m[o + 2]; v.tz = m[o + 3]; v.vz = m[o + 4]; v.vs = m[o + 5]; v.own = m[o + 6]; v.horn = m[o + 7]; v.siren = m[o + 8];
      if (kind === v.kind) {
        const e = v.tz - v.z;
        if (Math.abs(e) > 14 + Math.abs(v.vz) * 0.12) v.fresh = true; // another vehicle took this slot
        else v.z += e * 0.3;
      }
      this.idle = false;
    }
  }

  // adds count samples to l and r (which must arrive zeroed or holding a mix)
  render(l, r, count, from = 0) {
    if (this.idle) return;
    const BLOCK = 64;
    let any = false;
    for (let s = from; s < from + count; s += BLOCK) {
      const n = Math.min(BLOCK, from + count - s);
      this.sTape += (this.tape - this.sTape) * 0.02;
      this.sLevel += (this.level - this.sLevel) * 0.03;
      for (let i = 0; i < SLOTS; i++) if (this.v[i].kind || this.v[i].next) { any = true; this.voice(this.v[i], l, r, s, n); }
    }
    if (!any) this.idle = true;
  }

  voice(v, l, r, from, n) {
    const sr = this.sr, dt = n / sr;
    if (v.kind !== v.next || v.fresh) { // change of vehicle: fade the old one out first
      v.amp -= dt * 40;
      if (v.amp <= 0) {
        v.amp = 0; v.kind = v.next; v.fresh = false; v.x = v.tx; v.y = v.ty; v.z = v.tz; v.wasAhead = v.z < 0; v.wake = 0; v.wakeT = -1; v.hornA = 0; v.sirA = 0;
        v.jit = 0.86 + 0.28 * Math.random(); v.gl = v.gr = v.ge = 0;
        if (!v.kind) return;
      }
    } else v.amp = Math.min(1, v.amp + dt * 12);
    const heli = v.kind === 6 || v.kind === 7, geared = v.kind === 4 || v.kind === 8 || v.kind === 5, S = SPEC[heli ? 1 : v.kind];
    v.z += v.vz * dt; v.x += (v.tx - v.x) * dt * 14; v.y += (v.ty - v.y) * dt * 8;
    const h = Math.max(1.5, Math.hypot(v.x, v.y)), d = Math.hypot(h, v.z), side = v.x / d;
    // a long vehicle is a line of sources, not a point
    const zz = heli ? v.z : Math.sign(v.z) * Math.max(0, Math.abs(v.z) - S.len * 0.7), near = heli ? 14 / (14 + Math.max(0, d - 14)) : 2.6 / Math.max(2.6, Math.hypot(h, zz) + 0.8);
    const vr = Math.max(-150, Math.min(150, v.vs * v.z / d));
    const dop = SOUND / (SOUND + vr), behind = v.z > 0 ? Math.min(1, v.z / (heli ? 60 : 9)) : 0;
    const pan = side * (heli ? 0.8 : 0.92), air = Math.exp(-d / (heli ? 500 : 260));
    const g = v.amp * this.sLevel * near, gl = g * Math.cos((pan + 1) * Math.PI / 4), gr = g * Math.sin((pan + 1) * Math.PI / 4);
    // the helmet and the air stream darken what is already behind
    const cut = 1 - Math.exp(-TAU * (400 + 11000 * air * (0.25 + 0.75 * Math.min(1, near * 2.5 + 0.35)) * (1 - 0.6 * behind)) / sr);
    const tape = this.sTape, gust = near * near;
    if (!heli) {
      if (v.wasAhead && v.z > 0) { v.wakeT = 0; v.wasAhead = false; } else if (v.z < -4) v.wasAhead = true;
      if (v.wakeT >= 0) { // slipstream: a push, then turbulence trailing the tail of the vehicle
        v.wakeT += dt * Math.max(0.1, Math.min(1, Math.abs(v.vz) / (Math.abs(v.vs) + 1e-3)));
        const T = v.wakeT, len = 0.05 + S.len * 2 / Math.max(12, Math.abs(v.vz));
        v.wake = Math.min(1, T / 0.012) * Math.exp(-Math.max(0, T - len) * (5 + 1.5 / S.low)) * S.low * Math.min(1.7, (Math.abs(v.vs) / 60) ** 1.4) * Math.min(1, 2.4 / h);
        if (T > 2.5) { v.wakeT = -1; v.wake = 0; }
      }
    }
    let seed = this.seed;
    const inv = 1 / n, dl = (gl - v.gl) * inv, dr = (gr - v.gr) * inv, dd = (dop * tape - v.dop) * inv, dc = (cut - v.cut) * inv, dw = (v.wake - v.ge) * inv;
    let GL = v.gl, GR = v.gr, D = v.dop, C = v.cut, W = v.ge;
    if (!heli) {
      const roll = Math.min(1.6, v.own / 24), tyre = S.tyre * roll * roll * 1.5, wind = S.air * gust * (0.35 + Math.abs(v.vs) / 90);
      let note = 0.55 + 0.45 * roll;
      if (geared) { // bikes and pursuit cars work through their gears, and the chasing ones never lift
        let g = 0; while (g < 5 && v.own > GEARS[g + 1]) g++;
        const want = 0.7 + 1.35 * Math.max(0, v.own - GEARS[g] * 0.62) / (GEARS[g + 1] - GEARS[g] * 0.62);
        v.note += (want - v.note) * Math.min(1, dt * 22); note = v.note;
      }
      const f = S.f * v.jit * note / sr, eng = S.eng * (0.5 + 0.5 * Math.min(1.3, roll)) * (v.kind === 8 || v.kind === 5 ? Math.pow(1 / Math.max(0.02, near), 0.42) : 1), [f1, f2] = S.horn;
      const low = S.clat > 0.6 ? 0.8 : 0.45, bright = S.bright;
      const lift = 1 / Math.max(0.01, near), hornG = 0.6 * lift ** 0.35, sirG = 0.42 * lift ** 0.5; // warning sounds are made to carry
      const siren = v.siren, wantS = siren ? 1 : 0, wantH = v.horn;
      for (let i = 0; i < n; i++) {
        GL += dl; GR += dr; D += dd; C += dc; W += dw;
        seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; const w = seed / 2147483648;
        // tyre roar: a hump around 1 kHz with a low, structure-borne floor
        const kd = D > 1.8 ? 1.8 : D;
        v.t1 += (w - v.t1) * this.k1700 * kd; v.t2 += (v.t1 - v.t2) * this.k1700 * kd; v.t3 += (v.t2 - v.t3) * this.k500 * kd;
        v.w1 += (w - v.w1) * this.k320; v.w2 += (v.w1 - v.w2) * this.k320;
        v.a1 += (w - v.a1) * this.k3800;
        const road = ((v.t2 - v.t3) * 2.6 + v.w2 * 2 * low) * tyre;
        const hiss = (v.a1 - v.t1) * bright * 0.7 * wind + (v.a1 - v.w1) * 0.35 * wind;
        // engine: exponential combustion pulses, diesel clatter riding on them
        v.ph += f * D; if (v.ph >= 1) { v.ph -= 1; v.f = 0.75 + 0.5 * ((seed & 255) / 255); }
        const p = v.ph, pulse = (1 - p) * (1 - p) * (1 - p) * v.f;
        v.b1 += (pulse - v.b1) * this.k900; v.b2 += (v.b1 - v.b2) * this.k120;
        const motor = ((v.b1 - v.b2) * 2.2 + S.clat * pulse * pulse * (v.a1 - v.w1) * 1.6) * eng;
        // wake: heavy low push with enough mid-band flutter to be heard on a phone
        v.k1 += (w - v.k1) * this.k120; v.k2 += (v.k1 - v.k2) * this.k120;
        const raw = v.k2 * 26 * W, blow = raw / (1 + (raw < 0 ? -raw : raw)) * 0.8 + (v.w1 - v.k1) * 2.4 * W;
        v.hornA += (wantH - v.hornA) * this.kHorn;
        let x = (road + hiss) * 1.9 + motor * 1.5;
        if (v.hornA > 0.001) {
          v.h1 += f1 * D / sr; if (v.h1 >= 1) v.h1 -= 1;
          v.h2 += f2 * D / sr; if (v.h2 >= 1) v.h2 -= 1;
          const q = sin1(v.h1), q2 = sin1(v.h2), a = q * 3.2, b = q2 * 3.2; // diaphragm hitting its stop
          x += v.hornA * (a / (1 + (a < 0 ? -a : a)) + b / (1 + (b < 0 ? -b : b)) + 0.25 * q * q2) * hornG;
        }
        v.o += (x - v.o) * C;
        let y = v.o;
        v.sirA += (wantS - v.sirA) * this.kHorn;
        if (v.sirA > 0.001) y += this.wail(v, siren, D) * v.sirA * sirG;
        l[from + i] += y * GL + blow * (GL * 0.5 + GR * 0.5 + 0.12 * v.amp) * 0.9; r[from + i] += y * GR + blow * (GL * 0.5 + GR * 0.5 + 0.12 * v.amp) * 0.9;
      }
    } else {
      // two-bladed main rotor slap, tail rotor buzz, turbine; slap is thrown forward along the flight path
      const news = v.kind === 7, bf = (news ? 17.5 : 13) / sr, tf = (news ? 96 : 74) / sr, jf = (news ? 3100 : 2450) / sr, crack = 1 + 0.5 * (1 - behind);
      for (let i = 0; i < n; i++) {
        GL += dl; GR += dr; D += dd; C += dc;
        seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; const w = seed / 2147483648;
        v.blade += bf * D; if (v.blade >= 1) { v.blade -= 1; v.slap = 0.8 + 0.4 * ((seed & 255) / 255); }
        const t = v.blade / bf / sr, e = v.slap;
        v.w1 += (w - v.w1) * this.k900 * 1.4; v.w2 += (v.w1 - v.w2) * this.k120;
        // blade-vortex slap: N-wave pressure pulse followed by a burst of downwash
        const np = t < 0.011 ? 1 - t * 182 : 0, burst = Math.exp(-t * 48);
        v.k1 += (np * e * crack - v.k1) * 0.16; v.k2 += (v.k1 - v.k2) * this.k120 * 0.6;
        const band = v.w1 - v.w2;
        v.tail += tf * D; if (v.tail >= 1) v.tail -= 1;
        v.turb += jf * D; if (v.turb >= 1) v.turb -= 1;
        const tb = sin1(v.tail), x = (v.k1 - v.k2) * 0.95 + band * (0.22 + 1.5 * burst * e * crack) + tb * tb * tb * 0.12 + sin1(v.turb) * 0.018 + w * 0.012;
        v.o += (x - v.o) * C;
        l[from + i] += v.o * GL * 2.1; r[from + i] += v.o * GR * 2.1;
      }
    }
    v.gl = GL; v.gr = GR; v.dop = D; v.cut = C; v.ge = W; this.seed = seed;
  }

  // electronic siren through its horn speaker (one amplifier, clipped, nothing below 500 Hz)
  wail(v, style, D) {
    const sr = this.sr;
    v.sT += this.sTape / sr;
    let f = 700;
    if (style === 1) { // slow wail, then yelp, as crews really switch it
      const c = v.sT % 17;
      if (c < 10.8) { const u = (c / 5.4) % 1; f = 560 + 860 * (u < 0.34 ? 1 - (1 - u / 0.34) ** 2 : (1 - (u - 0.34) / 0.66) ** 1.35); }
      else { const u = (c * 3.1) % 1; f = 610 + 810 * (u < 0.3 ? 1 - (1 - u / 0.3) ** 2 : (1 - (u - 0.3) / 0.7) ** 1.3); }
    } else if (style === 2) f = v.sT % 1.1 < 0.55 ? 435 : 580;
    else { const u = (v.sT / 8) % 1; f = 450 + 420 * (u < 0.45 ? 1 - (1 - u / 0.45) ** 2.4 : (1 - (u - 0.45) / 0.55) ** 0.8); }
    v.f0 = (v.f0 || f) + (f - (v.f0 || f)) * 0.004;
    v.sp += v.f0 * D / sr; if (v.sp >= 1) v.sp -= 1;
    const q = sin1(v.sp) * 4 + 0.35, s = q / (1 + (q < 0 ? -q : q));
    // horn speaker: band 600..3800
    v.s1 += (s - v.s1) * this.k3800; v.s2 += (v.s1 - v.s2) * this.k500;
    v.s3 += (v.s1 - v.s2 - v.s3) * this.k1700;
    return (v.s1 - v.s2) * 0.9 + v.s3 * 0.8;
  }
}
