/**
 * The middle of the box of what is picked, in canvas px: the pivot of "Turn left 15" / "Turn right 15" and the mirror line of
 * "Flip (mirror)" for a picked group (docs/LAYER_GROUPS.md amendment G4). Only pieces that have geometry now are measured
 * (built, and effectively visible: a hidden piece rides along but does not move the pivot); null when none has, which the
 * operations answer with "Show the group to move it". The canvas draws the same box with `selectionFrame` (Overlay.tsx).
 */
import { groupIndex } from '../../model/groups';
import type { ID, Project, Vec2 } from '../../model/types';
import { cornersBox, layerFrame } from '../viewport/geometry';

export function pickedBoxCentre(project: Project, ids: readonly ID[]): Vec2 | null {
  const gi = groupIndex(project);
  const want = new Set(ids);
  const pts: Vec2[] = [];
  for (const l of project.layers) {
    if (!want.has(l.id) || !gi.visible(l)) continue;
    const f = layerFrame(project, l);
    if (f) pts.push(...f.corners);
  }
  if (!pts.length) return null;
  const b = cornersBox(pts);
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}
