// FLY LOW: all sound, synthesised in code. No music, no samples.
//   engine-dsp / traffic-dsp   live voices (AudioWorklet)
//   sounds-*.js                everything else, rendered once in a worker (bakery.js)
//   tracker.js                 which vehicles are near and how fast they come
//   mixer.js                   buses, reverb of each place, ducking, master
import { CRASH } from '../core/game.js';
import { createWorkletEngine, createLoopEngine, createTrafficNode } from './engine-node.js';
import { createBakery } from './bakery.js';
import { createTracker } from './tracker.js';
import { createMixer } from './mixer.js';
import { createMusic } from './music.js';
import { SIREN } from './traffic-dsp.js';
import { BIKES, BIKE_LIST } from './engine-dsp.js';
import { MASCOT } from './sounds-power.js';

const VMAX = 117, CRANK = 0.5; // seconds of starter motor before the engine catches
const WHEELBASE = 1.45;

// How much of each ambience belongs to a biome; room = impulse response of the place, wet = its level.
const NONE = { birds: 0, birdsBR: 0, birdsJP: 0, sea: 0, gulls: 0, city: 0, insects: 0.3, cicadas: 0, frogs: 0, bells: 0, howl: 0.2, hush: 0, wet: 0.12 };
const BIOMES = {
  serra: { birdsBR: 1, insects: 0.7, frogs: 0.4, howl: 0.15, room: 'irValley', wet: 0.34 },
  coast_rio: { birdsBR: 0.4, sea: 0.9, gulls: 0.4, city: 0.3, cicadas: 0.35, howl: 0 },
  desert_atacama: { insects: 0, howl: 0.9, wet: 0.05 },
  coast_california: { birds: 0.25, sea: 1, gulls: 0.8, insects: 0.4, cicadas: 0.12, howl: 0.1 },
  metro_ny: { city: 1, insects: 0, howl: 0, room: 'irStreet', wet: 0.32 },
  fjord_norway: { birds: 0.3, sea: 0.4, insects: 0, howl: 0.35, room: 'irValley', wet: 0.36 },
  alps_snow: { birds: 0.05, bells: 0.35, insects: 0, howl: 0.5, hush: 1, room: 'irValley', wet: 0.16 },
  paris: { birds: 0.35, city: 0.85, insects: 0, howl: 0, room: 'irStreet', wet: 0.24 },
  egypt: { birds: 0.05, insects: 0.3, cicadas: 0.15, howl: 0.7, wet: 0.05 },
  himalaya: { birds: 0.15, bells: 0.6, insects: 0, howl: 0.9, hush: 0.4, room: 'irValley', wet: 0.36 },
  japan: { birdsJP: 0.8, city: 0.15, insects: 0.6, cicadas: 0.6, howl: 0.1 },
  brasil: { birdsBR: 0.9, insects: 0.8, frogs: 1, cicadas: 0.5, sea: 0.2, howl: 0 },
};
for (const k in BIOMES) BIOMES[k] = { ...NONE, ...BIOMES[k] };
const KEYS = Object.keys(NONE);
const SIRENS = { 'França': SIREN.hilo, 'Suíça': SIREN.hilo, 'Noruega': SIREN.hilo, 'Egito': SIREN.hilo, 'Japão': SIREN.japan };

// Crash score: stem, start on state.phaseT (seconds, for a 5.2 s cinematic), volume.
const SCORE = [['crashHit', 0, 1.3], ['crashMetal', 0.04, 0.8], ['visor', 0.06, 1.9], ['crashCar', 0.12, 0.95], ['crashGlass', 1.2, 1.3]];
const SCORE_K = CRASH.black / 5.2;
// needed on every ride, in this order; anything else is rendered when a place or the weather first calls for it
const FIRST = ['windLow', 'windBody', 'asphalt', 'shift', 'click', 'crashHit', 'windHiss', 'visor', 'seam', 'pink', 'rumble', 'gravel', 'crashMetal', 'crashCar', 'crashGlass', 'crashRise', 'under', 'slowIn', 'heart', 'slowOut', 'scrub', 'irOpen'];

// weapon of each mascot -> [launch, impact, volume of the impact]
const WEAPON = { corte: ['goCorte', 'hitCorte', 1], grito: ['goGrito', 'hitGrito', 1], raio: ['goRaio', 'hitRaio', 1.25], garra: ['goGarra', 'hitGarra', 1.05], agua: ['goAgua', 'hitAgua', 1.1], missil: ['goMissil', 'hitMissil', 1.2] };
const VOICE = { grou: 1.7, arara: 0.95, falcao: 1.45, aguia: 0.9, tubarao: 3, coruja: 2.1 }; // low voices need more to clear the wind at 400 km/h
const PREVIEW = 1.7; // seconds of engine when a bike is picked in the menu with the engine off

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

export function create(ctx) {
  const { events } = ctx;
  let ac = null, g = null, m = null, engine = null, cars = null, building = false;
  const baked = {}; // name -> { rate, ch }, waiting for a context
  const buffers = {}; // name -> AudioBuffer
  const waiting = []; // loops whose data is not ready yet
  const tracker = createTracker(ctx);

  const bakery = createBakery((name, sound) => { baked[name] = sound; if (ac) flush(); });
  for (const n of FIRST) bakery.ask(n, false);
  // warm the HTTP cache so that the worklet is ready almost at once after the first touch
  if (typeof fetch === 'function') for (const f of ['./engine-worklet.js', './engine-dsp.js', './traffic-dsp.js']) fetch(new URL(f, import.meta.url)).catch(() => {});
  // roofs, bridges and city limits of the world module, if it offers them
  let places = null;
  let roofs = []; // [test(id, s, pad), openness]: 0 = tunnel, 0.45 = gallery, 1 = something short overhead
  import('../world/biomes.js').then((w) => {
    places = w;
    for (const k in w) {
      if (typeof w[k] !== 'function' || !/At$/.test(k)) continue;
      const open = /^tunnel/i.test(k) ? 0 : /^gallery/i.test(k) ? 0.45 : /^(overpass|underpass|viaduct|flyover|under)/i.test(k) ? 1 : -1;
      if (open >= 0) roofs.push([w[k], open]);
    }
  }).catch(() => {});
  let spansAt = null; // city bridges crossing over the avenue: one lookup per 96 m block, in the middle of it
  import('../world/spans.js').then((w) => { spansAt = w.spansAt; }).catch(() => {});

  function toBuffer(d) {
    const b = ac.createBuffer(d.ch.length, d.ch[0].length, d.rate);
    for (let c = 0; c < d.ch.length; c++) b.getChannelData(c).set(d.ch[c]);
    return b;
  }
  function buffer(name) {
    if (!buffers[name]) {
      if (!baked[name]) { bakery.ask(name); return null; }
      buffers[name] = toBuffer(baked[name]); delete baked[name];
    }
    return buffers[name];
  }
  // a convolver needs its response at the rate of the context
  const rooms = {};
  function impulse(name) {
    if (rooms[name]) return rooms[name];
    const d = baked[name];
    if (!d) { bakery.ask(name); return null; }
    const k = d.rate / ac.sampleRate, n = Math.floor((d.ch[0].length - 1) / k), b = ac.createBuffer(2, n, ac.sampleRate);
    d.ch.forEach((x, c) => { const y = b.getChannelData(c); for (let i = 0; i < n; i++) { const p = i * k, j = p | 0; y[i] = x[j] + (x[j + 1] - x[j]) * (p - j); } });
    delete baked[name];
    return (rooms[name] = b);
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
  // A baked loop with its own volume; the source only exists while it can be heard.
  class Layer {
    constructor(name, dest, tc = 0.08, keep = true) { this.name = name; this.node = ac.createGain(); this.node.gain.value = 0; this.node.connect(dest); this.p = new Param(this.node.gain, 0, tc); this.src = null; this.speed = null; this.quiet = 0; this.keep = keep; this.r = 1; }
    set(v, dt) {
      if (v < 0.002) v = 0;
      this.p.set(v);
      if (v > 0) { this.quiet = 0; if (!this.src) this.attach() || waiting.includes(this) || waiting.push(this); }
      else if (this.src && (this.quiet += dt) > 5) this.stop();
    }
    attach() {
      const b = buffer(this.name);
      if (!b) return false;
      this.src = startBuffer(b, this.node);
      this.speed = new Param(this.src.playbackRate, this.r, 0.05);
      return true;
    }
    stop() {
      const i = waiting.indexOf(this);
      if (i >= 0) waiting.splice(i, 1);
      if (this.src) { this.src.stop(); this.src.disconnect(); this.src = this.speed = null; }
      if (!this.keep) { delete buffers[this.name]; bakery.forget(this.name); } // another country: give the memory back
    }
    rate(v) { this.r = v; if (this.speed) this.speed.set(v); }
  }
  function flush() {
    if (g) for (let i = waiting.length - 1; i >= 0; i--) if (waiting[i].attach()) waiting.splice(i, 1);
  }
  const panner = (dest) => {
    if (!ac.createStereoPanner) return { node: m.gain(1, dest), pan: null };
    const n = ac.createStereoPanner(); n.connect(dest); return { node: n, pan: n.pan };
  };

  function buildGraph() {
    m = createMixer(ac, { mobile: !!ctx.quality?.mobile, impulse });
    music.attach(ac, m);
    const loop = (name, dest, tc, keep) => new Layer(name, dest, tc, keep);
    const P = (p, v, tc) => new Param(p, v, tc);
    const lean = panner(m.airBus), wing = panner(m.world);
    // wind: baked turbulence through filters that open with speed
    const fBody = m.filter('peaking', 420, 0.8, lean.node, 5), fHiss = m.filter('highpass', 1500, 0.5, lean.node);
    const howl = m.gain(0, m.airBus), moan = m.gain(0, lean.node);
    const fHowl = m.filter('bandpass', 420, 7, howl), fMoan = m.filter('bandpass', 700, 11, moan), pinkIn = m.gain(1, fHowl); pinkIn.connect(fMoan);
    const fTyre = m.filter('peaking', 700, 0.7, m.road, 3), fWet = m.filter('lowpass', 14000, 0.5, m.road);
    const crash = m.gain(1, m.pre), dying = m.gain(0, crash); // the engine keeps sounding through the crash
    m.engineLp.connect(dying);
    g = {
      crash, crashP: P(crash.gain, 1, 0.012), dyingP: P(dying.gain, 0, 0.06),
      worldP: P(m.world.gain, 0, 0.5), muffleP: P(m.muffle.frequency, 19000, 0.09),
      engineP: P(m.engine.gain, 0, 0.12), engineLpP: P(m.engineLp.frequency, 15000, 0.15),
      duckE: P(m.duckEngine.gain, 1, 0.035), duckA: P(m.duckAir.gain, 1, 0.035),
      sendE: P(m.sendEngine.gain, 0, 0.2), sendR: P(m.sendRoad.gain, 0, 0.2), sendT: P(m.sendTraffic.gain, 0, 0.2),
      panP: P(lean.pan, 0, 0.12),
      windLow: loop('windLow', m.airBus), windBody: loop('windBody', fBody), windHiss: loop('windHiss', fHiss), pink: loop('pink', pinkIn, 0.3),
      bodyF: P(fBody.frequency, 420, 0.12), hissF: P(fHiss.frequency, 1500, 0.12), howl: P(howl.gain, 0, 0.3), howlF: P(fHowl.frequency, 420, 0.4), moan: P(moan.gain, 0, 0.35), moanF: P(fMoan.frequency, 700, 0.3),
      asphalt: loop('asphalt', fTyre), tyreF: P(fTyre.frequency, 700, 0.12), wetRoad: loop('wetRoad', fWet, 0.06), wetF: P(fWet.frequency, 14000, 0.1),
      gravel: loop('gravel', m.road, 0.05), rumble: loop('rumble', m.road, 0.03), scrub: loop('scrub', m.road, 0.06),
      rainAir: loop('rainAir', m.road, 0.5, false), rainRoad: loop('rainRoad', m.road, 0.3, false), dropsLight: loop('dropsLight', m.airBus, 0.4, false), dropsHeavy: loop('dropsHeavy', m.airBus, 0.4, false),
      wings: loop('wings', wing.node, 0.25), swim: loop('swim', wing.node, 0.25), wingP: P(wing.pan, 0, 0.25),
      heart: loop('heart', m.pre, 0.12), slowA: loop('dropsSlow', m.pre, 0.35), slowB: loop('dropsSlow', m.pre, 0.35),
    };
    for (const n of ['birds', 'birdsBR', 'birdsJP', 'gulls', 'sea', 'city', 'insects', 'cicadas', 'frogs', 'bells']) g[n] = loop(n, m.ambience, 0.6, false);
  }

  const bikeNow = () => Math.max(0, BIKE_LIST.indexOf(ctx.state.options?.tema));
  async function buildEngine() {
    const useLoops = () => createLoopEngine(ac, (d, dest) => startBuffer(toBuffer(d), dest), () => new Promise((r) => setTimeout(r, 4)), bikeNow());
    let worklet = true;
    try {
      engine = await createWorkletEngine(ac);
      engine.node.onprocessorerror = async () => {
        engine = null;
        const e = await useLoops(); e.out.connect(m.engine); engine = e;
      };
    } catch (err) {
      worklet = false;
      console.warn('[audio] engine worklet unavailable, using baked loops:', err && err.message);
      engine = await useLoops();
    }
    engine.out.connect(m.engine);
    try { const t = createTrafficNode(ac, worklet); t.out.connect(m.traffic); cars = t; } catch (err) { console.warn('[audio] traffic voices unavailable:', err && err.message); }
  }

  const music = createMusic(ctx);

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
  function shot(name, dest, vol, rate = 1, delay = 0, must = false) {
    if (!ac || !g || ac.state !== 'running') return;
    const b = buffer(name);
    if (!b || (voices >= 10 && !must)) return;
    const s = ac.createBufferSource(), v = m.gain(vol, dest);
    s.buffer = b; s.playbackRate.value = rate; s.connect(v);
    voices++;
    s.onended = () => { voices--; v.disconnect(); };
    s.start(ac.currentTime + delay);
  }

  let clock = 0, tape = 1, lastProtest = -9;
  events.on('nearMiss', () => { if (clock - lastProtest > 5 && Math.random() < 0.3) { lastProtest = clock; tracker.protest(); } });
  events.on('option', (e) => {
    if (e?.key !== 'tema' || !e.dir) return;
    if (ctx.state.phase === 'idle') preview = PREVIEW; // let the new engine speak
  });
  events.on('option', (e) => e?.dir && shot('click', m?.pre, 0.5, 0.97 + Math.random() * 0.06)); // thumb switch on the bar
  events.on('quality', () => shot('click', m?.pre, 0.5, 0.9));
  events.on('slowmo', (on) => shot(on ? 'slowIn' : 'slowOut', m?.pre, on ? 1.1 : 0.8));
  events.on('crash', (e) => {
    if (!g) return;
    dead = true; cue = 0; endRpm = Math.max(drive.rpm, lerp(P.idle, P.max, 0.32));
    g.worldP.tc = 0.035; g.worldP.set(0); // everything else is gone behind the impact
    g.crashP.set(1);
    front = !/side|offroad/.test(e?.cause || '');
    force = clamp((e?.speed ?? 40) / 60, 0.55, 1.15) * (front ? 1 : 0.8);
  });

  // Light first, sound later: about 3 s per kilometre. e.distance (metres) wins over the strength guess.
  let rolls = 0, lastBolt = -9;
  function thunder(e = {}) {
    if (!g || ac.state !== 'running' || dead) return;
    const near = clamp(((Number.isFinite(e.strength) ? e.strength : 0.7) - 0.35) / 0.75, 0, 1);
    if (clock - lastBolt < 0.7 || rolls >= 3) return; // flickers of the same bolt share one thunder
    const d = Number.isFinite(e.distance) ? Math.max(60, e.distance) : (260 + 4200 * Math.pow(1 - near, 1.4)) * (0.75 + 0.5 * Math.random());
    const roll = buffer(d < 950 ? 'thunderNear' : d < 2000 ? 'thunderA' : 'thunderB') || buffers.thunderA || buffers.thunderB || buffers.thunderNear;
    const crack = d < 1100 && buffer('crack');
    if (!roll) return;
    lastBolt = clock;
    const t = ac.currentTime + d / 343, prox = 1 / (1 + d / 900), pan = panner(m.world);
    if (pan.pan) pan.pan.value = (Math.random() - 0.5) * 0.7;
    const air = m.filter('lowpass', clamp(2600000 / (d + 200), 420, 9000) * (1 - 0.6 * roof), 0.5, pan.node); // air swallows the treble
    const play = (b, vol, rate, at) => {
      const s = ac.createBufferSource(), v = m.gain(vol, air);
      s.buffer = b; s.playbackRate.value = rate; s.connect(v); s.start(at);
      return s;
    };
    rolls++;
    const s = play(roll, 0.9 + 3.4 * prox, (0.86 + Math.random() * 0.24) * (0.4 + 0.6 * tape), t);
    s.onended = () => { rolls--; air.disconnect(); pan.node.disconnect(); };
    if (crack) play(crack, 3 * (1 - d / 1100) + 0.5, 0.85 + Math.random() * 0.3, Math.max(ac.currentTime, t - 0.09));
    m.thunderDuck(t, 0.5 * prox);
  }
  events.on('lightning', thunder);
  // a pursuer hits the traffic: e = { kind: 'moto' | 'car', distance (m, positive = behind), side }
  events.on('policeDown', (e = {}) => {
    if (!g || ac.state !== 'running' || dead || clock - lastKill < 0.2) return; // the weapon has already spoken for this one
    lastDown = clock;
    const s = tracker.wrecked(e.kind, Math.abs(e.distance || 0)), d = Math.max(2, Number.isFinite(e.distance) ? Math.abs(e.distance) : s ? Math.abs(s.z) : 20);
    const b = buffer(e.kind === 'moto' ? 'wreckMoto' : 'wreckCar');
    if (!b) return;
    const side = clamp(Number.isFinite(+e.side) && e.side !== null ? +e.side : e.side === 'left' ? -1 : e.side === 'right' ? 1 : 0, -1, 1);
    const pan = panner(m.traffic), air = m.filter('lowpass', clamp(15000 / (1 + d / 22), 900, 15000), 0.5, pan.node), v = m.gain(5 / (1 + d / 26), air), src = ac.createBufferSource();
    if (pan.pan) { pan.pan.value = side * (d < 12 ? 0.85 : 0.45); pan.pan.setTargetAtTime(side * 0.15, ac.currentTime + 0.3, 1); } // it falls behind
    src.buffer = b; src.playbackRate.value = (0.94 + Math.random() * 0.12) * tape; src.connect(v);
    src.onended = () => { v.disconnect(); air.disconnect(); pan.node.disconnect(); };
    const at = ac.currentTime + d / 343; src.start(at);
    v.gain.setTargetAtTime(1.6 / (1 + d / 26), at + 0.9, 0.9);
    m.thunderDuck(at, 0.45 / (1 + d / 60));
  });

  // ---- arcade power ----
  // A sound at a place in the scene (the rider sits at rig.position, ahead is -z): direction, distance, then left behind.
  let lastKill = -9, lastDown = -9, lastCall = -9, songDue = 0, side = 1, verse = 0, loud = 0;
  const lastAt = {};
  function shotAt(name, x, z, vol, duck) {
    if (!g || ac.state !== 'running' || dead) return;
    const since = clock - (lastAt[name] ?? -9), b = buffer(name);
    if (!b || since < 0.06 || loud >= 5) return; // a row of cars going up is one event, not ten
    lastAt[name] = clock;
    const dx = (Number.isFinite(x) ? x : 0) - (ctx.rig?.position.x || 0), dz = Number.isFinite(z) ? z : -20, d = Math.hypot(dx, dz);
    const pan = panner(m.traffic), air = m.filter('lowpass', clamp(17000 / (1 + d / 45), 1400, 17000), 0.5, pan.node);
    const v = m.gain(vol * (since < 0.5 ? 0.65 : 1) / (1 + d / 45), air), src = ac.createBufferSource();
    if (pan.pan) { const p = clamp(dx / (Math.abs(dz) * 0.5 + 3), -0.85, 0.85); pan.pan.value = p; pan.pan.setTargetAtTime(p * 0.3, ac.currentTime + 0.35, 0.8); }
    src.buffer = b; src.playbackRate.value = (0.94 + Math.random() * 0.12) * (0.35 + 0.65 * tape); src.connect(v);
    loud++;
    src.onended = () => { loud--; v.disconnect(); air.disconnect(); pan.node.disconnect(); };
    const at = ac.currentTime + Math.min(0.22, d / 343); src.start(at);
    if (duck) m.thunderDuck(at, duck / (1 + d / 90));
  }
  // the bird speaks: always its own species, on the side where it flies
  function sing(e = {}) {
    const id = MASCOT[e.bike] ? e.bike : ctx.state.options?.tema, s = +e.side;
    if (Number.isFinite(s) && s) side = Math.sign(s);
    songDue = 0;
    if (!g || ac.state !== 'running' || dead || clock - lastCall < 1.1) return;
    const b = buffer((MASCOT[id] || 'grou') + (verse & 1)) || buffers[(MASCOT[id] || 'grou') + (verse ^ 1) % 2];
    if (!b) return;
    lastCall = clock; verse ^= 1;
    const pan = panner(m.world), fast = clamp((ctx.state.speed || 0) / 90, 0.3, 1), v = m.gain(2.8 * VOICE[MASCOT[id] || 'grou'] * fast, pan.node), src = ac.createBufferSource();
    if (pan.pan) pan.pan.value = side * 0.6;
    src.buffer = b; src.playbackRate.value = (0.97 + Math.random() * 0.06) * (0.4 + 0.6 * tape); src.connect(v);
    src.onended = () => { v.disconnect(); pan.node.disconnect(); };
    src.start();
    m.thunderDuck(ac.currentTime, 0.3 * fast);
  }
  events.on('mascotCall', sing);
  events.on('strike', (e = {}) => { const w = WEAPON[e.kind]; if (w) shotAt(w[0], g ? (ctx.rig?.position.x || 0) + side * 1.5 : 0, -3, 2.6, 0.12); });
  events.on('destroyed', (e = {}) => {
    const w = WEAPON[e.kind];
    if (e.police && clock - lastDown > 0.2) { lastKill = clock; tracker.wrecked('', Math.abs(e.z || 0)); }
    if (w) shotAt(w[1], e.x, e.z, 5.5 * w[2], e.kind === 'raio' ? 0.9 : 0.7); else shotAt('wreckCar', e.x, e.z, 4, 0.4);
  });
  events.on('powerOn', () => { shot('powerOn', m?.world, 2.2, tape, 0, true); songDue = 0.35; }); // unless the mascot module calls first
  events.on('powerOff', () => { shot('powerOff', m?.world, 1.3, tape); songDue = 0; });
  events.on('unlock', (e = {}) => { shot('unlock', m?.world, 2, 1, 0, true); if (e.type === 'mascot') { side = 1; songDue = 0.9; } });

  // ---- per-frame control ----
  const mix = { ...NONE };
  let preview = 0, P = BIKES[BIKE_LIST[0]];
  const drive = { bike: 0, rpm: 1250, load: 0, ignition: 0, crackle: 0, starter: 0, limiter: 0, brake: 0, tape: 1, level: 0 };
  let front = true, over = false, lastS = 0;
  let dead = false, cue = 0, force = 1, endRpm = 9000, slowT = 0, mixT = 0, slope = 0, gear = 1, wasThrottle = false, cutT = 0, blipT = 0, crackle = 0, launch = 0, settle = 0, prevRpm = 0, gust = 0, gustTo = 0, gustT = 0;
  let squall = 0, squallTo = 0, squallT = 0, splash = 0, stageStorm = 0, room = 'irOpen', roof = 0, roofTo = 0, hit = 0, bridge = false, seamAt = 90, prevV = 0, accel = 0, siren = SIREN.wail;

  function refreshMix(s) {
    const r = ctx.route.at(s), a = BIOMES[r.stage.biome] || NONE, b = BIOMES[r.next.biome] || NONE, id = r.stage.biome;
    for (let i = 0; i < KEYS.length; i++) mix[KEYS[i]] = lerp(a[KEYS[i]], b[KEYS[i]], r.blend);
    room = (r.blend > 0.5 ? b : a).room || 'irOpen';
    if (places) { // town and country inside the same stage
      const c = places.isCity?.(id, s) || 0;
      if (id === 'coast_rio' || id === 'japan') {
        mix.city = lerp(mix.city * 0.4, 0.95, c); mix.wet = lerp(mix.wet, 0.26, c); mix.sea *= 1 - 0.6 * c; mix.birdsJP *= 1 - 0.8 * c; mix.birdsBR *= 1 - 0.5 * c; mix.insects *= 1 - 0.8 * c;
        if (c > 0.5) room = 'irStreet';
      }
      const br = places.bridgeAt?.(id, s); bridge = !!br && Math.abs(s - br.c) < br.len / 2;
    }
    slope = clamp((ctx.road.y(s + 6) - ctx.road.y(s - 6)) / 12, -0.2, 0.2);
    stageStorm = lerp(r.stage.weather?.storm || 0, r.next.weather?.storm || 0, r.blend);
    siren = SIRENS[r.stage.country] || SIREN.wail;
    if (ctx.police.active) { buffer('wreckMoto'); buffer('wreckCar'); }
    const pw = ctx.power || ctx.state.power;
    if (pw && ctx.state.options?.modo !== 'normal' && ctx.state.phase === 'riding') { // everything this bike's mascot can say or do
      const w = WEAPON[pw.kind], b = MASCOT[pw.bike];
      for (const n of [w?.[0], w?.[1], b && b + 0, b && b + 1, 'powerOn', 'powerOff', b === 'tubarao' ? 'swim' : 'wings']) if (n) buffer(n);
    }
    if ((ctx.weather.storm ?? stageStorm) > 0.05) for (const n of ['thunderA', 'crack', 'thunderNear', 'thunderB']) buffer(n); // ready before the first bolt
  }

  // One frame of the crash score; t = seconds since the impact. Stems follow the picture, not the clock.
  function crashFrame(t) {
    while (cue < SCORE.length && t >= SCORE[cue][1]) {
      const [name, at, vol] = SCORE[cue++];
      if (name === 'crashCar' && !front) continue; // nobody else involved
      if (t - at < 0.25) shot(name, g.crash, vol * (name === 'visor' ? 1 : force), 1, 0, true);
    }
    const black = t >= 5.2;
    // the engine is dragged down with time itself, still firing, then chokes
    const fall = Math.min(1, t / 3.4);
    drive.rpm = lerp(endRpm, P.idle * 0.7, fall * fall * (3 - 2 * fall)); drive.load = Math.max(0, 0.9 - t * 0.6);
    drive.ignition = t < 2.9 ? 1 : 0; drive.crackle = t > 0.3 && t < 2.9 ? 0.7 : 0; drive.starter = drive.limiter = drive.brake = 0;
    drive.tape = 0.2 + 0.8 * Math.exp(-t * 3.2);
    drive.level = t < 3.7 ? 1 : 0;
    g.dyingP.set(t < 3.7 ? 0.6 * (1 - 0.5 * fall) : 0);
    g.heart.p.tc = black ? 0.012 : 0.25;
    g.heart.set(black ? 0 : clamp((t - 0.7) / 1.6, 0, 1) * (0.5 + 0.09 * t), 0); g.heart.rate(0.8 + 0.06 * t);
    if (black) g.crashP.set(0);
  }

  function update(_, simDt, realDt) {
    clock += realDt;
    if (!g || ac.state !== 'running') return;
    music.update();
    const st = ctx.state, w = ctx.weather, slow = st.slowmo || 0, riding = st.phase === 'riding', starting = st.phase === 'starting';
    const v = riding ? st.speed : 0, k = clamp(v / VMAX, 0, 1), k2 = k * k;
    tape = lerp(1, 0.44, slow);
    // slow motion has no time limit: after the plunge it settles into something calm to stay in
    slowT = slow > 0.5 ? slowT + realDt : Math.max(0, slowT - realDt * 4);
    const calmK = clamp((slowT - 1.2) / 5, 0, 1), rest = slow * calmK * calmK * (3 - 2 * calmK), airTape = lerp(1, 0.62, slow);
    const mechDt = Math.max(simDt, realDt * 0.4); // shifts and pops stretch, but not eight times
    mixT -= realDt;
    if (mixT <= 0) { mixT = 0.4; refreshMix(st.s); }
    if (simDt > 1e-4) { const a = clamp((v - prevV) / simDt, -40, 25); accel += (a - accel) * Math.min(1, simDt * 14); }
    prevV = v;

    // -- under a roof: tunnel in the fjords, half-open gallery in the Alps --
    const id = ctx.route.at(st.s).stage.biome;
    let under = 0, deck = false;
    for (const [fn, open] of roofs) if (fn(id, st.s, open ? 0 : -4)) { if (open === 1) deck = true; else under = Math.max(under, 1 - open); }
    if (deck && !over && v > 6 && !under) shot('under', m.world, (0.25 + 0.95 * k) * (1 - 0.3 * slow), clamp(0.72 + 0.6 * k, 0.7, 1.3) * tape);
    over = deck;
    if (spansAt && !bridge && v > 6) { // the slab overhead throws everything back for an instant
      const blk = Math.floor(st.s / 96), at = blk * 96 + 42;
      if (lastS < at && st.s >= at && st.s - lastS < 40 && !(places?.isCity?.(id, st.s) < 0.5)) {
        const l = spansAt(id, blk);
        for (const e of l || []) { const thin = /foot|walk|arc/i.test(e[0]) ? 0.4 : /high/i.test(e[0]) ? 0.6 : 1; shot('under', m.world, thin * (0.7 + 3.6 * k) * (1 - 0.3 * slow), clamp(0.68 + 0.62 * k, 0.66, 1.3) * (1.15 - 0.15 * thin) * tape); }
      }
    }
    lastS = st.s;
    if (under !== roofTo) { roofTo = under; hit = v / 60; } // the pressure step at the portal
    roof += (roofTo - roof) * Math.min(1, realDt * (6 + v * 0.1)); if (roof < 0.003 && !roofTo) roof = 0;
    hit *= Math.exp(-simDt * 4.5);
    const outside = 1 - roof;

    // -- engine: another bike, another machine --
    drive.bike = bikeNow(); P = BIKES[BIKE_LIST[drive.bike]];
    const volts = !!P.electric; // one speed: pitch follows the road, nothing to shift
    const on = riding || (starting && st.phaseT > CRANK);
    const th = st.throttle && on;
    if (volts) { gear = st.gear; cutT = blipT = 0; }
    if (gear !== st.gear) {
      if (riding && st.gear > gear) { if (cutT <= -0.25) { cutT = 0.07; if (st.throttle) crackle = Math.max(crackle, 0.75); shot('shift', m.world, 0.45, tape); } }
      else if (riding && st.gear < gear && !(th && accel > 0)) { blipT = 0.13; shot('shift', m.world, 0.3, 0.92 * tape); }
      gear = st.gear;
    }
    cutT -= mechDt; blipT -= mechDt;
    if (wasThrottle && !th && st.rpm > 0.4) crackle = 1;
    if (th && cutT < 0) crackle *= Math.exp(-realDt * 12); else crackle *= Math.exp(-mechDt * 1.5);
    if (st.rpm < 0.3) crackle *= 0.9;
    wasThrottle = th;
    // the clutch slips off the line, so the launch screams before the bike catches up with its revs
    launch += ((th && riding && st.gear === 1 ? 0.46 : 0) - launch) * Math.min(1, realDt * (th ? 9 : 5));
    const r = volts ? (riding ? Math.max(0.18 + 0.8 * clamp(v / VMAX, 0, 1) + launch * 0.12, v < 1 ? st.rpm : 0) : st.rpm * 0.5) : Math.max(st.rpm, launch);
    settle = clamp(settle + (Math.abs(r - prevRpm) < 0.0025 ? realDt / 14 : -realDt / 1.2), 0, 1);
    prevRpm = r;
    drive.rpm = starting && !on ? 260 : on ? P.idle + clamp((r - 0.18) / 0.8, 0, 1) * (P.max - P.idle) * (1 + gust * 0.004) : 260; // headwind keeps the note alive
    drive.load = th ? clamp(0.88 + slope * 1.2 - settle * 0.16, 0.5, 1) : blipT > 0 ? 0.55 : starting && on && st.phaseT < 0.85 ? 0.6 : 0;
    drive.ignition = on && cutT <= 0 ? 1 : 0;
    drive.crackle = crackle < 0.02 ? 0 : crackle;
    drive.starter = starting && !on ? 1 : 0;
    drive.limiter = !volts && th && st.gear < 6 && r > 0.955 ? 1 : 0;
    drive.brake = riding && !th && blipT <= 0 ? clamp((-accel - 1.5) / 8, 0, 1) * clamp((r - 0.2) * 4, 0, 1) : 0;
    drive.tape = lerp(1, 0.3, slow); // a deep, slow purr
    drive.level = on || starting ? 1 : 0;
    if (preview > 0) { // a stab of throttle for whoever is choosing
      preview = on || starting || dead ? 0 : preview - realDt;
      const t = PREVIEW - preview, u = t < 0.42 ? Math.sin(t / 0.42 * 1.57) : Math.exp(-(t - 0.42) * 3.2);
      if (preview > 0) { drive.rpm = lerp(P.idle, P.max, 0.62 * u); drive.load = t < 0.4 ? 0.85 : 0; drive.ignition = 1; drive.starter = 0; drive.crackle = t > 0.42 ? Math.exp(-(t - 0.42) * 2) : 0; drive.level = preview > 0.25 ? 1 : 0; drive.brake = 0; }
    }
    if (dead) crashFrame(st.phaseT / SCORE_K);
    if (engine) engine.set(drive);
    g.engineP.set(1.05 * (1 + 0.45 * k2) * (1 - 0.1 * settle) * (1 - 0.2 * slow - 0.42 * rest) * (1 + 0.9 * clamp(1 - r * 3, 0, 1))); // rests the ear on long flat-out stretches, lifts the idle
    g.engineLpP.set(lerp(15000, 9500, k) * (1 - 0.35 * mix.hush));

    // -- wind: helmet buffeting (fast) riding on storm squalls (slow) --
    const rain = clamp(w.rain || 0, 0, 1) * outside, wet = clamp(w.wetness || 0, 0, 1) * (1 - 0.7 * roof), storm = clamp(w.storm ?? stageStorm * rain, 0, 1) * outside;
    gustT -= simDt; squallT -= simDt;
    if (gustT <= 0) { gustT = 0.12 + Math.random() * 0.5; gustTo = Math.random() * 2 - 1; }
    if (squallT <= 0) { squallT = 1.2 + Math.random() * 4.5; squallTo = Math.random() < 0.55 ? 0.55 + 0.45 * Math.random() : Math.random() * 0.25; }
    gust += (gustTo - gust) * Math.min(1, simDt * 6);
    squall += (squallTo - squall) * Math.min(1, simDt * (squallTo > squall ? 1.6 : 0.6)); // hits fast, lets go slowly
    const blow = storm * squall, tuck = ctx.tuck || 0; // behind the screen the hiss drops and the low roar grows
    const twist = Math.min(1, Math.abs(st.lean) * 1.3) * k; // leaning out of the bubble
    const buffet = 1 + gust * (0.1 + 0.12 * k + 0.12 * blow), duck = (1 - 0.45 * slow - 0.25 * rest) * (1 - 0.55 * k2), // flat out the wind gives way to the engine
      calm = (0.05 + 0.1 * mix.howl) * outside;
    g.windLow.set((calm + 1.05 * Math.pow(k, 1.7) * (1 + 0.2 * tuck + 0.25 * roof) + 0.75 * blow + 0.9 * hit) * buffet * duck, realDt); g.windLow.rate((0.8 + 0.5 * k) * tape);
    g.windBody.set((0.02 + 1.35 * k2 * (1 - 0.18 * tuck + 0.2 * twist) + 0.7 * blow + 0.1 * storm) * buffet * duck, realDt); g.windBody.rate((0.78 + 0.5 * k + 0.1 * blow) * tape);
    g.windHiss.set((0.42 * k2 * k * (1 - 0.35 * tuck + 0.35 * twist) + 0.05 * blow) * (1 - 0.3 * gust) * duck, realDt); g.windHiss.rate((0.85 + 0.25 * k) * tape);
    g.bodyF.set(280 + 620 * k + 60 * gust + 200 * blow); g.hissF.set(2600 - 1200 * k);
    g.panP.set(clamp(st.lean * 0.45 + gust * (0.08 * k + 0.25 * storm), -0.6, 0.6));
    // open-country howl when slow, helmet whistle when fast, wires and signs singing in the squall
    const howl = mix.howl * (0.9 + 0.5 * gust) * (1 - 0.75 * k) * outside + (0.3 * k2 * k + 1.3 * blow * (1 - 0.4 * k)) * duck, moan = blow * blow * 2 * (1 - 0.45 * k) * duck;
    g.howl.set(howl); g.moan.set(moan); g.pink.set(howl + moan > 0.004 ? 1 : 0, realDt); g.pink.rate(tape);
    g.howlF.set(340 + 130 * gust + 950 * k + 160 * blow); g.moanF.set(560 + 520 * squall + 60 * gust);

    // -- tyres and surface --
    const edge = riding ? Math.abs(st.x) - ctx.road.halfWidth(st.s) : -9, off = st.offroad && riding ? 1 : 0, roll = Math.min(1, v / 55) * (1 - 0.7 * slow);
    const strip = off && edge < 0.55 ? 1 : 0, loose = off && edge >= 0.3 ? 1 : 0;
    g.asphalt.set(Math.pow(roll, 1.2) * (0.95 - 0.55 * mix.hush) * (1 - 0.75 * loose) * (1 - 0.4 * wet), realDt); g.asphalt.rate(clamp(Math.pow(v / 50, 0.45), 0.4, 1.35) * tape); g.tyreF.set(500 + 700 * k);
    g.gravel.set(loose * Math.min(1, v / 14) * (1 + 0.4 * gust) * (1 - 0.5 * mix.hush) * 1.1, realDt); g.gravel.rate(clamp(0.55 + v / 45, 0.55, 1.6) * tape);
    g.rumble.set(strip * Math.min(1, v / 9) * 0.95, realDt); g.rumble.rate(clamp(v / 35, 0.2, 2.6) * tape);
    const grip = riding ? clamp((Math.abs(st.turn || 0) / 28 - 0.72) / 0.28, 0, 1) : 0;
    g.scrub.set(grip * grip * 0.5 * (1 - 0.8 * wet) * (1 - loose) * clamp(v / 25 - 0.4, 0, 1) * (1 - 0.6 * mix.hush), realDt); g.scrub.rate((0.85 + 0.3 * grip) * tape);
    // water: hiss of the tread, spray under the bike, and now and then a puddle
    const water = wet * (1 - 0.6 * mix.hush);
    if (water > 0.45 && v > 12 && Math.random() < simDt * 1.1 * (0.4 + rain)) splash = 0.6 + 0.6 * Math.random();
    splash *= Math.exp(-simDt * 7);
    g.wetRoad.set(roll * water * (0.75 + 0.45 * k + 0.1 * gust + 1.3 * splash), realDt); g.wetRoad.rate(clamp(0.72 + 0.5 * k - 0.15 * splash, 0.5, 1.3) * tape); g.wetF.set(7000 + 7000 * k - 3000 * splash);
    // tar joints: front wheel, rear wheel; regular on the deck of a bridge
    if (v > 4 && (seamAt -= v * simDt) <= 0) {
      seamAt = bridge ? (v > 45 ? 36 : 18) : 50 + 330 * Math.random();
      if (!off) { const a = (bridge ? 0.5 : 0.2 + 0.4 * Math.random()) * Math.min(1, 0.4 + v / 50) * (1 - 0.6 * mix.hush), p = (0.9 + 0.25 * Math.random()) * tape; shot('seam', m.road, a, p); shot('seam', m.road, a * 0.8, p * 0.9, WHEELBASE / v * (realDt / Math.max(simDt, 1e-3))); }
    }

    // -- rain: around the rider, on the tarmac, on the helmet and screen --
    const heavy = rain * rain, sheet = (1 + 0.3 * (squall - 0.4) * storm) * (1 - 0.94 * slow);
    g.rainAir.set((0.35 * rain + 0.75 * heavy) * sheet * (1 + 0.2 * k), realDt); g.rainAir.rate((0.92 + 0.12 * rain) * tape);
    g.rainRoad.set((0.3 * rain + 0.9 * heavy) * sheet * (1 - 0.6 * k), realDt); g.rainRoad.rate(tape);
    // the faster you ride into it, the harder and denser it hits
    const hitting = (2.6 + 3.4 * k) * sheet, dense = clamp((rain - 0.15) / 0.5 + k * 0.5, 0, 1);
    g.dropsLight.set(rain > 0.01 ? (0.5 + 0.8 * rain) * (1 - dense) * hitting : 0, realDt); g.dropsLight.rate((1 + 0.3 * k) * tape);
    g.dropsHeavy.set(rain * dense * hitting * 1.5, realDt); g.dropsHeavy.rate((0.95 + 0.4 * k) * tape);

    // in slow motion the downpour comes apart into single drops, close to the ear; two unequal
    // speeds of the same loop never line up, so it does not repeat audibly
    const plop = slow * slow * Math.sqrt(rain);
    g.slowA.set(plop * 1.3, realDt); g.slowA.rate(1); g.slowB.set(plop * rain * 0.85, realDt); g.slowB.rate(0.77);

    // -- ambience: clear when standing still, swept away by speed, back again in slow motion --
    const open = 0.6 * Math.max(1 - 0.9 * Math.min(1, v / 40), 0.6 * slow + 0.35 * rest) * (1 - 0.8 * roof), // from inside a tunnel the world is a murmur at the far end
      night = ctx.night || 0;
    const hour = ((st.clock || 0) % 24 + 24) % 24, dry = (1 - rain) * (1 - rain) * (1 - storm), chase = 1 - 0.6 * rest;
    const dawn = clamp(1 - Math.abs(hour - 6) / 1.9, 0, 1), day = clamp(Math.min(hour - 4.4, 19 - hour), 0, 1), song = (0.45 * day + 0.95 * dawn) * open * dry;
    const warm = clamp(((w.temperature ?? 20) - 8) / 12, 0, 1), dark = Math.max(night, 0.06) * (1 - 0.75 * dawn) * open;
    for (const n of ['birds', 'birdsBR', 'birdsJP']) { g[n].set(mix[n] * song * (1 - 0.6 * mix.city), realDt); g[n].rate(airTape); }
    g.gulls.set(mix.gulls * day * open * dry, realDt); g.gulls.rate(airTape);
    g.insects.set(mix.insects * dark * dry * warm, realDt); g.insects.rate(airTape);
    g.cicadas.set(mix.cicadas * clamp(Math.min(hour - 8, 18.5 - hour) / 2, 0, 1) * open * dry * warm * 0.8, realDt); g.cicadas.rate(airTape);
    g.frogs.set(mix.frogs * dark * (0.35 + 0.65 * wet) * (1 - 0.5 * heavy) * warm, realDt); g.frogs.rate(airTape);
    g.bells.set(mix.bells * day * open * (1 - storm) * 0.7, realDt); g.bells.rate(airTape);
    g.sea.set(mix.sea * (0.08 + 0.45 * open) * (1 + 0.5 * storm) * (1 - 0.8 * roof), realDt); g.sea.rate(airTape);
    g.city.set(mix.city * (0.06 + 0.5 * open) * (1 - 0.35 * night) * (1 - 0.4 * rain), realDt); g.city.rate(airTape);

    // -- other vehicles, police, helicopters --
    if (cars) { const msg = tracker.update(simDt, realDt, siren); msg[0] = tape; msg[1] = dead || st.phase === 'crash' ? 0 : 2 * chase; cars.set(msg); }
    const by = tracker.near.pass;
    g.duckE.set(1 - 0.25 * by); g.duckA.set(1 - 0.55 * by); // room for whoever goes past

    // -- mascot: four wing beats a second beside the shoulder, clearer once it goes to work --
    const pw = ctx.power || st.power, flying = pw && pw.ready && riding ? 1 : 0;
    const stroke = flying * (pw?.active ? 1.3 : 0.55), swims = MASCOT[pw?.bike] === 'tubarao';
    g.swim.set(swims ? stroke * 1.2 : 0, realDt); g.swim.rate((pw?.active ? 1.3 : 1) * (0.45 + 0.55 * tape));
    g.wings.set(swims ? 0 : stroke, realDt); g.wings.rate((pw?.active ? 1.35 : 1.05) * (0.45 + 0.55 * tape)); g.wingP.set(side * 0.55);
    if (songDue > 0 && (songDue -= realDt) <= 0) sing({ bike: pw?.bike });

    // -- space --
    m.space(roof > 0.05 ? 'irTunnel' : room, on ? (roof > 0.05 ? 1.4 * roof : ctx.quality?.mobile && room === 'irOpen' ? 0 : mix.wet * (1 + 0.7 * slow)) : 0, realDt); // unplugged with the engine off
    const vm = ctx.music.vol.motor / 8, va = ctx.music.vol.amb / 8; // the echoes follow the rider's volumes
    g.sendE.set((roof > 0.05 ? 0.8 : 0.75 * (1 - 0.55 * k) + 0.3 * slow) * vm); g.sendR.set((roof > 0.05 ? 0.4 : 0.05) * va); g.sendT.set((roof > 0.05 ? 0.8 : 0.5) * va);

    // -- slow motion and the black screen --
    g.muffleP.set(19000 * Math.pow((700 + 2000 * rest) / 19000, slow));
    if (!dead) { g.heart.p.tc = 0.12; g.heart.set(slow * slow * 0.9 * (1 - 0.86 * rest), realDt); g.heart.rate(1); }
    if (dead && st.phase !== 'crash') { dead = false; g.dyingP.set(0); g.crashP.set(1); }
    g.worldP.tc = dead ? 0.035 : 0.45;
    g.worldP.set(dead || st.phase === 'crash' ? 0 : 0.32 * (1 - 0.3 * slow));
  }

  return { update };
}
