// FLY LOW: all sound, synthesised in code. No music, no samples.
//   engine ┐
//   world loops ┼─> world ─> slow-motion low-pass ┐
//   echo send ──┘                    crash, heart ─┴─> compressor ─> limiter ─> soft clip ─> out
import { LOOPS } from './loops.js';
import { CRASH } from '../core/game.js';
import { createWorkletEngine, createLoopEngine } from './engine-node.js';

const VMAX = 117, CRANK = 0.5; // seconds of starter motor before the engine catches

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

// Crash score: stem, start on state.phaseT (seconds, for a 5.2 s cinematic), volume.
const SCORE = [['crashHit', 0, 1.25], ['crashMetal', 0.04, 0.85], ['crashGlass', 1.2, 1.35], ['crashRise', 3.4, 1.05], ['visor', 5, 3]];
const SCORE_K = CRASH.black / 5.2;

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
  const order = ['white', 'pink', 'shift', 'rumble', 'crashHit', 'visor', 'passCar', 'birds', 'insects', 'heart', 'passTruck', 'crashMetal', 'crashGlass', 'crashRise', 'horn', 'sea', 'gulls', 'city', 'dropsLight', 'dropsHeavy', 'dropsSlow', 'rainAir', 'rainRoad', 'thunderA', 'crack', 'thunderB', 'heli', 'sirenWail', 'sirenHiLo', 'sirenJapan'];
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
    stop() { // costs nothing while silent
      const i = waiting.indexOf(this);
      if (i >= 0) waiting.splice(i, 1);
      if (this.src) { this.src.stop(); this.src.disconnect(); this.src = null; }
    }
    swap(name) { if (name !== this.name) { this.name = name; this.attach() || waiting.includes(this) || waiting.push(this); } }
  }
  class Layer { // a loop with its own volume; the source only exists while it can be heard
    constructor(name, dest, tc) { const l = level(dest, tc); this.node = l.node; this.p = l.p; this.name = name; this.loop = null; this.quiet = 0; }
    set(v, dt) {
      if (v < 0.002) v = 0;
      this.p.set(v);
      if (v > 0) {
        this.quiet = 0;
        if (!this.loop) this.loop = new Loop(this.name, this.node);
        else if (this.loop.name !== this.name) this.loop.swap(this.name);
      } else if (this.loop && (this.quiet += dt) > 5) { this.loop.stop(); this.loop = null; }
    }
    rate(v) { if (this.loop) this.loop.rate.set(v); }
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
    const windLow = level(world), windBody = level(lean.node), windHiss = level(lean.node), howl = level(world, 0.3), tyre = level(world), grit = level(world), moan = level(lean.node, 0.35), spray = level(world, 0.06);
    const fLow = filter('lowpass', 150, 0.6, windLow.node), fBody = filter('bandpass', 420, 0.6, windBody.node), fHiss = filter('highpass', 2300, 0.5, windHiss.node);
    const fHowl = filter('bandpass', 420, 7, howl.node), fTyre = filter('bandpass', 260, 0.8, tyre.node), fGrit = filter('bandpass', 2600, 0.6, grit.node);
    const fMoan = filter('bandpass', 700, 11, moan.node), fSpray = filter('bandpass', 1100, 0.5, spray.node);
    const pinkIn = gain(1), whiteIn = gain(1);
    for (const f of [fLow, fBody, fHowl, fTyre, fMoan, fSpray]) pinkIn.connect(f);
    whiteIn.connect(fHiss); whiteIn.connect(fGrit);

    const loop = (name, dest, tc) => new Layer(name, dest, tc);
    const sirenLp = filter('lowpass', 3000, 0.5, world), heliLp = filter('lowpass', 2600, 0.4, world);
    const siren = loop('sirenWail', sirenLp, 0.25);
    siren.node.connect(send.node);
    const crash = gain(1, comp), dying = gain(0, crash); // the engine keeps sounding through the crash
    engineLp.connect(dying);
    g = {
      world, crash, engineGain, crashP: new Param(crash.gain, 1, 0.012), dyingP: new Param(dying.gain, 0, 0.06),
      worldP: new Param(world.gain, 0, 0.5),
      muffleP: new Param(muffle.frequency, 19000, 0.09),
      engineP: new Param(engineGain.gain, 0.5, 0.15), engineLpP: new Param(engineLp.frequency, 15000, 0.15),
      sendP: send.p, delayP: new Param(delay.delayTime, 0.21, 0.8), panP: new Param(lean.pan, 0, 0.12),
      pink: new Loop('pink', pinkIn), white: new Loop('white', whiteIn),
      windLow: windLow.p, windBody: windBody.p, windHiss: windHiss.p, howl: howl.p, tyre: tyre.p, grit: grit.p, moan: moan.p, spray: spray.p,
      moanF: new Param(fMoan.frequency, 700, 0.3), sprayF: new Param(fSpray.frequency, 1100, 0.15),
      rainAir: loop('rainAir', world, 0.5), rainRoad: loop('rainRoad', world, 0.3), dropsLight: loop('dropsLight', world, 0.4), dropsHeavy: loop('dropsHeavy', world, 0.4),
      bodyF: new Param(fBody.frequency, 420, 0.12), hissF: new Param(fHiss.frequency, 2300, 0.12), howlF: new Param(fHowl.frequency, 420, 0.4),
      tyreF: new Param(fTyre.frequency, 260, 0.12), gritF: new Param(fGrit.frequency, 2600, 0.1),
      birds: loop('birds', world, 0.6), gulls: loop('gulls', world, 0.6), sea: loop('sea', world, 0.6), city: loop('city', world, 0.6),
      insects: loop('insects', world, 0.6), rumble: loop('rumble', world, 0.03),
      heart: loop('heart', comp, 0.12), slowA: loop('dropsSlow', comp, 0.35), slowB: loop('dropsSlow', comp, 0.35), heli: loop('heli', heliLp, 0.3), heliF: new Param(heliLp.frequency, 2600, 0.3),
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
  function shot(name, dest, vol, rate, panFrom = 0, panTo = 0, sweepAt = 0, must = false) {
    if (!ac || !g || ac.state !== 'running') return;
    const b = buffer(name);
    if (!b || (voices >= 6 && !must)) return;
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
    const rate = clamp(0.7 + v / 145, 0.7, 1.7) * tape;
    shot(truck ? 'passTruck' : 'passCar', g?.world, clamp(0.7 + v / 60, 0.7, 2.6), rate, side * 0.35, side * 0.95, (truck ? 0.85 : 0.55) / rate);
    if (clock - lastHorn > 5 && Math.random() < 0.28) { lastHorn = clock; shot('horn', g?.world, 0.8, clamp(rate, 0.4, 1.1), side * 0.2, side * 0.9, 0.4 / rate); }
  }
  events.on('nearMiss', pass);
  events.on('passBy', pass);
  events.on('crash', (e) => {
    if (!g) return;
    dead = true; cue = 0; endRpm = Math.max(drive.rpm, 5200);
    g.worldP.tc = 0.035; g.worldP.set(0); // everything else is gone behind the impact
    g.crashP.set(1);
    force = clamp((e?.speed ?? 40) / 60, 0.55, 1.15);
  });

  // Light first, sound later: about 3 s per kilometre. e.distance (metres) wins over the strength guess.
  let rolls = 0, lastBolt = -9;
  function thunder(e = {}) {
    if (!g || ac.state !== 'running' || dead) return;
    const near = clamp(((Number.isFinite(e.strength) ? e.strength : 0.7) - 0.35) / 0.75, 0, 1);
    if (clock - lastBolt < 0.7 || rolls >= 3) return; // flickers of the same bolt share one thunder
    const d = Number.isFinite(e.distance) ? Math.max(60, e.distance) : (260 + 4200 * Math.pow(1 - near, 1.4)) * (0.75 + 0.5 * Math.random());
    const roll = buffer(Math.random() < clamp(1.1 - d / 3000, 0.15, 0.9) ? 'thunderA' : 'thunderB');
    if (!roll) return;
    lastBolt = clock;
    const t = ac.currentTime + d / 343, prox = 1 / (1 + d / 900);
    const air = filter('lowpass', clamp(2600000 / (d + 200), 320, 9000), 0.5, g.world); // air swallows the treble
    const play = (b, vol, rate, at) => {
      const s = ac.createBufferSource(), v = gain(vol, air);
      s.buffer = b; s.playbackRate.value = rate; s.connect(v); s.start(at);
      return s;
    };
    rolls++;
    const s = play(roll, 0.7 + 3.4 * prox, (0.82 + Math.random() * 0.3) * (0.4 + 0.6 * tape), t);
    s.onended = () => { rolls--; air.disconnect(); };
    const crack = d < 1100 && buffer('crack');
    if (crack) play(crack, 3.2 * (1 - d / 1100) + 0.5, 0.85 + Math.random() * 0.3, Math.max(ac.currentTime, t - 0.09));
  }
  events.on('lightning', thunder);

  // ---- per-frame control ----
  const mix = { ...NONE, birds: 0 };
  const drive = { rpm: 1250, load: 0, ignition: 0, crackle: 0, starter: 0, limiter: 0, tape: 1, level: 0 };
  let dead = false, cue = 0, force = 1, endRpm = 9000, slowT = 0, mixT = 0, slope = 0, gear = 1, wasThrottle = false, cutT = 0, blipT = 0, crackle = 0, launch = 0, settle = 0, prevRpm = 0, gust = 0, gustTo = 0, gustT = 0;
  let squall = 0, squallTo = 0, squallT = 0, splash = 0, stageStorm = 0;
  let sirenD = 999, sirenV = 0, sirenOn = false;

  function refreshMix(s) {
    const r = ctx.route.at(s), a = BIOMES[r.stage.biome] || NONE, b = BIOMES[r.next.biome] || NONE;
    for (let i = 0; i < KEYS.length; i++) mix[KEYS[i]] = lerp(a[KEYS[i]], b[KEYS[i]], r.blend);
    slope = clamp((ctx.road.y(s + 6) - ctx.road.y(s - 6)) / 12, -0.2, 0.2);
    stageStorm = lerp(r.stage.weather?.storm || 0, r.next.weather?.storm || 0, r.blend);
    if (!sirenOn) g.siren.name = SIRENS[r.stage.country] || 'sirenWail';
  }

  // One frame of the crash score; t = seconds since the impact. Stems follow the picture, not the clock.
  function crashFrame(t) {
    while (cue < SCORE.length && t >= SCORE[cue][1]) {
      const [name, at, vol] = SCORE[cue++];
      if (t - at < 0.25) shot(name, g.crash, vol * (name === 'visor' ? 1 : force), 1, 0, 0, 0, true);
    }
    const black = t >= 5.2;
    // the engine is dragged down with time itself, still firing, then chokes
    const fall = Math.min(1, t / 3.4);
    drive.rpm = lerp(endRpm, 900, fall * fall * (3 - 2 * fall)); drive.load = Math.max(0, 0.9 - t * 0.6);
    drive.ignition = t < 2.9 ? 1 : 0; drive.crackle = t > 0.3 && t < 2.9 ? 0.7 : 0; drive.starter = drive.limiter = 0;
    drive.tape = 0.2 + 0.8 * Math.exp(-t * 3.2);
    drive.level = t < 3.7 ? 1 : 0;
    g.dyingP.set(t < 3.7 ? 0.7 * (1 - 0.5 * fall) : 0);
    g.heart.p.tc = black ? 0.012 : 0.25;
    g.heart.set(black ? 0 : clamp((t - 0.7) / 1.6, 0, 1) * (0.5 + 0.09 * t), 0); g.heart.rate(0.8 + 0.06 * t);
    if (black) g.crashP.set(0);
  }

  function update(_, simDt, realDt) {
    clock += realDt;
    if (!g || ac.state !== 'running') return;
    const st = ctx.state, w = ctx.weather, slow = st.slowmo || 0, riding = st.phase === 'riding', starting = st.phase === 'starting';
    const v = riding ? st.speed : 0, k = clamp(v / VMAX, 0, 1), k2 = k * k;
    tape = lerp(1, 0.44, slow);
    // slow motion has no time limit: after the plunge it settles into something calm to stay in
    slowT = slow > 0.5 ? slowT + realDt : Math.max(0, slowT - realDt * 4);
    const calmK = clamp((slowT - 1.2) / 5, 0, 1), rest = slow * calmK * calmK * (3 - 2 * calmK), airTape = lerp(1, 0.62, slow);
    const mechDt = Math.max(simDt, realDt * 0.4); // shifts and pops stretch, but not eight times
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
    cutT -= mechDt; blipT -= mechDt;
    if (wasThrottle && !th && st.rpm > 0.4) crackle = 1;
    if (th && cutT < 0) crackle *= Math.exp(-realDt * 12); else crackle *= Math.exp(-mechDt * 1.5);
    if (st.rpm < 0.3) crackle *= 0.9;
    wasThrottle = th;
    // the clutch slips off the line, so the launch screams before the bike catches up with its revs
    launch += ((th && riding && st.gear === 1 ? 0.46 : 0) - launch) * Math.min(1, realDt * (th ? 9 : 5));
    const r = Math.max(st.rpm, launch);
    settle = clamp(settle + (Math.abs(r - prevRpm) < 0.0025 ? realDt / 14 : -realDt / 1.2), 0, 1);
    prevRpm = r;
    drive.rpm = starting && !on ? 260 : on ? 1250 + clamp((r - 0.18) / 0.8, 0, 1) * 12900 * (1 + gust * 0.008) : 260; // headwind keeps the note alive
    drive.load = th ? clamp(0.86 + slope * 1.2 - settle * 0.16, 0.5, 1) : blipT > 0 ? 0.55 : starting && on && st.phaseT < 0.85 ? 0.6 : 0;
    drive.ignition = on && cutT <= 0 ? 1 : 0;
    drive.crackle = crackle < 0.02 ? 0 : crackle;
    drive.starter = starting && !on ? 1 : 0;
    drive.limiter = th && st.gear < 6 && r > 0.955 ? 1 : 0;
    drive.tape = lerp(1, 0.3, slow); // a deep, slow purr
    drive.level = on || starting ? 1 : 0;
    if (dead) crashFrame(st.phaseT / SCORE_K);
    if (engine) engine.set(drive);
    g.engineP.set(0.95 * (1 - 0.3 * settle) * (1 - 0.18 * k2) * (1 - 0.2 * slow - 0.42 * rest)); // rests the ear on long flat-out stretches
    g.engineLpP.set(lerp(15000, 8500, k) * (1 - 0.35 * mix.hush));
    g.sendP.set(mix.echo * (1 - 0.6 * k)); g.delayP.set(mix.delay);

    // -- wind: helmet buffeting (fast) riding on storm squalls (slow) --
    const rain = clamp(w.rain || 0, 0, 1), wet = clamp(w.wetness || 0, 0, 1), storm = clamp(w.storm ?? stageStorm * rain, 0, 1);
    gustT -= simDt; squallT -= simDt;
    if (gustT <= 0) { gustT = 0.12 + Math.random() * 0.5; gustTo = Math.random() * 2 - 1; }
    if (squallT <= 0) { squallT = 1.2 + Math.random() * 4.5; squallTo = Math.random() < 0.55 ? 0.55 + 0.45 * Math.random() : Math.random() * 0.25; }
    gust += (gustTo - gust) * Math.min(1, simDt * 6);
    squall += (squallTo - squall) * Math.min(1, simDt * (squallTo > squall ? 1.6 : 0.6)); // hits fast, lets go slowly
    const blow = storm * squall, tuck = ctx.tuck || 0; // behind the screen the hiss drops and the low roar grows
    const buffet = 1 + gust * (0.14 + 0.16 * k + 0.12 * blow), duck = 1 - 0.45 * slow - 0.25 * rest, calm = 0.05 + 0.1 * mix.howl;
    g.pink.rate.set(tape); g.white.rate.set(tape);
    g.windLow.set((calm + 1.35 * k2 * (1 + 0.15 * tuck) + 0.75 * blow) * buffet * duck);
    g.windBody.set((0.02 + 2.05 * k2 * (1 - 0.2 * tuck) + 0.8 * blow + 0.12 * storm) * buffet * duck);
    g.windHiss.set((0.5 * k2 * k * (1 - 0.25 * tuck) + 0.05 * blow) * (1 - 0.3 * gust) * duck);
    g.bodyF.set(260 + 950 * k + 90 * gust + 240 * blow); g.hissF.set(3400 - 1500 * k);
    g.panP.set(clamp(st.lean * 0.45 + gust * (0.1 * k + 0.25 * storm), -0.6, 0.6));
    // open-country howl when slow, helmet whistle when fast
    g.howl.set(mix.howl * (1.1 + 0.5 * gust) * (1 - 0.75 * k) + (0.55 * k2 * k + 1.5 * blow * (1 - 0.4 * k)) * duck);
    g.howlF.set(340 + 130 * gust + 950 * k + 160 * blow);
    g.moan.set(blow * blow * 2.2 * (1 - 0.45 * k) * duck); g.moanF.set(560 + 520 * squall + 60 * gust); // wires and signs singing in the squall

    // -- tyres and surface --
    const off = riding && st.offroad ? 1 : 0, roll = Math.min(1, v / 58) * (1 - 0.7 * slow);
    g.tyre.set(roll * (1.5 - 0.5 * mix.hush) * (1 + off * 0.8) * (1 - 0.35 * wet)); g.tyreF.set(170 + 540 * k);
    // water: hiss of the tread, heavier spray under the bike, and now and then a puddle
    const water = wet * (1 - 0.5 * mix.hush);
    if (water > 0.45 && v > 12 && Math.random() < simDt * 1.1 * (0.4 + rain)) splash = 0.6 + 0.6 * Math.random();
    splash *= Math.exp(-simDt * 7);
    g.grit.set(roll * (0.03 + water * (0.62 + 0.1 * gust + 0.7 * splash) + 0.75 * off * (1 + 0.5 * gust)));
    g.gritF.set(off ? 1500 : 3000 + 1700 * k);
    g.spray.set(roll * water * (0.75 + 0.75 * k + 0.12 * gust + 1.6 * splash)); g.sprayF.set(750 + 900 * k - 250 * splash);
    g.rumble.set(off * Math.min(1, v / 9) * 0.95, realDt); g.rumble.rate(clamp(v / 35, 0.2, 2.2) * tape);

    // -- rain: around the rider, on the tarmac, on the helmet and screen --
    const heavy = rain * rain, sheet = (1 + 0.3 * (squall - 0.4) * storm) * (1 - 0.94 * slow);
    g.rainAir.set((0.18 * rain + 0.5 * heavy) * sheet * (1 + 0.25 * k), realDt); g.rainAir.rate((0.92 + 0.12 * rain) * tape);
    g.rainRoad.set((0.15 * rain + 0.6 * heavy) * sheet * (1 - 0.45 * k), realDt); g.rainRoad.rate(tape);
    // the faster you ride into it, the harder and denser it hits
    const strike = (1.15 + 1.4 * k) * sheet, dense = clamp((rain - 0.15) / 0.5 + k * 0.5, 0, 1);
    g.dropsLight.set(rain > 0.01 ? (0.35 + 0.65 * rain) * (1 - dense) * strike : 0, realDt); g.dropsLight.rate((1 + 0.5 * k) * tape);
    g.dropsHeavy.set(rain * dense * strike * 1.15, realDt); g.dropsHeavy.rate((0.95 + 0.6 * k) * tape);

    // in slow motion the downpour comes apart into single drops, close to the ear; two unequal
    // speeds of the same loop never line up, so it does not repeat audibly
    const plop = slow * slow * Math.sqrt(rain);
    g.slowA.set(plop * 1.3, realDt); g.slowA.rate(1); g.slowB.set(plop * rain * 0.85, realDt); g.slowB.rate(0.77);

    // -- ambience: clear when standing still, swept away by speed, back again in slow motion --
    const open = 0.55 * Math.max(1 - 0.88 * Math.min(1, v / 40), 0.6 * slow + 0.35 * rest), night = ctx.night || 0;
    const hour = ((st.clock || 0) % 24 + 24) % 24, dry = (1 - rain) * (1 - rain) * (1 - storm), chase = 1 - 0.75 * rest;
    const dawn = clamp(1 - Math.abs(hour - 6) / 1.9, 0, 1), day = clamp(Math.min(hour - 4.4, 19 - hour), 0, 1);
    g.birds.set(mix.birds * (0.45 * day + 0.95 * dawn) * open * dry, realDt); g.birds.rate(airTape);
    g.gulls.set(mix.gulls * day * open * dry, realDt); g.gulls.rate(airTape);
    g.insects.set(mix.insects * Math.max(night, 0.08) * (1 - 0.75 * dawn) * open * dry, realDt); g.insects.rate(airTape);
    g.sea.set(mix.sea * (0.2 + 0.65 * open) * (1 + 0.5 * storm), realDt); g.sea.rate(airTape);
    g.city.set(mix.city * (0.18 + 0.7 * open) * (1 - 0.35 * night) * (1 - 0.4 * rain), realDt); g.city.rate(airTape);

    // -- police --
    const po = ctx.police, d = Number.isFinite(po.distance) ? Math.max(1, Math.abs(po.distance)) : 999;
    const active = !!po.active && d < 600;
    if (active && !sirenOn) { sirenD = d; sirenV = 0; }
    sirenOn = active;
    const vd = simDt > 1e-4 ? (d - sirenD) / simDt : 0;
    sirenD = d;
    if (Math.abs(vd) < 130) sirenV += (vd - sirenV) * Math.min(1, realDt * 4);
    g.siren.set(active ? 1.7 / (1 + Math.pow(d / 16, 1.25)) * chase : 0, realDt);
    g.siren.rate(clamp(343 / (343 + sirenV), 0.74, 1.4) * tape);
    g.sirenF.set(clamp(5200 / (1 + d / 45), 500, 5200));
    const h = clamp(po.heli || 0, 0, 1);
    g.heli.set(h * h * 1.4 * chase, realDt); g.heliF.set(500 + 2600 * h); g.heli.rate((1 + 0.02 * gust) * tape);

    // -- slow motion and the black screen --
    g.muffleP.set(19000 * Math.pow((620 + 2000 * rest) / 19000, slow));
    if (!dead) { g.heart.p.tc = 0.12; g.heart.set(slow * slow * 0.9 * (1 - 0.86 * rest), realDt); g.heart.rate(1); }
    if (dead && st.phase !== 'crash') { dead = false; g.dyingP.set(0); g.crashP.set(1); }
    g.worldP.tc = dead ? 0.035 : 0.45;
    g.worldP.set(dead || st.phase === 'crash' ? 0 : 0.6 * (1 - 0.45 * slow));
  }

  return { update };
}
