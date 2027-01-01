/**
 * What a photo makes of one sheet, all in one go and from plain data alone: thinner where fire ate into it, the picture of its face, the marks of the
 * fire along its edge, and its cut side with its fibres. Sheets do not depend on each other in this, so workers do it (sheets.worker.ts), or the page.
 */
import type { BuiltPiece } from '../../build/types';
import { edgeLift, boxOf, RIM_LIFT, thinSteps } from '../../three/scene3d/burntSheet';
import { edgeFire } from '../../three/scene3d/edgeFire';
import type { Ring } from '../../geometry/polygon';
import type { Mesh3D, Sheet3D, SheetMaterial } from '../../three/scene3d/types';
import type { RtFilm } from '../films';
import type { RtMesh, RtTexture, V3 } from '../scene';
import { sheetMeshes } from '../sheetMeshes';
import { byFire, colourOn, edgeMarksSteps, FACE_MM, liftKey, SINGED, WALL_MM } from './charred';
import { edgeSteps, type EdgeBody } from './edges';
import { paintFace, type FacePlan } from './face';
import { edgeLookOf } from './look';

/** A sheet by what its cut side goes by (look.ts edgeLookOf): no function, no picture that is not asked for. */
export type BareSheet = Pick<Sheet3D, 'id' | 'kind' | 'layerId' | 'meshVersion'> & {
  material: Pick<SheetMaterial, 'paper' | 'thicknessMm' | 'cut' | 'seed' | 'tornBandMm' | 'mmPerTexel' | 'coreColor' | 'faceColor' | 'rims' | 'freshEdge'>;
  piece: { width: number; height: number; fields: Float32Array; look: Pick<BuiltPiece['look'], 'cut'> } | null;
};

export interface SheetAsk {
  sheet: BareSheet;
  cardMm: [number, number];
  /** The picture to paint; absent: it has none, or it is there. */
  face?: FacePlan;
  /** Its cut side is wanted: of `wall`, or of the thinned sheet. */
  wall?: RtMesh;
  /** It was cut out with fire: its mesh, and the outline the fire left (edgeFire.ts). */
  burnt?: { mesh: Mesh3D; rings: readonly Ring[]; plain: V3 };
}
export interface SheetGot {
  mesh?: Mesh3D;
  face?: RtTexture;
  edge?: EdgeBody;
  /** The side as it is where fire took the paper: without the break of the tool. */
  whole?: EdgeBody;
  /** The marks along its edge: what of their mesh is not that of the face. */
  rim?: { positions: Float32Array; uvs: Float32Array; indices: Uint32Array; film: RtFilm } | null;
  /** Which of the triangles lie at the fire (charred.ts byFire): of the face, the back, the cut side, that side unbroken, and all kinds of fibres. */
  fired?: [Uint32Array, Uint32Array][];
}

export function* sheetWork({ sheet, cardMm, face, wall, burnt }: SheetAsk): Generator<void, SheetGot> {
  const got: SheetGot = {}, s = sheet as unknown as Sheet3D;
  if (face) got.face = yield* paintFace(face);
  if (wall) got.edge = yield* edgeSteps(wall, edgeLookOf(s, cardMm));
  if (!burnt) return got;
  const { thicknessMm, freshEdge } = s.material, fire = edgeFire(burnt.rings);
  got.mesh = yield* thinSteps(burnt.mesh, fire, thicknessMm, freshEdge ? edgeLift(fire, boxOf(burnt.mesh), RIM_LIFT.piece, liftKey(s)) : null);
  const parts = sheetMeshes({ mesh: got.mesh }), rim = yield* edgeMarksSteps(parts[0], fire, colourOn(parts[0], got.face ?? null, burnt.plain), freshEdge);
  got.rim = rim && { positions: rim.mesh.positions, uvs: rim.mesh.uvs!, indices: rim.mesh.indices, film: rim.film };
  got.edge = yield* edgeSteps(parts[2], edgeLookOf(s, cardMm));
  if (got.edge.broken) got.whole = yield* edgeSteps(parts[2], edgeLookOf(s, cardMm, true));
  got.fired = [];
  for (const [m, mm] of askedOf(parts, got)) { yield; got.fired.push(byFire(m, fire, mm).map((q) => q.indices) as [Uint32Array, Uint32Array]); }
  return got;
}

/** Of which bodies of a burnt sheet it is asked what lies at the fire, and how near, mm: the same list on both sides. */
export const askedOf = (parts: readonly RtMesh[], { edge, whole }: SheetGot): [RtMesh, number][] => [
  [parts[0], FACE_MM], [parts[1], FACE_MM], [edge!.side, WALL_MM], ...(whole ? [[whole.side, WALL_MM] as [RtMesh, number]] : []),
  ...[edge!.felt, edge!.broken, edge!.ripped, edge!.hairs].flatMap((m) => (m ? [[m, SINGED] as [RtMesh, number]] : [])),
];
