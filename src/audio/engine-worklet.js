import { EngineDSP } from './engine-dsp.js';

const NAMES = ['rpm', 'load', 'ignition', 'crackle', 'starter', 'limiter', 'tape', 'level'];

class EngineProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return NAMES.map((name) => ({ name, defaultValue: name === 'tape' ? 1 : name === 'rpm' ? 1250 : 0, minValue: 0, maxValue: 20000, automationRate: 'k-rate' }));
  }
  constructor() { super(); this.dsp = new EngineDSP(sampleRate, 3); }
  process(_, outputs, params) {
    const out = outputs[0], d = this.dsp;
    d.rpm = params.rpm[0]; d.load = params.load[0]; d.ignition = params.ignition[0]; d.crackle = params.crackle[0];
    d.starter = params.starter[0]; d.limiter = params.limiter[0]; d.tape = params.tape[0]; d.level = params.level[0];
    // fully silent: leave the zero-filled output alone and save the battery
    if (d.level === 0 && d.sLevel < 1e-4) return true;
    d.render(out[0], out[1], out[0].length);
    return true;
  }
}
registerProcessor('fly-low-engine', EngineProcessor);
