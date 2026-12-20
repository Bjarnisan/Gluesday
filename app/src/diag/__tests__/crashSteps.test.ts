import { describe, expect, it } from 'vitest';
import { buildCrashSteps, offsetFor, pickerRows } from '../crashSteps';
import type { CrashContext, CrashSubject, MarkerStep, RecoverySummary } from '../../project/history/format';

const sum = (): RecoverySummary => ({
  card: 'p',
  savedAt: 1000,
  undo: [
    { id: 'h5', label: 'Change paper', at: 500 },
    { id: 'h4', label: 'Move', at: 400 },
  ],
  redo: [],
});
const marker = (o: Partial<MarkerStep> = {}): MarkerStep => ({
  card: 'p',
  name: 'Family',
  savedName: null,
  fileName: null,
  head: { id: 'h5', label: 'Change paper', at: 500, depth: 2, redo: 0 },
  did: { action: 'edit', label: 'Change paper', t: 900, from: 'h4' },
  load: null,
  ...o,
});
const cx = (stoppedAt: number, o: Partial<CrashContext> = {}): CrashContext => ({ loop: false, crashKind: 'process', stoppedAt, ...o });
const rec: CrashSubject = { kind: 'record' };

describe('crash note steps (DOC-020 / 021 / 048)', () => {
  it('a record: "without the last change" is the state before the last action, and is secondary after a quiet minute', () => {
    const r = buildCrashSteps({ subject: rec, marker: marker(), summary: sum(), ctx: cx(900 + 120_000), cardName: 'Family' })!;
    expect(r.steps.subject).toBe('record');
    expect(r.steps.without).toMatchObject({ kind: 'last-change', label: 'Change paper' });
    expect(r.steps.recommendWithout).toBe(false);
    expect(r.steps.last).toMatchObject({ action: 'edit', label: 'Change paper' });
    expect(offsetFor('restore', r)).toBe(0);
    expect(offsetFor('restore-without-last', r)).toBe(-1);
  });

  it('leads with "without" after a crash loop, and after a render error right after a change', () => {
    expect(buildCrashSteps({ subject: rec, marker: marker(), summary: sum(), ctx: cx(950, { loop: true }), cardName: 'Family' })!.steps.recommendWithout).toBe(true);
    expect(buildCrashSteps({ subject: rec, marker: marker(), summary: sum(), ctx: cx(950, { crashKind: 'render' }), cardName: 'Family' })!.steps.recommendWithout).toBe(true);
    expect(buildCrashSteps({ subject: rec, marker: marker(), summary: sum(), ctx: cx(950), cardName: 'Family' })!.steps.recommendWithout).toBe(false);
  });

  it('right after opening a card: "without" leads and the load time is known', () => {
    const m = marker({ did: { action: 'load', label: null, t: 900 }, load: { kind: 'restore', t: 900, offset: 0, steps: 2 } });
    const r = buildCrashSteps({ subject: rec, marker: m, summary: sum(), ctx: cx(904), cardName: 'Family' })!;
    expect(r.steps.justLoaded).toBe(true);
    expect(r.steps.loadedAgoMs).toBe(4);
    expect(r.steps.without?.kind).toBe('step-back');
    expect(r.steps.recommendWithout).toBe(true);
  });

  it('a saved card with its steps peeked offers the same; without a summary (fetch timed out) it only opens as saved', () => {
    const saved: CrashSubject = { kind: 'saved', card: 'p', savedName: 'Family', name: 'Family' };
    const r = buildCrashSteps({ subject: saved, marker: marker({ savedName: 'Family' }), summary: sum(), ctx: cx(950, { loop: true }), cardName: 'Family' })!;
    expect(r.steps.subject).toBe('saved');
    expect(r.steps.hasSavedSteps).toBe(true);
    expect(offsetFor('open-without-last', r)).toBe(-1);
    const none = buildCrashSteps({ subject: saved, marker: marker({ savedName: 'Family' }), summary: null, ctx: cx(950), cardName: 'Family' })!;
    expect(none.steps.hasSavedSteps).toBe(false);
    expect(none.steps.without).toBeNull();
    expect(offsetFor('open-without-last', none)).toBeUndefined();
    expect(offsetFor('reopen-saved', none)).toBeUndefined();
  });

  it('a card opened from a file: the note says to choose the file; nothing is read', () => {
    const file: CrashSubject = { kind: 'file', card: 'p', fileName: 'Family.gluesday', name: 'Family', steps: 2 };
    const m = marker({ fileName: 'Family.gluesday', load: { kind: 'open', t: 800, offset: 0, steps: 2 } });
    const r = buildCrashSteps({ subject: file, marker: m, summary: sum(), ctx: cx(950), cardName: 'Family' })!;
    expect(r.steps).toMatchObject({ subject: 'file', fileName: 'Family.gluesday', hasSavedSteps: true, without: null });
  });

  it('Go back further lists only steps before the suspected crashing step (DOC-023)', () => {
    const r = buildCrashSteps({ subject: rec, marker: marker(), summary: sum(), ctx: cx(950), cardName: 'Family' })!;
    const rows = pickerRows(sum(), r.plan);
    expect(rows.map((x) => [x.offset, x.label])).toEqual([
      [-1, 'Move'],
      [-2, 'Start of the undo history'],
    ]);
    expect(rows.some((x) => x.label === 'Change paper')).toBe(false); // the crashing step has no row
    // a redo step (after the crashing one) has none either
    const withRedo: RecoverySummary = { ...sum(), redo: [{ id: 'h6', label: 'Later', at: 600 }] };
    const r2 = buildCrashSteps({ subject: rec, marker: marker(), summary: withRedo, ctx: cx(950), cardName: 'Family' })!;
    expect(pickerRows(withRedo, r2.plan).some((x) => x.offset >= 0)).toBe(false);
    // after an undo the crashing state is where the undo went: only steps before that
    const undone = marker({ head: { id: 'h4', label: 'Move', at: 400, depth: 1, redo: 1 }, did: { action: 'undo', label: 'Change paper', t: 900, from: 'h5' } });
    const r3 = buildCrashSteps({ subject: rec, marker: undone, summary: sum(), ctx: cx(950), cardName: 'Family' })!;
    expect(pickerRows(sum(), r3.plan).map((x) => x.offset)).toEqual([-2]);
    expect(pickerRows(null, r.plan)).toEqual([]);
  });

  it('alsoRecord is filled next to a saved card or file, never for an autosave-led note', () => {
    const also = { name: 'Unsaved sketch', savedAt: 777 };
    const saved: CrashSubject = { kind: 'saved', card: 'p', savedName: 'Family', name: 'Family' };
    expect(buildCrashSteps({ subject: saved, marker: marker({ savedName: 'Family' }), summary: sum(), ctx: cx(950), cardName: 'Family', alsoRecord: also })!.steps.alsoRecord).toEqual(also);
    const file: CrashSubject = { kind: 'file', card: 'p', fileName: 'F.gluesday', name: 'Family', steps: 0 };
    expect(buildCrashSteps({ subject: file, marker: marker(), summary: null, ctx: cx(950), cardName: 'Family', alsoRecord: also })!.steps.alsoRecord).toEqual(also);
    expect(buildCrashSteps({ subject: rec, marker: marker(), summary: sum(), ctx: cx(950), cardName: 'Family', alsoRecord: also })!.steps.alsoRecord).toBeNull();
    expect(buildCrashSteps({ subject: saved, marker: marker({ savedName: 'Family' }), summary: sum(), ctx: cx(950), cardName: 'Family' })!.steps.alsoRecord).toBeNull();
  });

  it('no card to lead with: no steps', () => {
    expect(buildCrashSteps({ subject: { kind: 'none' }, marker: null, summary: null, ctx: cx(950), cardName: '' })).toBeNull();
    expect(offsetFor('restore', null)).toBeUndefined();
  });
});
