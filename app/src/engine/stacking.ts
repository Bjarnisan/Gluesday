/**
 * [R2] Which earlier layers a layer rests on: real piece OUTLINES, not layer bounding boxes.
 *
 * A layer rests on top of every earlier layer whose paper it actually overlaps. Before, the test was the
 * layers' world bounding boxes, so a word laid on the bare card next to a tree (whose box covers the word's
 * box) was stacked on the tree, and on everything the tree's box touched: on the demo card the lettering
 * floated 19 mm above the card although it touches nothing. A camera flash or a depth of field then drew a
 * false shadow / blur from that false height.
 *
 * Pure (no GL, no DOM). The outlines are decimated to at most MAX_RING_PTS points per ring: the test decides
 * whether paper lies on paper, so a sub-millimetre error at a torn edge is irrelevant.
 */
import type { BuiltLayer } from '../build/types';
import { mat3Apply, type Mat3 } from '../render/glkit';

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** One piece's paper in world (canvas px) coordinates: its box and its decimated even-odd rings. */
export interface Footprint {
  box: Box;
  rings: [number, number][][];
}

const MAX_RING_PTS = 192;

function boxOf(pts: readonly (readonly number[])[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1 };
}

export function boxesOverlap(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

/** The pieces of a built layer in world coordinates (layer matrix `m`). A piece without rings uses its rect. */
export function layerFootprints(built: BuiltLayer, m: Mat3): Footprint[] {
  const out: Footprint[] = [];
  for (const p of built.pieces) {
    let rings: [number, number][][] = [];
    for (const r of p.rings ?? []) {
      if (r.length < 3) continue;
      const step = Math.max(1, Math.ceil(r.length / MAX_RING_PTS));
      const w: [number, number][] = [];
      for (let i = 0; i < r.length; i += step) w.push(mat3Apply(m, r[i][0], r[i][1]) as [number, number]);
      if (w.length >= 3) rings.push(w);
    }
    if (rings.length === 0) {
      const { x, y, width, height } = p;
      rings = [[mat3Apply(m, x, y), mat3Apply(m, x + width, y), mat3Apply(m, x + width, y + height), mat3Apply(m, x, y + height)] as [number, number][]];
    }
    out.push({ box: boxOf(rings.flat()), rings });
  }
  return out;
}

const inBox = (b: Box, x: number, y: number): boolean => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;

/** Even-odd point in ring set. */
function inside(rings: readonly (readonly [number, number])[][], x: number, y: number): boolean {
  let c = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i];
      const [xj, yj] = r[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
  }
  return c;
}

function segsCross(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): boolean {
  const d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  const d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** True when two pieces' paper overlaps (not just their boxes). */
export function footprintsOverlap(a: Footprint, b: Footprint): boolean {
  if (!boxesOverlap(a.box, b.box)) return false;
  // (what lies outside the box lies outside the rings)
  for (const r of a.rings) for (const [x, y] of r) if (inBox(b.box, x, y) && inside(b.rings, x, y)) return true;
  for (const r of b.rings) for (const [x, y] of r) if (inBox(a.box, x, y) && inside(a.rings, x, y)) return true;
  // no vertex inside the other: they overlap only if two edges cross
  for (const ra of a.rings)
    for (let i = 0, j = ra.length - 1; i < ra.length; j = i++) {
      const [ax, ay] = ra[j];
      const [bx, by] = ra[i];
      const ex0 = Math.min(ax, bx), ex1 = Math.max(ax, bx), ey0 = Math.min(ay, by), ey1 = Math.max(ay, by);
      if (ex1 < b.box.x0 || ex0 > b.box.x1 || ey1 < b.box.y0 || ey0 > b.box.y1) continue;
      for (const rb of b.rings)
        for (let k = 0, l = rb.length - 1; k < rb.length; l = k++) if (segsCross(ax, ay, bx, by, rb[l][0], rb[l][1], rb[k][0], rb[k][1])) return true;
    }
  return false;
}

/** True when any piece of layer `a` overlaps any piece of layer `b`. */
export function layersOverlap(a: readonly Footprint[], b: readonly Footprint[]): boolean {
  for (const pa of a) for (const pb of b) if (footprintsOverlap(pa, pb)) return true;
  return false;
}

/** A layer that has its place already: the height of its top over the card, if it lay level; how much it adds where it lies; does it stay level (foam, hot glue, a lift) or come down beside what it lies on. */
export interface Placed { fp: Footprint[]; box: Box; top: number; adds: number; level: boolean }
/**
 * What a new layer rests on where it lies highest, on a card whose glued pieces lie down (Project.liesAs): as many sheets as there are on top of each other at one spot, and
 * not all that are joined to them further on. Six bands that each lap over the one before are all one sheet over the card, not one to six. `on`: what it overlaps, lowest first.
 * (Three that overlap two by two are taken to do so at one spot, which at worst is the height it had before.)
 */
export function restsOn(on: readonly Placed[], overlap: (a: Footprint[], b: Footprint[]) => boolean): number {
  const at: number[] = [];
  let most = 0;
  on.forEach((p, i) => {
    let under = 0;
    if (!p.level) for (let k = 0; k < i; k++) if (at[k] > under && overlap(p.fp, on[k].fp)) under = at[k];
    at.push(p.level ? p.top : under + p.adds);
    most = Math.max(most, at[i]);
  });
  return most;
}
