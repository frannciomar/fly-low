// Waking the machine: key, relays, the valve in the exhaust testing itself, the fuel pump building pressure, the starter
// throwing its pinion. The cranking and the engine itself are live (engine-dsp.js); audio.js puts them in order.
import { TAU, rnd, wn, range, normalise, stereo, filt, band, unit, wander, stamp, strike, space, hann, fadeEnd } from './synth.js';

const RATE = 32000, S = Math.sin;
const tone = (ch, t0, dur, pan, f, amp, shape = S) => { let p = 0; stamp(ch, RATE, t0, dur, pan, (t, u) => { p += f(u, t) / RATE; return amp(u, t) * shape(TAU * p); }, false); };
const edge = (x) => Math.tanh(2.6 * S(x));
const relay = (ch, t, pan, a, f = 1) => { // armature, then its rebound
  strike(ch, RATE, t, pan, a, 0.0005, [[1350 * f, 240, 1], [2780 * f, 420, 0.8], [410 * f, 150, 0.9]], 0.05, false);
  strike(ch, RATE, t + 0.009, pan, a * 0.4, 0.0004, [[1700 * f, 320, 1], [3600 * f, 600, 0.6]], 0.03, false);
};
// small geared servo: whirr of the motor, teeth, and the stop at the end of its travel
function servo(ch, t0, dur, f0, f1, a, pan) {
  const f = (u) => f0 + (f1 - f0) * u, run = (u) => Math.min(1, u * 14) * Math.min(1, (1 - u) * 18);
  tone(ch, t0, dur, pan, f, (u) => 0.16 * a * run(u), edge); tone(ch, t0, dur, pan, (u) => f(u) * 4.1, (u) => 0.07 * a * run(u));
  const n = Math.floor(dur * RATE), x = unit(band(n, RATE, 1500, 5200)), s = Math.floor(t0 * RATE); let p = 0;
  for (let i = 0; i < n; i++) { const u = i / n; p += f(u) / RATE; const g = a * 0.09 * run(u) * (0.5 + 0.5 * S(TAU * p)); ch[0][s + i] += x[i] * g; ch[1][s + i] += x[i] * g * 0.8; }
  strike(ch, RATE, t0 + dur, pan, a * 0.9, 0.0012, [[520, 160, 1], [1240, 260, 0.6]], 0.06, false);
}

export const ENGINE_SOUNDS = {
  keyOn() { // barrel, main relay, panel waking up, exhaust valve sweeping open and shut
    const ch = stereo(RATE, 1.25);
    strike(ch, RATE, 0, -0.1, 0.8, 0.0006, [[3100, 420, 1], [5200, 700, 0.6], [900, 260, 0.6]], 0.04, false);
    strike(ch, RATE, 0.052, -0.05, 1.5, 0.0012, [[640, 90, 1.3], [1480, 170, 1], [2900, 300, 0.8], [4700, 520, 0.4]], 0.08, false);
    relay(ch, 0.1, 0.35, 1.6); relay(ch, 0.155, -0.35, 1, 1.25);
    tone(ch, 0.19, 0.055, 0, () => 2050, (u) => 0.1 * hann(u) ** 0.4); tone(ch, 0.27, 0.075, 0, () => 2740, (u) => 0.1 * hann(u) ** 0.4);
    servo(ch, 0.24, 0.3, 250, 410, 1, 0.45); servo(ch, 0.6, 0.34, 430, 230, 0.9, 0.45);
    space(ch, RATE, 0.12, 0.18, 4200, false);
    return { rate: RATE, ch: normalise(fadeEnd(ch, RATE, 0.1), 0.12) };
  },
  pump() { // in-tank pump: spins up free, bogs as the rail fills, then the controller lets go
    const sec = 2.3, ch = stereo(RATE, sec), n = ch[0].length, stop = 1.95;
    const spin = (t) => (t < stop ? (1 - Math.exp(-t * 26)) * (1.17 - 0.24 * Math.min(1, t / 0.75) ** 0.7) : 0.93 * Math.exp(-(t - stop) * 11));
    const fuel = unit(filt(band(n, RATE, 380, 2600), RATE, 'peak', 1150, 2.5, 7)), w = wander(n, 60, 0.97, 1.03); let p = 0;
    for (let i = 0; i < n; i++) {
      const t = i / RATE, v = spin(t) * w[i], load = Math.min(1, t / 0.75), g = Math.min(1, v * v * 1.3); p += 196 * v / RATE;
      const x = (edge(TAU * p) * (0.15 + 0.14 * load) + S(TAU * p * 2.01) * 0.2 + S(TAU * p * 7) * 0.13 * (1 - 0.35 * load) + S(TAU * p * 14.02) * 0.045 + fuel[i] * (0.05 + 0.1 * load) * (0.7 + 0.3 * S(TAU * p))) * g;
      ch[0][i] += x; ch[1][i] += x * 0.9;
    }
    relay(ch, 0, 0.3, 0.9); relay(ch, stop, 0.3, 0.9, 0.9); strike(ch, RATE, stop + 0.07, 0, 0.7, 0.002, [[330, 90, 1], [760, 150, 0.7]], 0.09, false);
    for (const d of ch) filt(d, RATE, 'peak', 430, 1.2, 5, false); // heard through the tank
    return { rate: RATE, ch: normalise(fadeEnd(ch, RATE, 0.15), 0.13) };
  },
  solenoid() { // plunger, pinion into the ring gear, slack of the whole drive taken up
    const ch = stereo(RATE, 0.32);
    relay(ch, 0, 0.3, 1);
    strike(ch, RATE, 0.018, 0.1, 2.6, 0.0016, [[142, 42, 2.2], [385, 80, 1.5], [1120, 160, 1], [2450, 280, 0.6]], 0.2, false);
    for (let k = 0; k < 5; k++) strike(ch, RATE, 0.03 + k * 0.011, 0.1, 1.1 - k * 0.15, 0.0006, [[1900 + 220 * k, 300, 1], [3300, 500, 0.6]], 0.03, false);
    return { rate: RATE, ch: normalise(fadeEnd(ch, RATE, 0.06), 0.18) };
  },
  voltsOn() { // electric: pre-charge contactor, the bus filling, the two main contactors, coolant pump
    const sec = 1.9, ch = stereo(RATE, sec), n = ch[0].length, heavy = (t, pan, a) => strike(ch, RATE, t, pan, a, 0.002, [[88, 26, 2.6], [236, 52, 1.7], [690, 120, 1], [1900, 260, 0.6]], 0.3, false);
    relay(ch, 0, -0.2, 1.3); heavy(0.06, -0.3, 2.2);
    tone(ch, 0.07, 0.62, 0, (u) => 140 + 1500 * u ** 1.7, (u) => 0.2 * Math.min(1, u * 8) * (1 - u) ** 0.5, edge); tone(ch, 0.07, 0.62, 0.3, (u) => 420 + 4500 * u ** 1.7, (u) => 0.1 * u * (1 - u) ** 0.4);
    heavy(0.5, 0.35, 3.2); heavy(0.57, -0.35, 2.6);
    for (let k = 0; k < 26; k++) { const t = 0.5 + 0.35 * rnd() ** 2; stamp(ch, RATE, t, 0.012, range(-0.8, 0.8), (x) => 0.55 * wn() * Math.exp(-x * 420), false); }
    tone(ch, 0.55, 1.3, 0, (u, t) => 62 + 2 * S(t * 30), (u) => 0.42 * (1 - u) ** 1.2, edge); // the bus hums at full voltage
    const cool = unit(band(n, RATE, 500, 2400)); for (let i = Math.floor(0.6 * RATE); i < n; i++) { const t = i / RATE - 0.6, g = 0.05 * Math.min(1, t * 5) * Math.exp(-t * 1.8); ch[0][i] += cool[i] * g; ch[1][i] += cool[i] * g; }
    space(ch, RATE, 0.25, 0.25, 3000, false);
    return { rate: RATE, ch: normalise(fadeEnd(ch, RATE, 0.3), 0.14) };
  },
};
