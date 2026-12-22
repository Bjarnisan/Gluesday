/**
 * Peel marks in the edit path (DOC-079..139, first slice): when an edit moves, turns, flips, resizes beyond the free band or
 * removes a GLUED piece, the card keeps the marks it left (model/peelMarks.ts). Loose pieces change nothing.
 *
 * Does not import the store (the store calls it from updateProject, after the edit, on plain objects): the marks join the
 * very same project update, so the move and its marks are ONE undo step. A run of coalesced edits (a drag) leaves its marks
 * on the first tick only, at the place the piece started from.
 */
import { isBehind, isWindow } from '../model/candle';
import { getPaperType } from '../model/papers';
import { resolveLook } from '../model/look';
import { beneathMarks, capPeels, liftedBy, peelMarksFor, pieceFootprint, tornMark } from '../model/peelMarks';
import type { PeelMark, Project } from '../model/types';
import { slid } from '../mech/tag';
import { isCut } from '../fx/intent';
import { tearOf } from '../fx/tear';
import { lettingGo } from './letGo';
import { reportTug, storedMode } from './mode';
import { holdByTape, layTape, tapeMarksOfEdit } from './tapeRule';
import { recordLooseMoves } from './moveRecorder';

/**
 * For keeps: a stuck-down piece (its glue is not 'none') cannot be moved. Its transform is put back (its other edits stay),
 * and the tug warning is raised (state/mode.ts; the status bar shows it). Removal is not a move and still works.
 * The same project object comes back when nothing was refused.
 */
function lockForKeeps(prev: Project, next: Project): Project {
  if (storedMode(prev) !== 'keeps' || prev.layers === next.layers) return next;
  const after = new Map(next.layers.map((l) => [l.id, l] as const));
  let refused = false;
  const layers = next.layers.map((n) => {
    const l = prev.layers.find((x) => x.id === n.id);
    if (!l || l === n || (l.kind !== 'image' && l.kind !== 'text' && l.kind !== 'shape')) return n;
    if (!liftedBy(l, after.get(l.id)) || resolveLook(prev, l).glue.type === 'none' || slid(l, n)) return n;
    refused = true;
    const back = { ...n, transform: l.transform };
    // nothing else changed: the very layer the card had (so a refused move is a true no-op the store can skip)
    const same = (Object.keys(back) as (keyof typeof back)[]).every((k) => back[k] === (l as typeof back)[k]) && Object.keys(l).length === Object.keys(back).length;
    return same ? l : back;
  });
  if (!refused) return next;
  reportTug();
  const unchanged = layers.length === prev.layers.length && layers.every((x, i) => x === prev.layers[i]);
  return { ...next, layers: unchanged ? prev.layers : layers };
}

/** Seconds since a piece was glued (undefined when unknown: its glue counts as set). */
const ageOf = (l: { gluedAt?: number }, now: number): number | undefined =>
  typeof l.gluedAt === 'number' && Number.isFinite(l.gluedAt) ? Math.max(0, (now - l.gluedAt) / 1000) : undefined;

/** The marks the edit prev -> next leaves (no list when none). */
export function peelsOfEdit(prev: Project, next: Project, continuing = false, now: number = Date.now()): PeelMark[] {
  if (continuing || prev.layers === next.layers) return [];
  // Dry fit (DOC-084): every piece behaves as loose, so a move never leaves a mark (nothing is deleted; the data is just not made)
  if (storedMode(prev) === 'dry-fit') return [];
  const after = new Map(next.layers.map((l) => [l.id, l] as const));
  const out: PeelMark[] = [];
  for (const l of prev.layers) {
    const n = after.get(l.id);
    if (n === l) continue;
    if (l.kind !== 'image' && l.kind !== 'text' && l.kind !== 'shape') continue;
    if (isWindow(l) || isBehind(l)) continue; // (a hole, or on the back: nothing comes off the front)
    if (!liftedBy(l, n) || slid(l, n)) continue;
    const look = resolveLook(prev, l);
    if (look.glue.type === 'none') continue;
    const fp = pieceFootprint(l, prev.canvas.dpi);
    if (!fp) continue;
    const event = (prev.peels?.length ?? 0) + out.length;
    const { skill } = look.cut; // (the ladder value, as peelMarksFor wants it)
    const args = { layerId: l.id, glue: look.glue.type, skill, paper: getPaperType(look.paper.type), footprint: fp, seed: l.seed, event, ageSeconds: ageOf(l, now) };
    const own = peelMarksFor(args);
    out.push(...own);
    // taken off for good (not moved, not cut to the clipboard), it may tear: a patch of bare fibres stays where it did
    const torn = !n && !isCut() ? tearOf(prev, l, next.updatedAt) : null;
    if (torn) out.push(tornMark(args, torn));
    // the piece it was stuck to (the nearest stickable piece below it, unless that one moves too) keeps marks where they overlap
    const i = prev.layers.indexOf(l);
    for (let j = i - 1; j >= 0; j--) {
      const under = prev.layers[j];
      if ((under.kind !== 'image' && under.kind !== 'text' && under.kind !== 'shape') || isWindow(under) || isBehind(under)) continue;
      const ufp = pieceFootprint(under, prev.canvas.dpi);
      if (!ufp) continue;
      const hit = beneathMarks(own, under.id, ufp);
      if (!hit.length) continue; // not under this one: look further down
      if (liftedBy(under, after.get(under.id))) break; // it leaves with it
      out.push(...hit);
      break;
    }
  }
  return out;
}

/** `next` with the marks of the edit added (the same object when it leaves none). */
export function withPeels(prev: Project, next: Project, continuing = false): Project {
  if (lettingGo()) return next; // (it came off by itself)
  next = holdByTape(prev, next); // taped pieces stay, or take their tape along (state/tapeRule.ts)
  next = lockForKeeps(prev, next);
  next = layTape(prev, next);
  recordLooseMoves(prev, next, continuing); // loose pieces' moves, for 'as if glued all along' (state/moveRecorder.ts)
  const add = [...peelsOfEdit(prev, next, continuing), ...tapeMarksOfEdit(prev, next, continuing)];
  if (!add.length) return next;
  return { ...next, peels: capPeels([...(next.peels ?? []), ...add]) };
}
