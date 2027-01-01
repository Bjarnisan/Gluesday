/** Going from one way into Gluesday to the other (view.ts says which is on screen). */
import { confirmDiscardChanges } from '../project/io';
import { useStore } from '../state/store';
import { setStartView } from './view';

export * from './view';

/** From the full app: back to a card the quick view made, or to its first page. */
export async function openQuick(): Promise<void> {
  if (!useStore.getState().project.quick && !(await confirmDiscardChanges('make a quick card'))) return;
  setStartView('quick');
}
