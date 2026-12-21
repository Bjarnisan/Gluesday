/**
 * Black-point compensation (docs/REQUIREMENTS.md CLR-06): file black prints as the medium's black, shadow detail is scaled
 * (not clipped). Done the standard way: a linear-light scale  out = black + (1 - black) * in,  so 0 maps to the medium black,
 * 1 stays white and every step in between stays distinct and in order.
 *
 * `black` is the medium's black as LINEAR light (0 = ideal black, 0.02 = a 2 % reflective black). 0 returns the data untouched,
 * so the default output is bit-identical. The per-medium values themselves are NOT here: they need verified measurements
 * (print-adjust design §1.1), so nothing in the pipeline calls this yet.
 */
import { srgbToLinear, linearToSrgb } from './adjust';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Byte -> byte table for one channel. */
export function blackPointLut(black: number): Uint8Array {
  const b = clamp01(Number.isFinite(black) ? black : 0);
  const lut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    if (b === 0) lut[i] = i;
    else lut[i] = Math.round(linearToSrgb(b + (1 - b) * srgbToLinear(i / 255)) * 255);
  }
  return lut;
}

/** Apply it to RGBA bytes IN PLACE (alpha untouched); black <= 0 does nothing. */
export function applyBlackPoint(data: Uint8ClampedArray | Uint8Array, black: number): typeof data {
  if (!(black > 0)) return data;
  const lut = blackPointLut(black);
  for (let i = 0; i + 3 < data.length; i += 4) {
    data[i] = lut[data[i]];
    data[i + 1] = lut[data[i + 1]];
    data[i + 2] = lut[data[i + 2]];
  }
  return data;
}
