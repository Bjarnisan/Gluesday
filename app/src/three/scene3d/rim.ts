/**
 * The edge of a card that is not simply its rectangle (cut/cardOutline.ts), as the scene needs it: world mm, y up. The card's sheet has
 * these outlines, pieces and films end at them, the ground they lie on ends there too. Null = the plain rectangle, which build.ts knows
 * by itself: such a card has the meshes it always had.
 */
import { cardEdgeAt, cardEdgeAtSteps, type FieldAt } from '../../build/cardEdgeAt';
import { cardOutline, type CardOutline } from '../../cut/cardOutline';
import { bothLeaves } from '../../cut/hinge';
import { distanceTo, insideOf, keptInsideSteps, liesWithin } from '../../geometry/cutAway';
import type { Ring } from '../../geometry/polygon';
import { foldSide, type Leaf } from '../../model/cardShapes';
import type { Project } from '../../model/types';
import { mulberry32 } from '../../util/random';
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

/** The white noise the flat view samples (render/resources.ts createNoiseTexture). */
let noise: Uint8Array | null = null;
/** One channel of the flat view's value noise (render/shaders/common.ts vnoise4). */
function vnoise(x: number, y: number, ch: number): number {
  if (!noise) {
    const rnd = mulberry32(0x5eed1234);
    noise = new Uint8Array(256 * 256 * 4);
    for (let i = 0; i < noise.length; i++) noise[i] = Math.floor(rnd() * 256);
  }
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const at = (a: number, b: number): number => noise![4 * (256 * (b & 255) + (a & 255)) + ch] / 255;
  const top = at(i, j) + (at(i + 1, j) - at(i, j)) * su, low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * su;
  return top + (low - top) * sv;
}

/** How far (mm) a deckle or pinking cut lies inside the rectangle at (x, y) mm from the card's middle (shaders/piece.ts cardDisp). */
function cutIn(tool: 'deckle' | 'pinking', x: number, y: number, along: number): number {
  if (tool === 'pinking') return 0.2 + 1.3 * Math.abs(along / 4.2 - Math.floor(along / 4.2) - 0.5) * 2;
  return 0.35 + 0.9 * (vnoise(x / 2 + 3, y / 2 + 3, 1) * 0.6 + vnoise(x / 9.5, y / 9.5, 2) * 0.4) + 0.25 * vnoise(x / 0.65, y / 0.65, 0);
}

const STEP_MM = 0.3;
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
    const ring: Ring = [];
    // the four sides clockwise: `long` runs along the side, `half` is from the middle out to it
    for (const [down, sign, dir, half, long] of [[false, -1, 1, H / 2, W], [true, 1, 1, W / 2, H], [false, 1, -1, H / 2, W], [true, -1, -1, W / 2, H]] as const) {
      const n = Math.ceil(long / STEP_MM);
      for (let i = 0; i < n; i++) {
        let along = dir * ((i / n) * long - long / 2), out = half;
        // (the noise is read at the cut line itself)
        for (let k = 0; k < 3; k++) out = half - cutIn(tool, down ? sign * out : along, down ? along : sign * out, along);
        // at a corner the line stops where the neighbouring side's cut takes over
        const end = (s: number): number => long / 2 - (down ? cutIn(tool, sign * out, s * long / 2, sign * out) : cutIn(tool, s * long / 2, sign * out, sign * out));
        along = Math.min(Math.max(along, -end(-1)), end(1));
        const x = (down ? sign * out : along) + W / 2, y = -((down ? along : sign * out) + H / 2), last = ring[ring.length - 1];
        if (!last || Math.hypot(x - last[0], y - last[1]) > 1e-3) ring.push([x, y]);
      }
    }
    plain.set(key, (r = rimAt(key, [ring])));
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
