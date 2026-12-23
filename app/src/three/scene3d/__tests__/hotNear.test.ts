import { describe, expect, it } from 'vitest';
import { hotGlueNear } from '../glue';
import type { Solid3D } from '../types';

/** A solid with these points (x, y) as the mesh of glue with this look. */
const glue = (look: string, pts: [number, number][]): Solid3D => ({ mesh: { look, position: Float32Array.from(pts.flatMap(([x, y]) => [x, y, 0.5])) } }) as unknown as Solid3D;

describe('where hot glue is near (the rule that keeps a hot-glued piece flat)', () => {
  it('finds hot glue within the reach asked for, and not further', () => {
    const near = hotGlueNear([glue('hot', [[10, -10], [11, -10]])])!;
    expect(near).not.toBeNull();
    expect(near(10.5, -9.5, 0)).toBe(true);
    expect(near(15, -10, 8)).toBe(true);
    expect(near(10, -17, 8)).toBe(true);
    // (cells of 2 mm: 8 mm means 8 to 10)
    expect(near(22, -10, 8)).toBe(false);
    expect(near(22, -10, 40)).toBe(true);
    expect(near(70, -10, 40)).toBe(false);
  });
  it('other glue does not count', () => {
    expect(hotGlueNear([glue('pva', [[10, -10]])])).toBeNull();
    expect(hotGlueNear([])).toBeNull();
  });
});
