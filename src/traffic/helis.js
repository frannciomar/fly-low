// Police and TV helicopters. They fly in rider-relative road coordinates so they stay inside the narrow portrait view.
import * as THREE from 'three';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
let covered = () => false, spans = () => null; // roads under rock or decks: from the world module when it offers them
import('../world/biomes.js').then((m) => { if (m.tunnelSpan) covered = (id, s) => !!m.tunnelSpan(id, s, 30); }).catch(() => {});
import('../world/spans.js').then((m) => { if (m.spansAt) spans = m.spansAt; }).catch(() => {});
export const inTunnel = (id, s) => covered(id, s);
const METRO = new Set(['metro_ny', 'paris', 'japan', 'coast_rio']);
const _f = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _t = new THREE.Vector3(), _u = new THREE.Vector3(0, 0, -1);

function craft(kind) {
  return { kind, active: false, leaving: false, t: 0, life: 0, side: 1, rel: 0, lat: 0, h: 0, vr: 0, vl: 0, vh: 0, yaw: 0, pitch: 0, bank: 0, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), dist: 999, vis: 1, gone: false };
}

export function createHelis(ctx, effects) {
  const { road, route, state } = ctx;
  const cop = craft('police'), tv = craft('news');
  let tvWait = 48, spot = 0, seq = 0;
  const beam = { on: 0, x: 0, y: 0, z: 0 };

  function launch(h, side, rel, lat, height, life) {
    Object.assign(h, { active: true, leaving: false, t: 0, life, side, rel, lat: side * lat, h: height, vr: 0, vl: 0, vh: 0, yaw: 0, pitch: -0.1, bank: 0, vis: 1, gone: false });
  }
  const spring = (h, p, v, to, w, max, dt) => { const a = (to - h[p]) * w * w - 2 * w * h[v]; h[v] = clamp(h[v] + a * dt, -max, max); h[p] += h[v] * dt; };

  function fly(h, dt, real) {
    if (!h.active) return;
    if (h.gone && (h.vis -= real * 1.1) <= 0) { h.active = false; return; }
    h.t += dt;
    if (h.t > h.life) h.leaving = true;
    const city = METRO.has(route.at(state.s + 60).stage.biome), t = h.t;
    let rel, lat, up, w = 0.75;
    if (h.leaving) { rel = 330; lat = h.side * 60; up = 95; w = 0.42; if (h.rel > 230 || h.h > 80) { h.active = false; return; } }
    else if (h.kind === 'police') { // overhead pass, then holds ahead, crossing the road from time to time
      const a = city ? 6 : 12;
      rel = 62 + Math.sin(t * 0.31) * 14; lat = Math.sin(t * 0.23 + h.side) * a; up = (city ? 21 : 18) + Math.sin(t * 0.4) * 3;
    } else { // camera ship: low and to the side, looking back at the rider
      const a = city ? 8 : 14;
      rel = 50 + Math.sin(t * 0.27) * 10; lat = h.side * (a + Math.sin(t * 0.5) * 2.5); up = (city ? 17 : 12) + Math.sin(t * 0.35) * 2.5;
    }
    // a tunnel ahead: it climbs away over the mountain and waits for the rider on the other side; decks over the avenue are flown over
    const id = route.at(state.s + Math.max(0, h.rel)).stage.biome, here = state.s + h.rel, roof = covered(id, here) || covered(id, here + 110) || covered(id, state.s) || covered(id, state.s + 60);
    h.roof = roof; if (roof) up = 78; else for (let k = -1; k < 3; k++) if (spans(id, Math.floor(here / 96) + k)?.length) up = Math.max(up, 27);
    if (!h.gone) h.vis = clamp(h.vis + (roof && h.h > 24 ? -real : real) * 1.2, 0, 1);
    spring(h, 'rel', 'vr', rel, w, 45, dt); spring(h, 'lat', 'vl', lat, w, 22, dt); spring(h, 'h', 'vh', up, h.roof ? 1.3 : w, h.roof ? 38 : 18, dt);
    const s = state.s + h.rel;
    // smoothed path: a helicopter does not follow every kink, but it must clear the hill below
    const x = (road.x(s - 28) + road.x(s) * 2 + road.x(s + 28)) / 4, y = Math.max(road.y(s), (road.y(s - 45) + road.y(s + 45)) / 2);
    h.pos.set(x + h.lat, y + h.h, -h.rel);
    // clearance over the riding surface under it is guaranteed by h.h >= 10 once in station
    const head = -Math.atan(road.dx(s)), k = clamp(state.speed / 70, 0, 1);
    let yaw = head;
    if (h.kind === 'news' && !h.leaving) { const to = Math.atan2(-(road.x(state.s) + state.x - h.pos.x), h.pos.z); yaw = head + clamp(Math.atan2(Math.sin(to - head), Math.cos(to - head)), -1.25, 1.25); }
    else yaw -= clamp(h.vl * 0.02, -0.4, 0.4);
    h.yaw += Math.atan2(Math.sin(yaw - h.yaw), Math.cos(yaw - h.yaw)) * Math.min(1, dt * 1.6);
    h.pitch += (-0.06 - 0.16 * k * Math.cos(h.yaw - head) - h.vr * 0.004 - h.pitch) * Math.min(1, dt * 2);
    h.bank += (clamp(-h.vl * 0.035, -0.4, 0.4) + Math.sin(t * 0.9) * 0.03 - h.bank) * Math.min(1, dt * 2);
    h.quat.setFromEuler(_e.set(h.pitch, h.yaw, h.bank, 'YXZ'));
    h.dist = Math.hypot(h.pos.x - road.x(state.s) - state.x, h.pos.y - road.y(state.s) - 1.3, h.pos.z);
  }

  function step(dt, chase, real) {
    // police helicopter: first chase always, afterwards by district
    if (chase.on && chase.phase === 'pressure' && chase.phaseT > 3 && !cop.active && seq !== chase.chases) {
      seq = chase.chases;
      const f = route.at(state.s).stage.police;
      const hunt = chase.mode === 'perseguicao';
      if (hunt || chase.stars > 2 || chase.chases === 1 || Math.random() < 0.35 + f * 0.6) launch(cop, Math.random() < 0.5 ? -1 : 1, -95, 26, 34, hunt ? 1e9 : 90);
    }
    if (!chase.on && cop.active) { cop.leaving = true; if (chase.mode === 'desligada') cop.gone = true; }
    if (state.phase === 'riding' && state.speed > 15 && !tv.active) {
      tvWait -= dt;
      if (tvWait <= 0) {
        if (cop.active && Math.random() < 0.5) tvWait = 30;
        else { launch(tv, cop.active ? -Math.sign(cop.lat || 1) : Math.random() < 0.5 ? -1 : 1, 300, 70, 60, 30 + Math.random() * 14); tvWait = 130 + Math.random() * 130; }
      }
    }
    fly(cop, dt, real); fly(tv, dt, real);

    // searchlight sweeps the asphalt ahead of the rider
    const want = cop.active && !cop.leaving && ctx.night > 0.35 && cop.rel > 10 && !cop.roof ? 1 : 0;
    beam.on += (want - beam.on) * Math.min(1, dt * 2);
    spot += dt;
    const bs = state.s + 17 + Math.sin(spot * 0.8) * 7, bl = state.x + Math.sin(spot * 1.15) * 2.6;
    beam.x = road.x(bs) + bl; beam.y = road.y(bs) + 0.05; beam.z = -(bs - state.s);

    let loud = 0;
    for (const h of [cop, tv]) if (h.active) loud = Math.max(loud, Math.pow(clamp(1 - (h.dist - 18) / 300, 0, 1), 1.7));
    ctx.police.heli += (loud - ctx.police.heli) * Math.min(1, dt * 6);
    if (ctx.police.heli < 0.001) ctx.police.heli = 0;
  }

  // sprites, beam and the light patch on the road
  function lights(time, night) {
    for (const h of [cop, tv]) {
      if (!h.active) continue;
      const glow = (x, y, z, size, r, g, b) => { _t.set(x, y, z).applyQuaternion(h.quat).add(h.pos); effects.glow(_t.x, _t.y, _t.z, size, r, g, b); };
      const k = 0.35 + night * 0.9; effects.gain = h.vis;
      glow(-1.17, 0.7, 4.9, 0.6, 1.6 * k, 0.05, 0.03); glow(1.17, 0.7, 4.9, 0.6, 0.03, 1.5 * k, 0.3);
      if (time % 1.1 < 0.07) glow(0, 2.1, 6.6, 2.2, 5 * k, 5 * k, 5 * k);
      if ((time + 0.5) % 1.1 < 0.09) glow(0, -1, 0.3, 1.8, 5 * k, 0.1, 0.05);
      if (h.kind === 'police') { const a = (time * 2.4) % 1 < 0.5; glow(a ? -0.25 : 0.25, -1.0, -0.25, 1.5, a ? 5 * k : 0.1, 0.1, a ? 0.1 : 6 * k); }
    }
    effects.gain = cop.vis;
    const b = effects.beam; b.visible = beam.on > 0.02 && cop.active;
    if (!b.visible) return;
    _t.set(0.55, -0.95, -1.74).applyQuaternion(cop.quat).add(cop.pos);
    b.position.copy(_t); _f.set(beam.x - _t.x, beam.y - _t.y, beam.z - _t.z); const L = _f.length(); _f.multiplyScalar(1 / L);
    _q.setFromUnitVectors(_u, _f); b.quaternion.copy(_q); b.scale.set(L * 0.075, L * 0.075, L);
    b.material.uniforms.uK.value = beam.on * cop.vis * clamp(night * 1.3, 0, 1);
    const p = beam.on * night * 0.9, dz = Math.hypot(_f.x, _f.z) || 1;
    effects.pool(beam.x, beam.y, beam.z, _f.x / dz, 0, _f.z / dz, L * 0.12, L * 0.085, 0.8 * p, 0.92 * p, 1.05 * p, 0);
    effects.glow(_t.x, _t.y, _t.z, 2.6, 3 * p, 3.3 * p, 3.8 * p);
  }

  return { cop, tv, step, lights, clear() { cop.active = tv.active = false; beam.on = 0; ctx.police.heli = 0; tvWait = Math.max(tvWait, 25); effects.beam.visible = false; } };
}
