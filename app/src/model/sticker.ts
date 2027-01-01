/**
 * Sticker foundation (pure data + geometry, no UI, no shaders). A sticker is an optional layer attribute on image and shape
 * layers: the piece is printed on vinyl and die-cut a little outside its own cut contour. Absent = not a sticker, so a project
 * without it is byte-identical to one written before it existed.
 *
 * stickerOutline: the die-cut border (the cut contour grown by outlineMm). Built from a signed distance field, so the border
 * is a true Euclidean offset: constant width everywhere, rounded at convex corners, never self-intersecting. stickerBacking:
 * the peel-off liner, a little wider than the die-cut.
 */
import type { Vec2 } from './types';
import { bounds, chaikin, hasSelfIntersections, rdp, resample, marchingSquares, rasterizeCoverage, sdfFromCoverage, signedArea, smoothRing, type Ring } from '../geometry';

export type StickerBacking = 'white' | 'clear';

export interface StickerAttr {
  /** Width (mm) of the die-cut border around the cut contour; 0 = cut exactly on the contour. */
  outlineMm: number;
  /** Colour of the border material: opaque white vinyl or clear film. */
  backing: StickerBacking;
  /** Surface gloss 0..1 (matte vinyl .. glossy laminate). */
  gloss: number;
  /** Show the peel-off backing sheet (liner) behind the die-cut; absent / false = no liner (byte-identical to before it existed). */
  liner?: boolean;
  /**
   * The look. Absent = as in 1.0.0 (the border follows every point of the outline, glued like paper). 2 = a die-cut rim
   * that is smooth and joins what lies close, its own adhesive, and air under it where the hand was clumsy. 3 = that, and in 3D paper
   * an even sheen over the whole of it, for it lies flat on its paper (2: the waves of a loose photo print, in patches). New stickers only.
   */
  v?: 2 | 3;
}

export const STICKER_OUTLINE_MAX_MM = 10;
/** Liner margin beyond the die-cut (mm). */
export const STICKER_LINER_MARGIN_MM = 1.5;
/** Default sticker (the shop-sticker look of DECISIONS sticker-look: white border, glossy). */
export const DEFAULT_STICKER: StickerAttr = { outlineMm: 2.5, backing: 'white', gloss: 0.7, v: 3 };

/** Whether a layer kind may carry the sticker attribute. */
export function canBeSticker(kind: string): boolean {
  return kind === 'image' || kind === 'shape' || kind === 'text';
}

/** Validates an untrusted value; returns a clean StickerAttr or undefined (drop the key). */
export function normalizeSticker(v: unknown): StickerAttr | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const s = v as Record<string, unknown>;
  const o = s.outlineMm;
  if (typeof o !== 'number' || !Number.isFinite(o) || o < 0 || o > STICKER_OUTLINE_MAX_MM) return undefined;
  if (s.backing !== 'white' && s.backing !== 'clear') return undefined;
  const g = s.gloss;
  if (typeof g !== 'number' || !Number.isFinite(g) || g < 0 || g > 1) return undefined;
  // liner: kept only when true (false / junk = absent, so an old project round-trips unchanged)
  return { outlineMm: o, backing: s.backing, gloss: g, ...(s.liner === true ? { liner: true } : {}), ...(s.v === 2 || s.v === 3 ? { v: s.v } : {}) };
}

/** Grid cell (mm) for the offset field: fine enough for the width, capped so big cards stay cheap. */
function cellFor(w: number, h: number, d: number): number {
  const fine = Math.max(0.02, Math.min(0.1, d / 10));
  return Math.max(fine, Math.max(w, h) / 1500);
}

/**
 * The outer boundary of `rings` grown by `distMm`, in the rings' own coordinates (mm). Holes are filled (a die-cut border
 * has none). Returned rings have positive signed area. Deterministic.
 */
export function offsetOuter(rings: readonly Ring[], distMm: number): Ring[] {
  const src = rings.filter((r) => r.length >= 3);
  if (!src.length) return [];
  const b = bounds(src);
  const d = Math.max(0, distMm);
  const cell = cellFor(b.maxX - b.minX, b.maxY - b.minY, d);
  const pad = d + 3 * cell;
  const x0 = b.minX - pad;
  const y0 = b.minY - pad;
  const w = Math.ceil((b.maxX - b.minX + 2 * pad) / cell) + 1;
  const h = Math.ceil((b.maxY - b.minY + 2 * pad) / cell) + 1;
  const cov = rasterizeCoverage(src, w, h, x0, y0, 1 / cell);
  const sdf = sdfFromCoverage(cov, w, h);
  const out = marchingSquares(sdf, w, h, -d / cell, { ox: x0 + 0.5 * cell, oy: y0 + 0.5 * cell, cell });
  // the traced iso-line follows the grid: thin it (RDP) then round the tiny steps off (one Chaikin pass) so no stair shows at zoom
  const smooth = out.map((r) => (r.length >= 8 ? chaikin(rdp(r, cell * 0.3), 1) : r));
  return smooth.filter((r) => signedArea(r) > 0 && !hasSelfIntersections(r));
}

/** How far a gap or a notch is bridged by the die (mm), beyond the border itself; and how much the die's line is eased. */
const RIM_CLOSE_MM = 2;
const RIM_EASE_MM = 0.9;

/** `rings` shrunk by `distMm` (rings from offsetOuter, at least that much inside them). */
function shrink(rings: readonly Ring[], distMm: number): Ring[] {
  const b = bounds(rings);
  const cell = cellFor(b.maxX - b.minX, b.maxY - b.minY, distMm);
  const x0 = b.minX - 3 * cell, y0 = b.minY - 3 * cell;
  const w = Math.ceil((b.maxX - b.minX) / cell) + 7, h = Math.ceil((b.maxY - b.minY) / cell) + 7;
  const sdf = sdfFromCoverage(rasterizeCoverage(rings, w, h, x0, y0, 1 / cell), w, h);
  return marchingSquares(sdf, w, h, distMm / cell, { ox: x0 + 0.5 * cell, oy: y0 + 0.5 * cell, cell }).filter((r) => signedArea(r) > 0);
}

/**
 * The line a die cuts round a picture (v 2): the border, a little generous. Narrow notches and small gaps between parts are
 * bridged (grown further and shrunk back), holes are filled, parts far apart each keep their own, and the line is eased so
 * that it has no points or steps. Never inside the contour grown by half the border.
 */
export function stickerRim(contour: readonly Ring[], outlineMm: number): Ring[] {
  const close = Math.min(RIM_CLOSE_MM, outlineMm);
  if (!(close > 0)) return offsetOuter(contour, outlineMm);
  const closed = shrink(offsetOuter(contour, outlineMm + close), close);
  const ease = Math.min(RIM_EASE_MM, 0.4 * outlineMm);
  return closed
    .map((r) => (r.length >= 8 ? rdp(smoothRing(resample(r, 0.3), ease, 0.3), 0.03) : r))
    .filter((r) => r.length >= 3 && !hasSelfIntersections(r));
}

/** The die-cut border: the cut contour grown by outlineMm (rounded corners). outlineMm 0 returns the contour's own outer. */
export function stickerOutline(contour: readonly Ring[], outlineMm: number): Ring[] {
  return offsetOuter(contour, outlineMm);
}

/** The peel-off backing (liner) polygon: the die-cut outline plus a small margin on every side. */
export function stickerBacking(contour: readonly Ring[], sticker: Pick<StickerAttr, 'outlineMm'>, marginMm = STICKER_LINER_MARGIN_MM): Ring[] {
  return offsetOuter(contour, sticker.outlineMm + Math.max(0, marginMm));
}

export type { Vec2 };
