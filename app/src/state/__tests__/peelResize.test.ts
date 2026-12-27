import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer, startLoose } from '../../model/factory';
import type { ID, Layer, Project } from '../../model/types';
import { useStore } from '../store';
import { fixInPlace } from '../pieceDefaults';
import { setScaleEdit } from '../recutRules';

const st = () => useStore.getState();
const piece = (id: ID) => st().project.layers.find((l) => l.id === id)!;
const marks = () => st().project.peels ?? [];

function card(edit: Project['editMode'] = 'stuck'): ID {
  const p = startLoose(createProject({ styleId: 'cutglue' }));
  const a = createShapeLayer(p, 'star', '#e8b23a');
  p.layers.push(a);
  p.editMode = edit;
  st().setProject(p);
  fixInPlace([a.id]);
  return a.id;
}
/** A drag, or a slider pulled along: many small steps of one run. */
const run = (id: ID, key: string, steps: ((l: Layer) => void)[]) => steps.forEach((s) => st().updateLayer(id, (l) => s(l as Layer), { label: 'Scale', coalesce: key }));
const sizes = (...to: number[]) => to.map((v) => (l: Layer) => void setScaleEdit(l, v));

describe('a resize and the marks it leaves', () => {
  beforeEach(() => st().setProject(createProject()));

  it('a drag in small steps past the band leaves one mark, where and as big as the piece lay, in one undo step', () => {
    const a = card();
    const before = piece(a), steps = st().past.length;
    run(a, 'k1', sizes(1.05, 1.1));
    expect(marks()).toEqual([]); // (inside the free band)
    run(a, 'k1', sizes(1.2, 1.3, 1.4, 1.5));
    expect(marks()).toHaveLength(1);
    expect(marks()[0].x).toBeCloseTo((before.transform.x * 25.4) / st().project.canvas.dpi, 0);
    expect(st().past.length).toBe(steps + 1);
    const w = marks()[0].w;
    st().undo();
    expect(st().project.peels).toBeUndefined();
    st().updateLayer(a, (l) => void (l.transform.x += 40), { label: 'Move' });
    expect(marks()[0].w).toBeCloseTo(w, 1); // (the size of the piece at the start, not at 150 %)
  });

  it('back inside the band before the run ends: nothing came off', () => {
    const a = card();
    run(a, 'k2', sizes(1.1, 1.4, 1.02));
    expect(st().project.peels).toBeUndefined();
  });

  it('small resizes add up: the band is measured from the size it was cut at', () => {
    const a = card();
    st().updateLayer(a, (l) => void setScaleEdit(l as Layer, 1.1), { label: 'Scale' });
    expect(marks()).toEqual([]);
    st().updateLayer(a, (l) => void setScaleEdit(l as Layer, 1.2), { label: 'Scale' });
    expect(marks()).toHaveLength(1);
  });

  it('a side handle shifts the middle: still free inside the band, one mark past it; a move is a move', () => {
    const a = card();
    const l0 = piece(a) as Layer & { width: number };
    const stretch = (to: number) => (l: Layer) => {
      l.transform.aspect = to;
      l.transform.x = l0.transform.x + (l0.width * (Math.sqrt(to) - 1)) / 2;
    };
    run(a, 'k3', [stretch(1.02), stretch(1.08)]);
    expect(marks()).toEqual([]);
    run(a, 'k3', [stretch(1.3), stretch(1.5)]);
    expect(marks()).toHaveLength(1);
    st().undo();
    st().updateLayer(a, (l) => { l.transform.x += 200; l.transform.scale *= 1.01; }, { label: 'Move' });
    expect(marks()).toHaveLength(1);
  });

  it('a drag that moves it keeps its mark even when the piece is brought back', () => {
    const a = card();
    const x = piece(a).transform.x;
    run(a, 'k4', [(l) => void (l.transform.x = x + 100), (l) => void (l.transform.x = x)]);
    expect(marks()).toHaveLength(1);
  });

  it('a card that does not allow the move holds the size at the band, the cut with it; a dry fit leaves nothing', () => {
    const a = card('keeps');
    run(a, 'k5', sizes(1.1, 1.2, 1.4));
    expect(piece(a).transform.scale).toBeCloseTo(1.1);
    expect((piece(a) as Layer).cutScale).toBe(1);
    const b = card('dry-fit');
    run(b, 'k6', sizes(1.2, 1.6));
    expect(st().project.peels).toBeUndefined();
  });
});
