/** The hot-glue shapes off the page: one job per message (cache.ts). The slow ones report how far they are. */
import type { PressJob } from './cache';
import { pressGroup } from './pressed';
import { solveStrokeQuick, solveStrokeSlow, type StrokeJob } from './stroke';

interface Ask { id: number; job?: StrokeJob; slow?: boolean; press?: PressJob }
const ctx = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage(m: unknown, transfer?: Transferable[]): void };

ctx.onmessage = (e) => {
  const { id, job, slow, press } = e.data;
  try {
    if (press) {
      // (pieces pressed onto a layer's slow shapes, pressed.ts)
      ctx.postMessage({ id, pressed: pressGroup(press.parts, press.pieces, press.ox, press.oy, press.wMm, press.hMm, press.skill, press.seed, press.join) });
      return;
    }
    const shape = slow ? solveStrokeSlow(job!, (t) => ctx.postMessage({ id, t })) : solveStrokeQuick(job!);
    ctx.postMessage({ id, shape }, [shape.height.buffer]);
  } catch (err) {
    ctx.postMessage({ id, error: String(err) });
  }
};
