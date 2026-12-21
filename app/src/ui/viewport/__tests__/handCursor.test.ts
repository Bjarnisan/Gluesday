import { describe, expect, it } from 'vitest';
import { HAND_TOOLS, handCursorSpec, handWobble, handWobbleAmplitude } from '../handCursor';

const SKILLS = [0, 0.25, 0.5, 0.75, 1];

describe('handCursor spec', () => {
  it('every tool at every skill has an SVG data URI and a hot-spot inside the image', () => {
    for (const t of HAND_TOOLS)
      for (const s of SKILLS) {
        const c = handCursorSpec(t, s);
        expect(c.dataUri.startsWith('data:image/svg+xml,')).toBe(true);
        expect(decodeURIComponent(c.dataUri)).toContain('<svg');
        expect(c.hotspot[0]).toBeGreaterThanOrEqual(0);
        expect(c.hotspot[0]).toBeLessThan(c.size);
        expect(c.hotspot[1]).toBeLessThan(c.size);
        expect(c.dataUri.length).toBeLessThan(4096);
        expect(c.css).toContain(`${c.hotspot[0]} ${c.hotspot[1]},`);
      }
  });
  it('the hot-spot (as a fraction of the image) is the same at every skill; the drawing changes', () => {
    for (const t of HAND_TOOLS) {
      const lo = handCursorSpec(t, 0);
      const hi = handCursorSpec(t, 1);
      expect(lo.hotspot[0] / lo.size).toBeCloseTo(hi.hotspot[0] / hi.size, 1);
      expect(lo.hotspot[1] / lo.size).toBeCloseTo(hi.hotspot[1] / hi.size, 1);
      expect(lo.dataUri).not.toBe(hi.dataUri);
      expect(lo.size).toBeGreaterThan(hi.size);
    }
  });
  it('tools differ and skill is clamped', () => {
    expect(handCursorSpec('scissors', 0.5).dataUri).not.toBe(handCursorSpec('knife', 0.5).dataUri);
    expect(handCursorSpec('glue', -3)).toEqual(handCursorSpec('glue', 0));
    expect(handCursorSpec('glue', NaN)).toEqual(handCursorSpec('glue', 0));
  });
});

describe('handWobble', () => {
  it('is deterministic and seed dependent', () => {
    expect(handWobble(0, 1.3, 7)).toEqual(handWobble(0, 1.3, 7));
    expect(handWobble(0, 1.3, 7)).not.toEqual(handWobble(0, 1.3, 8));
  });
  it('is zero at God-like and bounded by 3 px at Daycare', () => {
    for (let t = 0; t < 5; t += 0.37) expect(handWobble(1, t, 3)).toEqual({ dx: 0, dy: 0 });
    let max = 0;
    for (let t = 0; t < 20; t += 0.05) {
      const w = handWobble(0, t, 3);
      max = Math.max(max, Math.abs(w.dx), Math.abs(w.dy));
    }
    expect(max).toBeGreaterThan(1);
    expect(max).toBeLessThanOrEqual(3);
  });
  it('amplitude falls monotonically with skill', () => {
    const a = SKILLS.map(handWobbleAmplitude);
    for (let i = 1; i < a.length; i++) expect(a[i]).toBeLessThan(a[i - 1]);
    expect(a[4]).toBe(0);
  });
});
