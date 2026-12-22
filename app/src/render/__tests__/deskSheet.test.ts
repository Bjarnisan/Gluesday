/** The mat as a body (deskSheet.ts), and the print of the mat cut out of the desk shader. */
import { describe, expect, it } from 'vitest';
import { matMesh } from '../deskSheet';
import { DESK_FS, MAT_INK, MAT_PRINT_FUNCS } from '../shaders/desk';
import { MAT_THICK_MM, workSurfaceFor } from '../workSurface';

describe('the mat as a body', () => {
  for (const hand of ['right', 'left'] as const) it(`has the size and place of the painted mat (${hand})`, () => {
    const s = workSurfaceFor(105, 148, hand, 'kraft'), { positions: p } = matMesh(s);
    const xs = [], ys = [], zs = [];
    for (let i = 0; i < p.length; i += 3) (xs.push(p[i]), ys.push(p[i + 1]), zs.push(p[i + 2]));
    expect(Math.min(...xs)).toBeCloseTo(s.mat.x, 3);
    expect(Math.max(...xs)).toBeCloseTo(s.mat.x + s.mat.w, 3);
    expect(Math.min(...ys)).toBeCloseTo(s.mat.y, 3);
    expect(Math.max(...ys)).toBeCloseTo(s.mat.y + s.mat.h, 3);
    expect(Math.max(...zs)).toBe(0);
    expect(Math.min(...zs)).toBeLessThan(-MAT_THICK_MM); // (it stands on the table)
  });

  it('every face looks outwards, for an eye that has y up', () => {
    const { positions: p, normals: n, indices } = matMesh(workSurfaceFor(148, 210, 'right', 'midnight'));
    const at = (a: Float32Array, i: number): number[] => [a[3 * i], -a[3 * i + 1], a[3 * i + 2]];
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => at(p, indices[t + k])), m = at(n, indices[t]);
      const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
      const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      if (Math.hypot(...f) < 1e-9) continue;
      expect(f[0] * m[0] + f[1] * m[1] + f[2] * m[2]).toBeGreaterThan(0);
    }
  });

  it('the print is one piece of text, in the desk shader and for others', () => {
    expect(DESK_FS.split(MAT_PRINT_FUNCS)).toHaveLength(2);
    expect(DESK_FS.split(MAT_INK)).toHaveLength(2);
  });
});
