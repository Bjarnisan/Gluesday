/**
 * For paper in a printer the sheet IS the card: a white card must leave it bare. The card is rendered a second time with
 * nothing on it, and the picture is divided by that one, so that blank card comes out 255 while shadows, glue and tape
 * keep their strength relative to it. A coloured card keeps its colour. Pure: pixels in, pixels out.
 */
import type { Project } from '../model/types';

/** A card colour that counts as white or near white (white, ivory); cream, kraft and coloured paper do not. */
export function isWhiteCard(color: string): boolean {
  const n = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  if (!n) return false;
  const v = parseInt(n[1], 16);
  const rgb = [v >> 16, (v >> 8) & 255, v & 255];
  return Math.min(...rgb) >= 228 && Math.max(...rgb) - Math.min(...rgb) <= 20;
}

/** The same card with nothing on it: its paper under the same light. */
export function blankCard(project: Project): Project {
  const blank: Project = { ...project, layers: [], background: { ...project.background, imageAssetId: null } };
  delete blank.groups;
  delete blank.peels;
  delete blank.crease; // (the creases of a white card are what is to be printed)
  delete blank.opening;
  delete blank.pokes; // (a hole is printed as the picture shows it)
  delete blank.burn; // (the brown round a burnt hole is printed: divided by a card that has it too it would come out white)
  delete blank.pinches;
  delete blank.spill; // (a stain on a white card is printed too)
  return blank;
}

/**
 * Where one sees through the card, 0..255 in the alpha channel: the pixels that differ between a picture with white behind the
 * holes and one with black behind them (green channel, both RGBA). The rest of the channels stay 0. The least difference
 * counts: in the shade of the hole's own cut edge the two hardly differ, and that is hole all the same.
 */
export function seeThrough(white: Uint8ClampedArray, black: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(white.length);
  for (let i = 0; i < out.length; i += 4) out[i + 3] = ((white[i + 1] - black[i + 1] - 4) * 255) / 24;
  return out;
}

/** How far a pixel is from the blank card before it is taken for something lying on it (a part of the blank's value). */
const NEAR = 0.08;
const FAR = 0.2;

/**
 * Divides `pic` by the blank card, in place. `smooth` is the blank card with its paper texture blurred away (the light
 * alone): under things that are not card-like, so that the card's fibres are not printed into them backwards.
 * All three are RGBA of the same size.
 */
export function whiten(pic: Uint8ClampedArray, blank: Uint8ClampedArray, smooth: Uint8ClampedArray): void {
  for (let i = 0; i < pic.length; i += 4) {
    const off = Math.abs(pic[i] + pic[i + 1] + pic[i + 2] - blank[i] - blank[i + 1] - blank[i + 2]) / Math.max(1, blank[i] + blank[i + 1] + blank[i + 2]);
    const t = Math.min(1, Math.max(0, (off - NEAR) / (FAR - NEAR)));
    for (let c = i; c < i + 3; c++) {
      const ref = blank[c] + (smooth[c] - blank[c]) * t;
      if (ref < 8) continue;
      const v = (pic[c] * 255) / ref;
      // (a level or two of rounding between the two renders is not ink)
      pic[c] = v >= 253 ? 255 : v;
    }
  }
}
