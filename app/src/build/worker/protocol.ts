/**
 * Message protocol between the main thread (build/pieceJobs.ts + build/worker/pool.ts) and the
 * piece workers (build/worker/pieceWorker.ts), plus small pure helpers shared by both sides so
 * that the worker path and the main-thread fallback compute bit-identical pieces.
 *
 * Per piece the worker runs cutPiece + rasterizePiece (SDF / fields / glue map / albedo). Source
 * generation stays on the main thread (fonts, Canvas2D, FillSpec.printed closures):
 *  - 'build'  one round trip: cut + rasterize (colour and picture fills).
 *  - 'cut' -> 'raster'  two round trips, the worker keeps the cut in between:
 *      needed when the main thread must draw a 'printed' fill at the exact texture rect (known only
 *      after the cut), or when the glue map needs the cut rings of every piece of the layer
 *      (tape-corners: GlueMapArgs.groupRings).
 * Large arrays travel as transferables (zero copy); ring sets are packed into Float64Arrays
 * (lossless, so both paths see exactly the same coordinates).
 */
import { liftKnown } from '../lift';
import type { ReliefAsk, ReliefMade } from '../relief';
import type { BuiltPiece, PieceSource, PrintFrame, Raster, Ring } from '../types';
import type { PaperTypeId, PieceLook, RGB, Vec2 } from '../../model/types';
import type { PieceRect } from '../rasterize';
import type { MaskCrop } from '../maskResample';
import type { CraftSpec } from '../../craftbox/model';
import type { Sprite } from '../../craftbox/canvas';
import type { KeptOpts } from '../keptPiece';
import type { EdgeCard, EdgeMade } from '../cardEdgeMade';
import type { WornParts } from '../cornerPiece';
import type { PackedMap } from '../../render/shadowMap';
import type { FireAsk, FireMade } from '../../burn/work';

export interface PackedRings {
  /** Vertex count of each ring. */
  counts: Int32Array;
  /** x0, y0, x1, y1... of all rings. */
  coords: Float64Array;
}

export function packRings(rings: readonly Ring[]): PackedRings {
  let n = 0;
  for (const r of rings) n += r.length;
  const counts = new Int32Array(rings.length);
  const coords = new Float64Array(n * 2);
  let k = 0;
  rings.forEach((r, i) => {
    counts[i] = r.length;
    for (const p of r) {
      coords[k++] = p[0];
      coords[k++] = p[1];
    }
  });
  return { counts, coords };
}

export function unpackRings(p: PackedRings): Ring[] {
  const out: Ring[] = [];
  let k = 0;
  for (let i = 0; i < p.counts.length; i++) {
    const m = p.counts[i];
    const r: Vec2[] = new Array(m);
    for (let j = 0; j < m; j++, k += 2) r[j] = [p.coords[k], p.coords[k + 1]];
    out.push(r);
  }
  return out;
}

/**
 * GlueMapArgs.groupRings for piece `i` of a layer: the cut rings (mask px) of every piece of the
 * layer that has paper left (stacking order, including piece i itself), translated into piece i's
 * mask px frame (the frame of its own cut.rings / glue rect). Entries for empty cuts are skipped.
 */
export function groupRingsFor(i: number, cuts: readonly (readonly Ring[] | null)[], origins: readonly (readonly [number, number])[]): Ring[][] {
  const [ox, oy] = origins[i];
  const out: Ring[][] = [];
  for (let j = 0; j < cuts.length; j++) {
    const rings = cuts[j];
    if (!rings || !rings.length) continue;
    const dx = origins[j][0] - ox;
    const dy = origins[j][1] - oy;
    out.push(translateRings(rings, dx, dy));
  }
  return out;
}

/** Copy of a ring set moved by (dx, dy) (exact copy when the offset is 0). */
export function translateRings(rings: readonly Ring[], dx: number, dy: number): Ring[] {
  if (dx === 0 && dy === 0) return rings.map((r) => r.map(([x, y]) => [x, y] as Vec2));
  return rings.map((r) => r.map(([x, y]) => [x + dx, y + dy] as Vec2));
}

/** Fill as sent to a worker (FillSpec without closures / DOM objects). */
export type WireFill =
  | { kind: 'color'; color: RGB }
  /** Picture fill: the bitmap was sent before (message 'image') and is cached by id in the worker. */
  | { kind: 'image'; imageId: number; sx: number; sy: number; sw: number; sh: number; dx: number; dy: number; dw: number; dh: number; frame?: PrintFrame }
  /** 'printed' fill: drawn on the main thread after the cut and sent with 'raster' as albedoBase. */
  | { kind: 'base'; paperColor: RGB };

export interface WireSource {
  key: string;
  /** Mask pixels; empty (data.length 0) when `maskSpec` is set. */
  mask: Raster;
  /** Image layers: the worker resamples the mask itself (maskResample.ts) from a cached 'mask' resource. */
  maskSpec?: { maskId: number; crop: MaskCrop };
  /** PieceSource.subject, resampled in the worker like maskSpec. */
  subject?: { maskId: number; crop: MaskCrop };
  outline?: Ring[];
  originX: number;
  originY: number;
  fill: WireFill;
  look: PieceLook;
  elevationMm: number;
  lettering?: boolean;
  marginMm?: number;
  cutOut?: true;
  seed: number;
  paperSeed?: number;
  layerId?: string;
  handSkill?: number;
  grainAngle?: number;
  folds?: PieceSource['folds'];
}

/** BuiltPiece without the objects the main thread re-attaches (look, paper) and with packed rings. */
export interface WirePiece {
  key: string;
  x: number;
  y: number;
  width: number;
  height: number;
  pad: number;
  albedo: Uint8ClampedArray;
  fields: Float32Array;
  glue: Uint8ClampedArray | null;
  elevationMm: number;
  rings: PackedRings;
  seed: number;
  creases?: BuiltPiece['creases'];
  version: string;
  /** The largest lift in `fields`, looked up by the worker (build/lift.ts). */
  lift?: number;
}

export type ToWorker =
  /**
   * A picture for 'image' fills. Preferably the encoded file (`blob`), decoded in the worker with
   * createImageBitmap(blob) exactly like assets/assetStore does on the main thread: a bitmap decoded
   * from the file and one copied from it filter differently ('high' quality upscaling differs by 1
   * in a few texels), so only the blob keeps the worker and main-thread pieces bit-identical.
   */
  | { type: 'image'; imageId: number; bitmap?: ImageBitmap; blob?: Blob }
  /** A decoded mask asset (one byte per pixel) for WireSource.maskSpec. */
  | { type: 'mask'; maskId: number; width: number; height: number; data: Uint8Array }
  /** Drop a cached picture / mask (ids share one space). */
  | { type: 'forget'; id: number }
  /** Cut + rasterize. selfGroup: pass [own cut rings] as groupRings (single-piece tape-corners layers). */
  | { type: 'build'; id: number; src: WireSource; pxPerMm: number; selfGroup: boolean; last?: LastAsk }
  /**
   * Phase 1: cut, keep the result under `id`, reply with the rings + texture rect. goOn: a 'pre' without a group will follow, so its work
   * begins at once: the page may be busy with a drawing when the reply comes (a photo came 0.2 s later for that, at opening a card).
   */
  | { type: 'cut'; id: number; src: WireSource; pxPerMm: number; goOn?: boolean }
  /** Phase 2 for the cut kept by job `cutId`. group[j] = rings of piece j with its offset into this piece's frame. */
  | { type: 'raster'; id: number; cutId: number; albedoBase?: Uint8ClampedArray; group?: { rings: PackedRings; dx: number; dy: number }[]; last?: LastAsk }
  /**
   * Phase 2a for the cut kept by job 'cutId': everything of the raster except the albedo + version (reply 'pre'). The later 'raster'
   * message (same worker) then only needs the picture drawn by a 'fill' job, so the drawing runs in another worker meanwhile.
   */
  | { type: 'pre'; id: number; cutId: number; group?: { rings: PackedRings; dx: number; dy: number }[] }
  /** Draws the fill of 'src' (no mask needed) over the texture rect (drawFillBase), reply 'fill'. */
  | { type: 'fill'; id: number; src: WireSource; rect: PieceRect; pxPerMm: number }
  /** A craft box thing (no paper): build its relief sprite. */
  | { type: 'craft'; id: number; spec: CraftSpec; pxPerMm: number; fine: number }
  /** Something with a relief that is no piece (build/relief.ts). Reply 'relief'. */
  | { type: 'relief'; id: number; ask: ReliefAsk }
  /** Tear pieces along a map, as build/keptPiece.ts keptPieces (a piece across the card's torn edge, build/ownTear.ts). Reply 'kept'. */
  | { type: 'kept'; id: number; pieces: KeptWire[]; opts: KeptOpts }
  /** The torn edge of the card itself (build/cardEdgeMade.ts). Reply 'edge'. */
  | { type: 'edge'; id: number; card: EdgeCard }
  /** What fire did to a piece, a craft thing or the card (burn/work.ts). The arrays in it are the worker's to keep. Reply 'burnt'. */
  | { type: 'burn'; id: number; ask: FireAsk }
  /** Forget a kept cut (the build was cancelled between the phases). No reply. */
  | { type: 'drop'; cutId: number };

export type FromWorker =
  | { type: 'ready' }
  | { type: 'piece'; id: number; piece: WirePiece | null; last?: WireLast; ms: number }
  | { type: 'cut'; id: number; rings: PackedRings | null; rect: PieceRect | null; ms: number }
  | { type: 'pre'; id: number; ms: number }
  | { type: 'fill'; id: number; albedo: Uint8ClampedArray; ms: number }
  | { type: 'craft'; id: number; sprite: Sprite; ms: number }
  | { type: 'kept'; id: number; pieces: WirePiece[]; ms: number }
  | { type: 'edge'; id: number; made: EdgeMade; ms: number }
  | { type: 'burnt'; id: number; made: FireMade[FireAsk['what']]; ms: number }
  | { type: 'relief'; id: number; made: ReliefMade; ms: number }
  | { type: 'error'; id: number; message: string };

/** The last steps of a piece, for the worker that makes it: asked only where nothing else is put on the piece in between (build/builder.ts). */
export interface LastAsk {
  /** Chance of a worn corner (0: none), with the build px per mm its sizes are in. */
  worn: number;
  /** ... and a knocked one is pressed blunt, not broken off (cornerPiece.ts). */
  pressed?: boolean;
  pxPerMm: number;
  /** For the map of its shadow (render/shadowMap.ts shadowSize). */
  shade: { pxPerMm: number; buildScale: number };
}

export interface WireLast {
  /** Of the piece as it will be drawn: with its worn corners. */
  shade: PackedMap;
  /** null: no corner of it is worn. rings null: the piece's own. */
  worn: (Omit<WornParts, 'rings' | 'shade'> & { rings: PackedRings | null }) | null;
  /** The largest lift of those corners' fields. */
  lift?: number;
}

/** Main thread: the shadow map goes with the piece, or with its corners when it has worn ones; those are returned (the kept cut is without them). */
export function takeLast(p: BuiltPiece, l: WireLast): WornParts | null {
  if (!l.worn) {
    p.shade = { ...l.shade, of: p.fields };
    return null;
  }
  if (l.lift !== undefined) liftKnown(l.worn.fields, l.lift);
  return { ...l.worn, rings: l.worn.rings ? unpackRings(l.worn.rings) : p.rings, shade: { ...l.shade, of: l.worn.fields } };
}

/** A built piece for a 'kept' job: the wire piece with what keptPieces reads of the rest (the paper by its id). */
export interface KeptWire {
  wire: WirePiece;
  look: PieceLook;
  paper: PaperTypeId;
  grainAngle?: number;
}

export function keptToWire(p: BuiltPiece): KeptWire {
  return { wire: pieceToWire(p), look: p.look, paper: p.paper.id, ...(p.grainAngle !== undefined ? { grainAngle: p.grainAngle } : {}) };
}

/** Main thread: a torn piece back from the worker over the piece it came from (all else of that piece kept). */
export function keptFromWire(w: WirePiece, from: BuiltPiece): BuiltPiece {
  if (w.lift !== undefined) liftKnown(w.fields, w.lift);
  return { ...from, albedo: { width: w.width, height: w.height, data: w.albedo }, fields: w.fields, glue: w.glue, rings: unpackRings(w.rings), ...(w.creases ? { creases: w.creases } : {}), version: w.version };
}

export function pieceToWire(p: BuiltPiece): WirePiece {
  return {
    key: p.key,
    x: p.x,
    y: p.y,
    width: p.width,
    height: p.height,
    pad: p.pad,
    albedo: p.albedo.data,
    fields: p.fields,
    glue: p.glue,
    elevationMm: p.elevationMm,
    rings: packRings(p.rings),
    seed: p.seed,
    ...(p.creases ? { creases: p.creases } : {}),
    version: p.version,
  };
}

/** Transfer list for a wire piece (deduplicated buffers). */
export function pieceTransfer(p: WirePiece): Transferable[] {
  const set = new Set<ArrayBufferLike>([p.albedo.buffer, p.fields.buffer, p.rings.counts.buffer, p.rings.coords.buffer]);
  if (p.glue) set.add(p.glue.buffer);
  return [...set].filter((b): b is ArrayBuffer => b instanceof ArrayBuffer && b.byteLength > 0);
}

/** Main thread: wire piece + the source it was built from -> BuiltPiece. */
export function wireToPiece(w: WirePiece, src: PieceSource, paper: BuiltPiece['paper']): BuiltPiece {
  if (w.lift !== undefined) liftKnown(w.fields, w.lift);
  return {
    key: w.key,
    x: w.x,
    y: w.y,
    width: w.width,
    height: w.height,
    pad: w.pad,
    albedo: { width: w.width, height: w.height, data: w.albedo },
    fields: w.fields,
    glue: w.glue,
    look: src.look,
    paper,
    elevationMm: w.elevationMm,
    rings: unpackRings(w.rings),
    seed: w.seed,
    ...(w.creases ? { creases: w.creases } : {}),
    version: w.version,
  };
}
