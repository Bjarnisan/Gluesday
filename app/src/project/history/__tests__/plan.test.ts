import { describe, expect, it } from 'vitest';
import type { CrashContext, MarkerStep, RecoverySummary, StepAction } from '../format';
import { armOpenGuard, armedOpenGuard, createOpenGuard, takeOpenGuard } from '../openGuard';
import { crashSubject, planCrashRestore } from '../plan';

const recSum = (extra: Partial<RecoverySummary> = {}): RecoverySummary => ({
  card: 'p',
  savedAt: 1000,
  undo: [
    { id: 'h5', label: 'Change paper', at: 500 },
    { id: 'h4', label: 'Move', at: 400 },
    { id: 'h3', label: 'Add Star', at: 300 },
  ],
  redo: [{ id: 'h6', label: 'Delete', at: 600 }],
  ...extra,
});
const mk = (head: string | null, action: StepAction, from: string | null | undefined, tt = 900, label: string | null = 'x', o: Partial<MarkerStep> = {}): MarkerStep => ({
  card: 'p',
  name: 'Family',
  savedName: 'Family',
  fileName: null,
  head: { id: head, label: head ? `L${head}` : null, at: tt, depth: 3, redo: 0 },
  did: from === undefined ? { action, label, t: tt } : { action, label, t: tt, from },
  load: null,
  ...o,
});
const cx = (stoppedAt: number, o: Partial<CrashContext> = {}): CrashContext => ({ loop: false, crashKind: 'process', stoppedAt, ...o });

describe('contract E: planCrashRestore against an autosave record', () => {
  it('E1 edit in the autosave: restore 0, without -1', () => {
    const plan = planCrashRestore(mk('h5', 'edit', 'h4'), recSum(), cx(950));
    expect(plan.restoreOffset).toBe(0);
    expect(plan.without).toEqual({ offset: -1, kind: 'last-change', label: 'Change paper', at: 500 });
    expect(plan.lastNotAutosaved).toBeNull();
    expect(plan.canChoose).toBe(true);
    expect(plan.recent).toBe(true);
    expect(plan.recommendWithout).toBe(false);
    expect(plan.markerMatched).toBe(true);
    expect(plan.last).toEqual({ action: 'edit', label: 'x', t: 900 });
  });
  it('E2 edit after the autosave: no without, says so', () => {
    const plan = planCrashRestore(mk('h9', 'edit', 'h5', 1200, 'Move'), recSum(), cx(1250));
    expect(plan.without).toBeNull();
    expect(plan.lastNotAutosaved).toEqual({ action: 'edit', label: 'Move', at: 1200 });
    expect(plan.restoreOffset).toBe(0);
    expect(plan.markerMatched).toBe(false);
  });
  it('E3 undo after the autosave: restore where the user was, without = before the undo', () => {
    const plan = planCrashRestore(mk('h4', 'undo', 'h5', 1200, 'Change paper'), recSum(), cx(1250));
    expect(plan.restoreOffset).toBe(-1);
    expect(plan.without).toEqual({ offset: 0, kind: 'before-undo', label: 'Change paper', at: 500 });
  });
  it('E4 redo after the autosave, loop: restore +1, without 0, recommended', () => {
    const plan = planCrashRestore(mk('h6', 'redo', 'h5', 1200), recSum(), cx(1250, { loop: true }));
    expect(plan.restoreOffset).toBe(1);
    expect(plan.without?.offset).toBe(0);
    expect(plan.without?.label).toBe('Delete');
    expect(plan.recommendWithout).toBe(true);
  });
  it('E5 jump back 2: without = where the user jumped from', () => {
    const plan = planCrashRestore(mk('h3', 'jump', 'h5', 1200), recSum(), cx(1250));
    expect(plan.restoreOffset).toBe(-2);
    expect(plan.without?.offset).toBe(0);
    expect(plan.without?.kind).toBe('before-jump');
  });
  it('E6 everything undone: without = redo the last undo', () => {
    const plan = planCrashRestore(mk(null, 'undo', 'h3', 1200, 'Add Star'), recSum(), cx(1250));
    expect(plan.restoreOffset).toBe(-3);
    expect(plan.without?.offset).toBe(-2);
    expect(plan.without?.label).toBe('Add Star');
  });
  it('E7 the origin of a TRIMMED record is not the user origin: no match, no false claim', () => {
    const plan = planCrashRestore(mk(null, 'jump', 'h5', 900), recSum({ left: { undo: 118, redo: 0, reason: 'steps' } }), cx(950));
    expect(plan.markerMatched).toBe(false);
    expect(plan.restoreOffset).toBe(0);
    expect(plan.lastNotAutosaved).toBeNull();
  });
  it('E8 … a jump after the autosave is named as a jump', () => {
    const plan = planCrashRestore(mk(null, 'jump', 'h5', 1200), recSum({ left: { undo: 118, redo: 0, reason: 'steps' } }), cx(1250));
    expect(plan.lastNotAutosaved?.action).toBe('jump');
    expect(plan.without).toBeNull();
  });
  it('E9 record without history: no false "not autosaved"', () => {
    const plan = planCrashRestore(mk('h5', 'edit', 'h4', 900), { card: 'p', savedAt: 1000, undo: [], redo: [] }, cx(950));
    expect(plan.lastNotAutosaved).toBeNull();
    expect(plan.without).toBeNull();
    expect(plan.canChoose).toBe(false);
  });
  it('E10 loop after "restore without": one more step back', () => {
    const plan = planCrashRestore(mk('h4', 'load', null, 1100, null, { load: { kind: 'restore', t: 1100, offset: -1, steps: 3 } }), recSum({ undo: recSum().undo.slice(1) }), cx(1150, { loop: true }));
    expect(plan.restoreOffset).toBe(0);
    expect(plan.without).toEqual({ offset: -1, kind: 'step-back', label: 'Move', at: 400 });
    expect(plan.recommendWithout).toBe(true);
    expect(plan.justLoaded).toBe(true);
  });
  it('E11 a render error right after a change: lead with "without"', () => {
    expect(planCrashRestore(mk('h5', 'edit', 'h4', 900), recSum(), cx(950, { crashKind: 'render' })).recommendWithout).toBe(true);
  });
  it('E12 last change 10 min before the crash: not recent, not recommended', () => {
    const plan = planCrashRestore(mk('h5', 'edit', 'h4', 900), recSum(), cx(900 + 10 * 60_000, { crashKind: 'render' }));
    expect(plan.recent).toBe(false);
    expect(plan.recommendWithout).toBe(false);
    expect(plan.without?.offset).toBe(-1);
  });
  it('E13 marker of another card', () => {
    const plan = planCrashRestore(mk('h5', 'edit', 'h4', 900, 'x', { card: 'other' }), recSum(), cx(950, { loop: true }));
    expect(plan.markerMatched).toBe(false);
    expect(plan.without).toBeNull();
    expect(plan.last).toBeNull();
    expect(plan.canChoose).toBe(true);
  });
  it('E14 no marker', () => {
    const plan = planCrashRestore(null, recSum(), cx(950));
    expect(plan.restoreOffset).toBe(0);
    expect(plan.without).toBeNull();
    expect(plan.canChoose).toBe(true);
    expect(plan.justLoaded).toBe(false);
  });
  it('E15 a marker without did.from: no without for an undo (never guess)', () => {
    const plan = planCrashRestore(mk('h4', 'undo', undefined, 1200), recSum(), cx(1250));
    expect(plan.restoreOffset).toBe(-1);
    expect(plan.without).toBeNull();
  });
  it('no summary at all: the marker still tells what the user did last', () => {
    const plan = planCrashRestore(mk('h5', 'edit', 'h4', 900), null, cx(950));
    expect(plan.last?.action).toBe('edit');
    expect(plan.canChoose).toBe(false);
    expect(plan.without).toBeNull();
  });
});

describe('contract E: planCrashRestore against a saved file', () => {
  const fileSum = recSum({ savedAt: 800, redo: [] });
  it('E16 crash 4 s after opening a saved card: open it without its newest step, recommended', () => {
    const plan = planCrashRestore(mk('h5', 'load', null, 900, null, { load: { kind: 'open', t: 900, offset: 0, steps: 3 } }), fileSum, cx(904));
    expect(plan.restoreOffset).toBe(0);
    expect(plan.without).toEqual({ offset: -1, kind: 'step-back', label: 'Change paper', at: 500 });
    expect(plan.justLoaded).toBe(true);
    expect(plan.recommendWithout).toBe(true);
  });
  it('E17 opened without it and crashed again: one more step back', () => {
    const plan = planCrashRestore(mk('h4', 'load', null, 900, null, { load: { kind: 'open', t: 900, offset: -1, steps: 3 } }), fileSum, cx(910));
    expect(plan.restoreOffset).toBe(-1);
    expect(plan.without?.offset).toBe(-2);
    expect(plan.without?.label).toBe('Move');
    expect(plan.recommendWithout).toBe(true);
  });
  it('E18 opened 5 minutes before the crash: offered, not recommended', () => {
    const plan = planCrashRestore(mk('h5', 'load', null, 900, null, { load: { kind: 'open', t: 900, offset: 0, steps: 3 } }), fileSum, cx(900 + 5 * 60_000));
    expect(plan.justLoaded).toBe(false);
    expect(plan.recommendWithout).toBe(false);
    expect(plan.without?.offset).toBe(-1);
  });
  it('E19 saved right after a change, then a render crash: open without it, recommended', () => {
    const plan = planCrashRestore(mk('h5', 'edit', 'h4', 700), fileSum, cx(760, { crashKind: 'render' }));
    expect(plan.restoreOffset).toBe(0);
    expect(plan.without?.offset).toBe(-1);
    expect(plan.recommendWithout).toBe(true);
  });
  it('E20 a change after the save is named as not saved', () => {
    const plan = planCrashRestore(mk('h9', 'edit', 'h5', 950, 'Move'), fileSum, cx(960));
    expect(plan.lastNotAutosaved?.label).toBe('Move');
    expect(plan.restoreOffset).toBe(0);
    expect(plan.without).toBeNull();
  });
  it('offsets are never -0', () => {
    const plan = planCrashRestore(mk('h5', 'edit', 'h4'), recSum(), cx(950));
    expect(Object.is(plan.restoreOffset, 0)).toBe(true);
    const e3 = planCrashRestore(mk('h4', 'undo', 'h5', 1200), recSum(), cx(1250));
    expect(Object.is(e3.without?.offset, 0)).toBe(true);
  });
});

describe('contract S: which card the crash note leads with', () => {
  const recA = { card: 'p', session: 's-1' };
  it('S1 marker and record of the same card, same session -> record', () => {
    expect(crashSubject(mk('h5', 'edit', 'h4'), recA, 's-1', null).kind).toBe('record');
  });
  it('S2 a stale recovery of the same card from an older session -> the saved card', () => {
    const s2 = crashSubject(mk('h5', 'edit', 'h4'), { card: 'p', session: 's-0' }, 's-1', null);
    expect(s2).toEqual({ kind: 'saved', card: 'p', savedName: 'Family', name: 'Family' });
  });
  it('S3 just opened another saved card (the autosave is still the previous card) -> saved', () => {
    const s3 = crashSubject(mk('h5', 'load', null, 900, null, { card: 'q', name: 'New one', savedName: 'New one' }), recA, 's-1', { name: 'Old', savedName: null, dirty: true });
    expect(s3).toEqual({ kind: 'saved', card: 'q', savedName: 'New one', name: 'New one' });
  });
  it('S4 a card opened from a disk file -> file', () => {
    const s4 = crashSubject(mk('h5', 'load', null, 900, null, { card: 'q', savedName: null, fileName: 'Family.gluesday', load: { kind: 'open', t: 900, offset: 0, steps: 4 } }), null, 's-1', null);
    expect(s4).toEqual({ kind: 'file', card: 'q', fileName: 'Family.gluesday', name: 'Family', steps: 4 });
  });
  it('S5 a new never-saved card, record of another -> record; without a record -> none', () => {
    expect(crashSubject(mk(null, 'load', null, 900, null, { card: 'q', savedName: null }), recA, 's-1', null).kind).toBe('record');
    expect(crashSubject(mk(null, 'load', null, 900, null, { card: 'q', savedName: null }), null, 's-1', null).kind).toBe('none');
  });
  it('S6 no marker (older build): record, else a clean saved card by name, else none', () => {
    expect(crashSubject(null, recA, 's-1', null).kind).toBe('record');
    expect(crashSubject(null, null, 's-1', { name: 'F', savedName: 'F', dirty: false })).toEqual({ kind: 'saved', card: null, savedName: 'F', name: 'F' });
    expect(crashSubject(null, null, 's-1', { name: 'F', savedName: 'F', dirty: true }).kind).toBe('none');
    expect(crashSubject(undefined, null, 's-1', undefined).kind).toBe('none');
  });
  it('S7 a record without a session id (older build) still matches', () => {
    expect(crashSubject(mk('h5', 'edit', 'h4'), { card: 'p' }, 's-1', null).kind).toBe('record');
  });
  it('S8 the open guard fires once, only for its card', () => {
    const guard = createOpenGuard();
    guard.arm({ card: 'p', marker: mk('h5', 'load', null), ctx: cx(905) });
    expect(guard.take('other')).toBeNull();
    expect(guard.armed()?.card).toBe('p');
    expect(guard.take('p')?.card).toBe('p');
    expect(guard.take('p')).toBeNull();
    expect(guard.armed()).toBeNull();
  });
  it('the app-wide guard: arm, take once, disarm', () => {
    armOpenGuard({ card: 'p', marker: mk('h5', 'load', null), ctx: cx(905) });
    expect(armedOpenGuard()?.card).toBe('p');
    expect(takeOpenGuard('q')).toBeNull();
    expect(takeOpenGuard('p')?.ctx.stoppedAt).toBe(905);
    expect(takeOpenGuard('p')).toBeNull();
    armOpenGuard({ card: 'p', marker: mk('h5', 'load', null), ctx: cx(905) });
    armOpenGuard(null);
    expect(armedOpenGuard()).toBeNull();
  });
});
