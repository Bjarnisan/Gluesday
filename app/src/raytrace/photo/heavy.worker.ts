/** One heavy job (heavyRun.ts), then the worker is ended by the one who asked (heavy.ts). */
import { doHeavy, memoryOf, type HeavyJob } from './heavyRun';
import { together, type Part } from './inParts';

const scope = self as unknown as { onmessage: (e: MessageEvent<HeavyJob | Part>) => void; postMessage(m: unknown, t?: Transferable[]): void };
const whole = together<HeavyJob>();
scope.onmessage = ({ data }) => {
  try {
    const job = whole(data);
    if (!job) return;
    const got = doHeavy(job);
    scope.postMessage({ got }, memoryOf(got));
  } catch (e) {
    scope.postMessage({ error: e instanceof Error ? e.message : String(e) });
  }
};
