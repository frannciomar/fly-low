// Colours of the mascots: bike x paint. Changing them only writes uniforms.
import * as THREE from 'three';

// order used by the geometry (attribute `aRig.x`)
export const SLOT = { main: 0, second: 1, flight: 2, tip: 3, metal: 4, dark: 5, beak: 6, glow: 7, eye: 8, face: 9 };
// metalness, roughness per slot
export const SLOT_PBR = [[0.35, 0.3], [0.35, 0.32], [0.45, 0.36], [0.4, 0.3], [0.9, 0.24], [0.6, 0.5], [0.45, 0.32], [0, 0.5], [0, 0.4], [0.15, 0.42]];
const P = (main, second, flight, tip, metal, beak, face, glow, eye = glow, dark = 0x15171a) => ({ main, second, flight, tip, metal, dark, beak, glow, eye, face });

// The birds wear their machine's paint (src/bike/themes.js). main fairings | second stripes, inlays | flight blades | tip end of the blades |
// metal forks, hinges | beak | face cheeks, throat, white parts | glow, eye lights | dark carbon
export const PALETTES = {
  japao: { // crane
    seria: P(0x1d1e22, 0xc4102a, 0x25262a, 0x3b3c42, 0xc08c3e, 0x8d7f68, 0xf2efe8, 0xff2438, 0xd00004, 0x0c0d0f),
    colorida: P(0x5a22c4, 0xb8f014, 0x240a5c, 0xb8f014, 0xff5a14, 0x2a2030, 0xf4f0ff, 0xb8f014, 0xc2f52a, 0x100624),
    feminina: P(0xf7c0d0, 0xd8245e, 0xfff4f4, 0xf08cac, 0xe8b8a8, 0xd98a94, 0xffffff, 0xff6a9c, 0xff3c80, 0x4c1a30),
  },
  brasil: { // macaw
    seria: P(0x23782c, 0xf0b90a, 0x34373a, 0xf0b90a, 0xa07c56, 0x202125, 0xd6d4cc, 0xffd21a, 0xffc400, 0x121512),
    colorida: P(0xffc400, 0x0a50c8, 0x08357e, 0x10a048, 0xd8dade, 0x101114, 0xffffff, 0x35e0ff, 0x35e0ff, 0x0a1424),
    feminina: P(0xe4147c, 0x12c8c0, 0x0f9c98, 0xffa03c, 0xf0c0a0, 0x4a1238, 0xfff2f6, 0x12e8dc, 0x40ffe0, 0x2c0620),
  },
  italia: { // falcon
    seria: P(0xcc0a0c, 0x2c2e31, 0x2c2e31, 0xcc1410, 0x8a8d90, 0x9b9da0, 0x7c8084, 0xff3020, 0xd80400, 0x0e0f11),
    colorida: P(0xff6a08, 0x18344c, 0x18344c, 0xff6a08, 0xd8dcde, 0xe8ecee, 0xe8ecee, 0xffa040, 0xffc060, 0x0c1a26),
    feminina: P(0x5e0c2c, 0xe8a888, 0x3a0a1e, 0xe8a888, 0xe0a084, 0xe7b9a0, 0xf6e6da, 0xffa070, 0xffb890, 0x24060f),
  },
  eua: { // eagle: always a pale head
    seria: P(0x1a3a74, 0xccd1d6, 0x34373c, 0x565c64, 0xb4b8be, 0x8f979f, 0xf4f4f0, 0xffe6b0, 0xffd890, 0x101216),
    colorida: P(0x0a8c88, 0xe8402a, 0x06504e, 0xf6ecd0, 0xe8ecee, 0xffb81c, 0xf6ecd0, 0xff7050, 0xffd040, 0x062826),
    feminina: P(0xc4a8f0, 0x7a2cc0, 0x9a78d0, 0xf4eefc, 0xe4dcec, 0xf3c09a, 0xfffaff, 0xb884ff, 0xd870ff, 0x32155a),
  },
  noruega: { // shark: fjord blue above, ice below, in every paint
    seria: P(0x1f6f92, 0xb06a48, 0x2f93b6, 0x9fe8f8, 0xb9c8cf, 0xe8f2f4, 0xc4e6ee, 0x5ce6ff, 0xe8ffff),
    colorida: P(0x0a4fd6, 0x141a48, 0x10c4e0, 0x2cf09a, 0x9aa8d8, 0xf4fbff, 0x8ff0ff, 0x2cf0c0, 0xff3cc0),
    feminina: P(0x8fd6ea, 0xffb498, 0x5cb8d4, 0xffe6d8, 0xf0cdb8, 0xfffaf6, 0xf4fbfd, 0x74e4ff, 0xff8fa8),
  },
  russia: { // snowy owl
    seria: P(0xe9ecef, 0xb0b6bc, 0xdde1e5, 0x5a6067, 0x6f757c, 0x3a4046, 0xf4f6f8, 0xffa030, 0xff7a0c, 0x24272b),
    colorida: P(0x1c50e0, 0xe01c1c, 0xf6f8fc, 0xe01c1c, 0xd0d6e0, 0x101828, 0xf6f8fc, 0xff4030, 0xffb020, 0x0a1a4c),
    feminina: P(0xe0b860, 0xa80e4c, 0xfbf4e2, 0xa80e4c, 0xe8c878, 0x7a5a28, 0xfffaf2, 0xff58a8, 0xff4090, 0x40240a),
  },
};

const C = new THREE.Color();
const ORDER = Object.keys(SLOT);
const LIT = { glow: 3.2, eye: 4.5 }; // strength of the lit slots, in linear light
export function writePalette(p, colors, glow) {
  for (const k of ORDER) {
    C.set(p[k]); const g = LIT[k] || 1;
    colors[SLOT[k]].set(C.r * g, C.g * g, C.b * g);
  }
  C.set(p.glow); glow.set(C.r, C.g, C.b);
}
export const paletteOf = (o) => { const b = PALETTES[o?.tema] || PALETTES.japao; return b[o?.pintura] || b.seria; };
