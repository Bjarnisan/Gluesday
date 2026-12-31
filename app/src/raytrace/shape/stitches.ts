/** Needle and thread for a final picture: the very stitches of the other views (craftbox/stitches.ts), as lines for shape/yarn.ts to make thread along. */
import type { CraftSpec } from '../../craftbox/model';
import type { YarnLine } from '../../craftbox/sprites';
import { STITCH_MM } from '../../craftbox/stitches';
import type { NeedleShape } from '../../craftbox/holes';
import { needleHoles, sewingOf, type ThreadSpec } from '../../craftbox/thread';

const threadSpec = (it: CraftSpec): ThreadSpec => ({ strokes: it.strokes ?? [], stitch: it.stitch ?? 'back', color: it.color, sizeMm: it.sizeMm, skill: it.skill, seed: it.seed, len: it.len ?? STITCH_MM, room: it.room ?? 40, seam: it.seam, v: it.v, fitV: it.fitV });

/** The needle holes of the same sewing (mm around its origin). */
export const holesOf = (it: CraftSpec, ppm: number): NeedleShape[] => needleHoles(threadSpec(it), ppm);

/** What of a sewn thing is seen from the front, mm around its origin: every stitch, and the loose ends that hang out. `ppm`: build px per mm. */
export function threadRuns(it: CraftSpec, ppm: number): YarnLine[] {
  const { stitches, extras } = sewingOf(threadSpec(it), ppm);
  return [...stitches, ...extras].map((t) => ({ pts: t.pts.map(([x, y]): [number, number] => [x, y]), lift: t.pts.map((p) => p[2]), thin: 1, ...(t.fray && { fray: true }) }));
}
