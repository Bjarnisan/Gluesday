/** What the "Arrange" command does (state/arrange.ts says when it can). Not read at the start: it is a good part of the program by itself. */
import { useStore } from './store';
import { engine } from '../engine/Engine';
import { reportTug, storedMode } from './mode';
import { groupIndex } from '../model/groups';
import { arrange, arrangeLevel, type Outlines } from '../model/arrange';
import { cardOutline } from '../cut/cardOutline';
import { carriedOutlines, moveInside } from '../model/inside';
import { arranged, heldDown, type ArrangeMove } from './arrange';
import type { ID, Layer, Project } from '../model/types';

interface Last { layers: readonly Layer[]; source: Project; outlines: Map<ID, [number, number][][]>; recipe: string | null; level: string }
let last: Last | null = null;
let seed = 1;
let busy = false;

export async function arrangeCard(): Promise<ArrangeMove[]> {
  if (busy) return [];
  busy = true;
  try {
    await engine.whenIdle();
    const st = useStore.getState();
    const project = st.project;
    const level = arrangeLevel(project);
    // untouched since the last press (and the same skill): work from the same starting card again
    const again = last && last.layers === project.layers && last.level === level ? last : null;
    const { stuck, tied, held } = heldDown(project);
    const start = again?.source ?? project;
    const source = stuck.size ? { ...start, layers: start.layers.map((l) => (stuck.has(l.id) ? { ...l, locked: true } : l)) } : start;
    const measured = again?.outlines ?? new Map(project.layers.map((l) => [l.id, engine.outlines(l.id)]));
    const outlines: Outlines = (id) => measured.get(id) ?? [];
    const result = arrange(source, outlines, { seed: seed++, previous: again?.recipe ?? undefined, level, tied });
    // a layout is made for a rectangle: on a card with another shape its corners are not there
    const edge = project.background.shape && cardOutline(project)?.rings;
    if (edge) {
      const now = carriedOutlines(source, outlines, result.transforms);
      for (const [id, t] of moveInside(now.project, now.outlines, edge, tied).transforms) result.transforms.set(id, t);
    }

    const was = new Map(project.layers.map((l) => [l.id, l.transform]));
    const from = new Map(source.layers.map((l) => [l.id, l.transform]));
    // (no undo step for a press that changes nothing)
    const changes = project.layers.some((l) => l.kind !== 'glitter' && !stuck.has(l.id) && (result.transforms.has(l.id) || (again && from.get(l.id) !== l.transform)));
    if (changes) st.updateProject((d) => {
      for (const l of d.layers) {
        if (l.kind === 'glitter' || stuck.has(l.id)) continue;
        // a piece this arrangement leaves alone goes back to where it started from
        const t = result.transforms.get(l.id) ?? (again ? from.get(l.id) : undefined);
        if (t) l.transform = { ...t };
      }
    }, { label: 'Arrange' });

    const after = useStore.getState().project;
    const moves = after.layers.flatMap((l): ArrangeMove[] => {
      const a = was.get(l.id);
      return a && a !== l.transform && (a.x !== l.transform.x || a.y !== l.transform.y || a.rotation !== l.transform.rotation || a.scale !== l.transform.scale) ? [{ id: l.id, from: a, to: l.transform }] : [];
    });
    last = { layers: after.layers, source, outlines: measured, recipe: result.recipe, level };
    const gi = groupIndex(after);
    const locked = after.layers.filter((l) => l.kind !== 'glitter' && gi.visible(l) && gi.locked(l)).length;
    const stayed = (locked ? `. ${locked} locked ${locked === 1 ? 'piece' : 'pieces'} stayed where ${locked === 1 ? 'it is' : 'they are'}` : '') + (held ? `. ${held} taped ${held === 1 ? 'piece' : 'pieces'} stayed put` : '');
    const message = result.notes[0] ?? (moves.length ? `Arranged${stayed}. Press again for another way, or Undo` : `Nothing to arrange${stayed}`);
    // (the same words as for any other refused move: the status bar shows them)
    if (stuck.size && storedMode(project) === 'keeps') reportTug();
    else useStore.getState().setUi({ status: message });
    if (moves.length) arranged(moves);
    return moves;
  } finally {
    busy = false;
  }
}
