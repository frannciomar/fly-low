// Physically based sky on the CPU: Rayleigh + Mie + ozone single scattering with a
// multiple-scattering table (after Hillaire 2020). It produces small sky-view tables
// that the dome shader samples, plus the colours of sun, horizon and ambient light, so
// that sky, fog and lights always agree. Radiance is relative to a sun of irradiance 1.
const RG = 6360, RT = 6460;
const BR = [5.802e-3, 13.558e-3, 33.1e-3], HR = 8;
const HAZE = 1.5; // a slightly hazy planet has the better sunrises
const BMS = 3.996e-3 * HAZE, BMA = 4.4e-3 * HAZE, HM = 1.2;
const BO = [0.65e-3, 1.881e-3, 0.085e-3];
export const MIE_G = 0.78;

export const LUT_W = 32, LUT_H = 32;
const N = LUT_W * LUT_H;
const VIEW_STEPS = 18;
const EYE = 0.3; // km

const T_H = 32, T_MU = 256, MU0 = -0.3, MU_R = 1.3;
const tTab = new Float32Array(T_H * T_MU * 3);
const M_H = 8, M_MU = 40;
const msTab = new Float32Array(M_H * M_MU * 3);

const rhoR = (h) => Math.exp(-Math.max(h, 0) / HR);
const rhoM = (h) => Math.exp(-Math.max(h, 0) / HM);
const rhoO = (h) => Math.max(0, 1 - Math.abs(h - 25) / 15);

const toTop = (r, mu) => -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + RT * RT));

function buildTransmittance() {
  const S = 36;
  for (let j = 0; j < T_H; j++) {
    const h = (j / (T_H - 1)) ** 2 * (RT - RG), r = RG + h;
    for (let i = 0; i < T_MU; i++) {
      const mu = MU0 + (i / (T_MU - 1)) * MU_R;
      const L = toTop(r, mu);
      let a = 0, b = 0, c = 0, prev = 0;
      // rays below the horizon cross the densest air and fade out on their own
      const uniform = mu < 0;
      for (let k = 0; k < S; k++) {
        const q = (k + 1) / S, t1 = L * (uniform ? q : q * q), t = (prev + t1) / 2, ds = t1 - prev;
        prev = t1;
        const hh = Math.sqrt(r * r + t * t + 2 * r * mu * t) - RG;
        a += rhoR(hh) * ds; b += rhoM(hh) * ds; c += rhoO(hh) * ds;
      }
      const o = (j * T_MU + i) * 3;
      for (let n = 0; n < 3; n++) tTab[o + n] = Math.exp(-(a * BR[n] + b * (BMS + BMA) + c * BO[n]));
    }
  }
}

function lookup(tab, W, H, fx, fy, out) {
  fx = Math.min(Math.max(fx, 0), W - 1.0001); fy = Math.min(Math.max(fy, 0), H - 1.0001);
  const x = fx | 0, y = fy | 0, u = fx - x, v = fy - y;
  const a = (y * W + x) * 3, b = a + W * 3;
  const p = (1 - u) * (1 - v), q = u * (1 - v), r = (1 - u) * v, s = u * v;
  out[0] = tab[a] * p + tab[a + 3] * q + tab[b] * r + tab[b + 3] * s;
  out[1] = tab[a + 1] * p + tab[a + 4] * q + tab[b + 1] * r + tab[b + 4] * s;
  out[2] = tab[a + 2] * p + tab[a + 5] * q + tab[b + 2] * r + tab[b + 5] * s;
  return out;
}

export function transmittance(h, mu, out) {
  return lookup(tTab, T_MU, T_H, ((mu - MU0) / MU_R) * (T_MU - 1), Math.sqrt(Math.max(h, 0) / (RT - RG)) * (T_H - 1), out);
}
const multi = (h, mu, out) => lookup(msTab, M_MU, M_H, ((mu - MU0) / MU_R) * (M_MU - 1), Math.sqrt(Math.max(h, 0) / (RT - RG)) * (M_H - 1), out);

function buildMultiScattering() {
  const DIRS = 32, S = 14, T = [0, 0, 0], acc = [0, 0, 0], f = [0, 0, 0], tv = [0, 0, 0];
  for (let j = 0; j < M_H; j++) for (let i = 0; i < M_MU; i++) {
    const h = Math.max(0.05, (j / (M_H - 1)) ** 2 * (RT - RG)), r = RG + h;
    const muS = MU0 + (i / (M_MU - 1)) * MU_R, sx = Math.sqrt(1 - Math.min(1, muS * muS));
    acc.fill(0); f.fill(0);
    for (let d = 0; d < DIRS; d++) {
      const cz = 1 - (2 * (d + 0.5)) / DIRS, sz = Math.sqrt(1 - cz * cz), dx = sz * Math.cos(d * 2.399963);
      const disc = r * r * (cz * cz - 1) + RG * RG;
      const ground = cz < 0 && disc > 0;
      const L = ground ? -r * cz - Math.sqrt(disc) : toTop(r, cz);
      tv.fill(1);
      let prev = 0;
      for (let k = 0; k < S; k++) {
        const q = (k + 1) / S, t1 = L * q * q, t = (prev + t1) / 2, ds = t1 - prev;
        prev = t1;
        const rr = Math.sqrt(r * r + t * t + 2 * r * cz * t), hh = rr - RG;
        const mu = (r * muS + t * (cz * muS + dx * sx)) / rr;
        transmittance(hh, mu, T);
        const dr = rhoR(hh), dm = rhoM(hh), dO = rhoO(hh);
        for (let n = 0; n < 3; n++) {
          const sca = BR[n] * dr + BMS * dm, ext = sca + BMA * dm + BO[n] * dO;
          const st = Math.exp(-ext * ds), w = ext > 1e-9 ? (tv[n] * (1 - st)) / ext : 0;
          acc[n] += (sca * T[n] * w) / (4 * Math.PI) / DIRS;
          f[n] += (sca * w) / DIRS;
          tv[n] *= st;
        }
      }
      if (ground) {
        const t = L, mu = (r * muS + t * (cz * muS + dx * sx)) / RG;
        transmittance(0, mu, T);
        for (let n = 0; n < 3; n++) acc[n] += (tv[n] * T[n] * Math.max(mu, 0) * 0.25) / Math.PI / DIRS;
      }
    }
    for (let n = 0; n < 3; n++) msTab[(j * M_MU + i) * 3 + n] = acc[n] / (1 - Math.min(0.95, f[n]));
  }
}

export const phaseMie = (c, g = MIE_G) =>
  ((3 / (8 * Math.PI)) * (1 - g * g) * (1 + c * c)) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * c, 1.5));

export function createScatter() {
  buildTransmittance();
  buildMultiScattering();

  // sky: rgb without Mie phase-dependent part; mie: rgb to be multiplied by phaseMie in the shader
  const sky = new Float32Array(N * 3), mie = new Float32Array(N * 3);
  const T = [0, 0, 0], M = [0, 0, 0];
  const elev = new Float32Array(LUT_H), az = new Float32Array(LUT_W);
  for (let j = 0; j < LUT_H; j++) elev[j] = (Math.PI / 2) * (j / (LUT_H - 1)) ** 2;
  for (let i = 0; i < LUT_W; i++) az[i] = Math.PI * (i / (LUT_W - 1));

  function row(j, sunElev) {
    const e = Math.max(elev[j], 0.004), cz = Math.sin(e), sz = Math.cos(e);
    const sy = Math.sin(sunElev), sx = Math.cos(sunElev), r = RG + EYE;
    const L = Math.min(toTop(r, cz), 900);
    // twilight overhead is bluer than so few scattering orders give
    const tw = Math.min(1, Math.max(0, 0.5 - sunElev * 7)) * Math.min(1, (j / (LUT_H - 1)) * 2.2);
    const k0 = 1 - 0.55 * tw, k1 = 1 + 0.1 * tw, k2 = 1 + 0.25 * tw;
    for (let i = 0; i < LUT_W; i++) {
      const cosT = sz * Math.cos(az[i]) * sx + cz * sy;
      const pr = (3 / (16 * Math.PI)) * (1 + cosT * cosT);
      let tr = 1, tg = 1, tb = 1, prev = 0;
      let r0 = 0, r1 = 0, r2 = 0, m0 = 0, m1 = 0, m2 = 0;
      for (let k = 0; k < VIEW_STEPS; k++) {
        const q = (k + 1) / VIEW_STEPS, t1 = L * q * q, t = (prev + t1) / 2, ds = t1 - prev;
        prev = t1;
        const rr = Math.sqrt(r * r + t * t + 2 * r * cz * t), hh = rr - RG;
        const mu = (r * sy + t * cosT) / rr;
        transmittance(hh, mu, T); multi(hh, mu, M);
        const dr = rhoR(hh), dm = rhoM(hh), dO = rhoO(hh), sm = BMS * dm;
        const a0 = BR[0] * dr, a1 = BR[1] * dr, a2 = BR[2] * dr, am = (BMS + BMA) * dm;
        const x0 = a0 + am + BO[0] * dO + 1e-9, x1 = a1 + am + BO[1] * dO + 1e-9, x2 = a2 + am + BO[2] * dO + 1e-9;
        const s0 = Math.exp(-x0 * ds), s1 = Math.exp(-x1 * ds), s2 = Math.exp(-x2 * ds);
        const w0 = (tr * (1 - s0)) / x0, w1 = (tg * (1 - s1)) / x1, w2 = (tb * (1 - s2)) / x2;
        r0 += (a0 * T[0] * pr + (a0 + sm) * M[0]) * w0;
        r1 += (a1 * T[1] * pr + (a1 + sm) * M[1]) * w1;
        r2 += (a2 * T[2] * pr + (a2 + sm) * M[2]) * w2;
        m0 += sm * T[0] * w0; m1 += sm * T[1] * w1; m2 += sm * T[2] * w2;
        tr *= s0; tg *= s1; tb *= s2;
      }
      const o = (j * LUT_W + i) * 3;
      sky[o] = r0 * k0; sky[o + 1] = r1 * k1; sky[o + 2] = r2 * k2;
      mie[o] = m0; mie[o + 1] = m1; mie[o + 2] = m2;
    }
  }

  // radiance at table cell, Mie phase included
  function cell(i, j, sunElev, out) {
    const o = (j * LUT_W + i) * 3, e = elev[j];
    const p = Math.min(phaseMie(Math.cos(e) * Math.cos(az[i]) * Math.cos(sunElev) + Math.sin(e) * Math.sin(sunElev)), 1.2);
    for (let n = 0; n < 3; n++) out[n] = sky[o + n] + mie[o + n] * p;
    return out;
  }

  // summary after a complete refresh
  const c = [0, 0, 0];
  const info = { eSky: [0, 0, 0], eLum: 0, toward: [0, 0, 0], broad: [0, 0, 0], side: [0, 0, 0], anti: [0, 0, 0], zenith: [0, 0, 0] };
  function summarize(sunElev) {
    info.eSky.fill(0);
    for (let j = 0; j < LUT_H; j++) {
      const e0 = j ? (elev[j - 1] + elev[j]) / 2 : 0, e1 = j < LUT_H - 1 ? (elev[j] + elev[j + 1]) / 2 : Math.PI / 2;
      const w = (Math.sin(e1) ** 2 - Math.sin(e0) ** 2) * Math.PI;
      for (let i = 0; i < LUT_W; i++) {
        cell(i, j, sunElev, c);
        const wi = (w / (LUT_W - 1)) * (i === 0 || i === LUT_W - 1 ? 0.5 : 1);
        for (let n = 0; n < 3; n++) info.eSky[n] += c[n] * wi;
      }
    }
    info.eLum = info.eSky[0] * 0.2126 + info.eSky[1] * 0.7152 + info.eSky[2] * 0.0722;
    const J = 4;
    cell(1, J, sunElev, info.toward); cell(7, J, sunElev, info.broad); cell(LUT_W >> 1, J, sunElev, info.side); cell(LUT_W - 1, J, sunElev, info.anti);
    cell(0, LUT_H - 1, sunElev, info.zenith);
    return info;
  }

  return { sky, mie, row, summarize, info, elev, az };
}
