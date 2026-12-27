/**
 * Paper placed on hot glue presses it flat; glue laid on paper afterwards steps over its edge (owner, 22 Dec: "where the glue is
 * under the red felt pad, it should have gotten squished when the red felt was placed on top").
 *
 * The result is a per-cell table the bead painter reads (hotGlue.paintHotStroke):
 *  - above: a piece lies ON this glue. Under it the bead spreads wide and thin; along the paper edge it bulges out, unevenly,
 *    where it was squeezed. Pressing harder squeezes more.
 *  - below: the glue lies ON a piece. The nozzle travels at about one height while the surface under it changes (owner,
 *    22 Dec): going UP a step the gap shrinks, so the bead is pressed lower and wider, with a small bulge just before the step
 *    and a faint nozzle groove; going DOWN the gap grows, so the bead is stretched thinner and narrower and hangs over the edge
 *    as a short sagging bridge; either way it recovers over a few millimetres as the hand finds the new height, sooner for a
 *    better hand (stepProfile). The volume along the bead stays about the same.
 *
 * Pure and DOM-free.
 */
import type { GlueField } from './field';
import { noise2, smoothstep } from './noise';
import { edt } from './sdf';

import type { Meet, MeetOn } from './hotSim/meet';
/** A piece's outline rings in the map's source millimetres, and how hard it was pressed down (0..1, 0.5 = normal). */
export interface PressPiece {
  rings: [number, number][][];
  pressing: number;
  /** How high its top stands above the card (mm): the step a bead crossing it meets. Default 0.3. */
  mm?: number;
  /** How thick its paper is, and how much air there is between it and what it lies on (mm; hotSim/over.ts). */
  thick?: number;
  raise?: number;
  /** Its paper, where the glue's foot goes by it (hotSim/meet.ts MeetOn.foot). */
  meet?: Meet;
}

export interface PressInput {
  /** The paper under the glue, for glue that takes it up (hotSim/meet.ts, GlueLayer.laid.meet). */
  meet?: MeetOn;
  above: PressPiece[];
  below: PressPiece[];
  /** Every bead was laid since glue goes over the edges of pieces (GlueLayer.laid.over): hotSim/over.ts lays it. */
  over?: boolean;
  /** And laid since a piece on such glue is pressed onto it over the edge (GlueLayer.laid.bridge, hotSim/pressOver.ts). */
  bridge?: boolean;
}

export interface PressField {
  /** Multiplier on the bead's half width. */
  widen: Float32Array;
  /** 1 = the bead as squeezed; 0 = fully flattened under a piece. */
  round: Float32Array;
  /** 1 under a piece (for the dome the piece makes over the glue), with a soft edge. */
  under: Float32Array;
}

/** How far (mm) outside a piece the glue still feels it. */
const FEELS_MM = 5;

/** The part of the field around a piece, in cells (i0..i1, j0..j1, both counted in), and the signed distance (mm, + inside) in it. */
interface Near { i0: number; j0: number; i1: number; j1: number; sd: Float32Array }

/**
 * Signed distance to a ring set, only where the piece is felt: its cells and FEELS_MM around them. The nearest cell on the other
 * side of the outline always lies in there too, so the numbers are the same as over the whole field (__tests__/hotPress.test.ts);
 * over the whole field, a card full of pieces on long beads took minutes. null when no cell is inside.
 */
function signedDistance(f: GlueField, rings: [number, number][][]): Near | null {
  const rows = new Map<number, number[]>(), top = f.Y(0);
  for (const r of rings)
    for (let i = 0, p = r.length - 1; i < r.length; p = i++) {
      const [xa, ya] = r[p], [xb, yb] = r[i];
      const j0 = Math.max(0, Math.floor((Math.min(ya, yb) - top) / f.mm) - 1), j1 = Math.min(f.h - 1, Math.ceil((Math.max(ya, yb) - top) / f.mm) + 1);
      for (let j = j0; j <= j1; j++) {
        const y = f.Y(j);
        if (ya > y === yb > y) continue;
        const x = xa + ((y - ya) * (xb - xa)) / (yb - ya), row = rows.get(j);
        if (row) row.push(x); else rows.set(j, [x]);
      }
    }
  const runs: number[] = [];
  let i0 = f.w, i1 = -1, j0 = f.h, j1 = -1;
  for (const [j, xs] of rows) {
    xs.sort((a, b) => a - b);
    for (let s = 0; s + 1 < xs.length; s += 2) {
      const from = Math.max(0, Math.ceil((xs[s] - f.X(0)) / f.mm)), to = Math.min(f.w - 1, Math.floor((xs[s + 1] - f.X(0)) / f.mm));
      if (from > to) continue;
      runs.push(j, from, to);
      i0 = Math.min(i0, from); i1 = Math.max(i1, to); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
    }
  }
  if (i1 < 0) return null;
  const more = Math.ceil(FEELS_MM / f.mm) + 2;
  i0 = Math.max(0, i0 - more); j0 = Math.max(0, j0 - more); i1 = Math.min(f.w - 1, i1 + more); j1 = Math.min(f.h - 1, j1 + more);
  const w = i1 - i0 + 1, h = j1 - j0 + 1, inside = new Uint8Array(w * h), out = new Uint8Array(w * h).fill(1), sd = new Float32Array(w * h);
  for (let k = 0; k < runs.length; k += 3) {
    const row = (runs[k] - j0) * w - i0;
    inside.fill(1, row + runs[k + 1], row + runs[k + 2] + 1);
    out.fill(0, row + runs[k + 1], row + runs[k + 2] + 1);
  }
  const toIn = edt(inside, w, h).dist2, toOut = edt(out, w, h).dist2;
  for (let k = 0; k < sd.length; k++) sd[k] = (inside[k] ? Math.sqrt(toOut[k]) - 0.5 : 0.5 - Math.sqrt(toIn[k])) * f.mm;
  return { i0, j0, i1, j1, sd };
}

/** null when no piece is involved (the bead paints as before). `ox, oy` = the field's origin in the rings' millimetres. */
export function pressField(f: GlueField, input: PressInput | undefined, ox: number, oy: number, seed: number): PressField | null {
  if (!input || (!input.above.length && !input.below.length)) return null;
  const n = f.w * f.h;
  const P: PressField = { widen: new Float32Array(n).fill(1), round: new Float32Array(n).fill(1), under: new Float32Array(n) };
  const shift = (rings: [number, number][][]) => rings.map((r) => r.map(([x, y]) => [x - ox, y - oy] as [number, number]));
  for (const piece of input.above) {
    const near = signedDistance(f, shift(piece.rings));
    if (!near) continue;
    const hard = Math.max(0, Math.min(1, piece.pressing));
    // under the piece the bead is pressed to a thinner, wider film (about the same section); 0.5 = a normal press by hand
    const spread = 0.35 + 0.7 * hard;
    for (let j = near.j0, at = 0; j <= near.j1; j++) for (let i = near.i0; i <= near.i1; i++, at++) {
      const d = near.sd[at];
      if (d < -FEELS_MM) continue;
      const x = f.X(i), y = f.Y(j), k = j * f.w + i;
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
  return P;
}

/** Step (mm) at which the gap under the nozzle changes the bead as much as it will. */
const STEP_FULL_MM = 1.5;
/** Arc length (mm) over which the hand finds the new height, at Daycare, Kindergarten, Weekend crafter, Master, God-like. */
const RECOVER_MM = [12, 10, 7, 4, 2.5] as const;

export interface StepProfile {
  /** Sample spacing along the bead (mm). */
  ds: number;
  /** Factors on the bead's half width and thickness, per sample. */
  widen: Float32Array;
  thick: Float32Array;
  /** 0..1: the furrow the nozzle drags into a bead it is squashing. */
  groove: Float32Array;
  /** 0..1: how much the step rules here: the hand's own swells are quietened by it, or they would hide it. */
  calm: Float32Array;
  /** How high (mm) the underside of the bead is above the card: the paper under it, or the sagging bridge after an edge. */
  base: Float32Array;
}

const inRings = (rings: [number, number][][], x: number, y: number): boolean => {
  let c = false;
  for (const r of rings)
    for (let i = 0, p = r.length - 1; i < r.length; p = i++) {
      const [xa, ya] = r[p], [xb, yb] = r[i];
      if (ya > y !== yb > y && x < xa + ((y - ya) * (xb - xa)) / (yb - ya)) c = !c;
    }
  return c;
};

/** Three box blurs of radius `r` samples (close to a Gaussian), ends held. */
function soften(a: Float32Array, r: number): void {
  const n = a.length, src = new Float32Array(n);
  for (let pass = 0; pass < 3; pass++) {
    src.set(a);
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += src[Math.max(0, Math.min(n - 1, k))];
    for (let i = 0; i < n; i++) {
      a[i] = sum / (2 * r + 1);
      sum += src[Math.min(n - 1, i + r + 1)] - src[Math.max(0, i - r)];
    }
  }
}

/**
 * What the steps under one bead do to it, along its centre line. `pts` are in the field's millimetres, `ox, oy` the field's
 * origin in the rings' millimetres. null when the bead meets no piece.
 */
export function stepProfile(pts: readonly (readonly [number, number])[], below: readonly PressPiece[], ox: number, oy: number, skill: number): StepProfile | null {
  if (!below.length || pts.length < 2) return null;
  const ds = 0.25;
  const ground: number[] = [];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const L = Math.hypot(bx - ax, by - ay);
    for (let s = carry; s < L; s += ds) {
      const x = ax + ((bx - ax) * s) / L + ox, y = ay + ((by - ay) * s) / L + oy;
      let h = 0;
      for (const p of below) if (inRings(p.rings, x, y)) h = Math.max(h, p.mm ?? 0.3);
      ground.push(h);
    }
    carry = L > 0 ? (carry + Math.ceil(Math.max(0, L - carry) / ds) * ds - L) : carry;
  }
  const n = ground.length;
  if (!ground.some((h) => h > 0)) return null;
  const q = Math.max(0, Math.min(1, skill)) * 4, i0 = Math.min(3, Math.floor(q));
  const recover = RECOVER_MM[i0] + (RECOVER_MM[i0 + 1] - RECOVER_MM[i0]) * (q - i0);
  const P: StepProfile = {
    ds, widen: new Float32Array(n).fill(1), thick: new Float32Array(n).fill(1), groove: new Float32Array(n),
    calm: new Float32Array(n), base: new Float32Array(n),
  };
  // every change of height along the path does its own thing to the bead; it is physics, so every hand shows it, and a
  // better one only finds the new height sooner
  for (let i = 1; i < n; i++) {
    const rise = ground[i] - ground[i - 1];
    if (Math.abs(rise) < 0.02) continue;
    const size = Math.min(1, Math.abs(rise) / STEP_FULL_MM);
    for (let j = 0; j < n; j++) {
      const d = (j - i + 0.5) * ds;
      if (d < -3.5 || d > 3 + 3 * recover) continue;
      if (rise > 0) {
        // a small heap pushed up just before the step, then pressed lower and wider on top
        const heap = Math.exp(-(((d + 1.7) / 1.0) ** 2));
        const squash = smoothstep(-0.7, 0.7, d) * Math.exp(-Math.max(0, d - 2) / (recover * 0.6));
        P.thick[j] *= (1 + (0.6 + 1.1 * Math.max(0, 1 - 2.5 * skill)) * size * heap) * (1 - 0.5 * size * squash);
        P.widen[j] *= (1 + 0.3 * size * heap) * (1 + 0.55 * size * squash);
        P.groove[j] = Math.max(P.groove[j], size * squash);
        P.calm[j] = Math.max(P.calm[j], Math.min(1, 2 * size) * Math.max(heap, squash));
      } else {
        // the gap has grown: the same feed is drawn out thinner and narrower until the hand comes down
        const pull = smoothstep(-0.4, 1.4, d) * Math.exp(-Math.max(0, d - 3) / (recover * 0.6));
        P.thick[j] *= 1 - 0.42 * size * pull;
        P.widen[j] *= 1 - 0.4 * size * pull;
        P.calm[j] = Math.max(P.calm[j], Math.min(1, 2 * size) * pull);
      }
    }
  }
  // the underside: on the paper going up; after an edge it sags down from the lip over a length that grows with the drop
  let base = ground[0];
  for (let i = 0; i < n; i++) {
    const h = ground[i];
    base = h >= base ? h : Math.max(h, base - (ds * Math.max(0.2, base - h)) / (0.8 + 0.9 * (base - h)) - ds * 0.05);
    P.base[i] = base;
  }
  soften(P.base, 3);
  // the glue is soft: nothing changes at a knife edge
  soften(P.widen, 2);
  soften(P.thick, 2);
  soften(P.groove, 2);
  return P;
}
