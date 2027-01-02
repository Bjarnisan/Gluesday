/** The whole job of a written or drawn layer, free of the DOM: lay it out, draw it. */
import { blockColour } from '../fonts/handwriting/blocks';
import { writeText, type WriteOptions } from '../fonts/handwriting/write';
import { getPaperType } from '../model/papers';
import { dents } from '../model/newMarks';
import type { PaperTypeId } from '../model/types';
import { unpackStroke, type StoredStroke } from './drawing';
import { handStroke } from './marks/hand';
import { hash01 } from '../render/util';
import { grips, layGrip, onPaper, type Grip } from './marks/bite';
import { DENT_REACH } from './marks/dent';
import { renderInk, type Ink } from './marks/media';
import { inkOnSheet, layOn, type Bed } from './marks/bed';
import { reliefOf } from './marks/relief';
import type { MarkStroke } from './marks/types';

/** Margin kept free along the card's edges, mm. */
export const MARGIN = 4;

export interface WriteJob {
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
  /** The layer's written.e: how its lines are made (MarkStroke.edge). */
  edge?: 2 | 3 | 4;
  /** The layer's written.bite: the pen takes hold of its sheet (marks/bite.ts). */
  bite?: 1 | 2;
  /** The layer's written.dent: the pen presses its sheet (marks/dent.ts). */
  dent?: 1 | 2;
}

/** One stroke of a free drawing. */
export interface StrokeJob {
  stroke: StoredStroke;
  pxPerMm: number;
  paper: PaperTypeId;
  seed: number;
  /** The one sheet it lies on and where: then it is laid there at once (build/settle.ts), and not first on paper that lies nowhere in particular. */
  bed?: Bed;
}

/** What a pen left, to be laid on its sheet: other strokes under it changed how it took. */
export interface LayJob {
  lay: Pick<InkResult, 'x' | 'y' | 'width' | 'height' | 'box'> & { grip: Grip };
  bed: Bed;
}

export type InkJob = WriteJob | StrokeJob | LayJob;

export interface InkResult extends Ink {
  /** Texel rect, layer-local build px. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Ink bounds, layer-local build px. */
  box: [number, number, number, number];
  /** (writing with a bite) What the pen would leave, before the paper is asked. */
  grip?: Grip;
}

/** How far to move a span [a, b] to lie inside [lo, hi] (centred when it cannot). */
const inside = (a: number, b: number, lo: number, hi: number): number => (b - a > hi - lo ? (lo + hi - a - b) / 2 : a < lo ? lo - a : b > hi ? hi - b : 0);

const least = (a: number[]): number => a.reduce((x, y) => Math.min(x, y), Infinity), most = (a: number[]): number => a.reduce((x, y) => Math.max(x, y), -Infinity);

/** The texel rect round `box` (layer-local build px), with the strokes drawn into it. */
function render(box: InkResult['box'], pxPerMm: number, paper: PaperTypeId, seed: number, strokes: MarkStroke[], bite = false, bed?: Bed): InkResult {
  // (a sheet gives for a mm round a pressed line: room for that)
  const more = strokes[0]?.dent && dents(strokes[0].tool) ? DENT_REACH * pxPerMm : 0;
  const x = Math.floor(box[0] - more), y = Math.floor(box[1] - more);
  const width = Math.max(4, Math.ceil(box[2] + more) - x), height = Math.max(4, Math.ceil(box[3] + more) - y);
  if (bite && strokes.length && grips(strokes[0].tool)) {
    const grip = layGrip(width, height, x, y, pxPerMm, strokes, getPaperType(paper));
    if (bed) return laidOn({ grip, x, y, width, height, box }, bed);
    const high = reliefOf({ paper, spot: [hash01(seed, 'ink', 'x') * 400, hash01(seed, 'ink', 'y') * 400], grain: [1, 0] });
    return { ...onPaper(grip, width, height, x, y, pxPerMm, getPaperType(paper), high), grip, x, y, width, height, box };
  }
  return { ...renderInk(width, height, x, y, pxPerMm, getPaperType(paper), seed, strokes), x, y, width, height, box };
}

const laidOn = ({ grip, ...at }: LayJob['lay'], bed: Bed): InkResult => ({ ...layOn(grip, at.width, at.height, [inkOnSheet(bed, at.x, at.y)]), grip, ...at });

/** A written message laid out on its card: the strokes in the order they are written, mm from the layer's centre. */
export function layWrite(j: WriteJob): { strokes: MarkStroke[]; box: InkResult['box'] } {
  const { cardW, cardH, cx, cy, scale } = j;
  const palette = j.palette.length ? j.palette : ['#222222'];
  const text = writeText({
    ...j.write,
    maxWidthMm: (cardW - 3 * MARGIN) / scale,
    maxHeightMm: (cardH - 2 * MARGIN) / scale,
    colorOf: (n) => j.letterColors[n] ?? (j.single ? palette[0] : j.write.block ? blockColour(palette, n, j.write.seed, j.write.skill) : palette[n % palette.length]),
  });
  // the card's edges seen from the layer's centre, in the layer's own mm (a turned message is judged unturned)
  const dx = inside(text.box[0], text.box[2], (MARGIN - cx) / scale, (cardW - MARGIN - cx) / scale);
  const dy = inside(text.box[1], text.box[3], (MARGIN - cy) / scale, (cardH - MARGIN - cy) / scale);
  return {
    // (3: crayon and paint are drawn the new way; a felt tip's writing stays as it was at 2)
    strokes: text.strokes.map((s) => ({ ...s, ...(j.edge ? { edge: s.tool === 'felt' ? (2 as const) : j.edge } : {}), ...(j.dent ? { dent: j.dent } : {}), points: s.points.map(([x, y, ...p]) => [x + dx, y + dy, ...p]) })),
    box: [text.box[0] + dx, text.box[1] + dy, text.box[2] + dx, text.box[3] + dy],
  };
}

/** `onLaid` gets a written message's strokes as soon as they are laid out, before the slow drawing. */
export function runInk(j: InkJob, onLaid?: (strokes: MarkStroke[]) => void): InkResult {
  if ('stroke' in j) {
    const st = unpackStroke(j.stroke);
    // room for the tip, a brush's rag and a child's wobble
    const pad = st.widthMm * 0.7 + 2 * (st.shake ?? 0) + 1;
    // (where the hand really goes: at a sharp turn it swings out past its points, and was cut off there)
    const path = handStroke(st, 0), xs = [...st.points.map((p) => p[0]), ...path.map((p) => p.x)], ys = [...st.points.map((p) => p[1]), ...path.map((p) => p.y)];
    const k = j.pxPerMm;
    return render([(least(xs) - pad) * k, (least(ys) - pad) * k, (most(xs) + pad) * k, (most(ys) + pad) * k], k, j.paper, j.seed, [st], !!st.bite, j.bed);
  }
  if ('lay' in j) return laidOn(j.lay, j.bed);
  const { pxPerMm } = j;
  const { strokes, box } = layWrite(j);
  onLaid?.(strokes);
  return render([box[0] * pxPerMm, box[1] * pxPerMm, box[2] * pxPerMm, box[3] * pxPerMm], pxPerMm, j.paper, j.write.seed, strokes, !!j.bite);
}
