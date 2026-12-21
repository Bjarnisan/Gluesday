/**
 * Piece jobs: wire protocol helpers, worker path == main-thread path (bit-identical), cancellation
 * and fallback. Workers are simulated in-process (fakeWorker.ts) running the real handler.
 */
import { describe, expect, it } from 'vitest';
import { cutPiece } from '../../cut';
import { drawFillBase, rasterizeFields, rasterizeFinish, rasterizePiece } from '../rasterize';
import { BuildCancelledError, buildPieces, buildPiecesOnMain, mainGroupRings, type BuildPiecesStats } from '../pieceJobs';
import { PieceWorkerPool } from '../worker/pool';
import { groupRingsFor, packRings, pieceToWire, pieceTransfer, translateRings, unpackRings, wireToPiece, type ToWorker } from '../worker/protocol';
import type { BuiltPiece, PieceSource, Ring } from '../types';
import { circleRing, lookFor, maskFromRings, MM, source, starRing, treeRing } from '../../cut/__tests__/fixtures';
import { InProcessWorker, settle } from './fakeWorker';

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
