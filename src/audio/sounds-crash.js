// Cinematic crash, already in extreme slow motion (audio.js places each stem on state.phaseT).
import { TAU, rnd, wn, range, clamp, normalise, buf, stereo, white, filt, band, mix, drive, unit, wander, stamp, strike, space, hann, fadeEnd } from './synth.js';

// thin sheet and tube: dense inharmonic modes, the higher ones die sooner
const sheet = (f, count, q) => Array.from({ length: count }, (_, m) => { const r = Math.pow(m + 1, 1.32) * range(0.94, 1.08); return [f * r, q * (1 + r * 0.33), 1 / Math.pow(m + 1, 0.55)]; });

export const CRASH_SOUNDS = {
  crashHit() { // the blow: one instant of real time, then the world stretches into a falling sub-bass
    const rate = 32000, sec = 5, n = rate * sec, ch = stereo(rate, sec);
    // contact: shell, fork and tank within a few thousandths of a second
    for (const [t, a, f] of [[0, 1, 74], [0.012, 0.8, 131], [0.031, 0.7, 98], [0.058, 0.55, 187]]) strike(ch, rate, t, range(-0.4, 0.4), a * 16, 0.006, sheet(f, 12, 11), 1.1, false, 1.2);
    for (let k = 0; k < 420; k++) { // composite fibres and brackets letting go, thinning out
      const t = 0.01 + 2.6 * rnd() ** 3.2, f = range(420, 3600);
      strike(ch, rate, t, range(-0.9, 0.9), range(0.5, 4) * Math.exp(-t * 0.8), 0.001, [[f, 190, 1], [f * 1.61, 260, 0.7]], 0.04, false);
    }
    for (const d of ch) {
      const crunch = unit(band(n, rate, 110, 1100)), snap = unit(band(n, rate, 1500, 11000)), dust = unit(band(n, rate, 60, 420)), g = wander(n, 240, 0, 1, 3);
      let ph = 0;
      unit(d);
      for (let i = 0; i < n; i++) {
        const t = i / rate; ph += (27 + 58 * Math.exp(-t * 1.9)) / rate;
        const sub = Math.tanh(1.7 * Math.sin(TAU * ph)) * Math.exp(-t * 0.95) * Math.min(1, t * 260);
        d[i] = Math.tanh((d[i] * 0.55 + sub * 1.0 + snap[i] * 1.6 * Math.exp(-t * 42) + crunch[i] * (1.5 * Math.exp(-t * 7) + 1.1 * g[i] * Math.exp(-t * 0.9)) + dust[i] * 0.35 * Math.exp(-t * 0.7)) * 0.95);
      }
    }
    space(ch, rate, 1.8, 0.5, 1500, false); fadeEnd(ch, rate, 1);
    return { rate, ch: normalise(ch, 0.24) };
  },
  crashMetal() { // frame groaning, fairing ripping, parts ringing as they leave, sparks along the ground
    const rate = 28000, sec = 5, n = rate * sec, ch = stereo(rate, sec), dry = stereo(rate, sec);
    for (const [t, dur, f, pan, a] of [[0.25, 1.3, 58, -0.3, 0.8], [1.45, 1.1, 83, 0.45, 0.6], [2.55, 1.5, 47, -0.1, 0.8], [3.7, 1, 71, 0.3, 0.45]]) {
      // stick-slip: an irregular pulse train scraped through the resonances of a bent tube
      const m = Math.floor(dur * rate), x = new Float32Array(m); let ph = 0, jit = 1;
      for (let i = 0; i < m; i++) { const u = i / m; if (rnd() < 0.006) jit = range(0.72, 1.3); const was = ph; ph += f * jit * (1 + 0.8 * u) / rate; if (Math.floor(ph) > Math.floor(was)) x[i] = range(0.5, 1); x[i] += wn() * 0.02 * hann(u); }
      const y = new Float32Array(m);
      for (const [q, g] of [[6.1, 1], [10.7, 0.9], [17.3, 0.7], [29, 0.5]]) mix(y, filt(x.slice(), rate, 'bp', f * q * range(0.95, 1.05), 9, 0, false), g);
      unit(y);
      const s = Math.floor(t * rate), l = Math.cos((pan + 1) * 0.785), r = Math.sin((pan + 1) * 0.785);
      for (let i = 0; i < m && s + i < n; i++) { const v = y[i] * a * 0.4 * hann(Math.sqrt(i / m)); ch[0][s + i] += v * l; ch[1][s + i] += v * r; }
    }
    for (const [t, a] of [[0.08, 0.9], [0.62, 0.6], [1.15, 0.75], [1.9, 0.5], [2.6, 0.6], [3.3, 0.45], [4.05, 0.4]]) {
      const pan = range(-0.8, 0.8), f = range(160, 430);
      strike(ch, rate, t, pan, a * 9, 0.0035, sheet(f, 11, 8.5), Math.min(1.6, sec - t), false, 0.5); // the part itself
      for (let b = 0, at = t + 0.16, gap = 0.21; b < 4 && at < sec - 0.2; b++) { strike(ch, rate, at, clamp(pan * (1 + b * 0.2), -1, 1), a * 4.5 * 0.62 ** b, 0.0015, sheet(f * 1.02, 9, 12), 0.5, false, 0.4); at += gap; gap *= 0.74; } // and its bounces
    }
    for (const [t0, dur, count] of [[0.45, 0.75, 110], [1.75, 0.7, 90], [3, 0.8, 70]]) { // plastic tearing: accelerating snaps
      const pan = range(-0.6, 0.6), f0 = range(520, 900);
      for (let k = 0; k < count; k++) { const u = Math.sqrt(rnd()); strike(ch, rate, t0 + dur * u, clamp(pan + range(-0.3, 0.3), -1, 1), range(0.6, 3), 0.0007, [[f0 * (1 + u) * range(0.9, 1.1), 210, 1], [f0 * (2.4 + u) * range(0.9, 1.1), 330, 0.8]], 0.025, false); }
    }
    for (let k = 0; k < 170; k++) { // sparks
      const f = range(3000, 9500), a = range(0.02, 0.09), t = 2.1 + 2.7 * rnd();
      stamp(dry, rate, t, 0.035, range(-1, 1), (x) => a * Math.exp(-x * 150) * (Math.sin(TAU * f * x) * 0.6 + 0.7 * wn()), false);
    }
    ch.forEach((d, c) => {
      const drag = unit(filt(filt(band(n, rate, 420, 5200), rate, 'peak', 1350, 5, 9), rate, 'peak', 2720, 7, 7)), w = wander(n, 60, 0.1, 1.2);
      for (let i = 0; i < n; i++) { const t = i / rate; d[i] += dry[c][i] * 2.2 + drag[i] * 0.2 * w[i] * clamp((t - 1.9) * 0.9, 0, 1); }
    });
    space(ch, rate, 1.4, 0.55, 2600, false);
    for (const d of ch) { unit(d); drive(d, 0.45); }
    return { rate, ch: normalise(fadeEnd(ch, rate, 0.4), 0.2) };
  },
  crashCar() { // the other vehicle folding, in the same stretched time: steel buckling, bumper splitting, its glass going to gravel
    const rate = 28000, sec = 5, n = rate * sec, ch = stereo(rate, sec);
    for (const [t, a] of [[0, 1], [0.35, 0.6], [0.8, 0.75], [1.5, 0.5], [2.3, 0.6], [3.2, 0.35]]) {
      const f = range(52, 92), pan = range(-0.5, 0.5);
      strike(ch, rate, t, pan, a * 11, 0.009, sheet(f, 14, 7), 1.2, false, 0.4);
      for (let k = 0; k < 26; k++) { const q = range(140, 700); strike(ch, rate, t + 0.55 * rnd() ** 1.6, clamp(pan + range(-0.4, 0.4), -1, 1), a * range(0.6, 3.2), 0.003, [[q, 30, 1.4], [q * 1.37, 42, 1], [q * 2.1, 70, 0.8], [q * 3.7, 120, 0.4]], 0.16, false, 0.3); } // panel buckling, pop after pop
    }
    for (let k = 0; k < 520; k++) { const t = 0.7 + 3.6 * rnd() ** 1.7; strike(ch, rate, t, range(-1, 1), range(0.15, 1.1) * Math.exp(-(t - 0.7) * 0.4), 0.0003, [[range(3200, 8800), 240, 1], [range(5200, 11000), 380, 0.6]], 0.02, false, 0.4); } // tempered glass
    for (const d of ch) { const fold = unit(filt(band(n, rate, 90, 900), rate, 'peak', 240, 2, 7)), w = wander(n, 46, 0, 1, 2.2); unit(d); for (let i = 0; i < n; i++) d[i] = d[i] * 0.8 + fold[i] * w[i] * 0.55 * Math.exp(-i / rate * 0.55) * Math.min(1, i / rate * 30); }
    space(ch, rate, 1.5, 0.5, 2000, false);
    for (const d of ch) { unit(d); drive(d, 0.5); }
    return { rate, ch: normalise(fadeEnd(ch, rate, 0.8), 0.19) };
  },
  wreckCar() { return wreck(3.6, 1); },
  wreckMoto() { return wreck(3.2, 0); },
  crashGlass() { // cracks race through the windscreen, it bursts at 1.0 s, and shards sing past the helmet
    const rate = 32000, sec = 3.6, ch = stereo(rate, sec), n = ch[0].length;
    for (const [t, a] of [[0, 0.7], [0.34, 0.5], [0.58, 0.6], [0.74, 0.7], [0.85, 0.8], [0.92, 0.9]]) {
      strike(ch, rate, t, range(-0.4, 0.4), a * 7, 0.0005, [[1780, 75, 1], [2910, 95, 0.8], [4630, 160, 0.6], [640, 120, 0.7]], 0.1, false, 1.4);
      for (let k = 0; k < 14; k++) strike(ch, rate, t + 0.015 + rnd() ** 2 * 0.24, range(-0.6, 0.6), a * range(0.5, 2.4), 0.0003, [[range(2400, 6800), 500, 1]], 0.014, false, 1);
    }
    for (const d of ch) {
      const burst = unit(filt(band(n, rate, 1700, 11000), rate, 'peak', 4600, 0.9, 4)), s = Math.floor(rate);
      for (let i = s; i < n; i++) { const x = (i - s) / rate; d[i] += burst[i] * 1.15 * Math.min(1, x * 500) * (Math.exp(-x * 13) + 0.13 * Math.exp(-x * 2.2)); }
    }
    for (let k = 0; k < 230; k++) { // shards: free bars of acrylic and glass, tumbling, so they flicker
      const t = 1 + 2.35 * Math.pow(rnd(), 1.7), f = 1100 + 5200 * rnd() ** 1.3, q = range(9, 34), a = range(0.03, 0.2) * (1.2 - (t - 1) / 3), spin = range(9, 28), dur = Math.min(0.34, sec - t);
      stamp(ch, rate, t, dur, range(-1, 1), (x, u) => a * (1 - u) * Math.exp(-x * q) * (Math.sin(TAU * f * x) + 0.5 * Math.exp(-x * q) * Math.sin(TAU * f * 2.757 * x) + 0.3 * Math.exp(-x * q * 2) * Math.sin(TAU * f * 5.404 * x)) * (0.65 + 0.35 * Math.sin(TAU * spin * x)), false);
    }
    space(ch, rate, 1.3, 0.5, 5200, false);
    for (const d of ch) for (let i = 0; i < n; i++) d[i] = Math.tanh(d[i] * 0.9);
    return { rate, ch: normalise(fadeEnd(ch, rate, 0.4), 0.15) };
  },
  crashRise() { // debris coming at the face: grows for 1.6 s and stops dead at the visor
    const rate = 24000, sec = 1.6, n = Math.floor(rate * sec), ch = stereo(rate, sec);
    ch.forEach((d, c) => {
      const air = unit(band(n, rate, 160, 800)), edge = unit(band(n, rate, 1100, 8000)); let ph = 0;
      for (let i = 0; i < n; i++) {
        const u = i / n, t = i / rate, g = u * u * u; ph += (32 + 40 * u) / rate;
        d[i] = g * (air[i] * 0.9 + edge[i] * 0.7 * u * (0.7 + 0.3 * Math.sin(TAU * (7 * t + 6 * t * t) + c * 2)) + 0.8 * Math.tanh(2 * Math.sin(TAU * ph))) * Math.min(1, (n - i) / 120);
      }
    });
    for (let k = 0; k < 60; k++) { const u = Math.sqrt(rnd()), dur = Math.min(0.2, sec * (1 - u)), f = range(1600, 5200), a = 0.2 * u * u; if (dur > 0.01) stamp(ch, rate, u * sec, dur, range(-1, 1), (x, v) => a * hann(v) * Math.sin(TAU * f * x), false); }
    return { rate, ch: normalise(ch, 0.24) };
  },
  visor() { // hard plastic cracking a hand's width from the ears
    const rate = 40000, sec = 0.6, ch = stereo(rate, sec);
    for (const [t, a, pan] of [[0, 1, -0.1], [0.021, 0.6, 0.35], [0.048, 0.75, -0.4], [0.083, 0.4, 0.2], [0.12, 0.3, 0]]) strike(ch, rate, t, pan, a * 8, 0.0007, [[118, 32, 2.6], [410, 70, 1.3], [1240, 95, 1], [2370, 130, 0.9], [4100, 190, 0.7]], 0.25, false, 1.6);
    space(ch, rate, 0.14, 0.4, 4000, false);
    for (const d of ch) { unit(d); drive(d, 0.5); }
    return { rate, ch: normalise(fadeEnd(ch, rate, 0.3), 0.3) };
  },
};

// A pursuer hitting the traffic, in real time: the blow, sheet metal, glass, then the slide and what falls off it.
function wreck(sec, car) {
  const rate = 32000, n = Math.floor(rate * sec), ch = stereo(rate, sec), f0 = car ? 66 : 112;
  for (const [t, a] of car ? [[0, 1], [0.07, 0.7], [0.19, 0.5], [0.62, 0.55], [1.15, 0.3]] : [[0, 1], [0.05, 0.6], [0.34, 0.5], [0.7, 0.42], [1.02, 0.3], [1.3, 0.2]]) {
    const pan = range(-0.3, 0.3);
    strike(ch, rate, t, pan, a * 12, 0.005, sheet(f0 * range(0.85, 1.3), 14, car ? 16 : 13), 0.55, false, 0.9);
    strike(ch, rate, t, pan, a * 7, 0.003, sheet(f0 * range(3.6, 5.5), 10, 15), 0.4, false, 0.5);
  }
  for (let k = 0; k < (car ? 420 : 260); k++) { const t = 0.02 + (sec - 0.5) * rnd() ** 2.6; strike(ch, rate, t, range(-0.9, 0.9), range(0.2, 2.2) * Math.exp(-t * 0.9), 0.0004, [[range(2300, 8200), 260, 1], [range(900, 2600), 200, 0.6]], 0.03, false, 0.5); }
  for (const d of ch) {
    const blast = unit(band(n, rate, 130, 2400)), slide = unit(filt(filt(band(n, rate, 380, 6500), rate, 'peak', car ? 900 : 1700, 3.5, 9), rate, 'peak', car ? 2300 : 3600, 6, 8)), w = wander(n, sec * 16, 0.15, 1.2);
    unit(d);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate; ph += (car ? 48 : 62) * (1 + 1.1 * Math.exp(-t * 30)) / rate;
      const go = clamp((t - 0.12) * 6, 0, 1) * Math.exp(-Math.max(0, t - 0.5) * (car ? 1.1 : 1.35));
      d[i] = Math.tanh(d[i] * 1.1 + blast[i] * 2.4 * Math.exp(-t * 12) + 1.5 * Math.sin(TAU * ph) * Math.exp(-t * 11) + slide[i] * w[i] * 0.85 * go);
    }
  }
  space(ch, rate, 0.9, 0.4, 2600, false);
  return { rate, ch: normalise(fadeEnd(ch, rate, 0.9), 0.27) };
}
