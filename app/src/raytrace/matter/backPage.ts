/**
 * The page printed on the back of newspaper and magazine paper, as it shows through the front (photo quality). Laid out as Standard's
 * (render/shaders/finish.ts textInk): columns of letter-like marks, words with gaps, short last lines, one headline to a column.
 */
import { getPaperSurface } from '../../model/papers';
import type { PaperTypeId } from '../../model/types';

const hash = (x: number, y: number): number => {
  let h = Math.imul(x | 0, 0x9e3779b1) ^ Math.imul(y | 0, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
const COLUMN = 48, WIDE = 44.5, LINE = 3.2, SLOT = 0.58, ROWS = 30, HIGH = 1.35;

/** One mark in its slot: x from its left edge, y over the baseline, mm. h: which one. aa: how soft its edges are, mm. */
function mark(x: number, y: number, h: number, stroke: number, aa: number): number {
  const box = (cx: number, cy: number, w: number, t: number): number => Math.min(1, Math.max(0, 0.5 - Math.max(Math.abs(x - cx) - w, Math.abs(y - cy) - t) / aa));
  const kind = Math.floor(h * 10), r = (h * 97) % 1, s = 0.5 * stroke, top = r < 0.24 || kind === 8 ? 1.95 : HIGH, low = r > 0.9 ? -0.55 : 0;
  let c = kind === 9 ? 0 : box(0.15, top / 2, s, top / 2);
  if (kind < 2 || kind === 3 || kind === 6 || kind === 7) c = Math.max(c, box(0.42, (HIGH + low) / 2, s, (HIGH - low) / 2));
  if (kind !== 5 && kind !== 8) c = Math.max(c, box(0.285, HIGH - s, 0.135, s));
  if ((kind > 0 && kind < 4) || kind === 7 || kind === 9) c = Math.max(c, box(0.285, s, 0.135, s));
  return c;
}

/** Ink of the page at a point, 0..1 (mm). */
export function pageInk(x: number, y: number, aa: number): number {
  const col = Math.floor(x / COLUMN), cx = x - col * COLUMN, row = Math.floor(y / LINE);
  if (cx > WIDE) return 0;
  const page = Math.floor(row / ROWS), head = page * ROWS + 2 + Math.floor(hash(col, 5 + page) * 24);
  if (row >= head && row < head + 3) {
    const k = 2.5, hx = cx / k, slot = Math.floor(hx / SLOT);
    if (hash(slot, col * 31 + 3 + page) < 0.16 || cx > WIDE * (0.55 + 0.4 * hash(col, 9 + page))) return 0;
    return mark(hx - slot * SLOT, (head * LINE + 7.2 - y) / k, hash(slot, col * 53 + 11 + page), 0.17, aa / k);
  }
  const end = hash(row, col * 41 + 1), slot = Math.floor(cx / SLOT), line = row * 7 + col * 211;
  if (cx > (end < 0.15 ? WIDE * (0.2 + 0.7 * ((end * 37) % 1)) : WIDE)) return 0;
  if (cx < 1.7 && (hash(row - 1, col * 41 + 1) < 0.15 || row === head + 3)) return 0;
  if (hash(slot, line) < 0.17 && hash(slot - 1, line) >= 0.17) return 0;
  return mark(cx - slot * SLOT, 2.3 - (y - row * LINE), hash(slot + 7919, line), 0.125, aa);
}

/** What is left of the light of the front at a point (mm) where the back is printed, or null: this paper has nothing on its back. */
export function backPage(paper: { id: PaperTypeId; showThrough?: number }, thicknessMm: number, seed: number, through = paper.showThrough ?? 0): ((x: number, y: number) => number) | null {
  const kind = getPaperSurface(paper.id).backPrint;
  if (!kind || through <= 0.001) return null;
  // (through the sheet the print spreads by about its thickness; seen from the front it is mirrored)
  const aa = Math.max(0.1, 1.6 * thicknessMm), big = kind === 2 ? 1.12 : 1, sx = 37 + (seed % 97), sy = 11 + (seed % 53);
  return (x, y) => 1 - through * 0.9 * pageInk((-0.9986 * x + 0.0523 * y) / big + sx, (0.0523 * x + 0.9986 * y) / big + sy, aa);
}
