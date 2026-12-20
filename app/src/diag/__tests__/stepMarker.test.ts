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

  it('a save only moves where the card lives', () => {
    const past = [a];
    const m = nextMarker(state(past, [], { savedName: null }), state(past, [], { savedName: 'Saved as' }), old, 800)!;
    expect(m.savedName).toBe('Saved as');
    expect(m.did).toEqual(old.did);
  });
});
