/** What is held by thread: the seam round a sewn piece, and the holes sewn things leave in the card. Pure. */
import type { BuiltPiece } from '../build/types';
import { holeMark } from '../model/peelMarks';
import type { CraftLayer, Layer, PeelMark, PieceLook, Project, StitchKind, Vec2 } from '../model/types';
import { craftSkill, threadStrokes, WORD_CAP_MM, WORD_STITCH_MM, type CraftSpec } from './model';
import { seamLines, sew, threadMm, SEAM_INSET_MM, SEAM_ROOM_MM, SEAM_THREAD, SEAM_THREAD_MM, STITCH_MM } from './stitches';

/**
 * The sprite of a sewn piece's thread (\`holes\`: only the holes, the thread is gone), from the built pieces' cut outlines.
 * \`ppm\` = build px per mm. null when there is nothing to sew round.
 */
export function seamSpec(look: PieceLook, seed: number, pieces: readonly BuiltPiece[], ppm: number, holes: boolean, reverse = false): CraftSpec | null {
  const lines: Vec2[][] = [];
  for (const p of pieces) {
    if (p.ink) continue;
    const rings = p.rings.map((r) => r.map(([x, y]): Vec2 => [x / ppm, y / ppm]));
    lines.push(...seamLines(rings, SEAM_INSET_MM));
  }
  if (!lines.length) return null;
  const spec: CraftSpec = {
    kind: 'thread',
    x: 0,
    y: 0,
    sizeMm: SEAM_THREAD_MM,
    color: look.glue.thread ?? SEAM_THREAD,
    seed: seed >>> 0,
    skill: look.cut.skill,
    strokes: lines.map((l) => l.map(([x, y]) => [x * ppm, y * ppm])),
    stitch: look.glue.stitch ?? 'running',
    room: SEAM_ROOM_MM,
    seam: true,
    ...(holes ? { show: reverse ? ('backHoles' as const) : ('holes' as const) } : reverse ? { show: 'back' as const } : {}),
  };
  // (version 2: thread as good as the hand that sews, on the ladder)
  return look.glue.sewV === 2 ? { ...spec, v: 2, sizeMm: threadMm(spec.skill), ...(look.glue.holeV === 2 ? { holeV: 2 as const } : {}), ...(look.glue.fitV === 1 ? { fitV: 1 as const } : {}) } : spec;
}

/** What the cut-out kit prints for a seam or a sewn line: the way of the thread and the holes to prick (any unit of `lines`, mm for the holes' spacing). */
export function prickPlan(lines: readonly (readonly (readonly [number, number])[])[], stitch: StitchKind, skill: number, seed: number, word: boolean, seam: boolean): { lines: Vec2[][]; holes: Vec2[] } {
  const own = lines.map((l) => l.map(([x, y]): Vec2 => [x, y]));
  const len = word ? WORD_STITCH_MM : STITCH_MM;
  const made = sew({ stitch, lines: own, skill, seed: seed >>> 0, len, room: seam ? SEAM_ROOM_MM : word ? WORD_CAP_MM : 40, r: SEAM_THREAD_MM / 2, ...(seam ? { seam: true } : {}) });
  // (crosses are drawn leg by leg: the line they were planned along says nothing about where the thread goes)
  const way = stitch === 'cross' ? made.stitches.map((t): Vec2[] => [t.a, t.b]) : own;
  return { lines: way, holes: made.holes.map((h): Vec2 => [h.x, h.y]) };
}

/** Thread through the card itself: a sewn line or word, or a button that is sewn on. */
export const isSewnThing = (l: Layer): l is CraftLayer => l.kind === 'craft' && (l.craft === 'thread' || l.craft === 'pins' || (l.craft === 'button' && l.sewn !== undefined));

/** The holes the card keeps where a sewn thing was. */
export function sewnThingMarks(project: Project, l: CraftLayer, event: number): PeelMark[] {
  const t = l.transform;
  const pxMm = project.canvas.dpi / 25.4;
  const skill = craftSkill(project, l);
  let points: Vec2[];
  if (l.craft === 'pins') {
    points = (l.holes ?? []).flatMap((v, i, h): Vec2[] => (i % 3 === 0 ? [[v / pxMm, h[i + 1] / pxMm]] : [])).slice(0, 600);
  } else if (l.craft === 'button') {
    // the thread went through the card under two of its holes
    const d = l.sizeMm * 0.16;
    points = [[-d, -d], [d, d], [d, -d], [-d, d]];
  } else {
    const lines = threadStrokes(l, pxMm).map((s) => s.map(([x, y]): Vec2 => [x / pxMm, y / pxMm]));
    points = sew({ stitch: l.stitch ?? 'back', lines, skill, seed: l.seed >>> 0, len: l.word ? WORD_STITCH_MM : STITCH_MM, room: l.word ? WORD_CAP_MM : 40, r: l.sizeMm / 2 }).holes.map((h): Vec2 => [h.x, h.y]);
  }
  const fx = (t.flipX ? -1 : 1) * t.scale;
  const mark = holeMark({ layerId: l.id, x: t.x / pxMm, y: t.y / pxMm, rotation: t.rotation, points: points.map(([x, y]) => [x * fx, y * t.scale]), skill, seed: l.seed + event });
  return mark ? [mark] : [];
}
