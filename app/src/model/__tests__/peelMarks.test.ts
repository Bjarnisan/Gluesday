import { describe, expect, it } from 'vitest';
import { getPaperType } from '../papers';
import { capPeels, normalizePeels, peelMarksFor, PEEL_MAX, type PeelArgs } from '../peelMarks';
import { peelDamage } from '../glueCure';
import type { GlueTypeId, PeelMark } from '../types';

const paper = getPaperType('printer');
const base = (glue: GlueTypeId, skill = 0.5, over: Partial<PeelArgs> = {}): PeelArgs => ({
  layerId: 'L1', glue, skill, paper, seed: 42, footprint: { x: 50, y: 40, rotation: 0.3, w: 30, h: 20 }, ...over,
});
const sum = (m: PeelMark[]) => m.reduce((s, p) => s + p.strength * p.w * p.h, 0);

describe('peelMarksFor', () => {
  it('Loose / Dry fit leaves nothing', () => expect(peelMarksFor(base('none', 0))).toEqual([]));

  it('kinds follow the glue', () => {
    expect(peelMarksFor(base('pva', 0))[0].kind).toBe('fibre-tear');
    expect(peelMarksFor(base('glue-stick'))[0].kind).toBe('residue');
    expect(peelMarksFor(base('rubber-cement'))[0].kind).toBe('residue');
    expect(peelMarksFor(base('foam-pads'))[0].kind).toBe('scar');
    const tape = peelMarksFor(base('tape-corners'));
    expect(tape).toHaveLength(4);
    expect(tape.every((m) => m.kind === 'scar')).toBe(true);
    const hot = peelMarksFor(base('hot-glue'));
    expect(hot.length).toBeGreaterThanOrEqual(2);
    expect(hot.length).toBeLessThanOrEqual(4);
    expect(hot.every((m) => m.kind === 'residue' && m.w < 8)).toBe(true);
  });

  it('every glue marks, with the piece id, glue and skill recorded', () => {
    for (const g of ['glue-stick', 'pva', 'rubber-cement', 'spray', 'glitter-glue', 'hot-glue', 'foam-pads', 'tape-corners'] as const) {
      const m = peelMarksFor(base(g, 0.25));
      expect(m.length).toBeGreaterThan(0);
      for (const p of m) {
        expect(p).toMatchObject({ glue: g, layerId: 'L1', skill: 0.25 });
        expect(p.strength).toBeGreaterThan(0);
        expect(p.strength).toBeLessThanOrEqual(1);
      }
    }
  });

  it('the clumsier the hand, the bigger the mark; God-like leaves nothing', () => {
    for (const g of ['pva', 'glue-stick', 'hot-glue', 'tape-corners'] as const) {
      const day = sum(peelMarksFor(base(g, 0)));
      const week = sum(peelMarksFor(base(g, 0.5)));
      const god = sum(peelMarksFor(base(g, 1)));
      expect(day).toBeGreaterThan(week);
      expect(god).toBe(0);
    }
    expect(peelDamage(1)).toBe(0);
    expect(peelDamage(0)).toBeGreaterThan(0.9);
    expect(peelMarksFor(base('pva', 0))[0].kind).toBe('fibre-tear');
    expect(peelMarksFor(base('pva', 0.75))[0].kind).toBe('scar');
  });

  it('a coated paper tears fewer fibres than soft pulp', () => {
    const soft = peelMarksFor(base('pva', 0, { paper: { edgeFuzz: 1.4, stiffness: 0.1 } }))[0];
    const coated = peelMarksFor(base('pva', 0, { paper: { edgeFuzz: 0.25, stiffness: 0.8 } }))[0];
    expect(soft.strength).toBeGreaterThan(coated.strength);
  });

  it('is deterministic, and the marks sit where the piece was (rotated)', () => {
    expect(peelMarksFor(base('hot-glue'))).toEqual(peelMarksFor(base('hot-glue')));
    expect(peelMarksFor(base('hot-glue', 0.5, { event: 1 }))).not.toEqual(peelMarksFor(base('hot-glue')));
    const one = peelMarksFor(base('pva', 0))[0];
    expect(one.x).toBe(50);
    expect(one.y).toBe(40);
    expect(one.rotation).toBe(0.3);
    const corners = peelMarksFor(base('tape-corners'));
    expect(corners.reduce((s, m) => s + m.x, 0) / 4).toBeCloseTo(50, 2);
    expect(corners.reduce((s, m) => s + m.y, 0) / 4).toBeCloseTo(40, 2);
  });
});

describe('normalizePeels / capPeels', () => {
  const ok = peelMarksFor(base('pva', 0))[0];
  it('keeps valid, drops garbage, never returns an empty list', () => {
    expect(normalizePeels(undefined)).toBeUndefined();
    expect(normalizePeels([])).toBeUndefined();
    expect(normalizePeels([{ x: 'a' }, null, { ...ok, kind: 'bogus' }, { ...ok, glue: 'none' }, { ...ok, strength: NaN }])).toBeUndefined();
    expect(normalizePeels([ok, { ...ok, strength: 7 }])!.map((p) => p.strength)).toEqual([ok.strength, 1]);
  });
  it('caps at PEEL_MAX keeping the strongest', () => {
    const many = Array.from({ length: PEEL_MAX + 5 }, (_, i) => ({ ...ok, strength: i < 5 ? 0.001 : 0.5 }));
    const out = capPeels(many);
    expect(out).toHaveLength(PEEL_MAX);
    expect(out.every((p) => p.strength === 0.5)).toBe(true);
  });
});
