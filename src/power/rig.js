// Skeleton, material and pose of the mascot: one mesh, one draw call, bones and colours in uniforms.
import * as THREE from 'three';
import { BONE as B, BONES, buildBird } from './birds.js';
import { SLOT, SLOT_PBR } from './palette.js';
import { swimShark } from './shark.js';

// aRig: colour slot, bone, flex | aSkin: second bone and its weight, distance to the quill (feathers twist), painted shade.
// A geometry without aSkin reads (0, 0, 0, 1): one bone per vertex, no twist, full colour.
const HEAD = `attribute vec3 aRig; attribute vec4 aSkin; uniform mat4 uBones[${BONES}]; uniform float uFlex, uTwist;
mat4 flBone() { mat4 a = uBones[int(aRig.y + 0.5)]; return aSkin.y > 0.0 ? a * (1.0 - aSkin.y) + uBones[int(aSkin.x + 0.5)] * aSkin.y : a; }
vec3 flBird(vec3 p) { return (flBone() * vec4(p + vec3(0.0, uFlex * aRig.z + uTwist * aSkin.z, 0.0), 1.0)).xyz; }`;

const TAU = Math.PI * 2;

export function createRig(scene) {
  const bones = Array.from({ length: BONES }, () => new THREE.Matrix4());
  const u = {
    uBones: { value: bones }, uFlex: { value: 0 }, uTwist: { value: 0 }, uCol: { value: Array.from({ length: 10 }, () => new THREE.Vector3(1, 1, 1)) },
    uPbr: { value: SLOT_PBR.map(([m, r], i) => new THREE.Vector3(m, r, i === SLOT.glow || i === SLOT.eye ? 1 : 0)) },
    uPulse: { value: 1 }, uFill: { value: 0 }, uRim: { value: new THREE.Vector3() },
  };
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, envMapIntensity: 1.25 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${HEAD}\nuniform vec3 uCol[10], uPbr[10]; varying vec3 vCol, vPbr;`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = mat3(flBone()) * objectNormal;')
      .replace('#include <begin_vertex>', 'vec3 transformed = flBird(position); { int s = int(aRig.x + 0.5); vCol = uCol[s] * aSkin.w; vPbr = uPbr[s]; }');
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
    bike = id; bird = cache[id] ||= buildBird(id); mesh.geometry = mask.geometry = bird.geometry; u.uTwist.value = 0;
  }

  const e = new THREE.Euler(), r = new THREE.Matrix4(), t = new THREE.Matrix4(), v = new THREE.Vector3();
  function bone(i, parent, p, side, x, y, z) {
    const px = p[0] * side; r.makeRotationFromEuler(e.set(x, y, z, 'YXZ'));
    r.setPosition(px, p[1], p[2]); r.multiply(t.makeTranslation(-px, -p[1], -p[2]));
    bones[i].multiplyMatrices(bones[parent], r);
  }
  // The wing beat. One turn of the phase: a fast, spread downstroke that takes `down` of the time, then a slower recovery with the wrist folded.
  const bump = (a, c, w) => { let d = Math.abs(a - c); d = Math.min(d, TAU - d) / w; return d < 1 ? 0.5 + 0.5 * Math.cos(d * Math.PI) : 0; };
  // o: phase, amp, dihedral, sweep, incidence, cut (one wing slashes), neck/head pitch and yaw, jaw 0..1, tail pitch, legs
  function pose(o) {
    const P = bird.pivots; if (bird.swim) return swimShark(o, P, bones, bone, u);
    const w = bird.pose, A = o.amp, c = (o.phase / TAU) % 1, d = w.down, a = (c < d ? (c / d) * 0.5 : 0.5 + ((c - d) / (1 - d)) * 0.5) * TAU; // 0 top, PI bottom
    const beat = Math.min(1, A / 0.45), load = a < Math.PI ? Math.sin(a) : 0.35 * Math.sin(a); // air under the wing
    const drop = bump(a, Math.PI * 1.08, Math.PI * 0.62), fold = bump(a, Math.PI * 1.46, Math.PI * 0.60), lag = Math.cos(a - w.lag) - Math.cos(a);
    // the body rises on the downstroke and sinks on the recovery; the head stays level
    const lift = -Math.cos(a - 0.55) * w.bob * beat, nod = 0.05 * A * Math.sin(a + 0.4), K = o.sweep + fold * w.fold * beat * (1 - 0.6 * o.cut) * (1 - o.sweep);
    bones[0].makeRotationX(nod).setPosition(0, lift, 0);
    const level = -nod - lift * 0.9;
    bone(B.neck, B.body, P.neck, 1, o.neckP + level, o.neckY, 0); bone(B.head, B.neck, P.head, 1, o.headP - level - nod, o.headY, o.headR); bone(B.jaw, B.head, P.jaw, 1, -0.55 * o.jaw, 0, 0);
    for (const q of [1, -1]) {
      const near = q !== o.side ? 0.72 : 1, [i, j, l] = q > 0 ? [B.wingR, B.midR, B.tipR] : [B.wingL, B.midL, B.tipL], k = o.cut * (q === o.cutSide ? 1 : 0.25);
      let up = o.dihedral + A * (0.36 + 0.64 * Math.cos(a)); if (up < 0) up *= near; // the wing on the road's side beats a little less into the view
      bone(i, B.body, P.S, q, o.incidence + A * (0.30 * fold - 0.24 * load), q * -(K * 0.45 - k * 0.5), q * (up + k * 0.5));
      bone(j, i, P.E, q, 0, q * (K * 0.80), q * (0.04 + A * (0.45 * lag - 0.16 * drop - 0.10 * fold) * near - k * 0.3));
      bone(l, j, P.W, q, A * (0.25 * fold - 0.12 * load), q * -(K * 1.45 - k * 0.9), q * (A * (0.55 * lag * (0.7 + 0.3 * Math.sin(a)) - w.droop * (0.55 * drop + 0.62 * fold)) * near - 0.03));
    }
    bone(B.tail, B.body, P.tail, 1, o.tailP - nod * 1.5 - lift * 1.2, o.tailY, 0); bone(B.legs, B.body, P.legs, 1, o.legs - lift * 0.8, 0, 0);
    u.uFlex.value = (load * w.flex + 0.02) * Math.min(1, A / 0.6); u.uTwist.value = (0.75 * fold - 0.25 * Math.max(0, load)) * beat; // tips trail; the slats open on the way up
  }
  return {
    mesh, mask, u, select, pose, get bird() { return bird; },
    place(m, on) { mesh.visible = mask.visible = on; if (on) { mesh.matrix.copy(m); mask.matrix.copy(m); mesh.matrixWorldNeedsUpdate = mask.matrixWorldNeedsUpdate = true; } },
    point(m, i, x, y, z, out) { return out.set(x, y, z).applyMatrix4(bones[i]).applyMatrix4(m); },
  };
}
