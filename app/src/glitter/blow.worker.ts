/**
 * The blow, worked out off the page (GLU-157). One job at a time:
 *   in   { type: 'run', id, job?, prep? } a LiveJob (sim2/liveRun.ts), or prep alone: the number of the 'prepare' that set this very job up
 *        { type: 'prepare', prep, job }   this job will probably be asked for soon: set it up now (card, deposits, tables)
 *        { type: 'quiet', id }      nobody watches any more: finish as fast as possible, no more frames
 *   out  { type: 'need', id }         what was set up is gone: send the run again with its job
 *        { type: 'start', id, breathMs }
 *        { type: 'frame', id, frame } every 16 ms of simulated time (buffers handed over)
 *        { type: 'done', id, outcomes }
 *        { type: 'error', id, message }
 */
import { frameBuffers, LiveRun, type LiveJob } from './sim2/liveRun';

type In = { type: 'run'; id: number; job?: LiveJob; prep?: number } | { type: 'quiet'; id: number } | { type: 'prepare'; prep: number; job: LiveJob };

const scope = self as unknown as { postMessage(m: unknown, transfer?: Transferable[]): void; onmessage: ((e: MessageEvent<In>) => void) | null };
const quiet = new Set<number>();
/** The job that was set up ahead (the last one asked for). */
let ready: { prep: number; live: LiveRun } | null = null;

/** Lets a waiting message in (a 'quiet' must be heard between frames). */
const breathe = (): Promise<void> =>
  new Promise((res) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => res();
    ch.port2.postMessage(0);
  });

async function run(id: number, job: LiveJob | undefined, prep?: number): Promise<void> {
  const kept = ready && prep !== undefined && ready.prep === prep ? ready.live : null;
  if (!kept && !job) {
    scope.postMessage({ type: 'need', id });
    return;
  }
  try {
    const live = kept ?? new LiveRun(job as LiveJob);
    ready = null;
    scope.postMessage({ type: 'start', id, breathMs: live.breathMs, setupMs: live.setupMs });
    for (let k = 0; !live.done; k++) {
      const q = quiet.has(id);
      const frame = live.next(q);
      if (frame && !q) scope.postMessage({ type: 'frame', id, frame }, frameBuffers(frame));
      if (k % 2 === 1) await breathe();
    }
    const outcomes = live.outcomes();
    scope.postMessage({ type: 'done', id, outcomes }, outcomes.map((o) => o.bytes.buffer as ArrayBuffer));
  } catch (err) {
    scope.postMessage({ type: 'error', id, message: err instanceof Error ? err.message : String(err) });
  } finally {
    quiet.delete(id);
  }
}

scope.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'quiet') quiet.add(m.id);
  else if (m.type === 'prepare') {
    try {
      ready = null;
      ready = { prep: m.prep, live: new LiveRun(m.job) };
    } catch {
      /* the blow itself will say what is wrong */
    }
  } else if (m.type === 'run') void run(m.id, m.job, m.prep);
};
