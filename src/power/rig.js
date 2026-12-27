// Skeleton, material and pose of the mascot: one mesh, one draw call, bones and colours in uniforms.
import * as THREE from 'three';
import { BONE as B, BONES, buildBird } from './birds.js';
import { SLOT, SLOT_PBR } from './palette.js';

const HEAD = `attribute vec3 aRig; uniform mat4 uBones[${BONES}]; uniform float uFlex;
vec3 flBird(vec3 p) { return (uBones[int(aRig.y + 0.5)] * vec4(p + vec3(0.0, uFlex * aRig.z, 0.0), 1.0)).xyz; }`;

export function createRig(scene) {
  const bones = Array.from({ length: BONES }, () => new THREE.Matrix4());
  const u = {
    uBones: { value: bones }, uFlex: { value: 0 }, uCol: { value: Array.from({ length: 10 }, () => new THREE.Vector3(1, 1, 1)) },
    uPbr: { value: SLOT_PBR.map(([m, r], i) => new THREE.Vector3(m, r, i === SLOT.glow || i === SLOT.eye ? 1 : 0)) },
    uPulse: { value: 1 }, uFill: { value: 0 }, uRim: { value: new THREE.Vector3() },
  };
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, envMapIntensity: 1.25 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${HEAD}\nuniform vec3 uCol[10], uPbr[10]; varying vec3 vCol, vPbr;`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = mat3(uBones[int(aRig.y + 0.5)]) * objectNormal;')
      .replace('#include <begin_vertex>', 'vec3 transformed = flBird(position); { int s = int(aRig.x + 0.5); vCol = uCol[s]; vPbr = uPbr[s]; }');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCol, vPbr; uniform float uPulse, uFill; uniform vec3 uRim;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vCol * (1.0 - vPbr.z);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPbr.y;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPbr.x;')
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += vCol * mix(uFill, uPulse, vPbr.z);
        { float e = 1.0 - abs(dot(normal, normalize(vViewPosition))); totalEmissiveRadiance += uRim * e * e * e * (1.0 - vPbr.z); }`);
  };
  mat.customProgramCacheKey = () => 'fl-mascot';
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mesh.name = 'mascot'; mesh.visible = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 2;

  // The final pass smears every pixel by its depth, as if it stood still on the road. The mascot flies with the rider,
  // so after everything else its pixels are given the depth of the sky: it stays sharp.
  const mask = new THREE.Mesh(mesh.geometry, new THREE.ShaderMaterial({
    uniforms: u, side: THREE.DoubleSide, transparent: true, colorWrite: false, depthWrite: true, depthFunc: THREE.AlwaysDepth,
    vertexShader: `${HEAD}\nvoid main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(flBird(position), 1.0); gl_Position.z = gl_Position.w * 0.999999; }`,
    fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }',
  }));
  mask.name = 'mascot-depth'; mask.visible = false; mask.matrixAutoUpdate = false; mask.renderOrder = 1000;
  scene.add(mesh, mask);

  const cache = {}; let bird = null, bike = null;
  function select(id) {
    if (id === bike) return;
    bike = id; bird = cache[id] ||= buildBird(id); mesh.geometry = mask.geometry = bird.geometry;
  }

  const e = new THREE.Euler(), r = new THREE.Matrix4(), t = new THREE.Matrix4(), v = new THREE.Vector3();
  function bone(i, parent, p, side, x, y, z) {
    const px = p[0] * side; r.makeRotationFromEuler(e.set(x, y, z, 'YXZ'));
    r.setPosition(px, p[1], p[2]); r.multiply(t.makeTranslation(-px, -p[1], -p[2]));
    bones[i].multiplyMatrices(bones[parent], r);
  }
  // a swimmer: the bend travels from the head to the tail fin and grows on the way; the fins only trim
  function swim(o, P) {
    const f = o.phase, A = o.amp, w = (lag, a) => Math.sin(f - lag) * a * A;
    bones[0].makeRotationFromEuler(e.set(0, w(0.2, 0.05), w(0.6, 0.07), 'YXZ'));
    bone(B.neck, B.body, P.neck, 1, 0, 0, 0); bone(B.head, B.body, P.head, 1, o.headP * 0.5, o.headY * 0.45 + w(-0.5, 0.11), 0); bone(B.jaw, B.head, P.jaw, 1, -0.62 * o.jaw, 0, 0);
    bone(B.spine1, B.body, P.spine1, 1, o.tailP * 0.2, w(0.9, 0.17) + o.tailY * 0.5, 0); bone(B.spine2, B.spine1, P.spine2, 1, 0, w(1.6, 0.27) + o.tailY * 0.5, 0);
    bone(B.tail, B.spine2, P.tail, 1, 0, w(2.3, 0.36) + o.tailY * 0.4, 0); bone(B.caudal, B.tail, P.caudal, 1, 0, w(3.0, 0.46), 0);
    for (const q of [1, -1]) {
      const k = o.cut * (q === o.cutSide ? 1 : 0.3);
      bone(q > 0 ? B.wingR : B.wingL, B.body, P.S, q, 0.10 * Math.sin(f * 0.5) + o.incidence * 0.5, q * -(o.sweep + k * 0.4), q * (-0.10 + 0.10 * Math.sin(f * 0.5 + 0.6)));
      bone(q > 0 ? B.pelvicR : B.pelvicL, B.spine1, P.pelvic, q, 0, q * -o.sweep * 0.5, q * 0.08 * Math.sin(f * 0.5 - 0.8));
    }
    u.uFlex.value = Math.cos(f * 0.5 + 0.6) * -0.05;
  }
  // o: phase, amp, dihedral, sweep, incidence, cut (one wing slashes), neck/head pitch and yaw, jaw 0..1, tail pitch, legs
  function pose(o) {
    const P = bird.pivots; if (bird.swim) return swim(o, P);
    const A = o.amp, f = o.phase, s0 = Math.sin(f + 0.35 * Math.sin(f)), s1 = Math.sin(f - 0.75), s2 = Math.sin(f - 1.35);
    bones[0].identity();
    bone(B.neck, B.body, P.neck, 1, o.neckP, o.neckY, 0); bone(B.head, B.neck, P.head, 1, o.headP, o.headY, o.headR); bone(B.jaw, B.head, P.jaw, 1, -0.55 * o.jaw, 0, 0);
    for (const q of [1, -1]) {
      const low = q !== o.side ? 0.6 : 1, [a, b, c] = q > 0 ? [B.wingR, B.midR, B.tipR] : [B.wingL, B.midL, B.tipL], k = o.cut * (q === o.cutSide ? 1 : 0.25);
      let up = o.dihedral + A * s0; if (q !== o.side && up < 0) up *= 0.35; // the wing on the road's side never beats down into the view
      bone(a, B.body, P.S, q, o.incidence, q * (o.sweep * 0.55 - k * 0.5) * -1, q * (up + k * 0.5));
      bone(b, a, P.E, q, 0, q * o.sweep * 0.55, q * (0.10 + A * 0.42 * low * s1 - k * 0.3));
      bone(c, b, P.W, q, 0, q * (o.sweep * 1.25 - k * 0.9) * -1, q * (A * 0.62 * low * s2 - 0.05));
    }
    bone(B.tail, B.body, P.tail, 1, o.tailP, o.tailY, 0); bone(B.legs, B.body, P.legs, 1, o.legs, 0, 0);
    u.uFlex.value = -Math.cos(f - 1.35) * A * 0.13;
  }
  return {
    mesh, mask, u, select, pose, get bird() { return bird; },
    place(m, on) { mesh.visible = mask.visible = on; if (on) { mesh.matrix.copy(m); mask.matrix.copy(m); mesh.matrixWorldNeedsUpdate = mask.matrixWorldNeedsUpdate = true; } },
    point(m, i, x, y, z, out) { return out.set(x, y, z).applyMatrix4(bones[i]).applyMatrix4(m); },
  };
}
