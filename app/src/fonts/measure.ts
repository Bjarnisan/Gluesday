/** How lettering is set on the card: how many lines, and how wide. For the panel (not the builder). */
import { resolveLook } from '../model/look';
import { getStyle } from '../model/styles';
import type { Project, TextLayer } from '../model/types';
import { getFontImpl, makeLetterEnv } from './lettering';
import { layoutText, type LayoutResult } from './layout';

export interface LetteringSize {
  lines: number;
  /** Width of the block on the card (mm), the piece's own scale included. */
  widthMm: number;
}

function envFor(project: Project, layer: TextLayer) {
  const style = getStyle(project.styleId);
  return makeLetterEnv(layer, { project, style, pxPerMm: project.canvas.dpi / 25.4, buildScale: 1, look: resolveLook(project, layer, style) });
}

function sizeOf(layer: TextLayer, r: LayoutResult, pxPerMm: number): LetteringSize {
  const lines = r.glyphs.length ? r.glyphs[r.glyphs.length - 1].line + 1 : 1;
  return { lines, widthMm: (r.width / pxPerMm) * layer.transform.scale * (layer.transform.aspect ?? 1) };
}

/** Right away, with the fonts as they are loaded now (null: the font is not ready). */
export function measureNow(project: Project, layer: TextLayer): LetteringSize | null {
  try {
    const env = envFor(project, layer);
    return sizeOf(layer, layoutText(layer, getFontImpl(layer.fontId), env), env.pxPerMm);
  } catch {
    return null;
  }
}

/** The same, waiting for the font first. */
export async function measureLettering(project: Project, layer: TextLayer): Promise<LetteringSize | null> {
  try {
    await getFontImpl(layer.fontId).prepare?.(envFor(project, layer));
  } catch {
    return null;
  }
  return measureNow(project, layer);
}
