/**
 * The sheets that a pen with a bite (bite.ts) is laid on, and the laying: each dot of it meets the bumps of its own sheet, at the place on that
 * sheet where it lies. Used by the page for writing and for drawings over pieces (build/settle.ts), and by the worker for strokes that only the card
 * is under (build/inkRun.ts). Plain data: it goes to the worker as it is.
 */
import type { PaperTypeId } from '../../model/types';
import { heldInk, roughOf, type Grip } from './bite';
import { takes } from './dent';
import type { Ink } from './media';
import { reliefOf } from './relief';

export interface Sheet {
  paper: PaperTypeId;
  spot: readonly [number, number];
  grain: readonly [number, number];
  /** Texel of the ink -> mm on the sheet: a 3x3, column by column. */
  toMm: ArrayLike<number>;
}

/** A sheet, and the way to it from the px of the layer that is drawn on it. */
export interface Bed extends Omit<Sheet, 'toMm'> {
  from: readonly number[];
}
/** The sheet for an ink whose first texel is at x, y of its layer. */
export const inkOnSheet = ({ from: f, ...sheet }: Bed, x: number, y: number): Sheet => ({ ...sheet, toMm: [f[0], f[1], f[2], f[3], f[4], f[5], f[0] * x + f[3] * y + f[6], f[1] * x + f[4] * y + f[7], f[8]] });

/** `owner`: on which of the sheets each dot lies (left out: all on the first). */
export function layOn(grip: Grip, w: number, h: number, sheets: readonly Sheet[], owner?: Uint8Array): Ink {
  const on = sheets.map((s) => ({ rough: roughOf(s.paper), high: reliefOf(s), t: s.toMm })), at = { rough: 0, high: 0 };
  const press = grip.dent && sheets.map((s) => takes(grip.pen!, s.paper));
  return heldInk(grip, w * h, (i) => {
    const s = on[owner ? owner[i] : 0], x = (i % w) + 0.5, y = Math.floor(i / w) + 0.5, t = s.t;
    at.rough = s.rough;
    at.high = s.high(t[0] * x + t[3] * y + t[6], t[1] * x + t[4] * y + t[7]);
    return at;
  }, press && (owner ? (i) => press[owner[i]] : press[0]));
}
