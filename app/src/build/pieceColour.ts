/** The colour of a piece as its raster has it: an unprinted piece is cut from paper of that colour. Pure; measured once per piece. */
import { colouredThrough, sidesOf, type Sides } from '../model/paperSides';
import type { Layer, PrintModeId, RGB, RGB3 } from '../model/types';
import { hexToRgb } from '../render/util';
import type { BuiltPiece } from './types';

const srgbToLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));

/** Mean colour (linear) of the opaque part of a piece's picture. */
const meanCache = new WeakMap<BuiltPiece, RGB3>();
export function meanColor(p: BuiltPiece): RGB3 {
  let v = meanCache.get(p);
  if (!v) {
    const d = p.albedo.data;
    const s = [0, 0, 0];
    let n = 0;
    const step = 4 * Math.max(1, Math.floor(d.length / 4 / 20000));
    for (let i = 0; i < d.length; i += step) {
      if (d[i + 3] < 200) continue;
      for (let c = 0; c < 3; c++) s[c] += srgbToLinear(d[i + c] / 255);
      n++;
    }
    meanCache.set(p, (v = n ? [s[0] / n, s[1] / n, s[2] / n] : [0.8, 0.8, 0.8]));
  }
  return v;
}

const linear = (hex: RGB): RGB3 => hexToRgb(hex).map(srgbToLinear) as RGB3;

/** The colour of the sheet a piece was cut from, where the paper or the fill says so: a filled silhouette on dyed paper is cut from paper of its fill. */
export function sheetHex(lay: Layer, piece: BuiltPiece, print: PrintModeId): RGB {
  const { look, paper } = piece;
  if (!lay.look.paper?.tint && print === 'silhouette' && paper.dyedThrough && lay.kind === 'shape' && lay.fill.kind === 'color') return lay.fill.color;
  return look.paper.tint ?? paper.baseColor;
}

/** Is all of the piece (its margin too) about one colour? A sticker's white rim or a picture has no colour of its own to show at the cut. */
const plainCache = new WeakMap<BuiltPiece, boolean>();
function oneColour(p: BuiltPiece): boolean {
  let v = plainCache.get(p);
  if (v === undefined) {
    const d = p.albedo.data, sum = [0, 0, 0], sq = [0, 0, 0];
    const step = 4 * Math.max(1, Math.floor(d.length / 4 / 8000));
    let n = 0;
    for (let i = 0; i < d.length; i += step) {
      if (p.fields[i] <= 0) continue;
      n++;
      for (let c = 0; c < 3; c++) (sum[c] += d[i + c]), (sq[c] += d[i + c] ** 2);
    }
    v = n > 0 && sum.every((s, c) => sq[c] / n - (s / n) ** 2 < 15 ** 2);
    plainCache.set(p, v);
  }
  return v;
}

/**
 * Edge and back of a piece, linear (model/paperSides.ts has the rule), and whether they are its own colour. Nothing is printed on a silhouette, nor
 * on a piece whose picture is one plain colour: that is the colour of its paper.
 */
export function pieceSides(lay: Layer, piece: BuiltPiece, print: PrintModeId): Sides<RGB3> & { own: boolean } {
  const { paper } = piece, cut = print === 'silhouette';
  const plain = cut || ((print === 'none' || print === 'posterize') && oneColour(piece));
  const sheet = !cut && (plain || print === 'none') ? meanColor(piece) : linear(sheetHex(lay, piece, print));
  return { ...sidesOf(paper, sheet, !plain, linear), own: plain && colouredThrough(paper, false) };
}
