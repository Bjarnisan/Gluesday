/**
 * Die / laser cut: the exact (Euclidean, rounded) offset of the subject, lightly smoothed to
 * remove pixel staircase. No imperfections: the clean reference look (Victorian die-cut scraps).
 */
import type { CutResult } from '../build/types';
import { resample, signedArea, smoothRing, type Ring } from '../geometry/polygon';
import type { ToolContext } from './context';

export function laserCut(rings: Ring[], ctx: ToolContext): CutResult {
  const mm = ctx.pxPerMm;
  const sp = Math.max(0.5, 0.1 * mm);
  const out: CutResult = { rings: [], slits: [], creases: [], flaps: [] };
  for (const r of rings) {
    const isHole = signedArea(r) < 0;
    let rr = resample(r, sp);
    if (rr.length < 6) continue;
    rr = smoothRing(rr, 0.12 * mm, sp);
    const sa = signedArea(rr);
    if (isHole ? sa > 0 : sa < 0) rr.reverse();
    out.rings.push(rr);
  }
  return out;
}
