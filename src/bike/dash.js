// LCD: the whole UI of the game (written in Portuguese, translated by core/i18n.js). Two formats share the canvas: the full screen of the digital panel
// and, on the classic panel, the strip under the speedometer (top SH px of the canvas).
import * as THREE from 'three';
import { GAME_NAME, AUTHOR, MAX_LIVES, STAGES, CHECKPOINT_ENABLED } from '../config.js';
import { OPTIONS, QUALITIES } from '../core/game.js';
import { themeOf } from './themes.js';
import { tr } from '../core/i18n.js';

const W = 1024, H = 640, SH = 427, F = '-apple-system, "SF Pro Display", "Helvetica Neue", Roboto, Arial, sans-serif';
const DANGER = '#d3122a', PBLUE = '#1448c8', WHITE = '#ffffff', M = 44; // M = screen margin
const S = { label: 42, body: 52, value: 64, title: 84 }; // type scale of the menus

// ---- menu content ----
const GROUPS = [['Mundo', ['clima', 'estacao', 'hora', 'temperatura']], ['Pista', ['transito', 'policia', 'idioma']], ['Moto', ['painel', 'tema', 'quality']]];
const NAME = { clima: 'Clima', estacao: 'Estação', hora: 'Hora', temperatura: 'Temperatura', transito: 'Trânsito', policia: 'Polícia', painel: 'Painel', tema: 'Tema', quality: 'Gráficos', idioma: 'Idioma' };
const LABEL = { auto: 'Auto', limpo: 'Limpo', nublado: 'Nublado', chuva: 'Chuva', tempestade: 'Tempestade', neblina: 'Neblina', neve: 'Neve', primavera: 'Primavera', verao: 'Verão', outono: 'Outono', inverno: 'Inverno', amanhecer: 'Amanhecer', dia: 'Dia', entardecer: 'Entardecer', noite: 'Noite', normal: 'Normal', nenhum: 'Nenhum', leve: 'Leve', pesado: 'Pesado', desligada: 'Desligada', perseguicao: 'Perseguição', baixa: 'Baixa', media: 'Média', alta: 'Alta', digital: 'Digital', classico: 'Clássico', samurai: 'Samurai', carbono: 'Carbono', heritage: 'Heritage', sakura: 'Sakura', aurora: 'Aurora', perola: 'Pérola', pt: 'PT', en: 'EN', es: 'ES' };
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
  tema: 'M12 3.5c3.8 4.3 6 7.3 6 10.3a6 6 0 0 1-12 0c0-3 2.2-6 6-10.3zM12 16.8a3 3 0 0 0 3-3',
  quality: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4',
};
const TAB_H = 136, TAB_W = 292, CELL_H = (H - TAB_H) / 2; // the close control takes what the three tabs leave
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
  const canvas = make(), back = make(), paths = Object.fromEntries(Object.entries(ICON).map(([k, d]) => [k, new Path2D(d)]));
  const g = canvas.getContext('2d', { alpha: false });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;

  const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const store = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
  let last = +read(LAST_KEY) || 0, hinted = !!read(HINT_KEY);
  let acc = 1, clock = 0, boot = 0, crash = null, msgT = 0, stageId = -1, stageT = 99, shownSpeed = 0, near = 0, sweepT = 9, qualityT = 0, step = 1 / 18, hintT = 0;
  let T = null, C = null, tab = 0, tabFrom = 0, tabT = 9, tapKey = null, tapT = 9, tapDir = 1, slide = 0, slowT = 9, dialFace = null;
  const strip = () => ctx.state.options?.painel === 'classico';

  function setTheme() {
    T = themeOf(ctx.state); C = T.lcd;
    const b = back.getContext('2d'); b.setTransform(px, 0, 0, px, 0, 0); b.globalAlpha = 1; b.fillStyle = C.bg; b.fillRect(0, 0, W, H); T.art(b, W, H); b.globalAlpha = 1; acc = 1;
  }
  setTheme();
  const tapped = (key) => { tapKey = key; tapT = 0; acc = 1; };
  ctx.events.on('option', (e) => {
    tapDir = e?.dir ?? 1; tapped(e?.key); if (e?.key === 'tema') setTheme();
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
  let downed = false, lostT = 0; // a police vehicle crashed out; told once the chase is over
  ctx.events.on('policeDown', () => { downed = true; });
  ctx.events.on('respawn', () => { downed = false; lostT = 0; });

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
  const logo = (x, y, size, k = 1, align = 'center') => {
    const [a, b] = GAME_NAME.split(' '), gap = size * 0.22, wa = width(a, size, 900, true), tot = wa + gap + width(b || '', size, 900, true), l = align === 'center' ? x - tot / 2 : x;
    g.save(); g.beginPath(); g.rect(l - size * 0.1, y - size, (tot + size * 0.4) * k, size * 1.4); g.clip();
    text(a, l, y, size, C.ink, { w: 900, italic: true }); text(b || '', l + wa + gap, y, size, C.accent, { w: 900, italic: true });
    g.restore();
  };
  const st0 = () => ctx.state;
  const cycle = (n, sec) => Math.floor(clock / sec) % n;
  const alarm = () => (T.pale ? DANGER : '#ff5a4a');
  const valueOf = (key) => { const v = key === 'quality' ? ctx.state.quality : ctx.state.options?.[key]; return typeof v === 'number' ? `${v}°` : t_(LABEL[v] ?? 'Auto'); };
  const listOf = (key) => (key === 'quality' ? QUALITIES : OPTIONS[key]);
  const indexOf = (key) => listOf(key).indexOf(key === 'quality' ? ctx.state.quality : ctx.state.options[key]);
  // position in the list of choices: tells at a glance that a tap moves to the next one
  const pips = (key, x, y, align) => {
    const n = listOf(key).length, on = indexOf(key), d = 24, w = (n - 1) * d + 12; let q = align === 'center' ? x - w / 2 : x;
    for (let i = 0; i < n; i++, q += d) { g.beginPath(); g.arc(q + 6, y, i === on ? 7 : 4.5, 0, 7); g.fillStyle = i === on ? C.accent : C.dim; alpha(i === on ? 1 : 0.55, () => g.fill()); }
  };
  const value = (key, x, y, size, max, align = 'left') => { // the new value slides in
    const k = tapKey === key ? ease(tapT / 0.22) : 1;
    alpha(k, () => text(valueOf(key), x + (1 - k) * 46 * tapDir, y, size, C.ink, { w: 700, max, align }));
  };
  const feedback = (key, x, y, w, h) => { if (tapKey === key && tapT < 0.45) alpha(0.30 * (1 - tapT / 0.45), () => box(x, y, w, h, 26, C.accent)); };

  // ---- menu blocks ----
  function preview(x, y, w, h) { // the chosen panel, in the chosen theme
    const bx = x + 40, by = y + 22, bw = w - 80, bh = h - 44;
    if (strip() && dialFace) {
      const d = bh * 1.02, cx = x + w / 2, cy = y + h / 2; g.save(); g.beginPath(); g.arc(cx, cy, d / 2, 0, 7); g.clip(); g.drawImage(dialFace, cx - d / 2, cy - d / 2, d, d); g.restore();
      g.lineWidth = 7; g.strokeStyle = css(T.bezel[0]); g.beginPath(); g.arc(cx, cy, d / 2, 0, 7); g.stroke();
      const a = (210 - 240 * clamp(shownSpeed / 450)) * Math.PI / 180; g.strokeStyle = css(T.needle); g.lineCap = 'round'; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * d * 0.42, cy - Math.sin(a) * d * 0.42); g.stroke();
      g.fillStyle = css(T.needle); g.beginPath(); g.arc(cx, cy, 9, 0, 7); g.fill();
    } else {
      g.save(); g.beginPath(); g.roundRect(bx, by, bw, bh, 18); g.clip(); g.drawImage(back, bx, by, bw, bh); g.restore();
      g.lineWidth = 4; g.strokeStyle = C.line; g.beginPath(); g.roundRect(bx, by, bw, bh, 18); g.stroke();
      revs(bx + 24, by + 46, bw - 48, 26, 0.7, 14);
      text(String(Math.round(shownSpeed)), bx + bw * 0.60, by + bh - 24, 96, C.ink, { w: 800, italic: true, align: 'right' }); text('km/h', bx + bw * 0.65, by + bh - 24, 34, C.dim, { w: 600 });
    }
  }
  function trip(x, y, w) { // where the journey is: the free cell of the road tab
    const r = ctx.route.at(ctx.state.s), s = ctx.state.s % ctx.route.total, L = x + M, R = w - 2 * M + 6, n = STAGES.length, d = R / n;
    text(t_(r.stage.country), L, y + 80, S.label, C.dim, { w: 500, max: R }); text(t_(r.stage.name), L, y + 140, S.body, C.ink, { w: 700, max: R });
    for (let i = 0; i < n; i++) { const k = clamp((s - ctx.route.starts[i]) / (STAGES[i].km * 1000)); box(L + i * d, y + 168, d - 6, 14, 7, C.line); if (k > 0) box(L + i * d, y + 168, Math.max(12, (d - 6) * k), 14, 7, k < 1 ? C.accent : C.dim); }
    text(`${nf(s / 1000)} / ${nf(ctx.route.total / 1000)} km`, L, y + 226, 36, C.dim, { w: 600 });
  }
  function cells(list, dx) { // 2 x 2 grid
    list.forEach((key, i) => {
      const x = (i % 2) * W / 2 + dx, y = TAB_H + (i >> 1) * CELL_H;
      feedback(key, x + 12, y + 10, W / 2 - 24, CELL_H - 20);
      icon(key, x + M, y + 72, 88, C.accent);
      text(t_(NAME[key]), x + 162, y + 86, S.label, C.dim, { w: 500 });
      value(key, x + 160, y + 160, S.value + 4, W / 2 - 186); pips(key, x + 162, y + 202);
    });
  }
  function menuScreen() {
    const tw = TAB_W, k = ease(tabT / 0.24), at = tabFrom + (tab - tabFrom) * k;
    GROUPS.forEach(([name], i) => text(t_(name), tw * (i + 0.5), 84, 58, i === tab ? C.ink : C.dim, { w: i === tab ? 700 : 500, align: 'center' }));
    g.strokeStyle = C.ink; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); for (const d of [-1, 1]) { g.moveTo(950 - 20, 64 - 20 * d); g.lineTo(950 + 20, 64 + 20 * d); } g.stroke(); // close
    rule(0, TAB_H - 3, W, 3); box(tw * at + 62, TAB_H - 9, tw - 124, 9, 4, C.accent);
    const list = GROUPS[tab][1], dx = (tab >= tabFrom ? 1 : -1) * (1 - k) * 90;
    rule(W / 2 - 1.5, TAB_H + 34, 3, (list.length > 2 ? 2 : 1) * CELL_H - 68); rule(M, TAB_H + CELL_H - 1.5, W - 2 * M, 3);
    alpha(k, () => {
      cells(list, dx);
      if (tab === 2) preview(W / 2 + dx, TAB_H + CELL_H, W / 2, CELL_H);
      if (tab === 1) trip(W / 2 + dx, TAB_H + CELL_H, W / 2);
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
    if (st === 'brush') { // one ink stroke that grows
      const shape = (k) => { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w * 0.5 * k, y - h * 0.35 * k, x + w * k, y - h * (0.18 + 0.82 * k * k)); g.lineTo(x + w * k - h * 0.10, y); g.closePath(); };
      shape(1); g.fillStyle = C.line; g.fill(); if (rpm > 0.02) { shape(Math.min(1, rpm)); g.fillStyle = hot ? WHITE : C.accent; g.fill(); } return;
    }
    for (let i = 0; i < N; i++) {
      const k = i / (N - 1), cw = w / N, X = x + i * cw, on = k <= rpm + 0.001, hh = h * (0.45 + 0.55 * k * Math.sqrt(k)); g.fillStyle = on ? (hot || k > 0.86 ? DANGER : st === 'petals' || st === 'glow' ? C.accent : C.ink) : C.line;
      if (st === 'petals') { g.beginPath(); g.ellipse(X + cw / 2, y - h * 0.42, cw * 0.30, h * (0.22 + 0.24 * k), 0.35, 0, 7); g.fill(); }
      else if (st === 'glow') { g.beginPath(); g.roundRect(X + cw * 0.2, y - hh, cw * 0.6, hh, cw * 0.3); if (on) alpha(0.55 + 0.45 * k, () => g.fill()); else g.fill(); }
      else if (st === 'ticks') { const t = i % 5 ? 0.55 : 1; g.fillRect(X + cw * 0.34, y - h * t, cw * (i % 5 ? 0.26 : 0.38), h * t); }
      else { g.beginPath(); g.moveTo(X + cw * 0.18, y - hh); g.lineTo(X + cw * 0.95, y - hh); g.lineTo(X + cw * 0.77, y); g.lineTo(X, y); g.fill(); }
    }
  }

  // one message band at a time: graphics > police > hint > arrival
  function band(r, y, h) {
    const s = h * 0.70, yy = y + h * 0.75;
    const b = (fill, a, c) => { box(24, y, W - 48, h, 20, fill); if (c) { text(a, 56, yy, s, WHITE, { w: 800 }); text(c, W - 56, yy, s, WHITE, { w: 700, align: 'right' }); } else text(a, W / 2, yy, s, fill === C.accent ? C.on : WHITE, { w: 700, align: 'center', max: 930 }); return true; };
    if (qualityT > 0) return b(C.accent, `${t_('Gráficos')}: ${valueOf('quality')}`);
    if (ctx.police.active) { const d = Math.max(0, ctx.police.distance); return b((clock * 4 % 1) < 0.5 ? PBLUE : DANGER, t_('Polícia'), d < 900 ? `${nf(d)} m` : ' '); }
    if (lostT > 0) return b(C.accent, t_('Polícia despistada'));
    if (st0().slowOn && slowT < 6) return b(C.accent, t_('Toque no painel: opções'));
    if (hintT > 0) return b(C.accent, t_('Toque 2x = câmera lenta'));
    if (stageT < 7) return b(C.accent, t_(r.stage.name));
    return false;
  }
  function rideScreen(r) {
    const st = ctx.state, gear = st.phase === 'starting' ? 'N' : String(st.gear), sp = String(Math.round(shownSpeed)), sc = near > 0.02 ? C.accent : C.ink, flash = st.rpm > 0.93 && (clock * 12 % 1) < 0.5;
    if (strip()) { // the needles tell the speed; this repeats it in figures
      digits(sp, 540, 224, 250, sc); text('km/h', 566, 224, 84, C.dim, { w: 600 });
      box(W - M - 178, 36, 178, 196, 26, flash ? DANGER : C.ink); text(gear, W - M - 89, 194, 172, flash ? WHITE : C.bg, { w: 800, align: 'center' });
      if (band(r, 268, 132)) return;
      rule(M, 262, W - 2 * M, 3); const k = km(st.odometer); text(k, M, 380, 116, C.ink, { w: 700 }); text('km', M + 16 + width(k, 116, 700), 380, 66, C.dim, { w: 500 });
      if (cycle(2, 4)) lives(W - M, 300, 84); else text(hhmm(), W - M, 380, 108, C.ink, { w: 600, align: 'right' }); return;
    }
    const rpm = sweepT < 1.0 ? Math.max(st.rpm, Math.sin(clamp(sweepT) * Math.PI)) : st.rpm;
    revs(M, 112, W - 2 * M, 84, rpm, 30, flash);
    digits(sp, 680, 386, 350, sc); text('km/h', 868, 188, 76, C.dim, { w: 600, align: 'center' });
    { const b = clamp((ctx.boost || 0) / 2.4); box(714, 206, 20, 184, 10, C.line); if (b > 0.03) box(714, 390 - 184 * b, 20, 184 * b, 10, C.accent); } // supercharger boost
    box(764, 206, 208, 184, 28, flash ? DANGER : C.ink); text(gear, 868, 358, 176, flash ? WHITE : C.bg, { w: 800, align: 'center' });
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
    if (st.phase === 'crash' && st.phaseT > 1.1) for (let i = 0; i < 7; i++) { const y = Math.random() * h, n = 8 + Math.random() * 60; g.drawImage(canvas, 0, y * px, W * px, n * px, (Math.random() - 0.5) * 180, y, W, n); } // torn picture
    texture.needsUpdate = true;
  }

  return {
    texture, canvas, draw, setTheme,
    set dialFace(c) { dialFace = c; }, set slide(s) { slide = s; },
    setRate(hz) { step = 1 / hz; },
    qualityChanged(dir = 1) { tapDir = dir; if (ctx.state.phase === 'riding' && !ctx.state.menuOpen) qualityT = 1.8; tapped('quality'); },
    ready: () => boot >= 2.6,
    // Menu open. u, v: 0..1 of the full canvas from the top-left. Returns an option key, 'close', or 'menu' = handled here (tabs).
    hit(u, v) {
      const x = u * W, y = v * H;
      if (x < -20 || x > W + 20 || y < -20 || y > H + 20) return null;
      if (y < TAB_H) { const i = Math.floor(Math.max(0, x) / TAB_W); if (i > 2) return 'close'; if (i !== tab) { tabFrom = tab; tab = i; tabT = 0; acc = 1; } return 'menu'; }
      return GROUPS[tab][1][(x < W / 2 ? 0 : 1) + (y < TAB_H + CELL_H ? 0 : 2)] ?? 'menu';
    },
    update(dt) {
      const st = ctx.state;
      clock += dt; msgT += st.phase === 'idle' ? dt : 0; stageT += dt; sweepT += dt; tabT += dt; tapT += dt; slowT += dt;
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
