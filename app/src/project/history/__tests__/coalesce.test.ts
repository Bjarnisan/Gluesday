/**
 * The merge rule for undo steps (project/history/coalesce.ts), on its own: a held drag is one step however long it rests,
 * the 1.2 s clock only rules outside a drag, and a run belongs to the step it writes into.
 */
import { describe, expect, it } from 'vitest';
import { COALESCE_WINDOW_MS, EditRuns } from '../coalesce';

/** A history of step ids: an edit either joins the newest step or pushes a new one, as the store does. */
function history() {
  const runs = new EditRuns();
  const steps: string[] = [];
  let n = 0;
  const edit = (key: string | undefined, now: number): 'joined' | 'new' => {
    if (runs.joins(key, now, steps.at(-1))) {
      runs.wrote(key, now, steps.at(-1));
      return 'joined';
    }
    const id = `h${++n}`;
    steps.push(id);
    runs.wrote(key, now, id);
    return 'new';
  };
  return { runs, steps, edit };
}

describe('outside a drag: the 1.2 s clock', () => {
  it('edits with the same key closer than the window merge; a longer gap starts a new step', () => {
    const { steps, edit } = history();
    expect(edit('k', 0)).toBe('new');
    expect(edit('k', COALESCE_WINDOW_MS - 1)).toBe('joined');
    expect(edit('k', 2 * COALESCE_WINDOW_MS)).toBe('new');
    expect(steps).toHaveLength(2);
  });

  it('another key, or an edit without a key, ends the run', () => {
    const { steps, edit } = history();
    edit('a', 0);
    expect(edit('b', 10)).toBe('new');
    expect(edit('a', 20)).toBe('new');
    expect(edit(undefined, 30)).toBe('new');
    expect(edit('a', 40)).toBe('new');
    expect(steps).toHaveLength(5);
  });
});

describe('a held drag is one step, however long it rests', () => {
  it('rests of seconds between edits still join the drag\'s step', () => {
    const { runs, steps, edit } = history();
    const t = runs.beginDrag('move:1');
    expect(edit('move:1', 0)).toBe('new');
    expect(edit('move:1', 5_000)).toBe('joined');
    expect(edit('move:1', 60_000)).toBe('joined');
    runs.endDrag(t);
    expect(steps).toHaveLength(1);
  });

  it('this is what went wrong before: the same edits without the drag held make a second step', () => {
    const { steps, edit } = history();
    edit('move:1', 0);
    edit('move:1', 5_000);
    expect(steps).toHaveLength(2);
  });

  it('a drag without a key (a slider) takes the key of its first coalescing edit', () => {
    const { runs, steps, edit } = history();
    const t = runs.beginDrag();
    edit('scene:light:a:kelvin', 0);
    edit('scene:light:a:kelvin', 3_000);
    runs.endDrag(t);
    expect(steps).toHaveLength(1);
  });

  it('a new drag starts a new step, even right after the last one with the same key (UI-L5)', () => {
    const { runs, steps, edit } = history();
    const a = runs.beginDrag();
    edit('skill', 0);
    runs.endDrag(a);
    const b = runs.beginDrag();
    edit('skill', 50);
    runs.endDrag(b);
    expect(steps).toHaveLength(2);
  });

  it('after the drag, the clock rules again (and the run has ended)', () => {
    const { runs, steps, edit } = history();
    const t = runs.beginDrag('k');
    edit('k', 0);
    runs.endDrag(t);
    expect(edit('k', 10)).toBe('new');
    expect(steps).toHaveLength(2);
  });

  it('an edit of something else in the middle of the drag splits it (the drag does not reach over another step)', () => {
    const { runs, steps, edit } = history();
    const t = runs.beginDrag('k');
    edit('k', 0);
    edit(undefined, 10);
    expect(edit('k', 20)).toBe('new');
    runs.endDrag(t);
    expect(steps).toHaveLength(3);
  });

  it('a step that is no longer the newest is never joined (an undo in between)', () => {
    const { runs, steps, edit } = history();
    const t = runs.beginDrag('k');
    edit('k', 0);
    steps.pop(); // undone
    expect(edit('k', 10)).toBe('new');
    runs.endDrag(t);
  });

  it('ending a drag that was replaced does not end the new one; endRun keeps the drag open', () => {
    const runs = new EditRuns();
    const old = runs.beginDrag('a');
    const now = runs.beginDrag('b');
    runs.endDrag(old);
    expect(runs.dragging).toBe(true);
    runs.wrote('b', 0, 'h1');
    expect(runs.joins('b', 99_000, 'h1')).toBe(true);
    runs.endRun();
    expect(runs.dragging).toBe(true);
    expect(runs.joins('b', 1, 'h1')).toBe(false);
    runs.endDrag(now);
    expect(runs.dragging).toBe(false);
  });

  it('reset ends the run and the drag', () => {
    const runs = new EditRuns();
    runs.beginDrag('a');
    runs.wrote('a', 0, 'h1');
    runs.reset();
    expect(runs.dragging).toBe(false);
    expect(runs.joins('a', 1, 'h1')).toBe(false);
  });
});
