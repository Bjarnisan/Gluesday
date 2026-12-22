/**
 * Paper surface data the shaders rely on (model/papers.ts PAPER_SURFACES; render/shaders/paper.ts paperForm).
 */
import { describe, expect, it } from 'vitest';
import { PAPER_SURFACES, formationOf, getPaperSurface, paleness, toothOf } from '../papers';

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

/** A dyed craft card shows its fibre bundles more than a white one; other papers have one value for every colour. */
describe('paleness', () => {
  it('a bright yellow card is dyed, though it is nearly as light as white', () => {
    const c = PAPER_SURFACES.cardstock;
    const yellow = paleness(0.8, 0.45, 0.042), white = paleness(0.92, 0.9, 0.83);
    expect(toothOf(c, yellow)).toBe(c.toothDyed);
    expect(formationOf(c, yellow)).toBe(c.formDyed);
    expect(toothOf(c, white)).toBeCloseTo(c.toothAlbedo, 12);
    expect(formationOf(c, white)).toBeCloseTo(c.albedo[0], 12);
  });
});

describe('toothOf', () => {
  it('goes from toothDyed on a deep colour to toothAlbedo on white, evenly', () => {
    const c = PAPER_SURFACES.cardstock;
    expect(toothOf(c, 0.05)).toBe(c.toothDyed);
    expect(toothOf(c, 0.9)).toBeCloseTo(c.toothAlbedo, 12);
    let last = Infinity;
    for (let l = 0; l <= 1; l += 0.05) {
      const v = toothOf(c, l);
      expect(v).toBeLessThanOrEqual(last + 1e-12);
      last = v;
    }
  });
  it('is the same for every colour where the paper has no dyed value', () => {
    for (const l of [0, 0.4, 1]) expect(toothOf(PAPER_SURFACES.printer, l)).toBe(PAPER_SURFACES.printer.toothAlbedo);
  });
  it('dyed office paper stays smoother than dyed card, and its pale hairs are hardly there', () => {
    expect(toothOf(PAPER_SURFACES.printer, 0.1)).toBeLessThan(toothOf(PAPER_SURFACES.cardstock, 0.1) / 3);
    expect(PAPER_SURFACES.printer.albedo[1]).toBeLessThan(0.02);
  });
});
