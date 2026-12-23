/**
 * The page printed on the back of newspaper and magazine paper, as it shows through the front (photo quality). The very page of Standard
 * (render/shaders/finish.ts textInk, paper.ts backPrintT), number for number, so that a piece has the same lines and headlines in both.
 */
import { getPaperSurface } from '../../model/papers';
import type { PaperTypeId } from '../../model/types';

const mixed = (x: number, y: number): number => {
  let h = Math.imul((Math.floor(x) + 1048576) | 0, 0x8da6b343) ^ Math.imul((Math.floor(y) + 1048576) | 0, 0xd8163841);
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16;
  return h >>> 0;
};
const hash = (x: number, y: number): number => mixed(x, y) / 4294967296;
/** Four numbers for one letter. */
const four = (x: number, y: number): readonly [number, number, number] => { const a = mixed(x, y), b = mixed(x + 17.3, y + 17.3); return [(a & 0xffff) / 65535, (a >>> 16) / 65535, (b & 0xffff) / 65535]; };
const PAGE = 96, COLUMN = 48, WIDE = 44.5, LINE = 3.2, SLOT = 0.58, ROWS = 30, HIGH = 1.35;

/** A letter in its slot: x from its left edge, y over the baseline, mm. h: which one. aa: how soft its edges are, mm. */
function letter(x: number, y: number, [h, tall, deep]: readonly [number, number, number], stroke: number, aa: number): number {
  const box = (cx: number, cy: number, w: number, t: number): number => Math.min(1, Math.max(0, 0.5 - Math.max(Math.abs(x - cx) - w, Math.abs(y - cy) - t) / aa));
  const kind = Math.floor(h * 10), s = 0.5 * stroke, top = tall < 0.24 || kind === 8 ? 1.95 : HIGH, low = deep < 0.1 ? -0.55 : 0;
  let c = kind === 9 ? 0 : box(0.15, top / 2, s, top / 2);
  if (kind < 2 || kind === 3 || kind === 6 || kind === 7) c = Math.max(c, box(0.42, (HIGH + low) / 2, s, (HIGH - low) / 2));
  if (kind !== 5 && kind !== 8) c = Math.max(c, box(0.285, HIGH - s, 0.135, s));
  if ((kind > 0 && kind < 4) || kind === 7 || kind === 9) c = Math.max(c, box(0.285, s, 0.135, s));
  if (kind === 2 || kind === 9) c = Math.max(c, box(0.285, HIGH / 2, 0.135, 0.9 * s));
  if (kind === 5) c = Math.max(c, box(0.15, HIGH + 0.38, s, s));
  return c;
}

/** Ink of the page at a point, 0..1 (mm). It repeats after 96 mm. */
export function pageInk(px: number, py: number, aa: number): number {
  const x = px - PAGE * Math.floor(px / PAGE), y = py - PAGE * Math.floor(py / PAGE);
  const col = Math.floor(x / COLUMN), cx = x - col * COLUMN, row = Math.floor(y / LINE);
  if (cx > WIDE) return 0;
  const head = 2 + Math.floor(hash(col, 5) * 24);
  if (row >= head && row < head + 3) {
    const k = 2.5, hx = cx / k, slot = Math.floor(hx / SLOT);
    if (hash(slot, col * 31 + 3) < 0.16 || cx > WIDE * (0.55 + 0.4 * hash(col, 9))) return 0;
    return letter(hx - slot * SLOT, (head * LINE + 7.2 - y) / k, four(slot, col * 53 + 11), 0.17, aa / k);
  }
  const end = hash(row, col * 41 + 1), slot = Math.floor(cx / SLOT), line = row * 7 + col * 211;
  if (cx > (end < 0.15 ? WIDE * (0.2 + 0.7 * ((end * 37) % 1)) : WIDE)) return 0;
  if (cx < 1.7 && (hash((row + ROWS - 1) % ROWS, col * 41 + 1) < 0.15 || row === head + 3)) return 0;
  if (hash(slot, line) < 0.17 && hash(slot - 1, line) >= 0.17) return 0;
  return letter(cx - slot * SLOT, 2.3 - (y - row * LINE), four(slot + 0.5, line + 0.5), 0.125, aa);
}

/** What is left of the light of the front at a point (mm) where the back is printed, or null: this paper has nothing on its back. off: where on
 *  the page the piece was cut, mm (Renderer u_seedOff). */
export function backPage(paper: { id: PaperTypeId; showThrough?: number }, thicknessMm: number, off: readonly [number, number], through = paper.showThrough ?? 0): ((x: number, y: number) => number) | null {
  const kind = getPaperSurface(paper.id).backPrint;
  if (!kind || through <= 0.001) return null;
  // (through the sheet the print spreads by about its thickness; seen from the front it is mirrored)
  const aa = Math.max(0.1, 1.6 * thicknessMm), big = kind === 2 ? 1.12 : 1;
  return (x, y) => { const u = x + off[0], v = y + off[1]; return 1 - through * 0.9 * pageInk((37 - 0.9986 * u - 0.0523 * v) / big, (11 - 0.0523 * u + 0.9986 * v) / big, aa); };
}
