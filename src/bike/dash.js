// LCD: the whole UI of the game (written in Portuguese, translated by core/i18n.js). Two formats share the canvas: the full screen of the digital panel
// and, on the classic panel, the strip under the speedometer (top SH px of the canvas).
import * as THREE from 'three';
import { AUTHOR, MAX_LIVES, STAGES, CHECKPOINT_ENABLED } from '../config.js';
import { drawLogo, LOGO_RATIO } from '../core/logo.js';
import { OPTIONS, QUALITIES } from '../core/game.js';
import { themeOf, themeFor } from './themes.js';
import { BIKES } from '../core/garage.js';
import { tr } from '../core/i18n.js';

const W = 1024, H = 640, SH = 427, F = '-apple-system, "SF Pro Display", "Helvetica Neue", Roboto, Arial, sans-serif';
const DANGER = '#d3122a', PBLUE = '#1448c8', WHITE = '#ffffff', M = 44; // M = screen margin
const S = { label: 42, body: 52, value: 64, title: 84 }; // type scale of the menus

// ---- menu content ----
const GROUPS = [['Mundo', ['clima', 'estacao', 'hora', 'temperatura']], ['Pista', ['modo', 'transito', 'policia', 'idioma']], ['Moto', ['tema', 'pintura', 'painel', 'quality']], ['Garagem', []], ['Música', []]];
const NAME = { clima: 'Clima', estacao: 'Estação', hora: 'Hora', temperatura: 'Temperatura', transito: 'Trânsito', policia: 'Polícia', painel: 'Painel', tema: 'Moto', pintura: 'Pintura', modo: 'Modo', quality: 'Gráficos', idioma: 'Idioma' };
const LABEL = { auto: 'Auto', limpo: 'Limpo', nublado: 'Nublado', chuva: 'Chuva', tempestade: 'Tempestade', neblina: 'Neblina', neve: 'Neve', primavera: 'Primavera', verao: 'Verão', outono: 'Outono', inverno: 'Inverno', amanhecer: 'Amanhecer', dia: 'Dia', entardecer: 'Entardecer', noite: 'Noite', normal: 'Normal', nenhum: 'Nenhum', leve: 'Leve', pesado: 'Pesado', desligada: 'Desligada', perseguicao: 'Perseguição', baixa: 'Baixa', media: 'Média', alta: 'Alta', digital: 'Digital', classico: 'Clássico', arcade: 'Arcade', seria: 'Séria', colorida: 'Colorida', feminina: 'Feminina', ...Object.fromEntries(Object.entries(BIKES).map(([k, b]) => [k, b.name])), pt: 'PT', en: 'EN', es: 'ES' };
// line icons on a 24 grid, one stroke weight
const ICON = {
  idioma: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM3.500 12h17M12 3.500c-5 4.5-5 12.500 0 17M12 3.500c5 4.500 5 12.500 0 17',
  clima: 'M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 11.1 3.5 3.5 0 0 0 7 18z',
  estacao: 'M5 19C4 10 9 5 20 4c0 11-5 16-13 14M5 21c1-5 4-9 9-11',
  hora: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3.2 2',
  temperatura: 'M10 14V5.5a2 2 0 0 1 4 0V14a4 4 0 1 1-4 0zM12 9v8',
  transito: 'M4 16.5v-4l2-5.5h12l2 5.5v4zM4 12.5h16M6.5 16.5V19M17.5 16.5V19',
  policia: 'M12 3l7.5 2.8v5.4c0 4.8-3.1 8-7.5 9.8-4.4-1.8-7.5-5-7.5-9.8V5.8z',
  painel: 'M4.5 17.5a8.5 8.5 0 1 1 15 0M12 14l4-5',
  tema: 'M5.5 13a3.500 3.500 0 1 0 .01 0zM18.500 13a3.500 3.500 0 1 0 .01 0zM5.500 16.500l4-6h5.500l3.500 6M15 10.500l-1.500-4h2.500M9.500 10.500l-3-1.500',
  pintura: 'M12 3.5c3.8 4.3 6 7.3 6 10.3a6 6 0 0 1-12 0c0-3 2.2-6 6-10.3zM12 16.8a3 3 0 0 0 3-3',
  modo: 'M13.500 3l-8 10.500h5.500l-1.500 7.500 9-11h-5.500z',
  quality: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4',
};
// the six guardian angels, filled, on a 48 grid; each one wears a halo (drawn apart)
const ring = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const ANGEL = {
  japao: 'M21 16Q24 12.500 29 13.500Q32 14.500 33.500 17L47.500 20.800L33 22Q30 23 29.500 27Q29.500 31 32 35Q34.500 40.500 30.500 44Q27.500 46.800 22 46.800L4 46.800Q9 44.800 10.500 42.300L2.500 41.500Q8.500 39.800 10.500 37L4.500 35.500Q13 32.500 18 31.500Q22.500 30.500 22.500 27Q23 24 21 21Q19.500 18.500 21 16z' + ring(28.5, 17.6, 1.5) + 'M14 39.500Q22 41 27 35.500Q25 43.500 14 39.500z',
  brasil: 'M7 46.500Q5.500 30 12 20.500Q18.500 11.500 28 12.500Q36 13 40.500 18Q46 24 44 32Q43 36.500 39.500 39Q40.500 33 36.500 30L33.500 29.500Q32.500 33 34.500 35.500Q31.500 37.500 29 35Q29.500 41 32 46.500zM22.500 18.500Q29 16 32.500 18.500Q32.500 25 28.500 27.500Q22 26.500 22.500 18.500z' + ring(28, 21.5, 2.3) + 'M34.500 17L36.300 17.600Q34.800 22 36.300 27.300L34.500 27Q33 22 34.500 17z',
  italia: 'M24 10.500Q27.300 12 27.800 17Q36 17.500 41 23.500Q46 30 47 41Q40.500 32 33.500 30.500L29 31L28 37.500L31.500 47L24 44L16.500 47L20 37.500L19 31L14.500 30.500Q7.500 32 1 41Q2 30 7 23.500Q12 17.500 20.200 17Q20.700 12 24 10.500zM23 20L19.500 29L23 28.300L21.500 36.500L28 25.800L24.300 26.400L26 20z',
  eua: 'M6 46.500L9.500 39L5 37L10 31L7 28Q11.500 13.500 25 12.800Q33.500 12.800 37.500 18Q45 18.500 46 25.500Q46.500 31 42.500 35.500Q42 30 37.500 28.800Q33.500 29 31.500 31.500L36 37L30.500 37.500L34 42.500L27.500 42L29 46.500zM25.500 18.500L36.500 21.300Q34.500 25.300 30.500 24.800Q27 23.800 25.500 18.500z',
  noruega: 'M47 27.500Q38.500 19.500 27.500 19.500Q25.500 13 18 11Q20 17 18.500 21Q12 23 8.500 25.800Q6.500 18.500 1 15Q2.500 23.500 4 28.500Q3 33.500 1.500 40Q7 36.500 9.500 31.200Q14 33.300 19.500 34Q18 41 13 45.500Q23 43.500 27.500 34.600Q33.500 34.800 38 33.400L35 31.300L43 30.800z' + ring(38.5, 25.7, 1.5) + 'M31 23.500L32.500 23.500Q31.300 27 32.500 30.500L31 30.500Q29.800 27 31 23.500zM27.300 23.500L28.800 23.500Q27.600 27 28.800 30.500L27.300 30.500Q26.100 27 27.300 23.500z',
  russia: 'M8 10.500Q13 14.500 18 15Q24 13.500 30 15Q35 14.500 40 10.500Q41 17 39.500 21Q42 27 41 34Q38 46.500 24 47Q10 46.500 7 34Q6 27 8.500 21Q7 17 8 10.500z' + ring(16.8, 24.5, 6.3) + ring(31.2, 24.5, 6.3) + ring(17.8, 24.5, 2.9) + ring(30.2, 24.5, 2.9) + 'M24 28.500L27 32L24 37.500L21 32z',
};
const TAB_H = 136, TABS_W = 920, CELL_H = (H - TAB_H) / 2, LIST_W = 316, ROW_H = (H - TAB_H) / 6; // the close control takes what the tabs leave
// music tab: the track list, the transport row under it (the last button takes what is left); the volumes open from the speaker
const TRANSPORT = ['music:prev', 'music:play', 'music:next', 'music:shuffle', 'music:repeat', 'music:volume', 'music:add'];
const BTN = 108, GAP = 12, CTRL_Y = 536, LIST_Y = TAB_H + 12, PAGE = 5, LINE = 76, VOL_Y = 270, VOL_GAP = 112;
const SHUFFLE = new Path2D('M3 7h3c5 0 7 10 12 10h3M3 17h3c5 0 7-10 12-10h3M18 4l3 3-3 3M18 14l3 3-3 3');
const REPEAT = new Path2D('M4 12v-1a4 4 0 0 1 4-4h11M16 4l3 3-3 3M20 12v1a4 4 0 0 1-4 4H5M8 14l-3 3 3 3');
const SPEAKER = new Path2D('M4 9h3.5L13 5v14l-5.500-4H4zM16 9a4.500 4.500 0 0 1 0 6M18.500 6.500a8.500 8.500 0 0 1 0 11');
const HINT_KEY = 'flylow.slowhint.v1', LAST_KEY = 'flylow.last.v1';
const TEMP = { serra: [6, 13], coast_rio: [24, 32], desert_atacama: [18, 31], coast_california: [15, 23], metro_ny: [9, 13], fjord_norway: [-6, -1], alps_snow: [-9, -3], paris: [10, 16], egypt: [27, 37], himalaya: [-4, 5], japan: [11, 19], brasil: [21, 28] };

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ease = (x) => 1 - Math.pow(1 - clamp(x), 3);
const css = (hex) => `#${hex.toString(16).padStart(6, '0')}`;

export function createDash(ctx) {
  const t_ = (s) => tr(ctx.state.options?.idioma, s);
  const nf = (x, d = 0) => { const en = ctx.state.options?.idioma === 'en', [a, b] = x.toFixed(d).split('.'); const i = a.replace(/\B(?=(\d{3})+$)/g, en ? ',' : '.'); return b ? `${i}${en ? '.' : ','}${b}` : i; };
  const km = (m, d = 1) => nf(Math.max(0, m) / 1000, d);
  const px = ctx.quality.mobile ? 0.75 : 1;
  const make = () => { const c = document.createElement('canvas'); c.width = W * px; c.height = H * px; return c; };
  const canvas = make(), back = make(), paths = Object.fromEntries(Object.entries(ICON).map(([k, d]) => [k, new Path2D(d)])), angels = Object.fromEntries(Object.entries(ANGEL).map(([k, d]) => [k, new Path2D(d)]));
  const g = canvas.getContext('2d', { alpha: false });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;

  const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const store = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
  let last = +read(LAST_KEY) || 0, hinted = !!read(HINT_KEY);
  let acc = 1, clock = 0, boot = 0, crash = null, msgT = 0, stageId = -1, stageT = 99, shownSpeed = 0, near = 0, sweepT = 9, qualityT = 0, step = 1 / 18, hintT = 0;
  let T = null, C = null, tab = 0, tabFrom = 0, tabT = 9, tapKey = null, tapT = 9, tapDir = 1, slide = 0, slowT = 9, dialFace = null, look = ctx.state.options?.tema;
  const strip = () => ctx.state.options?.painel === 'classico';
  let volOpen = false, page = 0, shown = -1; // music tab: volumes or list, its page, the song the page last followed

  function setTheme() {
    T = themeOf(ctx.state); C = T.lcd;
    const b = back.getContext('2d'); b.setTransform(px, 0, 0, px, 0, 0); b.globalAlpha = 1; b.fillStyle = C.bg; b.fillRect(0, 0, W, H); T.art(b, W, H); b.globalAlpha = 1; acc = 1;
  }
  setTheme();
  const tapped = (key) => { tapKey = key; tapT = 0; acc = 1; };
  ctx.events.on('option', (e) => {
    tapDir = e?.dir ?? 1; tapped(e?.key); if (e?.key === 'tema' || e?.key === 'pintura') { look = e.key === 'tema' ? e.value : look; setTheme(); }
  });
  ctx.events.on('slowmo', (on) => { acc = 1; tapT = 9; slowT = on ? 0 : 9; if (on) { hintT = 0; hinted = true; store(HINT_KEY, '1'); } });
  ctx.events.on('crash', (e) => {
    const dist = ctx.state.odometer;
    crash = { over: !!e?.gameOver, dist, lives: ctx.state.lives, record: dist > 0 && dist >= ctx.state.best };
    if (crash.over) { last = dist; store(LAST_KEY, String(dist)); }
    msgT = 0;
  });
  ctx.events.on('engineStart', () => { sweepT = 0; crash = null; });
  ctx.events.on('nearMiss', () => { near = 1; });
  let charge = 1, energy = 1, dry = false, gainT = 9, spendT = 9, dryT = 0, told = 0; // the angel's energy; `energy` is the level on screen, easing to the real one
  ctx.events.on('charge', (e) => {
    if (e.empty && !dry && told < 3 && ctx.state.phase === 'riding') { dryT = 3; told++; } // how to get it back, the first few times
    if (e.gained) { gainT = 0; if (!e.empty) dryT = 0; } else if (e.level < charge) spendT = 0;
    charge = e.level; dry = e.empty; acc = 1;
  });
  let downed = false, lostT = 0; // a police vehicle crashed out; told once the chase is over
  ctx.events.on('policeDown', () => { downed = true; });
  ctx.events.on('destroyed', (e) => { if (e?.police) downed = true; });
  const news = []; let newsT = 0, powerT = 9; // things just unlocked, told one at a time
  ctx.events.on('unlock', (e) => { if (e && BIKES[e.bike]) { news.push(e); acc = 1; } });
  ctx.events.on('powerOn', () => { powerT = 0; acc = 1; });
  ctx.events.on('respawn', () => { downed = false; lostT = 0; dryT = 0; });
  let trackT = 0; // the name of a new song, for a moment
  ctx.events.on('track', () => { trackT = 3.5; acc = 1; });

  // ---- drawing helpers ----
  const text = (s, x, y, size, color = C.ink, { w = 600, align = 'left', max = 0, italic = false } = {}) => {
    const f = (z) => { g.font = `${italic ? 'italic ' : ''}${w} ${z}px ${F}`; }; f(size);
    if (max) { const m = g.measureText(s).width; if (m > max) f(Math.floor(size * max / m)); }
    g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillStyle = color; g.fillText(s, x, y);
  };
  const width = (s, size, w = 600, italic = false) => { g.font = `${italic ? 'italic ' : ''}${w} ${size}px ${F}`; return g.measureText(s).width; };
  const digits = (s, right, y, size, color) => { // fixed cells so the number never jitters
    const cell = size * 0.615; for (let i = 0; i < s.length; i++) text(s[s.length - 1 - i], right - cell * (i + 0.5), y, size, color, { w: 800, italic: true, align: 'center' });
  };
  const box = (x, y, w, h, r, fill) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); };
  const rule = (x, y, w, h) => { g.fillStyle = C.line; g.fillRect(x, y, w, h); };
  const alpha = (a, f) => { const p = g.globalAlpha; g.globalAlpha = p * clamp(a); f(); g.globalAlpha = p; };
  const icon = (key, x, y, s, color) => { g.save(); g.translate(x, y); g.scale(s / 24, s / 24); g.lineWidth = 1.7; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = color; g.stroke(paths[key]); g.restore(); };
  const angelIcon = (id, x, y, s, color, halo = color) => { // centred
    g.save(); g.translate(x - s / 2, y - s / 2); g.scale(s / 48, s / 48); g.fillStyle = color; g.fill(angels[id] || angels.japao, 'evenodd');
    g.lineWidth = 2.6; g.strokeStyle = halo; g.beginPath(); g.ellipse(24, 4.6, 10.5, 3, 0, 0, 7); g.stroke(); g.restore();
  };
  // one cell per attack; the last one fills up paler until it is worth an attack. Full colours of the bike, red outlines once empty
  const cellsOf = (x, y, w, h, level, live = true) => {
    const n = ctx.power?.charges || 6, gp = w > 400 ? 12 : 6, cw = (w - gp * (n - 1)) / n, sk = h * 0.22, blink = live && dry && (clock * 3 % 1) < 0.5;
    const cellAt = (i, k) => { const X = x + i * (cw + gp); g.beginPath(); g.moveTo(X + sk, y); g.lineTo(X + sk + (cw - sk) * k, y); g.lineTo(X + (cw - sk) * k, y + h); g.lineTo(X, y + h); g.closePath(); };
    for (let i = 0; i < n; i++) {
      const k = clamp(level * n - i), full = k > 0.98;
      cellAt(i, 1); g.fillStyle = C.line; g.fill();
      if (blink) { g.lineWidth = 5; g.strokeStyle = alarm(); g.stroke(); }
      if (k > 0.03) { cellAt(i, full ? 1 : k); g.fillStyle = C.accent; alpha(full ? 1 : 0.5, () => g.fill()); if (live && gainT < 0.6) { g.fillStyle = C.ink; alpha(0.75 * (1 - gainT / 0.6), () => g.fill()); } }
    }
  };
  // riding: the angel and its energy. The badge lights up when it is at the rider's side
  const angelRow = (x, y, w, h) => {
    const on = ctx.power.active, out = dry && (clock * 3 % 1) < 0.5, pop = 1 + 0.16 * Math.max(0, 1 - Math.min(gainT, spendT) / 0.3);
    box(x, y, h * 1.12, h, h * 0.2, out ? alarm() : on && !dry ? C.accent : C.line);
    angelIcon(ctx.power.bike, x + h * 0.56, y + h * 0.5, h * 0.86 * pop, out ? WHITE : on && !dry ? C.on : C.ink);
    cellsOf(x + h * 1.12 + 22, y + h * 0.14, w - h * 1.12 - 22, h * 0.72, energy);
  };
  const helmet = (x, y, s, on) => { // life icon, s = height, on = 0..1: a side hit leaves half a helmet
    g.save(); g.translate(x, y); g.scale(s / 40, s / 40);
    const shell = new Path2D(); shell.moveTo(3, 34); shell.bezierCurveTo(-4, 8, 12, 0, 24, 1); shell.bezierCurveTo(38, 2, 45, 13, 44, 24); shell.lineTo(42, 34); shell.bezierCurveTo(38, 40, 28, 39, 22, 38); shell.lineTo(8, 38); shell.closePath();
    g.fillStyle = on >= 1 ? C.accent : C.line; g.fill(shell);
    if (on > 0 && on < 1) { // broken through the middle
      g.save(); g.beginPath(); g.moveTo(-6, -4); g.lineTo(26, -4); g.lineTo(18, 9); g.lineTo(25, 18); g.lineTo(17, 28); g.lineTo(23, 44); g.lineTo(-6, 44); g.closePath(); g.clip(); g.fillStyle = C.accent; g.fill(shell); g.restore();
    }
    g.beginPath(); g.moveTo(17, 13); g.lineTo(39, 14); g.lineTo(39.5, 23); g.lineTo(22, 25); g.closePath(); g.fillStyle = C.bg; g.fill();
    g.restore();
  };
  const lives = (right, y, s) => { const gap = s * 1.24; for (let i = 0; i < MAX_LIVES; i++) helmet(right - (MAX_LIVES - i) * gap + (gap - s * 1.1), y, s, clamp(ctx.state.lives - i)); };
  const hhmm = () => { const c = ((ctx.state.clock % 24) + 24) % 24, h = Math.floor(c), m = Math.floor((c - h) * 60); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; };
  const temperature = (r) => {
    const o = ctx.state.options?.temperatura;
    if (o !== undefined && o !== 'auto') return o;
    const t = TEMP[r.stage.biome] || [15, 22], n = TEMP[r.next.biome] || t, d = 1 - ctx.night;
    const a = t[0] + (t[1] - t[0]) * d, b = n[0] + (n[1] - n[0]) * d; return Math.round(a + (b - a) * r.blend);
  };
  const journey = (y, h) => { // route ribbon, one cell per stage
    const s = ctx.state.s % ctx.route.total, w = W - 2 * M, gap = 6;
    STAGES.forEach((st, i) => {
      const a = M + w * ctx.route.starts[i] / ctx.route.total, len = w * st.km * 1000 / ctx.route.total - gap, k = clamp((s - ctx.route.starts[i]) / (st.km * 1000));
      g.fillStyle = C.line; g.fillRect(a, y, len, h);
      if (k > 0) { g.fillStyle = k < 1 ? C.accent : C.dim; g.fillRect(a, y, Math.max(3, len * k), h); }
    });
  };
  const logo = (x, y, size, k = 1, align = 'center') => { // y: baseline of FLYLOW
    const wide = Math.min(size * 4.6, W - 2 * M), l = align === 'center' ? x - wide / 2 : x, high = wide / LOGO_RATIO, top = y - high * 0.66;
    g.save(); g.beginPath(); g.rect(l - 4, top - 4, (wide + 8) * k, high + 8); g.clip();
    drawLogo(g, l + wide / 2, top + high / 2, wide, C.ink, C.accent);
    g.restore();
  };
  const st0 = () => ctx.state;
  const cycle = (n, sec) => Math.floor(clock / sec) % n;
  const alarm = () => (T.pale ? DANGER : '#ff5a4a');
  const valueOf = (key) => { const v = key === 'quality' ? ctx.state.quality : ctx.state.options?.[key]; return typeof v === 'number' ? `${v}°` : t_(LABEL[v] ?? 'Auto'); };
  const bikes = () => ctx.state.garage?.bikes || [];
  const openAt = (key, i) => (key === 'tema' ? bikes()[i]?.unlocked ?? true : key === 'pintura' ? bikes().find((b) => b.id === ctx.state.options.tema)?.skins[i]?.unlocked ?? true : true);
  const listOf = (key) => (key === 'quality' ? QUALITIES : OPTIONS[key]);
  const indexOf = (key) => listOf(key).indexOf(key === 'quality' ? ctx.state.quality : ctx.state.options[key]);
  // position in the list of choices: tells at a glance that a tap moves to the next one
  const pips = (key, x, y, align) => {
    const n = listOf(key).length, on = indexOf(key), d = 24, w = (n - 1) * d + 12; let q = align === 'center' ? x - w / 2 : x;
    for (let i = 0; i < n; i++, q += d) { if (!openAt(key, i)) { g.lineWidth = 2; g.strokeStyle = C.dim; alpha(0.6, () => { g.beginPath(); g.arc(q + 6, y, 4, 0, 7); g.stroke(); }); continue; } g.beginPath(); g.arc(q + 6, y, i === on ? 7 : 4.5, 0, 7); g.fillStyle = i === on ? C.accent : C.dim; alpha(i === on ? 1 : 0.55, () => g.fill()); }
  };
  const value = (key, x, y, size, max, align = 'left') => { // the new value slides in
    const k = tapKey === key ? ease(tapT / 0.22) : 1;
    alpha(k, () => text(valueOf(key), x + (1 - k) * 46 * tapDir, y, size, C.ink, { w: 700, max, align }));
  };
  const feedback = (key, x, y, w, h) => { if (tapKey === key && tapT < 0.45) alpha(0.30 * (1 - tapT / 0.45), () => box(x, y, w, h, 26, C.accent)); };

  // ---- menu blocks ----
  const padlock = (x, y, s, color) => { g.strokeStyle = color; g.lineWidth = s * 0.11; g.beginPath(); g.arc(x, y - s * 0.12, s * 0.22, Math.PI, 0); g.stroke(); box(x - s * 0.34, y - s * 0.12, s * 0.68, s * 0.52, s * 0.1, color); };
  const swatch = (id, skin, x, y, r) => { const c = themeFor(id, skin).colors; c.forEach((h, i) => { g.fillStyle = css(h); g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, -Math.PI / 2 + i * Math.PI * 2 / 3, -Math.PI / 2 + (i + 1) * Math.PI * 2 / 3); g.fill(); }); g.lineWidth = 3; g.strokeStyle = C.dim; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); };
  const bar = (goal, x, y, w, ty) => { const k = clamp(goal.have / goal.need); box(x, y, w, 10, 5, C.line); if (k > 0) box(x, y, Math.max(10, w * k), 10, 5, C.accent); text(`${nf(goal.have)}/${nf(goal.need)}`, x + w, ty, 36, C.ink, { w: 700, align: 'right' }); };
  function garageTab(dx) { // the six machines on the left, everything about one of them on the right
    const list = bikes(), b = list.find((q) => q.id === look) || list[0]; if (!b) return;
    list.forEach((q, i) => {
      const y = TAB_H + i * ROW_H, on = q === b; if (on) alpha(0.20, () => box(12, y + 4, LIST_W - 18, ROW_H - 8, 16, C.accent));
      if (q.unlocked) swatch(q.id, q.id === ctx.state.options.tema ? ctx.state.options.pintura : 'seria', 52, y + ROW_H / 2, 21); else padlock(52, y + ROW_H / 2, 46, C.dim);
      text(q.name, 88, y + ROW_H / 2 + 14, 40, q.unlocked ? C.ink : C.dim, { w: on ? 800 : 600, max: LIST_W - 106 });
    });
    rule(LIST_W, TAB_H + 14, 3, H - TAB_H - 28);
    const x = LIST_W + 36 + dx, w = W - LIST_W - 68; let y = TAB_H + 70;
    text(b.name, x, y, 70, C.ink, { w: 800, italic: true }); text(t_(b.country), x + w, y, 40, C.dim, { w: 600, align: 'right' });
    if (b.unlocked || !b.goal) text(`${nf(b.km, 1)} km`, x, y + 44, 34, C.dim, { w: 600 }); else { text(t_(b.goal.text), x, y + 46, 38, C.accent, { w: 700, max: w - 140 }); bar(b.goal, x, y + 62, w, y + 46); }
    y = TAB_H + 158;
    const row = (open, goal, mark, name) => {
      rule(x, y, w, 2); mark(x + 28, y + 57);
      text(name, x + 70, y + (open ? 72 : 42), open ? 46 : 38, open ? C.ink : C.dim, { w: 700, max: w - (open ? 130 : 210) });
      if (open) { g.strokeStyle = C.accent; g.lineWidth = 8; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(x + w - 40, y + 56); g.lineTo(x + w - 26, y + 70); g.lineTo(x + w - 2, y + 40); g.stroke(); }
      else if (goal) { text(t_(goal.text), x + 70, y + 78, 32, C.ink, { w: 500, max: w - 70 }); bar(goal, x + 70, y + 92, w - 70, y + 42); }
      y += 115;
    };
    if (b.mascotOpen) { // the guardian angel, its weapon and its energy
      rule(x, y, w, 2); angelIcon(b.id, x + 38, y + 58, 84, C.accent);
      text(`${t_('Anjo')}: ${t_(b.mascot)}`, x + 96, y + 52, 44, C.ink, { w: 700, max: 320 }); text(t_(b.powerName), x + 96, y + 94, 34, C.dim, { w: 600, max: 320 });
      cellsOf(x + w - 200, y + 36, 200, 44, b.id === ctx.state.options.tema ? energy : 1, false); y += 115;
    } else row(false, b.mascotGoal, (a, c) => angelIcon(b.id, a, c - 8, 60, C.dim), `${t_('Anjo')}: ${t_(b.mascot)}`);
    for (const s of b.skins.slice(1)) row(b.unlocked && s.unlocked, s.goal, (a, c) => swatch(b.id, s.id, a, c, 25), t_(LABEL[s.id]));
  }
  const VOLUMES = [['motor', 'Motor'], ['amb', 'Ambiente'], ['musica', 'Música']];
  const still = () => ctx.state.phase === 'idle' || (ctx.state.phase === 'riding' && ctx.state.speed < 0.5);
  function musicTab(dx) { // the songs first, the transport under them; colours and bars are the bike's own
    const mu = ctx.music; if (!mu) return;
    if (volOpen) return volumes(mu, dx);
    trackList(mu, dx);
    TRANSPORT.forEach((key, i) => {
      const bx = M + i * (BTN + GAP), w = i === TRANSPORT.length - 1 ? W - M - bx : BTN, cx = bx + dx + w / 2, cy = CTRL_Y + 46;
      feedback(key, bx + dx, CTRL_Y, w, 92); box(bx + dx, CTRL_Y, w, 92, 22, C.line);
      if (key === 'music:prev') { tri(cx + 12, cy, -1); g.fillRect(cx - 27, cy - 23, 8, 46); }
      else if (key === 'music:play') { if (mu.playing) { g.fillStyle = C.accent; g.fillRect(cx - 21, cy - 25, 14, 50); g.fillRect(cx + 7, cy - 25, 14, 50); } else tri(cx, cy, 1, 27); }
      else if (key === 'music:next') { tri(cx - 12, cy, 1); g.fillStyle = C.ink; g.fillRect(cx + 19, cy - 23, 8, 46); }
      else if (key === 'music:shuffle') sign(cx, cy, mu.shuffle ? C.accent : C.dim, SHUFFLE);
      else if (key === 'music:repeat') { sign(cx, cy, mu.repeat === 'off' ? C.dim : C.accent, REPEAT); if (mu.repeat === 'one') text('1', cx, cy + 9, 26, C.accent, { w: 800, align: 'center' }); }
      else if (key === 'music:volume') sign(cx, cy, C.ink, SPEAKER);
      else alpha(still() ? 1 : 0.4, () => text(`+ ${t_('Músicas')}`, cx, cy + 14, 42, C.ink, { w: 800, align: 'center', max: w - 24 }));
    });
  }
  function volumes(mu, dx) { // engine, ambience and music
    box(M + dx, TAB_H + 14, 220, 72, 18, C.line); text(`‹ ${t_('Voltar')}`, M + 110 + dx, TAB_H + 64, 38, C.ink, { w: 800, align: 'center', max: 200 });
    const lv = mu.level();
    if (C.rev === 'watts') for (let i = 0; i < 10; i++) { const h = 12 + 60 * lv * (0.35 + 0.65 * Math.abs(Math.sin(i * 1.9 + clock * 7))); box(736 + dx + i * 25, TAB_H + 86 - h, 15, h, 6, C.accent); }
    else revs(736 + dx, TAB_H + 86, 244, 72, lv, 12);
    VOLUMES.forEach(([key, label], row) => {
      const y = VOL_Y + row * VOL_GAP, n = mu.vol[key];
      text(t_(label), M + dx, y + 56, 42, C.dim, { w: 600, max: 220 });
      for (const [bx, sign] of [[286, '-'], [896, '+']]) { feedback(`vol:${key}:${sign}`, bx + dx, y + 2, 84, 76); box(bx + dx, y + 2, 84, 76, 18, C.line); g.fillStyle = C.ink; g.fillRect(bx + dx + 24, y + 36, 36, 8); if (sign === '+') g.fillRect(bx + dx + 38, y + 22, 8, 36); }
      for (let i = 0; i < 10; i++) box(392 + dx + i * 49, y + 54 - (14 + i * 3.4), 40, 14 + i * 3.4 + 12, 7, i < n ? C.accent : C.line);
    });
  }
  const tri = (cx, cy, d, s = 23) => { g.beginPath(); g.moveTo(cx - d * s * 0.7, cy - s); g.lineTo(cx + d * s * 0.9, cy); g.lineTo(cx - d * s * 0.7, cy + s); g.closePath(); g.fillStyle = C.ink; g.fill(); };
  const sign = (cx, cy, color, path) => { g.save(); g.translate(cx - 30, cy - 30); g.scale(2.5, 2.5); g.lineWidth = 2; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = color; g.stroke(path); g.restore(); };
  function trackList(mu, dx) { // five songs a page, the one playing lit
    if (!mu.count) {
      text(t_('Nenhuma música'), W / 2 + dx, 316, 56, C.dim, { w: 700, align: 'center' });
      if (!still()) text(t_('Pare a moto para adicionar'), W / 2 + dx, 376, 36, C.dim, { w: 600, align: 'center' });
      return;
    }
    const pages = Math.ceil(mu.count / PAGE), wide = W - 2 * M - (pages > 1 ? 120 : 0);
    if (mu.index !== shown) { shown = mu.index; page = Math.floor(Math.max(0, mu.index) / PAGE); } // the page follows a new song
    page = clamp(page, 0, pages - 1);
    for (let i = 0; i < PAGE; i++) {
      const n = page * PAGE + i; if (n >= mu.count) break;
      const y = LIST_Y + i * LINE, on = n === mu.index;
      if (on) alpha(0.22, () => box(M + dx, y + 3, wide, LINE - 6, 14, C.accent));
      text(on && mu.playing ? '▶' : String(n + 1), M + 36 + dx, y + 50, 34, on ? C.accent : C.dim, { w: 800, align: 'center' });
      text(mu.nameAt(n), M + 84 + dx, y + 52, 42, on ? C.ink : C.dim, { w: on ? 700 : 500, max: wide - 108 });
    }
    if (pages < 2) return;
    for (const [y, s, on] of [[LIST_Y, '▲', page > 0], [LIST_Y + 238, '▼', page < pages - 1]]) { box(W - M - 100 + dx, y + 3, 100, 136, 18, C.line); alpha(on ? 1 : 0.35, () => text(s, W - M - 50 + dx, y + 84, 38, C.ink, { w: 800, align: 'center' })); }
    text(`${page + 1}/${pages}`, W - M - 50 + dx, LIST_Y + 200, 32, C.dim, { w: 700, align: 'center' });
  }
  function musicHit(x, y) {
    const mu = ctx.music;
    if (volOpen) {
      if (y < VOL_Y - 30) { if (x < M + 250) { volOpen = false; acc = 1; } return 'menu'; }
      const key = VOLUMES[Math.min(2, Math.max(0, Math.floor((y - VOL_Y + 14) / VOL_GAP)))][0];
      if (x < 270) return 'menu';
      return x < 381 ? `vol:${key}:-` : x > 884 ? `vol:${key}:+` : `vol:${key}:=${Math.min(10, Math.max(1, Math.floor((x - 392) / 49) + 1))}`;
    }
    if (y >= CTRL_Y - 8) {
      const key = TRANSPORT[Math.min(TRANSPORT.length - 1, Math.max(0, Math.floor((x - M) / (BTN + GAP))))];
      if (key !== 'music:volume') return key;
      volOpen = true; acc = 1; return 'menu';
    }
    if (!mu?.count) return 'menu';
    const pages = Math.ceil(mu.count / PAGE);
    if (pages > 1 && x > W - M - 112) { page = clamp(page + (y < LIST_Y + 190 ? -1 : 1), 0, pages - 1); acc = 1; return 'menu'; }
    const n = page * PAGE + Math.floor((y - LIST_Y) / LINE);
    return n >= page * PAGE && n < Math.min(mu.count, (page + 1) * PAGE) ? `music:pick:${n}` : 'menu';
  }
  function cells(list, dx) { // 2 x 2 grid
    list.forEach((key, i) => {
      const x = (i % 2) * W / 2 + dx, y = TAB_H + (i >> 1) * CELL_H;
      feedback(key, x + 12, y + 10, W / 2 - 24, CELL_H - 20);
      icon(key, x + M, y + 72, 88, C.accent);
      text(t_(NAME[key]), x + 150, y + 86, S.label, C.dim, { w: 500 });
      value(key, x + 148, y + 160, S.value - 8, W / 2 - 164);
      if (key === 'transito' && ctx.state.options.modo === 'arcade') { padlock(x + 178, y + 204, 34, C.dim); text('ARCADE', x + 208, y + 214, 30, C.dim, { w: 700 }); } else pips(key, x + 150, y + 202);
    });
  }
  // the tabs share one type size, with the same air between their names; the hit test reads the same layout
  function tabLayout() {
    let size = 46, names, gap;
    for (;; size--) {
      names = GROUPS.map(([name]) => width(t_(name), size, 700));
      gap = (TABS_W - names.reduce((a, b) => a + b, 0)) / names.length;
      if (gap >= 30 || size <= 30) break;
    }
    let x = 0; return { size, tabs: names.map((w) => { const t = { x, w: w + gap, name: w }; x += t.w; return t; }) };
  }
  function menuScreen() {
    const k = ease(tabT / 0.24), { size, tabs } = tabLayout();
    GROUPS.forEach(([name], i) => text(t_(name), tabs[i].x + tabs[i].w / 2, 82, size, i === tab ? C.ink : C.dim, { w: i === tab ? 700 : 500, align: 'center' }));
    g.strokeStyle = C.ink; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); for (const d of [-1, 1]) { g.moveTo(964 - 20, 64 - 20 * d); g.lineTo(964 + 20, 64 + 20 * d); } g.stroke(); // close
    rule(0, TAB_H - 3, W, 3); const a = tabs[tabFrom], b = tabs[tab], ux = (t) => t.x + (t.w - t.name) / 2; box(ux(a) + (ux(b) - ux(a)) * k, TAB_H - 9, a.name + (b.name - a.name) * k, 9, 4, C.accent);
    const list = GROUPS[tab][1], dx = (tab >= tabFrom ? 1 : -1) * (1 - k) * 90;
    if (tab === 3) { alpha(k, () => garageTab(dx)); return; }
    if (tab === 4) { alpha(k, () => musicTab(dx)); return; }
    rule(W / 2 - 1.5, TAB_H + 34, 3, (list.length > 2 ? 2 : 1) * CELL_H - 68); rule(M, TAB_H + CELL_H - 1.5, W - 2 * M, 3);
    alpha(k, () => {
      cells(list, dx);
      if (tab === 2 && bikes().filter((b) => b.unlocked).length < 2) text(t_('Veja a Garagem'), 162 + 150 + dx, TAB_H + 210, 32, C.accent, { w: 700, max: 190 }); // only one machine so far: where the others are
    });
  }

  // ---- screens ----
  function bootScreen(t, h) {
    logo(W / 2, h * 0.52, h > 500 ? 186 : 150, ease(t / 0.9));
    alpha((t - 0.7) / 0.5, () => text(`${t_('Um game de')} ${AUTHOR}`, W / 2, h * 0.76, 60, C.dim, { w: 500, align: 'center', max: 900 }));
  }
  function facts(r) {
    const st = ctx.state;
    return [`${t_(r.stage.country)} · ${hhmm()} · ${temperature(r)}°`, `${km(st.s)} / ${nf(ctx.route.total / 1000)} km`, `${t_('Última')}  ${km(st.odometer > 50 ? st.odometer : last)} km`, `${t_('Recorde')}  ${km(Math.max(st.best, st.odometer))} km`, `${t_('Um game de')} ${AUTHOR}`];
  }
  const hint = (s, x, y, size) => alpha(0.78 + 0.22 * Math.sin(clock * 3.6), () => text(s, x, y, size, C.ink, { w: 700, max: W - 2 * M }));

  function idleScreen(r) {
    const over = crash?.over && msgT < 9, fell = crash && !over && msgT < 6, start = t_(crash?.over ? 'Toque para recomeçar' : 'Toque para ligar');
    const f = over ? [`${km(crash.dist)} km`, crash.record ? t_('Novo recorde') : `${t_('Recorde')}  ${km(ctx.state.best)} km`, t_(CHECKPOINT_ENABLED ? 'Checkpoint disponível' : 'Checkpoint indisponível na demo')] : facts(r);
    const title = t_(over ? 'Fim da jornada' : fell ? 'Queda' : r.stage.name), left = crash ? nf(crash.lives, crash.lives % 1 ? 1 : 0) : '', info = fell ? (crash.lives <= 1 ? t_('Última vida') : { en: `${left} lives left`, es: `Quedan ${left} vidas` }[ctx.state.options.idioma] ?? (crash.lives < 2 ? `Resta ${left} vida` : `Restam ${left} vidas`)) : f[cycle(f.length, 2.8)], tc = over || fell ? alarm() : C.ink;
    // life-size display: one message at a time, as large as it fits, in two lines
    const ask = 'Toque no painel: opções', prompt = () => pages.push([[start], C.ink, 1]), pages = [];
    if (over || fell) { pages.push([[title, info], tc, 0]); prompt(); }
    else { prompt(); pages.push([[title, f[0]], C.ink, 0]); pages.push([t_(ask).split(/:\s*/), C.accent, 1]); prompt(); pages.push([[title, f[1 + cycle(f.length - 1, 12.8)]], C.ink, 0]); }
    const [lines, color, pulse] = pages[cycle(pages.length, 3.2)], small = strip();
    if (!small) { logo(M, 128, 118, 1, 'left'); lives(W - M, 40, 88); rule(M, 170, W - 2 * M, 4); }
    alpha(pulse ? 0.80 + 0.20 * Math.sin(clock * 3.6) : 1, () => poster(lines, small ? 14 : 186, small ? SH - 24 : H - 206, color, !pulse));
  }

  /** Large message: one sentence is split where its two halves are closest in length. second = the second line is a quieter fact. */
  function poster(lines, y, h, color, second) {
    if (lines.length === 1) {
      const w = lines[0].split(' '); let best = [lines[0]], bw = 1e9;
      for (let i = 1; i < w.length; i++) { const p = [w.slice(0, i).join(' '), w.slice(i).join(' ')], m = Math.max(width(p[0], 100, 700), width(p[1], 100, 700)); if (m < bw) { bw = m; best = p; } }
      lines = best;
    }
    if (second && 100 * (W - 2 * M) / width(lines[0], 100, 700) < h * 0.34 && lines[0].includes(' ')) { // a long place name takes two lines of its own
      const w = lines[0].split(' '); let best = null, bw = 1e9; for (let i = 1; i < w.length; i++) { const p = [w.slice(0, i).join(' '), w.slice(i).join(' ')], m = Math.max(width(p[0], 100, 700), width(p[1], 100, 700)); if (m < bw) { bw = m; best = p; } }
      const r = W - 2 * M, z0 = Math.min(h * 0.33, 100 * r / bw), z1 = Math.min(h * 0.26, 100 * r / width(lines[1], 100, 700)); let q = y + (h - z0 * 1.96 - z1 * 1.1) / 2;
      for (const s of best) { q += z0 * 0.98; text(s, M, q - z0 * 0.2, z0, color, { w: 700 }); } text(lines[1], M, q + z1 * 0.86, z1, C.dim, { w: 600 }); return;
    }
    const room = W - 2 * M, fit = (s, z) => Math.min(z, 100 * room / width(s, 100, 700)), n = lines.length, z = lines.map((s, i) => fit(s, h * (n < 2 ? 0.62 : second && i ? 0.36 : 0.46)));
    if (!second) z.fill(Math.min(...z));
    const tot = z.reduce((a, b) => a + b * 0.98, 0); let q = y + (h - tot) / 2;
    lines.forEach((s, i) => { q += z[i] * 0.98; text(s, M, q - z[i] * 0.20, z[i], second && i ? C.dim : color, { w: second && i ? 600 : 700 }); });
  }

  function revs(x, y, w, h, rpm, N, hot = false) { // y = base line; each theme has its own rev counter
    const st = C.rev;
    if (st === 'watts') { // power flow: fills to the right under load, to the left of the zero mark while it charges
      const z = x + w * 0.16, k = clamp((ctx.kw || 0) / 300), rg = clamp(-(ctx.kw || 0) / 50); const up = sweepT < 1.0 ? Math.max(k, rpm) : k;
      box(x, y - h * 0.72, w * 0.16 - 6, h * 0.72, 8, C.line); box(z + 6, y - h * 0.72, w * 0.84 - 6, h * 0.72, 8, C.line);
      if (rg > 0.02) box(z - (w * 0.16) * rg, y - h * 0.72, w * 0.16 * rg - 6, h * 0.72, 8, '#22b45a'); if (up > 0.02) box(z + 6, y - h * 0.72, Math.max(10, (w * 0.84 - 6) * up), h * 0.72, 8, up > 0.88 ? DANGER : C.accent); return;
    }
    if (st === 'brush') { // one ink stroke that grows
      const shape = (k) => { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w * 0.5 * k, y - h * 0.35 * k, x + w * k, y - h * (0.18 + 0.82 * k * k)); g.lineTo(x + w * k - h * 0.10, y); g.closePath(); };
      shape(1); g.fillStyle = C.line; g.fill(); if (rpm > 0.02) { shape(Math.min(1, rpm)); g.fillStyle = hot ? WHITE : C.accent; g.fill(); } return;
    }
    for (let i = 0; i < N; i++) {
      const k = i / (N - 1), cw = w / N, X = x + i * cw, on = k <= rpm + 0.001, hh = h * (0.45 + 0.55 * k * Math.sqrt(k)); g.fillStyle = on ? (hot || k > 0.86 ? DANGER : st === 'petals' || st === 'glow' ? C.accent : C.ink) : C.line;
      if (st === 'petals') { g.beginPath(); g.ellipse(X + cw / 2, y - h * 0.42, cw * 0.30, h * (0.22 + 0.24 * k), 0.35, 0, 7); g.fill(); }
      else if (st === 'glow') { g.beginPath(); g.roundRect(X + cw * 0.2, y - hh, cw * 0.6, hh, cw * 0.3); if (on) alpha(0.55 + 0.45 * k, () => g.fill()); else g.fill(); }
      else if (st === 'blocks') { g.fillRect(X + cw * 0.10, y - h * 0.80, cw * 0.80, h * 0.80); }
      else if (st === 'ticks') { const t = i % 5 ? 0.55 : 1; g.fillRect(X + cw * 0.34, y - h * t, cw * (i % 5 ? 0.26 : 0.38), h * t); }
      else { g.beginPath(); g.moveTo(X + cw * 0.18, y - hh); g.lineTo(X + cw * 0.95, y - hh); g.lineTo(X + cw * 0.77, y); g.lineTo(X, y); g.fill(); }
    }
  }

  const starAt = (x, y, r, on) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i & 1 ? r * 0.42 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); if (on) { g.fillStyle = '#ffd21e'; g.fill(); } else { g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,0.65)'; g.stroke(); } };
  const battery = (x, y, w, h, flash) => { const k = clamp((ctx.battery || 90) / 100); g.lineWidth = h * 0.05; g.strokeStyle = C.ink; g.beginPath(); g.roundRect(x, y, w, h, h * 0.12); g.stroke(); box(x + w * 0.32, y - h * 0.09, w * 0.36, h * 0.07, 4, C.ink); const i = h * 0.08, f = (h - 2 * i) * k; box(x + i, y + h - i - f, w - 2 * i, f, 10, flash ? DANGER : C.accent); text(`${Math.round(k * 100)}`, x + w / 2, y + h * 0.63, h * 0.40, C.on, { w: 800, align: 'center', max: w - 2 * i }); };
  // one message band at a time: unlocked > graphics > police > hint > arrival
  function band(r, y, h) {
    const s = h * 0.70, yy = y + h * 0.75;
    const b = (fill, a, c) => { box(24, y, W - 48, h, 20, fill); if (c) { text(a, 56, yy, s, WHITE, { w: 800 }); text(c, W - 56, yy, s, WHITE, { w: 700, align: 'right' }); } else text(a, W / 2, yy, s, fill === C.accent ? C.on : WHITE, { w: 700, align: 'center', max: 930 }); return true; };
    if (newsT > 0 && news.length) { const e = news[0], q = BIKES[e.bike]; return b(C.accent, e.type === 'bike' ? `${t_('Nova moto')}: ${q.name}` : e.type === 'mascot' ? `${t_('Anjo da Guarda')}: ${t_(q.mascot)}` : `${q.name} ${t_(LABEL[e.skin])}`); }
    if (trackT > 0 && ctx.music?.name) return b(C.accent, `♪ ${ctx.music.name}`);
    if (qualityT > 0) return b(C.accent, `${t_('Gráficos')}: ${valueOf('quality')}`);
    if (dryT > 0 && ctx.power?.ready) return b(T.pale ? DANGER : C.accent, t_('Passe raspando: +energia'));
    if (ctx.police.active) { const d = Math.max(0, ctx.police.distance); const n = Math.round(clamp(ctx.police.stars || 0, 0, 5));
      if (!n) return b((clock * 4 % 1) < 0.5 ? PBLUE : DANGER, t_('Polícia'), d < 900 ? `${nf(d)} m` : ' ');
      box(24, y, W - 48, h, 20, (clock * 4 % 1) < 0.5 ? PBLUE : DANGER); for (let i = 0; i < 5; i++) starAt(98 + i * 104, y + h * 0.53, h * 0.40, i < n);
      if (d < 900) text(`${nf(d)} m`, W - 56, yy, s, WHITE, { w: 700, align: 'right', max: 320 }); return true; }
    if (powerT < 2.2 && ctx.power?.active) return b(C.accent, `${t_('Anjo')}: ${t_(BIKES[ctx.power.bike]?.mascot || '')}`);
    if (lostT > 0) return b(C.accent, t_('Polícia despistada'));
    if (st0().slowOn && slowT < 6) return b(C.accent, t_('Toque no painel: opções'));
    if (hintT > 0) return b(C.accent, t_('Toque 2x = câmera lenta'));
    if (stageT < 7) return b(C.accent, t_(r.stage.name));
    return false;
  }
  function rideScreen(r) {
    const st = ctx.state, electric = T.id === 'italia', gear = st.phase === 'starting' ? 'N' : String(st.gear), sp = String(Math.round(shownSpeed)), sc = near > 0.02 ? C.accent : C.ink, flash = st.rpm > 0.93 && (clock * 12 % 1) < 0.5;
    const guard = !!ctx.power?.ready; // with an angel on duty everything moves up to make room for its energy
    if (strip() && guard) {
      digits(sp, 440, 178, 200, sc); text('km/h', 462, 178, 72, C.dim, { w: 600 });
      if (electric) battery(W - M - 142, 40, 120, 140); else { box(W - M - 160, 28, 160, 152, 24, flash ? DANGER : C.ink); text(gear, W - M - 80, 153, 138, flash ? WHITE : C.bg, { w: 800, align: 'center' }); }
      angelRow(M, 200, W - 2 * M, 88);
      if (band(r, 302, 112)) return;
      const k = km(st.odometer); text(k, M, 398, 100, C.ink, { w: 700 }); text('km', M + 14 + width(k, 100, 700), 398, 58, C.dim, { w: 500 });
      if (cycle(2, 4)) lives(W - M, 318, 80); else text(hhmm(), W - M, 398, 96, C.ink, { w: 600, align: 'right' }); return;
    }
    if (strip()) { // the needles tell the speed; this repeats it in figures
      digits(sp, 540, 224, 250, sc); text('km/h', 566, 224, 84, C.dim, { w: 600 });
      if (electric) battery(W - M - 160, 48, 142, 184); else { box(W - M - 178, 36, 178, 196, 26, flash ? DANGER : C.ink); text(gear, W - M - 89, 194, 172, flash ? WHITE : C.bg, { w: 800, align: 'center' }); }
      if (band(r, 268, 132)) return;
      rule(M, 262, W - 2 * M, 3); const k = km(st.odometer); text(k, M, 380, 116, C.ink, { w: 700 }); text('km', M + 16 + width(k, 116, 700), 380, 66, C.dim, { w: 500 });
      if (cycle(2, 4)) lives(W - M, 300, 84); else text(hhmm(), W - M, 380, 108, C.ink, { w: 600, align: 'right' }); return;
    }
    const rpm = sweepT < 1.0 ? Math.max(st.rpm, Math.sin(clamp(sweepT) * Math.PI)) : st.rpm;
    if (guard) {
      revs(M, 96, W - 2 * M, 70, rpm, 30, flash);
      digits(sp, 640, 340, 312, sc); text('km/h', 868, 166, 66, C.dim, { w: 600, align: 'center' });
      if (electric) battery(778, 196, 168, 146);
      else {
        const b = clamp((ctx.boost || 0) / 2.4); box(714, 182, 20, 162, 10, C.line); if (b > 0.03) box(714, 344 - 162 * b, 20, 162 * b, 10, C.accent);
        box(764, 182, 208, 162, 28, flash ? DANGER : C.ink); text(gear, 868, 317, 152, flash ? WHITE : C.bg, { w: 800, align: 'center' });
      }
      angelRow(M, 368, W - 2 * M, 96);
      if (!band(r, 482, 112)) {
        const c = cycle(4, 3.2), k = km(st.odometer);
        if (c === 1) text(t_(r.stage.name), M, 570, 92, C.ink, { w: 600, max: W - 2 * M });
        else { text(c === 2 ? hhmm() : c === 3 ? `${temperature(r)}°` : k, M, 574, 102, C.ink, { w: 700 }); if (!c) text('km', M + 16 + width(k, 102, 700), 574, 60, C.dim, { w: 500 }); lives(W - M, 496, 78); }
      }
      journey(608, 12); return;
    }
    revs(M, 112, W - 2 * M, 84, rpm, 30, flash);
    digits(sp, 680, 386, 350, sc); text('km/h', 868, 188, 76, C.dim, { w: 600, align: 'center' });
    if (electric) battery(778, 220, 168, 172); else {
    { const b = clamp((ctx.boost || 0) / 2.4); box(714, 206, 20, 184, 10, C.line); if (b > 0.03) box(714, 390 - 184 * b, 20, 184 * b, 10, C.accent); } // supercharger boost
    box(764, 206, 208, 184, 28, flash ? DANGER : C.ink); text(gear, 868, 358, 176, flash ? WHITE : C.bg, { w: 800, align: 'center' });
    }
    if (!band(r, 420, 136)) {
      const c = cycle(4, 3.2), k = km(st.odometer); // one large line, one fact at a time
      if (c === 1) text(t_(r.stage.name), M, 524, 104, C.ink, { w: 600, max: W - 2 * M });
      else { text(c === 2 ? hhmm() : c === 3 ? `${temperature(r)}°` : k, M, 528, 116, C.ink, { w: 700 }); if (!c) text('km', M + 16 + width(k, 116, 700), 528, 66, C.dim, { w: 500 }); lives(W - M, 446, 86); }
    }
    journey(584, 14);
  }

  function draw() {
    const st = ctx.state, r = ctx.route.at(st.s), h = strip() ? SH : H;
    g.setTransform(px, 0, 0, px, 0, 0); g.globalAlpha = 1; g.drawImage(back, 0, 0, W, H);
    if (st.phase === 'intro' || (st.phase === 'idle' && boot < 2.6)) bootScreen(boot, h);
    else if (st.menuOpen || slide > 0.45) menuScreen();
    else if (st.phase === 'idle') idleScreen(r);
    else rideScreen(r); // also during the crash: the reading of the last instant
    if (ctx.power?.active && !dry && st.phase === 'riding' && !st.menuOpen) { g.lineWidth = 12; g.strokeStyle = C.accent; alpha(0.55 + 0.45 * Math.sin(clock * 9), () => { g.beginPath(); g.roundRect(8, 8, W - 16, h - 16, 26); g.stroke(); }); } // the power is on: a lit rim, nothing more
    if (st.phase === 'crash' && st.phaseT > 1.1) for (let i = 0; i < 7; i++) { const y = Math.random() * h, n = 8 + Math.random() * 60; g.drawImage(canvas, 0, y * px, W * px, n * px, (Math.random() - 0.5) * 180, y, W, n); } // torn picture
    texture.needsUpdate = true;
  }

  return {
    texture, canvas, draw, setTheme,
    set dialFace(c) { dialFace = c; }, set slide(s) { slide = s; },
    setRate(hz) { step = 1 / hz; },
    qualityChanged(dir = 1) { tapDir = dir; if (ctx.state.phase === 'riding' && !ctx.state.menuOpen) qualityT = 1.8; tapped('quality'); },
    ready: () => boot >= 2.6,
    level: (u) => Math.max(0, Math.min(10, Math.floor((u * W - 392) / 49) + 1)), // volume bars of the music tab
    // Menu open. u, v: 0..1 of the full canvas from the top-left. Returns an option key, 'close', or 'menu' = handled here (tabs).
    hit(u, v) {
      const x = u * W, y = v * H;
      if (x < -20 || x > W + 20 || y < -20 || y > H + 20) return null;
      if (y < TAB_H) { if (x > TABS_W) return 'close'; const i = Math.max(0, tabLayout().tabs.findIndex((t) => x < t.x + t.w)); if (i !== tab) { volOpen = false; tabFrom = tab; tab = i; tabT = 0; acc = 1; } return 'menu'; }
      if (tab === 3) { if (x < LIST_W) { look = bikes()[Math.min(5, Math.floor((y - TAB_H) / ROW_H))]?.id ?? look; acc = 1; } return 'menu'; }
      if (tab === 4) return musicHit(x, y);
      return GROUPS[tab][1][(x < W / 2 ? 0 : 1) + (y < TAB_H + CELL_H ? 0 : 2)] ?? 'menu';
    },
    update(dt) {
      const st = ctx.state;
      clock += dt; msgT += st.phase === 'idle' ? dt : 0; stageT += dt; sweepT += dt; tabT += dt; tapT += dt; slowT += dt;
      gainT += dt; spendT += dt; dryT = Math.max(0, dryT - dt); energy += (charge - energy) * Math.min(1, dt * 12); if (Math.abs(charge - energy) < 0.004) energy = charge;
      powerT += dt; trackT = Math.max(0, trackT - dt); if (newsT > 0) { if ((newsT -= dt) <= 0) { news.shift(); acc = 1; } } else if (news.length) newsT = 4.5;
      if (downed && !ctx.police.active && st.phase === 'riding') { downed = false; lostT = 3.5; acc = 1; }
      lostT = Math.max(0, lostT - dt); qualityT = Math.max(0, qualityT - dt); near = Math.max(0, near - dt * 1.6); hintT = Math.max(0, hintT - dt);
      if (st.phase !== 'intro' || st.phaseT > 2.9) boot += dt; // logo plays as the curtain lifts
      if (st.phase === 'starting' || st.phase === 'riding') boot = 9;
      if (!hinted && st.phase === 'riding' && st.speed > 25 && !st.slowOn && !ctx.police.active) { hintT = 6; hinted = true; } // once per session until it is used
      const i = ctx.route.at(st.s).index;
      if (i !== stageId) { if (stageId >= 0) stageT = 0; stageId = i; }
      shownSpeed += (st.speed * 3.6 - shownSpeed) * Math.min(1, dt * 14);
      acc += dt;
      if (acc >= (tapT < 0.5 || tabT < 0.3 ? 1 / 40 : step)) { acc = 0; draw(); }
    },
  };
}
