/**
 * How uneven fire is, written once for every view: a tile of noise over the paper (mm, x right, y down). It says how the edge of a hole is
 * ragged, how far in it is black and brown, and how the rim curls. The burn map (burn/grid.ts), the pictures (burn/look.ts), the live view
 * (burn/view.ts, as a texture) and the 3D sheets all read this one tile, so a hole keeps its shape from view to view.
 */
import { hash } from './noise';

/** Texels along a side of the tile, and their size, mm: it repeats after 128 mm. */
export const RAG_N = 512, RAG_MM = 0.25;
/** What the tile holds: the shift of the edge (x, y, mm), how wide the char is here (0..1), and how the rim bends (-0.5 down .. 1 up). */
export const RAG_PARTS = 4;
/** Each thing in the stack has its own piece of the tile, or all their edges would be ragged in the same places. */
export const ragShift = (level: number): [number, number] => [level * 37.3, level * 21.1];

/** Smooth noise 0..1 that repeats after `n` cells. */
function wrapped(x: number, y: number, n: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), a = ix % n, b = iy % n, c = (a + 1) % n, d = (b + 1) % n;
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const p = hash(a, b, seed), q = hash(c, b, seed), r = hash(a, d, seed), s = hash(c, d, seed);
  return p + (q - p) * fx + (r - p) * fy + (p - q - r + s) * fx * fy;
}

const SIZE = RAG_N * RAG_MM;
/** -1..1, waves of about `mm`. */
const wave = (x: number, y: number, mm: number, seed: number): number => {
  const n = Math.max(2, Math.round(SIZE / mm));
  return 2 * wrapped((x / SIZE) * n, (y / SIZE) * n, n, seed) - 1;
};
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

let tile: Float32Array | null = null;
/** The tile, RAG_PARTS numbers to a texel, row after row. Made when a fire is first drawn. */
export function ragTile(): Float32Array {
  if (tile) return tile;
  const out = new Float32Array(RAG_N * RAG_N * RAG_PARTS);
  for (let j = 0; j < RAG_N; j++)
    for (let i = 0; i < RAG_N; i++) {
      const x = (i + 0.5) * RAG_MM, y = (j + 0.5) * RAG_MM, o = (j * RAG_N + i) * RAG_PARTS;
      // one side of a hole is nearly smooth, another ragged; and one hole is calmer all round than the next
      const rough = (0.5 + 0.75 * smooth(-0.6, 0.6, wave(x, y, 32, 5))) * (0.25 + 1.6 * smooth(-0.15, 0.85, wave(x, y, 11, 3) + 0.4 * wave(x, y, 4, 4)));
      for (let c = 0; c < 2; c++) out[o + c] = rough * (0.6 * wave(x, y, 1.7, 11 + c) + 0.62 * wave(x, y, 0.8, 13 + c));
      out[o + 2] = smooth(-0.35, 1, wave(x, y, 14, 21) + 0.4 * wave(x, y, 6, 22));
      // (a card lies on something: its rim comes up more than it goes down)
      out[o + 3] = Math.max(-0.5, Math.min(1, 0.3 + 1.3 * wave(x, y, 13, 31) + 0.5 * wave(x, y, 5.5, 32)));
    }
  return (tile = out);
}

/** The tile at a spot (mm), between its texels, into `out`. */
export function ragAt(x: number, y: number, out: number[] | Float32Array): void {
  const t = ragTile(), fx = x / RAG_MM - 0.5, fy = y / RAG_MM - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, m = RAG_N - 1;
  const a = ((iy & m) * RAG_N + (ix & m)) * RAG_PARTS, b = ((iy & m) * RAG_N + ((ix + 1) & m)) * RAG_PARTS, c = (((iy + 1) & m) * RAG_N + (ix & m)) * RAG_PARTS, d = (((iy + 1) & m) * RAG_N + ((ix + 1) & m)) * RAG_PARTS;
  for (let k = 0; k < RAG_PARTS; k++) out[k] = (t[a + k] * (1 - tx) + t[b + k] * tx) * (1 - ty) + (t[c + k] * (1 - tx) + t[d + k] * tx) * ty;
}

/**
 * A map of what is gone (0..255) without its crumbs: holes smaller than `min` cells are closed (each would get a black rim of its own, a rash of
 * dots), and bits of paper that hang in a hole on nothing fall out. What reaches the side of the map may go on beyond it, and stays.
 */
export function dropCrumbs(gone: Uint8Array, w: number, h: number, min: number): void {
  const seen = new Uint8Array(w * h), part: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start]) continue;
    const open = gone[start] > 127;
    let side = false;
    part.length = 0;
    part.push(start);
    seen[start] = 1;
    for (let n = 0; n < part.length; n++) {
      const k = part[n], x = k % w;
      if (x === 0 || x === w - 1 || k < w || k >= w * (h - 1)) side = true;
      for (const j of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w])
        if (j >= 0 && j < w * h && !seen[j] && gone[j] > 127 === open) {
          seen[j] = 1;
          part.push(j);
        }
    }
    if (side || part.length >= min) continue;
    for (const k of part) gone[k] = open ? 0 : 255;
  }
}
