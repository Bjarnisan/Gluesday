/** What the graphics card refuses stops the photo with a word, and nothing is saved: never a black picture without one (fit.ts, tracer.ts, take.ts). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALL_BLACK, liveTooBig, REFUSED, TOO_BIG } from '../../fit';
import type { PackedSheets } from '../../pack';
import { RayTracer } from '../../tracer';
import { refused } from '../ready';
import { develop, RESTARTED } from '../take';

// (this graphics card looks at no picture it is given: the fibres of the papers, seconds of work, are blank here)
vi.mock('../../matter/fibres', async (orig) => ({ ...(await orig<typeof import('../../matter/fibres')>()), matTexels: (n: number) => new Uint8Array(4 * n * n) }));

beforeEach(() => {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, UNIFORM: 8, MAP_READ: 16 });
  vi.stubGlobal('GPUTextureUsage', { RENDER_ATTACHMENT: 1, COPY_SRC: 2, TEXTURE_BINDING: 4, COPY_DST: 8 });
  vi.stubGlobal('GPUMapMode', { READ: 1 });
});
afterEach(() => vi.unstubAllGlobals());
/**
 * A made-up graphics card that does nothing with the work it is given. Its error scopes are a stack, as on a real one: `open` opens a scene's
 * (tracer.ts openScopes), with what each will hold; `inScope`: an error now, into the innermost; `fail`: an uncaptured error; `lose`: the card
 * is lost while a scope is being read.
 */
function card(W: number, H: number, lit = false, limits = { binding: 1 << 28, buffers: 8 }, quality = 'photo') {
  let listener: ((e: { error: { message: string } }) => void) | null = null, buffers = 0, lost = false;
  const stack: { filter: string; error: string | null }[] = [];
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
    pushErrorScope: (filter: string) => void stack.push({ filter, error: null }),
    popErrorScope: async () => {
      if (lost) {
        Object.assign(t, { lost: 'Device was hung' });
        throw new DOMException('Instance dropped in popErrorScope', 'OperationError');
      }
      const s = stack.pop();
      if (!s) throw new DOMException('No error scopes to pop', 'OperationError');
      return s.error ? { message: s.error } : null;
    },
  };
  const pipe = { getBindGroupLayout: () => ({}) };
  const t = new (RayTracer as unknown as new (...a: unknown[]) => RayTracer)(device, 'made up', pipe, pipe, pipe, {}, quality, new Set(), 'new', null, limits, null);
  Object.assign(t, {
    bufs: { atlas: { createView: () => ({}) }, room: { createView: () => ({}) } },
    scene: { view: { x: 0, y: 0, width: 1, height: 1 }, env: { zenith: [0, 0, 0], horizon: [0, 0, 0] }, cameraHeightMm: 1, seed: 1, lights: lit ? [{}] : [], materials: [] },
  });
  t.resize(W, H);
  // (what it drew: nothing, black)
  t.readPixels = async () => new Uint8Array(W * H * 4);
  return {
    t, stack, buffers: () => buffers,
    open: (holds: { validation?: string; 'out-of-memory'?: string } = {}) => {
      (t as unknown as { openScopes(): void }).openScopes();
      for (const s of stack.slice(-2)) s.error = holds[s.filter as keyof typeof holds] ?? null;
    },
    inScope: (message: string) => void (stack[stack.length - 1].error ??= message),
    fail: (message: string) => listener?.({ error: { message } }),
    lose: () => void (lost = true),
  };
}

describe('a photo the graphics card refuses', () => {
  it('a binding it will not take (the upload, the bind group, the first pass): stopped at once, in plain words', async () => {
    const c = card(64, 64);
    c.open({ validation: 'Binding size (340135920) of [Buffer] is larger than the maximum storage buffer binding size (268435456).' });
    await expect(develop(c.t, 40)).rejects.toThrow(REFUSED);
    expect(c.t.failed).toMatch(/Binding size/);
    expect(c.stack).toHaveLength(0);
  });

  it('out of memory there: the same', async () => {
    const c = card(64, 64);
    c.open({ 'out-of-memory': 'Out of memory' });
    await expect(develop(c.t, 40)).rejects.toThrow(REFUSED);
  });

  it('an error later, while it is taken: stopped too', async () => {
    const c = card(64, 64, true);
    c.open();
    let steps = 0;
    const step = c.t.step.bind(c.t);
    c.t.step = async (...a) => { await step(...a); if (++steps === 3) c.fail('[Invalid CommandBuffer] is invalid due to a previous error.'); };
    await expect(develop(c.t, 40)).rejects.toThrow(REFUSED);
    expect(steps).toBe(3);
  });

  it('once refused, the tracer is let go of: the next photo has a new one and comes out', async () => {
    const c = card(64, 64);
    c.open({ validation: 'Binding size (340135920) is too large.' });
    await expect(develop(c.t, 40)).rejects.toThrow(REFUSED);
    // (kept, it would refuse every photo after, whatever "Try once more" says)
    await expect(develop(c.t, 40)).rejects.toThrow(REFUSED);
    let disposed = 0;
    c.t.dispose = () => void disposed++;
    expect(await refused({ tracer: Promise.resolve(c.t) })).toBe(true);
    expect(disposed).toBe(1);
    const next = card(64, 64);
    expect(await refused({ tracer: Promise.resolve(next.t) })).toBe(false);
    expect(await refused(null)).toBe(false);
    expect(await refused({ tracer: Promise.reject(new Error('no card')) })).toBe(false);
    next.open();
    expect((await develop(next.t, 40)).width).toBe(64);
  });

  it('a photo given up before its first pass: its error is not blamed on the next scene', async () => {
    const c = card(64, 64);
    c.open();
    c.inScope('Binding size (340135920) is too large.');
    // (given up here; the next scene opens its own)
    c.open();
    expect(c.stack).toHaveLength(2);
    expect(c.stack.every((s) => s.error === null)).toBe(true);
    expect((await develop(c.t, 40)).width).toBe(64);
    expect(c.t.failed).toBeNull();
    expect(c.stack).toHaveLength(0);
  });

  it('the card lost while its scopes are read: the restart, no stray error', async () => {
    const c = card(64, 64);
    c.open();
    c.lose();
    await expect(develop(c.t, 40)).rejects.toThrow(RESTARTED);
    expect(c.t.failed).toBeNull();
  });

  it('black all over in a scene with light: not saved; a scene without light may be black', async () => {
    await expect(develop(card(64, 64, true).t, 8)).rejects.toThrow(ALL_BLACK);
    const dark = await develop(card(64, 64, false).t, 8);
    expect(dark.width).toBe(64);
  });

  it('a part of a photo may be black all over (a dark corner): only the whole picture is asked', async () => {
    const black = card(64, 64, true), lit = card(64, 64, true);
    black.t.whole = [128, 64, 0, 0];
    expect((await develop(black.t, 8, {}, 0.12, undefined, false)).width).toBe(64);
    lit.t.whole = [128, 64, 64, 0];
    lit.t.readPixels = async () => new Uint8Array(64 * 64 * 4).fill(90);
    expect((await develop(lit.t, 8, {}, 0.12, undefined, false)).data.some((v) => v > 0)).toBe(true);
  });

  it('a scene too large for the card even in halves is told before anything is put on it', () => {
    const c = card(64, 64, true, { binding: 1000, buffers: 8 }), before = c.buffers();
    const sheets = { nodes: new ArrayBuffer(64), tris: new Float32Array(12 * 30), attrs: new Float32Array(16 * 30), count: 30, nodeCount: 1, depth: 1, topMm: 1, flattenMs: 0, bvhMs: 0 } as PackedSheets;
    const scene = { lights: [], materials: [], meshes: [], textures: [] } as unknown as Parameters<RayTracer['setScene']>[0];
    expect(() => c.t.setScene(scene, 64, 64, {}, { sheets })).toThrow(TOO_BIG);
    expect(c.buffers()).toBe(before);
    // (the ray traced view says it in its own words, and only of a card a photo can still be taken of that a photo still works)
    expect(() => card(64, 64, true, { binding: 1000, buffers: 8 }, 'live').t.setScene(scene, 64, 64, {}, { sheets })).toThrow(liveTooBig(false));
    const halves = { ...sheets, tris: new Float32Array(12 * 30), attrs: new Float32Array(16 * 30) } as PackedSheets;
    expect(() => card(64, 64, true, { binding: 16 * 64, buffers: 16 }, 'live').t.setScene(scene, 64, 64, {}, { sheets: halves })).toThrow(liveTooBig(true));
    expect(liveTooBig(true)).not.toMatch(/photo\b.*graphics|for a photo/);
  });
});
