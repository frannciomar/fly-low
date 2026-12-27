import * as THREE from 'three';
import { road, route } from './core/road.js';
import { createGame, createEvents } from './core/game.js';
import { AUTHOR } from './config.js';

const canvas = document.getElementById('view');
const title = document.getElementById('title');
const curtain = document.getElementById('curtain');
title.textContent = `Um game de ${AUTHOR}`;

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
  state: game.state, crash: game.crash,
  weather: { cloud: 0, rain: 0, snow: 0, fog: 0, aurora: 0, wetness: 0 },
  sunDir: new THREE.Vector3(0, 1, 0), night: 0,
  police: { active: false, distance: 999, heli: 0 },
  quality: { mobile }, width: 1, height: 1, portrait: true, time: 0,
};
window.__ctx = ctx;

// Each module is independent: a failure in one must not black out the game.
const modules = [];
const names = ['sky/atmosphere', 'world/world', 'traffic/traffic', 'bike/bike', 'audio/audio'];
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

const broken = new Set();
function safe(m, fn, ...args) {
  if (!m.api[fn] || broken.has(m.name + fn)) return;
  try { m.api[fn](...args); } catch (e) { broken.add(m.name + fn); console.error(`[module ${m.name}.${fn}]`, e); }
}

let last = performance.now();
let shake = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const sdt = game.update(dt);
  ctx.time += sdt;
  const st = ctx.state;

  // camera: rider's eyes
  const k = st.speed / 86;
  shake = (st.offroad ? 0.02 : 0.0022 * k) * (st.phase === 'riding' ? 1 : 0.25);
  const bob = Math.sin(ctx.time * 47) * shake + Math.sin(ctx.time * 31) * shake * 0.6;
  rig.position.set(road.x(st.s) + st.x + Math.sin(st.lean) * 0.35, road.y(st.s) + 1.32 + bob - Math.abs(st.lean) * 0.12, 0);
  rig.rotation.set(Math.atan(road.dy(st.s)), -Math.atan(road.dx(st.s)), 0, 'YXZ');
  const baseFov = ctx.portrait ? 82 : 66;
  camera.fov += (baseFov + k * k * 14 - st.slowmo * 8 - camera.fov) * Math.min(1, dt * 4);
  camera.rotation.set(-0.11 - k * 0.02, -st.steer * 0.02, -st.lean * 0.55);
  camera.updateProjectionMatrix();

  for (const m of modules) safe(m, 'update', ctx, sdt, dt);
  for (const m of modules) safe(m, 'preRender', ctx);
  if (atmosphere?.render && !broken.has('sky/atmosphererender')) safe({ name: 'sky/atmosphere', api: atmosphere }, 'render', ctx);
  else renderer.render(scene, camera);

  curtain.style.opacity = st.fade.toFixed(3);
  title.style.opacity = st.phase === 'intro' ? Math.max(0, Math.min(1, st.phaseT / 1.0, (3.0 - st.phaseT) / 0.6)).toFixed(3) : '0';
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
