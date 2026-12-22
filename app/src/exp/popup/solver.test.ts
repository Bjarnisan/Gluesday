import { describe, expect, it } from 'vitest';
import { crossings, parallelQuads, solveParallel, vFits, vQuads, type PieceIn, type Quad, type VPiece, type V3 } from './solver';

const W = 127, D = 178;
const box = (w: number, h: number) => [{ x0: -w / 2, x1: w / 2, v0: 0, v1: h }];
const tree = [{ x0: -5, x1: 5, v0: 0, v1: 14 }, { x0: -40, x1: 40, v0: 14, v1: 40 }, { x0: -26, x1: 26, v0: 40, v1: 70 }, { x0: -10, x1: 10, v0: 70, v1: 95 }];
const arch = [{ x0: -60, x1: -46, v0: 0, v1: 130 }, { x0: 46, x1: 60, v0: 0, v1: 130 }, { x0: -60, x1: 60, v0: 108, v1: 130 }];
const pieces: PieceIn[] = [
  { id: 'arch', cx: W / 2, w: 120, h: 130, rects: arch, wishA: 30, sides: true },
  { id: 'tree', cx: 56, w: 80, h: 95, rects: tree, wishA: 70 },
  { id: 'bauble', cx: 92, w: 38, h: 46, rects: box(38, 46), wishA: 105 },
  { id: 'gift', cx: 34, w: 30, h: 26, rects: box(30, 26), wishA: 125 },
  { id: 'giant', cx: 63, w: 60, h: 170, rects: box(60, 170), wishA: 140 },
];

const len = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const sides = (qs: Quad[]) => qs.flatMap((x) => x.q.map((p, i) => len(p, x.q[(i + 1) % 4])).concat(len(x.q[0], x.q[2]), len(x.q[1], x.q[3])));

/** Every degree: parts keep their shape, stay between the pages and inside their edges, and never cut through each other. */
function check(at: (theta: number) => Quad[], foldX: number | null) {
  const ref = sides(at(Math.PI / 2));
  for (let deg = 0; deg <= 180; deg++) {
    const th = (deg * Math.PI) / 180;
    const qs = at(th);
    sides(qs).forEach((l, i) => expect(Math.abs(l - ref[i])).toBeLessThan(1e-6));
    for (const x of qs) for (const p of x.q) {
      // the direction of the page that moves, and the point across the fold
      const across = foldX === null ? -p[1] : p[0] - foldX;
      expect(Math.hypot(across, p[2])).toBeLessThanOrEqual(foldX === null ? D : W);
      // not under the lying page, and not behind the swinging one
      expect(p[2]).toBeGreaterThanOrEqual(-1e-6);
      const a = foldX === null ? Math.atan2(p[2], -p[1]) : Math.atan2(p[2], foldX - p[0]);
      if (Math.hypot(across, p[2]) > 1e-3) expect(a).toBeLessThanOrEqual(th + 1e-6);
    }
    if (deg > 0 && deg < 180) expect(crossings(qs)).toEqual([]);
  }
}

describe('pop-up', () => {
  it('box layers: rigid, inside the card and clear of each other at every opening; what does not fit stays flat', () => {
    const s = solveParallel(pieces, W, D);
    expect(s.layers.map((l) => l.piece.id)).toEqual(['arch', 'tree', 'bauble', 'gift']);
    expect(s.flat.map((f) => f.id)).toEqual(['giant']);
    for (const l of s.layers) expect(l.struts.length).toBeGreaterThan(0);
    check((th) => parallelQuads(s, th), null);
  });

  it('V-folds: the same', () => {
    const v: VPiece[] = [{ id: 'balloons', y: 112, half: 55, h: 100 }, { id: 'cake', y: 138, half: 42, h: 70 }, { id: 'words', y: 156, half: 58, h: 26 }];
    for (const p of v) expect(vFits(p, W, D)).toBe(true);
    expect(vFits({ id: 'no', y: 60, half: 40, h: 90 }, W, D)).toBe(false);
    check((th) => vQuads(v, W, th), W);
  });

  it('the check sees a piece cutting through another', () => {
    const s = solveParallel(pieces, W, D);
    s.layers[1].struts[0] = { ...s.layers[1].struts[0], x0: 4, x1: 12, b: 60, back: null, pBack: 0 };
    expect(crossings(parallelQuads(s, Math.PI / 2)).length).toBeGreaterThan(0);
  });
});
