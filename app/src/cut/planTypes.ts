/**
 * Scissors v2: the plan (what the hand intends) handed from plan.ts to the executor (snips.ts / holes.ts).
 * Shared interface between the scissors-plan and scissors-execute roles (the scissors v2 design notes (not in repo)
 * section 11). Coordinates are mask px; every length annotation is in mm.
 */
import type { Research } from '../model/skill';
import type { Ring } from '../geometry/polygon';
import type { Vec2 } from '../model/types';
export const PK_RUN = 0, PK_CHORD = 1, PK_MITRE = 2, PK_FLAT = 3, PK_V = 4, PK_SHOULDER = 5;
export type HoleTechnique = 'pierce' | 'slit' | 'fold';
export interface HolePlan {
  technique: HoleTechnique;
  diameterMm: number;            // true inscribed diameter of the subject hole (2 x max EDT)
  designed: boolean;             // exact outline vs traced
  rank: number;                  // rotation-invariant hole rank (area, centroid distance, angle to grain)
  seed: number;                  // marks seed: hash(piece cut seed, rank)
  outerIndex: number;            // index in ScissorsPlan.rings of the outer ring holding this hole
  slitAnchor?: number;           // vertex index on this hole's plan ring where the loop starts (slit holes)
  slitDir?: Vec2;                // unit direction from the anchor toward slitTo
  slitTo?: number;               // index in ScissorsPlan.rings of the region the slit opens into
  fold?: { p: Vec2; d: Vec2; across: boolean };  // mirror axis (point, unit dir); crease across the piece or a pinch crease
}
export interface PlanRing {
  pts: Ring;               // intended line, mask px, spacing min(.5 mm, featureMm/6) >= .1 mm, grain-anchored start; outers positive, holes negative
  kind: Uint8Array;        // PK_* per vertex
  turnDeg: Float32Array;   // subject corner turn at PK_MITRE / PK_FLAT / PK_V, else 0
  radiusMm: Float32Array;  // local radius of curvature of the plan (Infinity on straights)
  awkward: Float32Array;   // A, 0..1
  floorMm: Float32Array;   // distance to the subject along the inward normal, mm (negative = plan inside the subject)
  arcMm: Float64Array;     // arc length from pts[0], mm
  rank: number;            // ring rank (seeds per-ring streams)
  hole?: HolePlan;
}
export interface ScissorsPlan {
  rings: PlanRing[];       // outer rings, then holes, each in rank order
  subject: Ring[];         // subject outline, mask px
  designed: boolean;
  sizeMm: number;          // max Feret diameter of the largest outer ring
  perimeterMm: number;     // sum of outer plan ring perimeters
  grossPerimeterMm: number;// perimeter of the gross pool (rings >= pi*15 mm)
  marginMm: number;        // requested m
  aimMarginMm: number;     // m_a
  ladder: number; r: Research; human: number; physics: number;
  grainAngle: number; anisotropy: number; grainPullMm?: number; featureMm: number; smallWork: boolean;
  widthAt(x: number, y: number, nx: number, ny: number, maxPx: number, side: 'paper' | 'waste'): number;
  holeStats: { subject: number; cut: number; filled: number; filledSmall: number; wallFilled: number };
}
