/**
 * The piece worker's message handler (worker side of protocol.ts), separate from the worker entry
 * (pieceWorker.ts) so tests can run it in-process behind a fake Worker.
 * Runs exactly the same cutPiece / rasterizePiece code as the main-thread fallback. Messages are
 * handled strictly in order (pictures decode asynchronously before the jobs that use them).
 */
import type { BuiltPiece, CutResult, FillSpec, PieceSource } from '../types';
import { cutPiece } from '../../cut';
import { drawFillBase, pieceRect, rasterizeFields, rasterizeFinish, rasterizePiece, type RasterStage } from '../rasterize';
import { getPaperType } from '../../model/papers';
import { DeferredMask, resampleMask, type MaskBytes } from '../maskResample';
import { buildSprite } from '../../craftbox/sprites';
import { packRings, pieceToWire, pieceTransfer, translateRings, unpackRings, wireToPiece, type FromWorker, type LastAsk, type ToWorker, type WireLast, type WirePiece, type WireSource } from './protocol';
import { wornParts } from '../cornerPiece';
import { packMap, shadowSize } from '../../render/shadowMap';
import { keptPieces } from '../keptPiece';
import { finish } from '../../util/steps';
import { makeRelief } from './makeRelief';
import { maxLift } from '../lift';
import { readyToPrint } from '../readyToPrint';

/** Cuts kept between the 'cut' and 'raster' phases (oldest dropped beyond this). */
const MAX_HELD = 256;

export type PostFn = (msg: FromWorker, transfer?: Transferable[]) => void;

/** Returns the onmessage handler of one worker instance (its own caches). */
export function createPieceHandler(post: PostFn): (m: ToWorker) => void {
  const images = new Map<number, Promise<ImageBitmap>>();
  const masks = new Map<number, MaskBytes>();
  const held = new Map<number, { src: PieceSource; cut: CutResult; pxPerMm: number; stage?: RasterStage }>();
  const now = () => performance.now();

  /** (looked up here, where it holds nobody) */
  const wire = (p: BuiltPiece): WirePiece => ({ ...pieceToWire(p), lift: maxLift(p.fields) });

  /** The finished piece, with its last steps where they are asked for. */
  function reply(id: number, p: BuiltPiece, ask: LastAsk | undefined, t0: number): void {
    const piece = wire(p), transfer = pieceTransfer(piece);
    let last: WireLast | undefined;
    if (ask) {
      const worn = ask.worn > 0 ? wornParts(p, { pxPerMm: ask.pxPerMm, chance: ask.worn, pressed: ask.pressed }) : null;
      const shade = packMap((worn ?? p).fields, p.width, p.height, ...shadowSize(p.paper, ask.shade.pxPerMm, ask.shade.buildScale));
      last = { shade, ...(worn ? { lift: maxLift(worn.fields) } : {}), worn: worn && { fields: worn.fields, worn: worn.worn, albedo: worn.albedo, soft: worn.soft, version: worn.version, rings: worn.rings === p.rings ? null : packRings(worn.rings) } };
      for (const a of [shade.runs, shade.lift, ...(worn ? [worn.fields, worn.worn, worn.albedo.data, worn.soft.data] : [])]) if (a) transfer.push(a.buffer as ArrayBuffer);
    }
    post({ type: 'piece', id, piece, ...(last ? { last } : {}), ms: now() - t0 }, transfer);
  }

  async function toSource(w: WireSource): Promise<PieceSource> {
    await readyToPrint(w.look);
    let fill: FillSpec;
    const f = w.fill;
    if (f.kind === 'image') {
      const p = images.get(f.imageId);
      if (!p) throw new Error(`piece worker: image ${f.imageId} was not sent`);
      const image = await p;
      fill = { kind: 'image', image, sx: f.sx, sy: f.sy, sw: f.sw, sh: f.sh, dx: f.dx, dy: f.dy, dw: f.dw, dh: f.dh, ...(f.frame ? { frame: f.frame } : {}) };
    } else if (f.kind === 'base') {
      // drawn by the main thread; this placeholder is never drawn (rasterizePiece gets albedoBase)
      fill = { kind: 'color', color: f.paperColor };
    } else fill = { kind: 'color', color: f.color };
    let mask = w.mask;
    if (w.maskSpec) {
      const m = masks.get(w.maskSpec.maskId);
      if (!m) throw new Error(`piece worker: mask ${w.maskSpec.maskId} was not sent`);
      mask = { width: w.mask.width, height: w.mask.height, data: resampleMask(m, w.maskSpec.crop, w.mask.width, w.mask.height) };
    }
    let subject: PieceSource['subject'];
    if (w.subject) {
      const m = masks.get(w.subject.maskId);
      if (!m) throw new Error(`piece worker: mask ${w.subject.maskId} was not sent`);
      subject = new DeferredMask(w.mask.width, w.mask.height, { mask: m, crop: w.subject.crop });
    }
    return {
      key: w.key,
      mask,
      subject,
      outline: w.outline,
      originX: w.originX,
      originY: w.originY,
      fill,
      look: w.look,
      elevationMm: w.elevationMm,
      lettering: w.lettering,
      marginMm: w.marginMm,
      cutOut: w.cutOut,
      seed: w.seed,
      paperSeed: w.paperSeed,
      layerId: w.layerId,
      grainAngle: w.grainAngle,
      handSkill: w.handSkill,
      folds: w.folds,
    };
  }

  async function handle(m: ToWorker): Promise<void> {
    switch (m.type) {
      case 'image': {
        const p = m.blob ? createImageBitmap(m.blob) : m.bitmap ? Promise.resolve(m.bitmap) : Promise.reject(new Error('empty image message'));
        p.catch(() => {});
        images.set(m.imageId, p);
        return;
      }
      case 'mask':
        masks.set(m.maskId, { width: m.width, height: m.height, data: m.data });
        return;
      case 'forget': {
        const p = images.get(m.id);
        images.delete(m.id);
        masks.delete(m.id);
        p?.then((b) => b.close(), () => {});
        return;
      }
      case 'drop':
        held.delete(m.cutId);
        return;
      case 'kept': {
        const t0 = now();
        const from = m.pieces.map((k) => ({ ...wireToPiece(k.wire, { look: k.look } as PieceSource, getPaperType(k.paper)), ...(k.grainAngle !== undefined ? { grainAngle: k.grainAngle } : {}) }));
        const pieces = keptPieces(from, m.opts).map(wire);
        post({ type: 'kept', id: m.id, pieces, ms: now() - t0 }, pieces.flatMap(pieceTransfer));
        return;
      }
      case 'edge': {
        const t0 = now();
        // (loaded with the first torn card)
        const { makeEdge } = await import('../cardEdgeMade');
        const made = makeEdge(m.card);
        post({ type: 'edge', id: m.id, made, ms: now() - t0 }, [made.field.data.buffer as ArrayBuffer]);
        return;
      }
      case 'burn': {
        const t0 = now();
        // (loaded with the first thing that burns: most cards never do)
        const { fireSteps, buffersIn } = await import('../../burn/work');
        const made = finish(fireSteps(m.ask, true));
        post({ type: 'burnt', id: m.id, made, ms: now() - t0 }, [...buffersIn(made)]);
        return;
      }
      case 'craft': {
        const t0 = now();
        const sprite = buildSprite(m.spec, m.pxPerMm, m.fine);
        post({ type: 'craft', id: m.id, sprite, ms: now() - t0 }, [sprite.alb.buffer, sprite.nrm.buffer, sprite.geo.buffer, sprite.ext.buffer] as ArrayBuffer[]);
        return;
      }
      case 'relief': {
        const t0 = now(), { made, transfer } = makeRelief(m.ask);
        post({ type: 'relief', id: m.id, made, ms: now() - t0 }, transfer);
        return;
      }
      case 'build': {
        const t0 = now();
        const src = await toSource(m.src);
        const cut = cutPiece(src, m.pxPerMm);
        if (!cut.rings.length) {
          post({ type: 'piece', id: m.id, piece: null, ms: now() - t0 });
          return;
        }
        reply(m.id, rasterizePiece(src, cut, m.pxPerMm, m.selfGroup ? { groupRings: [translateRings(cut.rings, 0, 0)] } : {}), m.last, t0);
        return;
      }
      case 'cut': {
        const t0 = now();
        const src = await toSource(m.src);
        const cut = cutPiece(src, m.pxPerMm);
        if (!cut.rings.length) {
          post({ type: 'cut', id: m.id, rings: null, rect: null, ms: now() - t0 });
          return;
        }
        held.set(m.id, { src, cut, pxPerMm: m.pxPerMm });
        if (held.size > MAX_HELD) held.delete(held.keys().next().value!);
        const rings = packRings(cut.rings);
        post({ type: 'cut', id: m.id, rings, rect: pieceRect(src, cut, m.pxPerMm), ms: now() - t0 }, [rings.counts.buffer, rings.coords.buffer]);
        if (m.goOn)
          try {
            held.get(m.id)!.stage = rasterizeFields(src, cut, m.pxPerMm);
          } catch {
            // ('pre' tries again, and its reply says what is wrong)
          }
        return;
      }
      case 'raster': {
        const t0 = now();
        const h = held.get(m.cutId);
        if (!h) throw new Error(`piece worker: no cut kept for job ${m.cutId}`);
        held.delete(m.cutId);
        const groupRings = m.group?.map((g) => translateRings(unpackRings(g.rings), g.dx, g.dy));
        reply(m.id, h.stage ? rasterizeFinish(h.stage, m.albedoBase) : rasterizePiece(h.src, h.cut, h.pxPerMm, { albedoBase: m.albedoBase, groupRings }), m.last, t0);
        return;
      }
      case 'pre': {
        const t0 = now();
        const h = held.get(m.cutId);
        if (!h) throw new Error(`piece worker: no cut kept for job ${m.cutId}`);
        const groupRings = m.group?.map((g) => translateRings(unpackRings(g.rings), g.dx, g.dy));
        h.stage ??= rasterizeFields(h.src, h.cut, h.pxPerMm, { groupRings });
        post({ type: 'pre', id: m.id, ms: now() - t0 });
        return;
      }
      case 'fill': {
        const t0 = now();
        const src = await toSource(m.src);
        const { rect } = m;
        const albedo = drawFillBase(src, getPaperType(src.look.paper.type), rect.w, rect.h, rect.ox, rect.oy);
        post({ type: 'fill', id: m.id, albedo, ms: now() - t0 }, [albedo.buffer as ArrayBuffer]);
        return;
      }
    }
  }

  let chain: Promise<void> = Promise.resolve();
  return (m: ToWorker) => {
    chain = chain.then(() =>
      handle(m).catch((e) => {
        const id = m.type === 'kept' || m.type === 'edge' || m.type === 'burn' || m.type === 'build' || m.type === 'cut' || m.type === 'raster' || m.type === 'pre' || m.type === 'fill' || m.type === 'craft' || m.type === 'relief' ? m.id : -1;
        post({ type: 'error', id, message: e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e) });
      }),
    );
  };
}
