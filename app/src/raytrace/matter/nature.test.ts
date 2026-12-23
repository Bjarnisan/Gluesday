import { describe, expect, it } from 'vitest';
import type { V3 } from '../scene';
import { bentTip } from '../shape/outline';
import { natureOf } from '../../model/pulp';
import { MOST_MARKS, NATURE_FLOATS, bentCorner, feltOf, marksOf, natureRow, pencilAt, traced, yDown } from './nature';

const RED: V3 = [0.5, 0.03, 0.03];
const PIECE = [0, -40, 50, 0] as const, CARD = [0, -210, 148, 0] as const;

describe('what happened to a sheet', () => {
  const many = (wear: number, card: boolean): ReturnType<typeof marksOf>[] => Array.from({ length: 200 }, (_, s) => marksOf(s, card ? CARD : PIECE, wear, card, 1));
  it('is the same each time, is never too much, and stays on the sheet', () => {
    expect(marksOf(3, CARD, 1, true, 1)).toEqual(marksOf(3, CARD, 1, true, 1));
    for (const m of many(1.5, true)) {
      expect(m.length).toBeLessThanOrEqual(MOST_MARKS);
      for (const q of m) {
        expect(q.x).toBeGreaterThanOrEqual(-1);
        expect(q.x).toBeLessThanOrEqual(149);
        expect(q.y).toBeGreaterThanOrEqual(-211);
        expect(q.y).toBeLessThanOrEqual(1);
      }
    }
  });
  it('is nothing on a sheet no one touched, and little on one handled with care', () => {
    const n = (wear: number): number => many(wear, true).reduce((s, m) => s + m.length, 0);
    expect(n(0)).toBe(0);
    expect(n(0.3)).toBeLessThan(0.5 * n(1));
    for (let s = 0; s < 50; s++) expect(traced(s, 0)).toBe(false);
  });
  it('lies on the sheet in the tracer too, where y runs down, and a fold still cuts off its corner', () => {
    for (const m of many(1.5, true)) for (const q of m.map(yDown)) {
      expect(q.y).toBeGreaterThanOrEqual(-1);
      expect(q.y).toBeLessThanOrEqual(211);
      if (q.kind !== 'fold') continue;
      // from its middle the way it points leads out over the nearest corner
      const cx = q.x > 74 ? 148 : 0, cy = q.y > 105 ? 210 : 0, d = Math.hypot(cx - q.x, cy - q.y);
      expect(((cx - q.x) * Math.cos(q.r) + (cy - q.y) * Math.sin(q.r)) / d).toBeGreaterThan(0.9);
    }
  });
  it('no two sheets have the felt equally strong, and none has hardly any', () => {
    const v = Array.from({ length: 100 }, (_, k) => feltOf(k / 9973));
    expect(Math.min(...v)).toBeGreaterThan(0.5);
    expect(Math.max(...v)).toBeGreaterThan(2 * Math.min(...v));
    expect(feltOf(0.3)).toBe(feltOf(0.3));
  });
  it('folds no corner that is bent already', () => {
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) {
      const tip = bentTip(id, 148, 210, 1), corners: [number, number][] = [[0, 0], [148, 0], [0, 210], [148, 210]];
      const at = corners.map(([x, y]) => tip(x, y)), k = at.indexOf(Math.max(...at)), c = bentCorner(id);
      expect(c).toBe((k & 1) + 2 * (1 - (k >> 1)));
      for (let s = 0; s < 80; s++) for (const m of marksOf(s, CARD, 1, true, 1, c)) if (m.kind === 'fold') expect((m.x > 74 ? 1 : 0) + (m.y > -105 ? 2 : 0)).not.toBe(c);
    }
  });
  it('goes into a row of fixed length', () => {
    expect(natureRow(undefined, undefined)).toHaveLength(NATURE_FLOATS);
    expect(natureRow(natureOf('1', 'construction', RED), marksOf(5, CARD, 1.5, true, 1))).toHaveLength(NATURE_FLOATS);
  });
  it('a pencil line lies beside the cut and breaks off', () => {
    let on = 0, n = 0;
    for (let x = 0; x < 200; x += 0.5) {
      expect(pencilAt(x, 0, 2.5, 4)).toBe(0);
      let most = 0;
      for (let e = 0; e < 2; e += 0.1) most = Math.max(most, pencilAt(x, 0, e, 4));
      n++;
      if (most > 0.3) on++;
    }
    expect(on / n).toBeGreaterThan(0.05);
    expect(on / n).toBeLessThan(0.7);
  });
});
