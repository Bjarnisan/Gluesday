/**
 * How much light goes through a sheet: one set of numbers (model/papers.ts `sss.T`) for the flat renderer, the 3D paper, the
 * ray tracer and the candle behind the card. Pure.
 */
import { getPaperSurface } from './papers';
import type { PaperType, TapeKind } from './types';

/** One-way transmittance of the white sheet at `thick` mm: 1/T - 1 adds up with thickness (Kubelka 1954). 0 = opaque. */
export function sheetTransmittance(T0: number, thick: number, ownThick: number): number {
  return T0 > 0 ? 1 / (1 + (1 / T0 - 1) * (thick / ownThick)) : 0;
}

/** Dyed through: the light meets the dye all the way; printed: only at the face. */
export const dyePowerOf = (paper: PaperType): number => (paper.dyedThrough ? 0.8 : 0.5);

/** CV = F b s w; F falls with the square root of the grammage, 80 g/m2 office paper is the reference (Norman & Wahren 1973). */
export const transmissionCv = (thick: number): number => Math.min(0.16, Math.max(0.03, 0.08 * Math.sqrt(0.1 / Math.max(0.02, thick))));

/** What a sheet of this paper lets through, before its dye: T, how it falls with the dye, and how cloudy the fibres make it. */
export function throughLight(paper: PaperType, thicknessMm?: number): { T: number; dyePower: number; cv: number } {
  const thick = thicknessMm ?? paper.thicknessMm;
  return { T: sheetTransmittance(getPaperSurface(paper.id).sss.T, thick, paper.thicknessMm), dyePower: dyePowerOf(paper), cv: transmissionCv(thick) };
}

/** One-way transmittance of a tape: crepe paper, rice paper, films. */
export const TAPE_T: Record<TapeKind, number> = { masking: 0.4, washi: 0.45, clear: 0.85, duct: 0.03, electrical: 0.01 };
