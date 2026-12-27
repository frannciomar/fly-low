// Rain on the helmet visor: a handful of drops too close to focus. Soft lenses that land, hang and are blown outwards
// by the wind. One draw call, only while it rains; positions live entirely in the vertex shader.
import * as THREE from 'three';

export function createVisor(ctx, camera) {
  const N = ctx.quality.mobile ? 34 : 54, pos = new Float32Array(N * 12), seed = new Float32Array(N * 16), ix = [];
  for (let i = 0; i < N; i++) {
    const s = [Math.random(), Math.random(), Math.random(), Math.random()];
    for (let k = 0; k < 4; k++) { pos.set([(k & 1) * 2 - 1, (k >> 1) * 2 - 1, 0], (i * 4 + k) * 3); seed.set(s, (i * 4 + k) * 4); }
    ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 4)); g.setIndex(ix);
  const u = { uT: { value: 0 }, uRain: { value: 0 }, uWind: { value: 0 }, uAsp: { value: 1 }, uAmb: { value: new THREE.Vector3(1, 1, 1) } };
  const m = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `attribute vec4 seed; uniform float uT, uRain, uWind, uAsp; varying vec2 vQ; varying float vA;
      float h(float x){ return fract(sin(x * 91.7) * 43758.5); }
      void main(){
        float life = 2.2 + seed.z * 4.0, t = uT / life + seed.w, n = floor(t), f = fract(t);
        vec2 c = vec2(h(seed.x + n * 0.37), h(seed.y + n * 0.61)) * 2.0 - 1.0;
        vec2 out2 = normalize(c + vec2(0.0, 0.35) + 1e-3);           // blown outwards and up
        float go = smoothstep(0.25, 1.0, f) * uWind;                 // the wind gets hold of it
        c += out2 * go * go * 1.3 - vec2(0.0, 1.0) * (1.0 - uWind) * f * f * 0.30;
        float r = mix(0.010, 0.036, seed.z * seed.z) * (1.0 - 0.35 * go), st = 1.0 + go * 2.6;
        vec2 q = position.xy; vQ = q;
        vec2 d = mix(vec2(0.0, 1.0), out2, step(0.02, uWind)), s = vec2(d.y, -d.x), w = (s * q.x + d * q.y * st) * r;
        vA = smoothstep(0.0, 0.03, f) * (1.0 - smoothstep(0.75, 1.0, f)) * step(seed.x, uRain) * (1.0 - 0.45 * go) * smoothstep(0.10, 0.42, length(c));
        gl_Position = vec4(c.x + w.x / min(uAsp, 1.0) * min(1.0, uAsp * 1.3), c.y + w.y * max(uAsp, 0.0) / max(uAsp, 1.0) * (uAsp < 1.0 ? 1.3 : 1.0), 0.0, 1.0);
        if (vA < 0.01) gl_Position = vec4(2.0);
      }`,
    fragmentShader: `uniform vec3 uAmb; varying vec2 vQ; varying float vA;
      void main(){ float l = length(vQ); if (l > 1.0) discard; float body = 1.0 - smoothstep(0.55, 1.0, l), rim = smoothstep(0.35, 0.85, l) * body;
        float low = smoothstep(0.7, -0.8, vQ.y), glint = 1.0 - smoothstep(0.0, 0.42, length(vQ - vec2(-0.25, 0.38)));
        vec3 c = uAmb * (0.10 + 0.42 * low + 0.55 * glint); float a = body * vA * 0.34 + rim * vA * 0.12; gl_FragColor = vec4(c * a * 1.5, a); }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.name = 'visorRain'; mesh.frustumCulled = false; mesh.renderOrder = 60; mesh.visible = false; camera.add(mesh);
  let warm = 3;
  return {
    mesh,
    update(simDt, rain, k, amb) {
      if (warm > 0) warm--; // the first frames compile it, invisible, so the first shower does not hitch
      const st = ctx.state; mesh.visible = warm > 0 || (rain > 0.03 && st.phase !== 'crash' && !st.menuOpen);
      u.uT.value = (u.uT.value + simDt) % 5000; u.uRain.value = warm > 0 ? 0 : rain * 0.9; u.uWind.value = Math.min(1, Math.max(0, k * 2.2 - 0.12)); u.uAsp.value = ctx.width / Math.max(1, ctx.height);
      u.uAmb.value.set(0.86, 0.93, 1).multiplyScalar(amb);
    },
  };
}
