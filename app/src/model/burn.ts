/**
 * What fire left on a thing (the card, or one layer): a small grid in the thing's OWN coordinates, so it goes where the
 * thing goes. Card: canvas px. Layer: layer-local units = canvas px at scale 1 (build px / buildScale).
 * Three channels per cell, 0..255: scorch (how brown), gone (burnt away), melt (wax and glue ran). Pure: no DOM.
 */
import { dropCrumbs, ragAt, widened } from '../burn/rag';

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
  /** The edge of its holes is as ragged as it will be. Absent (saved by 1.0.0, which drew the teeth over a plain edge): it gets them when it is read. */
  edge?: 1;
  /** Glued paper that burned through with the card under it (burn/meet.ts): its brown round a hole is narrow (build/burnPiece.ts). Absent: as drawn before. */
  met?: 1;
  /** Never in a file: the marks alone. Its holes are char, and what is round them is coloured as round a hole (three/render/flat.ts). */
  filled?: true;
  /** Never in a file: holes were poked through the card too (holes/drawn.ts), and this map has them in it. `fire`: what fire alone did. */
  pokes?: import('./pokes').Pokes;
  fire?: BurnMap | null;
}

/** What fire did, without the holes that were poked. */
export const fireOf = (m: BurnMap | undefined): BurnMap | undefined => (m?.pokes ? (m.fire ?? undefined) : m);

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
  return { v: 1, x0: g.x0, y0: g.y0, cell: g.cell, w: g.w, h: g.h, data: btoa(s), edge: 1 };
}

/** A cell of 1.0.0 was 0.5 mm on a card up to A6 and 0.83 mm on A4 (the map does not say which). */
const OLD_CELL_MM = 0.6, OLD_CRUMB_MM2 = 3;
/**
 * A map of 1.0.0 with the ragged edge that a new one has, twice as fine. The two faces of a leaf have mirrored maps, and must keep one hole: so the teeth
 * are mirrored about the middle of the map, both ways, and fade out there.
 */
function withTeeth(g: BurnGrid): BurnGrid {
  if (!g.gone.some((v) => v > 96) || g.gone.every((v) => v > 96)) return g;
  const out = emptyGrid(g.x0, g.y0, g.cell / 2, 2 * g.w, 2 * g.h), rag = [0, 0, 0, 0], mm = OLD_CELL_MM / 2;
  // (the teeth reach less than 5 cells: farther from every mark there is nothing to read)
  const busy = widened(g.gone.map((v, k) => (v || g.scorch[k] || g.melt[k] ? 1 : 0)), g.w, g.h, 6);
  for (let j = 0; j < out.h; j++)
    for (let i = 0; i < out.w; i++) {
      if (!busy[(j >> 1) * g.w + (i >> 1)]) continue;
      const k = j * out.w + i, x = g.x0 + (i + 0.5) * out.cell, y = g.y0 + (j + 0.5) * out.cell;
      out.scorch[k] = Math.round(255 * sampleBurn(g, g.scorch, x, y));
      out.melt[k] = Math.round(255 * sampleBurn(g, g.melt, x, y));
      const X = (i + 0.5) * mm, Y = (j + 0.5) * mm, toX = (out.w * mm) / 2 - X, toY = (out.h * mm) / 2 - Y, side = (v: number): number => Math.max(-1, Math.min(1, v / 3));
      ragAt(Math.min(X, X + 2 * toX), Math.min(Y, Y + 2 * toY), rag);
      out.gone[k] = Math.round(255 * sampleBurn(g, g.gone, x + ((side(toX) * rag[0]) / mm) * out.cell, y + ((side(toY) * rag[1]) / mm) * out.cell));
    }
  dropCrumbs(out.gone, out.w, out.h, OLD_CRUMB_MM2 / mm ** 2);
  return out;
}

const decoded = new WeakMap<BurnMap, BurnGrid>();
/** A map whose grid is known already. */
export const keepDecoded = (m: BurnMap, g: BurnGrid): void => void decoded.set(m, g);

export function decodeBurn(m: BurnMap): BurnGrid {
  const hit = decoded.get(m);
  if (hit) return hit;
  let g = emptyGrid(m.x0, m.y0, m.cell, m.w, m.h);
  const s = atob(m.data);
  const n = m.w * m.h;
  let at = 0;
  for (let i = 0; i + 1 < s.length; i += 2) {
    const count = s.charCodeAt(i), v = s.charCodeAt(i + 1);
    for (let k = 0; k < count && at < n * 3; k++, at++) {
      (at < n ? g.scorch : at < 2 * n ? g.gone : g.melt)[at % n] = v;
    }
  }
  if (!m.edge) g = withTeeth(g);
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
  return { v: 1, x0: m.x0!, y0: m.y0!, cell: m.cell!, w: m.w!, h: m.h!, data: m.data, ...(m.edge === 1 ? { edge: 1 as const } : {}), ...(m.met === 1 ? { met: 1 as const } : {}) };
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
  const map = encodeBurn(out);
  keepDecoded(map, out);
  return map;
}

/** Does this map open a hole anywhere? */
export function hasHoles(map: BurnMap | undefined): boolean {
  if (!map || map.filled) return false;
  if (map.pokes) return true;
  // (asked for every picture that is drawn)
  let is = holed.get(map);
  if (is === undefined) holed.set(map, (is = decodeBurn(map).gone.some((v) => v > 96)));
  return is;
}
const holed = new WeakMap<BurnMap, boolean>();

/** A card burnt right away: what a renderer shows with it is only what lies under the card. */
export function allGone(widthPx: number, heightPx: number): BurnMap {
  const g = emptyGrid(0, 0, Math.max(widthPx, heightPx) / 4, 4, 4);
  g.gone.fill(255);
  return encodeBurn(g);
}
