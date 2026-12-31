/**
 * Piece jobs: wire protocol helpers, worker path == main-thread path (bit-identical), cancellation
 * and fallback. Workers are simulated in-process (fakeWorker.ts) running the real handler.
 */
import { describe, expect, it, vi } from 'vitest';
import { cutPiece } from '../../cut';
import { drawFillBase, rasterizeFields, rasterizeFinish, rasterizePiece } from '../rasterize';
import { BuildCancelledError, buildPieces, buildPiecesOnMain, mainGroupRings, type BuildPiecesStats } from '../pieceJobs';
import { PieceWorkerPool } from '../worker/pool';
import { groupRingsFor, packRings, pieceToWire, pieceTransfer, translateRings, unpackRings, wireToPiece, type FromWorker, type ToWorker, type WireSource } from '../worker/protocol';
import type { BuiltPiece, PieceSource, Ring } from '../types';
import { circleRing, lookFor, maskFromRings, MM, source, starRing, treeRing } from '../../cut/__tests__/fixtures';
import { InProcessWorker, ScriptedWorker, settle } from './fakeWorker';
import { createPieceHandler } from '../worker/handler';
import { getPaperType } from '../../model/papers';
import { maxLift } from '../lift';

function sources(glue: 'pva' | 'tape-corners'): PieceSource[] {
  const look = lookFor('scissors', 0.5);
  look.glue = { ...look.glue, type: glue };
  const S = 160;
  return [
    source(maskFromRings([treeRing(S, 20, 20)], S + 40, S + 40), look, { key: 'a', originX: -100, originY: -90 }),
    source(maskFromRings([circleRing(70, 70, 55)], 140, 140), lookFor('torn', 0.3), { key: 'b', originX: 30, originY: -10, fill: { kind: 'color', color: '#c1121f' } }),
    // nothing to cut: dropped by both paths
    source({ width: 40, height: 40, data: new Uint8Array(1600) }, look, { key: 'empty', originX: 0, originY: 0 }),
    source(maskFromRings([starRing(60, 60, 55, 24)], 120, 120), { ...look, glue: { ...look.glue } }, { key: 'c', originX: -20, originY: 40, seed: 99 }),
  ];
}

/** Exact byte content (fields as raw float bits). */
const bytes = (a: ArrayBufferView | null) => (a ? Array.from(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)).join(',') : null);

function sig(p: BuiltPiece) {
  return {
    key: p.key,
    rect: [p.x, p.y, p.width, p.height, p.pad],
    version: p.version,
    albedo: bytes(p.albedo.data),
    fields: bytes(p.fields),
    glue: bytes(p.glue),
    rings: p.rings,
    elevationMm: p.elevationMm,
    seed: p.seed,
  };
}

const pxPerMm = MM / 2.5; // small pieces: fast tests

describe('wire protocol', () => {
  it('packs rings losslessly', () => {
    const rings: Ring[] = [
      [[0.1, 0.2], [1e-9, -3.75], [123456.789, 0.3333333333333333]],
      [],
      [[5, 6]],
    ];
    const p = packRings(rings);
    expect(Array.from(p.counts)).toEqual([3, 0, 1]);
    expect(unpackRings(p)).toEqual(rings);
    expect(unpackRings(packRings([]))).toEqual([]);
  });

  it('translates ring sets into copies', () => {
    const rings: Ring[] = [[[1, 2], [3, 4]]];
    const same = translateRings(rings, 0, 0);
    expect(same).toEqual(rings);
    expect(same[0]).not.toBe(rings[0]);
    expect(translateRings(rings, 10, -1)).toEqual([[[11, 1], [13, 3]]]);
  });

  it('gives every piece the rings of all non-empty pieces in its own frame', () => {
    const a: Ring[] = [[[0, 0], [10, 0], [10, 10]]];
    const c: Ring[] = [[[1, 1], [2, 2], [1, 2]]];
    const origins: [number, number][] = [[0, 0], [5, 5], [-10, 20]];
    const g0 = groupRingsFor(0, [a, null, c], origins);
    expect(g0).toEqual([a, [[[-9, 21], [-8, 22], [-9, 22]]]]);
    const g2 = groupRingsFor(2, [a, [], c], origins);
    expect(g2).toEqual([[[[10, -20], [20, -20], [20, -10]]], c]);
  });

  it('round-trips a built piece and lists each buffer once', () => {
    const src = sources('pva')[0];
    const cut = cutPiece(src, pxPerMm);
    const piece = rasterizePiece(src, cut, pxPerMm);
    const w = pieceToWire(piece);
    const t = pieceTransfer(w);
    expect(new Set(t).size).toBe(t.length);
    const back = wireToPiece(structuredClone(w), src, piece.paper);
    expect(sig(back)).toEqual(sig(piece));
    expect(back.look).toBe(src.look);
  });
});

describe('the largest lift of a piece (build/lift.ts)', () => {
  it('comes with the piece from its worker, and is what looking for it finds; other fields are looked at anew', async () => {
    const { fill: _fill, ...rest } = sources('pva')[0], out: FromWorker[] = [];
    await new Promise<void>((done) => createPieceHandler((m) => (out.push(structuredClone(m)), done()))({ type: 'build', id: 1, pxPerMm, src: { ...rest, fill: { kind: 'color', color: '#c1121f' } } } as ToWorker));
    const m = out[0] as Extract<FromWorker, { type: 'piece' }>, w = m.piece!, look = (f: Float32Array) => f.reduce((v, x, i) => (i % 4 === 3 && x > v ? x : v), 0);
    expect(w.lift).toBe(look(w.fields));
    // (taken as it was told, not looked for)
    const told = wireToPiece({ ...w, lift: 0.123 }, sources('pva')[0], getPaperType('cardstock'));
    expect(maxLift(told.fields)).toBe(0.123);
    const other = new Float32Array(told.fields);
    other[7] = 0.9;
    expect(maxLift(other)).toBe(look(other));
  });
});

describe('split raster (fields first, picture drawn elsewhere, then finish)', () => {
  it('equals the one-shot rasterize byte for byte', () => {
    for (const glue of ['pva', 'tape-corners'] as const) {
      const src = sources(glue)[0];
      const cut = cutPiece(src, pxPerMm);
      const one = rasterizePiece(src, cut, pxPerMm);
      const st = rasterizeFields(src, cut, pxPerMm);
      const base = drawFillBase(src, st.paper, st.rect.w, st.rect.h, st.rect.ox, st.rect.oy);
      expect(sig(rasterizeFinish(st, base))).toEqual(sig(one));
      expect(sig(rasterizeFinish(rasterizeFields(src, cut, pxPerMm)))).toEqual(sig(one));
    }
  });
});

describe('the worker goes on from the cut to the fields by itself', () => {
  const { fill: _fill, ...rest } = sources('pva')[0], wire = { ...rest, fill: { kind: 'color', color: '#c1121f' } } as WireSource;
  /** What one worker answers to these messages. */
  async function answers(...ms: ToWorker[]): Promise<FromWorker[]> {
    const out: FromWorker[] = [], handle = createPieceHandler((m) => void out.push(structuredClone(m)));
    ms.forEach(handle);
    await settle();
    return out;
  }
  const pieceOf = (a: FromWorker[]) => { const m = a.at(-1)!; if (m.type !== 'piece') throw new Error(m.type); const { albedo, fields, glue, ...r } = m.piece!; return { ...r, albedo: bytes(albedo), fields: bytes(fields), glue: bytes(glue) }; };

  it('gives the same bytes as fields that are asked for, with and without that question', async () => {
    const pre = { type: 'pre', id: 2, cutId: 1 } as const, raster = { type: 'raster', id: 3, cutId: 1 } as const;
    const asked = await answers({ type: 'cut', id: 1, src: wire, pxPerMm }, pre, raster);
    const ahead = await answers({ type: 'cut', id: 1, src: wire, pxPerMm, goOn: true }, pre, raster);
    expect(ahead.map((m) => m.type)).toEqual(['cut', 'pre', 'piece']);
    expect(pieceOf(ahead)).toEqual(pieceOf(asked));
    expect(pieceOf(await answers({ type: 'cut', id: 1, src: wire, pxPerMm, goOn: true }, raster))).toEqual(pieceOf(asked));
  });

  it('a build given up meanwhile leaves nothing behind', async () => {
    const a = await answers({ type: 'cut', id: 1, src: wire, pxPerMm, goOn: true }, { type: 'drop', cutId: 1 }, { type: 'raster', id: 3, cutId: 1 });
    expect(a.map((m) => m.type)).toEqual(['cut', 'error']);
  });

  it('is asked of a large photo only', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ close() {} }));
    const made: ScriptedWorker[] = [], p = new PieceWorkerPool(2, () => { const w = new ScriptedWorker(); made.push(w); return w as unknown as Worker; });
    p.warm();
    made.forEach((w) => w.ready());
    const s = sources('pva')[0], mask = (n: number) => ({ width: n, height: n, data: new Uint8Array(n * n) });
    const ctl = new AbortController(), o = { pxPerMm, group: false, pool: p, signal: ctl.signal };
    const photo = { kind: 'image' as const, image: {} as ImageBitmap, sx: 0, sy: 0, sw: 9, sh: 9, dx: 0, dy: 0, dw: 9, dh: 9 };
    const runs = [buildPieces([{ ...s, mask: mask(1000), fill: photo }], o), buildPieces([{ ...s, fill: { kind: 'printed', paperColor: '#f0f0f0', draw: () => {} } }], o)];
    await settle();
    const cuts = made.flatMap((w) => w.received).filter((m) => m.type === 'cut');
    expect(cuts.map((m) => [m.src.mask.width, m.goOn]).sort()).toEqual([[1000, true], [s.mask.width, undefined]].sort());
    ctl.abort();
    p.dispose();
    await Promise.allSettled(runs);
    vi.unstubAllGlobals();
  });
});

describe('buildPieces', () => {
  const pool = () => new PieceWorkerPool(3, () => new InProcessWorker() as unknown as Worker);

  for (const glue of ['pva', 'tape-corners'] as const) {
    it(`worker path is bit-identical to the main thread (${glue})`, async () => {
      const group = glue === 'tape-corners';
      const main = await buildPiecesOnMain(sources(glue), { pxPerMm, group });
      const stats: BuildPiecesStats = { path: '', workerMs: 0 };
      const p = pool();
      const viaWorkers = await buildPieces(sources(glue), { pxPerMm, group, pool: p }, stats);
      expect(stats.path).toBe('worker');
      expect(main.map((x) => x.key)).toEqual(['a', 'b', 'c']);
      expect(viaWorkers.map(sig)).toEqual(main.map(sig));
      if (group) {
        // the glue map saw the whole group (tape corners respect the neighbours)
        const rings = mainGroupRings(sources(glue), sources(glue).map((s) => cutPiece(s, pxPerMm).rings));
        expect(rings[0].length).toBe(3);
      }
      expect(p.getStats().jobs).toBeGreaterThanOrEqual(group ? 7 : 4);
      p.dispose();
    });
  }

  it('builds printed fills through cut -> main-thread fill -> raster', async () => {
    const src = sources('pva').slice(0, 2).map((s, i) => ({
      ...s,
      fill: {
        kind: 'printed' as const,
        paperColor: '#f0f0f0',
        // headless: the rasterizer calls draw only with a canvas; without one it uses the paper colour
        draw: () => {},
      },
      key: `p${i}`,
    }));
    const main = await buildPiecesOnMain(src, { pxPerMm, group: false });
    const p = pool();
    const viaWorkers = await buildPieces(src, { pxPerMm, group: false, pool: p });
    expect(viaWorkers.map(sig)).toEqual(main.map(sig));
    p.dispose();
  });

  it('throws BuildCancelledError when aborted (both paths)', async () => {
    const ctl = new AbortController();
    ctl.abort();
    await expect(buildPiecesOnMain(sources('pva'), { pxPerMm, group: false, signal: ctl.signal })).rejects.toBeInstanceOf(BuildCancelledError);
    const p = pool();
    const ctl2 = new AbortController();
    const run = buildPieces(sources('tape-corners'), { pxPerMm, group: true, pool: p, signal: ctl2.signal });
    await settle(1);
    ctl2.abort();
    await expect(run).rejects.toBeInstanceOf(BuildCancelledError);
    // the pool is still usable afterwards
    const again = await buildPieces(sources('pva'), { pxPerMm, group: false, pool: p });
    expect(again.length).toBe(3);
    p.dispose();
  });

  it('retries a layer on the main thread when a worker job fails (e.g. code that needs the DOM)', async () => {
    // a worker whose jobs throw (like a cut tool touching `document`, which workers lack)
    class ThrowingWorker extends InProcessWorker {
      override postMessage(msg: unknown, transfer: Transferable[] = []): void {
        const m = msg as ToWorker;
        if (m.type === 'build' || m.type === 'cut') this.emit({ type: 'error', id: m.id, message: 'ReferenceError: document is not defined' });
        else super.postMessage(msg, transfer);
      }
    }
    const p = new PieceWorkerPool(2, () => new ThrowingWorker() as unknown as Worker);
    const stats: BuildPiecesStats = { path: '', workerMs: 0 };
    const warn = console.warn;
    console.warn = () => {};
    try {
      for (const glue of ['pva', 'tape-corners'] as const) {
        const group = glue === 'tape-corners';
        const r = await buildPieces(sources(glue), { pxPerMm, group, pool: p }, stats);
        expect(stats.path).toBe('main-fallback');
        const main = await buildPiecesOnMain(sources(glue), { pxPerMm, group });
        expect(r.map(sig)).toEqual(main.map(sig));
      }
      // job errors are not worker failures: the pool stays usable
      expect(p.usable).toBe(true);
    } finally {
      console.warn = warn;
      p.dispose();
    }
  });

  it('falls back to the main thread when workers cannot start', async () => {
    const broken = new PieceWorkerPool(2, () => {
      throw new Error('no workers here');
    });
    const stats: BuildPiecesStats = { path: '', workerMs: 0 };
    const warn = console.warn;
    console.warn = () => {};
    try {
      const r = await buildPieces(sources('pva'), { pxPerMm, group: false, pool: broken }, stats);
      expect(stats.path).toBe('main-fallback');
      const main = await buildPiecesOnMain(sources('pva'), { pxPerMm, group: false });
      expect(r.map(sig)).toEqual(main.map(sig));
      expect(broken.usable).toBe(false);
    } finally {
      console.warn = warn;
    }
  });
});
