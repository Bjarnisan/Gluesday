/** The same card gives the same photo: what a dot is given to add up may not depend on how fast the computer happens to be. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RayTracer } from '../../tracer';
import { Pieces } from '../pieces';

const W = 320, H = 408, SAMPLES = 100;

/** A photo of nothing on a graphics card that takes `cost(k)` ms for its k-th piece: for some dots, the batches of samples each was given. */
async function batches(cost: (k: number) => number, lots: string[] = []): Promise<string[]> {
  let now = 0, k = 0, params = new ArrayBuffer(0);
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const dots = [[0, 0], [319, 407], [160, 200], [7, 8], [8, 7]], got = dots.map(() => [] as string[]);
  const pass = {
    setPipeline() {}, setBindGroup() {}, end() {},
    dispatchWorkgroups(cols: number, rows: number) {
      const u = new Uint32Array(params), x0 = new Float32Array(params)[51], y0 = u[2];
      dots.forEach(([x, y], i) => { if (x >= x0 && x < x0 + cols * 8 && y >= y0 && y < y0 + rows * 8) got[i].push(`${u[3]}+${u[24]}`); });
      now += cost(k++);
    },
  };
  const device = {
    queue: { submit() {}, onSubmittedWorkDone: () => Promise.resolve(), writeBuffer: (_b: unknown, _o: number, d: ArrayBuffer) => void (params = d) },
    createCommandEncoder: () => ({ beginComputePass: () => pass, finish: () => null }),
  };
  const t = Object.assign(Object.create(RayTracer.prototype) as object, {
    device, quality: 'photo', width: W, height: H, samples: 0, row: 0, col: 0, spp: 1, epoch: 0, rate: 500, exposure: 1, topMm: 0, lightPower: 1, lost: null, fresh: false, bind: {}, soft: 0, fine: false, whole: null,
    cut: { light: new Pieces(W, H), filter: new Pieces(W, H), camera: new Pieces(W, H) },
    opts: { sinkMm: 0, bounces: 16, white: false },
    scene: { view: { x: 0, y: 0, width: 100, height: 127 }, env: { zenith: [0, 0, 0], horizon: [0, 0, 0] }, cameraHeightMm: 500, seed: 1, lights: [], materials: [] },
    roundTrip: () => Promise.resolve(),
    walks: { make: (seed: number, samples: number) => (lots.push(`${seed}:${samples}`), Promise.resolve()) },
  }) as unknown as RayTracer;
  for (let i = 0; t.samples < SAMPLES && i < 50000; i++) await t.step(100, SAMPLES);
  expect(t.samples).toBe(SAMPLES);
  return got.map((g) => g.join(' '));
}

afterEach(() => vi.restoreAllMocks());

describe('a photo taken twice', () => {
  it('adds up the same batches of samples on a fast, a slow and a busy computer', async () => {
    const lots: string[][] = [[], [], []];
    const fast = await batches(() => 1, lots[0]), slow = await batches(() => 90, lots[1]), busy = await batches((k) => (k % 11 === 5 ? 700 : 5 + ((k * 37) % 60)), lots[2]);
    expect(slow).toEqual(fast);
    expect(busy).toEqual(fast);
    // (the walks inside paper made ahead: one lot for every batch, the same one each time)
    expect(lots[0]).toEqual(fast[0].split(' ').map((b) => `1:${b.split('+')[0]}`));
    expect(lots[1]).toEqual(lots[0]);
    expect(lots[2]).toEqual(lots[0]);
    expect(new Set(fast).size).toBe(1); // (and every dot as many as the next)
    expect(fast[0].split(' ').reduce((n, b) => n + Number(b.split('+')[1]), 0)).toBe(SAMPLES);
  });
});
