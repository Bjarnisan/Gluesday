/**
 * Shared types and helpers of the lettering engine (fonts/*). Internal to the fonts area.
 *
 * GLYPH SPACE ("cap units"): origin at the pen position on the baseline, x right, y DOWN,
 * cap top at y = -1. A placed glyph maps glyph space -> layer build px with `mat`.
 */
import type { FillSpec, PieceSource, Raster, Ring, SourceContext } from '../build/types';
import type { LookOverrides, PieceLook, RGB, TextLayer, Vec2 } from '../model/types';
import { getPaperType } from '../model/papers';
import { applyMat, boundsOf, normalizeEvenOdd, rasterizeRings, traceMask, translateRings, type Mat, type Rect } from './geom';

/** Ink profile used for optical kerning: per horizontal band min/max ink x (glyph space). */
export interface InkProfile {
  y0: number;
  y1: number;
  L: Float32Array;
  R: Float32Array;
}

export interface GlyphBox {
  /** Advance in cap units (includes side bearings). */
  advance: number;
  /** Ink bounds in glyph space (cap units), for chips/backings/hit boxes. */
  ink: Rect;
  /** Font-specific payload. */
  data: unknown;
  /** Optional ink profile for optical kerning. */
  profile?: InkProfile;
}

export interface PlacedGlyph {
  /** Code-point index of the character in layer.text, i.e. into `[...text]` (key for letterColors). */
  index: number;
  ch: string;
  /** n-th occurrence of this character in the text (stable jitter seed). */
  occurrence: number;
  line: number;
  word: number;
  /** Visible letter counter (spaces/newlines excluded). */
  letter: number;
  box: GlyphBox;
  /** Glyph space -> layer build px. */
  mat: Mat;
  /** Pen position (layer px) and cap height in px including size jitter. */
  pen: Vec2;
  capPx: number;
  rotation: number;
  color: RGB;
  /** Layout/placement seed (layer.seed based: stays when the cut is redone). */
  seed: number;
  /** Cut seed (look.cut.seed based: changes on "re-cut"). */
  cutSeed: number;
}

export interface LetterEnv {
  layer: TextLayer;
  ctx: SourceContext;
  /** Cap height in build px (before per-letter size jitter). */
  capPx: number;
  /** Build px per mm (canvas px per mm x build scale). */
  pxPerMm: number;
  /** Font look defaults (applied where the layer doesn't override). */
  fontLook: LookOverrides;
  /** Unit vector pointing TOWARDS the light, screen space (y down). */
  lightDir: Vec2;
}

/** Applies `defaults` to `base` only for fields the layer itself does not override. */
export function withDefaults(base: PieceLook, defaults: LookOverrides | undefined, layerLook: LookOverrides): PieceLook {
  if (!defaults) return base;
  const out: PieceLook = { cut: { ...base.cut }, paper: { ...base.paper }, glue: { ...base.glue } };
  for (const sec of ['cut', 'paper', 'glue'] as const) {
    const d = defaults[sec] as Record<string, unknown> | undefined;
    if (!d) continue;
    const lo = (layerLook[sec] ?? {}) as Record<string, unknown>;
    const o = out[sec] as unknown as Record<string, unknown>;
    for (const k of Object.keys(d)) if (lo[k] === undefined && d[k] !== undefined) o[k] = d[k];
  }
  return out;
}

/** Effective look of one piece: ctx.look + font defaults + piece-specific defaults (never over layer overrides). */
export function pieceLook(env: LetterEnv, extra?: LookOverrides): PieceLook {
  let l = withDefaults(env.ctx.look, env.fontLook, env.layer.look);
  if (extra) l = withDefaults(l, extra, env.layer.look);
  return l;
}

export function paperThicknessMm(look: PieceLook): number {
  return look.paper.thicknessMm ?? getPaperType(look.paper.type).thicknessMm;
}

/** Px of empty border kept around every mask. */
export const MASK_PAD = 3;

/**
 * Plain coloured paper is coloured all the way through: wherever the cut strays outside the
 * subject the margin must show the same colour, never a white/paper sliver.
 */
/**
 * Glue for the small pieces of letters built from many narrow strips, folded segments or punched
 * dots. Foam pads only work under pieces wide enough to hide them: these pieces are glued to each
 * other and the layer still floats (its elevation comes from the layer's glue type), so pieces
 * narrower than ~6 mm get a thin, invisible glue-stick bond instead of pads sticking out all round.
 * Other glues are dabbed on sparingly (a crafter doesn't squeeze a blob of PVA under every 3 mm
 * dot), so the per-piece crumbs and squeeze-out don't multiply into a halo of specks.
 */
export function smallPieceGlue(look: PieceLook, widthMm: number): PieceLook {
  if (widthMm >= 6) return look;
  const g = look.glue;
  if (g.type === 'foam-pads') return { ...look, glue: { ...g, type: 'glue-stick', amount: 0.2, mess: 0 } };
  if (g.type === 'none' || g.type === 'tape-corners') return look;
  return { ...look, glue: { ...g, amount: Math.min(g.amount, 0.25), mess: g.mess * 0.15 } };
}

export function lookForFill(look: PieceLook, fill: FillSpec): PieceLook {
  if (fill.kind !== 'color' || look.cut.marginFill === 'source') return look;
  return { ...look, cut: { ...look.cut, marginFill: 'source' } };
}

/**
 * Builds a PieceSource from exact rings in layer build px (even-odd set; rings must not overlap
 * each other except as holes).
 */
export function pieceFromRings(
  key: string,
  rings: Ring[],
  fill: FillSpec,
  look: PieceLook,
  opts: { elevationMm?: number; marginMm?: number; seed: number },
): PieceSource | null {
  const good = rings.filter((r) => r.length >= 3);
  if (!good.length) return null;
  const b = boundsOf(good);
  if (!isFinite(b.x0)) return null;
  const ox = Math.floor(b.x0) - MASK_PAD;
  const oy = Math.floor(b.y0) - MASK_PAD;
  const w = Math.ceil(b.x1) - ox + MASK_PAD;
  const h = Math.ceil(b.y1) - oy + MASK_PAD;
  const local = normalizeEvenOdd(translateRings(good, -ox, -oy));
  const mask = rasterizeRings(local, w, h);
  return {
    key,
    mask,
    outline: local,
    originX: ox,
    originY: oy,
    fill,
    look: lookForFill(look, fill),
    elevationMm: opts.elevationMm ?? 0,
    marginMm: opts.marginMm,
    seed: opts.seed >>> 0,
  };
}

/**
 * Builds a PieceSource from overlapping polygons (union, nonzero): rasterizes all of them and
 * traces the outline. Polygons must all be clockwise (orientCW) except intended holes.
 */
export function pieceFromUnion(
  key: string,
  polys: Ring[],
  fill: FillSpec,
  look: PieceLook,
  opts: { elevationMm?: number; marginMm?: number; seed: number },
): PieceSource | null {
  const u = unionMask(polys);
  if (!u) return null;
  const outline = traceMask(u.mask, 127.5, 0.3);
  if (!outline.length) return null;
  return {
    key,
    mask: u.mask,
    outline,
    originX: u.ox,
    originY: u.oy,
    fill,
    look: lookForFill(look, fill),
    elevationMm: opts.elevationMm ?? 0,
    marginMm: opts.marginMm,
    seed: opts.seed >>> 0,
  };
}

/** Rasterizes polygons (layer px) into a padded mask. */
export function unionMask(polys: Ring[], extraPad = 0): { mask: Raster; ox: number; oy: number } | null {
  const good = polys.filter((r) => r.length >= 3);
  if (!good.length) return null;
  const b = boundsOf(good);
  if (!isFinite(b.x0)) return null;
  const pad = MASK_PAD + Math.ceil(extraPad);
  const ox = Math.floor(b.x0) - pad;
  const oy = Math.floor(b.y0) - pad;
  const w = Math.ceil(b.x1) - ox + pad;
  const h = Math.ceil(b.y1) - oy + pad;
  return { mask: rasterizeRings(good, w, h, ox, oy), ox, oy };
}

/** Builds a PieceSource from a mask already in layer px (origin ox, oy). Traces the outline. */
export function pieceFromMask(
  key: string,
  mask: Raster,
  ox: number,
  oy: number,
  fill: FillSpec,
  look: PieceLook,
  opts: { elevationMm?: number; marginMm?: number; seed: number },
): PieceSource | null {
  const outline = traceMask(mask, 127.5, 0.3);
  if (!outline.length) return null;
  return { key, mask, outline, originX: ox, originY: oy, fill, look: lookForFill(look, fill), elevationMm: opts.elevationMm ?? 0, marginMm: opts.marginMm, seed: opts.seed >>> 0 };
}

export function mapPts(m: Mat, pts: Vec2[]): Vec2[] {
  return pts.map((p) => applyMat(m, p));
}

// ---------------------------------------------------------------------------------------------
// Colour helpers
// ---------------------------------------------------------------------------------------------

export function parseHex(c: string): [number, number, number] {
  let s = c.trim().replace('#', '');
  if (s.length === 3) s = s.split('').map((x) => x + x).join('');
  const n = parseInt(s.slice(0, 6), 16);
  if (!isFinite(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function toHex([r, g, b]: [number, number, number]): RGB {
  const h = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

/** Relative luminance 0..1 (sRGB, approximate). */
export function luminance(c: RGB): number {
  const [r, g, b] = parseHex(c).map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: RGB, b: RGB): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function mix(a: RGB, b: RGB, t: number): RGB {
  const A = parseHex(a);
  const B = parseHex(b);
  return toHex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
}

/** Multiplies brightness (k < 1 darker, k > 1 lighter towards white). */
export function shade(c: RGB, k: number): RGB {
  if (k >= 1) return mix(c, '#ffffff', Math.min(1, k - 1));
  const [r, g, b] = parseHex(c);
  return toHex([r * k, g * k, b * k]);
}

export function colorDistance(a: RGB, b: RGB): number {
  const A = parseHex(a);
  const B = parseHex(b);
  return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) / 441.7;
}
