/**
 * Which loose pieces a glue smear touches. A smear is a picture of glue: it does not hold a piece by itself (the piece's
 * own "Stuck down with" does), so the panel offers to fix those pieces in place. Tape does hold (model/tapeHold.ts).
 */
import type { ID, Layer, Project } from '../../model/types';
import { groupIndex } from '../../model/groups';
import { layerFrame } from '../viewport/geometry';
import { isStickable, pieceHold } from './holdState';

type Pt = readonly [number, number] | number[];

/** Whether two convex outlines overlap (separating axes). */
export function convexOverlap(a: readonly Pt[], b: readonly Pt[]): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const nx = p[1] - q[1], ny = q[0] - p[0];
      const da = a.map((v) => v[0] * nx + v[1] * ny);
      const db = b.map((v) => v[0] * nx + v[1] * ny);
      if (Math.max(...da) <= Math.min(...db) || Math.max(...db) <= Math.min(...da)) return false;
    }
  }
  return true;
}

/** The visible loose pieces that the smear `layer` crosses. */
export function looseCrossed(project: Project, layer: Layer): ID[] {
  if (layer.kind !== 'glue') return [];
  const gi = groupIndex(project);
  const loose = project.layers.filter((l) => isStickable(l) && gi.visible(l) && pieceHold(project, l).kind === 'loose');
  const own = loose.length ? layerFrame(project, layer) : null;
  if (!own) return [];
  return loose
    .filter((l) => {
      const f = layerFrame(project, l);
      return !!f && convexOverlap(own.corners, f.corners);
    })
    .map((l) => l.id);
}
