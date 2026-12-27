// Two working rear-view mirrors sharing one low-res, rear-facing render of layer 0.
import * as THREE from 'three';
import { V, lerp, grid, sweep, Batch } from './geo.js';
import { RED } from './chassis.js';

const W = 0.066, H = 0.036; // half sizes of the glass
const outline = (a, sd, o, k = 1) => { // rounded, swept shape: taller inside, pointed outside
  const c = Math.cos(a), s = Math.sin(a), p = 2 / 3.1;
  const x = Math.sign(c) * Math.pow(Math.abs(c), p), y = Math.sign(s) * Math.pow(Math.abs(s), p);
  o.x = sd * x * W * k; o.y = y * H * k * (1 - 0.16 * x) + 0.006 * x; return o;
};

export function createMirrors(ctx, mats) {
  const mobile = ctx.quality.mobile;
  const rt = new THREE.WebGLRenderTarget(mobile ? 448 : 768, mobile ? 160 : 274, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const cam = new THREE.PerspectiveCamera(17, 2.8, 0.4, 900);
  cam.layers.set(0);
  const glassMat = new THREE.MeshBasicMaterial({ map: rt.texture, vertexColors: true, color: 0xe9f0f2 });
  const heads = [];
  for (const sd of [-1, 1]) {
    const g = new THREE.Group(), b = new Batch();
    // housing: bowl swept forward from the glass edge
    b.add('paint', grid((u, v, o) => {
      const a = u * Math.PI * 2, t = v * Math.PI / 2;
      outline(a, sd, o, 1.09 * Math.pow(Math.cos(t), 0.55)); o.z = -0.034 * Math.sin(t) - 0.001;
      if (v === 1) { o.x = 0; o.y = 0; }
    }, 40, 10, { wrap: true, flip: sd < 0 }), null, RED);
    b.add('satin', grid((u, v, o) => {
      const k = Math.round(v * 5), q = [[1.09, -0.001], [1.095, 0.002], [1.08, 0.0046], [1.05, 0.0052], [1.015, 0.0036], [1.0, -0.001]][k];
      outline(u * Math.PI * 2, sd, o, q[0]); o.z = q[1];
    }, 48, 5, { wrap: true, flip: sd > 0 }), null, 0x101114);
    b.build(g, mats);
    // glass; shared texture is flipped so the image reads like a real mirror
    const gg = grid((u, v, o) => { outline(u * Math.PI * 2, sd, o, v * 1.01); o.z = 0.0008 + 0.0015 * (1 - v * v); }, 40, 6, { wrap: true, toward: V(0, 0, 9) });
    const p = gg.attributes.position, uv = gg.attributes.uv, col = new Float32Array(p.count * 3), O = V(0, 0, 0);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / (W * 2) + 0.5, y = p.getY(i) / (H * 2.35) + 0.5;
      const scr = sd < 0 ? lerp(0, 0.62, x) : lerp(0.38, 1, x); // position across the (unflipped) mirror world
      uv.setXY(i, 1 - scr, y);
      const v = Math.floor(i / 41) / 6, d = 1 - 0.55 * Math.pow(v, 9);
      col[i * 3] = col[i * 3 + 1] = d; col[i * 3 + 2] = d * 1.02;
    }
    gg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const glass = new THREE.Mesh(gg, glassMat); glass.name = 'mirrorGlass'; g.add(glass);
    g.userData.sd = sd; heads.push(g);
  }

  const q = new THREE.Quaternion(), half = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.012, Math.PI, 0, 'YXZ')), roll = new THREE.Quaternion(), Z = V(0, 0, 1);
  let tick = 0, first = true;
  return {
    heads, camera: cam, target: rt,
    stalk(sd, head, foot, scale) { // aerodynamic stem from the fairing to the head
      const k = scale, inner = head.clone().add(V(-sd * 0.045 * k, -0.016 * k, -0.034 * k));
      const mid = inner.clone().lerp(foot, 0.5).add(V(-sd * 0.004, 0.014, -0.028));
      return sweep([inner.clone().add(V(sd * 0.03 * k, 0.006 * k, 0.012 * k)), inner, mid, foot], { r: (t) => [lerp(0.0065, 0.0095, t), lerp(0.011, 0.017, t)], side: V(1, 0, 0.3), seg: 22, rad: 14, n: 2.2 });
    },
    preRender() {
      const st = ctx.state;
      if (st.fade > 0.98 && !first) return;
      if (!first && (tick++ % (mobile ? 2 : 1))) return;
      first = false;
      const r = ctx.renderer;
      ctx.rig.updateMatrixWorld(true);
      cam.position.copy(ctx.rig.position); cam.position.y += 0.08;
      roll.setFromAxisAngle(Z, st.lean * 0.3);
      cam.quaternion.copy(q.copy(ctx.rig.quaternion)).multiply(half).multiply(roll);
      cam.updateMatrixWorld(true);
      const prev = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
      const ac = r.autoClear, sa = r.shadowMap.autoUpdate, sn = r.shadowMap.needsUpdate, xr = r.xr.enabled;
      r.autoClear = true; r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false; r.xr.enabled = false;
      try { r.setRenderTarget(rt); r.render(ctx.scene, cam); }
      finally {
        r.setRenderTarget(prev, face, mip);
        r.autoClear = ac; r.shadowMap.autoUpdate = sa; r.shadowMap.needsUpdate = sn; r.xr.enabled = xr;
      }
    },
  };
}
