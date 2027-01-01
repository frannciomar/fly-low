// What hangs in the air of each place and flies past the rider in dry weather: dust, sand, pollen, leaves, petals,
// ice crystals, and dust running low over the road. Same idea as the rain: points fixed to the world,
// drawn as streaks whose length is the distance covered while the shutter is open. One draw call.
import * as THREE from 'three';
import { LIT, HIDE, OUT } from './precip.js';
import { ADAPT } from './post.js';

const COUNT = [200, 480, 900]; // baixa, media, alta
// dust colour | share of leaves, two leaf colours | share running low over the asphalt | amount
const green = [0.30, 0.42, 0.12], straw = [0.62, 0.52, 0.26];
const AIR = {
  serra: [[0.95, 1.0, 0.82], 0.22, green, straw, 0.12, 0.85], coast_rio: [[1.0, 0.97, 0.88], 0.10, green, straw, 0.25, 0.8],
  desert_atacama: [[1.0, 0.74, 0.50], 0.03, straw, straw, 0.52, 1], coast_california: [[1.0, 0.93, 0.78], 0.14, straw, green, 0.25, 0.85],
  metro_ny: [[0.92, 0.90, 0.86], 0.05, [0.7, 0.68, 0.62], straw, 0.25, 0.7], fjord_norway: [[0.94, 0.98, 1.0], 0.12, green, [0.5, 0.42, 0.2], 0.18, 0.8],
  alps_snow: [[1.0, 1.05, 1.15], 0, straw, straw, 0.48, 1], paris: [[0.96, 0.93, 0.86], 0.16, [0.66, 0.50, 0.16], [0.52, 0.36, 0.14], 0.2, 0.75],
  egypt: [[1.0, 0.82, 0.55], 0.02, straw, straw, 0.55, 1], himalaya: [[0.95, 0.90, 0.82], 0.04, straw, straw, 0.40, 0.9],
  japan: [[1.0, 0.95, 0.93], 0.34, [0.98, 0.66, 0.74], [1.0, 0.82, 0.86], 0.14, 0.9], brasil: [[0.98, 0.98, 0.84], 0.22, green, straw, 0.2, 0.85],
};
const BOX = [17, 7, 36], ORG = [0.5, 0.34, 0.95];

const VERT = /* glsl */`
attribute vec3 aBase; attribute float aKind;
uniform vec3 uEye, uBox, uOrg, uOffset, uVel, uDust, uLeafA, uLeafB, uGround;
uniform float uTime, uShutter, uLeaf, uLow, uMinPx, uKey;
uniform sampler2D tEye;
varying vec2 vQ; varying float vA; varying vec3 vC; varying float vZ; varying float vLeaf;
${LIT}
void main() {
  vec3 p = mod(aBase * uBox + uOffset, uBox) - uBox * uOrg;
  float sd = fract(aKind * 37.7), leaf = step(aKind, uLeaf), low = step(1.0 - uLow, aKind) * (1.0 - leaf), d = -p.z;
  // the low ones hug the road and snake a little, the leaves tumble
  p.y = mix(p.y, dot(uGround, vec3(1.0, d, d * d)) + 0.04 + 0.30 * aBase.y * aBase.y, low);
  p.xy += (0.10 + 0.25 * leaf) * vec2(sin(uTime * 2.1 + sd * 40.0), cos(uTime * 1.7 + sd * 23.0) * (1.0 - low));
  vec4 h = viewMatrix * vec4(uEye + p, 1.0), t = viewMatrix * vec4(uEye + p - uVel * uShutter * (1.0 - 0.35 * leaf), 1.0);
  float z = max(-h.z, 0.05);
  vec4 clip = projectionMatrix * h;
  vQ = vec2(0.0); vA = 0.0; vC = vec3(0.0); vZ = 1.0; vLeaf = leaf;
  if (-t.z < 0.3 || abs(clip.x) > clip.w * 1.5 + 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float full = mix(mix(0.008, 0.019, sd * sd), 0.035 + 0.040 * sd, leaf), w = max(full, uMinPx * z);
  w *= mix(1.0, 0.35 + 0.65 * abs(sin(uTime * (5.0 + 6.0 * sd) + sd * 60.0)), leaf);
  vec3 ax = h.xyz - t.xyz; float len = length(ax); ax = len > 1e-4 ? ax / len : vec3(0.0, 1.0, 0.0);
  vec3 side = cross(ax, normalize(h.xyz)); float sl = length(side); side = sl > 1e-3 ? side / sl : vec3(1.0, 0.0, 0.0);
  vec3 q = mix(t.xyz - ax * w * 0.5, h.xyz + ax * w * 0.5, position.y) + side * (position.x - 0.5) * w;
  vQ = position.xy; vZ = -q.z;
  float reach = uBox.z * uOrg.z;
  // nothing in the middle of the view: what comes straight at the eye fades, what passes beside it shows
  vA = smoothstep(0.7, 2.2, z) * smoothstep(reach, reach * 0.55, z) * smoothstep(0.03, 0.26, sl) * min(1.0, full / (uMinPx * z) + 0.15) * mix(0.75, 1.0, leaf);
  vC = waterLight(p) * mix(uDust * (0.8 + 0.5 * sd), mix(uLeafA, uLeafB, step(0.5, sd)) * 1.1, leaf) * ${ADAPT};
  gl_Position = projectionMatrix * vec4(q, 1.0);
}`;
const FRAG = /* glsl */`${HIDE}
uniform float uAlpha;
varying vec2 vQ; varying float vA; varying vec3 vC; varying float vLeaf;
void main() {
  float x = vQ.x * 2.0 - 1.0, core = 1.0 - x * x;
  float a = core * mix(smoothstep(0.0, 0.55, vQ.y), smoothstep(0.0, 0.2, vQ.y), vLeaf) * (1.0 - smoothstep(0.85, 1.0, vQ.y));
  gl_FragColor = vec4(vC, a * vA * uAlpha * clearOf());${OUT}
}`;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wrap = (x, m) => ((x % m) + m) % m;
const mix = (a, b, t) => a + (b - a) * t;

export function createRush({ shared, sees, quad, add }) {
  const v = (...a) => ({ value: new THREE.Vector3(...a) }), n = (value = 0) => ({ value }), N = COUNT[2];
  const g = quad(), base = new Float32Array(N * 3), kind = new Float32Array(N);
  for (let i = 0; i < N * 3; i++) base[i] = Math.random();
  for (let i = 0; i < N; i++) kind[i] = (i * 0.61803399) % 1; // even shares however many are drawn
  g.setAttribute('aBase', new THREE.InstancedBufferAttribute(base, 3)); g.setAttribute('aKind', new THREE.InstancedBufferAttribute(kind, 1));
  const u = { uBox: v(...BOX), uOrg: v(...ORG), uOffset: v(), uVel: v(), uDust: v(1, 1, 1), uLeafA: v(), uLeafB: v(), uGround: v(-1.3, 0, 0), uShutter: n(), uLeaf: n(), uLow: n(), uMinPx: n(0.0015), uAlpha: n() };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'rush', vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...shared, ...sees, ...u }, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false }));
  m.name = 'fx-rush'; m.frustumCulled = false; m.visible = false; m.renderOrder = 58; add(m);
  let lastX = null, lastY = 0;

  return {
    update(ctx, dt, light, level) {
      const st = ctx.state, w = ctx.weather, p = ctx.rig.position, k = st.speed, slow = st.slowmo, o = u.uOffset.value, vel = u.uVel.value;
      let dx = lastX === null ? 0 : p.x - lastX, dy = lastX === null ? 0 : p.y - lastY; if (Math.abs(dx) > 6 || Math.abs(dy) > 6) dx = dy = 0;
      lastX = p.x; lastY = p.y;
      const wide = u.uBox.value.x = ctx.portrait ? 11 : BOX[0]; // a narrow picture sees a narrow strip of air
      const calm = 1 - 0.88 * slow;
      vel.set(light.wind * 0.7, -0.35, k);
      o.set(wrap(o.x + vel.x * dt * calm - dx, wide), wrap(o.y + vel.y * dt * calm - dy, BOX[1]), wrap(o.z + vel.z * dt * calm, BOX[2]));
      // from about 130 km/h; rain and falling snow already do this job
      const busy = Math.max(w.rain || 0, w.snow || 0), amount = smooth(34, 100, k) * (1 - 0.85 * Math.min(1, busy * 1.6));
      m.visible = amount > 0.02 && st.phase !== 'intro'; if (!m.visible) return;
      const r = ctx.route.at(st.s), a = AIR[r.stage.biome] || AIR.serra, b = AIR[r.next.biome] || a, t = r.blend, e = st.options?.estacao, roof = w.shelter || 0;
      const fall = e === 'outono' ? 1 : 0, cold = e === 'inverno' ? 1 : 0;
      for (const [x, i] of [[u.uDust, 0], [u.uLeafA, 2], [u.uLeafB, 3]]) x.value.set(mix(a[i][0], b[i][0], t), mix(a[i][1], b[i][1], t), mix(a[i][2], b[i][2], t));
      if (fall) { u.uLeafA.value.set(0.80, 0.34, 0.07); u.uLeafB.value.set(0.86, 0.58, 0.12); }
      const leaf = mix(a[1], b[1], t); u.uLeaf.value = (fall && leaf > 0.04 ? Math.max(0.30, leaf * 1.5) : cold ? leaf * 0.3 : leaf) * (1 - roof);
      u.uLow.value = mix(a[4], b[4], t) * (1 - 0.7 * (w.wetness || 0));
      g.instanceCount = Math.floor(COUNT[level] * mix(a[5], b[5], t) * (0.3 + 0.7 * amount));
      u.uAlpha.value = amount * 0.95; u.uShutter.value = mix(0.0085, 0.013, amount) * st.timeScale;
      const D = 15, y0 = ctx.road.y(st.s), y1 = ctx.road.y(st.s + D), y2 = ctx.road.y(st.s + 2 * D), q = (y2 - 2 * y1 + y0) / (2 * D * D);
      u.uGround.value.set(y0 - p.y, (y1 - y0) / D - q * D, q);
    },
    late(ctx, height) { u.uMinPx.value = Math.max(0.0013, 0.8 * 2 * Math.tan(ctx.camera.fov * Math.PI / 360) / height); },
  };
}
