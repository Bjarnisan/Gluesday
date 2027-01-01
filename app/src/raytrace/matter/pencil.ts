import { fbm2D } from '../../geometry/noise';

/** How dark it is at a point: e = mm in from the cut. It comes and goes, as the scissors ran nearer or further. */
export function pencilAt(x: number, y: number, e: number, seed: number): number {
  if (e > 2) return 0;
  const there = Math.min(1, Math.max(0, (fbm2D(x, y, seed, 13, 1) - 0.22) * 5)), at = 0.4 + 0.6 * fbm2D(x, y, seed + 7, 14, 1), off = Math.abs(e - at) / 0.16;
  return there * Math.exp(-off * off) * (0.75 + 0.5 * fbm2D(x, y, seed + 13, 0.4, 1));
}
