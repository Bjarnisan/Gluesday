/**
 * The VHS and CRT screen looks of the card composite (shaders/screenLook.ts). Pure: the capture's own numbers become the
 * uniforms of the look program. The default output never sees them: every other capture mode (and a project whose mode is
 * vhs / crt but whose look is not asked for) draws with the plain render-present programs, bit for bit as before.
 *
 *   kind 0 none | 1 VHS | 2 CRT
 *   VHS  a = (colourBleed, wear, tracking, desaturation)            lines = 480 (NTSC) / 576 (PAL) per frame height
 *   CRT  a = (scanlines, mask, curvature, glow)  b = (vignette, reflections, 0, 0)   lines = crtLines (240 / 288 / 480 / 600)
 */
import { crtLines } from '../../model/capture';
import type { CaptureSettings } from '../../model/types';
import { NO_OSD, osdFor, stampCornerCode, type Osd } from './osd';

export type ScreenLookKind = 0 | 1 | 2;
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
      b: [0, 0, 0, 0],
      lines: v.system === 'pal' ? 576 : 480,
      osd: osdFor(c),
      osdPlace: [stampCornerCode(v.stampCorner), v.stampScale],
      animate: v.animate,
    };
  }
  if (c.mode === 'crt') {
    const k = c.crt;
    const curv = c01(k.curvature);
    return {
      kind: 2,
      a: [c01(k.scanlines), c01(k.mask), curv, c01(k.glow)],
      b: [0.2 + 0.35 * curv, c01(k.reflections), 0, 0],
      lines: crtLines(k, c.vhs.system),
      osd: osdFor(c),
      osdPlace: [stampCornerCode(c.vhs.stampCorner), c.vhs.stampScale],
      animate: false,
    };
  }
  return NO_LOOK;
}
