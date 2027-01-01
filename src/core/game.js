// Rider state machine, controls, arcade physics, lives and save.
import { MAX_LIVES } from '../config.js';
import { road, route, OPEN } from './road.js';
import { createGarage, BIKES, BIKE_IDS, SKINS } from './garage.js';

const SAVE_KEY = 'flylow.save.v1';
const QUALITY_KEY = 'flylow.quality.v1';
export const QUALITIES = ['auto', 'baixa', 'media', 'alta'];
const VMAX = 117; // m/s, about 420 km/h
const POWER_ON = 111.1, POWER_OFF = 105; // the arcade power wakes at 400 km/h and holds down to 378
// crash cinematic, in real seconds: impact -> pieces break -> debris reaches the visor -> black
export const CRASH = { black: 5.2, end: 7, timeScale: 0.06 };
const OPTIONS_KEY = 'flylow.options.v1';
// Gameplay options, changed on the panel while in slow motion. First value = follow the journey.
export const OPTIONS = {
  modo: ['arcade', 'normal'],
  idioma: ['pt', 'en', 'es'],
  clima: ['auto', 'limpo', 'nublado', 'chuva', 'tempestade', 'neblina', 'neve'],
  estacao: ['auto', 'primavera', 'verao', 'outono', 'inverno'],
  hora: ['auto', 'amanhecer', 'dia', 'entardecer', 'noite'],
  temperatura: ['auto', -10, 0, 15, 25, 40],
  transito: ['auto', 'nenhum', 'leve', 'pesado'], // auto = the traffic of each place
  policia: ['auto', 'desligada', 'perseguicao'],
  painel: ['digital', 'classico'],
  tema: BIKE_IDS, // which bike
  pintura: SKINS, // its paint, rider suit and angel colours
};
const SCENE_KEY = 'flylow.scene.v1';
const HOURS = { amanhecer: 6.1, dia: 12.5, entardecer: 17.9, noite: 23 };
const GRIP = 28; // m/s² of cornering the tyres can give (arcade tyres, no riding aids)

export function createEvents() {
  const map = {};
  return {
    on(n, f) { (map[n] ||= []).push(f); },
    emit(n, d) { (map[n] || []).forEach((f) => f(d)); },
  };
}

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY)) || null;
    // saves from before the opening straight go back to the start once, keeping the record
    return d && d.v !== 2 ? { best: d.best } : d;
  } catch { return null; }
}

export function createGame(canvas, events) {
  const saved = load();
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const q = new URLSearchParams(location.search);
  const state = {
    phase: 'intro', // intro | idle | starting | riding | crash
    phaseT: 0,
    s: saved?.s ?? 0, x: 3, speed: 0, lean: 0, steer: 0, heading: 0, turn: 0,
    throttle: false, timeScale: 1, slowmo: 0, rpm: 0, gear: 1,
    lives: saved?.lives ?? MAX_LIVES,
    power: { ready: false, active: false, kind: 'corte', bike: 'japao', charge: 1, charges: 6 }, // charge 0..1 of `charges` attacks; power/power.js spends and refills it
    odometer: saved?.odometer ?? 0, // metres in this journey
    best: saved?.best ?? 0,
    clock: 0, day: 1, fade: 1, invulnerable: 0, offroad: false, gameOver: false,
  };
  try { state.quality = localStorage.getItem(QUALITY_KEY); } catch { /* private mode */ }
  if (!QUALITIES.includes(state.quality)) state.quality = 'auto';
  // Set by the dashboard module: (clientX, clientY) => 'quality' | null
  state.dashHit = null; // may also return any key of OPTIONS, or 'quality'
  state.slowOn = false;
  state.menuOpen = false; // true = the view zooms into the panel
  let savedOptions = null;
  try { savedOptions = JSON.parse(localStorage.getItem(OPTIONS_KEY)); } catch { /* none */ }
  state.options = Object.fromEntries(Object.entries(OPTIONS).map(([k, v]) => [k, v.includes(savedOptions?.[k]) ? savedOptions[k] : v[0]]));
  let clockShift = 0;
  const garage = createGarage(state, events, local && q.has('unlock'));
  const open = (key, v) => (key === 'tema' ? garage.bikeOpen(v) : key === 'pintura' ? garage.skinOpen(state.options.tema, v) : true);
  for (const k of ['tema', 'pintura']) if (!open(k, state.options[k])) state.options[k] = OPTIONS[k][0];
  // ARCADE always rides the traffic of each place: emptying the road would make the goals too easy.
  const trafficLocked = () => state.options.modo === 'arcade';
  if (trafficLocked()) state.options.transito = 'auto';

  // Every departure from the start line has its own weather, season and time of day.
  // Weather and temperature last for the opening straight; season and the hour shift last the whole journey.
  const picked = new Set(); // options chosen by the draw, never saved as the player's choice
  let scene = null;
  try { scene = JSON.parse(localStorage.getItem(SCENE_KEY)); } catch { /* none */ }
  state.hourOffset = 0;
  const one = (list) => list[Math.floor(Math.random() * list.length)];

  function persist() {
    const o = { ...state.options };
    for (const k of picked) o[k] = 'auto';
    try { localStorage.setItem(OPTIONS_KEY, JSON.stringify(o)); } catch { /* private mode */ }
  }

  function setPicked(key, value) {
    if (!picked.has(key) && state.options[key] !== 'auto') return; // the player's own choice wins
    picked.add(key); state.options[key] = value;
    events.emit('option', { key, value });
  }

  function newScene() {
    const estacao = one(['primavera', 'verao', 'outono', 'inverno'].filter((v) => v !== scene?.estacao));
    const climas = ['auto', 'limpo', 'nublado', 'chuva', 'tempestade', 'neblina', 'neve'].filter((v) => v !== scene?.clima && (v !== 'neve' || estacao === 'inverno'));
    const clima = one(climas);
    const hourOffset = one([0, 6, 12, 18].filter((v) => v !== scene?.hourOffset));
    const temperatura = clima === 'neve' ? one([-10, 0]) : estacao === 'inverno' ? one([0, 15]) : estacao === 'verao' ? one([25, 40]) : one([15, 25]);
    scene = { estacao, clima, hourOffset, temperatura };
    try { localStorage.setItem(SCENE_KEY, JSON.stringify(scene)); } catch { /* private mode */ }
    applyScene(true);
  }

  function applyScene(opening) {
    if (!scene) return;
    state.hourOffset = scene.hourOffset || 0;
    setPicked('estacao', scene.estacao);
    if (opening) { setPicked('clima', scene.clima); setPicked('temperatura', scene.temperatura); }
  }

  function endOpening() { // past the opening straight the weather follows the journey again
    for (const k of ['clima', 'temperatura']) {
      if (!picked.delete(k)) continue;
      state.options[k] = 'auto';
      events.emit('option', { key: k, value: 'auto' });
    }
  }

  function cycleOption(key, dir = 1) {
    if (key === 'quality') return cycleQuality(dir);
    if (/^(music|vol):/.test(key)) { events.emit('music', key); return; } // the player and the volumes (audio/music.js)
    const list = OPTIONS[key];
    if (!list || (key === 'transito' && trafficLocked())) return;
    let i = list.indexOf(state.options[key]);
    do i = (i + dir + list.length) % list.length; while (!open(key, list[i])); // locked bikes and paints are skipped
    state.options[key] = list[i];
    picked.delete(key);
    if (trafficLocked() && state.options.transito !== 'auto') { state.options.transito = 'auto'; events.emit('option', { key: 'transito', value: 'auto' }); }
    if (key === 'tema' && !open('pintura', state.options.pintura)) { state.options.pintura = 'seria'; events.emit('option', { key: 'pintura', value: 'seria' }); }
    persist();
    events.emit('option', { key, value: state.options[key], dir });
  }

  function toggleSlow() {
    if (state.phase !== 'riding') return;
    state.slowOn = !state.slowOn;
    events.emit('slowmo', state.slowOn);
  }

  function cycleQuality(dir = 1) {
    state.quality = QUALITIES[(QUALITIES.indexOf(state.quality) + dir + QUALITIES.length) % QUALITIES.length];
    try { localStorage.setItem(QUALITY_KEY, state.quality); } catch { /* private mode */ }
    state.qualityDir = dir;
    events.emit('quality', state.quality);
  }

  if (local && q.has('km')) state.s = +q.get('km') * 1000; // dev only
  if (state.s < 200) newScene(); else applyScene(state.s < OPEN.len);
  const auto = local && q.has('auto');
  if (auto) { state.phase = 'riding'; state.fade = 0; state.speed = 30; } // dev only: skip the intro

  let anchorX = 0, pointer = false, keyL = false, keyR = false, keyT = false, saveT = 0;
  let downAt = 0, downX = 0, downY = 0, lastTap = -1e9;
  let choice = null; // finger resting on a menu option: it changes when the finger lifts
  let slide = null; // finger dragging a volume bar
  // bike stopped: the right grip (or R) only revs the engine, the bike stays put
  let revFinger = null, keyRev = false;
  const stopped = () => state.speed < 0.5;

  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 2, s: state.s, lives: state.lives, odometer: state.odometer, best: state.best }));
    } catch { /* private mode */ }
    garage.save();
  }

  function setPhase(p) { state.phase = p; state.phaseT = 0; }

  function press() {
    events.emit('userGesture');
    if (state.phase === 'idle') { state.menuOpen = false; setPhase('starting'); events.emit('engineStart'); }
  }

  canvas.addEventListener('pointerdown', (e) => {
    // the panel menu works only with the bike stopped, so it never fights the throttle
    const hit = state.phase === 'idle' || state.slowOn || (state.phase === 'riding' && stopped()) ? state.dashHit?.(e.clientX, e.clientY) : null;
    if (hit) {
      events.emit('userGesture'); lastTap = -1e9;
      if (hit === 'panel') state.menuOpen = true;
      else if (hit === 'close') state.menuOpen = false;
      else if (state.menuOpen && /^vol:\w+:=/.test(hit)) { // on a volume bar: set at once and follow the finger
        slide = { id: e.pointerId, name: hit.split(':')[1] }; cycleOption(hit); canvas.setPointerCapture?.(e.pointerId);
      } else if (state.menuOpen && hit !== 'menu') { choice = { key: hit, id: e.pointerId, x: e.clientX }; canvas.setPointerCapture?.(e.pointerId); }
      return;
    }
    // with the panel open, a tap elsewhere only closes it (a double tap still leaves slow motion)
    if (state.menuOpen) { state.menuOpen = false; lastTap = e.timeStamp; return; }
    if (stopped() && state.phase !== 'intro' && state.phase !== 'crash' && state.gripHit?.(e.clientX, e.clientY)) {
      revFinger = e.pointerId; lastTap = -1e9; canvas.setPointerCapture?.(e.pointerId); press(); return;
    }
    // quick double tap toggles slow motion
    if (e.timeStamp - lastTap < 300) { toggleSlow(); lastTap = -1e9; downAt = -1e9; }
    else downAt = e.timeStamp;
    downX = e.clientX; downY = e.clientY;
    pointer = true; anchorX = e.clientX; state.steer = 0;
    canvas.setPointerCapture?.(e.pointerId); press();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (slide && e.pointerId === slide.id) {
      const level = state.dashLevel?.(e.clientX, e.clientY);
      if (level != null) cycleOption(`vol:${slide.name}:=${level}`);
      return;
    }
    if (!pointer) return;
    const range = Math.min(innerWidth * 0.2, 160);
    let d = (e.clientX - anchorX) / range;
    if (d > 1) { anchorX = e.clientX - range; d = 1; }
    if (d < -1) { anchorX = e.clientX + range; d = -1; }
    state.steer = d;
  });
  const up = (e) => {
    if (e.pointerId === revFinger) { revFinger = null; return; }
    if (slide && e.pointerId === slide.id) { slide = null; return; }
    if (choice && e.pointerId === choice.id) {
      // tap or slide to the left: next; slide to the right: back one
      if (e.type === 'pointerup') cycleOption(choice.key, e.clientX - choice.x > 30 ? -1 : 1);
      choice = null; return;
    }
    if (pointer && e.type === 'pointerup' && e.timeStamp - downAt < 220 && Math.hypot(e.clientX - downX, e.clientY - downY) < 14) lastTap = e.timeStamp;
    pointer = false; state.steer = 0;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  addEventListener('contextmenu', (e) => e.preventDefault());

  const key = (e, v) => {
    if (e.code === 'KeyQ') { if (v && !e.repeat) cycleQuality(); return; }
    if (e.code === 'KeyS' || e.code === 'ArrowDown') { if (v && !e.repeat) toggleSlow(); e.preventDefault(); return; }
    if (e.code === 'KeyR') { keyRev = v && stopped(); if (keyRev && !e.repeat) press(); }
    else if (['ArrowLeft', 'KeyA'].includes(e.code)) keyL = v;
    else if (['ArrowRight', 'KeyD'].includes(e.code)) keyR = v;
    else if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) { keyT = v; if (v && !e.repeat) press(); }
    else return;
    e.preventDefault();
  };
  addEventListener('keydown', (e) => key(e, true));
  addEventListener('keyup', (e) => key(e, false));
  addEventListener('blur', () => { pointer = keyL = keyR = keyT = keyRev = false; revFinger = null; });
  addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => document.hidden && save());

  function crash(cause = 'road') {
    if (state.phase !== 'riding' || state.invulnerable > 0) return;
    state.lives -= cause === 'side' || cause === 'offroad' ? 0.5 : 1; // a side hit costs half a life
    state.gameOver = state.lives <= 0;
    state.best = Math.max(state.best, state.odometer);
    setPhase('crash');
    state.slowOn = false; state.slowmo = 0; state.impactSpeed = state.speed; state.crashCause = cause; state.timeScale = CRASH.timeScale;
    events.emit('crash', { cause, gameOver: state.gameOver, speed: state.speed });
  }

  function respawn() {
    if (state.gameOver) { // no checkpoint in the demo: the journey restarts
      state.s = 0; state.odometer = 0; state.lives = MAX_LIVES; state.gameOver = false;
      newScene();
    }
    state.x = road.halfWidth(state.s) / 4;
    state.speed = 0; state.lean = 0; state.heading = 0; state.turn = 0; state.invulnerable = 3;
    state.fade = 1; // back from black
    setPhase('idle');
    save();
    events.emit('respawn');
  }

  // dt = real seconds. Returns simulation dt (scaled by slow motion).
  function update(dt) {
    state.phaseT += dt;
    if (auto) {
      if (state.phase === 'idle') press();
      pointer = true;
      // dev autopilot: asks for the cornering the road needs plus a correction towards the lane
      const vx = state.speed * Math.sin(state.heading);
      const need = road.curvature(state.s + state.speed * 0.2) * state.speed * state.speed + (road.halfWidth(state.s) / 4 - state.x) * 3 - vx * 3.5;
      const u = Math.max(-1, Math.min(1, need / GRIP));
      state.steer = Math.sign(u) * Math.pow(Math.abs(u), 1 / 1.4);
      if (state.speed > 45) pointer = false;
      state.invulnerable = 1;
    }
    const keys = (keyR ? 1 : 0) - (keyL ? 1 : 0);
    const steer = keys || state.steer;
    const throttle = (pointer || keyT) && (state.phase === 'riding' || state.phase === 'starting');
    state.revving = !throttle && (revFinger !== null || keyRev) && stopped() && state.phase === 'riding';
    state.throttle = throttle || state.revving; // sound and twist grip; only `throttle` moves the bike

    if (state.phase === 'intro' && state.phaseT > 4.6) setPhase('idle');
    if (state.phase === 'starting' && state.phaseT > 1.1) setPhase('riding');
    if (state.phase === 'crash' && state.phaseT > CRASH.end) respawn();

    // cinematic slow motion: toggled by a double tap, the throttle keeps working as usual
    if (state.phase !== 'riding') state.slowOn = false;
    if (!state.slowOn && state.phase !== 'idle' && !(state.phase === 'riding' && stopped())) state.menuOpen = false;
    state.slowmo = Math.max(0, Math.min(1, state.slowmo + (state.slowOn ? dt * 3 : -dt * 2.5)));
    state.timeScale = state.phase === 'crash' ? CRASH.timeScale : 1 - 0.88 * state.slowmo;
    const sdt = dt * state.timeScale;

    if (state.phase === 'riding') {
      const v = state.speed;
      if (throttle) state.speed += 17 * (1 - Math.pow(v / VMAX, 2)) * sdt;
      else state.speed = Math.max(0, v - (2.5 + v * 0.06) * sdt);
      const curv = road.curvature(state.s);
      const grip = Math.min(1, state.speed / 12);
      // No assistance: the input only leans the bike, leaning turns it, and the heading stays until corrected.
      // Curves must be steered; too fast for the tyres and the bike runs wide.
      const want = Math.sign(steer) * Math.pow(Math.abs(steer), 1.4) * Math.min(GRIP, state.speed * 0.9);
      state.turn += (want - state.turn) * Math.min(1, sdt * 7);
      state.heading += (state.turn / Math.max(state.speed, 6) - curv * state.speed) * grip * sdt;
      state.heading = Math.max(-0.5, Math.min(0.5, state.heading));
      state.x += state.speed * Math.sin(state.heading) * sdt;

      const half = road.halfWidth(state.s);
      const over = Math.abs(state.x) - half;
      state.offroad = over > 0;
      if (over > 0) {
        state.speed -= state.speed * 0.35 * sdt;
        if (over > 1.6) {
          if (state.speed > 18 && state.invulnerable <= 0) crash('offroad');
          else { state.x = Math.sign(state.x) * (half + 1.6); state.heading = 0; } // slow bump into the rail
        }
      }
      const d = state.speed * sdt;
      state.s += d; state.odometer += d;
      if (!auto) garage.ride(d, sdt, state.speed >= POWER_ON);
      const target = Math.max(-0.75, Math.min(0.75, Math.atan(state.turn / 9.8) * 0.65 * grip));
      state.lean += (target - state.lean) * Math.min(1, sdt * 6);
    } else if (state.phase === 'crash') {
      // the wreck keeps sliding forward in extreme slow motion
      state.speed = Math.max(0, state.speed - 14 * sdt);
      // head-on or rear-end: the bike stops against the frozen vehicle instead of sliding through it
      const side = state.crashCause === 'side' || state.crashCause === 'offroad';
      state.s += state.speed * sdt * (side ? 1 : Math.exp(-state.phaseT * 8));
    } else {
      state.lean += (0 - state.lean) * Math.min(1, dt * 4);
    }

    // arcade power: only with the guardian angel earned, flat out
    const id = state.options.tema, p = state.power;
    p.kind = BIKES[id].power; p.bike = id;
    p.ready = state.options.modo === 'arcade' && garage.mascotOpen(id);
    const on = p.ready && state.phase === 'riding' && state.speed >= (p.active ? POWER_OFF : POWER_ON);
    if (on !== p.active) { p.active = on; events.emit(on ? 'powerOn' : 'powerOff', p); }

    // gearbox / rpm (0..1) for audio and dashboard
    const tops = [0, 29, 48, 66, 83, 100, VMAX + 1];
    let g = 1;
    while (g < 6 && state.speed > tops[g]) g++;
    state.gear = g;
    let rpm = 0;
    if (state.phase === 'starting') rpm = 0.2 + 0.35 * Math.sin(Math.min(1, state.phaseT) * Math.PI);
    else if (state.phase === 'riding') rpm = 0.18 + 0.8 * Math.max(0, (state.speed - tops[g - 1] * 0.62) / (tops[g] - tops[g - 1] * 0.62));
    if (state.revving) rpm = 1;
    state.rpm += (Math.min(1, rpm) - state.rpm) * Math.min(1, dt * (stopped() ? (state.revving ? 6 : 3.5) : 12)); // in neutral the revs climb and drop by themselves

    state.invulnerable = Math.max(0, state.invulnerable - sdt);
    // a chosen time of day is reached by sweeping the sky, not by jumping
    const base = route.clock(state.s), want = HOURS[state.options.hora];
    let shift = want === undefined ? 0 : (((want - base - state.hourOffset) % 24) + 36) % 24 - 12;
    let gap = (((shift - clockShift) % 24) + 36) % 24 - 12;
    clockShift += Math.sign(gap) * Math.min(Math.abs(gap), dt * 6);
    if (picked.size && state.s > OPEN.len && state.s < route.total - OPEN.blend) endOpening();
    state.clock = base + state.hourOffset + clockShift;
    state.day = state.clock >= 24 ? 2 : 1;

    // screen fade: 1 = black
    const fadeTo = state.phase === 'crash' ? 0 : state.phase === 'intro' ? (state.phaseT < 0.35 ? 1 : 0) : 0;
    const rate = state.phase === 'crash' ? 14 : 0.9;
    state.fade += Math.sign(fadeTo - state.fade) * Math.min(Math.abs(fadeTo - state.fade), dt * rate);

    saveT += dt;
    if (saveT > 3 && state.phase === 'riding') { saveT = 0; save(); }
    return sdt;
  }

  return { state, update, crash, save };
}
