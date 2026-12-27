// Rain and snow: camera-facing streaks inside a box that follows the rider but stays anchored
// to the world, so drops rush past with speed and hang in the air during slow motion.
import * as THREE from 'three';

const BOX = new THREE.Vector3(26, 13, 34);

const VERT = /* glsl */`
attribute vec3 aBase;
uniform vec3 uBox, uOffset, uEye, uVel;
uniform float uShutter, uWidth, uSway, uTime;
varying vec2 vQ; varying float vA; varying float vZ;
void main() {
  vec3 p = mod(aBase * uBox + uOffset, uBox) - uBox * vec3(0.5, 0.40, 0.94);
  p.xy += uSway * vec2(sin(uTime * 1.7 + aBase.y * 40.0), cos(uTime * 1.3 + aBase.x * 40.0));
  vec3 head = uEye + p;
  vec4 h = viewMatrix * vec4(head, 1.0);
  vec4 t = viewMatrix * vec4(head - uVel * uShutter, 1.0);
  float z = max(-h.z, 0.05);
  float w = max(uWidth, 0.0011 * z) * (0.7 + 0.6 * aBase.z);
  vec3 ax = h.xyz - t.xyz;
  float len = length(ax);
  ax = len > 1e-4 ? ax / len : vec3(0.0, 1.0, 0.0);
  vec3 side = cross(ax, normalize(h.xyz + vec3(0.0, 0.0, -1e-3)));
  float sl = length(side);
  side = sl > 1e-3 ? side / sl : vec3(1.0, 0.0, 0.0);
  vec3 q = mix(t.xyz - ax * w * 0.5, h.xyz + ax * w * 0.5, position.y);
  // near-round flakes also keep some size when seen end-on
  q += side * (position.x - 0.5) * w;
  vQ = position.xy;
  vZ = z;
  vA = smoothstep(0.35, 1.6, z) * smoothstep(uBox.z * 0.94, uBox.z * 0.6, z) * min(1.0, uWidth / (0.0011 * z) + 0.25);
  gl_Position = projectionMatrix * vec4(q, 1.0);
}`;
const FRAG = /* glsl */`
uniform vec3 uColor, uLamp;
uniform float uAlpha, uRound;
varying vec2 vQ; varying float vA; varying float vZ;
void main() {
  vec2 c = vQ * 2.0 - 1.0;
  float a = mix((1.0 - c.x * c.x) * smoothstep(0.0, 0.7, vQ.y) * (1.0 - smoothstep(0.92, 1.0, vQ.y)), smoothstep(1.0, 0.15, length(c)), uRound);
  gl_FragColor = vec4(uColor + uLamp * exp(-vZ * 0.09), a * vA * uAlpha);
}`;

function layer(count, snow) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const a = new Float32Array(count * 3);
  for (let i = 0; i < a.length; i++) a[i] = Math.random();
  g.setAttribute('aBase', new THREE.InstancedBufferAttribute(a, 3));
  g.instanceCount = 0;
  const v = () => ({ value: new THREE.Vector3() });
  const m = new THREE.ShaderMaterial({
    name: snow ? 'Snow' : 'Rain', vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false,
    uniforms: {
      uBox: { value: BOX }, uOffset: v(), uEye: v(), uVel: v(), uColor: v(), uLamp: v(), uTime: { value: 0 },
      uShutter: { value: 0 }, uWidth: { value: snow ? 0.028 : 0.0045 }, uSway: { value: snow ? 0.25 : 0 }, uAlpha: { value: 1 }, uRound: { value: snow ? 1 : 0 },
    },
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 50;
  return { mesh, u: m.uniforms, count };
}

export function createPrecip(scene, mobile) {
  const rain = layer(mobile ? 1500 : 3200, false), snow = layer(mobile ? 1500 : 3000, true);
  scene.add(rain.mesh, snow.mesh);
  let lastX = null, lastY = 0;
  const wrap = (x, m) => ((x % m) + m) % m;

  function run(l, amount, fall, wind, shutter, alpha, ctx, dt, color, lamp, dx, dy) {
    l.mesh.visible = amount > 0.015;
    const o = l.u.uOffset.value, v = ctx.state.speed;
    o.set(wrap(o.x + wind * dt - dx, BOX.x), wrap(o.y - fall * dt - dy, BOX.y), wrap(o.z + v * dt, BOX.z));
    if (!l.mesh.visible) return;
    l.mesh.geometry.instanceCount = Math.floor(l.count * Math.min(1, 0.15 + amount));
    l.u.uVel.value.set(wind, -fall, v);
    l.u.uShutter.value = shutter * ctx.state.timeScale;
    l.u.uAlpha.value = alpha * Math.min(1, amount * 3);
    l.u.uEye.value.copy(ctx.rig.position);
    l.u.uColor.value.copy(color); l.u.uLamp.value.copy(lamp);
    l.u.uTime.value += dt;
  }

  return {
    update(ctx, dt, color, lamp) {
      const p = ctx.rig.position;
      let dx = lastX === null ? 0 : p.x - lastX, dy = lastX === null ? 0 : p.y - lastY;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) dx = dy = 0;
      lastX = p.x; lastY = p.y;
      run(rain, ctx.weather.rain, 9, 1.2, 0.02, 0.34, ctx, dt, color, lamp, dx, dy);
      run(snow, ctx.weather.snow, 1.5, 0.9, 0.012, 0.85, ctx, dt, color, lamp, dx, dy);
    },
  };
}
