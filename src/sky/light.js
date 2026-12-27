// Time of day + weather -> every colour and intensity used by sky, fog and lights.
// Values are pre-exposed: the eye adapts here, so emissive lamps of intensity 1..5 look right
// at any hour and renderer.toneMappingExposure can stay at 1.
import { transmittance, createScatter, LUT_H } from './scatter.js';

const D2R = Math.PI / 180;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lum = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

// The route always runs towards -Z; sunrise and sunset happen just right of the road ahead.
export function sunAngles(clock, height = 1) {
  const h = ((clock % 24) + 24) % 24;
  if (h >= 6 && h <= 18.5) {
    const k = Math.sin((Math.PI * (h - 6)) / 12.5);
    return [62 * height * Math.pow(k, 1.45) * D2R, (9 + 80 * k) * D2R]; // lingers low: a long golden hour at both ends
  }
  const k = ((h < 6 ? h + 24 : h) - 18.5) / 11.5;
  return [-45 * Math.sin(Math.PI * k) * D2R, 9 * D2R];
}
export function moonAngles(clock) {
  const h = ((clock % 24) + 24) % 24;
  const k = clamp(((h < 12 ? h + 24 : h) - 18.5) / 11.5, -0.1, 1.1);
  return [(11 + 32 * Math.sin(Math.PI * clamp(k))) * D2R, (-30 + 17 * k) * D2R];
}
const direction = ([e, a], out) => { out[0] = Math.sin(a) * Math.cos(e); out[1] = Math.sin(e); out[2] = -Math.cos(a) * Math.cos(e); return out; };

export function createLight() {
  const sc = createScatter();
  const v = () => [0, 0, 0];
  const L = {
    scatter: sc, uploaded: false, bakeGain: 1, gain: 1,
    sunElev: 0, sunDir: v(), moonDir: v(), lightDir: v(), lightCol: v(), isMoon: false,
    night: 0, stars: 0, sunCol: v(), cloudDir: v(), cloudSun: v(), cloudAmb: v(), cirrus: v(), nightCol: v(), moonCol: v(),
    hemiSky: v(), hemiGround: v(), ground: v(), ambient: 1, dark: 0,
    toward: v(), side: v(), anti: v(), glow: v(), haze: 0, mist: 0,
  };
  const T = v(), T2 = v(), T3 = v(), Td = v(), eS = v();
  let row = 0, baking = null, baked = 99;
  const LUTS = { toward: v(), side: v(), anti: v(), glow: v(), eSky: v() };

  function commit() {
    const info = sc.summarize(baking);
    for (let i = 0; i < 3; i++) {
      LUTS.eSky[i] = info.eSky[i];
      LUTS.toward[i] = info.broad[i]; LUTS.side[i] = info.side[i]; LUTS.anti[i] = info.anti[i];
      LUTS.glow[i] = Math.max(0, info.toward[i] - info.broad[i]);
    }
    baked = baking; baking = null; row = 0;
  }

  // Returns true when the sky tables were rebuilt and must be uploaded again.
  function bake(elev, force) {
    if (baking === null) {
      if (Math.abs(elev - baked) < 0.0004) return false;
      baking = elev; row = 0;
    }
    // time swept from the panel: a table that lags behind the sun makes the twilight pulse, so rebuild it whole (about 1 ms)
    const far = Math.abs(elev - baked) > 0.004;
    if (far && baking !== elev) { baking = elev; row = 0; }
    const n = force || far ? LUT_H : 6;
    for (let i = 0; i < n && row < LUT_H; i++) sc.row(row++, baking);
    if (row < LUT_H) return false;
    commit();
    return true;
  }

  // season: { height, tint }; jump: rebuild the sky at once (teleports only, never while time sweeps)
  function update(clock, w, city, cloudShadow, flash, season, jump) {
    const sun = sunAngles(clock, season.height), elev = sun[0], deg = elev / D2R;
    L.sunElev = elev;
    direction(sun, L.sunDir); direction(moonAngles(clock), L.moonDir);
    const fresh = bake(elev, jump || baked === 99);

    transmittance(0.3, Math.sin(elev), T);
    transmittance(3.5, Math.sin(elev), T2);
    transmittance(9, Math.sin(elev), T3);
    const direct = Math.max(Math.sin(elev), 0);
    let E = 0;
    for (let i = 0; i < 3; i++) eS[i] = LUTS.eSky[i];
    // the eye sees a disc cross the horizon, not a point: average a little above and below, or the exposure snaps at sunset
    let seen = 0;
    if (deg > -2 && deg < 6) { for (let i = -2; i <= 2; i++) { transmittance(0.3, Math.sin(elev + i * 0.45 * D2R), Td); seen += lum(Td) / 5; } } else seen = lum(T);
    E = lum(eS) + seen * (0.45 + 0.55 * direct); // upright surfaces catch a low sun in full
    const Ec = Math.max(E, 1.6e-6);
    const gain = (5 * Math.pow(Ec / 0.9, 0.4)) / Ec;
    L.gain = gain;
    if (fresh) L.bakeGain = gain;

    const night = smooth(-2.5, -9, deg);
    L.night = smooth(0.5, -7, deg);
    const cover = w.cloud, oc = smooth(0.45, 0.95, cover), storm = w.storm || 0;
    L.stars = smooth(-5, -11, deg) * (1 - 0.7 * oc);
    L.dark = clamp(oc * 0.55 + w.rain * 0.5 + storm * 0.6);

    // moonlight and airglow, generous so that night stays playable
    const moonK = night * (1 - 0.75 * oc);
    const mc = [0.62, 0.78, 1.0], nc = [0.0085 + 0.0060 * oc, 0.0165 + 0.0020 * oc, 0.036 - 0.0085 * oc]; // cloud greys the night
    const cg = [1.0, 0.56, 0.27];
    const glowCity = city * night;

    const block = 1 - 0.95 * smooth(0.35, 0.92, cover);
    let eTot = 0;
    // cap by the strongest channel, keeping the hue
    const g1 = Math.min(gain, 6 / Math.max(T[0], 1e-9)), g2 = Math.min(gain, 5 / Math.max(T2[0], 1e-9)), g3 = Math.min(gain, 5 / Math.max(T3[0], 1e-9));
    for (let i = 0; i < 3; i++) {
      const sunIrr = T[i] * g1 * season.tint[i];
      eS[i] = LUTS.eSky[i] * gain;
      L.sunCol[i] = sunIrr;
      L.cloudSun[i] = T2[i] * g2 + mc[i] * 0.55 * smooth(-6, -9, deg);
      L.cirrus[i] = T3[i] * g3 * 0.17 + mc[i] * 0.018 * night;
      L.lightCol[i] = sunIrr * smooth(-0.8, 1.2, deg) * block * cloudShadow;
      eTot += (eS[i] + sunIrr * direct) * [0.2126, 0.7152, 0.0722][i];
    }
    // light left under a closed deck: a noon storm turns dark; with a low sun the eye opens up instead of losing the road
    const raw = eTot * 0.4 * (1 + storm * (0.3 - 0.85 * smooth(6, 30, deg))), floor = (0.60 - 0.12 * storm) * smooth(-10, 2, deg);
    const grey = Math.sqrt(raw * raw + floor * floor);
    const dusk = 0.13 * smooth(1, -5, deg) * smooth(-16, -6, deg); // the last blue light, between sunset and moonrise
    const greyC = [0.93, 1.0, 1.1];
    L.isMoon = deg < -5.5;
    L.lightDir = L.isMoon ? L.moonDir : L.sunDir;
    if (L.isMoon) for (let i = 0; i < 3; i++) L.lightCol[i] = mc[i] * 1.25 * smooth(-5.5, -9, deg) * (1 - 0.5 * oc) * (1 - 0.62 * city) * (1 - 0.45 * (w.wetness || 0)); // street light drowns the moon, and its glint on glass and wet asphalt must not blind
    L.cloudDir = deg < -6 ? L.moonDir : L.sunDir;

    const tw = clamp(1 - oc);
    // a low sun still paints the closed deck: warm where it hides, fading all around
    const low = smooth(14, 2, deg) * smooth(-8, -1, deg), hl = Math.max(lum(LUTS.toward), 1e-9), moonGlow = smooth(-10, -13, deg) * (0.03 + 0.13 * w.fog + 0.03 * w.rain) * (1 - 0.45 * oc);
    const lift = 1.2 + 0.95 * smooth(16, -1, deg); // the eye opens up in the dark
    for (let i = 0; i < 3; i++) {
      L.nightCol[i] = nc[i] * night;
      const amb = eS[i] * tw + grey * greyC[i] * oc + Math.PI * nc[i] * (3.3 + 2.6 * oc) * night + dusk * [0.55, 0.85, 1.45][i] + cg[i] * 0.3 * glowCity;
      L.hemiSky[i] = amb * lift;
      L.cloudAmb[i] = (amb / Math.PI) * 0.95 * (1 + (LUTS.toward[i] / hl - 1) * 0.26 * low * oc) + cg[i] * 0.11 * glowCity * (0.4 + 0.6 * oc);
      const down = amb + L.lightCol[i] * Math.max(L.lightDir[1], 0);
      const alb = [0.19, 0.165, 0.13][i];
      L.hemiGround[i] = down * alb;
      L.ground[i] = (down * alb) / Math.PI;
      L.moonCol[i] = mc[i] * smooth(1, -7, deg);
      const g = (grey * greyC[i] * 0.85) / Math.PI + cg[i] * 0.09 * glowCity + nc[i] * (1.6 + 0.8 * oc) * night;
      const warm = (k) => 1 + (LUTS.toward[i] / hl * (1 + 0.5 * k) - 1) * k * low;
      const f = (c, k) => c * gain * tw + g * oc * warm(k) + (nc[i] * 1.5 * night + cg[i] * 0.05 * glowCity) * tw;
      L.toward[i] = f(LUTS.toward[i], 0.60); L.side[i] = f(LUTS.side[i], 0.26); L.anti[i] = f(LUTS.anti[i], 0.12);
      L.glow[i] = Math.min(LUTS.glow[i] * gain, 4) * tw * (0.9 - 0.5 * oc) + grey * oc * low * 0.10 * LUTS.toward[i] / hl + mc[i] * moonGlow;
    }
    L.ambient = lum(L.hemiSky);
    // lightning lights the air as well as the ground
    if (flash > 0.001) for (let i = 0; i < 3; i++) {
      const f = flash * [0.74, 0.86, 1.1][i];
      L.hemiSky[i] += f * 3.2; L.hemiGround[i] += f * 0.8;
      L.toward[i] += f * 0.42; L.side[i] += f * 0.42; L.anti[i] += f * 0.42;
    }
    L.haze = 0.00019 + 0.00008 * cover + 0.0009 * w.rain + 0.0013 * w.snow + 0.0002 * w.fog + 0.0006 * storm;
    L.mist = 0.0026 * w.fog + 0.010 * w.fog ** 5 + 0.0005 * w.rain;
    return fresh;
  }

  return { L, update, rebuild: () => { baked = 99; baking = null; } };
}
