// Physical-ish model of a supercharged inline-four superbike, one sample at a time.
// Pure DSP with no WebAudio dependency: runs in the AudioWorklet, in the fallback renderer and in Node.
//
// Signal path: firing impulses (1 per 180 deg of crank) -> pressure pulse with a steep shock front ->
// one header waveguide per cylinder (four slightly different lengths: the real source of the half-order
// growl) -> collector and tailpipe waveguide -> saturation -> silencer resonances.
// Beside it: airbox roar, centrifugal blower whine with its surge chirp on a closed throttle,
// straight-cut gears, valve train, starter motor, overrun pops, and the hollow note of engine braking.

const TAU = Math.PI * 2;
export const ENGINE_PARAMS = ['rpm', 'load', 'ignition', 'crackle', 'starter', 'limiter', 'brake', 'tape', 'level'];

// sine of a phase in cycles, 0..1 (parabola with one correction: -60 dB error, far cheaper than Math.sin)
const sin1 = (p) => { const x = 2 * p - 1, y = -4 * x * (1 - (x < 0 ? -x : x)); return y * (0.775 + 0.225 * (y < 0 ? -y : y)); };

class Resonator { // constant-peak band-pass biquad
  constructor(sr, f, q) {
    const w = (TAU * Math.min(f, sr * 0.45)) / sr, a = Math.sin(w) / (2 * q), n = 1 / (1 + a);
    this.b = a * n; this.a1 = -2 * Math.cos(w) * n; this.a2 = (1 - a) * n;
    this.x1 = 0; this.x2 = 0; this.y1 = 0; this.y2 = 0;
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

const OFFSET = [0, 0.2585, 0.4965, 0.7415];
const STRENGTH = [1, 0.74, 1.2, 0.86]; // no four cylinders breathe alike: this gives the half-order growl
const HEADER = [0.00152, 0.00171, 0.00144, 0.00183]; // seconds, there and back

export class EngineDSP {
  constructor(sr, seed = 1) {
    this.sr = sr; this.seed = (seed * 7919) >>> 0 || 1;
    // targets, written by the host
    this.rpm = 1250; this.load = 0; this.ignition = 0; this.crackle = 0;
    this.starter = 0; this.limiter = 0; this.brake = 0; this.tape = 1; this.level = 0;
    // smoothed
    this.sRpm = 0; this.sLoad = 0; this.sLevel = 0; this.sStart = 0; this.sBrake = 0; this.sTape = 1; this.sIgn = 0;
    this.phase = 0; this.hunt = 0; this.limT = 0; this.sag = 0; this.lope = 0; this.lopeTo = 0;
    this.next = 0; this.cyl = 0; this.tick8 = 0;
    this.imp = 0; this.impNext = 0; this.inImp = 0;
    this.p1 = this.p2 = this.p3 = this.n1 = this.i1 = this.i2 = 0;
    this.pop = 0; this.popLp = 0; this.valve = 0; this.nPrev = 0; this.hissLp = 0; this.air = 0;
    this.dcX = this.dcY = 0; this.g1 = this.g2 = this.st1 = this.st2 = 0; this.b1 = this.b2 = this.b3 = 0; this.shaft = 0;
    this.boost = 0; this.surge = 0; this.surgeP = 0; this.surgeC = 0; this.wasOpen = false;
    this.head = HEADER.map((t) => new Pipe(sr, t, 0.46, 0.6));
    this.tail = new Pipe(sr, 0.0061, 0.5, 0.3);
    this.r1 = new Resonator(sr, 148, 1.0);
    this.r2 = new Resonator(sr, 520, 1.3);
    this.r3 = new Resonator(sr, 1350, 1.7);
    this.r4 = new Resonator(sr, 2900, 1.4);
    this.in1 = new Resonator(sr, 390, 1.5);
    this.in2 = new Resonator(sr, 1050, 2.0);
    this.air1 = new Resonator(sr, 3600, 0.9);
    this.lpL = this.lpR = 0;
    this.frac = 1; this.l0 = this.l1 = this.rr0 = this.rr1 = 0; this.L = this.R = 0;
    const k = (tc) => 1 - Math.exp(-1 / (tc * sr));
    this.kRpm = k(0.018); this.kLoad = k(0.02); this.kLevel = k(0.03); this.kPop = Math.exp(-1 / (0.007 * sr));
    this.kValve = Math.exp(-1 / (0.0008 * sr)); this.kHunt = k(0.25); this.kUp = k(0.16); this.kDown = k(0.05);
    this.kSurge = Math.exp(-1 / (0.3 * sr)); this.kSag = k(0.012); this.kLope = k(0.12); this.kIgn = k(0.004); this.kTurb = k(0.0011);
    this.kTape = 1 - Math.pow(1 - 0.0004, 48000 / sr);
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
    this.sBrake += (this.brake - this.sBrake) * this.kLevel;
    this.sIgn += (this.ignition - this.sIgn) * this.kIgn;
    const load = this.sLoad, brake = this.sBrake, noise = this.rnd() * 2 - 1;
    // idle hunting: slow random speed wander, gone at high revs
    this.hunt += (noise * 9 - this.hunt) * this.kHunt;
    this.lope += (this.lopeTo - this.lope) * this.kLope;
    const idle = this.sRpm < 2600 ? 1 - this.sRpm / 2600 : 0;
    const comp = sin1((this.phase * 4) % 1); // compression strokes
    let rpm = this.sRpm * (1 + this.hunt * 200 / (this.sRpm + 400) + this.lope * 0.09 * idle) * (1 - this.sag);
    if (this.sStart > 0.01) rpm *= 1 - 0.22 * comp * this.sStart; // starter labours against compression
    if (rpm < 60) rpm = 60;
    const n = rpm < 14000 ? rpm / 14000 : 1;
    const dph = rpm / 120 / sr;

    // hard limiter: the spark goes off and on and the crank sags each time
    if (this.limiter > 0.5) { this.limT += 17 / sr; if (this.limT >= 1) this.limT -= 1; } else this.limT = 0;
    const cut = this.limT > 0.5;
    this.sag += ((cut ? 0.035 : 0) - this.sag) * this.kSag;

    // --- firing events (split across two samples so high revs stay in tune) ---
    this.phase += dph;
    this.imp = this.impNext; this.impNext = 0; this.inImp = 0;
    const tau = 0.0002 + 1.45 / rpm;
    if (this.phase >= OFFSET[this.next] + (this.next === 0 ? 1 : 0)) {
      const c = this.next;
      const late = Math.min(1, Math.max(0, (this.phase - OFFSET[c] - (c === 0 ? 1 : 0)) / dph));
      if (c === 0) { this.phase -= 1; this.lopeTo = this.rnd() * 2 - 1; }
      this.cyl = c; this.next = (c + 1) & 3;
      const lit = this.ignition > 0.5 && !cut;
      const jitter = 0.34 - 0.24 * n;
      // closed throttle: weak, uneven burn; engine braking leaves only pumping pulses
      let a = lit ? (0.34 * (1 - 0.35 * brake) + 0.66 * load) * STRENGTH[c] * (1 + (this.rnd() - 0.5) * jitter) : 0.1;
      if (lit && load < 0.12 && this.rnd() < 0.07 + 0.2 * brake) a *= 0.4;
      const popOdds = this.crackle * (0.07 + 0.13 * n) + (cut ? 0.35 : 0);
      if (popOdds > 0 && this.rnd() < popOdds) { const p = this.rnd(); this.pop = 0.35 + 1.15 * p * p; a += 0.95 * this.pop; }
      const area = a * tau * sr * 2.718;
      this.imp += area * late; this.impNext = area * (1 - late);
      this.inImp = area * STRENGTH[c];
      this.valve = 1;
    }
    const t8 = (this.phase * 8) | 0;
    if (t8 !== this.tick8) { this.tick8 = t8; this.valve = 0.4 + 0.55 * this.rnd(); }

    // --- exhaust ---
    const k = 1 / (tau * sr + 1);
    this.p1 += (this.imp - this.p1) * k; const was = this.p2; this.p2 += (this.p1 - this.p2) * k;
    this.n1 += (this.p2 - this.n1) * this.kTurb; // slower envelope for turbulence
    this.pop *= this.kPop;
    this.popLp += (noise * this.pop - this.popLp) * 0.3;
    // steep front of the blow-down pulse: what turns a hum into a bark under load
    const front = (this.p2 - was) * tau * sr * (0.25 + 0.85 * load);
    const e = this.p2 + front + noise * this.n1 * (0.15 + 0.3 * load + 0.12 * brake) + this.popLp * 2.8;
    const cy = this.cyl;
    const h = this.head[0].run(cy === 0 ? e : 0) + this.head[1].run(cy === 1 ? e : 0) + this.head[2].run(cy === 2 ? e : 0) + this.head[3].run(cy === 3 ? e : 0);
    const col = this.tail.run(h);
    const hp = col - this.dcX + 0.9955 * this.dcY; this.dcX = col; this.dcY = hp + 1e-18; // DC blocker
    const d = hp * (2.3 + 0.9 * load);
    const sat = d / (1 + (d < 0 ? -0.8 * d : 1.1 * d));
    const b1 = this.r1.run(sat) * (0.95 - 0.4 * n + 0.25 * brake), b2 = this.r2.run(sat) * (0.6 + 0.35 * n);
    const b3 = this.r3.run(sat) * (0.35 + 1.75 * n * (0.3 + 0.7 * load)), b4 = this.r4.run(sat) * (0.25 + 2.1 * n * load);
    const dry = sat * (0.42 - 0.18 * n), kl = 0.3 + 0.3 * load + 0.2 * n;
    // the two ears get the same note with a different balance of the silencer modes
    this.lpL += (dry + b1 + b2 * 1.12 + b3 * 0.8 + b4 * 0.85 - this.lpL) * kl;
    this.lpR += (dry + b1 + b2 * 0.88 + b3 * 1.2 + b4 * 1.15 - this.lpR) * kl;

    // --- airbox: hard-edged suction pulses into two Helmholtz modes; closed butterflies hiss ---
    const ki = 1 / (tau * 0.8 * sr + 1);
    this.i1 += (this.inImp - this.i1) * ki; this.i2 += (this.i1 - this.i2) * ki;
    const suck = this.i2 * (1 + noise * 0.6);
    const roar = (this.in1.run(suck) * (1.2 - 0.8 * n) + this.in2.run(suck) * (1.1 + 1.0 * n)) * load * (0.25 + 0.9 * n);

    // --- blower: impeller geared 9.2 times above the crank ---
    const crank = rpm / 60 / sr;
    const want = load * n * Math.sqrt(n) * this.sIgn;
    this.boost += (want - this.boost) * (want > this.boost ? this.kUp : this.kDown);
    const open = load > 0.35;
    if (this.wasOpen && !open && this.boost > 0.12) { this.surge = Math.min(1, this.boost * 1.5); this.surgeP = 0.999; }
    this.wasOpen = open;
    this.shaft += crank; if (this.shaft >= 1) this.shaft -= 1;
    const wob = 1 + 0.0035 * sin1(this.shaft);
    this.b1 += crank * 9.2 * wob; if (this.b1 >= 1) this.b1 -= 1;
    this.b2 += crank * 27.6 * wob; if (this.b2 >= 1) this.b2 -= 1;
    this.b3 += crank * 18.35 * wob; if (this.b3 >= 1) this.b3 -= 1;
    const spin = this.boost + 0.12 * n * n * (1 - load);
    let blower = spin * (sin1(this.b2) * 0.12 + sin1(this.b3) * 0.09 + sin1(this.b1) * 0.05);
    this.nPrev += (noise - this.nPrev) * 0.4;
    const hiss = this.nPrev - this.hissLp; this.hissLp += hiss * 0.22;
    let airIn = noise * (this.boost * 0.14 + brake * 0.03);
    if (this.surge > 0.01) { // closed butterflies: the air column stalls and barks back, tchu-tchu-tchu
      this.surge *= this.kSurge;
      this.surgeP += (13 + 17 * this.surge) / sr;
      if (this.surgeP >= 1) this.surgeP -= 1;
      const u = this.surgeP, env = (u < 0.06 ? u / 0.06 : Math.exp(-(u - 0.06) * 5.5)) * this.surge;
      this.surgeC += (1500 + 1500 * this.surge) * (1.12 - 0.5 * u) / sr; if (this.surgeC >= 1) this.surgeC -= 1;
      blower += env * (sin1(this.surgeC) * 0.075 + noise * 0.02);
      airIn += noise * env * 0.75;
    }
    blower += this.air1.run(airIn);

    // --- mechanical: gears (louder unloaded on the coast side), chain of the valve train ---
    this.g1 += crank * 14.2; if (this.g1 >= 1) this.g1 -= 1;
    this.g2 += crank * 21.37; if (this.g2 >= 1) this.g2 -= 1;
    this.valve *= this.kValve;
    const mech = hiss * this.valve * (0.034 + 0.012 * n)
      + (sin1(this.g1) * 0.022 + sin1(this.g2) * 0.012) * n * (0.35 + 0.35 * load + 1.5 * brake) * (1 + 0.35 * sin1(this.shaft));

    // --- starter motor ---
    let st = 0;
    if (this.sStart > 0.002) {
      const f = 385 * (1 - 0.24 * comp) * (0.6 + 0.4 * this.sStart) / sr;
      this.st1 += f; if (this.st1 >= 1) this.st1 -= 1;
      this.st2 += f * 5.37; if (this.st2 >= 1) this.st2 -= 1;
      const w = this.st1 * 2 - 1;
      st = this.sStart * (0.65 + 0.35 * comp) * (w * w * w * 0.2 + sin1(this.st2) * 0.09 + hiss * 0.05);
    }

    // exhaust exits on the right, intake, blower and gears sit in front of the rider
    const g = this.sLevel, trim = 1 - 0.25 * n * load, pop = this.popLp * 0.35;
    const front2 = roar * 0.34 + mech + blower + st;
    this.L = g * ((this.lpL * trim + pop) * 0.4 + front2);
    this.R = g * ((this.lpR * trim + pop) * 0.46 + front2 * 0.94);
  }

  // tape < 1 slows the whole engine down like film: pitch, resonances and rhythm together
  render(l, r, count, from = 0) {
    for (let i = from; i < from + count; i++) {
      this.sTape += (this.tape - this.sTape) * this.kTape;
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
