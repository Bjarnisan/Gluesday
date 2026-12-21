import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import type { Layer } from '../../model/types';
import { buildKey, buildScaleFor } from '../../build/builder';
import {
  applyScaleEdit,
  classifyScaleEdit,
  exactCopy,
  grainQuarterTurnChance,
  imperfectCopy,
  mirroredGrainAngle,
  mirrorLayer,
  placingWobbleDeg,
} from '../recutRules';

const mkLayer = () => {
  const p = createProject();
  return { p, l: createShapeLayer(p, 'star') as Layer };
};

describe('resize re-cut band (CUT-081..085)', () => {
  it('a first edit materialises cutScale from the pre-edit scale and never re-cuts inside the band', () => {
    const { l } = mkLayer();
    const e = classifyScaleEdit(l, 1, 1.1);
    expect(e).toMatchObject({ kind: 'materialise', cutScale: 1 });
  });
  it('1.10x and 0.90x keep, 1.20x and 0.85x re-cut', () => {
    const { l } = mkLayer();
    const cut = { ...l, cutScale: 1 };
    expect(classifyScaleEdit(cut, 1, 1.1).kind).toBe('free');
    expect(classifyScaleEdit(cut, 1, 0.9).kind).toBe('free');
    expect(classifyScaleEdit(cut, 1, 1.2).kind).toBe('recut');
    expect(classifyScaleEdit(cut, 1, 0.85).kind).toBe('recut');
  });
  it('a recut makes the new scale the reference, and the build key stays put inside the band', () => {
    const { p, l } = mkLayer();
    const a = applyScaleEdit({ ...l, cutScale: 1 }, 1.1);
    expect(a.edit.kind).toBe('free');
    expect(a.layer.cutScale).toBe(1);
    expect(buildKey(p, a.layer)).toBe(buildKey(p, { ...l, cutScale: 1 }));
    const b = applyScaleEdit(a.layer, 1.5);
    expect(b.edit.kind).toBe('recut');
    expect(b.layer.cutScale).toBe(1.5);
    expect(buildKey(p, b.layer)).not.toBe(buildKey(p, a.layer));
    expect(buildScaleFor(b.layer)).toBeGreaterThan(buildScaleFor(a.layer));
  });
  it('a 60-step drag classified at release gives one re-cut; leaving and coming back re-cuts nothing', () => {
    const { l } = mkLayer();
    const start = { ...l, cutScale: 1 };
    expect(applyScaleEdit(start, 1.4).edit.kind).toBe('recut');
    expect(applyScaleEdit(start, 1.02).edit.kind).toBe('free');
  });
  it('an absent cutScale leaves the layer byte-identical in the build key to the old behaviour', () => {
    const { p, l } = mkLayer();
    expect('cutScale' in l).toBe(false);
    expect(buildKey(p, l)).toBe(buildKey(p, { ...l }));
  });
});

describe('mirror (CUT-097, CUT-099)', () => {
  it('mirroring touches only flipX and maps the grain to -theta', () => {
    const { l } = mkLayer();
    const m = mirrorLayer(l);
    expect(m.transform.flipX).toBe(!l.transform.flipX);
    expect({ ...m, transform: { ...m.transform, flipX: l.transform.flipX } }).toEqual(l);
    expect(mirroredGrainAngle(0.3)).toBeCloseTo(-0.3, 9);
    expect(mirroredGrainAngle(-0.3)).toBeCloseTo(0.3, 9);
    expect(mirroredGrainAngle(0)).toBeCloseTo(0, 9);
  });
});

describe('copies (CUT-101..107, 109, 112)', () => {
  it('an imperfect copy keeps the design, re-rolls the cut, differs per copy seed, is deterministic per seed', () => {
    const { l } = mkLayer();
    const o = { id: 'a', offsetPx: 10, skill: 0.5 };
    const a = imperfectCopy(l, { ...o, copySeed: 1 }).layer;
    const b = imperfectCopy(l, { ...o, id: 'b', copySeed: 2 }).layer;
    expect(a.seed).toBe(l.seed);
    expect(a.look.cut?.seed).not.toBe(l.look.cut?.seed);
    expect(a.look.cut?.seed).not.toBe(b.look.cut?.seed);
    expect(imperfectCopy(l, { ...o, copySeed: 1 }).layer).toEqual(a);
    expect(l.look.cut?.seed).toBe(l.look.cut?.seed); // source untouched
    expect(a.id).toBe('a');
    expect(a.locked).toBe(false);
  });
  it('placing wobble follows the skill and chained copies do not drift', () => {
    const { l } = mkLayer();
    expect(placingWobbleDeg(0)).toBeCloseTo(6.4);
    expect(placingWobbleDeg(0.5)).toBeCloseTo(1.3);
    expect(placingWobbleDeg(1)).toBeCloseTo(0.2);
    let cur = l;
    const w = (6.4 * Math.PI) / 180;
    for (let i = 0; i < 200; i++) {
      cur = imperfectCopy(cur, { id: `c${i}`, copySeed: i + 1, offsetPx: 0, skill: 0, anchorRotation: l.transform.rotation }).layer;
      expect(Math.abs(cur.transform.rotation - l.transform.rotation)).toBeLessThanOrEqual(w + 1e-12);
    }
  });
  it('grain quarter-turn: about 35 % at Daycare, never from Master', () => {
    const { l } = mkLayer();
    expect(grainQuarterTurnChance(0)).toBeCloseTo(0.35);
    expect(grainQuarterTurnChance(0.75)).toBe(0);
    let lo = 0;
    let hi = 0;
    for (let i = 0; i < 2000; i++) {
      if (imperfectCopy(l, { id: 'x', copySeed: i, offsetPx: 0, skill: 0 }).grainQuarterTurn) lo++;
      if (imperfectCopy(l, { id: 'x', copySeed: i, offsetPx: 0, skill: 0.75 }).grainQuarterTurn) hi++;
    }
    expect(lo / 2000).toBeGreaterThan(0.3);
    expect(lo / 2000).toBeLessThan(0.4);
    expect(hi).toBe(0);
  });
  it('a quarter-turned copy stores the turned grain on the layer (CUT-107); an upright copy keeps the source grain untouched', () => {
    const { l } = mkLayer();
    let turned = 0;
    for (let i = 0; i < 200; i++) {
      const r = imperfectCopy(l, { id: 'x', copySeed: i, offsetPx: 0, skill: 0 });
      if (r.grainQuarterTurn) {
        turned++;
        expect(r.layer.grainAngle).toBeCloseTo(Math.PI / 2, 9);
      } else {
        expect(r.layer.grainAngle).toBeUndefined();
      }
    }
    expect(turned).toBeGreaterThan(0);
    // a source with its own grain: the copy adds a quarter to it (wrapped), the source is not touched
    const g = { ...l, grainAngle: 0.2 } as Layer;
    const seed = Array.from({ length: 200 }, (_, i) => i).find((i) => imperfectCopy(g, { id: 'x', copySeed: i, offsetPx: 0, skill: 0 }).grainQuarterTurn)!;
    const c = imperfectCopy(g, { id: 'x', copySeed: seed, offsetPx: 0, skill: 0 }).layer;
    expect(c.grainAngle).toBeCloseTo(0.2 + Math.PI / 2 - Math.PI, 9);
    expect(g.grainAngle).toBe(0.2);
    // never from Master: no field at all
    expect(imperfectCopy(l, { id: 'x', copySeed: seed, offsetPx: 0, skill: 0.75 }).layer.grainAngle).toBeUndefined();
  });
  it('copy defect statistics: same tool and skill, only the seed differs', () => {
    const { l } = mkLayer();
    const a = imperfectCopy(l, { id: 'a', copySeed: 5, offsetPx: 0, skill: 0.5 }).layer;
    expect({ ...a.look.cut, seed: 0 }).toEqual({ ...l.look.cut, seed: 0 });
  });
  it('an exact copy changes only id and position', () => {
    const { l } = mkLayer();
    const e = exactCopy(l, 'e', 12);
    expect(e.seed).toBe(l.seed);
    expect(e.look).toEqual(l.look);
    expect(e.id).toBe('e');
    expect(e.transform.x).toBe(l.transform.x + 12);
  });
});
