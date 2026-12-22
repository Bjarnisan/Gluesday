/** One heavy job (heavyRun.ts), then the worker is ended by the one who asked (heavy.ts). */
import { doHeavy, memoryOf, type HeavyJob } from './heavyRun';

const scope = self as unknown as { onmessage: (e: MessageEvent<HeavyJob>) => void; postMessage(m: unknown, t?: Transferable[]): void };
scope.onmessage = ({ data: job }) => {
  try {
    const got = doHeavy(job);
    scope.postMessage({ got }, memoryOf(got));
  } catch (e) {
    scope.postMessage({ error: e instanceof Error ? e.message : String(e) });
  }
};
