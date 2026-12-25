/** Shine in a photo: light on foil keeps its folds, white paper keeps its colour. */
import { describe, expect, it } from 'vitest';
import { HIGH, high, PHOTO_PRESENT_WGSL } from '../wgsl';

describe('the top of the curve', () => {
  // (as it is seen, 0..1, of light that is y times that on white paper: wgsl.ts roll)
  const seen = (y: number): number => 1.055 * (0.9547 + 0.2535 * (y - 1)) ** (1 / 2.4) - 0.055;
  const steps = (f: (v: number) => number): number[] => [1.5, 2, 3, 4, 6, 8].map((y) => Math.round(255 * f(seen(y))));

  it('light of 1.5 to 8 times white paper is not all one white', () => {
    const now = steps(high), old = steps((v) => Math.min(1, v));
    expect(new Set(now).size).toBeGreaterThan(3);
    expect(Math.max(...now)).toBeLessThan(254);
    // (as it was: cut off)
    expect(Math.min(...old)).toBeGreaterThanOrEqual(254);
  });

  it('whatever white paper can be is left alone, and lighter always stays lighter', () => {
    for (let v = 0; v <= HIGH; v += 0.01) expect(high(v)).toBe(v);
    for (let v = HIGH; v < 1.4; v += 0.01) expect(high(v + 0.01)).toBeGreaterThan(high(v));
    expect(high(99)).toBe(1);
  });

  it('is the last step in the shader too', () => {
    expect(PHOTO_PRESENT_WGSL).toContain('return high(out + V0.finish.w');
    expect(PHOTO_PRESENT_WGSL).toContain(`min(v, vec3f(${HIGH}))`);
  });
});
