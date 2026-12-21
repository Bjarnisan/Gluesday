/**
 * The angle (radians, piece texel space) the paper texture's grain direction uses. A piece that carries a stored grain angle
 * (BuiltPiece.grainAngle, from layer.grainAngle) shades with it, so the visible fibres follow the angle the cut used; a piece
 * without one keeps the renderer's own seed-derived angle (`fallback`), which leaves today's output byte-identical.
 */
export function paperGrainAngle(piece: { grainAngle?: number }, fallback: number): number {
  return Number.isFinite(piece.grainAngle) ? (piece.grainAngle as number) : fallback;
}
