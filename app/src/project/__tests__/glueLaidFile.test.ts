/** The hand kept with a glue smear (GlueLayer.laid): survives save and load, garbage is dropped, absent stays absent. */
import { describe, expect, it } from 'vitest';
import { createGlueLayer, createProject, createShapeLayer } from '../../model/factory';
import type { GlueLayer } from '../../model/types';
import { normalizeProject, packProject, unpackProject } from '../zip';

const card = (laid?: unknown) => {
  const p = createProject({ styleId: 'cutglue' });
  const g = createGlueLayer(p);
  g.strokes = [{ points: [[10, 10], [90, 30]], widthMm: 4 }];
  if (laid !== undefined) g.laid = laid as GlueLayer['laid'];
  p.layers.push(g);
  return p;
};
const loaded = (laid: unknown) => (normalizeProject(JSON.parse(JSON.stringify(card(laid)))).layers[0] as GlueLayer).laid;

describe('glue smear skill in the file', () => {
  it('round trip', () => {
    const out = unpackProject(packProject(card({ v: 1, skill: 0.25 }), []));
    expect((out.project.layers[0] as GlueLayer).laid).toEqual({ v: 1, skill: 0.25 });
    expect(out.warnings).toEqual([]);
  });
  it('a smear without it loads without the key', () => {
    const out = unpackProject(packProject(card(), []));
    expect('laid' in out.project.layers[0]).toBe(false);
  });
  it('garbage is dropped, numbers are clamped', () => {
    for (const bad of [7, 'x', null, [], {}, { v: 2, skill: 0.5 }, { v: 1 }, { v: 1, skill: 'a' }]) expect(loaded(bad)).toBeUndefined();
    expect(loaded({ v: 1, skill: 9, extra: 1 })).toEqual({ v: 1, skill: 1 });
    expect(loaded({ v: 1, skill: -1 })).toEqual({ v: 1, skill: 0 });
  });

  it('keeps the mark of glue that goes over the edges of pieces, and gives it to no smear saved without it', () => {
    expect(loaded({ v: 1, skill: 0.5, over: 1 })).toEqual({ v: 1, skill: 0.5, over: 1 });
    expect(loaded({ v: 1, skill: 0.5 })).toEqual({ v: 1, skill: 0.5 });
    // (a mark this program does not know: the older drawing)
    for (const over of [2, true, 'x', null]) expect(loaded({ v: 1, skill: 0.5, over })).toEqual({ v: 1, skill: 0.5 });
  });

  it('keeps the mark of glue that takes up its paper, and gives it to no smear saved without it', () => {
    expect(loaded({ v: 1, skill: 0.5, over: 1, meet: 1 })).toEqual({ v: 1, skill: 0.5, over: 1, meet: 1 });
    expect(loaded({ v: 1, skill: 0.5, over: 1 })).toEqual({ v: 1, skill: 0.5, over: 1 });
    for (const meet of [2, true, 'x', null]) expect(loaded({ v: 1, skill: 0.5, meet })).toEqual({ v: 1, skill: 0.5 });
  });

  it('keeps the mark of glue whose foot goes by its paper everywhere, and gives it to no smear saved without it', () => {
    expect(loaded({ v: 1, skill: 0.5, over: 1, meet: 1, foot: 1 })).toEqual({ v: 1, skill: 0.5, over: 1, meet: 1, foot: 1 });
    expect(loaded({ v: 1, skill: 0.5, over: 1, meet: 1 })).toEqual({ v: 1, skill: 0.5, over: 1, meet: 1 });
    for (const foot of [2, true, 'x', null]) expect(loaded({ v: 1, skill: 0.5, meet: 1, foot })).toEqual({ v: 1, skill: 0.5, meet: 1 });
  });

  it('keeps the mark of glue that throws a soft shadow, and gives it to no smear saved without it', () => {
    expect(loaded({ v: 1, skill: 0.5, over: 1, meet: 1, foot: 1, shade: 1 })).toEqual({ v: 1, skill: 0.5, over: 1, meet: 1, foot: 1, shade: 1 });
    expect(loaded({ v: 1, skill: 0.5, over: 1, meet: 1, foot: 1 })).toEqual({ v: 1, skill: 0.5, over: 1, meet: 1, foot: 1 });
    for (const shade of [2, true, 'x', null]) expect(loaded({ v: 1, skill: 0.5, meet: 1, foot: 1, shade })).toEqual({ v: 1, skill: 0.5, meet: 1, foot: 1 });
  });

  it('keeps the mark of glitter glue that is a clear gel, and gives it to no smear saved without it', () => {
    expect(loaded({ v: 1, skill: 0.5, gel: 1 })).toEqual({ v: 1, skill: 0.5, gel: 1 });
    expect(loaded({ v: 1, skill: 0.5, gel: 2 })).toEqual({ v: 1, skill: 0.5, gel: 2 });
    expect(loaded({ v: 1, skill: 0.5 })).toEqual({ v: 1, skill: 0.5 });
    for (const gel of [3, true, 'x', null]) expect(loaded({ v: 1, skill: 0.5, gel })).toEqual({ v: 1, skill: 0.5 });
  });

  it('keeps the mark of white glue and stick smears that dry to a thin film, and gives it to no smear saved without it', () => {
    expect(loaded({ v: 1, skill: 0.5, film: 1 })).toEqual({ v: 1, skill: 0.5, film: 1 });
    expect(loaded({ v: 1, skill: 0.5 })).toEqual({ v: 1, skill: 0.5 });
    for (const film of [2, true, 'x', null]) expect(loaded({ v: 1, skill: 0.5, film })).toEqual({ v: 1, skill: 0.5 });
  });

  it('keeps the mark of glue a piece is pressed onto over edges, and gives it to no smear saved without it', () => {
    expect(loaded({ v: 1, skill: 0.5, over: 1, meet: 1, foot: 1, shade: 1, bridge: 1 })).toEqual({ v: 1, skill: 0.5, over: 1, meet: 1, foot: 1, shade: 1, bridge: 1 });
    expect(loaded({ v: 1, skill: 0.5, over: 1, meet: 1, foot: 1, shade: 1 })).toEqual({ v: 1, skill: 0.5, over: 1, meet: 1, foot: 1, shade: 1 });
    for (const bridge of [2, true, 'x', null]) expect(loaded({ v: 1, skill: 0.5, over: 1, bridge })).toEqual({ v: 1, skill: 0.5, over: 1 });
  });

  it('keeps the mark of threads drawn out of the melt, of a smear and of a piece, and gives it to none saved without it', () => {
    expect(loaded({ v: 1, skill: 0.5, over: 1, thread: 1 })).toEqual({ v: 1, skill: 0.5, over: 1, thread: 1 });
    for (const thread of [2, true, 'x', null]) expect(loaded({ v: 1, skill: 0.5, over: 1, thread })).toEqual({ v: 1, skill: 0.5, over: 1 });
    const piece = (threadV?: unknown) => {
      const p = createProject({ styleId: 'cutglue' }), l = createShapeLayer(p, 'rect', '#336699');
      l.look = { glue: { type: 'hot-glue', ...(threadV === undefined ? {} : { threadV: threadV as 1 }) } };
      p.layers.push(l);
      return normalizeProject(JSON.parse(JSON.stringify(p))).layers[0].look.glue;
    };
    expect(piece(1)).toEqual({ type: 'hot-glue', threadV: 1 });
    for (const bad of [undefined, 2, true, 'x', null]) expect(piece(bad)).toEqual({ type: 'hot-glue' });
  });
});
