/**
 * Where there is room. The child keeps off what is yours: photos, words, pieces, tape, glue and poured glitter. A plain
 * coloured shape that covers most of the card is paper to glue on, not a thing to keep off.
 */
import { groupIndex } from '../model/groups';
import type { ID, Layer, Project, Vec2 } from '../model/types';

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** `boundsOf`: a piece's box in card px (engine.layerBounds). null = the card has no room that can be trusted. */
export function takenBoxes(p: Project, boundsOf: (id: ID) => Box | null): Box[] | null {
  const W = p.canvas.widthPx, H = p.canvas.heightPx;
  const perMm = p.canvas.dpi / 25.4;
  // a picture as the card's own paper may be a face anywhere: keep off all of it
  if (p.background.imageAssetId) return null;
  const out: Box[] = [];
  const groups = groupIndex(p);
  for (const l of p.layers) {
    if (!groups.visible(l)) continue;
    if (l.kind === 'glitter') {
      for (const a of l.actions) {
        if (a.k !== 'pour' || !a.path?.length) continue;
        const r = a.streamMm * perMm;
        const xs = a.path.map((q) => q[0] * perMm), ys = a.path.map((q) => q[1] * perMm);
        out.push({ x0: Math.min(...xs) - r, y0: Math.min(...ys) - r, x1: Math.max(...xs) + r, y1: Math.max(...ys) + r });
      }
      continue;
    }
    const b = boundsOf(l.id);
    if (!b) return null; // (not cut yet: ask again later)
    if (l.kind === 'shape' && l.fill.kind === 'color' && (Math.min(W, b.x1) - Math.max(0, b.x0)) * (Math.min(H, b.y1) - Math.max(0, b.y0)) > W * H * 0.55) continue;
    out.push(b);
  }
  return out;
}

/** The free place of size w × h (card px) whose middle is nearest to `near`, or null. */
export function findSpot(card: { w: number; h: number }, taken: readonly Box[], w: number, h: number, near: Vec2, gap: number): Vec2 | null {
  const step = Math.max(4, Math.min(w, h) / 6);
  let best: Vec2 | null = null;
  let d = Infinity;
  for (let y = gap + h / 2; y <= card.h - gap - h / 2; y += step)
    for (let x = gap + w / 2; x <= card.w - gap - w / 2; x += step) {
      const dist = Math.hypot(x - near[0], y - near[1]);
      if (dist >= d) continue;
      if (taken.some((b) => x + w / 2 + gap > b.x0 && x - w / 2 - gap < b.x1 && y + h / 2 + gap > b.y0 && y - h / 2 - gap < b.y1)) continue;
      d = dist;
      best = [x, y];
    }
  return best;
}
