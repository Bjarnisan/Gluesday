import { describe, expect, it } from 'vitest';
import { emptyGround, Spill } from '../sim';

function paper(w = 90, h = 90) {
  const g = emptyGround(w, h, 1);
  g.onCard.fill(1);
  g.cap.fill(0.2);
  g.rate.fill(0.3);
  g.z.fill(0.35);
  return g;
}
const total = (a: Float32Array) => a.reduce((x, y) => x + y, 0);
const run = (s: Spill, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) s.step(1 / 60);
};

describe('spill', () => {
  it('flows out, is drunk, and loses no water on the way', () => {
    const s = new Spill(paper());
    s.pour(45, 45, 6, 1500);
    const before = total(s.h) + total(s.s);
    run(s, 2);
    expect(total(s.h) + total(s.s)).toBeCloseTo(before, -1);
    expect(s.wetMax[45 * 90 + 60]).toBeGreaterThan(0);
    expect(s.h[45 * 90 + 85]).toBe(0);
  });

  it('runs downhill when the card is tilted', () => {
    const s = new Spill(paper());
    s.pour(45, 45, 6, 1500);
    s.tiltX = 0.1;
    run(s, 3);
    let left = 0, right = 0;
    for (let j = 0; j < 90; j++) for (let i = 0; i < 90; i++) (i < 45 ? (left += s.wetMax[j * 90 + i]) : (right += s.wetMax[j * 90 + i]));
    expect(right).toBeGreaterThan(left * 1.3);
  });

  it('wax takes nothing, and dye spreads from coloured paper into the white', () => {
    const g = paper();
    for (let j = 30; j < 60; j++) {
      g.wax[j * 90 + 50] = 1;
      g.cap[j * 90 + 50] = 0;
      g.dye[(j * 90 + 40) * 3 + 1] = 1;
      g.dyeLeft[j * 90 + 40] = 1;
    }
    const s = new Spill(g);
    s.pour(43, 45, 9, 1500);
    run(s, 4);
    expect(s.s[45 * 90 + 50]).toBe(0);
    expect(s.ink[(45 * 90 + 38) * 3 + 1]).toBeGreaterThan(0);
  });

  it('dries to a stain darker at its edge than in its middle', () => {
    const s = new Spill(paper());
    s.pour(45, 45, 8, 900);
    run(s, 3);
    for (let i = 0; i < 900; i++) s.dry(1 / 15);
    s.updateTide();
    expect(s.wetness()).toBeLessThan(0.05);
    // the outline at the furthest reach of the wet is darker than anything inside
    let edge = 45;
    for (let i = 45; i < 86; i++) if (s.wetMax[45 * 90 + i] > 0.22) edge = i;
    expect(s.tide[45 * 90 + edge]).toBeGreaterThan(0.1);
    expect(s.tide[45 * 90 + edge]).toBeGreaterThan(3 * s.tide[45 * 90 + Math.round((45 + edge) / 2)]);
  });

  it('a quick towel takes most of the liquid and leaves a paler stain than none', () => {
    const left = (towel: boolean): number => {
      const s = new Spill(paper());
      s.pour(45, 45, 8, 1500);
      run(s, 0.4);
      if (towel) s.dab(45, 45, 24, null, 0.9);
      run(s, 2);
      for (let i = 0; i < 900; i++) s.dry(1 / 15);
      return total(s.snapshot().stain);
    };
    expect(left(true)).toBeLessThan(left(false) * 0.5);
  });

  it('a towel takes liquid away', () => {
    const s = new Spill(paper());
    s.pour(45, 45, 8, 1500);
    const before = total(s.h);
    expect(s.dab(45, 45, 20, null, 0.8)).toBeGreaterThan(0);
    expect(total(s.h)).toBeLessThan(before * 0.6);
  });
});
