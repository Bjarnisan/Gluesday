/** The colour of a piece as its raster has it: an unprinted piece is cut from paper of that colour. Pure; measured once per piece. */
import type { RGB3 } from '../model/types';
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
