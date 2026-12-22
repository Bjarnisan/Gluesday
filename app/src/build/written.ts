/**
 * A text layer written by hand: its strokes (fonts/handwriting) run through the drawing media (build/marks)
 * into one transparent "ink" piece. No cutting, no glue.
 */
import { writeText } from '../fonts/handwriting/write';
import { resolveLook } from '../model/look';
import { getPaperType } from '../model/papers';
import { getStyle } from '../model/styles';
import type { PaperTypeId, Project, TextLayer } from '../model/types';
import { hashSeed } from '../util/random';
import { renderInk } from './marks/media';
import type { BuiltPiece, SourceContext } from './types';

/** The sheet the writing lands on: a paper shape under the middle of the text, else the card. */
export function paperUnder(project: Project, layer: TextLayer): PaperTypeId {
  let paper = project.background.paper.type;
  const { x, y } = layer.transform;
  for (const l of project.layers) {
    if (l.id === layer.id) break;
    if (l.kind !== 'shape' || !l.visible) continue;
    const s = l.transform.scale / 2;
    if (Math.abs(x - l.transform.x) < l.width * s && Math.abs(y - l.transform.y) < l.height * s) paper = resolveLook(project, l, getStyle(project.styleId)).paper.type;
  }
  return paper;
}

export function buildWritten(project: Project, layer: TextLayer, ctx: SourceContext, pxPerMm: number, hash: string | number): BuiltPiece {
  const look = ctx.look;
  const palette = layer.palette.length ? layer.palette : ['#222222'];
  const canvasMm = project.canvas.widthPx / (project.canvas.dpi / 25.4);
  const text = writeText({
    text: layer.text,
    tool: layer.written!.tool,
    sizeMm: layer.sizeMm,
    skill: look.cut.skill,
    handSeed: hashSeed(0, project.id, 'hand'),
    seed: layer.seed,
    maxWidthMm: (canvasMm * 0.9) / Math.max(0.05, layer.transform.scale),
    align: layer.align,
    letterSpacing: layer.letterSpacing,
    lineSpacing: layer.lineSpacing,
    wonkiness: layer.jitter,
    colorOf: (n) => layer.letterColors[n] ?? (layer.colorMode === 'single' ? palette[0] : palette[n % palette.length]),
  });
  const [x0, y0, x1, y1] = text.box;
  const ox = Math.floor(x0 * pxPerMm), oy = Math.floor(y0 * pxPerMm);
  const w = Math.max(4, Math.ceil(x1 * pxPerMm) - ox), h = Math.max(4, Math.ceil(y1 * pxPerMm) - oy);
  const paper = getPaperType(paperUnder(project, layer));
  const ink = renderInk(w, h, ox, oy, pxPerMm, paper, layer.seed, text.strokes);
  const a = x0 * pxPerMm, b = y0 * pxPerMm, c = x1 * pxPerMm, d = y1 * pxPerMm;
  return {
    key: 'ink',
    x: ox,
    y: oy,
    width: w,
    height: h,
    pad: 0,
    albedo: { width: w, height: h, data: ink.rgba },
    fields: new Float32Array(w * h * 4),
    glue: null,
    look,
    paper,
    elevationMm: 0,
    rings: [[[a, b], [c, b], [c, d], [a, d]]],
    seed: layer.seed,
    version: `ink:${layer.id}:${hash}:${pxPerMm.toFixed(3)}`,
    ink: { multiply: ink.multiply, map: ink.map },
  };
}
