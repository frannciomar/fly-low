// High-voltage arcs that crawl over the electric machine while its power is on: thin jagged ribbons, one draw call.
import * as THREE from 'three';

const PATHS = [ // terminals and cables of the battery cover and the inverter (camera space, metres)
  [[-0.050, -0.276, -0.300], [0.050, -0.276, -0.300]], [[-0.058, -0.268, -0.150], [0.004, -0.262, -0.235]], [[0.060, -0.268, -0.140], [0.010, -0.262, -0.240]],
  [[-0.142, -0.354, -0.268], [-0.066, -0.290, -0.250]], [[0.112, -0.364, -0.270], [0.070, -0.290, -0.230]], [[-0.176, -0.150, -0.545], [-0.090, -0.330, -0.500]], [[0.176, -0.150, -0.545], [0.090, -0.330, -0.500]],
];
const N = 13;
export function createVolts() {
  const n = PATHS.length * N, pos = new Float32Array(n * 6), ix = [];
  PATHS.forEach((_, p) => { for (let i = 0; i < N - 1; i++) { const a = (p * N + i) * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(ix);
  const mat = new THREE.MeshBasicMaterial({ color: 0xa4d6ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const group = new THREE.Mesh(g, mat); group.name = 'keep-volts'; group.frustumCulled = false; group.renderOrder = 7; group.visible = false;
  let t = 0;
  return {
    group,
    update(on, dt) {
      group.visible = !!on; if (!on) return;
      if ((t -= dt) > 0) return; t = 0.035; // a new discharge about 28 times a second
      PATHS.forEach(([a, b], p) => {
        const live = Math.random() < 0.55, amp = 0.012; let ox = 0, oy = 0;
        for (let i = 0; i < N; i++) {
          const k = i / (N - 1), e = Math.sin(k * Math.PI); ox = ox * 0.6 + (Math.random() - 0.5) * amp; oy = oy * 0.6 + (Math.random() - 0.35) * amp;
          const x = a[0] + (b[0] - a[0]) * k + ox * e, y = a[1] + (b[1] - a[1]) * k + oy * e + 0.010 * e, z = a[2] + (b[2] - a[2]) * k, w = live ? 0.0016 * (0.5 + Math.random()) : 0;
          pos.set([x - w, y - w, z, x + w, y + w, z], (p * N + i) * 6);
        }
      });
      g.attributes.position.needsUpdate = true;
    },
  };
}
