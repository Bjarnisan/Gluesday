/**
 * A printed card as paper: the page(s) of a folded card, or of a flat card with bleed and cutting marks for a print
 * shop. Pure: millimetres in, millimetres out. choices.ts decides when it applies, run.ts draws it.
 */
import { BLEED_MM, MARK_MM, SHEET_MARGIN_MM, cropMarks, envelopeFor, foldLayout, foldMarks, panelOf, type Edges, type Face, type FoldLayout, type Line, type Rect, type SheetId } from './fold';

/** A face besides the front that has a picture of its own (a real page of the card). */
export interface FacePlan {
  face: Exclude<Face, 'front'>;
  page: 0 | 1;
  box: Rect;
  turned: boolean;
  cut: Edges;
  /** Nothing on it: the card's colour only. */
  blank: boolean;
}

export interface PaperPlan {
  pageW: number;
  pageH: number;
  /** Where the card's front goes (its cut edges, without bleed). */
  front: Rect;
  /** How far the front picture runs past its cut edges, mm (0 = not at all). */
  bleedMm: number;
  cut: Edges;
  lines: Line[];
  trim?: Rect;
  bleed?: Rect;
  /** Typed message on the inside, as the second page. */
  message: { box: Rect; text: string } | null;
  /** The card's own other pages, in place of the message. */
  others: FacePlan[];
  layout: FoldLayout | null;
}

const ALL: Edges = { left: true, top: true, right: true, bottom: true };

const grow = (r: Rect, by: number): Rect => ({ x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by });
const move = (r: Rect, d: number): Rect => ({ ...r, x: r.x + d, y: r.y + d });
const moveLine = (l: Line, d: number): Line => ({ ...l, x1: l.x1 + d, y1: l.y1 + d, x2: l.x2 + d, y2: l.y2 + d });

/**
 * `sheet` = the paper in the home printer; null = a print shop, whose page is the card plus room for bleed and marks.
 * A flat card at home needs none of this (its page is the card): callers ask only for folded or shop.
 */
export function paperPlan(cardW: number, cardH: number, o: { folded: boolean; sheet: SheetId | null; bleed: boolean; marks: boolean; message: string; fold?: 'side' | 'top'; pages?: readonly Exclude<Face, 'front'>[]; empty?: readonly Exclude<Face, 'front'>[] }): PaperPlan {
  const pad = o.sheet ? 0 : o.marks ? BLEED_MM + MARK_MM : o.bleed ? BLEED_MM : 0;
  const layout = o.folded ? foldLayout(cardW, cardH, o.sheet, SHEET_MARGIN_MM, o.fold) : null;
  const faces = [...(o.pages ?? []).map((face) => ({ face, blank: false })), ...(o.empty ?? []).map((face) => ({ face, blank: true }))];
  const others: FacePlan[] = layout
    ? faces.map(({ face, blank }) => {
        const f = panelOf(layout, face);
        return { face, blank, page: f.page, turned: f.turned, cut: f.cut, box: move(f.box, pad) };
      })
    : [];
  const flat: Rect = layout ? layout.flat : { x: 0, y: 0, w: cardW, h: cardH };
  const trim = move(flat, pad);
  const panel = layout ? panelOf(layout, 'front') : null;
  const front = move(panel ? panel.box : flat, pad);
  const marks = o.marks || !!o.sheet;
  // words go where nothing of the card's own is
  const text = o.folded && !others.some((f) => f.page === 1 && !f.blank) ? o.message.trim() : '';
  return {
    pageW: (layout ? layout.sheetW : cardW) + 2 * pad,
    pageH: (layout ? layout.sheetH : cardH) + 2 * pad,
    front,
    bleedMm: !o.sheet && o.bleed ? BLEED_MM : 0,
    cut: panel ? panel.cut : ALL,
    lines: marks ? [...cropMarks(flat), ...(layout ? foldMarks(layout) : [])].map((l) => moveLine(l, pad)) : [],
    trim: o.sheet ? undefined : trim,
    bleed: !o.sheet && o.bleed ? grow(trim, BLEED_MM) : undefined,
    message: text && layout ? { box: move(panelOf(layout, 'insideRight').box, pad), text } : null,
    others,
    layout,
  };
}

/** A face's box with its bleed: where the grown picture goes. */
export function bledBox(p: PaperPlan, face: { box: Rect; cut: Edges } = { box: p.front, cut: p.cut }): Rect {
  const b = p.bleedMm;
  const l = face.cut.left ? b : 0;
  const t = face.cut.top ? b : 0;
  return { x: face.box.x - l, y: face.box.y - t, w: face.box.w + l + (face.cut.right ? b : 0), h: face.box.h + t + (face.cut.bottom ? b : 0) };
}

/** "It fits a C6 envelope." */
export function envelopeText(wMm: number, hMm: number): string {
  const e = envelopeFor(wMm, hMm);
  return e ? `It fits a ${e.name} envelope (${e.s} × ${e.l} mm).` : 'No common envelope is large enough for it.';
}
