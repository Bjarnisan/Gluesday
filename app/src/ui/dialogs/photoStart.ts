/**
 * "New card from my own photo" from outside the New card window (File menu, the note on an empty card): the file picker
 * opens first, while the click still allows it, then the New card window opens with that photo already loaded.
 */
import { useStore } from '../../state/store';

let pending: File | null = null;

export async function startCardFromPhoto(): Promise<void> {
  const { pickImageFiles } = await import('../ai/sources');
  const file = (await pickImageFiles(false))[0];
  if (!file) return;
  pending = file;
  useStore.getState().openDialog('new-project');
}

/** The photo the New card window should start with, once (null: none). */
export function takePendingPhoto(): File | null {
  const f = pending;
  pending = null;
  return f;
}
