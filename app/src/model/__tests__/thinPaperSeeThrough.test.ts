import { describe, expect, it } from 'vitest';
import { PAPER_TYPES, SEE_THROUGH_MAX, getPaperSurface, getPaperType, thinPaperSeeThrough } from '../papers';
import { TRANSMIT_MIN_T } from '../../render/light';

/** The framebuffer blend of the piece pass: premultiplied (ONE, ONE_MINUS_SRC_ALPHA) with alpha = 1 - k over an opaque card. */
const blend = (paperLit: number, cardBelow: number, k: number): number => paperLit * (1 - k) + cardBelow * k;

const k = (id: string) => {
  const p = getPaperType(id as never);
  return thinPaperSeeThrough(p, getPaperSurface(p.id).sss.T);
};

describe('thin paper see-through (thin-paper-see-through)', () => {
  it('thin office, magazine and wrapping paper get a small positive see-through, below the cap', () => {
    for (const id of ['printer', 'magazine', 'wrapping']) {
      expect(k(id)).toBeGreaterThan(0.005);
      expect(k(id)).toBeLessThanOrEqual(SEE_THROUGH_MAX);
    }
    expect(k('printer')).toBeCloseTo(0.0196, 4);
  });

  it('opaque papers (the Paper-Q4 default cardstock, kraft, construction, photo papers, foil, glitter) are exactly 0', () => {
    for (const id of ['cardstock', 'construction', 'glossy-photo', 'matte-photo', 'kraft', 'cardboard', 'watercolor', 'foil', 'glitter']) {
      expect(k(id)).toBe(0);
    }
  });

  it('transmitting papers keep the frost path and take no cheap see-through on top', () => {
    for (const p of PAPER_TYPES) {
      const T = getPaperSurface(p.id).sss.T;
      if (T >= TRANSMIT_MIN_T) {
        // the Renderer passes 0 for these (transmit) -- the table must not make a thin one also qualify by thickness alone
        expect(p.id === 'tissue' || p.id === 'vellum' || p.id === 'newspaper' || p.id === 'parchment' || p.id === 'washi' || p.id === 'crepe').toBe(true);
      }
    }
    for (const id of ['printer', 'magazine', 'wrapping']) expect(getPaperSurface(id as never).sss.T).toBeLessThan(TRANSMIT_MIN_T);
  });

  it('white paper on a white card is unchanged; a black card shows at most a few percent through', () => {
    const lit = 0.9;
    for (const id of ['printer', 'magazine', 'wrapping']) {
      const kk = k(id);
      expect(blend(lit, lit, kk)).toBeCloseTo(lit, 12);
      expect(blend(lit, 0, kk)).toBeGreaterThan(lit * (1 - SEE_THROUGH_MAX) - 1e-12);
      expect(lit - blend(lit, 0, kk)).toBeLessThanOrEqual(lit * SEE_THROUGH_MAX + 1e-12);
      expect(blend(lit, 1, kk) - lit).toBeLessThan(0.05);
    }
  });

  it('is deterministic, bounded and 0 for a thicker override that lowers T below the gate or a bad T', () => {
    const p = getPaperType('printer');
    expect(thinPaperSeeThrough(p, 0.14)).toBe(thinPaperSeeThrough(p, 0.14));
    expect(thinPaperSeeThrough(p, 0.05)).toBe(0);
    expect(thinPaperSeeThrough(p, Number.NaN)).toBe(0);
    expect(thinPaperSeeThrough(p, 5)).toBe(SEE_THROUGH_MAX);
  });
});
