// Two interchangeable engine voices with the same interface: { out, set(drive) }.
// Worklet: runs EngineDSP live. Fallback (no AudioWorklet, e.g. plain http): the same DSP is baked
// into loops at several revs and crossfaded.
import { EngineDSP, ENGINE_PARAMS, BIKES, BIKE_LIST } from './engine-dsp.js';
import { TrafficDSP } from './traffic-dsp.js';

const WORKLET_URL = new URL('./engine-worklet.js', import.meta.url);

export async function createWorkletEngine(ac) {
  if (!ac.audioWorklet || typeof AudioWorkletNode === 'undefined') throw new Error('AudioWorklet unavailable');
  await ac.audioWorklet.addModule(WORKLET_URL.href);
  const node = new AudioWorkletNode(ac, 'fly-low-engine', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
  const P = ENGINE_PARAMS.map((name) => ({ name, p: node.parameters.get(name), last: NaN }));
  return {
    out: node, node,
    set(e) { // the DSP smooths its inputs, plain writes are click-free
      for (const q of P) { const v = e[q.name]; if (v !== q.last) { q.last = v; q.p.value = v; } }
    },
  };
}

// Traffic, sirens and helicopters: same worklet file. Without AudioWorklet the (light) DSP runs on the main thread.
export function createTrafficNode(ac, worklet) {
  if (worklet) {
    const node = new AudioWorkletNode(ac, 'fly-low-traffic', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    return { out: node, set: (m) => node.port.postMessage(m) };
  }
  const node = ac.createScriptProcessor(2048, 0, 2), dsp = new TrafficDSP(ac.sampleRate);
  node.onaudioprocess = ({ outputBuffer: b }) => { const l = b.getChannelData(0), r = b.getChannelData(1); l.fill(0); r.fill(0); dsp.render(l, r, l.length); };
  return { out: node, set: (m) => dsp.set(m) };
}

const BASE = [0, 0.17, 0.4, 0.65, 0.93]; // of the rev range of each bike

function bake(rpm, load, kind, bike) {
  const rate = 32000, d = new EngineDSP(rate, 5 + rpm, bike);
  d.rpm = d.sRpm = rpm; d.load = d.sLoad = load; d.level = d.sLevel = 1;
  d.ignition = kind === 'crank' ? 0 : 1; d.starter = d.sStart = kind === 'crank' ? 1 : 0; d.crackle = kind === 'pops' ? 1 : 0;
  const cycle = 120 / rpm, n = Math.round(Math.round(0.9 / cycle) * cycle * rate), fade = 1600;
  const l = new Float32Array(n + fade), r = new Float32Array(n + fade);
  d.render(new Float32Array(9600), null, 9600);
  d.render(l, r, n + fade);
  for (const x of [l, r]) for (let i = 0; i < fade; i++) { const u = i / fade; x[i] = x[i] * u + x[n + i] * (1 - u); }
  return { rate, ch: [l.subarray(0, n), r.subarray(0, n)] };
}

export async function createLoopEngine(ac, startLoop, pause, first = 0) {
  const out = ac.createGain();
  let voices = [], base = [], fitted = -1, building = false;
  async function build(bike) { // one bike at a time; the old one plays on until the new one is ready
    building = true;
    const P = BIKES[BIKE_LIST[bike]], list = [], revs = BASE.map((u) => Math.round(P.idle + (P.max - P.idle) * u));
    const add = async (rpm, load, kind) => {
      const g = ac.createGain(); g.gain.value = 0; g.connect(out);
      const src = startLoop(bake(rpm, load, kind, bike), g);
      list.push({ rpm, load, kind, node: g, src, g: g.gain, rate: src.playbackRate, lg: 0, lr: 1 });
      await pause();
    };
    for (const b of revs) { await add(b, 0, 'run'); await add(b, 1, 'run'); }
    await add(260, 0, 'crank'); await add(revs[2], 0, 'pops');
    const old = voices, t = ac.currentTime;
    for (const v of old) { v.g.setTargetAtTime(0, t, 0.03); v.src.stop(t + 0.3); v.src.onended = () => v.node.disconnect(); }
    voices = list; base = revs; fitted = bike; building = false;
  }
  await build(first);
  let rpm = 1250, load = 0;
  return {
    out,
    set(e) {
      const t = ac.currentTime, BASE = base;
      if (e.bike !== fitted && !building) build(e.bike);
      rpm += (e.rpm - rpm) * 0.4; load += (e.load - load) * 0.4;
      let hi = 1; while (hi < BASE.length - 1 && rpm > BASE[hi]) hi++;
      const u = Math.min(1, Math.max(0, (rpm - BASE[hi - 1]) / (BASE[hi] - BASE[hi - 1])));
      for (let i = 0; i < voices.length; i++) {
        const v = voices[i];
        let g;
        if (v.kind === 'crank') g = e.starter;
        else if (v.kind === 'pops') g = e.ignition * Math.max(e.crackle, e.limiter * 0.5) * 0.9;
        else {
          const w = v.rpm === BASE[hi] ? u : v.rpm === BASE[hi - 1] ? 1 - u : 0;
          g = Math.sqrt(w * (v.load ? load : 1 - load)) * (0.15 + 0.85 * e.ignition);
        }
        g *= e.level;
        const r = (v.kind === 'crank' ? 1 : Math.min(3, Math.max(0.3, rpm / v.rpm))) * e.tape;
        if (Math.abs(g - v.lg) > 0.002 || (g === 0 && v.lg !== 0)) { v.lg = g; v.g.setTargetAtTime(g, t, 0.02); }
        if (Math.abs(r - v.lr) > 0.002) { v.lr = r; v.rate.setTargetAtTime(r, t, 0.02); }
      }
    },
  };
}
