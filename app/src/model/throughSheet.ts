/** How much of what a hard pen does to one side of a sheet is there on its other side: build/marks/throughSheet.ts. Apart, for the start of the program asks it. */
import { getPaperType } from './papers';
import type { PaperParams } from './types';

/** From this thickness on nothing comes through, mm, and at this one all that ever does. */
const THICK_MM = 0.27, THIN_MM = 0.1;
/** Share of the groove's depth that the thinnest sheet shows as a ridge, and the most of the ink one sees through it. */
const RIDGE = 0.6, INK = 0.12;

export type Sheet = Pick<PaperParams, 'type' | 'thicknessMm'>;
/** The ridge behind a groove, as a share of its depth: 0 card stock, construction paper a little, printer paper most. */
export function ridgeThrough(paper: Sheet): number {
  const t = getPaperType(paper.type), thick = paper.thicknessMm ?? t.thicknessMm;
  return t.metallic ? 0 : RIDGE * Math.min(1, Math.max(0, (THICK_MM - thick) / (THICK_MM - THIN_MM)));
}
/** How much of the ink is seen from behind: a dyed or thick sheet hides it. */
export function inkThrough(paper: Sheet): number {
  const t = getPaperType(paper.type);
  return ridgeThrough(paper) > 0 ? Math.min(INK, t.showThrough + 0.5 * t.translucency) : 0;
}
