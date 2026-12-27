// TFT instrument: the whole UI of the game, drawn on a canvas at ~18 Hz. Portuguese.
import * as THREE from 'three';
import { GAME_NAME, AUTHOR, MAX_LIVES, STAGES, CHECKPOINT_ENABLED } from '../config.js';

const W = 1024, H = 640, F = '-apple-system, "SF Pro Display", "Helvetica Neue", Roboto, Arial, sans-serif';
const INK = '#f4f6f8', DIM = '#9aa3ad', FAINT = '#2b3138', HOT = '#ff4b1f', RED = '#ff2436', BLUE = '#2f8bff', ICE = '#7fd8ff', OK = '#48e08a';
const LAST_KEY = 'flylow.last.v1';
const TEMP = { serra: [6, 13], coast_rio: [24, 32], desert_atacama: [18, 31], coast_california: [15, 23], metro_ny: [9, 13], fjord_norway: [-6, -1], alps_snow: [-9, -3], paris: [10, 16], egypt: [27, 37], himalaya: [-4, 5], japan: [11, 19], brasil: [21, 28] };

const nf = (x, d = 0) => { const [a, b] = x.toFixed(d).split('.'); const i = a.replace(/\B(?=(\d{3})+$)/g, '.'); return b ? `${i},${b}` : i; };
const km = (m, d = 1) => nf(Math.max(0, m) / 1000, d);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ease = (x) => 1 - Math.pow(1 - clamp(x), 3);

export function createDash(ctx) {
  const px = ctx.quality.mobile ? 0.75 : 1;
  const canvas = document.createElement('canvas');
  canvas.width = W * px; canvas.height = H * px;
  const g = canvas.getContext('2d', { alpha: false });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;

  let last = 0;
  try { last = +localStorage.getItem(LAST_KEY) || 0; } catch { /* private mode */ }
  let acc = 1, clock = 0, boot = 0, crash = null, msgT = 0, stageId = -1, stageT = 99, shownSpeed = 0, near = 0, sweepT = 9;
  ctx.events.on('crash', (e) => {
    const dist = ctx.state.odometer;
    crash = { over: !!e?.gameOver, dist, lives: ctx.state.lives, record: dist > 0 && dist >= ctx.state.best };
    if (crash.over) { last = dist; try { localStorage.setItem(LAST_KEY, String(dist)); } catch { /* private mode */ } }
    msgT = 0;
  });
  ctx.events.on('engineStart', () => { sweepT = 0; crash = null; });
  ctx.events.on('nearMiss', () => { near = 1; });

  // ---- drawing helpers ----
  const text = (s, x, y, size, color = INK, { w = 600, align = 'left', max = 0, italic = false, track = 0 } = {}) => {
    g.font = `${italic ? 'italic ' : ''}${w} ${size}px ${F}`;
    if ('letterSpacing' in g) g.letterSpacing = `${track}px`;
    if (max) { const m = g.measureText(s).width; if (m > max) { g.font = `${italic ? 'italic ' : ''}${w} ${Math.floor(size * max / m)}px ${F}`; } }
    g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillStyle = color; g.fillText(s, x, y);
  };
  const width = (s, size, w = 600, italic = false) => { g.font = `${italic ? 'italic ' : ''}${w} ${size}px ${F}`; if ('letterSpacing' in g) g.letterSpacing = '0px'; return g.measureText(s).width; };
  const digits = (s, right, y, size, color) => { // fixed cells so the number never jitters
    const cell = size * 0.615;
    for (let i = 0; i < s.length; i++) text(s[s.length - 1 - i], right - cell * (i + 0.5), y, size, color, { w: 800, italic: true, align: 'center' });
  };
  const box = (x, y, w, h, r, fill, stroke, lw = 3) => {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  };
  const helmet = (x, y, s, on) => { // life icon, s = height
    g.save(); g.translate(x, y); g.scale(s / 40, s / 40);
    g.beginPath(); g.moveTo(3, 34); g.bezierCurveTo(-4, 8, 12, 0, 24, 1); g.bezierCurveTo(38, 2, 45, 13, 44, 24); g.lineTo(42, 34); g.bezierCurveTo(38, 40, 28, 39, 22, 38); g.lineTo(8, 38); g.closePath();
    g.fillStyle = on ? HOT : FAINT; g.fill();
    g.beginPath(); g.moveTo(21, 14); g.lineTo(44, 15); g.lineTo(44, 24); g.lineTo(25, 26); g.closePath(); g.fillStyle = on ? '#160703' : '#0b0d10'; g.fill();
    g.restore();
  };
  const lives = (x, y, s, gap) => { for (let i = 0; i < MAX_LIVES; i++) helmet(x + i * gap, y, s, i < ctx.state.lives); };
  const weatherIcon = (x, y, s) => {
    const w = ctx.weather, night = ctx.night > 0.6;
    g.save(); g.translate(x, y); g.scale(s / 48, s / 48); g.lineCap = 'round';
    if (w.cloud < 0.55 && w.rain < 0.1 && w.snow < 0.1) {
      if (night) { g.beginPath(); g.arc(24, 24, 15, 0.6, Math.PI * 1.6); g.arc(31, 17, 13, Math.PI * 1.35, 0.95, true); g.closePath(); g.fillStyle = '#d9e4f2'; g.fill(); } else {
        g.beginPath(); g.arc(24, 24, 10, 0, 7); g.fillStyle = '#ffc53d'; g.fill(); g.strokeStyle = '#ffc53d'; g.lineWidth = 3.5;
        for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.beginPath(); g.moveTo(24 + Math.cos(a) * 15, 24 + Math.sin(a) * 15); g.lineTo(24 + Math.cos(a) * 20, 24 + Math.sin(a) * 20); g.stroke(); }
      }
    } else {
      g.beginPath(); g.arc(16, 23, 9, 0, 7); g.arc(27, 18, 12, 0, 7); g.arc(37, 24, 8, 0, 7); g.rect(14, 22, 25, 10); g.fillStyle = '#c3ccd6'; g.fill();
      g.strokeStyle = w.snow > w.rain ? '#ffffff' : ICE; g.lineWidth = 3.5;
      if (w.rain > 0.1 || w.snow > 0.1) for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(18 + i * 9, 37); g.lineTo(w.snow > w.rain ? 18.1 + i * 9 : 15 + i * 9, w.snow > w.rain ? 38 + (i & 1) * 6 : 45); g.stroke(); }
    }
    g.restore();
  };
  const hhmm = () => { const c = ((ctx.state.clock % 24) + 24) % 24, h = Math.floor(c), m = Math.floor((c - h) * 60); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; };
  const temperature = (r) => {
    const t = TEMP[r.stage.biome] || [15, 22], n = TEMP[r.next.biome] || t, d = 1 - ctx.night;
    const a = t[0] + (t[1] - t[0]) * d, b = n[0] + (n[1] - n[0]) * d; return Math.round(a + (b - a) * r.blend);
  };
  const journey = (y, h) => { // route ribbon, one cell per stage
    const s = ctx.state.s % ctx.route.total, x0 = 40, w = W - 80, gap = 6;
    STAGES.forEach((st, i) => {
      const a = x0 + w * ctx.route.starts[i] / ctx.route.total, len = w * st.km * 1000 / ctx.route.total - gap;
      const k = clamp((s - ctx.route.starts[i]) / (st.km * 1000));
      g.fillStyle = FAINT; g.fillRect(a, y, len, h);
      if (k > 0) { g.fillStyle = k < 1 ? HOT : '#c9381a'; g.fillRect(a, y, Math.max(3, len * k), h); }
    });
  };
  const logo = (x, y, size, k = 1, align = 'center') => {
    const [a, b] = GAME_NAME.split(' '), gap = size * 0.24;
    const wa = width(a, size, 900, true), wb = width(b || '', size, 900, true), tot = wa + gap + wb;
    const l = align === 'center' ? x - tot / 2 : x;
    g.save(); g.beginPath(); g.rect(l - size * 0.1, y - size, (tot + size * 0.4) * k, size * 1.4); g.clip();
    text(a, l, y, size, INK, { w: 900, italic: true }); text(b || '', l + wa + gap, y, size, HOT, { w: 900, italic: true });
    g.restore();
    // ground line: flying low
    g.beginPath(); const yy = y + size * 0.16, e = l + tot * k; g.moveTo(l - size * 0.05, yy); g.lineTo(e, yy); g.lineTo(e - size * 0.12, yy + size * 0.055); g.lineTo(l - size * 0.07, yy + size * 0.055); g.closePath(); g.fillStyle = HOT; g.fill();
  };

  // ---- screens ----
  function bootScreen(t) {
    const k = ease(t / 0.9);
    g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip();
    for (let i = 0; i < 16; i++) { // speed lines
      const y = 60 + i * 35, p = ((t * (0.8 + (i * 37 % 10) / 9) + i * 0.137) % 1), len = 120 + (i * 71) % 220;
      g.globalAlpha = 0.28 * (1 - clamp((t - 1.1) / 0.6)); g.fillStyle = i % 3 ? '#59636e' : HOT; g.fillRect(W * 1.4 * (1 - p) - len, y, len, 3);
    }
    g.globalAlpha = 1; logo(W / 2, 345, 176, k);
    g.globalAlpha = clamp((t - 0.7) / 0.5); text(`Um game de ${AUTHOR}`, W / 2, 470, 46, DIM, { w: 500, align: 'center' });
    g.globalAlpha = 1; g.restore();
  }

  function idleScreen(r) {
    const st = ctx.state, over = crash?.over, fresh = crash && msgT < (over ? 9 : 6);
    if (fresh && over) return overScreen();
    logo(40, 108, 104, 1, 'left');
    text(hhmm(), W - 40, 84, 64, INK, { w: 700, align: 'right' });
    text(`DIA ${st.day}`, W - 40, 134, 42, DIM, { w: 700, align: 'right' });

    const y = 162;
    if (fresh) {
      box(32, y, W - 64, 126, 16, '#3a0a10', RED);
      text('QUEDA', 62, y + 82, 66, '#ffffff', { w: 800, italic: true });
      text(crash.lives === 1 ? 'Última vida' : `Restam ${crash.lives} vidas`, W - 62, y + 80, 54, '#ffc9cd', { w: 700, align: 'right' });
    } else {
      text(r.stage.name, 40, y + 62, 60, INK, { w: 700, max: 700 });
      text(`${r.stage.country}  ·  etapa ${r.index + 1} de ${STAGES.length}`, 40, y + 116, 42, DIM, { w: 600, max: 700 });
      weatherIcon(W - 254, y + 20, 74); text(`${temperature(r)}°`, W - 40, y + 82, 70, INK, { w: 700, align: 'right' });
    }
    journey(312, 16);
    text(`${km(st.s, 1)} km`, 40, 384, 50, INK, { w: 700 });
    text(`volta ao mundo: ${nf(ctx.route.total / 1000)} km`, W - 40, 384, 42, DIM, { w: 600, align: 'right' });

    const col = (x, a, b) => { text(a, x, 440, 38, DIM, { w: 600 }); text(b, x, 492, 50, INK, { w: 700 }); };
    col(40, 'Última', `${km(st.odometer > 50 ? st.odometer : last)} km`); col(370, 'Recorde', `${km(Math.max(st.best, st.odometer))} km`);
    lives(W - 246, 440, 52, 72);

    const p = 0.62 + 0.38 * Math.sin(clock * 4.2);
    box(32, 516, W - 64, 74, 14, `rgba(255,75,31,${(0.16 + 0.5 * p).toFixed(3)})`, HOT);
    text('TOQUE PARA LIGAR', W / 2, 571, 54, '#ffffff', { w: 800, align: 'center', track: 5 });
    text(`Um game de ${AUTHOR}`, W / 2, 629, 32, DIM, { w: 500, align: 'center' });
  }

  function overScreen() {
    text('FIM DA JORNADA', W / 2, 92, 82, '#ffffff', { w: 900, italic: true, align: 'center' });
    g.fillStyle = RED; g.fillRect(40, 118, W - 80, 6);
    text(`${km(crash.dist)} km`, W / 2, 256, 130, crash.record ? HOT : INK, { w: 800, italic: true, align: 'center' });
    text(crash.record ? 'Novo recorde' : `Recorde: ${km(ctx.state.best)} km`, W / 2, 318, 48, crash.record ? HOT : DIM, { w: 700, align: 'center' });
    box(32, 348, W - 64, 140, 16, '#14181d', '#434c56');
    // padlock
    g.strokeStyle = '#c3ccd6'; g.lineWidth = 8; g.beginPath(); g.arc(98, 408, 18, Math.PI, 0); g.lineTo(116, 424); g.moveTo(80, 408); g.lineTo(80, 424); g.stroke(); box(68, 420, 60, 44, 8, '#c3ccd6');
    text(CHECKPOINT_ENABLED ? 'Checkpoint disponível' : 'Checkpoint indisponível na demo', 158, 410, 48, INK, { w: 700, max: 810 });
    text(`Nova viagem desde ${STAGES[0].name}`, 158, 464, 40, DIM, { w: 600, max: 810 });
    const p = 0.62 + 0.38 * Math.sin(clock * 4.2);
    box(32, 516, W - 64, 88, 14, `rgba(255,75,31,${(0.16 + 0.5 * p).toFixed(3)})`, HOT);
    text('TOQUE PARA RECOMEÇAR', W / 2, 579, 54, '#ffffff', { w: 800, align: 'center', track: 3, max: 900 });
  }

  function rideScreen(r) {
    const st = ctx.state;
    // tachometer: rising segmented band
    const rpm = sweepT < 1.0 ? Math.max(st.rpm, Math.sin(clamp(sweepT) * Math.PI)) : st.rpm, N = 44;
    const flash = st.rpm > 0.93 && (clock * 12 % 1) < 0.5;
    for (let i = 0; i < N; i++) {
      const k = i / (N - 1), h = 30 + 62 * Math.pow(k, 1.6), x = 40 + i * (W - 80) / N, on = k <= rpm + 0.001;
      const c = k > 0.86 ? RED : k > 0.7 ? HOT : INK;
      g.fillStyle = on ? (flash ? RED : c) : k > 0.86 ? '#3b1016' : FAINT;
      g.beginPath(); g.moveTo(x + 5, 106 - h); g.lineTo(x + 21, 106 - h); g.lineTo(x + 16, 106); g.lineTo(x, 106); g.closePath(); g.fill();
    }
    for (let i = 1; i <= 7; i++) text(String(i * 2), 40 + (i * 2 / 15) * (W - 80), 146, 34, i * 2 >= 13 ? RED : DIM, { w: 700, align: 'center' });

    // speed and gear
    digits(String(Math.round(shownSpeed)), 590, 372, 278, st.slowmo > 0.3 ? ICE : near > 0.02 ? HOT : INK);
    text('km/h', 610, 372, 52, DIM, { w: 600 });
    const gx = W - 214;
    box(gx, 168, 174, 206, 20, flash ? '#4a0a12' : '#12161b', flash ? RED : '#3a434d', 4);
    text(st.phase === 'starting' ? 'N' : String(st.gear), gx + 87, 336, 178, st.phase === 'starting' ? OK : INK, { w: 800, align: 'center' });
    if (ctx.weather.wetness > 0.35) { text('PISO', 610, 226, 40, ICE, { w: 700 }); text('MOLHADO', 610, 268, 40, ICE, { w: 700, max: 190 }); } else if (ctx.night > 0.25) { text('FAROL', 610, 226, 40, BLUE, { w: 700 }); }

    // context band: police > new stage > stage
    const y = 396;
    if (ctx.police.active) {
      const f = (clock * 5 % 1) < 0.5;
      box(32, y, (W - 64) / 2 + 10, 92, 14, f ? '#1447d8' : '#0a1b4d'); box(W / 2 - 10, y, (W - 64) / 2 + 10, 92, 14, f ? '#4d0a12' : '#e01327');
      const d = Math.max(0, ctx.police.distance);
      text('POLÍCIA', 62, y + 67, 62, '#ffffff', { w: 900, italic: true });
      text(d < 900 ? `${nf(d)} m atrás` : 'em perseguição', W - 62, y + 65, 54, '#ffffff', { w: 700, align: 'right' });
    } else if (stageT < 7) {
      box(32, y, W - 64, 92, 14, HOT);
      text(r.stage.name, 62, y + 65, 58, '#170500', { w: 800, max: 610 }); text(r.stage.country, W - 62, y + 64, 48, '#170500', { w: 700, align: 'right' });
    } else {
      text(r.stage.name, 40, y + 64, 54, INK, { w: 700, max: 560 });
      text(hhmm(), W - 232, y + 64, 58, INK, { w: 700, align: 'right' });
      weatherIcon(W - 208, y + 12, 68); text(`${temperature(r)}°`, W - 40, y + 64, 54, INK, { w: 700, align: 'right' });
    }
    journey(508, 14);
    text(km(st.odometer, 1), 40, 604, 76, INK, { w: 800, italic: true });
    text('km', 52 + width(km(st.odometer, 1), 76, 800, true), 604, 46, DIM, { w: 600 });
    text(`DIA ${st.day}`, 600, 602, 50, DIM, { w: 700, align: 'center' });
    lives(W - 246, 550, 54, 72);
    if (st.slowmo > 0.05) { g.strokeStyle = ICE; g.globalAlpha = st.slowmo; g.lineWidth = 12; g.strokeRect(6, 6, W - 12, H - 12); g.globalAlpha = 1; }
  }

  function draw() {
    const st = ctx.state, r = ctx.route.at(st.s);
    g.setTransform(px, 0, 0, px, 0, 0); g.globalAlpha = 1;
    g.fillStyle = '#06080a'; g.fillRect(0, 0, W, H);
    if (st.phase === 'intro' || (st.phase === 'idle' && boot < 2.6)) bootScreen(boot);
    else if (st.phase === 'idle') idleScreen(r);
    else if (st.phase === 'crash') {
      text(st.gameOver ? 'FIM DA JORNADA' : 'QUEDA', W / 2, 350, 130, RED, { w: 900, italic: true, align: 'center', max: 940 });
    } else rideScreen(r);
    texture.needsUpdate = true;
  }

  return {
    texture, canvas, draw,
    update(dt) {
      const st = ctx.state;
      clock += dt; msgT += st.phase === 'idle' ? dt : 0; stageT += dt; sweepT += dt; near = Math.max(0, near - dt * 1.6);
      if (st.phase !== 'intro' || st.phaseT > 2.9) boot += dt; // logo plays as the curtain lifts
      if (st.phase === 'starting' || st.phase === 'riding') boot = 9;
      const i = ctx.route.at(st.s).index;
      if (i !== stageId) { if (stageId >= 0) stageT = 0; stageId = i; }
      shownSpeed += (st.speed * 3.6 - shownSpeed) * Math.min(1, dt * 14);
      acc += dt;
      if (acc >= 1 / 18) { acc = 0; draw(); }
    },
  };
}
