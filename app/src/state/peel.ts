/**
 * Peel marks in the edit path (DOC-079..139, first slice): when an edit moves, turns, flips, resizes beyond the free band or
 * removes a GLUED piece, the card keeps the marks it left (model/peelMarks.ts). Loose pieces change nothing.
 *
 * Does not import the store (the store calls it from updateProject, after the edit, on plain objects): the marks join the
 * very same project update, so the move and its marks are ONE undo step. A run of coalesced edits (a drag, a slider pulled
 * along) is judged as a whole, from the card as the run found it: each piece gets its marks once, where it lay at the start,
 * as soon as the run has lifted it. A resize that comes back inside the free band before the run ends takes them back.
 */
import { handSkill } from '../model/tasks';
import { isBehind, isWindow } from '../model/candle';
import { getPaperType } from '../model/papers';
import { resolveLook } from '../model/look';
import { beneathMarks, capPeels, liftedBy, peelMarksFor, pieceFootprint, tornMark } from '../model/peelMarks';
import { isSewnThing, sewnThingMarks } from '../craftbox/sewn';
import type { ID, Layer, PeelMark, Project } from '../model/types';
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
    if (!l || l === n || (l.kind !== 'image' && l.kind !== 'text' && l.kind !== 'shape' && !isSewnThing(l))) return n;
    if (!liftedBy(l, after.get(l.id)) || (l.kind !== 'craft' && resolveLook(prev, l).glue.type === 'none') || slid(l, n)) return n;
    refused = true;
    const back = { ...n, transform: l.transform, ...(l.cutScale === undefined ? {} : { cutScale: l.cutScale }) };
    if (l.cutScale === undefined) delete back.cutScale;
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

/**
 * The marks the edit prev -> next leaves (no list when none). `done`: pieces to pass over; `onPiece` hears which marks each
 * lifted piece left (those on the piece beneath it among them).
 */
export function peelsOfEdit(prev: Project, next: Project, continuing = false, now: number = Date.now(), done?: ReadonlyMap<ID, unknown>, onPiece?: (id: ID, marks: PeelMark[]) => void): PeelMark[] {
  if (continuing || prev.layers === next.layers) return [];
  // Dry fit (DOC-084): every piece behaves as loose, so a move never leaves a mark (nothing is deleted; the data is just not made)
  if (storedMode(prev) === 'dry-fit') return [];
  const after = new Map(next.layers.map((l) => [l.id, l] as const));
  const out: PeelMark[] = [];
  for (const l of prev.layers) {
    const n = after.get(l.id);
    if (n === l || done?.has(l.id)) continue;
    const from = out.length;
    // thread sewn into the card (a line, a word, a button): cut to move it, and the holes stay
    if (isSewnThing(l)) {
      if (liftedBy(l, n)) out.push(...sewnThingMarks(prev, l, (prev.peels?.length ?? 0) + out.length));
      if (out.length > from) onPiece?.(l.id, out.slice(from));
      continue;
    }
    if (l.kind !== 'image' && l.kind !== 'text' && l.kind !== 'shape') continue;
    if (isWindow(l) || isBehind(l)) continue; // (a hole, or on the back: nothing comes off the front)
    const look = resolveLook(prev, l);
    // (another holding method on a sewn piece: its thread is cut where it lies)
    const unsewn = look.glue.type === 'stitched' && n !== undefined && resolveLook(next, n).glue.type !== 'stitched';
    if (!unsewn && (!liftedBy(l, n) || slid(l, n))) continue;
    if (look.glue.type === 'none') continue;
    const fp = pieceFootprint(l, prev.canvas.dpi);
    if (!fp) continue;
    const event = (prev.peels?.length ?? 0) + out.length;
    const skill = handSkill(look, 'tidiness'); // (a ladder value; the tidiness level where the card gives one)
    const args = { layerId: l.id, glue: look.glue.type, stitch: look.glue.stitch, skill, paper: getPaperType(look.paper.type), footprint: fp, seed: l.seed, event, ageSeconds: ageOf(l, now) };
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
    if (out.length > from) onPiece?.(l.id, out.slice(from));
  }
  return out;
}

/** The run of edits that makes one undo step: the card it started from, and the marks it has left so far, piece by piece. */
let run: { start: Project; made: Map<ID, { marks: PeelMark[]; bySize: boolean }> } | null = null;

const sameSize = (a: Layer, b: Layer): boolean => a.transform.scale === b.transform.scale && (a.transform.aspect ?? 1) === (b.transform.aspect ?? 1);

/** What this tick adds to the pieces' peel marks, and what it takes back. */
function marksOfRun(prev: Project, next: Project, continuing: boolean): { add: PeelMark[]; gone: ReadonlySet<PeelMark> } {
  if (!continuing || !run || run.start.id !== next.id) run = { start: prev, made: new Map() };
  const { start, made } = run;
  const gone = new Set<PeelMark>();
  const after = new Map(next.layers.map((l) => [l.id, l] as const));
  if (made.size) {
    for (const l of start.layers) {
      const m = made.get(l.id), n = after.get(l.id);
      if (!m) continue;
      if (m.bySize && n && !liftedBy(l, n)) {
        // back inside the free band: nothing was cut again, so nothing came off
        m.marks.forEach((x) => gone.add(x));
        made.delete(l.id);
      } else if (!n || sameSize(l, n)) m.bySize = false;
    }
  }
  const add = peelsOfEdit(start, next, false, Date.now(), made, (id, marks) => {
    const l = start.layers.find((x) => x.id === id)!, n = after.get(id);
    made.set(id, { marks, bySize: !!n && !sameSize(l, n) });
  });
  return { add, gone };
}

/** A piece whose thread was cut for good keeps its needle holes (not in a dry fit, which leaves no trace). */
function keepHoles(prev: Project, next: Project): Project {
  if (prev.layers === next.layers || storedMode(prev) === 'dry-fit') return next;
  let changed = false;
  const layers = next.layers.map((n, i) => {
    // (the same piece at the same place in the list: only what an edit touched is looked at)
    if (prev.layers[i] === n || n.pricked || (n.kind !== 'image' && n.kind !== 'text' && n.kind !== 'shape')) return n;
    const l = prev.layers.find((x) => x.id === n.id);
    if (!l || l === n || resolveLook(prev, l).glue.type !== 'stitched' || resolveLook(next, n).glue.type === 'stitched') return n;
    changed = true;
    return { ...n, pricked: true as const };
  });
  return changed ? { ...next, layers } : next;
}

/** `next` with the marks of the edit added (the same object when it leaves none). */
export function withPeels(prev: Project, next: Project, continuing = false): Project {
  if (lettingGo()) return next; // (it came off by itself)
  next = holdByTape(prev, next); // taped pieces stay, or take their tape along (state/tapeRule.ts)
  next = lockForKeeps(prev, next);
  next = layTape(prev, next);
  recordLooseMoves(prev, next, continuing); // loose pieces' moves, for 'as if glued all along' (state/moveRecorder.ts)
  const own = marksOfRun(prev, next, continuing);
  const add = [...own.add, ...tapeMarksOfEdit(prev, next, continuing)];
  next = keepHoles(prev, next);
  if (!add.length && !own.gone.size) return next;
  const peels = capPeels([...(next.peels ?? []).filter((m) => !own.gone.has(m)), ...add]);
  if (peels.length) return { ...next, peels };
  const bare = { ...next };
  delete bare.peels;
  return bare;
}
