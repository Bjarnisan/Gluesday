/** Puts the paper pieces of a drawing on the card: all of them in one undo step, all picked so they can be moved as one. */
import type { Draft } from 'immer';
import { useStore } from '../state/store';
import type { Layer } from '../model/types';
import { toPieces, type Choices } from './toPieces';
import type { Drawing } from './vectorize';

export function addDrawing(drawing: Drawing, choices: Choices): number {
  const st = useStore.getState();
  const pieces = toPieces(st.project, drawing, choices);
  if (!pieces.length) return 0;
  st.updateProject((d) => void d.layers.push(...(pieces as unknown as Draft<Layer>[])), { label: 'Add drawing as paper' });
  st.select(pieces.map((p) => p.id));
  st.setUi({ status: `${pieces.length} paper pieces from your drawing. They are all picked: drag to move them together, click one to change it. Ctrl+Z takes them away.` });
  return pieces.length;
}
