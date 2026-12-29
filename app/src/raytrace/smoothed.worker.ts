/// <reference lib="webworker" />
/** The wrinkle picture's texels made off the page (smoothed.ts smoothedInWorker): its address in, the texels back. */
import { decodeSmoothed } from './smoothed';

self.onmessage = async (e: MessageEvent<string>) => {
  try {
    const t = await decodeSmoothed(await (await fetch(e.data)).blob());
    (self as unknown as Worker).postMessage(t, [t.buffer]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ error: err instanceof Error ? err.message : String(err) });
  }
};
