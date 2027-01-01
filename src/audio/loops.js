// Catalogue of every baked sound (seamless loops, one-shots and impulse responses).
// Pure math, no WebAudio: bake-worker.js renders each one the first time the game needs it.
import { reseed } from './synth.js';
import { ENGINE_SOUNDS } from './sounds-engine.js';
import { RIDE } from './sounds-ride.js';
import { WORLD, SPACES } from './sounds-world.js';
import { CRASH_SOUNDS } from './sounds-crash.js';
import { POWER_SOUNDS } from './sounds-power.js';

export const LOOPS = { ...ENGINE_SOUNDS, ...RIDE, ...WORLD, ...CRASH_SOUNDS, ...POWER_SOUNDS, ...SPACES };
export function bake(name) { reseed(name); return LOOPS[name](); } // same sound whatever the order
