/**
 * The checklist of the glitter tool (Glue, Pour, Blow): which steps have been done on this card (docs/GLITTER.md 1.7,
 * design M3). A tick is only a record; the tool never moves to the next step by itself.
 *
 *  - Glue: some visible glue with at least one stroke is on the card.
 *  - Pour: the glitter layer in use has had a pour.
 *  - Blow: the glitter layer in use was blown after its last pour.
 * "The glitter layer in use" is the picked one, else the topmost one.
 */
import type { GlitterLayer, Project } from '../model/types';
import { groupIndex } from '../model/groups';
import type { GlitterStep } from './text';

export type Checklist = Record<GlitterStep, boolean>;

/** The glitter layer the checklist reads: the picked one, else the topmost on the card. */
export function layerInUse(project: Project, selection: readonly string[]): GlitterLayer | null {
  const picked = project.layers.find((l): l is GlitterLayer => l.kind === 'glitter' && selection.includes(l.id));
  if (picked) return picked;
  for (let i = project.layers.length - 1; i >= 0; i--) {
    const l = project.layers[i];
    if (l.kind === 'glitter') return l;
  }
  return null;
}

export function glitterChecklist(project: Project, selection: readonly string[] = []): Checklist {
  const gi = groupIndex(project);
  const glue = project.layers.some((l) => l.kind === 'glue' && gi.visible(l) && l.strokes.some((s) => s.points.length > 0));
  const layer = layerInUse(project, selection);
  let pour = false;
  let blow = false;
  if (layer) {
    for (const a of layer.actions) {
      if (a.k === 'pour') {
        pour = true;
        blow = false;
      } else if (pour) blow = true;
    }
  }
  return { glue, pour, blow };
}

/** A short string of the three ticks, for a store selector that must return a plain value ("101"). */
export function checklistKey(project: Project, selection: readonly string[] = []): string {
  const c = glitterChecklist(project, selection);
  return `${c.glue ? 1 : 0}${c.pour ? 1 : 0}${c.blow ? 1 : 0}`;
}

export function parseChecklistKey(k: string): Checklist {
  return { glue: k[0] === '1', pour: k[1] === '1', blow: k[2] === '1' };
}
