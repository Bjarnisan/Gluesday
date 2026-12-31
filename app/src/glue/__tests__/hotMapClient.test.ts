/** The page's side of the map worker: nothing that has come is lost, however many lines of glue ask at once and however late they take it. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HandedMap, MapWork } from '../strokes';

/** A worker that answers at once with the job's own name. */
class Quick {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  static painted = 0;
  postMessage(m: { id: number; work: { name: string } }): void { Quick.painted++; queueMicrotask(() => this.onmessage?.({ data: { id: m.id, map: { of: m.work.name } } })); }
  terminate(): void {}
}
let client: typeof import('../hotMapClient');
beforeEach(async () => { vi.resetModules(); vi.stubGlobal('Worker', Quick); Quick.painted = 0; client = await import('../hotMapClient'); });
afterEach(() => vi.unstubAllGlobals());
const job = (name: string): MapWork => ({ name }) as unknown as MapWork, slots = Array.from({ length: 30 }, (_, i) => `line ${i}`);

/** As builds do, one after the other: each line takes what has come for it, or asks. */
async function collect(of: readonly string[]): Promise<Map<string, string>> {
  const got = new Map<string, string>();
  for (let round = 0; round < 10 && got.size < of.length; round++) {
    for (const s of of) {
      if (got.has(s)) continue;
      const came = client.takeHotMap(s, s);
      if (came) got.set(s, (came.map as HandedMap & { of: string }).of); else client.askHotMap(s, s, s, job(s));
    }
    await client.hotMapsDone();
  }
  return got;
}

describe('hot-glue maps asked for by many at once', () => {
  it('each gets its own, though none is taken before the worker rests; none is painted twice', async () => {
    const got = await collect(slots);
    expect([...got]).toEqual(expect.arrayContaining(slots.map((s) => [s, s])));
    expect(got.size).toBe(slots.length);
    expect(Quick.painted).toBe(slots.length);
  });
  it('what a layer that is gone never takes does not stop the others', async () => {
    for (const s of slots.slice(0, 8)) client.askHotMap(s, s, s, job(s));
    await client.hotMapsDone();
    expect([...(await collect(['a', 'b', 'c'])).keys()].sort()).toEqual(['a', 'b', 'c']);
  });
});
