/** The sheet a project's card is made of (sheet.ts): its paper, its size, whose hands it went through. */
import { getPaperType } from '../model/papers';
import { styleDefaultOf } from '../model/pieceDefaults';
import type { PaperType, PaperTypeId, Project } from '../model/types';
import { bakeSheetMap, bendOf, liftedCorner, rimOf, sheetAtRest, sheetKey, type LiftedCorner, type SheetAtRest, type SheetForm, type SheetMap, type SheetSpec } from './sheet';

/** Set by eye beside real sheets (references 08, 14, 16, 17). A paper without a row gets one from its stiffness and cockle. */
const FORMS: Partial<Record<PaperTypeId, SheetForm>> = {
  // stiff: one clean bend, a corner, hardly a wave
  cardstock: { bow: 4.4, corner: 4.4, cornerRun: 58, most: 6.5, hold: 0.7, waves: 0.6, waveMm: 54, cockle: 0.012, cockleMm: 11, cloud: 0.003, cloudMm: 16 },
  // office paper: soft, takes up damp; never quite down at the edges
  printer: { bow: 3.3, corner: 3.6, cornerRun: 54, most: 5, hold: 0.6, waves: 0.65, waveMm: 41, cockle: 0.02, cockleMm: 13, cloud: 0.003, cloudMm: 12 },
};

export function sheetForm(p: PaperType): SheetForm {
  const soft = 1 - p.stiffness;
  return FORMS[p.id] ?? {
    bow: 3.6 + 0.6 * soft, corner: 2.4 + 1.6 * soft, cornerRun: 60 - 12 * soft, most: 4.5 + soft, hold: 0.26 + 0.06 * soft, waves: 0.42 + 0.3 * soft, waveMm: 56 - 22 * soft, cockle: 0.008 + 0.022 * p.cockle, cockleMm: 12, cloud: 0.003, cloudMm: 14,
  };
}

/** Handling (Finish.handling) at which a sheet is bent as usual; 0 = straight from the packet and pressed flat. */
const USUAL_HANDLING = 0.25;
/** The lid of a scanner presses it down to this. */
const UNDER_LID = 0.25;

/** Null: the card lies dead flat (never handled, or drawn as ink for a printer, or crumpled: that sheet has another shape). */
export function cardSheetSpec(p: Project, underLid = false): SheetSpec | null {
  const handling = p.finish.handling ?? 0;
  if (!(handling > 0.001) || p.finish.pressed || p.crease) return null;
  const mm = 25.4 / p.canvas.dpi, w = p.canvas.widthPx * mm, h = p.canvas.heightPx * mm;
  const bend = bendOf(p.pieceDefaults?.skill ?? styleDefaultOf(p.styleId, 'skill')) * Math.min(1.5, Math.sqrt(handling / USUAL_HANDLING)) * (underLid ? UNDER_LID : 1);
  return { seed: p.id, w, h, grain: w >= h ? 'x' : 'y', form: sheetForm(getPaperType(p.background.paper.type)), bend };
}

/** A fold holds a sheet: each panel bends a little less than a loose card does. */
const FOLDED = 0.9;
/** One panel of a folded card: the same paper with its long bends only. */
export function panelSheet(p: Project): SheetAtRest | null {
  const s = cardSheetSpec(p);
  return s && sheetAtRest({ ...s, bend: FOLDED * s.bend, form: { ...s.form, hold: 0, cockle: 0 } });
}

export interface CardSheet {
  key: string;
  sheet: SheetAtRest;
  /** Height of its edge (sheet.ts rimOf). */
  rim: number[];
  /** Its outline where a corner stands up (sheet.ts liftedCorner). */
  corner: LiftedCorner;
  /** As a picture for the GPU; made when first asked for. */
  map(): SheetMap;
}

let last: CardSheet | null = null;

/** The card's own sheet. The same card gives the same object. */
export function cardSheet(p: Project, underLid = false): CardSheet | null {
  const s = cardSheetSpec(p, underLid);
  if (!s) return null;
  const key = sheetKey(s);
  if (last?.key === key) return last;
  const sheet = sheetAtRest(s);
  let map: SheetMap | null = null;
  return (last = { key, sheet, rim: rimOf(sheet), corner: liftedCorner(sheet), map: () => (map ??= bakeSheetMap(sheet)) });
}
