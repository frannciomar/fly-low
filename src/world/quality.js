// Cost of the world per graphics level. fx: 0 plain, 1 relief, 2 full detail shaders.
export const TIERS = {
  baixa: { name: 'baixa', fx: 0, ahead: 6, back: 1, farN: 3, coarse: true, dens: 0.38, grass: 0.30, near: 0.42, reach: 0.62, side: 330, texN: 256, leafPx: 256, signK: 0.5, clouds: 1, cn: 60, detail: 0, cast: false, mirror: 70 },
  media: { name: 'media', fx: 1, ahead: 8, back: 1, farN: 4, coarse: true, dens: 0.72, grass: 0.62, near: 0.66, reach: 0.85, side: 520, texN: 512, leafPx: 512, signK: 1, clouds: 1, cn: 84, detail: 1, cast: true, mirror: 110 },
  alta: { name: 'alta', fx: 2, ahead: 10, back: 2, farN: 4, coarse: false, dens: 1, grass: 1, near: 1, reach: 1, side: 720, texN: 512, leafPx: 512, signK: 1, clouds: 2, cn: 116, detail: 2, cast: true, mirror: 140 },
};
export const pickTier = (q, mobile) => TIERS[q] || (mobile ? TIERS.media : TIERS.alta);

// 'auto': follows the measured frame time with a single budget factor (0.45 .. 1) that trims the draw
// distance and number of props. No rebuilds, so it never causes a hitch of its own.
export class Governor {
  constructor() { this.k = 1; this.avg = 0; this.t = 0; this.raises = 0; }
  step(dt, on) {
    if (!on) { this.k = 1; this.t = 0; this.avg = 0; return false; }
    if (dt <= 0 || dt > 0.2) return false;             // throttled tab, hidden pane or a loading spike
    this.avg = this.avg ? this.avg + (dt - this.avg) * 0.03 : dt; this.t += dt;
    if (this.t < 3) return false;
    const was = this.k;
    if (this.avg > 0.0195) { this.k = Math.max(0.45, this.k - 0.12); this.t = 0; } else if (this.avg < 0.0172 && this.t > 25 && this.raises < 3 && this.k < 1) { this.k = Math.min(1, this.k + 0.08); this.raises++; this.t = 0; }
    return was !== this.k;
  }
}
