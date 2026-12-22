/** The paper cat sits only on bare desk. */
import { describe, expect, it } from 'vitest';
import { findSeat, overlaps, seatBox, SIZES } from '../seat';

const view = { w: 1000, h: 800 };
const card = { x0: 300, y0: 50, x1: 700, y1: 750 };
const bare = () => true;

describe('where the cat sits', () => {
  it('beside the card, never over it, and inside the desk view', () => {
    const s = findSeat(view, [card], bare)!;
    const box = seatBox(s.x, s.y, s.size);
    expect(overlaps(box, card)).toBe(false);
    expect(box.x0).toBeGreaterThanOrEqual(0);
    expect(box.x1).toBeLessThanOrEqual(view.w);
    expect(box.y1).toBeLessThanOrEqual(view.h);
    expect(s.size).toBe(SIZES[0]);
    expect(s.from).toBe(s.x < 500 ? -1 : 1);
  });

  it('gets smaller where there is less room, and stays away when there is none', () => {
    const narrow = findSeat({ w: 660, h: 800 }, [{ x0: 130, y0: 0, x1: 530, y1: 800 }], bare)!;
    expect(narrow.size).toBeLessThan(SIZES[0]);
    expect(findSeat({ w: 500, h: 800 }, [{ x0: 40, y0: 0, x1: 460, y1: 800 }], bare)).toBeNull();
  });

  it('keeps off the controls and the pieces on the desk', () => {
    const left = { x0: 0, y0: 0, x1: 300, y1: 800 };
    const s = findSeat(view, [card, left], bare)!;
    expect(s.x).toBeGreaterThan(700);
    expect(findSeat(view, [card], () => false)).toBeNull();
  });
});
