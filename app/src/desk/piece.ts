/**
 * What the desk needs to know about a piece on the card: its cut outline in mm, the tool, the paper and the print. Pure: the
 * built outline (engine/build) is handed in as plain data, so a test or a worker can use it.
 */
import type { CutToolId, ID, Layer, PieceLook, Project, RGB, Vec2 } from '../model/types';
import { resolveLook } from '../model/look';
import { pieceFootprint } from '../model/peelMarks';
import { layerScaleXY } from '../engine/layerGeometry';
import { resolveLetterColors } from '../fonts/layout';
import { compactOutline, type Box } from './geometry';
import { showsOwnColour } from '../cut/tornLine';
import { ladderToResearch } from '../model/skill';
import { getPaperType } from '../model/papers';
import type { DeskOutline, DeskPaper } from './types';

/** The part of a BuiltLayer (build/types.ts) that is read. */
export interface BuiltOutline {
  buildScale: number;
  version?: string;
  pieces: readonly { key: string; rings: readonly (readonly Vec2[])[]; look?: PieceLook }[];
}
/** Gives the newest build of a layer, or undefined while there is none. */
export type OutlineSource = (id: ID) => BuiltOutline | undefined;

export interface PieceDesc {
  tool: CutToolId;
  paper: DeskPaper;
  out: DeskOutline;
  /** The sheet the piece was cut from, mm in the piece's frame: the printed photo, or null for plain paper. */
  sheet: Box | null;
}

type PaperLayer = Extract<Layer, { kind: 'image' | 'text' | 'shape' }>;
// (writing and drawing done with a pen is ink, not cut paper: no offcuts, no scrap)
export const isPaperPiece = (l: Layer | undefined): l is PaperLayer => !!l && (l.kind === 'image' || l.kind === 'shape' || (l.kind === 'text' && !l.written));

const MM_PER_INCH = 25.4;
const mmPerPx = (p: Pick<Project, 'canvas'>): number => MM_PER_INCH / Math.max(1, p.canvas.dpi);
const r2 = (v: number): number => Math.round(v * 100) / 100;

/** The size the edges were cut at (CUT-081): resizing inside the free band never changes what was cut away. */
function cutSize(l: Layer): [number, number] {
  return layerScaleXY({ scale: l.cutScale !== undefined && l.cutScale > 0 ? l.cutScale : l.transform.scale, aspect: l.transform.aspect });
}

/** Colour of the letter a built piece shows (piece keys are `g<index in the text>`, `chip<index>`...). */
function letterColour(l: Extract<Layer, { kind: 'text' }>, key: string, nth: number, colours: readonly (RGB | null)[]): RGB {
  const m = /(\d+)$/.exec(key);
  const i = m ? Number(m[1]) : nth;
  if (!key.startsWith('g') && l.backingColor) return l.backingColor;
  return colours[i] ?? l.palette[0] ?? '#ffffff';
}

/** A stand-in outline from the size of the layer, for a piece that was never built (hidden, or no engine). */
function roughOutline(project: Project, l: PaperLayer): { rings: Vec2[][]; key: string }[] {
  const f = pieceFootprint({ ...l, transform: { ...l.transform, scale: 1, aspect: 1 } } as Layer, project.canvas.dpi);
  if (!f) return [];
  const [sx, sy] = cutSize(l);
  const hw = (f.w * sx) / 2, hh = (f.h * sy) / 2;
  if (l.kind === 'text') {
    const lines = l.text.split('\n');
    const out: { rings: Vec2[][]; key: string }[] = [];
    const lh = (2 * hh) / lines.length;
    let i = 0;
    lines.forEach((line, row) => {
      const w = (2 * hw) / Math.max(1, ...lines.map((x) => x.length));
      [...line].forEach((ch, col) => {
        const at = i++;
        if (!ch.trim()) return;
        const x = (col - line.length / 2) * w, y = -hh + row * lh;
        out.push({ key: `g${at}`, rings: [[[x + 0.08 * w, y + 0.15 * lh], [x + 0.92 * w, y + 0.15 * lh], [x + 0.92 * w, y + 0.85 * lh], [x + 0.08 * w, y + 0.85 * lh]]] });
      });
      i++; // (the line break)
    });
    return out;
  }
  if (l.kind === 'shape' && l.shape === 'polygon' && l.points && l.points.length >= 3) {
    const k = mmPerPx(project);
    return [{ key: 'main', rings: [l.points.map(([x, y]) => [x * sx * k, y * sy * k] as Vec2)] }];
  }
  const box = l.kind === 'image' || l.shape === 'rect' || l.shape === 'gift';
  const ring: Vec2[] = box
    ? [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]
    : Array.from({ length: 48 }, (_, i) => [Math.cos((i / 48) * 2 * Math.PI) * hw, Math.sin((i / 48) * 2 * Math.PI) * hh] as Vec2);
  return [{ key: 'main', rings: [ring] }];
}

/**
 * Describes a piece as cut. With `built` the outline is the real one; without it a rough stand-in (only right for a piece
 * nobody ever saw: callers that can wait for the build should). `only`: just these letters.
 */
export function describePiece(project: Project, layer: PaperLayer, built?: BuiltOutline, only?: (key: string) => boolean): PieceDesc | null {
  const look = built?.pieces[0]?.look ?? resolveLook(project, layer);
  const [sx, sy] = cutSize(layer);
  const mm = mmPerPx(project);
  const usable = built && built.buildScale > 0 && built.pieces.some((p) => p.rings.length);
  const kx = usable ? (sx * mm) / built.buildScale : 1;
  const ky = usable ? (sy * mm) / built.buildScale : 1;
  const all = usable ? built.pieces.map((p) => ({ key: p.key, rings: p.rings.map((r) => r.map(([x, y]) => [x * kx, y * ky] as Vec2)) })) : roughOutline(project, layer);

  const parts = only ? all.filter((p) => only(p.key)) : all;
  const out: DeskOutline = [];
  const colours: RGB[] = [];
  const own = layer.kind === 'text' ? resolveLetterColors(layer) : []; // (the same answer the letters were cut with: spaces do not count)
  parts.forEach((p, i) => {
    for (const piece of compactOutline(p.rings)) {
      out.push(piece);
      if (layer.kind === 'text') colours.push(letterColour(layer, p.key, i, own));
    }
  });
  if (!out.length) return null;

  const paper: DeskPaper = { t: look.paper.type };
  if (showsOwnColour(look.paper.printMode, getPaperType(look.paper.type).defaultPrint)) paper.own = true;
  const r = Math.round(ladderToResearch(look.cut.skill) * 100) / 100;
  if (r !== ladderToResearch(0.5)) paper.r = r;
  let sheet: Box | null = null;
  if (layer.kind === 'image') {
    const w = layer.crop.w * layer.sourceScale * sx * mm, h = layer.crop.h * layer.sourceScale * sy * mm;
    if (look.paper.printMode !== 'silhouette') {
      const { x, y, w: cw, h: ch } = layer.crop;
      paper.pic = { a: layer.sourceAssetId, crop: [r2(x), r2(y), r2(cw), r2(ch)], w: r2(w), h: r2(h) };
      sheet = { x0: -w / 2, y0: -h / 2, x1: w / 2, y1: h / 2 };
    }
    if (look.paper.tint) paper.c = look.paper.tint;
  } else if (layer.kind === 'shape') {
    if (layer.fill.kind === 'color') paper.c = layer.fill.color;
  } else {
    paper.c = colours.every((c) => c === colours[0]) ? colours[0] : colours;
  }
  if (layer.grainAngle) paper.g = Math.round(layer.grainAngle * 1000) / 1000;
  return { tool: look.cut.tool, paper, out, sheet };
}

/** Everything about a layer that a new cut would change (not its size: a resize is never a recut, DOC-199). */
export function cutKey(l: Layer): string {
  if (!isPaperPiece(l)) return '';
  const own: unknown[] = [l.look.cut ?? null];
  if (l.kind === 'image') own.push(l.sourceAssetId, l.maskAssetId, l.crop.x, l.crop.y, l.crop.w, l.crop.h);
  else if (l.kind === 'text') own.push(l.text, l.fontId, l.backing);
  else own.push(l.shape, l.points ?? null);
  return JSON.stringify(own);
}
