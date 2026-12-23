/**
 * Watercolour on absorbent cotton paper (owner, 21 Dec: "the water color needs work to be more realistic. The lines are
 * too sharp and the colors should be more muted and blend into each other a bit"; references/29-watercolour).
 *
 * A picture is painted from white paper with the photo as the model (build/watercolourPaint.ts). A plain painted colour (a
 * shape, a letter) is one wash: its density drifts slowly over centimetres, the pigment settles in the tooth and dries in a rim
 * along the outline, and in one place something happened: a backrun, or paint that gathered on one side.
 *
 * CPU, deterministic (seeded by the sheet, in piece coordinates), applied ONLY where PAPER_INK_BLEED has a row (the
 * 'watercolor' paper). Works on the RGBA tile before the cut mask; alpha is left alone.
 */
import { isWatercolour } from '../model/papers';
import type { InkBleed } from '../model/papers';
import { backrun, dryRim, lattice, smooth, valueNoise } from './watercolourNoise';
import { paintPicture } from './watercolourPaint';

/**
 * The slider value look.paper.inkBleed -> the multiplier of the designed amount: undefined / not a number = 1 (the designed
 * look = 50 %), 0 = 0 (crisp), 1 = 2 (twice as much); out-of-range values are clamped.
 */
export function inkBleedScale(ink: number | undefined): number {
  return ink === undefined || !Number.isFinite(ink) ? 1 : 2 * Math.min(1, Math.max(0, ink));
}

/** Whether its slider (Water) is offered: a picture in the selection and the watercolour paper. */
export function inkBleedSliderShown(hasPrint: boolean, paperType: string): boolean {
  return hasPrint && isWatercolour(paperType);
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

/** Distance (mm) of the places of a grid (step px) in the tile to the outline of the shape; 0 outside it. */
function insideMm(mask: { width: number; height: number; data: ArrayLike<number> }, ox: number, oy: number, gw: number, gh: number, step: number, pxPerMm: number): Float32Array {
  const d = new Float32Array(gw * gh).fill(1e6), a = step / pxPerMm, b = a * Math.SQRT2;
  const on = (i: number, j: number): boolean => {
    const x = Math.round((i + 0.5) * step) + ox, y = Math.round((j + 0.5) * step) + oy;
    return x >= 0 && y >= 0 && x < mask.width && y < mask.height && mask.data[y * mask.width + x] >= 128;
  };
  const at = (i: number, j: number): number => (i < 0 || j < 0 || i >= gw || j >= gh ? 0 : d[j * gw + i]);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) d[j * gw + i] = on(i, j) ? Math.min(at(i - 1, j) + a, at(i, j - 1) + a, at(i - 1, j - 1) + b, at(i + 1, j - 1) + b) : 0;
  for (let j = gh - 1; j >= 0; j--) for (let i = gw - 1; i >= 0; i--) {
    const k = j * gw + i;
    if (d[k] > 0) d[k] = Math.min(d[k], at(i + 1, j) + a, at(i, j + 1) + a, at(i + 1, j + 1) + b, at(i - 1, j + 1) + b);
  }
  return d;
}

/** One flat colour as a wash: transparent over the paper colour, slowly drifting, a little heavier in the paper's hollows. */
function plainWash(data: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, pxPerMm: number, seed: number, paperRgb: [number, number, number], p: InkBleed, skill: number, mask: WatercolourOptions['mask']): void {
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
  // rim and the one accident: they need to know where the shape ends
  const s = Math.max(1, Math.round(0.12 * pxPerMm)), dw = Math.ceil(w / s) + 1, dh = Math.ceil(h / s) + 1;
  const dist = mask ? insideMm(mask, ox, oy, dw, dh, s, pxPerMm) : null;
  const gone = new Float32Array(dist ? drift.length : 0).fill(1);
  if (dist) {
    let room = 0;
    for (const v of dist) if (v > room) room = v;
    // a God-like hand has no backruns, and a letter has no room for one
    let bx = 0, by = 0, br = 0;
    if (skill < 0.95 && room > 3.5) {
      for (let t = 0; t < 80 && br === 0; t++) {
        const i = Math.floor(lattice(t, 1, seed ^ 0x3956c25b) * dw), j = Math.floor(lattice(t, 2, seed ^ 0x3956c25b) * dh), v = dist[j * dw + i];
        if (v < 0.5 * room) continue;
        bx = ((i + 0.5) * s + ox) / pxPerMm;
        by = ((j + 0.5) * s + oy) / pxPerMm;
        br = Math.min(9, Math.max(2.5, 0.8 * v));
      }
    }
    // the sheet lay a little askew: the wash gathered on one side
    const dir = lattice(3, 7, seed) * Math.PI * 2, cx = mask!.width / 2 / pxPerMm, cy = mask!.height / 2 / pxPerMm, len = Math.max(4, Math.hypot(cx, cy));
    const lean = (br > 0 ? 0.12 : 0.24) * a;
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const mx = ((x0 + i) * step) / pxPerMm, my = ((y0 + j) * step) / pxPerMm;
      const side = ((mx - cx) * Math.cos(dir) + (my - cy) * Math.sin(dir)) / len;
      gone[j * gw + i] = (1 + lean * (2 * smooth(-0.8, 0.8, side) - 1)) * (br > 0 ? 1 + (backrun(mx - bx, my - by, br, seed ^ 0x51) - 1) * Math.min(1.3, a) : 1);
    }
  }
  const rimK = p.edgeDark * a;
  const tooth = Math.max(1, 0.2 * pxPerMm), tooth3 = tooth * 3.1;
  for (let y = 0; y < h; y++) {
    const gy = (y + oy) / step - y0, j = Math.floor(gy), fy = gy - j;
    for (let x = 0; x < w; x++) {
      const gx = (x + ox) / step - x0, i = Math.floor(gx), fx = gx - i, c = j * gw + i;
      const px = x + ox, py = y + oy;
      const nz = gran > 0 ? valueNoise(px / tooth, py / tooth, seed) * 0.65 + valueNoise(px / tooth3, py / tooth3, seed ^ 0x5bd1e995) * 0.35 : 0.5;
      const top = drift[c] + (drift[c + 1] - drift[c]) * fx, bot = drift[c + gw] + (drift[c + gw + 1] - drift[c + gw]) * fx;
      let more = 1;
      if (dist) {
        const g0 = gone[c] + (gone[c + 1] - gone[c]) * fx, g1 = gone[c + gw] + (gone[c + gw + 1] - gone[c + gw]) * fx;
        more = g0 + (g1 - g0) * fy;
        const u = Math.max(0, x / s - 0.5), v = Math.max(0, y / s - 0.5), i0 = Math.floor(u), j0 = Math.floor(v), q = j0 * dw + i0;
        const d0 = dist[q] + (dist[q + 1] - dist[q]) * (u - i0), d1 = dist[q + dw] + (dist[q + dw + 1] - dist[q + dw]) * (u - i0);
        const d = d0 + (d1 - d0) * (v - j0);
        if (d < 6) {
          // it dried unevenly: strong along one stretch, hardly there along another
          const n = valueNoise(px / (7 * pxPerMm), py / (7 * pxPerMm), seed ^ 0x2545f491), wob = 0.22 * (valueNoise(px / (0.9 * pxPerMm), py / (0.9 * pxPerMm), seed ^ 0x77) - 0.5);
          more *= 1 + rimK * (0.25 + 0.75 * smooth(0.25, 0.6, n)) * dryRim(Math.max(0, d + wob - 0.1), p.edgeMm);
        }
      }
      const k = Math.max(0, k0 * more * (top + (bot - top) * fy) * (1 + gran * (1 - 2 * nz)));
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
  /** a whole picture: where its subject is (frame of `mask`), if a finder looked at it */
  subject?: { width: number; height: number; data: ArrayLike<number> };
}

/**
 * The picture or colour of a tile as it ends up on watercolour paper. data = RGBA of the w x h tile whose top-left is (ox, oy)
 * in the piece frame, px/mm of that tile, the sheet's seed and its colour.
 */
export function applyWatercolourPrint(data: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, pxPerMm: number, seed: number, paperRgb: [number, number, number], p: InkBleed, o: WatercolourOptions = {}): void {
  if (w * h === 0 || !(p.amount > 0)) return;
  if (o.uniform) {
    plainWash(data, w, h, ox, oy, pxPerMm, seed, paperRgb, p, o.skill ?? 0.5, o.mask);
    return;
  }
  // the first stretch of the Water slider leads from the print to the painting
  const t = smooth(0, 0.3, p.amount), print = t < 1 ? data.slice() : null;
  paintPicture({ data, w, h, ox, oy, pxPerMm, seed, paperRgb, p, skill: o.skill ?? 0.5, mask: o.mask, subject: o.subject, whole: !o.mask || isRectangularPiece(o.mask) });
  if (print) for (let i = 0; i < data.length; i++) data[i] = print[i] + (data[i] - print[i]) * t;
}
