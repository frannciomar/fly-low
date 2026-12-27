import { bake } from './loops.js';
self.onmessage = ({ data: name }) => {
  try { const s = bake(name); self.postMessage({ name, s }, [...new Set(s.ch.map((d) => d.buffer))]); }
  catch (e) { self.postMessage({ name, error: String(e && e.stack || e) }); }
};
self.postMessage({ ready: true });
