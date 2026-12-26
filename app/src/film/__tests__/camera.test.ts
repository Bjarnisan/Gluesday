import { describe, expect, it } from 'vitest';
import { benchY, boxOf, cardPlace, frameFor, H, handPx, holdIn, holds, mustSee, PAD, REACH, seenBy, W, withHand, type Box } from '../camera';

// upright, lying, square, a tall slim one and a very wide one (canvas px)
const CARDS = [[1500, 2100], [2100, 1500], [1400, 1400], [900, 2100], [2400, 900]] as const;
/** Spots all over a card and beside it (where the sheets are cut), and pieces from a flake to the whole card. */
function* jobs(card: Box, px: number): Generator<Box[]> {
  const w = card.x1 - card.x0, h = card.y1 - card.y0;
  for (const size of [20, 120, 0.9 * w])
    for (const u of [0, 0.5, 1]) for (const v of [0, 0.5, 1]) {
      const s = Math.min(size, h);
      const spot = boxOf(card.x0 + u * (w - s), card.y0 + v * (h - s), s, s);
      // (where film.ts puts its sheet)
      const tall = s + 48, sheet = boxOf(12, benchY(tall, s, card.y0 + v * (h - s) + s / 2, px) - tall / 2, s + 56, tall);
      yield [spot];
      yield [spot, sheet];
    }
}

describe("the making-of film's camera", () => {
  it('has the whole card, room round it, and the work with the fingers and the tool in the picture', () => {
    for (const [cw, ch] of CARDS) {
      const c = cardPlace(cw, ch), card = boxOf(c.x, c.y, c.w, c.h), px = handPx(c.w / (cw * (25.4 / 300)));
      for (const boxes of jobs(card, px)) for (const how of ['cut', 'tool', 'hand'] as const) for (const want of [1, 1.14]) {
        const work = boxes.map((b) => withHand(b, px, how)), view = seenBy(frameFor(card, work, want));
        expect(holds(view, mustSee(card, work)), `${cw}x${ch} ${how} ${want} ${JSON.stringify(boxes)}`).toBe(true);
        // and never past the end of the table
        expect(view.x0).toBeGreaterThanOrEqual(-PAD);
        expect(view.y0).toBeGreaterThanOrEqual(-PAD);
        expect(view.x1).toBeLessThanOrEqual(W + PAD);
        expect(view.y1).toBeLessThanOrEqual(H + PAD);
      }
    }
  });
  it('stands still while the work stays in the picture, and cuts no word on the card when it comes closer', () => {
    const c = cardPlace(1500, 2100), card = boxOf(c.x, c.y, c.w, c.h), word = boxOf(c.x + 20, c.y + 5, c.w - 40, 90);
    const home = frameFor(card, []);
    expect(home).toEqual({ x: W / 2, y: H / 2, z: 1 });
    expect(frameFor(card, [boxOf(c.x + 100, c.y + 100, 60, 60)])).toEqual(home);
    for (const want of [1.14, 1.45, 3]) expect(holds(seenBy(frameFor(card, [word], want)), word)).toBe(true);
    expect(holds(seenBy(frameFor(card, [], 3)), card)).toBe(true);
  });
  it('holds what is worked on while it is still on its way there', () => {
    const c = cardPlace(1500, 2100), card = boxOf(c.x, c.y, c.w, c.h);
    const must = mustSee(card, [boxOf(c.x, c.y + c.h - 40, 200, 300)]);
    expect(holds(seenBy(holdIn({ x: 900, y: 300, z: 1.2 }, must)), must)).toBe(true);
  });
  it('cuts high enough up that the hand with the scissors is in the picture below an ordinary sheet', () => {
    const c = cardPlace(1500, 2100), px = handPx(c.w / (1500 * (25.4 / 300)));
    for (const tall of [60, 200, 420])
      for (const at of [c.y, c.y + c.h]) {
        const y = benchY(tall + 48, tall, at, px);
        expect(y + tall / 2 + REACH.cut * px).toBeLessThanOrEqual(H);
        expect(y - (tall + 48) / 2).toBeGreaterThanOrEqual(0);
      }
  });
});
