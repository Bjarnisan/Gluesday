import { describe, expect, it } from 'vitest';
import { createTextLayer } from '../../../model/factory';
import { AUTOSAVE_HISTORY_MAX_BYTES, MAX_HISTORY, stepBytes, type StepByteCache, type StepRecord, type TrimAccumulator, type TrimBudget, type TrimStep } from '../format';
import { encodeRecordHistory } from '../record';
import { planTrim } from '../trim';
import { Sim, smallCard } from './helpers';

const sizes: Record<string, number> = { big: 5_000_000, small: 100_000, card: 1 };
const budget: TrimBudget = {
  maxSteps: 50,
  maxBytes: 1000,
  pictureBudget: 4_000_000,
  allowExtra: true,
  assetSize: (id) => sizes[id] ?? null,
  packed: new Set(['card']),
  brokenOk: new Set(['gone-from-card']),
};
const st = (bytes: number, needs: string[] = ['card']): TrimStep => ({ bytes, needs });
const fresh = (): TrimAccumulator => ({ bytes: 0, pictureBytes: 0, extra: new Set() });

describe('contract C: trimming', () => {
  it('C1 a picture over budget ends the side there', () => {
    const acc = fresh();
    const t = planTrim([st(10), st(10), st(10, ['card', 'small']), st(10, ['small']), st(10, ['big']), st(10)], budget, acc);
    expect(t).toEqual({ keep: 4, reason: 'pictures' });
    expect(acc.extra.has('small')).toBe(true);
    expect(acc.pictureBytes).toBe(100_000);
    expect(acc.bytes).toBe(40);
  });
  it('C2 a missing blob ends the side there', () => {
    expect(planTrim([st(10), st(10, ['lost'])], budget, fresh())).toEqual({ keep: 1, reason: 'missing-picture' });
  });
  it('C3 a picture the card itself lacks is no worse', () => {
    expect(planTrim([st(10, ['gone-from-card'])], budget, fresh())).toEqual({ keep: 1, reason: null });
  });
  it('C4 byte cap', () => {
    const acc = fresh();
    expect(planTrim([st(600), st(300), st(200)], budget, acc)).toEqual({ keep: 2, reason: 'bytes' });
    expect(acc.bytes).toBe(900);
  });
  it('C5 step cap', () => {
    expect(planTrim(Array.from({ length: 60 }, () => st(1)), budget, fresh())).toEqual({ keep: 50, reason: 'steps' });
  });
  it('C7 without the opt-in a removed photo ends the undo side', () => {
    const acc = fresh();
    expect(planTrim([st(10), st(10, ['card', 'small']), st(10)], { ...budget, allowExtra: false }, acc)).toEqual({ keep: 1, reason: 'pictures' });
    expect(acc.extra.size).toBe(0);
    expect(acc.pictureBytes).toBe(0);
  });
  it('C8 the redo side never adds a picture, but may use one the undo side already carries', () => {
    const acc = fresh();
    const undoT = planTrim([st(10, ['card', 'small'])], budget, acc);
    const redoT = planTrim([st(10, ['small']), st(10, ['big'])], { ...budget, allowExtra: false }, acc);
    expect(undoT.keep).toBe(1);
    expect(redoT).toEqual({ keep: 1, reason: 'pictures' });
    expect(acc.extra.has('big')).toBe(false);
  });
  it('C9 a missing blob is reported as missing even without the opt-in', () => {
    expect(planTrim([st(10, ['lost'])], { ...budget, allowExtra: false }, fresh())).toEqual({ keep: 0, reason: 'missing-picture' });
  });
  it('the accumulator is shared: the redo side gets what the undo side left of the byte cap', () => {
    const acc = fresh();
    planTrim([st(400), st(400)], budget, acc);
    expect(planTrim([st(150), st(150)], budget, acc)).toEqual({ keep: 1, reason: 'bytes' });
    expect(acc.bytes).toBe(950);
  });
  it('a picture needed twice in one step is counted once', () => {
    const acc = fresh();
    expect(planTrim([st(10, ['small', 'small'])], budget, acc)).toEqual({ keep: 1, reason: null });
    expect(acc.pictureBytes).toBe(100_000);
  });
  it('C10 step bytes are cached per diff object', () => {
    const byteCache: StepByteCache = new WeakMap();
    const bigStep: StepRecord = { id: 'h1', label: 'Edit text', at: 1, d: { s: { text: 'x'.repeat(52_000) } } };
    const b1 = stepBytes(byteCache, bigStep);
    const b2 = stepBytes(byteCache, { ...bigStep, label: 'Edit text' });
    expect(b1).toBe(b2);
    expect(b1).toBeGreaterThan(52_000);
    expect(byteCache.has(bigStep.d as object)).toBe(true);
  });
  it('C11 150 long-lettering steps stay under the autosave cap', () => {
    const b1 = stepBytes(null, { id: 'h1', label: 'Edit text', at: 1, d: { s: { text: 'x'.repeat(52_000) } } });
    const acc = fresh();
    const t = planTrim(Array.from({ length: 150 }, () => ({ bytes: b1, needs: [] })), { ...budget, maxSteps: MAX_HISTORY, maxBytes: AUTOSAVE_HISTORY_MAX_BYTES }, acc);
    expect(t.reason).toBe('bytes');
    expect(acc.bytes).toBeLessThanOrEqual(AUTOSAVE_HISTORY_MAX_BYTES);
    expect(t.keep).toBeGreaterThanOrEqual(70);
    expect(t.keep).toBeLessThan(80);
  });
});

describe('the autosave cap on a real card (gate G9)', () => {
  it('150 edits of a 52 KB lettering keep about 76 steps and at most 4 MB of step JSON', () => {
    const p = smallCard();
    const t = createTextLayer(p, 'x');
    t.id = 'l_long';
    p.layers.push(t);
    const sim = new Sim(p);
    for (let i = 0; i < 150; i++)
      sim.edit('Edit text', (d) => {
        const l = d.layers.find((x) => x.id === 'l_long');
        if (l && l.kind === 'text') l.text = `${String.fromCharCode(65 + (i % 26))}${'lorem ipsum '.repeat(4333)}`.slice(0, 52_000);
      });
    expect(sim.past.length).toBe(150);
    const r = encodeRecordHistory(sim.project, sim.past, sim.future, { assetSize: () => 64 });
    expect(r.history).toBeDefined();
    const kept = r.history!.undo;
    const bytes = kept.reduce((n, s) => n + stepBytes(null, s), 0);
    expect(bytes).toBeLessThanOrEqual(AUTOSAVE_HISTORY_MAX_BYTES);
    expect(kept.length).toBeGreaterThanOrEqual(70);
    expect(kept.length).toBeLessThan(80);
    expect(r.history!.left).toEqual({ undo: 150 - kept.length, redo: 0, reason: 'bytes' });
  });
});
