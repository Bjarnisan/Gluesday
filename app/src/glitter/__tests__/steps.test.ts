/** The checklist of the glitter tool: which steps are done on this card. */
import { describe, expect, it } from 'vitest';
import { createProject, createGlueLayer } from '../../model/factory';
import type { Project } from '../../model/types';
import { checklistKey, glitterChecklist, layerInUse, parseChecklistKey } from '../steps';
import { createGlitterLayer, type GlitterAction } from '../model';

const pour: GlitterAction = { k: 'pour', seed: 1, ink: 'gold', size: 'fine', amount: 2, streamMm: 10, path: null, skill: 0.5 };
const blow: GlitterAction = { k: 'blow', seed: 2, strength: 'normal', dirDeg: 0, skill: 0.5 };

function withGlue(p: Project): Project {
  const g = createGlueLayer(p);
  g.strokes = [{ points: [[10, 10], [60, 10]], widthMm: 8 }];
  p.layers.push(g);
  return p;
}
function withGlitter(p: Project, actions: GlitterAction[]) {
  const l = createGlitterLayer(p);
  l.actions = actions;
  p.layers.push(l);
  return l;
}

describe('glitterChecklist', () => {
  it('an empty card has nothing done', () => {
    expect(glitterChecklist(createProject())).toEqual({ glue: false, pour: false, blow: false });
  });

  it('glue is done once some glue with a stroke is on the card; an empty glue layer is not', () => {
    const p = createProject();
    const g = createGlueLayer(p);
    p.layers.push(g);
    expect(glitterChecklist(p).glue).toBe(false);
    expect(glitterChecklist(withGlue(createProject())).glue).toBe(true);
  });

  it('pour and blow follow the glitter layer actions in order', () => {
    const p = withGlue(createProject());
    const l = withGlitter(p, [pour]);
    expect(glitterChecklist(p)).toEqual({ glue: true, pour: true, blow: false });
    l.actions = [pour, blow];
    expect(glitterChecklist(p)).toEqual({ glue: true, pour: true, blow: true });
    l.actions = [pour, blow, pour]; // pouring again: the glitter is loose again
    expect(glitterChecklist(p)).toEqual({ glue: true, pour: true, blow: false });
  });

  it('reads the picked glitter layer, else the topmost one', () => {
    const p = createProject();
    const a = withGlitter(p, [pour, blow]);
    const b = withGlitter(p, [pour]);
    expect(layerInUse(p, [])?.id).toBe(b.id);
    expect(layerInUse(p, [a.id])?.id).toBe(a.id);
    expect(glitterChecklist(p, [a.id]).blow).toBe(true);
    expect(glitterChecklist(p, []).blow).toBe(false);
    expect(layerInUse(createProject(), [])).toBeNull();
  });

  it('the key round-trips', () => {
    const p = withGlue(createProject());
    withGlitter(p, [pour]);
    expect(checklistKey(p)).toBe('110');
    expect(parseChecklistKey('110')).toEqual({ glue: true, pour: true, blow: false });
  });
});
