// Trucks, trailers and the city bus.
import { Builder, M, mat, mapped, lerp, clamp } from './builder.js';
import { surface, curve } from './surface.js';
import { regions, round, rect, ell } from './atlas.js';
import { skin, WHEEL, plateMat, INK, crease, mesh, inside, eye } from './cars.js';

const { GLASS, FRIT, BLACK, GLOSS, CHROME, LENS, DRL, BEAM, RED, DEEP, AMBER, REV } = INK, no = (o) => ({ ...o, mk: false });
const SD = [-1, 1];
const plate = (b, y, z, d) => { const m = plateMat(); m.map.y0 = y - 0.06; m.map.y1 = y + 0.06; b.plate(0, y, z, 0.5, 0.115, m, d); };
const flat = (region, z0, z1, y0, y1) => mapped(M.skin, { region: regions[region], a0: z0, a1: z1, y0, y1 });
const rearDoors = (x, y0, y1) => mapped(M.skin, { axis: 'x', region: regions.doors, a0: -x, a1: x, y0, y1 });
// tail lamp cluster of a commercial vehicle
function cluster(b, x, y, z, w = 0.4) { for (const s of SD) { b.box(s * x - w / 2 - 0.015, s * x + w / 2 + 0.015, y - 0.075, y + 0.075, z - 0.05, z, M.trim, 0.01); b.box(s * (x - w * 0.28) - w * 0.2, s * (x - w * 0.28) + w * 0.2, y - 0.055, y + 0.055, z, z + 0.012, M.tail); b.box(s * (x + w * 0.14) - w * 0.1, s * (x + w * 0.14) + w * 0.1, y - 0.055, y + 0.055, z, z + 0.012, s > 0 ? M.indR : M.indL); b.box(s * (x + w * 0.36) - w * 0.09, s * (x + w * 0.36) + w * 0.09, y - 0.055, y + 0.055, z, z + 0.012, M.tail); } }
const flaps = (b, x, z, w, y1, h = 0.42) => { for (const s of SD) b.box(s * x - w / 2, s * x + w / 2, y1 - h, y1, z, z + 0.018, M.trim); };

// ---- cab over engine --------------------------------------------------------------------------------
function cab(b, o) {
  const { z0, len, W, H, r } = o, zs = z0 + o.ax, R = r + 0.075, a = { z: zs, r, R, d: 0.42 }, hw = W / 2, k = H / 3.5;
  const nose = curve([[0.3, 0.1], [0.42, 0.02], [0.6, 0], [1.5 * k, 0.01], [1.75 * k, 0.05], [2.65 * k, 0.24], [3.1 * k, 0.38], [3.5 * k, 0.62]]);
  const S = surface({
    region: regions[o.skin], vmin: 0.28, vmax: H + 0.16, capK: 0.12, zf: (y) => z0 + nose(y), zr: z0 + len, lf: Math.min(0.34, o.ax - R - 0.04), lr: 0.1, ef: 0.66, er: 0.5,
    hw: (z, y) => hw - 0.012 - 0.05 * clamp((0.5 - y) / 0.2, 0, 1) ** 2 - 0.05 * clamp((y - 1.7 * k) / (1.8 * k), 0, 1) - 0.06 * clamp((zs - R - z) / 0.6, 0, 1) ** 2 - 0.05 * clamp((y - H + 0.5) / 0.5, 0, 1) ** 2,
    y0: (z) => 0.32 + (z > zs ? 0.28 : 0) * clamp((z - zs) / 0.4, 0, 1), y1: (z) => H - 0.1 * clamp(1 - (z - z0) / 1.2, 0, 1) ** 2, crown: 0.05, re: 0.13, arches: [a], ns: 5, nf: 9, nr: 5, yref: 1.2, shear: Math.max(0.3, o.ax - R - 0.36), zs: [z0 + len * 0.8], lip: M.trim,
    rows: [[0, 0.06, 0.14, 0.24, 0.36, 0.48, 0.6, 0.72, 0.86, 1, 1.4, 1.75, 1.95], [0, 0.2, 0.42, 0.62, 0.85, 1, 1.8], [0, 0.45, 1, 1.8]],
  });
  S.yref = 1.2;
  skin(o.skin, S, (p) => {
    const U = S.U, y1 = 1.72 * k, y2 = 2.62 * k, bump = 0.86 * k;
    p.shade('at', 0, 0.3, U, 1.1, [0, 0.4]); p.shade('at', 0, 0.3, U, 0.8, [0, 0.4], true, '88,76,62');
    p.fill('at', rect(-0.1, 0.2, U, 0.46), BLACK); p.fill('side', ell(zs, r, R + 0.09, R + 0.09, 40), BLACK);
    // windscreen and black mask
    const uA = S.front(hw * 0.93, 2)[0]; p.fill('at', round([[-0.1, y1 - 0.06], [uA + 0.02, y1 - 0.02], [uA - 0.02, y2 + 0.05], [-0.1, y2 + 0.07]], 0.05), FRIT); p.fill('at', round([[-0.1, y1], [uA - 0.03, y1 + 0.03], [uA - 0.06, y2], [-0.1, y2 + 0.02]], 0.05), GLASS);
    p.fill('front', rect(0.3, y1 + 0.02, 0.86, y1 + 0.42 * k, 0.06), no({ c: '#29333a', a: 0.6 })); p.fill('front', rect(0.44, y1 + 0.38 * k, 0.72, y1 + 0.6 * k, 0.05), no({ c: '#29333a', a: 0.6 }));
    // grille: stacked blades between lamps
    const g0 = bump + 0.05, g1 = y1 - 0.2, Gp = round([[-0.1, g0], [0.78, g0], [0.86, g1 - 0.1], [0.8, g1], [-0.1, g1]], 0.05);
    p.fill('front', Gp, BLACK); inside(p, 'front', Gp, () => { const n = 5, d = (g1 - g0) / n; for (let i = 0; i < n; i++) { const y = g0 + d * (i + 0.5); p.line('front', [[-0.1, y], [0.9, y]], d * 0.42, { c: ['#6a7076', '#1e2124'], k: 0.5, cap: 'butt' }); p.line('front', [[-0.1, y + d * 0.2], [0.9, y + d * 0.2]], d * 0.07, { c: '#c4c9cd', k: 0.5, cap: 'butt' }); } });
    p.gap('at', [[-0.1, y1 - 0.13], [uA + 0.1, y1 - 0.11]], 0.01); p.gap('at', [[-0.1, bump + 0.01], [1.2, bump + 0.01], [1.42, bump + 0.1]], 0.012);
    // lamps in the bumper
    const L = round([[0.66, 0.54 * k + 0.02], [1.16, 0.56 * k + 0.02], [1.34, 0.64 * k + 0.02], [1.32, bump - 0.04], [0.68, bump - 0.05]], 0.04);
    p.fill('at', L, LENS); inside(p, 'at', L, () => { eye(p, 0.82, 0.68 * k + 0.01, 0.055 * k); eye(p, 0.99, 0.68 * k + 0.01, 0.055 * k); p.line('at', [[0.7, bump - 0.075], [1.3, bump - 0.065]], 0.022, DRL); p.fill('at', rect(1.14, 0.6 * k, 1.27, bump - 0.1, 0.02), AMBER); });
    p.fill('front', round([[-0.1, 0.4], [0.56, 0.4], [0.6, 0.6 * k], [-0.1, 0.6 * k]], 0.03), BLACK); mesh(p, 'front', -0.1, 0.42, 0.56, 0.58 * k, 'mesh', 0.05); p.fill('at', ell(0.92, 0.42, 0.055, 0.045), { c: '#cfd6da', k: 0.5 });
    // door, side window, steps
    const d0 = zs - R * 0.35, d1 = z0 + Math.min(len - 0.35, o.ax + R + 0.12), za = (y) => S.zf(y) + S.lf(y) + 0.1;
    p.gap('side', [[za(y2) - 0.02, y2 + 0.08], [za(1.2), 1.3 * k], [za(1.2) + 0.02, r + R + 0.13], [d1, r + R + 0.13], [d1, y2 + 0.08], [za(y2) - 0.02, y2 + 0.08]], 0.01);
    const Wd = round([[za(y1 - 0.02), y1 - 0.1], [za(y1 - 0.02) + 0.36, y1 - 0.02], [d1 - 0.08, y1 - 0.02], [d1 - 0.08, y2], [za(y2) + 0.03, y2]], 0.05); p.fill('side', Wd, GLOSS); p.fill('side', round([[za(y1) + 0.04, y1 - 0.06], [za(y1) + 0.38, y1 + 0.02], [d1 - 0.12, y1 + 0.02], [d1 - 0.12, y2 - 0.04], [za(y2) + 0.08, y2 - 0.04]], 0.04), GLASS);
    p.fill('side', rect(d1 - 0.5, y1 + 0.02, d1 - 0.2, y1 + 0.4 * k, 0.06), no({ c: '#29333a', a: 0.6 }));
    p.fill('side', rect(d1 - 0.24, y1 - 0.24, d1 - 0.05, y1 - 0.19, 0.015), GLOSS); if (len > 2.1) p.gap('side', [[d1 + 0.14, y1 + 0.1], [d1 + 0.14, 0.7]], 0.008);
    for (const y of [0.36, 0.62]) p.fill('side', rect(z0 + 0.3, y, zs - R - 0.03, y + 0.05, 0.01), { c: '#3a3e42', k: 0.3 });
    crease(p, 'side', [[z0 + 0.4, 1.42 * k], [z0 + len, 1.46 * k]], 0.05, 0.22); p.fill('at', rect(uA + 0.05, 1.42 * k, uA + 0.2, 1.46 * k, 0.01), AMBER);
    p.fill('rear', rect(-0.1, 1.9 * k, 0.6, 2.4 * k, 0.05), GLASS);
    if (o.stripe) p.fill('side', [[z0 + 0.9, H - 0.5], [z0 + len + 0.1, H - 0.95], [z0 + len + 0.1, H - 0.75], [z0 + 1.25, H - 0.42]], { c: '#ffffff', k: 0.5 });
  });
  S.build(b);
  const lod = b.lod, y2 = 2.68 * k, zv = z0 + nose(y2);
  b.box(-hw + 0.32, hw - 0.32, 0.3, 1.1, z0 + 0.35, z0 + len - 0.05, M.under); b.box(-hw + 0.46, hw - 0.46, 1.0, r + R - 0.02, zs - R * 0.8, zs + R * 0.8, M.under);
  for (const s of SD) b.wheel4(s, s * (hw - 0.05), zs, r, 0.3, WHEEL[3], true, { rim: 0.62, dish: 0.06 });
  if (lod > 1) return S;
  // sun visor, mirrors on arms, wipers, marker lamps, handles
  b.grid(Array.from({ length: 9 }, (_, i) => { const u = i / 4 - 1, x = u * (hw - 0.1), z = zv - 0.17 + 0.16 * u * u; return [[x, y2 + 0.13, zv + 0.02 + 0.13 * u * u], [x, y2 + 0.05, z], [x, y2 + 0.035, z], [x, y2 + 0.09, zv + 0.03 + 0.13 * u * u]]; }), () => M.gloss, () => [0, y2 + 0.08, zv]);
  for (const s of SD) {
    const x = S.hw(z0 + 0.5, 2 * k), my = 2.16 * k; b.blob([s * (x + 0.15), my, z0 + 0.2], [0.11, 0.29 * k, 0.085], M.trim, 12, 8, 0.6); b.blob([s * (x + 0.15), my - 0.44 * k, z0 + 0.21], [0.1, 0.1, 0.075], M.trim, 10, 6, 0.6);
    for (const y of [my + 0.3 * k, my - 0.32 * k]) b.sweep([[s * (x - 0.03), y, z0 + 0.42], [s * (x + 0.08), y + 0.02, z0 + 0.3], [s * (x + 0.15), y, z0 + 0.22]], [0.018, 0.018, 0.018], M.trim, 6, 2);
    if (lod < 1) { b.grid([[[s * (x + 0.06), my - 0.24 * k, z0 + 0.288], [s * (x + 0.24), my - 0.24 * k, z0 + 0.288]], [[s * (x + 0.06), my + 0.24 * k, z0 + 0.288], [s * (x + 0.24), my + 0.24 * k, z0 + 0.288]]], () => M.mirror, () => [s * x, my, z0], true); }
    const yw = 1.76 * k; b.tube([s * 0.62 - 0.3, yw, z0 + nose(yw) - 0.02], [s * 0.62 + 0.28, yw + 0.05, z0 + nose(yw) - 0.012], 0.013, 0.01, M.trim, 5);
    for (const q of [0.55, 0.9]) b.box(s * hw * q - 0.05, s * hw * q + 0.05, S.top(z0 + 0.95, hw * q * 0.9) - 0.01, S.top(z0 + 0.95, hw * q * 0.9) + 0.03, z0 + 0.84, z0 + 0.9, M.markA, 0.01);
    b.tube([s * (hw + 0.0), 1.2 * k, zs + R + 0.16], [s * (hw + 0.0), 2.2 * k, zs + R + 0.16], 0.014, 0.014, M.chrome, 6);
  }
  plate(b, 0.5, z0 - 0.03, -1);
  return S;
}

export const tractor = (lod) => {
  const b = new Builder(lod), z0 = -3.05, r = 0.5, W = 2.5, zr = 2.05;
  const S = cab(b, { skin: 'cabT', z0, len: 2.3, W, H: 3.55, r, ax: 1.36, stripe: true });
  // roof deflector and side fairings lead the air onto the trailer
  const RF = [[0, 0.05], [0.35, 0.22], [0.75, 0.38], [1.05, 0.44]], top = 3.5;
  b.grid(RF.map(([z, h]) => Builder_mirror([[1.02, 0, z], [1.0, h * 0.75, z], [0.88, h, z], [0, h + 0.03, z]].map(([x, y, q]) => [x * (0.86 + 0.14 * Math.min(1, q / 0.7)), top + y - 0.04, z0 + 1.2 + q]))), () => M.paint, () => [0, 3.4, z0 + 1.9]);
  b.box(-0.42, 0.42, 0.62, 0.9, z0 + 1.6, 3.0, M.steel); for (const s of SD) b.box(s * 0.38, s * 0.46, 0.66, 0.94, z0 + 2, 3.05, M.dark);
  for (const s of SD) {
    b.grid([[[s * 1.2, 1.15, -0.78], [s * 1.2, 3.35, -0.78]], [[s * 1.17, 1.15, -0.4], [s * 1.14, 3.3, -0.4]]], () => M.paint, () => [0, 2, -0.6], true); b.grid([[[s * 1.18, 1.15, -0.78], [s * 1.18, 3.35, -0.78]], [[s * 1.15, 1.15, -0.4], [s * 1.12, 3.3, -0.4]]], () => M.trim, () => [s * 3, 2, -0.6], true);
    b.wheel4(s, s * 1.23, zr, r, 0.6, WHEEL[3], false, { rim: 0.62, dish: 0.13 });
    if (lod > 1) { b.box(s * 0.5, s * 1.18, 0.42, 1.0, -0.35, 1.25, M.alloy); continue; }
    b.tube([s * 0.86, 0.74, -0.42], [s * 0.86, 0.74, 1.2], 0.34, 0.34, M.alloy, 16); for (const z of [-0.15, 0.4, 0.95]) b.tube([s * 0.86, 0.74, z - 0.02], [s * 0.86, 0.74, z + 0.02], 0.347, 0.347, M.dark, 16, false);
    b.box(s * 0.6, s * 1.2, 1.0, 1.04, -0.4, 1.1, M.dark); b.box(s * 0.72, s * 1.2, 0.36, 0.41, -0.4, 0.3, M.alloy);
    // mudguards over the driven wheels
    b.grid(Array.from({ length: 9 }, (_, i) => { const a = (i / 8 * 1.1 - 0.05) * Math.PI, c = [Math.cos(a) * 0.6, Math.sin(a) * 0.6]; return [[s * 0.64, r + c[1], zr - c[0]], [s * 1.26, r + c[1], zr - c[0]], [s * 1.265, r + c[1] * 0.92, zr - c[0] * 0.93]]; }), () => M.trim, () => [s * 0.95, r, zr]);
  }
  flaps(b, 0.95, zr + 0.62, 0.55, 0.62, 0.4);
  b.box(-0.5, 0.5, 0.92, 1.1, zr - 0.55, zr + 0.5, M.trim, 0.04); b.box(-0.2, 0.2, 1.0, 1.14, zr + 0.1, zr + 0.7, M.dark); cluster(b, 0.86, 0.78, 3.06); b.tube([0.75, 0.9, -0.66], [0.75, 3.3, -0.66], 0.075, 0.075, M.alloy, 10); b.tube([0.75, 3.3, -0.66], [0.75, 3.48, -0.58], 0.075, 0.07, M.alloy, 10);
  return { geo: b.build(), L: 6.15, W, wb: zr - (z0 + 1.36), r, head: [0.86, 0.68, z0 + 0.02], tail: [0.86, 0.78, 3.09], H: 3.95, ax: z0 + 1.36 };
};
const Builder_mirror = (h) => [...h, ...h.slice(0, -1).reverse().map((p) => [-p[0], p[1], p[2]])];

function bogie(b, x, zs, r) { for (const s of SD) for (const z of zs) b.wheel4(s, s * x, z, r, 0.36, WHEEL[3], false, { rim: 0.6, dish: 0.09 }); if (b.lod < 2) for (const z of zs) b.tube([-0.9, r, z], [0.9, r, z], 0.07, 0.07, M.steel, 6, false); flaps(b, x - 0.2, zs[zs.length - 1] + r + 0.12, 0.42, 0.95, 0.62); }
function chassis(b, z0, z1, wheels, r) {
  for (const s of SD) { b.box(s * 0.4, s * 0.52, 0.86, 1.14, z0 + 0.4, z1 - 0.1, M.dark); if (b.lod < 2) { b.box(s * 0.62, s * 0.72, 0.16, 1.05, -3.7, -3.58, M.steel); b.box(s * 0.56, s * 0.78, 0.12, 0.16, -3.78, -3.5, M.steel); } }
  // side guards and rear bumper bar
  for (const s of SD) { for (const y of [0.5, 0.78]) b.box(s * 1.17, s * 1.2, y, y + 0.12, -2.7, wheels[0] - r - 0.25, M.alloy); if (b.lod < 1) for (const z of [-2.6, -0.8, 1.0]) b.box(s * 1.13, s * 1.17, 0.5, 1.08, z, z + 0.06, M.steel); }
  b.box(-1.15, 1.15, 0.46, 0.58, z1 - 0.2, z1 - 0.12, M.steel); for (const s of SD) b.box(s * 0.5, s * 0.58, 0.5, 0.95, z1 - 0.24, z1 - 0.16, M.steel); cluster(b, 0.9, 0.74, z1 - 0.06, 0.44); plate(b, 0.74, z1 - 0.02, 1);
  for (const s of SD) for (let z = -5.4; z < 6; z += 1.9) b.box(s * 1.262, s * 1.278, 1.12, 1.17, z, z + 0.09, M.markA);
  bogie(b, 1.24, wheels, r);
}
const boxBody = (b, side, x, y0, y1, z0, z1, paint, e = 0.05) => { // two printed flanks, roof, bulkhead and doors inside a metal frame
  for (const s of SD) b.grid([[[s * x, y0, z0 + e], [s * x, y1, z0 + e]], [[s * x, y0, z1 - e], [s * x, y1, z1 - e]]], () => side, () => [0, (y0 + y1) / 2, 0], true);
  b.box(-x + 0.012, x - 0.012, y0 + 0.01, y1 + 0.015, z0 + 0.01, z1 - 0.012, paint);
  b.plate(0, (y0 + y1) / 2, z1 - 0.004, 2 * x - 0.06, y1 - y0 - 0.04, rearDoors(x, y0, y1), 1);
  for (const s of SD) { b.box(s * (x - 0.05), s * (x + 0.012), y0 - 0.09, y0 + 0.05, z0, z1, M.alloy); b.box(s * (x - 0.06), s * (x + 0.012), y1 - 0.05, y1 + 0.03, z0, z1, M.alloy, 0.02); for (const z of [z0 + e / 2, z1 - e / 2]) b.box(s * (x - 0.07), s * (x + 0.012), y0 - 0.05, y1 + 0.03, z - e / 2 - 0.012, z + e / 2 + 0.012, M.alloy); }
};
const TW = [2.7, 3.95, 5.2];
export const trailer = (lod) => { // refrigerated box
  const b = new Builder(lod), z0 = -6.6, z1 = 6.6, r = 0.48;
  boxBody(b, flat('trailer', -6.3, 6.3, 1.16, 3.92), 1.27, 1.2, 3.92, z0, z1, M.white); chassis(b, z0, z1, TW, r);
  b.box(-0.95, 0.95, 2.15, 3.6, z0 - 0.42, z0, M.white, 0.07); if (lod < 1) { for (const s of SD) b.box(s * 0.08, s * 0.82, 2.95, 3.45, z0 - 0.435, z0 - 0.42, M.trim); b.box(-0.8, 0.8, 2.3, 2.75, z0 - 0.435, z0 - 0.42, M.dark); }
  for (const s of SD) b.box(s * 1.05, s * 1.22, 3.86, 3.92, z1 - 0.005, z1 + 0.02, M.tail);
  return { geo: b.build(), L: 13.4, W: 2.56, wb: 7, r, head: null, tail: [0.9, 0.74, z1 - 0.02], H: 4 };
};
export const container = (lod) => {
  const b = new Builder(lod), z0 = -6.5, z1 = 6.5, r = 0.48, x = 1.22;
  boxBody(b, flat('container', z0, z1, 1.25, 3.85), x, 1.28, 3.84, z0, z1, M.paint, 0.12);
  for (const s of SD) for (const z of [z0, z1 - 0.18]) for (const y of [1.22, 3.72]) b.box(s * (x - 0.16), s * (x + 0.02), y, y + 0.16, z, z + 0.18, M.dark);
  b.box(-1.15, 1.15, 1.08, 1.2, z0, z1, M.dark); chassis(b, z0, z1 + 0.1, TW, r);
  return { geo: b.build(), L: 13.4, W: 2.5, wb: 7, r, head: null, tail: [0.9, 0.74, 6.58], H: 3.9 };
};
export const tanker = (lod) => {
  const b = new Builder(lod), z0 = -6.5, z1 = 6.5, r = 0.48, seg = [28, 16, 10][lod], rx = 1.2, ry = 1.05, cy = 2.42;
  const ring = (z, k) => Array.from({ length: seg + 1 }, (_, i) => { const a = (i % seg) / seg * 6.28318; return [Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k, z]; }), Z = [[z0, 0], [z0, 0.55], [z0 + 0.06, 0.8], [z0 + 0.18, 0.95], [z0 + 0.36, 1], [-2.6, 1], [0, 1], [2.6, 1], [z1 - 0.36, 1], [z1 - 0.18, 0.95], [z1 - 0.06, 0.8], [z1, 0.55], [z1, 0]];
  const steel = mat('#c9cdd0', 0.2, 0.9); b.grid(Z.map(([z, k]) => ring(z, k)), (i, j, p) => (Math.abs(p[1] - cy) < 0.32 && Math.abs(p[2]) < 6 ? M.paint : steel), (i) => [0, cy, clamp(Z[i][0], -6, 6)]);
  if (lod < 2) { for (const z of [-5.6, -3.4, -1.1, 1.1, 3.4, 5.6]) b.grid([ring(z - 0.05, 1.012), ring(z + 0.05, 1.012)], () => M.alloy, () => [0, cy, z]); b.box(-0.35, 0.35, cy + ry - 0.02, cy + ry + 0.03, z0 + 0.8, z1 - 0.8, M.dark); for (const z of [-4.2, -1.4, 1.4, 4.2]) b.tube([0, cy + ry, z], [0, cy + ry + 0.12, z], 0.26, 0.24, M.alloy, 12); }
  b.box(-0.75, 0.75, 1.05, 1.55, z0 + 0.5, z1 - 0.3, M.dark); for (const s of SD) b.box(s * 0.85, s * 1.2, 1.0, 1.35, -1.9, 0.2, M.alloy, 0.05);
  chassis(b, z0, z1 + 0.05, TW, r); for (let y = 1.35; y < 3.4 && lod < 1; y += 0.3) b.tube([0.45, y, z1 + 0.08], [0.85, y, z1 + 0.08], 0.014, 0.014, M.alloy, 5); if (lod < 1) for (const x of [0.45, 0.85]) b.tube([x, 1.2, z1 + 0.08], [x, 3.5, z1 + 0.05], 0.018, 0.018, M.alloy, 5);
  return { geo: b.build(), L: 13.4, W: 2.5, wb: 7, r, head: null, tail: [0.9, 0.74, 6.53], H: 3.6 };
};

export const boxtruck = (lod) => {
  const b = new Builder(lod), z0 = -3.85, z1 = 3.85, r = 0.43, zr = 2.0;
  cab(b, { skin: 'cabS', z0, len: 1.95, W: 2.22, H: 2.72, r, ax: 1.22 });
  boxBody(b, flat('cargo', -1.72, z1, 1.02, 3.32), 1.2, 1.05, 3.32, -1.78, z1, M.white);
  b.grid([[-3.0, 0.02], [-2.75, 0.14], [-2.4, 0.38], [-2.08, 0.56], [-1.98, 0.6]].map(([z, h]) => Builder_mirror([[0.96, -0.08, z], [0.94, h * 0.7, z], [0.82, h * 0.96, z], [0, h, z]].map(([x, y, q]) => [x, 2.7 + y, q]))), () => M.paint, () => [0, 2.6, -2.2]);
  b.plate(0, 2.95, -1.985, 1.8, 0.62, M.trim, 1);
  for (const s of SD) { b.box(s * 0.36, s * 0.46, 0.66, 0.92, -2.2, z1 - 0.1, M.dark); b.wheel4(s, s * 1.12, zr, r, 0.52, WHEEL[3], false, { rim: 0.62, dish: 0.12 }); b.box(s * 1.12, s * 1.16, 0.52, 0.6, -1.35, zr - 0.62, M.alloy); b.box(s * 1.12, s * 1.16, 0.74, 0.82, -1.35, zr - 0.62, M.alloy); b.box(s * 1.05, s * 1.17, 3.24, 3.3, z1 - 0.004, z1 + 0.02, M.tail); if (lod < 2) b.box(s * 0.6, s * 1.08, 0.5, 0.95, -1.3, -0.4, M.dark, 0.04); for (const z of [-1.4, 0.4, 2.9]) b.box(s * 1.202, s * 1.218, 0.98, 1.03, z, z + 0.09, M.markA); }
  b.box(-0.3, 0.3, 0.55, 0.8, -1.8, zr, M.under); b.box(-1.0, 1.0, 0.5, 0.6, z1 - 0.16, z1 - 0.1, M.steel); cluster(b, 0.88, 0.8, z1 - 0.02, 0.36); plate(b, 0.78, z1 + 0.0, 1); flaps(b, 0.9, zr + 0.56, 0.5, 0.92, 0.6); if (lod < 2) b.tube([-0.9, r, zr], [0.9, r, zr], 0.08, 0.08, M.steel, 6, false);
  return { geo: b.build(), L: 7.8, W: 2.42, wb: zr - (z0 + 1.22), r, head: [0.8, 0.54, z0 + 0.02], tail: [0.88, 0.8, z1 + 0.02], H: 3.35, ax: z0 + 1.22 };
};

// ---- low floor city bus -----------------------------------------------------------------------------
export const bus = (lod) => {
  const b = new Builder(lod), z0 = -5.95, z1 = 5.95, r = 0.48, W = 2.54, hw = W / 2, wf = { z: z0 + 2.68, r, R: r + 0.08, d: 0.4 }, wr = { z: z1 - 3.1, r, R: r + 0.08, d: 0.4 };
  const nose = curve([[0.3, 0.12], [0.45, 0.02], [0.7, 0], [1.3, 0.03], [2.5, 0.16], [2.95, 0.3]]), DA = [z0 + 0.62, z0 + 1.96], DB = [-0.75, 0.75];
  const alt = (name, d) => ({ name, side: -1, z0: d[0] - 0.06, z1: d[1] + 0.06, region: regions[name], plain: true });
  const alts = [alt('busA', DA), alt('busB', DB)];
  const S = surface({
    region: regions.bus, vmin: 0.28, vmax: 3.2, capK: 0.12, zf: (y) => z0 + nose(y), zr: (y) => z1 - 0.06 * clamp((y - 1.4) / 1.6, 0, 1), lf: 0.3, lr: 0.22, ef: 0.62, er: 0.55, hw: (z, y) => hw - 0.03 * clamp((0.6 - y) / 0.3, 0, 1) ** 2 - 0.05 * clamp((y - 1.4) / 1.6, 0, 1), shear: 0.3,
    y0: 0.31, y1: 3.0, crown: 0.06, re: 0.16, arches: [wf, wr], ns: 9, nf: 8, nr: 6, yref: 1.2, zs: alts.flatMap((a) => [a.z0, a.z1]), alts, rows: [[0, 0.08, 0.2, 0.35, 0.5, 0.65, 0.8, 0.92, 1, 1.4, 1.75, 1.95], [0, 0.25, 0.5, 0.8, 1, 1.8], [0, 0.5, 1, 1.8]],
  });
  S.yref = 1.2;
  const M12 = { ...M.skin, id: 90001, l: 12 };
  const paint = (plain) => (p) => {
    const U = S.U, y0 = 1.22, y1 = 2.5;
    const wave = (a, c) => p.fill('side', [[z0 - 0.4, 0.2], ...Array.from({ length: 24 }, (_, i) => { const z = lerp(z0, z1, i / 23); return [z, a + 0.34 * Math.sin(z * 0.42 + 0.4) + 0.05 * z]; }), [z1 + 0.6, a + 0.5], [z1 + 0.6, 0.2]], { c, k: 1 });
    wave(1.02, ['#0f7f9c', '#0b5a86']); wave(0.82, ['#f0a51c', '#e07b12']); wave(0.74, ['#0c4f7c', '#0a3a62']); p.fill('at', rect(U - 1.05, 0.2, U + 0.1, 1.2), { c: '#0c4f7c', k: 1 }); p.fill('at', rect(-0.1, 0.2, 1.0, 0.66), { c: '#0c4f7c', k: 1 });
    p.shade('at', 0, 0.3, U, 1.0, [0, 0.35]); p.shade('at', 0, 0.3, U, 0.75, [0, 0.35], true, '88,76,62'); p.fill('at', rect(-0.1, 0.2, U + 0.1, 0.38), BLACK);
    for (const w of [wf, wr]) { p.line('side', ell(w.z, w.r, w.R + 0.03, w.R + 0.03, 40), 0.07, BLACK, true); p.fill('side', ell(w.z, w.r, w.R, w.R, 40), BLACK); }
    // glazing band with seats and passengers behind it
    p.fill('at', round([[-0.1, 1.0], [1.12, 1.0], [1.4, y0 - 0.04], [U - 0.72, y0 - 0.04], [U - 0.72, y1 + 0.08], [-0.1, y1 + 0.14]], 0.05), FRIT);
    const PANE = (a, c, lo = y0) => { const P = rect(a + 0.03, lo + 0.02, c - 0.03, y1, 0.05); p.fill('side', P, { ...GLASS, i: 0.42 }); inside(p, 'side', P, () => { for (let z = a + 0.18; z < c; z += 0.72) { p.fill('side', round([[z, lo], [z + 0.4, lo], [z + 0.46, lo + 0.5], [z + 0.14, lo + 0.5]], 0.06), { c: '#243038', k: 0.5, i: 0.2 }); if (Math.sin(z * 37.1) > -0.1) { p.fill('side', ell(z + 0.2, lo + 0.62, 0.095, 0.12), { c: '#1d262c', k: 0.5, i: 0.08 }); p.fill('side', round([[z + 0.02, lo + 0.1], [z + 0.42, lo + 0.1], [z + 0.36, lo + 0.5], [z + 0.08, lo + 0.5]], 0.08), { c: '#1d262c', k: 0.5, i: 0.08 }); } } p.line('side', [[a, y1 - 0.34], [c, y1 - 0.34]], 0.012, { c: '#0a0c0d', k: 0.5 }); p.fill('side', rect(a, y1 - 0.07, c, y1 - 0.02), { c: '#8b7a5e', k: 0.5, i: 1 }); }); };
    let z = z0 + 0.68; for (const e of [z0 + 2.02, -2.55, -0.81, 0.81, 2.4, 3.8, 5.2]) { PANE(z, e); z = e; }
    if (!plain) for (const [a, c] of [DA, DB]) { p.fill('side', rect(a, 0.42, c, y1, 0.03), GLOSS); const m = (a + c) / 2; for (const [q, w] of [[a, m], [m, c]]) p.fill('side', rect(q + 0.05, 0.56, w - 0.04, y1 - 0.06, 0.05), { ...GLASS, i: 0.3 }); p.line('side', [[m - 0.09, 1.0], [m - 0.09, 1.7]], 0.02, AMBER.c ? { c: '#e4b51a', k: 0.5 } : CHROME); p.line('side', [[m + 0.09, 1.0], [m + 0.09, 1.7]], 0.02, { c: '#e4b51a', k: 0.5 }); p.gap('side', [[m, 0.44], [m, y1]], 0.014); }
    // windscreen
    p.fill('front', round([[-0.1, 1.06], [1.1, 1.06], [1.13, 2.36], [-0.1, 2.4]], 0.06), GLASS); p.fill('front', rect(0.38, 1.0, 0.86, 1.36, 0.06), no({ c: '#29333a', a: 0.7 }));
    // lamps, bumper
    const L = round([[0.62, 0.66], [1.12, 0.68], [1.32, 0.74], [1.3, 0.92], [0.66, 0.9]], 0.05); p.fill('at', L, LENS); inside(p, 'at', L, () => { eye(p, 0.78, 0.785, 0.05); eye(p, 0.94, 0.79, 0.05); p.line('at', [[0.66, 0.885], [1.3, 0.905]], 0.024, DRL); }); p.gap('at', [[-0.1, 0.58], [1.3, 0.58], [1.5, 0.66]], 0.012); p.gap('front', [[-0.1, 0.98], [1.1, 0.98]], 0.01);
    // tail: engine louvres, stacked round lamps, window
    p.fill('rear', round([[-0.1, 0.62], [0.72, 0.62], [0.72, 1.16], [-0.1, 1.16]], 0.04), BLACK); mesh(p, 'rear', -0.1, 0.66, 0.7, 1.13, 'bars', 0.06); p.fill('rear', round([[-0.1, 1.5], [0.98, 1.5], [0.95, 2.42], [-0.1, 2.42]], 0.07), { ...GLASS, i: 0.35 });
    p.fill('rear', round([[0.86, 0.62], [1.12, 0.62], [1.12, 1.34], [0.86, 1.34]], 0.05), GLOSS); for (const [y, c] of [[1.23, RED], [1.05, AMBER], [0.87, REV], [0.72, RED]]) { p.fill('rear', ell(0.99, y, 0.072), DEEP); p.fill('rear', ell(0.99, y, 0.058), c === AMBER ? { c: '#d8791a', k: 0.5 } : c); }
    p.fill('rear', rect(-0.1, 2.52, 0.5, 2.7, 0.03), GLOSS); p.fill('rear', rect(0.55, 2.62, 0.9, 2.66, 0.01), { c: '#7a0a0c', k: 0.5, h: 0.5 });
    for (const y of [2.62, 2.9]) p.line('at', [[1.5, y], [U - 1.4, y]], 0.008, no({ c: '#000', a: 0.18 }));
  };
  skin('bus', S, paint(false)); for (const a of alts) skin(a.name, S, paint(true), a);
  S.build(b, { skin: M12 });
  b.box(-hw + 0.46, hw - 0.46, 0.3, 1.1, z0 + 0.5, z1 - 0.4, M.under); b.box(-hw + 0.1, hw - 0.1, 0.315, 0.5, wf.z + wf.R, wr.z - wr.R, M.under); b.box(-hw + 0.1, hw - 0.1, 0.315, 0.5, wr.z + wr.R, z1 - 0.2, M.under);
  for (const s of SD) { b.wheel4(s, s * (hw - 0.05), wf.z, r, 0.3, WHEEL[3], true, { rim: 0.62, dish: 0.06 }); b.wheel4(s, s * (hw - 0.05), wr.z, r, 0.56, WHEEL[3], false, { rim: 0.62, dish: 0.13 }); }
  b.box(-0.98, 0.98, 2.98, 3.22, -2.9, -0.4, M.white, 0.09); b.box(-0.8, 0.8, 2.98, 3.18, 1.4, 4.4, M.white, 0.08);
  b.plate(0, 2.62, z0 + nose(2.62) - 0.012, 1.5, 0.26, mapped(M.white, { axis: 'x', region: regions.dest, a0: -0.75, a1: 0.75, y0: 2.49, y1: 2.75 }, 7), -1, 0.05);
  if (lod < 2) {
    for (const s of SD) { b.sweep([[s * (hw - 0.12), 2.72, z0 + 0.25], [s * (hw + 0.05), 2.74, z0 - 0.02], [s * (hw + 0.1), 2.55, z0 - 0.14], [s * (hw + 0.1), 2.3, z0 - 0.14]], [0.03, 0.03, 0.028, 0.025], M.trim, 7, 2); b.blob([s * (hw + 0.1), 2.08, z0 - 0.13], [0.11, 0.24, 0.07], M.trim, 12, 8, 0.6); for (let z = -4; z < 5; z += 2.2) b.box(s * (hw + 0.0), s * (hw + 0.012), 1.13, 1.17, z, z + 0.09, M.markA); b.box(s * (hw - 0.03), s * (hw + 0.012), 0.95, 1.0, z1 - 0.62, z1 - 0.5, s > 0 ? M.indR : M.indL); b.box(s * (hw - 0.05), s * (hw + 0.0), 0.95, 1.0, z0 + 0.42, z0 + 0.54, s > 0 ? M.indR : M.indL); b.tube([s * 0.55 - 0.5, 1.12, z0 - 0.0], [s * 0.55 + 0.3, 1.2, z0 + 0.01], 0.013, 0.01, M.trim, 5); }
    plate(b, 0.48, z0 + nose(0.48) - 0.02, -1); plate(b, 0.5, z1 + 0.02, 1);
  }
  return { geo: b.build(), L: 12, W, wb: wr.z - wf.z, r, head: [0.86, 0.785, z0 + 0.02], tail: [0.99, 1.0, z1], H: 3.2, ax: wf.z };
};
