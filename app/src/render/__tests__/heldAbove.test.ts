// A held piece with what lies above it as one picture (render/heldAbove.ts): which layers move, when it is made and laid over.
import { describe, expect, it } from 'vitest';
import type { RenderLayer } from '../contracts';
import type { GLKit } from '../glkit';
import { HeldAbove, movingRun, noFurther } from '../heldAbove';

const lay = (id: string, kind = 'shape', x = 0): RenderLayer => ({ layer: { id, kind }, built: null, layerMatrix: Float32Array.from([1, 0, 0, 0, 1, 0, x, 0, 1]) }) as unknown as RenderLayer;
const card = (n: number) => Array.from({ length: n }, (_, i) => lay(`l${i}`));
/** The same card with layers `at` moved by `dx`. */
// (the same move gives the same layers, as a card that is not changed does: layers are told apart by what they are, render/under.ts sameLayer)
const movedOnce = new WeakMap<RenderLayer[], Map<string, RenderLayer[]>>();
const moved = (ls: RenderLayer[], at: number[], dx: number): RenderLayer[] => {
  const m = movedOnce.get(ls) ?? new Map<string, RenderLayer[]>(), k = `${at}|${dx}`;
  movedOnce.set(ls, m);
  if (!m.has(k)) m.set(k, ls.map((rl, i) => (at.includes(i) ? { ...rl, layer: { ...rl.layer }, layerMatrix: Float32Array.from([1, 0, 0, 0, 1, 0, rl.layerMatrix[6] + dx, 0, 1]) } : rl)));
  return m.get(k)!;
};

describe('which layers move', () => {
  const ls = card(6);
  it('one run with something above', () => expect(movingRun(ls, moved(ls, [2, 3], 5))).toEqual({ lo: 2, hi: 3 }));
  it('nothing moved since', () => expect(movingRun(ls, ls)).toBe('still'));
  it('the top one: nothing above', () => expect(movingRun(ls, moved(ls, [5], 5))).toBe('nothing above'));
  it('a group with something between its layers', () => expect(movingRun(ls, moved(ls, [1, 3], 5))).toBe('moved apart'));
  it('layers came or went', () => expect(movingRun(ls, ls.slice(1))).toBe('layers came or went'));
  it('a layer above that changed only in what draws nothing (what tape holds, a name, the lock) has not moved', () => {
    const now = moved(ls, [2], 5), as = (j: number, more: object) => now.map((rl, i) => (i === j ? { ...rl, layer: { ...rl.layer, ...more } } : rl));
    expect(movingRun(ls, as(4, { holds: { ids: ['l2'] }, name: 'n', locked: true }))).toEqual({ lo: 2, hi: 2 });
    expect(movingRun(ls, as(4, { opacity: 0.5 }))).toBe('moved apart');
  });
});

/** A kit that makes targets and has its program at once. */
function kit() {
  const made: { width: number; height: number; gone: boolean }[] = [];
  const k = {
    gl: { RGBA16F: 4, RGBA: 5, HALF_FLOAT: 6 },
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
  /** One picture of the drag: `n`, the piece (layer 2) moved n times (from `at`). */
  const picture = (h: HeldAbove, n: number, draft = true, see = no, at = 0) => {
    h.begin(frame, base, moved(ls, [2], at + n - 1), moved(ls, [2], at + n), draft, see);
    if (h.use) return 'laid';
    const box = h.nextStrip(100, 300);
    if (box) h.made(box);
    return box ? 'strip' : 'exact';
  };
  /** At rest with layer 2 (moved to `at`) picked: strips made until there are none to make. */
  const ahead = async (h: HeldAbove, at = 0, ids = ['l2']) => {
    let n = 0;
    for (let turn = 0; turn < 50 && h.ahead(frame, base, moved(ls, [2], at), ids, no); turn++) {
      const box = h.nextStrip(100, 300);
      if (box) h.made(box), n++;
      await tick();
    }
    return n;
  };

  it('picked: made at rest in strips, laid over from the first picture of the drag, kept while it lies there, dropped when nothing is picked', async () => {
    const { kit: k, made } = kit(), h = new HeldAbove(k, () => true);
    h.begin(frame, base, ls, ls, false, no);
    await tick();
    expect(await ahead(h)).toBe(16);
    expect(made.map((t) => [t.width, t.height])).toEqual([[100, 300], [100, 300]]);
    expect(h.bytes()).toBe(100 * 300 * 16);
    // (a picked piece that is not dragged: the pictures stay)
    h.begin(frame, base, ls, ls, false, no);
    expect(made.some((t) => t.gone)).toBe(false);
    expect([1, 2, 3].map((n) => picture(h, n))).toEqual(['laid', 'laid', 'laid']);
    // (let go elsewhere: what lies above has its bumps from the old place)
    h.begin(frame, base, moved(ls, [2], 3), moved(ls, [2], 3), false, no);
    expect([made.every((t) => t.gone), h.bytes()]).toEqual([true, 0]);
    await ahead(h, 3);
    h.ahead(frame, base, ls, [], no);
    expect([made.every((t) => t.gone), h.bytes(), h.why]).toEqual([true, 0, 'not picked']);
  });

  it('not made ahead: made beside the first pictures of the drag, then laid over', async () => {
    const { kit: k } = kit(), h = new HeldAbove(k, () => true);
    h.begin(frame, base, ls, ls, false, no);
    await tick();
    const seen = Array.from({ length: 24 }, (_, i) => picture(h, i + 1));
    // (the first strip comes with the first picture, the targets are made then too)
    expect(seen.slice(0, 2)).toEqual(['strip', 'strip']);
    expect(seen.filter((x) => x === 'strip').length).toBe(16);
    expect(seen.slice(seen.indexOf('laid')).every((x) => x === 'laid')).toBe(true);
  });

  it('after a drag the piece lies elsewhere: what lies above has its bumps from the old place, so the pictures are made anew', async () => {
    const { kit: k, made } = kit(), h = new HeldAbove(k, () => true);
    h.begin(frame, base, ls, ls, false, no);
    await tick();
    await ahead(h);
    for (let n = 1; n < 5; n++) picture(h, n);
    picture(h, 5, false);
    expect(await ahead(h, 4)).toBe(16);
    expect(made.slice(0, 2).every((t) => t.gone)).toBe(true);
    expect(picture(h, 1, true, no, 4)).toBe('laid');
  });

  it('what lies above changes: made again; a sheet above that lets light through: the exact way', async () => {
    const { kit: k, made } = kit(), h = new HeldAbove(k, () => true);
    h.begin(frame, base, ls, ls, false, no);
    await tick();
    await ahead(h);
    expect(picture(h, 1)).toBe('laid');
    const other = moved(ls, [6], 1);
    h.begin(frame, base, moved(other, [2], 1), moved(other, [2], 2), true, no);
    expect([h.use, made[0].gone]).toEqual([null, true]);
    h.begin(frame, base, moved(ls, [2], 2), moved(ls, [2], 3), true, (rl) => rl.layer.id === 'l5');
    expect([h.use, h.why, h.stopAt]).toEqual([null, 'see-through sheet above', 5]);
  });

  it('off: nothing at all', async () => {
    const { kit: k, made } = kit(), h = new HeldAbove(k, () => false);
    expect(await ahead(h)).toBe(0);
    for (let n = 1; n < 10; n++) expect(picture(h, n)).toBe('exact');
    expect([made.length, h.why]).toEqual([0, 'off']);
  });
});

describe('a drag put together from pictures alone', () => {
  /** A kit that counts what a picture asks of the chip; its programs are there at once. */
  function counting() {
    const calls = { gl: 0, draws: 0 };
    const gl = new Proxy({ RGBA16F: 4, RGBA: 5, HALF_FLOAT: 6, BLEND: 1, SCISSOR_TEST: 2, ONE: 1, ONE_MINUS_SRC_ALPHA: 3 } as Record<string, unknown>, {
      get: (o, k) => (typeof k === 'string' && k in o ? o[k] : () => void calls.gl++),
    });
    const program = { use: () => program, tex: () => program, f: () => program, loc: () => ({}) };
    const k = {
      gl,
      programAsync: async () => program,
      target: (width: number, height: number) => ({ width, height, textures: [{}], fbo: {}, dispose: () => {}, bindDrawBuffers: () => void calls.gl++ }),
      drawQuad: () => void (calls.draws++, calls.gl++),
    };
    return { kit: k as unknown as GLKit, calls };
  }
  const at = (id: string, x: number): RenderLayer => ({ layer: { id, kind: 'shape', transform: { x, y: 0, rotation: 0, scale: 1, flipX: false } }, built: null, layerMatrix: Float32Array.from([1, 0, 0, 0, 1, 0, x, 0, 1]) }) as unknown as RenderLayer;
  const deck = (n: number) => Array.from({ length: n }, (_, i) => at(`l${i}`, 0));
  /** The card with layer `i` moved to `x`. */
  const to = (ls: RenderLayer[], i: number, x: number) => ls.map((rl, j) => (j === i ? at(rl.layer.id, x) : rl));
  /** Pictures made at rest for layer 2 of `ls`, the piece in [10, 10, 40, 40]. */
  async function made(ls: RenderLayer[], around: object) {
    const { kit: k, calls } = counting(), h = new HeldAbove(k, () => true), frame = {};
    h.begin(frame, ['b'], ls, ls, false, () => false, { project: around });
    await tick();
    for (let turn = 0; turn < 50 && h.ahead(frame, ['b'], ls, ['l2'], () => false, { project: around }); turn++) {
      const box = h.nextStrip(100, 300, () => [10, 10, 40, 40]);
      if (box) h.made(box);
      await tick();
    }
    return { h, calls, acc: k.target(100, 300, []) };
  }
  /** Reads of a list's places. */
  const watched = (ls: RenderLayer[]) => {
    const seen = { n: 0 };
    return { seen, ls: new Proxy(ls, { get: (o, k) => (typeof k === 'string' && /^\d+$/.test(k) && seen.n++, Reflect.get(o, k)) }) };
  };

  it('the same work on a card of 7 layers as on one of 149: the moving one looked at, a draw or two', async () => {
    const out = [];
    for (const n of [7, 149]) {
      const ls = deck(n), project = { id: 'c', canvas: {} }, { h, calls, acc } = await made(ls, project);
      expect(h.ready()).toBe(true);
      const now = watched(to(ls, 2, 5));
      // (from inputFor(), which saw that no other layer changed)
      const shift = h.shift(now.ls, { project }, 2, 2, undefined, undefined, true);
      calls.gl = calls.draws = 0;
      const boxes = h.move(acc, shift!, 100, 300);
      out.push({ shift, boxes, reads: now.seen.n, gl: calls.gl, draws: calls.draws, laid: h.laid });
    }
    expect(out[0]).toEqual({ shift: [10, 0], boxes: [[10, 10, 50, 40]], reads: 1, gl: out[0].gl, draws: 1, laid: 1 });
    expect(out[1]).toEqual(out[0]);
  });

  it('not this way when the piece turned, another layer is another, or the card changed; its time and peels do not count', async () => {
    const ls = deck(8), project = { id: 'c', canvas: {}, updatedAt: 1 }, { h } = await made(ls, project);
    const turned = ls.map((rl, j) => (j === 2 ? { ...rl, layerMatrix: Float32Array.from([0, 1, 0, -1, 0, 0, 5, 0, 1]) } : rl));
    expect(h.shift(turned, { project }, 1, 1)).toBeNull();
    expect(h.shift(to(ls, 2, 5).map((rl, j) => (j === 2 ? { ...rl, layer: { ...rl.layer, id: 'other' } } : rl)), { project }, 1, 1)).toBeNull();
    expect(h.shift(to(ls, 2, 5), { project: { ...project, canvas: {} } }, 1, 1)).toBeNull();
    expect(h.shift(to(ls, 2, 5), { project: { ...project, updatedAt: 2, peels: [1] } }, 1, 1)).toEqual([5, 0]);
    expect(h.shift(to(ls, 2, 5), { project, style: {} }, 1, 1)).toBeNull();
    // (over the edge of the part of the frame that is drawn: another way)
    expect(h.shift(to(ls, 2, 5), { project }, 1, 1, (dx) => dx < 5)).toBeNull();
    expect(h.shift(to(ls, 2, 4), { project }, 1, 1, (dx) => dx < 5)).toEqual([4, 0]);
  });

  it('another piece than the held one moved or changed: not this way, the picture would stand still; built anew, or only what draws nothing: this way', async () => {
    const ls = deck(8), project = { id: 'c' }, { h } = await made(ls, project), as = (more: (rl: RenderLayer) => object) => to(ls, 2, 5).map((rl, j) => (j === 5 ? { ...rl, ...more(rl) } : rl)) as RenderLayer[];
    for (const i of [0, 5]) {
      expect(h.shift(to(ls, i, 9), { project }, 1, 1)).toBeNull();
      expect(h.shiftNot).toBe(`another layer ${i}`);
      const raw = { layers: ls.map((rl) => rl.layer), id: 'c' }, other = to(ls, i, 9);
      expect(h.inputFor({ ...raw, layers: raw.layers.map((l, j) => (j === i ? other[j].layer : l)) }, raw, { layers: ls })).toBeNull();
    }
    expect(h.shift(as((rl) => ({ layer: { ...rl.layer, opacity: 0.5 } })), { project }, 1, 1)).toBeNull();
    expect(h.shift(as((rl) => ({ layer: { ...rl.layer, holds: { ids: ['l2'] } } })), { project }, 1, 1)).toEqual([5, 0]);
    // (hot glue worked out again while the hand moves: it waits)
    expect(h.shift(as(() => ({ built: {} })), { project }, 1, 1)).toEqual([5, 0]);
  });

  it('a piece that goes over the edge of what is drawn, all of the frame or a part of it: the frame may have to grow', () => {
    const card = [0, 0, 100, 60];
    expect(noFurther([10, 10, 30, 30], card, 70, 30)).toBe(true);
    for (const [dx, dy] of [[71, 0], [-11, 0], [0, 31], [0, -11]]) expect(noFurther([10, 10, 30, 30], card, dx, dy)).toBe(false);
    // (one that reached over it where it was picked has its room there)
    expect(noFurther([-5, 10, 110, 30], card, 0, 20)).toBe(true);
    expect(noFurther([-5, 10, 110, 30], card, 1, 0)).toBe(false);
  });

  it('a field of the card that draws nothing (the mode of moving, a name) keeps the pictures; one that draws does not', async () => {
    const ls = deck(8), project = { id: 'c', canvas: {} }, { h } = await made(ls, project);
    const drawn = (b: unknown[]) => () => b;
    expect(h.shift(to(ls, 2, 5), { project: { ...project, editMode: 'dry-fit', name: 'x' } }, 1, 1, undefined, drawn(['b']))).toEqual([5, 0]);
    expect(h.shift(to(ls, 2, 5), { project: { ...project, canvas: {} } }, 1, 1, undefined, drawn(['other']))).toBeNull();
    expect(h.shiftNot).toBe('card');
  });

  it('the render input of the next picture: the last one with the moving layer where the card has it now, else nothing', async () => {
    const ls = deck(8), project = { id: 'c' }, { h } = await made(ls, project);
    const raw = { layers: ls.map((rl) => rl.layer), id: 'c' }, moved1 = { ...raw, layers: raw.layers.map((l, j) => (j === 2 ? { ...l, transform: { ...l.transform, x: 7 } } : l)) };
    const next = h.inputFor(moved1, raw, { layers: ls })!;
    expect(next.map((rl) => rl.layer.id)).toEqual(ls.map((rl) => rl.layer.id));
    expect([next[2].layer, next[2].layerMatrix[6], next.filter((rl, j) => rl !== ls[j]).length]).toEqual([moved1.layers[2], 7, 1]);
    // (something else changed too: the whole way)
    expect(h.inputFor({ ...moved1, layers: moved1.layers.map((l, j) => (j === 5 ? { ...l } : l)) }, raw, { layers: ls })).toBeNull();
    expect(h.inputFor({ ...moved1, background: {} } as typeof moved1, raw, { layers: ls })).toBeNull();
    expect(h.inputFor(moved1, raw, { layers: ls }, (dx) => dx < 7)).toBeNull();
    // (turned, resized, stretched or flipped: the whole way)
    for (const t of [{ rotation: 1 }, { scale: 2 }, { aspect: 2 }, { flipX: true }]) expect(h.inputFor({ ...raw, layers: raw.layers.map((l, j) => (j === 2 ? { ...l, transform: { ...l.transform, x: 7, ...t } } : l)) }, raw, { layers: ls })).toBeNull();
  });
});
