/** The hole measures of the gates (cut/metrics.ts): what they must still catch. */
import { describe, expect, it } from 'vitest';
import type { CutResult } from '../../build/types';
import type { Vec2 } from '../../model/types';
import { holeMetrics, pooledFacetCv } from '../metrics';
import { MM } from './fixtures';

const poly = (cx: number, cy: number, r: number, n: number): Vec2[] => Array.from({ length: n }, (_, i) => [(cx + r * Math.cos((-2 * Math.PI * i) / n)) * MM, (cy + r * Math.sin((-2 * Math.PI * i) / n)) * MM]);
const sheet: Vec2[] = [[0, 0], [30 * MM, 0], [30 * MM, 20 * MM], [0, 20 * MM]];
const cutWith = (...holes: Vec2[][]): CutResult => ({ rings: [sheet, ...holes], slits: [], creases: [], flaps: [] });

describe('pooled facet lengths', () => {
  it('regular holes stay regular together, also with different numbers of facets', () => {
    expect(pooledFacetCv([[1, 1, 1, 1, 1], [0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6]])).toBeCloseTo(0, 9);
  });
  it('one even hole among uneven ones does not fail them; all nearly even do', () => {
    const uneven = [0.5, 1, 1.5, 0.7, 1.3], even = [1, 1.05, 0.95, 1, 1];
    expect(pooledFacetCv([uneven, uneven, even])).toBeGreaterThan(0.2);
    expect(pooledFacetCv([even, even, even])).toBeLessThan(0.2);
    expect(pooledFacetCv([[1]])).toBeNaN();
  });
});

describe('a hole is found where it was cut', () => {
  const drawn = poly(10, 10, 1.25, 40);
  it('the half moon of a hole snipped on a fold, beside the middle', () => {
    const moon = poly(10, 10, 1.1, 40).filter((p) => p[1] <= 9.95 * MM);
    expect(holeMetrics(cutWith(moon), [drawn], MM)[0].cut).toBe(true);
  });
  it('no hole, or a hole somewhere else, is still not cut', () => {
    expect(holeMetrics(cutWith(), [drawn], MM)[0].cut).toBe(false);
    expect(holeMetrics(cutWith(poly(12.6, 10, 1.1, 24)), [drawn], MM)[0].cut).toBe(false);
  });
});
