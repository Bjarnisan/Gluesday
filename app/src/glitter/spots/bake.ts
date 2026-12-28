/**
 * The heavy part of laying the glitter (GLU-NEW-1): every flake is placed and the glitter record packed. Run in the finding's
 * worker, so that the card never stands still for it. Pure and DOM-free.
 */
import type { GlueStroke } from '../../model/types';
import { encodeDeposit } from '../deposit/format';
import { depositIdOf } from '../deposit/hash';
import { paintFlakes } from './paint';
import type { GlueSpots, SpotPlace } from './record';

export type Rings = readonly (readonly (readonly [number, number])[])[];

export interface BakeJob {
  rec: GlueSpots;
  place: SpotPlace;
  card: { wMm: number; hMm: number; dpi: number };
  skill: number;
  seed: number;
  /** The outlines (card mm) of the pieces lying higher, which hide what is under them. */
  above: readonly Rings[];
  /** The photo's own outlines as it is cut now: nothing is laid off it. Empty = not known (or the card's picture). */
  on: readonly Rings[];
  dabs: readonly GlueStroke[];
}

export interface Baked {
  bytes: Uint8Array;
  id: string;
  inks: string[];
  held: number;
  stray: number;
}

export function inRings(rings: Rings, x: number, y: number): boolean {
  let inside = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[i], [bx, by] = ring[j];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
  return inside;
}

export function bake(job: BakeJob): Baked {
  const painted = paintFlakes(job.rec, job.place, job.card, job.skill, job.seed, (x, y) => job.above.some((rings) => inRings(rings, x, y)) || (job.on.length > 0 && !job.on.some((rings) => inRings(rings, x, y))), job.dabs);
  const bytes = encodeDeposit(painted.deposit);
  return { bytes, id: depositIdOf(bytes), inks: painted.inks, held: painted.held, stray: painted.stray };
}
