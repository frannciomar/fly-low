// Everything the powers draw: one batch of quads, one batch of ribbons, one of small solids. Three draw calls at most.
import * as THREE from 'three';

const BOUND = new THREE.Sphere(new THREE.Vector3(), 1e6);
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
export const SHAPE = { glow: 0, ring: 1, smoke: 2, blade: 3, star: 4, shard: 5, shock: 6, fire: 7, mist: 8 };
const NOISE = `float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y); }`;
const RIBBONS = 84;

export function createFx(scene, ctx) {
  const mobile = !!ctx.quality?.mobile, QUADS = mobile ? 420 : 640, PARTS = mobile ? 340 : 520;
  const fog = { value: 0.0006 }, day = { value: 1 };
  const batch = (g, attrs, cap) => {
    const a = {}; for (const [n, k] of Object.entries(attrs)) { a[n] = new THREE.InstancedBufferAttribute(new Float32Array(cap * k), k).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a[n]); }
    g.instanceCount = 0; g.boundingSphere = BOUND; return a;
  };
  const flush = (mesh, a, n) => { mesh.geometry.instanceCount = n; mesh.visible = n > 0; if (n) for (const k in a) { a[k].clearUpdateRanges(); a[k].addUpdateRange(0, n * a[k].itemSize); a[k].needsUpdate = true; } };
  const make = (g, m, name, order) => { const q = new THREE.Mesh(g, m); q.name = name; q.frustumCulled = false; q.visible = false; q.renderOrder = order; scene.add(q); return q; };
  // premultiplied: opacity 0 adds light, opacity 1 covers; so the same batch holds sparks and smoke
  const soft = { transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true };

  // --- quads
  const qg = new THREE.InstancedBufferGeometry();
  qg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); qg.setIndex([0, 1, 2, 0, 2, 3]);
  const Q = batch(qg, { iC: 4, iU: 4, iV: 4, iK: 4 }, QUADS);
  const quads = make(qg, new THREE.ShaderMaterial({ ...soft, uniforms: { uFog: fog, uDay: day },
    // iC: centre, shape | iU, iV: half axes; iU.w alpha, iV.w opacity | iK: colour, parameter 0..1
    vertexShader: `attribute vec4 iC, iU, iV, iK; varying vec2 vP; varying vec4 vK; varying vec3 vA; uniform float uFog;
      void main() { vec4 mv = viewMatrix * vec4(iC.xyz + iU.xyz * position.x + iV.xyz * position.y, 1.0); float d = length(mv.xyz);
        vP = position.xy; vK = iK; vA = vec3(iU.w * exp(-d * uFog) * (iC.w == 2.0 || iC.w > 5.5 ? smoothstep(4.0, 17.0, d) : smoothstep(0.35, 1.6, d)), iV.w, iC.w); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec2 vP; varying vec4 vK; varying vec3 vA; uniform float uDay; ${NOISE}
      void main() {
        float r = length(vP), s = vA.z, a = 0.0; vec3 c = vK.rgb; float hot = 0.0;
        if (s < 0.5) { float k = max(0.0, 1.0 - r); a = k * k * k * 0.7 + smoothstep(0.26, 0.0, r); hot = smoothstep(0.3, 0.0, r); }
        else if (s < 1.5) { float w = mix(0.05, 0.16, vK.w), k = abs(r - 0.82); a = smoothstep(w, 0.0, k) + 0.22 * smoothstep(0.82, 0.3, abs(r - 0.82) * 3.0) * step(r, 1.0); a *= smoothstep(1.0, 0.94, r); hot = smoothstep(w * 0.35, 0.0, k); }
        else if (s < 2.5) { float n = n2(vP * 2.6 + vK.w * 61.0) * 0.6 + n2(vP * 6.0 - vK.w * 37.0) * 0.4; a = smoothstep(1.0, 0.1, r + (n - 0.35) * 0.9); c *= uDay * (0.75 + 0.3 * vP.y + 0.3 * n); }
        else if (s < 3.5) { // crescent blade, edge to +X
          float b = length(vP + vec2(0.52, 0.0)), in_ = smoothstep(0.98, 1.12, b) * smoothstep(1.0, 0.96, r);
          float e = smoothstep(0.62, 0.985, r); a = in_ * (0.35 + 0.65 * e) + 0.35 * smoothstep(0.9, 1.05, b) * smoothstep(1.0, 0.5, r); hot = in_ * smoothstep(0.86, 0.97, r); }
        else if (s < 4.5) { vec2 q = abs(vP); a = max(0.0, 1.0 - r) * (0.022 / (q.x * q.y * 3.0 + 0.012) * 0.5 + 0.25); a = min(a, 1.6); hot = smoothstep(0.22, 0.0, r); }
        else if (s < 5.5) { float k = max(0.0, 1.0 - abs(vP.x) - abs(vP.y)); a = smoothstep(0.0, 0.35, k); hot = smoothstep(0.35, 0.8, k) * vK.w; c *= 0.7 + 0.5 * step(vP.y, vP.x * 0.4); }
        else if (s < 6.5) { // front of a sound wave: ragged ring with rays trailing inwards
          float g = atan(vP.y, vP.x), n = n2(vec2(g * 5.0, vK.w * 19.0)), m = n2(vec2(g * 19.0, vK.w * 7.0));
          float e = 0.93 - n * 0.09; a = smoothstep(e, e - 0.05, r) * smoothstep(0.30 + 0.35 * m, e, r); a = a * a * (0.45 + 0.55 * m) + smoothstep(0.035, 0.0, abs(r - e + 0.03)) * 0.8; hot = smoothstep(0.02, 0.0, abs(r - e + 0.03)); }
        else if (s < 7.5) { float n = n2(vP * 3.0 + vK.w * 91.0) * 0.65 + n2(vP * 8.0 - vK.w * 53.0) * 0.35, k = 1.0 - r + (n - 0.5) * 0.9; a = smoothstep(0.0, 0.35, k); hot = smoothstep(0.55, 1.0, k); c *= mix(vec3(0.5, 0.16, 0.06), vec3(1.0), smoothstep(0.1, 0.7, k)); }
        else { float n = n2(vP * 3.4 + vK.w * 61.0) * n2(vP * 7.0 - vK.w * 23.0); a = smoothstep(1.0, 0.0, r) * (0.35 + 1.4 * n); c *= 0.35 + 0.65 * uDay; }
        a *= vA.x; if (a < 0.003) discard;
        c = mix(c, vec3(max(c.r, max(c.g, c.b))) * 1.25, hot * 0.75);
        gl_FragColor = vec4(c, 1.0);${OUT} gl_FragColor = vec4(gl_FragColor.rgb * a, min(1.0, a) * vA.y);
      }` }), 'power-quads', 24);

  // --- ribbons between two points
  const SEG = 40, rp = new Float32Array((SEG + 1) * 6), ri = [];
  for (let i = 0; i <= SEG; i++) { rp.set([i / SEG, -1, 0, i / SEG, 1, 0], i * 6); if (i < SEG) ri.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); }
  const rg = new THREE.InstancedBufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3)); rg.setIndex(ri);
  const R = batch(rg, { iA: 4, iB: 4, iK: 4, iD: 4 }, RIBBONS);
  const ribbons = make(rg, new THREE.ShaderMaterial({ ...soft, uniforms: { uFog: fog },
    // iA: start, width | iB: end, mode (0 lightning, 1 coil, 2 trail, 3+ a branch that leaves the lightning of the same seed) | iK: colour, opacity | iD: seed, amplitude, drawn part 0..1, taper (-1: grows away from the mascot, so nothing thick or wild happens close to the eye)
    vertexShader: `attribute vec4 iA, iB, iK, iD; varying float vX, vT; varying vec4 vK; varying float vF; uniform float uFog;
      float h(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
      vec2 jag(float t, float f, float s) { float x = t * f, i = floor(x), k = fract(x); return mix(vec2(h(i + s), h(i + s + 57.0)), vec2(h(i + 1.0 + s), h(i + 1.0 + s + 57.0)), k) * 2.0 - 1.0; }
      float brT0(float q) { return 0.04 + 0.74 * h(q + 1.0); }
      vec3 path(float t) {
        vec3 d = iB.xyz - iA.xyz, p = iA.xyz + d * t; vec3 n = normalize(d), a = normalize(cross(n, vec3(0.0, 1.0, 0.01))), b = cross(a, n); float far = iD.w < 0.0 ? mix(0.07, 1.0, sqrt(t)) : 1.0, env = min(1.0, min(t * 9.0, (1.0 - t) * 9.0)) * far, L = length(d);
        if (iB.w < 0.5 || iB.w > 2.5) { vec2 j = jag(t, 5.0, iD.x) + 0.55 * jag(t, 13.0, iD.x + 9.0) + 0.30 * jag(t, 40.0, iD.x + 21.0); p += (a * j.x + b * j.y) * iD.y * env; }
        if (iB.w > 2.5) { float q = iB.w * 7.0 + iD.x, u = t - brT0(q), l = max(0.0, u) * L; vec2 w = normalize(vec2(h(q + 3.0), h(q + 5.0)) - 0.5 + 0.02), j = jag(t, 60.0, q) * 0.12; p += (a * (w.x + j.x) + b * (w.y + j.y)) * l * 0.55; }
        else if (iB.w > 0.5 && iB.w < 1.5) { float g = t * L * 0.9 + iD.x; p += (a * cos(g) + b * sin(g)) * iD.y * env; }
        return p; }
      void main() { float t = position.x * iD.z, e = 0.5 * iD.z / float(${SEG});
        if (iB.w > 2.5) { float q = iB.w * 7.0 + iD.x, l = 0.06 + 0.16 * h(q + 2.0), a = brT0(q); t = min(a + l * position.x, max(iD.z, a)); e = 0.4 * l / float(${SEG}); } vec3 p = path(t), q = path(min(1.0, t + e)) - path(max(0.0, t - e));
        vec4 mv = viewMatrix * vec4(p, 1.0); vec3 tv = mat3(viewMatrix) * q; float d = length(mv.xyz);
        vec3 s = cross(tv, mv.xyz); s /= max(length(s), 1e-4); float w = max(iA.w * (iD.w < 0.0 ? mix(0.16, 1.0, t) : mix(1.0, 1.0 - position.x, iD.w)) * (iB.w > 2.5 ? 1.0 - 0.8 * position.x : 1.0), d * 0.0018); mv.xyz += s * position.y * w;
        vX = position.y; vT = position.x; vK = iK; vF = exp(-d * uFog) * smoothstep(0.3, 1.4, d); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vX, vT; varying vec4 vK; varying float vF;
      void main() { float x = abs(vX), core = smoothstep(0.30, 0.10, x), a = core + 0.42 * pow(1.0 - x, 2.0); a *= vF * smoothstep(0.0, 0.02, vT);
        vec3 c = mix(vK.rgb, vec3(max(vK.r, max(vK.g, vK.b))) * 1.4, core * 0.8); gl_FragColor = vec4(c, 1.0);${OUT} gl_FragColor = vec4(gl_FragColor.rgb * a, min(1.0, a) * vK.w); }` }), 'power-ribbons', 25);

  // --- solids: missile (kind 0) and claw (kind 1) share a buffer; the other shape collapses to a point
  const sg = solidGeometry(), SOL = 24, sm = new THREE.MeshStandardMaterial({ metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide, vertexColors: true });
  const S = batch(sg, { iS: 4 }, SOL); // kind, open 0..1, -, -
  const solids = new THREE.InstancedMesh(sg, sm, SOL); delete sg.instanceCount;
  sm.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iS; attribute vec4 aPart; varying float vLit;') // kind, hinge angle, hinge radius, lit
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = normal; float fold = aPart.x > 0.5 && aPart.z > 0.0 ? iS.y * 0.95 : 0.0; vec3 rad = vec3(cos(aPart.y), sin(aPart.y), 0.0);
        { float n = dot(objectNormal, rad), z = objectNormal.z, c = cos(fold), s = sin(fold); objectNormal += rad * (n * c - z * s - n); objectNormal.z = n * s + z * c; }`)
      .replace('#include <begin_vertex>', `vec3 transformed = position; vLit = aPart.w;
        if (aPart.z > 0.0) { float n = dot(transformed, rad) - aPart.z, z = transformed.z, c = cos(fold), s = sin(fold); transformed += rad * (n * c - z * s - n); transformed.z = n * s + z * c; }
        if (abs(aPart.x - iS.x) > 0.5) transformed = vec3(0.0);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLit;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vLit * 5.0;');
  };
  sm.customProgramCacheKey = () => 'fl-power-solids';
  solids.name = 'power-solids'; solids.frustumCulled = false; solids.count = 0; solids.visible = false; solids.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  solids.setColorAt(0, new THREE.Color(1, 1, 1)); solids.instanceColor.setUsage(THREE.DynamicDrawUsage); scene.add(solids);

  // --- particles, in scene space; the ones left behind move back with the road
  const parts = Array.from({ length: PARTS }, () => ({ on: false, t: 0 })); let ip = 0, live = 0;
  const right = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3(0, 1, 0);
  let nq = 0, nr = 0, ns = 0;
  const M = new THREE.Matrix4(), K = new THREE.Color();

  const api = {
    fog, day, right, up, ctx,
    get few() { return ctx.embers?.few ?? 1; }, // share of the particles this device gets
    get struck() { return ctx.struck; }, // the wreck of the last blow (traffic/havoc.js): { on, id, s, lat, h, vs, vl }
    emit(shape, x, y, z, s0, s1, life, r, g, b, opacity) {
      const p = parts[ip = (ip + 1) % PARTS];
      p.on = true; p.t = 0; p.shape = shape; p.x = x; p.y = y; p.z = z; p.s0 = s0; p.s1 = s1; p.life = life; p.r = r; p.g = g; p.b = b; p.op = opacity;
      p.vx = p.vy = p.vz = 0; p.g_ = 0; p.drag = 0; p.rot = 0; p.spin = 0; p.long = 0; p.plane = 0; p.follow = 0; p.k = Math.random(); p.a = 1; p.delay = 0; p.floor = -1e9; p.dz = -1; p.wide = 1;
      return p;
    },
    quad(shape, x, y, z, ux, uy, uz, vx, vy, vz, r, g, b, alpha, opacity, k = 0) {
      if (nq >= QUADS) return;
      Q.iC.setXYZW(nq, x, y, z, shape); Q.iU.setXYZW(nq, ux, uy, uz, alpha); Q.iV.setXYZW(nq, vx, vy, vz, opacity); Q.iK.setXYZW(nq++, r, g, b, k);
    },
    // faces the camera
    sprite(shape, x, y, z, w, h, rot, r, g, b, alpha, opacity, k = 0) {
      const c = Math.cos(rot), s = Math.sin(rot);
      api.quad(shape, x, y, z, (right.x * c + up.x * s) * w, (right.y * c + up.y * s) * w, (right.z * c + up.z * s) * w, (up.x * c - right.x * s) * h, (up.y * c - right.y * s) * h, (up.z * c - right.z * s) * h, r, g, b, alpha, opacity, k);
    },
    // upright, across the road
    across(shape, x, y, z, w, h, rot, r, g, b, alpha, opacity, k = 0) { const c = Math.cos(rot), s = Math.sin(rot); api.quad(shape, x, y, z, w * c, w * s, 0, -h * s, h * c, 0, r, g, b, alpha, opacity, k); },
    ground(shape, x, y, z, w, l, slope, r, g, b, alpha, opacity, k = 0) { slope += ctx.road.dy(ctx.state.s - z); api.quad(shape, x, y, z, w, 0, 0, 0, slope * l, -l, r, g, b, alpha, opacity, k); },
    ribbon(mode, ax, ay, az, bx, by, bz, width, r, g, b, opacity, seed, amp, part = 1, taper = 0) {
      if (nr >= RIBBONS) return;
      R.iA.setXYZW(nr, ax, ay, az, width); R.iB.setXYZW(nr, bx, by, bz, mode); R.iK.setXYZW(nr, r, g, b, opacity); R.iD.setXYZW(nr++, seed, amp, part, taper);
    },
    solid(kind, pos, quat, scale, open, color) { if (ns >= SOL) return; solids.setMatrixAt(ns, M.compose(pos, quat, scale)); solids.setColorAt(ns, color || K.setRGB(1, 1, 1)); S.iS.setXYZW(ns++, kind, open, 0, 0); },
    begin(ds, dt) { // moves and draws the particles
      nq = nr = ns = 0; if (!live && !parts[ip].on) return;
      live = 0;
      for (const p of parts) {
        if (!p.on) continue;
        live++;
        if (!p.follow) p.z += ds;
        if (p.dz >= 0) { const S = ctx.state.s - p.z, f = -p.vz * dt; p.x += ctx.road.dx(S) * f; p.y += ctx.road.dy(S) * f; } // what rides on a wreck follows the road
        if (p.delay > 0) { p.delay -= dt; p.z += p.vz * dt; continue; }
        p.t += dt; const k = p.t / p.life; if (k >= 1 || p.z > 3) { p.on = false; continue; }
        const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy = p.vy * d - p.g_ * dt; p.vz *= p.dz < 0 ? d : Math.exp(-p.dz * dt); p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.spin * dt;
        if (p.y < p.floor && p.vy < 0) { p.y = p.floor; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
        const s = p.s0 + (p.s1 - p.s0) * (1 - (1 - k) * (1 - k)), a = p.a * (k < 0.08 ? k / 0.08 : 1 - ((k - 0.08) / 0.92) ** 1.6);
        if (p.plane === 1) api.across(p.shape, p.x, p.y, p.z, s, s, p.rot, p.r, p.g, p.b, a, p.op, p.k);
        else if (p.plane === 2) api.ground(p.shape, p.x, p.y, p.z, s, s, 0, p.r, p.g, p.b, a, p.op, p.k);
        else if (p.long) { // streak along its own flight, seen from the camera
          const u = p.vx * right.x + p.vy * right.y + p.vz * right.z, w = p.vx * up.x + p.vy * up.y + p.vz * up.z; api.sprite(p.shape, p.x, p.y, p.z, s * p.long, s, Math.atan2(w, u), p.r, p.g, p.b, a, p.op, p.k);
        } else api.sprite(p.shape, p.x, p.y, p.z, s * p.wide, s, p.rot, p.r, p.g, p.b, a, p.op, p.k);
      }
    },
    end() {
      flush(quads, Q, nq); flush(ribbons, R, nr); solids.count = ns; solids.visible = ns > 0; if (ns) { solids.instanceMatrix.needsUpdate = solids.instanceColor.needsUpdate = S.iS.needsUpdate = true; }
    },
    clear() { for (const p of parts) p.on = false; live = 0; },
    counts: () => [nq, nr, ns, live],
    // compile the programs before the first strike, so it never stutters
    warm(on) { for (const m of [quads, ribbons]) { m.visible = on; m.geometry.instanceCount = on ? 1 : 0; } solids.visible = on; solids.count = on ? 1 : 0; if (on) solids.setMatrixAt(0, M.makeScale(0, 0, 0)); },
  };
  return api;
}

function solidGeometry() {
  const pos = [], nor = [], col = [], part = [];
  const add = (g, color, kind, hinge = 0, radius = 0, lit = 0) => {
    const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position, n = q.attributes.normal, c = new THREE.Color(color);
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.r, c.g, c.b); part.push(kind, hinge, radius, lit); }
  };
  const cyl = (r0, r1, z0, z1, sides = 10) => new THREE.CylinderGeometry(r0, r1, z1 - z0, sides).rotateX(Math.PI / 2).translate(0, 0, (z0 + z1) / 2); // r0 = radius at z1
  // missile, unit length, nose at -Z
  add(cyl(0.085, 0.085, -0.28, 0.38), 0xe9ebee, 0); add(cyl(0.085, 0.004, -0.52, -0.28), 0xd01820, 0); add(cyl(0.088, 0.088, 0.10, 0.17), 0x202327, 0); add(cyl(0.07, 0.05, 0.38, 0.48), 0x2a2d31, 0); add(cyl(0.06, 0.06, 0.475, 0.485), 0xff9a40, 0, 0, 0, 1);
  for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.20, 0.012, 0.16).translate(0.13, 0, 0.30).rotateZ(i * Math.PI / 2 + Math.PI / 4), 0x5c636b, 0);
  // claw: hub with coil, three jointed fingers opening towards -Z
  add(cyl(0.20, 0.26, -0.10, 0.24, 12), 0x9aa2ac, 1); add(cyl(0.275, 0.275, -0.02, 0.05, 14), 0xffffff, 1, 0, 0, 1); add(cyl(0.09, 0.15, 0.24, 0.42, 8), 0x23272c, 1);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3 + Math.PI / 2, seg = (x0, z0, x1, z1, r0, r1, c, lit = 0) => { const L = Math.hypot(x1 - x0, z1 - z0), g = new THREE.CylinderGeometry(r1, r0, L, 6); g.rotateX(-Math.PI / 2); g.rotateY(Math.atan2(-(x1 - x0), -(z1 - z0))); g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2); g.rotateZ(a); add(g, c, 1, a, 0.2, lit); };
    seg(0.20, -0.05, 0.36, -0.42, 0.07, 0.06, 0xb9c0c8); seg(0.36, -0.42, 0.24, -0.82, 0.06, 0.045, 0x9aa2ac); seg(0.24, -0.82, 0.04, -1.0, 0.045, 0.004, 0x23272c); seg(0.41, -0.30, 0.41, -0.52, 0.022, 0.022, 0xffffff, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 4));
  return g;
}
