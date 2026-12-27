// Pursuit director: when a chase starts, how the cars drive, when the rider has escaped.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const FIRST = 95; // seconds of actual riding before the first chase

export function createPolice(ctx, sim, models) {
  const { road, route, state, events } = ctx;
  const [A, B] = sim.cops, m = models.police;
  const P = { on: false, phase: '', t: 0, phaseT: 0, slowT: 0, cool: 0, rides: 0, chases: 0, wait: FIRST, side: -1, leaveMode: 'drop', lost: 0 };

  function setup(c, rel, lat) {
    c.active = true; c.type = 'police'; c.dir = 1; c.lane = 0; c.s = c.prevS = state.s + rel; c.lat = c.prevLat = c.latT = lat; c.latV = 0;
    c.v = Math.max(32, state.speed + 8); c.halfL = m.L / 2; c.halfW = m.W / 2; c.H = m.H; c.brake = c.ind = c.lean = 0; c.near = false; c.lights = 1;
    c.paint[0] = c.paint[1] = c.paint[2] = 0.86; c.stuck = 0;
  }
  const phase = (p) => { P.phase = p; P.phaseT = 0; };

  function start() {
    P.on = true; P.t = 0; P.slowT = 0; P.cool = 0; P.lost = 0; P.chases++;
    phase('approach');
    const h = road.halfWidth(state.s - 150);
    for (const c of sim.cars) if (c.active && c.s < state.s - 100) c.active = false; // clear tarmac for the arrival
    setup(A, -125, h * 0.45);
    if (route.at(state.s).stage.police >= 0.6 && P.chases > 1) setup(B, -148, -h * 0.05);
    ctx.police.active = true;
    events.emit('siren', { on: true });
  }

  function stop(wait) {
    if (P.on) events.emit('siren', { on: false });
    P.on = false; A.active = B.active = false;
    const f = route.at(state.s).stage.police;
    P.wait = wait ?? lerp(330, 85, Math.sqrt(f)) * (0.75 + Math.random() * 0.5);
    ctx.police.active = false; ctx.police.distance = 999;
  }

  // steer through traffic: pick the cheapest lateral position for the next couple of seconds
  function thread(c, wish, half) {
    let best = wish, cost = 1e9;
    const lim = half - 1.1, near = Math.abs(c.s - state.s) < c.halfL + 3.5, shutW = (c.halfW + 0.36) * 1.12 + 0.2;
    const shut = near && Math.abs(c.lat - state.x) > shutW - 0.5 ? Math.sign(c.lat - state.x) : 0;
    for (let i = -1; i < 11; i++) {
      const lat = i < 0 ? clamp(wish, -lim, lim) : -lim + i * lim * 0.2;
      let k = Math.abs(lat - wish) + Math.abs(lat - c.lat) * 0.25 + (lat < -half * 0.2 ? 0.8 : 0);
      for (const o of sim.pool) {
        if (!o.active || o === c) continue;
        const W = o.halfW + c.halfW + 0.35, d = Math.abs(o.lat + o.latV - lat);
        if (d > W) continue;
        const ds = o.s - c.s, L = o.halfL + c.halfL, cl = c.v - o.v * o.dir;
        if (ds < -L || (cl <= 0 && ds > L + 6)) continue;
        const t = Math.max(0, ds - L) / Math.max(cl, 1);
        if (t < 3) k += (3.2 - t) * 14 * (1.3 - d / W);
      }
      if (shut && ((lat - state.x) * shut < shutW)) k += 80; // never cuts across a rider alongside
      if (k < cost) { cost = k; best = lat; }
    }
    return best;
  }

  function drive(c, i, dt) {
    c.prevS = c.s; c.prevLat = c.lat;
    const rel = c.s - state.s, half = road.halfWidth(c.s), v = state.speed, x = state.x;
    const beside = 1.05 + c.halfL + 0.9, sideGap = Math.abs(c.lat - x), hitW = (c.halfW + 0.36) * 1.12;
    let wantRel = -(13 + i * 13) - v * 0.06, cap = 60, wish;
    const t = P.t + i * 2.1;
    wish = x + Math.sin(t * 0.9) * 1.7 + Math.sin(t * 0.37 + 1) * 0.9; // weave in the mirrors
    if (P.phase === 'approach') cap = Math.max(52, v + 17);
    else if (P.phase === 'pressure') cap = P.phaseT < 15 ? Math.max(48, v + 9) : 71; // sustained speed beats him after that
    else if (P.phase === 'beside') {
      cap = v + 9;
      if (i === 0) {
        const lateral = 2.55 - 0.65 * clamp(Math.sin(P.phaseT * 1.3 - 1), 0, 1); // leans in, threatens, backs off
        wish = x + P.side * lateral;
        if (Math.abs(wish) > half - 0.9) P.side = x > 0 ? -1 : 1;
        // only draws level once there is lateral room
        wantRel = sideGap > hitW + 0.35 && (c.lat - x) * P.side > 0 ? 1.8 + 3.6 * Math.sin(P.phaseT * 0.7) : -beside - 3;
      }
    } else if (P.phase === 'leave') {
      if (P.leaveMode === 'drop') { cap = Math.min(24, Math.max(8, v - 12)); wantRel = -500; }
      else { cap = 44; const sd = x > 0 ? -1 : 1; wish = Math.abs(rel) < 20 ? x + sd * 2.9 : half * 0.5; wantRel = sideGap > hitW + 0.5 || rel > 0 ? 500 : -beside - 3; }
    }
    let target = clamp(v + clamp((wantRel - rel) * 0.42, -14, 17), 0, cap);
    let acc = clamp((target - c.v) * 1.6, -13, c.v > 55 ? 7 : 10.5);
    // never rams a rider who lifts off: hard stop behind him when in the same corridor
    const gap = -rel - beside + 0.9;
    if (rel < 0 && gap > -1.5 && sideGap < hitW + 0.35) {
      const need = 2.5 + Math.max(0, c.v - v) ** 2 / 18;
      if (gap < need) acc = Math.min(acc, gap < 1.2 ? -20 : -13);
    }
    // blocked by same-direction traffic
    for (const o of sim.pool) {
      if (!o.active || o === c || o.dir < 0 || Math.abs(o.lat - c.lat) > o.halfW + c.halfW + 0.1) continue;
      const g = o.s - c.s - o.halfL - c.halfL, dv = c.v - o.v, going = Math.abs(c.latT - o.lat) > o.halfW + c.halfW + 0.1;
      if (g > -1 && dv > 0 && g < 2 + dv * (going ? 0.12 : 0.6)) acc = Math.min(acc, g < dv * 0.25 ? -30 : -15);
    }
    c.v = Math.max(0, c.v + acc * dt);
    c.s += c.v * dt;
    // keep the door shut on accidental contact while overlapping in s
    if (Math.abs(rel) < beside + 1) { const sg = Math.sign(c.lat - x) || P.side; if (sideGap > hitW * 0.9 && (wish - x) * sg < hitW + 0.35) wish = x + sg * (hitW + 0.35); }
    c.latT = thread(c, wish, half);
    if (Math.abs(rel) < beside + 0.5 && (c.latT - x) * Math.sign(c.lat - x) < hitW) c.latT = c.lat; // boxed in: hold the line
    const lim = 5.5, vT = clamp((c.latT - c.lat) * 2.2, -lim, lim) * Math.min(1, c.v / 10);
    c.latV += clamp(vT - c.latV, -15 * dt, 15 * dt);
    c.lat = clamp(c.lat + c.latV * dt, -half + 0.6, half - 0.6);
    c.brake += ((acc < -1.5 ? 1 : 0) - c.brake) * Math.min(1, dt * 14);
    c.spin -= c.v * dt;
    // civil cars behind the rider get out of the way
    for (const o of sim.cars) if (o.active && o.dir > 0 && o.s < state.s - 12 && o.s > c.s && o.s < c.s + 60) o.yieldT = 1;
  }

  function step(dt) {
    const riding = state.phase === 'riding';
    if (riding) P.rides += dt;
    if (!P.on) {
      if (riding && state.speed > 22) P.wait -= dt;
      if (P.wait <= 0 && riding && state.speed > 24 && state.phaseT > 14) start();
      else return;
    }
    P.t += dt; P.phaseT += dt; P.cool -= dt;
    P.slowT = state.speed < 38 ? P.slowT + dt : 0;
    let best = 1e9, n = 0;
    for (let i = 0; i < 2; i++) { const c = sim.cops[i]; if (!c.active) continue; drive(c, i, dt); const d = state.s - c.s; if (Math.abs(d) < Math.abs(best)) best = d; n++; }
    const d = state.s - A.s;
    if (P.phase === 'approach' && (d < 26 || P.t > 30)) phase('pressure');
    else if (P.phase === 'pressure') {
      if (P.slowT > 1.8 && P.cool <= 0 && state.speed > 4 && d < 40) { P.side = state.x > 0 ? -1 : 1; phase('beside'); }
      else if (P.t > 80) { P.leaveMode = state.speed > 20 ? 'drop' : 'pass'; phase('leave'); }
    } else if (P.phase === 'beside' && (P.phaseT > 11 || state.speed > 47)) { P.cool = 9; phase('pressure'); }
    else if (P.phase === 'leave' && P.phaseT > 22) { P.leaveMode = P.leaveMode === 'drop' && state.speed < 20 ? 'pass' : 'drop'; P.phaseT = 0; }
    if (B.active && Math.abs(state.s - B.s) > 280) B.active = false;
    if (P.phase !== 'approach' && Math.abs(d) > 230) { stop(); return; }
    ctx.police.distance = n ? best : 999;
  }

  return { P, start, stop, step, respawn() { stop(P.chases ? Math.max(45, P.wait) : Math.max(22, FIRST - P.rides)); } };
}
