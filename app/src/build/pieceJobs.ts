/**
 * Cut + rasterize the pieces of one layer, in the piece workers when available, otherwise on the
 * main thread. Both paths run the same cutPiece / rasterizePiece code and produce bit-identical
 * pieces (same albedo, fields, glue map and version hash).
 *
 * Worker path per piece (see worker/protocol.ts):
 *  - colour / picture fills: one 'build' job.
 *  - 'printed' fills (closures that draw with Canvas2D): 'cut' in a worker -> the main thread draws
 *    the fill over the exact texture rect (drawFillBase) -> 'raster' in the same worker.
 *  - tape-corners layers: every piece is cut first, then rasterized with the cut rings of all pieces
 *    of the layer (GlueMapArgs.groupRings).
 * Cancellation (AbortSignal): queued jobs are removed, running ones finish and are discarded.
 */
import { readyToPrint } from './readyToPrint';
import type { BuiltPiece, CutResult, PieceSource, Ring } from './types';
import { cutPiece } from '../cut';
import { drawFillBase, rasterizePiece, type PieceRect } from './rasterize';
import { getPaperType } from '../model/papers';
import { JobCancelledError, WorkerUnavailableError, imageBlobOf, type JobReply, type JobTicket, type PieceWorkerPool, type PoolResource, type WorkerSlot } from './worker/pool';
import { groupRingsFor, takeLast, wireToPiece, type LastAsk, type PackedRings, type ToWorker, type WireFill, type WireSource } from './worker/protocol';
import { DeferredMask, type MaskBytes } from './maskResample';
import type { WornParts } from './cornerPiece';
import { IDLE, runInSteps, yieldToMain } from '../util/stepRunner';

export class BuildCancelledError extends Error {
  constructor() {
    super('build cancelled');
    this.name = 'BuildCancelledError';
  }
}

export interface BuildPiecesOptions {
  /** px per mm used for physical sizes (margins, pads, glue) in build px. */
  pxPerMm: number;
  /** Pass the cut rings of all pieces of the layer to every glue map (tape-corners). */
  group: boolean;
  signal?: AbortSignal;
  /** null / undefined = main thread. */
  pool?: PieceWorkerPool | null;
  /** Pool priority (previews run first). */
  priority?: number;
  /** The last steps, which the workers can do with the piece; `corners` gets what they made for each (nothing on the main thread). */
  last?: LastAsk & { corners: Map<BuiltPiece, WornParts | null> };
}

export interface BuildPiecesStats {
  /** 'worker' | 'main' | 'main-fallback' */
  path: string;
  /** Sum of worker job times (ms). */
  workerMs: number;
}

export { yieldToMain };

/** `steps` with pauses for the page; given up when the build is. */
export async function sliced<T>(steps: Generator<void, T>, signal: AbortSignal, urgency = IDLE): Promise<T> {
  if (signal.aborted) throw new BuildCancelledError();
  const job = runInSteps(steps, { urgency });
  signal.addEventListener('abort', job.cancel, { once: true });
  const made = await job.done;
  signal.removeEventListener('abort', job.cancel);
  if (made === undefined) throw new BuildCancelledError();
  return made;
}

function checkAbort(signal?: AbortSignal): void {
  if (signal?.aborted) throw new BuildCancelledError();
}

/**
 * Builds the pieces of `sources` (stacking order kept, empty cuts dropped). Throws BuildCancelledError when aborted.
 * Any worker-side failure (no workers, a crash, or a job error such as code that needs the DOM, which
 * workers lack) is retried on the main thread, so a layer never fails only because it ran in a worker.
 */
export async function buildPieces(sources: PieceSource[], o: BuildPiecesOptions, stats?: BuildPiecesStats): Promise<BuiltPiece[]> {
  if (o.pool && sources.length) {
    try {
      const r = await buildPiecesInWorkers(o.pool, sources, o, stats);
      if (stats) stats.path = 'worker';
      return r;
    } catch (e) {
      if (e instanceof BuildCancelledError) throw e;
      checkAbort(o.signal);
      if (e instanceof WorkerUnavailableError) console.warn('piece workers unavailable, building on the main thread:', e.message);
      else console.warn('piece worker job failed, building this layer on the main thread instead:', e);
      if (stats) stats.path = 'main-fallback';
      return buildPiecesOnMain(sources, o);
    }
  }
  if (stats) stats.path = 'main';
  return buildPiecesOnMain(sources, o);
}

// ---------------------------------------------------------------------------------------------
// Main thread
// ---------------------------------------------------------------------------------------------

export async function buildPiecesOnMain(sources: PieceSource[], o: BuildPiecesOptions): Promise<BuiltPiece[]> {
  for (const src of sources) await readyToPrint(src.look);
  const out: BuiltPiece[] = [];
  if (!o.group) {
    for (const src of sources) {
      checkAbort(o.signal);
      const cut = cutPiece(src, o.pxPerMm);
      if (cut.rings.length) out.push(rasterizePiece(src, cut, o.pxPerMm));
      // keep the UI responsive between pieces
      await yieldToMain();
    }
    checkAbort(o.signal);
    return out;
  }
  const cuts: CutResult[] = [];
  for (const src of sources) {
    checkAbort(o.signal);
    cuts.push(cutPiece(src, o.pxPerMm));
    await yieldToMain();
  }
  const rings = cuts.map((c) => (c.rings.length ? c.rings : null));
  const origins = sources.map((s) => [s.originX, s.originY] as [number, number]);
  for (let i = 0; i < sources.length; i++) {
    checkAbort(o.signal);
    if (!rings[i]) continue;
    out.push(rasterizePiece(sources[i], cuts[i], o.pxPerMm, { groupRings: groupRingsFor(i, rings, origins) }));
    await yieldToMain();
  }
  checkAbort(o.signal);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Workers
// ---------------------------------------------------------------------------------------------

/** Worker resource for a picture: its encoded file if known (bit-identical decode), else a bitmap copy. */
function imageResource(pool: PieceWorkerPool, image: CanvasImageSource): PoolResource {
  const id = pool.resourceId(image as object);
  const blob = imageBlobOf(image as object);
  return {
    id,
    install: () =>
      blob
        ? { msg: { type: 'image', imageId: id, blob } }
        : createImageBitmap(image as ImageBitmapSource).then((bitmap) => ({ msg: { type: 'image', imageId: id, bitmap } as ToWorker, transfer: [bitmap] })),
  };
}

function maskResource(pool: PieceWorkerPool, m: MaskBytes): PoolResource {
  const id = pool.resourceId(m);
  // structured clone copies the bytes once per worker (the asset store keeps its own)
  return { id, install: () => ({ msg: { type: 'mask', maskId: id, width: m.width, height: m.height, data: m.data } }) };
}

/** Picture pieces whose mask has at least this many px draw their picture in a second worker while the first computes the fields. */
const SPLIT_MIN_PX = 1_000_000;

function toWire(src: PieceSource, pool: PieceWorkerPool): { wire: WireSource; needs: PoolResource[] } {
  const f = src.fill;
  let fill: WireFill;
  const needs: PoolResource[] = [];
  if (f.kind === 'image') {
    const r = imageResource(pool, f.image);
    needs.push(r);
    fill = { kind: 'image', imageId: r.id, sx: f.sx, sy: f.sy, sw: f.sw, sh: f.sh, dx: f.dx, dy: f.dy, dw: f.dw, dh: f.dh, ...(f.frame ? { frame: f.frame } : {}) };
  } else if (f.kind === 'printed') fill = { kind: 'base', paperColor: f.paperColor };
  else fill = { kind: 'color', color: f.color };
  // image-layer masks are resampled in the worker unless the main thread already has the pixels
  let mask = src.mask;
  let maskSpec: WireSource['maskSpec'];
  if (src.mask instanceof DeferredMask && !src.mask.ready) {
    const r = maskResource(pool, src.mask.spec.mask);
    needs.push(r);
    maskSpec = { maskId: r.id, crop: src.mask.spec.crop };
    mask = { width: src.mask.width, height: src.mask.height, data: new Uint8Array(0) };
  } else if (src.mask instanceof DeferredMask) mask = { width: src.mask.width, height: src.mask.height, data: src.mask.data };
  let subject: WireSource['subject'];
  if (src.subject instanceof DeferredMask) {
    const r = maskResource(pool, src.subject.spec.mask);
    needs.push(r);
    subject = { maskId: r.id, crop: src.subject.spec.crop };
  }
  return {
    needs,
    wire: {
      key: src.key,
      mask,
      maskSpec,
      subject,
      outline: src.outline,
      originX: src.originX,
      originY: src.originY,
      fill,
      look: src.look,
      elevationMm: src.elevationMm,
      lettering: src.lettering,
      marginMm: src.marginMm,
      cutOut: src.cutOut,
      seed: src.seed,
      paperSeed: src.paperSeed,
      layerId: src.layerId,
      grainAngle: src.grainAngle,
      handSkill: src.handSkill,
      folds: src.folds,
    },
  };
}

interface KeptCut {
  slot: WorkerSlot;
  cutId: number;
  rings: PackedRings;
  rect: PieceRect;
}

async function buildPiecesInWorkers(pool: PieceWorkerPool, sources: PieceSource[], o: BuildPiecesOptions, stats?: BuildPiecesStats): Promise<BuiltPiece[]> {
  const tickets = new Set<JobTicket>();
  const kept = new Set<KeptCut>();
  const prio = o.priority ?? 0;
  let aborted = false;
  const cancelAll = () => {
    aborted = true;
    for (const t of tickets) t.cancel();
    for (const k of kept) pool.post(k.slot, { type: 'drop', cutId: k.cutId });
    kept.clear();
  };
  const onAbort = () => cancelAll();
  o.signal?.addEventListener('abort', onAbort);
  const run = async (t: JobTicket): Promise<JobReply> => {
    tickets.add(t);
    try {
      const r = await t.promise;
      if (stats) stats.workerMs += r.ms;
      return r;
    } finally {
      tickets.delete(t);
    }
  };
  const wires = sources.map((s) => toWire(s, pool));
  const paperOf = (s: PieceSource) => getPaperType(s.look.paper.type);

  const last: LastAsk | undefined = o.last && { worn: o.last.worn, ...(o.last.pressed ? { pressed: true } : {}), pxPerMm: o.last.pxPerMm, shade: o.last.shade };
  const made = (reply: JobReply['reply'], src: PieceSource): BuiltPiece | null => {
    if (reply.type !== 'piece') throw new Error('piece worker: unexpected reply');
    if (!reply.piece) return null;
    const p = wireToPiece(reply.piece, src, paperOf(src));
    if (reply.last) o.last?.corners.set(p, takeLast(p, reply.last));
    return p;
  };

  /** Phase 1 of a two-phase piece; null when nothing is left after the cut. goOn: 'pre' will follow. */
  const cutJob = async (i: number, goOn = false): Promise<KeptCut | null> => {
    const { wire, needs } = wires[i];
    const t = pool.submit((id) => ({ type: 'cut', id, src: wire, pxPerMm: o.pxPerMm, ...(goOn ? { goOn } : {}) }), { needs, priority: prio });
    const r = await run(t);
    if (r.reply.type !== 'cut') throw new Error('piece worker: unexpected reply');
    if (!r.reply.rings || !r.reply.rect) return null;
    const k: KeptCut = { slot: r.slot, cutId: t.id, rings: r.reply.rings, rect: r.reply.rect };
    if (aborted || o.signal?.aborted) {
      pool.post(k.slot, { type: 'drop', cutId: k.cutId });
      throw new BuildCancelledError();
    }
    kept.add(k);
    return k;
  };

  /** Phase 2 (same worker). */
  const rasterJob = async (i: number, k: KeptCut, group?: { rings: PackedRings; dx: number; dy: number }[], base?: Uint8ClampedArray): Promise<BuiltPiece> => {
    // (a sibling job may have failed meanwhile: cancelAll already dropped the kept cut)
    if (aborted) throw new BuildCancelledError();
    const src = sources[i];
    let albedoBase: Uint8ClampedArray | undefined = base;
    if (src.fill.kind === 'printed') albedoBase = drawFillBase(src, paperOf(src), k.rect.w, k.rect.h, k.rect.ox, k.rect.oy);
    checkAbort(o.signal);
    if (aborted) throw new BuildCancelledError();
    const t = pool.submit((id) => ({ type: 'raster', id, cutId: k.cutId, albedoBase, group, last }), {
      pin: k.slot,
      transfer: albedoBase ? [albedoBase.buffer as ArrayBuffer] : [],
      priority: prio + 1,
    });
    kept.delete(k);
    const r = await run(t);
    const p = made(r.reply, src);
    if (!p) throw new Error('piece worker: unexpected reply');
    return p;
  };

  /**
   * Big picture piece on a pool of two or more: cut, then the fields in the cutting worker ('pre') while another worker draws the
   * picture over the rect ('fill'), then the albedo + version ('raster'). Same code, same bytes as the one-shot build.
   */
  const splitJob = async (i: number): Promise<BuiltPiece | null> => {
    const k = await cutJob(i, true);
    if (!k) return null;
    const { wire, needs } = wires[i];
    const imageId = wire.fill.kind === 'image' ? wire.fill.imageId : -1;
    const fillWire: WireSource = { ...wire, mask: { width: wire.mask.width, height: wire.mask.height, data: new Uint8Array(0) }, maskSpec: undefined, subject: undefined };
    const pre = pool.submit((id) => ({ type: 'pre', id, cutId: k.cutId }), { pin: k.slot, priority: prio + 1 });
    const fill = pool.submit((id) => ({ type: 'fill', id, src: fillWire, rect: k.rect, pxPerMm: o.pxPerMm }), { needs: needs.filter((r) => r.id === imageId), priority: prio + 1 });
    const [, fr] = await Promise.all([run(pre), run(fill)]);
    if (fr.reply.type !== 'fill') throw new Error('piece worker: unexpected reply');
    return rasterJob(i, k, undefined, fr.reply.albedo);
  };

  /** One-shot cut + rasterize. */
  const buildJob = async (i: number): Promise<BuiltPiece | null> => {
    const { wire, needs } = wires[i];
    const t = pool.submit((id) => ({ type: 'build', id, src: wire, pxPerMm: o.pxPerMm, selfGroup: false, last }), { needs, priority: prio });
    return made((await run(t)).reply, sources[i]);
  };

  try {
    let results: (BuiltPiece | null)[];
    if (!o.group) {
      results = await Promise.all(
        sources.map(async (src, i) => {
          if (src.fill.kind === 'image' && pool.size > 1 && src.mask.width * src.mask.height >= SPLIT_MIN_PX) return splitJob(i);
          if (src.fill.kind !== 'printed') return buildJob(i);
          const k = await cutJob(i);
          return k ? rasterJob(i, k) : null;
        }),
      );
    } else {
      const cuts = await Promise.all(sources.map((_, i) => cutJob(i)));
      checkAbort(o.signal);
      const origins = sources.map((s) => [s.originX, s.originY] as [number, number]);
      results = await Promise.all(
        cuts.map((k, i) => {
          if (!k) return null;
          const group: { rings: PackedRings; dx: number; dy: number }[] = [];
          cuts.forEach((kj, j) => {
            if (kj) group.push({ rings: kj.rings, dx: origins[j][0] - origins[i][0], dy: origins[j][1] - origins[i][1] });
          });
          return rasterJob(i, k, group);
        }),
      );
    }
    checkAbort(o.signal);
    return results.filter((p): p is BuiltPiece => !!p);
  } catch (e) {
    cancelAll();
    if (o.signal?.aborted || e instanceof JobCancelledError) throw new BuildCancelledError();
    throw e;
  } finally {
    o.signal?.removeEventListener('abort', onAbort);
  }
}

/** Has one worker cut these, behind everything that is really wanted, and keeps nothing of it (worker/practice.ts). */
export async function practiseOn(slot: WorkerSlot, pool: PieceWorkerPool, sources: PieceSource[], pxPerMm: number, last: LastAsk): Promise<void> {
  for (const s of sources) await pool.submit((id) => ({ type: 'build', id, src: toWire(s, pool).wire, pxPerMm, selfGroup: false, last }), { pin: slot, priority: -1 }).promise;
}

/** For tests: the ring sets used as groupRings on the main thread (exported for parity checks). */
export function mainGroupRings(sources: PieceSource[], cuts: Ring[][]): Ring[][][] {
  const origins = sources.map((s) => [s.originX, s.originY] as [number, number]);
  return sources.map((_, i) => groupRingsFor(i, cuts, origins));
}
