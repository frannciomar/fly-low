// The six machines, all fully faired superbikes: low clip-ons, screen, attack position. Each entry shapes the parts the
// rider sees: screen, fairing, lining, mirrors, tank, yoke, frame, instruments. Colours live in themes.js.
const star = (cx, cv, r, k = 0.30) => Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, q = i & 1 ? r * 0.42 : r; return [cx + Math.cos(a) * q, cv + Math.sin(a) * q * k]; });

export const DESIGNS = {
  // glass: w width, base drop of the rim, h height, sq outline exponent (low = square), rake, bubble, facet = flat panes
  // skin: at/ridge = shoulder line, belly = bulge below it. mirror: w,h half sizes, p outline (2 round, high square)
  japao: { // folded blades: sharp shoulder, pointed screen
    glass: { w: 1, base: 0.100, h: 0.172, sq: 0.78, rake: 0.21, bubble: 0.010, facet: 0 }, skin: { at: 0.36, ridge: 0.050, belly: -0.006 }, lining: 'louvre',
    mirror: { w: 0.068, h: 0.031, p: 4.2, taper: 0.42, rise: 0.016, stem: 'wing' }, wings: 1,
    tank: { w: 1, up: 0, hump: 0, section: [[0, 0, 0], [0.30, 0.46, 0.030], [0.56, 0.86, 0.25], [0.78, 1, 0.56], [1, 0.86, 1]], cap: 'race' },
    graphics: [{ c: 'accent', q: [[0.06, 0.36], [0.27, 0.36], [0.30, 1], [0.20, 1]] }, { c: 'accent', q: [[0.34, 0.08], [0.40, 0.08], [0.54, 0.74], [0.50, 0.74]] }],
    yoke: [[0.034, 0.03], [0.064, 0.026], [0.104, 0.039], [0.137, 0.023], [0.137, -0.023], [0.104, -0.039], [0.07, -0.027], [0.04, -0.036]], tail: -0.052, spline: true, nut: 6, forkCap: 'race',
    frame: 'spar', damper: true, engine: 'volute',
    pod: { pts: [[0.128, -0.118], [0.176, -0.088], [0.192, 0.06], [0.176, 0.118], [0.118, 0.148]], screws: [[0.168, -0.066], [0.168, 0.092]], extra: 'blade' },
    dials: { tach: [-0.232, -0.052], boost: [0.212, -0.066], lamp: [-0.1725, 0.046], sides: 0 },
  },
  brasil: { // plumage: overlapping ribs, swept feathers, high race screen
    glass: { w: 0.98, base: 0.092, h: 0.200, sq: 0.54, rake: 0.19, bubble: 0.018, facet: 0 }, skin: { at: 0.50, ridge: 0.030, belly: 0.022 }, lining: 'feather',
    mirror: { w: 0.062, h: 0.036, p: 2.6, taper: 0.30, rise: 0.008, stem: 'blade' }, wings: 3,
    tank: { w: 0.97, up: 0.002, hump: 0.014, section: [[0, 0, 0], [0.26, 0.44, 0.055], [0.54, 0.82, 0.24], [0.80, 1, 0.52], [1, 0.78, 1]], cap: 'race' },
    graphics: [0, 1, 2].map((i) => ({ c: ['accent', 'body', 'accent'][i], q: [[0.10 + i * 0.13, 0.50 + i * 0.03], [0.21 + i * 0.13, 0.46 + i * 0.03], [0.50 + i * 0.11, 0.06 + i * 0.12], [0.43 + i * 0.11, 0.06 + i * 0.12]] })),
    yoke: [[0.040, 0.036], [0.072, 0.036], [0.104, 0.036], [0.134, 0.018], [0.132, -0.020], [0.104, -0.036], [0.074, -0.044], [0.036, -0.044]], tail: -0.040, spline: true, nut: 12, forkCap: 'race',
    frame: 'trellis3', damper: false, engine: 'pipe',
    pod: { pts: [[0.110, -0.128], [0.172, -0.120], [0.196, -0.060], [0.196, 0.070], [0.166, 0.134], [0.100, 0.150]], spline: true, screws: [[0.170, -0.084], [0.170, 0.098]], extra: 'feathers' },
    dials: { tach: [-0.226, 0.080], boost: [0.212, 0.088], lamp: [-0.186, -0.046], sides: 20 },
  },
  italia: { // electric: low, narrow, double bubble; a finned battery cover where others carry fuel
    glass: { w: 0.94, base: 0.112, h: 0.150, sq: 0.66, rake: 0.25, bubble: 0.034, facet: 0 }, skin: { at: 0.30, ridge: 0.030, belly: 0.012 }, lining: 'smooth',
    mirror: { w: 0.072, h: 0.027, p: 2.8, taper: 0.55, rise: 0.012, stem: 'blade' }, wings: 2, electric: true,
    tank: { w: 0.95, up: 0.002, hump: -0.004, section: [[0, 0, 0], [0.34, 0.54, 0.004], [0.52, 0.84, 0.16], [0.76, 1, 0.50], [1, 0.80, 1]], cap: 'battery' },
    graphics: [{ c: 'accent', q: [[0.36, 0.06], [0.42, 0.06], [0.56, 0.98], [0.52, 0.98]] }],
    yoke: [[0.026, 0.030], [0.058, 0.014], [0.088, 0.034], [0.116, 0.036], [0.138, 0.010], [0.130, -0.026], [0.104, -0.038], [0.078, -0.024], [0.046, -0.018], [0.026, -0.030]], tail: -0.036, spline: true, nut: 8, forkCap: 'race',
    frame: 'trellis', damper: true, engine: 'volts',
    pod: { pts: [[0.120, -0.124], [0.172, -0.112], [0.180, 0.030], [0.164, 0.118], [0.070, 0.158]], screws: [[0.166, -0.080], [0.160, 0.092]], extra: 'volts' },
    dials: { tach: [0.232, -0.030], boost: [-0.212, -0.056], lamp: [0.168, 0.102], sides: 0 },
  },
  eua: { // muscle: wide shoulders, twin ram-air ducts, long double stripe, polished billet
    glass: { w: 1.03, base: 0.086, h: 0.156, sq: 0.44, rake: 0.20, bubble: 0.006, facet: 0 }, skin: { at: 0.58, ridge: 0.024, belly: 0.034 }, lining: 'duct',
    mirror: { w: 0.060, h: 0.038, p: 3.4, taper: 0.12, rise: 0, stem: 'twin' }, wings: 1,
    tank: { w: 1.10, up: 0.002, hump: 0.010, round: true, section: [[0, 0, 0], [0.30, 0.46, 0.09], [0.56, 0.78, 0.30], [0.78, 0.96, 0.62], [1, 0.98, 1]], cap: 'billet' },
    graphics: [{ c: 'accent', q: [[0.19, 0.06], [0.29, 0.06], [0.29, 1], [0.19, 1]] }, { c: 'accent', q: [[0.32, 0.06], [0.34, 0.06], [0.34, 1], [0.32, 1]] }, { c: 'accent', poly: star(0.60, 0.42, 0.10) }],
    yoke: [[0.040, 0.038], [0.080, 0.040], [0.118, 0.036], [0.140, 0.014], [0.140, -0.016], [0.118, -0.038], [0.080, -0.044], [0.040, -0.050]], tail: -0.052, spline: true, nut: 24, forkCap: 'dome',
    frame: 'tubes', damper: true, engine: 'volute',
    pod: { pts: [[0.110, -0.130], [0.176, -0.112], [0.204, -0.040], [0.204, 0.050], [0.176, 0.128], [0.100, 0.152]], spline: true, screws: [[0.174, -0.070], [0.174, 0.086]], extra: 'vents' },
    dials: { tach: [-0.250, -0.126], boost: [0.216, -0.066], lamp: [-0.176, 0.060], sides: 28 },
  },
  noruega: { // cut from ice: flat planes and hexagons
    glass: { w: 1, base: 0.100, h: 0.186, sq: 0.66, rake: 0.20, bubble: 0, facet: 5 }, skin: { at: 0.44, ridge: 0.058, belly: -0.014 }, lining: 'facet',
    mirror: { w: 0.062, h: 0.037, p: 0, sides: 6, taper: 0, rise: 0, stem: 'blade' }, wings: 1,
    tank: { w: 1, up: 0.004, hump: 0.006, section: [[0, 0, 0], [0.22, 0.34, 0.004], [0.52, 0.80, 0.18], [0.74, 1, 0.58], [1, 0.70, 1]], cap: 'hex' },
    graphics: [{ c: 'accent', q: [[0.22, 0.10], [0.50, 0.30], [0.50, 0.42], [0.22, 0.24]] }, { c: 'body', q: [[0.22, 0.30], [0.50, 0.50], [0.50, 0.78], [0.22, 0.58]] }, { c: 'accent', q: [[0.22, 0.64], [0.50, 0.84], [0.50, 0.90], [0.22, 0.72]] }],
    yoke: [[0.030, 0.036], [0.070, 0.022], [0.092, 0.038], [0.120, 0.038], [0.142, 0.000], [0.120, -0.038], [0.092, -0.038], [0.060, -0.022], [0.028, -0.046]], tail: -0.046, spline: false, nut: 6, forkCap: 'hex',
    frame: 'spar', damper: false, engine: 'pipe',
    pod: { pts: [[0.150, -0.128], [0.214, 0.004], [0.150, 0.150]], screws: [[0.182, -0.030], [0.182, 0.040]], extra: 'bars' },
    dials: { tach: [0.236, -0.046], boost: [0.213, 0.104], lamp: [-0.176, 0.050], sides: 6 },
  },
  russia: { // armoured interceptor: square shoulders, bolted plates, flat three-pane screen
    glass: { w: 1.02, base: 0.090, h: 0.164, sq: 0.36, rake: 0.21, bubble: 0, facet: 3 }, skin: { at: 0.62, ridge: 0.044, belly: 0.008 }, lining: 'plate',
    mirror: { w: 0.063, h: 0.033, p: 9, taper: 0.10, rise: 0, stem: 'blade' }, wings: 2,
    tank: { w: 1.05, up: 0.004, hump: 0.004, section: [[0, 0, 0], [0.42, 0.70, 0.010], [0.58, 0.90, 0.10], [0.82, 1, 0.62], [1, 0.98, 1]], cap: 'lever' },
    graphics: [{ c: 'accent', q: [[0, 0.50], [0.58, 0.40], [0.58, 0.52], [0, 0.62]] }, { c: 'under', q: [[0, 0.655], [0.58, 0.555], [0.58, 0.585], [0, 0.685]] }],
    yoke: [[0.044, 0.040], [0.136, 0.040], [0.142, 0.034], [0.142, -0.034], [0.136, -0.040], [0.060, -0.040], [0.044, -0.052]], tail: -0.052, spline: false, nut: 4, forkCap: 'block',
    frame: 'tubes', damper: true, engine: 'volute',
    pod: { pts: [[0.178, -0.130], [0.190, -0.118], [0.190, 0.138], [0.178, 0.150]], screws: [[0.174, -0.114], [0.174, 0.134], [0.174, 0.010]], extra: 'handles' },
    dials: { tach: [-0.236, -0.046], boost: [-0.213, 0.104], lamp: [0.176, 0.050], sides: 8 },
  },
};
/** The machine being built. Geometry modules read it at build time only. */
export const D = { id: '' };
export function setDesign(id) { if (!DESIGNS[id]) id = 'japao'; if (D.id === id) return false; for (const k in D) delete D[k]; Object.assign(D, DESIGNS[id], { id }); return true; }
setDesign('japao');
