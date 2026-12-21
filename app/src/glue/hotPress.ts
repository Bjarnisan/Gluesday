/**
 * Paper placed on hot glue presses it flat; glue laid on paper afterwards steps over its edge (owner, 22 Dec: "where the glue is
 * under the red felt pad, it should have gotten squished when the red felt was placed on top").
 *
 * The result is a per-cell table the bead painter reads (hotGlue.paintHotStroke):
 *  - above: a piece lies ON this glue. Under it the bead spreads wide and thin; along the paper edge it bulges out, unevenly,
 *    where it was squeezed. Pressing harder squeezes more.
 *  - below: the glue lies ON a piece. It keeps its shape and rides the paper's thickness up, so the edge shows as a step.
 *
 * Pure and DOM-free.
 */
import type { GlueField } from './field';
import { noise2, smoothstep } from './noise';
import { edt } from './sdf';

/** A piece's outline rings in the map's source millimetres, and how hard it was pressed down (0..1, 0.5 = normal). */
export interface PressPiece {
  rings: [number, number][][];
  pressing: number;
}

export interface PressInput {
  above: PressPiece[];
  below: PressPiece[];
}

export interface PressField {
  /** Multiplier on the bead's half width. */
  widen: Float32Array;
  /** 1 = the bead as squeezed; 0 = fully flattened under a piece. */
  round: Float32Array;
  /** Extra height (mm): the paper under glue laid on top. */
  lift: Float32Array;
  /** 1 under a piece (for the dome the piece makes over the glue), with a soft edge. */
  under: Float32Array;
}

/** Signed distance (mm, + inside) to a ring set on the field's cells. */
function signedDistance(f: GlueField, rings: [number, number][][]): Float32Array {
  const n = f.w * f.h;
  const inside = new Uint8Array(n);
  const xs: number[] = [];
  for (let j = 0; j < f.h; j++) {
    const y = f.Y(j);
    xs.length = 0;
    for (const r of rings)
      for (let i = 0, p = r.length - 1; i < r.length; p = i++) {
        const [xa, ya] = r[p], [xb, yb] = r[i];
        if (ya > y !== yb > y) xs.push(xa + ((y - ya) * (xb - xa)) / (yb - ya));
      }
    xs.sort((a, b) => a - b);
    for (let s = 0; s + 1 < xs.length; s += 2) {
      const i0 = Math.max(0, Math.ceil((xs[s] - f.X(0)) / f.mm)), i1 = Math.min(f.w - 1, Math.floor((xs[s + 1] - f.X(0)) / f.mm));
      for (let i = i0; i <= i1; i++) inside[j * f.w + i] = 1;
    }
  }
  const out = new Uint8Array(n);
  let any = false;
  for (let k = 0; k < n; k++) {
    out[k] = inside[k] ? 0 : 1;
    if (inside[k]) any = true;
  }
  const sd = new Float32Array(n).fill(-1e3);
  if (!any) return sd;
  const toIn = edt(inside, f.w, f.h).dist2, toOut = edt(out, f.w, f.h).dist2;
  for (let k = 0; k < n; k++) sd[k] = (inside[k] ? Math.sqrt(toOut[k]) - 0.5 : 0.5 - Math.sqrt(toIn[k])) * f.mm;
  return sd;
}

/** null when no piece is involved (the bead paints as before). `ox, oy` = the field's origin in the rings' millimetres. */
export function pressField(f: GlueField, input: PressInput | undefined, ox: number, oy: number, seed: number): PressField | null {
  if (!input || (!input.above.length && !input.below.length)) return null;
  const n = f.w * f.h;
  const P: PressField = { widen: new Float32Array(n).fill(1), round: new Float32Array(n).fill(1), lift: new Float32Array(n), under: new Float32Array(n) };
  const shift = (rings: [number, number][][]) => rings.map((r) => r.map(([x, y]) => [x - ox, y - oy] as [number, number]));
  for (const piece of input.above) {
    const sd = signedDistance(f, shift(piece.rings));
    const hard = Math.max(0, Math.min(1, piece.pressing));
    // under the piece the bead is pressed to a thinner, wider film (about the same section); 0.5 = a normal press by hand
    const spread = 0.35 + 0.7 * hard;
    for (let k = 0; k < n; k++) {
      const d = sd[k];
      if (d < -5) continue;
      const x = f.X(k % f.w), y = f.Y(Math.floor(k / f.w));
      // a small bulge right where a bead runs out from under the edge, fading back into the round bead within a few mm
      const bulge = spread * (0.5 + 0.35 * noise2(x * 0.25, y * 0.25, seed));
      const t = smoothstep(0, 1.6, d);
      const widen = d > 0 ? 1 + bulge + (spread - bulge) * t : 1 + bulge * Math.exp(-((d / 1.7) ** 2));
      P.widen[k] = Math.max(P.widen[k], widen);
      if (d > 0) {
        P.round[k] = Math.min(P.round[k], 1 - (spread / (1 + spread)) * t);
        P.under[k] = Math.max(P.under[k], smoothstep(0, 0.6, d));
      }
    }
  }
  for (const piece of input.below) {
    const sd = signedDistance(f, shift(piece.rings));
    for (let k = 0; k < n; k++) if (sd[k] > -2.6) P.lift[k] = Math.max(P.lift[k], 0.28 * smoothstep(-2.6, 0.5, sd[k]));
  }
  return P;
}
