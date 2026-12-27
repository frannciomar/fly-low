// One canvas atlas for every livery. Texels multiply the paint, so white = untouched.
import * as THREE from 'three';

const N = 1024;
const px = { // aspect ratios match the panels they are projected on (see models.js)
  police: [0, 100, 530, 142], taxi: [540, 100, 480, 142], trailer: [0, 250, 1024, 222], bus: [0, 480, 1024, 64],
  tv: [0, 552, 560, 177], heliPolice: [0, 735, 560, 140], van: [0, 882, 500, 133], sign: [580, 560, 160, 43], plate: [580, 612, 160, 42],
};
// [u0, v0, u1, v1], v up; inset avoids bleeding
export const regions = Object.fromEntries(Object.entries(px).map(([k, [x, y, w, h]]) => [k, [(x + 2) / N, 1 - (y + h - 2) / N, (x + w - 2) / N, 1 - (y + 2) / N]]));

export function createAtlas(renderer) {
  if (typeof document === 'undefined') {
    const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t;
  }
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, N, N);
  g.textBaseline = 'middle'; g.textAlign = 'center';
  const at = (k, f) => { const [x, y, w, h] = px[k]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); f(w, h); g.restore(); };
  const text = (s, x, y, size, col, font = '900 italic', max) => { g.fillStyle = col; g.font = `${font} ${size}px "Helvetica Neue", Arial, sans-serif`; g.fillText(s, x, y, max); };

  at('police', (w, h) => {
    g.fillStyle = '#0b2a86'; g.fillRect(16, 8, w - 32, 22);
    for (let i = 0; i < 31; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#0b2a86' : '#e8c400'; g.fillRect(16 + i * 16, 104 + j * 13, 16, 13); }
    text('POLICE', w / 2, 69, 66, '#0a1c55', '900');
  });
  at('taxi', (w) => {
    for (let i = 0; i < 32; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) { g.fillStyle = '#111'; g.fillRect(i * w / 32, 94 + j * 15, w / 32, 15); }
    text('NYC TAXI', w / 2, 52, 68, '#111', '800');
  });
  at('trailer', (w, h) => {
    g.fillStyle = '#c8102e'; g.beginPath(); g.moveTo(40, h); g.lineTo(230, h); g.lineTo(330, 0); g.lineTo(140, 0); g.fill();
    g.fillStyle = '#14181f'; g.beginPath(); g.moveTo(245, h); g.lineTo(275, h); g.lineTo(375, 0); g.lineTo(345, 0); g.fill();
    text('FLY LOW', 670, 92, 130, '#14181f', '900 italic', 580); text('WORLD FREIGHT', 670, 182, 42, '#c8102e', '700');
  });
  at('bus', (w, h) => {
    const G = g.createLinearGradient(0, 0, w, 0); G.addColorStop(0, '#fff'); G.addColorStop(0.2, '#0f6fb8'); G.addColorStop(0.8, '#0aa39a'); G.addColorStop(1, '#fff');
    g.fillStyle = G; g.fillRect(0, 7, w, h - 14); text('AROUND THE WORLD', w / 2, h / 2 + 2, 36, '#fff', '800 italic');
  });
  at('tv', (w, h) => {
    g.fillStyle = '#c40d1e'; g.fillRect(8, 26, w - 16, h - 52);
    text('FLY LOW', 200, h / 2 + 4, 84, '#fff', '900 italic', 350);
    g.fillStyle = '#fff'; g.fillRect(392, 42, 144, h - 84); text('TV', 464, h / 2 + 4, 78, '#c40d1e', '900');
  });
  at('heliPolice', (w, h) => { g.fillStyle = '#c9a227'; g.fillRect(8, 8, w - 16, 8); g.fillRect(8, h - 16, w - 16, 8); g.fillStyle = '#0b1c50'; g.fillRect(8, 16, w - 16, h - 32); text('POLICE', w / 2, h / 2 + 4, 92, '#fff', '900'); });
  at('van', (w) => { text('EXPRESS', w / 2, 54, 78, '#1b3f8b', '900 italic'); g.fillStyle = '#e06a10'; g.fillRect(70, 104, w - 140, 10); });
  at('sign', (w, h) => { g.fillStyle = '#ffd84a'; g.fillRect(0, 0, w, h); text('TAXI', w / 2, h / 2 + 2, 36, '#111', '900'); });
  at('plate', (w, h) => { g.fillStyle = '#e6e6df'; g.fillRect(0, 0, w, h); text('FLY 2000', w / 2, h / 2 + 2, 29, '#222', '700'); });

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() || 1);
  return t;
}
