/** Work for the graphics card in pieces that fit, and a photo that goes on after the card was restarted. A card made of numbers stands in for the real one. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../matter/photoMatter', () => ({ PhotoMatter: class { bindings = () => []; destroy = () => undefined; setMaterials = () => undefined; }, matsFrom: () => Promise.resolve() }));
vi.mock('../../paper', async (real) => ({ ...(await real<object>()), paperLevels: () => [[new Uint8Array(4)]] }));

import { RayTracer } from '../../tracer';
import { AIM_MS, MOST_MS, Pieces, type Piece } from '../pieces';
import { develop, RESTARTED } from '../take';

let clock = 0;
beforeEach(() => {
  clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, UNIFORM: 8, MAP_READ: 16 });
  vi.stubGlobal('GPUTextureUsage', { RENDER_ATTACHMENT: 1, COPY_SRC: 2, TEXTURE_BINDING: 4, COPY_DST: 8 });
  vi.stubGlobal('GPUMapMode', { READ: 1 });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Works through one pass; `cost`: ms for one sample of a dot. Gives the pieces with their times. */
function pass(cut: Pieces, samples: number, cost: (x: number, y: number) => number, each?: (p: Piece) => void): { p: Piece; ms: number }[] {
  const out: { p: Piece; ms: number }[] = [];
  for (let x = 0, y = 0; y < cut.height; ) {
    const p = cut.next(x, y, samples);
    let ms = 0;
    for (let j = p.y; j < p.y + p.h; j += 4) for (let i = p.x; i < p.x + p.w; i += 4) ms += cost(i, j) * Math.min(4, p.x + p.w - i) * Math.min(4, p.y + p.h - j) * samples;
    each?.(p);
    cut.done(p, samples, ms);
    out.push({ p, ms });
    x = p.x + p.w;
    if (x >= cut.width) (x = 0), (y += p.h);
  }
  return out;
}
const alike = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => a.length === b.length && Array.prototype.every.call(a, (v, i) => v === b[i]);
const longest = (l: { ms: number }[]): number => Math.max(...l.map((x) => x.ms));

describe('pieces of work for the graphics card', () => {
  it('does every dot once, in cells of eight, starting small', () => {
    const cut = new Pieces(1125, 1501), seen = new Uint8Array(1125 * 1501), first = pass(cut, 1, () => 1 / 1500, (p) => {
      expect([p.x % 8, p.y % 8]).toEqual([0, 0]);
      expect(p.w % 8 === 0 || p.x + p.w === 1125).toBe(true);
      expect(p.h % 8 === 0 || p.y + p.h === 1501).toBe(true);
      for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) seen[y * 1125 + x]++;
    });
    expect(seen.every((n) => n === 1)).toBe(true);
    expect(first[0].p.w * first[0].p.h).toBeLessThanOrEqual(1024);
    expect(longest(first)).toBeLessThan(AIM_MS);
  });

  it('comes to about a tenth of a second, however fast the card is', () => {
    for (const speed of [40, 300, 2000, 20000]) {
      const cut = new Pieces(2700, 3600);
      pass(cut, 1, () => 1 / speed);
      const l = pass(cut, 1, () => 1 / speed), mid = l.map((x) => x.ms).sort((a, b) => a - b)[l.length >> 1];
      expect(longest(l), `${speed}`).toBeLessThanOrEqual(1.2 * AIM_MS);
      expect(mid, `${speed}`).toBeGreaterThan(0.5 * AIM_MS);
    }
  });

  it('does not stay small because every trip to the graphics card takes a while', () => {
    const cut = new Pieces(675, 900), runs: number[] = [];
    cut.idle = 8;
    for (let k = 0; k < 3; k++) {
      let n = 0;
      for (let x = 0, y = 0; y < 900; n++) {
        const p = cut.next(x, y, 1);
        cut.done(p, 1, 8 + 5 * Math.abs(Math.sin(n)) + (p.w * p.h) / 27000);
        x = p.x + p.w;
        if (x >= 675) (x = 0), (y += p.h);
      }
      runs.push(n);
    }
    expect(runs[0]).toBeLessThan(80);
    expect(runs[2]).toBeLessThan(8);
  });

  it('a glittering card in the middle of a bare table never gets a piece that is too long', () => {
    const cut = new Pieces(1500, 2000), glitter = (x: number, y: number): number => (x > 300 && x < 1200 && y > 500 && y < 1500 ? 1 / 60 : 1 / 1500);
    for (let k = 0; k < 4; k++) expect(longest(pass(cut, 1, glitter)), `pass ${k}`).toBeLessThan(MOST_MS);
    expect(longest(pass(cut, 1, glitter))).toBeLessThan(1.6 * AIM_MS);
  });

  it('is safe on a card thirty times slower than the one this was made on, at the largest picture', () => {
    // (dots per ms measured here on a card of 32 layers, much of it glitter and foil: 53000 on the bare table, 11000 in the middle, 1500 at the worst; the filter 670000)
    const slow = 30, W = 3150, H = 4200, card = (x: number, y: number): number => (slow * (x < 300 || x > 2800 || y < 500 || y > 3700 ? 1 / 53000 : (Math.floor(x / 200) + Math.floor(y / 160)) % 5 ? 1 / 11000 : 1 / 1500));
    const light = new Pieces(W, H), filter = new Pieces(W, H);
    for (let k = 0; k < 2; k++) expect(longest(pass(light, 1, card)), `pass ${k}`).toBeLessThan(MOST_MS);
    // (the filter takes whole rows: at least eight of them)
    expect((8 * W * slow) / 670000).toBeLessThan(MOST_MS);
    expect(longest(pass(filter, 1, () => slow / 670000))).toBeLessThan(1.2 * AIM_MS);
  });

  it('is cut down at once when another program takes the card, and grows again when it lets go', () => {
    const cut = new Pieces(1500, 2000);
    for (let k = 0; k < 2; k++) pass(cut, 1, () => 1 / 1500);
    let n = 0;
    const busy = pass(cut, 1, () => (n > 3 ? 6 : 1) / 1500, () => void n++), first = busy.findIndex((x) => x.ms > MOST_MS);
    expect(busy[first + 1].ms).toBeLessThan(0.55 * busy[first].ms);
    expect(busy.filter((x) => x.ms > MOST_MS)).toHaveLength(1);
    pass(cut, 1, () => 1 / 1500);
    expect(pass(cut, 1, () => 1 / 1500).length).toBeLessThan(25);
  });
});

interface Fake { size: number; data: ArrayBuffer }
/** A graphics card that adds up a number for every dot and sample, as the shader does, and takes its time over it; `dies`: after so many pieces. */
function tracer(W: number, H: number, msPerDot: (n: number) => number, dies = Infinity): { t: RayTracer; pieces: number[] } {
  let lose!: (i: { reason: string; message: string }) => void, dead = false, n = 0;
  const pieces: number[] = [], bytes = (b: Fake): Float32Array => new Float32Array(b.data), encoder = (): object => {
    const todo: (() => void)[] = [];
    let bound: Fake[] = [];
    const compute = {
      setPipeline: () => undefined, setBindGroup: (_: number, g: Fake[]) => void (bound = g), end: () => undefined,
      dispatchWorkgroups: (cx: number, cy: number) => todo.push(() => {
        const f = new Float32Array(bound[0].data), u = new Uint32Array(bound[0].data), acc = bytes(bound[5]), [w, h, top, from] = u, spp = u[24], rows = u[31], left = f[51];
        for (let y = top; y < Math.min(h, top + rows, top + cy * 8); y++) for (let x = left; x < Math.min(w, left + cx * 8); x++) {
          let sum = 0;
          for (let k = 0; k < spp; k++) sum = Math.fround(sum + Math.fround(Math.abs(Math.sin((y * w + x) * 12.9898 + (from + k) * 78.233)) * 0.7));
          acc[(y * w + x) * 4] = from ? acc[(y * w + x) * 4] + sum : sum;
        }
        const ms = Math.min(w - left, cx * 8) * rows * spp * msPerDot(n);
        pieces.push(ms);
        clock += ms;
      }),
    };
    return { beginComputePass: () => compute, copyBufferToBuffer: (a: Fake, i: number, b: Fake, j: number, k: number) => todo.push(() => new Uint8Array(b.data).set(new Uint8Array(a.data, i, k), j)), finish: () => todo };
  };
  const gone = (): Promise<never> => Promise.reject(new DOMException('A valid external Instance reference no longer exists.', 'AbortError'));
  const device = {
    lost: new Promise((r) => (lose = r)), addEventListener: () => undefined, createSampler: () => ({}), createTexture: () => ({ createView: () => ({}), destroy: () => undefined }), createCommandEncoder: encoder, destroy: () => undefined,
    createBindGroup: ({ entries }: { entries: { resource: { buffer?: Fake } }[] }) => entries.map((e) => e.resource.buffer),
    createBuffer: ({ size }: { size: number }) => {
      const data = new ArrayBuffer(size);
      return { size, data, destroy: () => undefined, unmap: () => undefined, mapAsync: () => (dead ? gone() : Promise.resolve()), getMappedRange: (o = 0, k = size) => data.slice(o, o + k) };
    },
    queue: {
      writeTexture: () => undefined, writeBuffer: (b: Fake, o: number, d: ArrayBuffer | Uint8Array) => new Uint8Array(b.data).set(d instanceof ArrayBuffer ? new Uint8Array(d) : d, o),
      submit: ([todo]: (() => void)[][]) => {
        if (++n > dies && !dead) (dead = true), setTimeout(() => lose({ reason: 'unknown', message: 'Device was hung' }), 5);
        if (!dead) todo.forEach((f) => f());
      },
      onSubmittedWorkDone: () => Promise.resolve(),
    },
  };
  const pipe = { getBindGroupLayout: () => ({}) }, t = new (RayTracer as unknown as new (...a: unknown[]) => RayTracer)(device, 'numbers', pipe, pipe, pipe, {}, 'photo', new Set());
  Object.assign(t, {
    bufs: { atlas: { createView: () => ({}) }, room: { createView: () => ({}) } },
    scene: { view: { x: 0, y: 0, width: 1, height: 1 }, env: { zenith: [0, 0, 0], horizon: [0, 0, 0] }, cameraHeightMm: 1, seed: 1, lights: [], materials: [] },
  });
  t.resize(W, H);
  // (the filter and the camera are the real card's business: here a picture is the sums themselves)
  t.readPixels = async () => {
    if (dead) return gone();
    return new Uint8Array((t as unknown as { img: { acc: Fake } }).img.acc.data.slice(0));
  };
  return { t, pieces };
}

describe('a photo in pieces', () => {
  it('is the same to the last byte, however the work was cut', async () => {
    const shot = async (ms: (n: number) => number): Promise<{ data: ArrayLike<number>; pieces: number[] }> => {
      const { t, pieces } = tracer(205, 131, ms);
      return { data: (await develop(t, 23)).data, pieces };
    };
    const quick = await shot(() => 1e-6), slow = await shot(() => 0.05), uneven = await shot((n) => 0.002 * (1 + 30 * Math.abs(Math.sin(n))));
    expect(slow.pieces.length).toBeGreaterThan(3 * quick.pieces.length);
    expect(alike(quick.data, slow.data)).toBe(true);
    expect(alike(quick.data, uneven.data)).toBe(true);
    expect(quick.data.length && Array.from(quick.data).some((v) => v)).toBe(true);
  });

  it('goes on after the graphics card was restarted, from the last picture kept, and comes out the same', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const ms = (): number => 0.05, whole = await develop(tracer(205, 131, ms).t, 40), from: number[] = [];
    for (const dies of [3, 400, 700]) {
      const px = await develop(tracer(205, 131, ms, dies).t, 40, {}, 0.12, async () => {
        const { t } = tracer(205, 131, ms), up = t.takeUp.bind(t);
        t.takeUp = (k) => (from.push(k.samples), up(k));
        return t;
      });
      expect(alike(px.data, whole.data), `lost after ${dies}`).toBe(true);
    }
    expect(from.length).toBeGreaterThan(0); // (the one that was lost at once had nothing kept yet)
    expect(Math.min(...from)).toBeGreaterThan(0);
  });

  it('says in plain words that the card was restarted when it cannot go on', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await expect(develop(tracer(64, 64, () => 0.01, 2).t, 40)).rejects.toThrow(RESTARTED);
    await expect(develop(tracer(64, 64, () => 0.01, 2).t, 40, {}, 0.12, () => Promise.reject(new Error('Failed to get adapter')))).rejects.toThrow(RESTARTED);
    let n = 0;
    await expect(develop(tracer(64, 64, () => 0.01, 2).t, 40, {}, 0.12, async () => (n++, tracer(64, 64, () => 0.01, 2).t))).rejects.toThrow(RESTARTED);
    expect(n).toBe(2);
    expect(RESTARTED).not.toMatch(/device|GPU|instance/i);
  });
});
