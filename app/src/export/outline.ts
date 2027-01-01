/**
 * Printing a card that is not simply its rectangle: where to cut, and colour that runs on past the cut. Both are read off the picture of
 * the card itself (see-through where there is no card), so a shape, a hole in it and a piece that sticks out are all one outline. Pure:
 * pixels in, pixels and rings out. outlineDraw.ts puts them on the page.
 */
import type { Film } from './film';
import { marchingSquares } from '../geometry/contour';
import { bounds, pointInRing, pointInRings, rdp, signedArea, type Ring } from '../geometry/polygon';

/** The largest upright box in an outline, for a few lines of words: at least as wide as it is high. */
export function roomIn(rings: readonly Ring[], step = 1.5): { x: number; y: number; w: number; h: number } | null {
  if (!rings.length) return null;
  const b = bounds(rings), nx = Math.floor((b.maxX - b.minX) / step), ny = Math.floor((b.maxY - b.minY) / step), high = new Int32Array(nx);
  let best = 0, at: { x: number; y: number; w: number; h: number } | null = null;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) high[i] = pointInRings(b.minX + (i + 0.5) * step, b.minY + (j + 0.5) * step, rings) ? high[i] + 1 : 0;
    for (let i = 0; i < nx; i++) for (let k = i, h = Infinity; k < nx && (h = Math.min(h, high[k])) > 0; k++) {
      const w = k - i + 1, use = Math.min(h, w);
      if (w * use > best) { best = w * use; at = { x: b.minX + i * step, y: b.minY + (j + 1 - use) * step, w: w * step, h: use * step }; }
    }
  }
  return at;
}

/** RGBA, as a canvas gives it. */
export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** A bit of paper, or a slit, smaller than this (mm²) is not cut out by anybody. */
const CRUMB_MM2 = 1.5;
/** The line may be so far (mm) from the edge of the picture. */
const LINE_MM = 0.03;

/** Where to cut, px of the picture: the outside of every part, and the holes. */
export function cutRings({ data, width, height }: Pixels, pxPerMm: number): Ring[] {
  const alpha = new Uint8Array(width * height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[4 * i + 3];
  return marchingSquares(alpha, width, height, 127.5, { minVertices: 4 })
    .filter((r) => Math.abs(signedArea(r)) > CRUMB_MM2 * pxPerMm * pxPerMm)
    .map((r) => rdp(r, LINE_MM * pxPerMm, true))
    .filter((r) => r.length >= 3);
}

/**
 * Makes paper of what one sees through where it is told that there is some (`films`: export/film.ts), in place: as it looks on white.
 * `white`: the same picture of the card on white paper. The render has such a thing everywhere as it looks lying on this card's colour, beside
 * the card too; from there it is taken as it looks on white, and as strong as it is (`full`: its alpha beside the card).
 * True: there was some.
 */
export function filmOnWhite({ data, width, height }: Pixels, films: readonly Pick<Film, 'ring' | 'least' | 'clear' | 'full'>[], white?: Pixels | null): boolean {
  let some = false;
  for (const { ring, least, clear, full } of films) {
    const b = bounds([ring]), from = clear ? null : white;
    for (let y = Math.max(0, Math.floor(b.minY)); y < Math.min(height, b.maxY); y++) for (let x = Math.max(0, Math.floor(b.minX)); x < Math.min(width, b.maxX); x++) {
      const i = 4 * (y * width + x), a = data[i + 3];
      if (a < least || a === 255 || !pointInRing(x + 0.5, y + 0.5, ring)) continue;
      const light = Math.max(data[i], data[i + 1], data[i + 2]);
      // (less than all of it only at its rim)
      if (from) for (let c = i; c < i + 3; c++) data[c] = 255 + (from.data[c] - 255) * Math.min(1, a / full);
      else for (let c = i; c < i + 3; c++) data[c] = 255 + (((clear ? light : data[c]) - 255) * a) / 255;
      data[i + 3] = 255;
      some = true;
    }
  }
  return some;
}

/** For every pixel the nearest one with `seed`, as its index; -1 = there is none. (Two sweeps over the picture: off by a hair at most.) */
export function nearestSeed(seed: Uint8Array, w: number, h: number): Int32Array {
  // (a frame of one pixel round it, so that no neighbour has to be asked whether it is there)
  const W = w + 2, sx = new Int32Array(W * (h + 2)).fill(-1), sy = new Int32Array(W * (h + 2)), best = new Float64Array(W * (h + 2)).fill(Infinity);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (seed[y * w + x]) {
    const i = (y + 1) * W + x + 1;
    sx[i] = x; sy[i] = y; best[i] = 0;
  }
  const look = (i: number, x: number, y: number, n: number): void => {
    const u = sx[n];
    if (u < 0) return;
    const v = sy[n], dx = u - x, dy = v - y, d = dx * dx + dy * dy;
    if (d < best[i]) { best[i] = d; sx[i] = u; sy[i] = v; }
  };
  for (let y = 0; y < h; y++) {
    const row = (y + 1) * W + 1;
    for (let x = 0, i = row; x < w; x++, i++) if (best[i]) { look(i, x, y, i - 1); look(i, x, y, i - W); look(i, x, y, i - W - 1); look(i, x, y, i - W + 1); }
    for (let x = w - 1, i = row + x; x >= 0; x--, i--) if (best[i]) look(i, x, y, i + 1);
  }
  for (let y = h - 1; y >= 0; y--) {
    const row = (y + 1) * W + 1;
    for (let x = w - 1, i = row + x; x >= 0; x--, i--) if (best[i]) { look(i, x, y, i + 1); look(i, x, y, i + W); look(i, x, y, i + W + 1); look(i, x, y, i + W - 1); }
    for (let x = 0, i = row; x < w; x++, i++) if (best[i]) look(i, x, y, i - 1);
  }
  const at = new Int32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y + 1) * W + x + 1;
    at[y * w + x] = sx[i] < 0 ? -1 : sy[i] * w + sx[i];
  }
  return at;
}

/** The last bit of paper before its edge is lit in its own way: the colour that runs on is taken from so far inside (mm). */
const INSET_MM = 0.4;
const OPAQUE = 250;

/**
 * The picture with its colours run on `reachMm` past every edge, on white, `pad` px larger on all sides: whoever cuts a little beside the
 * line finds colour there, not white paper.
 */
export function runOn({ data, width, height }: Pixels, pad: number, reachMm: number, pxPerMm: number): Pixels {
  const w = width + 2 * pad, h = height + 2 * pad, out = new Uint8ClampedArray(4 * w * h).fill(255);
  const whole = new Uint8Array(w * h), reach = reachMm * pxPerMm, inset = INSET_MM * pxPerMm;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[4 * (y * width + x) + 3] >= OPAQUE) whole[(y + pad) * w + x + pad] = 1;
  const away = (a: number, b: number): number => Math.hypot((a % w) - (b % w), Math.floor(a / w) - Math.floor(b / w));
  // well inside the paper, where there is an inside
  const bare = new Uint8Array(w * h);
  for (let i = 0; i < bare.length; i++) bare[i] = whole[i] ? 0 : 1;
  const edge = nearestSeed(bare, w, h), deep = new Uint8Array(w * h);
  for (let i = 0; i < deep.length; i++) if (whole[i] && (edge[i] < 0 || away(i, edge[i]) >= inset)) deep[i] = 1;
  const paper = nearestSeed(whole, w, h), inner = nearestSeed(deep, w, h);
  for (let i = 0; i < whole.length; i++) {
    let from = i;
    if (!whole[i]) {
      from = paper[i];
      if (from < 0 || away(i, from) > reach) continue;
      const q = inner[from];
      if (q >= 0 && away(from, q) <= 3 * inset) from = q;
    }
    const sx = (from % w) - pad, sy = Math.floor(from / w) - pad, s = 4 * (sy * width + sx);
    out[4 * i] = data[s];
    out[4 * i + 1] = data[s + 1];
    out[4 * i + 2] = data[s + 2];
  }
  return { data: out, width: w, height: h };
}

/** Fills the see-through part of a small picture with what is nearest, in place: a light that goes on past the card's edge. */
export function fillOut({ data, width, height }: Pixels): void {
  const seed = new Uint8Array(width * height);
  for (let i = 0; i < seed.length; i++) seed[i] = data[4 * i + 3] > 24 ? 1 : 0;
  const at = nearestSeed(seed, width, height);
  for (let i = 0; i < seed.length; i++) {
    const s = at[i];
    if (s < 0) continue;
    data[4 * i] = data[4 * s];
    data[4 * i + 1] = data[4 * s + 1];
    data[4 * i + 2] = data[4 * s + 2];
    data[4 * i + 3] = 255;
  }
}
