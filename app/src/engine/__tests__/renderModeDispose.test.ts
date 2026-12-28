/** Dropping a renderer while it warms up, and exporting while the renderer changes under the export. */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const made = vi.hoisted(() => [] as { name: string; exports: number }[]);
const fakeRenderer = vi.hoisted(() => (name: string, warmUp?: () => Promise<void>) => {
  const r = {
    name,
    exports: 0,
    ready: true,
    warmUp,
    render: () => ({}),
    renderView: () => ({}),
    present: () => {},
    renderToPixels: () => (r.exports++, { width: 1, height: 1, data: new Uint8Array(4) }),
    settle: () => false,
    gc: () => {},
    prefetchCapturePrograms: () => {},
    primeGlitter: () => Promise.resolve(),
    dispose: () => {},
  };
  return r;
});

vi.mock('../../render/Renderer', async (orig) => ({
  ...(await orig<object>()),
  Renderer: class {
    constructor() {
      // (its programs never finish: what a dropped kit leaves its renderer with)
      const r = fakeRenderer('standard', () => new Promise<void>(() => {}));
      made.push(r);
      return r as never;
    }
  },
}));
vi.mock('../../render/glkit', async (orig) => ({ ...(await orig<object>()), GLKit: class { dispose() {} } }));
vi.mock('../../glue/gluePass', () => ({ createGluePass: () => ({}) }));

import { useStore } from '../../state/store';
import { registerRenderMode, renderModeList, type EngineRenderer, type RenderModeDef } from '../renderModes';

let E: typeof import('../Engine');
let saved: RenderModeDef[] = [];

beforeAll(async () => {
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('window', { devicePixelRatio: 1, addEventListener: () => {}, removeEventListener: () => {} });
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      getContext() {
        return { createImageData: () => ({ data: new Uint8Array(4) }), putImageData: () => {} };
      }
      convertToBlob() {
        return Promise.resolve(new Blob(['x']));
      }
    },
  );
  E = await import('../Engine');
  saved = renderModeList();
});
afterEach(() => saved.forEach(registerRenderMode));

const canvas = () => ({ getContext: () => ({ deleteSync: () => {} }), clientWidth: 100, clientHeight: 100 }) as unknown as HTMLCanvasElement;

describe('dropping a renderer', () => {
  it('releases whoever waits for its warm-up, and an export then comes from the new renderer', async () => {
    const three = fakeRenderer('three');
    registerRenderMode({ id: 'three', label: '3D', hint: '', load: async () => ({ availability: () => ({ ok: true as const }), create: () => three as unknown as EngineRenderer }) });
    made.length = 0;
    const e = new E.Engine();
    e.attach(canvas());
    e.setProject(structuredClone(useStore.getState().project));
    const waiting = vi.fn();
    void e.whenWarm().then(waiting);
    const file = e.exportPng(1); // asked while Standard is still warming up
    await e.setRenderMode('three');
    await file;
    expect(waiting).toHaveBeenCalled();
    expect(three.exports).toBe(1);
    expect(made[0].exports).toBe(0);
    expect(e.getStatus().warming).toBe(false);
  });

  // (3D paper builds the whole card beside; layers held back a few a frame would have it built again for each)
  it('choosing 3D paper does not hold back the pieces that were on screen; the Standard view after it starts afresh', async () => {
    const three = fakeRenderer('three');
    registerRenderMode({ id: 'three', label: '3D', hint: '', load: async () => ({ beside: true, availability: () => ({ ok: true as const }), create: () => three as unknown as EngineRenderer }) });
    const e = new E.Engine();
    e.attach(canvas());
    const shown = (e as unknown as { shown: Set<string> }).shown;
    shown.add('a layer on screen');
    await e.setRenderMode('three');
    expect(e.getRenderMode()).toBe('three');
    expect([...shown]).toEqual(['a layer on screen']);
    await e.setRenderMode('standard');
    expect(shown.size).toBe(0);
  });
});
