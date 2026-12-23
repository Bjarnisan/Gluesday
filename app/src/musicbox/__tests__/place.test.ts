import { describe, expect, it } from 'vitest';
import { bestSpot, footprint, lowCrank, type Busy, type Side } from '../place';
import { craftOf } from '../scene';

const size = (): { w: number; h: number } => ({ w: 600, h: 850 });
/** A card whose map is 1 where `taken` says so (shares of the card). */
function card(taken: (x: number, y: number) => boolean): Busy {
  const w = 100, h = 140, v = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v[y * w + x] = taken((x + 0.5) / w, (y + 0.5) / h) ? 1 : 0;
  return { w, h, v };
}

describe('where the music box is fitted', () => {
  it('takes the right edge of an empty card', () => {
    const s = bestSpot([card(() => false)], size);
    expect(s.side).toBe('right');
    expect(s.cost).toBe(0);
  });

  it('moves to the left when the right is taken, and to the bottom when both are', () => {
    expect(bestSpot([card((x) => x > 0.6)], size).side).toBe('left');
    expect(bestSpot([card((x, y) => y < 0.65 && (x > 0.6 || x < 0.4))], size).side).toBe('bottom');
  });

  it('keeps to the side that was chosen, at its emptiest place', () => {
    const map = card((x, y) => x > 0.6 && y < 0.5);
    const s = bestSpot([map], size, 'right');
    expect(s.side).toBe('right');
    expect(s.at).toBeGreaterThan(0.6);
    expect(bestSpot([card(() => false)], size, 'left').side).toBe('left');
    // left alone, the choice of that same side lands in the same place
    const own = bestSpot([map], size);
    expect(bestSpot([map], size, own.side)).toEqual(own);
  });

  it('keeps off what one of several pages has there', () => {
    expect(bestSpot([card(() => false), card((x) => x > 0.6)], size).side).toBe('left');
  });

  it('with a hand on it, the crank is on the lower side of the strip, where the arm comes from', () => {
    const up = footprint('right', 0.5, 600, 850), low = footprint('right', 0.5, 600, 850, true);
    expect(low[1] - 425).toBe(425 - up[3]);
    expect(low[3] - 425).toBe(425 - up[1]);
    expect(lowCrank('right', true)).toBe(true);
    for (const s of ['right', 'left', 'bottom'] as Side[]) expect(lowCrank(s, false)).toBe(false);
    const [, y0, , y1] = footprint('right', bestSpot([card(() => false)], size, 'right', true).at, 600, 850, true);
    expect(y0).toBeGreaterThanOrEqual(0);
    expect(y1).toBeLessThanOrEqual(850);
  });

  it('stays on the card', () => {
    for (const side of ['right', 'left', 'bottom'] as Side[]) {
      const [x0, y0, x1, y1] = footprint(side, 0.5, 600, 850);
      expect(x0).toBeGreaterThanOrEqual(0);
      expect(y0).toBeGreaterThanOrEqual(0);
      expect(x1).toBeLessThanOrEqual(600);
      expect(y1).toBeLessThanOrEqual(850);
    }
  });
});

describe('how well the box is fitted', () => {
  it('is crooked, taped and ragged at Daycare and exact at God-like', () => {
    expect(craftOf(0).tape).toBe(2);
    expect(craftOf(0).crook).toBeGreaterThan(0.08);
    expect(craftOf(1)).toEqual({ crook: 0, tape: 0, rough: 0 });
    const ladder = [0, 0.25, 0.5, 0.75, 1].map(craftOf);
    for (let i = 1; i < ladder.length; i++) {
      expect(ladder[i].crook).toBeLessThan(ladder[i - 1].crook);
      expect(ladder[i].rough).toBeLessThan(ladder[i - 1].rough);
      expect(ladder[i].tape).toBeLessThanOrEqual(ladder[i - 1].tape);
    }
  });
});
