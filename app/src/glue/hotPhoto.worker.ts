// A photo's hot glue off the page (three/scene3d/photoGlue.ts): one layer per message, with the shapes of its strokes that are there;
// back come its heights, threads and bubbles, what the page would have made itself, bit for bit. Each lives only as long as a photo waits.
import { photoGlueLaid, type PhotoGlueWork } from '../three/scene3d/glueField';

const scope = self as unknown as { onmessage: ((e: MessageEvent<{ id: number; ask: PhotoGlueWork }>) => void) | null; postMessage(m: unknown, transfer?: Transferable[]): void };

scope.onmessage = (e) => {
  const { id, ask } = e.data;
  try {
    const hot = photoGlueLaid(ask), gone = new Set<ArrayBufferLike>();
    // (the fields are this layer's alone; its shapes may be wanted for another)
    for (const f of hot.fields) for (const a of [f.d, f.z, f.extra, ...(f.over ? [f.over.top, f.over.base, f.over.ground] : [])]) gone.add(a.buffer);
    scope.postMessage({ id, hot }, [...gone] as ArrayBuffer[]);
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
