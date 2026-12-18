/**
 * Paper surface data the shaders rely on (model/papers.ts PAPER_SURFACES; render/shaders/paper.ts paperForm).
 */
import { describe, expect, it } from 'vitest';
import { PAPER_SURFACES, getPaperSurface } from '../papers';

/** paperForm: the resolved fraction of the coating peel at a pixel footprint (mm). */
const peelVis = (pixMm: number, formMm: number) => {
  const t = Math.min(1, Math.max(0, (pixMm / formMm - 0.06) / (0.25 - 0.06)));
  return 1 - t * t * (3 - 2 * t);
};

describe('paper surfaces', () => {
  it('glossy photo paper: a 0.5-2 mm orange-peel ripple, resolved at export scale 1 (critic paper-K)', () => {
    const s = getPaperSurface('glossy-photo');
    expect(s.peel).toBeGreaterThan(0.01);
    // the peel spans formMm / 4 .. formMm
    expect(s.formMm / 4).toBeGreaterThanOrEqual(0.45);
    expect(s.formMm).toBeLessThanOrEqual(2.05);
    // 300 dpi export at scale 1: 0.085 mm per px, fully resolved; at 0.35 partly moved into roughness
    expect(peelVis(25.4 / 300, s.formMm)).toBeGreaterThan(0.95);
    expect(peelVis(25.4 / 300 / 0.35, s.formMm)).toBeLessThan(0.9);
  });

  it('every surface has a positive formation scale and a sane peel slope', () => {
    for (const [id, s] of Object.entries(PAPER_SURFACES)) {
      expect(s.formMm, id).toBeGreaterThan(0);
      expect(s.peel, id).toBeGreaterThanOrEqual(0);
      expect(s.peel, id).toBeLessThan(0.05);
    }
  });
});
