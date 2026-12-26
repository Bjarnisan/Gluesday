/** Dyed construction paper in a photo: half its felt, rounder, clouds in the dye. No other paper changes. */
import { describe, expect, it } from 'vitest';
import type { RtMaterial } from '../../scene';
import { BODY_WGSL } from '../body';
import { dyedUneven, NATURE_WGSL } from '../nature';
import { MATTER_FLOATS, matterRows } from '../table';

const FLOC = 16, FELT = 24; // pulp.x and felt.x in a row
const nature = { size: 1, turn: 0, hairs: 0, floc: 0.02, flocMm: 2, grain: 1, dye: 1 };
const row = (matter: string, paper: object): number[] => {
  const m = { color: [0.1, 0.3, 0.2], transmit: 0, thicknessMm: 0.2, roughness: 1, f0: 0.04, tooth: 0, matter, paper: { seed: 7, ...paper } } as unknown as RtMaterial;
  return Array.from(matterRows([m], ['coarse', 'fine'])).slice(0, MATTER_FLOATS);
};

describe('dyed construction paper in a photo', () => {
  const dyed = row('woolly', { nature }), white = row('woolly', { nature, white: { mm: 5, dabs: 0, share: 0, drift: 0, shade: 1, sheen: 0 } });

  it('shows half the felt of an undyed sheet and keeps its clumps', () => {
    expect(dyed[FELT] / white[FELT]).toBeCloseTo(0.5, 5);
    expect(dyed[FLOC] / white[FLOC]).toBeCloseTo(0.45 / 0.85, 5);   // (0.75 until its grain became fibres, nature.ts streaks: the clumps were the soft blotches no real sheet has)
    expect(dyed[FLOC]).toBeGreaterThan(0);
  });

  it('is the only paper told to be so', () => {
    expect(dyed[FELT + 3]).toBe(1);
    expect(white[FELT + 3]).toBe(0);
    expect(row('card', { nature })[FELT + 3]).toBe(0);
    expect(row('pulp', { nature })[FELT + 3]).toBe(0);
    // (a perfect sheet has no nature)
    expect(row('woolly', {})[FELT + 3]).toBe(0);
  });
});

describe('how uneven its dye is goes by its colour', () => {
  // (linear: the green, yellow, blue, brown and red of the photos it was measured by)
  it('green is calmer, yellow livelier, the others as they were', () => {
    expect(dyedUneven([0.014, 0.195, 0.074])).toBeLessThan(0.6);
    expect(dyedUneven([0.887, 0.539, 0.03])).toBeGreaterThan(1.35);
    for (const c of [[0.012, 0.076, 0.25], [0.195, 0.068, 0.023], [0.527, 0.019, 0.024]] as const) expect(dyedUneven(c)).toBeCloseTo(1, 5);
  });
  it('the shader does the same, for dyed construction paper only', () => {
    expect(NATURE_WGSL).toContain('fn dyedUneven(c: vec3f, own: f32)');
    expect(BODY_WGSL).toContain('select(1.0, dyedUneven(col, own), M.felt.w > 0.5)');
  });
});
