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
import { bounds, chaikin, hasSelfIntersections, rdp, marchingSquares, rasterizeCoverage, sdfFromCoverage, signedArea, type Ring } from '../geometry';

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
}

export const STICKER_OUTLINE_MAX_MM = 10;
/** Liner margin beyond the die-cut (mm). */
export const STICKER_LINER_MARGIN_MM = 1.5;
/** Default sticker (the shop-sticker look of DECISIONS sticker-look: white border, glossy). */
export const DEFAULT_STICKER: StickerAttr = { outlineMm: 1.5, backing: 'white', gloss: 0.8 };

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
  return { outlineMm: o, backing: s.backing, gloss: g, ...(s.liner === true ? { liner: true } : {}) };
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

/** The die-cut border: the cut contour grown by outlineMm (rounded corners). outlineMm 0 returns the contour's own outer. */
export function stickerOutline(contour: readonly Ring[], outlineMm: number): Ring[] {
  return offsetOuter(contour, outlineMm);
}

/** The peel-off backing (liner) polygon: the die-cut outline plus a small margin on every side. */
export function stickerBacking(contour: readonly Ring[], sticker: Pick<StickerAttr, 'outlineMm'>, marginMm = STICKER_LINER_MARGIN_MM): Ring[] {
  return offsetOuter(contour, sticker.outlineMm + Math.max(0, marginMm));
}

export type { Vec2 };
