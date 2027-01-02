/**
 * A text layer written by hand: its strokes (fonts/handwriting) run through the drawing media (build/marks, in a
 * worker) into one transparent "ink" piece. No cutting, no glue. The writing always stays on the card.
 */
import { groupIndex } from '../model/groups';
import { resolveLook } from '../model/look';
import { asBackSide } from '../model/pages';
import { getPaperType } from '../model/papers';
import { getStyle } from '../model/styles';
import type { PaperTypeId, Project, TextLayer } from '../model/types';
import { hashSeed } from '../util/random';
import { inkOffThread } from './inkClient';
import type { WriteJob } from './inkRun';
import type { BuiltPiece, SourceContext } from './types';

/** Wonkiness of handwriting that has none of its own: it comes on top of the skill of the hand (fonts/handwriting). */
export const WRITTEN_WONKINESS = 0.4;

/** The sheet the writing lands on: a paper shape under the middle of the text, else the card. */
export function paperUnder(project: Project, layer: TextLayer): PaperTypeId {
  // (seen from behind: it went through the card's own sheet, whatever lies on this page)
  if (layer.reverse) return project.background.paper.type;
  let paper = asBackSide(project).background.paper.type;
  const { x, y } = layer.transform;
  const groups = groupIndex(project);
  for (const l of project.layers) {
    if (l.id === layer.id) break;
    if (l.kind !== 'shape' || !groups.visible(l)) continue;
    const s = l.transform.scale / 2;
    if (Math.abs(x - l.transform.x) < l.width * s && Math.abs(y - l.transform.y) < l.height * s) paper = resolveLook(project, l, getStyle(project.styleId)).paper.type;
  }
  return paper;
}

/** What the pixels of a written layer depend on besides the layer and its look (the builder's cache key). */
export function writtenKey(project: Project, layer: TextLayer): unknown[] {
  const step = (2 * project.canvas.dpi) / 25.4; // the writing is nudged back onto the card: re-placed every 2 mm moved
  const { scale } = layer.transform, [x, y] = layer.writtenAt ?? [layer.transform.x, layer.transform.y];
  return [project.canvas.widthPx, project.canvas.heightPx, project.id, paperUnder(project, layer), scale, Math.round(x / step), Math.round(y / step)];
}

/** The job of writing a layer out (also the making-of film's way to the strokes). */
export function writeJob(project: Project, layer: TextLayer, skill: number, pxPerMm: number): WriteJob {
  const perMm = project.canvas.dpi / 25.4;
  const paper = paperUnder(project, layer);
  return {
    write: {
      text: layer.text,
      tool: layer.written!.tool,
      sizeMm: layer.sizeMm,
      skill,
      handSeed: hashSeed(0, project.id, 'hand'),
      seed: layer.seed,
      align: layer.align,
      letterSpacing: layer.letterSpacing,
      lineSpacing: layer.lineSpacing,
      wonkiness: layer.jitter ?? WRITTEN_WONKINESS,
      ...(layer.written!.flow ? { flow: layer.written!.flow } : {}),
      ...(layer.written!.hand ? { hand: layer.written!.hand } : {}),
      ...(layer.written!.block ? { block: layer.written!.block } : {}),
    },
    palette: layer.palette,
    letterColors: layer.letterColors,
    single: layer.colorMode === 'single',
    cardW: project.canvas.widthPx / perMm,
    cardH: project.canvas.heightPx / perMm,
    // (its reverse: laid out where it was written)
    cx: (layer.writtenAt?.[0] ?? layer.transform.x) / perMm,
    cy: (layer.writtenAt?.[1] ?? layer.transform.y) / perMm,
    scale: Math.max(0.05, layer.transform.scale),
    pxPerMm,
    paper,
    ...(layer.written!.e ? { edge: layer.written!.e } : {}),
    ...(layer.written!.bite ? { bite: layer.written!.bite } : {}),
    ...(layer.written!.dent ? { dent: layer.written!.dent } : {}),
  };
}

export async function buildWritten(project: Project, layer: TextLayer, ctx: SourceContext, pxPerMm: number, hash: string | number): Promise<BuiltPiece> {
  const look = ctx.look;
  const paper = paperUnder(project, layer);
  const ink = await inkOffThread(writeJob(project, layer, look.cut.skill, pxPerMm), layer.id);
  const [a, b, c, d] = ink.box;
  const { width, height } = ink;
  return {
    key: 'ink',
    x: ink.x,
    y: ink.y,
    width,
    height,
    pad: 0,
    albedo: { width, height, data: ink.rgba },
    fields: new Float32Array(width * height * 4),
    glue: null,
    look,
    paper: getPaperType(paper),
    elevationMm: 0,
    rings: [[[a, b], [c, b], [c, d], [a, d]]],
    seed: layer.seed,
    version: `ink:${layer.id}:${hash}:${pxPerMm.toFixed(3)}`,
    ink: { multiply: ink.multiply, map: ink.map, dry: ink.dry, ...(ink.grip ? { grip: ink.grip, ...(layer.written!.bite === 2 ? { goes: true as const } : {}) } : {}), ...(ink.dent ? { dent: true } : {}) },
  };
}
