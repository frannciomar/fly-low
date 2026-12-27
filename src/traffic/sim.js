// Civil traffic: spawning, car-following, lane changes. Everything lives in (s, lat) space, no allocation per frame.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const G = 9.8;

export const laneCount = (half) => (half >= 7.9 ? 2 : 1);
// lane 0 is next to the centre line
export const laneLat = (half, n, lane, dir) => dir * half * (n === 1 ? 0.5 : lane === 0 ? 0.25 : 0.75);

const PAINTS = [[0.82, 0.83, 0.84], [0.82, 0.83, 0.84], [0.32, 0.34, 0.36], [0.08, 0.085, 0.095], [0.012, 0.013, 0.016], [0.36, 0.012, 0.016], [0.02, 0.07, 0.26], [0.03, 0.15, 0.17], [0.42, 0.3, 0.17], [0.04, 0.11, 0.05], [0.5, 0.14, 0.02], [0.13, 0.02, 0.03]];
const TRUCK = [[0.8, 0.8, 0.8], [0.4, 0.015, 0.015], [0.02, 0.09, 0.32], [0.6, 0.36, 0.02], [0.03, 0.2, 0.09]];
const WHITE = [0.85, 0.85, 0.85], TAXI = [0.86, 0.46, 0.012];
const MIX = {
  city: { sedan: 3, coupe: 0.7, estate: 1.3, suv: 3, hatch: 3, van: 2, bus: 1.3, boxtruck: 1, moto: 1.5, pickup: 0.6, truck: 0.3 },
  metro_ny: { taxi: 6, sedan: 2.4, coupe: 0.6, estate: 0.5, suv: 3, van: 1.6, bus: 1.3, boxtruck: 1.2, pickup: 0.8, hatch: 0.6, moto: 0.6 },
  road: { sedan: 2.2, coupe: 0.8, estate: 1.3, suv: 3, hatch: 2.2, pickup: 2.2, van: 1.3, truck: 2.4, boxtruck: 1.3, bus: 0.7, moto: 1.4 },
};
const BOX = [[0.32, 0.07, 0.03], [0.03, 0.12, 0.3], [0.05, 0.2, 0.16], [0.5, 0.5, 0.5], [0.42, 0.24, 0.02]]; // shipping containers
const CITY = new Set(['coast_rio', 'paris', 'japan']);

export function createSim(ctx, models) {
  const { road, route, state } = ctx;
  const POOL = 26, BACK = 170;
  let MAX = 24, FAR = 1000; // live cars and horizon, by graphics quality; at 420 km/h the horizon is 7 s away from oncoming cars
  function applyQuality() {
    const q = state.quality === 'baixa' ? 0 : state.quality === 'media' ? 1 : state.quality === 'alta' ? 2 : ctx.quality.mobile ? 1 : 2;
    MAX = [13, 18, POOL][q]; FAR = [880, 960, 1050][q];
  }
  applyQuality();
  const pool = [];
  // the last records are reserved for the police: two cars, three motorcycles, then the parked cars of a barricade
  for (let i = 0; i < POOL + 9; i++) pool.push({ id: i, gen: 0, yaw: 0, block: i >= POOL + 5, active: false, police: i >= POOL, vis: 0, fade: 1, type: 'sedan', dir: 1, s: 0, prevS: 0, lat: 0, prevLat: 0, latV: 0, latT: 0, v: 0, cruise: 0, brake: 0, lane: 0, ind: 0, indT: 0, spin: 0, lean: 0, halfL: 2, halfW: 0.9, jit: 0, curveV: 99, tick: i, near: false, paint: [1, 1, 1], trailerPaint: [1, 1, 1], lights: 0, H: 1.5, pass: false, yieldT: 0, trailer: 'trailer', acc: 0, down: 0, hurt: 0, pitch: 0, pitchV: 0, roll: 0, rollV: 0, steer: 0, oldV: 0, oldLatV: 0 });
  const cars = pool.slice(0, POOL), cops = pool.slice(POOL, POOL + 5), blocks = pool.slice(POOL + 5), shut = { on: false, a: 0, b: 0 }; // shut: stretch closed to traffic
  const gaps = { '1:0': 0, '1:1': 0, '-1:0': 0, '-1:1': 0 };
  let backWait = 0, quiet = 0, level = state.options?.transito || 'normal';

  function pickType(biome) {
    const mix = MIX[biome] || (CITY.has(biome) ? MIX.city : MIX.road);
    let t = 0; for (const k in mix) t += mix[k];
    t *= Math.random(); for (const k in mix) if ((t -= mix[k]) <= 0) return k;
    return 'sedan';
  }

  function count(type) { let n = 0; for (const c of cars) if (c.active && c.type === type) n++; return n; }

  function spawn(s, dir, lane, behind = false) {
    let c = null, live = 0; for (const k of cars) if (k.active) live++; else c = c || k;
    if (live >= MAX || (shut.on && s > shut.a && s < shut.b)) return null;
    if (!c) return null;
    // never materialise on anything already there, never two abreast in the same direction
    for (const o of pool) if (o.active && o.dir === dir && Math.abs(o.s - s) < (o.lane === lane ? 28 : 40) + o.halfL) return null;
    if (Math.abs(s - state.s) < (behind ? 110 : 260)) return null;
    const { stage } = route.at(s), half = road.halfWidth(s), n = laneCount(half);
    let type = pickType(stage.biome);
    if (type === 'truck' && (count('truck') >= 4 || behind)) type = 'suv';
    if ((type === 'truck' || type === 'bus') && n > 1) lane = 1; // heavies keep right
    if (type === 'bus' && count('bus') >= 3) type = 'van';
    const m = models[type === 'truck' ? 'tractor' : type];
    c.gen++; c.active = true; c.vis = 0; c.fade = 1; c.type = type; c.dir = dir; c.lane = lane; c.s = c.prevS = s; c.near = false; c.H = type === 'truck' ? 4 : m.H;
    c.halfL = type === 'truck' ? 9.0 : m.L / 2; c.halfW = m.W / 2;
    const heavy = type === 'truck' || type === 'bus' || type === 'boxtruck';
    const fast = CITY.has(stage.biome) || stage.biome === 'metro_ny' ? 0.86 : 1;
    c.cruise = (heavy ? rnd(19, 23) : type === 'moto' ? rnd(27, 34) : rnd(23, 29)) * fast * (n > 1 && lane === 0 ? 1.12 : 1);
    if (behind) c.cruise = Math.max(c.cruise, 27);
    c.v = c.cruise; c.jit = rnd(-0.35, 0.35) * (heavy ? 0.4 : 1); if (type === 'moto') c.jit = rnd(-0.9, 0.9);
    c.latT = laneLat(half, n, lane, dir) + c.jit; c.lat = c.prevLat = c.latT; c.latV = 0;
    c.brake = c.ind = c.indT = c.lean = c.yieldT = c.acc = c.down = c.hurt = c.pitch = c.pitchV = c.roll = c.rollV = c.steer = 0; c.oldV = c.v; c.oldLatV = 0; c.pass = false; c.curveV = 99; c.spin = Math.random() * 6;
    const P = type === 'taxi' ? TAXI : type === 'bus' || type === 'van' ? WHITE : heavy ? TRUCK[(Math.random() * TRUCK.length) | 0] : PAINTS[(Math.random() * PAINTS.length) | 0];
    if (type === 'truck') { const k = Math.random(); c.trailer = k < 0.5 ? 'trailer' : k < 0.78 ? 'container' : 'tanker'; }
    const Q = c.trailer === 'container' ? BOX[(Math.random() * BOX.length) | 0] : WHITE;
    for (let i = 0; i < 3; i++) { c.paint[i] = P[i]; c.trailerPaint[i] = Q[i]; }
    return c;
  }

  // the rider's option scales the density of the place he is in
  const density = () => { const d = ctx.stageTraffic; return level === 'nenhum' ? 0 : level === 'leve' ? d * 0.35 : level === 'pesado' ? clamp(d * 1.6, 0.8, 1.25) : d; };
  const spacing = (dir, k) => { const d = clamp(density(), 0.05, 1.25); return (level === 'leve' ? 1.35 : 1) * (dir > 0 ? 440 - 235 * d : 380 - 220 * d) * k * (1 + clamp((state.speed - 55) / 110, 0, 0.45)); }; // a little more air at top speed

  function reset() {
    for (const c of pool) c.active = false;
    shut.on = false;
    quiet = 2.5;
    ctx.stageTraffic = route.at(state.s).stage.traffic;
    fill();
    for (const c of cars) c.vis = 1; // the screen is black
  }

  // populate the road ahead, far enough to give the rider at least 4.5 s whatever his speed
  function fill() {
    if (level === 'nenhum') return;
    const n = laneCount(road.halfWidth(state.s));
    for (let l = 0; l < n; l++) for (let dir = 1; dir >= -1; dir -= 2) {
      const from = dir > 0 ? Math.max(350, (state.speed - 19) * 4.5) : Math.max(420, (state.speed + 30) * 4.5);
      for (let r = from + rnd(0, 90) + l * 65; r < FAR; r += spacing(dir, rnd(0.6, 1.3))) {
        let ok = true; for (const c of cars) if (c.active && c.dir === dir && (c.lane === l || n === 1) && Math.abs(c.s - state.s - r) < spacing(dir, 0.55)) ok = false;
        if (ok) spawn(state.s + r, dir, l);
      }
    }
  }

  // option changed on the panel: surplus cars dissolve, missing ones appear in the distance
  function setLevel(v) {
    if (v === level) return;
    level = v; quiet = 0;
    for (const k in gaps) gaps[k] = 0;
    for (const c of cars) {
      if (!c.active) continue;
      if (level === 'nenhum') { c.fade = -1; continue; }
      const min = spacing(c.dir, 0.5);
      for (const o of cars) if (o !== c && o.active && o.fade > 0 && c.fade > 0 && o.dir === c.dir && o.lane === c.lane && Math.abs(o.s - c.s) < min) { c.fade = -1; break; }
    }
    fill();
  }

  // dissolves run on real time, so they also finish in slow motion
  function fades(real) {
    for (const c of pool) if (c.active) { c.vis = clamp(c.vis + c.fade * real * 1.1, 0, 1); if (c.fade < 0 && c.vis <= 0) c.active = false; }
  }

  function flow(dt) {
    if (level === 'nenhum') return;
    if (quiet > 0) { quiet -= dt; return; }
    const half = road.halfWidth(state.s + FAR), n = laneCount(half);
    for (let dir = 1; dir >= -1; dir -= 2) for (let l = 0; l < n; l++) {
      let far = -1e9;
      for (const c of cars) if (c.active && c.dir === dir && (c.lane === l || n === 1)) far = Math.max(far, c.s - state.s);
      const key = dir > 0 ? (l ? '1:1' : '1:0') : (l ? '-1:1' : '-1:0');
      if (dir < 0 || state.speed > 25) {
        if (!gaps[key]) gaps[key] = spacing(dir, rnd(0.55, 1.45)) * (n > 1 ? 1.25 : 1);
        if (FAR - far > gaps[key]) { spawn(state.s + FAR, dir, l); gaps[key] = 0; }
      } else if (state.speed < 19 && state.phase === 'riding' && state.phaseT > 9 && l === 0) {
        // slow rider: life goes on, traffic comes up from behind
        let any = false; for (const c of cars) if (c.active && c.dir > 0 && c.s < state.s && c.s > state.s - 220) any = true;
        backWait -= dt;
        if (!any && backWait <= 0) { spawn(state.s - 160, 1, l, true); backWait = rnd(3, 9); }
      }
    }
  }

  // free corridor check used by lane changes: nobody (rider included) inside [back, front] of c in that lateral band
  function clear(c, lat, back, front) {
    const w = c.halfW + 0.7;
    for (const o of pool) {
      if (!o.active || o.down || o === c || Math.abs(o.lat - lat) > w + o.halfW) continue;
      const d = (o.s - c.s) * c.dir;
      if (o.dir !== c.dir) { if (d > -5 && d < front + (c.v + o.v) * 4) return false; }
      else if (d > -back - o.halfL && d < front + o.halfL) return false;
    }
    const d = (state.s - c.s) * c.dir;
    // rider coming from behind needs about 5 s of warning, wherever he is on the road
    if (d > -Math.max(18, (state.speed - c.v * c.dir) * 5 + 12) && d < 14 && Math.abs(state.x - lat) < w + 2.4) return false;
    return true;
  }

  function step(dt) {
    ctx.stageTraffic += (route.at(state.s + 400).stage.traffic - ctx.stageTraffic) * Math.min(1, dt * 0.5);
    flow(dt);
    for (const c of cars) {
      if (!c.active) continue;
      c.prevS = c.s; c.prevLat = c.lat;
      const rel = c.s - state.s;
      if (rel < -BACK) { c.active = false; continue; }
      if (rel > FAR + 120) c.fade = -1;
      const half = road.halfWidth(c.s), n = laneCount(half);
      if (c.lane >= n) c.lane = 0;

      // brake before bends; staggered because it samples the road
      if ((c.tick++ & 7) === 0) {
        const look = c.s + c.dir * (c.v * 1.4 + 10);
        const k = Math.max(Math.abs(road.curvature(look)), Math.abs(road.curvature(c.s)), 1e-5);
        c.curveV = Math.sqrt((c.halfL > 5 ? 0.2 : 0.42) * G / k);
      }
      let want = Math.min(c.cruise, c.curveV), acc = clamp((want - c.v) * 0.7, -4, 2);

      // follow whoever is ahead in the same corridor (rider included)
      let lead = 1e9, leadV = 0;
      for (const o of cars) {
        if (!o.active || o === c || o.dir !== c.dir || Math.abs(o.lat - c.lat) > o.halfW + c.halfW + 0.25) continue;
        const g = (o.s - c.s) * c.dir - o.halfL - c.halfL;
        if (g > -c.halfL && g < lead) { lead = g; leadV = o.v; }
      }
      if (shut.on) for (const o of blocks) { // nobody drives through a barricade
        if (!o.active || Math.abs(o.lat - c.lat) > o.halfW + c.halfW + 0.3) continue;
        const g = (o.s - c.s) * c.dir - o.halfL - c.halfL - 4; if (g > -3 && g < lead) { lead = g; leadV = 0; }
      }
      if (c.dir > 0 && Math.abs(state.x - c.lat) < c.halfW + 0.8) {
        const g = state.s - c.s - c.halfL - 1.2;
        if (g > -1 && g < lead && state.phase !== 'crash') { lead = g; leadV = state.speed; }
      }
      if (lead < 140) {
        const gap = 5 + c.v * 1.05 + Math.max(0, (c.v - leadV) * c.v / 7);
        const f = 2 * (1 - (gap / Math.max(lead, 0.5)) ** 2);
        acc = Math.min(acc, clamp(f, -11, 2));
      }
      if (c.hurt > 0) { c.hurt -= dt; acc = Math.min(acc, -5.5); if (c.hurt > 4) c.latV += (Math.random() - 0.5) * 9 * dt; } // struck by a police vehicle: stops
      c.acc = acc; c.v = Math.max(0, c.v + acc * dt);
      c.brake += ((acc < -0.9 ? 1 : 0) - c.brake) * Math.min(1, dt * 14);
      c.s += c.dir * c.v * dt;

      // overtakes: second lane on wide roads, around a slow rider elsewhere
      c.indT -= dt;
      let base = laneLat(half, n, c.lane, c.dir);
      if (c.indT <= 0) {
        c.ind = 0;
        if (n > 1 && lead < 45 && leadV < c.cruise - 2 && c.halfL < 5) {
          const other = 1 - c.lane;
          if (clear(c, laneLat(half, n, other, c.dir), 12, 40)) { c.ind = c.lane === 0 ? 1 : -1; c.lane = other; c.indT = 3; }
          else c.indT = 1;
        }
      }
      c.latT = base + c.jit;
      if (c.dir > 0 && n === 1 && state.speed < c.v + 4 && lead < 60 && rel < 0 && rel > -60) {
        const side = clamp(state.x - 2.9, -half * 0.45, half * 0.5);
        if (c.pass || clear(c, side, 5, 60)) { c.latT = side; c.ind = -1; c.pass = true; }
      } else if (c.pass && rel < 9 + c.halfL && rel > -20) c.latT = Math.min(c.lat, state.x - 2.6);
      else c.pass = false;
      if (c.yieldT > 0) { c.yieldT -= dt; c.latT += 0.8 * c.dir; }

      const lim = c.type === 'moto' ? 2.4 : 1.7;
      const vT = clamp((c.latT - c.lat) * 0.9, -lim, lim) * Math.min(1, c.v / 8);
      c.latV += clamp(vT - c.latV, -3 * dt, 3 * dt);
      c.lat += c.latV * dt;
      c.spin -= c.v * dt;
      c.lights = ctx.lampsOn;
      if (c.type === 'moto') { const k = Math.atan(road.curvature(c.s) * c.v * c.v / G) * c.dir; c.lean += (clamp(k + c.latV * c.dir * 0.12, -0.7, 0.7) - c.lean) * Math.min(1, dt * 4); }
    }
  }

  return { pool, cars, cops, blocks, shut, reset, step, spawn, setLevel, fades, applyQuality };
}

// what the last positive sweptHit found: side = the flanks met, otherwise a bumper; t = moment inside the frame
export const hitInfo = { t: 0, side: false };
// Exact swept test in (s, lat): does the rider's box touch the vehicle's box at any time during the frame?
export function sweptHit(ds0, ds1, dl0, dl1, H, W) {
  let t0 = 0, t1 = 1, tl = -1, ts = -1;
  for (let k = 0; k < 2; k++) {
    const a = k ? dl0 : ds0, b = k ? dl1 : ds1, R = k ? W : H, d = b - a;
    if (Math.abs(d) < 1e-9) { if (Math.abs(a) >= R) return false; continue; }
    let u = (-R - a) / d, v = (R - a) / d; if (u > v) { const q = u; u = v; v = q; }
    if (k) tl = u; else ts = u;
    if (u > t0) t0 = u; if (v < t1) t1 = v;
    if (t0 >= t1) return false;
  }
  // the axis that closed last is the face that touched; a bumper clipped by less than 0.38 m only glances
  const over = W - Math.abs(dl0 + (dl1 - dl0) * t0);
  hitInfo.t = t0; hitInfo.side = tl > ts || (over < 0.38 && Math.abs(dl0 + (dl1 - dl0) * t0) > 0.25);
  return true;
}
