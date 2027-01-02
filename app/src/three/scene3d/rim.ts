/**
 * The edge of a card that is not simply its rectangle (cut/cardOutline.ts), as the scene needs it: world mm, y up. The card's sheet has
 * these outlines, pieces and films end at them, the ground they lie on ends there too. Null = the plain rectangle, which build.ts knows
 * by itself: such a card has the meshes it always had.
 */
import { cardEdgeAt, cardEdgeAtSteps, type FieldAt } from '../../build/cardEdgeAt';
import { cardOutline, type CardOutline } from '../../cut/cardOutline';
import { bothLeaves, spanned } from '../../cut/hinge';
import { snippedRect } from '../../cut/snippedRect';
import { distanceTo, insideOf, keptInsideSteps, liesWithin } from '../../geometry/cutAway';
import type { Ring } from '../../geometry/polygon';
import { foldSide, type Leaf } from '../../model/cardShapes';
import type { Project } from '../../model/types';
import type { SheetTear } from './types';

export interface Rim {
  /** Part of a mesh key. */
  key: string;
  rings: Ring[];
  /** Distance to the edge, mm: + on the card. */
  inside(X: number, Y: number): number;
  /** Makes ready what inside() needs, in small parts; `tear`: and the lines of the tear. */
  soon(tear: boolean): Generator<void, void>;
  /** Paper with these outlines, trimmed at the edge, in small parts; null = it does not reach over. */
  cut(paper: Ring[]): Generator<void, Ring[] | null>;
  /** The edge was torn: the lines of the tear. (Megabytes: they are made when the first number is asked for.) */
  tear?: SheetTear;
}

/** Beside the card distances are told this far out, mm: until there paper that sticks out hangs lower and lower. */
const FAR_MM = 60;

function tearOf(o: CardOutline): SheetTear {
  let at: FieldAt | null = null;
  return { mm: 1 / o.pxPerMm, field: (ch, u, v) => (at ??= cardEdgeAt(o))(ch, u * o.pxPerMm, -v * o.pxPerMm) };
}

/** A rim from outlines in mm (y up). */
function rimAt(key: string, rings: Ring[], tear?: SheetTear, tearSoon?: () => Iterable<void>): Rim {
  const away = distanceTo(rings, FAR_MM);
  let within: ReturnType<typeof insideOf> | undefined;
  return { key, rings, *soon(tear) {
    yield* away.soon();
    if (tear) yield* tearSoon?.() ?? [];
  }, inside: (X, Y) => -away(X, Y), *cut(paper) {
    if (liesWithin(paper, rings, (within ??= insideOf(rings)))) return null;
    yield;
    return yield* keptInsideSteps(rings, paper);
  }, ...(tear ? { tear } : {}) };
}

/** A rim as plain numbers, for a worker (apart.ts). */
export interface PackedRim { key: string; rings: Float64Array[] }
const packed = new WeakMap<Rim, PackedRim>();
export function packRim(r: Rim): PackedRim {
  let p = packed.get(r);
  if (!p) packed.set(r, (p = { key: r.key, rings: r.rings.map((q) => Float64Array.from(q.flat())) }));
  return p;
}
/** ... and there: the same edge, kept from one sheet to the next. */
let here: Rim | null = null;
export function unpackRim({ key, rings }: PackedRim): Rim {
  if (here?.key !== key) here = rimAt(key, rings.map((q) => Array.from({ length: q.length / 2 }, (_, i) => [q[2 * i], q[2 * i + 1]]) as Ring));
  return here!;
}

const plain = new Map<string, Rim>();
/**
 * A rectangular card cut with deckle or pinking scissors, on cards made since the chosen edge is always seen (Project.edgeSeen):
 * the line the flat view draws. (Older cards keep the straight sheet they were drawn with here.)
 */
function cutRim(p: Project): Rim | null {
  const tool = p.background.edge;
  if (!p.edgeSeen || p.background.shape || (tool !== 'deckle' && tool !== 'pinking')) return null;
  const ppm = p.canvas.dpi / 25.4, W = p.canvas.widthPx / ppm, H = p.canvas.heightPx / ppm, key = `cut|${tool}|${W}|${H}`;
  let r = plain.get(key);
  if (!r) {
    plain.set(key, (r = rimAt(key, [snippedRect(tool, W, H)])));
  }
  return r;
}

const wide = new WeakMap<Rim, { at: string; rim: Rim }>();
/** The edge of both leaves of a card that opens, as one (cut/hinge.ts), seen from the page whose edge is `rim` (W x H mm): there ends what lies over the fold. */
export function wideRim(rim: Rim, leaf: Leaf, W: number, H: number): Rim {
  const side = foldSide(leaf), at = `${side}|${W}|${H}`, had = wide.get(rim);
  if (had?.at === at) return had.rim;
  const down = (q: Ring): Ring => q.map(([x, y]) => [x, -y]), r = rimAt(`${rim.key}|both ${at}`, bothLeaves(rim.rings.map(down), leaf, W, H).map(down));
  wide.set(rim, { at, rim: r });
  return r;
}

const gaps = new WeakMap<Rim, { at: string; rim: Rim }>();
/** ... and with the gap between the leaves filled in: there ends what is whole from leaf to leaf (cardShapes.ts asPage). */
export function gapRim(rim: Rim, leaf: Leaf, W: number, H: number): Rim {
  const at = `${foldSide(leaf)}|${W}|${H}`, had = gaps.get(rim);
  if (had?.at === at) return had.rim;
  const down = (q: Ring): Ring => q.map(([x, y]) => [x, -y]), r = wideRim(rimAt(`${rim.key}|gap`, spanned(rim.rings.map(down), leaf, W, H, 1).map(down)), leaf, W, H);
  gaps.set(rim, { at, rim: r });
  return r;
}

const made = new WeakMap<CardOutline, Rim>();
export function rimOf(project: Project): Rim | null {
  const o = cardOutline(project);
  if (!o) return cutRim(project);
  let r = made.get(o);
  if (!r) {
    const rings = o.rings.map((q) => q.map(([x, y]) => [x / o.pxPerMm, -y / o.pxPerMm]) as Ring);
    made.set(o, (r = rimAt(o.key, rings, o.torn ? tearOf(o) : undefined, () => (o.torn ? cardEdgeAtSteps(o) : [].values()))));
  }
  return r;
}
