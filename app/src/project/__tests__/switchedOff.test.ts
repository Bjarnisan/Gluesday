/** A look whose line in model/newMarks.ts is turned off is not given to new things, and "Update card" does not take it from a card that has it. */
import { describe, expect, it, vi } from 'vitest';
import { packStroke } from '../../build/drawing';
import { createCraftLayer } from '../../craftbox/model';
import { newWriting } from '../../fonts/handwriting/hands';
import { createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import type { CraftLayer, Project, ShapeLayer, TextLayer } from '../../model/types';
import { olderLook, toNewestLook } from '../newestLook';

vi.mock('../../model/newMarks', async (original) => {
  const now = await original<typeof import('../../model/newMarks')>();
  return { ...now, STRONG_COLOURS: 3, PEN_DENT: 0, CARD_SURFACES: false, LIES_DOWN: undefined, HAND_MARKS: undefined, CLOSE_OVER_STRAND: 2, REST_MARK: { ...now.REST_MARK, underV: 2 }, TIED_KNOTS: undefined, BENT_RIMS: undefined, KNOT_MARK: { knotV: undefined }, DRAWN_BITE: 0, WRITTEN_BITE: 1, USED_PRINT: undefined, CUT_PAGE: undefined, PRINTED_CORE: undefined, BENT_FELT: undefined, HELD_PAPER: 3, WORN_PRINT: undefined, RUBBED_CORNERS: undefined, CLUMSY_CUTS: 11, WRITTEN_FLOW: 2 };
});

/** Every mark of a look that can be turned off, where a card has it. */
const marks = (p: Project) => {
  const [shape, cord, text, drawing] = p.layers as [ShapeLayer, CraftLayer, TextLayer, TextLayer], k = drawing.written!.strokes![0];
  return { strong: p.measuredAs, lies: p.liesAs, hands: p.markedAs, cracks: p.crackedAs, rubs: p.rubbedAs, rims: p.pokedAs, paper: p.background.paper.type, cut: shape.drawV, print: shape.usedV, page: shape.pageV, core: shape.coreV, bent: shape.bentV, held: shape.handV, close: cord.underV, knot: cord.knotV, flow: text.written!.flow, dent: text.written!.dent, grip: text.written!.bite, line: k.dent, bite: k.bite, slip: p.advent?.written };
};
const card = (): Project => {
  const p = createProject(), text = createTextLayer(p, 'Hi'), drawing = createTextLayer(p, '');
  text.written = { v: 1, tool: 'ballpoint', ...newWriting(p) };
  drawing.written = { v: 1, tool: 'pencil', strokes: [packStroke('pencil', '#444444', 0.9, [[0, 0], [9, 0]], 0.7, 1)] };
  p.layers = [createShapeLayer(p, 'heart', '#c33'), createCraftLayer('yarn', 0, 0, { yarn: 'cord' }), text, drawing];
  return p;
};
const OFF = { strong: 3, lies: undefined, hands: undefined, cracks: undefined, rubs: undefined, rims: undefined, cut: 11, print: undefined, page: undefined, core: undefined, bent: undefined, held: 3, close: 2, knot: undefined, flow: 2, dent: undefined, grip: 1, line: undefined, bite: undefined };
const ON = { strong: 4, lies: 1, hands: 1, cracks: 2, rubs: 1, rims: 1, paper: 'cardstock-ribbed', cut: 13, print: 1, page: 1, core: 1, bent: 1, held: 4, close: 3, knot: 1, flow: 3, dent: 2, grip: 2, line: 2, bite: 1 };

describe('looks turned off', () => {
  it('new things have none of them', () => expect(marks(card())).toMatchObject(OFF));
  it('"Update card" leaves them to a card that has them, and has nothing to say about them', () => {
    const p = card(), [shape, cord, text, drawing] = p.layers as [ShapeLayer, CraftLayer, TextLayer, TextLayer];
    Object.assign(p, { measuredAs: 4, liesAs: 1, markedAs: 1, crackedAs: 2, rubbedAs: 1, pokedAs: 1 });
    // (a hole, or its rim is none of its business)
    p.pokes = { v: 1, list: [{ x: 40, y: 40, d: 3, t: 'awl', s: 0.5, n: 1, f: 2 }] };
    p.background.paper.type = 'cardstock-ribbed';
    Object.assign(shape, { drawV: 13, usedV: 1, pageV: 1, coreV: 1, bentV: 1, handV: 4 });
    Object.assign(cord, { underV: 3, knotV: 1 });
    Object.assign(text.written!, { flow: 3, dent: 2, bite: 2 });
    Object.assign(drawing.written!.strokes![0], { dent: 2, bite: 1 });
    expect(marks(p)).toMatchObject(ON);
    expect(marks(toNewestLook(p))).toMatchObject(ON);
    // (the cord lies over the edge: that is said of any such card)
    expect(olderLook(p).items).toEqual(olderLook({ ...card(), pokes: p.pokes }).items);
  });
});
