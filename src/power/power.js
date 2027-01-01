// The guardian angel ('mascot' in code) and its power. It comes in at 400 km/h, flies high beside the rider, above the horizon and never over the road, moves to the side of the threat,
// and with ctx.power.active it clears the way: ahead, and shoulder to shoulder too. Every attack spends energy; scraping past vehicles brings it back.
import * as THREE from 'three';
import { createRig } from './rig.js';
import { createFx, SHAPE } from './fx.js';
import { createAttacks, TIMING } from './attacks.js';
import { paletteOf, writePalette } from './palette.js';

// metres: how far ahead it looks, what counts as shoulder to shoulder, and where the blow lands: centre of the target, never closer than NOSE to its near end
const REACH = 112, BESIDE = 9, IMPACT = 20, NOSE = 10, SNAP = 0.7; // SNAP: at this range the shot travels faster
const CHARGES = 6, GRAZE = [0.8, 2.2]; // attacks in a full charge; what a near miss gives back, from the widest to the closest (about 1.5)
// how far past its own half width a vehicle still is a threat (ahead, alongside). Wider than this it is left alone, so that it can be scraped past
const THREAT = 0.62, TOUCH = 0.52;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (k, dt) => 1 - Math.exp(-k * dt), smooth = (t) => t * t * (3 - 2 * t);

export function create(ctx) {
  const { scene, state, events, road } = ctx;
  const mascot = createRig(scene), fx = createFx(scene, ctx), glow = new THREE.Vector3(1, 1, 1);
  const attacks = createAttacks(fx, mascot, glow);
  const shots = Array.from({ length: 12 }, () => ({ on: false }));
  const recent = Array.from({ length: 16 }, () => ({ id: null, t: -9 })); let ir = 0;

  let skin = '', here = 0, side = 1, k = 1, from = 1, cross = 1, sideT = 9, lunge = 0, cut = 0, cutSide = 1, prevS = state.s, clock = 0, phase = 0, gap = 0, warm = 3;
  let callT = 99, jaw = 0, called = false, vis = 0, rx = 0, ry = 1.42, roll = 0, lookY = 0, lookP = 0, wantY = 0, wantP = 0, fold = 0, burst = 0, destroying = false;
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), pos = new THREE.Vector3(), scl = new THREE.Vector3(), V = new THREE.Vector3();
  const pose = { phase: 0, amp: 0.5, dihedral: 0.1, sweep: 0.1, incidence: 0, cut: 0, cutSide: 1, side: 1, neckP: 0, neckY: 0, headP: 0, headY: 0, headR: 0, jaw: 0, tailP: 0, tailY: 0, legs: 0 };
  const strikeEvent = { kind: '', x: 0, y: 0, z: 0, travel: 0 }, callEvent = { bike: '', side: 1 };

  let charge = CHARGES;
  const able = () => charge > 1 - 1e-6;
  function setCharge(v, gained) {
    v = clamp(v, 0, CHARGES); if (v === charge) return;
    charge = v; state.power.charge = v / CHARGES; events.emit('charge', { level: state.power.charge, gained, empty: !able() });
  }
  const spend = () => { if (!able()) return false; setCharge(charge - 1, false); return true; };
  state.power.charge = 1; state.power.charges = CHARGES;
  // the rider is touching a vehicle (traffic.js asks): true = the angel destroys it. A blow already on its way was paid for
  state.power.guard = (id) => shots.some((s) => s.on && !s.hit && s.id === id) || spend();
  events.on('nearMiss', (e) => { if (state.power.ready) setCharge(charge + GRAZE[0] + (GRAZE[1] - GRAZE[0]) * clamp(1 - (e?.gap ?? 0.7) / 1.4, 0, 1), true); });

  function paint() {
    const o = state.options || {}, id = state.power?.bike || o.tema, key = id + o.pintura;
    if (key === skin) return;
    skin = key; mascot.select(id); writePalette(paletteOf({ tema: id, pintura: o.pintura }), mascot.u.uCol.value, glow);
  }
  // force: a moment that must be heard (it appears); otherwise at least `wait` real seconds after the last one
  function call(wait) {
    if (callT < wait) return;
    callT = 0; jaw = 1; callEvent.bike = state.power.bike; callEvent.side = side; events.emit('mascotCall', { ...callEvent });
  }
  function swap(to) { if (to === side || sideT < 2.4 || cross < 1) return false; side = to; from = k; cross = 0; sideT = 0; call(4); return true; }

  const seen = (id) => { for (const r of recent) if (r.id === id && clock - r.t < 0.8) return true; for (const s of shots) if (s.on && !s.hit && s.id === id) return true; return false; };
  const ground = (z) => road.y(state.s - z);
  function open(id) {
    let s = shots.find((o) => !o.on); if (!s) s = shots.reduce((a, b) => (b.hit && b.t > a.t ? b : a), shots[0]);
    s.on = true; s.id = id; s.t = 0; s.hit = false; s.after = 0; s.seed = Math.random(); s.kind = state.power.kind; s.side = side; s.ea = s.eb = 0; s.pod = -side;
    [s.dur, s.post] = TIMING[s.kind] || TIMING.corte; s.dur *= SNAP; return s;
  }
  function aim(s, t) { s.x = t.x; s.y = t.y + (t.height || 1.5) * 0.45; s.z = t.z; s.h = t.height || 1.5; s.hw = t.halfW || 0.9; s.ground = t.y; }
  const strikeAt = (t) => Math.max(IMPACT, (t.halfL || 2.2) + NOSE);
  function launch(t, d) {
    const s = open(t.id); aim(s, t);
    // timed to land at the striking distance; a target that showed up late is hit as soon as possible, well before contact
    const closing = Math.max(10, state.speed - (t.v || 0)), room = d - strikeAt(t);
    s.dur = clamp(room > 0 ? room / closing : (d - (t.halfL || 2.2)) / closing * 0.5, 0.05, s.dur);
    lunge = 1; if (s.kind === 'corte') { cut = 1; cutSide = -side; } if (s.kind === 'grito' || s.kind === 'agua') jaw = Math.max(jaw, 1);
    Object.assign(strikeEvent, { kind: s.kind, x: s.x, y: s.y, z: s.z, travel: s.dur }); events.emit('strike', { ...strikeEvent });
    call(5.5);
  }
  function land(s) {
    s.hit = true; s.t = s.dur; const d = Math.hypot(s.x - rx, s.z); attacks.hit[s.kind]?.(s, size(d));
  }
  const size = (d) => clamp(0.55 + d * 0.022, 0.55, 2.6);

  // the traffic destroyed something by contact (a side hit): the mascot answers on the spot
  events.on('destroyed', (o) => {
    if (destroying || !o || !here || !state.power?.active) return;
    const mine = shots.find((s) => s.on && !s.hit && s.id === o.id);
    if (mine) { mine.x = o.x; mine.y = o.y + 0.6; mine.z = o.z; land(mine); return; }
    if (seen(o.id)) return;
    const s = open(o.id); s.x = o.x; s.y = o.y + 0.6; s.z = o.z; s.h = 1.4; s.hw = 0.9; s.ground = ground(o.z); s.dur = 0.05;
    const to = Math.sign(o.x - (road.x(state.s) + state.x)); if (to && Math.abs(o.z) < 14) swap(to);
    lunge = 1; if (s.kind === 'corte') { cut = 1; cutSide = -side; }
    Object.assign(strikeEvent, { kind: s.kind, x: s.x, y: s.y, z: s.z, travel: 0 }); events.emit('strike', { ...strikeEvent }); land(s); call(5.5);
  });
  const reset = () => { for (const s of shots) s.on = false; for (const r of recent) r.id = null; fx.clear(); vis = 0; called = false; };
  events.on('respawn', () => { reset(); setCharge(CHARGES, false); });
  events.on('powerOn', () => { burst = 1; }); // the ring opens once the mascot has flown in
  events.on('powerOff', () => { burst = 0; });

  function choose(list) {
    const active = state.power.active && state.phase === 'riding', x = state.x, turn = Math.sin(state.heading || 0); let threat = 0, best = 1e9, fired = false;
    for (let i = 0; i < list.length; i++) {
      const t = list[i], d = t.s - state.s, lat = t.lat - (x + turn * clamp(d, 0, 45) * 0.6), off = Math.abs(lat), w = t.halfW || 0.9, long = t.halfL || 2.2;
      if (d < 75 && d > -10 && off > 0.7 && off < 7) { const v = Math.abs(d) + (t.police ? -40 : 0) + off * 4; if (v < best) { best = v; threat = Math.sign(lat); } }
      if (!active || fired || gap > 0 || d > REACH || !able()) continue;
      const beside = d < BESIDE + long, reach = w + (beside ? (t.police ? 2.0 : TOUCH) : t.barricade ? 1 : THREAT);
      if (off > reach || (d < 0 && !t.police) || seen(t.id)) continue; // what has been passed is no threat, unless it gives chase
      // hold the blow until it can land at the striking distance: near enough to fill the view, far enough to be watched
      const closing = Math.max(0, state.speed - (t.v || 0));
      if (!beside && d > strikeAt(t) + closing * (TIMING[state.power.kind] || TIMING.corte)[0] * SNAP) continue;
      spend(); launch(t, Math.max(0, d)); gap = 0.07; fired = true;
      wantY = clamp(Math.atan2(rx + k * 1.4 - t.x, -t.z + 0.1), -0.9, 0.9);
    }
    if (threat && threat !== side) swap(threat);
  }

  function fly(dt, real) {
    const p = state.power, b = mascot.bird, o = b.pose, riding = state.phase === 'riding', act = p.active && riding && able() ? 1 : 0; // out of energy it only keeps company
    fold += (act - fold) * ease(5, dt); const cruise = clamp(state.speed / 90, 0, 1);
    // seat beside the rider: follows the body with a little delay, never the road itself
    const tx = ctx.rig.position.x - road.x(state.s), ty = ctx.rig.position.y - road.y(state.s);
    rx += (tx - rx) * ease(7, real); ry += (ty - ry) * ease(6, real);
    cross = Math.min(1, cross + dt / 0.75); const c = smooth(cross); k = from + (side - from) * c;
    const over = Math.sin(c * Math.PI) * (cross < 1 ? 1 : 0); // changing sides it climbs over the view, not through it
    const th = Math.tan((ctx.camera.fov * Math.PI) / 360) * (ctx.width / ctx.height || 0.5);
    vis += ((here ? 1 : 0) - vis) * ease(here ? 2.6 : 3.5, real);
    const D = 3.35 + 0.25 * fold + 0.75 * lunge - 0.5 * over, wave = clock * 0.9;
    const long = p.bike === 'noruega'; // the shark is long: lower and nearer the middle, or its tail leaves the screen
    const X = clamp(D * th * 0.51, 1.05, 2.3) * (long ? 0.82 : 1) + Math.sin(wave) * 0.06, Y = D * Math.tan(Math.max(0.3, (ctx.camera.fov * Math.PI) / 360 - 0.47) - (long ? 0.11 : 0)) + 0.06 * fold + Math.sin(wave * 1.7) * 0.05 + 0.35 * over + (1 - vis) * 2.6 - (b.swim ? Math.sin(phase) * 0.035 * o.amp : 0); // the rig makes a bird bob with its own wing beat
    const dx = road.dx(state.s), dy = road.dy(state.s);
    pos.set(road.x(state.s) + rx + k * X + dx * D, road.y(state.s) + ry + Y + dy * D, -D + (1 - vis) * 5);
    // high above the rider and seen from below: nose slightly down, banked, so the belly and the open wings show
    const vside = (side - from) * (cross < 1 ? Math.cos((cross - 0.5) * Math.PI) : 0); // sideways speed while it changes sides
    roll += (k * (b.swim ? 0.38 + 0.14 * fold : 0.24 + 0.08 * fold) - vside * 0.55 - roll) * ease(8, dt);
    const hover = 1 - cruise;
    e.set(Math.atan(dy) - 0.16 - 0.08 * fold - 0.16 * lunge + hover * 0.12, -Math.atan(dx) + k * 0.16 - vside * 0.3 + state.lean * -0.1, roll - state.lean * 0.35);
    q.setFromEuler(e); scl.setScalar(o.scale * 0.80 * clamp(vis * 1.4, 0.001, 1)); M.compose(pos, q, scl);

    const rate = o.rate * (0.9 + 0.35 * hover + 0.45 * fold + 0.6 * lunge) * (1 + 0.8 * over);
    phase = (phase + dt * rate * 6.2832) % (6.2832 * 64);
    const hold = b.swim ? 0 : o.glide * cruise * (1 - fold) * smooth(clamp(Math.sin(clock * 0.6 + Math.sin(clock * 0.23) * 2) * 1.6, 0, 1)); // a bird rests on open wings now and then, each species its own share
    const glide = 0.55 + 0.45 * Math.sin(clock * 0.55 + Math.sin(clock * 0.23) * 2) * (1 - fold) * cruise; // beats, then holds the wings out
    pose.phase = phase; pose.side = side; pose.amp = b.swim ? o.amp * (0.95 - 0.40 * fold) * clamp(glide + 0.25 + hover * 0.4 + over * 0.5, 0.18, 1.15) : o.amp * clamp(1 - hold - 0.18 * fold + 0.25 * lunge + 0.15 * over, 0.3, 1.15);
    pose.dihedral = o.dihedral + 0.10 * (1 - fold) - 0.05 * fold; pose.sweep = o.sweep + (o.attackSweep - o.sweep) * (0.35 * cruise + 0.65 * fold) + lunge * 0.10;
    pose.incidence = b.swim ? 0.10 - 0.12 * Math.cos(phase) * pose.amp : 0.06; pose.cut = Math.sin(Math.min(1, cut) * Math.PI) * 1.0; pose.cutSide = cutSide;
    lookY += ((lunge > 0.05 ? wantY * 0.5 : Math.sin(clock * 0.37) > 0.86 ? k * 1.05 : 0) - lookY) * ease(9, dt); lookP += (wantP - lookP) * ease(6, dt);
    pose.neckP = -0.16 + 0.04 * fold; pose.neckY = lookY * 0.4; pose.headP = -0.18 + 0.03 * Math.sin(phase) + 0.12 * jaw; pose.headY = lookY; pose.headR = 0; pose.jaw = clamp(jaw * 1.6, 0, 1) * (0.8 + 0.2 * Math.sin(clock * 55));
    pose.tailP = 0.06 + 0.10 * Math.sin(phase - 1.8) * pose.amp + 0.12 * hover; pose.tailY = -vside * 0.12 + state.lean * 0.2; pose.legs = p.kind === 'garra' ? 1.5 * lunge + 0.3 * fold : 0; // the claws swing down and forward
    mascot.pose(pose); mascot.place(M, vis > 0.03 && (here || vis > 0.05));
    const u = mascot.u; u.uPulse.value = 0.55 + 0.45 * fold + 0.9 * lunge + 0.08 * Math.sin(clock * 5); u.uFill.value = (b.swim ? 0.02 : 0.045) + 0.13 * (ctx.night || 0); // the birds are seen from their shaded side
    u.uRim.value.copy(glow).multiplyScalar((0.05 + 0.04 * (ctx.night || 0) + 0.07 * fold) * (b.swim ? 1 : 0.4));
  }

  function awake() { // the power wakes: a ring opens around the mascot
    const g = glow; let p = fx.emit(SHAPE.ring, pos.x, pos.y, pos.z - 0.6, 0.2, 1.5, 0.45, g.x * 3, g.y * 3, g.z * 3, 0.1); p.plane = 1; p.follow = 1;
    p = fx.emit(SHAPE.glow, pos.x, pos.y, pos.z - 0.5, 0.6, 1.2, 0.35, g.x * 2, g.y * 2, g.z * 2, 0); p.follow = 1; p.a = 0.7;
  }

  function fight(dt, list) {
    for (const s of shots) {
      if (!s.on) continue;
      s.t += dt; attacks.muzzle(s, M, V); s.ax = V.x; s.ay = V.y; s.az = V.z;
      if (!s.hit) {
        let t = null; for (let i = 0; i < list.length; i++) if (list[i].id === s.id) { t = list[i]; break; }
        if (t) aim(s, t); else s.z += state.speed * dt * 0.8; // gone by other means: finish where it was
        if (s.t >= s.dur) {
          const r = recent[ir = (ir + 1) % recent.length]; r.id = s.id; r.t = clock; let ok = false;
          destroying = true; try { ok = !!ctx.traffic?.destroy?.(s.id, s.kind); } finally { destroying = false; }
          if (ok) land(s); else { s.on = false; setCharge(charge + 1, false); continue; } // it was gone already: the energy comes back
        }
      } else {
        s.z += moved; s.after = (s.t - s.dur) / s.post; // what is left stays on the road
        if (s.after >= 1 || (s.z > 1 && s.kind !== 'garra')) { s.on = false; continue; }
      }
      if (state.phase !== 'riding') { s.on = false; continue; }
      attacks.draw[s.kind](s, s.t / s.dur, s.x, s.y, s.z, size(Math.abs(s.z)), dt);
    }
  }

  const NONE = []; let moved = 0;
  return {
    mascot, fx, shots, get side() { return side; }, // exposed for debugging
    update(_, dt, real = dt) {
      const p = state.power; if (!p) return;
      paint(); clock += dt; sideT += dt; callT += real; gap -= dt; moved = state.s - prevS; prevS = state.s;
      if (Math.abs(moved) > 150) { reset(); moved = 0; }
      const el = ctx.camera.matrixWorld.elements; fx.right.set(el[0], el[1], el[2]); fx.up.set(el[4], el[5], el[6]);
      const a = THREE.UniformsLib.fog.flSky?.value, w = ctx.weather || {}; // the haze of the atmosphere
      fx.fog.value = a && a[15] > 0.5 ? 0.5 * (a[3] + a[7] * Math.exp(Math.min(2.4, -road.y(state.s) * a[11]))) : 0.0006 + (w.fog || 0) * 0.004;
      fx.day.value = 0.14 + 0.86 * (1 - (ctx.night || 0));
      here = p.active && state.phase === 'riding' ? 1 : 0; // it only comes in once the bike hits 400 km/h
      if (here && !called && vis > 0.35) { called = true; call(1.5); } else if (!here && vis < 0.05) called = false;
      lunge *= Math.exp(-dt * 5.5); if (cut > 0) cut = Math.max(0, cut - dt * 4.2); jaw = Math.max(0, jaw - dt * 1.7);
      const list = (here && state.phase === 'riding' && ctx.traffic?.targets?.(REACH + 10)) || NONE;
      if (here || vis > 0.03) { fly(dt, real); if (here) choose(list); } else mascot.place(M, false);
      fx.begin(moved, dt); if (burst && vis > 0.6) { burst = 0; awake(); }
      fight(dt, list);
      fx.end();
      if (warm && --warm) { fx.warm(true); mascot.mesh.visible = mascot.mask.visible = true; if (vis < 0.03) { M.makeScale(0, 0, 0); mascot.place(M, true); } } // compile while the curtain is down
    },
  };
}
