import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer, startLoose } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { useStore } from '../store';
import { fixInPlace, loosen } from '../pieceDefaults';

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

  it('a fixed piece keeps its glue when the card default changes later', () => {
    const { a, b } = freshCard();
    fixInPlace([a]);
    const kept = glueOf(a);
    const p = useStore.getState().project;
    useStore.getState().updateProject((d) => {
      d.pieceDefaults = { glueType: 'pva' };
    });
    expect(glueOf(a)).toBe(kept);
    expect(glueOf(b)).toBe('pva');
    expect(p).toBeTruthy();
  });
});
