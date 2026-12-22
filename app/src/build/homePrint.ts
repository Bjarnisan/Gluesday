/**
 * What a home printer and a careless hand do to a picture (ledger PAP-45; references/09-print-halftone, inkjet and laser):
 *   - an ink that is running out: the whole picture leans towards the other two, more so further down the sheet;
 *   - bands across the sheet, one per pass of the print head (about 5 mm, measured on a ruler), and a few thin white lines where
 *     a nozzle is clogged;
 *   - inks that do not land on each other: a thin coloured edge on one side of everything;
 *   - too little ink on plain paper: pale, no real black.
 * A photocopy has one ink: worn stripes along the sheet and pale patches instead.
 *
 * `amount` is look.paper.printFaults (model/materials.ts: 1 at Daycare, less at Kindergarten, 0 from Weekend crafter up); at 0
 * nothing is touched. Nothing is ever blurred: ink is only taken away or moved. CPU, deterministic (seeded by the sheet, in mm
 * on the piece), on the RGBA tile before the cut mask; alpha is left alone.
 */
import type { PrintModeId } from '../model/types';
import { hashSeed, Rng } from '../util/random';

/** Height of one pass of the print head (mm). */
const PASS_MM = 5;
/** Ink taken away at amount 1, as a share: the ink that runs out at the top and the bottom of a sheet, a band, a clogged nozzle, all inks. */
const LOW_INK = [0.12, 0.42] as const;
const BAND = 0.2;
const CLOGGED = 0.5;
const PALE = 0.14;
/** Over how much of the sheet (mm) an ink runs out. */
const RUNS_OUT_MM = 90;
/** How far the inks miss each other (mm). */
const MISS_MM = 0.24;
/** Yellow bands cannot be seen on white paper (measured). */
const BAND_SEEN = [1, 1, 0.3] as const;

/** The print modes a home printer or a copier makes: 'screened' prints come from a printing works, dyed paper has no print. */
export function homePrintKind(mode: Exclude<PrintModeId, 'auto'>): 'ink' | 'toner' | null {
  return mode === 'inkjet' || mode === 'photo' ? 'ink' : mode === 'photocopy' ? 'toner' : null;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Smooth value noise along a line, 0..1. */
function noiseLine(seed: number): (x: number) => number {
  const at = (i: number): number => new Rng(hashSeed(seed, i)).float();
  const known = new Map<number, number>();
  const v = (i: number): number => {
    let k = known.get(i);
    if (k === undefined) known.set(i, (k = at(i)));
    return k;
  };
  return (x) => {
    const i = Math.floor(x), f = x - i;
    return v(i) + (v(i + 1) - v(i)) * f * f * (3 - 2 * f);
  };
}

export function applyHomePrint(data: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, pxPerMm: number, seed: number, paperRgb: readonly [number, number, number], amount: number, kind: 'ink' | 'toner'): void {
  const a = Math.min(1, Math.max(0, amount));
  if (!(a > 0) || !(pxPerMm > 0) || w < 1 || h < 1) return;
  const rng = new Rng(hashSeed(seed, 'home-print'));
  if (kind === 'toner') return worn(data, w, h, ox, oy, pxPerMm, seed, paperRgb, a);

  // one of the inks is nearly empty; yellow seldom: it is hard to see and leaves a picture merely blue
  const low = rng.chance(0.45) ? 0 : rng.chance(0.75) ? 1 : 2;
  const turn = rng.range(0, 2 * Math.PI);
  const phase = rng.float();
  const pass = noiseLine(hashSeed(seed, 'pass'));
  const clog = noiseLine(hashSeed(seed, 'clog'));
  // the cyan and the magenta plane slide apart, in whole pixels: half a pixel would blur them
  const miss = MISS_MM * a * pxPerMm;
  const moved: [number, number][] = [
    [Math.round(miss * Math.cos(turn)), Math.round(miss * Math.sin(turn))],
    [Math.round(-0.6 * miss * Math.cos(turn)), Math.round(-0.6 * miss * Math.sin(turn))],
    [0, 0],
  ];
  const source = moved.some(([x, y]) => x || y) ? data.slice() : data;

  const keep = [0, 0, 0];
  for (let y = 0; y < h; y++) {
    const mm = (y + 0.5 + oy) / pxPerMm;
    // where in its pass this row was printed; every pass a little lighter or darker, a light band where two passes meet
    const at = mm / PASS_MM + phase;
    const n = Math.floor(at), f = at - n;
    const strength = 0.35 + 0.65 * pass(n * 1.37);
    const seam = smooth(0.62, 0.68, f) * (1 - smooth(0.94, 1, f));
    const band = BAND * a * (seam * strength + 0.25 * pass(n * 0.71 + 40));
    // a clogged nozzle leaves one hair line per pass, always at the same height
    const line = Math.abs(f - 0.31) * PASS_MM < 0.11 && clog(n * 0.9) > 0.65 ? CLOGGED * a * a : 0;
    const empty = a * (LOW_INK[0] + (LOW_INK[1] - LOW_INK[0]) * smooth(-RUNS_OUT_MM / 2, RUNS_OUT_MM / 2, mm + (pass(mm / 9) - 0.5) * 12));
    for (let c = 0; c < 3; c++) {
      keep[c] = (1 - PALE * a) * (1 - band * BAND_SEEN[c]) * (1 - (c === low ? empty : 0)) * (1 - (c === low ? line : 0));
    }
    for (let c = 0; c < 3; c++) {
      const [dx, dy] = moved[c];
      const row = Math.min(h - 1, Math.max(0, y - dy)) * w;
      const k = keep[c], white = paperRgb[c];
      for (let x = 0, o = y * w * 4 + c; x < w; x++, o += 4) {
        const from = dx ? Math.min(w - 1, Math.max(0, x - dx)) : x;
        data[o] = white + (source[(row + from) * 4 + c] - white) * k;
      }
    }
  }
}

/** A copier short of toner with a scratched drum: stripes along the sheet, pale patches across it. */
function worn(data: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, pxPerMm: number, seed: number, paperRgb: readonly [number, number, number], a: number): void {
  const wide = noiseLine(hashSeed(seed, 'drum')), fine = noiseLine(hashSeed(seed, 'scratch')), along = noiseLine(hashSeed(seed, 'toner'));
  const column = new Float64Array(w);
  for (let x = 0; x < w; x++) {
    const mm = (x + 0.5 + ox) / pxPerMm;
    column[x] = 0.3 * smooth(0.55, 0.95, wide(mm / 6)) + 0.45 * smooth(0.82, 0.9, fine(mm / 0.5));
  }
  for (let y = 0; y < h; y++) {
    const patch = 0.12 + 0.22 * along((y + 0.5 + oy) / pxPerMm / 14);
    for (let x = 0, o = y * w * 4; x < w; x++, o += 4) {
      const k = (1 - a * patch) * (1 - a * column[x]);
      for (let c = 0; c < 3; c++) data[o + c] = paperRgb[c] + (data[o + c] - paperRgb[c]) * k;
    }
  }
}
