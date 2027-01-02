/**
 * How uneven fire is, written once for every view: a tile of noise over the paper (mm, x right, y down). It says how the edge of a hole is
 * ragged, how far in it is black and brown, and how the rim curls. The burn map (burn/grid.ts), the pictures (burn/look.ts), the live view
 * (burn/view.ts, as a texture) and the 3D sheets all read this one tile, so a hole keeps its shape from view to view.
 */
import { finish } from '../util/steps';
import { hash } from './noise';

/** Texels along a side of the tile, and their size, mm: it repeats after 128 mm. */
export const RAG_N = 512, RAG_MM = 0.25;
/** What the tile holds: the shift of the edge (x, y, mm), how wide the char is here (0..1), and how the rim bends (-0.5 down .. 1 up). */
export const RAG_PARTS = 4;
/** Each thing in the stack has its own piece of the tile, or all their edges would be ragged in the same places. */
export const ragShift = (level: number): [number, number] => [level * 37.3, level * 21.1];

const SIZE = RAG_N * RAG_MM;
/**
 * Smooth noise -1..1 that repeats with the tile, waves of about `mm`, a row of texels at a time: a whole row lies in the same row of cells, and some texels
 * one after the other in the same cell, whose corners are asked for once.
 */
function waves(mm: number, seed: number): (j: number) => Float64Array {
  const n = Math.max(2, Math.round(SIZE / mm)), row = new Float64Array(RAG_N);
  return (j) => {
    const y = (((j + 0.5) * RAG_MM) / SIZE) * n, iy = Math.floor(y), b = iy % n, d = (b + 1) % n;
    let fy = y - iy, was = -1, p = 0, q = 0, r = 0, s = 0;
    fy = fy * fy * (3 - 2 * fy);
    for (let i = 0; i < RAG_N; i++) {
      const x = (((i + 0.5) * RAG_MM) / SIZE) * n, ix = Math.floor(x);
      if (ix !== was) {
        const a = ix % n, c = (a + 1) % n;
        was = ix;
        p = hash(a, b, seed); q = hash(c, b, seed); r = hash(a, d, seed); s = hash(c, d, seed);
      }
      let fx = x - ix;
      fx = fx * fx * (3 - 2 * fx);
      row[i] = 2 * (p + (q - p) * fx + (r - p) * fy + (p - q - r + s) * fx * fy) - 1;
    }
    return row;
  };
}
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

let tile: Float32Array | null = null;
/** The tile, RAG_PARTS numbers to a texel, row after row. Made when a fire is first drawn. */
export const ragTile = (): Float32Array => tile ?? finish(ragTileSteps());
/** ragTile() in small parts, for whoever can wait. */
export function* ragTileSteps(): Generator<void, Float32Array> {
  if (tile) return tile;
  const out = new Float32Array(RAG_N * RAG_N * RAG_PARTS);
  const calm = waves(32, 5), rough1 = waves(11, 3), rough2 = waves(4, 4), teeth = [waves(1.7, 11), waves(1.7, 12)], fine = [waves(0.8, 13), waves(0.8, 14)], wide1 = waves(14, 21), wide2 = waves(6, 22), bend1 = waves(13, 31), bend2 = waves(5.5, 32);
  for (let j = 0; j < RAG_N; j++) {
    if (j % 32 === 31) yield;
    const A = calm(j), B = rough1(j), C = rough2(j), D = teeth.map((w) => w(j)), E = fine.map((w) => w(j)), F = wide1(j), G = wide2(j), H = bend1(j), I = bend2(j);
    for (let i = 0; i < RAG_N; i++) {
      const o = (j * RAG_N + i) * RAG_PARTS;
      // one side of a hole is nearly smooth, another ragged; and one hole is calmer all round than the next
      const rough = (0.5 + 0.75 * smooth(-0.6, 0.6, A[i])) * (0.25 + 1.6 * smooth(-0.15, 0.85, B[i] + 0.4 * C[i]));
      for (let c = 0; c < 2; c++) out[o + c] = rough * (0.6 * D[c][i] + 0.62 * E[c][i]);
      out[o + 2] = smooth(-0.35, 1, F[i] + 0.4 * G[i]);
      // (a card lies on something: its rim comes up more than it goes down)
      out[o + 3] = Math.max(-0.5, Math.min(1, 0.3 + 1.3 * H[i] + 0.5 * I[i]));
    }
  }
  return (tile = out);
}

/** The tile at a spot (mm), between its texels, into `out`. */
export function ragAt(x: number, y: number, out: number[] | Float32Array): void {
  const t = ragTile(), fx = x / RAG_MM - 0.5, fy = y / RAG_MM - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, m = RAG_N - 1;
  const a = ((iy & m) * RAG_N + (ix & m)) * RAG_PARTS, b = ((iy & m) * RAG_N + ((ix + 1) & m)) * RAG_PARTS, c = (((iy + 1) & m) * RAG_N + (ix & m)) * RAG_PARTS, d = (((iy + 1) & m) * RAG_N + ((ix + 1) & m)) * RAG_PARTS;
  for (let k = 0; k < RAG_PARTS; k++) out[k] = (t[a + k] * (1 - tx) + t[b + k] * tx) * (1 - ty) + (t[c + k] * (1 - tx) + t[d + k] * tx) * ty;
}

/** The marked cells of a map and all within `r` cells of them: the rest of a card is not looked at when a small spot of it burnt. */
export function widened(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const rows = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) rows.fill(1, y * w + Math.max(0, x - r), y * w + Math.min(w - 1, x + r) + 1);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (rows[y * w + x]) for (let v = Math.max(0, y - r); v <= Math.min(h - 1, y + r); v++) out[v * w + x] = 1;
  return out;
}

/**
 * A map of what is gone (0..255) without its crumbs: holes smaller than `min` cells are closed (each would get a black rim of its own, a rash of
 * dots), and bits of paper that hang in a hole on nothing fall out. What reaches the side of the map may go on beyond it, and stays.
 */
export function dropCrumbs(gone: Uint8Array, w: number, h: number, min: number): void {
  // (only the box round the holes: all beyond it is paper that reaches the side of the map)
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let k = 0; k < w * h; k++) if (gone[k] > 127) { const x = k % w, y = (k - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
  if (x1 < 0) return;
  x0 = Math.max(0, x0 - 1);
  y0 = Math.max(0, y0 - 1);
  x1 = Math.min(w - 1, x1 + 1);
  y1 = Math.min(h - 1, y1 + 1);
  const seen = new Uint8Array(w * h), part: number[] = [];
  for (let start = y0 * w + x0; start <= y1 * w + x1; start++) {
    if (seen[start] || start % w < x0 || start % w > x1) continue;
    const open = gone[start] > 127;
    let side = false;
    part.length = 0;
    part.push(start);
    seen[start] = 1;
    for (let n = 0; n < part.length; n++) {
      const k = part[n], x = k % w, y = (k - x) / w;
      if (x === x0 || x === x1 || y === y0 || y === y1) side = true;
      for (let e = 0; e < 4; e++) {
        const j = e === 0 ? (x > x0 ? k - 1 : -1) : e === 1 ? (x < x1 ? k + 1 : -1) : e === 2 ? (y > y0 ? k - w : -1) : y < y1 ? k + w : -1;
        if (j >= 0 && !seen[j] && gone[j] > 127 === open) {
          seen[j] = 1;
          part.push(j);
        }
      }
    }
    if (side || part.length >= min) continue;
    for (const k of part) gone[k] = open ? 0 : 255;
  }
}
