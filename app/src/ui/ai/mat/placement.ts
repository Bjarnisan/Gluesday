/**
 * Where/how big a cut-out lands on the card, shared by the live cut preview and the final
 * "Cut it out & place on card" so the preview shows the same margins (mm) as the real piece.
 * OWNER: AI frontend agent.
 */
import type { CropRect, ImageLayer, Project } from '../../../model/types';
import { pxPerMm } from '../../../model/units';
import type { Rect } from '../../../ai/maskOps';
import type { MatDoc } from './MatDoc';

/** Fraction of the card a new cut-out is fitted to (matches createImageLayer's default). */
export const FIT_FRACTION = 0.6;
/** Extra paper (mm) kept around the margin in the crop so cut tools have room. */
export const CROP_EXTRA_MM = 2.5;

export interface Placement {
  /** Region of the source used by the layer (source px). */
  crop: CropRect;
  /** layer.sourceScale (canvas px per source px at transform.scale 1). */
  sourceScale: number;
  /** Effective canvas px per source px as printed (sourceScale × transform.scale). */
  printScale: number;
  /** Printed size of the crop on the card. */
  widthMm: number;
  heightMm: number;
}

/**
 * Lowest print resolution a new cut-out is placed at. A tiny selection is not blown up to fill the
 * card (it would print soft and pixelated, like an over-enlarged photo); the user can still scale it.
 */
export const MIN_PRINT_DPI = 130;

function fitScale(project: Project, w: number, h: number): number {
  const fit = Math.min((project.canvas.widthPx * FIT_FRACTION) / Math.max(1, w), (project.canvas.heightPx * FIT_FRACTION) / Math.max(1, h));
  return Math.min(fit, project.canvas.dpi / MIN_PRINT_DPI);
}

/** bbox in WORKING px → placement in source px. `existing` = layer being re-cut (keeps its print scale). */
export function planPlacement(project: Project, doc: MatDoc, bboxWork: Rect | null, marginMm: number, existing?: ImageLayer | null): Placement {
  const ppm = pxPerMm(project.canvas.dpi);
  const b = bboxWork
    ? { x0: bboxWork.x0 / doc.k, y0: bboxWork.y0 / doc.k, x1: bboxWork.x1 / doc.k, y1: bboxWork.y1 / doc.k }
    : { x0: 0, y0: 0, x1: doc.srcW, y1: doc.srcH };
  const bw = b.x1 - b.x0, bh = b.y1 - b.y0;
  let sourceScale: number;
  let printScale: number;
  if (existing) {
    sourceScale = existing.sourceScale;
    printScale = existing.sourceScale * Math.max(1e-3, existing.transform.scale);
  } else {
    sourceScale = fitScale(project, bw, bh);
    printScale = sourceScale;
  }
  const crop = (scale: number): CropRect => {
    const pad = bboxWork ? ((Math.max(0, marginMm) + CROP_EXTRA_MM) * ppm) / Math.max(1e-6, scale) : 0;
    const x0 = Math.max(0, Math.floor(b.x0 - pad));
    const y0 = Math.max(0, Math.floor(b.y0 - pad));
    const x1 = Math.min(doc.srcW, Math.ceil(b.x1 + pad));
    const y1 = Math.min(doc.srcH, Math.ceil(b.y1 + pad));
    return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
  };
  let c = crop(printScale);
  if (!existing) {
    // refit with the padded crop (one fixed-point iteration is plenty)
    sourceScale = fitScale(project, c.w, c.h);
    printScale = sourceScale;
    c = crop(printScale);
    sourceScale = fitScale(project, c.w, c.h);
    printScale = sourceScale;
  }
  return { crop: c, sourceScale, printScale, widthMm: (c.w * printScale) / ppm, heightMm: (c.h * printScale) / ppm };
}
