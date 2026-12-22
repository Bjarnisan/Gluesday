/**
 * From the cut outlines on the flat card to the things that can stand: what is glued onto what stands with it, and each
 * thing's silhouette as rows of rectangles. Pure: card millimetres, x to the right, y down from the top edge.
 */
import type { PieceIn, Rect } from './solver';

export type Ring = [number, number][];

export interface Member {
  layerId: string;
  /** Stacking order (higher lies on top). */
  z: number;
  group?: string;
  /** Cut outlines, even-odd. */
  rings: Ring[];
}

export interface Unit {
  /** The lowest member's layer: what the person's choice is kept under. */
  id: string;
  members: string[];
  box: { x0: number; y0: number; x1: number; y1: number };
  piece: PieceIn;
}

/** A silhouette on a 1 mm grid fixed to the card. */
interface Bits {
  x: number;
  y: number;
  w: number;
  h: number;
  on: Uint8Array;
  n: number;
}

function raster(rings: readonly Ring[]): Bits {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings)
    for (const [x, y] of r) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  if (!(x1 > x0 && y1 > y0)) return { x: 0, y: 0, w: 0, h: 0, on: new Uint8Array(0), n: 0 };
  const x = Math.floor(x0), y = Math.floor(y0), w = Math.ceil(x1) - x, h = Math.ceil(y1) - y;
  const on = new Uint8Array(w * h);
  let n = 0;
  for (let j = 0; j < h; j++) {
    const at = y + j + 0.5;
    const xs: number[] = [];
    for (const r of rings)
      for (let i = 0; i < r.length; i++) {
        const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length];
        if (ay > at !== by > at) xs.push(ax + ((bx - ax) * (at - ay)) / (by - ay));
      }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let i = Math.max(0, Math.round(xs[k]) - x); i < Math.min(w, Math.round(xs[k + 1]) - x); i++) {
        if (!on[j * w + i]) n++;
        on[j * w + i] = 1;
      }
  }
  return { x, y, w, h, on, n };
}

const at = (b: Bits, x: number, y: number): boolean => x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h && b.on[(y - b.y) * b.w + (x - b.x)] === 1;

function overlap(a: Bits, b: Bits): number {
  let n = 0;
  for (let y = Math.max(a.y, b.y); y < Math.min(a.y + a.h, b.y + b.h); y++) for (let x = Math.max(a.x, b.x); x < Math.min(a.x + a.w, b.x + b.w); x++) if (at(a, x, y) && at(b, x, y)) n++;
  return n;
}

function merged(list: readonly Bits[]): Bits {
  const x = Math.min(...list.map((b) => b.x)), y = Math.min(...list.map((b) => b.y));
  const w = Math.max(...list.map((b) => b.x + b.w)) - x, h = Math.max(...list.map((b) => b.y + b.h)) - y;
  const on = new Uint8Array(w * h);
  let n = 0;
  for (const b of list)
    for (let j = 0; j < b.h; j++)
      for (let i = 0; i < b.w; i++) {
        if (!b.on[j * b.w + i]) continue;
        const k = (j + b.y - y) * w + i + b.x - x;
        if (!on[k]) n++;
        on[k] = 1;
      }
  return { x, y, w, h, on, n };
}

/** Is it one sheet of paper (but for crumbs)? */
function loose(b: Bits): boolean {
  const seen = new Uint8Array(b.on.length);
  let largest = 0;
  for (let s = 0; s < b.on.length; s++) {
    if (!b.on[s] || seen[s]) continue;
    let size = 0;
    const stack = [s];
    seen[s] = 1;
    while (stack.length) {
      const k = stack.pop()!;
      size++;
      const i = k % b.w, j = (k / b.w) | 0;
      for (const [u, v] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1], [i - 1, j - 1], [i + 1, j + 1], [i - 1, j + 1], [i + 1, j - 1]]) {
        const m = v * b.w + u;
        if (u >= 0 && v >= 0 && u < b.w && v < b.h && b.on[m] && !seen[m]) {
          seen[m] = 1;
          stack.push(m);
        }
      }
    }
    largest = Math.max(largest, size);
  }
  return largest < 0.97 * b.n;
}

/** Rows of 1 mm, equal ones joined. x from the middle, v up from the bottom. */
function rectsOf(b: Bits, cx: number): Rect[] {
  const out: Rect[] = [];
  let open = new Map<string, Rect>();
  for (let j = b.h - 1; j >= 0; j--) {
    const v = b.h - 1 - j;
    const next = new Map<string, Rect>();
    let from = -1;
    for (let i = 0; i <= b.w; i++) {
      const s = i < b.w && b.on[j * b.w + i];
      if (s && from < 0) from = i;
      if (!s && from >= 0) {
        const key = `${from},${i}`;
        const had = open.get(key);
        if (had) had.v1 = v + 1;
        const r = had ?? { x0: b.x + from - cx, x1: b.x + i - cx, v0: v, v1: v + 1 };
        if (!had) out.push(r);
        next.set(key, r);
        from = -1;
      }
    }
    open = next;
  }
  return out;
}

/**
 * The things that could stand. A piece that lies mostly on another (or overlaps one of its group) is glued onto it and
 * stands with it; nothing is glued onto the background this way. `cardArea` in mm².
 */
export function unitsOf(members: readonly Member[], cardArea: number, want: Readonly<Record<string, boolean>> = {}): Unit[] {
  const list = members.map((m) => ({ m, b: raster(m.rings) })).filter((x) => x.b.n > 0).sort((a, b) => a.m.z - b.m.z);
  const root = list.map((_, i) => i);
  const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])));
  const big = list.map((x) => x.b.n > 0.35 * cardArea);
  for (let i = 0; i < list.length; i++)
    for (let k = i + 1; k < list.length; k++) {
      if (big[i] || big[k]) continue;
      const o = overlap(list[i].b, list[k].b);
      const together = list[i].m.group !== undefined && list[i].m.group === list[k].m.group;
      if (o && (together || o >= 0.6 * Math.min(list[i].b.n, list[k].b.n))) root[find(k)] = find(i);
    }
  const sets = new Map<number, number[]>();
  list.forEach((_, i) => sets.set(find(i), [...(sets.get(find(i)) ?? []), i]));
  const made = [...sets.values()].map((set) => ({ set, bits: merged(set.map((i) => list[i].b)), low: list[set[0]].m }));
  return made.map(({ set, bits, low }) => {
    const box = { x0: bits.x, y0: bits.y, x1: bits.x + bits.w, y1: bits.y + bits.h };
    const cx = bits.x + bits.w / 2;
    const over = made.filter((o) => o.low.z < low.z && overlap(o.bits, bits) > 4).map((o) => o.low.layerId);
    const piece: PieceIn = { id: low.layerId, cx, w: bits.w, h: bits.h, rects: rectsOf(bits, cx), bottom: box.y1, z: low.z, over, loose: loose(bits), want: want[low.layerId] };
    return { id: low.layerId, members: set.map((i) => list[i].m.layerId), box, piece };
  });
}
