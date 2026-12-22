import { describe, expect, it } from 'vitest';
import type { PageId } from '../../../../model/pages';
import type { Scene3D } from '../../../../three/scene3d/types';
import { behind, crumpleOf, fromFold, poseBook, type Book, type Pose } from '../book';

const page = { version: 'p', sheets: [{ id: 'card', material: { thicknessMm: 0.3 }, materialVersion: 'm' }], solids: [], lights: [], camera: { position: [0, 0, 500], target: [0, 0, 0] } } as unknown as Scene3D;
const pages = { front: page, 'inside-left': page, 'inside-right': page, back: page } as Record<PageId, Scene3D>;
const PAGES: PageId[] = ['front', 'inside-left', 'inside-right', 'back'];
const hills = (x: number, y: number) => 3 + 3 * Math.sin(x / 7) * Math.cos(y / 9);
const book = (fold: 'side' | 'top', creased = true): Book => {
  const size = { fold, W: 100, H: 140 };
  const all = <T>(v: T) => Object.fromEntries(PAGES.map((p) => [p, v])) as Record<PageId, T>;
  return { ...size, t: 0.3, pages, bow: () => 0, crease: { off: 0, skew: 0 }, ...(creased ? { crumple: crumpleOf(size, all(hills), all((x: number, y: number): [number, number] => [x > 50 ? -2 : 2, y > -70 ? -1.5 : 1.5])) } : {}) };
};
const at = (p: Partial<Pose>): Pose => ({ theta: Math.PI, lag: 0, stand: 0, flip: 0, ...p });

describe('a crumpled card in the 3D card view', () => {
  for (const fold of ['side', 'top'] as const) {
    it(`${fold} fold: both faces of a panel are the same paper, and it is smooth at the fold`, () => {
      const c = book(fold).crumple!;
      for (const [face, other] of [['front', 'inside-left'], ['inside-right', 'back']] as const) {
        const [x, y] = [63, -101], [ox, oy] = behind({ fold, W: 100, H: 140 }, face, x, y);
        expect(fromFold({ fold, W: 100, H: 140 }, face, x, y)).toBeCloseTo(fromFold({ fold, W: 100, H: 140 }, other, ox, oy), 6);
        expect(c.at[other](ox, oy)[0]).toBeCloseTo(-c.at[face](x, y)[0], 6);
      }
      for (const p of PAGES) for (const s of [10, 50, 90]) {
        const [x, y] = fold === 'side' ? [p === 'inside-left' || p === 'back' ? 100 : 0, -s] : [s, p === 'inside-left' ? -140 : 0];
        expect(c.at[p](x, y).map(Math.abs)).toEqual([0, 0, 0]);
      }
    });

    it(`${fold} fold: no ridge goes under the table, lying, half open or standing`, () => {
      const b = book(fold);
      for (const pose of [at({}), at({ theta: 0.1 }), at({ theta: 1.5 }), at({ theta: 2.8 }), at({ theta: 1.4, stand: 1 })]) expect(poseBook(b, pose, 'k').min[2]).toBeGreaterThan(-0.05);
      expect(poseBook(b, at({}), 'k').max[2]).toBeGreaterThan(4);
    });
  }

  it('a smooth card has the faces it always had', () => {
    const count = (b: Book) => poseBook(b, at({}), 'k').scene.sheets[0].mesh.position.length / 3;
    expect(count(book('side', false))).toBe(2 * 45 * 17 + 4 * 2 * (44 + 16));
    expect(count(book('side'))).toBeGreaterThan(10_000);
  });
});
