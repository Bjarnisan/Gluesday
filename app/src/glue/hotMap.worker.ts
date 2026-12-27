// Paints hot-glue maps off the page (strokes.ts paintHotLayerMap): plain data in, arrays handed over. Kept alive by
// hotMapClient.ts, so what a map keeps between paintings (today's glue, the maps made) stays warm.
import { paintWork, type MapWork } from './strokes';

type Ask = { id: number; work: MapWork };
const scope = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage(m: unknown, transfer?: Transferable[]): void };

scope.onmessage = (e) => {
  const { id, work } = e.data;
  try {
    const out = paintWork(work);
    const transfer = out ? [out.data.buffer, ...(out.dome ? [out.dome.buffer] : []), ...(out.steps ? [out.steps.buffer] : [])] : [];
    scope.postMessage({ id, map: out }, transfer as ArrayBuffer[]);
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
