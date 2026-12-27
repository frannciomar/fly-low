// The one damaged vehicle: a dense copy of the model with its own material that crumples, cracks and loses its lamps.
import * as THREE from 'three';
import { vehicleMaterial } from './material.js';

const EDGE = 0.17, REACH = 1.9;
// split every long edge near the impact at its middle; the rule looks at the edge only, so neighbours always agree
function refine(geo, hit, side) {
  const names = ['position', 'normal', 'uv', 'aCol', 'aMat', 'aWheel'], A = names.map((n) => geo.attributes[n]), out = A.map((a) => Array.from(a.array)), size = A.map((a) => a.itemSize), P = out[0];
  let idx = Array.from(geo.index.array);
  for (let pass = 0; pass < 5; pass++) {
    const cut = new Map(), next = []; let any = false;
    const mid = (a, b) => {
      if (out[5][a * 4 + 2] > 0.5) return -1; // wheels stay as they are
      const k = a < b ? a * 1048576 + b : b * 1048576 + a; let m = cut.get(k); if (m !== undefined) return m;
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2], l = Math.hypot(ax - bx, ay - by, az - bz);
      const x = (ax + bx) / 2, z = (az + bz) / 2, d = side ? Math.hypot((ax + bx) / 2 - hit.x, z - hit.z) : Math.abs(z - hit.z);
      if (l < EDGE * 1.5 || d > REACH + l * 0.5) m = -1;
      else { m = P.length / 3; any = true; for (let q = 0; q < out.length; q++) for (let e = 0; e < size[q]; e++) out[q].push(q === 4 && e === 3 ? out[q][a * 4 + 3] : (out[q][a * size[q] + e] + out[q][b * size[q] + e]) / 2); }
      cut.set(k, m); return m;
    };
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i], b = idx[i + 1], c = idx[i + 2], x = mid(a, b), y = mid(b, c), z = mid(c, a), n = (x >= 0) + (y >= 0) + (z >= 0);
      if (!n) next.push(a, b, c);
      else if (n === 3) next.push(a, x, z, x, b, y, z, y, c, x, y, z);
      else if (n === 1) { if (x >= 0) next.push(a, x, c, x, b, c); else if (y >= 0) next.push(b, y, a, y, c, a); else next.push(c, z, b, z, a, b); }
      else if (x < 0) next.push(c, z, y, z, a, b, z, b, y); else if (y < 0) next.push(a, x, z, x, b, c, x, c, z); else next.push(b, y, x, y, c, a, y, a, x);
    }
    idx = next; if (!any || idx.length > 260000) break;
  }
  const g = new THREE.BufferGeometry(); names.forEach((n, q) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(out[q]), size[q]))); g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1)); return g;
}

export function createWreck(scene, atlas, mobile, base) {
  const uniforms = { ...base, uHit: { value: new THREE.Vector4() }, uDmg: { value: new THREE.Vector4(0, 1, 0.9, 2.3) }, uCrack: { value: 0 } };
  const { material } = vehicleMaterial(atlas, mobile, uniforms);
  const blank = new THREE.BufferGeometry(), paint = new THREE.InstancedBufferAttribute(new Float32Array(4), 4), st = new THREE.InstancedBufferAttribute(new Float32Array(4), 4), body = new THREE.InstancedBufferAttribute(new Float32Array(4), 4);
  for (const a of [paint, st, body]) a.setUsage(THREE.DynamicDrawUsage);
  const mesh = new THREE.InstancedMesh(blank, material, 1); mesh.name = 'traffic-debris-wreck'; mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = !mobile; mesh.visible = false; scene.add(mesh);
  const W = { on: false, owner: null, unit: '', mesh, uniforms, paint, state: st, body, own: null };
  const dress = (g) => { g.setAttribute('iPaint', paint); g.setAttribute('iState', st); g.setAttribute('iBody', body); return g; };
  const share = (geo) => { const g = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'uv', 'aCol', 'aMat', 'aWheel']) g.setAttribute(n, geo.attributes[n]); g.setIndex(geo.index); return g; };
  // x, y, z: impact point in the vehicle's own space; side: struck on the flank
  W.take = (owner, unit, m, x, y, z, side, dense = true) => {
    W.drop(); W.on = true; W.owner = owner; W.unit = unit;
    uniforms.uHit.value.set(x, y, z, side ? 1 : 0); uniforms.uDmg.value.set(0, 1 + Math.random() * 40, m.W / 2, m.L / 2); uniforms.uCrack.value = 0;
    mesh.geometry = dress(dense ? refine(m.geo, uniforms.uHit.value, side) : share(m.geo)); W.own = mesh.geometry; W.dense = dense; mesh.count = 1;
  };
  W.drop = () => { if (W.own) { const g = W.own; for (const n of W.dense ? ['iPaint', 'iState', 'iBody'] : Object.keys(g.attributes)) g.deleteAttribute(n); if (!W.dense) g.setIndex(null); mesh.geometry = blank; g.dispose(); W.own = null; } // shared buffers belong to the live models
    W.on = false; W.owner = null; W.unit = ''; mesh.visible = false; };
  // compile the program while the first frames are still being prepared, not at the moment of the crash
  W.warm = (m) => { W.dense = false; mesh.geometry = W.own = dress(share(m.geo)); paint.setXYZW(0, 1, 1, 1, 0); paint.needsUpdate = true; mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 0, -12)); mesh.instanceMatrix.needsUpdate = true; mesh.count = 1; mesh.visible = true; };
  return W;
}
