/**
 * Undo history of the store, with the real actions: the selection that goes with each step (Undo and Redo put it
 * back), "unsaved changes" measured against the saved card (not just "something happened"), and taking back a drag
 * (Escape) without leaving an undo step.
 */
import { describe, expect, it } from 'vitest';
import { continueLastStep, endCoalesce, markHistory, rewindTo, useStore } from '../store';
import { createProject, createShapeLayer } from '../../model/factory';
import { duplicateSelection, deleteSelection } from '../../ui/panels/layerOps';
import type { Layer, Project } from '../../model/types';

const st = () => useStore.getState();
const xOf = (id: string) => st().project.layers.find((l) => l.id === id)!.transform.x;

/** A fresh card with two pieces, "opened" (clean, nothing selected, no history). */
function openCard(): { star: Layer; heart: Layer; project: Project } {
  const p = createProject({ name: 'History card' });
  const star = createShapeLayer(p, 'star', '#b3202a');
  p.layers.push(star);
  const heart = createShapeLayer(p, 'heart', '#2a7d3b');
  p.layers.push(heart);
  st().setProject(p, { savedName: 'History card' });
  endCoalesce();
  return { star, heart, project: p };
}

/** What Viewport does for one drag of `ids`: take the mark, then edit with one coalesce key. */
function drag(ids: string[], dx: number, key = `move:${Math.random()}`): void {
  for (const step of [dx / 2, dx]) {
    st().updateProject(
      (d) => {
        for (const l of d.layers) if (ids.includes(l.id)) l.transform.x = step;
      },
      { label: 'Move', coalesce: key },
    );
  }
}

describe('the selection goes with the step', () => {
  it('Undo of a duplicate selects the original again, Redo selects the copy', () => {
    const { star } = openCard();
    st().select([star.id]);
    const [copy] = duplicateSelection();
    expect(st().selection).toEqual([copy]);

    st().undo();
    expect(st().project.layers.map((l) => l.id)).not.toContain(copy);
    expect(st().selection).toEqual([star.id]);

    st().redo();
    expect(st().project.layers.map((l) => l.id)).toContain(copy);
    expect(st().selection).toEqual([copy]);
  });

  it('Undo of a delete selects the piece that came back', () => {
    const { heart } = openCard();
    st().select([heart.id]);
    deleteSelection();
    expect(st().selection).toEqual([]);
    st().undo();
    expect(st().selection).toEqual([heart.id]);
    st().redo();
    expect(st().selection).toEqual([]);
  });

  it('Undo of an add drops the new piece from the selection and brings back the earlier one', () => {
    const { star, project } = openCard();
    st().select([star.id]);
    const added = createShapeLayer(project, 'circle', '#fff');
    st().addLayer(added);
    expect(st().selection).toEqual([added.id]);
    st().undo();
    expect(st().selection).toEqual([star.id]);
    st().redo();
    expect(st().selection).toEqual([added.id]);
  });

  it('every step keeps its own selection, through several undos and redos', () => {
    const { star, heart } = openCard();
    st().select([star.id]);
    st().updateLayer(star.id, (l) => void (l.transform.x = 11), { label: 'A' });
    st().select([heart.id]);
    st().updateLayer(heart.id, (l) => void (l.transform.x = 22), { label: 'B' });
    st().select([star.id, heart.id]);

    st().undo(); // B: before it the heart was picked
    expect(st().selection).toEqual([heart.id]);
    st().undo(); // A: before it the star was picked
    expect(st().selection).toEqual([star.id]);
    st().redo(); // A again: after it the heart was picked
    expect(st().selection).toEqual([heart.id]);
    st().redo(); // B again: after it both were picked
    expect(st().selection).toEqual([star.id, heart.id]);
  });

  it('leaves out pieces that no longer exist, and works for steps without a stored selection', () => {
    const { star, heart } = openCard();
    st().select([heart.id]);
    st().updateLayer(star.id, (l) => void (l.transform.x = 5), { label: 'Nudge' });
    st().removeLayers([heart.id]); // the heart is gone for good (this step is undone first, then the nudge)
    st().undo();
    st().undo();
    expect(st().selection).toEqual([heart.id]);
    st().redo();
    st().redo();
    // redoing the delete: the piece it removed is not selectable any more
    expect(st().selection.every((id) => st().project.layers.some((l) => l.id === id))).toBe(true);

    // a step pushed by other code as { project, label } still undoes (the selection just stays)
    const base = st().project;
    useStore.setState({ past: [{ project: base, label: 'Plain' }], future: [], selection: [star.id] });
    st().undo();
    expect(st().selection).toEqual([star.id]);
  });
});

describe('unsaved changes are measured against the saved card', () => {
  it('save, edit, undo: changed (a redo step the saved card lacks); saving again is clean', () => {
    const { star } = openCard();
    st().updateLayer(star.id, (l) => void (l.transform.x = 10), { label: 'Move' });
    expect(st().dirty).toBe(true);
    st().markSaved('History card');
    expect(st().dirty).toBe(false);

    st().updateLayer(star.id, (l) => void (l.transform.x = 20), { label: 'Move again' });
    expect(st().dirty).toBe(true);
    endCoalesce();
    st().undo();
    expect(xOf(star.id)).toBe(10);
    expect(st().dirty).toBe(true);
    st().markSaved('History card');
    expect(st().dirty).toBe(false);
    st().redo();
    expect(st().dirty).toBe(true);
    st().undo();
    expect(st().dirty).toBe(false);
  });

  it('undoing past the saved card is changed, redoing back to it is clean', () => {
    const { star } = openCard();
    st().updateLayer(star.id, (l) => void (l.transform.x = 10), { label: 'First' });
    st().markSaved('History card');
    st().undo(); // before the save point
    expect(st().dirty).toBe(true);
    st().redo();
    expect(st().dirty).toBe(false);
  });

  it('a save that only clears the flag (a downloaded file) counts as the saved card too', () => {
    const { star } = openCard();
    st().updateLayer(star.id, (l) => void (l.transform.x = 10), { label: 'Move' });
    endCoalesce();
    st().undo();
    useStore.setState({ dirty: false });
    st().redo();
    expect(st().dirty).toBe(true);
    st().undo();
    expect(st().dirty).toBe(false);
  });

  it('Save as takes the card as it is now as the new reference', () => {
    const { star } = openCard();
    st().updateLayer(star.id, (l) => void (l.transform.x = 10), { label: 'One' });
    st().markSaved('First name');
    st().updateLayer(star.id, (l) => void (l.transform.x = 20), { label: 'Two' });
    endCoalesce();
    st().markSaved('Second name');
    expect(st().dirty).toBe(false);
    st().undo(); // the card of "First name"
    expect(st().dirty).toBe(true);
    st().redo(); // back on "Second name"
    expect(st().dirty).toBe(false);
    st().updateLayer(star.id, (l) => void (l.transform.x = 30), { label: 'Three' });
    endCoalesce();
    st().undo(); // "Second name" again, but with a redo step that file lacks
    expect(st().dirty).toBe(true);
  });

  it('Open and New start from their own card, not the earlier one', () => {
    const { star } = openCard();
    st().updateLayer(star.id, (l) => void (l.transform.x = 10), { label: 'Move' });
    expect(st().dirty).toBe(true);

    const other = createProject({ name: 'Another card' });
    st().setProject(other, { savedName: 'Another card' });
    expect(st().dirty).toBe(false);
    const piece = createShapeLayer(other, 'star', '#000');
    st().addLayer(piece);
    expect(st().dirty).toBe(true);
    st().undo();
    expect(st().dirty).toBe(true); // the opened card, but its file has no redo step for the star
    st().redo();
    expect(st().dirty).toBe(true);

    const fresh = createProject({ name: 'New card' });
    st().setProject(fresh);
    st().updateProject((d) => void (d.name = 'Renamed'), { label: 'Rename' });
    expect(st().dirty).toBe(true);
    st().undo();
    expect(st().dirty).toBe(false);
  });

  it('a card marked changed without edits (restored from autosave) stays changed whatever Undo does', () => {
    const { star } = openCard();
    useStore.setState({ dirty: true });
    st().updateLayer(star.id, (l) => void (l.transform.x = 10), { label: 'Move' });
    st().undo();
    expect(st().dirty).toBe(true);
  });

  it('a card edited while it was being saved stays changed when the edit is undone', () => {
    const { star } = openCard();
    st().updateLayer(star.id, (l) => void (l.transform.x = 10), { label: 'Move' });
    endCoalesce();
    // saving flow: the card is edited while the file is written, the flag is cleared when the write is done, and set
    // again at once because the card is not the one that was written
    st().updateLayer(star.id, (l) => void (l.transform.x = 20), { label: 'During save' });
    st().markSaved('History card');
    useStore.setState({ dirty: true });
    endCoalesce();
    st().undo(); // the card that was written, but the store cannot tell: stays changed (never wrongly "saved")
    expect(st().dirty).toBe(true);
    st().redo();
    expect(st().dirty).toBe(true);
  });
});

describe('taking back a drag', () => {
  it('puts the piece back exactly and leaves no undo step and no redo step', () => {
    const { star } = openCard();
    st().updateLayer(star.id, (l) => void (l.transform.x = 3), { label: 'Earlier' });
    endCoalesce();
    st().undo(); // leaves one step to redo
    st().markSaved('History card');
    const before = st().project;
    const past = st().past;
    const future = st().future;
    st().select([star.id]);

    const mark = markHistory();
    drag([star.id], 80);
    expect(xOf(star.id)).toBe(80);
    expect(st().past).toHaveLength(past.length + 1);
    expect(st().future).toHaveLength(0);

    expect(rewindTo(mark)).toBe(true);
    expect(st().project).toBe(before);
    expect(st().past).toEqual(past);
    expect(st().future).toBe(future);
    expect(st().selection).toEqual([star.id]);
    expect(st().dirty).toBe(false);
  });

  it('a card that was changed before the drag stays changed', () => {
    const { star } = openCard();
    st().updateLayer(star.id, (l) => void (l.transform.x = 3), { label: 'Earlier' });
    endCoalesce();
    const mark = markHistory();
    drag([star.id], 50);
    expect(rewindTo(mark)).toBe(true);
    expect(xOf(star.id)).toBe(3);
    expect(st().dirty).toBe(true);
    expect(st().past.map((e) => e.label)).toEqual(['Earlier']);
  });

  it('does nothing when the drag made no edit, or when something else was edited meanwhile', () => {
    const { star, heart } = openCard();
    expect(rewindTo(markHistory())).toBe(false);

    const mark = markHistory();
    drag([star.id], 40);
    st().updateLayer(heart.id, (l) => void (l.transform.x = 9), { label: 'Other edit' });
    expect(rewindTo(mark)).toBe(false);
    expect(xOf(star.id)).toBe(40);
    expect(xOf(heart.id)).toBe(9);
  });

  it('works at the history limit, where the oldest step falls off the end', () => {
    const { star } = openCard();
    for (let i = 0; i < 160; i++) st().updateLayer(star.id, (l) => void (l.transform.x = i), { label: `Step ${i}` });
    endCoalesce();
    const lengthBefore = st().past.length;
    const before = st().project;
    const mark = markHistory();
    drag([star.id], 500);
    expect(rewindTo(mark)).toBe(true);
    expect(st().project).toBe(before);
    expect(st().past).toBe(mark.past);
    expect(st().past).toHaveLength(lengthBefore);
  });
});

describe('an Alt-drag copy is one undo step', () => {
  /** The store calls Viewport makes: copy, name the step, then the drag edits with the drag's key. */
  function altDrag(dx: number): string[] {
    const key = `move:${Math.random()}`;
    const copies = duplicateSelection(0);
    if (copies.length) continueLastStep('Copy by dragging', key);
    for (const step of [dx / 2, dx]) {
      st().updateProject(
        (d) => {
          for (const l of d.layers) if (copies.includes(l.id)) l.transform.x = step;
        },
        { label: 'Move', coalesce: key },
      );
    }
    return copies;
  }

  it('copy and move are one step named "Copy by dragging"; one Undo removes the copy and re-selects the original', () => {
    const { star } = openCard();
    st().select([star.id]);
    const stepsBefore = st().past.length;
    const [copy] = altDrag(60);
    expect(st().past).toHaveLength(stepsBefore + 1);
    expect(st().past[st().past.length - 1].label).toBe('Copy by dragging');
    expect(xOf(copy)).toBe(60);
    expect(xOf(star.id)).toBe(star.transform.x);

    st().undo();
    expect(st().project.layers).toHaveLength(2);
    expect(st().project.layers.map((l) => l.id)).not.toContain(copy);
    expect(st().selection).toEqual([star.id]);
    expect(st().ui.status).toBe('Undid: Copy by dragging');
    st().redo();
    expect(xOf(copy)).toBe(60);
    expect(st().selection).toEqual([copy]);
  });

  it('Escape takes back the copy together with the drag', () => {
    const { star } = openCard();
    st().select([star.id]);
    const before = st().project;
    const mark = markHistory();
    const key = 'move:cancel';
    duplicateSelection(0);
    continueLastStep('Copy by dragging', key);
    st().updateProject((d) => void (d.layers[d.layers.length - 1].transform.x = 99), { label: 'Move', coalesce: key });
    expect(st().project.layers).toHaveLength(3);

    expect(rewindTo(mark)).toBe(true);
    expect(st().project).toBe(before);
    expect(st().past).toHaveLength(0);
    expect(st().future).toHaveLength(0);
    expect(st().selection).toEqual([star.id]);
  });

  it('naming the step does nothing when there is no step', () => {
    st().setProject(createProject({ name: 'Empty' }));
    continueLastStep('Copy by dragging', 'move:none');
    expect(st().past).toHaveLength(0);
  });
});
