import * as THREE from 'three';
import { road, route } from './core/road.js';
import { createGame, createEvents } from './core/game.js';
import { AUTHOR } from './config.js';
import { tr } from './core/i18n.js';

const canvas = document.getElementById('view');
const title = document.getElementById('title');
const curtain = document.getElementById('curtain');

const mobile = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 1.75));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, 1, 0.05, 6000);
camera.layers.enable(1);
const rig = new THREE.Group();
rig.add(camera);
scene.add(rig);

const events = createEvents();
const game = createGame(canvas, events);
const ctx = {
  THREE, renderer, scene, camera, rig, road, route, events,
  state: game.state, crash: game.crash, power: game.state.power,
  weather: { cloud: 0, rain: 0, snow: 0, fog: 0, aurora: 0, wetness: 0 },
  sunDir: new THREE.Vector3(0, 1, 0), night: 0,
  police: { active: false, distance: 999, heli: 0 },
  quality: { mobile }, width: 1, height: 1, portrait: true, time: 0,
};
window.__ctx = ctx;
const credit = () => { title.textContent = `${tr(game.state.options.idioma, 'Um game de')}\n${AUTHOR}`; };
events.on('option', credit);
credit();

// Each module is independent: a failure in one must not black out the game.
const modules = [];
const names = ['sky/atmosphere', 'world/world', 'traffic/traffic', 'power/power', 'bike/bike', 'audio/audio'];
for (const n of names) {
  try {
    const m = await import(`./${n}.js`);
    modules.push({ name: n, api: m.create(ctx) });
  } catch (e) {
    console.error(`[module ${n}]`, e);
  }
}
const atmosphere = modules.find((m) => m.name === 'sky/atmosphere')?.api;
if (!atmosphere) { scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 2)); scene.background = new THREE.Color(0x8fb4d8); }

function resize() {
  ctx.width = innerWidth; ctx.height = innerHeight; ctx.portrait = innerHeight > innerWidth;
  renderer.setSize(ctx.width, ctx.height, false);
  camera.aspect = ctx.width / ctx.height;
  camera.updateProjectionMatrix();
  modules.forEach((m) => m.api.resize?.(ctx));
}
addEventListener('resize', resize);
resize();

// the loading animation leaves once the world has drawn its first frames
const loading = document.getElementById('loading');
let frames = 0;

const broken = new Set();
function safe(m, fn, ...args) {
  if (!m.api[fn] || broken.has(m.name + fn)) return;
  try { m.api[fn](...args); } catch (e) { broken.add(m.name + fn); console.error(`[module ${m.name}.${fn}]`, e); }
}

let last = performance.now();
let shake = 0;
const CRASH_HITS = [[0, 2.6], [0.45, 1], [1.75, 1], [2.2, 1.5], [3.0, 1]];
let tuck = 0, hang = 0, hangV = 0, jolt = 0, joltV = 0, lastGear = 1, surge = 0, lastSpeed = 0, crashing = false;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const sdt = game.update(dt);
  ctx.time += sdt;
  const st = ctx.state;

  // camera: rider's eyes
  const k = st.speed / 117;
  shake = (st.offroad ? 0.02 : 0.0022 * k) * (st.phase === 'riding' ? 1 : 0.25);
  const bob = Math.sin(ctx.time * 47) * shake + Math.sin(ctx.time * 31) * shake * 0.6;
  const fast = Math.max(0, Math.min(1, (st.speed - 40) / 72)), rush = fast * fast * (3 - 2 * fast); // 0 at 145 km/h, 1 above 400
  // Rider's upper body: a damped spring that follows the lean and starts moving for the corner ahead.
  const riding = st.phase === 'riding', v = st.speed;
  const ahead = riding ? Math.atan((road.curvature(st.s + v * 0.7) + road.curvature(st.s + v * 1.2)) * 0.5 * v * v / 9.8) * 0.65 : 0;
  const hangTo = riding ? Math.max(-0.78, Math.min(0.78, st.lean * 0.95 + ahead * 0.45)) * Math.min(1, 0.25 + v / 45) : 0;
  hangV += ((hangTo - hang) * 27 - hangV * 8.6) * sdt; // slightly under-damped: the body arrives with weight
  hang += hangV * sdt;
  if (!riding) { hang *= 1 - Math.min(1, dt * 4); hangV = 0; }
  // flat out, the rider tucks in behind the screen
  const flat = riding ? Math.max(0, Math.min(1, (k - 0.55) / 0.35)) : 0;
  tuck += (flat * flat * (3 - 2 * flat) - tuck) * Math.min(1, dt * 1.6);
  ctx.tuck = tuck;
  ctx.hang = hang; // the cockpit moves against it (bike/bike.js)
  rig.position.set(road.x(st.s) + st.x + Math.sin(st.lean) * 0.2 + hang * 0.72, road.y(st.s) + 1.42 + bob - hang * hang * 0.78 - tuck * 0.27, 0); // lower over the road: it runs faster under the eyes
  rig.rotation.set(Math.atan(road.dy(st.s)), -Math.atan(road.dx(st.s)) - (st.heading || 0), 0, 'YXZ');
  // the body answers the machine: a nod at every gear change, leaning into the pull and into the brakes
  const pull = riding && sdt > 1e-5 ? Math.max(-1, Math.min(1, (v - lastSpeed) / sdt / 17)) : 0; lastSpeed = v;
  surge += (pull - surge) * Math.min(1, sdt * 3.2);
  if (st.gear !== lastGear) { if (riding) joltV += st.gear > lastGear ? 0.34 : -0.16; lastGear = st.gear; }
  joltV += (-jolt * 190 - joltV * 13) * sdt; jolt += joltV * sdt;
  // very wide lens looking over the bike
  ctx.baseFov = ctx.portrait ? 98 : 74;
  camera.fov += (ctx.baseFov + k * k * 7 + rush * 14 + Math.max(0, surge) * 2 * rush - st.slowmo * 8 - camera.fov) * Math.min(1, dt * 4);
  // Hanging off in corners: the head goes out and down to the inside, stays close to level and looks for the exit.
  // the wind comes in gusts, so the vibration swells and fades instead of humming on one note
  const gust = 0.55 + 0.45 * Math.sin(ctx.time * 2.3) * Math.sin(ctx.time * 3.7 + 1), buzz = (k * k * 0.0012 + rush * 0.0016 * gust) * (riding ? 1 : 0);
  camera.rotation.set((ctx.portrait ? -0.21 : -0.16) + tuck * 0.035 + surge * 0.012 - jolt * 0.55 + (Math.sin(ctx.time * 83) + 0.5 * Math.sin(ctx.time * 131 + 2)) * buzz, -hang * 0.24, -hang * 0.20 - hangV * 0.012 + Math.sin(ctx.time * 61) * buzz, 'YXZ');
  // crash cinematic (st.phaseT, real seconds): thrown forward and over, jolted by every break, eyes held on the machine
  if (st.phase === 'crash') {
    const c = ctx.crashTarget;
    if (!crashing) { // which way it falls: towards whatever hit it, or over the edge of the road
      crashing = true; ctx.crashFront = st.crashCause === 'front' || (c?.kind === 'front' && st.crashCause !== 'offroad');
      if (st.crashCause === 'offroad') ctx.crashSide = st.x < 0 ? -1 : 1;
      else if (c && !ctx.crashFront) ctx.crashSide = c.x < rig.position.x ? -1 : 1;
    }
    const t = st.phaseT, go = 1 - Math.exp(-t * 0.75), side = ctx.crashSide, front = ctx.crashFront; let j = 0, r = 0;
    for (const [b, a] of CRASH_HITS) if (t > b) { const e = Math.exp(-(t - b) * 5.5) * a; j += e * Math.sin((t - b) * 52); r += e * Math.sin((t - b) * 37 + 1); }
    if (front) {
      // head-on: the rider is thrown at the frozen vehicle, stops short of it and floats back, with the machine breaking between them
      let yaw = 0;
      if (c && c.z < 0.5) {
        const tall = Math.max(0, Math.min(1, (c.height - 1.6) / 1.4)), gap = 1.28 + tall * 0.35 - 0.22 * Math.exp(-((t - 0.22) ** 2) * 14) + 0.30 * (1 - Math.exp(-t * 0.4));
        const in_ = 1 - Math.exp(-t * 14); // from the contact distance of this very crash
        rig.position.z = (c.z + c.halfL + gap) * in_;
        yaw = Math.max(-0.22, Math.min(0.22, Math.atan2(rig.position.x - c.x, gap + c.halfL * 0.5) * 0.45)); rig.position.y += (0.05 + 0.06 * tall) * go;
      }
      camera.rotation.x += -0.035 * go + j * 0.030; camera.rotation.y += yaw * go + r * 0.016; camera.rotation.z += side * 0.09 * go + r * 0.024;
    } else {
      camera.rotation.x += -0.10 * go + j * 0.030; camera.rotation.y += side * 0.10 * go + r * 0.016; camera.rotation.z += side * 0.42 * go + r * 0.030;
      rig.position.y -= 0.34 * go; rig.position.x += side * 0.22 * go;
    }
    // the body does not stop with the bike: the head is flung forward and down over the dash, then sags back
    const lunge = (1 - Math.exp(-t * 11)) * (0.4 + 0.6 * Math.exp(-t * 1.3));
    camera.position.set(0, -0.06 * lunge, -0.19 * lunge); camera.rotation.x -= 0.22 * lunge * Math.exp(-t * 1.6);
    camera.fov += (ctx.baseFov - 9 - camera.fov) * Math.min(1, dt * 1.5);
  } else {
    camera.position.set(0, 0, 0); crashing = false; ctx.crashSide = st.lean < -0.05 ? -1 : 1; }
  camera.updateProjectionMatrix();

  for (const m of modules) safe(m, 'update', ctx, sdt, dt);
  for (const m of modules) safe(m, 'preRender', ctx);
  if (atmosphere?.render && !broken.has('sky/atmosphererender')) safe({ name: 'sky/atmosphere', api: atmosphere }, 'render', ctx);
  else renderer.render(scene, camera);

  curtain.style.opacity = st.fade.toFixed(3);
  if (++frames === 3) { loading.classList.add('done'); setTimeout(() => loading.remove(), 500); }
  title.style.opacity = st.phase === 'intro' ? Math.max(0, Math.min(1, (4.6 - st.phaseT) / 0.7)).toFixed(3) : '0'; // the logo carries over from the loading screen
  if (st.phase === 'intro') title.style.setProperty('--credit', Math.max(0, Math.min(1, (st.phaseT - 0.9) / 0.8)).toFixed(3)); // the author comes in as the bike appears
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
