import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer, createTapeLayer } from '../../model/factory';
import type { GlueTypeId, Project } from '../../model/types';
import { useStore } from '../../state/store';
import { applyChange, peelsAfter, piecesOf, planChange } from '../plan';
import { overlap, separate, type Disc } from '../separate';

function card(glue: GlueTypeId, skill = 0.5): Project {
  const p = createProject();
  p.editMode = 'stuck';
  for (const [i, kind] of (['star', 'heart', 'moon'] as const).entries()) {
    const l = createShapeLayer(p, kind, '#c00');
    l.transform = { ...l.transform, x: p.canvas.widthPx * (0.25 + 0.25 * i), y: p.canvas.heightPx * 0.4 };
    l.look = { cut: { skill }, glue: { type: glue } };
    p.layers.push(l);
  }
  return p;
}
const far = (p: Project): number => {
  const c = planChange(p, 7);
  return [...c.to.values()].reduce((s, t) => s + Math.hypot(t.shift.dx, t.shift.dy), 0) / Math.max(1, c.to.size);
};

describe('what coming alive does to the card', () => {
  it('a loose piece gets further than a glued one, a careless hand further than a careful one', () => {
    expect(far(card('none'))).toBeGreaterThan(far(card('pva')));
    expect(far(card('pva', 0))).toBeGreaterThan(far(card('pva', 0.5)));
    expect(far(card('pva', 0.5))).toBeGreaterThan(far(card('pva', 0.75)));
  });

  it('God-like, hot glue, locked, taped and For keeps pieces stay where they are', () => {
    expect(planChange(card('none', 1), 1).to.size).toBe(0);
    expect(planChange(card('hot-glue', 0), 1).to.size).toBe(0);
    expect(planChange(card('tape-corners', 0), 1).to.size).toBe(0);
    const locked = card('pva');
    locked.layers.forEach((l) => (l.locked = true));
    expect(planChange(locked, 1).to.size).toBe(0);
    const keeps = card('pva');
    keeps.editMode = 'keeps';
    expect(planChange(keeps, 1).to.size).toBe(0);
    const taped = card('none');
    const t = createTapeLayer(taped, taped.layers[0].transform.x, taped.layers[0].transform.y, 0);
    t.lengthMm = 20;
    taped.layers.push(t);
    expect(planChange(taped, 1).to.has(taped.layers[0].id)).toBe(false);
    expect(piecesOf(taped)[0].taped).toBe(true);
    expect(planChange(taped, 1).to.size).toBe(2);
  });

  it('is one undo step that leaves glue marks, and Undo puts everything back', () => {
    const p = card('pva', 0.25);
    useStore.getState().setProject(p);
    const was = useStore.getState().project;
    const change = planChange(was, 3);
    expect(change.to.size).toBe(3);
    useStore.getState().updateProject((d) => applyChange(d, change), { label: 'walk' });
    const now = useStore.getState();
    expect(now.past).toHaveLength(1);
    expect(now.project.peels?.length).toBeGreaterThan(0);
    // the bare card shown while the pieces are away has the very marks that stay
    expect(peelsAfter(was, change)!.length).toBe(now.project.peels!.length);
    now.undo();
    expect(useStore.getState().project).toBe(was);
  });
});

describe('pieces do not walk through each other', () => {
  const disc = (x: number, give = 1): Disc => ({ x, y: 0, rot: 0, w: 10, h: 10, give });

  it('two that walk into each other are held apart', () => {
    const frames = Array.from({ length: 40 }, (_, f) => [disc(-20 + f), disc(20 - f)]);
    const off = separate(frames);
    frames.forEach(([a, b], f) => {
      const push = overlap({ ...a, x: a.x + off[f][0][0], y: a.y + off[f][0][1] }, { ...b, x: b.x + off[f][1][0], y: b.y + off[f][1][1] });
      expect(push ? Math.hypot(...push) : 0).toBeLessThan(1);
    });
  });

  it('one stuck fast does not move, and pieces that lie over each other are left alone', () => {
    const into = separate(Array.from({ length: 30 }, (_, f) => [disc(0, 0), disc(20 - f)]));
    expect(into.every((o) => o[0][0] === 0 && o[0][1] === 0)).toBe(true);
    const stacked = separate([[disc(0), disc(1)], [disc(0), disc(1)]]);
    expect(stacked.flat(2).every((v) => v === 0)).toBe(true);
  });
});
