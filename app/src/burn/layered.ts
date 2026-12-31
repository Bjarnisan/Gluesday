/**
 * A hole burnt through paper glued on the card. What lies under the burnt-away paper was at the fire too: it is char, black to dark brown, with only
 * here and there a strip of scorched paper, not a wide even orange ring round a hole of its own. Worked out for the drawing alone: nothing saved
 * changes, and no hole grows.
 */
import { decodeBurn, encodeBurn, hasHoles, keepDecoded, sampleBurn, type BurnGrid, type BurnMap } from '../model/burn';
import { isBehind } from '../model/candle';
import { groupIndex } from '../model/groups';
import type { Layer, Project } from '../model/types';
import { fbm2D } from '../geometry/noise';
import { mat3Apply, mat3Invert, type Mat3 } from '../render/glkit';

/** A burnt thing glued on the card: its own marks, and the matrix from them to the canvas. */
export interface OnCard {
  map: BurnMap;
  matrix: Mat3;
}

const made = new WeakMap<BurnMap, { key: unknown[]; map: BurnMap }>();
const keyOf = (over: readonly OnCard[]): unknown[] => over.flatMap((o) => [o.map, ...o.matrix]);
/** What a worker made of the same things: `underChar` gives it when it is asked. */
export const keepUnderChar = (card: BurnMap, over: readonly OnCard[], map: BurnMap): void => void made.set(card, { key: keyOf(over), map });

/** Layers whose holes show the char of the card under them. Holes from before (no `met`) keep their look. */
export function burntOver(p: Project): Layer[] {
  const gi = groupIndex(p);
  return p.layers.filter((l) => l.burn?.met && gi.visible(l) && !isBehind(l) && hasHoles(l.burn));
}
const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Where a value read between the cells of `gone` can be more than 0: one more than the grid each way, for the cell up and to the left of the spot. */
function openNear(g: BurnGrid): Uint8Array {
  const n = g.w + 1, near = new Uint8Array(n * (g.h + 1));
  for (let k = 0; k < g.gone.length; k++) {
    if (!g.gone[k]) continue;
    const i = k % g.w, at = ((k - i) / g.w) * n + i;
    near[at] = near[at + 1] = near[at + n] = near[at + n + 1] = 1;
  }
  return near;
}

/** Cells of `near` (openNear) looked at together. */
const BLOCK = 8;
/** The cells of the card's grid `g` over which those spots lie, and a few more: most of a card is not looked at. `m`: from the thing to the canvas. */
function cardCells(g: BurnGrid, top: BurnGrid, near: Uint8Array, m: Mat3): Uint8Array {
  const out = new Uint8Array(g.w * g.h), n = top.w + 1, rows = top.h + 1;
  for (let b = 0; b < rows; b += BLOCK)
    for (let a = 0; a < n; a += BLOCK) {
      const a1 = Math.min(n, a + BLOCK), b1 = Math.min(rows, b + BLOCK);
      let any = false;
      for (let y = b; y < b1 && !any; y++) for (let x = a; x < a1 && !any; x++) any = !!near[y * n + x];
      if (!any) continue;
      let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity;
      for (const [x, y] of [[a, b], [a1, b], [a, b1], [a1, b1]]) {
        const [X, Y] = mat3Apply(m, top.x0 + (x - 0.5) * top.cell, top.y0 + (y - 0.5) * top.cell), i = (X - g.x0) / g.cell, j = (Y - g.y0) / g.cell;
        i0 = Math.min(i0, i);
        i1 = Math.max(i1, i);
        j0 = Math.min(j0, j);
        j1 = Math.max(j1, j);
      }
      const from = Math.max(0, Math.floor(i0) - 1), to = Math.min(g.w, Math.ceil(i1) + 2);
      if (from < to) for (let j = Math.max(0, Math.floor(j0) - 1); j < Math.min(g.h, Math.ceil(j1) + 2); j++) out.fill(1, j * g.w + from, j * g.w + to);
    }
  return out;
}

/** The card's marks as they are drawn under `over`. `mm`: canvas px to a millimetre. The same object for the same things. */
export function underChar(card: BurnMap, over: readonly OnCard[], mm: number): BurnMap {
  if (card.filled || !over.length) return card;
  const key = keyOf(over);
  const had = made.get(card);
  if (had && had.key.length === key.length && had.key.every((v, i) => v === key[i])) return had.map;
  const g = decodeBurn(card), scorch = g.scorch.slice();
  let changed = false;
  for (const o of over) {
    const top = decodeBurn(o.map), inv = mat3Invert(o.matrix), near = openNear(top), cells = cardCells(g, top, near, o.matrix);
    // (the part of the card's grid that the thing's marks can reach)
    const x1 = top.x0 + top.w * top.cell, y1 = top.y0 + top.h * top.cell;
    const c = [[top.x0, top.y0], [x1, top.y0], [top.x0, y1], [x1, y1]].map(([x, y]) => mat3Apply(o.matrix, x, y));
    const at = (v: number, v0: number, n: number): number => Math.min(n, Math.max(0, Math.floor((v - v0) / g.cell)));
    const i0 = at(Math.min(...c.map((q) => q[0])), g.x0, g.w), i1 = at(Math.max(...c.map((q) => q[0])) + g.cell, g.x0, g.w);
    const j0 = at(Math.min(...c.map((q) => q[1])), g.y0, g.h), j1 = at(Math.max(...c.map((q) => q[1])) + g.cell, g.y0, g.h);
    for (let j = j0; j < j1; j++)
      for (let i = i0; i < i1; i++) {
        const k = j * g.w + i;
        if (!cells[k]) continue;
        const x = g.x0 + (i + 0.5) * g.cell, y = g.y0 + (j + 0.5) * g.cell;
        // (mat3Apply, without a pair for every cell; most lie where nothing burnt)
        const u = inv[0] * x + inv[3] * y + inv[6], v = inv[1] * x + inv[4] * y + inv[7];
        const a = Math.floor((u - top.x0) / top.cell - 0.5) + 1, b = Math.floor((v - top.y0) / top.cell - 0.5) + 1;
        if (a < 0 || b < 0 || a > top.w || b > top.h || !near[b * (top.w + 1) + a]) continue;
        const gone = smooth(0.2, 0.7, sampleBurn(top, top.gone, u, v));
        // (black already: nothing to add, and no mottle on the narrow strip of burn/meet.ts)
        if (gone <= 0 || scorch[k] >= 205) continue;
        // (char, broken by strips that were only scorched)
        const strip = fbm2D(x / mm, y / mm, 61, 3.2, 3) + 0.45 * fbm2D(x / mm, y / mm, 67, 0.8, 2);
        const want = Math.round(255 * (0.97 - 0.28 * smooth(0.25, 0.7, strip)));
        const s = Math.round(scorch[k] + Math.max(0, want - scorch[k]) * gone);
        if (s !== scorch[k]) (scorch[k] = s), (changed = true);
      }
  }
  const charred = { ...g, scorch }, map = changed ? encodeBurn(charred) : card;
  if (changed) keepDecoded(map, charred);
  made.set(card, { key, map });
  return map;
}
