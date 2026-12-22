/** Puts the paper pieces of a drawing on the card: all of them in one undo step, grouped as "Drawing" so it moves as one. */
import type { Draft } from 'immer';
import { useStore } from '../state/store';
import { newGroupId } from '../model/groups';
import { applyGroup, applyRename } from '../model/groupsOps';
import type { Layer } from '../model/types';
import { toPieces, type Choices } from './toPieces';
import type { Drawing } from './vectorize';

export function addDrawing(drawing: Drawing, choices: Choices): number {
  const st = useStore.getState();
  const pieces = toPieces(st.project, drawing, choices);
  if (!pieces.length) return 0;
  const ids = pieces.map((p) => p.id);
  const groupId = newGroupId(st.project); // (minted outside the recipe)
  st.updateProject(
    (d) => {
      d.layers.push(...(pieces as unknown as Draft<Layer>[]));
      // one group, so a drag moves the whole drawing (a single piece has nothing to be grouped with)
      if (ids.length > 1 && applyGroup(d, ids, groupId).ok) applyRename(d, groupId, 'Drawing');
    },
    { label: 'Add drawing as paper' },
  );
  st.select(ids);
  st.setUi({ status: `${pieces.length} paper pieces from your drawing, grouped as “Drawing”: drag to move them together. Ungroup to free them. Ctrl+Z takes them away.` });
  return pieces.length;
}
