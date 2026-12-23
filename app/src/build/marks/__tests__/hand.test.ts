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
  it('a drawn scribble turns in small loops; laid-out letters keep their curve', () => {
    const points = [[0, 0], [30, 0], [30, 1.7], [0, 1.7], [0, 3.4], [30, 3.4]];
    const past = (drawn?: boolean) => Math.max(...handStroke({ tool: 'felt', color: '#000000', widthMm: 2, points, skill: 0.9, shake: 0, drawn }, 0).map((s) => Math.max(s.x - 30, -s.x)));
    expect(past(true)).toBeGreaterThan(0.3);
    expect(past(true)).toBeLessThan(1.3);
    expect(past()).toBeGreaterThan(3);
    // (evenly spaced points: no difference at all)
    const even = { ...stroke(0.5), points: [[0, 0], [5, 1], [10, 0], [14, 3]] };
    expect(handStroke({ ...even, drawn: true }, 0)).toEqual(handStroke(even, 0));
  });
});
