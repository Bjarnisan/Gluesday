/** Where a sheet of handmade paper lies: beside the card, never on it while there is desk to lie on, and always inside the window. Pure. */
import type { Lying } from '../desk/top';
import type { HandSheet } from '../model/types';

/** A sheet as it lies on the desk, mm, and the pixels per mm of its picture. */
export const W = 80, H = 58, RES = 4;

export interface FlatView {
  zoom: number;
  panX: number;
  panY: number;
  dpi: number;
  /** Width of the card, canvas px. */
  cardW: number;
}

/** Its turn, degrees clockwise. */
export const turnOf = (s: Pick<HandSheet, 'seed'>): number => ((s.seed % 90) - 45) / 12;

/** Straight down, on screen: CSS px in a viewport of `host`. */
export function placeOf(sheet: Pick<HandSheet, 'x' | 'y'>, index: number, v: FlatView, host: { w: number; h: number }): { x: number; y: number; w: number; h: number } {
  const k = v.zoom / (25.4 / v.dpi);
  const left = v.panX, right = v.panX + v.cardW * v.zoom;
  const onLeft = sheet.x * k < (v.cardW * v.zoom) / 2;
  const w = Math.max(96, Math.min(W * k, (onLeft ? left : host.w - right) - 16));
  const h = (w * H) / W;
  const x = onLeft ? Math.max(8, left - w - 8) : Math.min(host.w - w - 8, right + 8);
  const y = Math.min(host.h - h - 70, Math.max(56, v.panY + sheet.y * k - h / 2 + index * 22));
  return { x, y, w, h };
}

/**
 * The same place on the desk itself, card mm, for the tilted view. (Zoomed in so far that there is no desk beside the card the sheet lies
 * over the card on screen: on the desk it lies beside it.)
 */
export function lyingOf(sheet: Pick<HandSheet, 'id' | 'x' | 'y' | 'seed'>, index: number, v: FlatView, host: { w: number; h: number }): Lying {
  const p = placeOf(sheet, index, v, host), mm = 25.4 / v.dpi / v.zoom, card = (v.cardW * 25.4) / v.dpi;
  const w = Math.min(W, p.w * mm), h = (w * H) / W, x = (p.x - v.panX) * mm;
  const beside = x + (p.w * mm) / 2 < card / 2 ? Math.min(x, -w - 1) : Math.max(x, card + 1);
  return { id: sheet.id, x: beside, y: (p.y - v.panY) * mm, w, h, turn: (turnOf(sheet) * Math.PI) / 180 };
}
