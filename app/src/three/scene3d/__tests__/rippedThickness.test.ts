import { describe, expect, it } from 'vitest';
import { rippedThickness } from '../build';

describe('the thickness of a sheet ripped along a part of its outline', () => {
  const whole = () => 0.2;
  const ripped = (d: number) => 0.2 * Math.min(1, 0.22 + d);
  // the tear runs along u < 0: there the second line is below 0
  const t = rippedThickness(whole, ripped, (u) => (u < 0 ? -24 : 0));

  it('thins at the tear and nowhere else', () => {
    expect(t(0, -1, 0)).toBeCloseTo(0.044);
    expect(t(0, 1, 0)).toBe(0.2);
    expect(t(5, -1, 0)).toBeCloseTo(0.2);
  });

  it('gives the whole sheet without a spot', () => {
    expect(t(0)).toBe(0.2);
  });

  it('is never thicker than the cut edge, and keeps a lip that stands over the sheet', () => {
    const rim = (d: number) => (d < 1 ? 0.1 : 0.2);
    expect(rippedThickness(rim, () => 0.2, () => -24)(0.5, -1, 0)).toBe(0.1);
    expect(rippedThickness(rim, () => 0.23, () => -24)(5, -1, 0)).toBeCloseTo(0.23);
  });
});
