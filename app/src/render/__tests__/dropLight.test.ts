import { describe, expect, it } from 'vitest';
import { DROP_LIGHT, DROP_LIGHT_ENABLED, DROP_MATERIALS } from '../shaders/dropLight';

describe('drop light model (unwired)', () => {
  it('is off and exposes the shading entry points', () => {
    expect(DROP_LIGHT_ENABLED).toBe(false);
    for (const fn of ['dlStencil', 'dlKeyGain', 'dlMirror', 'dlShade']) expect(DROP_LIGHT).toContain(fn + '(');
  });

  it('has physically plausible numbers for every glue', () => {
    for (const [id, m] of Object.entries(DROP_MATERIALS)) {
      expect(m.ior, id).toBeGreaterThan(1.3);
      expect(m.ior, id).toBeLessThan(1.6);
      const f0 = ((m.ior - 1) / (m.ior + 1)) ** 2;
      expect(f0, id).toBeGreaterThan(0.019);
      expect(f0, id).toBeLessThan(0.055);
      expect(m.edgeDeg, id).toBeGreaterThan(0);
      expect(m.edgeDeg, id).toBeLessThanOrEqual(110);
      for (const v of [...m.sigA, m.sigS, m.rough, m.contact, m.soakK]) expect(v, id).toBeGreaterThanOrEqual(0);
      expect(m.contact, id).toBeLessThanOrEqual(1);
      expect(m.soakK, id).toBeLessThan(1);
    }
  });

  it('a dome focuses and a steep edge spreads (the first-order area ratio)', () => {
    // det = 1 + tau . grad h + (1 - 1/n) h laplace h, lamp straight overhead, n = 1.5, spherical cap of radius R
    const n = 1.5, R = 2, h = 1.2;
    const top = 1 + (1 - 1 / n) * h * (-2 / R); // crest: slope 0, laplace = -2/R
    expect(top).toBeLessThan(1); // focused: brighter than bare card
    expect(1 / top).toBeLessThan(4.5);
    const s = 1.5; // steep flank near the edge, thin: tau points uphill, about (1 - 1/n) * slope for small angles
    const edge = 1 + (1 - 1 / n) * s * s + (1 - 1 / n) * 0.1 * (-2 / R);
    expect(edge).toBeGreaterThan(1); // spread: darker
  });
});
