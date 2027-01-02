/**
 * How each paper behaves in the hand: physical numbers for the delete animations (DOC-144, 146, 164, 165, 171), read from
 * the same paper data as the cut edges (model/papers.ts, model/grain.ts) plus the one length that is not there.
 */
import { getPaperGrain } from '../model/grain';
import { getPaperType } from '../model/papers';
import type { PaperTypeId } from '../model/types';
import { clamp } from './types';

/**
 * Gravity length l_g = (B / (rho_s g))^(1/3) in mm: a sheet much shorter than this is stiff, a longer one drapes. Copy paper
 * 47-86, tissue 24-65, card 110-190 (DOC-171); the rest is placed between them by grammage and thickness [estimates].
 */
export const GRAVITY_LENGTH_MM: Readonly<Record<PaperTypeId, number>> = {
  crepe: 32,
  tissue: 38,
  newspaper: 52,
  washi: 50,
  wrapping: 54,
  magazine: 56,
  printer: 66,
  vellum: 72,
  foil: 78,
  parchment: 82,
  construction: 86,
  felt: 40,
  recycled: 85,
  laid: 72,
  kraft: 88,
  'matte-photo': 122,
  'glossy-photo': 128,
  cardstock: 150,
  'cardstock-ribbed': 150,
  'cardstock-canvas': 150,
  linen: 150,
  glitter: 155,
  watercolor: 165,
  'watercolor-smooth': 170,
  'watercolor-rough': 165,
  handmade: 165,
  cardboard: 420,
  greyboard: 480,
};

export interface PaperFx {
  id: PaperTypeId;
  stiffness: number;
  /** Bends instead of peeling. */
  stiff: boolean;
  /** So thin that glue always wins: it rips when it is stuck down. */
  fragile: boolean;
  gravityMm: number;
  /** Natural curl radius while it is peeled, mm. */
  curlRadiusMm: number;
  /** Typical distance between crumple creases, mm. */
  creaseMm: number;
  /** Exposed core on the wide side of a tear, and the loose fibres beyond it, mm. */
  tearCoreMm: number;
  tearFibreMm: number;
  /** Grain strength 0..1. */
  grain: number;
  /** Paper that tears in a 2.5 mm sawtooth across its grain. */
  sawtooth: boolean;
}

/** Tooth length of newsprint and wrapping paper torn across the grain, mm (DOC-165). */
export const SAWTOOTH_MM = 2.5;

export function paperFx(id: PaperTypeId): PaperFx {
  const p = getPaperType(id);
  const s = p.stiffness;
  return {
    id: p.id,
    stiffness: s,
    stiff: s >= 0.7,
    fragile: s < 0.1,
    gravityMm: GRAVITY_LENGTH_MM[p.id],
    curlRadiusMm: 4 + 26 * s,
    creaseMm: 7 + 11 * s,
    tearCoreMm: p.tearCoreMm,
    tearFibreMm: p.tearFiberMm,
    grain: getPaperGrain(p.id).strength,
    sawtooth: p.id === 'newspaper' || p.id === 'wrapping',
  };
}

/**
 * How far the free end of a lifted piece hangs, as a share of its length (DOC-171). A sheet held at one edge sags by
 * L^4 / (8 l_g^3); the last factor keeps a long sheet from sagging more than it can hang.
 */
export function droopShare(id: PaperTypeId, lengthMm: number): number {
  const r = Math.max(0, lengthMm) / GRAVITY_LENGTH_MM[getPaperType(id).id];
  const d = (r * r * r) / 8;
  return clamp(d / (1 + d), 0, 0.95);
}
