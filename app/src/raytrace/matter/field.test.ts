import { describe, expect, it } from 'vitest';
import { bubbleMesh } from './field';

describe('bubbles in hot glue', () => {
  const m = bubbleMesh([[3, 5, 1, 0.2], [9, 9, 2, 0], [8, 5, 1.5, 0.3]], 4);
  it('are upper halves where the glue says, and one of no size is not drawn', () => {
    expect(m.material).toBe(4);
    expect(m.positions.length / 3).toBe(2 * 5 * 12);
    for (let i = 0; i < 60; i++) {
      const [x, y, z] = m.positions.subarray(3 * i);
      expect(Math.hypot(x - 3, y - 5, z - 1)).toBeCloseTo(0.2, 5);
      expect(z).toBeGreaterThanOrEqual(1 - 1e-6);
    }
  });
  it('face up and out, every triangle of them', () => {
    const p = m.positions, n = m.normals;
    for (let i = 0; i < m.indices.length; i += 3) {
      const [a, b, c] = m.indices.subarray(i), e = (k: number, d: number): number => p[3 * k + d] - p[3 * a + d];
      const g = [e(b, 1) * e(c, 2) - e(b, 2) * e(c, 1), e(b, 2) * e(c, 0) - e(b, 0) * e(c, 2), e(b, 0) * e(c, 1) - e(b, 1) * e(c, 0)];
      expect(g[2]).toBeGreaterThan(0);
      expect(g[0] * n[3 * a] + g[1] * n[3 * a + 1] + g[2] * n[3 * a + 2]).toBeGreaterThan(0);
    }
  });
});
