import { describe, expect, it, vi } from 'vitest';

// node 26 has no usable localStorage
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });

import { nextMarker } from '../stepMarker';
import { createProject, startLoose } from '../../model/factory';
import type { MarkerStep } from '../../project/history/format';

type S = Parameters<typeof nextMarker>[1];
const project = startLoose(createProject());
const e = (id: string, label: string) => ({ id, label, at: 1, project });
const state = (past: ReturnType<typeof e>[], future: ReturnType<typeof e>[], o: Partial<S> = {}): S => ({
  project,
  past,
  future,
  savedName: 'Family',
  dirty: false,
  loaded: { seq: 1, at: 100, kind: 'open', fileName: null, offset: 0, steps: 0 },
  ...o,
});

describe('the crash step marker (what the crash note plans from)', () => {
  const a = e('h1', 'A');
  const b = e('h2', 'B');
  const base = state([a], []);
  const old = nextMarker(null, base, null, 200) as MarkerStep;

  it('a load: the card, its file and how it came in', () => {
    const m = nextMarker(state([], [], { loaded: { seq: 0, at: 0, kind: 'new', fileName: null, offset: 0, steps: 0 } }), state([a, b], [], { loaded: { seq: 1, at: 150, kind: 'open', fileName: null, offset: -1, steps: 2 } }), null, 160)!;
    expect(m.did).toMatchObject({ action: 'load', t: 150 });
    expect(m.load).toEqual({ kind: 'open', t: 150, offset: -1, steps: 2 });
    expect(m.card).toBe(project.id);
    expect(m.savedName).toBe('Family');
    expect(m.fileName).toBeNull();
    expect(nextMarker(null, state([], [], { savedName: null, loaded: { seq: 1, at: 1, kind: 'open', fileName: 'x.gluesday', offset: 0, steps: 0 } }), null, 5)!.fileName).toBe('x.gluesday');
  });

  it('a load with steps comes in two store updates (installHistory): both are the load, never a jump', () => {
    // crash walk-through 23 Dec: after a restore, the loop note said "The last thing you did was go to …", and its
    // "Restore without the last change" restored the empty card (every step in Redo)
    const before = state([a], [], { loaded: { seq: 4, at: 50, kind: 'new', fileName: null, offset: 0, steps: 0 } });
    const set1 = state([], [], { loaded: { seq: 5, at: 150, kind: 'restore', fileName: null, offset: 0, steps: 0 } });
    const set2 = state([a, b], [], { loaded: { ...set1.loaded, offset: 0, steps: 2 } });
    const m1 = nextMarker(before, set1, old, 150)!;
    const m2 = nextMarker(set1, set2, m1, 151)!;
    expect(m2.did).toMatchObject({ action: 'load', t: 150 });
    expect(m2.head).toMatchObject({ id: 'h2', depth: 2, redo: 0 });
    expect(m2.load).toEqual({ kind: 'restore', t: 150, offset: 0, steps: 2 });
    // restored one step back: the load's offset and the redo list are the marker's
    const back = state([a], [b], { loaded: { ...set1.loaded, offset: -1, steps: 2 } });
    const m3 = nextMarker(set1, back, m1, 151)!;
    expect(m3.did.action).toBe('load');
    expect(m3.load).toMatchObject({ offset: -1, steps: 2 });
    expect(m3.head).toMatchObject({ id: 'h1', redo: 1 });
    // an edit after the load is an edit again
    expect(nextMarker(set2, state([a, b, e('h3', 'C')], [], { loaded: set2.loaded }), m2, 300)!.did).toMatchObject({ action: 'edit', label: 'C', from: 'h2' });
  });

  it('an edit: the new step, from the head before', () => {
    const m = nextMarker(base, state([a, b], []), old, 300)!;
    expect(m.did).toEqual({ action: 'edit', label: 'B', t: 300, from: 'h1' });
    expect(m.head).toMatchObject({ id: 'h2', depth: 2, redo: 0 });
    expect(m.load).toEqual(old.load);
  });

  it('undo, redo and jump', () => {
    const two = state([a, b], []);
    const undone = nextMarker(two, state([a], [b]), old, 400)!;
    expect(undone.did).toEqual({ action: 'undo', label: 'B', t: 400, from: 'h2' });
    expect(undone.head.redo).toBe(1);
    const redone = nextMarker(state([a], [b]), two, old, 500)!;
    expect(redone.did).toMatchObject({ action: 'redo', label: 'B', from: 'h1' });
    const jumped = nextMarker(state([a, b], []), state([], [a, b]), old, 600)!;
    expect(jumped.did).toMatchObject({ action: 'jump', from: 'h2', label: null });
  });

  it('a coalesced edit (same steps, nothing to redo) writes nothing', () => {
    const past = [a];
    expect(nextMarker(state(past, []), state(past, []), old, 700)).toBeNull();
  });

  it('nothing done to the steps while Redo holds some (a selection, the view) writes nothing', () => {
    // crash walk-through 23 Dec: after an undo (or opening without the last change) every later store update was
    // written as an edit "now", so the crash note said the undone change was the last thing done
    const past = [a];
    const future = [b];
    expect(nextMarker(state(past, future), state(past, future), old, 700)).toBeNull();
    // a coalesced edit that clears the redo list is an edit
    expect(nextMarker(state(past, future), state(past, []), old, 710)!.did).toMatchObject({ action: 'edit', label: 'A' });
  });

  it('a save only moves where the card lives', () => {
    const past = [a];
    const m = nextMarker(state(past, [], { savedName: null }), state(past, [], { savedName: 'Saved as' }), old, 800)!;
    expect(m.savedName).toBe('Saved as');
    expect(m.did).toEqual(old.did);
  });

  it('an edit that only grows the last step after a save still marks the card as changed', () => {
    const past = [a];
    const clean = state(past, [], { dirty: false });
    const written = nextMarker(null, clean, null, 100)!;
    expect(written.unsaved).toBe(false);
    const m = nextMarker(clean, state(past, [], { dirty: true }), written, 900)!;
    expect(m.unsaved).toBe(true);
    expect(nextMarker(state(past, [], { dirty: true }), state(past, [], { dirty: true }), m, 950)).toBeNull();
  });
});
