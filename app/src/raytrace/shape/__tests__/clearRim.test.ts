/** Clear tape that lies loose is milky in places: a photo must still have the film between them (no holes in the strip). */
import { describe, expect, it } from 'vitest';
import { rimOf } from '../film';

const strip = (parts: number[][]): number[] => parts.flatMap(([a, s]) => Array<number>(Math.round(1000 * s)).fill(a));

describe('where a strip of clear tape ends, in a photo', () => {
  it('lies under its plain film, however much of it is milky', () => {
    // (as painted at Daycare: plain film 14 to 16 of 255, the loose veil 32 to 77)
    const loose = strip([[14, 0.08], [16, 0.12], [20, 0.2], [34, 0.5], [77, 0.1]]);
    expect(rimOf(loose)).toBeGreaterThan(16); // (the measure of other films: the plain film would be cut away)
    expect(rimOf(loose, 0, 1, true)).toBeLessThan(14);
  });
  it('is where it was for a strip that is alike all over', () => {
    for (const even of [strip([[10, 0.7], [15, 0.2], [29, 0.1]]), strip([[160, 0.5], [172, 0.45], [203, 0.05]])])
      expect(rimOf(even, 0, 1, true)).toBe(rimOf(even));
  });
});
