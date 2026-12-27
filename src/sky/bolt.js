// Lightning: a branched channel grown by random displacement, drawn as screen-facing ribbons.
import * as THREE from 'three';
import { FX_LAYER } from './precip.js';

const MAX = 190;

export function createBolt(scene) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const A = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  g.setAttribute('iA', A); g.setAttribute('iB', B); g.instanceCount = 0;
  const u = { uGain: { value: 0 }, uReach: { value: 1 }, uTop: { value: 900 } };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    name: 'Bolt', uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false,
    vertexShader: /* glsl */`
      attribute vec4 iA, iB; // ends in world space, w: width | order along the channel 0..1
      varying float vX, vI, vO;
      uniform float uTop;
      void main() {
        vec4 a = viewMatrix * vec4(iA.xyz, 1.0), b = viewMatrix * vec4(iB.xyz, 1.0);
        vec3 p = mix(a.xyz, b.xyz, position.y);
        vec2 d = b.xy / -b.z - a.xy / -a.z; float l = length(d);
        vec2 n = l > 1e-6 ? vec2(-d.y, d.x) / l : vec2(1.0, 0.0);
        p.xy += n * (position.x - 0.5) * (-p.z * (0.010 + 0.006 * iA.w) * sqrt(iA.w));
        vX = position.x * 2.0 - 1.0; vO = iB.w;
        vI = iA.w * smoothstep(uTop, uTop * 0.72, mix(iA.y, iB.y, position.y));
        gl_Position = projectionMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying float vX, vI, vO; uniform float uGain, uReach;
      void main() {
        float x = abs(vX);
        float core = smoothstep(0.30, 0.06, x) * 22.0 + pow(1.0 - x, 3.0) * 1.6;
        gl_FragColor = vec4(vec3(0.72, 0.82, 1.0) * core * vI * uGain * step(vO, uReach), 1.0);
      }`,
  }));
  mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 40; mesh.layers.set(FX_LAYER);
  scene.add(mesh);

  let n = 0;
  function seg(x0, y0, z0, x1, y1, z1, w, o) {
    if (n >= MAX) return;
    A.setXYZW(n, x0, y0, z0, w); B.setXYZW(n, x1, y1, z1, o); n++;
  }
  function grow(x, y, z, dx, dy, length, steps, w, o0, depth) {
    const st = length / steps;
    let sx = 0;
    for (let i = 0; i < steps && n < MAX; i++) {
      sx = sx * 0.55 + (Math.random() - 0.5) * 1.35;
      const k = st * (0.6 + 0.8 * Math.random()), nx = x + (dx + sx) * k, ny = y + dy * k, nz = z + (Math.random() - 0.5) * k * 0.6;
      const o = o0 + (i / steps) * (depth ? 0.25 : 1), ww = w * (depth ? 1 - (i / steps) * 0.8 : 1);
      seg(x, y, z, nx, ny, nz, ww, Math.min(1, o));
      x = nx; y = ny; z = nz;
      if (depth < 2 && i > 1 && Math.random() < (depth ? 0.14 : 0.30)) {
        const side = Math.sign(Math.random() - 0.5);
        grow(x, y, z, side * (0.6 + 0.8 * Math.random()), dy * (0.45 + 0.4 * Math.random()), length * (0.16 + 0.24 * Math.random()), depth ? 5 : 9, w * 0.42, o, depth + 1);
      }
    }
  }
  return {
    mesh,
    // x, z: where it lands; ground and top: heights
    strike(x, z, ground, top) {
      n = 0; u.uTop.value = top;
      const lean = (Math.random() - 0.5) * 0.5, h = top - ground;
      grow(x - lean * h, top, z, lean, -1, h * 1.06, 30, 1, 0, 0);
      g.instanceCount = n;
      for (const a of [A, B]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
    },
    set(gain, reach) { mesh.visible = gain > 0.004; u.uGain.value = gain; u.uReach.value = reach; },
  };
}
