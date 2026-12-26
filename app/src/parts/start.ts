/** "Make a card from a photo": the file picker opens first, while the click still allows it, then the window. */
import { useStore } from '../state/store';

let pending: File | null = null;

/** Picks a photo and opens the window on it (or gives the open window the new one). */
export async function startPhotoParts(): Promise<void> {
  const { pickImageFiles } = await import('../ui/ai/sources');
  const file = (await pickImageFiles(false))[0];
  if (!file) return;
  pending = file;
  useStore.getState().openDialog('photo-parts');
}

/** The photo the window starts with. */
export const pendingPhotoParts = (): File | null => pending;
