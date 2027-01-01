/** The picture of a sheet's face (face.ts): the short way for a face that nothing happened to paints what the long way paints; and the lists that triangles are gathered in (soup.ts). */
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../../util/random';
import { finish } from '../../../util/steps';
import { dearFace, paintFace, type FacePlan } from '../face';
import { Soup } from '../soup';

const W = 40, H = 30;
function plan(more: Partial<FacePlan>): FacePlan {
  const r = mulberry32(5), data = Uint8ClampedArray.from({ length: 4 * W * H }, (_, i) => (i % 4 === 3 ? [0, 120, 255][Math.floor(3 * r())] : 256 * r()));
  // (R: distance to the edge, G: no second line, B: folds and slits)
  const fields = Float32Array.from({ length: 4 * W * H }, (_, i) => [12 * r() - 2, 0.4, r() < 0.5 ? 0 : 1.4 * r() - 0.2, 0][i % 4]);
  return { width: W, height: H, data, fields, mmPerTexel: 0.1, tornBandMm: 0, torn: false, seed: 3, core: [0.9, 0.88, 0.85], sheet: [0.8, 0.75, 0.7], plain: null, inkFloor: null, runs: false, page: null, shade: 1, photo: true, pencil: false, ...more };
}

describe('the picture of a face', () => {
  it('is the same by the short way and by the long one where nothing was torn', () => {
    for (const more of [{}, { inkFloor: 0.03 }, { inkFloor: 0.03, runs: true }, { plain: [0.2, 0.4, 0.1] }, { photo: false }, { fields: null, inkFloor: 0.1 }] as Partial<FacePlan>[]) {
      // (a band without a tear and without its line: each texel is thought about, and nothing is found)
      const short = plan(more), long = { ...short, tornBandMm: 0.8 };
      expect([dearFace(short), dearFace(long)]).toEqual([false, true]);
      const a = finish(paintFace(short)).data, b = finish(paintFace(long)).data;
      expect(a.findIndex((v, i) => v !== b[i]), JSON.stringify(more)).toBe(-1);
      expect(new Set(a).size).toBeGreaterThan(3);
    }
  });
});

describe('triangles being gathered', () => {
  it('are all there however many there are, each normal of length one', () => {
    const s = new Soup();
    for (let i = 0; i < 1000; i++) { expect(s.vert(i, 2 * i, 3 * i, 0, 0, i % 7, i / 8, i / 16)).toBe(i); if (i > 1) s.tri(i - 2, i - 1, i); }
    const m = s.mesh();
    expect([m.positions.length, m.normals.length, m.uvs!.length, m.indices.length]).toEqual([3000, 3000, 2000, 2994]);
    expect([...m.positions.slice(2997), ...m.normals.slice(2997), ...m.uvs!.slice(1998), ...m.indices.slice(2991)]).toEqual([999, 1998, 2997, 0, 0, 1, 999 / 8, 999 / 16, 997, 998, 999]);
    expect(m.indices.every((v, k) => v === Math.floor(k / 3) + (k % 3))).toBe(true);
    expect(m.positions.every((v, k) => v === Math.floor(k / 3) * (1 + (k % 3)))).toBe(true);
  });
});
