/**
 * The edge of a card that is not simply its rectangle (cut/cardOutline.ts), as the scene needs it: world mm, y up. The card's sheet has
 * these outlines, pieces and films end at them, the ground they lie on ends there too. Null = the plain rectangle, which build.ts knows
 * by itself: such a card has the meshes it always had.
 */
import { cardEdgeAt, type FieldAt } from '../../build/cardEdgeAt';
import { cardOutline, type CardOutline } from '../../cut/cardOutline';
import { distanceTo, keptInside, liesWithin } from '../../geometry/cutAway';
import type { Ring } from '../../geometry/polygon';
import type { Project } from '../../model/types';
import type { SheetTear } from './types';

export interface Rim {
  /** Part of a mesh key. */
  key: string;
  rings: Ring[];
  /** Distance to the edge, mm: + on the card. */
  inside(X: number, Y: number): number;
  /** Paper with these outlines, trimmed at the edge; null = it does not reach over. */
  cut(paper: Ring[]): Ring[] | null;
  /** The edge was torn: the lines of the tear. (Megabytes: they are made when the first number is asked for.) */
  tear?: SheetTear;
}

/** Beside the card distances are told this far out, mm: until there paper that sticks out hangs lower and lower. */
const FAR_MM = 60;

function tearOf(o: CardOutline): SheetTear {
  let at: FieldAt | null = null;
  return { mm: 1 / o.pxPerMm, field: (ch, u, v) => (at ??= cardEdgeAt(o))(ch, u * o.pxPerMm, -v * o.pxPerMm) };
}

const made = new WeakMap<CardOutline, Rim>();
export function rimOf(project: Project): Rim | null {
  const o = cardOutline(project);
  if (!o) return null;
  let r = made.get(o);
  if (!r) {
    const rings = o.rings.map((q) => q.map(([x, y]) => [x / o.pxPerMm, -y / o.pxPerMm]) as Ring), away = distanceTo(rings, FAR_MM);
    made.set(o, (r = { key: o.key, rings, inside: (X, Y) => -away(X, Y), cut: (paper) => (liesWithin(paper, rings) ? null : keptInside(rings, paper)), ...(o.torn ? { tear: tearOf(o) } : {}) }));
  }
  return r;
}
