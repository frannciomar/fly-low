// Colours of the mascots: bike x paint. Changing them only writes uniforms.
import * as THREE from 'three';

// order used by the geometry (attribute `aRig.x`)
export const SLOT = { main: 0, second: 1, flight: 2, tip: 3, metal: 4, dark: 5, beak: 6, glow: 7, eye: 8, face: 9 };
// metalness, roughness per slot
export const SLOT_PBR = [[0.35, 0.3], [0.35, 0.32], [0.45, 0.36], [0.4, 0.3], [0.9, 0.24], [0.6, 0.5], [0.45, 0.32], [0, 0.5], [0, 0.4], [0.15, 0.42]];
const P = (main, second, flight, tip, metal, beak, face, glow, eye = glow, dark = 0x15171a) => ({ main, second, flight, tip, metal, dark, beak, glow, eye, face });

export const PALETTES = {
  japao: { // crane
    seria: P(0x15100f, 0xb0101c, 0x1c1615, 0xb0101c, 0xb98a3c, 0xc9a45c, 0xc4141f, 0xff2a20, 0xffb030),
    colorida: P(0xf2ede0, 0xf2560e, 0x4a1f9c, 0xffb400, 0xd0a040, 0x2a2030, 0xe02818, 0xff7a10, 0xffe060),
    feminina: P(0xfbe3ea, 0xf29ab8, 0xfff4f4, 0xe0567f, 0xe8b8a8, 0xd98a94, 0xe8447a, 0xff6a9c, 0xff8ab4),
  },
  brasil: { // macaw: 'colorida' wears the whole flag
    seria: P(0x0a6a2c, 0x0d8a38, 0x07451f, 0xf5c400, 0x9a9f86, 0x14160f, 0xf2f0e4, 0xffd21a, 0xffc400),
    colorida: P(0x009c3b, 0xffd800, 0x0a35c8, 0xffffff, 0xd8dade, 0x101114, 0xffffff, 0x35e0ff, 0xffe000),
    feminina: P(0xe8168c, 0xffc21a, 0x12b8a6, 0xffe9f4, 0xf0c0a0, 0x4a1238, 0xfff2f6, 0xff4fc0, 0x40ffe0),
  },
  italia: { // falcon
    seria: P(0xc40812, 0x8e060d, 0x1a1a1d, 0xc40812, 0xb8bcc0, 0xe0b020, 0x18181a, 0xffc43a, 0xffb000),
    colorida: P(0xf4f4ef, 0xd01018, 0x0b7a3a, 0xf4f4ef, 0xc8ccd0, 0xf0b81c, 0x20262a, 0x7dff9a, 0xffe25a),
    feminina: P(0x6e1030, 0xd9977f, 0xf0dccb, 0x6e1030, 0xe0a288, 0xe7b9a0, 0xf6e6da, 0xffa070, 0xffb890),
  },
  eua: { // eagle: always a pale head
    seria: P(0x0e2350, 0x16357a, 0x0a1630, 0xc9ced6, 0xb4bac4, 0xf0b020, 0xf4f4f0, 0x4a9cff, 0xffc030),
    colorida: P(0x1d4fd0, 0xd3182c, 0xf4f4f4, 0xd3182c, 0xd8dce2, 0xffb81c, 0xffffff, 0xff4050, 0xffd040),
    feminina: P(0x8a62d8, 0xc4a8f2, 0xe9def8, 0x5a34a8, 0xd9c8e8, 0xf3c09a, 0xfffaff, 0xb884ff, 0xffa0e0),
  },
  noruega: { // shark: fjord blue above, ice below, in every paint
    seria: P(0x1f6f92, 0x0c3850, 0x2f93b6, 0x9fe8f8, 0xb9c8cf, 0xe8f2f4, 0xc4e6ee, 0x5ce6ff, 0xe8ffff),
    colorida: P(0x0a4fd6, 0x141a48, 0x10c4e0, 0x2cf09a, 0x9aa8d8, 0xf4fbff, 0x8ff0ff, 0x2cf0c0, 0xff3cc0),
    feminina: P(0x8fd6ea, 0xffb498, 0x5cb8d4, 0xffe6d8, 0xf0cdb8, 0xfffaf6, 0xf4fbfd, 0x74e4ff, 0xff8fa8),
  },
  russia: { // snowy owl
    seria: P(0xe8ebee, 0xa9b0b8, 0xdfe3e7, 0x5d656e, 0xc4c9cf, 0x2a2d31, 0xf8f9fa, 0xffb040, 0xffcc20),
    colorida: P(0xe0a010, 0xc01824, 0x1238a0, 0xffe08a, 0xd8b050, 0x201418, 0xfff0d0, 0xff5a28, 0x40d8ff),
    feminina: P(0xf4ecdf, 0xe2c27a, 0xfbf6ee, 0xd01c78, 0xe6c88a, 0xb8926a, 0xfffaf2, 0xff58a8, 0xff70b8),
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
