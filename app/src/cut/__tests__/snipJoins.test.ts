/**
 * Patterned scissors show a hand where the snips join (cut/snipJoins.ts, CUT-238): pieces from drawV 10 on, below God-like.
 * The numbers for the pieces of drawV 9 were written down with the program as it was before. They are never written anew to fit.
 */
import { describe, expect, it } from 'vitest';
import { cutPiece } from '..';
import { trimThorns } from '../snipJoins';
import { createProject, createShapeLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import type { CutParams, CutToolId, Vec2 } from '../../model/types';
import { hashSeed } from '../../util/random';
import { circleRing, lookFor, maskFromRings, MM, source } from './fixtures';

const W = Math.round(110 * MM), C = W / 2;
const SHAPES: Record<'rect' | 'circle', Vec2[]> = {
  rect: [[C - 40 * MM, C - 27 * MM], [C + 40 * MM, C - 27 * MM], [C + 40 * MM, C + 27 * MM], [C - 40 * MM, C + 27 * MM]],
  circle: circleRing(C, C, 28 * MM),
};
const NINE: Partial<CutParams> = { v: 2, tagsFall: true, handCut: true, lips: true, steered: true, unevenRim: true, smallRound: true };
const TEN: Partial<CutParams> = { ...NINE, snipJoins: true };

function cut(shape: Vec2[], tool: CutToolId, skill: number, seed: number, mark: Partial<CutParams>) {
  const look = lookFor(tool, skill, { ...mark, seed, marginMm: 1 });
  return cutPiece(source(maskFromRings([shape], W, W), look, { outline: [shape.map(([x, y]) => [x - C, y - C] as Vec2)], seed }), MM);
}
const line = (rings: readonly Vec2[][]) => rings.map((r) => r.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' '));
const num = (shape: Vec2[], tool: CutToolId, skill: number, mark: Partial<CutParams>) =>
  hashSeed([1, 2, 3, 4, 5, 6].flatMap((seed) => line(cut(shape, tool, skill, seed, mark).rings)).join('#'));

/** Properly crossing pairs of segments of one ring. */
function crossings(r: readonly Vec2[]): number {
  const n = r.length;
  const segs = r.map((a, i) => ({ a, b: r[(i + 1) % n], i, x0: Math.min(a[0], r[(i + 1) % n][0]), x1: Math.max(a[0], r[(i + 1) % n][0]) })).sort((p, q) => p.x0 - q.x0);
  const side = (p: Vec2, q: Vec2, s: Vec2) => (q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]);
  let hits = 0;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n && segs[j].x0 <= segs[i].x1; j++) {
      const s = segs[i], t = segs[j], d = Math.abs(s.i - t.i);
      if (d <= 1 || d === n - 1) continue;
      if (side(s.a, s.b, t.a) * side(s.a, s.b, t.b) < -1e-9 && side(t.a, t.b, s.a) * side(t.a, t.b, s.b) < -1e-9) hits++;
    }
  return hits;
}

describe('patterned scissors: the joins between snips', () => {
  it('come with drawV 10, the mark of a new piece', () => {
    const p = createProject({ styleId: 'cutglue' });
    const l = createShapeLayer(p, 'circle');
    expect(l.drawV).toBe(10);
    expect(resolveLook(p, l).cut.snipJoins).toBe(true);
    expect(resolveLook(p, { ...l, drawV: 9 }).cut.snipJoins).toBeUndefined();
  });

  it('pieces of drawV 9 keep their lines to the dot', () => {
    const was: [CutToolId, 'rect' | 'circle', number, number][] = [
      ['pinking', 'rect', 0.25, 2598293802], ['pinking', 'rect', 0.5, 1025212345], ['pinking', 'rect', 0.75, 684836414],
      ['pinking', 'circle', 0, 3650205389], ['pinking', 'circle', 0.5, 3678637807], ['pinking', 'circle', 1, 127037791],
      ['deckle', 'rect', 0.25, 97783277], ['deckle', 'rect', 0.75, 464998184], ['deckle', 'circle', 0.5, 3967545356],
    ];
    for (const [tool, shape, skill, hash] of was) expect(num(SHAPES[shape], tool, skill, NINE), `${tool} ${shape} ${skill}`).toBe(hash);
  }, 120000);

  it('a God-like hand misses none: the same cut as before', () => {
    for (const tool of ['pinking', 'deckle'] as const) expect(line(cut(SHAPES.circle, tool, 1, 3, TEN).rings)).toEqual(line(cut(SHAPES.circle, tool, 1, 3, NINE).rings));
  });

  it('below it the new cut is another line', () => {
    for (const tool of ['pinking', 'deckle'] as const)
      for (const skill of [0, 0.5, 0.75]) expect(line(cut(SHAPES.rect, tool, skill, 3, TEN).rings), `${tool} ${skill}`).not.toEqual(line(cut(SHAPES.rect, tool, skill, 3, NINE).rings));
  });

  it('a thorn thinner than paper holds comes off, the tip of a tooth stays', () => {
    // a 20 mm square with a tooth of a right angle on top, and on its right side a needle .3 mm wide and 2 mm long
    const mm = (x: number, y: number): Vec2 => [x * MM, y * MM];
    const ring: Vec2[] = [mm(0, 0), mm(8, 0), mm(10, -2), mm(12, 0), mm(20, 0), mm(20, 9), mm(22, 9.15), mm(20, 9.3), mm(20, 20), mm(0, 20)];
    const out = trimThorns(ring, MM, 0.5);
    expect(Math.min(...out.map((p) => p[1]))).toBeCloseTo(-2 * MM, 6);
    expect(Math.max(...out.map((p) => p[0]))).toBeLessThan(20.6 * MM);
  });

  it('no outline crosses itself, on large pieces and on small ones', () => {
    for (const r of [3, 6, 28])
      for (const tool of ['pinking', 'deckle'] as const)
        for (const skill of [0, 0.25, 0.5, 0.75])
          for (const seed of [1, 2]) {
            const c = cut(circleRing(C, C, r * MM), tool, skill, seed, TEN);
            expect(c.rings.length).toBeGreaterThan(0);
            for (const ring of c.rings) expect(crossings(ring), `${tool} r ${r} skill ${skill} seed ${seed}`).toBe(0);
          }
  }, 120000);
});
