/** Writes off the main thread: one job in; the laid-out strokes and then the ink's two bitmaps out. */
import { runInk, type InkJob } from './inkRun';

const scope = self as unknown as { onmessage: ((e: MessageEvent<{ id: number; job: InkJob }>) => void) | null; postMessage(m: unknown, t?: Transferable[]): void };

scope.onmessage = ({ data: { id, job } }) => {
  try {
    const ink = runInk(job, (strokes) => scope.postMessage({ id, sketch: strokes.map((s) => ({ color: s.color, points: s.points })) }));
    scope.postMessage({ id, ink }, [ink.rgba.buffer, ink.map.buffer]);
  } catch (e) {
    scope.postMessage({ id, error: String(e) });
  }
};
