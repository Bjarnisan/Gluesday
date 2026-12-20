/**
 * The simulation port (glitter/sim/port.ts): the bytes-in / bytes-out contract the glitter actions use through simPort.
 * Same names and shapes as the stub (sim/stub.ts); these tests hold the real simulation to it.
 */
import { describe, expect, it } from 'vitest';
import { decodeDeposit, depositCounts, emptyDeposit, encodeDeposit } from '../deposit/format';
import { depositIdOf, looseCountOf, runBlow, runPour, sceneToFieldSpec, depositForJob } from '../sim/port';
import type { BlowJob, PourJob, SimScene } from '../simPort';
import * as stub from '../sim/stub';
import { letteringStrokes, rect, sameBytes } from './simHelpers';

const scene = (extra: Partial<SimScene> = {}): SimScene => ({
  widthMm: 105,
  heightMm: 148,
  glue: [{ order: 0, grab: 0.95, strokes: letteringStrokes() }],
  pieces: [],
  ...extra,
});
const pourJob = (s: SimScene, deposit: Uint8Array | null = null, over: Partial<Omit<PourJob['action'], 'k'>> = {}): PourJob => ({
  scene: s,
  deposit,
  inks: [],
  action: { k: 'pour', seed: 7, ink: 'gold', size: 'fine', amount: 2, streamMm: 10, path: null, skill: 0.5, ...over },
});
const blowJob = (s: SimScene, deposit: Uint8Array | null, over: Partial<Omit<BlowJob['action'], 'k'>> = {}): BlowJob => ({
  scene: s,
  deposit,
  inks: [],
  action: { k: 'blow', seed: 9, strength: 'normal', dirDeg: 0, skill: 0.5, ...over },
});
const same = sameBytes;

describe('port: the same names and shapes as the stub', () => {
  it('exports what the stub exports', () => {
    for (const k of Object.keys(stub)) if (typeof (stub as Record<string, unknown>)[k] === 'function') expect(typeof (require_port() as Record<string, unknown>)[k], k).toBe('function');
  });
});
function require_port() {
  return { runPour, runBlow, depositIdOf, looseCountOf };
}

describe('port: runPour and runBlow', () => {
  it('a pour returns bytes that decode, the lattice keys, and the stats of the deposit', async () => {
    const out = await runPour(pourJob(scene()));
    const d = decodeDeposit(out.bytes);
    expect(out.inks).toEqual(['gold']);
    expect(out.stats.held).toBe(depositCounts(d).held);
    expect(out.stats.stray).toBe(depositCounts(d).loose);
    expect(out.stats.held).toBeGreaterThan(10000); // a patchy pour (19,100 here; 25,000 when it was even)
    expect(looseCountOf(out.bytes)).toBe(out.stats.stray);
    expect(depositIdOf(out.bytes)).toMatch(/^gd[0-9a-f]{16}$/);
  });

  it('is a pure function: same job, same bytes; another slice length, same bytes; another seed, other bytes', async () => {
    const a = await runPour(pourJob(scene()));
    const b = await runPour(pourJob(scene()), { sliceMs: 1 });
    const c = await runPour(pourJob(scene()), { sliceMs: 50 });
    expect(same(a.bytes, b.bytes)).toBe(true);
    expect(same(a.bytes, c.bytes)).toBe(true);
    const d = await runPour(pourJob(scene(), null, { seed: 8 }));
    expect(same(a.bytes, d.bytes)).toBe(false);
    const x = await runBlow(blowJob(scene(), a.bytes));
    const y = await runBlow(blowJob(scene(), a.bytes), { sliceMs: 2 });
    expect(same(x.bytes, y.bytes)).toBe(true);
  }, 60000);

  it('a blow takes loose flakes away and keeps the held ones; the off-card count only grows (it is cumulative)', async () => {
    const p = await runPour(pourJob(scene()));
    const b = await runBlow(blowJob(scene(), p.bytes));
    expect(b.stats.held).toBeGreaterThanOrEqual(p.stats.held);
    expect(b.stats.stray).toBeLessThan(p.stats.stray * 0.2);
    expect(b.stats.offCard).toBeGreaterThan(p.stats.offCard);
    const b2 = await runBlow(blowJob(scene(), b.bytes, { seed: 10 }));
    expect(b2.stats.offCard).toBeGreaterThanOrEqual(b.stats.offCard);
  }, 60000);

  it('undo and redo are exact: a deposit is just bytes, so replaying an action from the same bytes gives the same bytes', async () => {
    const s = scene();
    const p1 = await runPour(pourJob(s));
    const p2 = await runPour(pourJob(s, p1.bytes, { seed: 21, ink: 'red', size: 'medium' }));
    const b = await runBlow(blowJob(s, p2.bytes));
    // "undo" the blow: the layer points at p2's bytes again (unchanged, nothing was written into them)
    expect(depositIdOf(p2.bytes)).toBe(depositIdOf(encodeDeposit(decodeDeposit(p2.bytes))));
    // "redo" it: the same blow from the same bytes
    const again = await runBlow(blowJob(s, p2.bytes));
    expect(same(again.bytes, b.bytes)).toBe(true);
    expect(depositIdOf(again.bytes)).toBe(depositIdOf(b.bytes));
    expect(b.inks).toEqual(['gold', 'red:medium']);
  }, 90000);

  it('null, empty, damaged or other-card-size deposit bytes are treated as an empty (or clipped) deposit, never an error', async () => {
    const s = scene();
    const fresh = await runPour(pourJob(s, null));
    for (const bad of [new Uint8Array(0), new Uint8Array([1, 2, 3]), new Uint8Array(500).fill(7)]) {
      const o = await runPour(pourJob(s, bad));
      expect(same(o.bytes, fresh.bytes)).toBe(true);
    }
    // a deposit made on a bigger card: kept at the top-left and clipped
    const big = await runPour(pourJob(scene({ widthMm: 148, heightMm: 210 })));
    const clipped = depositForJob(big.bytes, s);
    expect(clipped.wMm).toBe(105);
    expect(clipped.lattices[0].w).toBe(525);
    const o = await runPour(pourJob(s, big.bytes, { seed: 3 }));
    expect(decodeDeposit(o.bytes).wMm).toBe(105);
    expect(looseCountOf(null)).toBe(0);
    expect(looseCountOf(new Uint8Array([9, 9]))).toBe(0);
  }, 60000);

  it('a pour with no glue and no path-able area leaves nothing held; the flakes lie loose', async () => {
    const o = await runPour(pourJob(scene({ glue: [] }), null, { path: [[20, 30], [60, 30]] }));
    expect(o.stats.held).toBe(0);
    expect(o.stats.stray).toBeGreaterThan(1000);
  });

  it('a piece above the glue covers it (nothing sticks); a piece below does not', async () => {
    const strokes = [{ points: [[10, 70], [95, 70]] as [number, number][], widthMm: 6 }];
    const glue = [{ order: 0, grab: 0.95, strokes }];
    const over = await runPour(pourJob(scene({ glue, pieces: [{ order: 1, rings: rect(0, 0, 105, 148), stepMm: 0.2, paperId: 'cardstock' }] })));
    const under = await runPour(pourJob(scene({ glue, pieces: [{ order: -1, rings: rect(0, 0, 105, 148), stepMm: 0.2, paperId: 'cardstock' }] })));
    expect(over.stats.held).toBe(0);
    expect(under.stats.held).toBeGreaterThan(2000);
  }, 60000);

  it('sceneToFieldSpec interleaves glue and pieces by order and carries the paper cling class', () => {
    const spec = sceneToFieldSpec(
      scene({
        glue: [{ order: 2, grab: 0.5, strokes: [{ points: [[1, 1], [5, 5]], widthMm: 2 }] }],
        pieces: [
          { order: 1, rings: rect(0, 0, 10, 10), stepMm: 0.1, paperId: 'tissue' },
          { order: 3, rings: rect(0, 0, 10, 10), stepMm: 0.1, paperId: 'foil' },
        ],
      }),
    );
    expect(spec.layers.map((l) => l.kind)).toEqual(['pieces', 'glue', 'pieces']);
    expect(emptyDeposit(1, 1).lattices).toEqual([]);
  });
});
