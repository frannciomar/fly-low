// Eroded mountain relief: one tileable height field with water-cut gullies, baked once on the GPU.
// The shaders read it for per-pixel gullies, scree and snow; the CPU reads a small copy to shape the
// silhouettes of far ranges and summits, so geometry and shading always agree.
import * as THREE from 'three';

export const REL = 1536;              // metres covered by one tile
export const AMP_A = 170, AMP_B = 300; // metres of the fine and of the wide layer
const SLOPE = 28;                     // encoding range of the slopes

const FRAG = /* glsl */`
precision highp float; varying vec2 vU; uniform float uPack;
vec2 h2(vec2 p, float n){ p = mod(p, n); vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + 0.137); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy) * 2.0 - 1.0; }
// periodic gradient noise with derivatives
vec3 gn(vec2 x, float n){
  vec2 i = floor(x), f = x - i, u = f*f*f*(f*(f*6.0-15.0)+10.0), du = 30.0*f*f*(f*(f-2.0)+1.0);
  vec2 ga = h2(i, n), gb = h2(i + vec2(1,0), n), gc = h2(i + vec2(0,1), n), gd = h2(i + vec2(1,1), n);
  float va = dot(ga, f), vb = dot(gb, f - vec2(1,0)), vc = dot(gc, f - vec2(0,1)), vd = dot(gd, f - vec2(1,1));
  return vec3(va + u.x*(vb-va) + u.y*(vc-va) + u.x*u.y*(va-vb-vc+vd), ga + u.x*(gb-ga) + u.y*(gc-ga) + u.x*u.y*(ga-gb-gc+gd) + du * (u.yx*(va-vb-vc+vd) + vec2(vb,vc) - va));
}
// stripes that run down the local slope: branching gullies
vec3 ero(vec2 p, vec2 dir, float n){
  vec2 ip = floor(p), fp = p - ip; vec3 va = vec3(0.0); float wt = 0.0;
  for (int i = -1; i <= 2; i++) for (int j = -1; j <= 2; j++) {
    vec2 o = vec2(float(i), float(j)), pp = fp - o - h2(ip + o, n) * 0.25; float w = exp(-dot(pp, pp) * 2.0), m = dot(pp, dir); wt += w;
    va += vec3(cos(m * 6.2832), -sin(m * 6.2832) * dir * 6.2832) * w;
  }
  return va / wt;
}
vec2 field(vec2 uv){ // height, gully (0 cut .. 1 crest)
  vec3 b = vec3(0.0); float a = 1.0, f = 3.0;
  for (int i = 0; i < 3; i++) { vec3 q = gn(uv * f, f); b += vec3(q.x * a, q.yz * a * f); a *= 0.45; f *= 2.0; }
  // sharpen crests: ridged version of the base
  float r = 1.0 - sqrt(b.x * b.x + 0.004) * 1.9; vec2 rd = -b.yz * sign(b.x) * 1.9;
  float hgt = r; vec3 h = vec3(0.0); a = 0.5; f = 12.0;
  vec2 dir = rd.yx * vec2(1.0, -1.0) * 0.13;
  for (int i = 0; i < 5; i++) { vec3 e = ero(uv * f, dir + h.zy * vec2(1.0, -1.0) * 0.028, f); h += vec3(e.x * a, e.yz * a * (f / 12.0)); a *= 0.56; f *= 2.0; }
  float st = smoothstep(0.0, 0.55, length(rd) * 0.09);
  return vec2(clamp(hgt * 0.72 + h.x * 0.135 * (0.35 + 0.65 * st) + 0.10, 0.0, 1.0), clamp(0.5 + h.x * 0.55, 0.0, 1.0));
}
void main(){
  vec2 c = field(vU);
  if (uPack > 0.5) { float h = c.x * 255.0; gl_FragColor = vec4(floor(h) / 255.0, fract(h), c.y, 1.0); return; }
  float e = 1.0 / 1024.0; vec2 s = vec2(field(vU + vec2(e, 0.0)).x - c.x, field(vU + vec2(0.0, e)).x - c.x) / e;
  gl_FragColor = vec4(0.5 + s / ${SLOPE.toFixed(1)}, c);
}`;

let H = null; const N = 256;
export function bakeRelief(renderer, px = 1024) {
  const opt = { type: THREE.UnsignedByteType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4 };
  const rt = new THREE.WebGLRenderTarget(px, px, opt), rp = H ? null : new THREE.WebGLRenderTarget(N, N, { ...opt, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const mat = new THREE.ShaderMaterial({ uniforms: { uPack: { value: 0 } }, vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAG, depthTest: false, depthWrite: false });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), sc = new THREE.Scene(), cam = new THREE.Camera(); q.frustumCulled = false; sc.add(q);
  const old = renderer.getRenderTarget(), sh = renderer.shadowMap.autoUpdate, need = renderer.shadowMap.needsUpdate; renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
  renderer.setRenderTarget(rt); renderer.render(sc, cam);
  if (rp) {
    mat.uniforms.uPack.value = 1; renderer.setRenderTarget(rp); renderer.render(sc, cam);
    const b = new Uint8Array(N * N * 4); renderer.readRenderTargetPixels(rp, 0, 0, N, N, b); H = new Float32Array(N * N);
    let m = 0; for (let i = 0; i < N * N; i++) { H[i] = (b[i * 4] + b[i * 4 + 1] / 255) / 255; m += H[i]; } m /= N * N; for (let i = 0; i < N * N; i++) H[i] -= m;
    rp.dispose();
  }
  renderer.setRenderTarget(old); renderer.shadowMap.autoUpdate = sh; renderer.shadowMap.needsUpdate = need; mat.dispose(); q.geometry.dispose();
  return rt;
}
// bilinear sample, u and v in tiles
function at(u, v) {
  u = (u - Math.floor(u)) * N - 0.5; v = (v - Math.floor(v)) * N - 0.5; const i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j, M = N - 1;
  const a = (j & M) * N, b = ((j + 1) & M) * N, i0 = i & M, i1 = (i + 1) & M; return (H[a + i0] * (1 - fx) + H[a + i1] * fx) * (1 - fy) + (H[b + i0] * (1 - fx) + H[b + i1] * fx) * fy;
}
// relief in metres around zero; z is the world-space depth coordinate (z = -s on the route)
export const reliefAt = (x, z) => at(x / REL, z / REL) * AMP_A + at((2 * x + z) / 7680, (2 * z - x) / 7680) * AMP_B;

// the same two layers in GLSL: slopes as a height gradient, .z = crest (1) .. gully (0)
export const RELIEF_GLSL = /* glsl */`
uniform sampler2D uRelief;
vec3 relief(vec2 p){
  vec4 a = texture2D(uRelief, p / ${REL}.0), b = texture2D(uRelief, vec2(2.0 * p.x + p.y, 2.0 * p.y - p.x) / 7680.0);
  vec2 sa = (a.rg - 0.5) * ${(SLOPE * AMP_A / REL).toFixed(4)}, sb = (b.rg - 0.5) * ${(SLOPE * AMP_B / 7680).toFixed(4)};
  return vec3(sa.x + 2.0 * sb.x - sb.y, sa.y + sb.x + 2.0 * sb.y, a.a * 0.6 + b.a * 0.4);
}
`;
