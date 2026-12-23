/**
 * Cracks of a sheet from version 1.0.0 (crumple/cracksV1.ts), known only from its map: what broke beside a straight fold broke along that fold, all others stay where
 * they are. A sheet made today has straight folds from the start and does not need it.
 */
import { nearBits, type Torn } from '../../crumple/cracks';
import { cracksAlong as cracksAlongV1, harmAt } from '../../crumple/cracksV1';
import type { FoldLines } from './facets';

/** Print that cracked so near to a straight fold cracked along that fold, mm. */
const CRACK_MM = 1.6;
/** `crack`: distance to a crack, mm, w x h texels of `mm`. */
export function onFolds(crack: Float32Array, f: FoldLines, w: number, h: number, mm: number): Float32Array {
  const tap = (a: Float32Array, x: number, y: number): number => { const p = Math.min(w - 1.001, Math.max(0, x / mm - 0.5)), q = Math.min(h - 1.001, Math.max(0, y / mm - 0.5)), i = Math.floor(p), j = Math.floor(q), s = p - i, t = q - j, k = j * w + i; return (a[k] * (1 - s) + a[k + 1] * s) * (1 - t) + (a[k + w] * (1 - s) + a[k + w + 1] * s) * t; };
  const moved = crack.slice(), most = crack.reduce((m, v) => Math.max(m, v), 0), torn: Torn[] = [];
  for (const { a, b, bend } of f.edges) {
    if (bend < 0.12) continue;
    const dx = f.x[b] - f.x[a], dy = f.y[b] - f.y[a], l = Math.hypot(dx, dy), parts = Math.max(1, Math.round(l / 1.2)), pts: number[][] = [], harm: number[] = [];
    for (let i = 0; i <= parts; i++) {
      const x = f.x[a] + (dx * i) / parts, y = f.y[a] + (dy * i) / parts;
      let d = most;
      for (let q = -CRACK_MM; q <= CRACK_MM; q += 0.5 * mm) d = Math.min(d, tap(crack, x + (dy / l) * q, y - (dx / l) * q));
      pts.push([x, y]); harm.push(harmAt(d - 0.3 * mm)); // (between two texels a hair looks farther off than it is)
    }
    if (Math.max(...harm) > 0) torn.push({ pts, harm: harm.map((v, i) => Math.max(v, 0.6 * (harm[i - 1] ?? 0), 0.6 * (harm[i + 1] ?? 0))) });
  }
  // (what lay beside such a fold is on it now)
  for (const { pts } of torn) nearBits(pts.slice(1).map((p, i) => [pts[i][0], pts[i][1], 0, p[0], p[1], 0] as const), w, h, 1 / mm, 1 / mm, (k) => { moved[k] = most; }, 0.45 * CRACK_MM);
  nearBits(cracksAlongV1(torn, 7, false), w, h, 1 / mm, 1 / mm, (k, d) => { if (d < moved[k]) moved[k] = d; });
  return moved;
}
