/**
 * The middle of the box of what is picked, in canvas px: the pivot of "Turn left 15" / "Turn right 15" and the mirror line of
 * "Flip (mirror)" for a picked group (docs/LAYER_GROUPS.md amendment G4). It is the middle of the SAME box the canvas draws with
 * `selectionFrame` (Overlay.tsx): the pieces that move and have geometry now (built, effectively visible; locked ones stay out of
 * it when others can move; a hidden piece rides along but does not move the pivot). Null when none has, which the operations answer
 * with "Show the group to move it".
 */
import { isBuiltLayer } from '../../build/builder';
import { engine } from '../../engine/Engine';
import { groupIndex } from '../../model/groups';
import type { ID, Project, Vec2 } from '../../model/types';
import { useStore } from '../../state/store';
import { cornersBox, layerFrame } from '../viewport/geometry';
import { frameMemberIds } from '../viewport/groupCanvas';

/**
 * Calls `act` with the middle of the picked box, measured on cuts that belong to the card as it is now: a piece that was
 * just scaled or reshaped is drawn with its old cut until the new one lands, so this waits for it (at once when nothing is
 * being cut). A second click while waiting is kept and runs after the first; picking something else drops it.
 */
export function atPickedCentre(act: (centre: Vec2 | null) => void): void {
  const { project, selection } = useStore.getState();
  const picked = new Set(selection);
  const gi = groupIndex(project);
  const due = project.layers.filter((l) => picked.has(l.id) && gi.visible(l) && isBuiltLayer(l) && !engine.builder.isUpToDate(project, l));
  if (!due.length) return act(pickedBoxCentre(project, selection));
  void Promise.all(due.map((l) => engine.builder.ensure(project, l))).then(() => {
    const now = useStore.getState();
    if (now.selection.join() !== selection.join()) return;
    // (changed meanwhile: measure the card as it is then)
    if (now.project !== project) return atPickedCentre(act);
    act(pickedBoxCentre(project, selection));
  });
}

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
