/**
 * The graphics card restarted under the Engine (NFR-100): the card is drawn again in the same mode, on a new canvas if the old
 * one stays dead, nothing in the card or undo changes, and a picture that was being taken is taken again.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const made = vi.hoisted(() => ({ standard: [] as { disposed: number }[] }));
const surface = () => ({
  ready: true,
  disposed: 0,
  render: vi.fn(() => ({})),
  renderView: vi.fn(() => ({})),
  present: vi.fn(),
  renderToPixels: vi.fn(() => ({ width: 1, height: 1, data: new Uint8Array(4) })),
  settle: () => false,
  gc: () => {},
  prefetchCapturePrograms: () => {},
  primeGlitter: () => Promise.resolve(),
  dispose() {
    this.disposed++;
  },
});
vi.mock('../../render/Renderer', async (orig) => ({
  ...(await orig<object>()),
  Renderer: class {
    constructor() {
      const s = surface();
      made.standard.push(s);
      return s as never;
    }
  },
}));
vi.mock('../../render/glkit', async (orig) => ({ ...(await orig<object>()), GLKit: class { dispose() {} } }));
vi.mock('../../glue/gluePass', () => ({ createGluePass: () => ({}) }));

import { createShapeLayer } from '../../model/factory';
import { useStore } from '../../state/store';
import { LOST_TEXT } from '../../gpu/loss';
import { registerRenderMode, renderModeList, type EngineRenderer, type RenderModeDef } from '../renderModes';

type EngineModule = typeof import('../Engine');
let E: EngineModule;
let saved: RenderModeDef[] = [];

beforeAll(async () => {
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('window', { devicePixelRatio: 1, addEventListener: () => {}, removeEventListener: () => {} });
  vi.stubGlobal('ImageData', class {});
  vi.stubGlobal('OffscreenCanvas', class {
    getContext = () => ({ createImageData: () => ({ data: new Uint8Array(4) }), putImageData: () => {}, drawImage: () => {} });
    convertToBlob = async () => new Blob(['x']);
  });
  E = await import('../Engine');
});

/** A canvas that keeps every listener, and whose context can be lost and given back. */
function canvas(isConnected = true) {
  const on: Record<string, Set<(e: Event) => void>> = {};
  const gl = { deleteSync: () => {} };
  const preventDefault = vi.fn();
  const fire = (t: string) => [...(on[t] ?? [])].forEach((f) => f({ preventDefault } as unknown as Event));
  const c = {
    on,
    preventDefault,
    isConnected,
    style: { visibility: '' },
    getContext: () => gl,
    addEventListener: (t: string, f: (e: Event) => void) => void (on[t] ??= new Set()).add(f),
    removeEventListener: (t: string, f: (e: Event) => void) => void on[t]?.delete(f),
    clientWidth: 100,
    clientHeight: 100,
    width: 0,
    height: 0,
    lose: () => fire('webglcontextlost'),
    restore: () => fire('webglcontextrestored'),
  };
  return c;
}
const el = (c: ReturnType<typeof canvas>) => c as unknown as HTMLCanvasElement;

function fake(id: 'three' | 'raytrace', toPixels?: () => void) {
  const log = [] as ReturnType<typeof surface>[];
  registerRenderMode({
    id,
    label: id,
    hint: '',
    load: async () => ({
      availability: () => ({ ok: true as const }),
      create: () => {
        const s = surface();
        if (toPixels) s.renderToPixels.mockImplementation(() => (toPixels(), { width: 1, height: 1, data: new Uint8Array(4) }));
        log.push(s);
        return s as unknown as EngineRenderer;
      },
    }),
  });
  return log;
}

beforeEach(() => {
  made.standard.length = 0;
  saved = renderModeList();
});
afterEach(() => {
  saved.forEach(registerRenderMode);
  vi.useRealTimers();
});

const card = () => {
  const st = useStore.getState();
  const p = structuredClone(st.project);
  st.setProject({ ...p, layers: [createShapeLayer(p, 'star')] }, { resetHistory: true });
  return useStore.getState().project;
};

describe('the graphics card is restarted', () => {
  for (const id of ['three', 'raytrace'] as const)
    it(`${id}: drawn again in the same mode, card and undo untouched; lost again soon: Standard, and says why`, async () => {
      const log = fake(id);
      const project = card();
      const before = useStore.getState();
      const e = new E.Engine();
      const c = canvas();
      e.attach(el(c));
      e.setProject(project);
      await e.setRenderMode(id);
      c.lose();
      expect(c.preventDefault).toHaveBeenCalled();
      expect(c.style.visibility).toBe('hidden'); // (no sad face while it is away)
      expect(log[0].disposed).toBe(1);
      c.restore();
      await vi.waitFor(() => expect(e.getModeStatus()).toMatchObject({ mode: id, pending: null, error: null }));
      expect(log).toHaveLength(2);
      expect(c.style.visibility).toBe('');
      expect(e.getProject()).toBe(project);
      expect(useStore.getState().project).toBe(before.project);
      expect(useStore.getState().past).toBe(before.past);
      c.lose();
      c.restore();
      expect(e.getModeStatus()).toMatchObject({ mode: 'standard', error: E.CONTEXT_FALLBACK_TEXT });
      expect(log).toHaveLength(2);
      e.detach();
    });

  it('the old canvas stays dead: a new one is asked for, and it gets the same mode', async () => {
    const log = fake('three');
    const e = new E.Engine();
    const c = canvas();
    const next = canvas();
    const asked = vi.fn(() => e.attach(el(next)));
    e.onDeadCanvas(asked);
    e.attach(el(c));
    e.setProject(card());
    await e.setRenderMode('three');
    vi.useFakeTimers();
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ isContextLost: () => false, getExtension: () => null }) }), addEventListener: () => {}, removeEventListener: () => {} });
    c.lose();
    vi.advanceTimersByTime(E.NEW_CANVAS_AFTER_MS - 1);
    expect(asked).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(asked).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
    await vi.waitFor(() => expect(e.getModeStatus()).toMatchObject({ mode: 'three', pending: null, error: null }));
    expect(log).toHaveLength(2);
    expect(c.on.webglcontextrestored.size).toBe(0);
    e.detach();
    vi.stubGlobal('document', undefined);
  });

  it('an engine off screen makes its own new canvas', () => {
    const e = new E.Engine({ viewport: false });
    const c = canvas(false);
    const fresh = canvas(false);
    e.attach(el(c));
    vi.useFakeTimers();
    vi.stubGlobal('document', {
      createElement: () => Object.assign(fresh, { getContext: () => ({ deleteSync: () => {}, isContextLost: () => false, getExtension: () => null }) }),
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    c.lose();
    vi.advanceTimersByTime(E.NEW_CANVAS_AFTER_MS);
    expect(made.standard).toHaveLength(2);
    expect(fresh.on.webglcontextlost.size).toBeGreaterThan(0);
    e.detach();
    vi.stubGlobal('document', undefined);
  });

  // (as in the browser: the context knows at once, the event comes later, the context later still)
  it('a picture: the second try waits for the context, also before the event has arrived', async () => {
    const c = canvas();
    let dead = false;
    const gl = { deleteSync: () => {}, isContextLost: () => dead };
    c.getContext = () => gl;
    let once = true;
    const log = fake('three', () => {
      if (!once) return;
      once = false;
      dead = true;
      setTimeout(() => c.lose(), 5);
      setTimeout(() => ((dead = false), c.restore()), 150);
    });
    const e = new E.Engine();
    e.attach(el(c));
    e.setProject(card());
    await e.setRenderMode('three');
    await expect(e.exportPng(1)).resolves.toBeInstanceOf(Blob);
    expect(log).toHaveLength(2);
    e.detach();
  });

  it('a picture that was being taken is taken again once; lost twice: our own words', async () => {
    let losses = 1;
    let c = canvas();
    const log = fake('three', () => {
      if (losses-- > 0) {
        c.lose();
        setTimeout(() => c.restore(), 5);
      }
    });
    const e = new E.Engine();
    e.attach(el(c));
    e.setProject(card());
    await e.setRenderMode('three');
    await expect(e.exportPng(1)).resolves.toBeInstanceOf(Blob);
    expect(log).toHaveLength(2);
    expect(log[1].renderToPixels).toHaveBeenCalledTimes(1);
    e.detach();

    losses = 99;
    c = canvas();
    const f = new E.Engine();
    f.attach(el(c));
    f.setProject(card());
    await f.setRenderMode('three');
    await expect(f.exportPng(1)).rejects.toThrow(LOST_TEXT.picture);
    f.detach();
  });
});
