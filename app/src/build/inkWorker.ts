/** Writes off the main thread: one job in; the laid-out strokes and then the ink's two bitmaps out. */
import { runInk, type InkJob } from './inkRun';
import { paperData } from './marks/tooth';

const scope = self as unknown as { onmessage: ((e: MessageEvent<{ id: number; job?: InkJob }>) => void) | null; postMessage(m: unknown, t?: Transferable[]): void };

let told = false;
scope.onmessage = ({ data: { id, job } }) => {
  try {
    // (only the bumps of the paper are asked for: inkClient.ts bumpsReady)
    if (!job) return void (scope.postMessage({ paper: paperData() }), (told = true), scope.postMessage({ id }));
    const ink = runInk(job, (strokes) => scope.postMessage({ id, sketch: strokes.map((s) => ({ color: s.color, points: s.points })) }));
    // (writing with a bite is laid on its sheets by the page, build/settle.ts: the bumps of the paper go along with the first)
    if (ink.grip && !told) scope.postMessage({ paper: paperData() }), (told = true);
    scope.postMessage({ id, ink }, [ink.rgba.buffer, ink.map.buffer, ...(ink.grip ? [ink.grip.rgba.buffer, ink.grip.press.buffer, ...(ink.grip.dent ? [ink.grip.dent.buffer] : [])] : [])]);
  } catch (e) {
    scope.postMessage({ id, error: String(e) });
  }
};
