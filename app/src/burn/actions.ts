/** Fire meets the store: the grid of the card on screen, and writing a result as one undo step. */
import { engine, layerMatrix } from '../engine/Engine';
import { useStore } from '../state/store';
import { groupIndex } from '../model/groups';
import { effectiveDefault } from '../state/pieceDefaults';
import { buildGrid, burnResult, changesAnything, writeBurn, type BurnResult, type CardGrid, type Shapes } from './grid';
import type { Project } from '../model/types';
import { singeEdges } from './edges';
import { burntAway } from '../desk/session';
import { stoppedBy } from '../mech/stopped';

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

/**
 * One undo step; null = the fire left no mark. `stopped` says which moving parts the fire has stopped ('' = none),
 * and the status line says it too.
 */
export function commit(g: CardGrid, label: string): { stopped: string } | null {
  const before = useStore.getState().project;
  g.sim.crumble();
  const r = news(burnResult(g, shapes), before);
  if (!changesAnything(r)) return null;
  const st = useStore.getState();
  const removed = new Set(r.layers.filter((c) => c.remove).map((c) => c.id));
  if (st.selection.some((id) => removed.has(id))) st.select([]);
  let stopped = '';
  burntAway(() =>
    st.updateProject(
      (d) => {
        writeBurn(d, r);
        if (!before.layers.some((l) => l.moves)) return;
        const s = stoppedBy(before, d);
        stopped = s.words && `${s.words} Undo brings it back.`;
        // (a door or cover that was off for the moment comes back: with the part stopped, nothing could put it back)
        for (const l of d.layers)
          if (l.moves?.off && s.ids.includes(l.moves.id)) {
            delete l.moves.off;
            l.visible = true; // own flag: what working the mechanism hid
          }
      },
      { label },
    ),
  );
  if (stopped) useStore.getState().setUi({ status: stopped });
  return { stopped };
}

export async function burnTheEdges(): Promise<void> {
  const g = await cardGrid();
  if (g.project !== useStore.getState().project) return;
  singeEdges(g, skillNow(), g.project.layers.length + Math.round(g.project.createdAt % 997));
  const done = commit(g, 'Burn the edges');
  useStore.getState().setUi({ status: done ? done.stopped || 'The edges are singed. Ctrl+Z puts them back.' : 'The edges are burnt already.' });
}
