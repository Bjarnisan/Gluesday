/**
 * Cut tools entry point. OWNER: geometry/cut agent.
 * PLACEHOLDER implementation: returns the subject's bounding rectangle. Replace with real tools.
 */
import type { CutResult, PieceSource } from '../build/types';

export function cutPiece(src: PieceSource, pxPerMm: number): CutResult {
  const { width, height, data } = src.mask;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[y * width + x] > 127) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return { rings: [], slits: [], creases: [], flaps: [] };
  const m = (src.marginMm ?? src.look.cut.marginMm) * pxPerMm;
  return {
    rings: [[[x0 - m, y0 - m], [x1 + 1 + m, y0 - m], [x1 + 1 + m, y1 + 1 + m], [x0 - m, y1 + 1 + m]]],
    slits: [],
    creases: [],
    flaps: [],
  };
}
