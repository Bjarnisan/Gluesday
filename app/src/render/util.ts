/** Small helpers shared by the render passes. OWNER: renderer agent. */
import type { Mat3 } from './glkit';
import type { CutParams, CutToolId, GlueTypeId, PrintModeId } from '../model/types';
import type { PaperPatternKind } from '../model/papers';

export function hexToRgb(hex: string): [number, number, number] {
  const h = (hex || '#000000').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  if (!isFinite(n)) return [0, 0, 0];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Uniform scale of an affine (sqrt |det|). */
export function matScale(m: Mat3): number {
  return Math.sqrt(Math.abs(m[0] * m[4] - m[1] * m[3])) || 1;
}

/** Linear part of an affine divided by its uniform scale (rotation, possibly with reflection), column-major mat2. */
export function matRot(m: Mat3): Float32Array {
  const s = matScale(m);
  return new Float32Array([m[0] / s, m[1] / s, m[3] / s, m[4] / s]);
}

/** Integer ids used by the shaders. */
export const TOOL_ID: Record<CutToolId | 'clean', number> = {
  scissors: 0,
  knife: 1,
  torn: 2,
  burned: 3,
  folded: 4,
  pinking: 5,
  deckle: 6,
  laser: 7,
  clean: 8,
};

export const PRINT_ID: Record<Exclude<PrintModeId, 'auto'>, number> = {
  none: 0,
  photo: 1,
  inkjet: 2,
  halftone: 3,
  newsprint: 4,
  photocopy: 5,
  riso: 6,
  posterize: 7,
  silhouette: 8, // nothing printed: plain paper (colour, texture, edges) cut to the outline
};

/**
 * How much a wet glue film raises the sheet's transmittance where it soaked in (u_glueT; x amount, x ink
 * absorption in the renderer). Only visible on transmitting sheets (T >= 0.18).
 */
export const GLUE_TRANSLUCENCY: Record<GlueTypeId, number> = {
  stitched: 0,
  none: 0,
  'glue-stick': 0.25,
  pva: 0.6,
  'rubber-cement': 0.35,
  spray: 0.1,
  'glitter-glue': 0.5,
  'hot-glue': 0,
  'foam-pads': 0,
  'tape-corners': 0,
};

/** Analytic sheet patterns (shaders/paper.ts paperPattern, u_pattern.x). */
export const PATTERN_ID: Record<PaperPatternKind, number> = { laid: 1, ribbed: 2, linen: 3, wire: 4 };

/**
 * paperPattern's per-kind parameters: every kind is two cosine ridge sets across grain x / y.
 * shape: ridge amplitude x, y; frequency multiplier x, y (of 2 pi / pitch). warp: phase wobble
 * amplitude (rad) of the x / y set, and its frequency (1/mm) along y / along x.
 *  laid: ridges across the grain (+ chain lines, shader); ribbed: along it, wavering;
 *  linen: two crossed wavering sets; wire: cos(a) cos(b) twill = two sets at sqrt(2).
 */
export const PATTERN_SHAPE: Record<PaperPatternKind, { shape: [number, number, number, number]; warp: [number, number, number, number] }> = {
  laid: { shape: [1, 0, 1, 1], warp: [0, 0, 0, 0] },
  ribbed: { shape: [0, 1, 1, 1], warp: [0, 0.12 * 2 * Math.PI, 0, 0.21] },
  linen: { shape: [Math.SQRT1_2, Math.SQRT1_2, 1, 1.07], warp: [1.3, 1.3, 0.37, 0.29] },
  wire: { shape: [0.5, 0.5, Math.SQRT2, Math.SQRT2], warp: [0, 0, 0, 0] },
};

/**
 * The flat colour the rasterizer fills a piece's margin (outside the subject mask) with, sRGB 0..1,
 * or null when the margin shows the source picture itself. Mirrors build/rasterize.ts buildAlbedo +
 * whiteFor (keep in sync): the albedo there is margin + (picture - margin) * mask, which lets the
 * posterize print un-mix the margin out of its blurred picture samples.
 */
export function marginFillRgb(
  marginFill: CutParams['marginFill'] | undefined,
  paperColor: string,
  paper: { coreColor: string; dyedThrough?: boolean },
): [number, number, number] | null {
  if (marginFill === 'paper') return hexToRgb(paperColor);
  if (marginFill !== 'white') return null;
  const c = hexToRgb(paper.dyedThrough ? '#f7f5ef' : paper.coreColor);
  return (c[0] + c[1] + c[2]) / 3 < 200 / 255 ? [247 / 255, 245 / 255, 239 / 255] : c;
}

/** Small deterministic hash -> [0,1). */
export function hash01(...parts: (number | string)[]): number {
  let h = 2166136261 >>> 0;
  for (const p of parts) {
    const s = String(p);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995) >>> 0;
  }
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export function clamp(x: number, a: number, b: number): number {
  return x < a ? a : x > b ? b : x;
}
