/**
 * The "Arrange" command: one press, one undo step. Pressing again gives another arrangement OF THE SAME CARD: while the card
 * is exactly as Arrange left it, the next one is worked out from the pieces as they were before the first press, so nothing
 * shrinks or drifts over many presses.
 */
import { useStore } from './store';
import { engine } from '../engine/Engine';
import { reportTug, storedMode } from './mode';
import { resolveLook } from '../model/look';
import { groupIndex } from '../model/groups';
import { arrange, arrangeLevel, type Outlines } from '../model/arrange';
import { cardOutline } from '../cut/cardOutline';
import { carriedOutlines, moveInside } from '../model/inside';
import { tapedSets } from '../model/tapeHold';
import type { ID, Layer, Project, Transform } from '../model/types';

export interface ArrangeMove { id: ID; from: Transform; to: Transform }

/**
 * The one hook for a placing animation: called right after the pieces have their new places, with where each came from.
 * The card is already final; an animation only shows the way there.
 */
let listener: ((moves: readonly ArrangeMove[]) => void) | null = null;
export const onArrange = (f: typeof listener): void => { listener = f; };

interface Last { layers: readonly Layer[]; source: Project; outlines: Map<ID, [number, number][][]>; recipe: string | null; level: string }
let last: Last | null = null;
let seed = 1;
let busy = false;

export const ARRANGE_HINT = 'Moves, turns and resizes the pieces into a new layout. Colours and words stay. Press again for another one. Ctrl+Z puts it back.';

/** Is there a piece on the card that could be moved at all? */
export function canArrange(project: Project): boolean {
  const gi = groupIndex(project);
  return project.layers.some((l) => (l.kind === 'image' || l.kind === 'text' || l.kind === 'shape') && gi.visible(l) && !gi.locked(l));
}

/**
 * What cannot be moved: stuck down on a card made for keeps, or held to the card by tape. `tied`: pieces joined by tape move as one.
 * `peel`: the tape may be lifted and pressed down again with its pieces (a card made for keeps stays as it is all the same).
 */
export function heldDown(project: Project, peel = false): { stuck: Set<ID>; tied: ID[][]; held: number } {
  // For keeps: what is stuck down stays, and counts as something to arrange round
  const stuck = new Set(storedMode(project) === 'keeps' ? project.layers.filter((l) => l.kind !== 'glitter' && (l.kind === 'tape' || l.kind === 'glue' || resolveLook(project, l).glue.type !== 'none')).map((l) => l.id) : []);
  // tape: what it holds to the card stays too; the rest of a taped set moves as one
  const taped = tapedSets(project);
  const tied = taped.map((s) => [...s.pieces, ...s.tapes].map((l) => l.id));
  let held = 0;
  for (const s of taped) {
    if (!s.anchors.length || peel) continue;
    held += s.pieces.length;
    for (const l of [...s.pieces, ...s.tapes]) stuck.add(l.id);
  }
  return { stuck, tied, held };
}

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
    if (moves.length) listener?.(moves);
    return moves;
  } finally {
    busy = false;
  }
}
