/**
 * Watercolour on absorbent cotton paper (owner, 21 Dec: "the water color needs work to be more realistic. The lines are
 * too sharp and the colors should be more muted and blend into each other a bit"; references/29-watercolour).
 *
 * A picture is painted from white paper with the photo as the model (build/watercolourPaint.ts). A plain painted colour (a
 * shape, a letter) is one wash: its density drifts slowly over centimetres and the pigment settles in the tooth.
 *
 * CPU, deterministic (seeded by the sheet, in piece coordinates), applied ONLY where PAPER_INK_BLEED has a row (the
 * 'watercolor' paper). Works on the RGBA tile before the cut mask; alpha is left alone.
 */
import type { InkBleed } from '../model/papers';
import { valueNoise, smooth } from './watercolourNoise';
import { paintPicture } from './watercolourPaint';

/**
 * The slider value look.paper.inkBleed -> the multiplier of the designed amount: undefined / not a number = 1 (the designed
 * look = 50 %), 0 = 0 (crisp), 1 = 2 (twice as much); out-of-range values are clamped.
 */
export function inkBleedScale(ink: number | undefined): number {
  return ink === undefined || !Number.isFinite(ink) ? 1 : 2 * Math.min(1, Math.max(0, ink));
}

/** Whether the Ink bleed slider is offered: a picture in the selection and the watercolour paper. */
export function inkBleedSliderShown(hasPrint: boolean, paperType: string): boolean {
  return hasPrint && paperType === 'watercolor';
}

/**
 * Whether the cut piece is a plain rectangle (a whole picture). Only then may the wash run out towards the corners: on a
 * die-cut shape that would bleach whatever part of the subject reaches into them.
 */
export function isRectangularPiece(mask: { width: number; height: number; data: ArrayLike<number> }): boolean {
  const N = 48;
  let inside = 0, x0 = N, x1 = -1, y0 = N, y1 = -1;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      if (mask.data[Math.floor(((j + 0.5) * mask.height) / N) * mask.width + Math.floor(((i + 0.5) * mask.width) / N)] < 128) continue;
      inside++;
      if (i < x0) x0 = i;
      if (i > x1) x1 = i;
      if (j < y0) y0 = j;
      if (j > y1) y1 = j;
    }
  }
  return inside > 0 && inside >= 0.95 * (x1 - x0 + 1) * (y1 - y0 + 1);
}

/** One flat colour as a wash: transparent over the paper colour, slowly drifting, a little heavier in the paper's hollows. */
function plainWash(data: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, pxPerMm: number, seed: number, paperRgb: [number, number, number], p: InkBleed): void {
  const a = p.amount, k0 = 1 - Math.min(0.5, p.lift * a), gran = p.granulation * a;
  const ln = (v: number, paper: number): number => Math.min(0, Math.log(Math.max(v, 10) / paper));
  // slow drift on a coarse grid anchored to the piece frame
  const step = Math.max(2, Math.round(0.22 * pxPerMm)), x0 = Math.floor(ox / step), y0 = Math.floor(oy / step);
  const gw = Math.ceil(w / step) + 3, gh = Math.ceil(h / step) + 3, drift = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) {
    const my = ((y0 + j) * step) / pxPerMm;
    for (let i = 0; i < gw; i++) {
      const mx = ((x0 + i) * step) / pxPerMm;
      const g = valueNoise(mx / 19, my / 19, seed ^ 0x510e527f) * 0.7 + valueNoise(mx / 8, my / 8, seed ^ 0x1f83d9ab) * 0.3;
      drift[j * gw + i] = 1 + (g - 0.5) * 2 * p.gradient * a;
    }
  }
  const tooth = Math.max(1, 0.2 * pxPerMm), tooth3 = tooth * 3.1;
  for (let y = 0; y < h; y++) {
    const gy = (y + oy) / step - y0, j = Math.floor(gy), fy = gy - j;
    for (let x = 0; x < w; x++) {
      const gx = (x + ox) / step - x0, i = Math.floor(gx), fx = gx - i, c = j * gw + i;
      const px = x + ox, py = y + oy;
      const nz = gran > 0 ? valueNoise(px / tooth, py / tooth, seed) * 0.65 + valueNoise(px / tooth3, py / tooth3, seed ^ 0x5bd1e995) * 0.35 : 0.5;
      const top = drift[c] + (drift[c + 1] - drift[c]) * fx, bot = drift[c + gw] + (drift[c + gw + 1] - drift[c + gw]) * fx;
      const k = Math.max(0, k0 * (top + (bot - top) * fy) * (1 + gran * (1 - 2 * nz)));
      const o = (y * w + x) * 4;
      for (let ch = 0; ch < 3; ch++) data[o + ch] = paperRgb[ch] * Math.exp(k * ln(data[o + ch], paperRgb[ch]));
    }
  }
}

export interface WatercolourOptions {
  /** ladder skill of the hand that painted it (default: the middle) */
  skill?: number;
  /** the tile is one flat colour (a painted shape or letter): no picture to paint */
  uniform?: boolean;
  /** where the picture is in the piece frame: a rectangle, or the subject it is cut out along; leave out = the whole tile */
  mask?: { width: number; height: number; data: ArrayLike<number> };
}

/**
 * The picture or colour of a tile as it ends up on watercolour paper. data = RGBA of the w x h tile whose top-left is (ox, oy)
 * in the piece frame, px/mm of that tile, the sheet's seed and its colour.
 */
export function applyWatercolourPrint(data: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, pxPerMm: number, seed: number, paperRgb: [number, number, number], p: InkBleed, o: WatercolourOptions = {}): void {
  if (w * h === 0 || !(p.amount > 0)) return;
  if (o.uniform) {
    plainWash(data, w, h, ox, oy, pxPerMm, seed, paperRgb, p);
    return;
  }
  // the first stretch of the Ink bleed slider leads from the print to the painting
  const t = smooth(0, 0.3, p.amount), print = t < 1 ? data.slice() : null;
  paintPicture({ data, w, h, ox, oy, pxPerMm, seed, paperRgb, p, skill: o.skill ?? 0.5, mask: o.mask, whole: !o.mask || isRectangularPiece(o.mask) });
  if (print) for (let i = 0; i < data.length; i++) data[i] = print[i] + (data[i] - print[i]) * t;
}
