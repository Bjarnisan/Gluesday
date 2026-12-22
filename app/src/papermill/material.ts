/**
 * EXPERIMENT (paper mill): a pulled sheet as a paper of the normal pipeline. `registerSheet` adds the paper type
 * 'milled' (nothing lists it unless this runs); a piece whose look names a sheet takes its colour from the sheet's
 * colour map and its relief from the height map, sampled where the piece lies. Prototype limits: the sheets live in
 * memory, and pieces must be built on the main thread (piece workers do not know the type).
 */
import { PAPER_IMPERFECTIONS, PAPER_SURFACES, PAPER_TYPES, getPaperType } from '../model/papers';
import type { BuiltPiece } from '../build/types';
import type { PaperParams, PaperTypeId } from '../model/types';
import type { Sheet } from './sheet';

export const MILLED = 'milled' as PaperTypeId;
/** The renderer's height of a lift value of 1 (render/Renderer.ts LIFT_MM). */
const LIFT_MM = 3;

interface Entry {
  sheet: Sheet;
  /** Where the layer's own middle lies on the sheet (mm). */
  at: [number, number];
  /** How much the dried sheet buckles (mm). */
  buckle: number;
}
const sheets = new Map<string, Entry>();

function addType(): void {
  if (PAPER_TYPES.some((p) => p.id === MILLED)) return;
  PAPER_TYPES.push({
    ...getPaperType('watercolor'),
    id: MILLED,
    name: 'Handmade paper',
    description: 'Pulled from your own scraps.',
    thicknessMm: 0.4,
    fiberScaleMm: 0.7,
    fiberStrength: 0.45,
    translucency: 0.06,
    dyedThrough: true,
    defaultPrint: 'none',
    tearFiberMm: 2.4,
    edgeFuzz: 1.4,
    cockle: 0.35,
    stiffness: 0.7,
  });
  PAPER_SURFACES[MILLED] = { ...PAPER_SURFACES.watercolor, bump: [0.11, 0.02, 0.005, 0.03], albedo: [0.07, 0.05, 0.12, 0], toothAlbedo: 0.12, whiteFormation: 0.02 };
  PAPER_IMPERFECTIONS[MILLED] = { ...PAPER_IMPERFECTIONS.watercolor, bow: 0.3 };
}

export function registerSheet(id: string, sheet: Sheet, at: [number, number] = [sheet.w / 2, sheet.h / 2], buckle = 0): Partial<PaperParams> {
  addType();
  sheets.set(id, { sheet, at, buckle });
  const tint = '#' + sheet.ground.map((v) => v.toString(16).padStart(2, '0')).join('');
  return { type: MILLED, tint, printMode: 'none', wrinkle: 0, aging: 0, sheet: id } as Partial<PaperParams>;
}

/** The dried sheet's gentle waves, mm above the table (never below it). */
export function buckleAt(x: number, y: number, mm: number): number {
  return mm * (0.5 + 0.27 * Math.sin(x / 19 + y / 41) + 0.23 * Math.sin(y / 13 - x / 33 + 2));
}

/** Gives one built piece its sheet. A piece of any other paper is returned as it came. */
export function dressPiece(p: BuiltPiece, pxPerMm: number): BuiltPiece {
  const id = (p.look.paper as { sheet?: string }).sheet;
  const e = id ? sheets.get(id) : undefined;
  if (!e || p.look.paper.type !== MILLED) return p;
  const { sheet, at, buckle } = e;
  const W = Math.round(sheet.w * sheet.res), H = Math.round(sheet.h * sheet.res);
  const albedo = { width: p.width, height: p.height, data: new Uint8ClampedArray(p.albedo.data) };
  const fields = new Float32Array(p.fields);
  const src = sheet.pixels;
  for (let v = 0, i = 0; v < p.height; v++) {
    const my = (p.y + v + 0.5) / pxPerMm + at[1];
    const sy = Math.min(H - 1.001, Math.max(0, my * sheet.res - 0.5));
    for (let u = 0; u < p.width; u++, i++) {
      const mx = (p.x + u + 0.5) / pxPerMm + at[0];
      const sx = Math.min(W - 1.001, Math.max(0, mx * sheet.res - 0.5));
      const j = Math.floor(sy) * W + Math.floor(sx), fx = sx % 1, fy = sy % 1;
      const a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy;
      for (let k = 0; k < 3; k++) albedo.data[i * 4 + k] = src[j * 4 + k] * a + src[(j + 1) * 4 + k] * b + src[(j + W) * 4 + k] * c + src[(j + W + 1) * 4 + k] * d;
      const h = sheet.height[j] * a + sheet.height[j + 1] * b + sheet.height[j + W] * c + sheet.height[j + W + 1] * d;
      fields[i * 4 + 3] += (h + (buckle ? buckleAt(mx, my, buckle) : 0)) / LIFT_MM;
    }
  }
  return { ...p, albedo, fields, version: `${p.version}:${id}` };
}
