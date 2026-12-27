// Places and weather: birds, insects, sea, city, mountain, thunder, and the impulse responses of the spaces.
import { TAU, rnd, wn, range, clamp, pick, normalise, buf, stereo, white, filt, band, mix, unit, wander, stamp, strike, echo, space, hann, fadeEnd, drive } from './synth.js';

// A whistled note: pitch curve f(u) in Hz, breathy edge, soft second harmonic. Far birds are duller and wetter.
function whistle(ch, rate, t, dur, pan, amp, f, { harm = 0.1, vib = 0, vibHz = 30, shape = 0.5 } = {}) {
  let ph = 0;
  stamp(ch, rate, t, dur, pan, (x, u) => {
    ph += f(u) * (1 + (vib ? vib * Math.sin(TAU * vibHz * x) : 0)) / rate;
    const a = ph * TAU;
    return amp * hann(Math.pow(u, shape)) * (Math.sin(a) + harm * Math.sin(2 * a) + harm * 0.4 * Math.sin(3 * a));
  });
}
const SONG = {
  // great tit: two-note saw, very regular
  tit(ch, r, t, p, a, f) { const n = 3 + Math.floor(rnd() * 4); for (let k = 0; k < n; k++) { whistle(ch, r, t, 0.09, p, a, (u) => f * 1.32 * (1 - 0.04 * u), { shape: 0.4 }); whistle(ch, r, t + 0.13, 0.12, p, a * 0.9, (u) => f * (1 - 0.03 * u), { shape: 0.4 }); t += 0.31; } return t; },
  // blackbird / sabia-laranjeira: slow flute phrases ending in a squeaky twitter
  flute(ch, r, t, p, a, f) { const n = 3 + Math.floor(rnd() * 3); for (let k = 0; k < n; k++) { const d = range(0.14, 0.32), f0 = f * range(0.78, 1.25), f1 = f0 * range(0.8, 1.22), b = range(-0.14, 0.14); whistle(ch, r, t, d, p, a, (u) => f0 + (f1 - f0) * u + f0 * b * Math.sin(Math.PI * u), { harm: 0.16, vib: rnd() < 0.4 ? 0.03 : 0, vibHz: 24 }); t += d + range(0.04, 0.12); } if (rnd() < 0.6) for (let k = 0; k < 6; k++) { const q = f * range(2, 3); whistle(ch, r, t, 0.03, p, a * 0.25, (u) => q * (1 + 0.2 * u)); t += 0.045; } return t; },
  // wren / warbler: long accelerating trill
  trill(ch, r, t, p, a, f) { const n = 14 + Math.floor(rnd() * 16); for (let k = 0; k < n; k++) { const q = f * (1 + 0.12 * Math.sin(k * 0.35)); whistle(ch, r, t, 0.034, p, a * (0.5 + 0.5 * Math.sin(Math.PI * k / n)), (u) => q * (1.18 - 0.36 * u)); t += 0.058 - 0.014 * k / n; } return t; },
  chirp(ch, r, t, p, a, f) { const n = 2 + Math.floor(rnd() * 4); for (let k = 0; k < n; k++) { const q = f * range(0.9, 1.12); whistle(ch, r, t, 0.055, p, a, (u) => q * (0.8 + 0.7 * Math.sin(Math.PI * u) - 0.25 * u), { harm: 0.25 }); t += range(0.1, 0.2); } return t; },
  // bem-te-vi: the three syllables of its own name, harsh and carrying
  bemtevi(ch, r, t, p, a, f) { for (const [d, g, s, e, pk] of [[0.13, 0.75, 0.8, 0.86, 1], [0.09, 0.6, 0.82, 0.8, 0.95], [0.3, 1, 0.78, 0.66, 1.32]]) { whistle(ch, r, t, d, p, a * g, (u) => f * (s + (e - s) * u + (pk - s) * Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 1.5), { harm: 0.55, vib: 0.012, vibHz: 95 }); t += d + 0.045; } return t; },
  // uguisu: one long pure note, then hokekyo
  uguisu(ch, r, t, p, a, f) { stamp(ch, r, t, 0.95, p, (x, u) => a * Math.min(1, u * 1.6) * Math.min(1, (1 - u) * 14) * Math.sin(TAU * f * x)); t += 0.99; whistle(ch, r, t, 0.09, p, a, (u) => f * (1.5 + 1.9 * u), { harm: 0.15 }); t += 0.1; whistle(ch, r, t, 0.11, p, a, (u) => f * (3.3 - 1.5 * u), { harm: 0.15 }); t += 0.12; whistle(ch, r, t, 0.17, p, a * 0.9, (u) => f * (2.1 + 0.9 * Math.sin(Math.PI * u) - 0.5 * u), { harm: 0.15 }); return t + 0.2; },
};
function chorus(sec, voices, wet = 0.55, sec2 = 0.9) {
  const rate = 24000, near = stereo(rate, sec), far = stereo(rate, sec);
  for (const [song, f, amp, dist, rest] of voices) {
    const pan = range(-0.95, 0.95), start = rnd() * rest * 0.8;
    for (let t = start; t < sec - 0.6 + start;) t = SONG[song](dist > 0.5 ? far : near, rate, t % sec, pan, amp, f * range(0.985, 1.015)) + rest * range(0.55, 1.5);
  }
  for (const d of far) filt(d, rate, 'lp', 3600, 0.6);
  space(far, rate, sec2 * 1.6, 1.1, 2600); space(near, rate, sec2, wet, 3800);
  near.forEach((d, c) => mix(d, far[c]));
  return { rate, ch: normalise(near, 0.07, 0.65) };
}

export const WORLD = {
  birds() { return chorus(15, [['tit', 3300, 0.5, 0.2, 3.4], ['flute', 1950, 0.8, 0.3, 2.8], ['trill', 4300, 0.5, 0.4, 5.5], ['chirp', 3900, 0.35, 0, 1.6], ['flute', 2150, 0.7, 0.9, 3.6], ['chirp', 3300, 0.6, 0.9, 1.8], ['tit', 2900, 0.5, 0.9, 4.2], ['trill', 3700, 0.6, 0.9, 6]]); },
  birdsBR() { return chorus(16, [['flute', 1750, 0.9, 0.2, 4.2], ['bemtevi', 2900, 0.42, 0.3, 6.2], ['bemtevi', 2700, 0.5, 0.9, 6.5], ['flute', 1900, 0.8, 0.9, 5], ['chirp', 4300, 0.35, 0, 1.4], ['trill', 4900, 0.3, 0.2, 6], ['chirp', 3500, 0.5, 0.9, 2], ['flute', 1600, 0.7, 0.9, 4.5]], 0.6, 1.1); },
  birdsJP() { return chorus(17, [['uguisu', 1080, 0.55, 0.2, 7.5], ['uguisu', 1150, 0.5, 0.9, 9], ['chirp', 4100, 0.35, 0, 1.8], ['tit', 3500, 0.4, 0.3, 4.6], ['chirp', 3600, 0.5, 0.9, 2.2], ['trill', 4400, 0.4, 0.9, 7]], 0.7, 1.2); },
  gulls() {
    const rate = 24000, sec = 17, ch = stereo(rate, sec);
    for (let c = 0; c < 6; c++) {
      let t = c * 2.8 + rnd();
      const f = range(780, 1100), pan = range(-0.8, 0.8), amp = range(0.2, 0.8), calls = 2 + Math.floor(rnd() * 5);
      for (let k = 0; k < calls; k++) {
        const dur = range(0.24, 0.42) * (k ? 1 : 1.5);
        let ph = 0, rough = 0;
        stamp(ch, rate, t, dur, pan, (x, u) => { // syrinx sweeping past the resonances of the throat, breaking up at the peak
          rough += (wn() - rough) * 0.05;
          const f0 = f * (0.95 + 0.48 * Math.sin(Math.PI * Math.pow(u, 0.55)) - 0.12 * u) * (1 + rough * 0.12); ph += f0 / rate;
          const a = ph * TAU, form = (h) => { const q = (h * f0 - 2300) / 1100; return 1 / (1 + q * q); };
          return amp * hann(Math.pow(u, 0.6)) * (0.5 * Math.sin(a) + 0.9 * form(1.6) * Math.sin(2 * a) + form(3) * Math.sin(3 * a) + 0.7 * form(4) * Math.sin(4 * a) + 0.4 * form(5) * Math.sin(5 * a)) * 0.6;
        });
        t += dur + range(0.05, 0.14);
      }
    }
    space(ch, rate, 0.7, 0.35, 2600);
    return { rate, ch: normalise(ch, 0.06, 0.6) };
  },
  sea() { // three breakers per loop: hollow lift, collapse from one side to the other, long fizzing retreat
    const rate = 28000, sec = 16, n = rate * sec, ch = [];
    for (let c = 0; c < 2; c++) {
      const body = unit(band(n, rate, 45, 330)), crash = unit(band(n, rate, 250, 2200)), foam = unit(filt(band(n, rate, 1400, 10000), rate, 'peak', 3400, 0.8, 3)), crackle = wander(n, sec * 70, 0.5, 1.5), out = new Float32Array(n);
      const waves = [[0.6, 1], [5.9, 0.72], [10.9, 0.88]].map(([t, a], w) => [t + (c ? 0.32 : -0.1) * (w === 1 ? -1 : 1), a]);
      for (let i = 0; i < n; i++) {
        let b = 0.2, k = 0.05, f = 0.13;
        for (const [at, a] of waves) {
          const t = (i / rate - at + sec) % sec;
          b += a * (t < 1.9 ? hann(t / 3.8) : Math.exp(-(t - 1.9) * 1.15));
          k += a * (t < 1.35 ? 0 : t < 1.75 ? ((t - 1.35) / 0.4) ** 2 : Math.exp(-(t - 1.75) * 1.5));
          f += a * (t < 1.5 ? 0 : t < 2.2 ? (t - 1.5) / 0.7 : Math.exp(-(t - 2.2) * 0.62));
        }
        out[i] = body[i] * b * 0.8 + crash[i] * k * 0.95 + foam[i] * f * 0.42 * crackle[i];
      }
      ch.push(out);
    }
    return { rate, ch: normalise(ch, 0.14) };
  },
  city() { // rumble of a whole district, single cars one street away, horns between the buildings
    const rate = 24000, sec = 18, n = rate * sec, ch = [0, 1].map(() => { const d = unit(band(n, rate, 38, 210)), a = unit(band(n, rate, 250, 1500)), e = wander(n, sec * 0.9, 0.5, 1.4); for (let i = 0; i < n; i++) d[i] = d[i] * 0.9 + a[i] * e[i] * 0.42; return d; });
    const road = unit(band(n, rate, 320, 2100));
    for (let k = 0; k < 7; k++) { // cars crossing the side streets, left to right or back
      const dur = range(2.4, 4), a = range(0.35, 0.9), dir = rnd() < 0.5 ? -1 : 1, s = Math.floor(rnd() * n);
      for (let i = 0; i < dur * rate; i++) { const u = i / (dur * rate), j = (s + i) % n, p = dir * (u * 2 - 1) * 0.9, v = a * hann(u) ** 1.6 * road[(j * 1 + k * 7919) % n]; ch[0][j] += v * Math.cos((p + 1) * 0.785); ch[1][j] += v * Math.sin((p + 1) * 0.785); }
    }
    const horns = stereo(rate, sec);
    for (let h = 0; h < 7; h++) {
      const f = range(330, 470), a = range(0.5, 1.4), pan = range(-0.9, 0.9); let t = h * 2.5 + rnd();
      for (let q = 1 + Math.floor(rnd() * 2.4); q > 0; q--) { const dur = range(0.09, 0.5); stamp(horns, rate, t, dur, pan, (x, u) => a * Math.min(1, x * 90, (1 - u) * dur * 60) * (Math.tanh(2.6 * Math.sin(TAU * f * x)) + Math.tanh(2.6 * Math.sin(TAU * f * 1.26 * x)))); t += dur + 0.09; }
    }
    horns.forEach((d) => filt(d, rate, 'lp', 1500, 0.6)); space(horns, rate, 1.4, 2, 1500);
    ch.forEach((d, c) => mix(d, horns[c], 0.32));
    return { rate, ch: normalise(ch, 0.13) };
  },
  insects() { // field crickets near and far over the shimmer of the ones too many to count
    const rate = 28000, sec = 7, n = rate * sec, ch = stereo(rate, sec);
    for (let v = 0; v < 9; v++) {
      const far = v > 3, f = range(3800, 5100), per = sec / Math.round(sec / range(0.38, 0.95)), pan = range(-1, 1), amp = far ? range(0.08, 0.2) : range(0.3, 0.9), pulses = 3 + Math.floor(rnd() * 2), off = rnd() * per;
      for (let t = 0; t < sec - 0.01; t += per) { const a = amp * range(0.75, 1), df = range(0.996, 1.004); for (let p = 0; p < pulses; p++) stamp(ch, rate, t + off + p * 0.031, 0.021, pan, (x, u) => a * (0.6 + 0.4 * p / pulses) * hann(Math.pow(u, 0.7)) * (Math.sin(TAU * f * df * x * (1 - 0.01 * u)) + 0.08 * Math.sin(TAU * 2 * f * x))); }
    }
    for (const d of ch) { const sh = unit(filt(filt(white(n), rate, 'bp', 5600, 9), rate, 'bp', 5600, 5)), e = wander(n, sec * 22, 0.4, 1.2); for (let i = 0; i < n; i++) d[i] += sh[i] * e[i] * 0.035; }
    space(ch, rate, 0.4, 0.3, 5000);
    return { rate, ch: normalise(ch, 0.06, 0.6) };
  },
  cicadas() { // hot afternoon: timbals buckling 200 times a second, swelling and dying in waves
    const rate = 32000, sec = 12, n = rate * sec, ch = stereo(rate, sec);
    for (let v = 0; v < 5; v++) {
      const f = range(3700, 6200), am = Math.round(range(120, 230) * sec) / sec, pan = range(-0.9, 0.9), a = range(0.3, 1), carrier = unit(filt(filt(white(n), rate, 'bp', f, 14), rate, 'bp', f, 7)), swell = wander(n, sec * 0.5, 0.05, 1, 1.4), gl = Math.cos((pan + 1) * 0.785) * a, gr = Math.sin((pan + 1) * 0.785) * a;
      for (let i = 0; i < n; i++) { const p = (i / rate * am) % 1, y = carrier[i] * swell[i] * (0.25 + Math.exp(-p * 5)); ch[0][i] += y * gl; ch[1][i] += y * gr; }
    }
    space(ch, rate, 0.4, 0.3, 5200);
    return { rate, ch: normalise(ch, 0.06, 0.6) };
  },
  frogs() { // wet tropical night
    const rate = 22050, sec = 9, ch = stereo(rate, sec);
    for (let v = 0; v < 7; v++) {
      const kind = v % 3, f = kind === 0 ? range(1050, 1500) : kind === 1 ? range(330, 480) : range(2200, 2900), pan = range(-0.95, 0.95), a = range(0.2, 1), per = sec / Math.round(sec / (kind === 0 ? range(0.7, 1.3) : kind === 1 ? range(1.5, 2.8) : range(0.35, 0.6))), off = rnd() * per;
      for (let t = 0; t < sec - 0.02; t += per) {
        const b = a * range(0.7, 1);
        if (kind === 0) stamp(ch, rate, t + off, 0.075, pan, (x, u) => b * hann(Math.pow(u, 0.4)) * Math.sin(TAU * f * (x + 0.9 * x * x)));
        else if (kind === 1) stamp(ch, rate, t + off, 0.42, pan, (x, u) => { const p = (x * 58) % 1; return b * hann(Math.pow(u, 0.7)) * Math.exp(-p * 4) * (Math.sin(TAU * f * p / 58) + 0.6 * Math.sin(TAU * f * 2.4 * p / 58)); });
        else stamp(ch, rate, t + off, 0.04, pan, (x, u) => b * 0.5 * hann(Math.sqrt(u)) * Math.sin(TAU * f * x));
      }
    }
    space(ch, rate, 0.8, 0.6, 2400);
    return { rate, ch: normalise(ch, 0.06, 0.6) };
  },
  bells() { // herd on a slope: beaten iron bells, never in step
    const rate = 24000, sec = 15, ch = stereo(rate, sec);
    for (let v = 0; v < 6; v++) {
      const f = range(420, 980), pan = range(-0.9, 0.9), a = range(0.25, 1);
      for (let t = rnd(); t < sec; t += rnd() < 0.3 ? range(1.2, 3.4) : range(0.25, 0.7)) strike(ch, rate, t, pan, a * range(0.4, 1), 0.0006, [[f, 6, 1], [f * 1.48, 8, 0.8], [f * 2.27, 11, 0.7], [f * 3.31, 16, 0.5], [f * 4.76, 26, 0.3]], 0.9, true, 0.1);
    }
    for (const d of ch) filt(d, rate, 'lp', 3400, 0.6);
    space(ch, rate, 1.6, 1.1, 2000);
    return { rate, ch: normalise(ch, 0.05, 0.6) };
  },

  // ---- thunder ----
  thunderNear() { return thunder(9, 420, 0.9); },
  thunderA() { return thunder(12, 1100, 1); },
  thunderB() { return thunder(15, 2600, 1.15); },
  crack() { // a close strike: tearing leader, then the whip-crack and its concussion
    const rate = 40000, sec = 2, n = rate * sec, ch = stereo(rate, sec);
    ch.forEach((d) => {
      const tear = unit(filt(band(n, rate, 1300, 12000), rate, 'peak', 3800, 0.8, 4)), bark = unit(band(n, rate, 180, 2600));
      let spit = 0;
      for (let i = 0; i < n; i++) {
        const t = i / rate, a = t - 0.09;
        if (rnd() < (a < 0 ? 0.02 : 0.006)) spit = rnd();
        spit *= 0.988;
        d[i] = tear[i] * spit * (a < 0 ? 0.15 + t * 6 : 1.8 * Math.exp(-a * 6)) + (a > 0 ? bark[i] * (2.2 * Math.exp(-a * 34) + 0.8 * Math.exp(-a * 7) * (0.3 + spit)) + 1.5 * Math.exp(-a * 6) * Math.sin(TAU * (41 * a + 2 * (1 - Math.exp(-a * 25)))) : 0);
        d[i] = Math.tanh(d[i] * 1.2);
      }
    });
    space(ch, rate, 1.1, 0.6, 2600, false); fadeEnd(ch, rate, 0.6);
    return { rate, ch: normalise(ch, 0.22) };
  },
};

// Thunder after Ribner and Roy: the channel is a crooked line of thousands of short segments, each
// sends one N-shaped shock wave; what makes claps, rolls and rumble is only when each one arrives.
function thunder(sec, dist, stretch) {
  const rate = 16000, n = rate * sec, ch = stereo(rate, sec), seg = 7, arrivals = [];
  const branch = (x, y, z, dx, dz, len, amp, depth) => {
    for (let l = 0; l < len; l += seg) {
      if (rnd() < 0.09) { dx = clamp(dx + range(-0.9, 0.9), -1.6, 1.6); dz = clamp(dz + range(-0.9, 0.9), -1.6, 1.6); }
      const m = seg / Math.sqrt(1 + dx * dx + dz * dz); x += dx * m; z += dz * m; y += m;
      const r = Math.hypot(x, y, z), side = Math.abs(dx * x + y + dz * z) / (r * Math.sqrt(1 + dx * dx + dz * dz)); // broadside segments are the loud ones
      arrivals.push([r / 343 * stretch, amp * (1 - side) ** 1.6 * dist / r, clamp(x / r * 1.4, -0.9, 0.9)]);
      if (depth < 2 && rnd() < 0.012) branch(x, y, z, range(-1.6, 1.6), range(-1.6, 1.6), range(200, 900), amp * 0.6, depth + 1);
    }
  };
  branch(range(-0.3, 0.3) * dist, 0, -dist, range(-0.5, 0.5), range(-0.5, 0.5), 2600, 1, 0);
  let first = 1e9; for (const a of arrivals) first = Math.min(first, a[0]);
  for (const [t, a, pan] of arrivals) {
    const w = (0.0045 + dist * 2.2e-6) * range(0.7, 1.5), n2 = w * 2.2, g = a * range(0.4, 1);
    stamp(ch, rate, t - first + 0.01, n2, pan, (x) => { const u = x / w; return g * (u < 1 ? 1 - 2 * u : -Math.exp(-(u - 1) * 3.5)) * Math.min(1, x * 2600); }, false);
  }
  unit(ch[0]); unit(ch[1]);
  // hills and cloud base answer for as long again
  space(ch, rate, 1.1, 0.9, 700, false); space(ch, rate, Math.min(5, 2.2 + dist / 900), 1.5, 260, false);
  const roll = unit(band(n, rate, 24, 120)), env = new Float32Array(n);
  let e = 0; for (let i = 0; i < n; i++) { e = Math.max(e * 0.99994, Math.abs(ch[0][i]) * 0.35); env[i] = e; }
  for (const d of ch) {
    const air = unit(band(n, rate, 190, 1300)), ka = clamp(0.95 - dist / 3000, 0.14, 0.8);
    for (let i = 0; i < n; i++) d[i] += (roll[i] * 0.9 + air[i] * ka) * env[i];
    filt(d, rate, 'lp', clamp(1500000 / (dist + 150), 420, 5200), 0.5, 0, false);
    unit(d); drive(d, 1.1, 1); // the overtones carry the rumble on small speakers
    filt(d, rate, 'hp', 24, 0.7, 0, false);
  }
  fadeEnd(ch, rate, 2.5);
  return { rate, ch: normalise(ch, 0.2) };
}

// ---- impulse responses, one per kind of place ----
// taps: [seconds, gain] of distinct walls; tail: decay to -60 dB; the treble of the tail dies first.
function impulse(rate, sec, t60, dark, dense, taps, early) {
  const n = Math.floor(rate * sec), ch = [new Float32Array(n), new Float32Array(n)];
  ch.forEach((d) => {
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate, k = 1 - Math.exp(-TAU * (400 + dark * Math.exp(-t * 3 / t60)) / rate);
      lp += (wn() - lp) * k;
      d[i] = lp * Math.pow(10, -3 * t / t60) * dense * Math.min(1, t / early);
    }
  });
  for (const [t, g, p] of taps) for (let k = 0; k < 14; k++) { // a wall is rough: every echo is a small cluster
    const at = Math.floor((t + rnd() ** 2 * 0.018) * rate), a = g * range(0.3, 1) * (rnd() < 0.3 ? -1 : 1), q = clamp((p || 0) + range(-0.4, 0.4), -1, 1), len = Math.floor(rate * 0.0012 * (1 + t * 6));
    for (let i = 0; i < len * 4 && at + i < n; i++) { const v = a * Math.exp(-i / len) / Math.sqrt(len); ch[0][at + i] += v * Math.cos((q + 1) * 0.785); ch[1][at + i] += v * Math.sin((q + 1) * 0.785); }
  }
  for (const d of ch) filt(d, rate, 'hp', 90, 0.7, 0, false);
  return { rate, ch: fadeEnd(ch, rate, sec * 0.25) };
}
export const SPACES = {
  irOpen: () => impulse(24000, 0.6, 0.7, 2200, 0.12, [[0.024, 0.5, 0.6], [0.041, 0.4, -0.5], [0.17, 0.12, 0]], 0.03),
  irStreet: () => impulse(24000, 1.3, 1.25, 3600, 0.42, [[0.034, 1, -0.8], [0.052, 0.9, 0.8], [0.089, 0.6, -0.5], [0.123, 0.5, 0.6], [0.21, 0.35, 0], [0.33, 0.2, -0.3]], 0.05),
  irValley: () => impulse(24000, 2.2, 2.6, 1100, 0.1, [[0.21, 0.7, -0.7], [0.36, 0.55, 0.6], [0.62, 0.42, -0.2], [0.94, 0.3, 0.5], [1.38, 0.18, -0.6]], 0.25),
  irTunnel: () => impulse(24000, 2.4, 2.7, 4200, 1, [[0.013, 1.1, -0.8], [0.019, 1.1, 0.8], [0.031, 0.8, 0], [0.047, 0.7, 0.5], [0.066, 0.6, -0.5]], 0.012),
};
