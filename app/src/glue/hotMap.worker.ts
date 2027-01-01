// Paints hot-glue maps off the page (strokes.ts paintHotLayerMap): plain data in, arrays handed over. Kept alive by
// hotMapClient.ts, so what a map keeps between paintings (today's glue, the maps made) stays warm.
// 3D paper asks for the heights made from the map instead (three/scene3d/glueField.ts); those stay kept here, a copy goes.
import { laidGlue } from '../three/scene3d/glueField';
import { drawnThreads, type ThreadWork } from './strings/pieces';
import { paintWork, type HandedMap, type MapWork } from './strokes';

type Ask = { id: number; work: MapWork | ThreadWork };
const scope = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage(m: unknown, transfer?: Transferable[]): void };

scope.onmessage = (e) => {
  const { id, work } = e.data;
  try {
    if ('threads' in work) return scope.postMessage({ id, map: drawnThreads(work) });
    if (work.field) return scope.postMessage({ id, map: laidGlue(work) });
    const out: HandedMap | null = paintWork(work);
    const transfer = out ? [out.data.buffer, ...(out.dome ? [out.dome.buffer] : []), ...(out.steps ? [out.steps.buffer] : [])] : [];
    scope.postMessage({ id, map: out }, transfer as ArrayBuffer[]);
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
