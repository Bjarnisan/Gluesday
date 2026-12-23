import { hash01 } from './util';

/**
 * The angle (radians, piece texel space) the paper texture's grain direction uses. A piece that carries a stored grain angle
 * (BuiltPiece.grainAngle, from layer.grainAngle) shades with it, so the visible fibres follow the angle the cut used; a piece
 * without one keeps the renderer's own seed-derived angle (`fallback`), which leaves today's output byte-identical.
 */
export function paperGrainAngle(piece: { grainAngle?: number }, fallback: number): number {
  return Number.isFinite(piece.grainAngle) ? (piece.grainAngle as number) : fallback;
}

/**
 * Where on its sheet a piece was cut (mm, the piece program's u_seedOff): from the layer id, not layer.seed, which a copy
 * (Duplicate, Paste, Exact copy) keeps, so no two pieces show the same patch of fibres. Stored ids: the same after a reload.
 */
export function paperSpot(layerId: string, key: string): [number, number] {
  return [hash01(layerId, key, 'x') * 400, hash01(layerId, key, 'y') * 400];
}
