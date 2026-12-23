/** A little print behind an advent door shows only what is seen of the piece on the card. */
import { describe, expect, it } from 'vitest';
import { shownPart, type CutOut } from '../shown';

function cutOut(w: number, h: number, inside: (x: number, y: number) => boolean): CutOut {
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x, y)) data[y * w + x] = 255;
  return { width: w, height: h, data };
}
const whole = (m: CutOut) => ({ x: 0, y: 0, w: m.width, h: m.height });
const everyPixelInside = (m: CutOut, r: { x: number; y: number; w: number; h: number }): boolean => {
  for (let y = Math.floor(r.y); y < Math.ceil(r.y + r.h); y++) for (let x = Math.floor(r.x); x < Math.ceil(r.x + r.w); x++) if (m.data[y * m.width + x] < 200) return false;
  return true;
};

describe('what of a cut-out piece may be printed again', () => {
  it('finds a rectangle that lies wholly inside a round cut-out', () => {
    const m = cutOut(400, 300, (x, y) => (x - 200) ** 2 + (y - 150) ** 2 < 120 ** 2);
    const s = shownPart(m, whole(m), 1.2)!;
    expect(s.rect).not.toBeNull();
    expect(everyPixelInside(m, s.rect!)).toBe(true);
    expect(s.rect!.w / s.rect!.h).toBeCloseTo(1.2, 1);
    // a fair part of the disc: the largest such rectangle holds nearly two thirds of it
    expect(s.rect!.w * s.rect!.h).toBeGreaterThan(0.45 * Math.PI * 120 * 120);
    expect(s.box).toEqual({ x: 81, y: 31, w: 239, h: 239 });
  });

  it('never reaches past the cut-out, whatever its shape', () => {
    const shapes: ((x: number, y: number) => boolean)[] = [
      (x, y) => Math.abs(x - 150) + Math.abs(y - 150) < 110, // a diamond
      (x, y) => (x > 40 && x < 260 && y > 200 && y < 280) || (x > 120 && x < 180 && y > 20 && y < 280), // an upside-down T
      (x, y) => (x - 100) ** 2 + (y - 100) ** 2 < 70 ** 2 || (x - 210) ** 2 + (y - 200) ** 2 < 60 ** 2, // two discs
    ];
    for (const inside of shapes) {
      const m = cutOut(300, 300, inside);
      for (const aspect of [0.6, 1, 1.6]) {
        const s = shownPart(m, whole(m), aspect)!;
        if (s.rect) expect(everyPixelInside(m, s.rect)).toBe(true);
      }
    }
  });

  it('says there is none worth printing for a thin or ragged cut-out: the cut-out itself is printed then', () => {
    // a thin ring: no rectangle inside holds a fair share of it
    const ring = cutOut(300, 300, (x, y) => {
      const d = Math.hypot(x - 150, y - 150);
      return d > 110 && d < 130;
    });
    const s = shownPart(ring, whole(ring), 1.2)!;
    expect(s.rect).toBeNull();
    expect(s.box.w).toBeGreaterThan(250);
  });

  it('stays inside the part of the photo the piece uses', () => {
    const m = cutOut(400, 300, () => true);
    const s = shownPart(m, { x: 100, y: 50, w: 200, h: 100 }, 1.6)!;
    expect(s.rect!.x).toBeGreaterThanOrEqual(100);
    expect(s.rect!.y).toBeGreaterThanOrEqual(50);
    expect(s.rect!.x + s.rect!.w).toBeLessThanOrEqual(300);
    expect(s.rect!.y + s.rect!.h).toBeLessThanOrEqual(150);
  });

  it('takes the print from near the top of a tall cut-out, where a face is', () => {
    const m = cutOut(200, 600, (x, y) => x >= 40 && x < 160 && y >= 20 && y < 580);
    const s = shownPart(m, whole(m), 1.2)!;
    // several places are as good along its height; the one a third down is taken, not the middle or the foot
    if (s.rect) expect(s.rect.y + s.rect.h / 2).toBeLessThan(300);
  });

  it('an empty cut-out gives nothing', () => {
    const m = cutOut(50, 50, () => false);
    expect(shownPart(m, whole(m), 1)).toBeNull();
  });
});
