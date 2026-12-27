// Physical-ish model of an inline-four superbike, one sample at a time.
// Pure DSP with no WebAudio dependency: runs in the AudioWorklet, in the fallback renderer and in Node.
//
// Signal path: firing impulses (1 per 180 deg of crank, uneven per cylinder) -> pressure pulse shaping
// -> header + tailpipe waveguides -> silencer resonances -> saturation, plus the airbox (intake) roar,
// valve train / gear whine, starter motor and overrun pops.

const TAU = Math.PI * 2;

class Resonator { // constant-peak band-pass biquad
  constructor(sr, f, q) {
    const w = (TAU * Math.min(f, sr * 0.45)) / sr, a = Math.sin(w) / (2 * q), n = 1 / (1 + a);
    this.b = a * n; this.a1 = -2 * Math.cos(w) * n; this.a2 = (1 - a) * n;
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
  }
  run(x) {
    const y = this.b * (x - this.x2) - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

class Pipe { // open pipe: inverted, damped reflection
  constructor(sr, seconds, gain, damp) {
    this.b = new Float32Array(Math.max(2, Math.round(seconds * sr)));
    this.i = 0; this.g = gain; this.d = damp; this.lp = 0;
  }
  run(x) {
    this.lp += this.d * (this.b[this.i] - this.lp) + 1e-18;
    const y = x - this.g * this.lp;
    this.b[this.i] = y;
    if (++this.i === this.b.length) this.i = 0;
    return y;
  }
}

// Crank throws never breathe identically: this unevenness gives the half-order growl of a real four.
const OFFSET = [0, 0.256, 0.496, 0.7435];
const STRENGTH = [1, 0.8, 1.13, 0.9];

export class EngineDSP {
  constructor(sr, seed = 1) {
    this.sr = sr; this.seed = (seed * 7919) >>> 0 || 1;
    // targets, written by the host
    this.rpm = 1250; this.load = 0; this.ignition = 0; this.crackle = 0;
    this.starter = 0; this.limiter = 0; this.tape = 1; this.level = 0;
    // smoothed
    this.sRpm = 0; this.sLoad = 0; this.sLevel = 0; this.sStart = 0; this.sTape = 1;
    this.phase = 0; this.hunt = 0; this.limT = 0;
    this.next = 0; this.tick8 = 0;
    this.imp = 0; this.impNext = 0; this.inImp = 0;
    this.p1 = this.p2 = this.n1 = this.n2 = this.i1 = this.i2 = 0;
    this.pop = 0; this.popLp = 0; this.valve = 0; this.nPrev = 0; this.hissLp = 0;
    this.dcX = this.dcY = 0; this.wh1 = this.wh2 = this.st1 = this.st2 = 0;
    this.pipeA = new Pipe(sr, 0.00185, 0.42, 0.55);
    this.pipeB = new Pipe(sr, 0.0056, 0.5, 0.32);
    this.r1 = new Resonator(sr, 165, 1.1);
    this.r2 = new Resonator(sr, 610, 1.6);
    this.r3 = new Resonator(sr, 1480, 1.9);
    this.r4 = new Resonator(sr, 3100, 1.5);
    this.in1 = new Resonator(sr, 430, 1.7);
    this.in2 = new Resonator(sr, 1120, 2.4);
    this.lpOut = 0;
    this.frac = 1; this.l0 = this.l1 = this.rr0 = this.rr1 = 0; this.L = this.R = 0;
    const k = (tc) => 1 - Math.exp(-1 / (tc * sr));
    this.kRpm = k(0.018); this.kLoad = k(0.022); this.kLevel = k(0.03); this.kPop = Math.exp(-1 / (0.009 * sr));
    this.kValve = Math.exp(-1 / (0.0009 * sr)); this.kHunt = k(0.25);
  }

  rnd() { // xorshift32, 0..1
    let x = this.seed; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.seed = x >>> 0;
    return this.seed / 4294967296;
  }

  step() {
    const sr = this.sr;
    this.sRpm += (this.rpm - this.sRpm) * this.kRpm;
    this.sLoad += (this.load - this.sLoad) * this.kLoad;
    this.sLevel += (this.level - this.sLevel) * this.kLevel;
    this.sStart += (this.starter - this.sStart) * this.kLevel;
    const load = this.sLoad, noise = this.rnd() * 2 - 1;
    // idle hunting: slow random speed wander, gone at high revs
    this.hunt += (noise * 9 - this.hunt) * this.kHunt;
    const comp = Math.sin(this.phase * 4 * TAU); // compression strokes
    let rpm = this.sRpm * (1 + this.hunt * 200 / (this.sRpm + 400));
    if (this.sStart > 0.01) rpm *= 1 - 0.22 * comp * this.sStart; // starter labours against compression
    if (rpm < 60) rpm = 60;
    const n = Math.min(1, rpm / 13500);
    const dph = rpm / 120 / sr;
    const cycle = 120 / rpm;

    if (this.limiter > 0.5) { this.limT += 13 / sr; if (this.limT >= 1) this.limT -= 1; } else this.limT = 0;

    // --- firing events (split across two samples so high revs stay in tune) ---
    this.phase += dph;
    this.imp = this.impNext; this.impNext = 0; this.inImp = 0;
    const tau = 0.00022 + 0.0135 * cycle;
    if (this.phase >= OFFSET[this.next] + (this.next === 0 ? 1 : 0)) {
      const c = this.next;
      const late = Math.min(1, Math.max(0, (this.phase - OFFSET[c] - (c === 0 ? 1 : 0)) / dph));
      if (c === 0) this.phase -= 1;
      this.next = (c + 1) & 3;
      const lit = this.ignition > 0.5 && this.limT < 0.55;
      const jitter = 0.3 - 0.2 * n;
      let a = lit ? (0.36 + 0.64 * load) * STRENGTH[c] * (1 + (this.rnd() - 0.5) * jitter) : 0.12;
      if (lit && load < 0.1 && this.rnd() < 0.06) a *= 0.45; // lazy light-throttle burn
      const popOdds = this.crackle * (0.1 + 0.16 * n) + (this.limT >= 0.55 ? 0.3 : 0);
      if (this.rnd() < popOdds) { this.pop = 0.55 + this.rnd() * 0.85; a += 0.7 * this.pop; }
      const area = a * tau * sr * 2.718;
      this.imp += area * late; this.impNext = area * (1 - late);
      this.inImp = area * STRENGTH[c] * STRENGTH[c];
      this.valve = 1;
    }
    const t8 = (this.phase * 8) | 0;
    if (t8 !== this.tick8) { this.tick8 = t8; this.valve = 0.45 + 0.5 * this.rnd(); }

    // --- exhaust ---
    const k = 1 / (tau * sr + 1);
    this.p1 += (this.imp - this.p1) * k; this.p2 += (this.p1 - this.p2) * k;
    const kn = 1 / (0.0011 * sr + 1);
    this.n1 += (this.p2 - this.n1) * kn; // slower envelope for turbulence
    this.pop *= this.kPop;
    this.popLp += (noise * this.pop - this.popLp) * 0.34;
    let e = this.p2 + noise * this.n1 * (0.16 + 0.34 * load) + this.popLp * 2.6;
    e = this.pipeB.run(this.pipeA.run(e));
    const hp = e - this.dcX + 0.9955 * this.dcY; this.dcX = e; this.dcY = hp + 1e-18; // DC blocker
    const drive = 2.6 + 0.6 * load;
    const d = hp * drive;
    const sat = d / (1 + Math.abs(d)); // asymmetric enough once DC is gone
    const ex = sat * (0.44 - 0.2 * n) + this.r1.run(sat) * (0.75 - 0.35 * n) + this.r2.run(sat) * (0.55 + 0.3 * n)
      + this.r3.run(sat) * (0.4 + 2.2 * n * (0.35 + 0.65 * load)) + this.r4.run(sat) * (0.35 + 3.2 * n * load);
    this.lpOut += (ex - this.lpOut) * (0.38 + 0.25 * load + 0.25 * n);

    // --- airbox: hard-edged suction pulses into two Helmholtz modes ---
    const ki = 1 / (tau * 0.8 * sr + 1);
    this.i1 += (this.inImp - this.i1) * ki; this.i2 += (this.i1 - this.i2) * ki;
    const suck = this.i2 * (1 + noise * 0.55);
    const roar = (this.in1.run(suck) * (1.1 - 0.75 * n) + this.in2.run(suck) * (1.4 + 1.2 * n)) * load * (0.25 + 1.1 * n);

    // --- mechanical ---
    const crank = rpm / 60 / sr;
    this.wh1 += crank * 11.5; if (this.wh1 >= 1) this.wh1 -= 1;
    this.wh2 += crank * 17.02; if (this.wh2 >= 1) this.wh2 -= 1;
    this.valve *= this.kValve;
    this.nPrev += (noise - this.nPrev) * 0.4;
    const hiss = this.nPrev - this.hissLp; this.hissLp += hiss * 0.22;
    const mech = hiss * this.valve * (0.028 + 0.012 * n)
      + (Math.sin(this.wh1 * TAU) * 0.02 + Math.sin(this.wh2 * TAU) * 0.009) * n * (0.5 + 0.5 * load);

    // --- starter motor ---
    let st = 0;
    if (this.sStart > 0.002) {
      const f = 385 * (1 - 0.24 * comp) * (0.6 + 0.4 * this.sStart) / sr;
      this.st1 += f; if (this.st1 >= 1) this.st1 -= 1;
      this.st2 += f * 5.37; if (this.st2 >= 1) this.st2 -= 1;
      const w = this.st1 * 2 - 1;
      st = this.sStart * (0.65 + 0.35 * comp) * (w * w * w * 0.2 + Math.sin(this.st2 * TAU) * 0.09 + hiss * 0.05);
    }

    const g = this.sLevel, out = this.lpOut * (1 - 0.25 * n * load) + this.popLp * 0.35;
    // exhaust exits on the right, intake and gears sit in front of the rider
    this.L = g * (out * 0.4 + roar * 0.36 + mech + st);
    this.R = g * (out * 0.47 + roar * 0.33 + mech * 0.9 + st * 0.85);
  }

  // tape < 1 slows the whole engine down like film: pitch, resonances and rhythm together
  render(l, r, count, from = 0) {
    for (let i = from; i < from + count; i++) {
      this.sTape += (this.tape - this.sTape) * 0.0004;
      this.frac += this.sTape;
      while (this.frac >= 1) {
        this.frac -= 1; this.l0 = this.l1; this.rr0 = this.rr1;
        this.step(); this.l1 = this.L; this.rr1 = this.R;
      }
      l[i] = this.l0 + (this.l1 - this.l0) * this.frac;
      if (r) r[i] = this.rr0 + (this.rr1 - this.rr0) * this.frac;
    }
  }
}
