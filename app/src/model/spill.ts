/**
 * What spilt cocoa left on a thing (the card, or one layer): a small grid in the thing's OWN coordinates, so it goes where
 * the thing goes (as fire's, model/burn.ts). Card: canvas px. Layer: layer-local units = canvas px at scale 1.
 * Seven channels per cell, 0..255. Pure: no DOM.
 */
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';

export interface SpillMap {
  v: 1;
  /** Local position of the grid's first corner, and the side of one cell. */
  x0: number;
  y0: number;
  cell: number;
  w: number;
  h: number;
  /** The channels after each other, each cell as the step from the one before, deflated, base64. */
  data: string;
}

/** brown = cocoa left in the paper; tide = the dark outline; wet = how wet it has been (cockling); pill = rubbed fibres. */
export const CHANNELS = ['brown', 'tide', 'wet', 'pill', 'red', 'green', 'blue'] as const;
export type Channel = (typeof CHANNELS)[number];
/** Value in the sim -> byte. */
export const SCALE: Record<Channel, number> = { brown: 90, tide: 180, wet: 255, pill: 255, red: 110, green: 110, blue: 110 };

export interface SpillGrid {
  x0: number;
  y0: number;
  cell: number;
  w: number;
  h: number;
  /** CHANNELS.length planes of w x h bytes, one after the other. */
  bytes: Uint8Array;
}

export const emptySpill = (x0: number, y0: number, cell: number, w: number, h: number): SpillGrid => ({ x0, y0, cell, w, h, bytes: new Uint8Array(w * h * CHANNELS.length) });

export function encodeSpill(g: SpillGrid): SpillMap {
  const d = new Uint8Array(g.bytes.length);
  for (let i = 0, last = 0; i < d.length; i++) {
    d[i] = g.bytes[i] - last;
    last = g.bytes[i];
  }
  return { v: 1, x0: g.x0, y0: g.y0, cell: g.cell, w: g.w, h: g.h, data: btoa(strFromU8(deflateSync(d, { level: 6 }), true)) };
}

const decoded = new WeakMap<SpillMap, SpillGrid>();

function read(m: SpillMap): SpillGrid | null {
  const n = m.w * m.h * CHANNELS.length;
  try {
    // (a fixed buffer: a file cannot make it grow past what its size says; one byte spare tells a longer stream)
    const d = inflateSync(strToU8(atob(m.data), true), { out: new Uint8Array(n + 1) });
    if (d.length !== n) return null;
    const g = emptySpill(m.x0, m.y0, m.cell, m.w, m.h);
    for (let i = 0, v = 0; i < n; i++) g.bytes[i] = v = (v + d[i]) & 255;
    return g;
  } catch {
    return null;
  }
}

export function decodeSpill(m: SpillMap): SpillGrid {
  let g = decoded.get(m);
  if (!g) decoded.set(m, (g = read(m) ?? emptySpill(m.x0, m.y0, m.cell, m.w, m.h)));
  return g;
}

/** A map read from a file: kept only if it is whole, of this version and of a sane size. */
export function normalizeSpill(v: unknown): SpillMap | undefined {
  if (typeof v !== 'object' || v === null) return undefined;
  const m = v as Record<string, unknown>;
  const n = (k: string): number => (typeof m[k] === 'number' && Number.isFinite(m[k]) ? (m[k] as number) : NaN);
  const x0 = n('x0'), y0 = n('y0'), cell = n('cell'), w = n('w'), h = n('h');
  if (m.v !== 1 || typeof m.data !== 'string' || !(cell > 0) || Number.isNaN(x0) || Number.isNaN(y0)) return undefined;
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w * h > 1_000_000) return undefined;
  const map: SpillMap = { v: 1, x0, y0, cell, w, h, data: m.data };
  const g = read(map);
  if (!g) return undefined;
  decoded.set(map, g);
  return map;
}

/** One channel at (x, y) in the thing's coordinates, bilinear, 0..255; 0 outside. `plane` = the channel's place. */
export function sampleSpill(g: SpillGrid, plane: number, x: number, y: number): number {
  const u = (x - g.x0) / g.cell - 0.5, v = (y - g.y0) / g.cell - 0.5;
  const i = Math.floor(u), j = Math.floor(v);
  if (i < -1 || j < -1 || i >= g.w || j >= g.h) return 0;
  const s = u - i, t = v - j, o = plane * g.w * g.h;
  const at = (a: number, b: number): number => (a < 0 || b < 0 || a >= g.w || b >= g.h ? 0 : g.bytes[o + b * g.w + a]);
  return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
}

/** Is there a stain anywhere on the open card? What a clean card is asked, and nothing else. */
export const hasSpill = (p: { spill?: SpillMap; layers: readonly { spill?: SpillMap }[] }): boolean => !!p.spill || p.layers.some((l) => l.spill);
