import { describe, expect, it } from 'vitest';
import { packStroke, unpackStroke } from '../drawing';

describe('stored drawing strokes', () => {
  const path = [[10, 20], [10.05, 20.02], [12.34, 21], [15, 25, 0.5]];

  it('keeps the path to a tenth of a mm and drops points that add nothing', () => {
    const s = packStroke('crayon', '#c81e32', 4, path, 0.25, 7);
    const back = unpackStroke(s);
    expect(back.points.map(([x, y]) => [x, y])).toEqual([[10, 20], [12.3, 21], [15, 25]]);
    expect(back).toMatchObject({ tool: 'crayon', color: '#c81e32', widthMm: 4, skill: 0.25, seed: 7 });
    expect(s.p.every(Number.isInteger)).toBe(true);
  });

  it('keeps a single tap as a dot and lets a flawless hand draw clean', () => {
    const s = packStroke('felt', '#1a1a1a', 1.4, [[1, 1]], 1, 1);
    const back = unpackStroke(s);
    expect(back.points).toEqual([[1, 1]]);
    expect(back.clean).toBe(true);
    expect(back.shake).toBe(0);
  });
});
