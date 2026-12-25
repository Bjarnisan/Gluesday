/** What a hole has to know of the paper it goes through. */
import { anisotropyOf } from '../cut/scale';
import type { PaperType } from '../model/types';
import type { Poke } from '../model/pokes';
import { COARSE, holeForm, liftMm, type HoleForm } from './form';
import { formStamp, outlineOf } from './lightForm';
import { holeShape, type HoleShape, type SheetGrain } from './shape';
import { holeStamp, reachMm, type HoleStamp, type StampPaper } from './stamp';

export const grainOf = (paper: PaperType, angle: number): SheetGrain => ({ angle, strength: anisotropyOf(paper.id) });

export const rgb01 = (hex: string): [number, number, number] => {
  const v = parseInt(hex.slice(1, 7), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
};

export const stampPaper = (paper: PaperType, thickMm = paper.thicknessMm): StampPaper => ({ thickMm });

/** The torn middle of a sheet, 0..1: its own colour there (model/paperSides.ts), paler, as loose fibres are. */
export const tornRim = (core: readonly [number, number, number]): [number, number, number] => core.map((v) => v + 0.3 * (1 - v)) as [number, number, number];

/** What a sheet is like to tear (holes of version 2). */
export interface HoleSheet { thickMm: number; fibreMm: number; fuzz: number; film?: boolean }
export const sheetOf = (paper: PaperType, thickMm = paper.thicknessMm): HoleSheet => ({ thickMm, fibreMm: paper.tearFiberMm, fuzz: Math.max(0.4, paper.edgeFuzz) });
/** A hole of version 2 is a body: its outline is what one sees of it. */
export interface FormShape extends HoleShape { form: HoleForm; roomMm: number }
const isForm = (s: HoleShape): s is FormShape => 'form' in s;

function formShape(q: Poke, grain: SheetGrain, sheet: HoleSheet): FormShape {
  const roomMm = sheet.thickMm + liftMm(q, sheet.thickMm), form = holeForm(q, { ...sheet, roomMm, grain }, COARSE), ring = outlineOf(form);
  return { ring, r: form.r, far: Math.max(...ring.map(([x, y]) => Math.hypot(x, y))), tears: [], flap: null, lean: { a: 0, by: 0 }, rough: 1 - q.s, form, roomMm };
}

const made = new WeakMap<Poke, { key: string; shape: HoleShape }>();
/** The outline of a hole in this paper, made once. */
export function shapeIn(q: Poke, grain: SheetGrain, sheet: HoleSheet = { thickMm: 0.25, fibreMm: 0.8, fuzz: 1 }): HoleShape {
  const key = q.f === 2 ? `${grain.angle}|${grain.strength}|${Object.values(sheet).join('|')}` : `${grain.angle}|${grain.strength}`, had = made.get(q);
  if (had?.key === key) return had.shape;
  const shape = q.f === 2 ? formShape(q, grain, sheet) : holeShape(q, grain);
  made.set(q, { key, shape });
  return shape;
}

/** The picture of a hole, of either version (stamp.ts); and how far from its middle it changes the paper, mm. */
export const pictureOf = (q: Poke, s: HoleShape, paper: StampPaper, w: number, h: number, cx: number, cy: number, px: readonly [number, number, number, number]): HoleStamp =>
  isForm(s) ? formStamp(q, s.form, s.ring, s.roomMm, w, h, cx, cy, px) : holeStamp(q, s, paper, w, h, cx, cy, px);
export const reachOf = (s: HoleShape): number => (isForm(s) ? s.form.reach : reachMm(s));
