// Every non-engine sound, synthesised once into Float32Arrays (seamless loops and one-shots).
// Pure math, no WebAudio: audio.js bakes one entry at a time while the title is on screen.

const TAU = Math.PI * 2;
let seed = 90210;
const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; };
const wn = () => rnd() * 2 - 1;
const range = (a, b) => a + (b - a) * rnd();

function normalise(ch, rms, peak = 0.98) {
  let sum = 0, pk = 1e-9;
  for (const d of ch) for (let i = 0; i < d.length; i++) { sum += d[i] * d[i]; pk = Math.max(pk, Math.abs(d[i])); }
  const g = Math.min(peak / pk, rms / Math.sqrt(sum / (ch.length * ch[0].length) + 1e-12));
  for (const d of ch) for (let i = 0; i < d.length; i++) d[i] *= g;
  return ch;
}

// Stateful noise made seamless by crossfading an overhang into the start.
function noiseLoop(len, sampleFn) {
  const fade = Math.min(4096, len >> 2), out = new Float32Array(len);
  for (let i = 0; i < 2000; i++) sampleFn();
  for (let i = 0; i < len; i++) out[i] = sampleFn();
  for (let i = 0; i < fade; i++) {
    const a = (i / fade) * Math.PI * 0.5;
    out[i] = out[i] * Math.sin(a) + sampleFn() * Math.cos(a);
  }
  return out;
}
function pinkFn() {
  let a = 0, b = 0, c = 0;
  return () => {
    const w = wn();
    a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913;
    return a + b + c + w * 0.1848;
  };
}
function bandFn(rate, lo, hi) { // one-pole band-limited white
  const kh = 1 - Math.exp((-TAU * hi) / rate), kl = 1 - Math.exp((-TAU * lo) / rate);
  let a = 0, b = 0, c = 0;
  return () => { a += (wn() - a) * kh; b += (a - b) * kh; c += (b - c) * kl; return b - c; };
}
// Adds fn(t) for dur seconds at time t0, wrapping round the loop end.
function stamp(ch, rate, t0, dur, pan, fn) {
  const n = Math.floor(dur * rate), len = ch[0].length, s = Math.floor(t0 * rate);
  const gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < n; i++) {
    const v = fn(i / rate, i / n), j = (s + i) % len;
    ch[0][j] += v * gl; if (ch[1]) ch[1][j] += v * gr;
  }
}
function echo(ch, rate, seconds, gain) { // circular, stays seamless
  const d = Math.floor(seconds * rate);
  for (const x of ch) {
    const src = x.slice(), n = x.length;
    for (let i = 0; i < n; i++) x[i] += src[(i - d + n) % n] * gain + src[(i - 2 * d + 2 * n) % n] * gain * gain;
  }
}
const stereo = (rate, sec) => [new Float32Array(Math.floor(rate * sec)), new Float32Array(Math.floor(rate * sec))];
const hann = (u) => Math.sin(Math.PI * u) ** 2;

// Siren loop from a pitch curve; pitch is nudged so that the loop closes on a whole cycle.
function siren(sec, pitch, amp = () => 1) {
  const rate = 24000, n = Math.floor(rate * sec), d = new Float32Array(n);
  let total = 0;
  for (let i = 0; i < n; i++) total += pitch(i / rate) / rate;
  const fix = Math.round(total) / total;
  let ph = 0;
  for (let i = 0; i < n; i++) {
    ph += (pitch(i / rate) / rate) * fix;
    const a = ph * TAU;
    d[i] = Math.tanh(2.2 * Math.sin(a) + 0.5 * Math.sin(2 * a)) * amp(i / rate) + 0.18 * Math.sin(3 * a);
  }
  return { rate, ch: normalise([d], 0.3) };
}

// A vehicle passing the rider: propagation delay gives the true Doppler curve.
function passBy(sec, at, v, h, f0, tone, bright) {
  const rate = 32000, n = Math.floor(rate * sec), d = new Float32Array(n);
  const low = bandFn(rate, 60, 480), mid = bandFn(rate, 350, 2600);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate - at, r = Math.sqrt(h * h + v * v * t * t), near = h / r;
    const ph = TAU * f0 * (t - r / 343);
    const eng = Math.sin(ph) + 0.7 * Math.sin(2 * ph + 1) + 0.55 * Math.sin(3 * ph + 2) + 0.4 * Math.sin(4.02 * ph) + 0.3 * Math.sin(6 * ph);
    const gust = low() * 3.2 * Math.pow(near, 1.3) + mid() * bright * Math.pow(near, 1.7);
    // the slipstream slaps just after the vehicle has gone by
    const slap = t > 0 ? low() * 5 * Math.exp(-t * 16) * Math.min(1, t * 160) : 0;
    const x = eng * tone * near + gust + slap;
    lp += (x - lp) * (0.25 + 0.65 * near);
    const u = i / n;
    d[i] = lp * Math.min(1, u * 14) * Math.min(1, (1 - u) * 6);
  }
  return { rate, ch: normalise([d], 0.24) };
}

export const LOOPS = {
  pink() {
    const n = 32000 * 5;
    return { rate: 32000, ch: normalise([noiseLoop(n, pinkFn()), noiseLoop(n, pinkFn())], 0.2) };
  },
  white() {
    const n = 44100 * 2;
    return { rate: 44100, ch: normalise([noiseLoop(n, wn), noiseLoop(n, wn)], 0.2) };
  },
  // dawn chorus: whistles, chirps and trills at different distances
  birds() {
    const rate = 24000, ch = stereo(rate, 13);
    const voices = Array.from({ length: 7 }, () => ({ f: range(2100, 5200), pan: range(-0.9, 0.9), amp: range(0.15, 1), kind: Math.floor(rnd() * 4) }));
    for (const b of voices) {
      let t = rnd() * 2;
      while (t < 12.6) {
        const notes = b.kind === 1 ? 7 + Math.floor(rnd() * 8) : 2 + Math.floor(rnd() * 4);
        for (let k = 0; k < notes; k++) {
          const dur = b.kind === 1 ? 0.045 : b.kind === 2 ? 0.2 : range(0.06, 0.13);
          const f = b.f * (b.kind === 2 ? (k & 1 ? 0.84 : 1) : range(0.93, 1.07)), sweep = b.kind === 0 ? range(-1800, 1500) : b.kind === 3 ? 1400 : -250;
          stamp(ch, rate, t, dur, b.pan, (x, u) => b.amp * hann(Math.sqrt(u)) * (Math.sin(TAU * (f * x + sweep * x * x / (2 * dur)) + 0.5 * Math.sin(TAU * 34 * x)) + 0.12 * Math.sin(2 * TAU * f * x)));
          t += dur + (b.kind === 1 ? 0.022 : range(0.03, 0.11));
        }
        t += range(0.9, 3.4);
      }
    }
    echo(ch, rate, 0.137, 0.22);
    return { rate, ch: normalise(ch, 0.07, 0.6) };
  },
  gulls() {
    const rate = 24000, ch = stereo(rate, 17);
    for (let c = 0; c < 5; c++) {
      let t = c * 3.3 + rnd();
      const f = range(820, 1150), pan = range(-0.8, 0.8), amp = range(0.25, 0.8), calls = 2 + Math.floor(rnd() * 4);
      for (let k = 0; k < calls; k++) {
        const dur = range(0.24, 0.4);
        let ph = 0;
        stamp(ch, rate, t, dur, pan, (x, u) => {
          ph += (f * (1 + 0.42 * Math.sin(Math.PI * Math.pow(u, 0.6)))) / rate;
          const a = ph * TAU;
          return amp * hann(Math.pow(u, 0.7)) * (Math.sin(a) + 0.8 * Math.sin(2 * a) + 0.5 * Math.sin(3 * a) + 0.25 * Math.sin(5 * a)) * 0.4;
        });
        t += dur + 0.08;
      }
    }
    echo(ch, rate, 0.21, 0.2);
    return { rate, ch: normalise(ch, 0.06, 0.6) };
  },
  sea() { // overlapping breakers: slow swell, bright crash, long fizzing retreat
    const rate = 24000, sec = 15, n = rate * sec, ch = [];
    for (let c = 0; c < 2; c++) {
      const body = noiseLoop(n, bandFn(rate, 50, 420)), foam = noiseLoop(n, bandFn(rate, 700, 5200)), out = new Float32Array(n);
      const waves = [0.4 + c * 0.5, 5.6 - c * 0.4, 10.3 + c * 0.6];
      for (let i = 0; i < n; i++) {
        let b = 0.3, f = 0.1;
        for (let w = 0; w < 3; w++) {
          const t = (i / rate - waves[w] + sec) % sec;
          b += t < 1.6 ? hann(t / 3.2) : Math.exp(-(t - 1.6) * 1.1);
          f += t < 1.2 ? 0 : t < 1.75 ? (t - 1.2) / 0.55 : Math.exp(-(t - 1.75) * 0.75);
        }
        out[i] = body[i] * b * 2.4 + foam[i] * f;
      }
      ch.push(out);
    }
    return { rate, ch: normalise(ch, 0.14) };
  },
  city() { // distant traffic bed with swells and a few far-off horns
    const rate = 24000, sec = 16, n = rate * sec, ch = [];
    for (let c = 0; c < 2; c++) {
      const bed = noiseLoop(n, bandFn(rate, 40, 240)), air = noiseLoop(n, bandFn(rate, 250, 1300));
      for (let i = 0; i < n; i++) {
        const u = (i / n) * TAU;
        bed[i] = bed[i] * 2 + air[i] * (0.5 + 0.3 * Math.sin(u * 3 + c * 2) + 0.2 * Math.sin(u * 5 + c));
      }
      ch.push(bed);
    }
    normalise(ch, 0.12);
    for (let h = 0; h < 6; h++) {
      const f = range(330, 470), dur = range(0.12, 0.55), amp = range(0.012, 0.045);
      stamp(ch, rate, h * 2.6 + rnd(), dur, range(-0.9, 0.9), (x, u) => amp * Math.min(1, u * 20, (1 - u) * 8) * (Math.tanh(2 * Math.sin(TAU * f * x)) + Math.tanh(2 * Math.sin(TAU * f * 1.26 * x))));
    }
    echo(ch, rate, 0.31, 0.25);
    return { rate, ch: normalise(ch, 0.13) };
  },
  insects() {
    const rate = 24000, sec = 6, ch = stereo(rate, sec);
    for (let v = 0; v < 6; v++) {
      const f = range(3700, 5400), per = sec / Math.round(sec / range(0.42, 1.1)), pan = range(-1, 1), amp = range(0.2, 1), pulses = 3 + Math.floor(rnd() * 3), off = rnd() * per;
      for (let t = 0; t < sec - 0.01; t += per) for (let p = 0; p < pulses; p++) stamp(ch, rate, t + off + p * 0.034, 0.024, pan, (x, u) => amp * hann(u) * Math.sin(TAU * f * x));
    }
    return { rate, ch: normalise(ch, 0.06, 0.6) };
  },
  rain() { // drops on helmet, screen and tank over a soft wash
    const rate = 32000, sec = 3, n = rate * sec;
    const ch = [noiseLoop(n, bandFn(rate, 900, 6500)), noiseLoop(n, bandFn(rate, 900, 6500))];
    normalise(ch, 0.05);
    for (let k = 0; k < 540; k++) {
      const f = range(500, 2600), amp = Math.pow(rnd(), 3) * 0.5 + 0.03, q = range(180, 520);
      stamp(ch, rate, rnd() * sec, 0.018, range(-1, 1), (x) => amp * Math.exp(-x * q) * (Math.sin(TAU * f * x) + 0.5 * wn()));
    }
    return { rate, ch: normalise(ch, 0.12) };
  },
  rumble() { // milled strip, 100 grooves per second at rate 1 (about 35 m/s)
    const rate = 24000, sec = 0.5, ch = [new Float32Array(rate * sec)];
    for (let k = 0; k < 50; k++) {
      const amp = range(0.75, 1), q = range(260, 340);
      stamp(ch, rate, k * 0.01, 0.03, -1, (x) => amp * Math.exp(-x * q) * (Math.sin(TAU * 92 * x) + 0.6 * Math.sin(TAU * 215 * x) + 0.35 * wn()));
    }
    return { rate, ch: normalise(ch, 0.25) };
  },
  heart() { // slow motion: heartbeat and breath inside the helmet
    const rate = 16000, sec = 4.4, n = rate * sec, d = new Float32Array(n);
    const breath = noiseLoop(n, bandFn(rate, 180, 700));
    for (let i = 0; i < n; i++) {
      const u = i / n;
      d[i] = breath[i] * (u < 0.4 ? hann(u / 0.4) * 0.5 : u > 0.48 ? hann((u - 0.48) / 0.52) * 0.8 : 0) * 0.55;
    }
    for (let b = 0; b < 4; b++) {
      for (const [dt, a, f] of [[0, 1, 52], [0.27, 0.62, 61]]) stamp([d], rate, 0.05 + b * 1.1 + dt, 0.3, -1, (x) => a * 0.9 * Math.min(1, x * 160) * Math.exp(-x * 15) * Math.sin(TAU * (f * x + 1.1 * (1 - Math.exp(-x * 30)))));
    }
    return { rate, ch: normalise([d], 0.2) };
  },
  heli() {
    const rate = 24000, sec = 2, n = rate * sec, ch = [new Float32Array(n)];
    const wash = noiseLoop(n, bandFn(rate, 90, 900)), slaps = 24, d = ch[0];
    for (let k = 0; k < slaps; k++) {
      const amp = k & 1 ? 0.86 : 1;
      stamp(ch, rate, (k * sec) / slaps, 0.09, -1, (x) => amp * Math.min(1, x * 700) * (Math.exp(-x * 42) * Math.sin(TAU * (68 * x + 0.9 * (1 - Math.exp(-x * 60)))) + 0.7 * Math.exp(-x * 90) * wn()));
    }
    for (let i = 0; i < n; i++) {
      const t = i / rate, beat = (t * slaps / sec) % 1;
      d[i] += wash[i] * (0.35 + 1.1 * Math.exp(-beat * 4)) + 0.05 * Math.sin(TAU * 63 * t) + 0.035 * Math.sin(TAU * 126 * t) + 0.012 * Math.sin(TAU * 2350 * t);
    }
    return { rate, ch: normalise(ch, 0.24) };
  },
  sirenWail() { // two slow wails, then yelp
    return siren(12, (t) => (t < 8 ? 560 + 860 * Math.pow(hann((t % 4) / 4), 0.75) : 620 + 780 * (1 - (((t - 8) * 3) % 1))));
  },
  sirenHiLo() { return siren(2.2, (t) => (t < 1.1 ? 435 : 580)); },
  sirenJapan() { return siren(8, (t) => 440 + 430 * Math.pow(hann(t / 8), 0.6), (t) => 0.55 + 0.45 * hann(t / 8)); },

  // ---- one-shots ----
  passCar() { return passBy(1.5, 0.55, 62, 2.6, 118, 0.16, 1.5); },
  passTruck() { return passBy(2.1, 0.85, 46, 3.4, 58, 0.3, 1.1); },
  horn() {
    const rate = 24000, n = Math.floor(rate * 1.1), d = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / rate - 0.4, r = Math.sqrt(9 + 2500 * t * t), a = TAU * (t - r / 343), u = i / n;
      d[i] = (Math.tanh(2.5 * Math.sin(a * 415)) + Math.tanh(2.5 * Math.sin(a * 522))) * Math.pow(3 / r, 0.7) * Math.min(1, u * 25, (1 - u) * 7);
    }
    return { rate, ch: normalise([d], 0.2) };
  },
  shift() { // gear dogs engaging, felt through the boot
    const rate = 24000, ch = [new Float32Array(Math.floor(rate * 0.11))];
    for (const [t, a] of [[0, 0.6], [0.032, 1]]) stamp(ch, rate, t, 0.07, -1, (x) => a * (Math.exp(-x * 110) * Math.sin(TAU * 170 * x) + Math.exp(-x * 220) * (0.6 * Math.sin(TAU * 1350 * x) + 0.4 * wn())));
    return { rate, ch: normalise(ch, 0.2) };
  },
  crash() { // hit, tumbling metal, glass and a slide that dies with the black screen
    const rate = 32000, sec = 2.1, n = Math.floor(rate * sec), ch = stereo(rate, sec);
    stamp(ch, rate, 0, 0.7, 0, (x) => 2.6 * Math.exp(-x * 7) * Math.sin(TAU * (40 * x + 2.4 * (1 - Math.exp(-x * 22)))) + 2.2 * Math.exp(-x * 34) * wn());
    const hits = [[0.004, 1], [0.12, 0.55], [0.33, 0.7], [0.52, 0.35], [0.78, 0.42], [1.12, 0.2], [1.4, 0.1]];
    for (const [t, a] of hits) {
      const pan = range(-0.5, 0.5);
      stamp(ch, rate, t, 0.16, pan, (x) => a * (1.2 * Math.exp(-x * 26) * Math.sin(TAU * 82 * x) + Math.exp(-x * 60) * wn()));
      for (let m = 0; m < 11; m++) {
        const f = 210 * Math.pow(1.36, m) * range(0.9, 1.1), q = range(9, 30) + m * 2.5, g = (a * range(0.1, 0.32)) / (1 + m * 0.1);
        stamp(ch, rate, t, Math.min(0.5, sec - t), pan, (x) => g * Math.exp(-x * q) * Math.sin(TAU * f * x));
      }
    }
    for (let k = 0; k < 90; k++) {
      const f = range(3200, 9000), a = range(0.05, 0.22);
      stamp(ch, rate, 0.03 + Math.pow(rnd(), 2) * 1.1, 0.05, range(-0.9, 0.9), (x) => a * Math.exp(-x * 90) * Math.sin(TAU * f * x));
    }
    for (const d of ch) {
      const scrape = bandFn(rate, 500, 3300);
      let chatter = 0;
      for (let i = 0; i < n; i++) {
        const t = i / rate;
        if (i % 700 === 0) chatter = 0.3 + rnd();
        const x = d[i] + scrape() * 1.5 * chatter * Math.min(1, t * 5) * Math.exp(-t * 1.9);
        d[i] = Math.tanh(x * 1.1) * Math.min(1, (sec - t) * 2.2);
      }
    }
    return { rate, ch: normalise(ch, 0.3) };
  },
};
