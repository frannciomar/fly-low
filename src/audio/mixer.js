// The desk: buses, one shared reverb per place, ducking and the master chain.
//   engine ─ eq ─ duck ┐
//   wind, road, rain ──┤
//   traffic, sirens ───┼─> world ─> slow-motion low-pass ┐
//   ambience ──────────┤                                 ├─> cut ─> (+ bass harmonics) ─> glue ─> limiter ─> soft clip
//   sends ─> space A/B ┘            crash, heart, hands ─┘
export function createMixer(ac, { mobile, impulse }) {
  const gain = (v, dest) => { const n = ac.createGain(); n.gain.value = v; if (dest) n.connect(dest); return n; };
  const filter = (type, f, q, dest, db) => { const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; if (db) n.gain.value = db; if (dest) n.connect(dest); return n; };
  const shaper = (fn, dest, over) => { const n = ac.createWaveShaper(), c = new Float32Array(2049); for (let i = 0; i < 2049; i++) c[i] = fn(i / 1024 - 1); n.curve = c; if (over) n.oversample = over; n.connect(dest); return n; };
  const compress = (threshold, ratio, knee, attack, release, dest) => {
    const c = ac.createDynamicsCompressor();
    c.threshold.value = threshold; c.ratio.value = ratio; c.knee.value = knee; c.attack.value = attack; c.release.value = release; c.connect(dest);
    return c;
  };

  // ---- master ----
  // linear up to -3 dB, then bends: whatever the limiter lets through can never square off
  const clip = shaper((x) => { const a = Math.abs(x); return Math.sign(x) * (a < 0.68 ? a : 0.68 + 0.24 * Math.tanh((a - 0.68) / 0.24)); }, ac.destination, '2x');
  const post = gain(0.8, clip); // undoes the automatic make-up gain of the two compressors
  const limiter = compress(-4, 20, 2, 0.001, 0.09, post);
  const glue = compress(-13, 2, 10, 0.015, 0.25, limiter);
  const air = filter('highshelf', 7500, 0.7, glue, -1.5);
  const harsh = filter('peaking', 3100, 0.9, air, mobile ? -2.5 : -1.5); // where the ear tires first
  const low = filter('lowshelf', 95, 0.7, harsh, mobile ? -5 : 0); // energy a phone cannot play only feeds the limiter
  const pre = filter('highpass', mobile ? 42 : 26, 0.7, low);
  // small speakers: the ear rebuilds a missing bass note from its harmonics
  const exOut = gain(mobile ? 0.55 : 0.2, harsh), exHi = filter('highpass', 190, 0.7, exOut), exLo = filter('lowpass', 900, 0.6, exHi);
  const bend = shaper((x) => Math.tanh(3.2 * x + 0.5) - Math.tanh(0.5), exLo);
  const exIn = filter('lowpass', 165, 0.7, bend); pre.connect(exIn);

  // ---- buses ----
  const muffle = filter('lowpass', 19000, 0.5, pre);
  const world = gain(0, muffle);
  const ambVol = gain(1, world); // the rider's own volume for everything around the bike
  const duckEngine = gain(1, world), duckAir = gain(1, ambVol); // boltE, boltA: thunder pushes everything back
  const boltE = gain(1, duckEngine), boltA = gain(1, duckAir);
  const engineLp = filter('lowpass', 15000, 0.4, boltE);
  const engineEq = filter('peaking', 260, 0.8, engineLp, 3);
  const engineVol = gain(1, engineEq); // and for the engine
  const engine = gain(0, engineVol);
  // the engine leads: everything around it sits underneath
  const airBus = gain(0.68, boltA), road = gain(0.62, boltA), traffic = gain(0.55, ambVol), ambience = gain(1.8, boltA);

  // ---- space: two convolvers, cross-faded when the place changes, unplugged while silent ----
  const send = gain(1), sendEngine = gain(0, send), sendRoad = gain(0, send), sendTraffic = gain(0, send);
  engineLp.connect(sendEngine); road.connect(sendRoad); airBus.connect(sendRoad); traffic.connect(sendTraffic);
  const rooms = [0, 1].map(() => { const out = gain(0, world), node = ac.createConvolver(); node.connect(out); return { node, out, name: '', on: false, want: 0, idle: 9 }; });
  let current = rooms[0];
  function space(name, wet, dt) {
    if (name !== current.name) {
      const other = current === rooms[0] ? rooms[1] : rooms[0];
      const b = (other.name === name || other.idle > 1.2) && impulse(name); // wait for its tail before reusing it
      if (b) { if (other.name !== name) { other.node.buffer = b; other.name = name; } current.want = 0; current.out.gain.setTargetAtTime(0, ac.currentTime, 0.35); current = other; }
    }
    for (const r of rooms) {
      const w = r === current && r.name ? wet : 0;
      if (w > 0 && !r.on) { send.connect(r.node); r.on = true; }
      if (Math.abs(w - r.want) > 0.004 || (w === 0 && r.want)) { r.want = w; r.out.gain.setTargetAtTime(w, ac.currentTime, 0.14); }
      r.idle = w > 0 ? 0 : r.idle + dt;
      if (r.on && r.idle > 3) { send.disconnect(r.node); r.on = false; }
    }
  }
  function thunderDuck(at, depth) {
    for (const g of [boltE.gain, boltA.gain]) { g.setTargetAtTime(1 - depth, at, 0.03); g.setTargetAtTime(1, at + 0.5, 0.7); }
  }
  return { gain, filter, pre, world, muffle, engineVol, ambVol, engine, engineLp, duckEngine, duckAir, airBus, road, traffic, ambience, sendEngine, sendRoad, sendTraffic, space, thunderDuck };
}
