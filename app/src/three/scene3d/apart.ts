/**
 * A sheet of a photo laid down somewhere else than on the page (raytrace/shape/lay.worker.ts): all that goes into it as plain data, and what comes back.
 * The worker makes the sheet anew from its piece with the same builder (build.ts layApart), so there is one way to lay a sheet and not two; it only
 * gets no more of the card than the heights under this one sheet.
 */
import type { Pressed } from './pressedUnder';
import type { BuiltPiece } from '../../build/types';
import type { Press } from '../../craftbox/pressOver';
import type { CreasePart } from '../../crumple/heights';
import type { Ring } from '../../geometry/polygon';
import type { Layer } from '../../model/types';
import type { Grid } from './heightfield';
import type { Creases, FoldPart } from './photo';
import type { PackedRim } from './rim';
import type { Tri2D } from './triangulate';
import type { Mesh3D, Solid3D } from './types';

export interface Box { x0: number; y0: number; x1: number; y1: number }

export interface Trimmed { clipped: Ring[]; key: string }

/** A part of a lattice: its numbers from cell i, j on. */
export interface Cut { of: Omit<Grid, 'z'>; i: number; j: number; w: number; h: number; ground: Float32Array; bare: Float32Array }

/** What was settled for this sheet before, by its sign (raytrace/shape/settled.ts). */
export interface Settled { sign: string; z: Float32Array }

export interface LayAsk {
  /** Of the sheets that are made of the piece, this one. */
  id: string;
  piece: BuiltPiece;
  layer: Layer;
  elevationMm: number;
  frame: { sx: number; sy: number; a: number; b: number; c: number; d: number; e: number; f: number; mirrored: boolean };
  size: [number, number];
  out: boolean;
  /** Its outline as the page has it (that goes by pictures which a worker has not loaded). */
  rings: Ring[];
  outlineKey: string;
  raise: number;
  box: Box;
  /** What is glued over it presses it down. */
  pressed: Pressed | null;
  land: Cut;
  /** Of the builder: build.ts. */
  hand: { photoKey: string; strips: { id: string; key: string; F: LayAsk['frame']; hu: number; hv: number }[]; area: readonly [number, number, number, number]; rimmed: 0 | 1 | 2; foiled: number | null; foilGoes: boolean; handling: number; cardMm: number; /** It is glued on over a cord or wool (craftbox/underPaper.ts): how it was pressed there, if that is known. */ overStrand: Press[] | null; /** Project.liesAs. */ stuck: boolean };
  /** The edge of a card with a shape, and how the outlines of this piece were trimmed there, one after the other (build.ts trim). */
  rim: PackedRim | null;
  /** On a crumpled card: its creases under this sheet, and whether the piece was on it then. */
  crease: { key: string; creased: boolean; heights: CreasePart; folds: FoldPart } | null;
  trims: Trimmed[];
  /** Its triangles, if it has been laid before. */
  tri: { value: Tri2D | null } | null;
  settled: Settled[];
}
export interface LayGot {
  laid: { mesh: Mesh3D; top: Grid; pads: Solid3D['mesh'] | null } | null;
  tri: Tri2D | null;
  creases: Creases | null;
  /** All that was settled for it. */
  settled: Settled[];
}

/** The piece without its pictures: how it lies does not go by them. */
export const bareOf = (p: BuiltPiece): BuiltPiece => ({
  key: p.key, x: p.x, y: p.y, width: p.width, height: p.height, pad: p.pad, albedo: { width: 0, height: 0, data: new Uint8ClampedArray(0) }, fields: p.fields, glue: p.glue, look: p.look, paper: p.paper,
  elevationMm: p.elevationMm, rings: p.rings, seed: p.seed, version: p.version,
  ...(p.worn && { worn: p.worn }), ...(p.grainAngle !== undefined && { grainAngle: p.grainAngle }), ...(p.creases && { creases: p.creases }),
});

/** So many cells round a box go along: heightfield.ts supportUnder looks at one more. */
const ROUND = 2;
/** The heights under a box. */
export function cutOut(ground: Grid, bare: Float32Array, b: Box): Cut {
  const { w, h, x0, y0, cell } = ground, clamp = (v: number, most: number): number => Math.min(most, Math.max(0, v));
  const i = clamp(Math.floor((b.x0 - x0) / cell) - ROUND, w - 1), j = clamp(Math.floor((b.y0 - y0) / cell) - ROUND, h - 1), cw = clamp(Math.ceil((b.x1 - x0) / cell) + ROUND, w - 1) - i + 1, ch = clamp(Math.ceil((b.y1 - y0) / cell) + ROUND, h - 1) - j + 1;
  const part = (z: Float32Array): Float32Array => { const o = new Float32Array(cw * ch); for (let r = 0; r < ch; r++) o.set(z.subarray((j + r) * w + i, (j + r) * w + i + cw), r * cw); return o; };
  return { of: { x0, y0, w, h, cell }, i, j, w: cw, h: ch, ground: part(ground.z), bare: part(bare) };
}
/** The heights of a part of the lattice that lies in the cut (`at`: latticeUnder). Outside it there are none: NaN, and whoever looked there would be found out. */
export function heightsAt(c: Cut, z: Float32Array, at: { i0: number; j0: number; w: number; h: number }): Float32Array {
  const o = new Float32Array(at.w * at.h);
  for (let j = 0, k = 0; j < at.h; j++) for (let i = 0; i < at.w; i++, k++) {
    const x = Math.min(c.of.w - 1, at.i0 + i) - c.i, y = Math.min(c.of.h - 1, at.j0 + j) - c.j;
    o[k] = x < 0 || y < 0 || x >= c.w || y >= c.h ? NaN : z[y * c.w + x];
  }
  return o;
}
/** The whole lattice of the card with these heights in it, and NaN everywhere else. */
export function putBack(c: Cut): Grid {
  const z = new Float32Array(c.of.w * c.of.h).fill(NaN);
  for (let r = 0; r < c.h; r++) z.set(c.ground.subarray(r * c.w, (r + 1) * c.w), (c.j + r) * c.of.w + c.i);
  return { ...c.of, z };
}
