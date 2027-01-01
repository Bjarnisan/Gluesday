/**
 * A card whose edge burnt away (project.burn), with a shape or not. The fire's own map ends at the paper, and the outline is the one that was cut:
 * between the two a ghost of the old edge would stay on the table, its fibres and its shadow. Here the holes run on past the edge, and the
 * table gets the outline that the fire left. Both are made once for a burn and an outline: a tenth of a second and more, so for a picture on screen a
 * worker does it (`beyondSteps`, burn/work.ts) and the page keeps what came (`keepBeyond`).
 */
import type { CardOutline } from '../cut/cardOutline';
import { marchingSquares } from '../geometry/contour';
import { keptInside } from '../geometry/cutAway';
import type { Ring } from '../geometry/polygon';
import { rasterizeCoverage } from '../geometry/raster';
import { decodeBurn, encodeBurn, keepDecoded, sampleBurn, type BurnGrid, type BurnMap } from '../model/burn';
import { finish } from '../util/steps';

/** The holes run on this far beside the paper, mm: further than any fibre stands out. */
const PAST_MM = 4;
/** The outline is looked for in steps of this, mm. */
const STEP_MM = 0.5;

type Made<T> = WeakMap<BurnMap, { key: string; value: T }>;
function once<T>(made: Made<T>, map: BurnMap, o: CardOutline, make: () => T): T {
  const had = made.get(map);
  if (had?.key === o.key) return had.value;
  const value = make();
  made.set(map, { key: o.key, value });
  return value;
}

/** The outline of a plain rectangle, which has none of its own (cardOutline: null). */
export const wholeCard = (widthPx: number, heightPx: number, pxPerMm: number): CardOutline => ({
  key: `whole|${widthPx}|${heightPx}|${pxPerMm}`, widthPx, heightPx, pxPerMm, inMm: 0, front: [], thin: [], shaped: false, torn: false,
  rings: [[[0, 0], [widthPx, 0], [widthPx, heightPx], [0, heightPx]]],
});

/** Paper of which the fire's map can be believed: along the rim of a plain rectangle its outermost cells often stay whole. */
function sure(o: CardOutline, cell: number): Ring[] {
  if (o.shaped || o.torn) return o.rings;
  const d = Math.max(1.2 * o.pxPerMm, 1.05 * cell);
  return [[[d, d], [o.widthPx - d, d], [o.widthPx - d, o.heightPx - d], [d, o.heightPx - d]]];
}

const past: Made<BurnMap> = new WeakMap();
/** The same burn, but what burnt away at the edge is gone beside it too. */
export const pastTheEdge = (map: BurnMap, o: CardOutline): BurnMap => once(past, map, o, () => finish(pastSteps(map, o)));
function* pastSteps(map: BurnMap, o: CardOutline): Generator<void, BurnMap> {
  const g = decodeBurn(map), { w, h } = g, gone = g.gone.slice();
  const paper = rasterizeCoverage(sure(o, g.cell).map((r) => r.map(([x, y]) => [(x - g.x0) / g.cell, (y - g.y0) / g.cell] as [number, number])), w, h);
  const known = Uint8Array.from(paper, (v) => (v > 0.98 ? 1 : 0));
  for (let n = Math.ceil((PAST_MM * o.pxPerMm) / g.cell); n > 0; n--) {
    yield;
    const next: [number, number][] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (known[i]) continue;
      let sum = 0, of = 0;
      for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) {
        const k = v * w + u;
        if (known[k]) (sum += gone[k]), of++;
      }
      if (of) next.push([i, sum / of]);
    }
    for (const [i, v] of next) (gone[i] = Math.max(gone[i], v)), (known[i] = 1);
  }
  const to = { ...g, gone }, beyond = encodeBurn(to);
  keepDecoded(beyond, to);
  return beyond;
}

let n = 0;
const left: Made<CardOutline> = new WeakMap();
/** What is left of the card, as an outline. (For the shadow on the table: which line was torn no longer matters there.) */
export const afterFire = (map: BurnMap, o: CardOutline): CardOutline => once(left, map, o, () => named(finish(leftSteps(pastTheEdge(map, o), o))));
/** Every outline that fire left is another one: what is drawn from it goes by its key. */
const named = (o: CardOutline): CardOutline => ({ ...o, key: `${o.key}|fire${++n}` });
/** `beyond`: pastTheEdge of the same. */
function* leftSteps(beyond: BurnMap, o: CardOutline): Generator<void, CardOutline> {
  const mm = o.pxPerMm, W = o.widthPx / mm, H = o.heightPx / mm, w = Math.max(2, Math.round(W / STEP_MM)), h = Math.max(2, Math.round(H / STEP_MM));
  const g = decodeBurn(beyond), field = new Float32Array(w * h);
  // (beside the map there is nothing to read: at the rim of the card's rectangle its last cells count)
  const inGrid = (v: number, from: number, cells: number): number => Math.min(from + (cells - 0.5) * g.cell, Math.max(from + 0.5 * g.cell, v));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) field[j * w + i] = 1 - sampleBurn(g, g.gone, inGrid(((i + 0.5) * o.widthPx) / w, g.x0, g.w), inGrid(((j + 0.5) * o.heightPx) / h, g.y0, g.h));
  yield;
  const kept = marchingSquares(field, w, h, 0.5, { minVertices: 6 }).map((r) => r.map(([x, y]) => [(x / w) * W, (y / h) * H] as [number, number]));
  yield;
  const rings: Ring[] = keptInside(kept, o.rings.map((r) => r.map(([x, y]) => [x / mm, y / mm]))).map((r) => r.map(([x, y]) => [x * mm, y * mm]));
  return { key: o.key, widthPx: o.widthPx, heightPx: o.heightPx, pxPerMm: mm, rings, front: [], thin: [], inMm: o.inMm, shaped: true, torn: false };
}

/** Both of them, as a worker makes them. */
export interface Beyond {
  past: BurnMap;
  grid: BurnGrid;
  left: CardOutline;
}
export function* beyondSteps(map: BurnMap, o: CardOutline): Generator<void, Beyond> {
  const beyond = yield* pastSteps(map, o);
  yield;
  return { past: beyond, grid: decodeBurn(beyond), left: yield* leftSteps(beyond, o) };
}
export const knowsBeyond = (map: BurnMap, o: CardOutline): boolean => past.get(map)?.key === o.key && left.get(map)?.key === o.key;
export function keepBeyond(map: BurnMap, o: CardOutline, made: Beyond): void {
  keepDecoded(made.past, made.grid);
  past.set(map, { key: o.key, value: made.past });
  left.set(map, { key: o.key, value: named(made.left) });
}
