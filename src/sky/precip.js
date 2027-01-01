// Rain, snow, splashes, mist banks, rain curtains and spray thrown up by vehicles.
// Everything lives in a volume in front of the camera (never behind it, never in the mirrors:
// layer 2 is only drawn by the main view) but stays anchored to the world, so drops rush past
// with speed and hang in the air during slow motion. Four draw calls in the heaviest storm.
import * as THREE from 'three';
import { FOG_GLSL, fogData } from './fog.js';
import { createBeads } from './beads.js';
import { ADAPT } from './post.js';

export const FX_LAYER = 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const hash = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const wrap = (x, m) => ((x % m) + m) % m;
const mix = (a, b, t) => a + (b - a) * t;

// instances per level: baixa, media, alta
const COUNT = {
  drops: [1700, 3000, 5200], sheets: [190, 360, 640], splashes: [90, 320, 760], snow: [700, 1700, 3400],
  banks: [2, 5, 8], curtains: [0, 3, 5], trail: [3, 5, 7], vehicles: [3, 5, 8],
};

// headlight cone and oncoming headlamps scattered by water
export const LIT = /* glsl */`
uniform vec3 uAmb, uLamp, uFwd;
uniform vec4 uVL[4];
vec3 waterLight(vec3 rel) {
  float d = length(rel) + 1e-3;
  float cone = smoothstep(0.80, 0.985, dot(rel / d, uFwd)) * exp(-d * 0.045);
  vec3 c = uAmb + uLamp * (cone * 1.5 + 0.10 * exp(-d * 0.25));
  for (int i = 0; i < 4; i++) { vec3 q = rel - uVL[i].xyz; c += vec3(1.0, 0.94, 0.82) * uVL[i].w / (1.0 + dot(q, q) * 0.30); }
  return c;
}`;

const STREAK_VERT = /* glsl */`
attribute vec3 aBase;
uniform vec4 uRoof; // sheltered stretch: metres ahead from, to | centre x from the eye, half width
uniform vec3 uBox, uOrg, uOffset, uEye, uVel;
uniform float uShutter, uWidth, uSway, uTime, uNearFade, uMinPx, uFloor, uRound;
uniform sampler2D tEye; uniform float uKey;
varying vec2 vQ; varying float vA; varying float vSeed; varying vec3 vC; varying float vZ;
${LIT}
void main() {
  vZ = 1.0;
  vec3 p = mod(aBase * uBox + uOffset, uBox) - uBox * uOrg;
  p.xy += uSway * vec2(sin(uTime * 1.7 + aBase.y * 40.0), cos(uTime * 1.3 + aBase.x * 40.0));
  vec4 h = viewMatrix * vec4(uEye + p, 1.0);
  vec4 t = viewMatrix * vec4(uEye + p - uVel * uShutter, 1.0);
  float z = max(-h.z, 0.05);
  // outside the picture: collapse the quad before rasterisation
  vec4 clip = projectionMatrix * h;
  float ahead = -(uEye.z + p.z);
  bool dry = ahead > uRoof.x && ahead < uRoof.y && abs(p.x - uRoof.z) < uRoof.w;
  if (dry || -t.z < 0.2 || abs(clip.x) > clip.w * 1.5 + 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vQ = vec2(0.0); vA = 0.0; vSeed = 0.0; vC = vec3(0.0); return; }
  float w = max(uWidth, uMinPx * z) * (0.7 + 0.6 * aBase.z);
  vec3 ax = h.xyz - t.xyz;
  float len = length(ax);
  ax = len > 1e-4 ? ax / len : vec3(0.0, 1.0, 0.0);
  vec3 side = cross(ax, normalize(h.xyz + vec3(0.0, 0.0, -1e-3)));
  float sl = length(side);
  side = sl > 1e-3 ? side / sl : vec3(1.0, 0.0, 0.0);
  vec3 q = mix(t.xyz - ax * w * 0.5, h.xyz + ax * w * 0.5, position.y) + side * (position.x - 0.5) * w;
  vQ = position.xy; vSeed = aBase.x * 91.0;
  float far = uBox.z * uOrg.z;
  // drops coming straight at the eye would read as stars: they fade out around the point we ride to
  float end = mix(smoothstep(0.02, 0.20, sl), 1.0, uRound);
  vA = smoothstep(uNearFade * 0.3, uNearFade, z) * smoothstep(far, far * 0.6, z) * min(1.0, uWidth / (uMinPx * z) + uFloor) * end;
  vC = waterLight(p) * ${ADAPT};
  vZ = -q.z;
  gl_Position = projectionMatrix * vec4(q, 1.0);
}`;
// Falling water and snow are drawn on the finished picture (the blur of the road would smear them), so
// they look up for themselves what stands in front of them.
export const HIDE = /* glsl */`
uniform sampler2D tDepth; uniform vec2 uRes, uNF; varying float vZ;
float clearOf() {
  float d = textureLod(tDepth, gl_FragCoord.xy / uRes, 0.0).x;
  return clamp((uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)) - vZ) * 2.0, 0.0, 1.0);
}`;
export const OUT = /* glsl */`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;
const DROP_FRAG = /* glsl */`${HIDE}
uniform float uAlpha, uRound;
varying vec2 vQ; varying float vA; varying float vSeed; varying vec3 vC;
void main() {
  vec2 c = vQ * 2.0 - 1.0;
  // a falling drop is a tiny lens: bright core, soft tail
  float core = 1.0 - c.x * c.x;
  float a = mix(core * smoothstep(0.0, 0.75, vQ.y) * (1.0 - smoothstep(0.93, 1.0, vQ.y)), smoothstep(1.0, 0.15, length(c)), uRound);
  gl_FragColor = vec4(vC * (1.0 + 0.5 * core * vQ.y * (1.0 - uRound)), a * vA * uAlpha * clearOf());${OUT}
}`;
// one quad = a handful of distant drops
const SHEET_FRAG = /* glsl */`${HIDE}
uniform float uAlpha;
varying vec2 vQ; varying float vA; varying float vSeed; varying vec3 vC;
float h(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  float x = vQ.x * 11.0, id = floor(x) + floor(vSeed) * 7.0, f = abs(fract(x) - 0.5) * 2.0;
  float y = fract(vQ.y * 1.15 + h(id * 1.7));
  float a = (1.0 - f) * smoothstep(0.0, 0.45, y) * smoothstep(1.0, 0.6, y) * (0.25 + 0.75 * h(id * 3.1));
  a *= smoothstep(0.0, 0.25, vQ.y) * smoothstep(1.0, 0.75, vQ.y);
  gl_FragColor = vec4(vC, a * vA * uAlpha * clearOf());${OUT}
}`;

const SPLASH_VERT = /* glsl */`
attribute vec3 aBase;
uniform vec3 uEye, uRX, uRY; // road centre x and height as quadratics of the distance ahead
uniform float uTravel, uTime, uHalf;
uniform vec4 uRoof;
varying vec2 vQ; varying float vT; varying float vA; varying vec3 vC;
float h(float n) { return fract(sin(n) * 43758.5453); }
${LIT}
void main() {
  const float L = 22.0;
  float cyc = uTime * (3.6 + 1.6 * aBase.y) + aBase.y * 17.0, id = floor(cyc);
  vT = cyc - id;
  float d = mod((aBase.z + h(id + aBase.x * 77.0)) * L - uTravel, L) + 1.3;
  vec3 q = vec3(1.0, d, d * d);
  vec3 w = vec3(dot(uRX, q) + (h(id * 1.3 + aBase.x * 51.0) * 2.0 - 1.0) * uHalf, dot(uRY, q) + 0.005, uEye.z - d);
  float s = (0.55 + 0.9 * h(aBase.x * 13.0 + id)) * (0.45 + 0.55 * sqrt(vT));
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vQ = vec2(position.x * 2.0 - 1.0, position.y);
  vC = waterLight(w - uEye);
  vA = smoothstep(L, L * 0.55, d) * smoothstep(2.0, 8.0, d) * (d > uRoof.x && d < uRoof.y ? 0.0 : 1.0);
  w += right * vQ.x * 0.085 * s + vec3(0.0, vQ.y * 0.10 * s, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const SPLASH_FRAG = /* glsl */`
uniform float uAlpha;
varying vec2 vQ; varying float vT; varying float vA; varying vec3 vC;
float sq(float x) { return x * x; }
void main() {
  float x = abs(vQ.x), y = vQ.y;
  float wall = exp(-sq((x - 0.28 - 0.55 * y * (0.5 + vT)) * 9.0)) * smoothstep(0.75, 0.0, y);
  float ring = exp(-sq((x - 0.9 * vT) * 7.0)) * smoothstep(0.10, 0.0, y);
  vec2 b = vec2(x - 0.35 - 0.3 * vT, y - 0.75 * vT * (1.6 - vT));
  float bead = smoothstep(0.10, 0.02, length(b));
  float a = (wall * (1.0 - vT) + ring * 0.6 + bead * 0.9) * (1.0 - vT * vT);
  gl_FragColor = vec4(vC * 1.25, a * vA * uAlpha);
}`;

// soft volumes: 0 mist bank, 1 rain curtain, 2 spray
const PUFF_VERT = /* glsl */`
attribute vec4 iP; attribute vec4 iQ; // centre, width | height, alpha, seed, kind
uniform vec3 uEye;
varying vec2 vQ; varying vec4 vK; varying vec3 vRel; varying vec3 vC;
${LIT}
void main() {
  vec3 rel = iP.xyz - uEye;
  vec3 right = normalize(vec3(-rel.z, 0.0, rel.x) + vec3(1e-4, 0.0, 0.0));
  vec2 c = position.xy - 0.5;
  vec3 w = iP.xyz + right * c.x * iP.w + vec3(0.0, c.y * iQ.x, 0.0);
  vQ = position.xy; vK = vec4(iQ.y, iQ.z, iQ.w, iP.w / iQ.x);
  vRel = w - uEye;
  vC = waterLight(iQ.w > 1.5 ? rel : rel * 0.6 + vec3(0.0, 0.0, -6.0));
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const PUFF_FRAG = /* glsl */`
varying vec2 vQ; varying vec4 vK; varying vec3 vRel; varying vec3 vC;
uniform sampler2D uNoise; uniform float uTime, uGlow;
${FOG_GLSL}
void main() {
  vec2 c = vQ * 2.0 - 1.0;
  float s = vK.y, a; vec3 col;
  vec3 fog = flFogColor(normalize(vRel));
  if (vK.z < 0.5) {
    vec2 u = vec2(vQ.x * vK.w * 0.085, vQ.y * 0.10) + s;
    float w = texture2D(uNoise, u * 0.8 + vec2(uTime * 0.004, uTime * 0.002)).b;
    float n = texture2D(uNoise, u + vec2(uTime * 0.011, -uTime * 0.003) + w * 0.10).b * 0.65 + w * 0.5;
    a = smoothstep(0.28, 0.95, n * (0.55 + 0.75 * (1.0 - vQ.y))) * smoothstep(1.0, 0.45, abs(c.x)) * smoothstep(0.0, 0.22, vQ.y) * smoothstep(1.0, 0.55, vQ.y);
    col = fog * (0.95 + 0.25 * n) + vC * uGlow * 0.35;
  } else if (vK.z < 1.5) {
    float x = vQ.x * vK.w * 0.55 + vQ.y * 0.10 + s;
    float n = texture2D(uNoise, vec2(x, vQ.y * 0.07 + uTime * 0.55)).b * 0.55 + texture2D(uNoise, vec2(x * 0.27 + 0.3, vQ.y * 0.05 + uTime * 0.2)).b * 0.6;
    a = smoothstep(0.35, 0.95, n) * smoothstep(1.0, 0.3, abs(c.x)) * smoothstep(0.0, 0.2, vQ.y) * smoothstep(1.0, 0.5, vQ.y);
    col = fog * (0.82 + 0.5 * n);
  } else {
    float n = texture2D(uNoise, vQ * 0.22 + s + vec2(0.0, -uTime * 0.05)).b * 0.6 + texture2D(uNoise, vQ * 0.6 - s).g * 0.5;
    a = smoothstep(1.0, 0.1, length(c)) * smoothstep(0.2, 0.9, n);
    col = vC * 1.1 + fog * 0.25;
  }
  gl_FragColor = vec4(col, a * vK.x);
}`;

export function createPrecip(scene, noise) {
  const v = () => ({ value: new THREE.Vector3() }), n = (x = 0) => ({ value: x });
  const vl = { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) };
  const shared = { uAmb: v(), uLamp: v(), uFwd: v(), uVL: vl, uEye: v(), uTime: n(), uRoof: { value: new THREE.Vector4(0, 0, 0, 0) } };
  // tunnels and galleries of the world module, if it offers them
  let roofAt = () => null, tunnelAt = () => true;
  import('../world/biomes.js').then((m) => { if (m.roofAt) roofAt = m.roofAt; if (m.tunnelAt) tunnelAt = m.tunnelAt; }).catch(() => {});
  function shelter(ctx, s, eyeX) {
    const R = shared.uRoof.value.set(0, 0, 0, 0);
    let t = null;
    for (let d = 0; d <= 80 && !t; d += 20) t = roofAt(s + d, d ? 0 : 6); // the one overhead, or the next within reach of the rain
    if (!t) return R;
    const a = t[0] - s, b = t[1] - s, mid = Math.min(Math.max(a, 0) + 12, b);
    // under a mountain there is no open side: nothing falls between the portals, however the bore bends
    const closed = a < 0 && tunnelAt(ctx.route.at(s).stage.biome, s, 6);
    return R.set(a, b, ctx.road.x(s + mid) - eyeX, closed ? 1e4 : ctx.road.halfWidth(s + mid) + 3.5);
  }
  const all = [], air = new THREE.Scene(), inAir = [];
  const sees = { tDepth: { value: null }, tEye: { value: null }, uKey: n(0.16), uRes: { value: new THREE.Vector2(1, 1) }, uNF: { value: new THREE.Vector2(0.25, 6000) } };

  function mesh(name, vert, frag, geo, uniforms, order) {
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      name, vertexShader: vert, fragmentShader: frag, uniforms: { ...shared, ...uniforms },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false, toneMapped: false,
    }));
    m.name = 'fx-' + name; m.frustumCulled = false; m.visible = false; m.renderOrder = order; m.layers.set(FX_LAYER);
    scene.add(m); all.push(m);
    return m;
  }
  function quad() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 0;
    return g;
  }
  function random(count) {
    const g = quad(), a = new Float32Array(count * 3);
    for (let i = 0; i < a.length; i++) a[i] = Math.random();
    g.setAttribute('aBase', new THREE.InstancedBufferAttribute(a, 3));
    return g;
  }
  function streaks(name, frag, count, box, org, o, order) {
    const u = {
      uBox: { value: new THREE.Vector3(...box) }, uOrg: { value: new THREE.Vector3(...org) }, uOffset: v(), uVel: v(), uShutter: n(),
      uWidth: n(o.width), uSway: n(o.sway || 0), uNearFade: n(o.near), uMinPx: n(o.px), uAlpha: n(1), uRound: n(o.round || 0), uFloor: n(o.floor ?? 0.35),
    };
    const m = mesh(name, STREAK_VERT, frag, random(count), { ...sees, ...u }, order);
    m.material.depthTest = false; m.material.toneMapped = true; m.layers.set(0); air.add(m); inAir.push(m);
    return { m, u, box: u.uBox.value };
  }
  const max = (k) => COUNT[k][2];
  const drops = streaks('rain', DROP_FRAG, max('drops'), [22, 12, 30], [0.5, 0.42, 0.95], { width: 0.0040, near: 4.6, px: 0.0012, floor: 0.16 }, 60);
  const sheets = streaks('sheets', SHEET_FRAG, max('sheets'), [64, 26, 74], [0.5, 0.36, 1.0], { width: 0.55, near: 15, px: 0.004 }, 54);
  const snow = streaks('snow', DROP_FRAG, max('snow'), [26, 13, 34], [0.5, 0.40, 0.95], { width: 0.028, near: 1.4, px: 0.0011, sway: 0.25, round: 1 }, 60);

  const su = { uRX: v(), uRY: v(), uTravel: n(), uHalf: n(6), uAlpha: n(1) };
  const splash = mesh('splash', SPLASH_VERT, SPLASH_FRAG, random(max('splashes')), su, 52);

  const CAP = max('banks') + max('curtains') + max('trail') * max('vehicles');
  const pg = quad(), iP = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4), iQ = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4);
  iP.setUsage(THREE.DynamicDrawUsage); iQ.setUsage(THREE.DynamicDrawUsage);
  pg.setAttribute('iP', iP); pg.setAttribute('iQ', iQ);
  const pu = { uNoise: { value: noise }, flSky: { value: fogData }, uGlow: n() };
  const puffs = mesh('mist', PUFF_VERT, PUFF_FRAG, pg, pu, 50);
  let count = 0;
  const puff = (x, y, z, w, h, a, seed, kind) => {
    if (count >= CAP || a < 0.008) return;
    const i = count++ * 4, p = iP.array, q = iQ.array;
    p[i] = x; p[i + 1] = y; p[i + 2] = z; p[i + 3] = w; q[i] = h; q[i + 1] = a; q[i + 2] = seed; q[i + 3] = kind;
  };

  const beads = createBeads(shared, LIT);
  let lastX = null, lastY = 0, time = 0, travel = 0, traffic = null, W = null;
  const vel = new THREE.Vector3(), fwd = new THREE.Vector3();

  let calm = 1; // slow motion: everything in the air all but stops
  function run(l, base, level, amount, shutter, alpha, dt, dx, dy) {
    const on = amount > 0.015, o = l.u.uOffset.value, b = l.box;
    l.m.visible = on;
    o.set(wrap(o.x + vel.x * dt * calm - dx, b.x), wrap(o.y + vel.y * dt * calm - dy, b.y), wrap(o.z + vel.z * dt * calm, b.z));
    if (!on) return;
    l.m.geometry.instanceCount = Math.floor(base[level] * Math.min(1, 0.12 + 0.88 * amount));
    l.u.uVel.value.copy(vel); l.u.uShutter.value = shutter; l.u.uAlpha.value = alpha * Math.min(1, amount * 3);
  }

  // road centre and height ahead as a quadratic through three samples
  function fit(key, road, s, out) {
    const D = 12, a = road[key](s), b = road[key](s + D), c = road[key](s + 2 * D), q = (c - 2 * b + a) / (2 * D * D);
    out.set(a, (b - a) / D - q * D, q);
  }

  // The vehicles are instanced meshes named traffic-*: read where they are, touch nothing.
  const near = [];
  function vehicles(limit) {
    if (!traffic || !traffic.length) traffic = scene.children.filter((o) => o.isInstancedMesh && o.name.startsWith('traffic-') && !o.name.includes('heli')).map((m) => ({ m, big: /truck|bus|tractor|trailer/.test(m.name) ? 1.7 : 1 }));
    let k = 0;
    for (const { m, big } of traffic) {
      if (!m.visible) continue;
      const A = m.instanceMatrix.array;
      for (let i = 0; i < m.count; i++) {
        const o = i * 16, z = A[o + 14] + m.position.z;
        if (z > 6 || z < -130) continue;
        const r = near[k++] ||= { x: 0, y: 0, z: 0, fx: 0, fz: 0, big: 1 };
        r.x = A[o + 12] + m.position.x; r.y = A[o + 13] + m.position.y; r.z = z; r.fx = -A[o + 8]; r.fz = -A[o + 10]; r.big = big;
      }
    }
    for (let i = k; i < near.length; i++) near[i].z = -1e9;
    near.sort((a, b) => b.z - a.z);
    return Math.min(k, limit);
  }

  return {
    beads,
    // for other things in the air (rush.js): the scene drawn on the finished picture and its uniforms
    air3d: { shared, sees, quad, add(m) { air.add(m); inAir.push(m); all.push(m); } },
    // light: { ambient, lamp, wind, dark }
    update(ctx, dt, light, level) {
      const p = ctx.rig.position, w = ctx.weather, st = ctx.state, k = st.speed;
      let dx = lastX === null ? 0 : p.x - lastX, dy = lastX === null ? 0 : p.y - lastY;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) dx = dy = 0;
      lastX = p.x; lastY = p.y; time += dt; travel = (travel + k * dt) % 2200;
      W = light;
      const roof = shelter(ctx, st.s, p.x);
      w.shelter = roof.y > 0 && roof.x < 0 ? Math.min(1, -roof.x / 6, roof.y / 6) : 0;
      shared.uTime.value = time % 1000; shared.uEye.value.copy(p); shared.uAmb.value.copy(light.ambient); shared.uLamp.value.copy(light.lamp);
      const ts = st.timeScale;
      const slow = st.slowmo;
      calm = 1 - 0.88 * slow;
      drops.u.uRound.value = slow; drops.u.uWidth.value = 0.0040 * (1 + 2.6 * slow);
      // What the eye keeps of a falling drop leans with speed but never turns into a tunnel of lines.
      const lean = 24 * (1 - Math.exp(-k / 24)), gloom = 0.55 + 0.45 * light.dark;
      vel.set(light.wind, -9.5, k + 1.5);
      beads.move(vel.x * calm, vel.y * calm, vel.z * calm, dt, dx, dy);
      run(drops, COUNT.drops, level, w.rain, 0.036 * ts * (1 - 0.97 * slow), mix(0.80, 0.92, slow) * mix(gloom, 1, slow), dt, dx, dy);
      drops.u.uVel.value.z = mix(lean, vel.z, slow); drops.u.uVel.value.y = -14;
      run(sheets, COUNT.sheets, level, clamp(w.rain * 1.3 - 0.2), 0.105 * ts, 0.30 * gloom * (1 - 0.65 * slow), dt, dx, dy);
      sheets.u.uVel.value.z = lean * 0.8; sheets.u.uVel.value.y = -15;
      vel.set(light.wind * 0.5 + 0.6, -1.5, k);
      run(snow, COUNT.snow, level, w.snow, 0.013 * ts * (1 - 0.9 * slow), 0.85, dt, dx, dy);
      snow.u.uVel.value.z = mix(lean, vel.z, slow); snow.u.uVel.value.y = -3.5;

      splash.visible = w.rain > 0.04;
      if (splash.visible) {
        fit('x', ctx.road, st.s, su.uRX.value); fit('y', ctx.road, st.s, su.uRY.value);
        su.uTravel.value = travel; su.uHalf.value = ctx.road.halfWidth(st.s) + 0.8; su.uAlpha.value = 0.46 * clamp(w.rain * 2);
        splash.geometry.instanceCount = Math.floor(COUNT.splashes[level] * clamp(0.15 + w.rain));
      }
    },

    // on the finished picture, before the cockpit
    air(renderer, camera, target, eye, near, force) {
      if (!force && !inAir.some((m) => m.visible)) return;
      sees.tDepth.value = target.depthTexture; sees.tEye.value = eye.tEye.value; sees.uKey.value = eye.uKey.value;
      renderer.getDrawingBufferSize(sees.uRes.value); sees.uNF.value.set(near, camera.far);
      const mask = camera.layers.mask; camera.layers.set(0);
      renderer.setRenderTarget(null); renderer.render(air, camera);
      camera.layers.mask = mask;
    },

    // after every module has moved its objects
    late(ctx, level, height) {
      if (!W) return;
      // never thinner than most of a pixel, or low resolutions would lose the rain
      const px = 0.75 * 2 * Math.tan(ctx.camera.fov * Math.PI / 360) / height;
      drops.u.uMinPx.value = Math.max(0.0015, px); snow.u.uMinPx.value = Math.max(0.0011, px);
      const s = ctx.state.s, r = ctx.road, w = ctx.weather, lamp = W.dark, eye = shared.uEye.value;
      ctx.camera.getWorldDirection(fwd); fwd.y -= 0.03; shared.uFwd.value.copy(fwd.normalize());
      count = 0;
      pu.uGlow.value = lamp;

      // rain curtains drifting across the road, 80 to 260 m ahead
      const cur = w.rain * 0.42;
      for (let i = COUNT.curtains[level] - 1; i >= 0 && cur > 0.02; i--) {
        const sp = 34, id = Math.ceil((s + 80) / sp) + i, d = id * sp - s;
        if (roofAt(id * sp, 14)) continue;
        puff(r.x(id * sp) + (hash(id) - 0.5) * 60 + Math.sin(time * 0.21 + id) * 14, r.y(id * sp) + 15, -d, 70 + 40 * hash(id + 3), 46,
          cur * clamp((d - 78) / 25) * clamp((80 + COUNT.curtains[level] * sp - d) / 40), hash(id + 5) * 5, 1);
      }
      // mist banks hugging the road
      const fog = clamp(w.fog * 0.85 + w.rain * 0.22 + w.storm * 0.12 - 0.05), nb = COUNT.banks[level], sp = level === 0 ? 46 : 27;
      for (let i = nb - 1; i >= 0 && fog > 0.02; i--) {
        const id = Math.ceil((s + 6) / sp) + i, d = id * sp - s, g = hash(id * 1.7);
        if (roofAt(id * sp, 12)) continue;
        const low = g < 0.45, side = hash(id + 9) - 0.5;
        const h = low ? 3.2 + 2 * g : 7 + 5 * g, wd = (low ? 26 : 44) + 24 * hash(id + 4);
        const a = fog * (low ? 0.62 : 0.5) * clamp((d - 5) / 16) * clamp((nb * sp - d) / (sp * 1.5));
        puff(r.x(id * sp) + side * (low ? 16 : 46) + Math.sin(time * 0.13 + id * 2) * 3, r.y(id * sp) + h * 0.36, -d, wd, h, a, hash(id + 2) * 7, 0);
      }
      // wakes: a rolling cloud behind every vehicle, thicker behind trucks
      const wet = clamp(w.wetness * 1.2 - 0.15) * clamp(0.35 + w.rain);
      let lights = 0;
      if (wet > 0.03 || (w.rain > 0.05 && lamp > 0.1)) {
        const nv = vehicles(COUNT.vehicles[level]), K = COUNT.trail[level];
        for (let i = nv - 1; i >= 0; i--) {
          const c = near[i];
          if (lights < 4 && c.fz > 0.2 && lamp > 0.05 && c.z < -2) vl.value[lights++].set(c.x + c.fx * 2.4 - eye.x, c.y + 0.7 - eye.y, c.z + c.fz * 2.4, 2.2 * lamp);
          if (wet <= 0.03) continue;
          const carried = roofAt(s - c.z, -25) ? 0.2 : 1; // tyres soon run dry under a roof
          for (let j = K - 1; j >= 0; j--) {
            const u = (j + ((time * 3.1 + i * 0.37) % 1)) / K, back = 1.8 * c.big + u * 9 * c.big, z = c.z - c.fz * back;
            puff(c.x - c.fx * back + W.wind * u * 0.12, c.y + (0.45 + 0.8 * u) * c.big, z, (1.9 + 3.2 * u) * c.big, (1.0 + 2.1 * u) * c.big,
              wet * 0.8 * carried * (1 - u) * Math.min(1, u * 7 + 0.25) * clamp((-z - 0.8) / 3) * clamp((130 + c.z) / 40), j * 1.3 + i * 0.4, 2);
          }
        }
      }
      for (; lights < 4; lights++) vl.value[lights].set(0, 0, 0, 0);
      puffs.visible = count > 0; pg.instanceCount = count;
      if (count) for (const a of [iP, iQ]) { a.clearUpdateRanges(); a.addUpdateRange(0, count * 4); a.needsUpdate = true; }
    },
    warm() { for (const m of all) m.visible = true; }, // compile everything behind the opening curtain
    counts: () => all.map((m) => m.name + ':' + (m.visible ? m.geometry.instanceCount : 0)).join(' '),
  };
}
