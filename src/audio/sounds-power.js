// Arcade mode: the bionic mascots (each one sounds like its own species, with a thin touch of metal; the shark swims in the air), their weapons,
// and the power waking up and going to sleep. audio.js plays them on mascotCall, strike, destroyed, powerOn/Off, unlock.
import { TAU, rnd, wn, range, clamp, normalise, stereo, filt, band, mix, drive, unit, wander, stamp, strike, space, hann, fadeEnd } from './synth.js';

const S = Math.sin, RATE = 32000;
const sheet = (f, count, q) => Array.from({ length: count }, (_, m) => { const r = Math.pow(m + 1, 1.32) * range(0.94, 1.08); return [f * r, q * (1 + r * 0.33), 1 / Math.pow(m + 1, 0.55)]; });
const ease = (x, a, b) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const envelope = (t, dur, up, down) => Math.min(1, t / up) * Math.min(1, Math.max(0, dur - t) / down);

// A syrinx: pressure pulses at f0 (sharpness = how many harmonics), roughened by `chaos` (jitter of every single pulse),
// chopped by a rattle [Hz, depth], breath noise, then the throat: [Hz, Q, gain]...
function call(d, rate, t0, dur, o) {
  const n = Math.floor(dur * rate), x = new Float32Array(n), s = Math.floor(t0 * rate);
  let ph = 0, amp = 1, jit = 1, sub = 0, rt = rnd();
  for (let i = 0; i < n; i++) {
    const t = i / rate, u = i / n, f = o.f(u, t) * jit;
    ph += f / rate;
    if (ph >= 1) { ph -= 1; sub ^= 1; const c = o.chaos || 0; jit = 1 + wn() * 0.16 * c; amp = (1 - 0.75 * c * rnd()) * (sub ? 1 : 1 - (o.half || 0)); }
    const k = o.sharp || 3, p = Math.exp(k * (Math.cos(TAU * ph) - 1)) - 0.36 / Math.sqrt(k); // narrow pulse, rich in harmonics
    let g = envelope(t, dur, o.up || 0.012, o.down || 0.05) * (o.env ? o.env(u) : 1);
    if (o.rattle) { rt += o.rattle[0] * (1 + 0.08 * wn()) / rate; const r = 0.5 + 0.5 * Math.cos(TAU * rt); g *= 1 - o.rattle[1] + o.rattle[1] * r * r; }
    x[i] = (p * amp + wn() * (o.breath || 0.05)) * g;
  }
  const y = new Float32Array(n);
  for (const [f, q, g] of o.throat) mix(y, filt(x.slice(), rate, 'bp', f, q, 0, false), g);
  mix(y, x, o.dry ?? 0.12); unit(y);
  const a = (o.amp || 1) * 0.3;
  for (let i = 0; i < n && s + i < d.length; i++) d[s + i] += y[i] * a;
}
// The machine behind the voice: a faint ring of thin plates driven by the song itself, never louder than the bird.
function bird(sec, sing, plates = [2350, 3910, 5270]) {
  const n = Math.floor(RATE * sec), v = new Float32Array(n);
  sing(v, RATE);
  const metal = new Float32Array(n);
  for (const f of plates) mix(metal, filt(v.slice(), RATE, 'bp', f, 38, 0, false), 1);
  const e = Math.max(1e-6, Math.sqrt(v.reduce((s, x) => s + x * x, 0) / n)), m = Math.max(1e-6, Math.sqrt(metal.reduce((s, x) => s + x * x, 0) / n));
  const ch = [new Float32Array(n), new Float32Array(n)], lag = Math.floor(RATE * 0.0007);
  for (let i = 0; i < n; i++) { const q = metal[i] * 0.2 * e / m; ch[0][i] = v[i] + q; ch[1][i] = v[i] + (i > lag ? metal[i - lag] * 0.2 * e / m : 0); }
  for (const d of ch) { unit(d); drive(d, 0.6); } // carries over the wind
  space(ch, RATE, 0.7, 0.32, 5200, false);
  return { rate: RATE, ch: normalise(fadeEnd(ch, RATE, 0.12), 0.24, 0.95) };
}

const BIRDS = {
  // red-crowned crane: a far-carrying rattled bugle, answered a third higher
  grou: (v) => bird(1.9, (d, r) => {
    const throat = [[950, 3, 1], [1750, 3.5, 0.9], [2800, 3, 0.45], [520, 2, 0.35]], base = v ? 830 : 770;
    const bugle = (t, dur, k, a) => call(d, r, t, dur, { f: (u) => base * k * (0.86 + 0.2 * ease(u, 0, 0.16) - 0.1 * ease(u, 0.72, 1)), sharp: 5, rattle: [27, 0.82], chaos: 0.12, breath: 0.05, throat, up: 0.015, down: 0.06, amp: a });
    if (v) { bugle(0, 0.34, 1, 0.9); bugle(0.42, 0.3, 1.24, 0.9); bugle(0.8, 0.66, 1.05, 1); } else { bugle(0, 0.78, 1, 1); bugle(0.92, 0.26, 1.26, 0.8); bugle(1.24, 0.3, 1.22, 0.75); }
  }),
  // macaw: a torn, raucous RRAAAK; the voice breaks in every pulse
  arara: (v) => bird(1.8, (d, r) => {
    const throat = [[1350, 2.4, 1], [2300, 2.6, 0.95], [3500, 2.5, 0.6], [760, 2, 0.4]];
    const squawk = (t, dur, f0, a) => call(d, r, t, dur, { f: (u) => f0 * (0.75 + 0.42 * ease(u, 0, 0.2) - 0.36 * ease(u, 0.45, 1)), sharp: 7, chaos: 1, half: 0.45, rattle: [74, 0.5], breath: 0.42, throat, up: 0.02, down: 0.09, amp: a });
    if (v) { squawk(0, 0.62, 640, 1); squawk(0.78, 0.74, 560, 1); } else { squawk(0, 0.34, 610, 0.85); squawk(0.42, 0.32, 650, 0.9); squawk(0.82, 0.78, 580, 1); }
  }, [2850, 4400, 6100]),
  // peregrine: the fast, harsh kek-kek-kek at the nest
  falcao: (v) => bird(1.75, (d, r) => {
    const count = v ? 6 : 8, throat = [[2350, 2.6, 1], [3700, 2.4, 0.85], [1450, 2.4, 0.5]];
    for (let k = 0, t = 0; k < count; k++) { const u = k / (count - 1), dur = range(0.095, 0.115), f0 = (v ? 1240 : 1160) * (0.93 + 0.13 * S(Math.PI * u)); call(d, r, t, dur, { f: (q) => f0 * (0.78 + 0.36 * S(Math.PI * Math.min(1, q * 1.15)) ** 0.7), sharp: 4.5, chaos: 0.4, half: 0.15, breath: 0.24, throat, up: 0.008, down: 0.035, amp: 0.65 + 0.35 * S(Math.PI * (0.2 + 0.7 * u)) }); t += range(0.172, 0.19) * (v ? 1.12 : 1); }
  }, [3100, 4700, 6400]),
  // the eagle of the open sky: one long hoarse scream, falling
  aguia: (v) => bird(2.3, (d, r) => {
    const throat = [[2600, 2, 1], [3500, 2.2, 0.8], [1700, 2, 0.5]], top = v ? 2950 : 3120, dur = v ? 1.75 : 1.5;
    if (!v) for (const [t, f] of [[0, 2500], [0.15, 2750], [0.29, 2900]]) call(d, r, t, 0.1, { f: (u) => f * (1.1 - 0.25 * u), sharp: 1.6, chaos: 0.12, breath: 0.12, throat, up: 0.01, down: 0.04, amp: 0.6 }); // the short whistles before it
    call(d, r, v ? 0 : 0.46, dur, { f: (u, t) => top * (0.72 + 0.28 * ease(u, 0, 0.09) - 0.16 * ease(u, 0.1, 0.62) - 0.24 * ease(u, 0.6, 1)) * (1 + 0.012 * S(TAU * 31 * t)), sharp: 1.9, chaos: 0.5, half: 0.22, breath: 0.42, throat, env: (u) => 1 - 0.55 * ease(u, 0.55, 1), up: 0.03, down: 0.2, amp: 1 });
  }, [4100, 5600, 7300]),
  // shark: a roar from under the water, swallowed and bubbling, with a sonar ping going out and coming back
  tubarao: (v) => {
    const sec = 2.6, n = Math.floor(RATE * sec), d = new Float32Array(n), ch = stereo(RATE, sec), dur = v ? 1.25 : 1.5;
    const roar = (t, len, f, a) => call(d, RATE, t, len, { f: (u) => f * (0.8 + 0.5 * ease(u, 0, 0.22) - 0.55 * ease(u, 0.4, 1)), sharp: 11, chaos: 0.75, half: 0.55, rattle: [23, 0.45], breath: 0.3, throat: [[190, 1.8, 1], [430, 2.2, 0.9], [820, 2.4, 1], [1350, 2.6, 0.4]], env: (u) => 1 - 0.5 * ease(u, 0.6, 1), up: 0.07, down: 0.35, amp: a });
    if (v) { roar(0, 0.36, 88, 0.75); roar(0.42, dur, 74, 1); } else roar(0, dur, 82, 1);
    const wet = wander(n, sec * 17, 0.35, 1, 1.3); // the water closes over the mouth and lets go
    for (let i = 0; i < n; i++) d[i] *= wet[i];
    unit(d); drive(d, 0.8); filt(d, RATE, 'lp', 1700, 0.8, 0, false);
    for (const x of ch) mix(x, d);
    for (let k = 0; k < 46; k++) { const f = range(260, 900), t = 0.1 + 1.6 * rnd(); stamp(ch, RATE, t, range(0.03, 0.08), range(-0.8, 0.8), (x, u) => 0.42 * hann(Math.sqrt(u)) * S(TAU * f * x * (1 + 5 * x)), false); } // bubbles
    const plate = new Float32Array(n); for (const f of [1700, 2650]) mix(plate, filt(d.slice(), RATE, 'bp', f, 30, 0, false), 1); unit(plate);
    ch.forEach((x, c) => mix(x, plate, c ? 0.09 : 0.12));
    const ping = (t, a, pan) => tone(ch, t, 0.7, pan, () => 1460, (u, x) => a * Math.min(1, x * 300) * Math.exp(-x * 7));
    const at = v ? 1.2 : 0.95; ping(at, 1.7, 0); ping(at + 0.42, 0.75, 0.7); ping(at + 0.74, 0.35, -0.7);
    space(ch, RATE, 0.9, 0.45, 1600, false);
    return { rate: RATE, ch: normalise(fadeEnd(ch, RATE, 0.3), 0.24, 0.95) };
  },
  // snowy owl: low gruff hoots, two or three in a row
  coruja: (v) => bird(1.95, (d, r) => {
    const throat = [[285, 2.4, 1], [570, 2.6, 0.55], [900, 2.4, 0.3]];
    for (const [t, dur, a] of v ? [[0, 0.32, 0.9], [0.52, 0.5, 1]] : [[0, 0.3, 0.85], [0.5, 0.3, 0.95], [1, 0.52, 1]]) call(d, r, t, dur, { f: (u) => (v ? 268 : 285) * (0.88 + 0.14 * ease(u, 0, 0.3) - 0.1 * ease(u, 0.6, 1)), sharp: 2.4, chaos: 0.2, half: 0.12, breath: 0.13, throat, env: (u) => S(Math.PI * clamp(u * 0.9 + 0.08, 0, 1)) ** 0.6, up: 0.05, down: 0.12, amp: a });
  }, [1450, 2300, 3600]),
};

// ---- parts ----
const tone = (ch, t0, dur, pan, f, amp, shape = S) => { let p = 0; stamp(ch, RATE, t0, dur, pan, (t, u) => { p += f(u, t) / RATE; return amp(u, t) * shape(TAU * p); }, false); };
const square = (x) => Math.tanh(3 * S(x));
function wash(ch, t0, dur, lo, hi, env, g = 1, peak = 0) { // shaped noise, independent in each ear
  const n = Math.floor(dur * RATE), s = Math.floor(t0 * RATE);
  for (const d of ch) { const x = band(n, RATE, lo, hi); if (peak) filt(x, RATE, 'peak', peak, 2.5, 9); unit(x); for (let i = 0; i < n && s + i < d.length; i++) d[s + i] += x[i] * g * env(i / n, i / RATE); }
}
function swish(ch, t0, dur, f0, f1, g, pan0, pan1) { // moving band of air: something fast and thin going by
  const n = Math.floor(dur * RATE), s = Math.floor(t0 * RATE), x = new Float32Array(n); let a = 0, b = 0;
  for (let i = 0; i < n; i++) { const u = i / n, w = 2 * S(Math.PI * Math.min(0.24, f0 * Math.pow(f1 / f0, u) / RATE)); a += w * b; const h = wn() - a - 0.35 * b; b += w * h; x[i] = b * hann(Math.pow(u, 0.7)); }
  unit(x);
  for (let i = 0; i < n && s + i < ch[0].length; i++) { const p = (lerp(pan0, pan1, i / n) + 1) * Math.PI / 4; ch[0][s + i] += x[i] * g * Math.cos(p); ch[1][s + i] += x[i] * g * S(p); }
}
const lerp = (a, b, t) => a + (b - a) * t;
function boom(ch, t0, f, g, k, dur = 1.4) { for (const d of ch) { let p = 0; const s = Math.floor(t0 * RATE), n = Math.min(Math.floor(dur * RATE), d.length - s); for (let i = 0; i < n; i++) { const t = i / RATE; p += f * (1 + 1.5 * Math.exp(-t * 22)) / RATE; d[s + i] += g * Math.tanh(1.8 * S(TAU * p)) * Math.exp(-t * k) * Math.min(1, t * 500) * (1 - i / n); } } }
const clang = (ch, t, pan, a, f, q = 14, m = 12, dur = 0.7) => strike(ch, RATE, t, pan, a, 0.003, sheet(f, m, q), dur, false, 0.6);
function bits(ch, t0, sec, count, lo, hi, a, q = 260) { for (let k = 0; k < count; k++) { const t = t0 + sec * rnd() ** 2; strike(ch, RATE, t, range(-0.95, 0.95), a * range(0.2, 1.2) * (1 - 0.6 * (t - t0) / sec), 0.0004, [[range(lo, hi), q, 1], [range(lo, hi) * 1.7, q * 1.4, 0.6]], 0.05, false, 0.4); } }
function zap(ch, t0, dur, g) { // an arc: 100 Hz of torn sparks, white and close
  const n = Math.floor(dur * RATE), s = Math.floor(t0 * RATE);
  ch.forEach((d) => { let e = 0, p = rnd(); const x = new Float32Array(n); for (let i = 0; i < n; i++) { p += 118 * (1 + 0.5 * wn()) / RATE; if (p >= 1) { p -= 1; e = range(0.4, 1); } if (rnd() < 0.004) e = Math.max(e, rnd()); e *= 0.9965; x[i] = wn() * e * envelope(i / RATE, dur, 0.002, 0.06); } filt(x, RATE, 'hp', 700, 0.7, 0, false); filt(x, RATE, 'peak', 3400, 1.2, 7, false); unit(x); for (let i = 0; i < n && s + i < d.length; i++) d[s + i] += x[i] * g; });
  tone(ch, t0, dur, 0, (u) => 118 + 30 * S(u * 40), (u) => 0.5 * g * (1 - u), square);
}
function thunder(ch, t0, g, long) { // the crack overhead, then the sky falling down the stairs
  const n = ch[0].length, s = Math.floor(t0 * RATE), hits = [[0, 1], [0.07, 0.8], [0.19, 0.95], [0.42, 0.7], [0.8, 0.75], [1.25, 0.5], [1.9, 0.5], [2.6, 0.3]].filter((h) => h[0] < long);
  for (const d of ch) {
    const m = n - s, low = unit(band(m, RATE, 26, 150)), mid = unit(band(m, RATE, 130, 900)), top = unit(band(m, RATE, 900, 9000)), env = new Float32Array(m), tear = wander(m, m / RATE * 90, 0, 1, 2);
    for (const [t, a] of hits) { const at = Math.floor((t + (t ? range(-0.03, 0.03) : 0)) * RATE); for (let i = at; i < m; i++) { const x = (i - at) / RATE; env[i] += a * Math.min(1, x * (t ? 45 : 900)) * Math.exp(-x * (t ? 3 : 4)); } }
    for (let i = 0; i < m; i++) { const t = i / RATE; d[s + i] += g * (low[i] * 1.5 * env[i] + mid[i] * env[i] * (0.35 + 0.9 * tear[i]) * Math.exp(-t * 0.5) + top[i] * (1.9 * Math.exp(-t * 16) + 0.9 * tear[i] * Math.exp(-t * 5)) * Math.min(1, t * 1500)); }
  }
  boom(ch, t0, 41, 1.3 * g, 2.2, 1.6);
}
function sizzle(ch, t0, dur, g) { // metal still white from the cut: a spitting hiss, drops of steel popping as they cool
  const n = Math.floor(dur * RATE), s = Math.floor(t0 * RATE);
  for (const d of ch) { const x = unit(filt(band(n, RATE, 2600, 12000), RATE, 'peak', 5200, 1.2, 6)), w = wander(n, dur * 70, 0.1, 1.3, 2); for (let i = 0; i < n && s + i < d.length; i++) { const u = i / n; d[s + i] += x[i] * w[i] * g * Math.min(1, u * 20) * (1 - u) ** 1.7; } }
  for (let k = 0; k < dur * 70; k++) { const u = rnd() ** 1.5, a = range(1, 5) * g * (1 - u); strike(ch, RATE, t0 + dur * u, range(-0.95, 0.95), a, 0.0005, [[range(1800, 5200), 420, 1], [range(500, 1100), 300, 0.7]], 0.02, false, 0.8); }
}
function done(ch, rms, wet = 0.4, dark = 3200, push = 0.8, tail = 0.4) { space(ch, RATE, 0.9, wet, dark, false); for (const d of ch) { for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * push); } return { rate: RATE, ch: normalise(fadeEnd(ch, RATE, tail), rms) }; }

const WEAPONS = {
  goCorte() { // a blade leaves its sheath and flies
    const ch = stereo(RATE, 0.95);
    strike(ch, RATE, 0, 0, 5, 0.004, [[2870, 7, 1], [4310, 9, 0.8], [6980, 13, 0.7], [9400, 20, 0.4]], 0.9, false, 0.3);
    swish(ch, 0, 0.2, 1600, 7200, 0.7, -0.4, 0.3); swish(ch, 0.09, 0.5, 6800, 900, 0.9, 0.3, 0);
    return done(ch, 0.17, 0.25, 6000, 0.9, 0.2);
  },
  hitCorte() { // steel through steel: the zing, the long tear, and two halves falling apart
    const ch = stereo(RATE, 2.3);
    strike(ch, RATE, 0, 0, 13, 0.001, [[3320, 9, 1], [5170, 12, 0.9], [7840, 17, 0.7], [1910, 14, 0.5]], 1.2, false, 1.2);
    swish(ch, 0, 0.16, 8800, 1500, 1.5, -0.7, 0.7);
    wash(ch, 0.02, 0.34, 1100, 8200, (u) => Math.min(1, u * 14) * (1 - u) ** 1.2, 0.8, 2900);
    for (let k = 0; k < 90; k++) strike(ch, RATE, 0.02 + 0.32 * rnd(), range(-0.6, 0.6), range(1, 3), 0.0006, [[range(1400, 5200), 160, 1]], 0.04, false, 0.5);
    boom(ch, 0.01, 52, 1.5, 5, 1);
    tone(ch, 0, 0.3, 0, (u) => 190 - 110 * u, (u) => 0.55 * (1 - u) ** 1.5, square); sizzle(ch, 0.06, 1.9, 0.5); // the blade is plasma: it hums as it goes through
    for (const [t, pan, a] of [[0.36, -0.7, 11], [0.5, 0.75, 11], [0.86, -0.8, 5], [1.05, 0.85, 5]]) { clang(ch, t, pan, a, range(85, 130), 13); clang(ch, t, pan, a * 0.6, range(380, 620), 15, 9, 0.4); }
    wash(ch, 0.5, 1.6, 700, 6000, (u) => hann(u * 0.6 + 0.3) * (1 - u), 0.22, 2300); bits(ch, 0.3, 1.6, 90, 2500, 8000, 1.3);
    return done(ch, 0.24);
  },
  goGrito() { // the macaw's cry pushed past the speed of sound
    const ch = stereo(RATE, 1.05), d = new Float32Array(ch[0].length);
    call(d, RATE, 0, 0.55, { f: (u) => 620 + 1500 * u * u, sharp: 6, chaos: 0.7, half: 0.35, rattle: [80, 0.4], breath: 0.4, throat: [[1600, 1.6, 1], [2900, 1.8, 1], [4600, 2, 0.7]], up: 0.03, down: 0.02, amp: 2.4 });
    for (const x of ch) mix(x, d);
    boom(ch, 0.5, 70, 1.5, 7, 0.5); wash(ch, 0.5, 0.5, 200, 7000, (u) => Math.exp(-u * 7), 1.3);
    swish(ch, 0.5, 0.5, 5200, 500, 0.8, 0, 0);
    return done(ch, 0.21, 0.35, 5000, 0.9, 0.2);
  },
  hitGrito() { // N-wave: two cracks a breath apart, then every pane and panel lets go
    const ch = stereo(RATE, 2.4);
    for (const [t, g] of [[0, 1], [0.055, 0.85]]) { boom(ch, t, 44, 2 * g, 4.2, 1.2); wash(ch, t, 0.12, 300, 11000, (u) => (1 - u) ** 5, 2.4 * g); }
    bits(ch, 0.03, 1.8, 330, 2600, 9500, 2.4, 170);
    for (let k = 0; k < 40; k++) { const f = range(1500, 5200), q = range(10, 28); stamp(ch, RATE, 0.06 + 1.3 * rnd() ** 1.8, 0.3, range(-1, 1), (t, u) => 0.11 * (1 - u) * Math.exp(-t * q) * S(TAU * f * t), false); }
    for (const [t, p, a] of [[0.02, 0, 12], [0.3, -0.6, 6], [0.62, 0.6, 7], [1.05, -0.3, 4]]) clang(ch, t, p, a, range(80, 160), 12);
    wash(ch, 0.02, 1.4, 90, 1100, (u) => Math.exp(-u * 4), 0.8);
    return done(ch, 0.25);
  },
  goRaio() { // the bus discharges: a shock, and its own clap of thunder
    const ch = stereo(RATE, 2.2);
    tone(ch, 0, 0.13, 0, (u) => 300 + 3400 * u * u, (u) => 0.5 * u, square); zap(ch, 0.02, 0.36, 1.15); thunder(ch, 0.24, 0.75, 0.7);
    return done(ch, 0.22, 0.4, 3000, 0.8, 0.7);
  },
  hitRaio() { // electrocution, then thunder at arm's length
    const ch = stereo(RATE, 4);
    wash(ch, 0, 0.05, 900, 13000, (u) => (1 - u) ** 2, 2); zap(ch, 0, 0.42, 1.5); thunder(ch, 0.17, 1.15, 3);
    for (let k = 0; k < 7; k++) zap(ch, 0.6 + 1.5 * rnd(), range(0.03, 0.12), range(0.2, 0.5));
    clang(ch, 0.2, 0, 8, 96, 11); bits(ch, 0.25, 1.6, 90, 2200, 7000, 1); sizzle(ch, 0.5, 1.6, 0.3);
    return done(ch, 0.25, 0.5, 2600, 0.6, 1.4);
  },
  goGarra() { // coils energise, the claw flies out on its cable
    const ch = stereo(RATE, 1);
    tone(ch, 0, 0.75, 0, (u) => 58 + 150 * u, (u) => 0.75 * hann(u * 0.75 + 0.12), square); tone(ch, 0, 0.7, 0.1, (u) => 700 + 1900 * u, (u) => 0.13 * hann(u));
    for (let t = 0.1, g = 0.032; t < 0.75; t += g) { strike(ch, RATE, t, range(-0.3, 0.3), 2.4, 0.0006, [[2300, 130, 1], [3700, 190, 0.7]], 0.04, false, 0.5); g *= 0.97; } // ratchet
    clang(ch, 0.02, 0, 6, 210, 22); swish(ch, 0.08, 0.6, 900, 3600, 0.55, 0, 0);
    return done(ch, 0.19, 0.25, 4000, 0.8, 0.2);
  },
  hitGarra() { // the jaws shut, the body groans on the magnet, and it is thrown away
    const ch = stereo(RATE, 2.4);
    clang(ch, 0, 0, 17, 105, 9, 14, 1.1); clang(ch, 0.025, 0.2, 12, 330, 10, 12, 0.9); clang(ch, 0.06, -0.2, 8, 880, 14, 8, 0.6); boom(ch, 0, 43, 1.9, 4.6, 1.1); wash(ch, 0, 0.09, 200, 5000, (u) => (1 - u) ** 3, 1.5);
    tone(ch, 0.02, 0.85, 0, (u) => 100 + 26 * u, (u) => 0.5 * (1 - u), square);
    let x = new Float32Array(Math.floor(0.7 * RATE)), ph = 0, j = 1; for (let i = 0; i < x.length; i++) { if (rnd() < 0.006) j = range(0.7, 1.35); const w = ph; ph += 88 * j * (1 + 0.9 * i / x.length) / RATE; if ((ph | 0) > (w | 0)) x[i] = 1; }
    const y = new Float32Array(x.length); for (const [f, g] of [[610, 1], [1090, 0.9], [1890, 0.7], [3200, 0.4]]) mix(y, filt(x.slice(), RATE, 'bp', f, 8, 0, false), g); unit(y);
    for (const d of ch) for (let i = 0; i < y.length; i++) d[Math.floor(0.1 * RATE) + i] += y[i] * 0.8 * hann(i / y.length);
    swish(ch, 0.62, 0.55, 380, 2400, 1.1, 0, 0.8); for (const [t, a] of [[1.2, 11], [1.46, 6], [1.66, 4]]) clang(ch, t, 0.7, a, range(80, 150), 12); bits(ch, 1.2, 0.9, 80, 2300, 7000, 1.2);
    return done(ch, 0.24);
  },
  goAgua() { // valves slam open, the pump screams for an instant, and the jet leaves like a blade
    const ch = stereo(RATE, 1.15);
    clang(ch, 0, 0, 5, 300, 26, 9, 0.3); tone(ch, 0, 0.16, 0, (u) => 240 + 1900 * u * u, (u) => 0.45 * u, square);
    boom(ch, 0.13, 78, 1.3, 11, 0.4); wash(ch, 0.13, 0.95, 2200, 14000, (u) => Math.min(1, u * 60) * (1 - u) ** 1.6, 1.15, 6200); // needle-thin, 4000 bar
    wash(ch, 0.13, 0.9, 380, 2200, (u) => Math.min(1, u * 40) * (1 - u) ** 2.4, 0.7, 950);
    swish(ch, 0.13, 0.6, 7600, 1500, 0.8, 0.2, 0);
    return done(ch, 0.19, 0.3, 5200, 0.85, 0.25);
  },
  hitAgua() { // the jet meets steel: a hiss that saws, the sheet parts, a wall of water falls on what is left
    const ch = stereo(RATE, 2.8);
    wash(ch, 0, 0.07, 500, 13000, (u) => (1 - u) ** 2, 2.3); boom(ch, 0, 46, 2, 4.6, 1.1); clang(ch, 0, 0, 12, 118, 12);
    wash(ch, 0.01, 0.46, 2400, 13000, (u) => Math.min(1, u * 20) * (1 - 0.5 * u) * Math.min(1, (1 - u) * 6) * (0.75 + 0.25 * S(u * 190)), 1.2, 5200); // cutting
    for (let k = 0; k < 80; k++) strike(ch, RATE, 0.02 + 0.44 * rnd(), range(-0.6, 0.6), range(0.8, 2.6), 0.0006, [[range(1500, 4800), 170, 1]], 0.04, false, 0.5);
    for (const d of ch) { // the splash: a body of water, then heavy drops
      const s = Math.floor(0.42 * RATE), m = d.length - s, lo = unit(band(m, RATE, 140, 1100)), hi = unit(band(m, RATE, 1100, 9000)), w = wander(m, 130, 0.25, 1.3, 1.4);
      for (let i = 0; i < m; i++) { const t = i / RATE; d[s + i] += Math.min(1, t * 35) * (lo[i] * w[i] * 1.5 * Math.exp(-t * 3.4) + hi[i] * w[i] * 0.95 * Math.exp(-t * 2.3)); }
    }
    for (let k = 0; k < 150; k++) { const f = range(420, 2300), t = 0.6 + 1.8 * rnd() ** 1.4; stamp(ch, RATE, t, range(0.012, 0.045), range(-1, 1), (x, u) => 0.35 * (1 - (t - 0.6) / 2.3) * hann(Math.sqrt(u)) * S(TAU * f * x * (1 + 6 * x)), false); }
    for (const [t, p, a] of [[0.46, -0.7, 9], [0.62, 0.7, 9], [1.02, -0.8, 4], [1.2, 0.8, 4]]) { clang(ch, t, p, a, range(85, 140), 13); clang(ch, t, p, a * 0.5, range(400, 640), 16, 9, 0.4); }
    return done(ch, 0.25, 0.4, 4200, 0.85, 0.7);
  },
  goMissil() { // ejection, ignition, gone
    const ch = stereo(RATE, 1.5);
    boom(ch, 0, 72, 1.2, 12, 0.4); clang(ch, 0, 0, 5, 260, 26); wash(ch, 0.05, 0.12, 500, 9000, (u) => (1 - u) ** 2, 1.6);
    for (const d of ch) { const n = Math.floor(1.35 * RATE), s = Math.floor(0.07 * RATE), lo = unit(band(n, RATE, 110, 1300)), hi = unit(band(n, RATE, 1300, 9000)), cr = wander(n, 190, 0.2, 1.4, 1.6); for (let i = 0; i < n && s + i < d.length; i++) { const t = i / RATE; d[s + i] += (lo[i] * cr[i] * Math.exp(-t * 1.9) * 1.3 + hi[i] * (0.4 + 0.6 * cr[i]) * Math.exp(-t * 4.2) * 1.1) * Math.min(1, t * 40); } }
    tone(ch, 0.07, 1.2, 0, (u) => 2100 - 1200 * u, (u) => 0.13 * (1 - u) ** 2);
    return done(ch, 0.21, 0.3, 3200, 0.85, 0.4);
  },
  hitMissil() { // detonation, fireball, and the car coming down in pieces
    const ch = stereo(RATE, 3.4);
    wash(ch, 0, 0.09, 700, 13000, (u) => (1 - u) ** 3, 2.8); boom(ch, 0, 38, 2.2, 2.6, 1.8); boom(ch, 0.02, 83, 1.2, 8, 0.6);
    for (const d of ch) { const n = d.length, lo = unit(band(n, RATE, 30, 260)), md = unit(band(n, RATE, 260, 2200)), fl = wander(n, 90, 0.2, 1.3, 1.5); for (let i = 0; i < n; i++) { const t = i / RATE; d[i] += lo[i] * 1.9 * Math.exp(-t * 2) * (0.5 + 0.6 * fl[i]) + md[i] * (1.8 * Math.exp(-t * 9) + 0.6 * fl[i] * Math.exp(-t * 1.9)); } }
    for (const [t, p, a] of [[0.03, 0, 12], [0.85, -0.7, 9], [1.1, 0.5, 7], [1.5, 0.8, 8], [1.9, -0.4, 5]]) { clang(ch, t, p, a, range(75, 170), 11); clang(ch, t, p, a * 0.5, range(400, 800), 15, 9, 0.4); }
    bits(ch, 0.15, 2.5, 210, 1700, 7600, 1.5);
    return done(ch, 0.28, 0.5, 2200, 0.85, 1.1);
  },
};

const OTHER = {
  powerOn() { // relays, a rising charge and a push of air: something woke up
    const ch = stereo(RATE, 1.5);
    clang(ch, 0, -0.3, 4, 420, 24, 9, 0.3); clang(ch, 0.07, 0.3, 4, 540, 24, 9, 0.3);
    tone(ch, 0.02, 1, -0.15, (u) => 90 + 420 * u * u, (u) => 0.5 * u * (1 - ease(u, 0.88, 1)), square); tone(ch, 0.02, 1, 0.2, (u) => 520 + 2700 * u * u, (u) => 0.2 * u * (1 - ease(u, 0.88, 1)));
    swish(ch, 0.1, 0.95, 400, 6000, 0.75, 0, 0); boom(ch, 0.94, 56, 1.4, 7, 0.55); wash(ch, 0.94, 0.4, 300, 6000, (u) => (1 - u) ** 4, 0.9);
    return done(ch, 0.19, 0.3, 4200, 0.85, 0.25);
  },
  impact() { // under every weapon: the weight of a ton and a half stopped in the air. Sub-bass drop, buckling, what rains down afterwards
    const ch = stereo(RATE, 2.6), n = ch[0].length;
    for (const d of ch) {
      const lo = unit(band(n, RATE, 35, 210)), md = unit(band(n, RATE, 160, 1000)), w = wander(n, 70, 0, 1.3, 1.8); let p = 0;
      for (let i = 0; i < n; i++) { const t = i / RATE; p += (29 + 92 * Math.exp(-t * 7)) / RATE; d[i] += Math.min(1, t * 700) * (1.9 * Math.tanh(2.2 * S(TAU * p)) * Math.exp(-t * 2.1) + lo[i] * 1.1 * Math.exp(-t * 3) * (0.4 + w[i]) + md[i] * (1.5 * Math.exp(-t * 22) + 0.7 * w[i] * Math.exp(-t * 3.2))); }
    }
    for (const [t, p, a] of [[0.01, 0, 9], [0.09, -0.4, 6], [0.2, 0.5, 5], [0.95, -0.8, 5], [1.25, 0.7, 4], [1.6, -0.5, 3]]) clang(ch, t, p, a, range(62, 140), 10, 12, 0.8);
    bits(ch, 0.25, 2, 110, 1500, 6500, 1.1, 200);
    return done(ch, 0.27, 0.55, 1700, 0.8, 0.9);
  },
  splitPass() { // both halves go by, one at each ear, still burning
    const ch = stereo(RATE, 1.5);
    for (const [c, t0] of [[0, 0.1], [1, 0.16]]) {
      const d = ch[c], o = ch[1 - c], n = d.length, air = unit(band(n, RATE, 180, 3200)), low = unit(band(n, RATE, 50, 240)), fire = unit(band(n, RATE, 1200, 8000)), w = wander(n, 75, 0.1, 1.4, 1.7);
      for (let i = 0; i < n; i++) { const t = i / RATE - t0, e = t < 0 ? Math.exp(t * 42) : Math.exp(-t * 7), v = e * (air[i] * 0.9 + low[i] * 1.2 + fire[i] * w[i] * 0.6) * Math.min(1, i / 200); d[i] += v; o[i] += v * 0.22; }
      for (let k = 0; k < 26; k++) strike(ch, RATE, t0 + 0.5 * rnd() ** 1.6, c ? 0.8 : -0.8, range(1, 4), 0.001, [[range(300, 900), 40, 1], [range(1100, 2600), 90, 0.7]], 0.14, false, 0.4);
    }
    return done(ch, 0.2, 0.2, 3800, 0.85, 0.5);
  },
  charge() { // the near miss feeds the guardian: a breath drawn in, a cell filling, a latch. Rises with the level (audio.js)
    const ch = stereo(RATE, 0.85);
    swish(ch, 0, 0.26, 700, 5200, 0.55, -0.6, 0.6);
    for (const [k, a, p] of [[1, 1, 0], [2.01, 0.45, -0.4], [3.02, 0.3, 0.4]]) tone(ch, 0.02, 0.3, p, (u) => k * (230 + 430 * u ** 1.5), (u) => 0.34 * a * Math.min(1, u * 9) * (1 - u) ** 0.35);
    strike(ch, RATE, 0.3, 0, 3.4, 0.0015, [[660, 9, 1.5], [1320, 12, 1], [1985, 16, 0.7], [3320, 24, 0.4], [165, 24, 1.6]], 0.55, false, 0.5);
    boom(ch, 0.3, 84, 0.75, 15, 0.3);
    return done(ch, 0.17, 0.3, 5600, 0.9, 0.25);
  },
  chargeEmpty() { // the cells give out: turbine running down, two dead relays, a low warning in the chest
    const ch = stereo(RATE, 1.35);
    tone(ch, 0, 0.8, 0, (u) => 520 * Math.pow(0.12, u), (u) => 0.5 * (1 - u) ** 0.9, square); tone(ch, 0, 0.7, 0.2, (u) => 1900 * Math.pow(0.1, u), (u) => 0.15 * (1 - u) ** 1.5);
    for (const t of [0.34, 0.5]) { clang(ch, t, 0, 5, 240, 24, 9, 0.25); boom(ch, t, 58, 0.9, 13, 0.35); }
    wash(ch, 0.5, 0.75, 900, 5200, (u) => Math.min(1, u * 16) * (1 - u) ** 2.2, 0.35, 2100); // pressure let go
    return done(ch, 0.17, 0.3, 2600, 0.85, 0.3);
  },
  powerOff() {
    const ch = stereo(RATE, 1);
    tone(ch, 0, 0.85, 0, (u) => 480 * Math.pow(0.16, u), (u) => 0.55 * (1 - u) ** 1.4, square); tone(ch, 0, 0.8, 0, (u) => 2900 * Math.pow(0.14, u), (u) => 0.18 * (1 - u) ** 2);
    swish(ch, 0, 0.7, 3800, 300, 0.5, 0, 0); clang(ch, 0.74, 0, 4, 380, 26, 9, 0.25);
    return done(ch, 0.13, 0.25, 3500, 0.85, 0.15);
  },
  unlock() { // no jingle: three heavy bolts, a hatch, compressed air
    const ch = stereo(RATE, 1.5);
    for (const [t, p, a, f] of [[0, -0.5, 7, 330], [0.13, 0.5, 7, 370], [0.29, 0, 10, 190]]) { clang(ch, t, p, a, f, 17, 12, 0.6); boom(ch, t, 90, 0.5, 20, 0.25); }
    wash(ch, 0.33, 0.8, 1500, 9000, (u) => Math.min(1, u * 20) * (1 - u) ** 2.4, 0.6); tone(ch, 0.36, 0.6, 0, (u) => 130 + 210 * u, (u) => 0.22 * hann(u), square); clang(ch, 0.96, 0, 5, 620, 9, 7, 0.5);
    return done(ch, 0.18, 0.35, 5000);
  },
  wings() { // four strokes a second: air pushed by thin plates that click shut at the top
    const sec = 2, ch = stereo(RATE, sec), n = ch[0].length;
    for (const d of ch) { const air = unit(band(n, RATE, 170, 1500)), thin = unit(band(n, RATE, 1800, 7000)); for (let i = 0; i < n; i++) { const u = (i / RATE * 4) % 1, down = hann(u / 0.62), up = hann((u - 0.6) / 0.4); d[i] = air[i] * (down ** 1.5 + 0.25 * up) + thin[i] * (0.28 * down ** 3 + 0.16 * up); } }
    for (let k = 0; k < 8; k++) for (let j = 0; j < 7; j++) strike(ch, RATE, (k + 0.6) / 4 + j * 0.007 + range(0, 0.003), range(-0.6, 0.6), range(1, 2.2) * (1 - j * 0.1), 0.0004, [[range(2600, 3400), 90, 1], [range(4700, 6300), 130, 0.7], [range(7600, 9400), 200, 0.4]], 0.09, true, 0.3);
    return { rate: RATE, ch: normalise(ch, 0.14) };
  },
  swim() { // the shark has no wings: slow strokes of the tail through water, a hydraulic joint at each turn
    const sec = 2.4, ch = stereo(RATE, sec), n = ch[0].length;
    ch.forEach((d, c) => { const body = unit(band(n, RATE, 130, 900)), foam = unit(band(n, RATE, 900, 5200)), w = wander(n, 60, 0.6, 1.2); for (let i = 0; i < n; i++) { const p = (i / RATE / 0.6 + c * 0.12) % 1, s = hann(p) ** 1.4; d[i] = (body[i] * s + foam[i] * 0.3 * s * s) * w[i]; } });
    for (let k = 0; k < 4; k++) { stamp(ch, RATE, k * 0.6 + 0.02, 0.16, k & 1 ? 0.5 : -0.5, (t, u) => 0.3 * hann(u) * square(TAU * t * (150 + 260 * t))); for (let j = 0; j < 5; j++) { const f = range(380, 1100); stamp(ch, RATE, k * 0.6 + range(0.2, 0.55), 0.05, range(-0.8, 0.8), (x, u) => 0.5 * hann(Math.sqrt(u)) * S(TAU * f * x * (1 + 5 * x))); } }
    return { rate: RATE, ch: normalise(ch, 0.14) };
  },
};

export const MASCOT = { japao: 'grou', brasil: 'arara', italia: 'falcao', eua: 'aguia', noruega: 'tubarao', russia: 'coruja' };
export const POWER_SOUNDS = { ...WEAPONS, ...OTHER };
for (const b in BIRDS) for (const v of [0, 1]) POWER_SOUNDS[b + v] = () => BIRDS[b](v);
