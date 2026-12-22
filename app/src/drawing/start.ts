/** "Turn a drawing into paper": the file picker opens first, while the click still allows it, then the window. */
import { useStore } from '../state/store';

let pending: Blob | null = null;

/** Picks a picture and opens the window on it (or gives the open window the new one). */
export async function startDrawing(): Promise<void> {
  const { pickImageFiles } = await import('../ui/ai/sources');
  const file = (await pickImageFiles(false))[0];
  if (!file) return;
  pending = file;
  useStore.getState().openDialog('drawing');
}

/** The photo the window starts with. */
export const pendingDrawing = (): Blob | null => pending;
