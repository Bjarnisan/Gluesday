import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer, startLoose } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { useStore } from '../store';
import { fixInPlace, loosen, setPieceDefault } from '../pieceDefaults';
import { applyProjectStyle } from '../../project/styleSwitch';
import { getStyle } from '../../model/styles';
import { hasPieceDefaults } from '../../model/pieceDefaults';
import { packProject, unpackProject } from '../../project/zip';

function freshCard(styleId = 'cutglue') {
  const p = startLoose(createProject({ styleId }));
  const a = createShapeLayer(p, 'star', '#e8b23a');
  const b = createShapeLayer(p, 'moon', '#f4d35e');
  p.layers.push(a, b);
  useStore.getState().setProject(p);
  return { a: a.id, b: b.id };
}
const glueOf = (id: string) => {
  const p = useStore.getState().project;
  return resolveLook(p, p.layers.find((l) => l.id === id)!).glue.type;
};

describe('Loose by default, Fix in place', () => {
  beforeEach(() => useStore.getState().setProject(createProject()));

  it('a new card puts every new piece down Loose', () => {
    const { a, b } = freshCard();
    expect(glueOf(a)).toBe('none');
    expect(glueOf(b)).toBe('none');
  });

  it('Fix in place sticks only the chosen pieces, with the style glue, in one undo step', () => {
    const { a, b } = freshCard();
    expect(fixInPlace([a])).toBe(1);
    expect(glueOf(a)).not.toBe('none');
    expect(glueOf(b)).toBe('none');
    expect(fixInPlace([a])).toBe(0); // already stuck: nothing to do
    useStore.getState().undo();
    expect(glueOf(a)).toBe('none');
  });

  it('Make loose lifts a stuck piece back to a dry fit', () => {
    const { a } = freshCard();
    fixInPlace([a]);
    expect(loosen([a])).toBe(1);
    expect(glueOf(a)).toBe('none');
    expect(loosen([a])).toBe(0);
  });

  it('the starting Loose is not a choice of the owner: nothing is "set by you"', () => {
    freshCard();
    const d = useStore.getState().project.pieceDefaults;
    expect(d).toEqual({ dryStart: true });
    expect(hasPieceDefaults(d)).toBe(false);
  });

  it('a style change applies its glue to fixed pieces; loose pieces stay loose and nothing is reported as kept', () => {
    const { a, b } = freshCard('cutglue');
    fixInPlace([a]);
    applyProjectStyle('diorama');
    expect(glueOf(a)).toBe(getStyle('diorama').lookByKind?.shape?.glue?.type ?? getStyle('diorama').look.glue.type);
    expect(glueOf(b)).toBe('none');
    expect(useStore.getState().ui.status).not.toMatch(/attachment/);
    fixInPlace([b]);
    expect(glueOf(b)).toBe(glueOf(a));
  });

  it("the owner's glue for every piece covers loose and fixed pieces; taking it back restores them", () => {
    const { a, b } = freshCard();
    fixInPlace([a]);
    const style = glueOf(a);
    setPieceDefault('glueType', 'pva');
    expect([glueOf(a), glueOf(b)]).toEqual(['pva', 'pva']);
    setPieceDefault('glueType', undefined);
    expect([glueOf(a), glueOf(b)]).toEqual([style, 'none']);
  });

  it('Fix in place under a chosen "no glue" default gives the piece a glue of its own', () => {
    const { a, b } = freshCard();
    setPieceDefault('glueType', 'none');
    expect(fixInPlace([a])).toBe(1);
    expect(glueOf(a)).not.toBe('none');
    expect(glueOf(b)).toBe('none');
  });

  it('the dry start is kept in a saved card', () => {
    freshCard();
    const back = unpackProject(packProject(useStore.getState().project, [])).project;
    expect(back.pieceDefaults).toEqual({ dryStart: true });
  });
});
