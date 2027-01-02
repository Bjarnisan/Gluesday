/** The sheet a project's card is made of (sheet.ts): its paper, its size, whose hands it went through. */
import { getPaperType } from '../model/papers';
import { styleDefaultOf } from '../model/pieceDefaults';
import type { Pinch } from '../model/pinches';
import type { PaperType, PaperTypeId, Project } from '../model/types';
import { fibreColour, pinchShape, type PinchShape } from './pinch';
import { bakeSheetMap, bendOf, liftedCorner, rimOf, sheetAtRest, sheetKey, type LiftedCorner, type SheetAtRest, type SheetForm, type SheetMap, type SheetSpec } from './sheet';

/** Set by eye beside real sheets (references 08, 14, 16, 17). A paper without a row gets one from its stiffness and cockle. */
const FORMS: Partial<Record<PaperTypeId, SheetForm>> = {
  // stiff: one clean bend, a corner, hardly a wave
  cardstock: { bow: 4.4, corner: 4.4, cornerRun: 58, most: 6.5, hold: 0.7, waves: 0.6, waveMm: 54, cockle: 0.012, cockleMm: 11, cloud: 0.003, cloudMm: 16 },
  'cardstock-ribbed': { bow: 4.4, corner: 4.4, cornerRun: 58, most: 6.5, hold: 0.7, waves: 0.6, waveMm: 54, cockle: 0.012, cockleMm: 11, cloud: 0.003, cloudMm: 16 },
  'cardstock-canvas': { bow: 4.4, corner: 4.4, cornerRun: 58, most: 6.5, hold: 0.7, waves: 0.6, waveMm: 54, cockle: 0.012, cockleMm: 11, cloud: 0.003, cloudMm: 16 },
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
  /** Its slopes for the light (sheet.ts lightSlopes), where they came with it. */
  slopes?: readonly number[];
  /** As a picture for the GPU; made when first asked for. */
  map(): SheetMap;
}

/** Texels a mm of the map of a card that has a crease or pucker on it: the ridge is a fraction of a mm wide. */
const PINCH_PX_PER_MM = 4;

/**
 * The card's own creases and puckers (model/pinches.ts), in card mm, y down. Null: none, or a sheet that shows none (ink for a printer, or
 * crumpled: that sheet has another shape). `whole`: every crease straight on to the page's edge, without the turn at the card's own fold (Pinch.seen cut, strip).
 */
export function cardPinches(p: Project, which: (q: Pinch) => boolean = () => true, whole = false): PinchShape | null {
  if (!p.pinches || p.finish.pressed || p.crease) return null;
  const mm = 25.4 / p.canvas.dpi;
  const list = p.pinches.list.filter(which);
  return pinchShape(whole ? list.filter((q) => !q.seen?.strip).map((q) => (q.seen?.cut ? { ...q, seen: { ...q.seen, cut: undefined } } : q)) : list, (x, y) => [x * mm, y * mm]);
}

/** How much lighter (or, on white, a trace darker) the broken fibres are than the card, as a share of its light. */
function fibreTone(p: Project): number {
  const bg = p.background;
  if (bg.imageAssetId) return 0.16;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt((bg.color ?? '').slice(i, i + 2), 16) || 0), f = fibreColour(r, g, b);
  const lum = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return Math.min(0.9, (lum(f) / Math.max(20, lum([r, g, b]))) ** 2.2 - 1);
}

/** The light is told that the faces of a crease stand this much steeper than they do: Standard's lamp on the card is soft. Set on renders, 4-8 % between the faces. */
const STEEP = 1.35;

/** The sheet with the creases on it. */
function creased(base: SheetAtRest, marks: PinchShape, tone: number, key: string): SheetAtRest {
  const E = 0.2;
  return {
    key, w: base.w, h: base.h,
    height: (x, y) => base.height(x, y) + marks.z(x, y),
    slope: (x, y) => {
      const [a, b] = base.slope(x, y), z = marks.beside?.(x, y) ?? marks.z;
      return [a + (STEEP * (z(x + E, y) - z(x - E, y))) / (2 * E), b + (STEEP * (z(x, y + E) - z(x, y - E))) / (2 * E)];
    },
    tone: (x, y) => base.tone(x, y) + tone * marks.line(x, y),
  };
}

/** The map of the sheet with creases: the slow shape as ever, taken finer, and the creases added. */
function creasedMap(base: SheetAtRest, sheet: SheetAtRest, marks: PinchShape, tone: number): SheetMap {
  const slow = bakeSheetMap(base), width = Math.round(base.w * PINCH_PX_PER_MM), height = Math.round(base.h * PINCH_PX_PER_MM), data = new Float32Array(4 * width * height);
  const [x0, y0, x1, y1] = marks.box;
  const at = (u: number, v: number, c: number): number => {
    const x = Math.min(slow.width - 1.001, Math.max(0, u * slow.width - 0.5)), y = Math.min(slow.height - 1.001, Math.max(0, v * slow.height - 0.5));
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, o = 4 * (j * slow.width + i) + c, row = 4 * slow.width;
    return (slow.data[o] * (1 - fx) + slow.data[o + 4] * fx) * (1 - fy) + (slow.data[o + row] * (1 - fx) + slow.data[o + row + 4] * fx) * fy;
  };
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const o = 4 * (j * width + i), u = (i + 0.5) / width, v = (j + 0.5) / height, x = u * base.w, y = v * base.h;
      for (let c = 0; c < 4; c++) data[o + c] = at(u, v, c);
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      const [a, b] = sheet.slope(x, y), [p, q] = base.slope(x, y);
      data[o] += a - p;
      data[o + 1] += b - q;
      data[o + 2] += marks.z(x, y);
      data[o + 3] += tone * marks.line(x, y);
    }
  return { width, height, data };
}

const flatSheet = (w: number, h: number): SheetAtRest => ({ key: `flat|${w}|${h}`, w, h, height: () => 0, slope: () => [0, 0], tone: () => 0 });

let last: CardSheet | null = null;

/** The card's own sheet. The same card gives the same object. `pinched` false: without its creases (a view that makes those itself). */
export function cardSheet(p: Project, underLid = false, pinched = true): CardSheet | null {
  const s = cardSheetSpec(p, underLid), marks = pinched ? cardPinches(p) : null;
  if (!s && !marks) return null;
  const mm = 25.4 / p.canvas.dpi, w = p.canvas.widthPx * mm, h = p.canvas.heightPx * mm, tone = marks ? fibreTone(p) : 0;
  const key = `${s ? sheetKey(s) : `flat|${w}|${h}`}${marks ? `|${JSON.stringify(p.pinches!.list)}|${tone.toFixed(3)}` : ''}`;
  if (last?.key === key) return last;
  const base = s ? sheetAtRest(s) : flatSheet(w, h), sheet = marks ? creased(base, marks, tone, key) : base;
  let map: SheetMap | null = null;
  return (last = { key, sheet, rim: rimOf(sheet), corner: liftedCorner(base), map: () => (map ??= marks ? creasedMap(base, sheet, marks, tone) : bakeSheetMap(sheet)) });
}
