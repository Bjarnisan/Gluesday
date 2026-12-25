/**
 * A hole burnt through paper glued on the card. What lies under the burnt-away paper was at the fire too: it is char, black to dark brown, with only
 * here and there a strip of scorched paper, not a wide even orange ring round a hole of its own. Worked out for the drawing alone: nothing saved
 * changes, and no hole grows.
 */
import { decodeBurn, encodeBurn, sampleBurn, type BurnMap } from '../model/burn';
import { fbm2D } from '../geometry/noise';
import { mat3Apply, mat3Invert, type Mat3 } from '../render/glkit';

/** A burnt thing glued on the card: its own marks, and the matrix from them to the canvas. */
export interface OnCard {
  map: BurnMap;
  matrix: Mat3;
}

const made = new WeakMap<BurnMap, { key: unknown[]; map: BurnMap }>();
const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The card's marks as they are drawn under `over`. `mm`: canvas px to a millimetre. The same object for the same things. */
export function underChar(card: BurnMap, over: readonly OnCard[], mm: number): BurnMap {
  if (card.filled || !over.length) return card;
  const key = over.flatMap((o) => [o.map, ...o.matrix]);
  const had = made.get(card);
  if (had && had.key.length === key.length && had.key.every((v, i) => v === key[i])) return had.map;
  const g = decodeBurn(card), scorch = g.scorch.slice();
  let changed = false;
  for (const o of over) {
    const top = decodeBurn(o.map), inv = mat3Invert(o.matrix);
    // (the part of the card's grid that the thing's marks can reach)
    const x1 = top.x0 + top.w * top.cell, y1 = top.y0 + top.h * top.cell;
    const c = [[top.x0, top.y0], [x1, top.y0], [top.x0, y1], [x1, y1]].map(([x, y]) => mat3Apply(o.matrix, x, y));
    const at = (v: number, v0: number, n: number): number => Math.min(n, Math.max(0, Math.floor((v - v0) / g.cell)));
    const i0 = at(Math.min(...c.map((q) => q[0])), g.x0, g.w), i1 = at(Math.max(...c.map((q) => q[0])) + g.cell, g.x0, g.w);
    const j0 = at(Math.min(...c.map((q) => q[1])), g.y0, g.h), j1 = at(Math.max(...c.map((q) => q[1])) + g.cell, g.y0, g.h);
    for (let j = j0; j < j1; j++)
      for (let i = i0; i < i1; i++) {
        const k = j * g.w + i, x = g.x0 + (i + 0.5) * g.cell, y = g.y0 + (j + 0.5) * g.cell;
        const [u, v] = mat3Apply(inv, x, y), gone = smooth(0.2, 0.7, sampleBurn(top, top.gone, u, v));
        // (black already: nothing to add, and no mottle on the narrow strip of burn/meet.ts)
        if (gone <= 0 || scorch[k] >= 205) continue;
        // (char, broken by strips that were only scorched)
        const strip = fbm2D(x / mm, y / mm, 61, 3.2, 3) + 0.45 * fbm2D(x / mm, y / mm, 67, 0.8, 2);
        const want = Math.round(255 * (0.97 - 0.28 * smooth(0.25, 0.7, strip)));
        const s = Math.round(scorch[k] + Math.max(0, want - scorch[k]) * gone);
        if (s !== scorch[k]) (scorch[k] = s), (changed = true);
      }
  }
  const map = changed ? encodeBurn({ ...g, scorch }) : card;
  made.set(card, { key, map });
  return map;
}
