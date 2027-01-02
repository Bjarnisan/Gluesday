// A press that reuses remembered parts (memo.ts) gives the same numbers as one worked out whole.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { PressPiece } from '../../hotPress';
import { memoAll, memoOn, memoTake, type Memo } from '../memo';
import { overGroup, type OverJob } from '../over';
import { pressGroup, type PressedGroup } from '../pressed';
import { solveStrokeQuick, strokeJob } from '../stroke';

const rect = (x0: number, y0: number, x1: number, y1: number, thick = 0.3, raise = 0): PressPiece => ({ rings: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]], pressing: 0.5, mm: thick + raise, thick, raise });
/** Three beads well apart. */
const BEADS = [14, 44, 74].map((y) => ({ pts: [[10, y], [30, y - 1], [52, y + 2], [70, y]] as [number, number][], widthMm: 4 }));
const laid = BEADS.map((b, i) => { const { job, ox, oy } = strokeJob(b.pts, b.widthMm, 0.5, 5 + i), shape = solveStrokeQuick(job); return { shape, x: ox + shape.x0, y: oy + shape.y0 }; });
const job = (below: PressPiece[], above: PressPiece[]): OverJob => ({
  over: true, parts: laid, strokes: BEADS.map((b) => ({ ...b, skill: 0.5 })), pieces: below, ox: 0, oy: 0, wMm: 84, hMm: 90,
  ...(above.length ? { above: { pieces: above, skill: 0.5, seed: 3, slow: true } } : {}),
});
const UNDER = [rect(40, 6, 76, 24), rect(20, 36, 44, 52), rect(48, 66, 80, 82, 0.3, 0.9)], ON = [rect(16, 8, 30, 22, 0.3, 0.6)];
/** A card, then a piece under one bead moved, then the piece on top taken away, then put somewhere else. */
const STEPS: OverJob[] = [
  job(UNDER, ON),
  job([UNDER[0], rect(30, 36, 54, 52), UNDER[2]], ON),
  job(UNDER, []),
  job(UNDER, [rect(56, 40, 70, 52, 0.3, 0.6)]),
];

const bytes = (g: PressedGroup) => [Array.from(g.part.shape.height), Array.from(g.over?.top ?? []), Array.from(g.over?.base ?? []), Array.from(g.under.mask), Array.from(g.under.gap), g.rests, g.spared, g.volumeIn, g.volumeOut];

/** Each of them worked out whole, with nothing remembered: once, for both tests. */
const known: unknown[] = [];
const whole = (i: number) => (known[i] ??= bytes(overGroup(STEPS[i])));

afterEach(() => memoOn(false));

describe('a press with remembered parts', () => {
  beforeAll(() => STEPS.forEach((_, i) => whole(i)), 60_000);
  it('is the press worked out whole, and works out less', () => {
    let made: Memo[] = [];
    memoOn(true, (m) => made.push(m));
    const counts: number[] = [];
    STEPS.forEach((j, i) => {
      made = [];
      expect(bytes(overGroup(j))).toEqual(whole(i));
      counts.push(made.filter(([k]) => k.startsWith('level|')).length);
    });
    expect(counts[0]).toBeGreaterThanOrEqual(3);
    // (only the bead whose piece moved is levelled again; with a change on top alone, none)
    expect(counts[1]).toBeLessThan(counts[0]);
    expect(counts[2]).toBe(0);
    expect(counts[3]).toBe(0);
  });

  const level = () => bytes(pressGroup(laid, ON, 0, 0, 84, 90, 0.5, 3, false));
  it.each([['glue over the edges of pieces', () => bytes(overGroup(STEPS[0])), () => whole(0)], ['glue on level card', level, level]] as const)('is the same from parts another worker made: %s', (_, press, anew) => {
    const want = anew();
    memoOn(true);
    press();
    const handed = structuredClone(memoAll());
    memoOn(false);
    let fresh = 0;
    memoOn(true, () => fresh++);
    memoTake(handed);
    expect(press()).toEqual(want);
    expect(fresh).toBe(0);
  });
});
