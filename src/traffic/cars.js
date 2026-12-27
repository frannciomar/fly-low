// Passenger cars: shape tables, the skins painted on them and the bolt-on parts.
import { Builder, M, mat, mapped, lerp, clamp } from './builder.js';
import { surface, curve } from './surface.js';
import { regions, round, rect, ell } from './atlas.js';

export const paints = []; // [region, surface, painter function, alt] collected while the models are built
const done = new Set();
export function skin(name, S, f, alt) { if (done.has(name)) return; done.add(name); paints.push([name, S, f, alt]); }
export const WHEEL = Array.from({ length: 6 }, (_, i) => { const [a, b, c, d] = regions['wheel' + i]; return { region: [a, b, (a + c) / 2, d] }; });
export const plateMat = () => mapped(M.white, { axis: 'x', region: regions.plates, a0: -0.25, a1: 0.25, y0: 0, y1: 1 }, 11);

// ---- painting vocabulary --------------------------------------------------------------------------
const GLASS = { c: ['#1a242b', '#0c1216', '#080c0f'], k: 0.5 }, FRIT = { c: '#050607', k: 0.42 }, BLACK = { c: '#0b0c0d', k: 0 }, GLOSS = { c: '#08090a', k: 0.38 }, CHROME = { c: '#c9ced2', k: 0.5 }, LENS = { c: ['#22272c', '#0f1215'], k: 0.5 };
const DRL = { c: '#f4f8fb', k: 0.3, h: 0.5 }, BEAM = { c: '#f2f6f9', k: 0.5, h: 1 }, RED = { c: '#e01414', k: 0.35, h: 1 }, DEEP = { c: ['#6e0a0c', '#3c0506'], k: 0.5 }, AMBER = { c: '#d8791a', k: 0.4, i: 1 }, REV = { c: '#e6e6e2', k: 0.5 };
export const INK = { GLASS, FRIT, BLACK, GLOSS, CHROME, LENS, DRL, BEAM, RED, DEEP, AMBER, REV };
const no = (o) => ({ ...o, mk: false });
export const crease = (p, q, pts, w = 0.03, a = 0.22) => { p.line(q, pts.map(([x, y]) => [x, y - w * 0.55]), w, no({ c: '#000', a: a * 0.55 })); p.line(q, pts.map(([x, y]) => [x, y - w * 0.2]), w * 0.45, no({ c: '#000', a: a * 0.6 })); p.line(q, pts.map(([x, y]) => [x, y + w * 0.12]), w * 0.3, no({ c: '#fff', a: a * 1.3 })); };
export function mesh(p, q, x0, y0, x1, y1, kind = 'bars', d = 0.03) {
  if (kind === 'bars') for (let y = y0 + d / 2; y < y1; y += d) { p.line(q, [[x0, y], [x1, y]], d * 0.34, { c: '#2c3034', k: 0.3, cap: 'butt' }); p.line(q, [[x0, y + d * 0.17], [x1, y + d * 0.17]], d * 0.1, { c: '#6a7076', k: 0.4, cap: 'butt' }); }
  else if (kind === 'vert') for (let x = x0 + d / 2; x < x1; x += d) p.line(q, [[x, y0], [x, y1]], d * 0.3, { c: '#8d9399', k: 0.5, cap: 'butt' });
  else for (let j = 0, y = y0; y < y1 + d; y += d * 0.5, j++) for (let x = x0 + (j % 2) * d * 0.5; x < x1 + d; x += d) p.fill(q, ell(x, y, d * 0.3, d * 0.16, 6), { c: '#33383c', k: 0.25 });
}
// clip further strokes to a polygon
export function inside(p, q, pts, f) { for (const c of [p.g, p.m]) { c.save(); p.path(c, q, pts, true); c.clip(); } f(); p.g.restore(); p.m.restore(); }

// projector or reflector unit
export const eye = (p, u, y, r, on = true) => { p.fill('at', ell(u, y, r * 1.35), { c: '#050607', k: 0.45 }); p.line('at', ell(u, y, r * 1.12), r * 0.22, { c: '#7d858c', k: 0.5 }, true); p.fill('at', ell(u, y, r * 0.85), on ? BEAM : { c: '#aab4bb', k: 0.5 }); p.fill('at', ell(u - r * 0.25, y + r * 0.3, r * 0.22), no({ c: '#fff', a: 0.9 })); };

const FACES = {
  // slim lamps joined to a wide low grille
  sharp(p, o, S) {
    const y = o.lampY, a = 0.4, b = 1.16, G = round([[-0.06, y - 0.27], [0.36, y - 0.27], [0.46, y - 0.1], [0.4, y - 0.02], [-0.06, y - 0.02]], 0.03);
    p.fill('front', G, BLACK); inside(p, 'front', G, () => mesh(p, 'front', -0.06, y - 0.28, 0.5, y, 'bars', 0.034));
    p.line('front', [[-0.06, y - 0.018], [0.4, y - 0.018]], 0.01, CHROME);
    const L = round([[a, y - 0.075], [a + 0.36, y - 0.085], [b - 0.12, y - 0.03], [b + 0.1, y + 0.05], [b - 0.14, y + 0.035], [a + 0.3, y + 0.012], [a, y - 0.012]], 0.02);
    p.fill('at', L, LENS); inside(p, 'at', L, () => { eye(p, a + 0.17, y - 0.045, 0.026); eye(p, a + 0.29, y - 0.043, 0.026); p.line('at', [[a, y - 0.018], [a + 0.3, y + 0.004], [b - 0.14, y + 0.025], [b + 0.08, y + 0.045]], 0.014, DRL); p.fill('at', rect(b - 0.22, y - 0.05, b, y + 0.002, 0.01), AMBER); });
    p.line('at', L, 0.006, no({ c: '#000', a: 0.6 }), true);
    p.fill('front', round([[-0.06, 0.2], [0.62, 0.2], [0.56, y - 0.31], [-0.06, y - 0.31]], 0.03), BLACK); mesh(p, 'front', -0.06, 0.21, 0.55, y - 0.33, 'mesh', 0.035);
    p.fill('at', round([[0.72, 0.24], [0.98, 0.27], [1.0, 0.4], [0.86, 0.38], [0.72, 0.31]], 0.02), GLOSS); p.line('at', [[0.76, 0.265], [0.97, 0.29]], 0.012, CHROME);
  },
  // tall upright grille, square lamps
  bold(p, o, S) {
    const y = o.lampY, G = round([[-0.06, y - 0.24], [0.4, y - 0.24], [0.47, y - 0.16], [0.47, y + 0.06], [-0.06, y + 0.06]], 0.035);
    p.fill('front', G, BLACK); inside(p, 'front', G, () => mesh(p, 'front', -0.06, y - 0.25, 0.5, y + 0.07, 'bars', 0.055)); p.line('front', G, 0.016, o.chrome ? CHROME : GLOSS, true);
    const L = round([[0.5, y - 0.1], [0.94, y - 0.1], [1.16, y - 0.04], [1.17, y + 0.045], [0.92, y + 0.05], [0.5, y + 0.05]], 0.03);
    p.fill('at', L, LENS); inside(p, 'at', L, () => { eye(p, 0.62, y - 0.02, 0.036); eye(p, 0.76, y - 0.02, 0.036); p.line('at', [[0.53, y - 0.075], [0.53, y + 0.028], [0.9, y + 0.03], [1.12, y + 0.022]], 0.018, DRL); p.fill('at', rect(0.9, y - 0.07, 1.08, y - 0.005, 0.012), AMBER); });
    p.line('at', L, 0.007, no({ c: '#000', a: 0.6 }), true);
    { const N = round([[-0.06, 0.26], [0.78, 0.26], [0.7, y - 0.3], [-0.06, y - 0.3]], 0.03); p.fill('front', N, BLACK); inside(p, 'front', N, () => mesh(p, 'front', -0.06, 0.28, 0.72, y - 0.34, 'mesh', 0.045)); }
    p.fill('front', round([[-0.06, 0.24], [0.5, 0.24], [0.46, 0.33], [-0.06, 0.33]], 0.02), { c: '#9aa0a5', k: 0.45 });
    p.fill('at', ell(0.86, y - 0.28, 0.05, 0.042), GLOSS); p.fill('at', ell(0.86, y - 0.28, 0.034, 0.028), { c: '#cfd6da', k: 0.5 });
  },
  // round friendly lamps
  round(p, o, S) {
    const y = o.lampY, c = 0.74, L = ell(c, y, 0.175, 0.1, 30), G = round([[-0.06, 0.22], [0.52, 0.22], [0.62, 0.36], [0.5, 0.45], [-0.06, 0.45]], 0.05);
    p.fill('at', L, LENS); inside(p, 'at', L, () => { p.line('at', ell(c, y, 0.105, 0.078), 0.016, DRL, true); eye(p, c, y, 0.04); p.fill('at', rect(c + 0.115, y - 0.05, c + 0.17, y + 0.05), AMBER); });
    p.line('at', L, 0.008, no({ c: '#000', a: 0.55 }), true);
    p.fill('front', round([[-0.06, y - 0.055], [0.4, y - 0.05], [0.44, y - 0.02], [-0.06, y - 0.012]], 0.015), GLOSS);
    p.fill('front', G, BLACK); inside(p, 'front', G, () => mesh(p, 'front', -0.06, 0.2, 0.65, 0.46, 'mesh', 0.04));
    p.fill('at', ell(0.83, 0.32, 0.055, 0.05), GLOSS); p.fill('at', ell(0.83, 0.32, 0.034, 0.03), { c: '#cfd6da', k: 0.5 });
  },
  // low coupe: narrow blades and one open mouth
  blade(p, o, S) {
    const y = o.lampY, L = round([[0.5, y - 0.06], [0.85, y - 0.045], [1.3, y + 0.075], [1.02, y + 0.055], [0.52, y - 0.005]], 0.015);
    p.fill('at', L, LENS); inside(p, 'at', L, () => { eye(p, 0.71, y - 0.022, 0.02); eye(p, 0.81, y - 0.008, 0.02); p.line('at', [[0.5, y - 0.05], [0.84, y - 0.037], [1.1, y + 0.03], [1.3, y + 0.07]], 0.013, DRL); p.fill('at', rect(1.0, y + 0.02, 1.16, y + 0.05), AMBER); });
    const G = round([[-0.06, 0.17], [0.5, 0.17], [0.68, 0.3], [0.5, y - 0.12], [-0.06, y - 0.1]], 0.05);
    p.fill('front', G, BLACK); inside(p, 'front', G, () => mesh(p, 'front', -0.06, 0.15, 0.7, y, 'mesh', 0.04)); p.line('front', G, 0.01, GLOSS, true);
    p.fill('at', round([[0.8, 0.19], [1.05, 0.23], [1.08, 0.42], [0.96, 0.4]], 0.02), GLOSS);
  },
};
const TAILS = {
  // one light line across the whole car
  bar(p, o, S) {
    const U = S.U, y = o.tailY, L = [[U + 0.05, y - 0.05], [U - 0.5, y - 0.05], [U - 0.78, y - 0.075], [U - 1.14, y - 0.01], [U - 1.2, y + 0.045], [U - 0.7, y + 0.05], [U + 0.05, y + 0.045]];
    p.fill('at', L, DEEP); p.line('at', [[U + 0.05, y + 0.018], [U - 0.7, y + 0.02], [U - 1.14, y + 0.022]], 0.02, RED); p.line('at', [[U - 0.52, y - 0.03], [U - 0.8, y - 0.045], [U - 1.08, y - 0.008]], 0.018, RED);
    p.fill('at', rect(U - 0.86, y - 0.028, U - 0.6, y + 0.0, 0.006), AMBER); p.line('at', L, 0.006, no({ c: '#000', a: 0.6 }));
  },
  // two wrapped clusters with a hook signature
  hook(p, o, S) {
    const U = S.U, y = o.tailY, L = round([[U - 0.46, y - 0.07], [U - 0.86, y - 0.075], [U - 1.14, y - 0.02], [U - 1.18, y + 0.06], [U - 0.8, y + 0.07], [U - 0.44, y + 0.06]], 0.025);
    p.fill('at', L, DEEP); inside(p, 'at', L, () => { p.line('at', [[U - 0.49, y - 0.045], [U - 0.49, y + 0.038], [U - 0.86, y + 0.045], [U - 1.13, y + 0.035]], 0.024, RED); p.fill('at', rect(U - 0.82, y - 0.055, U - 0.54, y - 0.012, 0.008), RED); p.fill('at', rect(U - 0.72, y - 0.004, U - 0.54, y + 0.02, 0.006), REV); p.fill('at', rect(U - 1.02, y - 0.04, U - 0.84, y + 0.014, 0.008), AMBER); });
    p.line('at', L, 0.007, no({ c: '#000', a: 0.6 }), true); p.line('rear', [[-0.06, y + 0.035], [0.44, y + 0.035]], 0.014, o.chrome ? CHROME : GLOSS);
  },
  // tall clusters beside a tailgate
  tall(p, o, S) {
    const U = S.U, y = o.tailY, a = o.tailH2 ?? 0.16, L = round([[U - 0.68, y - a], [U - 0.98, y - a], [U - 1.1, y - a * 0.4], [U - 1.1, y + a], [U - 0.7, y + a]], 0.03);
    p.fill('at', L, DEEP); inside(p, 'at', L, () => { p.line('at', [[U - 0.715, y - a * 0.85], [U - 0.715, y + a * 0.82], [U - 1.08, y + a * 0.82]], 0.026, RED); p.fill('at', rect(U - 0.98, y + a * 0.08, U - 0.76, y + a * 0.6, 0.012), RED); p.fill('at', rect(U - 0.98, y - a * 0.38, U - 0.76, y - a * 0.02, 0.01), AMBER); p.fill('at', rect(U - 0.94, y - a * 0.82, U - 0.76, y - a * 0.48, 0.01), REV); });
    p.line('at', L, 0.007, no({ c: '#000', a: 0.6 }), true);
  },
  // four small rings
  rings(p, o, S) {
    const y = o.tailY; p.fill('rear', round([[-0.06, y - 0.07], [0.72, y - 0.07], [0.84, y], [0.8, y + 0.06], [-0.06, y + 0.06]], 0.03), GLOSS);
    for (const x of [0.42, 0.62]) { p.fill('rear', ell(x, y - 0.004, 0.058), DEEP); p.line('rear', ell(x, y - 0.004, 0.046), 0.018, RED, true); } p.fill('rear', ell(0.62, y - 0.004, 0.02), AMBER); p.fill('rear', ell(0.42, y - 0.004, 0.02), REV);
  },
};

function paintBody(p, o, S) {
  const z0 = -o.L / 2, z1 = o.L / 2, U = S.U, [wf, wr] = S.arches, R = wf.R, sill = o.clear, T = S.y1, bed = o.bed;
  p.shade('at', 0, sill, U, sill + 0.42, [0, 0.12, 0.42]); p.shade('at', 0, sill, U, sill + 0.24, [0, 0.42], true, '88,76,62');
  const top = (z) => S.y1(z) - 0.02, cr = o.crease ?? 0.7;
  crease(p, 'side', [[z0 + 0.75, cr], [0, cr + 0.025], [z1 - 0.35, cr + 0.06]], 0.045, 0.24);
  crease(p, 'side', [[wf.z + R + 0.12, sill + 0.17], [0, sill + 0.13], [wr.z - R - 0.06, sill + 0.2]], 0.045, 0.2);
  // black lower edge and arches
  p.fill('at', rect(0, S.vmin, U, sill + (o.skirt ?? 0.055)), BLACK);
  for (const w of S.arches) {
    if (o.cladding) p.fill('side', ell(w.z, w.r, w.R + 0.075, w.R + 0.075, 40), BLACK);
    p.line('side', ell(w.z, w.r, w.R + 0.02, w.R + 0.02, 40), 0.03, no({ c: '#000', a: 0.25 }), true);
    p.fill('side', ell(w.z, w.r, w.R + 0.004, w.R + 0.004, 40), { c: '#040405', k: 0 });
  }
  if (o.cladding) p.fill('at', rect(0, S.vmin, U, sill + 0.13), BLACK);
  // doors
  const [a, b, c] = o.doors, ys = sill + (o.cladding ? 0.15 : 0.085), arc = (y) => (Math.abs(y - wr.r) < wr.R + 0.05 ? wr.z - Math.sqrt((wr.R + 0.05) ** 2 - (y - wr.r) ** 2) : 1e9);
  const door = (x0, x1, rear) => {
    const P = rear ? [[x0 + 0.02, ys]] : [[x0 - 0.03, top(x0)], [x0 - 0.015, 0.62], [x0 + 0.02, ys + 0.08], [x0 + 0.06, ys]], h = [], n = 14;
    for (let i = 0; i <= n; i++) { const y = lerp(ys, top(x1), i / n); h.push([Math.min(x1 + 0.03 * (i / n), rear ? arc(y) : 1e9), y]); }
    p.gap('side', [...P, ...h]);
  };
  door(a, b, !c); if (c) door(b, c, true);
  for (const z of c ? [b - 0.27, c - 0.33] : [b - 0.27]) { const y = top(z) - 0.1; p.fill('side', ell(z + 0.1, y, 0.1, 0.034), no({ c: '#000', a: 0.3 })); p.fill('side', rect(z, y - 0.012, z + 0.2, y + 0.014, 0.012), o.chrome ? CHROME : { c: '#e8e8e8', k: 1 }); p.line('side', [[z + 0.01, y - 0.016], [z + 0.19, y - 0.016]], 0.006, no({ c: '#000', a: 0.7 })); }
  // bumpers, fuel door, repeater
  const yl = o.lampY - 0.06; p.gap('side', [[wf.z - R + 0.02, wf.r + 0.17], [wf.z - R - 0.06, yl], [z0 + 0.42, yl + 0.02]]); p.gap('side', [[wr.z + R - 0.03, wr.r + 0.18], [wr.z + R + 0.05, o.tailY - 0.11], [z1 - 0.3, o.tailY - 0.12]]);
  { const z = wr.z + 0.12, y = Math.min(T(z) - 0.13, wr.r + wr.R + 0.12); if (y > wr.r + wr.R + 0.06) p.gap('side', rect(z - 0.075, y - 0.065, z + 0.085, y + 0.065, 0.03), 0.005, true); }
  p.fill('side', rect(wf.z + R + 0.05, o.lampY - 0.03, wf.z + R + 0.13, o.lampY - 0.008, 0.01), AMBER);
  // nose, tail
  FACES[o.face](p, o, S);
  const yb = sill + 0.055, yd = Math.min(o.tailY - 0.26, sill + 0.24); p.fill('rear', round([[-0.06, yb - 0.1], [0.78, yb - 0.1], [0.7, yd], [-0.06, yd]], 0.04), BLACK); for (const x of [0.14, 0.3, 0.46]) p.line('rear', [[x, yb], [x * 1.05, yd - 0.03]], 0.016, { c: '#24272a', k: 0.2 });
  p.fill('at', rect(U - 0.98, yd - 0.03, U - 0.78, yd - 0.004, 0.008), DEEP);
  p.fill('rear', round([[-0.06, o.plateY - 0.09], [0.29, o.plateY - 0.09], [0.32, o.plateY + 0.09], [-0.06, o.plateY + 0.09]], 0.02), no({ c: '#000', a: 0.42 }));
  // tailgate or boot lid
  if (o.gate) p.gap('rear', [[0, o.plateY - 0.13], [0.52, o.plateY - 0.13], [0.6, o.plateY - 0.05], [0.64, o.tailY + 0.1], [0.68, T(z1 - 0.05)]]);
  else { p.gap('rear', [[0, o.tailY - 0.1], [0.42, o.tailY - 0.1], [0.47, o.tailY - 0.02], [0.5, T(z1 - 0.05) - 0.01]]); if (!bed) p.gap('cap', [[z1 - 0.02, 0.5], [z1 - 0.3, 0.64], [o.house.r0 - 0.02, 0.68]]); }
  TAILS[o.tail](p, o, S);
  // bonnet: shut line, two folds, black cowl under the wipers
  const cw = o.house.f0 + 0.1; p.gap('cap', [[z0 + 0.14, 0.0], [z0 + 0.17, 0.45], [z0 + 0.36, 0.66], [cw - 0.2, 0.74]]);
  crease(p, 'cap', [[z0 + 0.3, 0.3], [cw - 0.35, 0.46]], 0.035, 0.13);
  if (o.vents) for (const x of [0.24, 0.32, 0.4]) p.line('cap', [[z0 + 0.72, x], [z0 + 0.98, x + 0.04]], 0.02, BLACK);
  p.fill('cap', [[cw - 0.1, 0], [cw - 0.02, 0.5], [cw + 0.14, 0.76], [cw + 0.5, 0.76], [cw + 0.5, 0]], BLACK);
  if (bed) p.fill('cap', rect(bed[0], 0, bed[1], 0.8), BLACK);
  o.over?.(p, S);
}

function paintHouse(p, o, S) {
  const H = o.house, yb = H.y0, yt = H.y1, U = S.U, T = S.y1, ym = (yb + yt) / 2;
  const uA = S.front(S.hw(S.zf(ym) + S.lf(ym), ym) * 0.94, ym)[0], uR = S.rear(S.hw(S.zr(ym) - S.lr(ym), ym) * (H.rearW ?? 0.9), ym)[0];
  // windscreen
  const topF = T(S.zf(yt)) - 0.045; p.fill('at', round([[-0.02, S.vmin], [uA, S.vmin], [uA - 0.01, topF], [-0.02, topF + 0.015]], 0.03), FRIT);
  p.fill('at', round([[-0.05, yb], [uA - 0.035, yb], [uA - 0.05, topF - 0.03], [-0.05, topF - 0.02]], 0.04), GLASS);
  const seats = (q, pts) => { for (const [x, w] of pts) { p.fill(q, round([[x - w * 0.62, yb - 0.02], [x + w * 0.62, yb - 0.02], [x + w * 0.5, ym - 0.02], [x - w * 0.5, ym - 0.02]], 0.05), no({ c: '#2a333a', a: 0.55 })); p.fill(q, rect(x - w * 0.3, ym - 0.03, x + w * 0.3, ym + 0.12, 0.04), no({ c: '#2a333a', a: 0.55 })); } };
  seats('front', [[0.36, 0.42]]); p.fill('front', rect(-0.1, topF - 0.1, 0.1, topF - 0.03, 0.02), no({ c: '#050607', a: 0.9 })); p.shade('at', 0, yb, uA - 0.05, ym - 0.05, [0, 0.5]);
  // side glass outline in the car's side view
  const E = (y) => S.zf(y) + S.lf(y) + 0.035, B = (z) => H.belt(z) + 0.02, Q = (z) => T(z) - (H.rail ?? 0.05), P = [];
  const yF = B(E(yb)); let yT = yF; while (yT < 3 && yT < Q(E(yT))) yT += 0.01;
  for (let i = 0; i <= 8; i++) { const y = lerp(yF, yT, i / 8); P.push([E(y), y]); }
  const [rx, ry] = H.dlo; for (let i = 1; i < 10; i++) { const z = lerp(E(yT), rx, i / 10); P.push([z, Q(z)]); }
  P.push([rx, Q(rx), 0.08], [ry, B(ry), 0.05]); for (let i = 1; i < 8; i++) { const z = lerp(ry, E(yF), i / 8); P.push([z, B(z)]); }
  const O = round(P, 0.012); p.fill('side', O, GLOSS); if (o.chrome) p.line('side', O, 0.014, CHROME, true);
  const cz = (O.reduce((s, q) => s + q[0], 0)) / O.length, cy = ym; const I = O.map(([z, y]) => [z + Math.sign(cz - z) * Math.min(0.03, Math.abs(cz - z)), y + Math.sign(cy - y) * 0.016]);
  p.fill('side', I, GLASS);
  inside(p, 'side', I, () => {
    for (const z of H.seats) { p.fill('side', round([[z - 0.1, yb - 0.02], [z + 0.2, yb - 0.02], [z + 0.3, ym + 0.02], [z + 0.12, ym + 0.02]], 0.04), no({ c: '#2d373e', a: 0.6 })); p.fill('side', round([[z + 0.15, ym + 0.02], [z + 0.28, ym + 0.02], [z + 0.33, ym + 0.15], [z + 0.21, ym + 0.15]], 0.04), no({ c: '#2d373e', a: 0.6 })); }
    p.shade('side', E(yb), yb, ry, ym, [0, 0.55]);
    for (const z of H.pillars) p.line('side', [[z, yb - 0.05], [z + 0.035, yt]], z === H.pillars[0] ? 0.1 : 0.045, { ...GLOSS, cap: 'butt' });
    p.line('side', [[E(yF) - 0.1, yF + 0.012], [ry + 0.1, B(ry) + 0.012]], 0.012, { c: '#16191b', k: 0.1 });
  });
  // rear screen, heater lines, high brake light
  const topR = T(S.zr(yt)) - 0.04, bot = H.rearY ?? yb; p.fill('at', round([[U + 0.02, bot - 0.03], [uR, bot - 0.03], [uR + 0.02, topR], [U + 0.02, topR + 0.01]], 0.03), FRIT);
  p.fill('at', round([[U + 0.05, bot], [uR + 0.035, bot], [uR + 0.055, topR - 0.025], [U + 0.05, topR - 0.02]], 0.04), GLASS); if (bot < yb + 0.2) seats('rear', [[0.38, 0.36]]);
  for (let y = bot + 0.05; y < topR - 0.05; y += 0.035) p.line('at', [[U, y], [uR + 0.09, y]], 0.004, no({ c: '#5a4a3c', a: 0.35 }));
  p.fill('rear', rect(0, topR - 0.036, 0.14, topR - 0.018, 0.004), { c: '#7a0a0c', k: 0.4, h: 0.5 });
  o.houseOver?.(p, S);
  // roof
  p.line('at', [[uA + 0.02, T(0) + 0.01], [uR - 0.02, T(0) + 0.01]], 0.008, no({ c: '#000', a: 0.5 }));
  if (o.gateG) o.gateG(p, S);
  if (o.sunroof) { p.fill('cap', round([[H.f1 + 0.12, 0], [H.f1 + 0.12, 0.42], [H.r1 - 0.1, 0.42], [H.r1 - 0.1, 0]], 0.04), GLASS); p.line('cap', [[(H.f1 + H.r1) / 2, 0], [(H.f1 + H.r1) / 2, 0.42]], 0.03, GLOSS); }
  if (o.blackRoof) p.fill('cap', rect(H.f1 - 0.3, 0, H.r1 + 0.4, 0.95), GLOSS);
}

const SIDE_IN = [[0, 0.09], [0.08, 0.045], [0.2, 0.014], [0.42, 0.006], [0.6, 0], [0.7, 0.002], [0.85, 0.02], [1, 0.045]];

export function car(o, lod) {
  const b = new Builder(lod), z0 = -o.L / 2, z1 = o.L / 2, hw = o.W / 2, H = { ...o.house }; o = { ...o, house: H };
  const wf = { z: z0 + o.fo, r: o.r, R: o.r + (o.gapR ?? 0.05), d: 0.36 }, wr = { z: z1 - o.ro, r: o.r, R: o.r + (o.gapR ?? 0.05), d: 0.36 };
  const T = curve(o.top), nose = curve(o.nose), tail = curve(o.tailP), side = curve(o.sideIn || SIDE_IN), base = o.belt - o.clear;
  const y0 = (z) => o.clear + 0.05 * clamp(1 - (z - z0) / 0.5, 0, 1) ** 2 + (o.lift ?? 0.08) * clamp(1 - (z1 - z) / 0.6, 0, 1) ** 2;
  const flare = (z, y) => { let f = 0; for (const w of [wf, wr]) { const d = Math.hypot(z - w.z, y - w.r); f += (o.flare ?? 0.022) * Math.exp(-(((d - w.R) / 0.16) ** 2)); } return f; };
  const crown = curve(o.crown || [[z0, 0.02], [z0 + 0.5, 0.05], [H.f0, 0.055], [H.r0, 0.03], [z1, 0.02]]);
  const inBed = (z) => o.bed && z > o.bed[0] && z < o.bed[1];
  const S = surface({
    region: regions[o.skin], vmin: o.clear - 0.02, vmax: o.belt + 0.36, zf: (y) => z0 + nose(y), zr: (y) => z1 - tail(y), lf: Math.min(o.lf ?? 0.72, o.fo - wf.R - 0.03), lr: Math.min(o.lr ?? 0.5, o.ro - wr.R - 0.03), ef: o.ef ?? 0.84, er: o.er ?? 0.7,
    hw: (z, y) => hw - 0.02 - side((y - o.clear) / base) - (o.taperF ?? 0.11) * clamp((-z - 0.5) / 1.8, 0, 1) ** 2 - (o.taperR ?? 0.05) * clamp((z - 0.6) / 1.6, 0, 1) ** 2 + flare(z, y),
    y0, y1: T, crown, re: o.re ?? 0.05, arches: [wf, wr], ns: 7, yref: o.clear + base * 0.6, alts: o.alts, lip: o.cladding ? M.trim : M.under,
    zs: [H.f0, ...(o.bed || []), ...(o.zs || [])],
  });
  S.yref = o.clear + base * 0.6; H.belt = T;
  skin(o.skin, S, (p) => paintBody(p, o.alts ? { ...o, over: null } : o, S)); for (const a of o.alts || []) skin(a.name, S, (p) => paintBody(p, { ...o, over: a.over }, S), a);
  S.build(b, { mat: o.bed ? (cap, z) => (cap && inBed(z) ? M.trim : null) : o.capMat ? (cap, z) => (cap && z < H.f0 ? o.capMat : null) : null });

  // greenhouse
  const [xb, xt] = H.w, hy = (y) => clamp((y - H.y0) / (H.y1 - H.y0), -0.3, 1.1), ends = (a0, a1, bow) => (y) => { const t = hy(y); return lerp(a0, a1, t) + bow * 4 * t * (1 - t); };
  const lfG = (y) => lerp(H.lf?.[0] ?? 0.42, H.lf?.[1] ?? 0.3, clamp(hy(y), 0, 1)), lrG = (y) => lerp(H.lr?.[0] ?? 0.34, H.lr?.[1] ?? 0.24, clamp(hy(y), 0, 1));
  const G = surface({
    region: regions[o.glass], vmin: H.y0 - 0.04, vmax: H.y1 + 0.27, capK: o.capK, zf: ends(H.f0, H.f1, -0.035), zr: ends(H.r0, H.r1, H.bowR ?? 0.03), lf: lfG, lr: lrG, ef: 0.72, er: H.er ?? 0.66,
    hw: (z, y) => { const t = hy(y); return lerp(xb, xt, t) + 0.12 * t * (1 - t) - 0.03 * clamp((z - 0.7) / 1.2, 0, 1); },
    y0: (z) => Math.min(H.y0, T(z) - 0.02), y1: curve(H.top), crown: H.crown ?? 0.035, re: 0.055, cp: 2, slant: true, ns: 6, nf: 8, nr: 7, yref: (H.y0 + H.y1) / 2,
    rows: [[0, 0.25, 0.5, 0.75, 1, 1.5, 1.85], [0, 0.5, 1, 1.85], [0, 1, 1.85]],
  });
  G.yref = (H.y0 + H.y1) / 2;
  skin(o.glass, G, (p) => paintHouse(p, o, G)); G.build(b);

  // underbody and running gear
  const n = [-1, 1], fl = o.clear;
  for (const w of [wf, wr]) b.box(-hw + 0.4, hw - 0.4, fl, w.r + w.R - 0.03, w.z - w.R * 0.72, w.z + w.R * 0.72, M.under);
  b.box(-hw + 0.4, hw - 0.4, fl - 0.02, o.belt - 0.3, wf.z - 0.1, wr.z + 0.15, M.under);
  b.box(-hw + 0.08, hw - 0.08, fl + 0.005, fl + 0.12, wf.z + wf.R, wr.z - wr.R, M.under);
  b.box(-hw * 0.62, hw * 0.62, fl + 0.055, fl + 0.2, z0 + 0.3, wf.z, M.under); b.box(-hw * 0.72, hw * 0.72, fl + 0.1, fl + 0.24, wr.z, z1 - 0.32, M.under);
  for (const s of n) for (const w of [wf, wr]) b.wheel4(s, s * (S.hw(w.z, w.r + w.R) - 0.028), w.z, o.r, o.tw ?? 0.23, WHEEL[o.wheel ?? 0], w === wf, { rim: o.rim });
  if (lod < 2) {
    const top = (z, x) => S.top(z, x);
    for (const s of n) { // door mirrors: arm, shell and glass
      const mz = H.f0 + (o.mz ?? 0.62), my = T(mz) + 0.09, x = S.hw(mz, T(mz) - 0.05);
      b.blob([s * (x + 0.115), my, mz], [0.112, 0.072, 0.075], o.mirror || M.paint, 12, 8, 0.72, (q) => [q[0], q[1] * (1 - 0.18 * q[0] * s), q[2] > 0 ? q[2] * 0.45 : q[2] * (1 - 0.35 * q[0] * s)]);
      if (lod < 1) { b.grid([[[s * (x + 0.025), my - 0.05, mz + 0.036], [s * (x + 0.205), my - 0.038, mz + 0.03]], [[s * (x + 0.025), my + 0.052, mz + 0.036], [s * (x + 0.205), my + 0.04, mz + 0.03]]], () => M.mirror, () => [s * x, my, mz - 1], true); b.box(s * (x + 0.02), s * (x + 0.2), my - 0.018, my - 0.006, mz - 0.079, mz - 0.07, s < 0 ? M.indL : M.indR); }
      b.box(s * (x - 0.06), s * (x + 0.06), my - 0.075, my - 0.045, mz - 0.03, mz + 0.03, M.trim);
      for (const e of o.exhaust === undefined ? [0.52] : o.exhaust) { const y = fl + 0.13; b.tube([s * hw * e, y, z1 - 0.3], [s * hw * e, y, z1 - tail(y) + 0.035], 0.04, 0.043, M.chrome, 10, false); b.tube([s * hw * e, y, z1 - 0.3], [s * hw * e, y, z1 - tail(y) + 0.02], 0.034, 0.034, M.under, 8); }
      if (o.rails) { const [rx, r0, r1] = o.rails, q = (z, h) => [s * rx, G.top(z, rx) + h, z]; b.sweep([q(r0, -0.01), q(r0 + 0.12, 0.045), q((r0 + r1) / 2, 0.05), q(r1 - 0.12, 0.045), q(r1, -0.01)], [0.014, 0.018, 0.018, 0.018, 0.014], o.chrome ? M.alloy : M.trim, 8, 2); }
      if (lod < 1) { const y = top(H.f0 + 0.08, 0.3) + 0.012, e = s > 0 ? 0.12 : -0.62; b.tube([e, y, H.f0 + 0.05], [e + 0.56, y + 0.1, H.f0 + 0.24], 0.011, 0.007, M.trim, 5); } // wipers
    }
    const pl = (y, z, d) => { const m = plateMat(); m.map.y0 = y - 0.06; m.map.y1 = y + 0.06; b.plate(0, y, z, 0.5, 0.115, m, d); if (lod < 1) b.box(-0.26, 0.26, y - 0.066, y + 0.066, z - d * 0.018, z - d * 0.003, M.trim); };
    const pf = o.plateF ?? 0.42; if (pf) pl(pf, z0 + nose(pf) - 0.024, -1); pl(o.plateY, z1 - tail(o.plateY) + 0.022, 1);
    if (lod < 1) { const z = H.r1 - 0.2, y = G.top(z) - 0.004; for (const s of n) b.grid([[[s * 0.02, y, z], [s * 0.022, y, z + 0.15]], [[0, y + 0.05, z + 0.12], [0, y + 0.052, z + 0.155]]], () => M.gloss, () => [0, y, z + 0.08]); }
    if (o.bed) { // pickup bed: floor, inner walls, rail caps
      const [q0, q1] = o.bed, y = T(1.6), x = S.hw(1.6, y - 0.05) - 0.05;
      b.box(-x, x, y + 0.004, y + 0.03, q0 - 0.03, q0 + 0.02, M.trim, 0.01);
      for (const s of n) b.box(s * (x + 0.055), s * (x - 0.05), y + 0.004, y + 0.03, q0, z1 - 0.12, M.trim, 0.01);
      b.box(-x, x, y, y + 0.028, q1, z1 - 0.1, M.trim, 0.01);
    }
    if (o.spoiler) b.blob([0, G.top(H.r1 - 0.06, 0) - 0.03, H.r1 + 0.03], [H.w[1] * 0.92, 0.03, 0.13], M.paint, 16, 6, 0.55, (q) => [q[0], q[1] - 0.5 * q[0] * q[0], q[2] - 0.25 * q[0] * q[0]]);
    o.extra?.(b, S, G, lod);
  } else o.extraFar?.(b, S, G);
  return { geo: b.build(), L: o.L + 0.1, W: o.W, wb: wr.z - wf.z, r: o.r, H: H.y1 + 0.04, head: [o.headX ?? hw * 0.66, o.lampY - 0.03, z0 + 0.1], tail: [o.tailX ?? hw * 0.68, o.tailY, z1], bar: o.bar, ax: wf.z };
}

// ---- shape tables ---------------------------------------------------------------------------------
export const SEDAN = {
  skin: 'sedan', glass: 'sedanG', L: 4.78, W: 1.87, r: 0.345, fo: 0.88, ro: 1.05, clear: 0.17, belt: 0.95, wheel: 0,
  top: [[-2.3, 0.665], [-2.1, 0.71], [-1.8, 0.77], [-1.4, 0.825], [-1.0, 0.88], [0, 0.925], [1.0, 0.955], [1.7, 0.975], [2.2, 0.965], [2.39, 0.94]],
  nose: [[0.15, 0.17], [0.24, 0.06], [0.36, 0.012], [0.48, 0], [0.58, 0.02], [0.66, 0.07], [0.72, 0.15]], tailP: [[0.15, 0.24], [0.28, 0.08], [0.42, 0.01], [0.55, 0], [0.7, 0.02], [0.86, 0.045], [0.95, 0.03]],
  face: 'sharp', tail: 'bar', lampY: 0.655, tailY: 0.82, plateY: 0.66, plateF: 0.33, crease: 0.72, doors: [-0.88, 0.14, 1.1],
  house: { f0: -1.2, f1: -0.28, r0: 1.92, r1: 0.84, y0: 0.86, y1: 1.41, w: [0.83, 0.575], top: [[-0.4, 1.385], [0.05, 1.428], [0.5, 1.43], [1.0, 1.385]], dlo: [0.94, 1.3], pillars: [0.2, 1.02], seats: [-0.12, 0.72], rearY: 0.98, rearW: 0.88 },
};
export const HATCH = {
  skin: 'hatch', glass: 'hatchG', L: 4.05, W: 1.78, r: 0.32, fo: 0.8, ro: 0.68, clear: 0.17, belt: 0.99, wheel: 1, tw: 0.2, lf: 0.66, lr: 0.42,
  top: [[-1.98, 0.71], [-1.75, 0.78], [-1.45, 0.84], [-1.0, 0.91], [0, 0.965], [1.0, 1.0], [1.7, 1.01], [2.02, 0.98]],
  nose: [[0.15, 0.14], [0.26, 0.04], [0.4, 0], [0.52, 0.01], [0.64, 0.05], [0.74, 0.13]], tailP: [[0.15, 0.2], [0.28, 0.05], [0.42, 0], [0.55, 0.01], [0.75, 0.05], [0.98, 0.07]],
  face: 'round', tail: 'tall', tailH2: 0.13, lampY: 0.67, tailY: 0.83, plateY: 0.46, plateF: 0.335, crease: 0.68, doors: [-0.72, 0.24, 1.02], gate: true, spoiler: true, exhaust: [0.5],
  house: { f0: -1.08, f1: -0.3, r0: 1.9, r1: 1.5, y0: 0.9, y1: 1.47, w: [0.8, 0.585], top: [[-0.4, 1.435], [0.1, 1.485], [0.7, 1.48], [1.4, 1.435]], dlo: [1.28, 1.5], pillars: [0.28, 1.02], seats: [-0.05, 0.78], rearY: 1.03, rearW: 0.9, lr: [0.3, 0.26], bowR: 0.05 },
};
export const SUV = {
  skin: 'suv', glass: 'suvG', L: 4.72, W: 1.94, r: 0.38, fo: 0.88, ro: 0.92, clear: 0.24, belt: 1.12, wheel: 2, tw: 0.25, lf: 0.6, lr: 0.42, ef: 0.76, gapR: 0.055, rim: 0.66,
  top: [[-2.3, 0.88], [-2.05, 0.95], [-1.6, 1.0], [-1.1, 1.05], [0, 1.09], [1.0, 1.12], [1.9, 1.13], [2.35, 1.09]],
  nose: [[0.22, 0.16], [0.34, 0.05], [0.5, 0], [0.7, 0], [0.84, 0.025], [0.92, 0.1]], tailP: [[0.22, 0.22], [0.36, 0.05], [0.5, 0], [0.7, 0.02], [0.9, 0.05], [1.12, 0.07]],
  face: 'bold', tail: 'tall', tailH2: 0.13, lampY: 0.83, tailY: 0.95, plateY: 0.66, plateF: 0.43, crease: 0.86, doors: [-0.84, 0.2, 1.14], gate: true, cladding: true, chrome: true, rails: [0.6, -0.05, 1.72], spoiler: true, headX: 0.64,
  house: { f0: -1.2, f1: -0.42, r0: 2.24, r1: 1.86, y0: 1.02, y1: 1.67, w: [0.87, 0.67], top: [[-0.5, 1.635], [0.1, 1.69], [0.9, 1.69], [1.8, 1.645]], dlo: [1.66, 1.9], pillars: [0.25, 1.17], seats: [-0.08, 0.82], rearY: 1.18, rearW: 0.9, lr: [0.32, 0.28], lf: [0.4, 0.3], bowR: 0.05 },
};
export const PICKUP = {
  skin: 'pickup', glass: 'pickupG', L: 5.35, W: 1.96, r: 0.4, fo: 0.92, ro: 1.18, clear: 0.3, belt: 1.17, wheel: 3, tw: 0.27, lf: 0.55, lr: 0.22, ef: 0.72, er: 0.55, gapR: 0.065, rim: 0.62, lift: 0.1,
  top: [[-2.6, 0.99], [-2.35, 1.05], [-1.8, 1.09], [-1.3, 1.12], [0, 1.15], [1.0, 1.165], [2.6, 1.17]],
  nose: [[0.28, 0.16], [0.42, 0.03], [0.55, 0], [0.8, 0], [0.94, 0.02], [1.04, 0.09]], tailP: [[0.28, 0.16], [0.4, 0.02], [0.56, 0], [0.62, 0.06], [0.8, 0.07], [1.17, 0.07]],
  face: 'bold', tail: 'tall', tailH2: 0.19, lampY: 0.92, tailY: 0.95, plateY: 0.5, plateF: 0.49, crease: 0.95, doors: [-1.12, -0.1, 0.8], gate: true, cladding: true, bed: [1.12, 2.52], exhaust: [], headX: 0.66, tailX: 0.82,
  crown: [[-2.67, 0.02], [-2.1, 0.05], [-1.4, 0.06], [1.05, 0.01], [2.67, 0.005]],
  house: { f0: -1.5, f1: -0.72, r0: 1.06, r1: 0.88, y0: 1.08, y1: 1.76, w: [0.88, 0.68], top: [[-0.8, 1.73], [-0.2, 1.785], [0.4, 1.785], [0.9, 1.75]], dlo: [0.72, 0.84], pillars: [-0.04], seats: [-0.42, 0.38], rearY: 1.24, rearW: 0.82, lr: [0.14, 0.12], er: 0.5, bowR: 0 },
};
export const COUPE = {
  skin: 'coupe', glass: 'coupeG', L: 4.5, W: 1.9, r: 0.35, fo: 0.9, ro: 0.98, clear: 0.125, belt: 0.84, wheel: 4, tw: 0.27, lf: 0.85, lr: 0.6, ef: 0.9, er: 0.74, flare: 0.045, rim: 0.74, skirt: 0.07,
  top: [[-2.15, 0.555], [-1.9, 0.655], [-1.65, 0.735], [-1.3, 0.772], [-0.9, 0.775], [0, 0.805], [0.9, 0.87], [1.35, 0.895], [1.8, 0.88], [2.2, 0.86]],
  nose: [[0.1, 0.1], [0.18, 0.02], [0.3, 0.01], [0.42, 0.02], [0.5, 0.06], [0.58, 0.14]], tailP: [[0.1, 0.24], [0.26, 0.08], [0.4, 0.02], [0.55, 0], [0.68, 0.03], [0.8, 0.05], [0.87, 0.0]],
  face: 'blade', tail: 'rings', lampY: 0.575, tailY: 0.69, plateY: 0.49, plateF: 0, crease: 0.6, doors: [-0.72, 0.5], vents: true, exhaust: [0.42, 0.54], mz: 0.66, blackRoof: true,
  house: { f0: -1.12, f1: -0.12, r0: 1.92, r1: 0.55, y0: 0.76, y1: 1.24, w: [0.8, 0.52], top: [[-0.2, 1.215], [0.15, 1.25], [0.45, 1.245], [0.8, 1.2]], dlo: [0.62, 1.1], pillars: [0.56], seats: [0.02], rearY: 0.93, rearW: 0.82, lr: [0.5, 0.3] },
};
export const ESTATE = {
  ...SEDAN, skin: 'estate', glass: 'estateG', L: 4.82, wheel: 5, tail: 'hook', gate: true, chrome: true, tailY: 0.86, plateY: 0.62, rails: [0.5, 0.05, 1.75], spoiler: true, lr: 0.44, ro: 1.09,
  top: [[-2.32, 0.665], [-2.1, 0.71], [-1.8, 0.77], [-1.4, 0.825], [-1.0, 0.88], [0, 0.925], [1.0, 0.955], [1.8, 0.975], [2.41, 0.96]], tailP: [[0.15, 0.22], [0.28, 0.07], [0.42, 0.01], [0.55, 0], [0.7, 0.02], [0.97, 0.06]],
  house: { f0: -1.2, f1: -0.28, r0: 2.26, r1: 1.82, y0: 0.88, y1: 1.44, w: [0.83, 0.6], top: [[-0.4, 1.4], [0.1, 1.455], [0.9, 1.45], [1.75, 1.405]], dlo: [1.62, 1.92], pillars: [0.2, 1.08], seats: [-0.12, 0.72], rearY: 1.02, rearW: 0.9, lr: [0.32, 0.28], bowR: 0.05 },
};

// ---- taxi and police -------------------------------------------------------------------------------
const DZ = [-0.93, 1.06], LIV = (n, over) => [{ name: n + 'R', side: 1, z0: DZ[0], z1: DZ[1], region: regions[n + 'R'], over }, { name: n + 'L', side: -1, z0: DZ[0], z1: DZ[1], region: regions[n + 'L'], over }];
const check = (p, y, n, d, a, c2) => { for (let j = 0; j < n; j++) for (let i = 0; i < 60; i++) { const z = DZ[0] - 0.1 + i * d; if (z > DZ[1] + 0.1) break; const c = (i + j) % 2 ? a : c2; if (c) p.fill('side', rect(z, y + j * d * 0.82, z + d, y + (j + 1) * d * 0.82), { c, k: 0.9 }); } };
const taxiSide = (p) => { check(p, 0.74, 2, 0.056, '#101112', null); p.text('side', [0.1, 0.565], 'TAXI', 0.17, { c: '#101112', k: 0.9 }, '900', 1.2); p.text('side', [0.1, 0.42], '24 H  ·  AIRPORT', 0.052, { c: '#101112', k: 0.9 }, '700', 1.2); };
const policeSide = (p) => {
  p.fill('side', [[DZ[0] - 0.2, 0.6], [DZ[1] + 0.2, 0.66], [DZ[1] + 0.2, 0.9], [DZ[0] - 0.2, 0.86]], { c: ['#123a9c', '#0a2468'], k: 0.9 }); check(p, 0.44, 2, 0.075, '#0a2468', '#d8c21a');
  p.text('side', [0.08, 0.755], 'POLICE', 0.17, { c: '#ffffff', k: 0.8 }, '900', 1.5);
};
export const taxi = (lod) => car({ ...SEDAN, wheel: 1, zs: DZ, alts: LIV('taxi', taxiSide), extra: (b, S, G) => {
  const y = G.top(0.12) - 0.005; b.box(-0.2, 0.2, y, y + 0.03, 0.04, 0.2, M.trim); b.box(-0.3, 0.3, y + 0.03, y + 0.18, 0.05, 0.19, mapped(M.white, { axis: 'x', region: regions.sign, a0: -0.3, a1: 0.3, y0: y + 0.03, y1: y + 0.18 }, 7), 0.02);
} }, lod);
// low, wide and quick: a sports coupe in service colours, slim strobes instead of a tall bar
const PZ = [-0.72, 0.62], PLIV = [['policeR', 1], ['policeL', -1]].map(([name, side]) => ({ name, side, z0: PZ[0], z1: PZ[1], region: regions[name], over: (p) => {
  p.fill('side', [[PZ[0] - 0.2, 0.47], [PZ[1] + 0.2, 0.52], [PZ[1] + 0.2, 0.77], [PZ[0] - 0.2, 0.7]], { c: ['#123a9c', '#0a2468'], k: 0.9 });
  for (let j = 0; j < 2; j++) for (let i = 0; i < 30; i++) p.fill('side', rect(-0.9 + i * 0.066, 0.3 + j * 0.055, -0.9 + (i + 1) * 0.066, 0.355 + j * 0.055), { c: (i + j) % 2 ? '#0a2468' : '#d8c21a', k: 0.9 });
  p.text('side', [-0.05, 0.62], 'POLICE', 0.16, { c: '#ffffff', k: 0.8 }, '900', 1.25);
} }));
export const police = (lod) => car({ ...COUPE, W: 1.94, flare: 0.055, tw: 0.29, wheel: 4, zs: PZ, alts: PLIV, capMat: { ...mat('#123a9c', 0.3, 0.12), l: 9 }, bar: [0.36, 1.31, 0.32], house: { ...COUPE.house },
  extra: (b, S, G, l) => {
    const z = 0.32, y = G.top(z, 0) + 0.012;
    b.box(-0.52, 0.52, y, y + 0.022, z - 0.09, z + 0.09, M.trim, 0.008);
    for (const s of [-1, 1]) { b.box(s * 0.06, s * 0.51, y + 0.022, y + 0.07, z - 0.08, z + 0.08, s < 0 ? M.red : M.blue, 0.018); if (l < 1) for (const x of [0.2, 0.36]) b.box(s * x - 0.003, s * x + 0.003, y + 0.022, y + 0.072, z - 0.083, z + 0.083, M.gloss); }
    // splitter, grille strobes, rear wing on two blades
    b.box(-0.62, 0.62, 0.105, 0.125, -2.2, -1.9, M.gloss, 0.008); b.box(-0.24, -0.1, 0.36, 0.4, -2.295, -2.26, M.red, 0.006); b.box(0.1, 0.24, 0.36, 0.4, -2.295, -2.26, M.blue, 0.006);
    b.sweep([[-0.86, 1.02, 2.07], [-0.5, 1.045, 2.1], [0, 1.055, 2.11], [0.5, 1.045, 2.1], [0.86, 1.02, 2.07]], [[0.13, 0.014], [0.14, 0.017], [0.145, 0.018], [0.14, 0.017], [0.13, 0.014]], M.gloss, 8, 2);
    for (const s of [-1, 1]) { b.box(s * 0.52, s * 0.535, 0.84, 1.035, 2.02, 2.14, M.trim); b.box(s * 0.85, s * 0.865, 0.98, 1.06, 1.94, 2.22, M.gloss); }
  } }, lod);

// ---- panel van --------------------------------------------------------------------------------------
const VAN = {
  skin: 'van', glass: 'vanG', L: 5.6, W: 2.04, r: 0.35, fo: 0.95, ro: 1.12, clear: 0.24, belt: 1.12, wheel: 3, tw: 0.23, lf: 0.5, lr: 0.2, ef: 0.74, er: 0.5, gapR: 0.06, rim: 0.64, taperF: 0.14, taperR: 0.02, re: 0.06,
  top: [[-2.7, 0.94], [-2.45, 1.0], [-2.1, 1.07], [-1.7, 1.12], [0, 1.14], [2.8, 1.14]], sideIn: [[0, 0.05], [0.1, 0.02], [0.3, 0.005], [0.6, 0], [1, 0.012]],
  nose: [[0.22, 0.12], [0.34, 0.02], [0.5, 0], [0.7, 0.02], [0.86, 0.07], [0.98, 0.2]], tailP: [[0.22, 0.12], [0.34, 0.02], [0.5, 0], [0.56, 0.05], [1.14, 0.06]],
  face: 'bold', tail: 'tall', tailH2: 0.2, lampY: 0.84, tailY: 0.94, plateY: 0.72, plateF: 0.46, crease: 0.72, doors: [-1.62, -0.55], gate: true, cladding: true, exhaust: [], headX: 0.72, tailX: 0.9, mz: 0.52, mirror: M.trim, capK: 0.12, fin: false,
  house: { f0: -2.1, f1: -1.12, r0: 2.74, r1: 2.7, y0: 1.04, y1: 2.36, w: [1.0, 0.86], top: [[-1.3, 2.26], [-0.8, 2.36], [0.4, 2.4], [2.7, 2.38]], dlo: [-0.68, -0.6], pillars: [-0.62], seats: [-1.0], rearY: 1.42, rearW: 0.8, lr: [0.14, 0.12], lf: [0.46, 0.3], er: 0.5, bowR: 0, rail: 0.52, crown: 0.05 },
  houseOver: (p, S) => { // sliding door, roof gutter, split rear doors
    p.gap('side', [[-0.55, 1.0], [-0.52, 2.2]]); p.gap('side', [[0.55, 1.0], [0.56, 2.2]]); p.line('side', [[0.6, 1.24], [2.3, 1.24]], 0.03, { c: '#0c0d0e', k: 0 }); p.gap('rear', [[-0.02, 1.0], [-0.02, 2.3]]); p.gap('rear', [[0.8, 1.0], [0.78, 2.28]]);
    p.shade('at', 0, 1.0, S.U, 1.45, [0, 0.12]);
  },
};
export const VANT = (b, S, G) => { // lettering on a thin panel that follows the side
  const y0 = 1.42, y1 = 2.02, z0 = 0.7, z1 = 2.45, m = mapped(M.skin, { region: regions.vanT, a0: z0, a1: z1, y0, y1 });
  for (const s of [-1, 1]) b.grid(Array.from({ length: 5 }, (_, i) => Array.from({ length: 4 }, (_, j) => { const y = lerp(y0, y1, i / 4), z = lerp(z0, z1, j / 3); return [s * (G.x(z, y) + 0.004), y, z]; })), () => m, () => [0, 1.7, 1.6]);
};
export const van = (lod) => car({ ...VAN, extra: (b, S, G, l) => { if (l < 1) VANT(b, S, G); } }, lod);
