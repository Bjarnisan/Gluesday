/**
 * What a step does to the air right at the surface (sim2). A paper edge of 0.3 mm is far below the wind grid, but it is what
 * decides where glitter stays: behind a step down the air is nearly still and creeps BACKWARDS towards the step, in front
 * of a step up it stops and turns, on top just behind the edge it is fast.
 *
 * For one of 16 wind directions this gives, on a 0.5 mm lattice, the friction velocity at the surface as a share of what it
 * would be on a flat card (x 100, signed: negative = the surface air runs against the wind):
 *   behind a step down of height h, x = distance / h:   0: -0.15  1: -0.35  3: -0.55  5: -0.3  6.3: 0  9: 0.55  14: 0.85  20: 1
 *       (backward-facing step: reattachment at about 6 h, skin friction in the bubble about -1/3 of the oncoming value,
 *        four fifths recovered by 15 h; Driver & Seegmiller 1985. PUBLISHED shape, quoted from memory, sqrt taken for u*.)
 *   in front of a step up, x = distance / h:             0: -0.25  1.2: 0  2: 0.45  4: 0.85  6: 1
 *       (forward-facing step: the air separates about 1.2 h upstream. PUBLISHED length, shape ESTIMATED.)
 *   on top, within 2 h of the windward edge: 1.2 (ESTIMATE).
 * Real steps in a wall jet a millimetre thick are partly inside the viscous layer, where the bubbles are shorter: an
 * honest error of this table. `overShare(h)` lets the caller weaken the effect of tall things whose wake the wind model
 * already resolves.
 * Pure and DOM-free; arithmetic only.
 */
import type { Card2 } from './card';
import { sinCosTurn } from './det';

export const SHELTER_CELL = 0.5;
export const SHELTER_DIRS = 16;
const STEP_MIN = 0.06;

const LEE_X = [0, 1, 3, 5, 6.3, 9, 14, 20];
const LEE_F = [-0.15, -0.35, -0.55, -0.3, 0, 0.55, 0.85, 1];
const UP_X = [0, 1.2, 2, 4, 6];
const UP_F = [-0.25, 0, 0.45, 0.85, 1];

function table(xs: number[], fs: number[], x: number): number {
  if (x >= xs[xs.length - 1]) return 1;
  for (let k = 1; k < xs.length; k++) {
    if (x < xs[k]) return fs[k - 1] + ((fs[k] - fs[k - 1]) * (x - xs[k - 1])) / (xs[k] - xs[k - 1]);
  }
  return 1;
}

/** Direction bin of a wind vector (y down the card): 0 = towards +x, counted towards +y. */
export function dirBin(ux: number, uy: number): number {
  // octant by comparisons, then the half-octant by tan(22.5 degrees) / tan(11.25): no atan2
  const ax = Math.abs(ux);
  const ay = Math.abs(uy);
  // angle in the first quadrant as a bin of 0..4 (0, 22.5, 45, 67.5, 90 degrees), boundaries at 11.25, 33.75, 56.25, 78.75
  let q: number;
  if (ay < ax * 0.198912) q = 0;
  else if (ay < ax * 0.668179) q = 1;
  else if (ay < ax * 1.496606) q = 2;
  else if (ay < ax * 5.027339) q = 3;
  else q = 4;
  let b: number;
  if (ux >= 0 && uy >= 0) b = q;
  else if (ux < 0 && uy >= 0) b = 8 - q;
  else if (ux < 0 && uy < 0) b = 8 + q;
  else b = 16 - q;
  return b & 15;
}

const UNKNOWN = -128;

export class Shelter {
  readonly sw: number;
  readonly sh: number;
  /** True when the card has no step at all (every factor is 1). */
  readonly flat: boolean;
  private maps: (Int8Array | null)[] = new Array(SHELTER_DIRS).fill(null);
  private readonly dirX = new Float64Array(SHELTER_DIRS);
  private readonly dirY = new Float64Array(SHELTER_DIRS);
  /** Height on the 0.5 mm lattice. */
  private readonly h: Float32Array;
  private readonly near: Uint8Array;

  private readonly card: Card2;
  private readonly overShare: (h: number) => number;

  constructor(card: Card2, overShare: (h: number) => number = () => 1) {
    this.card = card;
    this.overShare = overShare;
    this.sw = Math.ceil(card.wMm / SHELTER_CELL);
    this.sh = Math.ceil(card.hMm / SHELTER_CELL);
    const per = Math.round(SHELTER_CELL / card.cell);
    this.h = new Float32Array(this.sw * this.sh);
    for (let j = 0; j < this.sh; j++) {
      for (let i = 0; i < this.sw; i++) {
        // the highest of the cells (an edge must not be averaged away)
        let m = 0;
        for (let b = 0; b < per; b++) for (let a = 0; a < per; a++) {
          const x = Math.min(card.fw - 1, i * per + a);
          const y = Math.min(card.fh - 1, j * per + b);
          const v = card.h[y * card.fw + x];
          if (v > m) m = v;
        }
        this.h[j * this.sw + i] = m;
      }
    }
    // cells that have a step within reach (20 x the largest step near them, at most 30 mm): the others are skipped
    this.near = new Uint8Array(this.sw * this.sh);
    let any = false;
    const sw = this.sw;
    const sh = this.sh;
    const reach = new Float32Array(sw * sh);
    for (let j = 0; j < sh; j++) {
      for (let i = 0; i < sw; i++) {
        const z = this.h[j * sw + i];
        let d = 0;
        if (i + 1 < sw) d = Math.max(d, Math.abs(this.h[j * sw + i + 1] - z));
        if (j + 1 < sh) d = Math.max(d, Math.abs(this.h[(j + 1) * sw + i] - z));
        if (d >= STEP_MIN) {
          reach[j * sw + i] = Math.min(30, 20 * d) / SHELTER_CELL;
          any = true;
        }
      }
    }
    this.flat = !any;
    if (any) {
      // spread the reach outwards (four sweeps of a chamfer: each step away costs one cell, a diagonal 1.4)
      const pass = (i0: number, i1: number, di: number, j0: number, j1: number, dj: number): void => {
        for (let j = j0; j !== j1; j += dj) {
          for (let i = i0; i !== i1; i += di) {
            let v = reach[j * sw + i];
            if (i - di >= 0 && i - di < sw) v = Math.max(v, reach[j * sw + i - di] - 1);
            if (j - dj >= 0 && j - dj < sh) {
              v = Math.max(v, reach[(j - dj) * sw + i] - 1);
              if (i - di >= 0 && i - di < sw) v = Math.max(v, reach[(j - dj) * sw + i - di] - 1.4);
              if (i + di >= 0 && i + di < sw) v = Math.max(v, reach[(j - dj) * sw + i + di] - 1.4);
            }
            reach[j * sw + i] = v;
          }
        }
      };
      pass(0, sw, 1, 0, sh, 1);
      pass(sw - 1, -1, -1, sh - 1, -1, -1);
      for (let i = 0; i < sw * sh; i++) this.near[i] = reach[i] > 0 ? 1 : 0;
    }
  }

  private hAt(x: number, y: number, z0: number): number {
    // off the card the table is 0.3 mm below... no: the card lies on the table, level with nothing; treat it as the same height
    const i = Math.floor(x / SHELTER_CELL);
    const j = Math.floor(y / SHELTER_CELL);
    if (i < 0 || j < 0 || i >= this.sw || j >= this.sh) return z0;
    return this.h[j * this.sw + i];
  }

  /** True when a step is within reach of this cell. */
  isNear(c: number): boolean {
    return this.near[c] !== 0;
  }

  /** The map of one direction bin, every cell worked out (pictures, tests; the blow asks cell by cell with `at`). */
  map(bin: number): Int8Array {
    const n = this.sw * this.sh;
    for (let c = 0; c < n; c++) this.at(bin, c);
    return this.maps[bin] as Int8Array;
  }

  /** The factor x 100 of one cell for one direction bin, worked out on first use (a blow never needs most of them). */
  at(bin: number, c: number): number {
    let m = this.maps[bin];
    if (!m) {
      m = new Int8Array(this.sw * this.sh).fill(this.flat ? 100 : UNKNOWN);
      this.maps[bin] = m;
      const [sy, cx] = sinCosTurn(bin / SHELTER_DIRS);
      this.dirX[bin] = cx;
      this.dirY[bin] = sy;
    }
    const v = m[c];
    if (v !== UNKNOWN) return v;
    if (!this.near[c]) return (m[c] = 100);
    const sw = this.sw;
    const ux = this.dirX[bin];
    const uy = this.dirY[bin];
    const hMax = this.card.hMax;
    const leeReach = Math.min(30, 20 * hMax);
    const upReach = Math.min(12, 6 * hMax);
    const i = c % sw;
    const j = (c - i) / sw;
    const x = (i + 0.5) * SHELTER_CELL;
    const y = (j + 0.5) * SHELTER_CELL;
    const z0 = this.h[c];
    let f = 1;
    let fast = false;
    // upwind: something higher shelters (lee); something lower close by means this is the windward edge of a top
    for (let s = 0.5; s <= leeReach; s += Math.max(0.5, 0.08 * s)) {
      const dz = this.hAt(x - ux * s, y - uy * s, z0) - z0;
      if (dz >= STEP_MIN) {
        const xi = s / dz;
        if (xi < 20) {
          const t = 1 - (1 - table(LEE_X, LEE_F, xi)) * this.overShare(dz);
          if (t < f) f = t;
        }
      } else if (dz <= -STEP_MIN && s <= 2 * -dz + 0.5) fast = true;
    }
    // downwind: a step up ahead stops the air in front of it
    for (let s = 0.5; s <= upReach; s += 0.5) {
      const dz = this.hAt(x + ux * s, y + uy * s, z0) - z0;
      if (dz >= STEP_MIN) {
        const xi = (s - 0.25) / dz;
        if (xi < 6) {
          const t = 1 - (1 - table(UP_X, UP_F, xi)) * this.overShare(dz);
          if (t < f) f = t;
        }
      }
    }
    if (fast && f >= 1) f = 1.2;
    return (m[c] = Math.round(f * 100));
  }
}