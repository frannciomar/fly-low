// Every vehicle, each buildable at three levels of detail; the paint list must be read after building.
import { car, SEDAN, HATCH, SUV, PICKUP, COUPE, ESTATE, taxi, police, van, paints } from './cars.js';
import { tractor, trailer, container, tanker, boxtruck, bus } from './heavy.js';
import * as THREE from 'three';
import { moto, policeMoto, fallenBike, officer, civilBike, civilRider } from './moto.js';
import { heliPolice, heliNews } from './heli.js';
import { commonPaints } from './common.js';
export const builders = { sedan: (l) => car(SEDAN, l), hatch: (l) => car(HATCH, l), suv: (l) => car(SUV, l), pickup: (l) => car(PICKUP, l), coupe: (l) => car(COUPE, l), estate: (l) => car(ESTATE, l), van, tractor, trailer, container, tanker, boxtruck, bus, taxi, police, moto, policeMoto, heliPolice, heliNews };
// single-level extras drawn only after a police motorcycle has crashed
export const extras = { bike: fallenBike, officer, rider: civilRider };
export const bareBike = (type) => (type === 'policeMoto' ? fallenBike() : civilBike()).geo;

// Splits a model into rigid pieces: every triangle belongs to the nearest of a few seeds, wheels stay whole.
// Same vertex data plus one attribute, the centre of the piece and a random number.
export function frag(geo, m) {
  const names = ['position', 'normal', 'uv', 'aCol', 'aMat', 'aWheel'], A = names.map((n) => geo.attributes[n]), P = A[0].array, Wh = A[5].array, idx = geo.index.array, big = m.L > 6, seeds = [];
  let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, nx = m.W < 1 ? 1 : 2, ny = m.H > 2.2 ? 3 : 2, nz = m.W < 1 ? 5 : big ? 7 : 6;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) seeds.push([((i + 0.2 + 0.6 * rnd()) / nx - 0.5) * m.W, (j + 0.2 + 0.6 * rnd()) / ny * m.H, ((k + 0.1 + 0.8 * rnd()) / nz - 0.5) * m.L]);
  const groups = new Map(), out = A.map(() => []), chunk = [], index = [], seen = new Map(); let n = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2]; let g, x, y, z;
    if (Wh[a * 4 + 2] === 1 || Wh[a * 4 + 2] === 4) { x = Wh[a * 4 + 3]; y = Wh[a * 4]; z = Wh[a * 4 + 1]; g = 1000 + Math.round(x * 8) * 64 + Math.round(z * 8); }
    else { x = (P[a * 3] + P[b * 3] + P[c * 3]) / 3; y = (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3; z = (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3; let d = 1e9; g = 0; for (let i = 0; i < seeds.length; i++) { const s = seeds[i], q = (s[0] - x) ** 2 + (s[1] - y) ** 2 + (s[2] - z) ** 2; if (q < d) { d = q; g = i; } } [x, y, z] = seeds[g]; }
    let G = groups.get(g); if (!G) groups.set(g, G = [x, y, z, rnd()]);
    for (const v of [a, b, c]) { const key = (g + 40000) * 65536 + v; let k = seen.get(key); if (k === undefined) { seen.set(key, k = n++); A.forEach((at, q) => { const w = at.itemSize; for (let e = 0; e < w; e++) out[q].push(at.array[v * w + e]); }); chunk.push(G[0], G[1], G[2], G[3]); } index.push(k); }
  }
  const g = new THREE.BufferGeometry(); names.forEach((nm, q) => g.setAttribute(nm, new THREE.BufferAttribute(new Float32Array(out[q]), A[q].itemSize))); g.setAttribute('aChunk', new THREE.BufferAttribute(new Float32Array(chunk), 4)); g.setIndex(index); return g;
}
export const allPaints = () => [...paints, ...commonPaints];
