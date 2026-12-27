/** The hot-glue shapes off the page: one job per message (cache.ts). The slow ones report how far they are. */
import type { PressJob } from './cache';
import { memoOn, memoTake, type Memo } from './memo';
import { overGroup, overJob, type OverAsk, type OverJob } from './over';
import { pressGroup } from './pressed';
import { jobKey, solveStrokeQuick, solveStrokeSlow, type StrokeJob, type StrokeShape } from './stroke';

interface Ask { id: number; job?: StrokeJob; slow?: boolean; press?: PressJob | OverJob; over?: OverAsk | OverJob; /** Parts remembered from earlier jobs (memo.ts). */ memo?: Memo[] }
/** The last quick shapes made for glue over pieces: a piece that is dragged under the glue asks for the same ones in every frame. */
const shapes = new Map<string, StrokeShape>();
let fresh: [string, StrokeShape][] = [];
const quick = (j: StrokeJob): StrokeShape => {
  const key = jobKey(j), hit = shapes.get(key);
  if (hit) return hit;
  const s = solveStrokeQuick(j);
  shapes.set(key, s);
  fresh.push([key, s]);
  if (shapes.size > 40) shapes.delete(shapes.keys().next().value!);
  return s;
};
const ctx = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage(m: unknown, transfer?: Transferable[]): void };

ctx.onmessage = (e) => {
  const { id, job, slow, press, over, memo } = e.data;
  try {
    // (a press remembers its parts: each new one is told at once, so a job that is stopped has not worked for nothing)
    memoOn(true, press ? (part) => ctx.postMessage({ id, part }) : null);
    if (memo) memoTake(memo);
    if (over) {
      fresh = [];
      const pressed = overGroup('jobs' in over ? overJob(over, over.jobs.map(quick)) : over);
      ctx.postMessage({ id, pressed, shapes: fresh });
      return;
    }
    if (press && 'over' in press) {
      ctx.postMessage({ id, pressed: overGroup(press) });
      return;
    }
    if (press) {
      // (pieces pressed onto a layer's slow shapes, pressed.ts)
      ctx.postMessage({ id, pressed: pressGroup(press.parts, press.pieces, press.ox, press.oy, press.wMm, press.hMm, press.skill, press.seed, press.join, press.paper) });
      return;
    }
    const shape = slow ? solveStrokeSlow(job!, (t) => ctx.postMessage({ id, t })) : solveStrokeQuick(job!);
    ctx.postMessage({ id, shape }, [shape.height.buffer]);
  } catch (err) {
    ctx.postMessage({ id, error: String(err) });
  }
};
