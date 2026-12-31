/** What the graphics card refuses stops the photo with a word, and nothing is saved: never a black picture without one (fit.ts, tracer.ts, take.ts). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALL_BLACK, REFUSED, TOO_BIG } from '../../fit';
import type { PackedSheets } from '../../pack';
import { RayTracer } from '../../tracer';
import { develop } from '../take';

beforeEach(() => {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, UNIFORM: 8, MAP_READ: 16 });
  vi.stubGlobal('GPUTextureUsage', { RENDER_ATTACHMENT: 1, COPY_SRC: 2, TEXTURE_BINDING: 4, COPY_DST: 8 });
  vi.stubGlobal('GPUMapMode', { READ: 1 });
});
afterEach(() => vi.unstubAllGlobals());
/**
 * A made-up graphics card that does nothing with the work it is given. `refuses`: what its error scopes give back (validation first); its
 * uncaptured errors are sent with `fail`.
 */
function card(W: number, H: number, refuses: (string | null)[] = [null, null], lit = false, limits = { binding: 1 << 28, buffers: 8 }) {
  let listener: ((e: { error: { message: string } }) => void) | null = null, buffers = 0;
  const scopes = [...refuses];
  const encoder = () => {
    const compute = { setPipeline: () => undefined, setBindGroup: () => undefined, end: () => undefined, dispatchWorkgroups: () => undefined };
    return { beginComputePass: () => compute, copyBufferToBuffer: () => undefined, finish: () => [] };
  };
  const device = {
    lost: new Promise(() => undefined), createSampler: () => ({}), createTexture: () => ({ createView: () => ({}), destroy: () => undefined }), createCommandEncoder: encoder, destroy: () => undefined,
    createBindGroup: () => ({}),
    createBuffer: ({ size }: { size: number }) => {
      buffers++;
      const data = new ArrayBuffer(size);
      return { size, data, destroy: () => undefined, unmap: () => undefined, mapAsync: () => Promise.resolve(), getMappedRange: (o = 0, k = size) => data.slice(o, o + k) };
    },
    queue: { writeTexture: () => undefined, writeBuffer: () => undefined, submit: () => undefined, onSubmittedWorkDone: () => Promise.resolve() },
    addEventListener: (type: string, f: typeof listener) => void (type === 'uncapturederror' && (listener = f)),
    pushErrorScope: () => undefined,
    popErrorScope: async () => { const m = scopes.shift(); return m ? { message: m } : null; },
  };
  const pipe = { getBindGroupLayout: () => ({}) };
  const t = new (RayTracer as unknown as new (...a: unknown[]) => RayTracer)(device, 'made up', pipe, pipe, pipe, {}, 'photo', new Set(), 'new', null, limits, null);
  Object.assign(t, {
    bufs: { atlas: { createView: () => ({}) }, room: { createView: () => ({}) } },
    scene: { view: { x: 0, y: 0, width: 1, height: 1 }, env: { zenith: [0, 0, 0], horizon: [0, 0, 0] }, cameraHeightMm: 1, seed: 1, lights: lit ? [{}] : [], materials: [] },
  });
  t.resize(W, H);
  // (what it drew: nothing, black)
  t.readPixels = async () => new Uint8Array(W * H * 4);
  return { t, fail: (message: string) => listener?.({ error: { message } }), buffers: () => buffers, scoped: () => Object.assign(t, { scoped: true }) };
}

describe('a photo the graphics card refuses', () => {
  it('a binding it will not take (the upload, the bind group, the first pass): stopped at once, in plain words', async () => {
    const c = card(64, 64, ['Binding size (340135920) of [Buffer] is larger than the maximum storage buffer binding size (268435456).', null]);
    c.scoped();
    await expect(develop(c.t, 40)).rejects.toThrow(REFUSED);
    expect(c.t.failed).toMatch(/Binding size/);
  });

  it('out of memory there: the same', async () => {
    const c = card(64, 64, [null, 'Out of memory']);
    c.scoped();
    await expect(develop(c.t, 40)).rejects.toThrow(REFUSED);
  });

  it('an error later, while it is taken: stopped too', async () => {
    const c = card(64, 64, [null, null], true);
    let steps = 0;
    const step = c.t.step.bind(c.t);
    c.t.step = async (...a) => { await step(...a); if (++steps === 3) c.fail('[Invalid CommandBuffer] is invalid due to a previous error.'); };
    await expect(develop(c.t, 40)).rejects.toThrow(REFUSED);
    expect(steps).toBe(3);
  });

  it('black all over in a scene with light: not saved; a scene without light may be black', async () => {
    await expect(develop(card(64, 64, [null, null], true).t, 8)).rejects.toThrow(ALL_BLACK);
    const dark = await develop(card(64, 64, [null, null], false).t, 8);
    expect(dark.width).toBe(64);
  });

  it('a scene too large for the card even in halves is told before anything is put on it', () => {
    const c = card(64, 64, [null, null], true, { binding: 1000, buffers: 8 }), before = c.buffers();
    const sheets = { nodes: new ArrayBuffer(64), tris: new Float32Array(12 * 30), attrs: new Float32Array(16 * 30), count: 30, nodeCount: 1, depth: 1, topMm: 1, flattenMs: 0, bvhMs: 0 } as PackedSheets;
    const scene = { lights: [], materials: [], meshes: [], textures: [] } as unknown as Parameters<RayTracer['setScene']>[0];
    expect(() => c.t.setScene(scene, 64, 64, {}, { sheets })).toThrow(TOO_BIG);
    expect(c.buffers()).toBe(before);
  });
});
