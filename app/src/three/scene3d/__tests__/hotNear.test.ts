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
  it('asked again at the same place, and over a whole card, it says what a search of the cells round it says', () => {
    const pts = Array.from({ length: 60 }, (_, k): [number, number] => [20 + 0.7 * k, -30 - 9 * Math.sin(k / 6)]), near = hotGlueNear([glue('hot', pts)])!;
    const cells = new Set(pts.map(([x, y]) => `${Math.floor(x / 2)},${Math.floor(y / 2)}`));
    const searched = (x: number, y: number, reach: number): boolean => {
      const i = Math.floor(x / 2), j = Math.floor(y / 2), n = Math.ceil(reach / 2);
      for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) if (a * a + b * b <= n * n && cells.has(`${i + a},${j + b}`)) return true;
      return false;
    };
    for (let twice = 0; twice < 2; twice++) for (const reach of [0, 8, 40]) for (let x = -10; x < 120; x += 3.1) for (let y = 10; y > -100; y -= 3.7) expect(near(x, y, reach), `${x} ${y} ${reach}`).toBe(searched(x, y, reach));
  });
  it('other glue does not count', () => {
    expect(hotGlueNear([glue('pva', [[10, -10]])])).toBeNull();
    expect(hotGlueNear([])).toBeNull();
  });
});
