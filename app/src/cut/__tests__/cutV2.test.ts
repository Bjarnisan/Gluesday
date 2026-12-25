/**
 * The cutting of pieces made from now on (CutParams.v 2, from the layer's drawV): a knife that slips instead of one that tears,
 * and small round holes taken out with straight snips. Pieces without the mark are cut as in 1.0.0.
 */
import { describe, expect, it } from 'vitest';
import { area, nestingDepths, perimeter, type Ring } from '../../geometry/polygon';
import { createProject, createShapeLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { sanitizeLayerOptionals } from '../../project/zip';
import type { CutResult } from '../../build/types';
import type { CutToolId } from '../../model/types';
import { cutPiece } from '../index';
import { circleRing, lookFor, maskFromRings, MM, source } from './fixtures';

const W = Math.round(60 * MM);
function cut(tool: CutToolId, skill: number, v: 2 | undefined): CutResult {
  const look = lookFor(tool, skill, { marginMm: 0, fillHoles: false });
  if (v) look.cut.v = v;
  const outline = [circleRing(W / 2, W / 2, 25 * MM, 720), circleRing(W / 2, W / 2, 2 * MM, 90).reverse()];
  return cutPiece(source(maskFromRings(outline, W, W), look, { outline }), MM);
}
const holeOf = (r: CutResult): Ring => r.rings.filter((_, i) => nestingDepths(r.rings)[i] % 2 === 1)[0];
/** 4 pi area / perimeter^2: 1 for a circle, .785 for a square. */
const round = (r: Ring) => (4 * Math.PI * area(r)) / perimeter(r) ** 2;
/** How often the edge changes direction sharply over short steps: the fine ragged wobble of a torn-looking cut. */
const jitter = (r: Ring) => {
  const step = 0.5 * MM, pts: [number, number][] = [r[0] as [number, number]];
  for (const q of r) if (Math.hypot(q[0] - pts[pts.length - 1][0], q[1] - pts[pts.length - 1][1]) >= step) pts.push([q[0], q[1]]);
  const turns: number[] = [];
  for (let i = 2; i < pts.length; i++) {
    const a = Math.atan2(pts[i - 1][1] - pts[i - 2][1], pts[i - 1][0] - pts[i - 2][0]), b = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]);
    turns.push(Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))));
  }
  // the middle step: a few facets where the hand turned do not count, a wobble all along the edge does
  return turns.sort((a, b) => a - b)[turns.length >> 1];
};
describe('the mark', () => {
  it('is on new pieces, reaches the cut, and a piece without it has none', () => {
    const p = createProject(), l = createShapeLayer(p, 'star');
    expect(l.drawV).toBe(2);
    expect(resolveLook(p, l).cut.v).toBe(2);
    expect(resolveLook(p, l).glue.v).toBe(2); // (the glitter-glue curl and the slide on glossy paper are drawn the new way)
    delete l.drawV;
    expect(resolveLook(p, l).cut.v).toBeUndefined();
    expect(resolveLook(p, l).glue.v).toBeUndefined();
    const bad = { ...l, drawV: 9 } as unknown as typeof l;
    sanitizeLayerOptionals(bad);
    expect('drawV' in bad).toBe(false);
  });
});

describe('the knife of a child slips, it does not tear', () => {
  it('Daycare and Kindergarten: far less fine wobble than before; Master cuts the same as before', () => {
    for (const skill of [0, 0.25]) {
      const outer = (r: CutResult) => [...r.rings].sort((a, b) => area(b) - area(a))[0];
      const now = cut('knife', skill, 2), before = cut('knife', skill, undefined);
      expect(jitter(outer(now))).toBeLessThan(0.7 * jitter(outer(before)));
      expect(before.slits.length).toBeGreaterThan(5); // hairs and slivers
      expect(now.slits.length).toBeLessThan(before.slits.length); // what is left are the overshoots
    }
    expect(cut('knife', 0.75, 2).rings).toEqual(cut('knife', 0.75, undefined).rings);
  });
});

describe('a small round hole is snipped, not drawn', () => {
  it('has corners at every level below God-like, more snips with a better hand', () => {
    for (const [skill, n] of [[0, 4], [0.25, 5], [0.5, 6], [0.75, 8]] as const) expect(holeOf(cut('scissors', skill, 2)).length, `${skill}`).toBe(n);
    expect(round(holeOf(cut('scissors', 0, 2)))).toBeLessThan(0.85);
  });
  it('God-like, and a piece without the mark, keep their hole', () => {
    expect(cut('scissors', 1, 2).rings).toEqual(cut('scissors', 1, undefined).rings);
    expect(holeOf(cut('scissors', 0.5, undefined)).length).toBeGreaterThan(12);
  });
});
