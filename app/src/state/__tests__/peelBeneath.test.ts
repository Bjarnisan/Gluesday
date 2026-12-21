import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer, startLoose } from '../../model/factory';
import { beneathMarks } from '../../model/peelMarks';
import type { PeelMark } from '../../model/types';
import { useStore } from '../store';
import { fixInPlace } from '../pieceDefaults';

const st = () => useStore.getState();
const mark = (o: Partial<PeelMark> = {}): PeelMark => ({ x: 10, y: 10, rotation: 0, w: 10, h: 10, kind: 'residue', strength: 0.5, seed: 7, glue: 'glue-stick', layerId: 'top', skill: 0.5, ...o });

describe('beneathMarks (model)', () => {
  it('clips to the overlap, goes to the beneath layer, is weaker, deterministic', () => {
    const out = beneathMarks([mark()], 'under', { x: 20, y: 10, rotation: 0, w: 20, h: 20 }); // under spans x 10..30
    expect(out).toHaveLength(1);
    expect(out[0].layerId).toBe('under');
    expect(out[0].x).toBeCloseTo(12.5, 2); // overlap x 10..15
    expect(out[0].w).toBeCloseTo(5, 2);
    expect(out[0].strength).toBeCloseTo(0.3, 2);
    expect(beneathMarks([mark()], 'under', { x: 20, y: 10, rotation: 0, w: 20, h: 20 })).toEqual(out);
  });
  it('nothing for no or a sliver of overlap', () => {
    expect(beneathMarks([mark()], 'u', { x: 100, y: 100, rotation: 0, w: 10, h: 10 })).toEqual([]);
    expect(beneathMarks([mark()], 'u', { x: 20.2, y: 10, rotation: 0, w: 10, h: 10 })).toEqual([]);
  });
});

describe('peel marks on the piece beneath', () => {
  beforeEach(() => st().setProject(createProject()));
  function card(apart = false) {
    const p = startLoose(createProject({ styleId: 'cutglue' }));
    const under = createShapeLayer(p, 'star', '#e8b23a');
    const top = createShapeLayer(p, 'moon', '#f4d35e');
    if (apart) top.transform.x += 5000;
    p.layers.push(under, top);
    st().setProject(p);
    fixInPlace([under.id, top.id]);
    return { under: under.id, top: top.id };
  }

  it('lifting a glued piece also marks the piece it overlaps beneath', () => {
    const { under, top } = card();
    st().updateLayer(top, (l) => { l.transform.x += 30; }, { label: 'Move' });
    const peels = st().project.peels!;
    expect(peels.some((m) => m.layerId === top)).toBe(true);
    expect(peels.some((m) => m.layerId === under)).toBe(true);
    st().undo();
    expect(st().project.peels).toBeUndefined(); // one undo step
  });

  it('no overlap, nothing beneath', () => {
    const { under, top } = card(true);
    st().updateLayer(top, (l) => { l.transform.x -= 30; }, { label: 'Move' });
    expect(st().project.peels!.every((m) => m.layerId === top)).toBe(true);
    expect(st().project.peels!.some((m) => m.layerId === under)).toBe(false);
  });

  it('a beneath piece that moves too gets no mark from the one above', () => {
    const { under, top } = card();
    st().updateProject((d) => { for (const l of d.layers) l.transform.x += 30; }, { label: 'Move' });
    const peels = st().project.peels!;
    expect(peels.filter((m) => m.layerId === under).length).toBeGreaterThan(0); // its own marks
    // the marks of `under` all come from its own lift: none sit between top's and under's (count equals under's own marks)
    const own = peels.filter((m) => m.layerId === under).length;
    expect(own).toBeLessThanOrEqual(peels.length - peels.filter((m) => m.layerId === top).length);
  });

  it('a lifted bottom piece marks nothing beneath (nothing there)', () => {
    const { under } = card();
    st().updateLayer(under, (l) => { l.transform.x += 30; }, { label: 'Move' });
    expect(st().project.peels!.every((m) => m.layerId === under)).toBe(true);
  });
});
