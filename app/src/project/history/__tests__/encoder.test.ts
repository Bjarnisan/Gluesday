import { describe, expect, it } from 'vitest';
import type { Project } from '../../../model/types';
import { encodeHistorySides } from '../diff';
import type { EncodedSides, HistoryEntryV2 } from '../format';
import { encodeFileHistory } from '../file';
import { encodeRecordHistory } from '../record';
import { smallCard, type AnyObj } from './helpers';

/** A card whose star piece carries an own "__proto__" key (normalizeProject's `...raw` keeps one from a crafted file). */
function protoSnapshots(): { s0: Project; s1: Project; s2: Project; past: HistoryEntryV2<Project>[] } {
  const base = smallCard();
  const star = base.layers.find((l) => l.id === 'l_star') as unknown as AnyObj;
  const evil = JSON.parse(JSON.stringify(star).replace(/^\{/, '{"__proto__":{"a":1},')) as AnyObj;
  expect(Object.prototype.hasOwnProperty.call(evil, '__proto__')).toBe(true);
  const s0 = { ...base, layers: base.layers.map((l) => (l.id === 'l_star' ? evil : l)) } as Project;
  const s1 = { ...s0, layers: s0.layers.map((l) => (l.id === 'l_star' ? { ...(l as unknown as AnyObj), transform: { ...l.transform, x: 5 } } : l)) } as Project;
  const s2 = { ...s1, name: 'Family 2' };
  const past = [
    { id: 'h1', label: 'Move', at: 1, project: s0 },
    { id: 'h2', label: 'Rename card', at: 2, project: s1 },
  ];
  return { s0, s1, s2, past };
}

/** Two snapshots whose star piece holds DIFFERENT 20,000-deep values (diffing them overflows the stack). */
function deepSnapshots(): { s1: Project; past: HistoryEntryV2<Project>[]; future: HistoryEntryV2<Project>[] } {
  const chain = (v: number): AnyObj => {
    let x: AnyObj = { v };
    for (let i = 0; i < 20_000; i++) x = { d: x };
    return x;
  };
  const base = smallCard();
  const withDeep = (v: number, x: number): Project => ({ ...base, layers: base.layers.map((l) => (l.id === 'l_star' ? ({ ...l, deep: chain(v), transform: { ...l.transform, x } } as never) : l)) });
  const s0 = withDeep(0, 1);
  const s1 = withDeep(1, 2);
  const s2 = withDeep(2, 3);
  const s3 = { ...s1, name: 'Renamed' };
  return {
    s1: s3,
    past: [
      { id: 'h0', label: 'Move', at: 1, project: s0 },
      { id: 'h1', label: 'Rename card', at: 2, project: s1 },
    ],
    future: [{ id: 'h2', label: 'Move', at: 3, project: s2 }],
  };
}

const fileOpts = (p: Project) => ({
  maxSteps: 50,
  keepRemovedPictures: false,
  packedAssetIds: new Set(Object.keys(p.assets)),
  missingAssetIds: new Set<string>(),
  assetSize: () => 64,
  assetMeta: () => null,
  now: 1,
});

describe('contract F7: the encoders never throw; a step they cannot store ends that side', () => {
  it('encodeHistorySides: a "__proto__" layer key', () => {
    const { s2, past } = protoSnapshots();
    let enc: EncodedSides | null = null;
    expect(() => (enc = encodeHistorySides(s2, past, []))).not.toThrow();
    const e = enc as unknown as EncodedSides;
    expect(e.undo.length).toBe(1);
    expect(e.stopped.undo).toMatch(/step 2/);
    expect(e.stopped.redo).toBeNull();
  });
  it('encodeFileHistory: a "__proto__" layer key keeps the nearer step and says why', () => {
    const { s2, past } = protoSnapshots();
    const r = encodeFileHistory(s2, past, [], fileOpts(s2));
    expect(r).not.toBeNull();
    expect(r!.kept).toEqual({ undo: 1, redo: 0 });
    expect(r!.left).toEqual({ undo: 1, redo: 0, reason: 'unreadable' });
  });
  it('encodeRecordHistory: a "__proto__" layer key keeps the nearer step', () => {
    const { s2, past } = protoSnapshots();
    const r = encodeRecordHistory(s2, past, [], { assetSize: () => 64 });
    expect(r.history?.undo.length).toBe(1);
    expect(r.history?.left).toEqual({ undo: 1, redo: 0, reason: 'unreadable' });
  });
  it('absurd nesting (a 20,000-deep field that changed) ends the side in all three encoders', () => {
    const { s1, past, future } = deepSnapshots();
    const e = encodeHistorySides(s1, past, future);
    expect(e.undo.length).toBe(1);
    expect(e.stopped.undo).toBeTruthy();
    expect(e.redo.length).toBe(0);
    expect(e.stopped.redo).toBeTruthy();
    const f = encodeFileHistory(s1, past, future, fileOpts(s1));
    expect(f!.kept).toEqual({ undo: 1, redo: 0 });
    expect(f!.left).toEqual({ undo: 1, redo: 1, reason: 'unreadable' });
    const r = encodeRecordHistory(s1, past, future, { assetSize: () => 64 });
    expect(r.history?.undo.length).toBe(1);
    expect(r.history?.redo.length).toBe(0);
    expect(r.history?.left?.reason).toBe('unreadable');
  });
  it('a snapshot the picture lookup cannot read ends the side instead of failing the save', () => {
    const p = smallCard();
    const broken = { ...p, layers: [...p.layers, { id: 'l_bad', kind: 'shape' } as never] }; // a shape without `fill`
    const past = [
      { id: 'h0', label: 'Add', at: 1, project: broken },
      { id: 'h1', label: 'Move', at: 2, project: { ...p, name: 'x' } },
    ];
    const f = encodeFileHistory(p, past, [], fileOpts(p));
    expect(f!.kept.undo).toBe(1);
    expect(f!.left.reason).toBe('unreadable');
    const r = encodeRecordHistory(p, past, [], { assetSize: () => 64 });
    expect(r.history?.undo.length).toBe(1);
  });
  it('unexpected failures give null / no history, never an exception', () => {
    const p = smallCard();
    const past = [{ id: 'h0', label: 'Move', at: 1, project: { ...p, name: 'x' } }];
    const throwing = { ...fileOpts(p), assetSize: (): number => { throw new Error('store gone'); } };
    // the card's own pictures are packed, so assetSize is only asked for history-only ones: force one
    const past2 = [{ id: 'h0', label: 'Move', at: 1, project: { ...p, assets: { ...p.assets, a_gone: { ...p.assets.a_src, id: 'a_gone' } } } }];
    expect(() => encodeFileHistory(p, past2, [], throwing)).not.toThrow();
    expect(encodeFileHistory(p, past2, [], throwing)).toBeNull();
    const rec = encodeRecordHistory(p, past, [], { assetSize: () => { throw new Error('store gone'); } });
    expect(rec.history).toBeUndefined();
    expect(rec.assetIds).toEqual([]);
  });
});
