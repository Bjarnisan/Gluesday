/**
 * Printed cards as paper: where the panels of a folded card lie on a sheet, cutting marks, fold marks, bleed and the
 * envelope that fits. All in millimetres from the sheet's top-left corner. Pure: no DOM.
 *
 * A folded card has four faces. `front` is the card as designed; `insideRight` takes a typed message today; `back` and
 * `insideLeft` are there for the four-page card (their pages only need a picture).
 */

import { SHEET, type PageId } from '../model/pages';

export type SheetId = 'a4' | 'letter';
export const SHEETS: Record<SheetId, { name: string; shortMm: number; longMm: number }> = {
  a4: { name: 'A4', shortMm: 210, longMm: 297 },
  letter: { name: 'US Letter', shortMm: 215.9, longMm: 279.4 },
};

/** White a home printer cannot print on, and room for the marks, mm. */
export const SHEET_MARGIN_MM = 8;
export const BLEED_MM = 3;
export const MARK_MM = 5;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Line {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  dashed?: boolean;
}

export interface Edges {
  left: boolean;
  top: boolean;
  right: boolean;
  bottom: boolean;
}

export type Face = 'front' | 'back' | 'insideLeft' | 'insideRight';

const FACE_OF: Record<PageId, Face> = { front: 'front', back: 'back', 'inside-left': 'insideLeft', 'inside-right': 'insideRight' };

export interface Panel {
  face: Face;
  /** 0 = the outside of the sheet, 1 = the inside (printed on its back). */
  page: 0 | 1;
  box: Rect;
  /** Printed upside down in the flat sheet, so that it reads upright once folded. */
  turned: boolean;
  /** Which edges are cut edges (bleed belongs there; the fold side gets none). */
  cut: Edges;
}

export interface FoldLayout {
  sheetW: number;
  sheetH: number;
  /** Part of the card's true size (1 = true size). */
  scale: number;
  /** The unfolded card on the sheet. */
  flat: Rect;
  /** 'side': opens like a book. 'top': lifts open (wide cards). */
  fold: 'side' | 'top';
  /** For printing on both sides: the edge the sheet flips on. */
  flip: 'short' | 'long';
  panels: Panel[];
}

/**
 * Lay a folded card out. `sheet` null = the page is the unfolded card itself (a print shop trims it).
 * Never enlarges, never crops: a card too large for the sheet is made smaller.
 */
export function foldLayout(cardW: number, cardH: number, sheet: SheetId | null, margin = SHEET_MARGIN_MM, how?: 'side' | 'top'): FoldLayout {
  // (a card with pages says how it opens; otherwise a wide card lifts open and the others open like a book)
  const fold = how ?? (cardW > cardH ? 'top' : 'side');
  const flatW = fold === 'side' ? cardW * 2 : cardW;
  const flatH = fold === 'side' ? cardH : cardH * 2;
  let sheetW = flatW;
  let sheetH = flatH;
  let scale = 1;
  if (sheet) {
    const { shortMm, longMm } = SHEETS[sheet];
    const fit = (w: number, h: number) => Math.min(1, (w - 2 * margin) / flatW, (h - 2 * margin) / flatH);
    const wide = fit(longMm, shortMm);
    const tall = fit(shortMm, longMm);
    const landscape = wide > tall || (wide === tall && flatW >= flatH);
    sheetW = landscape ? longMm : shortMm;
    sheetH = landscape ? shortMm : longMm;
    scale = landscape ? wide : tall;
  }
  const flat = { x: (sheetW - flatW * scale) / 2, y: (sheetH - flatH * scale) / 2, w: flatW * scale, h: flatH * scale };
  // the sheet turns around an axis parallel to the fold, so the inside comes out upright
  const flip = (fold === 'side') === sheetW > sheetH ? 'short' : 'long';

  // (where each page lies on the sheet, and which way up, is the page model's: SHEET)
  const panel = (id: PageId, page: 0 | 1, second: boolean): Panel => {
    const box = fold === 'side' ? { x: flat.x + (second ? flat.w / 2 : 0), y: flat.y, w: flat.w / 2, h: flat.h } : { x: flat.x, y: flat.y + (second ? flat.h / 2 : 0), w: flat.w, h: flat.h / 2 };
    const cut = fold === 'side' ? { left: !second, right: second, top: true, bottom: true } : { left: true, right: true, top: !second, bottom: second };
    return { face: FACE_OF[id], page, box, turned: SHEET[fold].turned.includes(id), cut };
  };
  return {
    sheetW,
    sheetH,
    scale,
    flat,
    fold,
    flip,
    panels: [...SHEET[fold].outside.map((id, i) => panel(id, 0, i === 1)), ...SHEET[fold].inside.map((id, i) => panel(id, 1, i === 1))],
  };
}

export const panelOf = (l: FoldLayout, face: Face): Panel => l.panels.find((p) => p.face === face)!;

/** Short lines off each corner of `trim`, starting `gap` mm outside it (never on the card). */
export function cropMarks(trim: Rect, gap = BLEED_MM, len = MARK_MM): Line[] {
  const out: Line[] = [];
  for (const [x, sx] of [
    [trim.x, -1],
    [trim.x + trim.w, 1],
  ]) {
    for (const [y, sy] of [
      [trim.y, -1],
      [trim.y + trim.h, 1],
    ]) {
      out.push({ x1: x + sx * gap, y1: y, x2: x + sx * (gap + len), y2: y });
      out.push({ x1: x, y1: y + sy * gap, x2: x, y2: y + sy * (gap + len) });
    }
  }
  return out;
}

/** Dashed ticks at both ends of the fold, outside the card. */
export function foldMarks(l: FoldLayout, gap = BLEED_MM, len = MARK_MM): Line[] {
  const f = l.flat;
  if (l.fold === 'side') {
    const x = f.x + f.w / 2;
    return [
      { x1: x, y1: f.y - gap - len, x2: x, y2: f.y - gap, dashed: true },
      { x1: x, y1: f.y + f.h + gap, x2: x, y2: f.y + f.h + gap + len, dashed: true },
    ];
  }
  const y = f.y + f.h / 2;
  return [
    { x1: f.x - gap - len, y1: y, x2: f.x - gap, y2: y, dashed: true },
    { x1: f.x + f.w + gap, y1: y, x2: f.x + f.w + gap + len, y2: y, dashed: true },
  ];
}

export interface BleedPart {
  /** Source rectangle in the picture, px. */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** Where it goes, in the grown picture, px. */
  dx: number;
  dy: number;
  flipX: boolean;
  flipY: boolean;
}

/** Bleed by mirroring: the pieces that grow a w x h picture by `b` px on its cut edges. */
export function bleedParts(w: number, h: number, b: number, cut: Edges): { width: number; height: number; parts: BleedPart[] } {
  const l = cut.left ? b : 0;
  const t = cut.top ? b : 0;
  const width = w + l + (cut.right ? b : 0);
  const height = h + t + (cut.bottom ? b : 0);
  const cols = [{ sx: 0, sw: w, dx: l, flip: false }, ...(cut.left ? [{ sx: 0, sw: b, dx: 0, flip: true }] : []), ...(cut.right ? [{ sx: w - b, sw: b, dx: l + w, flip: true }] : [])];
  const rows = [{ sy: 0, sh: h, dy: t, flip: false }, ...(cut.top ? [{ sy: 0, sh: b, dy: 0, flip: true }] : []), ...(cut.bottom ? [{ sy: h - b, sh: b, dy: t + h, flip: true }] : [])];
  const parts = rows.flatMap((r) => cols.map((c) => ({ sx: c.sx, sy: r.sy, sw: c.sw, sh: r.sh, dx: c.dx, dy: r.dy, flipX: c.flip, flipY: r.flip })));
  return { width, height, parts };
}

/** Common envelopes, mm (short x long side). */
const ENVELOPES: { name: string; s: number; l: number }[] = [
  { name: 'C6', s: 114, l: 162 },
  { name: '5 × 7 inch', s: 133, l: 184 },
  { name: 'square 160 mm', s: 160, l: 160 },
  { name: 'C5', s: 162, l: 229 },
  { name: 'C4', s: 229, l: 324 },
];

/** The smallest common envelope the finished card slides into, or null. */
export function envelopeFor(w: number, h: number): { name: string; s: number; l: number } | null {
  const s = Math.min(w, h);
  const l = Math.max(w, h);
  return ENVELOPES.filter((e) => e.s - s >= 4 && e.l - l >= 4).sort((a, b) => a.s * a.l - b.s * b.l)[0] ?? null;
}
