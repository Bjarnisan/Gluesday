/**
 * Shared scenes and measurements for the simulation tests (lane G1): an A6 card with lettering-like glue, a raised piece
 * for the seam tests, and the counting helpers the retention and glue gates use.
 */
import { addLattice, depositCounts, emptyDeposit, SIZE_PITCH_MM, type Deposit, type FlakeSize, type Lattice } from '../deposit/format';
import { buildField, type SimField } from '../sim/field';
import { blowNow, pourNow } from '../sim/run';
import type { Strength } from '../sim/blow';
import { glitterSkillEffects, type GlitterSkillEffects } from '../skill';
import type { SimScene } from '../simPort';

/** Byte-for-byte equality (no Node Buffer in the app's type set). */
export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export const A6 = { w: 105, h: 148 };

function circle(cx: number, cy: number, r: number, n = 60): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = (2 * Math.PI * i) / n;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

/** Six lettering-like strokes, 2.5 mm wide, about 1,300 mm2 of glue. */
export function letteringStrokes(): { points: [number, number][]; widthMm: number }[] {
  return [
    { points: [[15, 30], [15, 60], [15, 90]], widthMm: 2.5 },
    { points: circle(40, 45, 15), widthMm: 2.5 },
    { points: [[60, 30], [90, 30], [90, 60], [60, 60], [60, 90], [90, 90]], widthMm: 2.5 },
    { points: circle(30, 110, 18), widthMm: 2.5 },
    { points: [[60, 100], [90, 120], [60, 135]], widthMm: 2.5 },
    { points: [[10, 135], [50, 138]], widthMm: 2.5 },
  ];
}

export function sceneOf(opts: { glue?: { points: [number, number][]; widthMm: number }[]; grab?: number; pieces?: { rings: [number, number][][]; stepMm: number; paperId?: string }[]; w?: number; h?: number } = {}): SimScene {
  return {
    widthMm: opts.w ?? A6.w,
    heightMm: opts.h ?? A6.h,
    glue: opts.glue ? [{ order: 0, grab: opts.grab ?? 0.95, strokes: opts.glue }] : [],
    pieces: (opts.pieces ?? []).map((p, i) => ({ order: 1 + i, rings: p.rings, stepMm: p.stepMm, paperId: p.paperId ?? 'cardstock' })),
  };
}

export const rect = (x0: number, y0: number, x1: number, y1: number): [number, number][][] => [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]];

export function fieldOfGlue(strokes = letteringStrokes(), grab = 0.95, w = A6.w, h = A6.h): SimField {
  return buildField({ wMm: w, hMm: h, layers: [{ kind: 'glue', grab, strokes: strokes.map((s) => ({ pts: s.points.flat(), widthMm: s.widthMm })) }] });
}

export const bareField = (w = A6.w, h = A6.h): SimField => buildField({ wMm: w, hMm: h, layers: [] });

export const fx = (skill: number): GlitterSkillEffects => glitterSkillEffects(skill);

export function pourCover(field: SimField, seed: number, opts: { size?: FlakeSize; amount?: number; skill?: number; ink?: string; stream?: number; deposit?: Deposit; patchiness?: number } = {}) {
  return pourNow(opts.deposit ?? emptyDeposit(field.wMm, field.hMm), field, {
    seed,
    ink: opts.ink ?? 'gold',
    size: opts.size ?? 'fine',
    amount: opts.amount ?? 2,
    streamMm: opts.stream ?? 10,
    path: null,
    effects: opts.patchiness === undefined ? fx(opts.skill ?? 0.5) : { ...fx(opts.skill ?? 0.5), patchiness: opts.patchiness },
  });
}

export function pourAlong(field: SimField, seed: number, path: [number, number][], opts: { size?: FlakeSize; amount?: number; skill?: number; ink?: string; stream?: number; deposit?: Deposit; patchiness?: number } = {}) {
  return pourNow(opts.deposit ?? emptyDeposit(field.wMm, field.hMm), field, {
    seed,
    ink: opts.ink ?? 'gold',
    size: opts.size ?? 'fine',
    amount: opts.amount ?? 2,
    streamMm: opts.stream ?? 10,
    path,
    effects: opts.patchiness === undefined ? fx(opts.skill ?? 0.5) : { ...fx(opts.skill ?? 0.5), patchiness: opts.patchiness },
  });
}

export const blow = (d: Deposit, field: SimField, seed: number, skill: number, strength: Strength = 'normal', maxBreaths?: number) =>
  blowNow(d, field, { seed, turbulence: 0, strength, effects: fx(skill), maxBreaths });

/** Slots whose centre is on a glue cell (not covered), and how many of them hold a flake. */
export function glueSlotCoverage(d: Deposit, field: SimField): { slots: number; held: number; heldOffGlue: number; heldTotal: number } {
  let slots = 0;
  let held = 0;
  let heldOff = 0;
  let heldTotal = 0;
  for (const l of d.lattices) {
    for (let j = 0; j < l.h; j++) {
      for (let i = 0; i < l.w; i++) {
        const ci = Math.floor(((j + 0.5) * l.pitchMm) / field.cell) * field.fw + Math.floor(((i + 0.5) * l.pitchMm) / field.cell);
        const onGlue = field.grab[ci] > 0;
        const isHeld = (l.data[j * l.w + i] & 1) === 1;
        if (onGlue) slots++;
        if (isHeld) heldTotal++;
        if (isHeld && onGlue) held++;
        if (isHeld && !onGlue) heldOff++;
      }
    }
  }
  return { slots, held, heldOffGlue: heldOff, heldTotal };
}

export const looseOf = (d: Deposit): number => depositCounts(d).loose;

/** Sum of the counts of caught slots (bit 1) in a band of a lattice: x0..x1, y0..y1 in mm. */
export function caughtIn(l: Lattice, x0: number, y0: number, x1: number, y1: number): number {
  let n = 0;
  for (let j = Math.max(0, Math.floor(y0 / l.pitchMm)); j <= Math.min(l.h - 1, Math.floor(y1 / l.pitchMm)); j++) {
    for (let i = Math.max(0, Math.floor(x0 / l.pitchMm)); i <= Math.min(l.w - 1, Math.floor(x1 / l.pitchMm)); i++) {
      if (l.data[j * l.w + i] & 2) n++;
    }
  }
  return n;
}
export function looseIn(l: Lattice, x0: number, y0: number, x1: number, y1: number): number {
  let n = 0;
  for (let j = Math.max(0, Math.floor(y0 / l.pitchMm)); j <= Math.min(l.h - 1, Math.floor(y1 / l.pitchMm)); j++) {
    for (let i = Math.max(0, Math.floor(x0 / l.pitchMm)); i <= Math.min(l.w - 1, Math.floor(x1 / l.pitchMm)); i++) n += (l.data[j * l.w + i] & 0x1c) >> 2;
  }
  return n;
}

export { addLattice, depositCounts, emptyDeposit, SIZE_PITCH_MM };
