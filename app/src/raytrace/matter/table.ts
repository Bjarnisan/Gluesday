/**
 * Which matter a body is made of (photo quality). One small table: whoever makes a body names its matter (RtMaterial.matter), and
 * everything about how light meets it stands here.
 */
import type { RtMaterial } from '../scene';
import { MATS } from './fibres';

export interface PaperMatter {
  kind: 'paper';
  /** Fibre mat (fibres.ts MATS). */
  mat: 'coarse' | 'fine';
  /** Its relief, times what the loose fibres have before the sheet is pressed. */
  relief: number;
  /** How unevenly single fibres take up dye: exponent of the colour, per unit of a fibre's tone. */
  dye: number;
  /** Mean way of light between two fibres, mm, in a sheet nothing is known about (no transmittance). */
  freeMm: number;
  /** GGX alpha of a single fibre's own surface, and its reflectance: well under the 0.04 of cellulose, since most of what one
   *  fibre mirrors goes into the next (photos of deeply dyed card keep 0.01 to 0.02 in their darkest channel). */
  gloss: number;
  f0: number;
}
export type MatterId = 'woolly' | 'plain' | 'card' | 'cotton' | 'pulp' | 'coated';

export const MATTER: Record<MatterId, PaperMatter> = {
  /** Construction paper: long, barely pressed, unevenly dyed groundwood. */
  woolly: { kind: 'paper', mat: 'coarse', relief: 0.36, dye: 0.6, freeMm: 0.022, gloss: 0.34, f0: 0.015 },
  /** Printer paper: short fibres, chalk between them, pressed smooth. */
  plain: { kind: 'paper', mat: 'fine', relief: 0.24, dye: 0.05, freeMm: 0.018, gloss: 0.36, f0: 0.019 },
  /** Card: the same, denser. */
  card: { kind: 'paper', mat: 'fine', relief: 0.2, dye: 0.07, freeMm: 0.018, gloss: 0.34, f0: 0.017 },
  /** Watercolour and handmade paper. */
  cotton: { kind: 'paper', mat: 'coarse', relief: 0.42, dye: 0.06, freeMm: 0.024, gloss: 0.4, f0: 0.016 },
  /** Kraft, cardboard, newsprint: undyed wood, every fibre its own brown. */
  pulp: { kind: 'paper', mat: 'coarse', relief: 0.45, dye: 0.2, freeMm: 0.022, gloss: 0.36, f0: 0.018 },
  /** Under a coating: chalk, no fibres to see. */
  coated: { kind: 'paper', mat: 'fine', relief: 0.05, dye: 0, freeMm: 0.014, gloss: 0.3, f0: 0.04 },
};

const PAPERS: Partial<Record<string, MatterId>> = {
  construction: 'woolly', printer: 'plain', tissue: 'plain', cardstock: 'card', watercolor: 'cotton', handmade: 'cotton', parchment: 'cotton',
  kraft: 'pulp', cardboard: 'pulp', newspaper: 'pulp', 'glossy-photo': 'coated', 'matte-photo': 'coated', magazine: 'coated', wrapping: 'coated', vellum: 'coated',
};
/** Of a sheet of this paper type. Undefined: not paper to the eye (foil, glitter). A cut edge and a bare back are always paper. */
export function matterOf(paper: string, side: 'front' | 'back' | 'wall'): MatterId | undefined {
  const m = PAPERS[paper];
  if (side !== 'front') return m === undefined || m === 'coated' ? 'plain' : m;
  return m;
}

/** Floats per material in the photo shader's own table (body.ts Matter). */
export const MATTER_FLOATS = 12;
/** One row per material: kind, optical depth, free way mm, layer of the mat; relief, dye, gloss, f0; offset of the mat, wall, spread of its heights, unused. */
export function matterRows(materials: readonly RtMaterial[], layers: readonly PaperMatter['mat'][]): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.max(1, materials.length) * MATTER_FLOATS);
  materials.forEach((m, k) => {
    const q = m.matter && MATTER[m.matter];
    if (!q) return;
    // what a white sheet lets through fixes how many times light is turned inside it (two-stream: T = 1 / (1 + 3/4 depth))
    const depth = m.transmit > 0.01 ? Math.min(24, Math.max(0.6, (1 / m.transmit - 1) / 0.75)) : 24;
    const free = m.transmit > 0.01 ? m.thicknessMm / depth : q.freeMm;
    const wall = !m.paper;
    out.set([1, depth, free, layers.indexOf(q.mat), wall ? 0 : q.relief, q.dye, q.gloss, q.f0, m.paper?.seed ?? 0, wall ? 1 : 0, MATS[q.mat].sd], k * MATTER_FLOATS);
  });
  return out;
}

/** A material in photo quality: what the fibre mat shows in truth is not painted on top as well. */
export function photoMaterial(m: RtMaterial): RtMaterial {
  if (!m.matter || !m.paper) return m;
  const p = m.paper;
  return { ...m, paper: { ...p, cavity: 0, fibre: { ...p.fibre, slope: 0, cv: 0 }, tooth: { ...p.tooth, slope: p.tooth.slope * 0.35, diffuse: 1 }, form: { ...p.form, mottleCv: 0.6 * p.form.mottleCv }, lightFibres: 0 } };
}