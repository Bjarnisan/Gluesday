/** Opens sheets out away from the main thread: a second or two of pixel work each, which must not freeze the card. */
import { unfold, type SnowRecipe } from './geometry';

const scope = self as unknown as { onmessage: ((e: MessageEvent<{ id: number; recipe: SnowRecipe }>) => void) | null; postMessage(m: unknown): void };
scope.onmessage = (e) => {
  const { id, recipe } = e.data;
  try {
    scope.postMessage({ id, out: unfold(recipe) });
  } catch (err) {
    scope.postMessage({ id, error: String(err) });
  }
};
