// Flying fragments, sparks and dust. Everything lives in road space (s, lat, h) so it stays on the road while the rider moves on.
// The thousands of small hot things (sparks, molten drops, embers, glowing shards, water) are `embers`: born on the processor, flown by the graphics card.
import * as THREE from 'three';

const N = 150, S = 120, G = 9.8;
const rnd = (a, b) => a + Math.random() * (b - a);
// kinds: 0 panel shard, 1 glass, 2 red lamp, 3 clear lamp, 4 black plastic
const COL = [null, [0.62, 0.72, 0.74], [0.55, 0.02, 0.02], [0.85, 0.87, 0.88], [0.02, 0.02, 0.022]];

// spark: a white hot streak that bounces | drop: molten metal, heavy, it splashes and goes dark red | ember: floats and flickers | water | shard: a sliver, glowing at first | dust: matt grit
export const EMBER = { spark: 0, drop: 1, ember: 2, water: 3, shard: 4, dust: 5 };

function createEmbers(scene, ctx) {
  const { road, state } = ctx, mobile = !!ctx.quality?.mobile, CAP = mobile ? 1100 : 3000;
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const A = {}; for (const n of ['iP', 'iV', 'iC', 'iM']) { A[n] = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, A[n]); }
  g.instanceCount = CAP; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const u = { uT: { value: 0 }, uS: { value: 0 }, uV: { value: 0 }, uX: { value: new THREE.Vector3() }, uY: { value: new THREE.Vector3() }, uDay: { value: 1 }, uPx: { value: 0.0016 } };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true, uniforms: u,
    // iP: s, lat, h, birth | iV: vs, vl, vh, life | iC: colour, size | iM: kind, drag, seed, -
    vertexShader: `attribute vec4 iP, iV, iC, iM; uniform float uT, uS, uV, uPx; uniform vec3 uX, uY; varying vec2 vP; varying vec3 vC; varying vec4 vK;
      void main() {
        float t = uT - iP.w, life = iV.w; if (t < 0.0 || t >= life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        float k = iM.x, u = t / life, dr = max(iM.y, 0.01), ex = exp(-dr * t), run = (1.0 - ex) / dr;
        float g = k < 0.5 ? 11.0 : k < 1.5 ? 15.0 : k < 2.5 ? -0.7 : k < 3.5 ? 14.0 : k < 4.5 ? 12.0 : 5.0, e = k < 0.5 ? 0.42 : k < 1.5 ? 0.34 : k < 3.5 ? 0.12 : 0.45, h, vh = iV.z, lat = iP.y + iV.y * run;
        if (k > 1.5 && k < 2.5) { h = iP.z + vh * run + 0.35 * t * t + 0.12 * sin(t * 9.0 + iM.z * 50.0); lat += 0.16 * sin(t * 7.0 + iM.z * 90.0); vh *= ex; }
        else { // ballistic, then up to three bounces on the asphalt
          float v2 = sqrt(vh * vh + 2.0 * g * max(iP.z, 0.0)), t1 = (vh + v2) / g;
          if (t < t1) { h = iP.z + vh * t - 0.5 * g * t * t; vh -= g * t; }
          else { float r = t - t1, v = v2 * e; h = 0.0; vh = 0.0; for (int i = 0; i < 3; i++) { float T = 2.0 * v / g; if (r < T) { h = v * r - 0.5 * g * r * r; vh = v - g * r; break; } r -= T; v *= e; } }
        }
        h = max(h, 0.0) + 0.03;
        float d = iP.x + iV.x * run - uS; // metres ahead of the rider; the road around him is a parabola
        vec3 p = vec3(uX.x + d * (uX.y + d * uX.z) + lat, uY.x + d * (uY.y + d * uY.z) + h, -d);
        vec3 vel = vec3(iV.y * ex, vh, uV - iV.x * ex); // as the rider sees it
        vec4 mv = viewMatrix * vec4(p, 1.0); float dist = length(mv.xyz); if (mv.z > -0.4) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vec3 tv = mat3(viewMatrix) * vel; float sz = iC.w * (k < 0.5 ? 1.0 - 0.5 * u : k < 1.5 ? 1.0 - 0.35 * u : 1.0), sh = k < 0.5 ? 0.026 : k < 1.5 ? 0.010 : k < 2.5 ? 0.007 : k < 3.5 ? 0.015 : 0.004; // exposure
        float w = max(min(sz, dist * 0.0065), dist * uPx), L = length(tv) * sh; vec3 back = -normalize(tv + 1e-4) * min(L, 0.9 + dist * 0.09), q = mv.xyz + back; if (q.z > -0.35) { q = mix(mv.xyz, q, clamp((mv.z + 0.35) / (mv.z - q.z), 0.0, 1.0)); }
        vec3 ax = q - mv.xyz, n; if (k > 3.5) { float a = iM.z * 60.0 + t * (6.0 + 16.0 * fract(iM.z * 7.3)); ax = vec3(cos(a), sin(a), 0.0) * sz * (0.6 + 0.9 * iM.z); n = normalize(vec3(-ax.y, ax.x, 0.0)) * abs(cos(a * 1.7)) ; w = sz * 0.55; mv.xyz -= ax * 0.5; q = mv.xyz + ax; }
        else { n = cross(ax, mv.xyz); float l = length(n); n = l > 1e-5 ? n / l : vec3(0.0, 1.0, 0.0); vec3 a1 = normalize(ax + 1e-5); mv.xyz -= a1 * w; q += a1 * w; }
        mv.xyz = mix(mv.xyz, q, position.x) + n * position.y * w; gl_Position = projectionMatrix * mv;
        float near = smoothstep(0.6, 3.0, dist), flick = k > 1.5 && k < 2.5 ? 0.55 + 0.45 * sin(t * 31.0 + iM.z * 77.0) : 1.0;
        vP = position.xy; vC = iC.rgb; vK = vec4(k, u, near * flick * min(1.0, 0.35 + sz / (dist * uPx)) * smoothstep(1.0, k < 0.5 ? 0.45 : 0.75, u), t);
      }`,
    fragmentShader: `varying vec2 vP; varying vec3 vC; varying vec4 vK; uniform float uDay;
      void main() {
        float k = vK.x, u = vK.y, y = abs(vP.y), a, o = 0.0; vec3 c = vC; float top = max(c.r, max(c.g, c.b)), warm = step(c.b, c.r);
        vec3 cool = mix(c, c * vec3(0.55, 0.22, 0.10), warm * smoothstep(0.25, 0.95, u)); // steel cools through orange to dull red
        if (k < 0.5) { a = (1.0 - y * y) * (1.0 - vP.x) * smoothstep(0.0, 0.10, vP.x); a *= a * 0.6 + 0.4; c = mix(mix(c, vec3(top) * vec3(1.1, 1.0, 0.8), 0.65), cool, smoothstep(0.02, 0.35, u) * 0.75 + 0.25 * y); }
        else if (k < 1.5) { float r = length(vec2(vP.x * 2.0 - 1.0, vP.y)), b = smoothstep(0.55, 0.25, r); a = b + 0.35 * max(0.0, 1.0 - r) * (1.0 - u); o = b * 0.9; c = mix(cool, vec3(top) * vec3(1.2, 1.0, 0.6), b * smoothstep(0.35, 0.0, u)); }
        else if (k < 2.5) { float r = length(vec2(vP.x * 2.0 - 1.0, vP.y)); a = smoothstep(1.0, 0.0, r); a *= a; c = cool; }
        else if (k < 3.5) { float r = length(vec2(vP.x * 2.0 - 1.0, vP.y)); a = smoothstep(1.0, 0.35, r) * 0.8; o = 0.55; c *= (0.35 + 0.65 * uDay) * (0.75 + 0.6 * smoothstep(0.2, -0.4, vP.y)); }
        else { float e = abs(vP.x * 2.0 - 1.0) + y * 0.8; a = step(e, 1.0); o = 1.0; if (k < 4.5) { float heat = exp(-vK.w * 2.4) * warm; c = mix(vec3(0.05, 0.05, 0.055) * uDay, c * uDay * (0.5 + 0.5 * step(vP.y, 0.0)), 1.0 - warm) + vC * heat * (0.25 + 0.75 * smoothstep(0.35, 1.0, e)); } else c *= uDay; }
        a *= vK.z; if (a < 0.004) discard;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * a, a * o); }` }));
  mesh.name = 'traffic-debris-embers'; mesh.frustumCulled = false; mesh.renderOrder = 23; scene.add(mesh);
  let base = 0, i = 0, from = -1, count = 0, until = 0, few = 1, wake = 3;
  const tier = () => { const q = state.quality; few = q === 'baixa' ? 0.38 : q === 'media' ? 0.62 : q === 'alta' ? 1 : mobile ? 0.5 : 1; }; tier(); ctx.events.on('quality', tier);
  const X = (f, v) => { const s = state.s, a = f.call(road, s), b = f.call(road, s + 25), c = f.call(road, s + 50), q = (c - 2 * b + a) / 1250; v.set(a, (b - a) / 25 - q * 25, q); };
  return {
    mesh, get few() { return few; },
    // how many to make of a wish of n: whole number, chance decides the rest
    some: (n) => Math.floor(n * few + Math.random()),
    emit(kind, s, lat, h, vs, vl, vh, life, size, r, g_, b, drag = 0.8) {
      if (from < 0) from = i; const T = u.uT.value;
      A.iP.setXYZW(i, s - base, lat, h, T); A.iV.setXYZW(i, vs, vl, vh, life); A.iC.setXYZW(i, r, g_, b, size); A.iM.setXYZW(i, kind, drag, Math.random(), 0);
      i = (i + 1) % CAP; count++; until = Math.max(until, T + life);
    },
    update(dt) {
      let T = u.uT.value + dt;
      if (T > until && !count) { // nothing alive: measure from here again, which keeps the numbers small and precise; the dead must not wake when the clock goes back
        base = state.s; if (T > 240) { this.clear(); T = 0; } u.uT.value = until = T; mesh.visible = wake > 0 && !!wake--; return;
      }
      u.uT.value = T; u.uS.value = state.s - base; u.uV.value = state.speed; u.uDay.value = 0.12 + 0.88 * (1 - (ctx.night || 0)); u.uPx.value = 1.1 * Math.tan(ctx.camera.fov * 0.00873) / (ctx.height || 800); X(road.x, u.uX.value); X(road.y, u.uY.value);
      if (count) { for (const k in A) { const a = A[k]; a.clearUpdateRanges(); if (count >= CAP || from + count > CAP) a.addUpdateRange(0, CAP * 4); else a.addUpdateRange(from * 4, count * 4); a.needsUpdate = true; } count = 0; from = -1; }
      mesh.visible = true;
    },
    clear() { A.iV.array.fill(0); for (const k in A) { A[k].clearUpdateRanges(); A[k].needsUpdate = true; } until = u.uT.value; count = 0; from = -1; },
  };
}

export function createDebris(scene, ctx, fx) {
  const { road, state } = ctx, embers = ctx.embers = createEmbers(scene, ctx), K = ctx.quality?.mobile ? 52 : 120, C = 24;
  // an irregular folded sliver, seen from both sides
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, -0.35, 0.35, 0.05, -0.5, 0.1, 0.16, 0.05, 0.5, 0, 0.3, -0.15, 0.02, 0.5, -0.45, 0.05, 0.15]), 3)); g.setIndex([0, 2, 1, 1, 2, 3, 3, 2, 4, 4, 2, 5, 5, 2, 0]); g.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.25, side: THREE.DoubleSide, flatShading: true }), N);
  mesh.name = 'traffic-debris'; mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.setColorAt(0, new THREE.Color(1, 1, 1)); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage); scene.add(mesh);
  const make = (n) => Array.from({ length: n }, () => ({ t: 0, life: 0, s: 0, lat: 0, h: 0, vs: 0, vl: 0, vh: 0, size: 0, kind: 0, r: 1, g: 1, b: 1, ax: new THREE.Vector3(), w: 0, a: 0 }));
  const P = make(N), Q = make(S), D = make(K), T = make(C); let ip = 0, iq = 0, id = 0, it = 0, live = 0;

  // velocities in m/s: base (vs along the road, vl across) plus a random burst
  function shards(s, lat, h, vs, vl, n, burst, paint, mix, size = 0.12, life = 4) {
    for (let i = 0; i < n; i++) {
      const p = P[ip = (ip + 1) % N], k = mix[(Math.random() * mix.length) | 0], c = COL[k] || paint;
      p.t = 0; p.life = life * rnd(0.7, 1.3); p.s = s + rnd(-0.25, 0.25); p.lat = lat + rnd(-0.5, 0.5); p.h = h + rnd(-0.3, 0.3);
      p.vs = vs + rnd(-1, 1) * burst; p.vl = vl + rnd(-1, 1) * burst * 0.6; p.vh = rnd(0.2, 1) * burst * 0.7; p.size = size * rnd(0.4, 1.5) * (k === 1 ? 0.5 : 1); p.kind = k; p.r = c[0]; p.g = c[1]; p.b = c[2];
      p.ax.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(); p.w = rnd(6, 22); p.a = rnd(0, 6);
    }
    live = Math.max(live, life * 1.4);
  }
  function sparks(s, lat, h, vs, vl, n, burst, life = 0.7) {
    for (let i = 0; i < n; i++) {
      const p = Q[iq = (iq + 1) % S]; p.t = 0; p.life = life * rnd(0.4, 1.4); p.s = s; p.lat = lat + rnd(-0.2, 0.2); p.h = h; p.vs = vs + rnd(-1, 1) * burst; p.vl = vl + rnd(-1, 1) * burst; p.vh = rnd(0.1, 1) * burst * 0.8; p.size = rnd(0.022, 0.055); p.r = rnd(0.75, 1.2);
    }
    live = Math.max(live, life * 1.5);
  }
  function smoke(s, lat, h, vs, vl, n, size, life, shade = 0.45, alpha = 0.4) {
    for (let i = 0; i < n; i++) { const p = D[id = (id + 1) % K]; p.t = 0; p.life = life * rnd(0.7, 1.3); p.s = s + rnd(-0.4, 0.4); p.lat = lat + rnd(-0.4, 0.4); p.h = h; p.vs = vs + rnd(-1.5, 1.5); p.vl = vl + rnd(-1, 1); p.vh = rnd(0.4, 1.3); p.size = size * rnd(0.7, 1.3); p.r = shade * rnd(0.85, 1.15); p.a = alpha; }
    live = Math.max(live, life * 1.4);
  }
  // burning pieces that arc away, each one drawing its own line of smoke and dropping fire as it bounces. hot: colour of the fire; smoky 0..1
  function comets(s, lat, h, vs, vl, n, burst, hot, smoky = 1, life = 1.3) {
    for (let i = 0; i < n; i++) { const p = T[it = (it + 1) % C], a = rnd(0.15, Math.PI - 0.15); p.t = 0; p.life = life * rnd(0.7, 1.2); p.s = s; p.lat = lat + rnd(-0.4, 0.4); p.h = h + rnd(-0.2, 0.4); p.vs = vs + rnd(-0.5, 1) * burst; p.vl = vl + Math.cos(a) * burst * rnd(0.5, 1); p.vh = Math.sin(a) * burst * rnd(0.45, 0.9); p.size = rnd(0.07, 0.15); p.r = hot[0]; p.g = hot[1]; p.b = hot[2]; p.a = smoky; p.w = 0; }
    live = Math.max(live, life * 1.3);
  }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  function draw(dt) {
    embers.update(dt);
    let n = 0; mesh.visible = false; if (live <= 0) return; live -= dt;
    for (const p of P) {
      if (p.t >= p.life) continue; p.t += dt;
      p.vh -= G * dt; p.s += p.vs * dt; p.lat += p.vl * dt; p.h += p.vh * dt; p.a += p.w * dt;
      if (p.h < 0.03) { p.h = 0.03; if (p.vh < -1) { p.vh *= -0.35; p.w *= 0.6; } else { p.vh = 0; p.w *= Math.exp(-8 * dt); } const f = Math.exp(-2.2 * dt); p.vs *= f; p.vl *= f; }
      const e = Math.max(0.03, Math.min(1, (p.life - p.t) * 3)) * p.size; _p.set(road.x(p.s) + p.lat, road.y(p.s) + p.h, -(p.s - state.s)); _q.setFromAxisAngle(p.ax, p.a); _s.set(e, e, e); _m.compose(_p, _q, _s); mesh.setMatrixAt(n, _m); mesh.setColorAt(n++, _c.setRGB(p.r, p.g, p.b));
    }
    for (const p of Q) {
      if (p.t >= p.life) continue; p.t += dt; p.vh -= G * dt; p.s += p.vs * dt; p.lat += p.vl * dt; p.h += p.vh * dt; if (p.h < 0.03) { p.h = 0.03; p.vh = Math.abs(p.vh) * 0.4; }
      const k = Math.max(0, 1 - p.t / p.life) ** 0.6, x = road.x(p.s) + p.lat, y = road.y(p.s) + p.h, z = -(p.s - state.s);
      for (let j = 0; j < 2; j++) { const u = j * 0.012; fx.glow(x - p.vl * u, y - p.vh * u, z + (p.vs - state.speed) * u, p.size * (1 + Math.abs(z) * 0.05) * (1 - j * 0.35), 7 * k * p.r, 3.4 * k * p.r, 0.9 * k); }
    }
    for (const p of T) {
      if (p.t >= p.life) continue; p.t += dt; const f = Math.exp(-0.5 * dt); p.vs *= f; p.vl *= f; p.vh -= 13 * dt; p.s += p.vs * dt; p.lat += p.vl * dt; p.h += p.vh * dt; const k = 1 - p.t / p.life;
      if (p.h < 0.06) { p.h = 0.06; if (p.vh < -1) { for (let i = embers.some(7); i > 0; i--) embers.emit(0, p.s, p.lat, 0.05, p.vs * rnd(0.8, 1.02), p.vl * 0.5 + rnd(-5, 5), rnd(1, 5), rnd(0.2, 0.5), 0.02, p.r, p.g, p.b, 1.2); } p.vh = Math.abs(p.vh) * 0.45; p.vs *= 0.94; }
      fx.glow(road.x(p.s) + p.lat, road.y(p.s) + p.h, -(p.s - state.s), p.size * 2.6, p.r * k, p.g * k, p.b * k);
      p.w += dt * 62; while (p.w > 1) { p.w -= 1; const u = Math.random() * dt; if (Math.random() < embers.few) embers.emit(Math.random() < 0.25 ? 2 : 0, p.s - p.vs * u, p.lat - p.vl * u, p.h, p.vs * rnd(0.90, 0.98), p.vl * 0.4 + rnd(-1.2, 1.2), rnd(-0.5, 1.5), rnd(0.25, 0.6), rnd(0.014, 0.03), p.r, p.g, p.b, 1.0); if (p.a > 0 && Math.random() < 0.36 * p.a * (0.4 + 0.6 * embers.few)) smoke(p.s, p.lat, p.h, p.vs * 0.9, p.vl * 0.3, 1, 0.24, 0.8, 0.13, 0.5 * k); }
    }
    for (const p of D) {
      if (p.t >= p.life) continue; p.t += dt; const f = Math.exp(-1.4 * dt); p.vs *= f; p.vl *= f; p.s += p.vs * dt; p.lat += p.vl * dt; p.h += p.vh * dt;
      const u = Math.min(1, p.t / p.life); fx.puff(road.x(p.s) + p.lat, road.y(p.s) + p.h, -(p.s - state.s), p.size * (0.5 + 2.2 * Math.sqrt(u)), p.r, p.r, p.r * 1.02, p.a * Math.min(1, p.t * 9) * (1 - u) ** 1.4);
    }
    mesh.count = n; mesh.visible = n > 0; if (n) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; }
  }
  return { shards, sparks, smoke, comets, embers, draw, mesh, clear() { live = 0; mesh.visible = false; embers.clear(); for (const L of [P, Q, D, T]) for (const p of L) p.t = p.life = 0; } };
}
