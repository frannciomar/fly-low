// Shared art: rims, number plates, taxi sign. Painted in pixels, not in metres.
import { drawLogo } from '../core/logo.js';
import { px, PLATES } from './atlas.js';

const RIMS = ['twin', 'five', 'star', 'steel', 'ten', 'blade'];
function rim(p, i) {
  const [, , w, h] = px['wheel' + i], R = h / 2 - 1, kind = RIMS[i], { g, m } = p, ox = px['wheel' + i][0], oy = px['wheel' + i][1];
  const both = (f) => { for (const [c, k] of [[g, 0], [m, 1]]) { c.save(); c.translate(ox + R + 1, oy + h / 2); f(c, k); c.restore(); } };
  const disc = (r, col, cls, a0 = 0, a1 = 7) => both((c, k) => { c.beginPath(); c.arc(0, 0, r * R, a0, a1); c.fillStyle = k ? cls < 0.2 ? '#000' : 'rgb(255,0,0)' : col; c.fill(); });
  both((c, k) => { c.fillStyle = k ? 'rgb(0,0,0)' : '#0a0b0c'; c.fillRect(-R - 2, -R - 2, R * 2 + 4, R * 2 + 4); });
  disc(1, '#b9bec3', 0.45); disc(0.93, '#0b0c0d', 0.05);
  // brake disc and caliper seen through the spokes
  disc(0.68, '#6d6f71', 0.35); disc(0.6, '#8c8e90', 0.4); disc(0.36, '#1a1b1d', 0.1);
  both((c, k) => { c.beginPath(); c.arc(0, 0, 0.7 * R, -0.45, 0.45); c.arc(0, 0, 0.42 * R, 0.45, -0.45, true); c.closePath(); c.fillStyle = k ? 'rgb(255,0,0)' : i === 4 ? '#a81414' : '#3a3d40'; c.fill(); });
  const spoke = (n, f, off = 0) => both((c, k) => { for (let s = 0; s < n; s++) { c.save(); c.rotate((s + off) / n * Math.PI * 2); c.scale(R, R); f(c, k); c.restore(); } });
  const dark = i === 4 || i === 5, face = dark ? ['#4a4e53', '#24272a'] : ['#e3e6e8', '#8f959b'];
  const arm = (w0, w1, r0 = 0.12, r1 = 0.96) => (c, k) => {
    if (!k) { c.fillStyle = 'rgba(0,0,0,.55)'; c.beginPath(); c.moveTo(-w0 - 0.03, -r0); c.lineTo(-w1 - 0.035, -r1); c.lineTo(w1 + 0.035, -r1); c.lineTo(w0 + 0.03, -r0); c.fill(); }
    const G = c.createLinearGradient(-w1, 0, w1, 0); G.addColorStop(0, face[1]); G.addColorStop(0.3, face[0]); G.addColorStop(0.62, face[0]); G.addColorStop(1, face[1]);
    c.fillStyle = k ? 'rgb(255,0,0)' : G; c.beginPath(); c.moveTo(-w0, -r0); c.lineTo(-w1, -r1); c.lineTo(w1, -r1); c.lineTo(w0, -r0); c.fill();
  };
  if (kind === 'twin') { for (const o of [-0.115, 0.115]) spoke(5, arm(0.06, 0.05), o); }
  else if (kind === 'five') spoke(5, arm(0.13, 0.1));
  else if (kind === 'star') { spoke(6, arm(0.11, 0.15)); spoke(6, (c, k) => { if (!k) { c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 0.05; c.beginPath(); c.moveTo(0, -0.4); c.lineTo(0, -0.92); c.stroke(); } }); }
  else if (kind === 'ten') spoke(10, arm(0.05, 0.045));
  else if (kind === 'blade') spoke(7, (c, k) => { c.transform(1, 0, 0.28, 1, 0, 0); arm(0.09, 0.075)(c, k); });
  else { // pressed steel: dished plate with round holes and wheel nuts
    disc(0.92, '#83888d', 0.35); disc(0.74, '#6e7378', 0.3); disc(0.5, '#8d9297', 0.35);
    spoke(10, (c, k) => { c.beginPath(); c.arc(0, -0.63, 0.085, 0, 7); c.fillStyle = k ? '#000' : '#08090a'; c.fill(); });
  }
  if (!dark) disc(1, 'rgba(255,255,255,0)', 0.45, 0, 0);
  both((c, k) => { c.lineWidth = R * 0.05; c.strokeStyle = k ? 'rgb(255,0,0)' : dark ? '#777c81' : '#dfe2e5'; c.beginPath(); c.arc(0, 0, R * 0.955, 0, 7); c.stroke(); });
  disc(0.2, dark ? '#33373b' : '#a4aab0', 0.45); disc(0.15, '#16181a', 0.45); disc(0.05, '#8f959a', 0.5);
  spoke(5, (c, k) => { c.beginPath(); c.arc(0, -0.225, 0.028, 0, 7); c.fillStyle = k ? 'rgb(255,0,0)' : '#24272a'; c.fill(); }, 0.5);
  // the same face averaged over a turn: what the eye sees once the wheel is spinning fast
  for (const c of [g, m]) {
    const s = document.createElement('canvas'); s.width = s.height = h; const q = s.getContext('2d'), t = c.getTransform(), N = 40;
    q.drawImage(c.canvas, ox * t.a, oy * t.a, h * t.a, h * t.a, 0, 0, h, h);
    c.save(); c.translate(ox + w / 2 + h / 2, oy + h / 2); c.beginPath(); c.arc(0, 0, R, 0, 7); c.clip();
    for (let k = 0; k < N; k++) { c.globalAlpha = 1 / (k + 1); c.save(); c.rotate(k / N * Math.PI * 2); c.drawImage(s, -h / 2, -h / 2); c.restore(); }
    c.restore();
  }
}
const PLATE = ['FLW 2A18', 'KMH 4420', 'RJV 7C31', 'ZEN 0 417', 'TRK 88 52', 'NVA 3D09', 'QLO 6 230', 'BYK 5E77'];
function plates(p) {
  const [x, y, w, h] = px.plates, d = h / PLATES, { g, m } = p; m.fillStyle = 'rgb(0,0,0)'; m.fillRect(x, y, w, h);
  PLATE.forEach((s, i) => {
    const Y = y + i * d, yellow = i === 4; g.fillStyle = yellow ? '#e2b81e' : '#e7e8e4'; g.fillRect(x, Y, w, d); g.fillStyle = i % 3 === 1 ? '#1c2024' : '#1d47a0'; if (i % 2) g.fillRect(x, Y, 13, d); else g.fillRect(x, Y, w, 6);
    g.strokeStyle = '#25282b'; g.lineWidth = 1.5; g.strokeRect(x + 1.5, Y + 1.5, w - 3, d - 3); g.fillStyle = '#17191b'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 19px "Helvetica Neue", Arial, sans-serif'; g.fillText(s, x + w / 2 + (i % 2 ? 6 : 0), Y + d / 2 + (i % 2 ? 1 : 3.5), w - 24);
  });
}
function sign(p) { const [x, y, w, h] = px.sign, { g, m } = p; g.fillStyle = '#ffd257'; g.fillRect(x, y, w, h); m.fillStyle = 'rgb(0,0,0)'; m.fillRect(x, y, w, h); g.fillStyle = '#111'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 33px "Helvetica Neue", Arial, sans-serif'; g.fillText('TAXI', x + w / 2, y + h / 2 + 2); }

const FT = '"Helvetica Neue", Arial, sans-serif';
function box(p, name, f) { const [x, y, w, h] = px[name]; p.g.save(); p.g.translate(x, y); p.m.save(); p.m.translate(x, y); p.g.textAlign = 'center'; p.g.textBaseline = 'middle'; f(p.g, p.m, w, h); p.g.restore(); p.m.restore(); }
const word = (g, s, x, y, size, col, font = '900 italic', max) => { g.fillStyle = col; g.font = `${font} ${size}px ${FT}`; g.fillText(s, x, y, max); };
function vanText(p) { box(p, 'vanT', (g, m, w, h) => { word(g, 'EXPRESSO', w * 0.5, h * 0.4, 92, '#173a86', '900 italic', w * 0.92); g.fillStyle = '#e06a10'; g.beginPath(); g.moveTo(40, h * 0.76); g.lineTo(w - 60, h * 0.76); g.lineTo(w - 72, h * 0.86); g.lineTo(28, h * 0.86); g.fill(); word(g, 'AROUND THE WORLD', w * 0.5, h * 0.94, 13, '#173a86', '700'); }); }
function dest(p) { box(p, 'dest', (g, m, w, h) => { g.fillStyle = '#070707'; g.fillRect(0, 0, w, h); m.fillStyle = '#000'; m.fillRect(0, 0, w, h); word(g, '2000 FLYLOW', w / 2, h / 2 + 1, 33, '#ffb02a', '700'); g.fillStyle = 'rgba(0,0,0,.45)'; for (let i = 0; i < w; i += 3) g.fillRect(i, 0, 1, h); for (let i = 0; i < h; i += 3) g.fillRect(0, i, w, 1); }); }
function freight(p) { box(p, 'trailer', (g, m, w, h) => {
  g.fillStyle = '#c8102e'; g.beginPath(); g.moveTo(40, h); g.lineTo(230, h); g.lineTo(330, 0); g.lineTo(140, 0); g.fill(); g.fillStyle = '#14181f'; g.beginPath(); g.moveTo(245, h); g.lineTo(275, h); g.lineTo(375, 0); g.lineTo(345, 0); g.fill();
  drawLogo(g, 680, 96, 520, '#14181f', '#c8102e'); word(g, 'WORLD FREIGHT', 680, 180, 40, '#c8102e', '700');
  for (let x = 0; x < w; x += 51.2) { g.fillStyle = 'rgba(0,0,0,.10)'; g.fillRect(x, 0, 1.4, h); g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(x + 1.4, 0, 1, h); }
  const G = g.createLinearGradient(0, 0, 0, h); G.addColorStop(0, 'rgba(0,0,0,0)'); G.addColorStop(0.75, 'rgba(70,60,48,.05)'); G.addColorStop(1, 'rgba(70,60,48,.34)'); g.fillStyle = G; g.fillRect(0, 0, w, h); }); }
function container(p) { box(p, 'container', (g, m, w, h) => {
  const d = w / 46; for (let i = 0; i < 46; i++) { const G = g.createLinearGradient(i * d, 0, (i + 1) * d, 0); G.addColorStop(0, '#fff'); G.addColorStop(0.3, '#e9e9e9'); G.addColorStop(0.48, '#8b8b8b'); G.addColorStop(0.62, '#b5b5b5'); G.addColorStop(0.9, '#c9c9c9'); G.addColorStop(1, '#fff'); g.fillStyle = G; g.fillRect(i * d, 0, d + 1, h); }
  word(g, 'GLOBO', w * 0.3, h * 0.42, 104, 'rgba(255,255,255,.94)', '900', 340); word(g, 'LINE', w * 0.3, h * 0.74, 54, 'rgba(255,255,255,.94)', '400', 300); word(g, 'GBLU 2000 26', w * 0.86, h * 0.14, 22, 'rgba(255,255,255,.9)', '700');
  for (let i = 0; i < 26; i++) { const x = (i * 197.3) % w, y = h - ((i * 61.7) % (h * 0.5)), G = g.createLinearGradient(0, y - 30, 0, y + 30); G.addColorStop(0, 'rgba(92,46,20,.42)'); G.addColorStop(1, 'rgba(92,46,20,0)'); g.fillStyle = G; g.fillRect(x, y - 30, 3 + (i % 4) * 2, 60); } }); }
function cargo(p) { box(p, 'cargo', (g, m, w, h) => {
  g.fillStyle = '#0c7a6b'; g.beginPath(); g.moveTo(0, h); g.lineTo(0, h * 0.72); g.bezierCurveTo(w * 0.35, h * 0.5, w * 0.6, h * 1.04, w, h * 0.62); g.lineTo(w, h); g.fill(); g.fillStyle = '#f2b01e'; g.beginPath(); g.moveTo(0, h * 0.7); g.bezierCurveTo(w * 0.35, h * 0.48, w * 0.6, h * 1.02, w, h * 0.6); g.lineTo(w, h * 0.565); g.bezierCurveTo(w * 0.6, h * 0.98, w * 0.35, h * 0.43, 0, h * 0.66); g.fill();
  word(g, 'HORIZONTE', w * 0.52, h * 0.26, 88, '#0c5a50', '900', w * 0.8); word(g, 'MUDANÇAS E CARGAS', w * 0.52, h * 0.46, 30, '#3b4146', '700', w * 0.7);
  for (let x = 0; x < w; x += w / 8) { g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(x, 0, 2, h); } }); }
function doors(p) { box(p, 'doors', (g, m, w, h) => { // two rear doors: rods, hinges, reflective tape
  const G = g.createLinearGradient(0, 0, 0, h); G.addColorStop(0, '#f4f4f4'); G.addColorStop(0.7, '#dcdad6'); G.addColorStop(1, '#a59d92'); g.fillStyle = G; g.fillRect(0, 0, w, h);
  const line = (x, y, a, b, c, k) => { g.fillStyle = c; g.fillRect(x, y, a, b); m.fillStyle = k ? 'rgb(255,0,0)' : '#000'; m.fillRect(x, y, a, b); };
  line(0, 0, w, 7, '#3b3e42'); line(0, h - 9, w, 9, '#3b3e42'); line(0, 0, 7, h, '#3b3e42'); line(w - 7, 0, 7, h, '#3b3e42'); line(w / 2 - 2, 0, 4, h, '#0c0c0d');
  for (const x of [0.12, 0.38, 0.62, 0.88]) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x * w + 4, 6, 4, h - 14); line(x * w - 4, 6, 8, h - 14, '#b9bdc1', 1); line(x * w - 11, h * 0.62, 22, 9, '#8a8f94', 1); }
  for (const x of [0.012, 0.955]) for (let k = 0; k < 4; k++) line(x * w, h * (0.12 + k * 0.24), 18, 8, '#7d8287', 1);
  for (let k = 0; k < 14; k++) { line(w * (0.03 + k * 0.068), h - 26, w * 0.034, 10, '#b01218', 0); line(w * (0.064 + k * 0.068), h - 26, w * 0.034, 10, '#e4e4e0', 0); } }); }
export const commonPaints = [['vanT', null, vanText], ['dest', null, dest], ['trailer', null, freight], ['container', null, container], ['cargo', null, cargo], ['doors', null, doors],
  ...RIMS.map((_, i) => ['wheel' + i, null, (p) => rim(p, i)]), ['plates', null, plates], ['sign', null, sign]];
