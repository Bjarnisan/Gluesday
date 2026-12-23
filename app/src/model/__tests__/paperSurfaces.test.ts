/**
 * Paper surface data the shaders rely on (model/papers.ts PAPER_SURFACES; render/shaders/paper.ts paperForm).
 */
import { describe, expect, it } from 'vitest';
import { PAPER_SURFACES, eyeGain, fineOf, formationOf, gainOf, getPaperSurface, grainOf, paleness, specksOf, toothOf } from '../papers';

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

/** The letters on a card are coloured copy paper: they were one flat colour, red, blue and green (RND-179). */
describe('dark dyed paper', () => {
  const LUM = { yellow: 0.49, red: 0.128, green: 0.148, blue: 0.075 };
  /** Change of lightness L* for a relative change of light at this luminance. */
  const dL = (lum: number, rel: number) => 116 * (Math.cbrt(lum * (1 + rel)) - Math.cbrt(lum));

  it('eyeGain makes the same grain about as visible on red, green and blue as on yellow', () => {
    const want = dL(LUM.yellow, 0.02 * eyeGain(LUM.yellow));
    for (const [n, l] of Object.entries(LUM)) {
      expect(dL(l, 0.02 * eyeGain(l)) / want, n).toBeGreaterThan(0.85);
      expect(dL(l, 0.02 * eyeGain(l)) / want, n).toBeLessThan(1.4);
    }
    expect(eyeGain(0.9)).toBe(1);
    expect(eyeGain(0)).toBeLessThanOrEqual(2.6);
  });
  it('only papers with a dyed value of their own are strengthened: tissue and construction were set on coloured sheets', () => {
    expect(gainOf(PAPER_SURFACES.printer, LUM.blue, 0.05)).toBeCloseTo(eyeGain(LUM.blue), 12);
    expect(gainOf(PAPER_SURFACES.printer, 0.9, 0.9)).toBe(1);
    expect(gainOf(PAPER_SURFACES.tissue, LUM.blue, 0.05)).toBe(1);
    expect(gainOf(PAPER_SURFACES.construction, LUM.blue, 0.05)).toBe(1);
  });
  it('coloured copy paper has the grain of coloured card; white copy paper stays as it is', () => {
    const p = PAPER_SURFACES.printer, c = PAPER_SURFACES.cardstock;
    expect(grainOf(p, 0.05)).toBeGreaterThan(grainOf(c, 0.05) * 0.8);
    expect(grainOf(p, 1)).toBeCloseTo(p.toothAlbedo, 12);
    expect(grainOf(c, 0.05)).toBe(toothOf(c, 0.05));
  });
  it('undyed specks and fine fibre: none on white, specks only where the colour is deep', () => {
    const p = PAPER_SURFACES.printer;
    expect(specksOf(p, 1, eyeGain(0.9))).toBe(0);
    expect(specksOf(p, 0.05, eyeGain(LUM.blue))).toBeGreaterThan(specksOf(p, 0.05, eyeGain(LUM.yellow)) * 5);
    expect(fineOf(p, 0)).toBe(0);
    expect(fineOf(p, 1)).toBeGreaterThan(0.5);
    // (kraft has its fibres in a tile of its own)
    expect(fineOf(PAPER_SURFACES.kraft, 0)).toBe(0);
  });
});
