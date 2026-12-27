// Offline synthesis tools: circular noise and filters (perfectly seamless loops), events, modal bodies.
export const TAU = Math.PI * 2;
let seed = 90210;
export const reseed = (text) => { seed = 2166136261; for (let i = 0; i < text.length; i++) seed = Math.imul(seed ^ text.charCodeAt(i), 16777619) >>> 0; seed ||= 1; };
export const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; };
export const wn = () => rnd() * 2 - 1;
export const range = (a, b) => a + (b - a) * rnd();
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const pick = (a) => a[Math.floor(rnd() * a.length) % a.length];

export function normalise(ch, rms, peak = 0.98) {
  let sum = 0, pk = 1e-9;
  for (const d of ch) for (let i = 0; i < d.length; i++) { const x = d[i]; sum += x * x; if (x > pk) pk = x; else if (-x > pk) pk = -x; }
  const g = Math.min(peak / pk, rms / Math.sqrt(sum / (ch.length * ch[0].length) + 1e-12));
  for (const d of ch) for (let i = 0; i < d.length; i++) d[i] *= g;
  return ch;
}
export const buf = (rate, sec) => new Float32Array(Math.round(rate * sec));
export const stereo = (rate, sec) => [buf(rate, sec), buf(rate, sec)];
export function white(n) { const d = new Float32Array(n); for (let i = 0; i < n; i++) d[i] = wn(); return d; }

// RBJ biquad run in place. circular: the state is warmed up on the end of the loop, so a periodic
// input gives a periodic output and the loop has no seam at all.
export function filt(d, rate, type, f, q = 0.707, db = 0, circular = true) {
  const w = TAU * Math.min(f, rate * 0.47) / rate, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = Math.pow(10, db / 40);
  let b0, b1, b2, a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
  if (type === 'lp') { b0 = b2 = (1 - c) / 2; b1 = 1 - c; }
  else if (type === 'hp') { b0 = b2 = (1 + c) / 2; b1 = -(1 + c); }
  else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; }
  else { b0 = 1 + al * A; b1 = a1; b2 = 1 - al * A; a0 = 1 + al / A; a2 = 1 - al / A; } // peak
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const n = d.length;
  if (circular) for (let i = Math.max(0, n - Math.floor(rate * 0.4)); i < n; i++) { const x = d[i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; }
  for (let i = 0; i < n; i++) { const x = d[i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2 + 1e-20; x2 = x1; x1 = x; y2 = y1; y1 = y; d[i] = y; }
  return d;
}
export const band = (n, rate, lo, hi) => filt(filt(white(n), rate, 'lp', hi), rate, 'hp', lo);
export function mix(d, x, g = 1) { for (let i = 0; i < d.length; i++) d[i] += x[i % x.length] * g; return d; }
export function scale(d, fn) { for (let i = 0; i < d.length; i++) d[i] *= fn(i); return d; }
export function drive(d, g, out = 1 / Math.tanh(g)) { for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * g) * out; return d; }
export function rmsOf(d) { let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i]; return Math.sqrt(s / d.length); }
export const unit = (d) => { const g = 1 / (rmsOf(d) + 1e-9); for (let i = 0; i < d.length; i++) d[i] *= g; return d; };

// Smooth random curve that closes on itself: count control points over n samples.
export function wander(n, count, lo, hi, pow = 1) {
  const p = Array.from({ length: Math.max(3, Math.round(count)) }, () => lo + (hi - lo) * Math.pow(rnd(), pow)), k = p.length / n, d = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i * k, j = Math.floor(x), u = x - j, s = u * u * (3 - 2 * u); d[i] = p[j % p.length] * (1 - s) + p[(j + 1) % p.length] * s; }
  return d;
}

// Adds fn(t, u) for dur seconds at time t0. wrap = keep going round the loop end.
export function stamp(ch, rate, t0, dur, pan, fn, wrap = true) {
  const n = Math.floor(dur * rate), len = ch[0].length, s = Math.floor(t0 * rate);
  const gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4), one = ch.length < 2;
  for (let i = 0; i < n; i++) {
    let j = s + i;
    if (j >= len) { if (!wrap) return; j %= len; }
    const v = fn(i / rate, i / n);
    if (one) ch[0][j] += v; else { ch[0][j] += v * gl; ch[1][j] += v * gr; }
  }
}

// A struck body: exciter noise burst of `hit` seconds through damped modes [freq, decay 1/s, gain].
export function strike(ch, rate, t0, pan, amp, hit, modes, dur, wrap = true, click = 0.5) {
  const n = Math.floor(dur * rate), len = ch[0].length, s = Math.floor(t0 * rate), one = ch.length < 2;
  const gl = one ? amp : amp * Math.cos((pan + 1) * Math.PI / 4), gr = amp * Math.sin((pan + 1) * Math.PI / 4), m = modes.length;
  const c = new Float64Array(m), r2 = new Float64Array(m), g = new Float64Array(m), y1 = new Float64Array(m), y2 = new Float64Array(m);
  for (let k = 0; k < m; k++) {
    const [f, q, a] = modes[k], w = TAU * f / rate, r = Math.exp(-q / rate);
    c[k] = f > rate * 0.46 ? 0 : 2 * r * Math.cos(w); r2[k] = r * r; g[k] = f > rate * 0.46 ? 0 : a * Math.sin(w);
  }
  const kh = Math.exp(-1 / (hit * rate)), norm = 1 / Math.sqrt(hit * rate + 1);
  let env = 1;
  for (let i = 0; i < n; i++) {
    let j = s + i;
    if (j >= len) { if (!wrap) return; j %= len; }
    const x = env * (i === 0 ? 1 : wn()) * norm; env *= kh;
    let y = x * click;
    for (let k = 0; k < m; k++) { const v = c[k] * y1[k] - r2[k] * y2[k] + x * g[k]; y2[k] = y1[k]; y1[k] = v; y += v; }
    y *= Math.min(1, (n - i) / (rate * 0.004));
    ch[0][j] += y * gl; if (!one) ch[1][j] += y * gr;
  }
}

export function echo(ch, rate, seconds, gain) { // circular, stays seamless
  const d = Math.floor(seconds * rate);
  for (const x of ch) {
    const src = x.slice(), n = x.length;
    for (let i = 0; i < n; i++) x[i] += src[(i - d + n) % n] * gain + src[(i - 2 * d + 2 * n) % n] * gain * gain;
  }
}
// Small diffuse space baked into a sound: allpass-like cloud of taps with treble loss. dark = low-pass Hz.
export function space(ch, rate, sec, wet, dark, circular = true) {
  const n = ch[0].length;
  const src = ch.map((d) => filt(d.slice(), rate, 'lp', dark, 0.6, 0, circular));
  const taps = 26;
  for (let k = 0; k < taps; k++) {
    const u = (k + rnd()) / taps, d = Math.floor((0.011 + sec * u * u) * rate), g = wet * Math.exp(-3.2 * u) * (rnd() < 0.5 ? -1 : 1) / Math.sqrt(taps) * 2.2, a = k & 1;
    ch.forEach((x, c) => {
      const s = src[src.length > 1 ? (c + a) & 1 : 0];
      if (circular) for (let i = 0; i < n; i++) x[i] += s[(i - d + n) % n] * g;
      else for (let i = d; i < n; i++) x[i] += s[i - d] * g;
    });
  }
  return ch;
}
export const hann = (u) => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) ** 2);
export const fadeEnd = (ch, rate, sec) => { for (const d of ch) { const n = d.length, k = sec * rate; for (let i = Math.max(0, Math.floor(n - k)); i < n; i++) d[i] *= (n - 1 - i) / k; } return ch; };
