// FLY LOW: all sound, synthesised in code. No music, no samples.
//   engine ┐
//   world loops ┼─> world ─> slow-motion low-pass ┐
//   echo send ──┘                    crash, heart ─┴─> compressor ─> limiter ─> soft clip ─> out
import { LOOPS } from './loops.js';
import { createWorkletEngine, createLoopEngine } from './engine-node.js';

const VMAX = 86, CRANK = 0.5; // seconds of starter motor before the engine catches

// How much of each ambience belongs to a biome. echo = level of the slap-back, delay in seconds.
const NONE = { birds: 0.2, sea: 0, gulls: 0, city: 0, insects: 0.3, howl: 0.2, hush: 0, echo: 0.1, delay: 0.15 };
const BIOMES = {
  serra: { birds: 1, insects: 0.7, howl: 0.15, echo: 0.3, delay: 0.21 },
  coast_rio: { birds: 0.35, sea: 0.9, gulls: 0.6, city: 0.3, howl: 0 },
  desert_atacama: { birds: 0, insects: 0, howl: 0.9, echo: 0 },
  coast_california: { birds: 0.2, sea: 1, gulls: 0.8, insects: 0.4, howl: 0.1 },
  metro_ny: { birds: 0, city: 1, insects: 0, howl: 0, echo: 0.3, delay: 0.075 },
  fjord_norway: { birds: 0.25, sea: 0.4, insects: 0, howl: 0.35, echo: 0.3, delay: 0.26 },
  alps_snow: { birds: 0.05, insects: 0, howl: 0.5, hush: 1, echo: 0.12, delay: 0.3 },
  paris: { birds: 0.3, city: 0.85, insects: 0, howl: 0, echo: 0.22, delay: 0.065 },
  egypt: { birds: 0.05, insects: 0.3, howl: 0.7, echo: 0 },
  himalaya: { birds: 0.15, insects: 0, howl: 0.9, hush: 0.4, echo: 0.3, delay: 0.29 },
  japan: { birds: 0.5, city: 0.4, insects: 0.8, howl: 0.1 },
  brasil: { birds: 0.9, insects: 1, sea: 0.2, howl: 0 },
};
for (const k in BIOMES) BIOMES[k] = { ...NONE, ...BIOMES[k] };
const KEYS = Object.keys(NONE);
const SIRENS = { 'França': 'sirenHiLo', 'Suíça': 'sirenHiLo', 'Noruega': 'sirenHiLo', 'Egito': 'sirenHiLo', 'Japão': 'sirenJapan' };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

export function create(ctx) {
  const { events } = ctx;
  let ac = null, g = null, engine = null, building = false;
  const baked = {}; // name -> { rate, ch }
  const buffers = {}; // name -> AudioBuffer
  const waiting = []; // loops whose data is not ready yet

  // ---- bake sounds in small slices behind the title screen ----
  const pause = () => new Promise((r) => setTimeout(r, 4));
  const order = ['white', 'pink', 'shift', 'rumble', 'crash', 'passCar', 'birds', 'insects', 'heart', 'passTruck', 'horn', 'sea', 'gulls', 'city', 'rain', 'heli', 'sirenWail', 'sirenHiLo', 'sirenJapan'];
  (async () => {
    for (const n of order) { await pause(); baked[n] = LOOPS[n](); if (ac) flush(); }
  })();
  // warm the HTTP cache so that the worklet is ready almost at once after the first touch
  if (typeof fetch === 'function') for (const f of ['./engine-worklet.js', './engine-dsp.js']) fetch(new URL(f, import.meta.url)).catch(() => {});

  function toBuffer(d) {
    const b = ac.createBuffer(d.ch.length, d.ch[0].length, d.rate);
    for (let c = 0; c < d.ch.length; c++) b.getChannelData(c).set(d.ch[c]);
    return b;
  }
  function buffer(name) {
    if (!buffers[name] && baked[name]) { buffers[name] = toBuffer(baked[name]); baked[name] = { done: true }; }
    return buffers[name];
  }
  function startBuffer(b, dest) {
    const s = ac.createBufferSource();
    s.buffer = b; s.loop = true; s.connect(dest); s.start(0, Math.random() * b.duration * 0.9);
    return s;
  }

  // Automation with change detection: no event is queued while a value is steady.
  class Param {
    constructor(p, v, tc) { this.p = p; this.tc = tc; this.last = v; if (p) p.value = v; }
    set(v) {
      if (!this.p || v !== v) return;
      const d = Math.abs(v - this.last);
      if (d === 0 || (v !== 0 && d < 1e-5 + Math.abs(this.last) * 0.006)) return;
      this.last = v; this.p.setTargetAtTime(v, ac.currentTime, this.tc);
    }
  }
  class Loop { // looping source, attached when its data has been baked
    constructor(name, dest) { this.name = name; this.dest = dest; this.src = null; this.rate = new Param(null, 1, 0.05); this.attach() || waiting.push(this); }
    attach() {
      const b = buffer(this.name);
      if (!b) return false;
      if (this.src) { this.src.stop(); this.src.disconnect(); }
      this.src = startBuffer(b, this.dest);
      this.rate = new Param(this.src.playbackRate, 1, 0.05);
      return true;
    }
    swap(name) { if (name !== this.name) { this.name = name; this.attach() || waiting.includes(this) || waiting.push(this); } }
  }
  function flush() {
    if (g) for (let i = waiting.length - 1; i >= 0; i--) if (waiting[i].attach()) waiting.splice(i, 1);
  }

  const gain = (v, dest) => { const n = ac.createGain(); n.gain.value = v; if (dest) n.connect(dest); return n; };
  const filter = (type, f, q, dest) => { const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(dest); return n; };
  const panner = (dest) => {
    if (!ac.createStereoPanner) return { node: gain(1, dest), pan: null };
    const n = ac.createStereoPanner(); n.connect(dest); return { node: n, pan: n.pan };
  };
  const level = (dest, tc = 0.08) => { const n = gain(0, dest); return { node: n, p: new Param(n.gain, 0, tc) }; };

  function buildGraph() {
    const compress = (threshold, ratio, knee, attack, release) => {
      const c = ac.createDynamicsCompressor();
      c.threshold.value = threshold; c.ratio.value = ratio; c.knee.value = knee; c.attack.value = attack; c.release.value = release;
      return c;
    };
    const clip = ac.createWaveShaper(), curve = new Float32Array(1025);
    for (let i = 0; i < 1025; i++) { const x = (i / 512 - 1), a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27)); }
    clip.curve = curve; clip.connect(ac.destination);
    const post = gain(0.5, clip); // undoes the automatic make-up gain of the two compressors
    const limiter = compress(-5, 20, 2, 0.001, 0.09); limiter.connect(post);
    const comp = compress(-15, 3, 12, 0.008, 0.22); comp.connect(limiter);

    const muffle = filter('lowpass', 19000, 0.5, comp);
    const world = gain(0, muffle);
    const engineLp = filter('lowpass', 15000, 0.4, world);
    const engineGain = gain(0.5, engineLp);
    // slap-back from walls, cliffs and buildings
    const echoLp = filter('lowpass', 1700, 0.3, world);
    const delay = ac.createDelay(0.5); delay.delayTime.value = 0.21; delay.connect(echoLp);
    const back = gain(0.28, delay); echoLp.connect(back);
    const send = level(delay, 0.4); engineGain.connect(send.node);

    // wind (one stereo pink source, one white, several bands)
    const lean = panner(world);
    const windLow = level(world), windBody = level(lean.node), windHiss = level(lean.node), howl = level(world, 0.3), tyre = level(world), grit = level(world);
    const fLow = filter('lowpass', 150, 0.6, windLow.node), fBody = filter('bandpass', 420, 0.6, windBody.node), fHiss = filter('highpass', 2300, 0.5, windHiss.node);
    const fHowl = filter('bandpass', 420, 7, howl.node), fTyre = filter('bandpass', 260, 0.8, tyre.node), fGrit = filter('bandpass', 2600, 0.6, grit.node);
    const pinkIn = gain(1), whiteIn = gain(1);
    for (const f of [fLow, fBody, fHowl, fTyre]) pinkIn.connect(f);
    whiteIn.connect(fHiss); whiteIn.connect(fGrit);

    const loop = (name, dest, tc) => { const l = level(dest, tc); return { g: l.p, l: new Loop(name, l.node), node: l.node }; };
    const sirenLp = filter('lowpass', 3000, 0.5, world), heliLp = filter('lowpass', 2600, 0.4, world);
    const siren = loop('sirenWail', sirenLp, 0.25);
    siren.node.connect(send.node);
    const crash = gain(1, comp);
    g = {
      comp, world, crash, engineGain,
      worldP: new Param(world.gain, 0, 0.5),
      muffleP: new Param(muffle.frequency, 19000, 0.09),
      engineP: new Param(engineGain.gain, 0.5, 0.15), engineLpP: new Param(engineLp.frequency, 15000, 0.15),
      sendP: send.p, delayP: new Param(delay.delayTime, 0.21, 0.8), panP: new Param(lean.pan, 0, 0.12),
      pink: new Loop('pink', pinkIn), white: new Loop('white', whiteIn),
      windLow: windLow.p, windBody: windBody.p, windHiss: windHiss.p, howl: howl.p, tyre: tyre.p, grit: grit.p,
      bodyF: new Param(fBody.frequency, 420, 0.12), hissF: new Param(fHiss.frequency, 2300, 0.12), howlF: new Param(fHowl.frequency, 420, 0.4),
      tyreF: new Param(fTyre.frequency, 260, 0.12), gritF: new Param(fGrit.frequency, 2600, 0.1),
      birds: loop('birds', world, 0.6), gulls: loop('gulls', world, 0.6), sea: loop('sea', world, 0.6), city: loop('city', world, 0.6),
      insects: loop('insects', world, 0.6), rain: loop('rain', world, 0.4), rumble: loop('rumble', world, 0.03),
      heart: loop('heart', comp, 0.12), heli: loop('heli', heliLp, 0.3), heliF: new Param(heliLp.frequency, 2600, 0.3),
      siren, sirenF: new Param(sirenLp.frequency, 3000, 0.2),
    };
  }

  async function buildEngine() {
    const useLoops = () => createLoopEngine(ac, (d, dest) => startBuffer(toBuffer(d), dest), pause);
    try {
      engine = await createWorkletEngine(ac);
      engine.node.onprocessorerror = async () => {
        engine = null;
        const e = await useLoops(); e.out.connect(g.engineGain); engine = e;
      };
    } catch (err) {
      console.warn('[audio] engine worklet unavailable, using baked loops:', err && err.message);
      engine = await useLoops();
    }
    engine.out.connect(g.engineGain);
  }

  // Must run synchronously inside a real user gesture.
  function unlock() {
    if (!ac) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC || building) return;
      building = true;
      ac = new AC({ latencyHint: 'interactive' });
      buildGraph();
      buildEngine().catch((e) => console.error('[audio] engine', e));
    }
    if (ac.state !== 'running' && !document.hidden) {
      const s = ac.createBufferSource(); // iOS only opens the output for a source started in the gesture
      s.buffer = ac.createBuffer(1, 1, 22050); s.connect(ac.destination); s.start(0);
      ac.resume()?.catch?.(() => {});
    }
  }
  events.on('userGesture', unlock);
  // A touch only counts as a gesture when the finger lifts, and iOS may interrupt the context at any time.
  for (const e of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, unlock, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => {
    if (!ac) return;
    (document.hidden ? ac.suspend() : ac.resume())?.catch?.(() => {});
  });

  // ---- one-shots (nodes are created per event only) ----
  let voices = 0;
  function shot(name, dest, vol, rate, panFrom = 0, panTo = 0, sweepAt = 0) {
    if (!ac || !g || ac.state !== 'running') return;
    const b = buffer(name);
    if (!b || voices >= 6) return;
    const s = ac.createBufferSource(), v = gain(vol), t = ac.currentTime, p = panner(dest);
    s.buffer = b; s.playbackRate.value = rate; s.connect(v); v.connect(p.node);
    if (p.pan) { p.pan.setValueAtTime(panFrom, t); p.pan.setValueAtTime(panFrom, t + sweepAt * 0.6); p.pan.linearRampToValueAtTime(panTo, t + sweepAt * 1.15); }
    voices++;
    s.onended = () => { voices--; v.disconnect(); p.node.disconnect(); };
    s.start();
  }

  let lastPass = -9, lastHorn = -9, clock = 0, tape = 1;
  function pass(e = {}) {
    if (clock - lastPass < 0.12) return;
    lastPass = clock;
    const side = e.side === 'left' ? -1 : e.side === 'right' ? 1 : Math.sign(+e.side || 0);
    const v = Number.isFinite(e.speed) ? Math.abs(e.speed) : ctx.state.speed;
    const truck = e.truck || /truck|bus|caminh/i.test(e.kind || e.type || '');
    const rate = clamp(0.7 + v / 110, 0.7, 1.5) * tape;
    shot(truck ? 'passTruck' : 'passCar', g?.world, clamp(0.7 + v / 45, 0.7, 2.3), rate, side * 0.35, side * 0.95, (truck ? 0.85 : 0.55) / rate);
    if (clock - lastHorn > 5 && Math.random() < 0.28) { lastHorn = clock; shot('horn', g?.world, 0.8, clamp(rate, 0.4, 1.1), side * 0.2, side * 0.9, 0.4 / rate); }
  }
  events.on('nearMiss', pass);
  events.on('passBy', pass);
  events.on('crash', (e) => {
    if (!g) return;
    dead = true;
    g.worldP.tc = 0.035; g.worldP.set(0); // everything else is gone behind the impact
    const k = clamp((e?.speed ?? 40) / 60, 0.3, 1.2);
    shot('crash', g.crash, 1.6 + 1.8 * k, e?.cause === 'offroad' ? 0.86 : 1);
  });

  // ---- per-frame control ----
  const mix = { ...NONE, birds: 0 };
  const drive = { rpm: 1250, load: 0, ignition: 0, crackle: 0, starter: 0, limiter: 0, tape: 1, level: 0 };
  let dead = false, mixT = 0, slope = 0, gear = 1, wasThrottle = false, cutT = 0, blipT = 0, crackle = 0, launch = 0, settle = 0, prevRpm = 0, gust = 0, gustTo = 0, gustT = 0;
  let sirenD = 999, sirenV = 0, sirenOn = false;

  function refreshMix(s) {
    const r = ctx.route.at(s), a = BIOMES[r.stage.biome] || NONE, b = BIOMES[r.next.biome] || NONE;
    for (let i = 0; i < KEYS.length; i++) mix[KEYS[i]] = lerp(a[KEYS[i]], b[KEYS[i]], r.blend);
    slope = clamp((ctx.road.y(s + 6) - ctx.road.y(s - 6)) / 12, -0.2, 0.2);
    if (!sirenOn) g.siren.l.swap(SIRENS[r.stage.country] || 'sirenWail');
  }

  function update(_, simDt, realDt) {
    clock += realDt;
    if (!g || ac.state !== 'running') return;
    const st = ctx.state, w = ctx.weather, slow = st.slowmo || 0, riding = st.phase === 'riding', starting = st.phase === 'starting';
    const v = riding ? st.speed : 0, k = clamp(v / VMAX, 0, 1), k2 = k * k;
    tape = lerp(1, 0.44, slow);
    mixT -= realDt;
    if (mixT <= 0) { mixT = 0.4; refreshMix(st.s); }

    // -- engine --
    const on = riding || (starting && st.phaseT > CRANK);
    const th = st.throttle && on;
    if (gear !== st.gear) {
      if (riding && st.gear > gear) { if (cutT <= -0.25) { cutT = 0.075; if (st.throttle) crackle = Math.max(crackle, 0.7); shot('shift', g.world, 0.35, tape); } }
      else if (riding && st.gear < gear && !th) { blipT = 0.13; shot('shift', g.world, 0.22, 0.9 * tape); }
      gear = st.gear;
    }
    cutT -= simDt; blipT -= simDt;
    if (wasThrottle && !th && st.rpm > 0.4) crackle = 1;
    if (th && cutT < 0) crackle *= Math.exp(-realDt * 12); else crackle *= Math.exp(-simDt * 1.5);
    if (st.rpm < 0.3) crackle *= 0.9;
    wasThrottle = th;
    // the clutch slips off the line, so the launch screams before the bike catches up with its revs
    launch += ((th && riding && st.gear === 1 ? 0.46 : 0) - launch) * Math.min(1, realDt * (th ? 9 : 5));
    const r = Math.max(st.rpm, launch);
    settle = clamp(settle + (Math.abs(r - prevRpm) < 0.0025 ? realDt / 14 : -realDt / 1.2), 0, 1);
    prevRpm = r;
    drive.rpm = starting && !on ? 260 : on ? 1250 + clamp((r - 0.18) / 0.8, 0, 1) * 12400 * (1 + gust * 0.008) : 260; // headwind keeps the note alive
    drive.load = th ? clamp(0.86 + slope * 1.2 - settle * 0.16, 0.5, 1) : blipT > 0 ? 0.55 : starting && on && st.phaseT < 0.85 ? 0.6 : 0;
    drive.ignition = on && cutT <= 0 ? 1 : 0;
    drive.crackle = crackle < 0.02 ? 0 : crackle;
    drive.starter = starting && !on ? 1 : 0;
    drive.limiter = th && st.gear < 6 && r > 0.955 ? 1 : 0;
    drive.tape = tape;
    drive.level = on || starting ? 1 : 0;
    if (engine) engine.set(drive);
    g.engineP.set(0.95 * (1 - 0.3 * settle) * (1 - 0.18 * k2)); // rests the ear on long flat-out stretches
    g.engineLpP.set(lerp(15000, 8500, k) * (1 - 0.35 * mix.hush));
    g.sendP.set(mix.echo * (1 - 0.6 * k)); g.delayP.set(mix.delay);

    // -- wind, buffeting around the helmet --
    gustT -= simDt;
    if (gustT <= 0) { gustT = 0.12 + Math.random() * 0.5; gustTo = Math.random() * 2 - 1; }
    gust += (gustTo - gust) * Math.min(1, simDt * 6);
    const buffet = 1 + gust * (0.14 + 0.16 * k), duck = 1 - 0.45 * slow, calm = 0.05 + 0.1 * mix.howl;
    g.pink.rate.set(tape); g.white.rate.set(tape);
    g.windLow.set((calm + 1.35 * k2) * buffet * duck);
    g.windBody.set((0.02 + 1.9 * k2) * buffet * duck);
    g.windHiss.set(0.4 * k2 * k * (1 - 0.3 * gust) * duck);
    g.bodyF.set(260 + 820 * k + 90 * gust); g.hissF.set(3400 - 1300 * k);
    g.panP.set(clamp(st.lean * 0.45 + gust * 0.1 * k, -0.5, 0.5));
    // open-country howl when slow, helmet whistle when fast
    g.howl.set(mix.howl * (1.1 + 0.5 * gust) * (1 - 0.75 * k) + 0.5 * k2 * k);
    g.howlF.set(340 + 130 * gust + 900 * k);

    // -- tyres and surface --
    const wet = w.wetness || 0, off = riding && st.offroad ? 1 : 0, roll = Math.min(1, v / 45);
    g.tyre.set(roll * (1.5 - 0.5 * mix.hush) * (1 + off * 0.8)); g.tyreF.set(170 + 420 * k);
    g.grit.set(roll * (0.03 + 0.34 * wet * (1 - 0.5 * mix.hush) + 0.75 * off * (1 + 0.5 * gust)));
    g.gritF.set(off ? 1500 : 3600);
    g.rumble.g.set(off * Math.min(1, v / 9) * 0.95); g.rumble.l.rate.set(clamp(v / 35, 0.2, 2.2) * tape);

    // -- ambience: clear when standing still, swept away by speed, back again in slow motion --
    const open = 0.55 * Math.max(1 - 0.88 * Math.min(1, v / 40), 0.6 * slow), night = ctx.night || 0;
    const hour = ((st.clock || 0) % 24 + 24) % 24, dry = 1 - 0.8 * (w.rain || 0);
    const dawn = clamp(1 - Math.abs(hour - 6) / 1.9, 0, 1), day = clamp(Math.min(hour - 4.4, 19 - hour), 0, 1);
    g.birds.g.set(mix.birds * (0.45 * day + 0.95 * dawn) * open * dry);
    g.gulls.g.set(mix.gulls * day * open * dry);
    g.insects.g.set(mix.insects * Math.max(night, 0.08) * (1 - 0.75 * dawn) * open * dry);
    g.sea.g.set(mix.sea * (0.2 + 0.65 * open));
    g.city.g.set(mix.city * (0.18 + 0.7 * open) * (1 - 0.35 * night));
    g.rain.g.set((w.rain || 0) * (1.1 + 1.1 * k)); g.rain.l.rate.set((1 + 0.25 * k) * tape);
    g.birds.l.rate.set(tape); g.gulls.l.rate.set(tape); g.sea.l.rate.set(tape); g.city.l.rate.set(tape); g.insects.l.rate.set(tape);

    // -- police --
    const po = ctx.police, d = Number.isFinite(po.distance) ? Math.max(1, Math.abs(po.distance)) : 999;
    const active = !!po.active && d < 600;
    if (active && !sirenOn) { sirenD = d; sirenV = 0; }
    sirenOn = active;
    const vd = simDt > 1e-4 ? (d - sirenD) / simDt : 0;
    sirenD = d;
    if (Math.abs(vd) < 90) sirenV += (vd - sirenV) * Math.min(1, realDt * 4);
    g.siren.g.set(active ? 1.7 / (1 + Math.pow(d / 16, 1.25)) : 0);
    g.siren.l.rate.set(clamp(343 / (343 + sirenV), 0.78, 1.28) * tape);
    g.sirenF.set(clamp(5200 / (1 + d / 45), 500, 5200));
    const h = clamp(po.heli || 0, 0, 1);
    g.heli.g.set(h * h * 1.4); g.heliF.set(500 + 2600 * h); g.heli.l.rate.set((1 + 0.02 * gust) * tape);

    // -- slow motion and the black screen --
    g.muffleP.set(19000 * Math.pow(620 / 19000, slow));
    g.heart.g.set(slow * slow * 0.9);
    if (dead && st.phase !== 'crash') dead = false;
    g.worldP.tc = dead ? 0.035 : 0.45;
    g.worldP.set(dead || st.phase === 'crash' ? 0 : 0.6 * (1 - 0.45 * slow));
  }

  return { update };
}
