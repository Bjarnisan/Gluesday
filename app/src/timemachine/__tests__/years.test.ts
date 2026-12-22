import { describe, expect, it } from 'vitest';
import { PAPER_TYPES } from '../../model/papers';
import { fallPlan, hangPlan, type Unit } from '../maps';
import * as M from '../model';

const fridge = M.STORIES.fridge;

/** A square piece `size` px wide at (x, y). */
function unit(layerId: string, x: number, y: number, size: number, holds: number, skill = 0.5): Unit {
  const rgba = new Uint8ClampedArray(size * size * 4).fill(255);
  return { layerId, piece: 0, patches: [{ x, y, w: size, h: size, rgba, edge: null }], cls: 0, ink: 0, skill, fix: 0, holds, heavy: 0, stay: 1, lit: false, drawn: false, glitter: false, what: '' };
}
const card = (units: Unit[]) => ({ project: { id: 'card' } as never, units });

describe('materials', () => {
  it('has its own row for every paper, tape and glue a card can hold', () => {
    for (const p of PAPER_TYPES) expect(M.MATERIALS[M.paperClass(p.id)].id).toBe(p.id);
    for (const k of ['clear', 'masking', 'washi', 'duct', 'electrical'] as const) expect(M.MATERIALS[M.tapeClass(k)].id).toBe(`tape-${k}`);
    for (const g of ['glue-stick', 'pva', 'rubber-cement', 'spray', 'glitter-glue', 'hot-glue'] as const) expect(M.MATERIALS[M.glueClass(g)].id).not.toBe('nothing');
    for (const c of ['cotton', 'button', 'eyes', 'yarn']) expect(M.MATERIALS[M.materialIndex(c)].id).toBe(c);
    for (const t of ['felt', 'crayon', 'pencil', 'poster'] as const) expect(M.INKS[M.markClass(t)].id).toBe(t);
  });

  it('fades dye inks before pigments, and graphite not at all', () => {
    const half = (id: string) => M.INKS[M.inkIndex(id)].fade;
    expect(half('felt')).toBeLessThan(half('inkjet'));
    expect(half('inkjet')).toBeLessThan(half('photo'));
    expect(half('photo')).toBeLessThan(half('crayon'));
    expect(half('pencil')).toBe(0);
  });
});

describe('skill', () => {
  it('sets how fast the materials age, and God-like still ages', () => {
    const rates = [0, 0.25, 0.5, 0.75, 1].map(M.agingRate);
    expect(rates).toEqual([...rates].sort((a, b) => b - a));
    expect(rates[4]).toBeGreaterThan(0);
  });

  it('lets bad work come off first and God-like work not at all', () => {
    const daycare = M.fallYear(M.TAPE_YEARS.clear, 0, fridge, 'k');
    const weekend = M.fallYear(M.TAPE_YEARS.clear, 0.5, fridge, 'k');
    expect(daycare).toBeLessThan(10);
    expect(daycare).toBeLessThan(weekend);
    for (let i = 0; i < 40; i++) expect(M.fallYear(M.GLUE_YEARS.none, 1, fridge, `k${i}`)).toBe(Infinity);
  });
});

describe('falling', () => {
  it('is the same every time', () => {
    const units = Array.from({ length: 20 }, (_, i) => unit(`l${i}`, i * 40, 0, 20, 80));
    expect([...fallPlan(card(units), fridge).values()]).toEqual([...fallPlan(card(units), fridge).values()]);
  });

  it('keeps a piece until what is stuck on it has gone', () => {
    const under = unit('under', 0, 0, 100, 1);
    const held = unit('on', 20, 20, 40, Infinity);
    expect(fallPlan(card([under]), fridge).has(under)).toBe(true);
    expect(fallPlan(card([under, held]), fridge).has(under)).toBe(false);
    const tape = unit('tape', 20, 20, 40, 80);
    const plan = fallPlan(card([under, tape]), fridge);
    if (plan.has(tape)) expect(plan.get(under)).toBeGreaterThanOrEqual(plan.get(tape)!);
    else expect(plan.has(under)).toBe(false);
  });
});

describe('staying on', () => {
  it('keeps small things and letters longer than large sheets', () => {
    expect(M.stickiness(80, false)).toBeGreaterThan(M.stickiness(4000, false));
    expect(M.stickiness(80, true)).toBeGreaterThan(M.stickiness(80, false));
  });

  it('lets some of what stays hang by a corner, never what has something on it or what God-like made', () => {
    const units = Array.from({ length: 60 }, (_, i) => ({ ...unit(`l${i}`, i * 40, 0, 20, 160), piece: 0 }));
    const fallen = fallPlan(card(units), fridge);
    const hanging = hangPlan(card(units), fridge, fallen);
    expect(hanging.size).toBeGreaterThan(0);
    for (const u of hanging.keys()) expect(fallen.has(u)).toBe(false);
    const covered = units.flatMap((u, i) => [u, { ...unit(`on${i}`, i * 40, 0, 20, Infinity), piece: 0 }]);
    expect(hangPlan(card(covered), fridge, fallPlan(card(covered), fridge)).size).toBe(0);
    const fine = units.map((u) => ({ ...u, skill: 1 }));
    expect(hangPlan(card(fine), fridge, fallPlan(card(fine), fridge)).size).toBe(0);
  });
});

describe('years', () => {
  it('runs from just made to fifty on the slider', () => {
    expect(M.yearsAt(0)).toBe(0);
    expect(M.yearsAt(1)).toBe(50);
    expect(M.sliderAt(M.yearsAt(0.37))).toBeCloseTo(0.37);
    expect(M.yearsLabel(0)).toBe('just made');
    expect(M.yearsLabel(50)).toBe('50 years later');
  });

  it('says what is happening', () => {
    expect(M.captionAt(fridge, [{ at: 20, text: 'a button drops off' }], 21)).toBe('a button drops off');
    expect(M.captionAt(fridge, [], 41)).toBe('nobody takes it down');
  });
});
