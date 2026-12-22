/**
 * A snipped snowflake (ShapeLayer.snow) -> the paper piece: its outline is the cut itself (the scissors already did their
 * work, so no cut tool runs over it again), and the sheet's fold creases lift it and catch the light.
 */
import type { FillSpec, PieceSource, SourceContext } from '../build/types';
import type { PieceLook, ShapeLayer, Vec2 } from '../model/types';
import { pieceFromRings } from '../fonts/common';
import type { SnowPiece } from './geometry';
import { unfoldSoon } from './unfoldSoon';

/** How much the unfolded paper rises along a mountain fold at the sheet's rim, as a share of the renderer's full lift. */
export const CREASE_LIFT = 0.55;

export async function snowSource(layer: ShapeLayer & { snow: SnowPiece }, ctx: SourceContext, fill: FillSpec, look: PieceLook, seed: number): Promise<PieceSource | null> {
  const part = (await unfoldSoon(layer.snow)).parts[layer.snow.part];
  if (!part) return null;
  const k = ctx.pxPerMm * ctx.buildScale;
  // (1 unless the piece's natural size was typed in by hand)
  const sx = layer.width / Math.max(1, (part.x1 - part.x0) * ctx.pxPerMm);
  const sy = layer.height / Math.max(1, (part.y1 - part.y0) * ctx.pxPerMm);
  const cx = (part.x0 + part.x1) / 2, cy = (part.y0 + part.y1) / 2;
  const rings = part.rings.map((r) => r.map(([x, y]) => [(x - cx) * k * sx, (y - cy) * k * sy] as Vec2));
  const cut: PieceLook = { ...look, cut: { ...look.cut, punched: true, marginMm: 0, fillHoles: false, skill: layer.snow.skill } };
  const p = pieceFromRings('main', rings, fill, cut, { marginMm: 0, seed });
  if (!p) return null;
  p.folds = { x: -cx * k * sx - p.originX, y: -cy * k * sy - p.originY, radius: (layer.snow.sizeMm / 2) * k * Math.max(sx, sy), lift: CREASE_LIFT };
  return p;
}
