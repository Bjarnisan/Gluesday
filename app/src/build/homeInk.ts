/**
 * The colours a home printer can lay on uncoated paper (ledger PAP-04, PAP-45; new in cards with the mark printedAs). A screen shows a
 * pure red, green or blue that no ink on office paper or card comes near: measured on a printed chart with a ruler beside it
 * (references/09-print-halftone, inkjet banding photo; one photo), green keeps about a fifth of the paper's light in its own channel
 * and blue about a quarter, and both are far darker than on the screen. Red and yellow lose less. A printer keeps the colours it can
 * print as they are and draws the vivid ones in, so only strong, light colours move here: greys, skin, fur and dark colours do not.
 *
 * The solids are what the ink lets through in linear light, without the black's own grey (each view adds that: render/shaders/paper.ts
 * inkjetT, raytrace/materials.ts). Changes the picture itself, so every view shows the same.
 */
import { getPaperType } from '../model/papers';
import type { PaperTypeId, PrintModeId } from '../model/types';

type V3 = readonly [number, number, number];
const RED: V3 = [0.6, 0.02, 0.02], GREEN: V3 = [0.02, 0.22, 0.09], BLUE: V3 = [0.02, 0.07, 0.32];
const CYAN: V3 = [0.02, 0.4, 0.85], MAGENTA: V3 = [0.62, 0.02, 0.16], YELLOW: V3 = [1, 0.83, 0.1];

/** Papers a printer lays its ink into: no coating to hold it on top. (Watercolour paper is painted: build/watercolour.ts.) */
const UNCOATED: ReadonlySet<PaperTypeId> = new Set(['cardstock', 'construction', 'printer', 'kraft', 'cardboard', 'parchment', 'recycled', 'washi', 'laid', 'linen', 'greyboard']);

/** Whether a picture on this paper, printed this way, comes off a home printer onto uncoated stock. */
export function printsDull(paper: PaperTypeId, mode: PrintModeId): boolean {
  const m = mode === 'auto' ? getPaperType(paper).defaultPrint : mode;
  return (m === 'inkjet' || m === 'photo' || m === 'auto') && UNCOATED.has(paper);
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One colour, linear 0..1, as the printer gets it onto the paper. */
export function inkColour(r: number, g: number, b: number): [number, number, number] {
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
  // how far out of reach: how pure the colour is, and how light (a deep dark red is inside what inks can do)
  const k = hi > 0 ? smooth(0.4, 1, (hi - lo) / hi) * smooth(0.03, 0.45, hi) : 0;
  if (k <= 0) return [r, g, b];
  // between white, the nearest two solids and black, in the shares the colour has of each (so greys stay as they are)
  const mid = r + g + b - hi - lo;
  const one = hi === r ? RED : hi === g ? GREEN : BLUE;
  const two = lo === b ? YELLOW : lo === r ? CYAN : MAGENTA;
  const c = [r, g, b], out: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 3; i++) out[i] = c[i] + k * (lo + (mid - lo) * two[i] + (hi - mid) * one[i] - c[i]);
  return out;
}

const TO_LIN = Float32Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
const STEPS = 4095;
const TO_SRGB = Uint8Array.from({ length: STEPS + 1 }, (_, i) => Math.round(255 * (i / STEPS <= 0.0031308 ? (i / STEPS) * 12.92 : 1.055 * (i / STEPS) ** (1 / 2.4) - 0.055)));

/** The same over an RGBA picture, in place; alpha is left alone. */
export function applyHomeInk(data: Uint8ClampedArray): void {
  // (a picture repeats its colours: the last one is kept, which saves most of the work on flat places)
  let last = -1, R = 0, G = 0, B = 0;
  for (let o = 0; o < data.length; o += 4) {
    const r = data[o], g = data[o + 1], b = data[o + 2];
    const key = (r << 16) | (g << 8) | b;
    if (key !== last) {
      last = key;
      const c = inkColour(TO_LIN[r], TO_LIN[g], TO_LIN[b]);
      R = TO_SRGB[Math.round(c[0] * STEPS)];
      G = TO_SRGB[Math.round(c[1] * STEPS)];
      B = TO_SRGB[Math.round(c[2] * STEPS)];
    }
    data[o] = R;
    data[o + 1] = G;
    data[o + 2] = B;
  }
}
