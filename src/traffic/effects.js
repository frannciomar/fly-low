// Light sprites, road light pools, contact shadows, rotor discs and the searchlight beam. One draw call each.
import * as THREE from 'three';

const DUMMY = new THREE.Sphere(new THREE.Vector3(), 1e6);
const out = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

function quad(capacity, attrs) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 0, 0, -1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 4, 3, 4, 5]);
  const a = {};
  for (const [n, k] of Object.entries(attrs)) { a[n] = new THREE.InstancedBufferAttribute(new Float32Array(capacity * k), k).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a[n]); }
  g.instanceCount = 0; g.boundingSphere = DUMMY;
  return { g, a };
}
function flush(mesh, a, n) {
  mesh.geometry.instanceCount = n; mesh.visible = n > 0;
  if (n) for (const k in a) { a[k].clearUpdateRanges(); a[k].addUpdateRange(0, n * a[k].itemSize); a[k].needsUpdate = true; }
}

export function createEffects(scene, mobile) {
  const fog = { value: 0.0006 };
  const mk = (geo, mat, order) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; m.visible = false; scene.add(m); return m; };

  // --- billboards
  const CAP = 320, G = quad(CAP, { iPos: 4, iCol: 3 });
  const glow = mk(G.g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uFog: fog },
    vertexShader: `attribute vec4 iPos; attribute vec3 iCol; varying vec2 vP; varying vec3 vC; uniform float uFog;
      void main() { vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0); float d = length(mv.xyz); vC = iCol * exp(-d * uFog); vP = position.xy;
        mv.xyz *= 1.0 - min(0.4, 0.5 / max(d, 1.0)); mv.xy += position.xy * iPos.w * vec2(1.0, position.y < 0.0 ? mix(1.0, 0.3, smoothstep(1.3, 3.5, iPos.w)) : 1.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec2 vP; varying vec3 vC; void main() { float r = length(vP); if (r > 1.0) discard; float k = 1.0 - r;
      float a = k * k * k * 0.55 + smoothstep(0.24, 0.0, r) * 1.6; gl_FragColor = vec4(vC * a, 1.0);${out}}`,
  }), 20);

  // --- flat decals on the asphalt (light pools additive, contact shadows multiply)
  const VS = `attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; varying vec2 vP; varying vec4 vC; uniform float uFog;
    void main() { vec3 w = iA.xyz + iB.xyz * position.y * iA.w; vec3 r = normalize(cross(iB.xyz, vec3(0.0, 1.0, 0.0))); w += r * position.x * iB.w;
      vec4 mv = viewMatrix * vec4(w, 1.0); float d = length(mv.xyz); vP = position.xy; vC = vec4(iC.rgb * exp(-d * uFog), iC.w); mv.xyz *= 0.994; gl_Position = projectionMatrix * mv; }`;
  const P = quad(CAP, { iA: 4, iB: 4, iC: 4 });
  const pools = mk(P.g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uFog: fog }, vertexShader: VS,
    // iC.w = 1: headlight fan, 0: soft circle
    fragmentShader: `varying vec2 vP; varying vec4 vC; void main() { float a;
      if (vC.w > 0.5) { float y = vP.y * 0.5 + 0.5; float w = mix(0.3, 0.95, y); float e = max(0.0, 1.0 - abs(vP.x) / w); a = e * e * smoothstep(0.0, 0.12, y) * (1.0 - y) * (1.0 - y) * 1.7; }
      else { float r = max(0.0, 1.0 - length(vP)); a = r * r; }
      gl_FragColor = vec4(vC.rgb * a, 1.0);${out}}`,
  }), 6);
  const H = quad(64, { iA: 4, iB: 4, iC: 4 });
  const shadows = mk(H.g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uFog: fog }, vertexShader: VS,
    fragmentShader: `varying vec2 vP; varying vec4 vC; void main() { vec2 q = smoothstep(vec2(1.0), vec2(0.5, 0.72), abs(vP)); gl_FragColor = vec4(0.0, 0.0, 0.0, q.x * q.y * vC.w); }`,
  }), 5);

  // --- rotor blur discs
  const discGeo = new THREE.CircleGeometry(5.1, 40); discGeo.rotateX(-Math.PI / 2);
  const discs = new THREE.InstancedMesh(discGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vP; void main() { vP = position.xz / 5.1; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vP; void main() { float r = length(vP); float a = 0.1 + 0.1 * smoothstep(0.9, 0.93, r) * step(r, 0.985); gl_FragColor = vec4(vec3(0.05), a * smoothstep(0.03, 0.2, r)); }`,
  }), 2);
  discs.frustumCulled = false; discs.count = 0; discs.visible = false; discs.renderOrder = 7; scene.add(discs);

  // --- searchlight: open cone, apex at the lamp, unit length towards -Z
  const coneGeo = new THREE.CylinderGeometry(0.02, 1, 1, 28, 1, true); coneGeo.translate(0, -0.5, 0); coneGeo.rotateX(Math.PI / 2);
  const beam = mk(coneGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 } },
    vertexShader: 'varying float vL; varying vec3 vN; varying vec3 vV; void main() { vL = -position.z; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform float uK; varying float vL; varying vec3 vN; varying vec3 vV; void main() { float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); float a = f * mix(0.55, 0.07, sqrt(vL)) * smoothstep(1.0, 0.75, vL); gl_FragColor = vec4(vec3(0.75, 0.86, 1.0) * a * uK, 1.0);${out}}`,
  }), 8);

  // --- smoke, steam and dust: soft puffs lit by the hour of the day
  const PUFFS = mobile ? 60 : 140, K = quad(PUFFS, { iPos: 4, iCol: 4 }), day = { value: 1 };
  const smoke = mk(K.g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uFog: fog, uDay: day },
    vertexShader: `attribute vec4 iPos; attribute vec4 iCol; varying vec2 vP; varying vec4 vC;
      void main() { vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0); vC = iCol; vC.w *= smoothstep(1.0 + iPos.w * 0.5, 5.0 + iPos.w * 1.6, -mv.z); vP = position.xy; mv.xy += position.xy * iPos.w * vec2(1.0, position.y < 0.0 ? mix(1.0, 0.25, smoothstep(0.8, 2.5, iPos.w)) : 1.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec2 vP; varying vec4 vC; uniform float uDay;
      void main() { float r = length(vP); if (r > 1.0) discard; float n = sin(vP.x * 6.0 + vC.w * 40.0) * sin(vP.y * 7.0 - vC.w * 23.0) * 0.16;
      float a = smoothstep(1.0, 0.15, r + n) * vC.w; gl_FragColor = vec4(vC.rgb * uDay * (0.8 + 0.25 * vP.y), a);${out}}`,
  }), 9);

  let ng = 0, np = 0, nh = 0, nk = 0;
  const decal = (A, n, x, y, z, fx, fy, fz, hl, hw, r, g, b, w) => {
    A.iA.setXYZW(n, x, y, z, hl); A.iB.setXYZW(n, fx, fy, fz, hw); A.iC.setXYZW(n, r, g, b, w);
  };
  return {
    fog, day, beam, discs, gain: 1, // gain dims everything drawn by a vehicle that is dissolving
    begin() { ng = np = nh = nk = 0; this.gain = 1; },
    glow(x, y, z, size, r, g, b) { if (ng >= CAP) return; G.a.iPos.setXYZW(ng, x, y, z, size); G.a.iCol.setXYZ(ng++, r * this.gain, g * this.gain, b * this.gain); },
    // f = unit forward vector of the decal, hl/hw half length and half width
    pool(x, y, z, fx, fy, fz, hl, hw, r, g, b, fan) { if (np < CAP) decal(P.a, np++, x, y, z, fx, fy, fz, hl, hw, r * this.gain, g * this.gain, b * this.gain, fan); },
    shadow(x, y, z, fx, fy, fz, hl, hw, k) { if (nh < 64) decal(H.a, nh++, x, y, z, fx, fy, fz, hl, hw, 0, 0, 0, k * this.gain); },
    puff(x, y, z, size, r, g, b, a) { if (nk >= PUFFS) return; K.a.iPos.setXYZW(nk, x, y, z, size); K.a.iCol.setXYZW(nk++, r, g, b, a); },
    end() { flush(smoke, K.a, nk); flush(glow, G.a, ng); flush(pools, P.a, np); flush(shadows, H.a, nh); },
    counts: () => [ng, np, nh], meshes: { glow, pools, shadows, smoke },
  };
}
