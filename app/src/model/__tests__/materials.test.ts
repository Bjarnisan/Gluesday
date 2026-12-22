import { describe, expect, it } from 'vitest';
import { withDefaults } from '../../fonts/common';
import { HAND } from '../../quick/composeCard';
import { resolveLook } from '../look';
import { applyMaterials, materialsLines, materialsOf, MATERIALS_VERSION } from '../materials';
import { getPaperType } from '../papers';
import { SKILL_LADDER } from '../skill';
import { DEFAULT_STYLE_ID } from '../styleIds';
import { getStyle, STYLES } from '../styles';
import type { LookOverrides, PieceLook } from '../types';

const S = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];
const W = 0.5;
const baseLook = (): PieceLook => structuredClone(getStyle(DEFAULT_STYLE_ID).look);
const shape = (skill: number, look: LookOverrides = {}, more: object = {}) =>
  resolveLook({ styleId: DEFAULT_STYLE_ID, pieceDefaults: { skill } }, { kind: 'shape', look, seed: 1, ...more });

describe('materialsOf', () => {
  it('is monotone in skill: worse materials never appear at higher skill', () => {
    const ms = S.map(materialsOf);
    for (let i = 1; i < ms.length; i++) {
      const a = ms[i - 1]!, b = ms[i]!;
      expect(b.paper.thicknessFactor).toBeGreaterThanOrEqual(a.paper.thicknessFactor);
      expect(b.paper.evenness).toBeGreaterThanOrEqual(a.paper.evenness);
      for (const k of ['wrinkle', 'aging', 'showThrough', 'printFaults'] as const) expect(b.paper[k], k).toBeLessThanOrEqual(a.paper[k]);
      for (const k of ['mess', 'amount', 'lift'] as const) expect(b.glue[k], k).toBeLessThanOrEqual(a.glue[k]);
    }
  });
  it('is zero at Weekend crafter, who made the default style', () => {
    expect(materialsOf(W)).toEqual({
      version: MATERIALS_VERSION,
      paper: { thicknessFactor: 1, evenness: 1, wrinkle: 0, aging: 0, showThrough: 0, printFaults: 0 },
      glue: { mess: 0, amount: 0, lift: 0 },
    });
  });
  it('is deterministic and robust to bad input', () => {
    expect(materialsOf(0.37)).toEqual(materialsOf(0.37));
    expect(materialsOf(NaN)).toEqual(materialsOf(W));
    expect(materialsOf(-3)).toEqual(materialsOf(0));
    expect(materialsOf(9)).toEqual(materialsOf(1));
  });
});

describe('applyMaterials', () => {
  it('gives the very same look at the skill the style was designed for', () => {
    const l = baseLook();
    for (const s of S) expect(applyMaterials(l, s, s)).toBe(l);
  });
  it('gives the paper and glue the quick card uses at each level', () => {
    for (const { id, value } of SKILL_LADDER) {
      const { paper, glue } = applyMaterials(baseLook(), value, W);
      const h = HAND[id];
      expect({ wrinkle: paper.wrinkle, mess: glue.mess, amount: glue.amount, lift: glue.lift }, id).toEqual({ wrinkle: h.wrinkle, mess: h.mess, amount: h.amount, lift: h.lift });
    }
  });
  it('prints badly below the style\'s own skill only, and never over a value of the piece\'s own', () => {
    expect([0, 0.25, 0.5, 0.75, 1].map((s) => shape(s).paper.printFaults)).toEqual([1, 0.5, undefined, undefined, undefined]);
    expect(shape(0, { paper: { printFaults: 0 } }).paper.printFaults).toBe(0);
    // a style made by a child is printed the way it was designed, and worse below that
    const kid = (skill?: number) => resolveLook({ styleId: 'kindergarten', ...(skill === undefined ? {} : { pieceDefaults: { skill } }) }, { kind: 'image', look: {}, seed: 1 });
    expect(kid().paper.printFaults).toBeUndefined();
    expect(kid(0).paper.printFaults).toBe(0.5);
    // a bought sticker comes from a printing works
    expect(shape(0, {}, { sticker: {} }).paper.printFaults).toBeUndefined();
  });
  it('hot glue, tape and foam follow too; a loose piece has no glue to be messy with', () => {
    const l = baseLook();
    l.glue.type = 'none';
    expect(applyMaterials(l, 0, W).glue).toEqual(l.glue);
    l.glue.type = 'hot-glue';
    expect(applyMaterials(l, 0, W).glue.mess).toBeGreaterThan(l.glue.mess);
  });
  it('more skill never takes the glue below an even film, unless the style itself uses less', () => {
    const l = baseLook();
    l.glue.amount = 0.6;
    expect(applyMaterials(l, 1, 0).glue.amount).toBe(0.5);
    l.glue.amount = 0.4;
    expect(applyMaterials(l, 1, 0).glue.amount).toBe(0.4);
  });
  it('God-like leaves no glue mess in any style, and more skill never leaves more', () => {
    for (const s of STYLES)
      for (const kind of ['image', 'text', 'shape'] as const) {
        const mess = S.map((skill) => resolveLook({ styleId: s.id, pieceDefaults: { skill } }, { kind, look: {}, seed: 1 }).glue.mess);
        for (let i = 1; i < mess.length; i++) expect(mess[i], `${s.id} ${kind} ${S[i]}`).toBeLessThanOrEqual(mess[i - 1]!);
        if (s.look.cut.skill < 1) expect(mess[mess.length - 1], `${s.id} ${kind}`).toBe(0);
      }
  });
  it('does not touch the cut section', () => {
    const l = baseLook();
    expect(applyMaterials(l, 0, W).cut).toBe(l.cut);
  });
});

describe('resolveLook grades the materials', () => {
  it('every style is exactly itself at its own skill', () => {
    for (const s of STYLES)
      for (const kind of ['image', 'text', 'shape'] as const) {
        const plain = resolveLook({ styleId: s.id }, { kind, look: {}, seed: 1 });
        const own = resolveLook({ styleId: s.id, pieceDefaults: { skill: plain.cut.skill } }, { kind, look: {}, seed: 1 });
        expect(own, `${s.id} ${kind}`).toEqual(plain);
        expect(plain.paper, `${s.id} ${kind}`).toEqual({ ...s.look.paper, ...s.lookByKind?.[kind]?.paper });
      }
  });
  it('low skill is worse than high skill, and the paper and glue type stay', () => {
    const lo = shape(0), hi = shape(0.75);
    expect(lo.paper.wrinkle).toBeGreaterThan(hi.paper.wrinkle);
    expect(lo.glue.mess).toBeGreaterThan(hi.glue.mess);
    expect(lo.paper.thicknessMm).toBeLessThan(getPaperType(hi.paper.type).thicknessMm);
    expect(hi.paper.thicknessMm).toBeUndefined();
    expect([lo.paper.type, lo.glue.type]).toEqual([hi.paper.type, hi.glue.type]);
  });
  it('whatever the piece stores itself wins', () => {
    const own: LookOverrides = { paper: { thicknessMm: 0.3, wrinkle: 0.1, aging: 0, showThrough: 0, evenness: 1 }, glue: { mess: 0.2, amount: 0.3, lift: 0 } };
    expect(shape(0, own).paper).toMatchObject(own.paper!);
    expect(shape(0, own).glue).toMatchObject(own.glue!);
    // a paper type picked by hand has its own thickness, whatever it is stored next to
    const picked = shape(0, { paper: { type: 'cardstock' } }).paper;
    expect(picked.thicknessMm).toBeUndefined();
    expect(picked.showThrough).toBeUndefined();
    expect(picked.wrinkle).toBeGreaterThan(0.2);
  });
  it('a sticker is ready-made: only its edges are pressed down better or worse', () => {
    const lo = shape(0, {}, { sticker: {} }), mid = shape(W, {}, { sticker: {} });
    expect(lo.paper).toEqual(mid.paper);
    expect(lo.glue).toEqual({ ...mid.glue, lift: lo.glue.lift });
    expect(lo.glue.lift).toBeGreaterThan(mid.glue.lift);
  });
  it('a font that asks for another paper keeps the grade, not the thickness of the first paper', () => {
    const lo = shape(0);
    const t = withDefaults(lo, { paper: { type: 'newspaper' } }, {}).paper;
    expect(t.type).toBe('newspaper');
    expect(t.thicknessMm).toBeCloseTo(getPaperType('newspaper').thicknessMm * materialsOf(0).paper.thicknessFactor, 2);
    expect(t.showThrough).toBeCloseTo(getPaperType('newspaper').showThrough + materialsOf(0).paper.showThrough, 3);
    expect(withDefaults(shape(W), { paper: { type: 'newspaper' } }, {}).paper.thicknessMm).toBeUndefined();
  });
});

describe('materialsLines', () => {
  it('has plain words at every level and changes along the ladder', () => {
    const lo = materialsLines(0), hi = materialsLines(1);
    expect(lo.paper).not.toBe(hi.paper);
    for (const s of S) for (const v of Object.values(materialsLines(s))) expect(v.length).toBeGreaterThan(5);
  });
});
