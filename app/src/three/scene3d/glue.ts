/**
 * Glue as real geometry: beads, blobs, strings and strands that stand on the paper. The scene builder (build.ts) asks for them at the
 * right moment and puts them in Scene3D.solids; render/solidLook.ts says how they look.
 *
 * Pure and deterministic (util/random.ts). Closed meshes, world mm, counter-clockwise from outside (types.ts).
 */
import type { BuiltPiece } from '../../build/types';
import type { RenderLayer } from '../../render/contracts';
import type { Decal, Solid3D } from './types';

/** Where glue goes. Called once per place: before a piece is laid down ('under'), after it ('over'), and for a glue layer ('layer'). */
export interface GlueSite {
  what: Decal['what'];
  rl: RenderLayer;
  /** null for a layer of its own. */
  piece: BuiltPiece | null;
  /** Layer coordinates (strokes; or texels of the piece's rasters) -> world mm. */
  toWorld(x: number, y: number): [number, number];
  /** Millimetres per layer unit / texel. */
  mmPer: number;
  /** Top (mm) of everything that lies at a world point now. */
  ground(X: number, Y: number): number;
  /** The card: x 0..widthMm, y -heightMm..0. Nothing may reach past it. */
  widthMm: number;
  heightMm: number;
  /** Changes when what lies under the site or its place does; NOT when the glue itself changes (piece.version, the layer's strokes). */
  version: string;
}

/** Is this glue made here? Then the flat painted film (render/decals.ts) of the same glue is left out. */
export function isSolidGlue(_rl: RenderLayer, _piece: BuiltPiece | null, _what: Decal['what']): boolean {
  return false;
}

/** The solids of a site isSolidGlue() said yes to. Ids are unique in the scene and stable. */
export function glueSolids(_site: GlueSite): Solid3D[] {
  return [];
}
