// A held piece with what lies above it as one picture (render/heldAbove.ts): which layers move, when it is made and laid over.
import { describe, expect, it } from 'vitest';
import type { RenderLayer } from '../contracts';
import type { GLKit } from '../glkit';
import { HeldAbove, movingRun, SLOW_MS } from '../heldAbove';

const lay = (id: string, kind = 'shape', x = 0): RenderLayer => ({ layer: { id, kind }, built: null, layerMatrix: Float32Array.from([1, 0, 0, 0, 1, 0, x, 0, 1]) }) as unknown as RenderLayer;
const card = (n: number) => Array.from({ length: n }, (_, i) => lay(`l${i}`));
/** The same card with layers `at` moved by `dx`. */
const moved = (ls: RenderLayer[], at: number[], dx: number) => ls.map((rl, i) => (at.includes(i) ? { ...rl, layer: { ...rl.layer }, layerMatrix: Float32Array.from([1, 0, 0, 0, 1, 0, rl.layerMatrix[6] + dx, 0, 1]) } : rl));

describe('which layers move', () => {
  const ls = card(6);
  it('one run with something above', () => expect(movingRun(ls, moved(ls, [2, 3], 5))).toEqual({ lo: 2, hi: 3 }));
  it('nothing moved since', () => expect(movingRun(ls, ls)).toBe('still'));
  it('the top one: nothing above', () => expect(movingRun(ls, moved(ls, [5], 5))).toBe('nothing above'));
  it('a group with something between its layers', () => expect(movingRun(ls, moved(ls, [1, 3], 5))).toBe('moved apart'));
  it('layers came or went', () => expect(movingRun(ls, ls.slice(1))).toBe('layers came or went'));
});

/** A kit whose fences are done after `chip` ms. */
function kit(chip: () => number) {
  const made: { width: number; height: number; gone: boolean }[] = [];
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 1, SYNC_STATUS: 2, SIGNALED: 3, RGBA16F: 4, RGBA: 5, HALF_FLOAT: 6,
    isContextLost: () => false,
    fenceSync: () => ({ at: performance.now() + chip() }),
    getSyncParameter: (s: { at: number }) => (performance.now() >= s.at ? 3 : 0),
    deleteSync: () => {},
  };
  const k = {
    gl,
    programAsync: async () => ({}),
    target: (width: number, height: number) => {
      const t = { width, height, gone: false, textures: [{}], fbo: {}, dispose: () => void (t.gone = true) };
      made.push(t);
      return t;
    },
  };
  return { kit: k as unknown as GLKit, made };
}
const tick = () => new Promise((ok) => setTimeout(ok, 0));

describe('a drag', () => {
  const ls = card(8), frame = {}, base = ['b'], no = () => false;
  /** One picture of the drag: `n`, the piece (layer 2) moved n times; drawn the exact way in `ms` when not laid over. */
  const picture = (h: HeldAbove, n: number, ms: number, draft = true) => {
    h.begin(frame, base, moved(ls, [2], n - 1), moved(ls, [2], n), draft, no, () => -1);
    if (h.use) return 'laid';
    h.drewExact(ms);
    const box = h.nextStrip(100, 300);
    if (box) h.made(box);
    return box ? 'strip' : 'exact';
  };

  it('quick on page and chip: made never', async () => {
    const { kit: k, made } = kit(() => 2), h = new HeldAbove(k, () => true);
    for (let n = 1; n < 30; n++) {
      expect(picture(h, n, 5)).toBe('exact');
      await tick();
    }
    expect([made.length, h.why]).toEqual([0, 'not slow']);
  });

  it('slow: made in strips beside the exact pictures, then laid over every picture, and let go of at rest', async () => {
    const { kit: k, made } = kit(() => 2), h = new HeldAbove(k, () => true);
    const seen: string[] = [];
    for (let n = 1; n < 40; n++) {
      seen.push(picture(h, n, SLOW_MS + 5));
      await tick();
    }
    const first = seen.indexOf('laid');
    expect(seen[0]).toBe('exact');
    expect(first).toBeGreaterThan(2);
    expect(seen.slice(first).every((s) => s === 'laid')).toBe(true);
    expect(made.map((t) => [t.width, t.height])).toEqual([[100, 300], [100, 300]]);
    expect(h.bytes()).toBe(100 * 300 * 16);
    picture(h, 40, 30, false);
    expect([made.every((t) => t.gone), h.use, h.why, h.bytes()]).toEqual([true, null, 'at rest', 0]);
  });

  it('slow only on the chip: made too', async () => {
    const { kit: k, made } = kit(() => SLOW_MS + 10), h = new HeldAbove(k, () => true);
    for (let n = 1; n < 40; n++) {
      picture(h, n, 3);
      await new Promise((ok) => setTimeout(ok, 3));
    }
    expect(made.length).toBe(2);
  });

  it('what lies above changes: made again; a blurring sheet above or hot glue that changes: the exact way', async () => {
    const { kit: k, made } = kit(() => 2), h = new HeldAbove(k, () => true);
    for (let n = 1; n < 40; n++) {
      picture(h, n, 30);
      await tick();
    }
    expect(h.use).not.toBeNull();
    const other = moved(ls, [6], 1);
    h.begin(frame, base, moved(other, [2], 39), moved(other, [2], 40), true, no, () => -1);
    expect([h.use, made[0].gone]).toEqual([null, true]);
    h.begin(frame, base, moved(ls, [2], 40), moved(ls, [2], 41), true, (rl) => rl.layer.id === 'l5', () => -1);
    expect([h.use, h.why]).toEqual([null, 'blurring sheet above']);
    h.begin(frame, base, moved(ls, [2], 41), moved(ls, [2], 42), true, no, () => 7);
    expect([h.use, h.why]).toEqual([null, 'hot glue above changes']);
  });

  it('off: nothing at all', () => {
    const { kit: k, made } = kit(() => 50), h = new HeldAbove(k, () => false);
    for (let n = 1; n < 10; n++) expect(picture(h, n, 100)).toBe('exact');
    expect([made.length, h.why]).toEqual([0, 'off']);
  });
});
