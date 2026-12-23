/**
 * What fire left on a thing (the card, or one layer): a small grid in the thing's OWN coordinates, so it goes where the
 * thing goes. Card: canvas px. Layer: layer-local units = canvas px at scale 1 (build px / buildScale).
 * Three channels per cell, 0..255: scorch (how brown), gone (burnt away), melt (wax and glue ran). Pure: no DOM.
 */

export interface BurnMap {
  v: 1;
  /** Local position of the grid's first corner, and the side of one cell. */
  x0: number;
  y0: number;
  cell: number;
  w: number;
  h: number;
  /** The three channels after each other, run-length coded (count, value), base64. */
  data: string;
}

export interface BurnGrid {
  x0: number;
  y0: number;
  cell: number;
  w: number;
  h: number;
  scorch: Uint8Array;
  gone: Uint8Array;
  melt: Uint8Array;
}

export const emptyGrid = (x0: number, y0: number, cell: number, w: number, h: number): BurnGrid => ({
  x0, y0, cell, w, h, scorch: new Uint8Array(w * h), gone: new Uint8Array(w * h), melt: new Uint8Array(w * h),
});

export function encodeBurn(g: BurnGrid): BurnMap {
  const out: number[] = [];
  for (const ch of [g.scorch, g.gone, g.melt]) {
    for (let i = 0; i < ch.length; ) {
      const v = ch[i];
      let n = 1;
      while (n < 255 && i + n < ch.length && ch[i + n] === v) n++;
      out.push(n, v);
      i += n;
    }
  }
  let s = '';
  for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode(...out.slice(i, i + 0x8000));
  return { v: 1, x0: g.x0, y0: g.y0, cell: g.cell, w: g.w, h: g.h, data: btoa(s) };
}

const decoded = new WeakMap<BurnMap, BurnGrid>();

export function decodeBurn(m: BurnMap): BurnGrid {
  const hit = decoded.get(m);
  if (hit) return hit;
  const g = emptyGrid(m.x0, m.y0, m.cell, m.w, m.h);
  const s = atob(m.data);
  const n = m.w * m.h;
  let at = 0;
  for (let i = 0; i + 1 < s.length; i += 2) {
    const count = s.charCodeAt(i), v = s.charCodeAt(i + 1);
    for (let k = 0; k < count && at < n * 3; k++, at++) {
      (at < n ? g.scorch : at < 2 * n ? g.gone : g.melt)[at % n] = v;
    }
  }
  decoded.set(m, g);
  return g;
}

/** A map read from a file: kept only if it is whole and of a sane size. */
export function normalizeBurn(v: unknown): BurnMap | undefined {
  const m = v as Partial<BurnMap> | null;
  if (!m || typeof m !== 'object' || m.v !== 1 || typeof m.data !== 'string') return undefined;
  const nums = [m.x0, m.y0, m.cell, m.w, m.h];
  if (!nums.every((x) => typeof x === 'number' && Number.isFinite(x))) return undefined;
  if (!(m.cell! > 0) || !Number.isInteger(m.w) || !Number.isInteger(m.h) || m.w! < 1 || m.h! < 1 || m.w! * m.h! > 4_000_000) return undefined;
  // (the runs must decode and fill the three channels exactly, as encodeBurn writes them: else every draw would throw)
  let s: string;
  try {
    s = atob(m.data);
  } catch {
    return undefined;
  }
  let cells = 0;
  for (let i = 0; i < s.length; i += 2) cells += s.charCodeAt(i);
  if (s.length % 2 || cells !== 3 * m.w! * m.h!) return undefined;
  return { v: 1, x0: m.x0!, y0: m.y0!, cell: m.cell!, w: m.w!, h: m.h!, data: m.data };
}

/** Bilinear value 0..1 of one channel at a local point; 0 outside the grid. */
export function sampleBurn(g: BurnGrid, ch: Uint8Array, x: number, y: number): number {
  const fx = (x - g.x0) / g.cell - 0.5, fy = (y - g.y0) / g.cell - 0.5;
  const ix = Math.floor(fx), iy = Math.floor(fy);
  if (ix < -1 || iy < -1 || ix >= g.w || iy >= g.h) return 0;
  const tx = fx - ix, ty = fy - iy;
  const at = (i: number, j: number): number => (i < 0 || j < 0 || i >= g.w || j >= g.h ? 0 : ch[j * g.w + i]);
  const top = at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx;
  const bottom = at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx;
  return (top * (1 - ty) + bottom * ty) / 255;
}

/** A card face mirrored for the other side of the same sheet (size = the card's, in its px). */
export function mirrorBurn(m: BurnMap, size: number, axis: 'x' | 'y'): BurnMap {
  const g = decodeBurn(m);
  const out = emptyGrid(axis === 'x' ? size - (g.x0 + g.w * g.cell) : g.x0, axis === 'y' ? size - (g.y0 + g.h * g.cell) : g.y0, g.cell, g.w, g.h);
  for (let y = 0; y < g.h; y++)
    for (let x = 0; x < g.w; x++) {
      const i = y * g.w + x, j = (axis === 'y' ? g.h - 1 - y : y) * g.w + (axis === 'x' ? g.w - 1 - x : x);
      out.scorch[j] = g.scorch[i];
      out.gone[j] = g.gone[i];
      out.melt[j] = g.melt[i];
    }
  return encodeBurn(out);
}

/** Does this map open a hole anywhere? */
export function hasHoles(map: BurnMap | undefined): boolean {
  return !!map && decodeBurn(map).gone.some((v) => v > 96);
}

/** A card burnt right away: what a renderer shows with it is only what lies under the card. */
export function allGone(widthPx: number, heightPx: number): BurnMap {
  const g = emptyGrid(0, 0, Math.max(widthPx, heightPx) / 4, 4, 4);
  g.gone.fill(255);
  return encodeBurn(g);
}
