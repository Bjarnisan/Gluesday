/** The card on its table (docs/research/REALISM_GAPS.md G3): turned, no seam along an edge, lifted at a corner or two. */
import { describe, expect, it } from 'vitest';
import { CARD_LIFT_MM, PLANK_MM, SEAM_CLEAR_MM, TURN_DEG, seamDistance, tablePlacement, toTable } from '../tablePlace';
import { TABLE_FS, TABLE_LIT_FS } from '../shaders/surface';

const CARDS = [[127, 178], [178, 127], [105, 148], [148, 148], [100, 210]] as const;
const ids = Array.from({ length: 200 }, (_, i) => `p${i}`);

describe('table placement', () => {
  it('turns every card 4 to 12 degrees, to both sides', () => {
    const deg = ids.map((id) => (Math.asin(tablePlacement(id, 127, 178).turn[1]) * 180) / Math.PI);
    for (const d of deg) {
      expect(Math.abs(d)).toBeGreaterThanOrEqual(TURN_DEG[0] - 1e-9);
      expect(Math.abs(d)).toBeLessThanOrEqual(TURN_DEG[1] + 1e-9);
    }
    expect(deg.filter((d) => d > 0).length).toBeGreaterThan(60);
    expect(deg.filter((d) => d < 0).length).toBeGreaterThan(60);
  });

  it('keeps every seam at least 8 mm from an edge it runs along, for the common card sizes', () => {
    for (const [w, h] of CARDS) for (const id of ids) expect(seamDistance(tablePlacement(id, w, h).turn, w, h), `${id} ${w}x${h}`).toBeGreaterThanOrEqual(SEAM_CLEAR_MM);
  });

  it('measures the old placement as a seam on the edge, and a clear one as clear', () => {
    expect(seamDistance([1, 0, 0, 0], 127, 178)).toBe(0);
    expect(seamDistance([1, 0, 400, 60], 127, 178)).toBeLessThanOrEqual(60);
    expect(toTable([1, 0, 5, 7], 10, 20, 127, 178)).toEqual([15, 27]);
  });

  it('is the same every time and differs between cards', () => {
    expect(tablePlacement('a', 127, 178)).toEqual(tablePlacement('a', 127, 178));
    expect(tablePlacement('a', 127, 178)).not.toEqual(tablePlacement('b', 127, 178));
  });

  it('lifts one or two corners, one of them fully', () => {
    for (const id of ids) {
      const up = tablePlacement(id, 127, 178).lift.filter((x) => x > 0);
      expect(up.length === 1 || up.length === 2).toBe(true);
      expect(Math.max(...up)).toBeCloseTo(CARD_LIFT_MM.corner - CARD_LIFT_MM.rest, 9);
    }
  });

  it('the wood has the plank width the seams are kept clear of, and both table passes share the shadow', () => {
    expect(TABLE_FS).toContain(`float pw = ${PLANK_MM.toFixed(1)};`);
    for (const fs of [TABLE_FS, TABLE_LIT_FS]) expect(fs).toContain('float h = cardLift(pmm);');
  });
});
