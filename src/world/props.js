// Geometry of everything that is instanced along the road.
import * as THREE from 'three';
import { Geo, rng, TAU, rgb, noise } from './util.js';
import { LEAF, leafUV, SIGN } from './textures.js';
import { SPANS } from './spans.js';
import { STREET } from './street.js';
import { house as home } from './houses.js';
import { impostor, broadleaf, conifer, palm, araucaria, patch, bush, creeper } from './flora.js';


// angular boulder: a sphere cut by random planes, then weathered
function rock(seed, det, cuts = 11) {
  const g = new THREE.IcosahedronGeometry(1, det), p = g.attributes.position, r = rng(seed), k = [r() * 9, r() * 9], sx = 0.95 + r() * 0.5, sy = 0.62 + r() * 0.3, pl = [];
  for (let i = 0; i < cuts; i++) { const v = 1 - 2 * r(), a = r() * TAU, q = Math.sqrt(1 - v * v); pl.push([Math.cos(a) * q, v, Math.sin(a) * q, 0.52 + r() * 0.34]); }
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i), m = 1; for (const [a, b, c, d] of pl) { const t = x * a + y * b + z * c; if (t > d) m = Math.min(m, d / t); }
    m *= 1 + 0.13 * (noise(x * 3.1 + k[0], (y + z * 0.7) * 3.1 + k[1]) - 0.5) + 0.05 * (noise(x * 8 + z * 5, y * 8 + k[0]) - 0.5); p.setXYZ(i, x * m * sx, y * m * sy + 0.12, z * m);
  }
  // normals: smooth inside a facet, creased between facets
  g.deleteAttribute('normal'); g.computeVertexNormals(); const N = g.attributes.normal, map = new Map(), key = (i) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
  for (let i = 0; i < p.count; i++) { const q = key(i); if (!map.has(q)) map.set(q, []); map.get(q).push([N.getX(i), N.getY(i), N.getZ(i)]); }
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const a = [N.getX(i), N.getY(i), N.getZ(i)]; let x = 0, y = 0, z = 0; for (const b of map.get(key(i))) if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > 0.80) { x += b[0]; y += b[1]; z += b[2]; } const l = Math.hypot(x, y, z) || 1; out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l; }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3)); return new Geo().col([1, 1, 1], -0.004).geom(g).build();
}

function mudhouse() {
  const g = new Geo();
  { // mud-brick house: ground floor, roof terrace with a room, stairs, awning, roof clutter
    const mud = ['#b98f5c', '#a67d4e', '#c9a677'], wall = (w, h, d, c) => g.col(c).box(w, h, d);
    g.at(0, -2.5, 0); wall(9, 5.7, 7.5, mud[0]); g.at(2.3, 3.2, -1); wall(4.2, 2.7, 5.2, mud[2]); g.at(-6.4, -2.5, -0.8); wall(4, 4.9, 5.6, mud[1]);
    const rim = (x, y, z, w, d, h, c) => { g.col(c); for (const s of [-1, 1]) { g.at(x, y, z + s * (d / 2 - 0.12)).box(w, h, 0.24); g.at(x + s * (w / 2 - 0.12), y, z).box(0.24, h, d - 0.48); } };
    rim(0, 3.2, 0, 9, 7.5, 0.75, mud[0]); rim(2.3, 5.9, -1, 4.2, 5.2, 0.45, mud[2]); rim(-6.4, 2.4, -0.8, 4, 5.6, 0.6, mud[1]);
    g.col('#6f5233'); for (let i = 0; i < 8; i++) for (const s of [-1, 1]) g.at(-3.9 + i * 1.1, 2.75, s * 3.85).box(0.13, 0.13, 0.5); // roof beams
    const hole = (x, y, z, w, h, side, glow) => { const d = 0.1; const B = (c, gl, W, H, D, dy = 0, dz = 0) => { g.col(c, gl); side ? g.at(x + dz * Math.sign(x), y + dy, z).box(D, H, W) : g.at(x, y + dy, z + dz * Math.sign(z)).box(W, H, D); }; B('#7d5c39', 0, w + 0.3, h + 0.3, d, -0.15); B(glow ? '#ffb868' : '#1c140d', glow, w, h, d, 0, 0.02); if (h < 1.8) { B('#4e6f74', 0, 0.06, h, d, 0, 0.05); B('#4e6f74', 0, w, 0.06, d, h / 2, 0.05); } };
    hole(-1.6, 0, 3.75, 1.25, 2.2, 0, 0); hole(1.5, 1.2, 3.75, 0.9, 1.1, 0, 0.9); hole(3.4, 1.2, 3.75, 0.9, 1.1, 0, 0); hole(-3.4, 1.3, 3.75, 0.7, 0.9, 0, 0); hole(1.4, 4.2, 1.6, 0.8, 1, 0, 0.7); hole(3.2, 4.2, 1.6, 0.8, 1, 0, 0); hole(4.5, 1.2, 1.4, 0.9, 1.1, 1, 0.8); hole(4.5, 1.2, -1.6, 0.9, 1.1, 1, 0); hole(-8.4, 0.9, -0.8, 0.9, 1, 1, 0); hole(0.5, 1.2, -3.75, 0.9, 1.1, 0, 0.7); hole(-2.4, 1.2, -3.75, 0.9, 1.1, 0, 0);
    g.col(mud[1]); for (let i = 0; i < 9; i++) g.at(-4.9 + i * 0.02, -0.4 + i * 0.4, 3.2 - i * 0.62).box(0.9, 0.42, 0.66); // outside stair
    g.col('#9b4a34'); g.at(-1.6, 2.45, 4.75, 0, 0.22).box(3, 0.05, 2); g.col('#5b442c'); for (const x of [-3, -0.2]) g.at(x, -0.3, 5.65).cyl(0.05, 0.05, 2.6, 5);
    g.col('#8a4a2c'); for (const [x, z] of [[-2.2, -2.4], [-1.5, -2.6], [-2, -1.6]]) g.at(x, 3.2, z).lathe([[0.01, 0], [0.22, 0.06], [0.3, 0.32], [0.16, 0.58], [0.2, 0.68]], 8); g.col('#cfc8ba').at(-3.2, 3.2, 2.2).cyl(0.5, 0.5, 1, 10);
    g.col('#d8d2c4').at(3.6, 6.35, -2.8, 0.6, -0.7).lathe([[0.02, 0], [0.35, 0.08], [0.55, 0.24]], 12);
    for (const [x, c] of [[-2.9, '#e4dccb'], [-1.9, '#3f6f8a'], [-0.8, '#b24a38']]) { g.col(c).at(x, 3.75, 0.3); g.quad([-0.42, -0.35, 0], [0.42, -0.35, 0], [0.42, 0.6, 0], [-0.42, 0.6, 0]); g.quad([0.42, -0.35, 0], [-0.42, -0.35, 0], [-0.42, 0.6, 0], [0.42, 0.6, 0]); }
  }
  return g.free().build();
}

// ---- sign geometries: aGlow = 1 marks panels that use the per-instance atlas rectangle ----
const uvCell = (n) => { const [u, v, w, h] = SIGN[n], a = u + w * 0.3, b = v + h * 0.3; return [a, b, a + w * 0.4, b, a + w * 0.4, b + h * 0.4, a, b + h * 0.4]; };
function signGeo(fn) {
  const g = new Geo(); g.col([1, 1, 1]);
  const bar = (x, y, z, w, h, d, cell = 'grey') => { const o = g.u.length; g.G = 0; g.at(x, y, z).box(w, h, d); const c = uvCell(cell); for (let i = o; i < g.u.length; i += 2) { g.u[i] = c[0]; g.u[i + 1] = c[1]; } };
  const panel = (x, y, z, w, h) => { g.G = 1; g.at(x, y, z).quad([-w / 2, 0, 0], [w / 2, 0, 0], [w / 2, h, 0], [-w / 2, h, 0]); g.G = 0; };
  fn(bar, panel, g); const b = g.build(); b.deleteAttribute('color'); return b;
}

export function createProps(M, T, renderer) {
  const dt = T.detail, R = T.reach, NR = T.near;
  const solid = (fn) => { const g = new Geo(); fn(g); return g.free().build(); };
  // far: true asks for a baked impostor
  const L = (near, far, o = {}) => ({ near, far, mat: M.leaf, farMat: M.tree, nearDist: 210, maxDist: 2200, shadow: true, ...o });
  const S = (near, o = {}) => ({ near, far: null, mat: M.solid, nearDist: 0, maxDist: 900, shadow: true, ...o });
  const lampPost = (g, H, arm, both) => {
    g.col('#3c4145', -0.6).at(0, -0.3, 0).cyl(0.13, 0.07, H + 0.3, 7); g.at(0, 0, 0).cyl(0.22, 0.18, 0.9, 7);
    for (const s of both ? [-1, 1] : [-1]) { g.col('#3c4145', -0.6).at().beam(0, H - 0.2, 0, s * arm, H + 0.5, 0, 0.09); g.at(s * arm, H + 0.42, 0).box(0.75, 0.13, 0.32); g.col('#ffd9a0', 9).at(s * arm, H + 0.37, 0).box(0.62, 0.06, 0.24); }
  };
  const out = {
    jungle: L(broadleaf({ seed: 3, H: 11, R: 4.3, y0: 0.34, lobes: 7, trunk: 0.32, n: 27 }, dt), true),
    jungle2: L(broadleaf({ seed: 17, H: 15, R: 4.8, y0: 0.52, lobes: 6, trunk: 0.42, n: 26, bark: '#a59a8a', cells: [LEAF.dense, LEAF.broad] }, dt), true),
    shrub: L(broadleaf({ seed: 27, H: 4.6, R: 2.7, y0: 0.14, lobes: 6, trunk: 0.13, n: 18, size: 1.1, cells: [LEAF.sprig, LEAF.broad] }, dt), true, { nearDist: 150, maxDist: 1100 }),
    tree: L(broadleaf({ seed: 9, H: 7.8, R: 3.3, y0: 0.28, lobes: 6, trunk: 0.2, n: 22 }, dt), true),
    plane: L(broadleaf({ seed: 14, H: 11.5, R: 3.6, y0: 0.3, lobes: 8, trunk: 0.25, n: 27, bark: '#b0a48e', lean: 0.2 }, dt), true),
    birch: L(broadleaf({ seed: 23, H: 8.5, R: 2.2, y0: 0.25, lobes: 8, trunk: 0.12, n: 22, size: 1.05, cells: [LEAF.sprig], bark: '#e4e0d6', weep: 0.5 }, dt), true),
    cypress: L(broadleaf({ seed: 31, H: 8.4, R: 4.8, y0: 0.5, lobes: 8, trunk: 0.34, n: 28, cells: [LEAF.dense, LEAF.needle], flat: 1, lean: 1.6 }, dt), true),
    cherry: L(broadleaf({ seed: 41, H: 6.8, R: 4.0, y0: 0.24, lobes: 8, trunk: 0.26, n: 30, cells: [LEAF.blossom], bark: '#4b3d38', weep: 0.6 }, dt), true),
    araucaria: L(araucaria(5, 14), true, { nearDist: 420, maxDist: 1500 }),
    conifer: L(conifer(6, 12, 2.7, LEAF.conifer, dt), true),
    snowfir: L(conifer(8, 12, 2.8, LEAF.snow, dt), true),
    palm: L(palm(4, 9, [14, 20, 27][dt]), true, { nearDist: 260 }),
    bush: L(bush(2, [LEAF.dense, LEAF.sprig, LEAF.broad], [4, 6, 9][dt], 1.4, 1.35), true, { nearDist: 110, maxDist: 620, shadow: false }),
    creeper: L(creeper(7, [4, 6, 9][dt]), null, { nearDist: 420, maxDist: 420, shadow: false }),
    reed: L(patch(LEAF.reed, 0.9, 2.0, [3, 4, 6][dt], 0.9, 4, 0.2), null, { nearDist: 230, maxDist: 230, shadow: false }),
    fern: L(patch(LEAF.fern, 0.6, 1.0, [3, 4, 6][dt], 1.2, 5, 0.6), null, { nearDist: 260, maxDist: 260, shadow: false }),
    grass: L(patch(LEAF.grass, 0.85, 0.72, [3, 4, 6][dt], 0.95, 6), null, { nearDist: 185, maxDist: 185, shadow: false }),
    dry: L(patch(LEAF.dry, 0.8, 0.7, [3, 4, 6][dt], 0.95, 7, 0.4), null, { nearDist: 200, maxDist: 200, shadow: false }),
    flower: L(patch(LEAF.flower, 0.7, 0.55, [3, 4, 5][dt], 0.6, 8), null, { nearDist: 170, maxDist: 170, shadow: false }),
    petals: L((() => { const g = new Geo(); g.col([1, 1, 1]); const q = [leafUV(LEAF.petals, 0, 0), leafUV(LEAF.petals, 1, 0), leafUV(LEAF.petals, 1, 1), leafUV(LEAF.petals, 0, 1)].flat(); g.at().quad([-1.3, 0.07, 1.3], [1.3, 0.07, 1.3], [1.3, 0.07, -1.3], [-1.3, 0.07, -1.3], q); return g.build(); })(), null, { nearDist: 150, maxDist: 150, shadow: false }),
    rock: S(rock(3, [1, 2, 2][dt]), { far: rock(3, 0, 5), nearDist: 90, maxDist: 520 }), rock2: S(rock(8, [1, 2, 2][dt], 7), { far: rock(8, 0, 5), nearDist: 90, maxDist: 520 }), boulder: S(rock(12, [1, 2, 3][dt], 14), { far: rock(12, 1), nearDist: 220, maxDist: 1500 }),
    cactus: S(solid((g) => { g.col('#5f7443').at(0, -0.3, 0).cyl(0.26, 0.22, 5, 9); g.at(0, 4.7, 0).ball(0.22, 8, 5); for (const [s, y, h] of [[1, 1.8, 2.1], [-1, 2.5, 1.7]]) { g.at().beam(0, y, 0, s * 0.95, y + 0.25, 0, 0.3); g.at(s * 0.95, y + 0.1, 0).cyl(0.17, 0.15, h, 8); g.at(s * 0.95, y + h + 0.1, 0).ball(0.15, 7, 4); } })),
    parasol: S(solid((g) => { g.col('#eeeeee').at(0, 0, 0).cyl(0.03, 0.03, 2.3, 5); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, b = (i + 1) / 10 * TAU; g.col(i % 2 ? '#f6f3ea' : [0.75, 0.75, 0.75]); g.quad([0, 2.55, 0], [Math.sin(a) * 1.35, 2.05, Math.cos(a) * 1.35], [Math.sin(b) * 1.35, 2.05, Math.cos(b) * 1.35], [0, 2.55, 0]); } }), { maxDist: 520 }),
    hydrant: S(solid((g) => { g.col('#b02a20').at().cyl(0.15, 0.13, 0.7, 8); g.at(0, 0.7, 0).ball(0.15, 8, 5); g.at(0, 0.45, 0, 0, 0, Math.PI / 2).cyl(0.07, 0.07, 0.24, 6); }), { maxDist: 120, shadow: false }),
    bench: S(solid((g) => { g.col('#2f4a35'); for (let i = 0; i < 3; i++) { g.at(-0.2 + i * 0.18, 0.45, 0).box(0.13, 0.05, 1.8); g.at(0.28 + i * 0.03, 0.62 + i * 0.17, 0).box(0.05, 0.12, 1.8); } g.col('#26292b', -0.5); for (const z of [-0.8, 0.8]) g.at(0, 0, z).box(0.5, 0.45, 0.07); }), { maxDist: 150, shadow: false }),
    ...Object.fromEntries(Object.entries({ cabin: 1200, naust: 1200, chalet: 1300, minka: 1200, casa: 1100, casa2: 1100, morro: 1500, beach: 1400, lodge: 1200, posto: 900, adobe: 1100 }).map(([k, d]) => [k, S(home(k), { maxDist: d })])),
    mudhouse: S(mudhouse(), { maxDist: 1400 }),
    ...Object.fromEntries(Object.entries({ escape: 260, awning: 300, acs: 240, shelter: 380, bin: 130, kiosk: 380, cafe: 200, vending: 260, hut: 500, sailboat: 1600, turbine: 2400, snowbank: 300 }).map(([k, d]) => [k, S(STREET[k](), { maxDist: d, shadow: !['snowbank', 'bin', 'turbine'].includes(k) })])),
    stupa: S(solid((g) => { g.col('#e9e6dd').at(0, -1.5, 0).box(5, 2.6, 5); g.at(0, 1.1, 0).box(4, 0.7, 4); g.at(0, 2.7, 0).ball(1.75, 14, 9); g.col('#c99a34').at(0, 4.2, 0).box(1.1, 0.9, 1.1); g.col('#2a3f7c'); for (const s of [1, -1]) for (const x of [-0.24, 0.24]) g.at(x, 4.6, s * 0.56).box(0.2, 0.1, 0.03); g.col('#d6a83e').at(0, 5.1, 0).cyl(0.5, 0.06, 2.4, 9); g.at(0, 7.4, 0).cyl(0.45, 0.45, 0.1, 10);
      const f = ['#2b57a8', '#f1efe8', '#b3261e', '#2c7a3f', '#e0b32c']; for (const [ex, ez] of [[7, 5], [-7, 5], [6, -7], [-6, -7]]) for (let i = 1; i < 12; i++) { const t = i / 12, y = 7.3 - 6.8 * t - Math.sin(t * Math.PI) * 0.9; g.col(f[i % 5]).at(ex * t, y, ez * t, Math.atan2(ex, ez) + Math.PI / 2); g.quad([-0.25, -0.4, 0], [0.25, -0.4, 0], [0.25, 0, 0], [-0.25, 0, 0]); g.quad([0.25, -0.4, 0], [-0.25, -0.4, 0], [-0.25, 0, 0], [0.25, 0, 0]); } })),
    // prayer flags over the road; x is scaled to the road width by the scatterer
    flags: S(solid((g) => { const f = ['#2b57a8', '#f1efe8', '#b3261e', '#2c7a3f', '#e0b32c']; g.col('#6b5540'); for (const s of [-1, 1]) g.at(s * 9, -1.5, 0).cyl(0.13, 0.09, 10.6, 6);
      for (let k = 0; k < 3; k++) { let px = -9, py = 9 - k * 0.25; const N = 30; for (let i = 1; i <= N; i++) { const t = i / N, x = -9 + 18 * t, y = 9 - k * 0.25 - Math.sin(t * Math.PI) * (1.3 + k * 0.45), z = (k - 1) * 1.4 * Math.sin(t * Math.PI); g.col('#d8d3c6').at().beam(px, py, z, x, y, z, 0.02); if (i < N) { g.col(f[(i + k) % 5]).at(x, y, z, 0, 0.25 * Math.sin(i + k)); g.quad([-0.23, -0.46, 0], [0.23, -0.46, 0], [0.23, 0, 0], [-0.23, 0, 0]); g.quad([0.23, -0.46, 0], [-0.23, -0.46, 0], [-0.23, 0, 0], [0.23, 0, 0]); } px = x; py = y; } } })),
    post: S(solid((g) => { g.col('#e9e9e4').at(0, -0.2, 0).box(0.12, 1.15, 0.12); g.col('#17181a').at(0, 0.68, 0).box(0.13, 0.17, 0.13); g.col('#ff9a3d', 3.5).at(0, 0.71, 0.062).box(0.07, 0.11, 0.02); g.at(0, 0.71, -0.062).box(0.07, 0.11, 0.02); }), { maxDist: 420, shadow: false }),
    flex: S(solid((g) => { g.col('#d9562a').at(0, -0.1, 0).box(0.15, 1.25, 0.06); g.col('#f4f2ea', 1.2).at(0, 0.62, 0).box(0.156, 0.18, 0.066); g.col('#ffcf7a', 4).at(0, 0.92, 0).box(0.156, 0.16, 0.066); }), { maxDist: 420, shadow: false }),
    bollard: S(solid((g) => { g.col('#2b3134', -0.5).at(0, -0.05, 0).box(0.17, 1.05, 0.17); g.col('#f4efe2', 1.2).at(0, 0.55, 0).box(0.176, 0.12, 0.176); g.col('#ffe0a0', 3).at(0, 0.78, 0).box(0.176, 0.12, 0.176); }), { maxDist: 300, shadow: false }),
    stake: S(solid((g) => { g.col('#c8341c').at(0, -0.2, 0).cyl(0.03, 0.03, 2.4, 5); g.col('#f2efe6').at(0, 1.5, 0).cyl(0.034, 0.034, 0.4, 5); g.col('#ffb35a', 3).at(0, 2.05, 0).cyl(0.036, 0.036, 0.14, 5); }), { maxDist: 420, shadow: false }),
    lamp: S(solid((g) => lampPost(g, 8.6, 2.4, false)), { maxDist: 1100 }),
    lantern: S(solid((g) => { g.col('#24302b', -0.4).at(0, -0.2, 0).cyl(0.2, 0.09, 1.2, 8); g.at(0, 0.9, 0).cyl(0.08, 0.06, 3.4, 7); g.at(0, 4.25, 0).box(0.8, 0.07, 0.07); for (const x of [-0.36, 0, 0.36]) { g.col('#ffdcae', 8).at(x, x ? 4.32 : 4.6, 0).cyl(0.12, 0.17, 0.42, 6); g.col('#24302b', -0.4).at(x, x ? 4.74 : 5.02, 0).cyl(0.2, 0.02, 0.2, 6); } }), { maxDist: 700 }),
    pole: S(solid((g) => { g.col('#75604a').at(0, -1, 0).cyl(0.17, 0.11, 9.6, 7); g.at(0, 7.7, 0).box(2.1, 0.13, 0.13); g.at(0, 6.9, 0).box(1.5, 0.12, 0.12); g.col('#a9b0b0'); for (const x of [-0.95, -0.45, 0.45, 0.95]) g.at(x, 7.83, 0).cyl(0.05, 0.04, 0.2, 5); g.col('#7e8587', -0.4).at(0.26, 5.6, 0).cyl(0.22, 0.22, 0.8, 8); }), { maxDist: 800 }),
    spire: S(solid((g) => { g.col('#a8a69e'); g.at(0, 0, 0).box(1, 0.5, 1); g.at(0, 0.5, 0).box(0.72, 0.45, 0.72); g.at(0, 0.95, 0).box(0.46, 0.4, 0.46); g.col('#cfd6da', -0.7).at(0, 1.35, 0).cyl(0.2, 0.03, 1.1, 8); g.col('#ffe2b0', 2.2); for (const [y, w] of [[0.44, 0.76], [0.9, 0.5], [1.3, 0.3]]) g.at(0, y, 0).box(w, 0.05, w); }), { maxDist: 3000, shadow: false }),
    tank: S(solid((g) => { g.col('#5d4634').at(0, 2, 0).cyl(1.6, 1.5, 3, 10); g.col('#3f3128').at(0, 5, 0).cyl(1.75, 0.05, 1.2, 10); g.col('#33373a'); for (const x of [-1, 1]) for (const z of [-1, 1]) g.at(x, 0, z).box(0.14, 2, 0.14); }), { maxDist: 700, shadow: false }),
    building: { near: new Geo().col([1, 1, 1]).box(1, 1, 1).build(), far: null, mat: M.building, nearDist: 0, maxDist: 3000, shadow: true, extra: true },
    mansard: S(solid((g) => { // unit zinc roof with dormers, scaled per block
      const a = 0.5, b = 0.36; g.col('#59636c', 0); const P = (s, y) => [[-s, y, s], [s, y, s], [s, y, -s], [-s, y, -s]], lo = P(a, 0), hi = P(b, 1); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; g.quad(lo[i], lo[j], hi[j], hi[i]); } g.quad(...hi);
      for (let i = 0; i < 6; i++) { const t = (i + 0.5) / 6 - 0.5; for (const s of [1, -1]) { g.col('#cfc6b0').at(t * 0.92, 0.12, s * 0.455).box(0.07, 0.5, 0.05); g.at(s * 0.455, 0.12, t * 0.92).box(0.05, 0.5, 0.07); g.col('#ffce8a', 0.9).at(t * 0.92, 0.2, s * 0.482).box(0.045, 0.32, 0.004); g.at(s * 0.482, 0.2, t * 0.92).box(0.004, 0.32, 0.045); } }
      g.col('#a5532f'); for (const x of [-0.3, 0.05, 0.31]) g.at(x, 0.95, 0.1).box(0.05, 0.42, 0.12); }), { maxDist: 1500 }),
    board: { near: signGeo((bar, panel) => { bar(-3.6, -11, -0.35, 0.42, 17.6, 0.42); bar(3.6, -11, -0.35, 0.42, 17.6, 0.42); bar(0, 5.5, -0.16, 12.5, 6.3, 0.2, 'dark'); bar(0, 5.1, 0.3, 12.6, 0.1, 0.9); for (const x of [-4, 0, 4]) bar(x, 5.15, 0.75, 0.5, 0.16, 0.2, 'white'); panel(0, 5.65, 0, 12, 6); }), far: null, mat: M.sign, nearDist: 0, maxDist: 1300, shadow: true, extra: true },
    screen: { near: signGeo((bar, panel) => { bar(0, -0.25, -0.22, 12.5, 6.5, 0.4, 'dark'); panel(0, 0, 0, 12, 6); }), far: null, mat: M.sign, nearDist: 0, maxDist: 1200, shadow: false, extra: true },
    dirsign: { near: signGeo((bar, panel) => { bar(-1.7, -1, -0.08, 0.13, 5.2, 0.13); bar(1.7, -1, -0.08, 0.13, 5.2, 0.13); bar(0, 2.5, -0.03, 5.1, 1.62, 0.04); panel(0, 2.51, 0.01, 5.1, 1.6); }), far: null, mat: M.sign, nearDist: 0, maxDist: 700, shadow: false, extra: true },
    gantry: { near: signGeo((bar, panel) => { for (const s of [-1, 1]) bar(s * 8.6, -1, 0, 0.36, 9.2, 0.36); bar(0, 7.9, 0, 17.4, 0.25, 0.3); bar(0, 6.7, 0, 17.4, 0.25, 0.3); for (let i = -8; i <= 8; i++) bar(i, 6.8, 0, 0.1, 1.2, 0.1); panel(3.6, 6.3, 0.25, 7.4, 2.31); }), far: null, mat: M.sign, nearDist: 0, maxDist: 1100, shadow: true, extra: true },
    warn: { near: signGeo((bar, panel) => { bar(0, -0.6, -0.05, 0.08, 3.0, 0.08); panel(0, 1.75, 0, 1.0, 1.0); }), far: null, mat: M.sign, nearDist: 0, maxDist: 420, shadow: false, extra: true },
    neon: { near: signGeo((bar, panel) => { bar(0, 4.6, -0.16, 1.55, 6.3, 0.24, 'dark'); panel(0, 4.75, 0, 1.5, 6); for (const x of [-0.95, 0.95]) { bar(x, 6, -0.1, 0.5, 0.1, 0.1); bar(x, 9.4, -0.1, 0.5, 0.1, 0.1); } }), far: null, mat: M.sign, nearDist: 0, maxDist: 900, shadow: false, extra: true },
  };
  for (const k in SPANS) out[k] = S(SPANS[k](), { maxDist: 1500 });
  // season behaviour of every plant, see the leaf shader
  const KIND = { jungle: 1, jungle2: 1, shrub: 1, tree: 1, plane: 1, birch: 1, cherry: 2, cypress: 3, araucaria: 3, conifer: 3, snowfir: 5, bush: 1, creeper: 1, fern: 4, grass: 4, dry: 4, reed: 4, flower: 4, petals: 2 };
  const mark = (g, k) => { const a = g.attributes.aGlow, u = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setX(i, Math.floor(u.getX(i) * 4) + 4 * Math.floor((1 - u.getY(i)) * 4) === LEAF.bark ? 0 : k); };
  for (const k in KIND) mark(out[k].near, KIND[k]);
  const seen = ['jungle', 'jungle2', 'shrub', 'tree', 'plane', 'birch', 'cypress', 'cherry', 'araucaria', 'conifer', 'snowfir', 'palm', 'bush'];
  bake(renderer, M, out, seen, KIND);
  for (const k in out) { const p = out[k]; if (p.far) { p.nearDist *= NR; p.maxDist *= R; } else { if (p.nearDist && p.nearDist === p.maxDist) p.nearDist = p.maxDist = p.maxDist * (0.4 + 0.6 * NR); else p.maxDist *= R; } }
  return out;
}

// photograph every tree from the side into one atlas; crossed cards with these pictures replace them far away
let target = null;
function bake(renderer, M, out, names, kind) {
  const S = 256; target ||= new THREE.WebGLRenderTarget(S * 4, S * 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 2 });
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, vertexColors: true, uniforms: { map: { value: M.leafTex }, solid: { value: null } },
    vertexShader: 'varying vec2 vU; varying vec3 vC; void main(){ vU = uv; vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D map; varying vec2 vU; varying vec3 vC; void main(){ vec4 t = texture2D(map, vU, -0.5); if (t.a < 0.4) discard; gl_FragColor = vec4(t.rgb * vC, 1.0); }',
  });
  const cam = new THREE.OrthographicCamera(), sc = new THREE.Scene(), cc = new THREE.Color(), oldC = renderer.getClearColor(new THREE.Color()), oldA = renderer.getClearAlpha(), oldT = renderer.getRenderTarget(), ac = renderer.autoClear, sh = renderer.shadowMap.autoUpdate, need = renderer.shadowMap.needsUpdate;
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false; renderer.autoClear = false;
  names.forEach((k, i) => {
    const g = out[k].near; g.computeBoundingBox(); const b = g.boundingBox, w = 2 * Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z) * 1.02, y0 = -0.35, h = b.max.y * 1.02 - y0;
    cam.left = -w / 2; cam.right = w / 2; cam.top = h + y0; cam.bottom = y0; cam.near = 0.1; cam.far = 80; cam.position.set(0, 0, 40); cam.updateProjectionMatrix();
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.rotation.y = 0.4; sc.clear(); sc.add(m);
    const x = i % 4, y = Math.floor(i / 4); target.viewport.set(x * S + 1, y * S + 1, S - 2, S - 2); target.scissor.set(x * S, y * S, S, S); target.scissorTest = true;
    // transparent texels keep the crown's colour, so mips have no dark rim
    const base = { cherry: [0.42, 0.24, 0.27], snowfir: [0.10, 0.12, 0.13], conifer: [0.018, 0.028, 0.018] }[k] || [0.030, 0.038, 0.013]; cc.setRGB(...base, THREE.LinearSRGBColorSpace);
    renderer.setRenderTarget(target); renderer.setClearColor(cc, 0); renderer.clear(); renderer.render(sc, cam);
    out[k].far = impostor(i, w, h, y0); out[k].far.attributes.aGlow.array.fill(kind[k] || 0);
  });
  renderer.setRenderTarget(oldT); renderer.setClearColor(oldC, oldA); renderer.autoClear = ac; renderer.shadowMap.autoUpdate = sh; renderer.shadowMap.needsUpdate = need; mat.dispose();
  M.tree.map = target.texture;
}
export { rgb };
