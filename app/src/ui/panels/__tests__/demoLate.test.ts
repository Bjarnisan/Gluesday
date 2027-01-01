/** The demo card takes a moment to draw its photos: a card that is opened meanwhile is not covered by it. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: () => null, length: 0 }, configurable: true, writable: true });
});
vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: { whenIdle: async () => {} } }));
vi.mock('../../ai/actions', () => ({ openCuttingMat: () => undefined, openGenerate: () => undefined }));
const wait = vi.hoisted(() => ({ go: () => {}, until: Promise.resolve() }));
vi.mock('../../../harness/testImages', async () => {
  const { registerAsset } = await import('../../../assets/assetStore');
  const photo = (name: string) => async () => {
    await wait.until;
    const of = (k: 'source' | 'mask') => { const m = { id: `${name}-${k}`, kind: k, name, mime: 'image/png', width: 900, height: 900, createdAt: 0 } as never; registerAsset(m, new Blob(['x'])); return m; };
    return { image: of('source'), mask: of('mask') };
  };
  return { ornamentPhoto: photo('orn'), treePhoto: photo('tree') };
});

import { allAssetIds, clearAssets } from '../../../assets/assetStore';
import { createProject } from '../../../model/factory';
import { useStore } from '../../../state/store';
import { loadDemoProject } from '../demo';

const st = () => useStore.getState();
beforeEach(() => {
  clearAssets();
  st().setProject(createProject({ name: 'empty' }), { resetHistory: true });
  wait.until = new Promise<void>((r) => (wait.go = r));
});

describe('the demo card, asked for with the button', () => {
  it('comes when nothing else has', async () => {
    const done = loadDemoProject();
    wait.go();
    await done;
    expect(st().project.name).toBe('Demo card');
    expect(allAssetIds()).toHaveLength(4);
  });

  it('leaves a card alone that was opened while its photos were drawn, and leaves no photos behind', async () => {
    const done = loadDemoProject();
    clearAssets();
    st().setProject(createProject({ name: 'Mine' }), { resetHistory: true });
    wait.go();
    await done;
    expect(st().project.name).toBe('Mine');
    expect(allAssetIds()).toEqual([]);
    expect(st().ui.busy).toBeNull();
  });

  it('also when it is the very card that was there before, opened again', async () => {
    const same = st().project, done = loadDemoProject();
    st().setProject(same, { resetHistory: true });
    wait.go();
    await done;
    expect(st().project.name).toBe('empty');
  });

  it('asked for in the address it comes all the same', async () => {
    const done = loadDemoProject(undefined, { always: true });
    st().setProject(createProject({ name: 'last card' }), { resetHistory: true });
    wait.go();
    await done;
    expect(st().project.name).toBe('Demo card');
  });
});
