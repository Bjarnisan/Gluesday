/**
 * What hangs on by a hair of paper comes off (pieces made from now on: drawV 3, CutParams.tagsFall).
 */
import { describe, expect, it } from 'vitest';
import type { PieceSource } from '../../build/types';
import { signedArea } from '../../geometry/polygon';
import { createShapeLayer, createProject } from '../../model/factory';
import { resolveLook } from '../../model/look';
import type { Vec2 } from '../../model/types';
import { cutPiece } from '../index';
import { dropHanging } from '../snips';
import { crowd, pick } from './crowd';
import { lookFor, MM } from './fixtures';

const px = (mm: [number, number][]): Vec2[] => mm.map(([x, y]) => [x * MM, y * MM]);
const oriented = (r: Vec2[]): Vec2[] => (signedArea(r) > 0 ? r : [...r].reverse());
const area = (r: Vec2[]): number => Math.abs(signedArea(r)) / (MM * MM);

describe('a tag on a hair of paper comes off', () => {
  // a 30 mm square; on its top edge a 1 x 1 mm tag on a neck `neck` mm wide
  const tagged = (neck: number, size = 1): Vec2[] => oriented(px([
    [0, 0], [10, 0], [10, -0.5], [10 - size / 2, -0.5], [10 - size / 2, -0.5 - size],
    [10 + size / 2, -0.5 - size], [10 + size / 2, -0.5], [10 + neck, -0.5], [10 + neck, 0], [30, 0], [30, 30], [0, 30],
  ]));

  it('takes the tag and leaves the square', () => {
    const out = dropHanging(tagged(0.1), MM);
    expect(area(out)).toBeGreaterThan(899.9);
    expect(area(out)).toBeLessThan(900.1);
    expect(Math.min(...out.map((p) => p[1]))).toBeGreaterThan(-0.6 * MM);
  });

  it('keeps a tag on a neck that holds, a part too big to be a crumb, and a sharp point', () => {
    for (const ring of [
      tagged(0.6),
      tagged(0.1, 4),
      oriented(px([[0, 0], [10, 0], [10.4, -6], [10.8, 0], [30, 0], [30, 30], [0, 30]])),
      // two edges that all but touch across waste (a slot nearly closed at its mouth)
      oriented(px([[0, 0], [9.95, 0], [9, 3], [11, 3], [10.05, 0], [30, 0], [30, 30], [0, 30]])),
    ]) expect(dropHanging(ring, MM)).toBe(ring);
  });
});

describe('in a cut', () => {
  it('a new layer asks for it, an older one does not', () => {
    const p = createProject();
    const l = createShapeLayer(p, 'rect', '#c1121f');
    expect(l.drawV).toBe(10);
    expect(resolveLook(p, l).cut).toMatchObject({ v: 2, tagsFall: true });
    expect(resolveLook(p, { ...l, drawV: 2 }).cut.tagsFall).toBeUndefined();
    expect(resolveLook(p, { ...l, drawV: undefined }).cut.tagsFall).toBeUndefined();
  });

  it('three pieces of the crowd that had one lose a crumb and nothing else', async () => {
    const shapes = await crowd();
    for (const n of [56, 514, 1530]) {
      const { shape, cut } = pick(shapes, n, ['scissors']);
      const at = (tagsFall: boolean) => {
        const look = lookFor('scissors', 0, { roughness: cut.rough, seed: cut.seed, marginMm: cut.marginMm });
        look.cut.v = 2;
        if (tagsFall) look.cut.tagsFall = true;
        const src: PieceSource = shape.piece
          ? { ...shape.piece, look, seed: cut.seed * 7 }
          : { key: 'k', mask: { width: 0, height: 0, data: new Uint8Array(0) }, originX: 0, originY: 0, outline: shape.rings!.map((r) => r.map(([x, y]): Vec2 => [(x * cut.sizeMm + 20) * MM, (y * cut.sizeMm + 20) * MM])), fill: { kind: 'color', color: '#c33' }, look, elevationMm: 0, seed: cut.seed * 7 };
        return cutPiece(src, MM).rings.reduce((s, r) => s + signedArea(r) / (MM * MM), 0);
      };
      const lost = at(false) - at(true);
      expect(lost, `piece ${n}`).toBeGreaterThan(0.05);
      expect(lost, `piece ${n}`).toBeLessThan(5);
    }
  });
});
