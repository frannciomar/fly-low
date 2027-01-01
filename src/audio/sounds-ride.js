// What the rider hears from his own machine and the air around it: wind, tyres, rain, body.
import { TAU, rnd, wn, range, clamp, normalise, buf, stereo, white, filt, band, mix, scale, drive, unit, wander, stamp, strike, space, hann, fadeEnd } from './synth.js';

// Turbulence is intermittent: bursts of every size, never a steady hiss. Multiplying random curves of
// rising speed gives that log-normal, gusty amplitude.
function turbulence(n, sec, rough, rates) {
  const e = new Float32Array(n).fill(0);
  for (const [hz, amt] of rates) mix(e, wander(n, sec * hz, -1, 1), amt * rough);
  for (let i = 0; i < n; i++) e[i] = Math.exp(e[i]);
  return unit(e);
}

export const RIDE = {
  // three layers of the same wind; audio.js balances them by speed
  windLow() { // helmet shell shaken by the wake of the screen: 30-220 Hz with overtones a phone can play
    const rate = 16000, sec = 9, n = rate * sec, common = unit(filt(band(n, rate, 28, 170), rate, 'lp', 190)), env = turbulence(n, sec, 1, [[1.3, 0.28], [4, 0.4], [9, 0.5], [19, 0.45]]), ch = [];
    for (let c = 0; c < 2; c++) {
      const own = unit(filt(band(n, rate, 34, 210), rate, 'lp', 230)), e2 = turbulence(n, sec, 1, [[3, 0.3], [13, 0.5]]);
      const d = new Float32Array(n);
      for (let i = 0; i < n; i++) d[i] = common[i] * env[i] * 0.75 + own[i] * e2[i] * 0.6;
      drive(d, 0.85); // the eardrum side of it: soft distortion fills 200-600 Hz
      ch.push(d);
    }
    return { rate, ch: normalise(ch, 0.2) };
  },
  windBody() { // the roar proper, 200-1400 Hz, flickering as eddies pass the ears
    const rate = 24000, sec = 8, n = rate * sec, ch = [], shared = turbulence(n, sec, 1, [[1.1, 0.16], [5, 0.2]]);
    for (let c = 0; c < 2; c++) {
      const a = unit(filt(band(n, rate, 170, 620), rate, 'peak', 330, 1.1, 5)), b = unit(band(n, rate, 520, 1900)), ea = turbulence(n, sec, 1, [[11, 0.26], [27, 0.3]]), eb = turbulence(n, sec, 1, [[17, 0.3], [46, 0.38]]);
      for (let i = 0; i < n; i++) a[i] = shared[i] * (a[i] * ea[i] + b[i] * eb[i] * shared[i] * 0.42);
      ch.push(a);
    }
    return { rate, ch: normalise(ch, 0.2) };
  },
  windHiss() { // air tearing at the vents and the visor seal
    const rate = 40000, sec = 5, n = rate * sec, ch = [];
    for (let c = 0; c < 2; c++) {
      const a = unit(filt(band(n, rate, 1900, 8500), rate, 'peak', 3100, 1.4, 4)), e = turbulence(n, sec, 1, [[2, 0.16], [14, 0.26], [60, 0.3]]);
      for (let i = 0; i < n; i++) a[i] *= e[i];
      ch.push(a);
    }
    return { rate, ch: normalise(ch, 0.2) };
  },
  buffet() { // the head is shaken, not just the ear: soft blows of the wake on the shell, never two alike, one side then the other
    const rate = 16000, sec = 9, ch = stereo(rate, sec);
    let t = 0, pan = 0.5;
    while (t < sec) {
      const a = 0.25 + 0.95 * rnd() ** 1.7, f = range(46, 88), q = range(15, 30); pan = rnd() < 0.68 ? -pan : pan;
      stamp(ch, rate, t, 0.24, pan * range(0.4, 1.3), (x) => a * 1.5 * Math.min(1, x * 110) * Math.exp(-x * q) * Math.tanh(1.9 * Math.sin(TAU * f * x * (1 + 0.5 * Math.exp(-x * 30)))));
      strike(ch, rate, t, clamp(pan * 1.3, -1, 1), a * 2.2, 0.011, [[range(170, 260), 48, 1.3], [range(330, 520), 70, 1], [range(700, 1050), 110, 0.5]], 0.13, true, 0.35);
      if (rnd() < 0.3) for (let k = 1; k < 4; k++) strike(ch, rate, t + k * range(0.03, 0.045), pan, a * 1.1 / k, 0.008, [[range(240, 420), 80, 1]], 0.07, true, 0.5); // the lining flaps
      t += 0.05 + 0.2 * rnd() ** 1.4;
    }
    for (const d of ch) { unit(d); drive(d, 0.55); }
    return { rate, ch: normalise(ch, 0.2) };
  },
  pink() { // raw material of the live whistles (howl and wires)
    const rate = 24000, n = rate * 6;
    return { rate, ch: normalise([0, 1].map(() => { const d = white(n); return mix(filt(d.slice(), rate, 'lp', 300, 0.4), d, 0.18); }), 0.2) };
  },

  asphalt() { // tyre on dry tarmac at 50 m/s: tread hum, aggregate texture, structure-borne rumble
    const rate = 32000, sec = 5, n = rate * sec, ch = [], tread = new Float32Array(n);
    let t = 0, k = 0; // tread blocks in the usual scrambled pitch sequence
    const pitch = [1, 1.16, 0.92, 1.08, 0.86, 1.22, 1, 0.94];
    while (t < sec) { const a = range(0.6, 1), f = range(700, 1050); stamp([tread], rate, t, 0.004, 0, (x) => a * Math.exp(-x * 900) * Math.sin(TAU * f * x)); t += 0.00112 * pitch[(k++ >> 1) & 7] * range(0.96, 1.04); }
    unit(filt(tread, rate, 'bp', 880, 0.9));
    for (let c = 0; c < 2; c++) {
      const hum = unit(band(n, rate, 60, 240)), mid = unit(filt(band(n, rate, 480, 1700), rate, 'peak', 980, 1.2, 6)), top = unit(band(n, rate, 1800, 6500)), e = turbulence(n, sec, 1, [[3, 0.14], [31, 0.25]]);
      for (let i = 0; i < n; i++) hum[i] = hum[i] * 0.75 + mid[i] * e[i] + tread[i] * 0.45 + top[i] * e[i] * e[i] * 0.22;
      for (let g = 0; g < 900; g++) { const a = 0.5 + 3 * rnd() ** 3, f = range(900, 3800), s = Math.floor(rnd() * n); for (let i = 0; i < 60; i++) hum[(s + i) % n] += a * Math.exp(-i / 11) * Math.sin(TAU * f * i / rate); }
      ch.push(hum);
    }
    return { rate, ch: normalise(ch, 0.18) };
  },
  wetRoad() { // water torn off the tread: dense sizzle, spray under the belly, spatter on the fairing
    const rate = 40000, sec = 5, n = rate * sec, ch = [];
    for (let c = 0; c < 2; c++) {
      const fizz = band(n, rate, 2300, 11000), body = unit(band(n, rate, 420, 1900)), env = new Float32Array(n), e = turbulence(n, sec, 1, [[2, 0.18], [9, 0.25], [37, 0.22]]);
      let g = 0, s = 0;
      for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) { if (rnd() < 0.06) g += rnd() ** 5 * 2; g *= 0.982; s += (g - s) * 0.2; env[i] = s; }
      for (let i = 0; i < n; i++) fizz[i] = fizz[i] * (0.22 + env[i]) * 2.2;
      unit(fizz);
      for (let i = 0; i < n; i++) fizz[i] = e[i] * (fizz[i] + body[i] * 0.5);
      ch.push(fizz);
    }
    for (let k = 0; k < 130; k++) { const f = range(500, 1500); strike(ch, rate, rnd() * sec, range(-0.8, 0.8), 1.5 + 5 * rnd() ** 3, 0.0009, [[f, 260, 1], [f * 1.8, 420, 0.6]], 0.025); }
    return { rate, ch: normalise(ch, 0.16) };
  },
  gravel() { // stones crushed under the tyre and thrown against the engine guard
    const rate = 32000, sec = 4, n = rate * sec, ch = stereo(rate, sec);
    const crush = unit(band(n, rate, 180, 1400));
    const e = turbulence(n, sec, 1, [[7, 0.4], [40, 0.6]]);
    for (let c = 0; c < 2; c++) for (let i = 0; i < n; i++) ch[c][i] = crush[(i + c * 977) % n] * e[(i + c * 977) % n] * 0.55;
    for (let k = 0; k < 2600; k++) { const f = 700 + 3800 * rnd() ** 1.5; strike(ch, rate, rnd() * sec, range(-0.9, 0.9), 0.5 + 5.5 * rnd() ** 4, 0.0006, [[f, 900, 1.2], [f * 1.73, 1300, 0.8]], 0.008); }
    for (let k = 0; k < 44; k++) { const f = range(1100, 2600); strike(ch, rate, rnd() * sec, range(-0.5, 0.5), 2 + 5 * rnd() ** 2, 0.0005, [[f, 55, 1.2], [f * 1.51, 80, 0.8], [f * 2.32, 120, 0.6], [240, 60, 1]], 0.07); }
    return { rate, ch: normalise(ch, 0.17) };
  },
  rail() { // our own noise thrown back by a guard rail or a wall, chopped by its posts: 20 a second at rate 1 (about 120 m/s)
    const rate = 24000, sec = 2, n = rate * sec, ch = [], lv = wander(n, 40, 0.55, 1.15);
    for (let c = 0; c < 2; c++) {
      const body = unit(band(n, rate, 260, 1300)), edge = unit(band(n, rate, 1300, 6500));
      for (let i = 0; i < n; i++) { const u = (i / rate * 20 + c * 0.06) % 1, e = (u < 0.18 ? u / 0.18 : Math.exp(-(u - 0.18) * 4.2)) * lv[i]; body[i] = body[i] * (0.16 + 0.84 * e) + edge[i] * 0.55 * e * e; }
      ch.push(drive(unit(body), 0.5));
    }
    return { rate, ch: normalise(ch, 0.17) };
  },
  post() { return flyby(0.34, 0.07); }, // a pole, a lamp, a tree: a slap of air, loudest 70 ms in
  passA() { return pass(0); },
  passB() { return pass(1); },
  rumble() { // milled strip, 100 grooves per second at rate 1 (about 35 m/s)
    const rate = 24000, sec = 1, ch = [buf(rate, sec)];
    for (let k = 0; k < 100; k++) strike(ch, rate, k * 0.01, 0, range(0.75, 1), 0.0016, [[88, 95, 2.4], [205, 130, 1.6], [430, 210, 0.9], [960, 420, 0.5]], 0.05);
    return { rate, ch: normalise(ch, 0.25) };
  },
  seam() { // one wheel over a tar joint: fork and rim (audio.js plays it twice, a wheelbase apart)
    const rate = 24000, ch = stereo(rate, 0.16);
    strike(ch, rate, 0, 0, 1, 0.0022, [[62, 38, 3.4], [128, 60, 2.2], [310, 110, 1.1], [740, 240, 0.5]], 0.155, false);
    return { rate, ch: normalise(ch, 0.24) };
  },
  scrub() { // rubber near the limit of grip: not a cartoon squeal, a grainy moan
    const rate = 24000, sec = 3, n = rate * sec, d = new Float32Array(n), jit = wander(n, 90, -0.06, 0.06), f0 = wander(n, 8, 0.93, 1.07), cycles = Math.round(sec * 390);
    let tot = 0; for (let i = 0; i < n; i++) tot += f0[i] * (1 + jit[i]);
    let ph = 0; const k = cycles / tot, grain = unit(band(n, rate, 700, 3600)), slow = wander(n, 26, 0.2, 1);
    for (let i = 0; i < n; i++) { ph += f0[i] * (1 + jit[i]) * k; const p = ph % 1; d[i] = (Math.exp(-p * 5) - 0.2) * slow[i] * 1.3 + grain[i] * (0.22 + 0.5 * Math.exp(-p * 6)) * slow[i]; }
    filt(d, rate, 'hp', 260); filt(d, rate, 'peak', 1150, 1.3, 7);
    return { rate, ch: normalise([d], 0.16) };
  },

  // ---- rain, from the sky down to the visor ----
  rainAir() { // the whole landscape under rain: thousands of far drops, no single one stands out
    const rate = 32000, sec = 7, n = rate * sec, ch = [];
    for (let c = 0; c < 2; c++) {
      const body = unit(band(n, rate, 350, 1700)), fine = unit(filt(band(n, rate, 1700, 9000), rate, 'peak', 4200, 0.8, 3)), sheet = wander(n, sec * 0.8, 0.78, 1.25), quick = turbulence(n, sec, 1, [[24, 0.1], [110, 0.2]]);
      for (let i = 0; i < n; i++) body[i] = (body[i] * 0.62 + fine[i] * quick[i] * 0.8) * sheet[i];
      ch.push(body);
    }
    return { rate, ch: normalise(ch, 0.16) };
  },
  rainRoad() { // splashes on tarmac around the bike: each a tick with a tiny bubble under it
    const rate = 32000, sec = 5, n = rate * sec, ch = stereo(rate, sec);
    for (let k = 0; k < 5200; k++) {
      const a = 0.06 + rnd() ** 5, pan = range(-1, 1), f = range(1700, 5200), s = Math.floor(rnd() * n), q = range(0.00035, 0.0012) * rate, L = Math.cos((pan + 1) * 0.785) * a, R = Math.sin((pan + 1) * 0.785) * a, len = Math.floor(q * 6), bub = a > 0.4 ? 1 : 0, w = TAU * f / rate;
      for (let i = 0; i < len; i++) { const e = Math.exp(-i / q), v = e * (wn() * 0.8 + 0.5 * Math.sin(w * i)), j = (s + i) % n; ch[0][j] += v * L; ch[1][j] += v * R; }
      if (bub) { const bf = range(900, 2400); stamp(ch, rate, s / rate + 0.006, 0.022, pan, (x, u) => a * 0.35 * hann(Math.sqrt(u)) * Math.sin(TAU * bf * (x + 9 * x * x))); }
    }
    for (const d of ch) { filt(d, rate, 'hp', 700); mix(d, unit(band(n, rate, 1200, 7000)), 0.012); }
    return { rate, ch: normalise(ch, 0.14) };
  },
  dropsLight() { return drops(8, 9, 0); },
  dropsHeavy() { return drops(7, 120, 1); },
  dropsSlow() { // slow motion: single drops, each a round, stretched 'plop' on the visor, tank or tarmac
    const rate = 24000, sec = 13, ch = stereo(rate, sec);
    for (let k = 0; k < 34; k++) {
      const t = ((k + range(0.05, 0.95)) / 34) * sec, a = 0.12 + 0.88 * Math.pow(rnd(), 1.8), pan = range(-0.95, 0.95), f = range(190, 620) * (1.25 - 0.45 * a), rise = range(0.15, 0.6), q = range(8, 17);
      strike(ch, rate, t, pan, a * 1.6, 0.004, [[f * 0.6, 26, 0.9], [f * 1.9, 60, 0.35]], 0.18, true, 0.12);
      stamp(ch, rate, t + 0.012, 0.55, pan, (x, u) => a * (1 - u) * Math.min(1, x * 200) * Math.exp(-x * q) * (Math.sin(TAU * f * (x + rise * x * x)) + 0.22 * Math.sin(TAU * f * 2.4 * x) * Math.exp(-x * 14)));
      for (let c = 0; c < 5; c++) { // the crown of droplets falling back
        const cf = range(700, 1700), ca = a * range(0.03, 0.12);
        stamp(ch, rate, t + range(0.12, 0.5), 0.12, clamp(pan + range(-0.3, 0.3), -1, 1), (x, u) => ca * hann(Math.sqrt(u)) * Math.sin(TAU * cf * (x + 0.8 * x * x)));
      }
    }
    space(ch, rate, 0.9, 0.5, 2400);
    return { rate, ch: normalise(ch, 0.09, 0.7) };
  },

  heart() { // slow motion: heartbeat and breath inside the helmet
    const rate = 16000, sec = 4.4, n = Math.round(rate * sec), d = new Float32Array(n), breath = unit(filt(band(n, rate, 240, 1900), rate, 'peak', 720, 1.6, 7)), grit = wander(n, 130, 0.75, 1.2);
    for (let i = 0; i < n; i++) { const u = i / n; d[i] = breath[i] * grit[i] * (u < 0.4 ? hann(u / 0.4) * 0.1 : u > 0.48 ? hann(((u - 0.48) / 0.52) ** 0.7) * 0.15 : 0); }
    for (let b = 0; b < 4; b++) for (const [dt, a, f] of [[0, 1, 50], [0.29, 0.62, 63]]) {
      // the muscle, and the click of the valve that a phone speaker can still reproduce
      stamp([d], rate, 0.05 + b * 1.1 + dt, 0.34, 0, (x) => a * 0.9 * Math.min(1, x * 150) * Math.exp(-x * 14) * Math.tanh(1.8 * Math.sin(TAU * (f * x + 1.2 * (1 - Math.exp(-x * 28))))));
      strike([d], rate, 0.05 + b * 1.1 + dt, 0, a * 0.55, 0.006, [[128, 45, 2.5], [236, 70, 1.4], [410, 110, 0.6]], 0.2, true, 0.05);
    }
    return { rate, ch: normalise([d], 0.2) };
  },

  // ---- hands and gearbox ----
  shift() { // dogs engaging, felt through the boot: lever, dog ring, backlash of the chain
    const rate = 32000, ch = stereo(rate, 0.2);
    strike(ch, rate, 0, 0.1, 0.5, 0.0012, [[1850, 260, 1], [980, 190, 0.8], [3300, 420, 0.5]], 0.06, false);
    strike(ch, rate, 0.028, 0, 1.4, 0.002, [[118, 46, 2.4], [262, 70, 1.8], [610, 110, 1], [1420, 210, 0.7], [2650, 340, 0.4]], 0.16, false);
    strike(ch, rate, 0.062, -0.05, 0.5, 0.0015, [[190, 80, 1.6], [820, 160, 0.8], [2100, 320, 0.4]], 0.08, false);
    return { rate, ch: normalise(ch, 0.2) };
  },
  click() { // thumb switch on the bar
    const rate = 32000, ch = stereo(rate, 0.09);
    strike(ch, rate, 0, 0, 0.7, 0.0004, [[2900, 700, 1], [4700, 900, 0.7]], 0.03, false);
    strike(ch, rate, 0.034, 0, 1, 0.0005, [[2100, 520, 1.2], [3800, 800, 0.8], [620, 260, 0.7]], 0.05, false);
    return { rate, ch: normalise(ch, 0.1) };
  },
  under() { // a bridge deck flashing past overhead: a slap of our own noise, front edge and back edge
    const rate = 28000, sec = 0.7, ch = stereo(rate, sec), n = ch[0].length;
    ch.forEach((d, c) => {
      const low = unit(band(n, rate, 60, 300)), mid = unit(band(n, rate, 300, 1900)), top = unit(band(n, rate, 1800, 6500));
      for (let i = 0; i < n; i++) { const t = i / rate - 0.03 - c * 0.004, e = t < 0 ? Math.exp(t * 90) : t < 0.11 ? 1 : Math.exp(-(t - 0.11) * 17); d[i] = e * (low[i] * 0.9 + mid[i] * 0.75 + top[i] * 0.3); }
    });
    space(ch, rate, 0.35, 0.8, 2800, false); fadeEnd(ch, rate, 0.2);
    return { rate, ch: normalise(ch, 0.18) };
  },
  slowIn() { // time gives way: everything is pulled down a well
    const rate = 24000, sec = 1.5, ch = stereo(rate, sec), n = ch[0].length;
    ch.forEach((d, c) => {
      const a = unit(band(n, rate, 90, 900)), b = unit(band(n, rate, 700, 5000));
      let ph = 0;
      for (let i = 0; i < n; i++) { const t = i / rate, f = 34 + 150 * Math.exp(-t * 3.4); ph += f / rate; const e = Math.min(1, t * 9) * Math.exp(-t * 2.4); d[i] = e * (a[i] * 0.5 + b[i] * 0.4 * Math.exp(-t * 7) + Math.tanh(2.2 * Math.sin(TAU * ph)) * 0.9 + 0.2 * Math.sin(TAU * ph * 3.01 + c)); }
    });
    space(ch, rate, 1, 0.5, 1800, false); fadeEnd(ch, rate, 0.4);
    return { rate, ch: normalise(ch, 0.18) };
  },
  slowOut() { // and snaps back
    const rate = 24000, sec = 0.62, ch = stereo(rate, sec), n = ch[0].length;
    for (const d of ch) {
      const a = unit(band(n, rate, 140, 1100)), b = unit(band(n, rate, 900, 6500));
      for (let i = 0; i < n; i++) { const u = i / n, e = u < 0.82 ? (u / 0.82) ** 3 : (1 - (u - 0.82) / 0.18) ** 2; d[i] = e * (a[i] + b[i] * u * 0.7); }
    }
    return { rate, ch: normalise(ch, 0.17) };
  },
};

// Drops on the rider: polycarbonate visor right at the eyes, helmet shell, tank and fairing below.
// Each is a burst of noise a millisecond long ringing a stiff, heavily damped body.
function drops(sec, perSecond, dense) {
  const rate = 40000, ch = stereo(rate, sec);
  for (let k = 0; k < sec * perSecond; k++) {
    const where = rnd(), big = rnd() ** (dense ? 3.2 : 2), a = 0.12 + big, t = rnd() * sec;
    if (where < 0.5) { // visor
      const f = range(1500, 2700) * (1 - 0.25 * big);
      strike(ch, rate, t, range(-0.5, 0.5), a * 0.85, 0.0004 + 0.0007 * big, [[f, 620, 1.1], [f * 1.63, 900, 0.8], [f * 0.42, 340, 0.8 * big + 0.2]], 0.02);
    } else if (where < 0.82) { // shell, left or right of the ears
      const f = range(420, 760) * (1 - 0.2 * big);
      strike(ch, rate, t, (rnd() < 0.5 ? -1 : 1) * range(0.5, 1), a, 0.0009 + 0.001 * big, [[f, 190, 1.4], [f * 2.3, 330, 0.9], [f * 4.1, 640, 0.5]], 0.04, true, 0.35);
    } else { // tank and fairing: hollow, a little ring
      const f = range(230, 390);
      strike(ch, rate, t, range(-0.3, 0.3), a * 0.9, 0.0013 + 0.001 * big, [[f, 85, 1.6], [f * 1.74, 120, 1.1], [f * 3.05, 190, 0.7], [f * 5.2, 340, 0.4]], 0.07, true, 0.25);
    }
    if (big > 0.35) for (let q = 0; q < 4; q++) strike(ch, rate, t + range(0.01, 0.07), range(-0.7, 0.7), a * range(0.05, 0.2), 0.0004, [[range(2200, 5200), 900, 1]], 0.008); // spatter
  }
  for (const d of ch) filt(d, rate, 'peak', 2600, 0.8, -3);
  return { rate, ch: normalise(ch, 0.11) };
}

// A thin thing standing still while we do not: air torn open, loudest at `peak` seconds, pitch falling as it goes by.
function flyby(sec, peak) {
  const rate = 32000, n = Math.floor(rate * sec), ch = stereo(rate, sec);
  ch.forEach((d, c) => {
    const x = band(n, rate, 150, 9000); let a = 0, b = 0;
    for (let i = 0; i < n; i++) { const t = i / rate - peak - c * 0.0006, f = t < 0 ? 2300 : 620 + 1680 * Math.exp(-t * 34), w = 2 * Math.sin(Math.PI * f / rate); a += w * b; const h = x[i] - a - 0.55 * b; b += w * h; const e = t < 0 ? Math.exp(t * 62) : Math.exp(-t * 19); d[i] = (b + 0.5 * a) * e * Math.min(1, i / 90); }
  });
  stamp(ch, rate, peak - 0.012, 0.12, 0, (x) => 0.5 * Math.min(1, x * 130) * Math.exp(-x * 34) * Math.sin(TAU * 92 * x), false);
  return { rate, ch: normalise(fadeEnd(ch, rate, 0.1), 0.2) };
}
// A vehicle brushed at hundreds of km/h. Starts at the instant the two are side by side: the wall of air it pushes,
// the hole behind it, its tyres and engine falling a fifth in a tenth of a second, and the eddies that follow.
function pass(kind) {
  const rate = 32000, sec = 1.15, n = Math.floor(rate * sec), ch = stereo(rate, sec);
  ch.forEach((d, c) => {
    const low = unit(band(n, rate, 45, 260)), air = band(n, rate, 200, 9000), wake = unit(band(n, rate, 240, 1500)), fl = wander(n, 34, 0, 1.3, 1.5); let a = 0, b = 0, p = 0, p2 = 0; const y = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / rate, drop = 0.56 + 0.62 * Math.exp(-Math.max(0, t - 0.012) * (kind ? 15 : 21)), w = 2 * Math.sin(Math.PI * 2100 * drop / rate);
      a += w * b; const h = air[i] - a - 0.5 * b; b += w * h; p += (kind ? 172 : 236) * drop / rate; p2 += (kind ? 413 : 590) * drop / rate;
      y[i] = (b + 0.6 * a) * Math.min(1, t * 260) * (Math.exp(-t * 9.5) + 0.1 * Math.exp(-t * 3));
      d[i] = Math.min(1, t * 420) * (low[i] * 0.95 * Math.exp(-t * 11) + 1.15 * Math.sin(TAU * (58 * t + 0.9 * (1 - Math.exp(-t * 30)))) * Math.exp(-t * 15)
        + wake[i] * fl[i] * 0.55 * Math.min(1, t * 14) * Math.exp(-t * 4.6) + (Math.tanh(2.4 * Math.sin(TAU * p)) * 0.3 + Math.sin(TAU * p2 + c) * 0.12) * Math.exp(-t * 10));
    }
    unit(y); for (let i = 0; i < n; i++) d[i] += y[i] * 0.85;
  });
  for (const d of ch) { unit(d); drive(d, 0.55); }
  return { rate, ch: normalise(fadeEnd(ch, rate, 0.35), 0.2) };
}
