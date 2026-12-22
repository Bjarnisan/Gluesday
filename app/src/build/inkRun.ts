/** The whole job of a written layer, free of the DOM: lay the text out, keep it on the card, draw it. */
import { writeText, type WriteOptions } from '../fonts/handwriting/write';
import { getPaperType } from '../model/papers';
import type { PaperTypeId } from '../model/types';
import { renderInk, type Ink } from './marks/media';

/** Margin kept free along the card's edges, mm. */
export const MARGIN = 4;

export interface InkJob {
  write: Omit<WriteOptions, 'colorOf' | 'maxWidthMm' | 'maxHeightMm'>;
  palette: string[];
  letterColors: (string | null)[];
  single: boolean;
  /** Card size and the layer's centre on it, mm; the layer's scale. */
  cardW: number;
  cardH: number;
  cx: number;
  cy: number;
  scale: number;
  pxPerMm: number;
  paper: PaperTypeId;
}

export interface InkResult extends Ink {
  /** Texel rect, layer-local build px. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Ink bounds, layer-local build px. */
  box: [number, number, number, number];
}

/** How far to move a span [a, b] to lie inside [lo, hi] (centred when it cannot). */
const inside = (a: number, b: number, lo: number, hi: number): number => (b - a > hi - lo ? (lo + hi - a - b) / 2 : a < lo ? lo - a : b > hi ? hi - b : 0);

export function runInk(j: InkJob): InkResult {
  const { cardW, cardH, cx, cy, scale, pxPerMm } = j;
  const palette = j.palette.length ? j.palette : ['#222222'];
  const text = writeText({
    ...j.write,
    maxWidthMm: (cardW - 3 * MARGIN) / scale,
    maxHeightMm: (cardH - 2 * MARGIN) / scale,
    colorOf: (n) => j.letterColors[n] ?? (j.single ? palette[0] : palette[n % palette.length]),
  });
  // the card's edges seen from the layer's centre, in the layer's own mm (a turned message is judged unturned)
  const dx = inside(text.box[0], text.box[2], (MARGIN - cx) / scale, (cardW - MARGIN - cx) / scale);
  const dy = inside(text.box[1], text.box[3], (MARGIN - cy) / scale, (cardH - MARGIN - cy) / scale);
  const strokes = text.strokes.map((s) => ({ ...s, points: s.points.map(([x, y, ...p]) => [x + dx, y + dy, ...p]) }));
  const box: InkResult['box'] = [(text.box[0] + dx) * pxPerMm, (text.box[1] + dy) * pxPerMm, (text.box[2] + dx) * pxPerMm, (text.box[3] + dy) * pxPerMm];
  const x = Math.floor(box[0]), y = Math.floor(box[1]);
  const width = Math.max(4, Math.ceil(box[2]) - x), height = Math.max(4, Math.ceil(box[3]) - y);
  return { ...renderInk(width, height, x, y, pxPerMm, getPaperType(j.paper), j.write.seed, strokes), x, y, width, height, box };
}
