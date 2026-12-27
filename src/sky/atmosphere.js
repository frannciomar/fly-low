// Sky, light, weather and the final image. See SPEC.md for the module contract.
import * as THREE from 'three';
import { fogData } from './fog.js'; // must load before any material compiles
import { createLight, smooth } from './light.js';
import { createNoise } from './noise.js';
import { createDome } from './dome.js';
import { createEnv } from './env.js';
import { createPrecip } from './precip.js';
import { createPost } from './post.js';

const CITY = { newyork: 1, paris: 0.8, japan: 0.7, rio: 0.45, brasil: 0.35, california: 0.25 };
const MIST_H = 22; // metres
const NEAR = 0.25; // near plane of the world pass: six times better depth precision than 0.05

// smooth 1D value noise, 0..1
const h1 = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
const noise1 = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return h1(i) + (h1(i + 1) - h1(i)) * u; };
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export function create(ctx) {
  const { renderer, scene, camera, rig, state, route, weather } = ctx;
  const mobile = ctx.quality.mobile;

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene.background = null;
  scene.fog = new THREE.FogExp2(0x8090a0, 0.0004);

  const light = createLight(), L = light.L;
  const dome = createDome(createNoise(), L.scatter);
  scene.add(dome.mesh);
  const env = createEnv(renderer, dome.envMesh);
  scene.environment = env.texture;
  const post = createPost(renderer, mobile);
  const precip = createPrecip(scene, mobile);

  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.layers.enable(1); sun.name = 'sun';
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
  hemi.layers.enable(1); hemi.name = 'ambient';
  scene.add(sun, sun.target, hemi);

  // One shadow map used twice per frame: around the rider for the world, then tight on the
  // cockpit. Desktop only; it is rendered on demand, never for mirrors or cube maps.
  const shadows = !mobile;
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.autoUpdate = false;
  sun.castShadow = shadows;
  if (shadows) {
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 2;
  }
  const FORWARD = 46;
  function aimShadow(half, depth, bias, normalBias, ahead) {
    const c = sun.shadow.camera;
    c.left = c.bottom = -half; c.right = c.top = half; c.near = 1; c.far = depth * 2;
    c.updateProjectionMatrix();
    sun.shadow.bias = bias; sun.shadow.normalBias = normalBias;
    sun.target.position.set(rig.position.x, rig.position.y, rig.position.z - ahead);
    sun.position.copy(ctx.sunDir).multiplyScalar(depth).add(sun.target.position);
    sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
    renderer.shadowMap.needsUpdate = true;
  }

  // ---- weather -------------------------------------------------------------------------
  let first = true, showers = 0, wetInit = false, flash = 0, nextFlash = 6, clock = 0, city = 0;
  let sky = 0, cloudShadow = 1, impact = 0;

  function updateWeather(dt) {
    const s = state.s, r = route.at(s), a = r.stage.weather, b = r.next.weather, k = r.blend;
    const w = (key) => mix(a[key], b[key], k);
    city = mix(CITY[r.stage.id] || 0, CITY[r.next.id] || 0, k);
    const n = noise1(s / 6100 + 11.3) - 0.5, m = noise1(s / 1900 + clock / 80) - 0.5;
    // passing showers: frequent and long where the stage is wet, short elsewhere
    const p = smooth(0.38, 0.62, noise1(s / 4300 + clock / 140 + 5.7));
    const wet = w('rain');
    showers = clamp(wet * (wet > 0.5 ? 0.45 + 0.75 * p : 1.7 * p));
    const snow = w('snow');
    const target = {
      rain: showers,
      snow: clamp(snow * (0.55 + 0.8 * smooth(0.3, 0.7, noise1(s / 5200 + 2.2)))),
      cloud: clamp(Math.max(w('cloud') + n * 0.22 + m * 0.1, showers * 0.55 + (showers > 0.02 ? 0.4 : 0), snow * 0.75), 0.02, 0.96),
      fog: clamp(w('fog') * (1 + m * 0.9)),
      aurora: w('aurora') * (0.65 + 0.35 * noise1(clock / 25)),
    };
    const q = first ? 1 : 1 - Math.exp(-dt * 0.5);
    for (const key in target) weather[key] += (target[key] - weather[key]) * q;
    if (!wetInit) { weather.wetness = weather.rain > 0.05 ? 0.9 : 0; wetInit = true; }
    const goal = clamp(weather.rain * 1.8) * 0.95 + weather.snow * 0.15;
    const rate = goal > weather.wetness ? (0.03 + 0.12 * weather.rain) : 0.014; // soaks fast, dries slowly
    weather.wetness += clamp(goal - weather.wetness, -rate * dt, rate * dt);

    // lightning
    flash = Math.max(0, flash - dt * (3.5 + 10 * Math.random()));
    if (weather.rain > 0.55 && L.night > 0.2 || flash > 0) {
      nextFlash -= dt;
      if (nextFlash < 0) {
        flash = 0.7 + 0.5 * Math.random();
        nextFlash = Math.random() < 0.45 ? 0.12 + Math.random() * 0.2 : 7 + Math.random() * 18;
        ctx.events.emit('lightning', { strength: flash });
      }
    }
  }

  const setV = (v, a) => v.set(a[0], a[1], a[2]);
  const setC = (c, a) => { c.r = a[0]; c.g = a[1]; c.b = a[2]; };
  const rainCol = new THREE.Vector3(), rainLamp = new THREE.Vector3();
  let envT = 0, envElev = 9, envCloud = 9, envAmb = 1, envPending = 1, stageId = '';

  ctx.events.on('crash', () => { impact = 1; });
  ctx.events.on('respawn', () => { first = true; });

  function update(_, dt, realDt) {
    clock += dt;
    impact = Math.max(0, impact - realDt * 1.6);
    updateWeather(dt);

    // cloud shadows sweeping over the road
    const gap = noise1(state.s / 420 + clock / 60);
    cloudShadow = 1 - 0.55 * smooth(0.12, 0.45, weather.cloud) * smooth(0.45, 0.75, gap);

    const fresh = light.update(state.clock, weather, city, cloudShadow, flash * 0.35);
    if (fresh) dome.upload(L.bakeGain);

    const u = dome.uniforms;
    u.uGain.value = L.gain / L.bakeGain;
    u.uCover.value = weather.cloud; u.uDark.value = L.dark;
    u.uCirrus.value = 0.25 + 0.5 * noise1(state.s / 9000 + 1.2);
    u.uStars.value = L.stars; u.uAurora.value = weather.aurora * L.night;
    u.uTime.value = clock; u.uFlash.value = flash; u.uEyeY.value = rig.position.y;
    u.uFrame.value = (u.uFrame.value + 1) % 32;
    u.uSteps.value = post.spec.clouds;
    setV(u.uSun.value, L.sunDir); setV(u.uSunCol.value, L.sunCol); setV(u.uCloudDir.value, L.cloudDir);
    setV(u.uCloudSun.value, L.cloudSun); setV(u.uCloudAmb.value, L.cloudAmb); setV(u.uCirrusCol.value, L.cirrus);
    setV(u.uNightCol.value, L.nightCol); setV(u.uMoon.value, L.moonDir); setV(u.uMoonCol.value, L.moonCol); setV(u.uGround.value, L.ground);
    // kilometres travelled under the clouds, plus wind
    u.uOff.value.set(rig.position.x / 1000 + 3 + clock * 0.008, -state.s / 1000 + 5 + clock * 0.004);

    // fog
    const f = fogData, set = (i, c, w) => { f[i] = c[0]; f[i + 1] = c[1]; f[i + 2] = c[2]; f[i + 3] = w; };
    set(0, L.toward, L.haze); set(4, L.side, L.mist); set(8, L.anti, 1 / MIST_H);
    set(12, L.isMoon && L.sunElev < -0.17 ? L.moonDir : L.sunDir, 1); set(16, L.glow, 24);
    setC(scene.fog.color, L.side);
    scene.fog.density = L.haze * 1.3 + L.mist * 0.4;

    // lights
    ctx.night = L.night;
    ctx.sunDir.set(L.lightDir[0], L.lightDir[1], L.lightDir[2]);
    const m = Math.max(L.lightCol[0], L.lightCol[1], L.lightCol[2], 1e-4);
    sun.intensity = m; sun.color.r = L.lightCol[0] / m; sun.color.g = L.lightCol[1] / m; sun.color.b = L.lightCol[2] / m;
    setC(hemi.color, L.hemiSky); setC(hemi.groundColor, L.hemiGround);
    hemi.intensity = 0.62;
    scene.environmentIntensity = 0.42 * clamp(L.ambient / envAmb, 0.4, 2.5);
    if (!shadows) {
      sun.target.position.copy(rig.position);
      sun.position.copy(ctx.sunDir).multiplyScalar(100).add(rig.position);
    } else sun.position.copy(ctx.sunDir).multiplyScalar(160).add(sun.target.position);

    // rain and snow catch the horizon light and, at night, the headlight
    const base = (L.side[0] + L.side[1] + L.side[2]) / 3;
    rainCol.set(mix(base, L.side[0], 0.5), mix(base, L.side[1], 0.5), mix(base, L.side[2], 0.5)).multiplyScalar(1.25).addScalar(0.02 + flash);
    rainLamp.set(0.75, 0.78, 0.85).multiplyScalar(L.night * 0.7);
    precip.update(ctx, dt, rainCol, rainLamp);

    // environment map, only when the light has really changed
    envT += realDt;
    const changed = Math.abs(L.sunElev - envElev) > 0.006 || Math.abs(weather.cloud - envCloud) > 0.07 || Math.abs(L.ambient / envAmb - 1) > 0.15;
    if (!env.busy && ((envT > 3 && changed) || envT > 25 || first)) {
      envT = 0; envElev = L.sunElev; envCloud = weather.cloud; envPending = Math.max(L.ambient, 1e-3);
      env.start();
      sky = first ? 6 : 1; // a jump in time or place refreshes at once
    } else sky = 1;
    first = false;
    adapt(realDt);
  }

  // ---- adaptive quality ------------------------------------------------------------------
  let avg = 1 / 60, slow = 0, good = 0, warm = 0, before = 0, settle = 0, locked = false, lastStep = 0, ceiling = 0;
  document.addEventListener('visibilitychange', () => { warm = 0; });
  function adapt(dt) {
    warm += dt;
    if (warm < 3 || dt <= 0) return;
    avg += (dt - avg) * 0.05;
    if (settle > 0) {
      settle -= dt;
      if (settle <= 0 && lastStep > 0 && avg > before * 0.94) {
        // fewer pixels did not help: the limit is elsewhere (30 fps power saving, CPU)
        post.setTier(post.tier - 1); locked = true;
      }
      return;
    }
    if (avg > 1 / 47) { slow += dt; good = 0; } else if (avg < 1 / 57) { good += dt; slow = 0; } else { slow = good = 0; }
    if (slow > 1.2 && !locked && post.tier < post.tiers.length - 1) {
      before = avg; lastStep = 1; post.setTier(post.tier + 1); ceiling = Math.max(ceiling, post.tier); slow = 0; settle = 2;
    } else if (good > 12 && ceiling === 0 && post.tier > 0) { // started below the top and has headroom
      lastStep = -1; post.setTier(post.tier - 1); good = 0; settle = 2;
    }
  }

  // ---- render ----------------------------------------------------------------------------
  const size = new THREE.Vector2(), vp = new THREE.Vector2(0.5, 0.55), sunUv = new THREE.Vector2(), tmp = new THREE.Vector3(), fwd = new THREE.Vector3();
  const params = { slow: 0, rays: 0, sunUv, near: NEAR, far: 6000, vp };

  function resize() {
    renderer.getDrawingBufferSize(size);
    post.setSize(size.x, size.y);
  }

  function render() {
    for (let i = 0; i < sky && env.busy; i++) if (env.step()) envAmb = envPending;

    const mask = camera.layers.mask, near = camera.near;
    const autoWorld = scene.matrixWorldAutoUpdate, autoClear = renderer.autoClear;
    scene.updateMatrixWorld();
    scene.matrixWorldAutoUpdate = false;

    try {
      // world
      camera.near = NEAR; camera.updateProjectionMatrix();
      camera.layers.set(0);
      // shadows fade with the light and are dropped on low tiers
      const useShadow = shadows && post.tier < 3 && sun.intensity > 0.02;
      if (shadows) sun.shadow.intensity = useShadow ? 1 : 0;
      if (useShadow) aimShadow(58, 160, -0.0004, 0.06, FORWARD);
      renderer.autoClear = true;
      renderer.setRenderTarget(post.target);
      renderer.render(scene, camera);

      // where the road goes: centre of the radial blur
      const s = state.s + 90;
      ctx.road.toWorld(s, 0, 1.2, state.s, tmp).project(camera);
      vp.x += (clamp(tmp.x * 0.5 + 0.5, 0.15, 0.85) - vp.x) * 0.25;
      vp.y += (clamp(tmp.y * 0.5 + 0.5, 0.3, 0.8) - vp.y) * 0.25;

      camera.getWorldDirection(fwd);
      tmp.set(L.sunDir[0], L.sunDir[1], L.sunDir[2]);
      const facing = fwd.dot(tmp);
      tmp.multiplyScalar(1000).add(rig.position).project(camera);
      sunUv.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5);
      const e = L.sunElev;
      params.rays = post.tier >= 3 ? 0 : smooth(0.35, 0.8, facing) * smooth(-0.05, 0.02, e) * mix(0.35, 1, smooth(0.5, 0.05, e)) * (1 - L.dark) * 0.8;
      params.slow = state.slowmo;

      const k = state.phase === 'riding' ? state.speed : 0, rel = k / 86;
      const U = post.uniforms;
      U.uTravel.value = k * (0.0085 + 0.022 * state.slowmo);
      U.uEdge.value = 0.055 * rel * rel + 0.17 * state.slowmo + 0.25 * impact;
      U.uImpact.value = impact;
      U.uTime.value = ctx.time % 100;
      U.uDark.value = L.night;
      const c = L.sunCol, mc = Math.max(c[0], c[1], c[2], 1e-3);
      U.uRayCol.value.set(c[0] / mc, c[1] / mc, c[2] / mc);
      post.composite(params);

      // cockpit, sharp, straight to the canvas
      camera.near = near; camera.updateProjectionMatrix();
      camera.layers.set(1);
      if (useShadow) aimShadow(1.7, 12, -0.0006, 0.006, 0.7);
      renderer.setRenderTarget(null);
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scene, camera);
    } finally {
      camera.near = near; camera.updateProjectionMatrix();
      camera.layers.mask = mask;
      scene.matrixWorldAutoUpdate = autoWorld;
      renderer.autoClear = autoClear;
      renderer.setRenderTarget(null);
    }
  }

  ctx.sky = L; // read-only extras for other modules: sunCol, moonDir, side (horizon colour)...
  resize();
  return { update, resize, render };
}
