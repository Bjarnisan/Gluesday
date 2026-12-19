/**
 * The middle of the box of what is picked, in canvas px: the pivot of "Turn left 15" / "Turn right 15" and the mirror line of
 * "Flip (mirror)" for a picked group (docs/LAYER_GROUPS.md amendment G4). It is the middle of the SAME box the canvas draws with
 * `selectionFrame` (Overlay.tsx): the pieces that move and have geometry now (built, effectively visible; locked ones stay out of
 * it when others can move; a hidden piece rides along but does not move the pivot). Null when none has, which the operations answer
 * with "Show the group to move it".
 */
import type { ID, Project, Vec2 } from '../../model/types';
import { cornersBox, layerFrame } from '../viewport/geometry';
import { frameMemberIds } from '../viewport/groupCanvas';

export function pickedBoxCentre(project: Project, ids: readonly ID[]): Vec2 | null {
  const want = new Set(frameMemberIds(project, ids));
  const pts: Vec2[] = [];
  for (const l of project.layers) {
    if (!want.has(l.id)) continue;
    const f = layerFrame(project, l);
    if (f) pts.push(...f.corners);
  }
  if (!pts.length) return null;
  const b = cornersBox(pts);
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}
