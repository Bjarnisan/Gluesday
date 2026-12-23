/**
 * The black point of the phone. It does not leave the darkest thing in a picture grey: its curve pulls it down to nearly black, and the darks near it
 * with it. So how much is not one number but follows from the picture. Where something black is in it already (black card, a deep shadow), next to
 * nothing happens. White and everything of medium light stay as they are. Measured in photos of real cards: their darkest thousandth is at 2 to 21 of
 * 255, 8 or 9 in the middle; ours without this at 10 to 54. Most of those photos have something black in them, though: where nothing is black, only
 * a shadow at the paper, it is at 27 to 50, 37 in the middle (22 photos), and a white card of ours with this at 41. So MOST need not be higher.
 */

/** From here on nothing changes (0..1, as the screen counts; so does wgsl.ts developed()). */
export const PIVOT = 0.45;
/** The darkest thousandth goes to LEAST + KEEP of what it was: a soft picture stays softer than a hard one. */
const LEAST = 3 / 255, KEEP = 0.35;
/** The most: more, and there would be holes where dark paper is. */
const MOST = 0.35;

/** How light a dot counts: half its light, half its strongest colour, so that blue paper is not taken for a shadow. r, g, b alike in range. */
const count = (r: number, g: number, b: number): number => 0.5 * (0.299 * r + 0.587 * g + 0.114 * b + Math.max(r, g, b));

/** What the darks give up at the very bottom, 0 to MOST, for a picture (RGBA8) taken without it. */
export function blackOf(data: ArrayLike<number>): number {
  const bins = new Uint32Array(256), n = data.length / 4;
  for (let i = 0; i < data.length; i += 4) bins[Math.round(count(data[i], data[i + 1], data[i + 2]))]++;
  let dark = 0;
  for (let sum = 0; dark < 255 && (sum += bins[dark]) < 0.001 * n; ) dark++;
  const x = dark / 255, over = x - (LEAST + KEEP * x);
  return over <= 0 || x >= PIVOT ? (over <= 0 ? 0 : MOST) : Math.min(MOST, over / (1 - x / PIVOT) ** 2);
}
