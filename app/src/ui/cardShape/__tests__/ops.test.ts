/** Choosing a shape and letting pieces stick out: one undo step each, and nothing left behind (CUT-190, CUT-192, CUT-193). */
import { beforeEach, describe, expect, it } from 'vitest';
import { applyStyle, createGlueLayer, createProject, createShapeLayer } from '../../../model/factory';

import { useStore } from '../../../state/store';
import { useToolPrefs } from '../../panels/toolPrefs';
import { drawCardShape, setCardShape, setOverEdge, setPieceOverEdge, shapeFromLoop } from '../ops';
import { notExported, notShown } from '../words';

const st = () => useStore.getState();
const bg = () => st().project.background;

beforeEach(() => {
  const p = createProject({ styleId: 'cutglue' });
  p.layers = [createShapeLayer(p, 'star'), createShapeLayer(p, 'heart'), createGlueLayer(p)];
  st().setProject(p);
});

describe('the card’s shape', () => {
  it('a card trimmed by machine is cut out with scissors; one undo brings everything back', () => {
    const before = bg();
    setCardShape('heart');
    expect(bg().shape).toEqual({ v: 1, kind: 'heart', foot: 1 });
    expect(bg().edge).toBe('scissors');
    st().undo();
    expect(bg()).toEqual(before);
  });
  it('back to the rectangle leaves nothing', () => {
    const before = bg();
    setCardShape('star');
    setCardShape('rect');
    expect(bg()).toEqual(before);
  });
  it('a chosen edge stays', () => {
    st().updateProject((d) => void (d.background.edge = 'torn'), { label: 'Edge' });
    setCardShape('heart');
    expect(bg().edge).toBe('torn');
  });
  it('another style keeps the shape and the scissors', () => {
    setCardShape('heart');
    st().setProject(applyStyle(st().project, 'silhouette'));
    expect(bg().shape?.kind).toBe('heart');
    expect(bg().edge).toBe('scissors');
  });
  it('drawing one’s own: the loop is the card, a tiny one is not, and the scissors cut paper again', () => {
    drawCardShape();
    expect(st().ui.tool).toBe('lasso');
    expect(useToolPrefs.getState().lassoCut).toBe('card');
    expect(shapeFromLoop([[10, 10], [40, 10], [40, 40]])).toBe(false);
    expect(bg().shape).toBeUndefined();
    expect(shapeFromLoop([[100, 100], [1400, 200], [1200, 1900], [200, 1700]])).toBe(true);
    expect(bg().shape?.kind).toBe('own');
    expect(st().ui.tool).toBe('select');
    expect(useToolPrefs.getState().lassoCut).toBe('paper');
  });
});

describe('over the edge', () => {
  it('per piece: only what differs from the card is kept, and glue has no choice', () => {
    const [a, b, glue] = st().project.layers.map((l) => l.id), over = (id: string) => st().project.layers.find((l) => l.id === id)!.overEdge;
    setPieceOverEdge([a, glue], 'out');
    expect([over(a), over(b), over(glue)]).toEqual(['out', undefined, undefined]);
    setPieceOverEdge([a], 'cut');
    expect(over(a)).toBeUndefined();
    setPieceOverEdge([a], 'out');
    setOverEdge('out');
    expect(bg().overEdge).toBe('out');
    expect(over(a)).toBeUndefined();
    setPieceOverEdge([b], 'cut');
    setOverEdge('cut');
    expect(bg().overEdge).toBe('cut'); // (chosen: "Update card" leaves it)
    expect(over(b)).toBeUndefined();
  });
});

describe('what is said where it does not show yet', () => {
  it('a shape shows everywhere; from a card that opens nothing sticks out, and it says so', () => {
    expect(notShown(st().project)).toBeNull();
    setCardShape('heart');
    expect(notShown(st().project)).toBeNull();
    expect(st().ui.status).toContain('The card is cut out: heart');
    expect(notExported(st().project, 'picture')).toBeNull();
    expect(notExported(st().project, 'print')).toBeNull();
    expect(notExported(st().project, 'folded')).toBeNull();
    expect(notExported(st().project, 'film')).toBeNull();
    expect(notExported(st().project, 'flat')).toContain('the card is a plain rectangle');
    const opens = () => ({ ...st().project, opening: { fold: 'side', open: 'front', parked: {} } as never });
    expect(notShown(opens())).toBeNull();
    setOverEdge('out');
    // (a new card lets pieces stick out: nothing is said while none does)
    expect(notShown(opens())).toBeNull();
    expect(notExported(st().project, 'film')).toBeNull();
    st().updateProject((d) => void (d.layers[0].transform.x = d.canvas.widthPx), { label: 'Move' });
    expect(notShown(st().project)).toBeNull();
    expect(notShown(opens())).toContain('trimmed at its edge');
    expect(notExported(st().project, 'folded')).toContain('trimmed at its edge');
    expect(notExported(st().project, 'film')).toContain('trimmed at the card’s edge');
  });
});
