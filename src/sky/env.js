// Small prefiltered environment map of the sky for reflections and image based light.
// Same layout as three's PMREM (cube map whose mips follow the GGX roughness), but 128 px and
// with few samples, so a refresh is cheap; the six sky faces are spread over six frames.
import * as THREE from 'three';

const SIZE = 128, LODS = 5; // 128, 64, 32, 16, 8

export function createEnv(renderer, envMesh) {
  const opt = { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.LinearSRGBColorSpace, depthBuffer: false };
  const source = new THREE.WebGLCubeRenderTarget(SIZE, { ...opt, generateMipmaps: true });
  const target = new THREE.WebGLCubeRenderTarget(SIZE, { ...opt, generateMipmaps: false });
  for (let l = 0; l < LODS; l++) target.texture.mipmaps.push({ width: SIZE >> l, height: SIZE >> l });
  target.texture.name = 'SkyEnv';
  target.texture.isPMREMTexture = true;

  const filter = new THREE.ShaderMaterial({
    name: 'SkyEnvFilter',
    uniforms: { envMap: { value: source.texture }, roughness: { value: 0 } },
    vertexShader: THREE.ShaderChunk.cube_vert,
    fragmentShader: /* glsl */`
      varying vec3 vWorldDirection;
      uniform samplerCube envMap;
      uniform float roughness;
      void main() {
        vec3 N = normalize(vWorldDirection);
        if (roughness < 0.001) { gl_FragColor = vec4(textureLod(envMap, N, 0.0).rgb, 1.0); return; }
        float a2 = roughness * roughness; a2 *= a2;
        vec3 up = abs(N.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
        vec3 T = normalize(cross(up, N)), B = cross(N, T);
        vec3 sum = vec3(0.0); float w = 0.0;
        for (int i = 0; i < 40; i++) {
          float x = (float(i) + 0.5) / 40.0, phi = float(i) * 2.39996323;
          float inv = 1.0 / (1.0 - x + a2 * x);
          float NoL = (1.0 - x - a2 * x) * inv;
          if (NoL <= 0.0) continue;
          float s = 2.0 * sqrt(a2 * x * (1.0 - x)) * inv;
          vec3 L = N * NoL + (T * cos(phi) + B * sin(phi)) * s;
          float d = a2 * inv;
          float lod = clamp(${Math.log2(SIZE).toFixed(1)} + 0.5 * log2(6.0 * d * d / (40.0 * a2)) + 0.5, 0.0, 6.0);
          sum += textureLod(envMap, L, lod).rgb * NoL; w += NoL;
        }
        gl_FragColor = vec4(sum / max(w, 1e-4), 1.0);
      }`,
    side: THREE.BackSide, blending: THREE.NoBlending, depthTest: false, depthWrite: false, toneMapped: false, fog: false,
  });
  const box = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 5), filter);
  box.frustumCulled = false;
  const cam = new THREE.CubeCamera(0.5, 50, source);
  cam.coordinateSystem = renderer.coordinateSystem;
  cam.updateCoordinateSystem();
  cam.updateMatrixWorld(true);

  let face = -1;
  function face6(rt, f, lod, obj) { renderer.setRenderTarget(rt, f, lod); renderer.render(obj, cam.children[f]); }

  function step() {
    if (face < 0) return false;
    const old = renderer.getRenderTarget(), auto = renderer.autoClear;
    renderer.autoClear = false;
    source.texture.mipmapsAutoUpdate = face === 5;
    face6(source, face, 0, envMesh);
    let done = false;
    if (++face === 6) {
      for (let l = 0; l < LODS; l++) {
        filter.uniforms.roughness.value = 1 - Math.sqrt(1 - l / (LODS - 1));
        target.viewport.set(0, 0, SIZE >> l, SIZE >> l);
        for (let f = 0; f < 6; f++) face6(target, f, l, box);
      }
      target.viewport.set(0, 0, SIZE, SIZE);
      face = -1; done = true;
    }
    renderer.setRenderTarget(old);
    renderer.autoClear = auto;
    return done;
  }

  return {
    texture: target.texture,
    get busy() { return face >= 0; },
    start() { if (face < 0) face = 0; },
    step,
  };
}
