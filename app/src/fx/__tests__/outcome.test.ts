/** DOC-140, 144..149, 155..159, 180, 181, 184: which way a deleted piece leaves. */
import { describe, expect, it } from 'vitest';
import { PAPER_TYPES } from '../../model/papers';
import { hashSeed } from '../../util/random';
import { CARE_DROP_MAX, careOf, chancesFor, chooseOutcome, cornerOfMark, decodeOutcome, encodeOutcome, isNeat, neatChance } from '../outcome';
import type { Outcome, OutcomeInput } from '../types';

const base: OutcomeInput = { kind: 'paper', mode: 'stuck', glued: true, glue: 'glue-stick', paper: 'printer', wMm: 60, hMm: 50, skill: 0.5, pace: 0, frustration: 0, seed: 1 };
const sample = (over: Partial<OutcomeInput>, n = 4000): Outcome[] => Array.from({ length: n }, (_, i) => chooseOutcome({ ...base, ...over, seed: hashSeed('sample', i) }));
const share = (l: Outcome[], f: (o: Outcome) => boolean): number => l.filter(f).length / l.length;
const GRID = [0, 0.25, 0.5, 0.75, 1];

describe('outcome per mode and paper', () => {
  it('DOC-144: Dry fit lifts off flat, is never ripped at the card, and is laid aside at least 97 % of the time when calm', () => {
    for (const glue of ['none', 'pva'] as const) {
      const l = sample({ mode: 'dry-fit', glue });
      expect(l.every((o) => o.removal === 'lift')).toBe(true);
      expect(share(l, (o) => o.disposal === 'aside')).toBeGreaterThanOrEqual(0.97);
    }
    expect(sample({ mode: 'dry-fit', pace: 1, frustration: 1, paper: 'tissue' }).some((o) => o.removal === 'rip')).toBe(false);
    expect(sample({ glued: false, pace: 1, frustration: 1 }).every((o) => o.removal === 'lift')).toBe(true);
  });

  it('DOC-144: flexible glued pieces peel; stiff, small or God-like ones bend; strong glue on weak paper rips', () => {
    const off = (o: Partial<OutcomeInput>) => new Set(sample(o).map((x) => x.removal).filter((r) => r !== 'rip'));
    expect(off({})).toEqual(new Set(['peel']));
    expect(off({ paper: 'cardstock' })).toEqual(new Set(['bend']));
    expect(off({ paper: 'glossy-photo' })).toEqual(new Set(['bend']));
    expect(off({ wMm: 12 })).toEqual(new Set(['bend']));
    expect(off({ skill: 1 })).toEqual(new Set(['bend']));
    const rip = (o: Partial<OutcomeInput>) => chancesFor({ ...base, ...o }).removal.rip!;
    expect(rip({ glue: 'pva' })).toBeGreaterThan(0.5);
    expect(rip({ glue: 'pva' })).toBeGreaterThan(rip({ glue: 'pva', paper: 'cardstock' }) * 3);
    // glue that has not set yet lets go
    expect(rip({ glue: 'pva', ageSeconds: 20 })).toBeLessThan(0.05);
  });

  it('DOC-145: a calm Weekend crafter, printer paper and glue stick: 1 in 4 rips a bit, 1 in 8 in half, the rest is neat', () => {
    const l = sample({}, 8000);
    expect(Math.abs(share(l, (o) => o.removal === 'rip' && o.parts === 1) - 0.25)).toBeLessThan(0.02);
    expect(Math.abs(share(l, (o) => o.removal === 'rip' && o.parts === 2) - 0.125)).toBeLessThan(0.02);
    expect(neatChance(base)).toBeCloseTo(0.6, 1);
    // both kinds of small rip are seen
    expect(l.some((o) => o.removal === 'rip' && o.parts === 1 && o.scrap > 0)).toBe(true);
    expect(l.some((o) => o.removal === 'rip' && o.parts === 1 && o.scrap === 0)).toBe(true);
  });

  it('DOC-146: glued tissue rips at least 90 % (never for God-like); cardstock crumples at most 30 % even when wild', () => {
    for (const skill of [0, 0.5, 0.75]) expect(share(sample({ paper: 'tissue', skill }), (o) => o.removal === 'rip')).toBeGreaterThanOrEqual(0.9);
    for (const mode of ['dry-fit', 'stuck', 'keeps'] as const) expect(share(sample({ paper: 'cardstock', mode, pace: 1, frustration: 1 }), (o) => o.disposal === 'crumple')).toBeLessThanOrEqual(0.3);
  });

  it('DOC-140: a scrap is 5-45 % of the piece, and only a glued rip leaves one', () => {
    for (const o of sample({ paper: 'newspaper', glue: 'pva', pace: 0.6 })) {
      if (o.scrap > 0) {
        expect(o.removal).toBe('rip');
        expect(o.scrap).toBeGreaterThanOrEqual(0.05);
        expect(o.scrap).toBeLessThanOrEqual(0.2);
        expect(o.parts).toBe(1);
      }
    }
    expect(sample({ mode: 'dry-fit', paper: 'tissue' }).every((o) => o.scrap === 0)).toBe(true);
  });
});

describe('pace and frustration', () => {
  it('DOC-155, DOC-156: each one alone makes a rip or a crumple clearly more likely', () => {
    const messy = (o: Partial<OutcomeInput>) => share(sample(o), (x) => x.removal === 'rip' || x.disposal === 'crumple' || x.disposal === 'tear-up');
    const calm = messy({});
    expect(messy({ frustration: 1 })).toBeGreaterThan(calm + 0.2);
    expect(messy({ pace: 1 })).toBeGreaterThan(calm + 0.2);
  });

  it('DOC-157: calm, what does not rip is laid aside; never neater with more pace or frustration, at most 50 % at full tilt (5 x 5 grid)', () => {
    for (const mode of ['dry-fit', 'stuck', 'keeps'] as const)
      for (const p of PAPER_TYPES) {
        const at = (pace: number, frustration: number) => neatChance({ ...base, mode, paper: p.id, pace, frustration });
        const calm = chancesFor({ ...base, mode, paper: p.id });
        expect(calm.whole.aside, `${mode} ${p.id}`).toBeGreaterThanOrEqual(0.9);
        if (mode === 'dry-fit') expect(at(0, 0), `${mode} ${p.id}`).toBeGreaterThanOrEqual(0.9);
        expect(at(1, 1), `${mode} ${p.id}`).toBeLessThanOrEqual(0.5);
        for (const a of GRID) for (let i = 1; i < 5; i++) {
          expect(at(GRID[i], a)).toBeLessThanOrEqual(at(GRID[i - 1], a) + 1e-12);
          expect(at(a, GRID[i])).toBeLessThanOrEqual(at(a, GRID[i - 1]) + 1e-12);
        }
      }
  });

  it('DOC-157: with one seed, more energy never turns a messy delete into a neat one', () => {
    for (let i = 0; i < 400; i++) {
      let was = true;
      for (const e of GRID) {
        const neat = isNeat(chooseOutcome({ ...base, seed: i, pace: e, frustration: e }));
        expect(neat && !was).toBe(false);
        was = neat;
      }
    }
  });

  it('DOC-159: the hand loses at most 0.28 of its care, and skill never blocks anything', () => {
    for (const s of GRID) for (const e of GRID) expect(s - careOf(s, e)).toBeLessThanOrEqual(CARE_DROP_MAX + 1e-12);
    for (const s of GRID) expect(neatChance({ ...base, skill: s })).toBeGreaterThan(0.35);
  });
});

describe('seeds', () => {
  it('DOC-147, DOC-148: the same piece in another action leaves differently', () => {
    const l = sample({ pace: 0.7, frustration: 0.5 }, 60);
    expect(new Set(l.map((o) => `${o.removal}/${o.disposal}`)).size).toBeGreaterThan(5);
    expect(new Set(l.map((o) => o.corner)).size).toBe(4);
    expect(new Set(l.map((o) => o.seed)).size).toBe(60);
  });

  it('DOC-149: the same seed gives the same outcome, and it fits in 40 bytes', () => {
    for (const o of sample({ paper: 'newspaper', pace: 0.5, frustration: 0.8 }, 500)) {
      const code = encodeOutcome(o);
      expect(code.length).toBeLessThanOrEqual(40);
      expect(decodeOutcome(code)).toEqual({ ...o, tempo: 0 });
    }
    expect(chooseOutcome(base)).toEqual(chooseOutcome({ ...base }));
    for (const bad of ['', '2', null, 5, '10000z.1', '19000zz.zzzzzzz', '1000100zz.1']) expect(decodeOutcome(bad)).toBeNull();
  });

  it('DOC-141: the corner comes from the peel mark when there is one', () => {
    expect(new Set(Array.from({ length: 40 }, (_, i) => cornerOfMark(i))).size).toBe(4);
    for (let i = 0; i < 20; i++) expect(chooseOutcome({ ...base, seed: i, markCorner: 2 }).corner).toBe(2);
  });
});

describe('special kinds', () => {
  const wild = { pace: 1, frustration: 1 };
  it('DOC-181: Cut is only ever lifted into the hand', () => {
    expect(sample({ ...wild, cut: true, paper: 'tissue' }, 300).every((o) => o.removal === 'lift' && o.disposal === 'hand' && o.scrap === 0)).toBe(true);
  });
  it('DOC-180: tape peels and wads, glue wipes away, small letters bend, letters are flicked instead of crumpled', () => {
    const tape = sample({ ...wild, kind: 'tape' });
    expect(tape.every((o) => o.disposal === 'wad' && o.parts === 1)).toBe(true);
    expect(share(tape, (o) => o.removal === 'rip')).toBeLessThan(0.1);
    expect(sample({ ...wild, kind: 'glue' }, 300).every((o) => o.removal === 'wipe')).toBe(true);
    const letters = sample({ ...wild, kind: 'letter', wMm: 11, hMm: 13 });
    expect(letters.every((o) => o.removal === 'bend' || o.removal === 'rip')).toBe(true);
    expect(letters.some((o) => o.disposal === 'crumple' || o.disposal === 'tear-up')).toBe(false);
    expect(letters.some((o) => o.disposal === 'flick')).toBe(true);
  });
  it('DOC-184: a sticker is peeled and folded; only rarely a torn bit', () => {
    const l = sample({ ...wild, kind: 'sticker' });
    expect(l.every((o) => o.disposal === 'fold' && o.parts === 1)).toBe(true);
    expect(share(l, (o) => o.removal === 'rip')).toBeLessThan(0.1);
  });
});
