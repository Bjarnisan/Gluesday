/** What a hole has to know of the paper it goes through. */
import { anisotropyOf } from '../cut/scale';
import type { PaperType } from '../model/types';
import type { Poke } from '../model/pokes';
import { holeShape, type HoleShape, type SheetGrain } from './shape';
import type { StampPaper } from './stamp';

export const grainOf = (paper: PaperType, angle: number): SheetGrain => ({ angle, strength: anisotropyOf(paper.id) });

export const rgb01 = (hex: string): [number, number, number] => {
  const v = parseInt(hex.slice(1, 7), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
};

export const stampPaper = (paper: PaperType, thickMm = paper.thicknessMm): StampPaper => ({ core: rgb01(paper.coreColor), thickMm });

const made = new WeakMap<Poke, { key: string; shape: HoleShape }>();
/** The outline of a hole in this paper, made once. */
export function shapeIn(q: Poke, grain: SheetGrain): HoleShape {
  const key = `${grain.angle}|${grain.strength}`, had = made.get(q);
  if (had?.key === key) return had.shape;
  const shape = holeShape(q, grain);
  made.set(q, { key, shape });
  return shape;
}
