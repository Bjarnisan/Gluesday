/**
 * Switching render modes back and forth in the live Engine: the card, the selection, undo, the view and the piece builds stay as
 * they are, the old renderer and its programs are freed, a mode that cannot run leaves the old one drawing, the latest choice wins.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const made = vi.hoisted(() => ({ standard: [] as { disposed: number; renderToPixels: unknown }[], kits: [] as { disposed: number }[] }));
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
vi.mock('../../render/glkit', async (orig) => ({
  ...(await orig<object>()),
  GLKit: class {
    disposed = 0;
    constructor() {
      made.kits.push(this);
    }
    dispose() {
      this.disposed++;
    }
  },
}));
vi.mock('../../glue/gluePass', () => ({ createGluePass: () => ({}) }));

import { createShapeLayer } from '../../model/factory';
import { useStore } from '../../state/store';
import { registerRenderMode, renderModeDef, renderModeList, type EngineRenderer, type RenderModeDef, type RenderModeHost } from '../renderModes';

type EngineModule = typeof import('../Engine');
let E: EngineModule;
let saved: RenderModeDef[] = [];

beforeAll(async () => {
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('window', { devicePixelRatio: 1, addEventListener: () => {}, removeEventListener: () => {} });
  E = await import('../Engine');
});

const canvas = () => {
  const gl = { deleteSync: () => {} };
  return { getContext: () => gl, addEventListener: () => {}, removeEventListener: () => {}, clientWidth: 100, clientHeight: 100, width: 0, height: 0 } as unknown as HTMLCanvasElement;
};

function fake(id: 'three' | 'raytrace', opts: { reason?: string; wait?: Promise<void>; orbit?: boolean } = {}) {
  const log = { made: [] as ReturnType<typeof surface>[], hosts: [] as RenderModeHost[] };
  registerRenderMode({
    id,
    label: id,
    hint: '',
    load: async () => {
      await opts.wait;
      return {
        availability: () => (opts.reason ? { ok: false as const, reason: opts.reason } : { ok: true as const }),
        create: (host) => {
          const s = { ...surface(), ...(opts.orbit ? { renderOrbit: () => {} } : {}) };
          log.made.push(s);
          log.hosts.push(host);
          return s as unknown as EngineRenderer;
        },
      };
    },
  });
  return log;
}

beforeEach(() => {
  made.standard.length = 0;
  made.kits.length = 0;
  saved = renderModeList();
});
afterEach(() => saved.forEach(registerRenderMode));

describe('render modes', () => {
  it('standard, three and raytrace are registered, standard first', () => {
    expect(renderModeList().map((m) => m.id)).toEqual(['standard', 'three', 'raytrace']);
  });

  it('switches back and forth: nothing about the card changes, every old renderer is freed', async () => {
    const three = fake('three', { orbit: true });
    const st = useStore.getState();
    const p = structuredClone(st.project);
    const layer = createShapeLayer(p, 'star');
    st.setProject({ ...p, layers: [layer] }, { resetHistory: true });
    useStore.setState({ selection: [layer.id] });
    const before = useStore.getState();
    const e = new E.Engine();
    e.attach(canvas());
    e.setProject(before.project);
    e.setView({ zoom: 1.7, panX: 12, panY: -5 });
    const view = { ...e.getView() };
    const builder = e.builder;
    const dirty = (before as unknown as { dirty?: boolean }).dirty;
    for (let k = 0; k < 3; k++) {
      expect(await e.setRenderMode('three')).toEqual({ ok: true });
      expect(e.getModeStatus()).toMatchObject({ mode: 'three', pending: null, error: null, canOrbit: true });
      expect(made.standard[k].disposed).toBe(1);
      expect(await e.setRenderMode('standard')).toEqual({ ok: true });
      expect(e.getModeStatus()).toMatchObject({ mode: 'standard', canOrbit: false });
      expect(three.made[k].disposed).toBe(1);
    }
    expect(made.standard).toHaveLength(4);
    expect(made.standard[3].disposed).toBe(0);
    // (the programs of every kit but the last are gone too)
    expect(made.kits.map((q) => q.disposed)).toEqual([1, 1, 1, 1, 1, 1, 0]);
    const after = useStore.getState();
    expect(e.getProject()).toBe(before.project);
    expect(e.builder).toBe(builder);
    expect(e.getView()).toMatchObject(view);
    expect(after.project).toBe(before.project);
    expect(after.selection).toBe(before.selection);
    expect(after.past).toBe(before.past);
    expect(after.future).toBe(before.future);
    expect((after as unknown as { dirty?: boolean }).dirty).toBe(dirty);
  });

  it('a mode that cannot run says why, and the old one keeps drawing', async () => {
    fake('raytrace', { reason: 'No backend' });
    const e = new E.Engine();
    e.attach(canvas());
    expect(await e.setRenderMode('raytrace')).toEqual({ ok: false, reason: 'No backend' });
    expect(e.getModeStatus()).toMatchObject({ mode: 'standard', pending: null, error: 'No backend' });
    expect(made.standard).toHaveLength(1);
    expect(made.standard[0].disposed).toBe(0);
  });

  it('the latest choice wins while a mode is still loading', async () => {
    let go!: () => void;
    const three = fake('three', { wait: new Promise<void>((r) => (go = r)) });
    const ray = fake('raytrace');
    const e = new E.Engine();
    e.attach(canvas());
    const a = e.setRenderMode('three');
    expect(e.getModeStatus().pending).toBe('three');
    const b = e.setRenderMode('raytrace');
    go();
    expect((await a).ok).toBe(false);
    expect((await b).ok).toBe(true);
    expect(three.made).toHaveLength(0);
    expect(ray.made).toHaveLength(1);
    expect(e.getRenderMode()).toBe('raytrace');
  });

  it('started in another mode the standard renderer is never built; if that mode cannot run it is', async () => {
    const three = fake('three');
    const e = new E.Engine();
    void e.setRenderMode('three');
    e.attach(canvas());
    await vi.waitFor(() => expect(e.getRenderMode()).toBe('three'));
    expect(made.standard).toHaveLength(0);
    expect(three.made).toHaveLength(1);

    fake('three', { reason: 'no' });
    const f = new E.Engine();
    void f.setRenderMode('three');
    f.attach(canvas());
    await vi.waitFor(() => expect(f.getModeStatus().error).toBe('no'));
    expect(made.standard).toHaveLength(1);
  });

  it('exports use the mode the card is shown in, waiting for one that is still loading', async () => {
    const three = fake('three');
    const e = new E.Engine();
    e.attach(canvas());
    e.setProject(structuredClone(useStore.getState().project));
    vi.stubGlobal('ImageData', class {});
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ putImageData: () => {} }), toBlob: (cb: (b: Blob) => void) => cb(new Blob(['x'])) }) });
    void e.setRenderMode('three');
    await e.exportPng(1).catch(() => null);
    expect(three.made[0].renderToPixels).toHaveBeenCalledTimes(1);
    expect(made.standard[0].renderToPixels).not.toHaveBeenCalled();
  });

  it('the real three mode is loaded lazily', () => {
    expect(String(renderModeDef('three')!.load)).toContain('import');
  });
});
