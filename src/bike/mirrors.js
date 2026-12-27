// Two working rear-view mirrors sharing one low-res, rear-facing render of layer 0.
import * as THREE from 'three';
import { V, lerp, grid, sweep, Batch } from './geo.js';
import { SLOT } from './themes.js';

const W = 0.066, H = 0.036; // half sizes of the glass
const outline = (a, sd, o, k = 1) => { // rounded, swept shape: taller inside, pointed outside
  const c = Math.cos(a), s = Math.sin(a), p = 2 / 4.6;
  const x = Math.sign(c) * Math.pow(Math.abs(c), p), y = Math.sign(s) * Math.pow(Math.abs(s), p);
  o.x = sd * x * W * k; o.y = y * H * k * (1 - 0.30 * x) + 0.010 * x; return o;
};

export function createMirrors(ctx, mats) {
  const mobile = ctx.quality.mobile;
  const rt = new THREE.WebGLRenderTarget(448, 160, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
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
    }, 40, 10, { wrap: true, flip: sd < 0 }), null, { slot: SLOT.body });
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
  let tick = 0, first = true, every = 2;
  return {
    setLevel(l) { // 0 baixa, 1 media, 2 alta
      every = [4, 2, mobile ? 2 : 1][l]; cam.far = [350, 700, 900][l]; cam.updateProjectionMatrix();
      const w = [320, 448, mobile ? 576 : 768][l]; if (rt.width !== w) { rt.setSize(w, Math.round(w / 2.8)); first = true; }
    },
    heads, camera: cam, target: rt,
    // Aero wing: the mirror is the endplate of a carbon winglet; a second, shorter wing works below it.
    wing(b, sd, head, bodyX) {
      head.updateMatrix();
      const at = (x, y, z) => V(sd * x, y, z).applyMatrix4(head.matrix);
      const blade = (key, pts, c0, c1, th, color, lift = 0, cut = [0, 1]) => { // lens section swept through pts, chord along Z
        const n = pts.length - 1, P = V(0, 0, 0);
        b.add(key, grid((u, v, o) => {
          const w = lerp(cut[0], cut[1], v) * n, i = Math.min(n - 1, Math.floor(w)); P.lerpVectors(pts[i], pts[i + 1], w - i);
          const a = u * Math.PI * 2, x = Math.cos(a), c = lerp(c0, c1, w / n) / 2, t = th * (1 - 0.45 * w / n);
          o.set(P.x, P.y + Math.sin(a) * Math.abs(Math.sin(a)) * t - 0.10 * c * x + lift, P.z + x * c);
        }, 24, 10 * n, { wrap: true, flip: sd < 0 }), null, color);
      };
      const root = V(sd * 0.205 * bodyX, -0.178, -0.585), tip = at(-0.030, -0.012, -0.022), knee = root.clone().lerp(tip, 0.55).add(V(0, 0.020, -0.014));
      blade('carbon', [root, knee, tip], 0.120, 0.052, 0.0062, null);
      blade('paint', [root, knee, tip], 0.014, 0.008, 0.0070, { slot: SLOT.accent }, 0.0012, [0.08, 0.96]); // spar line
      const r2 = V(sd * 0.222 * bodyX, -0.232, -0.560), t2 = r2.clone().add(V(sd * 0.095, 0.004, 0.012)), e2 = t2.clone().add(V(sd * 0.012, 0.034, 0.006));
      blade('carbon', [r2, t2, e2], 0.094, 0.040, 0.0048, null);
      blade('paint', [t2, e2], 0.046, 0.036, 0.0052, { slot: SLOT.accent }, 0.001, [0.35, 1]);
    },
    preRender() {
      const st = ctx.state;
      if (st.fade > 0.98 && !first) return;
      if (!first && (tick++ % every)) return;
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
