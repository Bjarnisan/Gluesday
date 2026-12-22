/** Fire meets the store: the grid of the card on screen, and writing a result as one undo step. */
import { engine, layerMatrix } from '../engine/Engine';
import { useStore } from '../state/store';
import { groupIndex } from '../model/groups';
import { effectiveDefault } from '../state/pieceDefaults';
import { buildGrid, burnResult, changesAnything, writeBurn, type BurnResult, type CardGrid, type Shapes } from './grid';
import type { Project } from '../model/types';
import { singeEdges } from './edges';
import { burntAway } from '../desk/session';

export const shapes: Shapes = {
  built: (l) => engine.builder.latest(l.id),
  matrix: (l, b) => layerMatrix(l, b),
};

export const skillNow = (): number => effectiveDefault(useStore.getState().project, 'skill');

export async function cardGrid(): Promise<CardGrid> {
  // (only the pieces are needed: whenIdle would also wait for a ray traced picture to come good)
  const project = useStore.getState().project;
  const gi = groupIndex(project);
  await Promise.all(project.layers.filter((l) => gi.visible(l)).map((l) => engine.builder.ensure(project, l)));
  return buildGrid(useStore.getState().project, shapes);
}

/** What of `r` is not on the card already (a match can be pressed again on the same grid). */
function news(r: BurnResult, p: Project): BurnResult {
  const card = r.card && r.card.data !== p.burn?.data ? r.card : undefined;
  const by = new Map(p.layers.map((l) => [l.id, l]));
  const layers = r.layers.filter((c) => {
    const l = by.get(c.id);
    if (!l) return false;
    if (c.remove) return true;
    if (c.burn) return c.burn.data !== l.burn?.data;
    if (c.tape) return l.kind === 'tape' && (l.lengthMm !== c.tape.lengthMm || l.widthMm !== c.tape.widthMm || l.color !== c.tape.color);
    return l.kind === 'glue' && JSON.stringify(l.strokes) !== JSON.stringify(c.strokes);
  });
  return { card, back: card ? r.back : undefined, layers };
}

/** One undo step; false = the fire left no mark. */
export function commit(g: CardGrid, label: string): boolean {
  const r = news(burnResult(g, shapes), useStore.getState().project);
  if (!changesAnything(r)) return false;
  const st = useStore.getState();
  const removed = new Set(r.layers.filter((c) => c.remove).map((c) => c.id));
  if (st.selection.some((id) => removed.has(id))) st.select([]);
  burntAway(() => st.updateProject((d) => writeBurn(d, r), { label }));
  return true;
}

export async function burnTheEdges(): Promise<void> {
  const g = await cardGrid();
  if (g.project !== useStore.getState().project) return;
  singeEdges(g, skillNow(), g.project.layers.length + Math.round(g.project.createdAt % 997));
  const done = commit(g, 'Burn the edges');
  useStore.getState().setUi({ status: done ? 'The edges are singed. Ctrl+Z puts them back.' : 'The edges are burnt already.' });
}
