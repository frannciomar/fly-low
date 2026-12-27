// Rider state machine, controls, arcade physics, lives and save.
import { MAX_LIVES } from '../config.js';
import { road, route } from './road.js';

const SAVE_KEY = 'flylow.save.v1';
const VMAX = 86; // m/s, about 310 km/h
const SLOWMO_FROM = 44; // m/s
const SLOWMO_MAX = 3.5; // real seconds

export function createEvents() {
  const map = {};
  return {
    on(n, f) { (map[n] ||= []).push(f); },
    emit(n, d) { (map[n] || []).forEach((f) => f(d)); },
  };
}

function load() {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || null; } catch { return null; }
}

export function createGame(canvas, events) {
  const saved = load();
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const q = new URLSearchParams(location.search);
  const state = {
    phase: 'intro', // intro | idle | starting | riding | crash
    phaseT: 0,
    s: saved?.s ?? 0, x: 3, speed: 0, lean: 0, steer: 0,
    throttle: false, timeScale: 1, slowmo: 0, rpm: 0, gear: 1,
    lives: saved?.lives ?? MAX_LIVES,
    odometer: saved?.odometer ?? 0, // metres in this journey
    best: saved?.best ?? 0,
    clock: 0, day: 1, fade: 1, invulnerable: 0, offroad: false, gameOver: false,
  };
  if (local && q.has('km')) state.s = +q.get('km') * 1000; // dev only
  const auto = local && q.has('auto');
  if (auto) { state.phase = 'riding'; state.fade = 0; state.speed = 30; } // dev only: skip the intro

  let anchorX = 0, pointer = false, keyL = false, keyR = false, keyT = false, slowUsed = 0, saveT = 0;

  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ s: state.s, lives: state.lives, odometer: state.odometer, best: state.best }));
    } catch { /* private mode */ }
  }

  function setPhase(p) { state.phase = p; state.phaseT = 0; }

  function press() {
    events.emit('userGesture');
    if (state.phase === 'idle') { setPhase('starting'); events.emit('engineStart'); }
  }

  canvas.addEventListener('pointerdown', (e) => {
    pointer = true; anchorX = e.clientX; state.steer = 0;
    canvas.setPointerCapture?.(e.pointerId); press();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointer) return;
    const range = Math.min(innerWidth * 0.2, 160);
    let d = (e.clientX - anchorX) / range;
    if (d > 1) { anchorX = e.clientX - range; d = 1; }
    if (d < -1) { anchorX = e.clientX + range; d = -1; }
    state.steer = d;
  });
  const up = () => { pointer = false; state.steer = 0; };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  addEventListener('contextmenu', (e) => e.preventDefault());

  const key = (e, v) => {
    if (['ArrowLeft', 'KeyA'].includes(e.code)) keyL = v;
    else if (['ArrowRight', 'KeyD'].includes(e.code)) keyR = v;
    else if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) { keyT = v; if (v && !e.repeat) press(); }
    else return;
    e.preventDefault();
  };
  addEventListener('keydown', (e) => key(e, true));
  addEventListener('keyup', (e) => key(e, false));
  addEventListener('blur', () => { pointer = keyL = keyR = keyT = false; });
  addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => document.hidden && save());

  function crash(cause = 'road') {
    if (state.phase !== 'riding' || state.invulnerable > 0) return;
    state.lives -= 1;
    state.gameOver = state.lives <= 0;
    state.best = Math.max(state.best, state.odometer);
    setPhase('crash');
    events.emit('crash', { cause, gameOver: state.gameOver, speed: state.speed });
  }

  function respawn() {
    if (state.gameOver) { // no checkpoint in the demo: the journey restarts
      state.s = 0; state.odometer = 0; state.lives = MAX_LIVES; state.gameOver = false;
    }
    state.x = road.halfWidth(state.s) / 2;
    state.speed = 0; state.lean = 0; state.invulnerable = 3;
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
      state.steer = Math.max(-1, Math.min(1, (road.halfWidth(state.s) / 2 - state.x) * 0.4 + road.curvature(state.s) * 60));
      state.invulnerable = 1;
    }
    const keys = (keyR ? 1 : 0) - (keyL ? 1 : 0);
    const steer = keys || state.steer;
    const throttle = (pointer || keyT) && (state.phase === 'riding' || state.phase === 'starting');
    state.throttle = throttle;

    if (state.phase === 'intro' && state.phaseT > 3.6) setPhase('idle');
    if (state.phase === 'starting' && state.phaseT > 1.1) setPhase('riding');
    if (state.phase === 'crash' && state.phaseT > 2.4) respawn();

    // cinematic slow motion: finger lifted at high speed
    if (state.phase === 'riding' && !throttle && state.speed > SLOWMO_FROM && slowUsed < SLOWMO_MAX) {
      slowUsed += dt;
      state.slowmo = Math.min(1, state.slowmo + dt * 3);
    } else {
      state.slowmo = Math.max(0, state.slowmo - dt * 2.5);
      if (throttle) slowUsed = 0;
    }
    state.timeScale = 1 - 0.72 * state.slowmo;
    const sdt = dt * state.timeScale;

    if (state.phase === 'riding') {
      const v = state.speed;
      if (throttle) state.speed += 13 * (1 - Math.pow(v / VMAX, 2)) * sdt;
      else state.speed = Math.max(0, v - (2.5 + v * 0.06) * sdt);
      const curv = road.curvature(state.s);
      const grip = Math.min(1, state.speed / 12);
      const drift = -curv * state.speed * state.speed * 0.11;
      state.x += (steer * (5 + state.speed * 0.085) * grip + drift) * sdt;

      const half = road.halfWidth(state.s);
      const over = Math.abs(state.x) - half;
      state.offroad = over > 0;
      if (over > 0) {
        state.speed -= state.speed * 0.35 * sdt;
        if (over > 1.6) {
          if (state.speed > 18 && state.invulnerable <= 0) crash('offroad');
          else state.x = Math.sign(state.x) * (half + 1.6);
        }
      }
      const d = state.speed * sdt;
      state.s += d; state.odometer += d;
      const target = Math.max(-0.75, Math.min(0.75, steer * 0.42 * grip + Math.atan(curv * state.speed * state.speed / 9.8) * 0.55));
      state.lean += (target - state.lean) * Math.min(1, sdt * 6);
    } else {
      state.lean += (0 - state.lean) * Math.min(1, dt * 4);
    }

    // gearbox / rpm (0..1) for audio and dashboard
    const tops = [0, 22, 36, 49, 61, 73, VMAX + 1];
    let g = 1;
    while (g < 6 && state.speed > tops[g]) g++;
    state.gear = g;
    let rpm = 0;
    if (state.phase === 'starting') rpm = 0.2 + 0.35 * Math.sin(Math.min(1, state.phaseT) * Math.PI);
    else if (state.phase === 'riding') rpm = 0.18 + 0.8 * Math.max(0, (state.speed - tops[g - 1] * 0.62) / (tops[g] - tops[g - 1] * 0.62));
    state.rpm += (Math.min(1, rpm) - state.rpm) * Math.min(1, dt * 12);

    state.invulnerable = Math.max(0, state.invulnerable - sdt);
    state.clock = route.clock(state.s);
    state.day = state.clock >= 24 ? 2 : 1;

    // screen fade: 1 = black
    const fadeTo = state.phase === 'crash' ? 1 : state.phase === 'intro' ? (state.phaseT < 3.0 ? 1 : 0) : 0;
    const rate = state.phase === 'crash' ? 9 : 0.9;
    state.fade += Math.sign(fadeTo - state.fade) * Math.min(Math.abs(fadeTo - state.fade), dt * rate);

    saveT += dt;
    if (saveT > 3 && state.phase === 'riding') { saveT = 0; save(); }
    return sdt;
  }

  return { state, update, crash, save };
}
