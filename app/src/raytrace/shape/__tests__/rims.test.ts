import { describe, expect, it } from 'vitest';
import { crestDim, crushedAt, squeezeAt, tiltAt, turnedAt } from '../rims';

const spots = Array.from({ length: 2000 }, (_, i) => i * 0.1);

describe('the rims of cut pieces and the outer fold are uneven (RND-227)', () => {
  it('turns the rim over in runs: some of an edge, not all of it, and over softly', () => {
    const turned = spots.map((x) => turnedAt(x, 0, 5)), over = turned.map((t) => t > 0.5), share = over.filter(Boolean).length / over.length;
    expect(share).toBeGreaterThan(0.1);
    expect(share).toBeLessThan(0.6);
    // (runs, not speckle, and no step from one tenth of a mm to the next)
    expect(over.filter((t, i) => i && t !== over[i - 1]).length).toBeLessThan(90);
    expect(Math.max(...turned.map((t, i) => (i ? Math.abs(t - turned[i - 1]) : 0)))).toBeLessThan(0.5);
    expect(squeezeAt(1, 2, 5)).toBeGreaterThan(0);
  });

  it('takes the light as the face does where the rim was left as cut, and more only where it was rolled', () => {
    const tilts = spots.map((x) => tiltAt(x, 0, 5, 0.5));
    expect(Math.min(...tilts)).toBe(0);
    expect(Math.max(...tilts)).toBeLessThan(0.3);
    expect(tilts.filter((t) => t < 0.02).length / tilts.length).toBeGreaterThan(0.3);
  });

  it('crushes a fold only beside its crease, and dims all of its crest, a little unevenly', () => {
    expect(crushedAt(12, 0, 5, 1)).toBe(0);
    expect(crushedAt(12, 2, 5, 1)).toBe(0);
    expect(Math.max(...spots.map((x) => Math.abs(crushedAt(x, 0.08, 5, 1))))).toBeLessThan(0.02);
    const dim = spots.map((x) => crestDim(x, 5)), mean = dim.reduce((a, b) => a + b, 0) / dim.length;
    expect(mean).toBeGreaterThan(0.1);
    expect(mean).toBeLessThan(0.28);
    expect(Math.max(...dim.map((d, i) => (i ? Math.abs(d - dim[i - 1]) : 0)))).toBeLessThan(0.05);
  });
});
