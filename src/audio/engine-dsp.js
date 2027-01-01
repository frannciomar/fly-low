// Physical-ish model of a motorcycle engine, one sample at a time.
// Pure DSP with no WebAudio dependency: runs in the AudioWorklet, in the fallback renderer and in Node.
//
// Signal path: firing impulses (one per cylinder, at its own crank angle) -> pressure pulse with a steep shock front ->
// one header waveguide per cylinder (slightly different lengths: the real source of the half-order growl) -> collector and tailpipe waveguide -> saturation -> silencer resonances.
// Beside it: airbox roar, centrifugal blower whine with its surge chirp on a closed throttle,
// straight-cut gears, valve train, starter motor, overrun pops, and the hollow note of engine braking.
// Irregularity is what makes it alive: cylinders that never burn alike, a spark that wanders at idle, pops that come in
// clusters, a bark when the quickshifter gives the spark back, a gulp of air when the throttle is snapped open.

const TAU = Math.PI * 2;
export const ENGINE_PARAMS = ['rpm', 'load', 'ignition', 'crackle', 'starter', 'limiter', 'brake', 'tape', 'level', 'bike'];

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

// Six machines, one model. fire = when each cylinder lights within the two turns of a cycle (the whole
// character of an engine is there), str = how hard, head / tail = pipe echoes in seconds, res = silencer modes
// [Hz, Q, level], idle / max = rev range that the 0..1 rev counter covers, tau = length of the pulse (big pistons are
// slower), ragged = how unevenly the cylinders burn at idle, miss = odds of a weak stroke there, horn = intake trumpet [Hz, Q, level],
// whine = [order of the crank, level] x3, chirp = closed-throttle surge, trim = loudness match.
export const BIKES = { // superbikes, all of them: only what drives the rear wheel differs
  // flat-plane inline four, centrifugally supercharged: the highest, cleanest scream
  japao: { idle: 1300, max: 14300, fire: [0, 0.2585, 0.4965, 0.7415], str: [1, 0.74, 1.2, 0.86], head: [0.00152, 0.00171, 0.00144, 0.00183], tail: 0.0061, res: [[148, 1, 0.8], [560, 1.3, 1], [1450, 1.7, 1.15], [3100, 1.4, 1.2]], tau: 1.35, drive: 1, roar: 0.8, whine: [[27.6, 0.12], [18.35, 0.09], [9.2, 0.05]], spool: 0.16, chirp: 1, gear: 1, valve: 1, clutch: 0, lope: 0.12, ragged: 0.8, miss: 0.03, horn: [1750, 2.6, 0.7], pop: 1, trim: 1 },
  // cross-plane inline four: 270-180-90-180, a full, growling scream
  brasil: { idle: 1300, max: 13800, fire: [0, 0.375, 0.625, 0.75], str: [1.15, 0.95, 1, 0.88], head: [0.0021, 0.0024, 0.002, 0.0026], tail: 0.0078, res: [[140, 1.2, 1.15], [450, 1.5, 1.6], [1150, 1.6, 1.15], [2700, 1.3, 0.8]], tau: 1.75, drive: 1.25, roar: 1.4, whine: [[11.3, 0.02], [6.1, 0.02], [17, 0.012]], spool: 0.1, chirp: 0, gear: 0.8, valve: 0.9, clutch: 0, lope: 0.14, ragged: 1.1, miss: 0.05, horn: [1480, 2.4, 0.9], pop: 1.4, trim: 0.95 },
  // ELECTRIC: rotor, reduction gears and a high-voltage inverter (see stepE); one speed, no exhaust, never shifts
  italia: { electric: true, idle: 600, max: 20000, fire: [0], str: [1], head: [0.002], tail: 0.005, res: [[95, 1.3, 1.5], [230, 1.6, 1.3], [640, 2, 1], [1700, 1.6, 0.8]], spool: 0.1, trim: 1.05 },
  // short-stroke 90 degree racing V-twin at 11 800: the deepest of the six, but a tearing bellow, not a cruiser
  eua: { idle: 1350, max: 11800, fire: [0, 0.375], str: [1.12, 1], head: [0.0017, 0.0022], tail: 0.0066, res: [[118, 1.2, 1.5], [330, 1.6, 1.3], [1050, 1.8, 1.25], [2700, 1.4, 0.9]], tau: 1.7, drive: 1.9, roar: 1.5, whine: [[19, 0.012], [9, 0.012], [13, 0.01]], spool: 0.1, chirp: 0, gear: 0.9, valve: 1.4, clutch: 0.7, lope: 0.17, ragged: 1.25, miss: 0.07, horn: [1250, 2.2, 0.8], pop: 1.9, trim: 1.2 },
  // even inline triple at 14 000: hollow, singing, intake howling like a wind instrument
  noruega: { idle: 1300, max: 14000, fire: [0, 0.336, 0.664], str: [1, 0.92, 1.06], head: [0.0016, 0.0019, 0.00145], tail: 0.0069, res: [[130, 1.1, 0.7], [470, 2.8, 1.6], [1320, 3.4, 1.5], [2900, 1.8, 0.8]], tau: 1.5, drive: 0.75, roar: 1.6, whine: [[21.5, 0.05], [30, 0.025], [10.7, 0.02]], spool: 0.12, chirp: 0, gear: 1.1, valve: 0.7, clutch: 0, lope: 0.11, ragged: 0.8, miss: 0.03, horn: [1620, 4.2, 1.5], pop: 0.7, trim: 1.2 },
  // V4 straight from a race grid, twin-pulse: two close, a gap, two close. A dense, dark, tearing roar
  russia: { idle: 1400, max: 13600, fire: [0, 0.125, 0.4028, 0.5278], str: [1.15, 0.85, 1.1, 0.8], head: [0.0023, 0.0018, 0.0026, 0.002], tail: 0.0088, res: [[98, 1.4, 1.7], [255, 1.8, 1.35], [760, 1.8, 1.1], [2100, 1.4, 0.8]], tau: 1.8, drive: 1.6, roar: 1, whine: [[16.5, 0.03], [24, 0.02], [8.25, 0.02]], spool: 0.1, chirp: 0, gear: 1.7, valve: 1.1, clutch: 0, lope: 0.14, ragged: 1.15, miss: 0.05, horn: [1120, 2.2, 0.8], pop: 1.3, trim: 1.1 },
};
export const BIKE_LIST = Object.keys(BIKES);

export class EngineDSP {
  constructor(sr, seed = 1, bike = 0) {
    this.sr = sr; this.bike = bike; this.fitted = -1; this.gate = 1; this.seed = (seed * 7919) >>> 0 || 1;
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
    this.weak = new Float32Array(8); this.late = 0; this.rich = 0; this.bark = 0; this.offT = 0; this.cluster = 0; this.clusterT = 0; this.thump = 0; this.gulp = 0;
    this.crankT = 0; this.stSpin = 0; this.brush = 0;
    this.fit(bike);
    this.in1 = new Resonator(sr, 390, 1.5);
    this.in2 = new Resonator(sr, 1050, 2.0);
    this.thud = new Resonator(sr, 165, 1.1); // the body of a pop: gas going off in the silencer
    this.air1 = new Resonator(sr, 3600, 0.9);
    this.lpL = this.lpR = 0;
    this.frac = 1; this.l0 = this.l1 = this.rr0 = this.rr1 = 0; this.L = this.R = 0;
    const k = (tc) => 1 - Math.exp(-1 / (tc * sr));
    this.kRpm = k(0.018); this.kLoad = k(0.02); this.kLevel = k(0.03); this.kPop = Math.exp(-1 / (0.007 * sr));
    this.kValve = Math.exp(-1 / (0.0008 * sr)); this.kHunt = k(0.25); this.kRattle = Math.exp(-1 / (0.006 * sr)); this.kDown = k(0.05);
    this.kSurge = Math.exp(-1 / (0.3 * sr)); this.kSag = k(0.012); this.kLope = k(0.12); this.kIgn = k(0.004); this.kTurb = k(0.0011); this.kGulp = Math.exp(-1 / (0.05 * sr)); this.kSpin = k(0.05); this.kFree = k(0.16); this.kThump = Math.exp(-1 / (0.011 * sr));
    this.kTape = 1 - Math.pow(1 - 0.0004, 48000 / sr);
  }

  fit(index) { // bolt another engine in; called while silent
    const P = this.P = BIKES[BIKE_LIST[index]] || BIKES.japao, sr = this.sr;
    this.fitted = index; this.N = P.fire.length; this.next = 0; this.phase = 0; this.cyl = 0;
    this.head = P.head.map((t) => new Pipe(sr, t, 0.46, 0.6));
    this.tail = new Pipe(sr, P.tail, 0.5, 0.3);
    [this.r1, this.r2, this.r3, this.r4] = P.res.map(([f, q]) => new Resonator(sr, f, q));
    const H = P.horn || [1700, 2.5, 0]; this.in3 = new Resonator(sr, H[0], H[1]); this.hornG = H[2];
    this.weak.fill(0); this.late = this.rich = this.bark = this.offT = this.thump = this.gulp = 0;
    this.kUp = 1 - Math.exp(-1 / (P.spool * sr)); this.boost = 0; this.surge = 0; this.rattle = 0;
    this.e0 = this.e1 = this.e2 = this.e3 = this.e4 = this.e5 = this.arc = this.arcLp = this.arcT = this.charge = 0;
    this.p1 = this.p2 = this.n1 = this.i1 = this.i2 = this.imp = this.impNext = 0;
  }

  rnd() { // xorshift32, 0..1
    let x = this.seed; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.seed = x >>> 0;
    return this.seed / 4294967296;
  }

  step() {
    const sr = this.sr;
    if (this.fitted !== this.bike) { this.gate -= 1 / (0.035 * sr); if (this.gate <= 0) { this.gate = 0; this.fit(this.bike); } }
    else if (this.gate < 1) this.gate = Math.min(1, this.gate + 1 / (0.06 * sr));
    const P = this.P, N = this.N;
    this.sRpm += (this.rpm - this.sRpm) * this.kRpm;
    this.sLoad += (this.load - this.sLoad) * this.kLoad;
    this.sLevel += (this.level - this.sLevel) * this.kLevel;
    this.sStart += (this.starter - this.sStart) * this.kLevel;
    this.sBrake += (this.brake - this.sBrake) * this.kLevel;
    this.sIgn += (this.ignition - this.sIgn) * this.kIgn;
    if (this.load - this.sLoad > 0.3) this.gulp = Math.min(1, this.gulp + (this.load - this.sLoad) * 0.004);
    this.gulp *= this.kGulp;
    const load = this.sLoad, brake = this.sBrake, noise = this.rnd() * 2 - 1;
    if (P.electric) { this.stepE(P, load, brake, noise); return; }
    // idle hunting: slow random speed wander, gone at high revs
    this.hunt += (noise * 9 - this.hunt) * this.kHunt;
    this.lope += (this.lopeTo - this.lope) * this.kLope;
    const idle = this.sRpm < 2600 ? 1 - this.sRpm / 2600 : 0;
    const wave = 0.5 + 0.5 * sin1((this.phase * N) % 1), comp = wave * wave * (1.5 - 0.5 * wave); // compression strokes
    let rpm = this.sRpm * (1 + this.hunt * 200 / (this.sRpm + 400) + this.lope * P.lope * idle) * (1 - this.sag);
    if (this.sStart > 0.01) { // the starter labours against every compression, the first ones from a standstill
      if (this.starter > 0) this.crankT += 1 / sr;
      rpm *= 1 - (0.5 * comp * this.sStart) * (this.ignition > 0.5 ? 0.3 : 1);
      if (this.crankT < 0.22 && this.ignition < 0.5) rpm *= 0.45 + 2.5 * this.crankT;
    } else this.crankT = 0;
    if (rpm < 60) rpm = 60;
    const n = rpm < P.max ? rpm / P.max : 1;
    const dph = rpm / 120 / sr;

    // hard limiter: the spark goes off and on and the crank sags each time
    if (this.limiter > 0.5) { this.limT += 17 / sr; if (this.limT >= 1) this.limT -= 1; } else this.limT = 0;
    const cut = this.limT > 0.5;
    // quickshifter: fuel goes on through the cut and lights in the pipe when the spark comes back
    if (this.ignition < 0.5) this.offT += 1 / sr;
    else { if (this.offT > 0.015 && this.offT < 0.3 && this.load > 0.4) this.bark = P.pop > 1 ? 1 : 0.85; this.offT = 0; }
    // pops come in clusters, not as rain on a roof
    if ((this.clusterT -= 1 / sr) <= 0) { const q = this.rnd(); this.cluster = q < 0.42 ? 0.05 : q < 0.8 ? 0.8 : 2.2; this.clusterT = 0.025 + 0.11 * this.rnd(); }
    this.sag += ((cut ? 0.035 : 0) - this.sag) * this.kSag;

    // --- firing events (split across two samples so high revs stay in tune) ---
    this.phase += dph;
    this.imp = this.impNext; this.impNext = 0; this.inImp = 0;
    const tau = 0.0002 + P.tau / rpm;
    if (this.phase >= P.fire[this.next] + this.late + (this.next === 0 ? 1 : 0)) {
      const c = this.next;
      const late = Math.min(1, Math.max(0, (this.phase - P.fire[c] - this.late - (c === 0 ? 1 : 0)) / dph));
      if (c === 0) { this.phase -= 1; this.lopeTo = this.rnd() * 2 - 1; }
      this.cyl = c; this.next = c + 1 === N ? 0 : c + 1;
      const lit = this.ignition > 0.5 && !cut, rag = Math.min(1, idle * 1.8) * P.ragged * (1 - 0.7 * load);
      const jitter = 0.34 - 0.24 * n;
      this.late = 0.016 * rag * this.rnd(); // the flame takes its time in a cold, slow cylinder
      this.weak[c] += ((this.rnd() * 2 - 1) - this.weak[c]) * 0.22; // and each one keeps its own mood for a few turns
      // closed throttle: weak, uneven burn; engine braking leaves only pumping pulses
      let a = lit ? (0.34 * (1 - 0.35 * brake) + 0.66 * load) * P.str[c] * (1 + (this.rnd() - 0.5) * jitter + 0.5 * rag * this.weak[c]) * (1 + 0.55 * rag) * (1 + this.rich) : 0.1 + 0.12 * this.sStart;
      this.rich = 0;
      if (lit && load < 0.12 && this.rnd() < 0.07 + 0.2 * brake) a *= 0.4;
      if (lit && rag > 0.15 && this.rnd() < P.miss * rag) { a *= 0.22; this.rich = 0.3; } // a missed stroke, and the fat one after it
      if (this.bark > 0.04) { if (lit) { a *= 1 + 0.75 * this.bark; this.pop = Math.max(this.pop, 1.1 * this.bark); this.thump = Math.max(this.thump, this.bark); this.bark *= 0.42; } }
      const popOdds = this.crackle * P.pop * (0.05 + 0.1 * n) * this.cluster + (cut ? 0.35 : 0);
      if (popOdds > 0 && this.rnd() < popOdds) { const p = this.rnd(), big = 0.35 + 1.25 * p * p * p; this.pop = Math.max(this.pop, big); this.thump = Math.max(this.thump, big * 0.8); a += 0.95 * big; }
      const area = a * tau * sr * 2.718;
      this.imp += area * late; this.impNext = area * (1 - late);
      this.inImp = area * P.str[c];
      this.valve = 1; if (P.clutch && load < 0.3) this.rattle = 0.5 + 0.5 * this.rnd();
    }
    const t8 = (this.phase * 8) | 0;
    if (t8 !== this.tick8) { this.tick8 = t8; this.valve = 0.4 + 0.55 * this.rnd(); }

    // --- exhaust ---
    const k = 1 / (tau * sr + 1);
    this.p1 += (this.imp - this.p1) * k; const was = this.p2; this.p2 += (this.p1 - this.p2) * k;
    this.n1 += (this.p2 - this.n1) * this.kTurb; // slower envelope for turbulence
    this.pop *= this.kPop;
    this.popLp += (noise * this.pop - this.popLp) * 0.3;
    this.thump *= this.kThump;
    const thud = this.thump > 0.002 ? this.thud.run(noise * this.thump) * 3.2 : 0;
    // steep front of the blow-down pulse: what turns a hum into a bark under load
    const front = (this.p2 - was) * tau * sr * (0.25 + 0.85 * load);
    const e = this.p2 + front + noise * this.n1 * (0.15 + 0.3 * load + 0.12 * brake) + this.popLp * 2.8;
    const cy = this.cyl;
    let h = 0; for (let c = 0; c < N; c++) h += this.head[c].run(cy === c ? e : 0);
    const col = this.tail.run(h);
    const hp = col - this.dcX + 0.9955 * this.dcY; this.dcX = col; this.dcY = hp + 1e-18; // DC blocker
    const d = hp * (2.3 + 0.9 * load) * P.drive;
    const sat = d / (1 + (d < 0 ? -0.8 * d : 1.1 * d));
    const R = P.res, b1 = this.r1.run(sat) * R[0][2] * (0.95 - 0.4 * n + 0.25 * brake), b2 = this.r2.run(sat) * R[1][2] * (0.6 + 0.35 * n);
    const b3 = this.r3.run(sat) * R[2][2] * (0.35 + 1.75 * n * (0.3 + 0.7 * load)), b4 = this.r4.run(sat) * R[3][2] * (0.25 + 2.1 * n * load);
    const dry = sat * (0.42 - 0.18 * n), kl = 0.3 + 0.3 * load + 0.2 * n;
    // the two ears get the same note with a different balance of the silencer modes
    this.lpL += (dry + b1 + b2 * 1.12 + b3 * 0.8 + b4 * 0.85 - this.lpL) * kl;
    this.lpR += (dry + b1 + b2 * 0.88 + b3 * 1.2 + b4 * 1.15 - this.lpR) * kl;

    // --- airbox: hard-edged suction pulses into two Helmholtz modes; closed butterflies hiss ---
    const ki = 1 / (tau * 0.8 * sr + 1);
    this.i1 += (this.inImp - this.i1) * ki; this.i2 += (this.i1 - this.i2) * ki;
    const suck = this.i2 * (1 + noise * 0.6), gulp = noise * this.gulp;
    const roar = (this.in1.run(suck) * (1.2 - 0.8 * n) + this.in2.run(suck) * (1.1 + 1.0 * n)) * load * (0.25 + 0.9 * n) * P.roar
      + this.in3.run(suck * load + gulp * 0.4) * this.hornG * (0.3 + 1.5 * n * n) + gulp * 0.05; // trumpets: they sing only near the top

    // --- supercharger or geared cam train, by its orders of the crank ---
    const crank = rpm / 60 / sr;
    const want = load * n * Math.sqrt(n) * this.sIgn;
    this.boost += (want - this.boost) * (want > this.boost ? this.kUp : this.kDown);
    const open = load > 0.35;
    if (this.wasOpen && !open && P.chirp && this.boost > 0.12) { this.surge = Math.min(1, this.boost * 1.5) * P.chirp; this.surgeP = 0.999; }
    this.wasOpen = open;
    this.shaft += crank; if (this.shaft >= 1) this.shaft -= 1;
    const wob = 1 + 0.0035 * sin1(this.shaft);
    const W = P.whine, own = crank;
    this.b1 += own * W[2][0] * wob; if (this.b1 >= 1) this.b1 -= 1;
    this.b2 += own * W[0][0] * wob; if (this.b2 >= 1) this.b2 -= 1;
    this.b3 += own * W[1][0] * wob; if (this.b3 >= 1) this.b3 -= 1;
    const spin = this.boost + 0.12 * n * n * (1 - load);
    let blower = spin * (sin1(this.b2) * W[0][1] + sin1(this.b3) * W[1][1] + sin1(this.b1) * W[2][1]);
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
    this.rattle *= this.kRattle;
    const mech = hiss * (this.valve * (0.034 + 0.012 * n + 0.022 * idle) * P.valve + this.rattle * 0.11 * (1 - n * 0.7))
      + (sin1(this.g1) * 0.022 + sin1(this.g2) * 0.012) * n * P.gear * (0.35 + 0.35 * load + 1.5 * brake) * (1 + 0.35 * sin1(this.shaft));

    // --- starter motor: pinion on the ring gear, brushes, and the free run-down once the engine has caught ---
    let st = 0;
    if (this.sStart > 0.002 || this.stSpin > 0.02) {
      const want = this.starter > 0 ? (1 - 0.34 * comp) * (this.crankT < 0.16 ? 0.5 + 3.1 * this.crankT : 1) : 0;
      this.stSpin += (want - this.stSpin) * (this.starter > 0 ? this.kSpin * 2.2 : this.kFree);
      const f = 640 * this.stSpin / sr, hold = this.sStart;
      this.st1 += f; if (this.st1 >= 1) this.st1 -= 1;
      this.st2 += f * 3.27; if (this.st2 >= 1) this.st2 -= 1;
      const w = this.st1 * 2 - 1, mesh = w * w * w, labour = 0.45 + 0.75 * comp;
      this.brush += (noise - this.brush) * 0.5;
      st = 0.7 * this.stSpin * ((hold * labour + 0.18) * (mesh * 0.3 + sin1(this.st2) * 0.1 * (1 + mesh)) + hold * (this.brush - this.hissLp) * (0.05 + 0.1 * comp))
        + hold * comp * this.nPrev * 0.16; // air forced past the butterflies at each squeeze
    }

    // exhaust exits on the right, intake, blower and gears sit in front of the rider
    const g = this.sLevel * this.gate * P.trim, trim = 1 - 0.25 * n * load, pop = this.popLp * 0.35 + thud * 0.5;
    const front2 = roar * 0.34 + mech + blower + st;
    this.L = g * ((this.lpL * trim + pop) * 0.4 + front2);
    this.R = g * ((this.lpR * trim + pop) * 0.46 + front2 * 0.94);
  }

  // Electric superbike. The rotor's magnets and the switching of the inverter make the note: a snarl at the
  // electrical frequency that grows with torque, a howl of reduction gears above it, the carrier of the inverter
  // with sidebands around it, and arcs snapping off the high-voltage bus.
  stepE(P, load, brake, noise) {
    const sr = this.sr, rpm = Math.max(120, this.sRpm), n = Math.min(1, rpm / P.max), w = rpm / 60 / sr, on = this.sIgn;
    const turn = (k, f) => { let p = this[k] + f; p -= p | 0; this[k] = p; return p; };
    const torque = Math.min(1, load + 0.55 * brake), live = 0.16 + 0.84 * torque;
    // snarl: two edgy waves a hair apart (rotor and stator order), beating, torn by the torque
    const f1 = 34 / sr + w * 1.02, a = turn('e0', f1), b = turn('e1', f1 * 1.503 + 0.7 / sr), slow = turn('e5', (5 + 26 * n) / sr);
    const sa = 2 * a - 1, edge = sa - sa * sa * sa, gr = edge * 2.2 + sin1(b) * 0.7 + noise * 0.1 * live;
    const dr = gr * (0.7 + 2.6 * torque) * (1 + 0.3 * sin1(slow) * torque), sat = dr / (1 + (dr < 0 ? -0.7 * dr : dr));
    const R = P.res, b1 = this.r1.run(sat) * R[0][2] * (1.1 - 0.6 * n), b2 = this.r2.run(sat) * R[1][2], b3 = this.r3.run(sat) * R[2][2] * (0.4 + 1.2 * n), b4 = this.r4.run(sat) * R[3][2] * (0.2 + 1.8 * n * torque);
    const ac = sat - this.dcX + 0.9955 * this.dcY; this.dcX = sat; this.dcY = ac + 1e-18;
    const snarl = (0.3 * ac + b1 + b2) * live * (1 - 0.35 * n) * 0.4;
    // howl: helical reduction gears, bent by the same torque ripple; coasting on regeneration it screams downwards
    const bend = 0.12 * sin1(a) * torque, g1 = turn('g1', w * 11.4), g2 = turn('g2', w * 7.13), g3 = turn('b1', w * 17.7);
    const h = sin1((g1 + bend + 1) % 1), h2 = sin1((g2 + 1 - bend) % 1), rise = Math.sqrt(n) * (0.22 + 0.78 * torque) * (1 + 0.5 * n * torque);
    let howl = (h * 0.6 + h2 * 0.55 + h * h2 * 0.5 + sin1(g3) * 0.16) * rise;
    howl = howl * 1.6 / (1 + Math.abs(howl)) * (0.2 + 0.2 * n * torque);
    // inverter: carrier in steps, like a train pulling away, then locked to the rotor
    const fe = w * 3 * sr, ratio = fe < 130 ? 0 : fe < 260 ? 21 : fe < 480 ? 15 : 9, fc = ratio ? fe * ratio : 2750;
    const c = turn('e2', fc / sr), m = turn('e3', 2 * fe / sr), pwm = sin1((c + 1 + 0.3 * live * sin1(m)) % 1) * (0.05 + 0.05 * torque) * (1 - 0.45 * n);
    // arcs: short white snaps ringing in the battery case
    const odds = (0.8 + 16 * torque * n + 40 * this.crackle + 10 * brake) / sr;
    if (this.rnd() < odds * on) { const q = this.rnd(); this.arc = 0.25 + 1.1 * q * q; this.arcT = 0.002 + 0.01 * this.rnd(); }
    if (this.arcT > 0) { this.arcT -= 1 / sr; if (this.rnd() < 0.012) this.arc = Math.max(this.arc, 0.7 * this.rnd()); }
    this.arc *= this.kValve; this.arcLp += (noise * this.arc - this.arcLp) * 0.55;
    const snap = this.arcLp * 0.5 + this.air1.run(noise * this.arc) * 0.5;
    // switching on: contactors close with a thud, the capacitors charge up
    let st = 0;
    if (this.sStart > 0.002) { this.charge = Math.min(1, this.charge + 1 / (0.55 * sr)); const q = turn('st1', (180 + 1500 * this.charge * this.charge) / sr); st = this.sStart * (sin1(q) * 0.16 + sin1((q * 2) % 1) * 0.05 + Math.exp(-this.charge * 26) * (noise * 0.35 + sin1(turn('st2', 62 / sr)) * 0.7)); } else this.charge = 0;
    const g = this.sLevel * this.gate * P.trim, mid = howl + pwm;
    this.L = g * (on * (snarl + (b3 * 0.8 + b4) * 0.3 * live + mid + snap) + st);
    this.R = g * (on * (snarl + (b3 * 1.1 + b4 * 0.8) * 0.3 * live + mid * 0.94 + snap * 0.8) + st);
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
