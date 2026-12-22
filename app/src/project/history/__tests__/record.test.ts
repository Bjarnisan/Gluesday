import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createImageLayer } from '../../../model/factory';
import type { Project } from '../../../model/types';
import { normalizeProject } from '../../zip';
import { deepEqualJson } from '../diff';
import { RESTORE_TIME_BUDGET_MS, type AutosaveHistoryV1, type HistoryEntryV2 } from '../format';
import { encodeRecordHistory, recordHistoryCacheStats, restoreRecordHistory, summarizeRecordHistory } from '../record';
import { meta, ordinaryEdits, Sim, smallCard, type AnyObj } from './helpers';

const size = () => 1000;
const all = () => true;

function edited(n = 25, undos = 3, seed = 7): Sim {
  const sim = new Sim(smallCard());
  ordinaryEdits(sim, n, seed);
  for (let i = 0; i < undos; i++) sim.undo();
  return sim;
}

const sameEntries = (got: HistoryEntryV2<Project>[], want: HistoryEntryV2<Project>[]): void => {
  expect(got.length).toBe(want.length);
  for (let i = 0; i < want.length; i++) {
    expect([got[i].id, got[i].label, got[i].at]).toEqual([want[i].id, want[i].label, want[i].at]);
    expect(deepEqualJson(got[i].project, normalizeProject(structuredClone(want[i].project)))).toBe(true);
  }
};

// restoring gives up after RESTORE_TIME_BUDGET_MS of real time: on a busy computer one pause was enough to fail these tests
let clock = 0;
beforeEach(() => {
  clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => void vi.restoreAllMocks());

describe('record codec: a computer that stands still for a moment', () => {
  it('gives the card itself, without the steps, and says so', () => {
    const sim = edited();
    const enc = encodeRecordHistory(sim.project, sim.past, sim.future, { assetSize: size });
    const rec = structuredClone({ project: sim.project, history: enc.history });
    let reads = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (reads++ ? RESTORE_TIME_BUDGET_MS + 1 : 0));
    const r = restoreRecordHistory(rec, 0, { isRegistered: all });
    expect(r.problems).toEqual(['undo step 1: restoring took too long, older steps left out', 'redo step 1: restoring took too long, older steps left out']);
    expect(deepEqualJson(r.project, normalizeProject(structuredClone(sim.project)))).toBe(true);
  });
});

describe('record codec: autosave -> IndexedDB (structured clone) -> restore', () => {
  it('round trip at offset 0', () => {
    const sim = edited();
    const enc = encodeRecordHistory(sim.project, sim.past, sim.future, { assetSize: size });
    expect(enc.history?.v).toBe(1);
    expect(enc.history?.undo.length).toBe(sim.past.length);
    expect(enc.history?.redo.length).toBe(3);
    expect(enc.history?.left).toBeUndefined();
    expect(enc.assetIds.sort()).toEqual(['a_mask', 'a_src']);
    const rec = structuredClone({ project: sim.project, history: enc.history });
    const r = restoreRecordHistory(rec, 0, { isRegistered: all });
    expect(r.problems).toEqual([]);
    expect(r.offset).toBe(0);
    expect(r.clamped).toBe(false);
    expect(deepEqualJson(r.project, normalizeProject(structuredClone(sim.project)))).toBe(true);
    sameEntries(r.past, sim.past);
    sameEntries(r.future, sim.future);
  });

  it('restores at an offset (before anything renders) and clamps an offset out of range', () => {
    const sim = edited();
    const enc = encodeRecordHistory(sim.project, sim.past, sim.future, { assetSize: size });
    const rec = structuredClone({ project: sim.project, history: enc.history });
    const back1 = restoreRecordHistory(rec, -1, { isRegistered: all });
    expect(back1.offset).toBe(-1);
    expect(deepEqualJson(back1.project, normalizeProject(structuredClone(sim.past[sim.past.length - 1].project)))).toBe(true);
    expect(back1.future.length).toBe(4);
    expect(back1.future[0].id).toBe(sim.past[sim.past.length - 1].id);
    const fwd = restoreRecordHistory(rec, 2, { isRegistered: all });
    expect(deepEqualJson(fwd.project, normalizeProject(structuredClone(sim.future[1].project)))).toBe(true);
    const far = restoreRecordHistory(rec, -999, { isRegistered: all });
    expect(far.clamped).toBe(true);
    expect(far.offset).toBe(-sim.past.length);
    expect(far.past).toEqual([]);
  });

  it('the DiffCache: a second encode after one push diffs exactly 1 pair, and stringifies 1 diff', () => {
    const sim = edited(20, 0, 3);
    encodeRecordHistory(sim.project, sim.past, sim.future, { assetSize: size });
    const s0 = recordHistoryCacheStats();
    encodeRecordHistory(sim.project, sim.past, sim.future, { assetSize: size });
    expect(recordHistoryCacheStats()).toEqual(s0); // nothing changed: all hits
    sim.edit('Card colour', (d) => void (d.background.color = '#123456'));
    const r = encodeRecordHistory(sim.project, sim.past, sim.future, { assetSize: size });
    const s1 = recordHistoryCacheStats();
    expect(s1.diffs - s0.diffs).toBe(1);
    expect(s1.sizes - s0.sizes).toBe(1);
    expect(r.history?.undo.length).toBe(sim.past.length);
    // an undo: at most two neighbours are new
    sim.undo();
    encodeRecordHistory(sim.project, sim.past, sim.future, { assetSize: size });
    const s2 = recordHistoryCacheStats();
    expect(s2.diffs - s1.diffs).toBeLessThanOrEqual(2);
    expect(s2.sizes - s1.sizes).toBeLessThanOrEqual(2);
  });

  it('a clean history (no steps) gives no history but still the card ids with blobs', () => {
    const p = new Sim(smallCard()).project;
    const r = encodeRecordHistory(p, [], [], { assetSize: (id) => (id === 'a_mask' ? null : 10) });
    expect(r.history).toBeUndefined();
    expect(r.assetIds).toEqual(['a_src']);
  });
});

describe('record codec: pictures only the history needs', () => {
  function removedPhoto(): Sim {
    const p = smallCard();
    p.assets.a_photo = meta('a_photo', 'source', 'image/jpeg');
    const l = createImageLayer(p, { sourceAssetId: 'a_photo', maskAssetId: null, crop: { x: 0, y: 0, w: 100, h: 80 } });
    l.id = 'l_photo';
    p.layers.push(l);
    const sim = new Sim(p);
    ordinaryEdits(sim, 4, 3);
    sim.edit('Remove picture', (d) => {
      d.layers = d.layers.filter((x) => x.id !== 'l_photo');
      delete d.assets.a_photo;
    });
    ordinaryEdits(sim, 4, 4);
    return sim;
  }

  it('the record keeps removed photos (local), and lists them in assetIds for blob GC', () => {
    const sim = removedPhoto();
    const r = encodeRecordHistory(sim.project, sim.past, sim.future, { assetSize: size });
    expect(r.history?.undo.length).toBe(sim.past.length);
    expect(r.assetIds.sort()).toEqual(['a_mask', 'a_photo', 'a_src']);
    // restoring: the photo blob is registered from the record's assetIds
    const back = restoreRecordHistory(structuredClone({ project: sim.project, history: r.history }), 0, { isRegistered: all });
    expect(back.past.length).toBe(sim.past.length);
    // ... and without that blob the side ends at the removal
    const noPhoto = restoreRecordHistory(structuredClone({ project: sim.project, history: r.history }), 0, { isRegistered: (id) => id !== 'a_photo' });
    expect(noPhoto.left.reason).toBe('missing-picture');
    expect(noPhoto.past.length).toBeLessThan(sim.past.length);
  });

  it('a history-only picture without a blob ends the side; one over 64 MiB too', () => {
    const sim = removedPhoto();
    const gone = encodeRecordHistory(sim.project, sim.past, sim.future, { assetSize: (id) => (id === 'a_photo' ? null : 10) });
    expect(gone.history?.left?.reason).toBe('missing-picture');
    expect(gone.assetIds).not.toContain('a_photo');
    const huge = encodeRecordHistory(sim.project, sim.past, sim.future, { assetSize: (id) => (id === 'a_photo' ? 65 * 1024 * 1024 : 10) });
    expect(huge.history?.left?.reason).toBe('pictures');
    expect(huge.history?.undo.length).toBe(gone.history?.undo.length);
  });
});

describe('record codec: summaries', () => {
  it('summarizeRecordHistory: the same ids as the restore, plus card, savedAt and session', () => {
    const sim = edited(12, 2);
    const enc = encodeRecordHistory(sim.project, sim.past, sim.future, { assetSize: size });
    const rec = structuredClone({ v: 1, project: sim.project, history: enc.history, savedAt: 1234, session: 's-9', savedName: null, clean: false, assetIds: enc.assetIds });
    const s = summarizeRecordHistory(rec)!;
    expect(s.card).toBe(sim.project.id);
    expect(s.savedAt).toBe(1234);
    expect(s.session).toBe('s-9');
    const r = restoreRecordHistory(rec, 0, { isRegistered: all });
    expect(s.undo.map((m) => m.id)).toEqual(r.past.map((e) => e.id).reverse());
    expect(s.redo.map((m) => m.id)).toEqual(r.future.map((e) => e.id));
  });
  it('a record without history has empty sides; a record that is not a card gives null', () => {
    const p = smallCard();
    expect(summarizeRecordHistory({ project: p, savedAt: 5 })).toEqual({ card: p.id, savedAt: 5, undo: [], redo: [] });
    expect(summarizeRecordHistory({ project: p, savedAt: 5, history: { v: 2, undo: [], redo: [] } })?.undo).toEqual([]);
    expect(summarizeRecordHistory({ project: null as unknown as Project, savedAt: 5 })).toBeNull();
    expect(summarizeRecordHistory(null as unknown as { project: Project; savedAt: number })).toBeNull();
  });
  it('a trimmed record says so in its summary', () => {
    const sim = edited(10, 0);
    const enc = encodeRecordHistory(sim.project, sim.past, sim.future, { assetSize: size });
    const h = { ...enc.history!, left: { undo: 40, redo: 0, reason: 'bytes' } } as AutosaveHistoryV1;
    expect(summarizeRecordHistory({ project: sim.project, history: h, savedAt: 1 })?.left).toEqual({ undo: 40, redo: 0, reason: 'bytes' });
    const r = restoreRecordHistory({ project: sim.project, history: h }, 0, { isRegistered: all });
    expect(r.left).toEqual({ undo: 40, redo: 0, reason: 'bytes' });
  });
});

describe('record codec: old, damaged and hostile records never throw', () => {
  it('an old record (no history, older format) is normalized; an offset is clamped', () => {
    const old = structuredClone(smallCard()) as unknown as AnyObj;
    old.format = 'xmascard';
    delete old.lighting.rig;
    delete old.finish.capture;
    const r = restoreRecordHistory({ project: old as unknown as Project }, -1, { isRegistered: all });
    expect(r.project.format).toBe('gluesday');
    expect(r.past).toEqual([]);
    expect(r.offset).toBe(0);
    expect(r.clamped).toBe(true);
    expect(r.problems).toEqual([]);
  });
  it('a project normalizeProject refuses: the raw project, no history', () => {
    const raw = { format: 'something-else', layers: [] } as unknown as Project;
    const r = restoreRecordHistory({ project: raw, history: { v: 1, undo: [], redo: [] } }, 0, { isRegistered: all });
    expect(r.project).toBe(raw);
    expect(r.past).toEqual([]);
    expect(r.problems.length).toBe(1);
  });
  it('junk or newer histories restore the card without history', () => {
    const p = smallCard();
    for (const h of ['x', { v: 2, undo: [], redo: [] }, { v: 1, undo: 'x', redo: [] }, 5]) {
      const r = restoreRecordHistory({ project: p, history: h }, 0, { isRegistered: all });
      expect(r.past).toEqual([]);
      expect(r.problems.length).toBe(1);
      expect(r.project.id).toBe(p.id);
    }
    const bad = restoreRecordHistory({ project: p, history: { v: 1, undo: [null, { d: { zz: 1 } }], redo: [{ id: 'x', d: 7 }] } }, 0, { isRegistered: all });
    expect(bad.past).toEqual([]);
    expect(bad.future).toEqual([]);
    expect(bad.left).toEqual({ undo: 2, redo: 1, reason: 'unreadable' });
  });
  it('a 20,000-deep field: restoreRecordHistory returns without throwing (in the card, and inside a step)', () => {
    let deep: AnyObj = { v: 1 };
    for (let i = 0; i < 20_000; i++) deep = { d: deep };
    const p0 = smallCard();
    (p0.layers[2] as unknown as AnyObj).deep = deep;
    const states: Project[] = [p0];
    for (let i = 0; i < 4; i++) states.push({ ...states[i], updatedAt: 10 + i, layers: states[i].layers.map((l, k) => (k === 1 ? { ...l, transform: { ...l.transform, x: i } } : l)) });
    const past = states.slice(0, 4).map((s, i) => ({ id: `h_${i}`, label: 'Move', at: 1 + i, project: s }));
    const enc = encodeRecordHistory(states[4], past, [], { assetSize: size });
    expect(enc.history?.undo.length).toBe(4);
    expect(() => restoreRecordHistory({ project: states[4], history: enc.history }, -2, { isRegistered: all })).not.toThrow();
    // a step that SETS a deep value is refused by validation (depth > 64), the side ends there
    const step = { id: 'h_x', label: 'Edit', at: 1, d: { c: { layers: { t: 'k', c: { l_star: { s: { deep } } } } } } };
    let r: ReturnType<typeof restoreRecordHistory> | null = null;
    expect(() => (r = restoreRecordHistory({ project: smallCard(), history: { v: 1, undo: [step], redo: [] } }, -1, { isRegistered: all }))).not.toThrow();
    const res = r as unknown as ReturnType<typeof restoreRecordHistory>;
    expect(res.past).toEqual([]);
    expect(res.left.reason).toBe('unreadable');
    expect(res.clamped).toBe(true);
  });
});
