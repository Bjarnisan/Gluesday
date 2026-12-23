import { describe, expect, it } from 'vitest';
import { insideRings, runsUnder } from '../onHot';

const square: [number, number][][] = [[[10, 10], [20, 10], [20, 20], [10, 20]]];
const frame: [number, number][][] = [...square, [[13, 13], [17, 13], [17, 17], [13, 17]]];

describe('does a stroke of hot glue run under a piece (glue/onHot.ts)', () => {
  it('a point is inside an outline, and not inside its hole', () => {
    expect(insideRings(square, 15, 15)).toBe(true);
    expect(insideRings(square, 25, 15)).toBe(false);
    expect(insideRings(frame, 15, 15)).toBe(false);
    expect(insideRings(frame, 11.5, 15)).toBe(true);
  });
  it('a dot under the piece, a line that crosses it between its points, and a line 5 mm beside it', () => {
    expect(runsUnder(square, [[15, 15]], 0.5)).toBe(true);
    expect(runsUnder(square, [[0, 15], [30, 15]], 0.5)).toBe(true);
    expect(runsUnder(square, [[0, 25], [30, 25]], 0.5)).toBe(false);
    expect(runsUnder(square, [[5, 5]], 0.5)).toBe(false);
    // (through the hole only: not under paper)
    expect(runsUnder(frame, [[14, 15], [16, 15]], 0.5)).toBe(false);
  });
});
