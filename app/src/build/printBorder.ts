/**
 * The white border of a print from a photo shop. It is part of the print's rectangle (the crop of the picture): the picture is made a
 * little smaller to stand inside it, and whatever is cut out of the print afterwards cuts the border with it. Only photo paper has it.
 */
import type { PrintFrame, SourceContext } from './types';
import type { ImageLayer } from '../model/types';

/** Widest border there is, mm. */
export const PRINT_BORDER_MAX_MM = 8;

export const isPhotoPaper = (id: string): boolean => id === 'glossy-photo' || id === 'matte-photo';

/** The stored value made safe; undefined = no border. */
export function printBorderMm(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(v, PRINT_BORDER_MAX_MM) : undefined;
}

/** `w`, `h`: the print's rectangle in build px. The border is `mm` wide on the card as the piece lies there, however it was stretched. */
export function printFrame(layer: ImageLayer, ctx: SourceContext, w: number, h: number): { frame?: PrintFrame } {
  const mm = printBorderMm(layer.printBorderMm);
  if (mm === undefined || !isPhotoPaper(ctx.look.paper.type)) return {};
  const by = (mm * ctx.pxPerMm * ctx.buildScale) / (Math.abs(layer.transform.scale) || 1);
  const bx = by / (layer.transform.aspect || 1);
  // (never more than a quarter of the print: a picture must be left)
  return { frame: { w, h, bx: Math.min(bx, w / 4), by: Math.min(by, h / 4) } };
}

/**
 * Paint the white of the print and set the canvas up so that what is drawn next (the picture, placed as if there were no border) lands
 * inside it: made smaller by one factor, not stretched, so a little of its long side is cropped, as a photo shop does. The caller draws
 * and then calls ctx.restore(). Canvas px = mask px less (ox, oy).
 */
export function framedPrint(ctx: OffscreenCanvasRenderingContext2D, f: PrintFrame, ox: number, oy: number, cw: number, ch: number, white: readonly [number, number, number]): void {
  ctx.fillStyle = `rgb(${white[0]}, ${white[1]}, ${white[2]})`;
  ctx.fillRect(0, 0, cw, ch);
  const iw = f.w - 2 * f.bx, ih = f.h - 2 * f.by, s = Math.max(iw / f.w, ih / f.h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(f.bx - ox, f.by - oy, iw, ih);
  ctx.clip();
  // about the middle of the print
  ctx.translate(f.w / 2 - ox, f.h / 2 - oy);
  ctx.scale(s, s);
  ctx.translate(ox - f.w / 2, oy - f.h / 2);
}
