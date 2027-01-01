/**
 * How much work something is, as a number that does not hang on how busy the computer is: how often each stretch of the program's code was run, added
 * up. A loop over a hundred points counts a hundred; a loop inside it once for each of its own rounds. The engine keeps these counts itself (V8's
 * precise coverage, what reports of untested code are made of), so nothing in the program has to be changed to be counted.
 *
 * For a test that says "not slow". A limit in milliseconds fails on a busy computer and passes on a fast one, whatever was done; the same call gives the
 * same count every time. What it does not see is time spent inside the engine's own functions (sort, fill, a large array made, a zip read).
 *
 *   await counted(() => import('../thing'), ({ slow }, workOf) => expect(workOf(() => slow(big)) / big.length).toBeLessThan(50));
 *
 * `load`: the module is read once more, with modules of its own, because only what the engine compiles while it counts is counted; that copy runs three to
 * five times slower, the rest of the file as ever. What is imported later in the same file (`await import`) is then a new copy as well: such a file has
 * this as its last test.
 */
import { vi } from 'vitest';

interface Coverage { result: { url: string; functions: { ranges: { count: number }[] }[] }[] }
interface Session { connect(): void; disconnect(): void; post(method: string, params?: object): void; post(method: string, done: (err: Error | null, r: Coverage) => void): void }
const node = (globalThis as unknown as { process: { getBuiltinModule(name: string): unknown } }).process;
const { Session } = node.getBuiltinModule('node:inspector') as { Session: new () => Session };
const { setFlagsFromString } = node.getBuiltinModule('node:v8') as { setFlagsFromString(flags: string): void };

const ours = (url: string): boolean => /\/src\//.test(url) && !/node_modules|__tests__/.test(url);

/** `workOf(what)`: runs it and says how much work it was. Nothing that `what` calls may come later (a promise, a timer): it is counted as far as it goes at once. */
export async function counted<M, T>(load: () => Promise<M>, use: (m: M, workOf: (what: () => unknown) => number) => T | Promise<T>): Promise<T> {
  const s = new Session();
  s.connect();
  try {
    s.post('Profiler.enable');
    s.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
    // (the engine would give back what it has compiled of the same text before, with no counters in it)
    setFlagsFromString('--no-compilation-cache');
    vi.resetModules();
    return await use(await load(), (what) => {
      let n = 0;
      // (from nought: what was counted until now is taken and thrown away)
      s.post('Profiler.takePreciseCoverage');
      what();
      s.post('Profiler.takePreciseCoverage', (err: Error | null, r: Coverage) => {
        if (err) throw err;
        for (const file of r.result) if (ours(file.url)) for (const f of file.functions) for (const part of f.ranges) n += part.count;
      });
      return n;
    });
  } finally {
    setFlagsFromString('--compilation-cache');
    s.post('Profiler.stopPreciseCoverage');
    s.disconnect();
  }
}
