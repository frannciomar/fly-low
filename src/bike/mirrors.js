// Two working rear-view mirrors sharing one low-res, rear-facing render of layer 0.
import * as THREE from 'three';
import { V, lerp, grid, blob, Batch } from './geo.js';
import { cheekPoint } from './chassis.js';
import { SLOT } from './themes.js';
import { D } from './designs.js';

const outline = (a, sd, o, k = 1) => { // edge of the glass: superellipse or polygon, taller inside when tapered
  const { w: W, h: H, p, sides, taper, rise } = D.mirror, c = Math.cos(a), s = Math.sin(a); let x, y;
  if (sides) { const t = Math.PI / sides, m = ((a % (2 * t)) + 2 * t) % (2 * t), r = Math.cos(t) / Math.cos(m - t); x = c * r; y = s * r / Math.cos(t); }
  else { x = Math.sign(c) * Math.pow(Math.abs(c), 2 / p); y = Math.sign(s) * Math.pow(Math.abs(s), 2 / p); }
  o.x = sd * x * W * k; o.y = y * H * k * (1 - taper * x) + rise * x; return o;
};

export function createMirrors(ctx, mats) {
  const mobile = ctx.quality.mobile;
  const rt = new THREE.WebGLRenderTarget(448, 160, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const cam = new THREE.PerspectiveCamera(17, 2.8, 0.4, 900);
  cam.layers.set(0);
  const glassMat = new THREE.MeshBasicMaterial({ map: rt.texture, vertexColors: true, color: 0xe9f0f2 });
  const heads = [];
  for (const sd of [-1, 1]) { const g = new THREE.Group(); g.userData.sd = sd; heads.push(g); }
  function shape(g) { // glass and housing of the current machine
    const sd = g.userData.sd, b = new Batch(), { w: W, h: H } = D.mirror, span = 0.62 * Math.min(1.1, W / H / 1.833);
    for (const c of g.children) c.geometry.dispose(); g.clear();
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
      const scr = (sd < 0 ? 0.31 : 0.69) + (x - 0.5) * span; // position across the (unflipped) mirror world
      uv.setXY(i, 1 - scr, y);
      const v = Math.floor(i / 41) / 6, d = 1 - 0.55 * Math.pow(v, 9);
      col[i * 3] = col[i * 3 + 1] = d; col[i * 3 + 2] = d * 1.02;
    }
    gg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const glass = new THREE.Mesh(gg, glassMat); glass.name = 'mirrorGlass'; g.add(glass);
  }

  const q = new THREE.Quaternion(), half = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.012, Math.PI, 0, 'YXZ')), roll = new THREE.Quaternion(), Z = V(0, 0, 1);
  let tick = 0, id = '', first = true, every = 2;
  return {
    setLevel(l) { // 0 baixa, 1 media, 2 alta
      every = [4, 2, mobile ? 2 : 1][l]; cam.far = [350, 700, 900][l]; cam.updateProjectionMatrix();
      const w = [320, 448, mobile ? 576 : 768][l]; if (rt.width !== w) { rt.setSize(w, Math.round(w / 2.8)); first = true; }
    },
    /** Rebuilds the heads when the machine changes. */
    fit() { if (id !== D.id) { id = D.id; heads.forEach(shape); } },
    heads, camera: cam, target: rt,
    // Aero wing: the mirror is the endplate of a carbon winglet; a second, shorter wing works below it.
    wing(b, sd, head, bodyX) {
      head.updateMatrix();
      const at = (x, y, z) => V(sd * x, y, z).applyMatrix4(head.matrix);
      const blade = (key, pts, c0, c1, th, color, lift = 0, cut = [0, 1]) => { // lens section swept through pts, chord along Z
        const n = pts.length - 1, P = V(0, 0, 0);
        b.add(key, grid((u, v, o) => {
          const w = lerp(cut[0], cut[1], v) * n, i = Math.max(0, Math.min(n - 1, Math.floor(w))); P.lerpVectors(pts[i], pts[i + 1], w - i);
          const a = u * Math.PI * 2, x = Math.cos(a), c = lerp(c0, c1, w / n) / 2, t = th * (1 - 0.45 * w / n);
          o.set(P.x, P.y + Math.sin(a) * Math.abs(Math.sin(a)) * t - 0.10 * c * x + lift, P.z + x * c);
        }, 24, 10 * n, { wrap: true, flip: sd < 0 }), null, color);
      };
      const P = (q, w) => { const p = cheekPoint(sd, q, w, V(0, 0, 0)); p.x *= bodyX; return p; };
      // stem: grows out of a rubber boot on the shoulder of the fairing and ends behind the glass
      const wide = head.position.x * sd > 0.32, foot = P(0.93, 0.16), root = foot.clone().add(V(-sd * 0.006, -0.012, 0)), tip = at(wide ? -0.038 : 0.004, -0.010, -0.020);
      const knee = root.clone().lerp(tip, 0.42).add(V(0, wide ? 0.026 : 0.008, -0.012)), k2 = root.clone().lerp(tip, 0.75).add(V(0, wide ? 0.020 : 0.004, -0.008));
      const path = [root, knee, k2, tip], stem = D.mirror.stem;
      if (stem === 'twin') for (const z of [-0.013, 0.013]) blade('metal', path.map((p) => p.clone().add(V(0, 0, z))), 0.013, 0.010, 0.0058, { slot: SLOT.fork });
      else blade(stem === 'wing' ? 'carbon' : 'paint', path, stem === 'wing' ? 0.062 : 0.044, 0.030, 0.0085, stem === 'wing' ? null : { slot: SLOT.body });
      if (stem === 'wing') blade('paint', path, 0.010, 0.007, 0.0092, { slot: SLOT.accent }, 0.0010, [0.14, 0.97]); // spar line
      b.add('rubber', blob(0.013, 0.0075, 0.035, { n: 2.4, m: 3 }), { p: [foot.x, foot.y - 0.003, foot.z], r: [0.15, 0, -sd * 0.5] }, 0x131416);
      // downforce winglet, entirely outside the skin, with an upturned coloured endplate
      const winglet = (w, dy, k) => {
        const w0 = P(0.86, w).add(V(-sd * 0.016, dy, 0)), w1 = w0.clone().add(V(sd * 0.070 * k, -0.004, 0.016)), w2 = w1.clone().add(V(sd * 0.024 * k, 0.006, 0.006)), w3 = w2.clone().add(V(sd * 0.008, 0.034 * k, 0.004));
        blade('carbon', [w0, w1, w2], 0.092 * k, 0.060 * k, 0.0050, null); blade('paint', [w2, w3], 0.060 * k, 0.050 * k, 0.0056, { slot: SLOT.accent }, 0.0006, [-0.06, 1.04]);
      };
      if (D.wings === 1) winglet(0.50, 0, 1);
      if (D.wings === 2) { winglet(0.42, 0, 0.92); winglet(0.70, 0, 0.74); }
      if (D.wings === 3) for (let i = 0; i < 3; i++) { const w0 = P(0.90 - i * 0.05, 0.40 + i * 0.16).add(V(-sd * 0.014, 0, 0)), w1 = w0.clone().add(V(sd * (0.074 - i * 0.012), 0.012, 0.022)), w2 = w1.clone().add(V(sd * 0.020, 0.016, 0.016)); blade('paint', [w0, w1, w2], 0.066, 0.016, 0.0046, { slot: [SLOT.accent, SLOT.body, SLOT.fork][i] }); } // three feathers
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
