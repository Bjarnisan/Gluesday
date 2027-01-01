import { describe, expect, it } from 'vitest';
import { counted } from '../../util/__tests__/workOf';
import type { Vec2 } from '../../model/types';
import { cutStroke, normalizeSnow, onPacket, unfold, wedgeMask, type Snip, type SnowRecipe } from '../geometry';
import { surpriseKind, surpriseSnips } from '../surprise';

const SIZE = 120; // half side 60
const TAN = Math.tan(Math.PI / 12);
/** A point by the fold on `side` at x, `out` mm outside the paper (negative = inside). */
const edge = (x: number, side: 1 | -1, out = 0): Vec2 => [x, side * (x * TAN + out)];
const recipe = (snips: Snip[], skill = 1, seed = 7): SnowRecipe => ({ v: 1, id: 't', seed, sizeMm: SIZE, skill, snips });
const cut = (pts: Vec2[], skill = 1) => cutStroke(pts, skill, SIZE / 2)!;
const area = (r: SnowRecipe) => unfold(r).parts.reduce((s, p) => s + p.areaMm2, 0);

const recipeFor = (seed: number, skill: number, size: number): SnowRecipe => ({ v: 1, id: 't', seed, sizeMm: size, skill, snips: surpriseSnips(seed, size, skill) });

/** A notch from one fold that stops `gap` mm short of the other. */
const notch = (x: number, side: 1 | -1, gap: number, skill = 1) => {
  const tip: Vec2 = [x, -side * (x * TAN - gap)];
  return cut([edge(x - 4, side, 3), tip, edge(x + 4, side, 3)], skill);
};

describe('a folded, snipped and opened-out sheet', () => {
  it('unsnipped, is the whole square in one piece', () => {
    const u = unfold(recipe([]));
    expect(u.parts).toHaveLength(1);
    expect(u.parts[0].areaMm2).toBeCloseTo(SIZE * SIZE, -1);
    expect(u.parts[0].rings).toHaveLength(1);
  });

  it('God-like: the scissors take exactly the line drawn', () => {
    const drawn: Vec2[] = [edge(20, 1, 3), [25, 0], edge(30, 1, 3)];
    const s = cut(drawn);
    expect(s.p).toEqual(drawn.flatMap((p) => p.map((v) => Math.round(v * 100) / 100)));
    expect(s.s).toBeUndefined();
  });

  it('the same line from the same hand is the same cut, and a clumsy hand takes another one', () => {
    const drawn: Vec2[] = [edge(20, 1, 3), [25, 0], edge(30, 1, 3)];
    expect(cut(drawn, 0)).toEqual(cut(drawn, 0));
    expect(cut(drawn, 0).p).not.toEqual(cut(drawn, 1).p);
  });

  it('a notch comes out of all twelve layers', () => {
    // a triangle of base 8 and depth 6 inside the paper, mirrored twelve times
    const s = cut([edge(26, 1, 0), [30, 30 * TAN - 6], edge(34, 1, 0)]);
    expect(SIZE * SIZE - area(recipe([s]))).toBeCloseTo(12 * 0.5 * 8 * 6, -2);
    expect(unfold(recipe([s])).parts).toHaveLength(1);
  });

  it('a cut right across trims the end off into the bin', () => {
    const s = cut([edge(40, -1, 3), [40, 0], edge(40, 1, 3)]);
    expect(s.trim).toBe(true);
    const u = unfold(recipe([s]));
    expect(u.parts).toHaveLength(1);
    // a twelve-sided middle, 40 mm out to the middle of each side
    expect(u.parts[0].areaMm2).toBeCloseTo(12 * 40 * 40 * TAN, -2);
  });

  it('two notches that meet make it fall apart, and every piece is kept', () => {
    // each stops 2.5 mm short of the other fold, so alone it holds; together they cross in the middle
    const a = notch(30, 1, 2.5), b = notch(30, -1, 2.5);
    expect(unfold(recipe([a])).parts).toHaveLength(1);
    const u = unfold(recipe([a, b]));
    expect(u.parts.length).toBeGreaterThan(1);
    // and one snip taken back puts it together again
    expect(unfold(recipe([b])).parts).toHaveLength(1);
    expect(unfold(recipe([a])).parts).toHaveLength(1);
  });

  it('a bridge of under a millimetre holds (300 dpi)', () => {
    const s = notch(30, 1, 0.8);
    const u = unfold(recipe([s, cut([edge(28, -1, 3), [30, -30 * TAN + 0.0], edge(32, -1, 3)])]));
    expect(u.parts).toHaveLength(1);
    const thin = unfold(recipe([notch(30, 1, 0.6)]));
    expect(thin.parts).toHaveLength(1);
  });

  it('at Daycare the scissors run on past a corner, and a bridge that God-like keeps can be cut through', () => {
    const god = notch(30, 1, 1.5, 1), child = notch(30, 1, 1.5, 0);
    expect(child.s?.length).toBeGreaterThan(0);
    expect(unfold(recipe([god], 1)).parts).toHaveLength(1);
    expect(unfold(recipe([child], 0)).parts.length).toBeGreaterThan(1);
  });

  it('ten presses of Surprise me are ten different mixtures, each of 8 to 14 snips from Weekend crafter up', () => {
    for (const skill of [0.5, 0.75, 1]) {
      const kinds = new Set<string>();
      for (let seed = 4100; seed < 4110; seed++) {
        const n = surpriseSnips(seed, 90, skill).length;
        expect(n, `skill ${skill} seed ${seed}`).toBeGreaterThanOrEqual(8);
        expect(n, `skill ${skill} seed ${seed}`).toBeLessThanOrEqual(14);
        const k = surpriseKind(seed);
        kinds.add(`${k.rim} ${k.motif} ${k.middle}`);
      }
      expect(kinds.size).toBe(10);
    }
    expect(surpriseSnips(4100, 90, 0).length).toBeLessThanOrEqual(4);
  });

  describe('Surprise me mostly holds together, and in the best hands always', () => {
    const whole = (skill: number, size = 90, from = 4100, to = 4112) => {
      let n = 0;
      for (let seed = from; seed < to; seed++) {
        const u = unfold(recipeFor(seed, skill, size));
        const share = u.parts.reduce((s, p) => s + p.areaMm2, 0) / (size * size);
        expect(share, `skill ${skill} seed ${seed}: never a blank square, never crumbs`).toBeLessThan(0.7);
        expect(share).toBeGreaterThan(0.15);
        if (u.parts.length === 1) n++;
      }
      return n;
    };
    it.each([60, 90, 120].flatMap((size) => [0, 4, 8].map((n) => [size, n])))('God-like, %i mm: all of them, from the %ith on', (size, n) => expect(whole(1, size, 4100 + n, 4104 + n)).toBe(4));
    // (four at a time, each with a time limit of its own; then how many of the twelve there are)
    const known = new Map<string, number>();
    const four = (skill: number, n: number): number => { const key = `${skill} ${n}`, v = known.get(key) ?? whole(skill, 90, 4100 + n, 4104 + n); known.set(key, v); return v; };
    describe.each([[0.5, 10], [0.25, 8], [0, 8]])('at skill %f', (skill, least) => {
      it.each([0, 4, 8])('never a blank square, never crumbs: from the %ith on', (n) => void four(skill, n));
      it(`${least} of twelve at least hold together`, () => expect(four(skill, 0) + four(skill, 4) + four(skill, 8)).toBeGreaterThanOrEqual(least));
    });
  });

  it('takes forty snips without becoming slow', async () => {
    let snips: Snip[] = [];
    for (let seed = 1; snips.length < 40; seed++) snips = [...snips, ...surpriseSnips(seed, 90, 0.5)];
    snips = snips.slice(0, 40);
    const r: SnowRecipe = { v: 1, id: 't', seed: 3, sizeMm: 90, skill: 0.5, snips };
    // (rounds of its loops, not seconds: util/__tests__/workOf.ts; 66 million when written)
    await counted(() => import('../geometry'), (m, workOf) => {
      const mask = workOf(() => m.wedgeMask(90, snips)), open = workOf(() => m.unfold(r));
      // one more snip costs one snip
      const more = workOf(() => m.wedgeMask(90, [...snips, cut([edge(10, 1, 3), [14, 0], edge(18, 1, 3)])]));
      expect(more).toBeLessThan(mask / 10);
      expect(mask + open).toBeLessThan(1e8);
    });
  });

  it('nothing on the folded packet outside the wedge', () => {
    expect(onPacket(30, 0, 60)).toBe(true);
    expect(onPacket(30, 30 * TAN + 0.5, 60)).toBe(false);
    expect(onPacket(60 * Math.SQRT2 + 1, 0, 60)).toBe(false);
  });

  it('a file is never trusted', () => {
    expect(normalizeSnow(null)).toBeUndefined();
    expect(normalizeSnow({ v: 2, snips: [] })).toBeUndefined();
    const ok = normalizeSnow({ v: 1, id: 'a', seed: 4, sizeMm: 1e9, skill: 0.5, part: 99, snips: [{ p: [1, 2, 'x', 4] }, { p: [1] }], at: 'no' })!;
    expect(ok.sizeMm).toBe(250);
    expect(ok.snips).toEqual([{ p: [1, 2, 0, 4] }]);
    expect(ok.at).toEqual([0, 0]);
    expect(normalizeSnow(ok)).toEqual(ok);
  });
});
