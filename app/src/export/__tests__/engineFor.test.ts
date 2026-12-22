/** export/engineFor.ts: which engine renders a copy of the card, one job at a time, and giving the spare one back. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '../../model/types';

interface Fake {
  mode: string;
  project: unknown;
  attached: boolean;
  pruned: number;
}
const made = vi.hoisted(() => ({ spares: [] as Fake[], live: null as unknown as Fake }));

vi.mock('../../engine/Engine', () => {
  class Engine {
    mode = 'standard';
    project: unknown = null;
    attached = false;
    pruned = 0;
    builder = { prune: () => void this.pruned++ };
    constructor(opts?: { viewport?: boolean }) {
      if (opts?.viewport === false) made.spares.push(this);
    }
    attach() { this.attached = true; }
    detach() { this.attached = false; }
    getProject() { return this.project; }
    setProject(p: unknown) { this.project = p; }
    getRenderMode() { return this.mode; }
    async setRenderMode(id: string) { this.mode = id; }
  }
  const engine = new Engine();
  made.live = engine;
  return { Engine, engine };
});

import { onEngine, releaseSpare } from '../engineFor';

const card = (layers: unknown[], face?: string) => ({ layers, background: { imageAssetId: face } }) as unknown as Project;
const shown = card([{ id: 'a' }]);
const other = () => card([{ id: 'b' }]);
/** Lets the queued jobs run as far as they can. */
const tick = () => new Promise((r) => setTimeout(r, 0));

beforeAll(() => void vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0 }) }));
afterAll(() => void vi.unstubAllGlobals());
beforeEach(async () => {
  releaseSpare();
  await tick();
  made.spares.length = 0;
  made.live.project = shown;
  made.live.mode = 'standard';
});

describe('onEngine', () => {
  it('a copy with the same pieces is rendered by the engine on screen', async () => {
    const copy = { ...shown, finish: {} } as Project;
    expect(await onEngine(copy, async (e) => e as unknown)).toBe(made.live);
    expect(made.spares).toHaveLength(0);
    expect(made.live.project).toBe(shown);
  });

  it('other pieces or another face go to one spare engine, which is kept', async () => {
    const copy = other();
    const first = (await onEngine(copy, async (e) => e as unknown)) as Fake;
    expect(first).not.toBe(made.live);
    expect(first.attached).toBe(true);
    expect(first.project).toBe(copy);
    const face = card(shown.layers, 'face-2');
    expect(await onEngine(face, async (e) => e as unknown)).toBe(first);
    expect(made.spares).toHaveLength(1);
    expect(made.live.project).toBe(shown);
  });

  it('one job at a time', async () => {
    const log: string[] = [];
    let finish = () => {};
    const a = onEngine(other(), () => new Promise<void>((r) => ((finish = r), log.push('a starts'))));
    const b = onEngine(other(), async () => void log.push('b starts'));
    await tick();
    expect(log).toEqual(['a starts']);
    finish();
    await Promise.all([a, b]);
    expect(log).toEqual(['a starts', 'b starts']);
  });

  it('the spare engine draws the way the card is shown', async () => {
    made.live.mode = 'three';
    const mode = () => onEngine(other(), async (e) => e.getRenderMode());
    expect(await mode()).toBe('three');
    made.live.mode = 'standard';
    expect(await mode()).toBe('standard');
  });

  it('releaseSpare frees the spare one, after the job that uses it', async () => {
    let finish = () => {};
    const job = onEngine(other(), () => new Promise<void>((r) => (finish = r)));
    await tick();
    const [spare] = made.spares;
    releaseSpare();
    await tick();
    expect(spare.attached).toBe(true);
    finish();
    await job;
    await tick();
    expect(spare.attached).toBe(false);
    expect(spare.pruned).toBe(1);
    await onEngine(other(), async () => {});
    expect(made.spares).toHaveLength(2);
  });

  it('a job that fails does not hold up the next one', async () => {
    const bad = onEngine(other(), async () => {
      throw new Error('no');
    });
    const good = onEngine(other(), async () => 'done');
    await expect(bad).rejects.toThrow('no');
    await expect(good).resolves.toBe('done');
  });
});
