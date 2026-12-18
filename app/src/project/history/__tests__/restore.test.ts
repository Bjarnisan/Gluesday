import { describe, expect, it } from 'vitest';
import { encodeHistorySides } from '../diff';
import { MAX_HISTORY, type RestoreDeps, type RestoredHistory } from '../format';
import { makeOpenRenameFixup, makePictureCheck, neededAssetIds, pinRawSnapshot, restoreHistory } from '../restore';
import { jsonClone, type AnyObj } from './helpers';

const KINDS: ReadonlySet<string> = new Set(['shape', 'text', 'glue', 'image', 'tape']);
type Card = { id: string; name: string; layers: AnyObj[]; assets: Record<string, AnyObj>; updatedAt: number; extra?: unknown };
const card = (layers: AnyObj[], assets: Record<string, AnyObj> = {}, extra: Partial<Card> = {}): Card => ({ id: 'p_1', name: 'Family', layers, assets, updatedAt: 1, ...extra });
const lay = (id: string, x = 1): AnyObj => ({ id, kind: 'shape', name: id, transform: { x, y: 2 } });
const refd = (s: Card): string[] => s.layers.filter((l) => l.kind === 'image').map((l) => l.sourceAssetId as string);
const needed = (s: Card): string[] => neededAssetIds(s, refd);
let nId = 0;
const depsFor = (extra: Partial<RestoreDeps<Card>> = {}): RestoreDeps<Card> => ({
  normalize: (raw) => jsonClone(raw) as Card,
  pin: (raw) => pinRawSnapshot(raw, 'p_1', KINDS),
  newStepId: () => `n_${nId++}`,
  now: () => 0,
  ...extra,
});

/** 5 moves of one piece; the card lists a_ok and a_lost (a_lost has no blob anywhere). */
function movesWithAssets() {
  const assets = { a_ok: { id: 'a_ok', mime: 'image/png', name: 'ok' }, a_lost: { id: 'a_lost', mime: 'image/png', name: 'lost' } };
  const states: Card[] = [card([lay('l_1')], assets)];
  for (let i = 0; i < 5; i++) states.push({ ...states[i], updatedAt: 10 + i, layers: [lay('l_1', i + 5)] });
  const current = states[5];
  const past = states.slice(0, 5).map((s, i) => ({ id: `h${i}`, label: `Move ${i}`, at: 100 + i, project: s }));
  return { current, past, enc: encodeHistorySides(current, past, []) };
}

describe('the picture check (contract F3)', () => {
  it('F3 a missing picture the card itself lacks does not cut the history', () => {
    const { current, enc } = movesWithAssets();
    const registered = new Set(['a_ok']);
    const brokenAtOpen = new Set(needed(current).filter((id) => !registered.has(id)));
    const raw = jsonClone(current);
    const r = restoreHistory(raw, raw, jsonClone(enc.undo) as unknown[], [], depsFor({ check: makePictureCheck(needed, (id) => registered.has(id), brokenAtOpen) }));
    expect(r.past.length).toBe(5);
    expect(r.problems).toEqual([]);
  });
  it('F3b … while a picture missing from the FILE still cuts it', () => {
    const { current, enc } = movesWithAssets();
    const registered = new Set(['a_ok']);
    const raw = jsonClone(current);
    const r = restoreHistory(raw, raw, jsonClone(enc.undo) as unknown[], [], depsFor({ check: makePictureCheck(needed, (id) => registered.has(id), new Set()) }));
    expect(r.past.length).toBe(0);
    expect(r.left).toEqual({ undo: 5, redo: 0, reason: 'missing-picture' });
  });
});

describe('restoreHistory never throws (contract F8)', () => {
  it('F8 a 20,000-deep unknown field overflows reshare: the side ends, nothing throws', () => {
    const chain = (): AnyObj => {
      let x: AnyObj = { v: 1 };
      for (let i = 0; i < 20_000; i++) x = { d: x };
      return x;
    };
    const l0 = { ...lay('l_1'), extra: chain() };
    const s0 = card([l0]);
    const s1 = { ...s0, layers: [{ ...l0, transform: { x: 9, y: 2 } }] };
    const enc = encodeHistorySides(s1, [{ id: 'h1', label: 'Move', at: 1, project: s0 }], []);
    const mainNorm = { ...s1, layers: [{ ...s1.layers[0], extra: chain() }] };
    let r: RestoredHistory<Card> | null = null;
    expect(() => {
      r = restoreHistory(s1, mainNorm, enc.undo, [], depsFor({ normalize: (raw) => ({ ...(raw as Card), layers: (raw as Card).layers.map((l) => ({ ...l, transform: { ...l.transform } })) }) }));
    }).not.toThrow();
    const res = r as unknown as RestoredHistory<Card>;
    expect(res.past.length).toBe(0);
    expect(res.left.reason).toBe('unreadable');
    expect(res.problems.length).toBe(1);
  });
  it('hooks that throw end the side; junk inputs give empty sides', () => {
    const { current, enc } = movesWithAssets();
    const raw = jsonClone(current);
    let n = 0;
    const r = restoreHistory(raw, raw, jsonClone(enc.undo) as unknown[], [], depsFor({ normalize: (x) => { if (++n === 3) throw new Error('boom'); return jsonClone(x) as Card; } }));
    expect(r.past.length).toBe(2);
    expect(r.left).toEqual({ undo: 3, redo: 0, reason: 'unreadable' });
    const junk = restoreHistory(raw, raw, 'junk' as unknown as unknown[], [1, null, 'x'], depsFor());
    expect(junk.past).toEqual([]);
    expect(junk.future).toEqual([]);
    expect(junk.left.redo).toBe(3);
    const bad = restoreHistory(raw, raw, [{ id: 'h', label: 'x', at: 1, d: { zz: 1 } }], [], depsFor());
    expect(bad.past).toEqual([]);
    expect(bad.problems[0]).toMatch(/undo step 1: a step has an unknown field/);
    const brokenNewId = restoreHistory(raw, raw, jsonClone(enc.undo) as unknown[], [], depsFor({ newStepId: () => { throw new Error('no ids'); }, }));
    expect(brokenNewId.past.length).toBe(5); // every step had a valid id: newStepId was never needed
  });
});

describe('caps', () => {
  it('F11 decoding stops at MAX_HISTORY per side', () => {
    const states: Card[] = [card([lay('l_1')])];
    for (let i = 0; i < 200; i++) states.push({ ...states[i], updatedAt: 10 + i });
    const current = states[200];
    const past = states.slice(0, 200).map((s, i) => ({ id: `h${i}`, label: 'Edit', at: 1 + i, project: s }));
    const enc = encodeHistorySides(current, past, []);
    const r = restoreHistory(current, current, enc.undo, [], depsFor());
    expect(r.past.length).toBe(MAX_HISTORY);
    expect(r.left).toEqual({ undo: 200 - MAX_HISTORY, redo: 0, reason: 'steps' });
    expect(r.problems).toEqual([]);
  });
  it('the time budget leaves older steps out (fake clock)', () => {
    const { current, enc } = movesWithAssets();
    let clock = 0;
    const raw = jsonClone(current);
    const r = restoreHistory(raw, raw, jsonClone(enc.undo) as unknown[], jsonClone(enc.undo).slice(0, 2) as unknown[], depsFor({ now: () => clock, budgetMs: 100, normalize: (x) => { clock += 40; return jsonClone(x) as Card; } }));
    // 0 -> 40 -> 80 -> 120: the 4th undo step finds the budget spent
    expect(r.past.length).toBe(3);
    expect(r.left.undo).toBe(2);
    expect(r.left.reason).toBe('time');
    expect(r.future.length).toBe(0);
    expect(r.left.redo).toBe(2);
    expect(r.problems[0]).toMatch(/took too long/);
  });
});

describe('pinRawSnapshot and the open rename', () => {
  it('pins a missing id by copy, refuses another card or unstable piece ids', () => {
    const raw = { name: 'x', layers: [{ id: 'l1', kind: 'shape' }, { kind: 'mystery' }] };
    const p = pinRawSnapshot(raw, 'p_1', KINDS);
    expect('raw' in p && p.raw.id).toBe('p_1');
    expect((raw as AnyObj).id).toBeUndefined();
    expect(pinRawSnapshot({ id: 'p_2' }, 'p_1', KINDS)).toEqual({ problem: 'a step belongs to another card' });
    expect(pinRawSnapshot({ id: 'p_1', layers: [{ id: 'a', kind: 'text' }, { id: 'a', kind: 'shape' }] }, 'p_1', KINDS)).toEqual({ problem: 'a step has pieces without stable ids' });
    expect(pinRawSnapshot({ id: 'p_1', layers: [{ kind: 'text' }] }, 'p_1', KINDS)).toEqual({ problem: 'a step has pieces without stable ids' });
    expect(pinRawSnapshot({ id: 'p_1', layers: {} }, 'p_1', KINDS)).toEqual({ problem: 'a step has no piece list' });
    expect(pinRawSnapshot([], 'p_1', KINDS)).toEqual({ problem: 'a step is not a card' });
    const same = { id: 'p_1', layers: [] };
    expect(pinRawSnapshot(same, 'p_1', KINDS)).toEqual({ raw: same });
  });
  it('F12 the open rename only touches snapshots with the main card raw default name', () => {
    const fx = makeOpenRenameFixup<Card>('My card');
    const main = card([], {}, { name: 'Family' });
    expect(fx).toBeDefined();
    expect(fx!(card([], {}, { name: 'My card' }), main).name).toBe('Family');
    expect(fx!(card([], {}, { name: 'Bob' }), main).name).toBe('Bob');
    expect(makeOpenRenameFixup<Card>(null)).toBeUndefined();
  });
});
