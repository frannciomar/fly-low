// Finds the vehicles around the rider for the traffic voices, by reading (never writing) the instanced
// meshes that the traffic module draws. Keeps each vehicle in one slot while it is near and measures its speed.
import { SLOTS, STRIDE, KIND, SIREN } from './traffic-dsp.js';

const kindOf = (n) => (/trailer|debris|part|glass/i.test(n) ? 0 : /helinews/i.test(n) ? KIND.heliNews : /heli/i.test(n) ? KIND.heli : /police|cop/i.test(n) ? (/moto|bike/i.test(n) ? KIND.policeMoto : KIND.police) : /truck|tractor|bus/i.test(n) ? KIND.truck : /moto/i.test(n) ? KIND.moto : /van/i.test(n) ? KIND.van : KIND.car);
const RANGE = [0, [0, 4], [0, 4], [0, 4], [0, 4], [4, 8], [8, 10], [8, 10], [4, 8]]; // slots each kind may use
const REACH = [0, 95, 95, 130, 110, 420, 600, 600, 420];

export function createTracker(ctx) {
  const slots = Array.from({ length: SLOTS }, () => ({ mesh: null, kind: 0, x: 0, y: 0, z: 0, vz: 0, vs: 0, age: 0, seen: false, horn: 0, asked: false, own: 0 }));
  let meshes = [], look = 0;
  const isCop = (k) => k === KIND.police || k === KIND.policeMoto;
  const near = { pass: 0, passed: [] }; // 0..1: something is going by right now; passed: who crossed the rider's shoulder in this frame
  const EMPTY = new Float32Array(2 + SLOTS * STRIDE);

  function take(mesh, kind, x, y, z, realDt, simDt) {
    const [a, b] = RANGE[kind];
    let best = null, cost = 1e9;
    for (let i = a; i < b; i++) {
      const s = slots[i];
      if (s.mesh !== mesh || s.seen) continue;
      const e = Math.abs(s.z + s.vz * realDt - z), lim = s.age ? 3 + Math.abs(s.vz) * realDt * 0.7 : 13;
      if (e < lim && Math.abs(s.x - x) < 2.5 + (kind === KIND.heli || kind === KIND.heliNews ? 6 : 0) && e < cost) { cost = e; best = s; }
    }
    if (best) {
      const s = best, dz = z - s.z;
      if (realDt > 1e-4) { const v = dz / realDt, k = s.age < 2 ? 1 : 0.35; s.vz += (v - s.vz) * k; if (simDt > 1e-5) s.vs += (Math.max(-240, Math.min(240, dz / simDt)) - s.vs) * k; }
      if (s.z < 0 && z >= 0 && s.age > 1 && kind !== KIND.heli && kind !== KIND.heliNews && near.passed.length < 3) near.passed.push({ x, speed: Math.abs(s.vs), big: kind === KIND.truck ? 1 : kind === KIND.van ? 0.5 : kind === KIND.moto || kind === KIND.policeMoto ? -0.5 : 0 });
      s.x = x; s.y = y; s.z = z; s.age++; s.seen = true;
      return;
    }
    // a newcomer: free slot, or the place of something farther away
    let slot = null, far = Math.abs(z);
    for (let i = a; i < b; i++) { const s = slots[i]; if (!s.mesh) { slot = s; break; } if (!s.seen && !slot) slot = s; else if (Math.abs(s.z) > far + 25) { far = Math.abs(s.z); slot = s; } }
    if (slot) Object.assign(slot, { mesh, kind, x, y, z, vz: 0, vs: 0, age: 0, seen: true, horn: 0, asked: false, down: false });
  }

  function update(simDt, realDt, siren) {
    const { scene, rig, state, police } = ctx;
    if ((look -= realDt) <= 0) {
      look = meshes.length ? 5 : 1;
      meshes = (scene?.children || []).filter((m) => /^traffic-/.test(m.name || '') && m.instanceMatrix && kindOf(m.name)).map((m) => ({ m, kind: kindOf(m.name) }));
    }
    for (const s of slots) s.seen = false;
    near.passed.length = 0;
    const ex = rig?.position.x || 0, ey = (rig?.position.y || 0) - 1;
    let cops = 0;
    for (const e of meshes) {
      const { m, kind } = e, a = m.instanceMatrix.array;
      if (!m.visible) continue;
      for (let i = 0; i < m.count; i++) {
        const o = i * 16, z = a[o + 14];
        if (Math.abs(z) > REACH[kind]) continue;
        if (isCop(kind)) cops++;
        take(m, kind, a[o + 12] - ex, a[o + 13] - ey, z, realDt, simDt);
      }
    }
    // a chase the meshes do not show: keep at least the siren
    if (police?.active && !cops && !meshes.some((e) => isCop(e.kind)) && Math.abs(police.distance) < 420) take(police, KIND.police, 0.5, 0, police.distance, realDt, simDt);

    // two sirens are a chase, five are noise: only the nearest pair sounds
    let s1 = null, s2 = null;
    for (const s of slots) if (s.seen && isCop(s.kind) && !s.down) { if (!s1 || Math.abs(s.z) < Math.abs(s1.z)) { s2 = s1; s1 = s; } else if (!s2 || Math.abs(s.z) < Math.abs(s2.z)) s2 = s; }
    const msg = EMPTY.slice();
    near.pass = 0;
    for (let i = 0; i < SLOTS; i++) {
      const s = slots[i];
      if (!s.seen) { s.mesh = null; s.kind = 0; s.age = 0; continue; }
      if (s.age < 1) continue; // speed still unknown
      const own = state.speed - s.vs; // negative: coming towards us
      if (s.kind < 5) {
        near.pass = Math.max(near.pass, Math.exp(-Math.abs(s.z) / 9) * Math.min(1, Math.abs(s.vs) / 60) * (Math.abs(s.x) < 6 ? 1 : 0.3));
        // a driver who finds the bike in his lane leans on the horn until it is past
        const eta = s.vs > 5 ? -s.z / s.vs : 9;
        if (own < -5 && !s.asked && eta > 0.4 && eta < 2.1 && Math.abs(s.x) < 1.9) { s.asked = true; s.horn = 9; }
        if (s.horn > 0) { s.horn -= simDt; if (s.horn > 1 && (s.z > 0 || Math.abs(s.x) > 2.9)) s.horn = 0.35; }
      }
      const o = 2 + i * STRIDE;
      msg[o] = s.kind; msg[o + 1] = s.x; msg[o + 2] = s.y; msg[o + 3] = s.z; msg[o + 4] = s.vz; msg[o + 5] = s.vs; msg[o + 6] = Math.min(75, Math.abs(own));
      msg[o + 7] = s.horn > 0 ? 1 : 0; msg[o + 8] = (s === s1 || s === s2) && police?.active ? siren : SIREN.off;
    }
    return msg;
  }
  // somebody was nearly touched: sometimes he answers
  function protest() {
    let best = null;
    for (const s of slots) if (s.mesh && s.kind < 5 && (!best || Math.abs(s.z) < Math.abs(best.z))) best = s;
    if (best && best.horn <= 0) best.horn = 0.25 + Math.random() * 0.6;
  }
  // a police vehicle has just been wrecked: its siren dies with it
  function wrecked(kind, distance) {
    let best = null;
    for (const s of slots) if (s.mesh && isCop(s.kind) && !s.down && (!best || Math.abs(Math.abs(s.z) - distance) < Math.abs(Math.abs(best.z) - distance))) best = s;
    if (best) best.down = true;
    return best;
  }
  return { update, protest, wrecked, near, slots };
}
