/**
 * The two holes a pipe cleaner handle goes down through (RND-228), as the store calls it: `withHandleHoles(prev, next)` inside `updateProject`, so
 * that they are made in the same undo step as what asked for them.
 *
 *  - Where a foot of it stands on the card there is a hole, in the card and in every piece under it there. One that a hand made within REACH_MM of
 *    the foot is used: the foot goes to it. Else one is made, and belongs to the handle (PipeHandle.holes).
 *  - Those go where the handle goes: moved, turned or taken off, its old ones are paper again. A copy gets its own. What a hand made stays.
 *  - A foot beside the card has no hole: that leg only stands there. Where the paper is burnt away the hole lies in what is gone, and is not seen.
 *  - While a hand drags it the old holes stay where they are; the new ones come when it lets go (Viewport.tsx, settleHandles).
 */
import { produce } from 'immer';
import { craftSkill, feetOf, offCardPx, onCardPx } from '../craftbox/model';
import { cardOutline } from '../cut/cardOutline';
import { pointInRings } from '../geometry/polygon';
import { pokeThrough, type Sheet } from '../holes/make';
import { HOLE_FORM } from '../model/newMarks';
import { allLayers } from '../model/pages';
import type { Poke, Pokes } from '../model/pokes';
import type { CraftLayer, Layer, Project, Vec2 } from '../model/types';
import { pxPerMm } from '../model/units';
import { hashSeed } from '../util/random';

/** A hole no further from a foot than this is taken for it, when a pipe cleaner can go through it (as wide as this at least), mm. */
const REACH_MM = 4, WIDE_MM = 3;
/** A foot is in its hole when they are as near as this, mm. */
const IN_MM = 0.06;

/** What lies on the card and can have a hole in it, from the lowest up. The app says (ui/viewport/holeTool.ts); without it only the card gets holes. */
let sheetsOf: (p: Project) => Sheet[] = () => [];
export const setHoleSheets = (fn: (p: Project) => Sheet[]): void => void (sheetsOf = fn);

const isHandle = (l: Layer): l is CraftLayer & { handle: NonNullable<CraftLayer['handle']> } => l.kind === 'craft' && !!l.handle;
const cardRings = (p: Project): Vec2[][] => cardOutline(p)?.rings ?? [[[0, 0], [p.canvas.widthPx, 0], [p.canvas.widthPx, p.canvas.heightPx], [0, p.canvas.heightPx]]];

/** The holes made for the handles of this card, whatever page those are on. */
function ownHoles(p: Project): Set<number> {
  const out = new Set<number>();
  for (const l of allLayers(p)) if (isHandle(l)) for (const n of l.handle.holes ?? []) out.add(n);
  return out;
}

const without = (list: Pokes | undefined, gone: ReadonlySet<number>): Pokes | undefined => {
  if (!list?.list.some((q) => gone.has(q.n))) return list;
  const left = list.list.filter((q) => !gone.has(q.n));
  return left.length ? { v: 1, list: left } : undefined;
};

/** Paper made whole again where these holes were, in the card, on the other face of the leaf, and in every piece. */
function closed(p: Project, gone: ReadonlySet<number>): Project {
  if (!gone.size) return p;
  const mend = (t: { pokes?: Pokes }): void => {
    const next = without(t.pokes, gone);
    if (next === t.pokes) return;
    if (next) t.pokes = next;
    else delete t.pokes;
  };
  return produce(p, (d) => {
    mend(d);
    for (const l of allLayers(d)) mend(l);
    for (const c of Object.values(d.opening?.parked ?? {})) mend(c as { pokes?: Pokes });
  });
}

/** The card with every handle's feet in holes. The same object when nothing had to be done. `before`: the card as it was, for handles that are gone. */
export function withHandleHoles(before: Project | null, given: Project): Project {
  const here = given.layers.filter(isHandle), had = before && before !== given ? ownHoles(before) : new Set<number>();
  if (!here.length && !had.size) return given;
  const k = pxPerMm(given.canvas.dpi), rings = cardRings(given), feet = (l: CraftLayer): Vec2[] => feetOf(l).map((q) => onCardPx(l, q));
  const at = (list: readonly Poke[], [x, y]: Vec2, mm: number): Poke | undefined => {
    let best: Poke | undefined, far = mm * k;
    for (const q of list) { const d = Math.hypot(q.x - x, q.y - y); if (d <= far) (far = d), (best = q); }
    return best;
  };
  const inPlace = here.map((l) => feet(l).map((f) => at(given.pokes?.list ?? [], f, IN_MM)?.n));
  // (whose holes are still in use: also those of handles on the pages that are not open)
  const now = ownHoles(given), kept = new Set(inPlace.flat());
  for (const l of allLayers(given)) if (isHandle(l) && !here.includes(l)) for (const n of l.handle.holes ?? []) kept.add(n);
  const gone = new Set([...had, ...now].filter((n) => !kept.has(n)));
  let p = closed(given, gone);
  for (const [i, h] of here.entries()) {
    const spots = feet(h), own = new Set(h.handle.holes ?? []), holes: number[] = [], path = feetOf(h).map((q) => q) as [Vec2, Vec2];
    let moved = false;
    for (const [e, spot] of spots.entries()) {
      const there = inPlace[i][e];
      if (there !== undefined) {
        if (own.has(there)) holes.push(there);
        continue;
      }
      const near = at((p.pokes?.list ?? []).filter((q) => q.d >= WIDE_MM && !now.has(q.n)), spot, REACH_MM);
      if (near) {
        path[e] = offCardPx(h, [near.x, near.y]);
        moved = true;
        continue;
      }
      if (!pointInRings(spot[0], spot[1], rings)) continue;
      const poke = holeFor(h, craftSkill(given, h), spot, e), order = p.layers.findIndex((l) => l.id === h.id), under = new Set(p.layers.slice(0, order).map((l) => l.id));
      const { project, made } = pokeThrough(p, [poke], sheetsOf(p).filter((s) => under.has(s.id)), rings);
      if (!made) continue;
      p = project;
      holes.push(poke.n);
    }
    const same = holes.length === own.size && holes.every((n) => own.has(n));
    if (same && !moved) continue;
    p = produce(p, (d) => {
      const l = d.layers.find((q) => q.id === h.id) as CraftLayer;
      const { holes: _, ...rest } = l.handle!;
      l.handle = { ...rest, ...(holes.length ? { holes } : {}) };
      if (moved) l.path = l.path!.length > 2 ? [path[0], ...l.path!.slice(1, -1), path[1]] : path;
    });
  }
  return p;
}

/** The hole a hand makes for it: punched, and as wide as the pipe cleaner; a small child pushes a pencil through. */
function holeFor(l: CraftLayer, skill: number, [x, y]: Vec2, foot: number): Poke {
  const pencil = skill < 0.2, wide = l.sizeMm * Math.abs(l.transform.scale);
  const d = pencil ? 5 : Math.min(9, Math.max(6, wide));
  return { x: Math.round(100 * x) / 100, y: Math.round(100 * y) / 100, d, t: pencil ? 'pencil' : 'punch', s: skill, n: hashSeed(l.id, foot, Math.round(x), Math.round(y)) >>> 0, f: HOLE_FORM };
}

/** Is a foot of a handle not in its hole (a hand has just put it down)? */
export const unsettled = (p: Project): boolean => p.layers.some(isHandle) && withHandleHoles(null, p) !== p;

/** Writes what withHandleHoles changed into the store's draft, and nothing else: for the end of a drag. */
export function settleInto(d: Project, from: Project): void {
  const copy = (to: { pokes?: Pokes }, q: { pokes?: Pokes }): void => { if (q.pokes) to.pokes = q.pokes; else delete to.pokes; };
  copy(d, from);
  if (from.opening) d.opening = from.opening;
  const by = new Map(from.layers.map((l) => [l.id, l]));
  for (const l of d.layers) {
    const q = by.get(l.id);
    if (!q) continue;
    copy(l, q);
    if (l.kind === 'craft' && isHandle(q)) (l.handle = q.handle), (l.path = q.path);
  }
}
