/**
 * The torn edge of the card in numbers: what render/shaders/cardTear.ts reads on the graphics card, from the same picture
 * (cardEdgeField.ts), so a mode that builds the card as a sheet has the very tear that Standard draws.
 */
import type { CardOutline } from '../cut/cardOutline';
import { finish } from '../util/steps';
import { cardEdgeFieldSteps, type CardEdgeField } from './cardEdgeField';

/** Channels as in a torn piece's fields (types.ts BuiltPiece.fields): 0 distance to the outline, 1 the end of the printed skin, 2 back skin missing. x, y and distances in card px. */
export type FieldAt = (ch: number, x: number, y: number) => number;

const made = new WeakMap<CardOutline, FieldAt>();
/** (one per outline: cardOutline hands out the same object while the card is the same, and the field takes a while) */
export function cardEdgeAt(o: CardOutline): FieldAt {
  return made.get(o) ?? finish(cardEdgeAtSteps(o));
}
/** cardEdgeAt() in small parts, for whoever will ask it soon and has a page to keep alive. */
export function* cardEdgeAtSteps(o: CardOutline): Generator<void, FieldAt> {
  let at = made.get(o);
  if (!at) made.set(o, (at = edgeAt(o, yield* cardEdgeFieldSteps(o))));
  return at;
}

/** Has it been made? */
export const cardEdgeKnown = (o: CardOutline): boolean => made.has(o);

function edgeAt(o: CardOutline, f: CardEdgeField): FieldAt {
  const { widthPx: W, heightPx: H, pxPerMm: mm } = o;
  // (numbers of their own, not read from the object each time: with a crumpled torn card the browser compiled the two functions below over and over, and ran them twenty times slower)
  const { channels: n, data: D, width, height, cell, outPx } = f, { min, max, floor } = Math;
  /** Between four texels; s, t in texels, `from` and `rows` = the part of the picture that is meant. */
  const read = (ch: number, s: number, t: number, from: number, rows: number): number => {
    const x = min(width - 1.001, max(0, s - 0.5)), y = min(rows - 1.001, max(0, t - 0.5));
    const i = floor(x), j = floor(y), u = x - i, v = y - j, k = n * ((from + j) * width + i) + ch, r = n * width;
    return (D[k] * (1 - u) + D[k + n] * u) * (1 - v) + (D[k + r] * (1 - u) + D[k + r + n] * u) * v;
  };
  if (f.whole) return (ch, x, y) => (ch < n ? read(ch, (x + outPx) / cell, (y + outPx) / cell, 0, height) : 0);
  const deep = (f.inMm - 2) * mm, rows = height / 4, endX = Math.ceil(W / cell) * cell, endY = Math.ceil(H / cell) * cell;
  return (ch, x, y) => {
    const rect = min(x, W - x, y, H - y);
    // (as far from any edge as the strips can say)
    if (rect > deep) return ch === 0 ? rect : ch === 1 ? -1 : 0;
    const a = min(y, H - y), b = min(x, W - x), k = a <= b ? (y <= H - y ? 0 : 1) : x <= W - x ? 2 : 3;
    const along = k < 2 ? x : y, across = k === 0 ? y : k === 1 ? endY - y : k === 2 ? x : endX - x;
    return read(ch, (along + outPx) / cell, (across + outPx) / cell, k * rows, rows);
  };
}
