import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer, startLoose } from '../../model/factory';
import { useStore } from '../store';
import { fixInPlace } from '../pieceDefaults';
import { normalizeProject, docForWrite } from '../../project/zip';

const st = () => useStore.getState();

function card() {
  const p = startLoose(createProject({ styleId: 'cutglue' }));
  const a = createShapeLayer(p, 'star', '#e8b23a');
  const b = createShapeLayer(p, 'moon', '#f4d35e');
  p.layers.push(a, b);
  st().setProject(p);
  return { a: a.id, b: b.id };
}
const nudge = (id: string, dx = 40) => st().updateLayer(id, (l) => { l.transform.x += dx; }, { label: 'Move' });

describe('peel marks on move / delete', () => {
  beforeEach(() => st().setProject(createProject()));

  it('a Loose piece moved or deleted leaves nothing and the project has no peels key', () => {
    const { a, b } = card();
    nudge(a);
    st().removeLayers([b]);
    expect(st().project.peels).toBeUndefined();
  });

  it('moving a glued piece leaves marks where it was, in the same single undo step', () => {
    const { a } = card();
    fixInPlace([a]);
    const before = st().project;
    const layer = before.layers.find((l) => l.id === a)!;
    const steps = st().past.length;
    nudge(a);
    const p = st().project;
    expect(p.peels!.length).toBeGreaterThan(0);
    expect(p.peels!.every((m) => m.layerId === a)).toBe(true);
    expect(st().past.length).toBe(steps + 1);
    expect(p.peels![0].x).toBeCloseTo((layer.transform.x * 25.4) / p.canvas.dpi, 0);
    st().undo();
    expect(st().project.peels).toBeUndefined();
    expect(st().project.layers.find((l) => l.id === a)!.transform.x).toBe(layer.transform.x);
  });

  it('a drag (coalesced) leaves its marks once, at the start', () => {
    const { a } = card();
    fixInPlace([a]);
    for (let i = 0; i < 5; i++) st().updateLayer(a, (l) => { l.transform.x += 20; }, { label: 'Move', coalesce: 'drag-test' });
    const n = st().project.peels!.length;
    expect(n).toBeGreaterThan(0);
    st().updateLayer(a, (l) => { l.transform.x += 20; }, { label: 'Move', coalesce: 'drag-test' });
    expect(st().project.peels!.length).toBe(n);
  });

  it('deleting a glued piece marks it; a tiny nudge or a small resize does not', () => {
    const { a, b } = card();
    fixInPlace([a, b]);
    nudge(a, 0.1);
    st().updateLayer(a, (l) => { l.transform.scale *= 1.05; }, { label: 'Resize' });
    expect(st().project.peels).toBeUndefined();
    st().removeLayers([b]);
    // (the piece beneath it, a, may keep marks where they overlapped: see peelBeneath.test.ts)
    expect(st().project.peels!.some((m) => m.layerId === b)).toBe(true);
  });

  it('peels survive a save round trip; bad ones are dropped', () => {
    const { a } = card();
    fixInPlace([a]);
    nudge(a);
    const doc = JSON.parse(JSON.stringify(docForWrite(st().project)));
    expect(normalizeProject(doc).peels).toEqual(st().project.peels);
    doc.peels = [{ junk: 1 }];
    expect(normalizeProject(doc).peels).toBeUndefined();
  });
});
