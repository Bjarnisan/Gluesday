/**
 * Layer groups: turn the picked pieces about the centre of their box ("Turn left 15" / "Turn right 15" on the Properties
 * group card). Lane S's API (state/groupOps.ts) has Flip but no Turn, so this is the existing multi-selection rotate
 * of ui/viewport/Viewport.tsx (case 'rotate', several pieces) as one operation: each piece's own position is turned about the
 * centre, each piece's own rotation grows by the angle. Glue smears turn with them (owner answer layers-glue-turn): a glue layer
 * keeps its strokes in layer-local px and places them with its own transform (x, y, rotation, scale; Engine `layerMatrix`),
 * so turning, scaling and moving a group only rewrites that transform, the strokes themselves never change, undo is exact and
 * the export draws the same matrix as the view. A glue layer is a layer of its own: there is no link from a piece to "its"
 * glue, so glue turns with a GROUP (or a pick that holds it), never because a single piece beside it was moved.
 *
 * SEAM for glitter-follow-glue (lane L, not built here): glitter sits on glue in absolute card mm. To follow, read the glue
 * layer's matrix `layerMatrix(glueLayer, null)` before and after the edit; the map `after * inverse(before)` carries every
 * deposit point. Everything that edits a glue layer's transform from a group goes through `state/groupTurn` (turn),
 * `ui/viewport/groupCanvas` `rotateTo` / `scaleTo` / `moveTo` (drag), and `model/groupsOps` `applyFlip` (mirror, which negates
 * the stroke points instead). Baked per member: no group transform exists.
 *
 * Same shape as `flipPicked`: the CANVAS measures the centre (it needs the viewport geometry), this file imports the model and
 * the store only. One `updateProject` call on success, none on a refusal; the status line says what happened (amendments G3,
 * G4): effectively locked pieces stay (`2 locked pieces stayed`), a locked group is not moved (`“Sleigh” is locked — unlock it
 * to move it`), hidden pieces ride along, no measurable member is `Show the group to move it`.
 */
import { useStore } from './store';
import { groupIndex, selectionUnits } from '../model/groups';
import { labelName, lastPivot, lockedStayedMessage, OP_MESSAGES, type OpResult } from './groupOps';
import type { ID } from '../model/types';

const st = () => useStore.getState();
const turnPivot = lastPivot<readonly [number, number]>();

/** Wraps an angle in radians to (-PI, PI]. */
function wrap(a: number): number {
  while (a <= -Math.PI) a += Math.PI * 2;
  while (a > Math.PI) a -= Math.PI * 2;
  return a;
}

export interface TurnOutcome extends OpResult {
  /** The pieces that turned, bottom to top. */
  turned: ID[];
}

/**
 * Turns what is picked by `angle` radians (positive = clockwise on the card) about `centre`, the middle of the picked box.
 * Undo label `Turn group “Sleigh”` for one picked group, else `Turn 3 pieces`; status `Turned “Sleigh” 15° to the left`
 * (or `2 locked pieces stayed` when some stayed).
 */
export function turnPicked(angle: number, centre: readonly [number, number] | null): TurnOutcome {
  const { project, selection } = st();
  if (!selection.length) return { ok: true, changed: false, turned: [] };
  const refuse = (message: string): TurnOutcome => {
    st().setUi({ status: message });
    return { ok: false, changed: false, message, turned: [] };
  };
  if (centre === null || !Number.isFinite(centre[0]) || !Number.isFinite(centre[1]) || !Number.isFinite(angle)) return refuse(OP_MESSAGES.showToMove);
  const gi = groupIndex(project);
  const picked = new Set(selection);
  // (a glitter layer is skipped by every group turn: its deposit is in absolute card mm)
  const pieces = project.layers.filter((l) => picked.has(l.id) && l.kind !== 'glitter');
  const movable = pieces.filter((l) => !gi.locked(l));
  const stayed = pieces.length - movable.length;
  const units = selectionUnits(project, selection);
  const single = units.length === 1 && gi.group(units[0]) !== undefined ? units[0] : null;
  if (!movable.length) {
    if (!stayed) return { ok: true, changed: false, turned: [] };
    const g = single !== null ? gi.group(single) : undefined;
    return refuse(g && (g.locked || gi.lockedByGroup(single!)) ? `“${labelName(g.name)}” is locked — unlock it to move it` : lockedStayedMessage(stayed));
  }
  const ids = new Set(movable.map((l) => l.id));
  const turnedIds = movable.map((l) => l.id);
  // (turning on, or back again, goes about the same point: the box of turned pieces does not turn with them)
  const [cx, cy] = turnPivot.recall(turnedIds) ?? centre;
  const cs = Math.cos(angle);
  const sn = Math.sin(angle);
  st().updateProject(
    (d) => {
      for (const l of d.layers) {
        if (!ids.has(l.id)) continue;
        const rx = l.transform.x - cx;
        const ry = l.transform.y - cy;
        l.transform.x = cx + rx * cs - ry * sn;
        l.transform.y = cy + rx * sn + ry * cs;
        // a glue smear turns too (owner answer layers-glue-turn): its strokes are layer-local, so the layer's own rotation
        // turns them about the layer origin, exactly like a piece
        l.transform.rotation = wrap(l.transform.rotation + angle);
      }
    },
    { label: single !== null ? `Turn group “${labelName(gi.group(single)!.name)}”` : `Turn ${movable.length} ${movable.length === 1 ? 'piece' : 'pieces'}` },
  );
  turnPivot.keep(turnedIds, [cx, cy]);
  const degrees = Math.round(Math.abs((angle * 180) / Math.PI));
  const message = stayed
    ? lockedStayedMessage(stayed)
    : `Turned ${single !== null ? `“${labelName(gi.group(single)!.name)}”` : `${movable.length} ${movable.length === 1 ? 'piece' : 'pieces'}`} ${degrees}° to the ${angle < 0 ? 'left' : 'right'}`;
  st().setUi({ status: message });
  return { ok: true, changed: true, message, turned: turnedIds };
}
