/** The hot-glue shapes off the page: one job per message (cache.ts). The slow ones report how far they are. */
import { solveStrokeQuick, solveStrokeSlow, type StrokeJob } from './stroke';

interface Ask { id: number; job: StrokeJob; slow: boolean }
const ctx = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage(m: unknown, transfer?: Transferable[]): void };

ctx.onmessage = (e) => {
  const { id, job, slow } = e.data;
  try {
    const shape = slow ? solveStrokeSlow(job, (t) => ctx.postMessage({ id, t })) : solveStrokeQuick(job);
    ctx.postMessage({ id, shape }, [shape.height.buffer]);
  } catch (err) {
    ctx.postMessage({ id, error: String(err) });
  }
};
