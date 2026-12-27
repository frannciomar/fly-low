// Slow motion: rain hanging in the air as beads of water that refract the scene behind them, and
// snow as single crystals. Drawn on the finished picture, so they stay sharp above the blur and
// can read the rendered world. One draw call, only while slow motion is on.
import * as THREE from 'three';

const COUNT = [520, 1150, 2200]; // baixa, media, alta
const BOX = [5.4, 3.6, 5.6], ORG = [0.5, 0.46, 0.98];
const wrap = (x, m) => ((x % m) + m) % m;

const VERT = (LIT) => /* glsl */`
attribute vec4 aBase;
uniform vec3 uBox, uOrg, uOffset, uEye;
uniform vec4 uRoof;
uniform vec2 uRes, uNF;
uniform float uTime, uSnow, uGrow, uTanY;
uniform sampler2D tDepth;
varying vec2 vQ, vUv0; varying vec3 vC; varying float vA, vPx, vSeed, vFlake;
${LIT}
void main() {
  vec3 p = mod(aBase.xyz * uBox + uOffset, uBox) - uBox * uOrg;
  vSeed = aBase.w * 97.0;
  vFlake = step(fract(aBase.w * 7.31), uSnow);
  p.xy += (0.010 + 0.05 * vFlake) * vec2(sin(uTime * 1.9 + vSeed), cos(uTime * 1.4 + vSeed * 1.7));
  vec4 v = viewMatrix * vec4(uEye + p, 1.0);
  vec4 c = projectionMatrix * v;
  float z = -v.z, ahead = -(uEye.z + p.z);
  float big = aBase.w * aBase.w;
  float r = mix(0.0080 + 0.0150 * big, 0.013 + 0.017 * big, vFlake) * uGrow;
  vUv0 = c.xy / max(c.w, 1e-4) * 0.5 + 0.5;
  float zb = textureLod(tDepth, clamp(vUv0, 0.0, 1.0), 0.0).x;
  float wall = uNF.x * uNF.y / (uNF.y - zb * (uNF.y - uNF.x));
  bool dry = ahead > uRoof.x && ahead < uRoof.y && abs(p.x - uRoof.z) < uRoof.w;
  vQ = position.xy * 2.0 - 1.0; vPx = 0.0; vA = 0.0; vC = vec3(0.0);
  if (dry || z < 0.30 || wall < z || abs(c.x) > c.w * 1.1 || abs(c.y) > c.w * 1.1) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vPx = r / (z * uTanY) * uRes.y * 0.5;
  float grow = max(1.0, 1.2 / vPx); // never below a pixel or so: fade instead of sparkle
  vPx *= grow;
  vA = smoothstep(0.30, 0.62, z) * smoothstep(5.4, 3.2, z) / grow;
  vC = waterLight(p);
  // surface tension: falling beads wobble between flat and tall
  float wob = (1.0 - vFlake) * 0.09 * sin(uTime * 14.0 + vSeed * 3.0);
  v.xy += vQ * r * grow * 1.08 * vec2(1.04 + wob, 0.97 - wob);
  vQ *= 1.08;
  gl_Position = projectionMatrix * v;
}`;

const FRAG = /* glsl */`
uniform sampler2D tScene;
uniform vec2 uRes;
uniform float uAlpha, uTime;
varying vec2 vQ, vUv0; varying vec3 vC; varying float vA, vPx, vSeed, vFlake;
vec2 fold(vec2 u) { u = abs(u); return clamp(1.0 - abs(1.0 - u), 0.002, 0.998); }
vec3 behind(vec2 u) { return min(texture2D(tScene, fold(u)).rgb, vec3(9.0)); }
void main() {
  float r2 = dot(vQ, vQ), r = sqrt(r2), a; vec3 col;
  if (vFlake < 0.5) {
    a = smoothstep(1.0, 1.0 - 1.6 / vPx, r);
    if (a <= 0.0) discard;
    // a sphere of water shows the whole view upside down, squeezed towards its rim
    vec2 k = vec2(uRes.y / uRes.x, 1.0) * (0.26 + 0.34 * r2);
    vec2 u = mix(vUv0, vec2(0.5, 0.56), 0.35) - vQ * k, e = 0.012 * k / 0.3;
    col = 0.25 * (behind(u + e) + behind(u - e) + behind(u + vec2(e.x, -e.y)) + behind(u + vec2(-e.x, e.y)));
    float nz = sqrt(max(1.0 - r2, 0.0)), rim = 1.0 - nz;
    col *= mix(1.12, 0.30, smoothstep(0.50, 0.96, r2));
    col += vC * (rim * rim * rim * 0.9 + 0.05);
    vec2 g = vQ - vec2(-0.34, 0.44);
    col += vC * 3.2 * smoothstep(0.22, 0.04, length(g * vec2(1.0, 1.5)));              // window of sky
    col += vC * 0.9 * smoothstep(0.30, 0.0, abs(r - 0.76)) * smoothstep(0.1, 0.9, -vQ.y / max(r, 0.01)); // caustic crescent
    a *= 0.96;
  } else {
    // stellar crystal, folded into one arm of six, slowly tumbling
    float t = vSeed + uTime * (0.5 + 0.5 * fract(vSeed)), ca = cos(t), sa = sin(t);
    vec2 q = mat2(ca, -sa, sa, ca) * vQ;
    q.x /= 0.55 + 0.45 * abs(cos(vSeed * 1.3 + uTime * 0.9));
    r = length(q);
    float an = abs(mod(atan(q.y, q.x), 1.0471976) - 0.5235988);
    vec2 p = r * vec2(cos(an), sin(an));
    float w = max(0.045, 0.9 / vPx);
    float s = smoothstep(w, 0.0, p.y) * smoothstep(1.0, 0.88, r);
    for (int i = 0; i < 3; i++) {
      float b = 0.30 + 0.21 * float(i) + 0.05 * sin(vSeed * 5.0);
      vec2 o = p - vec2(b, 0.0);
      float l = dot(o, vec2(0.5, 0.8660254));
      s = max(s, smoothstep(w, 0.0, abs(dot(o, vec2(0.8660254, -0.5)))) * step(0.0, l) * smoothstep(0.34 - 0.07 * float(i), 0.24 - 0.07 * float(i), l));
    }
    s = max(s, smoothstep(0.22, 0.16, p.x));
    float blob = exp(-r2 * 3.2) * smoothstep(1.0, 0.8, r2);
    a = mix(blob, s * 0.92 + blob * 0.22, smoothstep(4.0, 10.0, vPx));
    col = vC * (1.25 + 0.9 * s * abs(sin(vSeed + uTime * 1.3)));
  }
  gl_FragColor = vec4(col, a * vA * uAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createBeads(shared, LIT) {
  const max = COUNT[2], g = new THREE.InstancedBufferGeometry(), b = new Float32Array(max * 4);
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  for (let i = 0; i < b.length; i++) b[i] = Math.random();
  g.setAttribute('aBase', new THREE.InstancedBufferAttribute(b, 4));
  g.instanceCount = 0;
  const n = (value = 0) => ({ value });
  const u = {
    ...shared, uBox: n(new THREE.Vector3(...BOX)), uOrg: n(new THREE.Vector3(...ORG)), uOffset: n(new THREE.Vector3()),
    uRes: n(new THREE.Vector2(1, 1)), uNF: n(new THREE.Vector2(0.25, 6000)), uSnow: n(), uGrow: n(1), uTanY: n(1), uAlpha: n(), tScene: n(null), tDepth: n(null),
  };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    name: 'Beads', vertexShader: VERT(LIT), fragmentShader: FRAG, uniforms: u, transparent: true, depthTest: false, depthWrite: false, fog: false,
  }));
  mesh.frustumCulled = false;
  const scene = new THREE.Scene(), size = new THREE.Vector2();
  scene.add(mesh);
  return {
    // moves with the same drift as the rest of the rain: see precip.js
    move(vx, vy, vz, dt, dx, dy) {
      const o = u.uOffset.value;
      o.set(wrap(o.x + vx * dt - dx, BOX[0]), wrap(o.y + vy * dt - dy, BOX[1]), wrap(o.z + vz * dt, BOX[2]));
    },
    // straight to the canvas, after the post-processing and before the cockpit
    render(renderer, camera, target, weather, slow, level, near, far, force) {
      const wet = Math.min(1, weather.rain * 1.6), white = Math.min(1, weather.snow * 1.6), amount = Math.max(wet, white);
      if (!force && (slow < 0.03 || amount < 0.03)) return;
      const k = Math.min(1, slow * 1.3);
      g.instanceCount = force ? 1 : Math.floor(COUNT[level] * (0.25 + 0.75 * amount));
      u.uSnow.value = white / Math.max(wet + white, 1e-3);
      u.uAlpha.value = k * k * (3 - 2 * k) * Math.min(1, amount * 4); u.uGrow.value = 0.45 + 0.55 * k;
      u.uTanY.value = Math.tan(camera.fov * Math.PI / 360); u.uNF.value.set(near, far);
      u.uRes.value.copy(renderer.getDrawingBufferSize(size));
      u.tScene.value = target.texture; u.tDepth.value = target.depthTexture;
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    },
  };
}
