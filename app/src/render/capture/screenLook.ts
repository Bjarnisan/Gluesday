/**
 * The VHS and CRT screen looks of the card composite (shaders/screenLook.ts). Pure: the capture's own numbers become the
 * uniforms of the look program. The default output never sees them: every other capture mode (and a project whose mode is
 * vhs / crt but whose look is not asked for) draws with the plain render-present programs, bit for bit as before.
 *
 *   kind 0 none | 1 VHS | 2 CRT | 3 90s computer art | 4 Studio render | 5 old photo (the last three: screenLookOther.ts)
 *   VHS  a = (colourBleed, wear, tracking, desaturation)            lines = 480 (NTSC) / 576 (PAL) per frame height
 *   CRT  a = (scanlines, mask, curvature, glow)  b = (vignette, reflections, 0, 0)   lines = crtLines (240 / 288 / 480 / 600)
 */
import { RETRO_LONG_PX, crtLines } from '../../model/capture';
import type { CaptureSettings, RetroPalette } from '../../model/types';
import { NO_OSD, osdFor, stampCornerCode, type Osd } from './osd';

export type ScreenLookKind = 0 | 1 | 2 | 3 | 4 | 5;
/** Palette ids of retroQuant (shaders/screenLookOther.ts). */
export const RETRO_PALETTE_ID: Record<RetroPalette, number> = {
  adaptive: 0, system256: 1, web216: 2, desktop16: 3, classic16: 4, paintbox28: 5, mono: 6, paper: 7, console: 8, shades4: 9,
};
const DITHER_ID = { none: 0, ordered: 1, diffusion: 2 } as const;
const PROCESS_ID = { sepia: 0, cyanotype: 1, tintype: 2 } as const;
const rgbOf = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
export type Vec4 = [number, number, number, number];
export interface ScreenLook {
  kind: ScreenLookKind;
  a: Vec4;
  b: Vec4;
  /** Raster lines over the frame height (scan phase of the wobble, the scan lines and the phosphor triads). */
  lines: number;
  /** The on-screen display (PLAY marker, date stamp) as a small bitmap; empty for a look that prints none. */
  osd: Osd;
  /** Stamp placement: [corner code (stampCornerCode), size scale]. */
  osdPlace: [number, number];
  /** The viewport may drift the tracking band over time (VHS 'Animate'). Exports ignore it: their time is 0. */
  animate: boolean;
}

export const NO_LOOK: ScreenLook = { kind: 0, a: [0, 0, 0, 0], b: [0, 0, 0, 0], lines: 480, osd: NO_OSD, osdPlace: [0, 1], animate: false };

/**
 * The clock the look shaders read (seconds). 0 unless the look animates, so a still look and every export are
 * deterministic; wrapped so the float keeps its precision in a long session.
 */
export function lookTimeFor(look: ScreenLook, nowMs: number): number {
  return look.animate && Number.isFinite(nowMs) ? (nowMs / 1000) % 3600 : 0;
}

const c01 = (x: number): number => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0);

/** The look a capture asks of the card composite (kind 0 for every mode but VHS and CRT). */
export function screenLookFor(c: CaptureSettings): ScreenLook {
  if (c.mode === 'vhs') {
    const v = c.vhs;
    return {
      kind: 1,
      a: [c01(v.colourBleed), c01(v.wear), c01(v.tracking), 0.1 + 0.18 * c01(v.wear)],
      b: [0, 0, 0, v.recOsd ? (osdFor(c).play?.w ?? 0) : 0],
      lines: v.system === 'pal' ? 576 : 480,
      osd: osdFor(c),
      // (a minus size tells the shader and osdRect: by the 4:3 picture, stampFit)
      osdPlace: [stampCornerCode(v.stampCorner), v.stampFit ? -v.stampScale : v.stampScale],
      animate: v.animate,
    };
  }
  if (c.mode === 'crt') {
    const k = c.crt;
    const curv = c01(k.curvature);
    return {
      kind: 2,
      a: [c01(k.scanlines), c01(k.mask), curv, c01(k.glow)],
      b: [0.2 + 0.35 * curv, c01(k.reflections), 0, k.signal === 'vhs' && c.vhs.recOsd ? (osdFor(c).play?.w ?? 0) : 0],
      lines: crtLines(k, c.vhs.system),
      osd: osdFor(c),
      osdPlace: [stampCornerCode(c.vhs.stampCorner), c.vhs.stampFit ? -c.vhs.stampScale : c.vhs.stampScale],
      animate: false,
    };
  }
  if (c.mode === 'retro') {
    const r = c.retro;
    const tier = r.resolution === 'low' ? 0 : r.resolution === 'medium' ? 1 : 2;
    const tall = r.pixelShape === 'tall' && tier === 0 && r.variant !== 'onebit' && r.variant !== 'pixel';
    const outlines = r.outlines && (r.variant === 'paint' || r.variant === 'pixel');
    return {
      ...NO_LOOK,
      kind: 3,
      a: [RETRO_PALETTE_ID[r.palette], DITHER_ID[r.dither], c01(r.ditherAmount), outlines ? 1 : 0],
      b: [tall ? 1.2 : 1, 0, 0, 0],
      lines: RETRO_LONG_PX[r.variant][tier],
    };
  }
  // every render variant this build lists is drawn as Studio (clay and early 3D are not shipped)
  if (c.mode === 'render') {
    const r = c.render;
    const [cr, cg, cb] = rgbOf(r.backdropColour);
    return { ...NO_LOOK, kind: 4, a: [c01(r.cleanliness), r.backdrop === 'table' ? 2 : r.backdrop === 'colour' ? 1 : 0, 0, 0], b: [cr, cg, cb, 0] };
  }
  if (c.mode === 'antique') {
    const a = c.antique;
    return {
      ...NO_LOOK,
      kind: 5,
      a: [PROCESS_ID[a.process], c01(a.toning), c01(a.age), c01(a.marks)],
      b: [c01(a.vignette), c01(a.sensitivity), (c.seed % 997) * 0.731, 0],
    };
  }
  return NO_LOOK;
}
