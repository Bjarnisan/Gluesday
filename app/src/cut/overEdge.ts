/**
 * Does the card's edge cut anything off this piece? Unlike `reachesEdge` (model/cardShapes.ts), which says yes a little early and always
 * on a card with a shape, this looks at the line of the card and at the line of the piece. Asked for the line under the card
 * (project/newestLook.ts), which must not promise a change where there is none. Pure.
 */
import { distanceTo } from '../geometry/cutAway';
import { bounds, pointInRing, type Ring } from '../geometry/polygon';
import { pieceBox, reachesEdge } from '../model/cardShapes';
import type { ID, Layer, Project, Vec2 } from '../model/types';
import { cardOutline } from './cardOutline';

/** The cut lines of a piece, card px. Undefined or empty = not known (not cut yet): its box is taken. */
export type PieceLines = (id: ID) => readonly (readonly Vec2[])[] | undefined;

/** Less than this (mm) is not seen, and the distances are no more exact. */
const SEEN_MM = 0.3;
/** Paper that may be left round a piece whose cut line is not known, mm. */
const LEFT_MM = 2;

type Away = (x: number, y: number) => number;
interface Line { rings: Ring[]; away: Away }
const lines = new WeakMap<readonly Ring[], Line>();
const inMm = (rings: readonly (readonly Vec2[])[], mm: number): Ring[] => rings.map((r) => r.map(([x, y]) => [x / mm, y / mm]));

/** The card's line, mm. Null: its edge lies somewhere near the sides of the rectangle, only the shaders know where. */
function lineOf(p: Project, mm: number): Line | null {
  const { widthPx: W, heightPx: H } = p.canvas, own = p.background.shape ? cardOutline(p)?.rings : null;
  if (!own) return p.background.edge === 'clean' ? made([[[0, 0], [W, 0], [W, H], [0, H]]], mm) : null;
  let l = lines.get(own);
  if (!l) lines.set(own, (l = made(own, mm)));
  return l;
}
const made = (rings: readonly Ring[], mm: number): Line => {
  const own = inMm(rings, mm);
  return { rings: own, away: distanceTo(own) };
};

/** Is any point of this line, at least one for every mm of it, one that `yes` says yes to? */
function along(ring: Ring, yes: (x: number, y: number) => boolean): boolean {
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j], [bx, by] = ring[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
    for (let k = 1; k <= n; k++) if (yes(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n)) return true;
  }
  return false;
}

/** `cut`: the lines the pieces are really cut along, where somebody knows them (engine/Engine.ts outlines). */
export function losesAtEdge(p: Project, l: Layer, cut?: PieceLines): boolean {
  if (!p.background.shape && !reachesEdge(p, l)) return false;
  const mm = p.canvas.dpi / 25.4, card = lineOf(p, mm);
  if (!card) return true;
  const known = cut?.(l.id)?.filter((r) => r.length > 2), own = inMm(known?.length ? known : [pieceBox(l, mm, LEFT_MM * mm)], mm);
  if (own.some((r) => along(r, (x, y) => card.away(x, y) > SEEN_MM))) return true;
  // the piece ends on the card all round: it can still lie over a hole in it, or over a notch
  return own.some((r) => {
    const b = bounds([r]);
    let within: Away | null = null;
    const under = (x: number, y: number): boolean => x > b.minX && x < b.maxX && y > b.minY && y < b.maxY && pointInRing(x, y, r) && (within ??= distanceTo([r]))(x, y) < -SEEN_MM;
    return card.rings.some((q) => along(q, under));
  });
}
