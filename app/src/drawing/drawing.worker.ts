/** Reads a drawing off the main thread: one photo's pixels in, the things it is made of out. Cancel = terminate. */
import { vectorize } from './vectorize';

const scope = self as unknown as { onmessage: ((e: MessageEvent<{ data: Uint8ClampedArray; w: number; h: number }>) => void) | null; postMessage(m: unknown): void };

scope.onmessage = ({ data: { data, w, h } }) => {
  try {
    scope.postMessage({ result: vectorize(data, w, h) });
  } catch (e) {
    scope.postMessage({ error: String(e) });
  }
};
