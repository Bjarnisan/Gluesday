/**
 * No kind of layer may vanish from a turned page: the card with everything (harness/scenes/everyKind) is put on each of the
 * four pages of both folds, and every thing on it is looked for on that page's leaf, where the flat card has it.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { everyKind, KINDS } from '../../../../harness/scenes/everyKind';
import { PAGE_IDS, type FoldKind, type PageId } from '../../../../model/pages';
import { buildScene3D, type Scene3D } from '../../../../three/scene3d';
import { facesOf } from '../../../../three/render/ring';
import { FACE_MID, LEAVES, poseBook, type Book, type Posed } from '../book';

// (the grain of the paper under the pens is baked on a canvas, which node has none of)
vi.mock('../../../../build/marks/tooth', () => ({ paperData: () => ({ tile: Uint8Array.from({ length: 4 << 20 }, (_, i) => 128 + 90 * Math.sin(i / 23) * Math.cos(i / 9001)), warp: new Uint8Array(1024).fill(128) }), toothSampler: () => (x: number, y: number, o: { tooth: number }) => void (o.tooth = Math.sin(40 * x) * Math.cos(40 * y)) }));

let flat: Scene3D;
let bare: Scene3D;
const W = 120, H = 146, t = 0.3;
const LEAF: Record<PageId, string> = { front: 'card-front', 'inside-left': 'card-inside-left', 'inside-right': 'card', back: 'card-back' };
const inside = (p: PageId) => p === 'inside-left' || p === 'inside-right';

beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const E = await import('../../../../engine/Engine');
  E.engine.builder.setWorkers(false);
  const p = await everyKind(false);
  for (const l of p.layers) await E.engine.builder.ensure(p, l);
  flat = buildScene3D(E.engine.renderInput(p), { flat: true });
  bare = { ...flat, sheets: [flat.sheets[0]], solids: [], inks: [] };
}, 120_000);

/** Where a point of a page lies on the card opened flat. */
const opened = (fold: FoldKind, page: PageId, x: number, y: number): [number, number] => {
  if (fold === 'side') return [page === 'inside-left' ? x : page === 'inside-right' ? W + x : page === 'front' ? W - x : 2 * W - x, y];
  // (the back lies turned half round above the front: across and along the other way)
  return [page === 'back' ? W - x : x, page === 'inside-left' ? y : page === 'inside-right' ? y - H : page === 'front' ? -H - y : y - H];
};

const posed = (fold: FoldKind, page: PageId, theta: number, stand = 0): Posed => {
  const pages = Object.fromEntries(PAGE_IDS.map((p) => [p, p === page ? flat : bare])) as Record<PageId, Scene3D>;
  const book: Book = { fold, W, H, t, pages, crease: { off: 0, skew: 0 } };
  return poseBook(book, { theta, lag: 0, stand, flip: 0 }, `k|${fold}|${page}|${theta}|${stand}`);
};

describe.each(['side', 'top'] as const)('%s fold: every kind of thing on a turned page', (fold) => {
  describe.each(PAGE_IDS)('%s', (page) => {
    it('is all there, on this leaf, where the flat card has it', () => {
      const out = posed(fold, page, Math.PI).scene;
      expect(out.sheets.length).toBe(LEAVES + flat.sheets.length - 1);
      expect(out.solids.length).toBe(flat.solids.length);
      expect(out.inks.length).toBe(flat.inks.length);
      for (const [kind, all] of Object.entries(KINDS))
        for (const { id } of all) {
          const was = [...flat.sheets.slice(1), ...flat.solids].filter((s) => s.layerId === id);
          const is = [...out.sheets, ...out.solids].filter((s) => s.layerId === id);
          expect(is.length, `${kind} ${id}`).toBe(was.length);
          expect(is.length + out.inks.filter((q) => q.layerId === id).length, `${kind} ${id}`).toBeGreaterThan(0);
          is.forEach((s, i) => {
            const a = was[i].mesh.position, b = s.mesh.position;
            let off = 0, wrongSide = 0;
            for (let k = 0; k < a.length; k += 3) {
              const [x, y] = opened(fold, page, a[k], a[k + 1]);
              off = Math.max(off, Math.hypot(b[k] - x, b[k + 1] - y));
              // (above the board inside, below it outside; the valley at the fold lifts the sheet by under half a millimetre)
              wrongSide = Math.max(wrongSide, inside(page) ? t - b[k + 2] : b[k + 2] - 0.5);
            }
            // (the dip into the fold draws a strip next to it a hair inwards)
            expect(off, `${kind} ${id} across`).toBeLessThan(1.2);
            expect(wrongSide, `${kind} ${id} side`).toBeLessThan(0.3);
          });
        }
    });

    it('keeps drawing and handwriting on their sheet, placed as on the flat page', () => {
      const out = posed(fold, page, 0.1).scene;
      expect(flat.inks.length).toBeGreaterThan(0);
      out.inks.forEach((q, i) => {
        const was = flat.inks[i];
        expect(q.layerId).toBe(was.layerId);
        expect(q.sheet).toBe(was.sheet === 'card' ? LEAF[page] : was.sheet);
        const sheet = out.sheets.find((s) => s.id === q.sheet)!;
        expect(sheet, q.id).toBeDefined();
        expect(q.above).toBeLessThanOrEqual(out.sheets.length);
        expect(q.above).toBeGreaterThan(out.sheets.indexOf(sheet));
        // what the ink is placed by: the page's own millimetres, however the sheet is turned
        const xy = (sheet.mesh as { inkXY?: Float32Array }).inkXY!;
        expect(xy.length).toBe((sheet.mesh.position.length / 3) * 2);
        if (was.sheet !== 'card') {
          const a = flat.sheets.find((s) => s.id === was.sheet)!.mesh.position;
          for (let k = 0, j = 0; k < a.length; k += 3, j += 2) if (Math.abs(xy[j] - a[k]) + Math.abs(xy[j + 1] - a[k + 1]) > 1e-3) throw new Error(`${q.id}: ink would move`);
        } else {
          const xs = Array.from(xy).filter((_, k) => !(k % 2)), ys = Array.from(xy).filter((_, k) => k % 2);
          expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map((v) => Math.round(v) || 0)).toEqual([0, W, -H, 0]);
        }
      });
    });
  });

  // (light through thin paper and the edge shadow are worked out page by page, as the page lies flat)
  it('every page says which way it is turned, and every point where it is on its page', () => {
    for (const stand of [0, 1]) {
      const { scene } = posed(fold, 'front', 1.3, stand);
      expect(scene.leaves).toHaveLength(LEAVES);
      scene.leaves!.forEach((leaf, i) => {
        const { mesh } = scene.sheets[i];
        const n = mesh.normal.subarray(3 * FACE_MID, 3 * FACE_MID + 3);
        const own = [0, 3, 6].map((r) => leaf.toLeaf[r] * n[0] + leaf.toLeaf[r + 1] * n[1] + leaf.toLeaf[r + 2] * n[2]);
        expect(own[2], `${scene.sheets[i].id} ${stand}`).toBeGreaterThan(0.995);
        expect(mesh.onLeaf![2]).toBe(i + 1);
      });
      const at = scene.sheets.findIndex((s) => s.id === 'card-front') + 1;
      for (const s of [...scene.sheets.slice(LEAVES), ...scene.solids]) {
        const was = [...flat.sheets, ...flat.solids].find((q) => q.id === s.id)!.mesh.position;
        const on = s.mesh.onLeaf!;
        for (let k = 0, j = 0; k < was.length; k += 3, j += 4)
          if (Math.hypot(on[j] - was[k], on[j + 1] - was[k + 1], on[j + 3] - (was[k + 2] - t)) > 1e-3 || on[j + 2] !== at) throw new Error(`${s.id}: not where it is on its page`);
      }
    }
  });

  it('turning a page does not draw its edge shadow anew, but the light comes from another side', () => {
    const light = { k: 1, dir: [0.4, 0.5, 0.77] as [number, number, number], soft: 0.5 }, view = { x0: 0, y0: -H, x1: W, y1: 0 };
    const [a, b] = [1.2, 1.3].map((theta) => facesOf(posed(fold, 'front', theta, 1).scene, light, view, ''));
    expect(a.map((f) => f.key)).toEqual(b.map((f) => f.key));
    expect(a[3].tau).not.toEqual(b[3].tau);
  });

  it('nothing goes below the table standing up', () => {
    for (const page of PAGE_IDS) {
      const { scene } = posed(fold, page, 1.3, 1);
      for (const s of [...scene.sheets, ...scene.solids]) for (let k = 2; k < s.mesh.position.length; k += 3) if (!(s.mesh.position[k] > -1.5)) expect(s.mesh.position[k], s.id).toBeGreaterThan(-1.5);
    }
  });
});
