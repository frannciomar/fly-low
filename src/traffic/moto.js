// Motorcycles with riders: a faired road bike and the police tourer.
import { Builder, M, mat, mapped, lerp } from './builder.js';
import { regions, px } from './atlas.js';
import { skin, WHEEL, plateMat } from './cars.js';

const SD = [-1, 1], TAU = Math.PI * 2;
const mirror = (h) => [...h, ...h.slice(0, -1).reverse().map((p) => [-p[0], p[1], p[2]])];
// closed-looking body through half sections: [z, [x, y]...] from the belly to the top centre line
const loft = (b, secs, m) => b.grid(secs.map(([z, ...h]) => mirror(h.map(([x, y, dz = 0]) => [x, y, z + dz]))), typeof m === 'function' ? m : () => m, (i) => { const h = secs[i].slice(1); return [0, (h[0][1] + h[h.length - 1][1]) / 2, lerp(secs[i][0], secs[secs.length >> 1][0], 0.15)]; });
const sub4 = (n, a0, a1, b0, b1) => { const R = regions[n]; return [lerp(R[0], R[2], a0), lerp(R[1], R[3], b0), lerp(R[0], R[2], a1), lerp(R[1], R[3], b1)]; };

// atlas art: left half = fairing side, right half = pannier
export const motoPaints = [['moto', null, (p) => {
  const [x, y, w, h] = px.moto, { g, m } = p, k = w / 2; g.save(); g.translate(x, y); m.save(); m.translate(x, y);
  const blue = '#123a9c', deep = '#0a2468', yellow = '#d8c21a', T = (s, cx, cy, size, c) => { g.fillStyle = c; g.font = `900 ${size}px "Helvetica Neue", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, cx, cy, k - 40); };
  const G = g.createLinearGradient(0, h * 0.3, 0, h * 0.72); G.addColorStop(0, blue); G.addColorStop(1, deep); g.fillStyle = G; g.beginPath(); g.moveTo(0, h * 0.34); g.lineTo(k, h * 0.2); g.lineTo(k, h * 0.62); g.lineTo(0, h * 0.7); g.fill();
  for (let j = 0; j < 2; j++) for (let i = 0; i < 14; i++) { g.fillStyle = (i + j) % 2 ? deep : yellow; g.fillRect(i * k / 14, h * 0.74 + j * h * 0.1, k / 14 + 1, h * 0.1 + 1); }
  T('POLICE', k * 0.5, h * 0.46, 82, '#fff');
  g.translate(k, 0); g.fillStyle = blue; g.fillRect(0, h * 0.24, k, h * 0.4); T('POLICE', k * 0.5, h * 0.45, 86, '#fff'); for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? deep : yellow; g.fillRect(i * k / 12, h * 0.7, k / 12 + 1, h * 0.16); }
  g.restore(); m.restore();
}]];

function wheel(b, z, r, w, front, face) { for (const s of SD) b.wheel4(s, s * w / 2, z, r, w / 2, face, front, { rim: 0.72, dish: 0.03, round: true }); }

// part: 0 machine and rider, 1 machine alone, 2 rider alone (they separate when a pursuer crashes)
function bike(lod, cop, part = 0) {
  const b = new Builder(lod), r = 0.315, zf = -0.74, zr = 0.72, fine = lod < 1, near = lod < 2;
  const cloth = cop ? mat('#1a2030', 0.75) : mat('#24272d', 0.6), leg = cop ? mat('#141a28', 0.8) : mat('#1b2230', 0.85), boot = mat('#0b0b0c', 0.45), glove = mat('#101012', 0.6), vest = mat('#c8e01a', 0.6), tape = mat('#d4d8da', 0.35, 0.3), seat = mat('#121314', 0.75), fork = mat(cop ? '#9ba0a6' : '#b08a3a', 0.3, 0.8), spring = mat('#8c1414', 0.4, 0.2);
  const text = (R, a0, a1, y0, y1) => mapped(M.skin, { region: R, a0, a1, y0, y1 });
  skin('moto', null, motoPaints[0][2]);
  if (part < 2) {
  wheel(b, zf, r, 0.125, true, WHEEL[cop ? 1 : 4]); wheel(b, zr, r, 0.19, false, WHEEL[cop ? 1 : 4]);

  // ---- steering group: fork, mudguard, calipers, bar
  b.spin = [r, zf, 5, 0];
  for (const s of SD) { b.tube([s * 0.095, r, zf], [s * 0.1, 0.62, -0.62], 0.027, 0.03, M.dark, 8); b.tube([s * 0.1, 0.6, -0.627], [s * 0.1, 0.98, -0.485], 0.024, 0.024, fork, 8); if (fine) b.box(s * 0.066, s * 0.09, r + 0.06, r + 0.17, zf + 0.05, zf + 0.13, M.trim, 0.008); }
  b.grid(Array.from({ length: fine ? 9 : 5 }, (_, i, n = fine ? 8 : 4) => { const a = lerp(-0.62, 0.95, i / n), q = 1.075, X = 0.075 * (1 - 0.35 * Math.abs(i / n - 0.45)); return [[-X * 1.12, 0.9], [-X, 1], [0, 1.035], [X, 1], [X * 1.12, 0.9]].map(([x, k]) => [x, r + Math.cos(a) * r * q * k, zf - Math.sin(-a) * r * q * k]); }), () => M.paint, () => [0, r, zf]);
  b.spin = [0, 0, 0, 0];

  // ---- nose fairing: beak, lamp band, shoulders
  const top = cop ? 0.03 : 0, wd = cop ? 1.16 : 1;
  loft(b, [
    [-1.027, [0, 0.862], [0.002, 0.862], [0.003, 0.863], [0.002, 0.864], [0.001, 0.865], [0, 0.865]],
    [-1.02, [0, 0.83], [0.02 * wd, 0.835], [0.035 * wd, 0.855], [0.03 * wd, 0.875], [0.015, 0.89], [0, 0.893]],
    [-0.97, [0, 0.765], [0.06 * wd, 0.79], [0.1 * wd, 0.845], [0.095 * wd, 0.895], [0.055 * wd, 0.93], [0, 0.94]],
    [-0.86, [0, 0.72], [0.11 * wd, 0.755], [0.175 * wd, 0.85], [0.165 * wd, 0.93], [0.1 * wd, 0.985], [0, 1.0 + top]],
    [-0.72, [0, 0.72], [0.14 * wd, 0.75], [0.215 * wd, 0.88], [0.205 * wd, 0.97], [0.13 * wd, 1.03], [0, 1.045 + top]],
    [-0.55, [0, 0.74], [0.15 * wd, 0.76], [0.235 * wd, 0.9], [0.225 * wd, 0.99], [0.15 * wd, 1.04], [0, 1.05 + top]],
  ], (i, j) => { const k = Math.min(j, 9 - j); return i === 2 && k === 2 ? M.head : (i === 1 || i === 2) && (k === 1 || k === 2) ? M.gloss : k === 0 ? M.trim : M.paint; });
  if (near) b.grid([[[-0.16, 0.76, -0.55], [0.16, 0.76, -0.55]], [[-0.16, 1.05, -0.55], [0.16, 1.05, -0.55]]], () => M.trim, () => [0, 0.9, -0.8], true); // instrument side
  { // screen
    const h = cop ? 0.34 : 0.17, W = cop ? 0.2 : 0.15, n = fine ? 5 : 2;
    b.grid(Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return Array.from({ length: 7 }, (_, j) => { const u = j / 3 - 1; return [u * W * (1 - 0.35 * t * t), 0.985 + top + h * t - 0.05 * u * u * (1 - t), -0.8 + (cop ? 0.24 : 0.3) * t + 0.12 * u * u]; }); }), () => M.glass, () => [0, 1.0, -0.4]);
  }
  // side panels: outer skin plus dark inner face
  const PF = [[-0.74, 0.72, 0.9], [-0.6, 0.5, 0.95], [-0.42, 0.36, 0.97], [-0.2, 0.3, 0.9], [0.0, 0.29, 0.78], [0.16, 0.32, 0.6]], sideM = cop ? text(sub4('moto', 0, 0.5, 0, 1), -0.74, 0.0, 0.3, 0.97) : M.paint;
  for (const s of SD) {
    const X = (z, y) => 0.232 * wd - 0.06 * Math.max(0, (0.55 - y) / 0.25) ** 2 * 1 - 0.05 * Math.max(0, (-z - 0.45) / 0.3) ** 2 - 0.02 * Math.max(0, z) + 0.012 * Math.sin((y - 0.3) * 9);
    const P = (o) => PF.map(([z, a, c]) => Array.from({ length: 7 }, (_, j) => { const y = lerp(a, c, j / 6); return [s * (X(z, y) - o), y, z]; }));
    b.grid(P(0), cop ? () => sideM : (i, j) => (i > 0 && i < 4 && j === 3 ? M.gloss : j < 1 ? M.trim : M.paint), () => [0, 0.6, -0.3]); if (near) b.grid(P(0.014), () => M.under, () => [s * 2, 0.6, -0.3]);
  }
  // ---- engine, radiator, frame
  b.box(-0.17, 0.17, 0.27, 0.62, -0.34, 0.24, M.dark, 0.04); if (near) { b.box(-0.18, 0.18, 0.42, 0.78, -0.5, -0.44, M.under); b.tube([-0.2, 0.42, 0.06], [0.2, 0.42, 0.06], 0.1, 0.1, M.steel, 14); for (const s of SD) b.sweep([[s * 0.14, 0.88, -0.42], [s * 0.165, 0.78, -0.12], [s * 0.15, 0.52, 0.22]], [0.03, 0.035, 0.035], M.steel, 8, 2); }
  loft(b, [[-0.36, [0, 0.27], [0.1, 0.28], [0.14, 0.33], [0, 0.35]], [-0.1, [0, 0.215], [0.12, 0.23], [0.17, 0.32], [0, 0.34]], [0.26, [0, 0.24], [0.1, 0.25], [0.14, 0.31], [0, 0.33]]], cop ? M.trim : M.paint);
  // ---- tank and seat
  loft(b, [[-0.5, [0.1, 0.9], [0.15, 0.95], [0.1, 1.0], [0, 1.01]], [-0.36, [0.17, 0.82], [0.215, 0.93], [0.15, 1.035], [0, 1.06]], [-0.18, [0.19, 0.78], [0.225, 0.92], [0.155, 1.045], [0, 1.075]], [0.0, [0.17, 0.76], [0.175, 0.89], [0.12, 0.99], [0, 1.02]], [0.14, [0.12, 0.76], [0.13, 0.83], [0.09, 0.885], [0, 0.9]]], (i, j) => (Math.min(j, 5 - j) === 0 ? M.trim : M.paint));
  if (fine) b.tube([0, 1.066, -0.24], [0, 1.083, -0.235], 0.035, 0.03, M.dark, 12);
  loft(b, [[0.08, [0.1, 0.78], [0.125, 0.83], [0.08, 0.875], [0, 0.88]], [0.28, [0.13, 0.78], [0.16, 0.83], [0.12, 0.865], [0, 0.865]], [0.46, [0.12, 0.8], [0.145, 0.86], [0.1, 0.9], [0, 0.9]], [0.5, [0.1, 0.82], [0.125, 0.885], [0.085, 0.94], [0, 0.945]], [0.86, [0.06, 0.92], [0.085, 0.95], [0.06, 0.985], [0, 0.99]]], seat);
  loft(b, [[0.12, [0, 0.62], [0.12, 0.66], [0.14, 0.74], [0.12, 0.81], [0, 0.82]], [0.45, [0, 0.72], [0.13, 0.75], [0.155, 0.81], [0.13, 0.86], [0, 0.87]], [0.75, [0, 0.82], [0.1, 0.835], [0.13, 0.88], [0.1, 0.935], [0, 0.95]], [1.0, [0, 0.93], [0.06, 0.935], [0.085, 0.965], [0.055, 1.0], [0, 1.005]], [1.05, [0, 0.96], [0.03, 0.962], [0.045, 0.97], [0.03, 0.985], [0, 0.99]]], (i, j) => (i === 3 ? M.tail : Math.min(j, 7 - j) === 0 ? M.trim : M.paint));
  // ---- rear: swingarm, chain, hugger, tail tidy, exhaust
  for (const s of SD) b.sweep([[s * 0.15, 0.46, 0.2], [s * 0.15, 0.42, 0.45], [s * 0.125, r, zr]], [[0.045, 0.03], [0.04, 0.025], [0.035, 0.025]], M.alloy, 8, 2);
  if (near) { b.tube([0, 0.4, 0.3], [0.0, 0.72, 0.42], 0.03, 0.03, spring, 8);
    b.grid(Array.from({ length: 6 }, (_, i) => { const a = lerp(-0.9, 0.35, i / 5), q = r * 1.09; return [[-0.105, 0.92], [-0.09, 1], [0, 1.03], [0.09, 1], [0.105, 0.92]].map(([x, k]) => [x, r + Math.cos(a) * q * k, zr + Math.sin(a) * q * k]); }), () => M.trim, () => [0, r, zr]); }
  b.sweep([[0, 0.9, 0.86], [0, 0.78, 0.98], [0, 0.66, 1.05]], [[0.05, 0.02], [0.04, 0.015], [0.06, 0.015]], M.trim, 6, 2);
  { const m = plateMat(); m.map.a0 = -0.1; m.map.a1 = 0.1; m.map.y0 = 0.6; m.map.y1 = 0.72; b.plate(0, 0.66, 1.078, 0.2, 0.115, m, 1); b.box(-0.105, 0.105, 0.595, 0.725, 1.055, 1.074, M.trim); }
  const ex = cop ? SD : [1]; for (const s of ex) { b.sweep([[s * 0.1, 0.3, -0.1], [s * 0.15, 0.3, 0.2], [s * 0.19, 0.38, 0.4], [s * 0.205, 0.47, 0.58]], [0.03, 0.032, 0.034, 0.036], M.steel, 8, 2); b.sweep([[s * 0.205, 0.46, 0.54], [s * 0.21, 0.5, 0.64], [s * 0.215, 0.56, 0.86], [s * 0.215, 0.57, 0.9]], [[0.045, 0.05], [0.055, 0.07], [0.055, 0.075], [0.045, 0.062]], M.alloy, 10, 2); b.tube([s * 0.215, 0.572, 0.9], [s * 0.215, 0.576, 0.912], 0.034, 0.034, M.under, 10); }
  // ---- controls, mirrors, indicators
  const by = cop ? 1.08 : 1.0, bx = cop ? 0.36 : 0.32;
  for (const s of SD) {
    b.sweep([[s * 0.08, 0.99, -0.49], [s * 0.2, by, -0.47], [s * bx, by - 0.01, -0.41]], [0.014, 0.014, 0.017], M.trim, 6, 2);
    if (near) { b.sweep([[s * 0.2, 1.0, -0.6], [s * 0.3, 1.09, -0.62], [s * 0.35, 1.13, -0.6]], [0.01, 0.009, 0.009], M.trim, 5, 2); b.blob([s * 0.37, 1.15, -0.6], [0.075, 0.042, 0.03], M.trim, 10, 6, 0.7); b.grid([[[s * 0.305, 1.115, -0.565], [s * 0.435, 1.125, -0.565]], [[s * 0.305, 1.18, -0.568], [s * 0.435, 1.18, -0.568]]], () => M.mirror, () => [s * 0.37, 1.15, -1], true); }
    if (near) { const m = s < 0 ? M.indL : M.indR; b.blob([s * 0.235 * wd, 0.92, -0.74], [0.03, 0.018, 0.045], m, 8, 5, 0.8); b.blob([s * 0.13, 0.86, 0.98], [0.045, 0.016, 0.022], m, 8, 5, 0.8); }
    if (fine) b.box(s * 0.16, s * 0.27, 0.41, 0.435, 0.2, 0.26, M.alloy, 0.006);
  }

  }
  // ---- rider: limbs are swept tubes so knees and elbows bend smoothly
  const by = cop ? 1.08 : 1.0, bx = cop ? 0.36 : 0.32, up = cop ? 0.05 : 0, H = [0, 0.93, 0.32], Sh = [0.19, 1.4 + up, cop ? 0.04 : -0.05];
  if (part !== 1) {
  const torso = [[H[1] - 0.03, 0.34, 0.15, 0.12], [1.02, 0.315, 0.155, 0.125], [1.16 + up * 0.5, cop ? 0.25 : 0.2, 0.16, 0.12], [1.3 + up, cop ? 0.14 : 0.07, 0.19, 0.13], [1.4 + up, cop ? 0.07 : -0.03, 0.2, 0.115], [1.47 + up, cop ? 0.035 : -0.07, 0.12, 0.085], [1.51 + up, cop ? 0.02 : -0.09, 0.06, 0.06]], N = fine ? 16 : 10;
  b.grid(torso.map(([y, z, w, d]) => Array.from({ length: N + 1 }, (_, i) => { const a = (i % N) / N * TAU, c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.abs(c) ** 0.8 * w, y + s * d * (cop ? 0.2 : 0.5), z + Math.sign(s) * Math.abs(s) ** 0.85 * d]; })), cop ? (i) => (i === 0 ? cloth : i === 2 ? tape : i < 5 ? vest : cloth) : (i) => (i === 3 ? M.paintDark : cloth), (i) => [0, torso[i][0], torso[i][1]]);
  if (!cop && fine) b.blob([0, 1.375, 0.115], [0.1, 0.12, 0.06], cloth, 12, 8, 0.8); // back protector hump
  if (cop && fine) { b.box(0.08, 0.14, 1.36, 1.46, 0.145, 0.18, M.trim, 0.01); b.tube([0.11, 1.45, 0.165], [0.11, 1.53, 0.165], 0.006, 0.005, M.trim, 5); }
  for (const s of SD) {
    b.sweep([[s * 0.09, H[1], 0.34], [s * 0.17, 0.92, 0.14], [s * 0.245, 0.82, -0.08], [s * 0.25, 0.68, 0.0], [s * 0.215, 0.5, 0.17], [s * 0.2, 0.42, 0.24]], [[0.1, 0.09], [0.088, 0.092], [0.07, 0.072], [0.064, 0.07], [0.052, 0.062], [0.045, 0.05]], leg, 12, 3);
    b.sweep([[s * 0.205, 0.56, 0.12], [s * 0.2, 0.43, 0.235], [s * 0.2, 0.38, 0.22], [s * 0.2, 0.36, 0.11], [s * 0.2, 0.36, 0.04]], [[0.055, 0.06], [0.05, 0.055], [0.045, 0.05], [0.045, 0.034], [0.03, 0.02]], boot, 10, 2);
    const el = cop ? [s * 0.33, 1.2, -0.14] : [s * 0.335, 1.15, -0.17], hd = [s * (bx - 0.02), by + 0.015, -0.42];
    b.sweep([[s * 0.13, Sh[1] + 0.005, Sh[2]], [s * 0.215, Sh[1] - 0.02, Sh[2] - 0.02], [s * 0.29, lerp(Sh[1], el[1], 0.5), lerp(Sh[2], el[2], 0.5)], el, [lerp(el[0], hd[0], 0.5), lerp(el[1], hd[1], 0.5) + 0.01, lerp(el[2], hd[2], 0.5)], hd], [0.07, 0.077, 0.06, 0.052, 0.045, 0.034], cop ? (p, i) => (i < 6 ? vest : cloth) : cloth, 10, 3);
    b.blob([hd[0], hd[1], hd[2]], [0.052, 0.042, 0.05], glove, 10, 6, 0.8);
    if (!cop && fine) b.ellipsoid([s * 0.262, 0.815, -0.09], [0.055, 0.075, 0.07], M.paintDark, 10, 6);
  }
  // helmet: shell, visor patch, chin vent, collar
  const hc = [0, 1.645 + up, cop ? -0.03 : -0.15], hr = [0.128, 0.142, 0.16], tilt = cop ? 0 : 0.12, ST = fine ? 20 : 12;
  const pt = (az, el, k) => { const c = Math.cos(el), x = Math.sin(az) * c * hr[0] * k, y = Math.sin(el) * hr[1] * k, z = -Math.cos(az) * c * hr[2] * k; const drop = y < 0 && z < 0 ? -0.018 * Math.min(1, -y / 0.06) : 0; return [hc[0] + x, hc[1] + y * Math.cos(tilt) - z * Math.sin(tilt) * 0.6, hc[2] + z + y * tilt + drop]; };
  b.grid(Array.from({ length: (fine ? 12 : 7) + 1 }, (_, i, n = fine ? 12 : 7) => Array.from({ length: ST + 1 }, (_, j) => pt((j % ST) / ST * TAU, lerp(-1.1, Math.PI / 2 - 0.001, i / n), 1))), () => M.paint, () => hc);
  b.grid(Array.from({ length: 5 }, (_, i) => Array.from({ length: 11 }, (_, j) => { const u = j / 5 - 1; return pt(u * 1.25, lerp(-0.12, 0.52, i / 4) - (0.1 * u * u) * (i - 2) / 2, 1.022); })), () => M.gloss, () => hc);
  if (fine) { b.grid(Array.from({ length: 3 }, (_, i) => Array.from({ length: 5 }, (_, j) => pt((j / 2 - 1) * 0.4, lerp(-0.62, -0.4, i / 2), 1.02))), () => M.trim, () => hc); if (!cop) b.grid(Array.from({ length: 6 }, (_, i) => [-0.16, 0, 0.16].map((x) => { const e = lerp(0.65, 2.7, i / 5), c = Math.cos(e); return [x * 0.6 * hr[0] / 0.128, hc[1] + Math.sin(e) * hr[1] * 1.012 + c * hr[2] * 0.07, hc[2] - c * hr[2] * 1.012 + Math.sin(e) * 0.017]; })), () => M.white, () => hc); }
  b.tube([0, 1.47 + up, hc[2] + 0.06], [0, 1.57 + up, hc[2] + 0.03], 0.075, 0.07, cloth, 10, false);

  }
  if (cop && part < 2) { // panniers, top case, beacon mast, front strobes, crash bars
    const pan = text(sub4('moto', 0.5, 1, 0.08, 0.86), 0.475, 0.905, 0.5, 0.78);
    for (const s of SD) {
      b.box(s * 0.19, s * 0.385, 0.45, 0.83, 0.43, 0.95, M.paint, 0.045); b.grid([[[s * 0.388, 0.5, 0.48], [s * 0.388, 0.78, 0.48]], [[s * 0.388, 0.5, 0.9], [s * 0.388, 0.78, 0.9]]], () => pan, () => [0, 0.6, 0.7], true); b.plate(s * 0.29, 0.58, 0.955, 0.12, 0.05, M.tail, 1);
      if (near) b.sweep([[s * 0.17, 0.74, -0.3], [s * 0.33, 0.66, -0.33], [s * 0.34, 0.45, -0.31], [s * 0.17, 0.33, -0.27]], [0.015, 0.016, 0.016, 0.015], M.chrome, 7, 3);
      b.box(s * 0.05, s * 0.13, 0.955, 0.995, -0.93 + 0.0, -0.885, s < 0 ? M.red : M.blue, 0.01); b.blob([s * 0.27, 0.99, -0.68], [0.032, 0.026, 0.03], s < 0 ? M.red : M.blue, 8, 6, 0.8);
      b.box(s * 0.14, s * 0.24, 1.0, 1.05, 0.955, 0.975, s < 0 ? M.red : M.blue, 0.01);
    }
    b.box(-0.19, 0.19, 0.99, 1.17, 0.62, 0.95, M.paint, 0.045); b.plate(0, 1.08, 0.953, 0.3, 0.1, mapped(M.skin, { axis: 'x', region: sub4('moto', 0.5, 1, 0.36, 0.76), a0: -0.15, a1: 0.15, y0: 1.03, y1: 1.13 }), 1);
    b.tube([0.16, 1.1, 0.93], [0.17, 1.6, 0.98], 0.011, 0.009, M.chrome, 6); b.tube([0.17, 1.6, 0.98], [0.17, 1.63, 0.98], 0.045, 0.045, M.trim, 10); b.tube([0.17, 1.63, 0.98], [0.17, 1.72, 0.98], 0.042, 0.036, M.blue, 10);
  }
  return { geo: b.build(), L: 2.16, W: cop ? 0.84 : 0.76, wb: zr - zf, r, H: 1.8 + up, head: [0, 0.87, -1.02], tail: [0, 0.97, 1.05], ax: zf, bar: cop ? [0.17, 1.68, 0.98] : undefined };
}
export const moto = (lod) => bike(lod, false);
export const policeMoto = (lod) => bike(lod, true);
export const fallenBike = () => bike(1, true, 1), officer = () => bike(1, true, 2);
