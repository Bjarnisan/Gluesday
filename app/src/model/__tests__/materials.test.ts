import { describe, expect, it } from 'vitest';
import { applyMaterials, materialsLines, materialsOf, MATERIALS_VERSION } from '../materials';
import { getStyle } from '../styles';
import { DEFAULT_STYLE_ID } from '../styleIds';

const S = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];
const baseLook = () => structuredClone(getStyle(DEFAULT_STYLE_ID).look);

describe('materialsOf', () => {
  it('is monotone in skill: worse materials never appear at higher skill', () => {
    const ms = S.map(materialsOf);
    for (let i = 1; i < ms.length; i++) {
      const a = ms[i - 1]!, b = ms[i]!;
      expect(b.paper.thicknessFactor).toBeGreaterThanOrEqual(a.paper.thicknessFactor);
      expect(b.paper.evenness).toBeGreaterThanOrEqual(a.paper.evenness);
      expect(b.paper.wrinkleAdd).toBeLessThanOrEqual(a.paper.wrinkleAdd);
      expect(b.paper.agingAdd).toBeLessThanOrEqual(a.paper.agingAdd);
      expect(b.paper.showThroughAdd).toBeLessThanOrEqual(a.paper.showThroughAdd);
      expect(b.glue.messAdd).toBeLessThanOrEqual(a.glue.messAdd);
      expect(b.glue.liftAdd).toBeLessThanOrEqual(a.glue.liftAdd);
      expect(b.glue.tack).toBeGreaterThanOrEqual(a.glue.tack);
      expect(b.blade.sharpness).toBeGreaterThanOrEqual(a.blade.sharpness);
    }
  });
  it('God-like adds exactly nothing; Daycare adds the most', () => {
    const g = materialsOf(1);
    expect(g.paper).toEqual({ thicknessFactor: 1, evenness: 1, wrinkleAdd: 0, agingAdd: 0, showThroughAdd: 0 });
    expect(g.glue).toMatchObject({ messAdd: 0, amountAdd: 0, liftAdd: 0, tack: 1, hotGlueExtra: 1 });
    expect(g.blade.sharpness).toBe(1);
    expect(materialsOf(0).paper.thicknessFactor).toBeLessThan(0.75);
  });
  it('is deterministic, versioned and robust to bad input', () => {
    expect(materialsOf(0.37)).toEqual(materialsOf(0.37));
    expect(materialsOf(0.5).version).toBe(MATERIALS_VERSION);
    expect(materialsOf(NaN)).toEqual(materialsOf(0.5));
    expect(materialsOf(-3)).toEqual(materialsOf(0));
    expect(materialsOf(9)).toEqual(materialsOf(1));
  });
  it('takes blade sharpness from the existing blade scale, not a second roughness', () => {
    expect(materialsOf(0).blade.sharpness).toBe(0.15);
  });
});

describe('applyMaterials', () => {
  it('God-like returns the very same look (zero effect)', () => {
    const l = baseLook();
    expect(applyMaterials(l, 1)).toBe(l);
  });
  it('low skill is worse than high skill on the same look', () => {
    const lo = applyMaterials(baseLook(), 0), hi = applyMaterials(baseLook(), 0.75);
    expect(lo.paper.wrinkle).toBeGreaterThan(hi.paper.wrinkle);
    expect(lo.glue.mess).toBeGreaterThanOrEqual(hi.glue.mess);
    expect(lo.paper.thicknessMm ?? 1).toBeLessThan(hi.paper.thicknessMm ?? 1);
  });
  it('an explicit choice wins and the paper type is never swapped', () => {
    const l = baseLook();
    const out = applyMaterials(l, 0, { paper: { type: 'cardstock', thicknessMm: 0.3, wrinkle: 0.1 }, glue: { mess: 0.2 } });
    expect(out.paper.type).toBe(l.paper.type);
    expect(out.paper.thicknessMm).toBe(l.paper.thicknessMm);
    expect(out.paper.wrinkle).toBe(l.paper.wrinkle);
    expect(out.glue.mess).toBe(l.glue.mess);
  });
  it('hot glue gets more of the glue adds than a stick', () => {
    const stick = { ...baseLook(), glue: { type: 'glue-stick' as const, amount: 0.5, mess: 0.1, lift: 0.1 } };
    const hot = { ...stick, glue: { ...stick.glue, type: 'hot-glue' as const } };
    expect(applyMaterials(hot, 0).glue.mess).toBeGreaterThan(applyMaterials(stick, 0).glue.mess);
  });
  it('does not touch the cut section', () => {
    const l = baseLook();
    expect(applyMaterials(l, 0).cut).toBe(l.cut);
  });
});

describe('materialsLines', () => {
  it('has plain words at every level and changes along the ladder', () => {
    const lo = materialsLines(0), hi = materialsLines(1);
    expect(lo.paper).not.toBe(hi.paper);
    for (const s of S) for (const v of Object.values(materialsLines(s))) expect(v.length).toBeGreaterThan(5);
  });
});
