/** The heavy work beside the page: the same result wherever it runs, and it can be given up. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { packSheets } from '../../pack';
import type { RtMesh } from '../../scene';
import { breathe, heavy } from '../heavy';
import { doHeavy, memoryOf, type HeavyJob } from '../heavyRun';
import { pieces, takeApart, together } from '../inParts';

/** A bumpy sheet of n x n squares. */
const sheet = (n: number, material: number): RtMesh => {
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    positions.push(i * 3, j * 3, Math.sin(i * 1.7) * Math.cos(j * 0.9) + material);
    normals.push(0, 0, 1);
    uvs.push(i / n, j / n);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
    indices.push(a, b, d, a, c, d); // (every second one the wrong way round)
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), uvs: new Float32Array(uvs), indices: new Uint32Array(indices), material } as unknown as RtMesh;
};
const meshes = [sheet(12, 0), sheet(7, 1)], flags = [0, 1 << 20];
const bytes = (v: ArrayBuffer | ArrayBufferView): Uint8Array => (v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v.buffer, v.byteOffset, v.byteLength));

/** A worker as the browser has it: what goes in is copied, what is handed over is gone on the other side. */
class PretendWorker {
  static ended = 0;
  static silent = false;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage(job: HeavyJob): void {
    const copy = structuredClone(job);
    if (!PretendWorker.silent) setTimeout(() => { const got = doHeavy(copy); this.onmessage?.({ data: structuredClone({ got }, { transfer: memoryOf(got) }) }); }, 0);
  }
  terminate(): void {
    PretendWorker.ended++;
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  PretendWorker.ended = 0;
  PretendWorker.silent = false;
});

describe('the heavy work of a photo', () => {
  const same = (a: Awaited<ReturnType<typeof heavy<'sheets'>>>): void => {
    const b = packSheets(meshes, flags);
    expect([a.count, a.nodeCount, a.depth, a.topMm]).toEqual([b.count, b.nodeCount, b.depth, b.topMm]);
    for (const k of ['nodes', 'tris', 'attrs'] as const) {
      const x = bytes(a[k]), y = bytes(b[k]);
      expect(x.length, k).toBe(y.length);
      expect(x.findIndex((v, i) => v !== y[i]), k).toBe(-1);
    }
  };
  it('a worker gives the same search tree as the page itself, and ends', async () => {
    vi.stubGlobal('Worker', PretendWorker);
    same(await heavy('sheets', { meshes, flags }));
    expect(PretendWorker.ended).toBe(1);
    expect(meshes[0].positions.length).toBeGreaterThan(0); // (the sheets are still here: others use them)
  });
  it('a large scene goes over in pieces, each piece of memory once, and is whole on the other side', () => {
    const back = { ...meshes[0], positions: meshes[0].positions.subarray(3), material: 1 }, job = { do: 'sheets' as const, meshes: [...meshes, back], flags }; // (two that share their memory)
    const { memory, bytes, job: last } = takeApart(job, 'meshes'), take = together<typeof job>();
    expect(memory.length).toBe(8);
    expect(bytes).toBe(memory.reduce((n, m) => n + m.byteLength, 0));
    for (const p of pieces(memory)) expect(take(structuredClone(p))).toBeNull();
    const got = take(structuredClone(last))!;
    expect(got).toEqual(job);
    expect(got.meshes[2].positions.buffer).toBe(got.meshes[0].positions.buffer);
    expect(together<typeof job>()(job)).toBe(job); // (a small one comes as it is)
  });
  it('without a worker the page does it', async () => {
    vi.stubGlobal('Worker', class { constructor() { throw new Error('not here'); } });
    same(await heavy('sheets', { meshes, flags }));
  });
  it('a worker that cannot be loaded: the page does it', async () => {
    vi.stubGlobal('Worker', class extends PretendWorker { postMessage(): void { setTimeout(() => this.onerror?.(), 0); } });
    same(await heavy('sheets', { meshes, flags }));
  });
  it('Cancel ends the worker at once', async () => {
    vi.stubGlobal('Worker', PretendWorker);
    PretendWorker.silent = true;
    const c = new AbortController(), got = heavy('sheets', { meshes, flags }, c.signal);
    c.abort();
    await expect(got).rejects.toMatchObject({ name: 'AbortError' });
    expect(PretendWorker.ended).toBe(1);
    await expect(heavy('sheets', { meshes, flags }, c.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('hands over every piece of memory once', () => {
    const a = new Float32Array(4), b = new Uint8Array(a.buffer, 4, 4), c = new ArrayBuffer(8);
    expect(memoryOf({ x: a, y: [b, c], n: 3, s: 'text', z: null })).toEqual([a.buffer, c]);
  });
  it('a pause waits for a frame only when none was drawn for a while', async () => {
    const g = globalThis as { document?: unknown; requestAnimationFrame?: unknown }, was = { d: g.document, r: g.requestAnimationFrame };
    const frames: (() => void)[] = [], work = (ms: number): void => { for (const end = performance.now() + ms; performance.now() < end; ); };
    g.document = { hidden: false };
    g.requestAnimationFrame = (f: () => void) => frames.push(f);
    try {
      const pause = async (): Promise<number> => { const t = performance.now(); await breathe(); return performance.now() - t; };
      await pause();
      frames.splice(0).forEach((f) => f());
      work(17);
      expect(await pause()).toBeLessThan(15);
      // (no frame has come since: 50 ms at the most it is waited for)
      work(35);
      expect(await pause()).toBeGreaterThan(30);
      // (one came just now: work goes on)
      frames.splice(0).forEach((f) => f());
      work(17);
      expect(await pause()).toBeLessThan(15);
      work(40);
      const t = performance.now(), next = breathe();
      frames.splice(0).forEach((f) => f());
      await next;
      expect(performance.now() - t).toBeLessThan(30);
    } finally {
      Object.assign(g, { document: was.d, requestAnimationFrame: was.r });
      if (was.d === undefined) delete g.document;
    }
  });
  it('a pause lets other work through', async () => {
    let other = false;
    setTimeout(() => (other = true), 0);
    for (const end = performance.now() + 400; !other && performance.now() < end;) await breathe();
    expect(other).toBe(true);
  });
});
