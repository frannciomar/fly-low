// Renders sounds in a Web Worker, one at a time, only when asked for: the picture never stutters and
// memory holds only what the current place needs. Falls back to small slices on the main thread.
export function createBakery(onDone) {
  const asked = new Set(), queue = [];
  let worker = null, busy = null, local = null, alive = false;

  async function next() {
    if (busy || !queue.length) return;
    busy = queue.shift();
    if (worker) { worker.postMessage(busy); return; }
    const name = busy;
    await new Promise((r) => setTimeout(r, 6));
    try { local ||= await import('./loops.js'); finish(name, local.bake(name)); }
    catch (e) { console.error('[audio] bake', name, e); finish(name, null); }
  }
  function finish(name, sound) { busy = null; if (sound) onDone(name, sound); next(); }
  function fallback() { // no module workers here
    if (!worker) return;
    worker.terminate(); worker = null;
    if (busy) { queue.unshift(busy); busy = null; }
    next();
  }
  try {
    worker = new Worker(new URL('./bake-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      alive = true;
      if (data.name) { if (data.error) console.error('[audio] bake', data.name, data.error); finish(data.name, data.s); }
    };
    worker.onerror = (e) => { e.preventDefault?.(); fallback(); };
    setTimeout(() => { if (!alive) fallback(); }, 6000);
  } catch { worker = null; }

  return {
    ask(name, urgent = true) {
      if (asked.has(name)) return;
      asked.add(name);
      if (urgent) queue.unshift(name); else queue.push(name);
      next();
    },
    forget(name) { asked.delete(name); },
  };
}
