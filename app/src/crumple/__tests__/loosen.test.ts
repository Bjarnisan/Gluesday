import { describe, expect, it } from 'vitest';
import { glueGrip } from '../../model/glueCure';
import { holdsUpTo, loosen, type Spot, type StuckPiece } from '../loosen';

/** A square piece at (x0, 0): 16 x 16 spots. `grip(i, j)`. */
const piece = (key: string, grip: (i: number, j: number) => number, on: string | null = null, x0 = 0): StuckPiece => {
  const spots: Spot[] = [];
  for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) spots.push({ x: x0 + i * 1.25, y: j * 1.25, grip: grip(i, j), on });
  return { key, stiff: 0.4, cell: 1.5625, spots };
};
/** A sharp fold every third spot, hardly anything between. */
const folded = (x: number): number => (Math.round(x / 1.25) % 3 === 0 ? 2.4 : 0.4);
const fate = (p: StuckPiece, bend = folded) => loosen([p], bend, 1).get(p.key)!;

describe('what comes loose follows the glue', () => {
  it('stronger, more and drier glue holds a sharper bend; stiff paper springs off sooner; without glue nothing holds', () => {
    expect(holdsUpTo(0, 0.4)).toBe(0);
    expect(holdsUpTo(glueGrip('pva', Infinity), 0.4)).toBeGreaterThan(holdsUpTo(glueGrip('glue-stick', Infinity), 0.4));
    expect(holdsUpTo(glueGrip('pva', Infinity), 0.4)).toBeGreaterThan(holdsUpTo(glueGrip('pva', 5), 0.4));
    expect(holdsUpTo(0.5, 1)).toBeLessThan(holdsUpTo(0.5, 0));
  });
  it('a piece that is only laid on falls, however little the paper bends', () => {
    expect(fate(piece('a', () => 0), () => 0.01).is).toBe('falls');
  });
  it('good glue all over holds everything; weak glue lets go at the folds only', () => {
    expect(fate(piece('a', () => 0.9))).toEqual({ is: 'stays', lost: 0 });
    const weak = fate(piece('a', () => 0.2));
    expect(weak.is).toBe('stays');
    expect(weak.lost).toBeCloseTo(6 / 16);
  });
  it('a dab at one corner: it hangs from it; the dab on a sharp fold: it falls', () => {
    const dab = piece('a', (i, j) => (i < 3 && j < 3 ? 0.35 : 0));
    const hangs = fate(dab, () => 0.4);
    expect(hangs.is).toBe('hangs');
    if (hangs.is === 'hangs') {
      expect(hangs.px).toBeLessThan(3);
      expect(hangs.py).toBeLessThan(3);
      expect(Math.abs(hangs.turn)).toBeGreaterThan(0.05);
    }
    expect(fate(dab, () => 2.5).is).toBe('falls');
  });
  it('a dot of hot glue in the middle keeps a piece where it is', () => {
    expect(fate(piece('a', (i, j) => (Math.hypot(i - 8, j - 8) < 2 ? 1 : 0))).is).toBe('stays');
  });
  it('a piece glued to one that falls goes along with it', () => {
    const f = loosen([piece('under', () => 0), piece('top', () => 0.9, 'under')], folded, 1);
    expect(f.get('under')!.is).toBe('falls');
    expect(f.get('top')).toMatchObject({ is: 'goes along', with: 'under' });
  });
  it('the same card and the same ball: the same outcome', () => {
    const p = [piece('a', (i) => (i < 4 ? 0.3 : 0)), piece('b', () => 0.2, null, 30)];
    expect([...loosen(p, folded, 7)]).toEqual([...loosen(p, folded, 7)]);
  });
});
