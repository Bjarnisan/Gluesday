/**
 * Tape holds (model/tapeHold.ts), in the edit path: every edit goes through here (state/peel.ts withPeels), so the mouse,
 * the arrow keys, the number fields, Arrange and groups all behave the same, and it is all one undo step.
 *
 *  - Taped pieces and their strips move together.
 *  - While a strip that reaches the card stays where it is, they do not move at all ("a tug"), in all three answers to
 *    "Moving a stuck piece": tape holds until it is lifted (owner).
 *  - A strip that is moved or removed lets go, leaving the mark peeled tape leaves (by skill and paper).
 */
import { groupIndex } from '../model/groups';
import { resolveLook } from '../model/look';
import { getPaperType } from '../model/papers';
import { liftedBy, tapeLiftMarks } from '../model/peelMarks';
import { holdsOf, measureHolds, pieceRingsMm, tapedSets, type Outlines } from '../model/tapeHold';
import type { ID, Layer, PeelMark, Project, TapeLayer } from '../model/types';
import { reportTug, storedMode } from './mode';
import { tapedMap } from './tapedMap';

/** The piece is somewhere else (any distance at all: a slow drag must not creep), or was lifted by a turn, flip or resize. */
function moved(prev: Layer, next: Layer): boolean {
  const a = prev.transform, b = next.transform;
  return a !== b && (a.x !== b.x || a.y !== b.y || a.rotation !== b.rotation || liftedBy(prev, next));
}

const relaid = (a: TapeLayer, b: TapeLayer): boolean => {
  const s = a.transform, t = b.transform;
  return s.x !== t.x || s.y !== t.y || s.rotation !== t.rotation || s.scale !== t.scale || s.flipX !== t.flipX || s.aspect !== t.aspect || a.lengthMm !== b.lengthMm || a.widthMm !== b.widthMm;
};

/** `layer` with the place (and, for a strip, the size) `from` had; `from` itself when that was all that differed. */
function putBack(from: Layer, layer: Layer): Layer {
  if (layer === from) return from;
  const back = { ...layer, transform: from.transform } as Layer;
  if (back.kind === 'tape' && from.kind === 'tape') Object.assign(back, { lengthMm: from.lengthMm, widthMm: from.widthMm });
  const keys = Object.keys(back) as (keyof Layer)[];
  return keys.length === Object.keys(from).length && keys.every((k) => back[k] === from[k]) ? from : back;
}

/** Holds the taped pieces, or takes the rest of their set along. The same project object when tape had no say. */
export function holdByTape(prev: Project, next: Project): Project {
  if (prev.layers === next.layers) return next;
  // (nothing that tape holds was touched, as in most edits: it has no say. Looked at place by place: a piece that is the same object did not move)
  const taped = tapedMap(prev);
  if (!taped.size || !prev.layers.some((l, i) => next.layers[i] !== l && taped.has(l.id))) return next;
  const sets = tapedSets(prev);
  const mode = storedMode(prev);
  const gi = groupIndex(prev);
  const after = new Map(next.layers.map((l) => [l.id, l] as const));
  const changed = new Map<ID, Layer>();
  const tugged: ID[] = [];
  let glued = false;
  for (const set of sets) {
    const lead = set.pieces.find((p) => after.has(p.id) && moved(p, after.get(p.id)!));
    if (!lead) continue;
    const members: Layer[] = [...set.pieces, ...set.tapes].filter((l) => after.has(l.id));
    // a strip that stays on the card holds; one that this edit moves or removes has been lifted
    const holding = set.anchors.filter((t) => {
      const n = after.get(t.id);
      return n?.kind === 'tape' && !relaid(t, n);
    });
    const stuckByGlue = mode === 'keeps' && set.pieces.some((p) => resolveLook(prev, p).glue.type !== 'none');
    const locked = members.some((l) => gi.locked(l));
    if (locked || holding.length || stuckByGlue) {
      for (const m of members) changed.set(m.id, putBack(m, after.get(m.id)!));
      // a group does not come apart: what was being moved with a held piece of it stays too
      const top = (id: ID): ID | undefined => gi.ancestors(id).at(-1);
      const groups = new Set(set.pieces.flatMap((p) => top(p.id) ?? []));
      for (const l of prev.layers) {
        const g = top(l.id), n = after.get(l.id);
        if (g !== undefined && groups.has(g) && n && moved(l, n)) changed.set(l.id, putBack(l, n));
      }
      if (holding.length && !locked) tugged.push(...holding.map((t) => t.id));
      else glued = true;
      continue;
    }
    // the rest comes along: moved and turned the way the leading piece was
    const a = lead.transform, b = after.get(lead.id)!.transform;
    const turn = b.rotation - a.rotation, c = Math.cos(turn), s = Math.sin(turn);
    for (const m of members) {
      const n = after.get(m.id)!;
      if (n.transform !== m.transform && (n.transform.x !== m.transform.x || n.transform.y !== m.transform.y || n.transform.rotation !== m.transform.rotation)) continue;
      const dx = m.transform.x - a.x, dy = m.transform.y - a.y;
      const x = b.x + dx * c - dy * s, y = b.y + dx * s + dy * c, rotation = m.transform.rotation + turn;
      if (x !== n.transform.x || y !== n.transform.y || rotation !== n.transform.rotation) changed.set(m.id, { ...n, transform: { ...n.transform, x, y, rotation } });
    }
  }
  if (tugged.length) reportTug(tugged);
  else if (glued) reportTug();
  if (!changed.size) return next;
  const layers = next.layers.map((l) => changed.get(l.id) ?? l);
  const same = layers.length === prev.layers.length && layers.every((x, i) => x === prev.layers[i]);
  return { ...next, layers: same ? prev.layers : layers };
}

/** The strip and everything it holds moved as one: it was never lifted, so it holds the same. */
function rigid(a: TapeLayer, b: TapeLayer, ids: readonly ID[], was: ReadonlyMap<ID, Layer>, now: ReadonlyMap<ID, Layer>): boolean {
  if (!ids.length || a.lengthMm !== b.lengthMm || a.widthMm !== b.widthMm || a.transform.scale !== b.transform.scale) return false;
  const turn = b.transform.rotation - a.transform.rotation, c = Math.cos(turn), s = Math.sin(turn);
  return ids.every((id) => {
    const p = was.get(id)?.transform, q = now.get(id)?.transform;
    if (!p || !q) return false;
    const dx = p.x - a.transform.x, dy = p.y - a.transform.y;
    return Math.abs(q.rotation - p.rotation - turn) < 1e-6 && Math.hypot(b.transform.x + dx * c - dy * s - q.x, b.transform.y + dx * s + dy * c - q.y) < 0.5;
  });
}

/** Writes on every strip that was just laid, or moved, what it holds where it lies now. */
export function layTape(prev: Project, next: Project): Project {
  // (every strip lies where it lay and says what it holds: nothing to write)
  if (prev.layers === next.layers || !next.layers.some((l, i) => l.kind === 'tape' && (!l.holds || prev.layers[i] !== l))) return next;
  const was = new Map(prev.layers.map((l) => [l.id, l] as const));
  const now = new Map(next.layers.map((l) => [l.id, l] as const));
  let touched = false;
  const outlines: Outlines = new Map();
  const layers = next.layers.map((l) => {
    if (l.kind !== 'tape') return l;
    const p = was.get(l.id);
    if (l.holds && p?.kind === 'tape' && !relaid(p, l)) return l;
    touched = true;
    if (p?.kind === 'tape') {
      // (a strip carried along with its pieces does not pick up what it passes over)
      const holds = holdsOf(prev, p);
      if (rigid(p, l, holds.ids, was, now)) return { ...l, holds };
    }
    return { ...l, holds: measureHolds(next, l, outlines) };
  });
  return touched ? { ...next, layers } : next;
}

/** The marks left by strips this edit pulled off the card (none while moving leaves no mark). */
export function tapeMarksOfEdit(prev: Project, next: Project, continuing: boolean): PeelMark[] {
  if (continuing || prev.layers === next.layers || storedMode(prev) === 'dry-fit') return [];
  const after = new Map(next.layers.map((l) => [l.id, l] as const));
  const k = 25.4 / Math.max(1, prev.canvas.dpi);
  const out: PeelMark[] = [];
  for (const l of prev.layers) {
    if (l.kind !== 'tape' || !holdsOf(prev, l).card) continue;
    const n = after.get(l.id);
    if (n === l || (n?.kind === 'tape' && !relaid(l, n))) continue;
    const held = holdsOf(prev, l).ids;
    out.push(
      ...tapeLiftMarks({
        over: prev.layers.filter((x) => held.includes(x.id)).flatMap((x) => pieceRingsMm(x, prev.canvas.dpi) ?? []),
        layerId: l.id,
        x: l.transform.x * k,
        y: l.transform.y * k,
        rotation: l.transform.rotation,
        lengthMm: l.lengthMm * l.transform.scale,
        widthMm: l.widthMm * l.transform.scale,
        skill: l.laid?.skill ?? 0.5,
        paper: getPaperType(prev.background?.paper?.type),
        seed: l.seed,
        event: (prev.peels?.length ?? 0) + out.length,
      }),
    );
  }
  return out;
}
