import { describe, expect, it } from 'vitest';
import { getPaperType } from '../../model/papers';
import { feltHairs } from '../matter/feltHairs';

/** Felt (RND-233): in photo quality a mat of loose fibres over the face and round the outline. */
describe('the hairs of felt', () => {
  // a square of 10 mm, its face at z = 1
  const face = {
    positions: new Float32Array([0, 0, 1, 10, 0, 1, 10, 10, 1, 0, 10, 1]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  };
  it('is a paper one can pick', () => {
    expect(getPaperType('felt').name).toBe('Felt');
  });
  it('stands over the face and out past the outline, not far from either', () => {
    const { positions: p, indices } = feltHairs(face, 7);
    expect(indices.length).toBeGreaterThan(1000);
    let out = 0, top = 0;
    for (let i = 0; i < p.length; i += 3) {
      out = Math.max(out, -p[i], p[i] - 10, -p[i + 1], p[i + 1] - 10);
      top = Math.max(top, p[i + 2] - 1);
    }
    expect(out).toBeGreaterThan(0.5);
    expect(out).toBeLessThan(2);
    expect(top).toBeGreaterThan(0.3);
    expect(top).toBeLessThan(2);
  });
  it('is the same every time for a seed', () => {
    expect(feltHairs(face, 7).positions).toEqual(feltHairs(face, 7).positions);
    expect(feltHairs(face, 8).positions).not.toEqual(feltHairs(face, 7).positions);
  });
});
