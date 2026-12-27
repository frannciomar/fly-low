// Pursuit director: cars and motorcycles that chase the rider, follow his line a moment late, and can be wrecked.
// How they lose: they only see an obstacle that the rider is not hiding, they need a moment to react, and their tyres
// allow a limited swerve. Ride at a vehicle, leave the lane late, and whoever is behind has no time left.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const FIRST = 60; // seconds of actual riding before the first chase
const G = 9.8, TAU = Math.PI * 2;
// top speed in pursuit (m/s), a longer sprint while closing in, sideways grip and speed, reaction time
const KIND = {
  car: { type: 'police', top: 92, sprint: 99, grip: 6.6, side: 4.4, react: 0.56 },
  moto: { type: 'policeMoto', top: 114.5, sprint: 125, grip: 8.2, side: 5.8, react: 0.5 },
};

export function createPolice(ctx, sim, models, fx) {
  const { road, route, state, events } = ctx, cops = sim.cops, CARS = cops.slice(0, 2), BIKES = cops.slice(2);
  const P = { on: false, phase: '', t: 0, phaseT: 0, slowT: 0, cool: 0, rides: 0, chases: 0, wait: FIRST, side: -1, leaveMode: 'drop', downs: 0, lost: 0, mode: state.options?.policia || 'auto' };
  for (const c of cops) { c.seen = new Float32Array(sim.pool.length); c.w = { t: 0, h: 0, vs: 0, vl: 0, vh: 0, yaw: 0, roll: 0, tip: 0, ry: 0, rr: 0, rt: 0, flip: false, ground: false, rs: 0, rl: 0, rvs: 0, rvl: 0, rh: 0, rvh: 0, ryaw: 0 }; c.kind = 'car'; c.rank = 0; c.attack = 0; c.rest = 0; c.side = 1; c.skill = 1; }

  function setup(c, kind, rel, lat, rank) {
    const k = KIND[kind], m = models[k.type];
    Object.assign(c, { active: true, vis: 0, fade: 1, type: k.type, kind, k, dir: 1, lane: 0, lat, prevLat: lat, latT: lat, latV: 0, halfL: m.L / 2, halfW: m.W / 2, H: m.H, brake: 0, ind: 0, lean: 0, near: false, lights: 1, down: 0, hurt: 0, acc: 0, rank, attack: 0, rest: 3 + rank * 3.5 + Math.random() * 3, side: Math.random() < 0.5 ? -1 : 1, skill: 0.8 + Math.random() * 0.45, pitch: 0, pitchV: 0, roll: 0, rollV: 0, steer: 0, oldLatV: 0 });
    c.s = c.prevS = state.s + rel; c.v = c.oldV = Math.max(38, state.speed + (kind === 'moto' ? 16 : 8));
    c.paint[0] = c.paint[1] = c.paint[2] = 0.86; c.seen.fill(0);
  }
  const phase = (p) => { P.phase = p; P.phaseT = 0; };
  const alive = (c) => c.active && !c.down && c.fade > 0;

  // panel option: 'auto' | 'desligada' | 'perseguicao'
  function setMode(v) {
    if (v === P.mode) return;
    P.mode = v;
    if (v === 'desligada') { if (P.on) stop(undefined, true); }
    else if (v === 'perseguicao') { P.wait = 0; if (P.phase === 'leave') phase('pressure'); }
    else if (!P.on) stop();
  }

  function start(back = 125) {
    const f = route.at(state.s).stage.police, hunt = P.mode === 'perseguicao', low = state.quality === 'baixa' || (state.quality === 'auto' && ctx.quality?.mobile);
    P.on = true; P.t = P.slowT = P.cool = P.lost = P.downs = 0; P.chases++;
    phase('approach');
    const h = road.halfWidth(state.s - 150);
    for (const c of sim.cars) if (c.active && c.s < state.s - 45) c.fade = -1; // clear tarmac for the arrival
    for (const c of cops) if (!c.down) c.active = false;
    // a motorcycle leads every chase; the hotter the district, the more of them
    const bikes = Math.min(low ? 2 : 3, P.chases === 1 && !hunt ? 1 : 2 + (f >= 0.6 || (hunt && P.chases > 1) ? 1 : 0)), cars = f >= 0.6 && !low && P.chases > 1 ? 2 : 1;
    let n = 0;
    for (const c of BIKES) if (!c.active && n < bikes) { setup(c, 'moto', -back - n * 16, h * (0.45 - n * 0.3), n); n++; }
    let q = 0; for (const c of CARS) if (!c.active && q < cars) { setup(c, 'car', -back - 22 - q * 24, h * (0.3 - q * 0.45), n); n++; q++; }
    ctx.police.active = true; ctx.police.units = n;
    events.emit('siren', { on: true });
  }

  function stop(wait, dissolve = false) {
    if (P.on) events.emit('siren', { on: false });
    P.on = false; P.phase = '';
    for (const c of cops) if (!c.down) { if (dissolve) c.fade = -1; else c.active = false; }
    const f = route.at(state.s).stage.police;
    P.wait = wait ?? lerp(240, 60, Math.sqrt(f)) * (0.75 + Math.random() * 0.5);
    if (P.mode === 'perseguicao') P.wait = 6 + Math.random() * 6;
    ctx.police.active = false; ctx.police.distance = 999; ctx.police.units = 0;
  }

  // ---- what a pursuer knows: an obstacle counts only after it has been in plain view for his reaction time
  function look(c, dt) {
    const gap = state.s - c.s, busy = c.attack > 0 ? 1.45 : 1;
    c.late = P.phase === 'approach' || gap > 45 ? 0.05 : c.k.react * c.skill * busy; // with a clear view from afar he misses nothing
    for (let i = 0; i < sim.pool.length; i++) {
      const o = sim.pool[i];
      if (!o.active || o === c || o.down) { c.seen[i] = 0; continue; }
      if (o.police) { c.seen[i] = 9; continue; }
      const ds = o.s - c.s, cl = c.v - o.v * o.dir;
      if (ds < -14 || ds > Math.max(60, cl * 3.4)) { c.seen[i] = 0; continue; }
      let hidden = false;
      if (gap > 1 && ds > gap + 1) { const f = gap / ds, l = c.lat + (o.lat - c.lat) * f; hidden = Math.abs(l - state.x) < 0.9 + o.halfW * f * 0.6 && gap < 60; }
      if (!hidden) c.seen[i] += dt; else if (c.seen[i] < c.late) c.seen[i] = 0;
    }
  }

  // steer through traffic: the cheapest lateral position for the next couple of seconds, among what he has seen
  function thread(c, wish, half) {
    let best = wish, cost = 1e9;
    const lim = half - 0.9, near = Math.abs(c.s - state.s) < c.halfL + 3.5, shutW = (c.halfW + 0.36) * 1.12 + 0.15;
    const shut = near && Math.abs(c.lat - state.x) > shutW - 0.5 ? Math.sign(c.lat - state.x) : 0;
    for (let i = -1; i < 15; i++) {
      const lat = i < 0 ? clamp(wish, -lim, lim) : -lim + i * lim / 7;
      let k = Math.abs(lat - wish) + Math.abs(lat - c.lat) * 0.3 + (lat < -half * 0.2 ? 0.8 : 0);
      for (let j = 0; j < sim.pool.length; j++) {
        const o = sim.pool[j]; if (!o.active || o === c || c.seen[j] < c.late) continue;
        const W = o.halfW + c.halfW + 0.35, d = Math.abs(o.lat + o.latV * 0.8 - lat), ds = o.s - c.s, L = o.halfL + c.halfL, cl = c.v - o.v * o.dir;
        if (ds < -L || (cl <= 0 && ds > L + 6)) continue;
        const t = Math.max(0, ds - L) / Math.max(cl, 1);
        // cutting across the nose of a vehicle he has not passed yet is as bad as staying behind it
        if (Math.abs(o.lat - c.lat) > W - 0.2 && (o.lat - c.lat) * (o.lat - lat) < W * W && (o.lat - c.lat) * (lat - c.lat) > 0 && Math.abs(lat - c.lat) > Math.abs(o.lat - c.lat) - W && t < Math.abs(lat - c.lat) / (c.k.side * 0.65) + 0.35) k += 45;
        if (d > W) continue;
        if (t < 3.2) k += (3.4 - t) * 14 * (1.3 - d / W);
      }
      if (shut && ((lat - state.x) * shut < shutW)) k += 80; // never cuts across a rider alongside
      if (k < cost) { cost = k; best = lat; }
    }
    return best;
  }

  function drive(c, dt) {
    c.prevS = c.s; c.prevLat = c.lat;
    const K = c.k, moto = c.kind === 'moto', order = CARS.indexOf(c), rel = c.s - state.s, half = road.halfWidth(c.s), v = state.speed, x = state.x, i = c.rank;
    const beside = 1.05 + c.halfL + 0.9, sideGap = Math.abs(c.lat - x), hitW = (c.halfW + 0.36) * 1.12, t = P.t + i * 2.1;
    look(c, dt);
    // the lead bike rides in the slipstream, the others stagger behind it; everyone copies the rider's line a moment late
    let wantRel = -(moto ? 9 + i * 8 : 13 + order * 11) - v * 0.07, cap = P.phase === 'approach' || P.t < 16 ? K.sprint : K.top;
    let wish = trail(c.late + 0.12) + Math.sin(t * 0.9) * (moto ? 0.5 : 0.8) + Math.sin(t * 0.37 + 1) * 0.4 + (i % 3 - 1) * 0.5 * (i > 0 ? 1 : 0);
    if (P.phase === 'approach') cap = Math.min(K.sprint, Math.max(52, v + (moto ? 24 : 17)));
    c.rest -= dt; c.escape = Math.max(0, (c.escape || 0) - dt);
    if (c.attack > 0) {
      c.attack -= dt;
      const lean = clamp(Math.sin(c.attack * 1.7), 0, 1), reach = moto ? 1.95 - 0.62 * lean : 2.55 - 0.62 * lean; // leans in, threatens, backs off
      wish = x + c.side * reach; if (Math.abs(wish) > half - 0.8) c.side = x > 0 ? -1 : 1;
      wantRel = sideGap > hitW + 0.3 && (c.lat - x) * c.side > 0 ? 3.2 + 2.4 * Math.sin(c.attack * 0.9) : -beside - 2.5; // draws level once there is room
      if (c.attack <= 0) c.rest = (moto ? 5 : 9) + Math.random() * 6;
    } else if (P.phase === 'pressure' && c.rest <= 0 && rel > -45 && rel < 2 && (moto || v < 52)) {
      let busy = 0; for (const o of cops) if (alive(o) && o.attack > 0) busy++;
      if (busy < (P.t > 30 ? 2 : 1)) { c.attack = 7 + Math.random() * 5; const other = cops.find((o) => alive(o) && o !== c && o.attack > 0); c.side = other ? -other.side : x > half * 0.45 ? -1 : x < -half * 0.45 ? 1 : c.lat > x ? 1 : -1; } else c.rest = 1;
    }
    if (P.phase === 'leave') {
      c.attack = 0;
      if (P.leaveMode === 'drop') { cap = Math.min(24, Math.max(8, v - 12)); wantRel = -500; }
      else { cap = 44; const sd = x > 0 ? -1 : 1; wish = Math.abs(rel) < 20 ? x + sd * 2.9 : half * 0.5; wantRel = sideGap > hitW + 0.5 || rel > 0 ? 500 : -beside - 3; }
    }
    const target = clamp(v + clamp((wantRel - rel) * 0.5, -16, 24), 0, cap);
    let acc = clamp((target - c.v) * 1.6, -13, c.v > 60 ? 12 : 15);
    // never rams a rider who lifts off: hard stop behind him when in the same corridor
    const gap = -rel - beside + 0.9;
    if (rel < 0 && gap > -1.5 && sideGap < hitW + 0.35) {
      const need = 2.5 + Math.max(0, c.v - v) ** 2 / 18;
      if (gap < need) acc = Math.min(acc, gap < 1.2 ? -20 : -13);
    }
    // brakes for what he has seen in his way
    c.alarm = 0;
    for (let j = 0; j < sim.pool.length; j++) {
      const o = sim.pool[j]; if (!o.active || o === c || c.seen[j] < c.late || Math.abs(o.lat - c.lat) > o.halfW + c.halfW + 0.1) continue;
      const g = o.s - c.s - o.halfL - c.halfL, dv = c.v - o.v * o.dir, going = Math.abs(c.latT - o.lat) > o.halfW + c.halfW + 0.1;
      if (g > -1 && dv > 0 && g < 2 + dv * (going ? 0.35 : c.attack > 0 || c.escape > 0 ? 2.4 : 1.2)) { c.alarm = 1; acc = Math.min(acc, going ? -7 : -14); }
    }
    c.acc = acc; c.v = Math.max(0, c.v + acc * dt); c.s += c.v * dt;
    // keep the door shut on accidental contact while overlapping in s, and give way when he drifts over
    if (Math.abs(rel) < beside + 1) { const sg = Math.sign(c.lat - x) || c.side, to = x + v * Math.sin(state.heading || 0) * 0.35, room = c.attack > 0 ? 0.4 : 0.8; if (sideGap > hitW * 0.9 && (wish - to) * sg < hitW + room) wish = to + sg * (hitW + room); }
    c.latT = thread(c, wish, half);
    if (Math.abs(rel) < beside + 0.5 && (c.latT - x) * Math.sign(c.lat - x) < hitW) c.latT = c.lat; // boxed in: hold the line
    const vT = clamp((c.latT - c.lat) * 2.4, -K.side, K.side) * Math.min(1, c.v / 10), A = K.grip * (c.alarm ? 1.1 : 1);
    c.latV += clamp((vT - c.latV) * 7, -A, A) * dt;
    c.lat = clamp(c.lat + c.latV * dt, -half + 0.6, half - 0.6);
    c.brake += ((acc < -1.5 ? 1 : 0) - c.brake) * Math.min(1, dt * 14);
    c.spin -= c.v * dt;
    if (moto) { const k = Math.atan((road.curvature(c.s) * c.v * c.v + (c.latV - c.oldLatV) / Math.max(dt, 1e-4) * 0.8) / G); c.lean += (clamp(k + c.latV * 0.05, -0.75, 0.75) - c.lean) * Math.min(1, dt * 7); }
    // civil cars behind the rider get out of the way
    for (const o of sim.cars) if (o.active && o.dir > 0 && o.s < state.s - 12 && o.s > c.s && o.s < c.s + 60) o.yieldT = 1;
    if (c.alarm && c.attack > 0) { c.attack = 0; c.rest = 2.5; c.escape = 1.5; } // gives up the attack and drops in behind
    if (rel > -48) collide(c);
  }

  // ---- crash against the traffic --------------------------------------------------------------
  function collide(c) {
    for (const o of sim.cars) {
      if (!o.active || o.fade < 0) continue;
      const a = o.prevS - c.prevS, b = o.s - c.s, H = o.halfL + c.halfL - 0.25, W = o.halfW + c.halfW - 0.16;
      if (Math.min(a, b) > H || Math.max(a, b) < -H || Math.abs(o.lat - c.lat) > W) continue;
      wreck(c, o); return;
    }
  }
  function wreck(c, o) {
    const moto = c.kind === 'moto', w = c.w, dv = c.v - o.v * o.dir, hard = clamp(Math.abs(dv) / 90, 0.25, 1.4), flank = Math.abs(o.lat - c.lat) > (o.halfW + c.halfW) * 0.72, side = Math.sign(c.lat - o.lat) || 1;
    c.s = Math.min(c.s, o.s - (o.halfL + c.halfL) * (flank ? 0.2 : 0.9));
    c.down = 1; c.attack = 0; c.ind = 0; c.brake = 0; P.downs++;
    Object.assign(w, { t: 0, h: 0, vs: c.v * (flank ? 0.93 : 0.86), vl: side * (flank ? 3.5 : 1.8 + 3 * Math.random()), vh: (moto ? 3.2 : 1.5) + 2.2 * hard * Math.random(), yaw: 0, roll: c.lean, tip: 0, ry: (Math.random() < 0.5 ? -1 : 1) * (moto ? 5 : 3.4) * (0.7 + 0.6 * Math.random()), rr: side * (moto ? 6 : hard > 0.75 && !flank ? 4.2 : 0.6), rt: moto && !flank ? -5.5 * hard : 0, ground: false });
    // the officer separates from the machine and slides clear in his armour, sitting up
    Object.assign(w, { rs: c.s - 0.4, rl: c.lat, rvs: c.v * 0.86, rvl: -side * (1.6 + Math.random()), rh: 0.5, rvh: 2.6, ryaw: 0 });
    // the vehicle that was struck: a shove, then it brakes to a stop
    o.hurt = 6; o.v = Math.max(0, o.v + (o.dir > 0 ? 1 : -1) * (moto ? 2 : 6) * hard); o.latV -= side * (moto ? 0.7 : 1.8); o.pitchV += (o.dir > 0 ? 1 : -1) * 0.5; o.rollV += side * 0.7;
    const at = o.s - o.halfL * (flank ? 0 : 1), lat = (c.lat + o.lat) / 2, base = o.v * o.dir * 0.4 + c.v * 0.55;
    fx.sparks(at, lat, 0.6, base, 0, 60, 10, 1.1); fx.shards(at, lat, 0.7, base, side * 2, moto ? 20 : 30, 8, [0.85, 0.86, 0.88], [0, 0, 1, 2, 4, 4], 0.2, 3.5); fx.shards(at, lat, 0.8, o.v * o.dir, 0, 10, 6, o.paint, [0, 1, 2, 4], 0.2, 3);
    fx.smoke(at, lat, 0.6, base * 0.8, 0, 12, 1.3, 1.8, 0.42, 0.5); c.flash = 0.35;
    events.emit('policeDown', { kind: c.kind, distance: state.s - c.s, side: c.lat < state.x ? -1 : 1 });
  }
  // tumbling, sliding and coming to rest
  function tumble(c, dt) {
    const w = c.w, moto = c.kind === 'moto', half = road.halfWidth(c.s) + 1.7;
    w.t += dt; c.flash = Math.max(0, (c.flash || 0) - dt); c.prevS = c.s; c.prevLat = c.lat;
    w.vh -= G * dt; w.h += w.vh * dt; w.yaw += w.ry * dt; w.roll += w.rr * dt; w.tip += w.rt * dt; w.ground = false;
    if (w.h <= 0) {
      w.h = 0; w.ground = true;
      if (w.vh < -1.6) { const b = -w.vh; w.vh = b * 0.34; w.rr *= 0.8; w.rt *= 0.6; fx.sparks(c.s, c.lat, 0.1, w.vs * 0.9, w.vl, 14, 5, 0.6); fx.shards(c.s, c.lat, 0.3, w.vs * 0.9, w.vl, 4, 4, [0.85, 0.86, 0.88], [0, 4, 2], 0.16, 2.5); } else w.vh = 0;
      const mu = (moto ? 7.5 : 9) * dt, l = Math.hypot(w.vs, w.vl) || 1; w.vs -= w.vs / l * Math.min(l, mu); w.vl -= w.vl / l * Math.min(l, mu);
      const e = Math.exp(-1.5 * dt); w.ry *= e; w.rt *= Math.exp(-4 * dt);
      // settles on the nearest stable attitude: a bike on its flank, a car on its wheels
      const rest = moto ? (Math.round(w.roll / Math.PI - 0.5) + 0.5) * Math.PI : Math.round(w.roll / TAU) * TAU; if (Math.abs(w.rr) < 3.5 || w.t > 1.2) w.rr += ((rest - w.roll) * 26 - w.rr * 7) * dt; else w.rr *= Math.exp(-1.2 * dt);
      const tr = Math.round(w.tip / TAU) * TAU; w.rt += ((tr - w.tip) * 26 - w.rt * 7) * dt;
      if (l > 6 && Math.random() < dt * 60) fx.sparks(c.s, c.lat + (Math.random() - 0.5) * 0.6, 0.06, w.vs * 0.85, w.vl, 3, 2.5, 0.45);
      if (l > 5 && Math.random() < dt * 16) fx.smoke(c.s, c.lat, 0.2, w.vs * 0.4, 0, 1, moto ? 0.5 : 0.9, 1.4, 0.4, 0.28);
    }
    c.s += w.vs * dt; c.lat += w.vl * dt; if (Math.abs(c.lat) > half) { c.lat = Math.sign(c.lat) * half; w.vl *= -0.35; w.ry *= -0.6; fx.sparks(c.s, c.lat, 0.5, w.vs * 0.8, w.vl, 10, 4, 0.6); }
    c.v = w.vs; if (!moto) c.spin -= w.vs * dt * 0.4;
    if (moto) { w.rvh -= G * dt; w.rh += w.rvh * dt; if (w.rh < 0) { w.rh = 0; w.rvh = 0; const l = Math.abs(w.rvs); w.rvs -= Math.sign(w.rvs) * Math.min(l, 8 * dt); w.rvl *= Math.exp(-0.5 * dt); } w.rs += w.rvs * dt; w.rl = clamp(w.rl + w.rvl * dt, -half - 0.6, half + 0.6); w.ryaw += clamp(w.rvs * 0.05, 0, 1.6) * dt; }
    if (w.t > 9 || state.s - c.s > 260) c.fade = -1;
  }

  // ring buffer of the rider's lateral position
  const LOG = 128, logT = new Float32Array(LOG).fill(-1), logX = new Float32Array(LOG); let head = 0, clock = 0;
  function trail(ago) { let k = head; for (let n = 0; n < LOG - 1; n++) { const j = (head - n + LOG) % LOG; if (logT[j] < 0) break; k = j; if (clock - logT[j] >= ago) break; } return logX[k]; }

  function step(dt) {
    const riding = state.phase === 'riding', hunt = P.mode === 'perseguicao';
    clock += dt; head = (head + 1) % LOG; logT[head] = clock; logX[head] = state.x; if (clock > 600) { clock -= 600; for (let i = 0; i < LOG; i++) logT[i] = Math.max(-1, logT[i] - 600); }
    if (riding) P.rides += dt;
    for (const c of cops) if (c.active) { if (c.down) tumble(c, dt); else if (c.fade < 0) { c.prevS = c.s; c.prevLat = c.lat; c.s += c.v * dt; } }
    if (!P.on && P.mode === 'desligada') return;
    if (!P.on) {
      if (riding && state.speed > (hunt ? 10 : 22)) P.wait -= dt;
      if (P.wait <= 0 && riding && state.speed > (hunt ? 12 : 24) && state.phaseT > (hunt ? 3 : 14)) start(hunt ? 70 : 110);
      else return;
    }
    P.t += dt; P.phaseT += dt;
    let best = 1e9, n = 0, dive = 1e9;
    for (const c of cops) {
      if (!alive(c)) continue;
      drive(c, dt); if (c.down) continue;
      const d = state.s - c.s;
      if (P.phase !== 'approach' ? Math.abs(d) > 230 : d > 420) { c.active = false; P.lost++; continue; } // left behind
      if (Math.abs(d) < Math.abs(best)) best = d; dive = Math.min(dive, d); n++;
    }
    ctx.police.units = n;
    if (!n) { stop(P.downs ? undefined : null); return; }
    if (P.phase === 'approach' && (dive < 30 || P.t > 30)) phase('pressure');
    else if (P.phase === 'pressure' && P.t > 95 && !hunt) { P.leaveMode = state.speed > 20 ? 'drop' : 'pass'; phase('leave'); }
    else if (P.phase === 'leave' && P.phaseT > 22) { P.leaveMode = P.leaveMode === 'drop' && state.speed < 20 ? 'pass' : 'drop'; P.phaseT = 0; }
    ctx.police.distance = best;
  }

  return { P, start, stop, step, setMode, trail, respawn() { for (const c of cops) { c.down = 0; c.active = false; } stop(P.chases ? Math.max(35, P.wait) : Math.max(18, FIRST - P.rides)); } };
}
