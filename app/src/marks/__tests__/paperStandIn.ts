// The bumps of the papers come from the graphics card (build/marks/tooth.ts). Here noise stands in, of the sizes the real texture has: what is between half a mm and a mm high, and fibres.
import { Rng } from '../../util/random';

const N = 1024;
/** Noise that repeats: `cells` across the tile. */
function noise(cells: number, seed: number): Float32Array {
  const rng = new Rng(seed), g = Float32Array.from({ length: cells * cells }, () => rng.float()), out = new Float32Array(N * N), at = (i: number, j: number): number => g[(j % cells) * cells + (i % cells)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x * cells) / N, v = (y * cells) / N, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b);
    out[y * N + x] = (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
  }
  return out;
}
let made: { tile: Uint8Array; warp: Uint8Array } | null = null;
export function paperData(): { tile: Uint8Array; warp: Uint8Array } {
  if (made) return made;
  const tile = new Uint8Array(4 * N * N);
  for (let c = 0; c < 4; c++) { const a = noise(64, 11 + c), b = noise(128, 31 + c); for (let i = 0; i < N * N; i++) tile[4 * i + c] = 255 * (0.6 * a[i] + 0.4 * b[i]); }
  return (made = { tile, warp: new Uint8Array(16 * 16 * 4).fill(128) });
}
export const toothSampler = () => () => {};
