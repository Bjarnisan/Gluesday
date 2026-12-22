import { describe, expect, it } from 'vitest';
import type { PageId } from '../../../../model/pages';
import type { Scene3D } from '../../../../three/scene3d/types';
import { behind, bentOf, crumpleOf, LEAVES, fromFold, poseBook, type Book, type Pose } from '../book';

const page = { version: 'p', sheets: [{ id: 'card', material: { thicknessMm: 0.3 }, materialVersion: 'm' }], solids: [], lights: [], camera: { position: [0, 0, 500], target: [0, 0, 0] } } as unknown as Scene3D;
const pages = { front: page, 'inside-left': page, 'inside-right': page, back: page } as Record<PageId, Scene3D>;
const PAGES: PageId[] = ['front', 'inside-left', 'inside-right', 'back'];
const hills = (x: number, y: number) => 3 + 3 * Math.sin(x / 7) * Math.cos(y / 9);
const book = (fold: 'side' | 'top', creased = true): Book => {
  const size = { fold, W: 100, H: 140 };
  const all = <T>(v: T) => Object.fromEntries(PAGES.map((p) => [p, v])) as Record<PageId, T>;
  return { ...size, t: 0.3, pages, crease: { off: 0, skew: 0 }, ...(creased ? { crumple: crumpleOf(size, all(hills), all((x: number, y: number): [number, number] => [x > 50 ? -2 : 2, y > -70 ? -1.5 : 1.5])) } : {}) };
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

  // rises to 4 mm at the free edges and in the middle of the page
  const bend = (x: number, y: number) => 4 * ((x - 50) / 50) ** 2 * ((y + 70) / 70) ** 2 + Math.sin((Math.PI * x) / 100);
  for (const fold of ['side', 'top'] as const) {
    const size = { fold, W: 100, H: 140 };
    // one piece on the front, 40 mm wide and 0.1 mm over the card, as the scene of a flat page has it
    const mesh = { position: new Float32Array([30, -100, 0.4, 70, -100, 0.4, 70, -60, 0.4, 30, -60, 0.4]), normal: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), index: new Uint32Array([0, 1, 2, 0, 2, 3]) };
    const front = { ...page, sheets: [...page.sheets, { ...page.sheets[0], id: 'piece', mesh }] } as unknown as Scene3D;
    const b: Book = { ...size, t: 0.3, pages: { ...pages, front }, crease: { off: 0, skew: 0 }, crumple: bentOf(size, bend) };

    it(`${fold} fold: a card that was never crumpled bends a little; it never goes under the table, and shut the panels do not touch`, () => {
      for (const pose of [at({}), at({ theta: 0.1 }), at({ theta: 1.5 }), at({ theta: 1.4, stand: 1 }), at({ theta: 0.1, flip: 1 })]) expect(poseBook(b, pose, 'k').min[2]).toBeGreaterThan(-0.05);
      for (let x = 0; x <= 100; x += 5) for (let y = 0; y >= -140; y -= 7) expect(b.crumple!.at.front(x, y)[0]).toBeGreaterThanOrEqual(b.crumple!.at['inside-right'](x, y)[0]);
      expect(poseBook(b, at({ theta: 0.02 }), 'k').max[2]).toBeGreaterThan(4);
    });

    it(`${fold} fold: what is glued on goes with it and leans as the paper does`, () => {
      const { scene } = poseBook(b, at({ theta: 0.02 }), 'k'), piece = scene.sheets[LEAVES].mesh, leaf = scene.sheets.find((s) => s.id === 'card-front')!.mesh;
      for (let k = 0; k < 4; k++) {
        // the nearest point of the face
        let best = 1e9, i0 = 0;
        for (let i = 0; i < leaf.position.length; i += 3) {
          const d = Math.hypot(...[0, 1, 2].map((o) => leaf.position[i + o] - piece.position[3 * k + o]));
          if (leaf.normal[i + 2] > 0.5 && d < best) (best = d), (i0 = i);
        }
        const n = [0, 1, 2].map((o) => leaf.normal[i0 + o]);
        const over = [0, 1, 2].reduce((a, o) => a + n[o] * (piece.position[3 * k + o] - leaf.position[i0 + o]), 0);
        expect(over).toBeGreaterThan(0.05);
        expect(over).toBeLessThan(0.2);
        for (let o = 0; o < 3; o++) expect(Math.abs(piece.normal[3 * k + o] - n[o])).toBeLessThan(0.03);
      }
    });
  }

  it('a smooth card has the faces it always had', () => {
    const count = (b: Book) => poseBook(b, at({}), 'k').scene.sheets[0].mesh.position.length / 3;
    expect(count(book('side', false))).toBe(2 * 45 * 17 + 4 * 2 * (44 + 16));
    expect(count(book('side'))).toBeGreaterThan(10_000);
  });
});
