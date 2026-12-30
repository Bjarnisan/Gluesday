import { describe, expect, it } from 'vitest';
import { crestShade, crushedAt, squeezeAt, toned, turnedAt } from '../rims';

const spots = Array.from({ length: 2000 }, (_, i) => i * 0.1);

describe('the rims of cut pieces and the outer fold are uneven (RND-227)', () => {
  it('turns the rim over in runs: some of an edge, not all of it', () => {
    const turned = spots.map((x) => turnedAt(x, 0, 5) > 0.5), share = turned.filter(Boolean).length / turned.length;
    expect(share).toBeGreaterThan(0.1);
    expect(share).toBeLessThan(0.6);
    // (runs, not speckle: few changes from one spot to the next)
    expect(turned.filter((t, i) => i && t !== turned[i - 1]).length).toBeLessThan(90);
    expect(squeezeAt(1, 2, 5)).toBeGreaterThan(0);
  });

  it('keeps every triangle of a side once, none lighter than the face', () => {
    const positions = new Float32Array(spots.length * 9), indices = Uint32Array.from({ length: spots.length * 3 }, (_, i) => i);
    spots.forEach((x, k) => positions.set([x, 0, 0, x + 0.07, 0, 0, x, 0, 0.3], 9 * k));
    const parts = toned({ positions, indices, material: 0 } as never, 0.5, 5);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.reduce((n, p) => n + p.mesh.indices.length, 0)).toBe(indices.length);
    for (const p of parts) expect(p.tone).toBeGreaterThan(0.5), expect(p.tone).toBeLessThanOrEqual(1);
  });

  it('crushes a fold only beside its crease, and shades its crest unevenly', () => {
    expect(crushedAt(12, 0, 5, 1)).toBe(0);
    expect(crushedAt(12, 2, 5, 1)).toBe(0);
    expect(Math.max(...spots.map((x) => Math.abs(crushedAt(x, 0.08, 5, 1))))).toBeLessThan(0.06);
    const shade = spots.map((x) => crestShade(x, 5, 0.7));
    expect(Math.min(...shade)).toBeLessThan(0.15);
    expect(Math.max(...shade)).toBeGreaterThan(0.6);
  });
});
