/**
 * The slow part of fire as jobs of plain numbers: what a piece, a craft thing and the card itself look like after it (build/burnPiece.ts), and the
 * marks it leaves (burn/result.ts). The piece workers do them (build/worker/handler.ts); where there are none the page does, in steps. Both
 * run `fireSteps`, so both give the same bits. No DOM, no store. Who asks: burn/ask.ts.
 */
import { bakeCardSteps, bakeStripSteps, burnPartsSteps, burnSpriteSteps, type BurnOpts, type BurntParts, type BurntSprite, type CardBurn, type StripBurn, type ToBurn } from '../build/burnPiece';
import { rasterizeCoverage } from '../geometry/raster';
import type { Ring } from '../geometry/polygon';
import type { BurnMap } from '../model/burn';
import type { CardOutline } from '../cut/cardOutline';
import { beyondSteps, type Beyond } from '../render/burntShape';
import { packMap, type PackedMap } from '../render/shadowMap';
import { marksSteps, openSteps, type MarksAsk, type MarksMade, type OpenAsk, type OpenMade } from './result';
import { singePieceSteps, type ToSinge } from '../three/scene3d/singed';

export type FireAsk =
  | { what: 'piece'; piece: ToBurn; opts: BurnOpts }
  | { what: 'sprite'; sprite: BurntSprite; opts: BurnOpts; burns: boolean }
  /** The card's own burn as pictures of w x h texels (bakeCardBurn). `shape`: its outline in those texels, if it is no rectangle. */
  | { what: 'card'; map: BurnMap; w: number; h: number; texelsPerPx: number; pxPerMm: number; foil: boolean; shape: Ring[] | null }
  /** A strip of paper tape's (bakeStripSteps). */
  | { what: 'strip'; map: BurnMap; own: number[]; pxPerMm: number }
  | { what: 'marks'; marks: MarksAsk }
  /** The open sides of a card that folds, on all of its pages (openSteps). */
  | { what: 'open'; open: OpenAsk }
  /** What fire that took the card's edge means beyond it (render/burntShape.ts). */
  | { what: 'beyond'; map: BurnMap; outline: CardOutline }
  /** The brown along the rim of a piece that was cut out with a flame, in its picture for 3D paper (three/scene3d/singed.ts). */
  | { what: 'singe'; piece: ToSinge }
  /** The map of the shadow of a piece that burnt (render/shadowMap.ts packMap): the workers make it with a piece that is only cut. */
  | { what: 'shadow'; fields: Float32Array; w: number; h: number; pad: number; bend: number };

export interface FireMade {
  piece: BurntParts | 'same' | null;
  sprite: Pick<BurntSprite, 'alb' | 'holes'> | 'same';
  card: CardBurn;
  strip: StripBurn;
  marks: MarksMade;
  open: OpenMade;
  beyond: Beyond;
  shadow: PackedMap;
  singe: Uint8ClampedArray;
}

/** The work itself. `own`: the arrays in `ask` are for this job alone (they were handed over), and may be written in. */
export function* fireSteps(ask: FireAsk, own = false): Generator<void, FireMade[FireAsk['what']]> {
  switch (ask.what) {
    case 'piece':
      return yield* burnPartsSteps(ask.piece, ask.opts, own);
    case 'sprite': {
      const made = yield* burnSpriteSteps(ask.sprite, ask.opts, ask.burns);
      return made === ask.sprite ? 'same' : { alb: made.alb, ...(made.holes ? { holes: made.holes } : {}) };
    }
    case 'card': {
      const paper = ask.shape ? rasterizeCoverage(ask.shape, ask.w, ask.h) : undefined;
      return yield* bakeCardSteps(ask.map, ask.w, ask.h, ask.texelsPerPx, ask.pxPerMm, ask.foil, paper);
    }
    case 'strip':
      return yield* bakeStripSteps(ask.map, ask.own, ask.pxPerMm);
    case 'marks':
      return yield* marksSteps(ask.marks, own);
    case 'open':
      return yield* openSteps(ask.open, own);
    case 'beyond':
      return yield* beyondSteps(ask.map, ask.outline);
    case 'singe':
      return yield* singePieceSteps(ask.piece);
    case 'shadow':
      return packMap(ask.fields, ask.w, ask.h, ask.pad, ask.bend);
  }
}

/** So much is copied between two pauses, bytes: about a millisecond. */
const COPY_BYTES = 1 << 20;

type Numbers = Float32Array | Uint8Array | Uint8ClampedArray | Int32Array;
const isNumbers = (v: unknown): v is Numbers => ArrayBuffer.isView(v);

/**
 * The same with every array of numbers copied, for a worker to keep (the page goes on using its own), and what to hand over. In steps: the
 * pixels of a large piece are tens of megabytes. Lists of lists (outlines) go as they are.
 */
export function* copySteps<T extends object>(ask: T): Generator<void, { copy: T; hand: ArrayBuffer[] }> {
  const hand: ArrayBuffer[] = [];
  const walk = function* (v: unknown): Generator<void, unknown> {
    if (isNumbers(v)) {
      const to = new (v.constructor as new (n: number) => Numbers)(v.length), some = COPY_BYTES / v.BYTES_PER_ELEMENT;
      for (let i = 0; i < v.length; i += some) {
        to.set(v.subarray(i, i + some), i);
        if (v.length > some) yield;
      }
      hand.push(to.buffer as ArrayBuffer);
      return to;
    }
    if (Array.isArray(v)) {
      if (!isNumbers(v[0]) && !isPlain(v[0])) return v;
      const to: unknown[] = [];
      for (const e of v) to.push(yield* walk(e));
      return to;
    }
    if (!isPlain(v)) return v;
    const to: Record<string, unknown> = {};
    for (const [k, e] of Object.entries(v)) to[k] = yield* walk(e);
    return to;
  };
  return { copy: (yield* walk(ask)) as T, hand };
}
const isPlain = (v: unknown): v is object => !!v && typeof v === 'object' && !Array.isArray(v) && !isNumbers(v);

/** The arrays of numbers in what a worker made: they go back to the page without a copy. */
export function buffersIn(v: unknown, out = new Set<ArrayBuffer>()): Set<ArrayBuffer> {
  if (isNumbers(v)) out.add(v.buffer as ArrayBuffer);
  else if (Array.isArray(v)) {
    if (isNumbers(v[0]) || isPlain(v[0])) for (const e of v) buffersIn(e, out);
  } else if (isPlain(v)) for (const e of Object.values(v)) buffersIn(e, out);
  return out;
}
