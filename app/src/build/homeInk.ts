/**
 * The colours a home printer can lay on uncoated paper (ledger PAP-04, PAP-45; new in cards with the mark printedAs). A screen shows a
 * pure red, green or blue that no ink on office paper or card comes near: measured on a printed chart with a ruler beside it
 * (references/09-print-halftone, inkjet banding photo; one photo), green keeps about a fifth of the paper's light in its own channel
 * and blue about a quarter, and both are far darker than on the screen. Red and yellow lose less. A printer keeps the colours it can
 * print as they are and draws in only what it cannot reach, so only strong, light colours move here: greys, skin, fur and dark
 * colours do not.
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
const UNCOATED: ReadonlySet<PaperTypeId> = new Set(['cardstock', 'cardstock-ribbed', 'cardstock-canvas', 'construction', 'printer', 'kraft', 'cardboard', 'parchment', 'recycled', 'washi', 'laid', 'linen', 'greyboard']);

/** Whether a picture on this paper, printed this way, comes off a home printer onto uncoated stock. */
export function printsDull(paper: PaperTypeId, mode: PrintModeId): boolean {
  const m = mode === 'auto' ? getPaperType(paper).defaultPrint : mode;
  return (m === 'inkjet' || m === 'photo' || m === 'auto') && UNCOATED.has(paper);
}

/** A channel's share of colour, kept as it is up to nine tenths of what the ink reaches, then bent so that it never passes it. */
const soft = (a: number, most: number): number => (a <= 0.9 * most ? a : 0.9 * most + 0.1 * most * (1 - Math.exp((0.9 * most - a) / (0.1 * most))));

/** One colour, linear 0..1, as the printer gets it onto the paper. */
export function inkColour(r: number, g: number, b: number): [number, number, number] {
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
  if (hi - lo <= 0) return [r, g, b];
  // the ink's own colour of this hue, between the two solids next to it
  const one = hi === r ? RED : hi === g ? GREEN : BLUE;
  const two = lo === b ? YELLOW : lo === r ? CYAN : MAGENTA;
  const part = (r + g + b - hi - 2 * lo) / (hi - lo);
  const c = [r, g, b], most = [0, 0, 0], kept = [0, 0, 0];
  // how much of the colour is out of reach (over the paper that still shows through the grey of it)
  let lost = 0;
  for (let i = 0; i < 3; i++) {
    most[i] = (1 - lo) * (one[i] + (two[i] - one[i]) * part);
    kept[i] = soft(c[i] - lo, most[i]);
    if (c[i] > lo) lost = Math.max(lost, 1 - kept[i] / (c[i] - lo));
  }
  // where much is lost, the ink that stands in brings its own other colours with it: a printed green is bluish, not only darker
  return [lo + Math.max(kept[0], lost * most[0]), lo + Math.max(kept[1], lost * most[1]), lo + Math.max(kept[2], lost * most[2])];
}

const TO_LIN = Float32Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
const STEPS = 4095;
const TO_SRGB = Uint8Array.from({ length: STEPS + 1 }, (_, i) => Math.round(255 * (i / STEPS <= 0.0031308 ? (i / STEPS) * 12.92 : 1.055 * (i / STEPS) ** (1 / 2.4) - 0.055)));

/**
 * How much colour (its strongest channel over its weakest) surely is within reach of the ink, for each strongest and weakest channel
 * [hi * 3 + lo], as a share of what the weakest leaves. Most of a photo lies under it and is left alone, which saves most of the work.
 */
const REACH = Float32Array.from({ length: 9 }, (_, k) => {
  const hi = Math.floor(k / 3), lo = k % 3, mid = 3 - hi - lo;
  if (hi === lo) return 0;
  const one = [RED, GREEN, BLUE][hi], two = [CYAN, MAGENTA, YELLOW][lo];
  return 0.9 * Math.min(one[hi], two[hi], two[mid]);
});

/** The same over an RGBA picture, in place, from pixel `from` up to `to`; alpha is left alone. */
export function applyHomeInk(data: Uint8ClampedArray, from = 0, to = data.length / 4): void {
  // (a picture repeats its colours: the last one is kept, which saves most of the work on flat places)
  let last = -1, R = 0, G = 0, B = 0;
  for (let o = from * 4, end = Math.min(data.length, to * 4); o < end; o += 4) {
    const r = data[o], g = data[o + 1], b = data[o + 2];
    const hi = r >= g && r >= b ? 0 : g >= b ? 1 : 2, lo = b <= r && b <= g ? 2 : r <= g ? 0 : 1;
    const low = TO_LIN[data[o + lo]];
    if (TO_LIN[data[o + hi]] - low <= REACH[hi * 3 + lo] * (1 - low)) continue;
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
