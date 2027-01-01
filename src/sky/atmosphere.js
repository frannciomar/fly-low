// Sky, light, weather and the final image. See SPEC.md for the module contract.
import * as THREE from 'three';
import { fogData } from './fog.js'; // must load before any material compiles
import { createLight, smooth } from './light.js';
import { createNoise } from './noise.js';
import { createDome } from './dome.js';
import { createEnv } from './env.js';
import { createPrecip, FX_LAYER } from './precip.js';
import { createRush } from './rush.js';
import { createBolt } from './bolt.js';
import { createPost } from './post.js';

const CITY = { newyork: 1, paris: 0.8, japan: 0.7, rio: 0.45, brasil: 0.35, california: 0.25 };
// Panel options (state.options). clima: what the sky heads for instead of the stage's own weather.
const CLIMA = {
  limpo: { rain: 0, snow: 0, cloud: 0.12, storm: 0, fog: 0.03 }, nublado: { rain: 0, snow: 0, cloud: 0.9, storm: 0, fog: 0.12 },
  chuva: { rain: 0.85, snow: 0, cloud: 0.94, storm: 0.22, fog: 0.32 }, tempestade: { rain: 1, snow: 0, cloud: 0.97, storm: 1, fog: 0.5 },
  neblina: { rain: 0, snow: 0, cloud: 0.72, storm: 0, fog: 1 }, neve: { rain: 0, snow: 0.95, cloud: 0.96, storm: 0, fog: 0.28 },
};
const SEASON = {
  auto: { height: 1, tint: [1, 1, 1], temp: 0 }, primavera: { height: 0.95, tint: [1.0, 1.01, 0.99], temp: 0 }, verao: { height: 1.2, tint: [1.05, 1.02, 0.94], temp: 7 },
  outono: { height: 0.72, tint: [1.08, 0.98, 0.84], temp: -5 }, inverno: { height: 0.48, tint: [0.93, 0.98, 1.08], temp: -15 },
};
// night and day temperature by biome, as shown on the dashboard
const TEMP = { serra: [6, 13], coast_rio: [24, 32], desert_atacama: [18, 31], coast_california: [15, 23], metro_ny: [9, 13], fjord_norway: [-6, -1], alps_snow: [-9, -3], paris: [10, 16], egypt: [27, 37], himalaya: [-4, 5], japan: [11, 19], brasil: [21, 28] };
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
  const noise = createNoise(), dome = createDome(noise, L.scatter);
  scene.add(dome.mesh);
  const env = createEnv(renderer, dome.envMesh);
  scene.environment = env.texture;
  // ---- graphics quality: 0 (alta) .. 4 (baixa); see TIERS in post.js ----
  const FIXED = { alta: 0, media: 2, baixa: 4 }, AUTO_START = mobile ? 2 : 1;
  const dprCap = () => window.devicePixelRatio || 1;
  let auto = !(state.quality in FIXED);
  const post = createPost(renderer, mobile, auto ? AUTO_START : FIXED[state.quality]);
  const gfx = ctx.gfx = { tier: 0, level: 2, post }; // level 2 high, 1 medium, 0 low: for every module
  const precip = createPrecip(scene, noise), rush = createRush(precip.air3d), bolt = createBolt(scene);

  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.layers.enable(1); sun.name = 'sun';
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
  hemi.layers.enable(1); hemi.name = 'ambient';
  scene.add(sun, sun.target, hemi);

  // One shadow map used twice per frame: around the rider for the world, then tight on the
  // cockpit. Desktop only; it is rendered on demand, never for mirrors or cube maps.
  let frames = 0, shadows = false, shadowTick = 0;
  renderer.shadowMap.autoUpdate = false;
  sun.shadow.radius = 2;

  function applyTier(t) {
    post.setTier(t);
    const q = post.spec, ratio = Math.min(dprCap(), q.ratio);
    if (Math.abs(renderer.getPixelRatio() - ratio) > 1e-3) { renderer.setPixelRatio(ratio); resize(); }
    gfx.tier = post.tier; gfx.level = q.fx;
    // Turning shadows on or off recompiles materials, so 'auto' never does it: it only stops drawing them.
    const want = !mobile && (auto || q.shadow > 0);
    if (want !== shadows) { shadows = want; renderer.shadowMap.enabled = want; sun.castShadow = want; }
    if (q.shadow) sun.shadow.mapSize.set(q.shadow, q.shadow);
  }
  ctx.events.on('quality', (q) => {
    auto = !(q in FIXED); warm = 0; settle = 0; retry = 12; slow = good = 0;
    applyTier(auto ? AUTO_START : FIXED[q]);
  });
  const FORWARD = 46, sr = new THREE.Vector3(), su = new THREE.Vector3();
  function aimShadow(half, depth, bias, normalBias, ahead) {
    const c = sun.shadow.camera;
    c.left = c.bottom = -half; c.right = c.top = half; c.near = 1; c.far = depth * 2;
    c.updateProjectionMatrix();
    sun.shadow.bias = bias; sun.shadow.normalBias = normalBias;
    // Locked to the texels of a map fixed to the road, so that edges do not crawl as we ride.
    const d = ctx.sunDir, t = sun.target.position, texel = (2 * half) / sun.shadow.mapSize.x;
    t.set(rig.position.x, rig.position.y, rig.position.z - ahead);
    sr.set(d.z, 0, -d.x).normalize(); su.crossVectors(d, sr);
    if (ahead > 5) {
      t.z -= state.s;
      const a = t.dot(sr), b = t.dot(su);
      t.addScaledVector(sr, Math.round(a / texel) * texel - a).addScaledVector(su, Math.round(b / texel) * texel - b);
      t.z += state.s;
    }
    sun.position.copy(d).multiplyScalar(depth).add(t);
    sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
    renderer.shadowMap.needsUpdate = true;
  }

  // ---- weather -------------------------------------------------------------------------
  let first = true, showers = 0, wetInit = false, flash = 0, nextFlash = 3, clock = 0, city = 0;
  let sky = 0, cloudShadow = 1, impact = 0, heat = 1;

  // An option was touched: the weather turns over a few real seconds, even in slow motion.
  let hurry = 0, drift = 0;
  const season = { height: 1, tint: [1, 1, 1], temp: 0 };
  ctx.events.on('option', ({ key }) => { if (['transito', 'policia', 'modo', 'idioma', 'painel', 'tema'].includes(key)) return;
    // changed by the journey itself (the end of the opening straight): the weather turns like weather does
    if (state.phase === 'riding' && !state.menuOpen && !state.slowOn) drift = 24; else { hurry = 7; drift = 0; }
  });

  function applyOptions(t, r, k, p, ease) {
    const o = state.options || {}, S = SEASON[o.estacao] || SEASON.auto, C = CLIMA[o.clima];
    season.height += (S.height - season.height) * ease; season.temp += (S.temp - season.temp) * ease;
    for (let i = 0; i < 3; i++) season.tint[i] += (S.tint[i] - season.tint[i]) * ease;
    const a = TEMP[r.stage.biome] || [15, 22], b = TEMP[r.next.biome] || a, d = 1 - L.night;
    const fixed = typeof o.temperatura === 'number';
    const degrees = fixed ? o.temperatura : mix(mix(a[0], a[1], d), mix(b[0], b[1], d), k) + S.temp;
    weather.temperature = first ? degrees : (weather.temperature ?? degrees) + (degrees - (weather.temperature ?? degrees)) * ease;
    if (C) Object.assign(t, C);
    if (!fixed && S === SEASON.auto) return;
    const cold = smooth(2.5, 0, degrees);
    if (o.estacao === 'inverno' && !C) { t.snow = Math.max(t.snow, cold * 0.55 * p); t.cloud = Math.max(t.cloud, cold * 0.6); }
    t.snow = Math.max(t.snow, t.rain * cold); t.rain *= 1 - cold; // below zero rain turns to snow
    if (!C) { const melt = smooth(3, 7, degrees); t.rain = Math.max(t.rain, t.snow * melt * 0.8); t.snow *= 1 - melt; }
  }

  function updateWeather(dt, realDt) {
    const s = state.s, r = route.at(s), a = r.stage.weather, b = r.next.weather, k = r.blend;
    const w = (key) => mix(a[key], b[key], k);
    city = mix(CITY[r.stage.id] || 0, CITY[r.next.id] || 0, k);
    const n = noise1(s / 6100 + 11.3) - 0.5, m = noise1(s / 1900 + clock / 80) - 0.5;
    // passing showers: frequent and long where the stage is wet, short elsewhere
    const p = smooth(0.38, 0.62, noise1(s / 4300 + clock / 140 + 5.7));
    const wet = w('rain');
    showers = clamp(wet * (wet > 0.5 ? 0.70 + 0.45 * p : 1.7 * p));
    // one storm cell crosses the road early in every journey: dark first, then rain, then it breaks up
    const lap = s % route.total, cell = smooth(24500, 29000, lap) * (1 - smooth(36500, 40500, lap));
    const cellRain = smooth(26500, 29500, lap) * (1 - smooth(35500, 39000, lap));
    showers = Math.max(showers, cellRain * (0.82 + 0.18 * p));
    const storm = clamp(Math.max(cell, (w('storm') || 0) * (0.55 + 0.6 * p)));
    const snow = w('snow');
    const target = {
      rain: showers,
      snow: clamp(snow * (0.55 + 0.8 * smooth(0.3, 0.7, noise1(s / 5200 + 2.2)))),
      cloud: clamp(Math.max(w('cloud') + n * 0.22 + m * 0.1, showers * 0.55 + (showers > 0.02 ? 0.4 : 0), snow * 0.75, storm * 1.1), 0.02, 0.97),
      storm,
      fog: clamp(Math.max(w('fog') * (1 + m * 0.9), cellRain * 0.5) + storm * 0.08),
      aurora: w('aurora') * (0.65 + 0.35 * noise1(clock / 25)),
    };
    hurry = Math.max(0, hurry - realDt);
    drift = Math.max(0, drift - dt);
    const pace = hurry > 0 ? 0.9 : drift > 0 ? 0.02 + 0.24 * smooth(24, 14, drift) : 0.5;
    const wdt = hurry > 0 ? Math.max(dt, realDt) : dt, q = first ? 1 : 1 - Math.exp(-wdt * pace);
    applyOptions(target, r, k, p, q);
    for (const key in target) weather[key] = (weather[key] || 0) + (target[key] - (weather[key] || 0)) * q;
    if (!wetInit) { weather.wetness = weather.rain > 0.05 ? 0.9 : 0; wetInit = true; }
    const goal = clamp(weather.rain * 1.8) * 0.95 + weather.snow * 0.15;
    const rate = hurry > 0 ? 0.16 : goal > weather.wetness ? (0.03 + 0.12 * weather.rain) : 0.014; // soaks fast, dries slowly
    weather.wetness += clamp(goal - weather.wetness, -rate * wdt, rate * wdt);

    lightning(dt);
  }

  // A strike is a leader racing down, two to four return strokes and an afterglow.
  const strokes = [];
  let boltT = 9, boltGain = 0, boltDist = 1500, boltVisible = false;
  const boltDir = new THREE.Vector3(0, 0.2, -1);
  function strike() {
    const near = Math.random() ** 1.6, spread = ctx.portrait ? 0.30 : 0.55;
    boltDist = 700 + 2900 * near;
    boltVisible = Math.random() < 0.72; // otherwise the flash stays inside the clouds
    const s = state.s, a = -Math.atan(ctx.road.dx(s)) * -1 + (Math.random() - 0.5) * 2 * spread * (boltVisible ? 1 : 1.8);
    const x = rig.position.x + Math.sin(a) * boltDist, z = -Math.cos(a) * boltDist, ground = rig.position.y - 45, top = rig.position.y + 260 + boltDist * 0.5;
    if (boltVisible) bolt.strike(x, z, ground, top);
    boltDir.set(x - rig.position.x, (top - ground) * 0.62, z).normalize();
    strokes.length = 0;
    let t = 0.05;
    for (let i = 0, n = 2 + (Math.random() * 3 | 0); i < n; i++) { strokes.push(t, i ? 0.35 + 0.55 * Math.random() : 1); t += 0.05 + Math.random() * 0.11; }
    boltT = 0; boltGain = (boltVisible ? 1 : 0.6) * (0.75 + 0.25 * Math.random());
    ctx.events.emit('lightning', { strength: clamp(1.15 - boltDist / 4600, 0.35, 1.1), distance: boltDist, visible: boltVisible });
  }
  function lightning(dt) {
    if (weather.storm > 0.3) {
      nextFlash -= dt;
      if (nextFlash < 0) { strike(); nextFlash = mix(13, 3.5, weather.storm) * (0.45 + 1.1 * Math.random()); }
    }
    boltT += dt;
    let g = 0;
    if (boltT < 1.6) for (let i = 0; i < strokes.length; i += 2) { const q = boltT - strokes[i]; if (q >= 0) g = Math.max(g, strokes[i + 1] * (0.8 * Math.exp(-q * 22) + 0.2 * Math.exp(-q * 5))); }
    flash = g * boltGain * clamp(1.25 - boltDist / 5200, 0.4, 1.1);
    bolt.set(boltVisible ? Math.max(g * boltGain, boltT < 0.05 ? 0.12 : 0) : 0, boltT < 0.05 ? boltT / 0.05 : 1);
  }

  const setV = (v, a) => v.set(a[0], a[1], a[2]);
  const setC = (c, a) => { c.r = a[0]; c.g = a[1]; c.b = a[2]; };
  const rainCol = new THREE.Vector3(), rainLamp = new THREE.Vector3(), fxLight = { ambient: rainCol, lamp: rainLamp, wind: 1, dark: 0 };
  let lastClock = state.clock, envT = 0, envElev = 9, envCloud = 9, envAmb = 1, envPending = 1;

  ctx.events.on('crash', () => { impact = 1; });
  ctx.events.on('respawn', () => { first = true; post.blink(); });

  function update(_, dt, realDt) {
    params.dt = realDt;
    clock += dt;
    impact = Math.max(0, impact - realDt * 1.6);
    updateWeather(dt, realDt);

    // cloud shadows sweeping over the road
    const gap = noise1(state.s / 420 + clock / 60);
    cloudShadow = 1 - 0.55 * smooth(0.12, 0.45, weather.cloud) * smooth(0.45, 0.75, gap);

    const fresh = light.update(state.clock, weather, city, cloudShadow, flash * (1 - 0.85 * (weather.shelter || 0)), season, first); // a strike hardly reaches inside a tunnel
    if (fresh) dome.upload(L.bakeGain);

    const u = dome.uniforms;
    u.uGain.value = L.gain / L.bakeGain;
    u.uCover.value = weather.cloud + 0.2 * Math.max(weather.rain, weather.snow); // no blue holes in a downpour
    u.uVeil.value = 0.45 * weather.snow + 0.18 * weather.rain + 0.02 * weather.storm;
    u.uDark.value = L.dark;
    u.uCirrus.value = 0.25 + 0.5 * noise1(state.s / 9000 + 1.2);
    u.uStars.value = L.stars * (1.15 - 0.75 * city); // city glow drowns the faint ones
    u.uAurora.value = weather.aurora * L.night;
    u.uTime.value = clock; u.uFlash.value = flash; u.uStorm.value = smooth(0.05, 0.85, weather.storm); u.uRain.value = weather.rain;
    u.uBolt.value.set(boltDir.x, boltDir.y, boltDir.z, flash); u.uEyeY.value = rig.position.y;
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
    f[20] = smooth(0.15, 0.7, Math.max(weather.rain, weather.storm, weather.snow, weather.fog * 1.3 - 0.2));
    f[21] = 0.55 * smooth(0.6, 0.95, weather.cloud) * (1 - 0.6 * smooth(0.4, 1, weather.fog));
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

    // rain, snow and mist catch the horizon light and, in the dark, headlights and the city
    const base = (L.side[0] + L.side[1] + L.side[2]) / 3, glow = city * L.night * 0.24;
    fxLight.dark = Math.max(L.night, L.dark * 0.45);
    rainCol.set(mix(base, L.side[0], 0.5) + glow, mix(base, L.side[1], 0.5) + glow * 0.62, mix(base, L.side[2], 0.5) + glow * 0.35).multiplyScalar(mix(1.35, 2.2, L.night)).addScalar(0.03);
    rainLamp.set(0.95, 0.94, 0.90).multiplyScalar(fxLight.dark);
    const gust = noise1(clock * 0.35) * 0.65 + noise1(clock * 1.3 + 7) * 0.35;
    fxLight.wind = 0.9 + weather.rain * 1.2 + weather.storm * (1.5 + 6.5 * gust);
    precip.update(ctx, dt, fxLight, gfx.level);
    rush.update(ctx, dt, fxLight, gfx.level);

    // environment map, only when the light has really changed
    envT += realDt;
    // time of day being swept from the panel: hours per second far above the pace of the journey
    const sweeping = Math.abs(state.clock - lastClock) > realDt * 0.05; lastClock = state.clock;
    const changed = Math.abs(L.sunElev - envElev) > 0.006 || Math.abs(weather.cloud - envCloud) > 0.07 || Math.abs(L.ambient / envAmb - 1) > 0.15;
    if (!env.busy && ((envT > (hurry > 0 || sweeping ? 0.3 : post.spec.env) && changed) || envT > 30 || first)) {
      envT = 0; envElev = L.sunElev; envCloud = weather.cloud; envPending = Math.max(L.ambient, 1e-3);
      env.start();
      sky = first ? 6 : 1; // a jump in time or place refreshes at once
    } else sky = 1;
    first = false;
    adapt(realDt);
  }

  // ---- adaptive quality ------------------------------------------------------------------
  // Steps down after a second and a half of missed frames, steps up only after a long clean run,
  // and waits ever longer after an attempt that failed, so the picture never oscillates.
  let avg = 1 / 60, slow = 0, good = 0, warm = 0, before = 0, settle = 0, dir = 0, retry = 12, sinceUp = 99, stuck = 0;
  document.addEventListener('visibilitychange', () => { warm = 0; });
  function adapt(dt) {
    if (!auto || dt <= 0) return;
    warm += dt; sinceUp += dt; stuck = Math.max(0, stuck - dt);
    if (warm < 3 || state.phase === 'crash') { avg += (Math.min(dt, 1 / 50) - avg) * 0.05; return; }
    avg += (dt - avg) * 0.05;
    if (settle > 0) {
      settle -= dt;
      if (settle <= 0 && dir > 0 && avg > before * 0.95) {
        // fewer pixels did not help: the limit is elsewhere (30 fps power saving, CPU). Give them back.
        applyTier(post.tier - 1); stuck = 90; dir = 0;
      }
      return;
    }
    if (avg > 1 / 48) { slow += dt; good = 0; } else if (avg < 1 / 57) { good += dt; slow = 0; } else slow = good = 0;
    if (slow > 1.5 && stuck <= 0 && post.tier < 4) {
      if (sinceUp < 15) retry = Math.min(300, retry * 3);
      before = avg; dir = 1; slow = good = 0; settle = 2; applyTier(post.tier + 1);
    } else if (good > retry && post.tier > 0) {
      dir = -1; sinceUp = 0; good = 0; settle = 2; applyTier(post.tier - 1);
    }
  }

  // ---- render ----------------------------------------------------------------------------
  const size = new THREE.Vector2(), vp = new THREE.Vector2(0.5, 0.55), sunUv = new THREE.Vector2(), tmp = new THREE.Vector3(), fwd = new THREE.Vector3();
  const params = { slow: 0, rays: 0, sunUv, near: NEAR, far: 6000, vp, dt: 1 / 60, tanY: 1 };

  let mascot = null;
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
      camera.layers.set(0); camera.layers.enable(FX_LAYER);
      precip.late(ctx, gfx.level, post.target.height); rush.late(ctx, post.target.height);
      if (frames++ < 2) { precip.warm(); bolt.mesh.visible = true; }
      // shadows fade with the light and are dropped on low tiers
      const useShadow = shadows && post.spec.shadow > 0 && sun.intensity > 0.02;
      if (shadows) sun.shadow.intensity = useShadow ? 1 : 0;
      if (useShadow) aimShadow(58, 160, -0.0004 * 2048 / post.spec.shadow, 0.06, FORWARD);
      renderer.autoClear = true;
      renderer.setRenderTarget(post.target);
      renderer.render(scene, camera);

      // where the road goes: centre of the radial blur
      const s = state.s + 90;
      ctx.road.toWorld(s, 0, 1.2, state.s, tmp).project(camera);
      vp.x += (clamp(tmp.x * 0.5 + 0.5, 0.15, 0.85) - vp.x) * 0.25;
      vp.y += (clamp(tmp.y * 0.5 + 0.5, 0.3, 0.8) - vp.y) * 0.25;

      // where the mascot is, so that the blur goes around it
      mascot ||= scene.getObjectByName('mascot');
      const A = post.uniforms.uAngel.value; A.z = 0;
      if (mascot?.visible && frames > 3) {
        const g = mascot.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
        const reach = (g.boundingSphere.radius + g.boundingSphere.center.length()) * mascot.matrixWorld.getMaxScaleOnAxis();
        tmp.setFromMatrixPosition(mascot.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
        const ahead = Math.max(0.3, -tmp.z - reach * 0.5); // its near half looks the largest
        tmp.applyMatrix4(camera.projectionMatrix); A.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5, reach * 1.15 / (2 * Math.tan(camera.fov * Math.PI / 360) * ahead));
      }

      camera.getWorldDirection(fwd);
      tmp.set(L.sunDir[0], L.sunDir[1], L.sunDir[2]);
      const facing = fwd.dot(tmp);
      tmp.multiplyScalar(1000).add(rig.position).project(camera);
      sunUv.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5);
      const e = L.sunElev;
      params.rays = !post.spec.rays ? 0 : smooth(0.35, 0.8, facing) * smooth(-0.05, 0.02, e) * mix(0.35, 1, smooth(0.5, 0.05, e)) * (1 - L.dark) * 0.8;
      params.slow = frames < 3 ? 0.01 : state.slowmo;

      const k = state.phase === 'riding' ? state.speed : 0, rel = k / 117, top = smooth(0.72, 1, rel);
      const U = post.uniforms;
      // the shutter opens with speed: close things smear into lines well before the top end
      const pace = smooth(36, 75, k), rushing = smooth(75, 112, k);
      U.uTravel.value = k * (0.0085 + 0.0020 * pace + 0.0035 * rushing) * (1 - 0.55 * state.slowmo);
      // edges smear and stretch from about 150 km/h and close in above 350; the road ahead stays sharp
      U.uEdge.value = (0.055 * pace + 0.145 * rushing) * (1 - 0.6 * state.slowmo) + 0.05 * state.slowmo + 0.25 * impact;
      heat += ((weather.shelter > 0 ? 0 : 1) - heat) * Math.min(1, params.dt * 5); // no hot air over a road in the shade
      U.uHeat.value = (heat < 0.01 ? 0 : heat) * smooth(29, 39, weather.temperature || 0) * (1 - weather.rain) * (1 - weather.cloud * 0.5) * (1 - 0.7 * L.night);
      U.uWarp.value = 0.07 * top * (1 - 0.8 * state.slowmo) * (1 + 0.12 * Math.sin(ctx.time * 31)) + 0.02 * rel;
      U.uImpact.value = impact;
      // how bright the picture wants to be: a night stays a night, a gloomy sky stays gloomy
      U.uKey.value = mix(mix(0.20, 0.15, L.dark), 0.058 + 0.02 * city, L.night);
      params.tanY = Math.tan(camera.fov * Math.PI / 360);
      U.uTime.value = ctx.time % 100;
      U.uDark.value = L.night;
      const c = L.sunCol, mc = Math.max(c[0], c[1], c[2], 1e-3);
      U.uRayCol.value.set(c[0] / mc, c[1] / mc, c[2] / mc);
      post.composite(params);
      renderer.autoClear = false;
      precip.air(renderer, camera, post.target, post.uniforms, NEAR, frames < 3);
      precip.beads.render(renderer, camera, post.target, weather, state.slowmo, gfx.level, NEAR, camera.far, frames < 3);

      // cockpit, sharp, straight to the canvas
      camera.near = near; camera.updateProjectionMatrix();
      camera.layers.set(1);
      if (useShadow && post.tier < 2) aimShadow(1.7, 12, -0.0006, 0.006, 0.7);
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
  applyTier(post.tier);
  resize();
  return { update, resize, render };
}
