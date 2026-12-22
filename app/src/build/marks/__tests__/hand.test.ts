import { describe, expect, it } from 'vitest';
import { handStroke } from '../hand';

const stroke = (skill: number) => ({ tool: 'felt' as const, color: '#000000', widthMm: 1, points: [[0, 0], [20, 0], [40, 0]], skill });
const wobble = (skill: number) => Math.max(...handStroke(stroke(skill), 0).map((s) => Math.abs(s.y)));

describe('handStroke', () => {
  it('is deterministic', () => {
    expect(handStroke(stroke(0.3), 2)).toEqual(handStroke(stroke(0.3), 2));
  });
  it('shakes less with more skill', () => {
    expect(wobble(1)).toBeLessThan(wobble(0));
  });
  it('makes up a pressure between 0 and 1 when there is none', () => {
    for (const s of handStroke(stroke(0.5), 0)) {
      expect(s.p).toBeGreaterThan(0);
      expect(s.p).toBeLessThanOrEqual(1);
    }
  });
});
