/**
 * The cut-out kit: every piece of the card once, at its true size, on sheets of the home printer's paper, numbered in
 * the order they are glued. This half is pure (how the pieces are packed); kitDraw.ts draws them. Millimetres.
 */
import { SHEETS, SHEET_MARGIN_MM, type SheetId } from './fold';

/** Room between pieces for the scissors, and under each for its number. */
export const KIT_GAP_MM = 4;
export const KIT_LABEL_MM = 5;

export interface KitItem {
  n: number;
  w: number;
  h: number;
}

export interface Placed {
  n: number;
  sheet: number;
  /** The piece's own box (the number goes under it). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Laid on its side. */
  turned: boolean;
}

/** Where the numbers go on the picture of the finished card (mm): each on its piece, or as near to it as leaves all of them readable. */
export function placeNumbers(at: readonly (readonly [number, number])[], w: number, h: number, apart = 5.8, edge = 3): [number, number][] {
  const taken: [number, number][] = [];
  const free = (x: number, y: number) => x >= edge && y >= edge && x <= w - edge && y <= h - edge && taken.every(([a, b]) => Math.hypot(a - x, b - y) >= apart);
  for (const q of at) {
    const x = Math.min(w - edge, Math.max(edge, q[0]));
    const y = Math.min(h - edge, Math.max(edge, q[1]));
    let spot: [number, number] = [x, y];
    search: for (let r = 0; r < w + h; r += 1.5)
      for (let i = 0; i < (r ? 16 : 1); i++) {
        const c: [number, number] = [x + r * Math.cos((i * Math.PI) / 8), y + r * Math.sin((i * Math.PI) / 8)];
        if (!free(...c)) continue;
        spot = c;
        break search;
      }
    taken.push(spot);
  }
  return taken;
}

/** The room a piece may take on an upright sheet. */
export function kitRoom(sheet: SheetId): { w: number; h: number } {
  const s = SHEETS[sheet];
  return { w: s.shortMm - 2 * SHEET_MARGIN_MM, h: s.longMm - 2 * SHEET_MARGIN_MM - KIT_LABEL_MM };
}

/** 1, or how much everything must shrink so that the largest piece goes on a sheet (the same for all: they must fit). */
export function kitScale(items: readonly { w: number; h: number }[], sheet: SheetId): number {
  const room = kitRoom(sheet);
  return items.reduce((s, i) => Math.min(s, Math.max(Math.min(room.w / i.w, room.h / i.h), Math.min(room.w / i.h, room.h / i.w))), 1);
}

/**
 * Shelf packing, tallest first: rows from the top, a new sheet when a row no longer fits. Every item must fit a sheet
 * one way or the other (see kitScale).
 */
export function packKit(items: readonly KitItem[], sheet: SheetId): { sheets: number; placed: Placed[] } {
  const room = kitRoom(sheet);
  const right = SHEET_MARGIN_MM + room.w;
  const bottom = SHEET_MARGIN_MM + room.h + KIT_LABEL_MM;
  // pieces stay the right way up (a letter on its side is hard to know again); only one that fits no other way is turned
  const laid = items.map((i) => {
    const turned = !(i.w <= room.w + 1e-6 && i.h <= room.h + 1e-6);
    return { n: i.n, w: turned ? i.h : i.w, h: turned ? i.w : i.h, turned };
  });
  // about the same height counts as the same, so that the letters of a word lie in number order
  laid.sort((a, b) => Math.ceil(b.h / 5) - Math.ceil(a.h / 5) || a.n - b.n);
  const placed: Placed[] = [];
  let page = 0;
  let x = SHEET_MARGIN_MM;
  let y = SHEET_MARGIN_MM;
  let row = 0;
  for (const i of laid) {
    // the number needs some width even under a very small piece
    const wide = Math.max(i.w, KIT_LABEL_MM + 2);
    if (x > SHEET_MARGIN_MM && x + wide > right + 1e-6) {
      x = SHEET_MARGIN_MM;
      y += row + KIT_GAP_MM;
      row = 0;
    }
    if (y > SHEET_MARGIN_MM && y + i.h + KIT_LABEL_MM > bottom + 1e-6) {
      page++;
      x = SHEET_MARGIN_MM;
      y = SHEET_MARGIN_MM;
      row = 0;
    }
    placed.push({ n: i.n, sheet: page, x: x + (wide - i.w) / 2, y, w: i.w, h: i.h, turned: i.turned });
    x += wide + KIT_GAP_MM;
    row = Math.max(row, i.h + KIT_LABEL_MM);
  }
  return { sheets: placed.length ? page + 1 : 0, placed: placed.sort((a, b) => a.n - b.n) };
}
