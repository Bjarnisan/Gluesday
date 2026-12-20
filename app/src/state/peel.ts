/**
 * Peel marks in the edit path (DOC-079..139, first slice): when an edit moves, turns, flips, resizes beyond the free band or
 * removes a GLUED piece, the card keeps the marks it left (model/peelMarks.ts). Loose pieces change nothing.
 *
 * Does not import the store (the store calls it from updateProject, after the edit, on plain objects): the marks join the
 * very same project update, so the move and its marks are ONE undo step. A run of coalesced edits (a drag) leaves its marks
 * on the first tick only, at the place the piece started from.
 */
import { getPaperType } from '../model/papers';
import { resolveLook } from '../model/look';
import { capPeels, liftedBy, peelMarksFor, pieceFootprint } from '../model/peelMarks';
import type { PeelMark, Project } from '../model/types';

/** The marks the edit prev -> next leaves (no list when none). */
export function peelsOfEdit(prev: Project, next: Project, continuing = false): PeelMark[] {
  if (continuing || prev.layers === next.layers) return [];
  const after = new Map(next.layers.map((l) => [l.id, l] as const));
  const out: PeelMark[] = [];
  for (const l of prev.layers) {
    const n = after.get(l.id);
    if (n === l) continue;
    if (l.kind !== 'image' && l.kind !== 'text' && l.kind !== 'shape') continue;
    if (!liftedBy(l, n)) continue;
    const look = resolveLook(prev, l);
    if (look.glue.type === 'none') continue;
    const fp = pieceFootprint(l, prev.canvas.dpi);
    if (!fp) continue;
    const event = (prev.peels?.length ?? 0) + out.length;
    const { skill } = look.cut; // (the ladder value, as peelMarksFor wants it)
    out.push(...peelMarksFor({ layerId: l.id, glue: look.glue.type, skill,paper: getPaperType(look.paper.type), footprint: fp, seed: l.seed, event }));
  }
  return out;
}

/** `next` with the marks of the edit added (the same object when it leaves none). */
export function withPeels(prev: Project, next: Project, continuing = false): Project {
  const add = peelsOfEdit(prev, next, continuing);
  if (!add.length) return next;
  return { ...next, peels: capPeels([...(next.peels ?? []), ...add]) };
}
