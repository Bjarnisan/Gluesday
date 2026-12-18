import { describe, expect, it } from 'vitest';
import { apply, countDistinct, decodeSide, deepEqualJson, diff, encodeHistorySides, isKeyedArray, reshare, validateStepNode } from '../diff';
import { GATES, MAX_HISTORY, stepJson, summarizeSteps, type DiffCache, type DiffNode, type RestoreDeps, type StepRecord } from '../format';
import { historyRows, offsetOf, shiftHistory, shiftHistoryClamped } from '../nav';
import { pinRawSnapshot, restoreHistory } from '../restore';
import { contractSequence, type AnyObj } from './helpers';

const KINDS: ReadonlySet<string> = new Set(['shape', 'text', 'glue', 'image', 'tape']);

// --- contract A: random edit sequences, encode -> JSON -> decode is exact, in memory and from text ---
describe.each([1, 2, 3, 7, 42])('contract A, seed %i (180 random edits, 5 redo steps)', (seed) => {
  const { current, past, future } = contractSequence(seed);
  const cache: DiffCache = new WeakMap();
  const enc = encodeHistorySides(current, past, future, { cache });
  const text = JSON.stringify({ undo: enc.undo.map((s) => JSON.parse(stepJson(s))), redo: enc.redo.map((s) => JSON.parse(stepJson(s))) });
  const parsed = JSON.parse(text) as { undo: StepRecord[]; redo: StepRecord[] };
  const base = JSON.parse(JSON.stringify(current)) as AnyObj;
  let clock = 0;
  const deps: RestoreDeps<AnyObj> = {
    normalize: (raw) => ({ ...JSON.parse(JSON.stringify(raw)), mixer: { master: 0.5 } }),
    pin: (raw) => pinRawSnapshot(raw, 'p_test', KINDS),
    newStepId: () => `n_${clock++}`,
    now: () => 0,
  };
  const mainN = deps.normalize(base, []);
  const orig = countDistinct([current, ...past.map((e) => e.project), ...future.map((e) => e.project)]);

  it('the encoder did not stop', () => {
    expect(past.length).toBeGreaterThan(100);
    expect(future.length).toBe(5);
    expect(enc.stopped).toEqual({ undo: null, redo: null });
  });

  it('a second encode with the same lists reuses every cached diff', () => {
    const enc2 = encodeHistorySides(current, past, future, { cache });
    expect(enc2.undo.every((s, i) => s.d === enc.undo[i].d)).toBe(true);
    expect(enc2.redo.every((s, i) => s.d === enc.redo[i].d)).toBe(true);
  });

  it('decodes exactly in memory, and copy-on-write rebuilds the sharing', () => {
    const mu = decodeSide(current, enc.undo);
    const mr = decodeSide(current, enc.redo);
    expect(mu.problem).toBeNull();
    expect(mr.problem).toBeNull();
    expect(mu.states.length).toBe(past.length);
    expect(mu.states.every((s, i) => deepEqualJson(s, past[past.length - 1 - i].project))).toBe(true);
    expect(mr.states.length).toBe(future.length);
    expect(mr.states.every((s, j) => deepEqualJson(s, future[j].project))).toBe(true);
    const rebuilt = countDistinct([current, ...mu.states, ...mr.states]);
    expect(rebuilt).toBeLessThanOrEqual(orig * 1.05 + 5);
  });

  it('decodes exactly through JSON text against a parsed base', () => {
    const ju = decodeSide(base, parsed.undo);
    const jr = decodeSide(base, parsed.redo);
    expect(ju.problem).toBeNull();
    expect(jr.problem).toBeNull();
    expect(ju.states.every((s, i) => deepEqualJson(s, past[past.length - 1 - i].project))).toBe(true);
    expect(jr.states.every((s, j) => deepEqualJson(s, future[j].project))).toBe(true);
  });

  it('a corrupt step in the middle keeps everything nearer and leaves the rest out', () => {
    const bad = parsed.undo.slice();
    const mid = Math.floor(bad.length / 2);
    bad[mid] = { ...bad[mid], d: { t: 'k', c: { no_such_piece: { s: { x: 1 } } } } };
    const tu = decodeSide(base, bad);
    expect(tu.problem).toBeTruthy();
    expect(tu.states.length).toBe(mid);
  });

  it('restore migrates every snapshot and keeps ids, labels and times', () => {
    const res = restoreHistory(base, mainN, parsed.undo, parsed.redo, deps);
    expect(res.problems).toEqual([]);
    expect(res.past.length).toBe(past.length);
    expect(res.future.length).toBe(future.length);
    for (let i = 0; i < past.length; i++) {
      const e = res.past[i];
      expect(e.project.mixer?.master).toBe(0.5);
      expect(deepEqualJson({ ...e.project, mixer: undefined }, past[i].project)).toBe(true);
      expect([e.id, e.label, e.at]).toEqual([past[i].id, past[i].label, past[i].at]);
    }
    for (let j = 0; j < future.length; j++) {
      expect(deepEqualJson({ ...res.future[j].project, mixer: undefined }, future[j].project)).toBe(true);
      expect(res.future[j].id).toBe(future[j].id);
    }
    // restore reshares (gate G6 ratio)
    const restoredDistinct = countDistinct([mainN, ...res.past.map((e) => e.project), ...res.future.map((e) => e.project)]);
    expect(restoredDistinct).toBeLessThanOrEqual(orig * GATES.distinctObjectsMaxRatioAfterRestore + 10);
    // the peek sees the same step ids, in the same order, as the restore
    const peek = summarizeSteps('p_test', 1, parsed.undo, parsed.redo);
    expect(peek.undo.map((m) => m.id)).toEqual(res.past.map((e) => e.id).reverse());
    expect(peek.redo.map((m) => m.id)).toEqual(res.future.map((e) => e.id));
  });

  it('a step of another card stops the restore there; so does the picture check', () => {
    const foreign = parsed.undo.slice();
    expect(foreign.length).toBeGreaterThan(3);
    foreign[2] = { ...foreign[2], d: { s: { id: 'p_other' } } };
    const rf = restoreHistory(base, mainN, foreign, [], deps);
    expect(rf.past.length).toBe(2);
    expect(rf.left.undo).toBe(foreign.length - 2);
    expect(rf.problems.length).toBe(1);
    let calls = 0;
    const rc = restoreHistory(base, mainN, parsed.undo, [], { ...deps, check: () => (++calls === 4 ? 'needs a picture the file does not have' : null) });
    expect(rc.past.length).toBe(3);
    expect(rc.left.reason).toBe('missing-picture');
  });

  it('shift -3 / +3 round trip; rows and offsetOf land on the right states; clamping', () => {
    const sh = shiftHistory(past, future, current, -3);
    const back = sh && shiftHistory(sh.past, sh.future, sh.project, 3);
    expect(back?.project).toBe(current);
    expect(back!.past.length).toBe(past.length);
    expect(back!.past.every((e, i) => e.project === past[i].project && e.id === past[i].id)).toBe(true);
    const rows = historyRows(past, future, { label: 'Start', at: null });
    const row = rows.find((x) => x.state === 'done' && x.offset === -2)!;
    const viaRow = shiftHistory(past, future, current, row.offset)!;
    expect(viaRow.past[viaRow.past.length - 1].label).toBe(row.label);
    expect(offsetOf(past.map((e) => e.id), future.map((e) => e.id), { kind: 'after', stepId: future[1].id })).toBe(2);
    expect(offsetOf(past.map((e) => e.id), [], { kind: 'origin' })).toBe(-past.length);
    const cl = shiftHistoryClamped(past, future, current, -(past.length + 7));
    expect(cl.clamped).toBe(true);
    expect(cl.offset).toBe(-past.length);
    expect(cl.past.length).toBe(0);
  });
});

// --- contract B: validation rejects hostile / malformed steps ---
describe('contract B: hostile and malformed steps', () => {
  it('B1 a __proto__ child node is rejected', () => {
    expect(validateStepNode(JSON.parse('{"c":{"__proto__":{"s":{"polluted":1}}}}'))).not.toBeNull();
  });
  it('B2 a __proto__ key inside a set value is rejected', () => {
    expect(validateStepNode(JSON.parse('{"s":{"a":{"__proto__":{"x":1}}}}'))).not.toBeNull();
  });
  it('B3 depth limit', () => {
    let deep: unknown = { s: { v: 1 } };
    for (let i = 0; i < 80; i++) deep = { c: { k: deep } };
    expect(validateStepNode(deep)).not.toBeNull();
  });
  it('B4 unknown field', () => {
    expect(validateStepNode({ s: {}, zz: 1 })).not.toBeNull();
  });
  it('B5 a keyed element must carry its key as id', () => {
    expect(validateStepNode({ t: 'k', s: { l_1: { id: 'l_2' } } })).not.toBeNull();
    expect(validateStepNode({ t: 'k', s: { l_1: { id: 'l_1' } } })).toBeNull();
  });
  it('B6 an index step that leaves a gap throws', () => {
    expect(() => apply([], { t: 'i', n: 3, s: { 0: 1 } })).toThrow();
  });
  it('B7 an object step on a list throws', () => {
    expect(() => apply([1, 2], { c: { a: { s: { b: 1 } } } })).toThrow();
  });
  it('B8 apply never sets a prototype', () => {
    const proto0 = Object.getPrototypeOf({});
    const out = apply({}, JSON.parse('{"s":{"__proto__":{"evil":1}}}') as DiffNode) as AnyObj;
    expect(Object.getPrototypeOf(out)).toBe(proto0);
    expect((proto0 as AnyObj).evil).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(out, '__proto__')).toBe(true);
  });
  it('B9 diff itself refuses __proto__ keys (the encoder catches it per step)', () => {
    expect(() => diff({}, JSON.parse('{"__proto__":{"x":1}}'))).toThrow();
  });
  it('B10 identical states give null (JSON semantics: an undefined key is absent)', () => {
    expect(diff({ a: [1, { id: 'x' }] }, { a: [1, { id: 'x' }] })).toBeNull();
    expect(diff({ a: undefined, b: 1 }, { b: 1 })).toBeNull();
    expect(diff(Number.NaN, Number.NaN)).toBeNull();
  });
  it('B11 root replacement', () => {
    expect(deepEqualJson(apply([1], diff([1], { z: 1 })), { z: 1 })).toBe(true);
  });
  it('more validation: bad kinds, bad lists, bad indexes, non-data values', () => {
    expect(validateStepNode({ t: 'q' })).not.toBeNull();
    expect(validateStepNode({ t: 'k', k: ['a', 'a'] })).not.toBeNull();
    expect(validateStepNode({ t: 'k', k: 'a' })).not.toBeNull();
    expect(validateStepNode({ t: 'i', n: -1 })).not.toBeNull();
    expect(validateStepNode({ t: 'i', s: { '01': 1 } })).not.toBeNull();
    expect(validateStepNode({ t: 'i', c: { x: { s: {} } } })).not.toBeNull();
    expect(validateStepNode({ t: 'a', v: 'x' })).not.toBeNull();
    expect(validateStepNode({ r: 1, s: {} })).not.toBeNull();
    expect(validateStepNode({ x: ['__proto__'] })).not.toBeNull();
    expect(validateStepNode({ s: { f: () => 1 } })).not.toBeNull();
    expect(validateStepNode(5)).not.toBeNull();
    expect(validateStepNode(null)).toBeNull();
    expect(validateStepNode({ s: { a: 1 }, x: ['b'], c: { d: { t: 'a', v: [1] } } })).toBeNull();
  });
  it('apply refuses steps that do not fit', () => {
    expect(() => apply({ a: 1 }, { c: { b: { s: { x: 1 } } } })).toThrow();
    expect(() => apply([{ id: 'a' }], { t: 'k', c: { b: { s: { x: 1 } } } })).toThrow();
    expect(() => apply([{ id: 'a' }], { t: 'k', k: ['a', 'b'] })).toThrow();
    expect(() => apply([{ id: 'a' }], { t: 'k', s: { b: { id: 'b' } } })).toThrow();
    expect(() => apply([1, 2], { t: 'i', s: { 5: 1 } })).toThrow();
    expect(() => apply({}, { t: 'a', v: [1] })).toThrow();
    expect(() => apply(1, { s: { a: 1 } })).toThrow();
    expect(() => apply(1, 'junk' as unknown as DiffNode)).toThrow();
  });
});

describe('diff node kinds', () => {
  it('keyed arrays: reorder, add, change by id', () => {
    const a = [{ id: 'a', v: 1 }, { id: 'b', v: 2 }];
    const b = [{ id: 'b', v: 3 }, { id: 'c', v: 4 }, a[0]];
    const d = diff(a, b) as AnyObj;
    expect(d.t).toBe('k');
    expect(d.k).toEqual(['b', 'c', 'a']);
    expect(Object.keys(d.s)).toEqual(['c']);
    expect(Object.keys(d.c)).toEqual(['b']);
    const out = apply(a, d) as AnyObj[];
    expect(out).toEqual(b);
    expect(out[2]).toBe(a[0]);
  });
  it('append fast path keeps the prefix by reference', () => {
    const a = [[1, 2], [3, 4]];
    const b = [...a, [5, 6]];
    const d = diff(a, b) as AnyObj;
    expect(d).toEqual({ t: 'a', v: [[5, 6]] });
    const out = apply(a, d) as unknown[];
    expect(out[0]).toBe(a[0]);
  });
  it('a mostly rewritten list is replaced whole; a few changes go by index', () => {
    expect(diff([1, 2, 3, 4], [5, 6, 7, 8])).toEqual({ r: [5, 6, 7, 8] });
    expect(diff([1, 2, 3, 4, 5], [1, 9, 3, 4])).toEqual({ t: 'i', n: 4, c: undefined, s: { 1: 9 } } as never);
    expect(isKeyedArray([{ id: 'a' }, { id: 'a' }])).toBe(false);
    expect(isKeyedArray([])).toBe(true);
  });
  it('reshare returns the newer reference for equal subtrees and keeps unequal ones', () => {
    const newer = { a: { x: 1 }, b: [{ id: 'l', p: [1, 2] }], c: 1 };
    const older = { a: { x: 1 }, b: [{ id: 'l', p: [1, 2] }], c: 2 };
    const r = reshare(newer, older);
    expect(r).not.toBe(newer);
    expect(r.a).toBe(newer.a);
    expect(r.b).toBe(newer.b);
    expect(r.c).toBe(2);
    expect(reshare(newer, JSON.parse(JSON.stringify(newer)))).toBe(newer);
  });
  it('reshare with a memo gives the same result as without, and remembers equal subtrees', () => {
    const memo = new WeakMap<object, unknown>();
    const pts = [[1, 2], [3, NaN]];
    const newer = { a: { x: 1 }, b: [{ id: 'l', p: pts.map((x) => [...x]) }], c: 1, n: [1, 2, 3] };
    const older = { a: { x: 1 }, b: [{ id: 'l', p: pts }], c: 2, n: [1, 2, 4] };
    const plain = reshare(newer, older);
    const withMemo = reshare(newer, older, memo);
    expect(deepEqualJson(withMemo, plain)).toBe(true);
    expect(withMemo.a).toBe(newer.a);
    expect(withMemo.b).toBe(newer.b);
    expect(withMemo.n).toEqual([1, 2, 4]);
    expect(memo.get(pts)).toBe(newer.b[0].p);
    // a later, older snapshot carrying the same raw subtree gets the shared one without a walk
    const oldest = { a: { x: 2 }, b: [{ id: 'l', p: pts, q: 1 }], c: 3, n: [1, 2, 4] };
    const r2 = reshare(withMemo, oldest, memo);
    expect(r2.b[0].p).toBe(newer.b[0].p);
    expect(r2.n).toBe(withMemo.n);
    expect(deepEqualJson(r2, oldest)).toBe(true);
    // a memo entry for another position is never taken blindly
    const other = { a: pts };
    const elsewhere = { a: [[9, 9]] };
    const r3 = reshare(elsewhere, other, memo);
    expect(r3.a).not.toBe(newer.b[0].p);
    expect(r3.a).not.toBe(elsewhere.a);
    expect(deepEqualJson(r3, other)).toBe(true);
  });
  it('encodeHistorySides limits each side to maxUndo / maxRedo, nearest first', () => {
    const { current, past, future } = contractSequence(3);
    const e = encodeHistorySides(current, past, future, { maxUndo: 10, maxRedo: 2 });
    expect(e.undo.length).toBe(10);
    expect(e.redo.length).toBe(2);
    expect(e.undo[0].id).toBe(past[past.length - 1].id);
    expect(e.redo[0].id).toBe(future[0].id);
    expect(MAX_HISTORY).toBe(150);
  });
});
