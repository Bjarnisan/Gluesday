import { describe, expect, it } from 'vitest';
import type { HistoryEntryV2, StepMeta } from '../format';
import { historyRows, isCleanState, offsetOf, originLabel, trimNotice, shiftHistory, shiftHistoryClamped } from '../nav';

type S = { n: number };
const states: S[] = Array.from({ length: 8 }, (_, n) => ({ n }));
/** States 0..7; the user is at state 5 with 2 redo steps (6, 7). */
function hist(): { past: HistoryEntryV2<S>[]; future: HistoryEntryV2<S>[]; project: S } {
  const past = states.slice(0, 5).map((s, i) => ({ id: `h${i}`, label: `Step ${i}`, at: 1000 + i, project: s }));
  const future = states.slice(6).map((s, j) => ({ id: `h${6 + j - 1}`, label: `Step ${5 + j}`, at: 2000 + j, project: s }));
  return { past, future, project: states[5] };
}

/** The store's undo()/redo(), one step at a time (reference for shiftHistory). */
function undoOnce<P>(h: { past: HistoryEntryV2<P>[]; future: HistoryEntryV2<P>[]; project: P }) {
  const e = h.past[h.past.length - 1];
  return { past: h.past.slice(0, -1), future: [{ ...e, project: h.project }, ...h.future], project: e.project };
}
function redoOnce<P>(h: { past: HistoryEntryV2<P>[]; future: HistoryEntryV2<P>[]; project: P }) {
  const e = h.future[0];
  return { past: [...h.past, { ...e, project: h.project }], future: h.future.slice(1), project: e.project };
}

describe('shiftHistory', () => {
  it('-n equals n single undos, +n equals n single redos', () => {
    const h = hist();
    let ref = h;
    for (let k = 1; k <= 5; k++) {
      ref = undoOnce(ref);
      const s = shiftHistory(h.past, h.future, h.project, -k);
      expect(s).not.toBeNull();
      expect(s!.project).toBe(ref.project);
      expect(s!.past.map((e) => [e.id, e.project])).toEqual(ref.past.map((e) => [e.id, e.project]));
      expect(s!.future.map((e) => [e.id, e.label, e.at, e.project])).toEqual(ref.future.map((e) => [e.id, e.label, e.at, e.project]));
    }
    ref = h;
    for (let k = 1; k <= 2; k++) {
      ref = redoOnce(ref);
      const s = shiftHistory(h.past, h.future, h.project, k)!;
      expect(s.project).toBe(ref.project);
      expect(s.past.map((e) => [e.id, e.project])).toEqual(ref.past.map((e) => [e.id, e.project]));
    }
  });
  it('0 is the same state; out of range or fractional is null; inputs are not mutated', () => {
    const h = hist();
    const s = shiftHistory(h.past, h.future, h.project, 0)!;
    expect(s.project).toBe(h.project);
    expect(s.past).not.toBe(h.past);
    expect(shiftHistory(h.past, h.future, h.project, -6)).toBeNull();
    expect(shiftHistory(h.past, h.future, h.project, 3)).toBeNull();
    expect(shiftHistory(h.past, h.future, h.project, 0.5)).toBeNull();
    shiftHistory(h.past, h.future, h.project, -3);
    expect(h.past.length).toBe(5);
    expect(h.future.length).toBe(2);
  });
  it('-3 then +3 is a round trip (contract A)', () => {
    const h = hist();
    const a = shiftHistory(h.past, h.future, h.project, -3)!;
    const b = shiftHistory(a.past, a.future, a.project, 3)!;
    expect(b.project).toBe(h.project);
    expect(b.past.every((e, i) => e.project === h.past[i].project && e.id === h.past[i].id)).toBe(true);
    expect(b.future.map((e) => e.id)).toEqual(h.future.map((e) => e.id));
  });
});

describe('shiftHistoryClamped', () => {
  it('clamps an out-of-range offset and reports it (contract A)', () => {
    const h = hist();
    const c = shiftHistoryClamped(h.past, h.future, h.project, -(h.past.length + 7));
    expect(c.clamped).toBe(true);
    expect(c.offset).toBe(-h.past.length);
    expect(c.past.length).toBe(0);
    expect(c.project).toBe(states[0]);
    const d = shiftHistoryClamped(h.past, h.future, h.project, 9);
    expect(d.clamped).toBe(true);
    expect(d.offset).toBe(2);
    expect(d.project).toBe(states[7]);
    const e = shiftHistoryClamped(h.past, h.future, h.project, -1);
    expect(e.clamped).toBe(false);
    expect(e.project).toBe(states[4]);
    const f = shiftHistoryClamped(h.past, h.future, h.project, Number.NaN);
    expect(f.offset).toBe(0);
    expect(f.clamped).toBe(true);
  });
});

describe('offsetOf and historyRows', () => {
  it('rows newest first: undone on top, then current, done, origin', () => {
    const h = hist();
    const rows = historyRows(h.past, h.future, { label: 'Start', at: null });
    expect(rows.map((r) => r.state)).toEqual(['undone', 'undone', 'current', 'done', 'done', 'done', 'done', 'origin']);
    expect(rows.map((r) => r.offset)).toEqual([2, 1, 0, -1, -2, -3, -4, -5]);
    expect(rows[0].key).toBe(`f:${h.future[1].id}`);
    expect(rows[2].key).toBe(`p:${h.past[4].id}`);
    expect(rows[7]).toEqual({ key: 'origin', offset: -5, label: 'Start', at: null, state: 'origin' });
  });
  it("a row's offset lands right after its step (contract A)", () => {
    const h = hist();
    for (const row of historyRows(h.past, h.future, { label: 'Start', at: null })) {
      const s = shiftHistory(h.past, h.future, h.project, row.offset)!;
      if (row.state === 'origin') expect(s.past.length).toBe(0);
      else expect(s.past[s.past.length - 1].label).toBe(row.label);
    }
  });
  it('an empty past makes the origin the current row; at 0 shows as null', () => {
    const rows = historyRows([], [{ id: 'f', label: 'Redo me', at: 0 }], { label: 'Start', at: 5 });
    expect(rows).toEqual([
      { key: 'f:f', offset: 1, label: 'Redo me', at: null, state: 'undone' },
      { key: 'origin', offset: 0, label: 'Start', at: 5, state: 'current' },
    ]);
  });
  it('offsetOf matches the rows', () => {
    const h = hist();
    const pastIds = h.past.map((e) => e.id);
    const futureIds = h.future.map((e) => e.id);
    expect(offsetOf(pastIds, futureIds, { kind: 'after', stepId: futureIds[1] })).toBe(2);
    expect(offsetOf(pastIds, futureIds, { kind: 'after', stepId: pastIds[4] })).toBe(0);
    expect(offsetOf(pastIds, futureIds, { kind: 'after', stepId: pastIds[0] })).toBe(-4);
    expect(offsetOf(pastIds, [], { kind: 'origin' })).toBe(-pastIds.length);
    expect(offsetOf(pastIds, futureIds, { kind: 'after', stepId: 'nope' })).toBeNull();
    for (const row of historyRows(h.past, h.future, { label: 'Start', at: null })) {
      if (row.state === 'origin') continue;
      const id = row.key.slice(2);
      expect(offsetOf(pastIds, futureIds, { kind: 'after', stepId: id })).toBe(row.offset);
    }
  });
});

describe('originLabel (contract D8)', () => {
  it('tells a trimmed history', () => {
    expect(originLabel(null)).toBe('Start of the undo history');
    expect(originLabel(undefined)).toBe('Start of the undo history');
    expect(originLabel({ undo: 0, redo: 4, reason: 'steps' })).toBe('Start of the undo history');
    expect(originLabel({ undo: 4, redo: 0, reason: 'steps' })).toBe('Older steps weren’t saved with the card');
    expect(originLabel({ undo: 1, redo: 0, reason: 'pictures' })).toBe('Older steps need a photo you removed, so they weren’t saved');
  });
});

describe('isCleanState (contract D9)', () => {
  it('the state AND the redo list as saved', () => {
    const sP = { n: 1 };
    const a = { id: 'f1', project: { n: 2 } };
    const b = { id: 'f2', project: { n: 3 } };
    const mark = { project: sP, redo: [a, b] };
    expect(isCleanState(sP, [{ ...a }, { ...b }], mark)).toBe(true); // the steps, not the entry objects
    expect(isCleanState(sP, [a], mark)).toBe(false);
    expect(isCleanState(sP, [a, { id: 'new', project: b.project }], mark)).toBe(false); // same head, another tail
    expect(isCleanState(sP, [{ id: 'f1', project: { n: 2 } }, b], mark)).toBe(false); // Redo would give another card
    expect(isCleanState(sP, [], { project: sP, redo: [] })).toBe(true);
    expect(isCleanState(sP, [a], { project: sP, redo: [] })).toBe(false);
    expect(isCleanState(sP, [a], { project: sP, redo: null })).toBe(true); // the file keeps no redo steps
    expect(isCleanState(sP, [], null)).toBe(false);
    expect(isCleanState({ n: 1 }, [], { project: sP, redo: null })).toBe(false);
  });
});

describe('trimNotice', () => {
  it('says nothing when nothing was left out', () => {
    expect(trimNotice(null, 150)).toBeNull();
    expect(trimNotice({ undo: 0, redo: 2, reason: 'bytes' }, 150)).toBeNull();
  });
  it('says plainly how many steps were saved and how many were too big', () => {
    expect(trimNotice({ undo: 74, redo: 0, reason: 'bytes' }, 76)).toBe('Saved the last 76 steps of undo. 74 steps before that were too big to keep. Undo in this window still has them all.');
    expect(trimNotice({ undo: 1, redo: 0, reason: 'bytes' }, 1)).toContain('Saved the last 1 step of undo. 1 step before');
    expect(trimNotice({ undo: 5, redo: 0, reason: 'pictures' }, 10)).toContain('need a photo you removed');
  });
});
