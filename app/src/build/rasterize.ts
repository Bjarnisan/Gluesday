/**
 * Rasterises a cut into GPU-ready textures. OWNER: geometry/cut agent.
 *
 *  rect    = bounds(rings, flaps, slits) + pad (room for shadows, fibres, glue smears; at least
 *            glueOutsetMm(look.glue) so glue smears aren't clipped, capped at 22 mm).
 *  fields  R = exact signed distance to the cut edge in px (+ inside), clamped to +/- pad.
 *              Pixel-centre inside test (scanline) + exact point-segment distances in a 1.5 px
 *              band, propagated with a nearest-seed Euclidean transform (closest edge POINTS are
 *              propagated, so the far field is exact to ~0.1 px). Slits are subtracted (CSG).
 *          G = flap mask (back side showing), antialiased; flaps are unioned into R.
 *          B = crease / slit darkness (Gaussian profile across creases 0.3-0.8 mm wide).
 *          A = lift 0..1: unglued edges and corners (stiff paper lifts corners as planes, thin
 *              paper curls along edges), modulated by the glue map's adhesive channel (R).
 *              Dog-ear flaps rise towards their tip.
 *  albedo  = FillSpec + margin fill (source / white / paper colour); alpha = subject mask.
 *  version = deterministic content hash.
 */
import { finish } from '../util/steps';
import { TORN_LINE_BIAS } from './tornBias';
import { handSkill } from '../model/tasks';
import { CREASE_UP } from '../snowflake/geometry';
import type { BuiltPiece, CutResult, PieceSource, Ring } from './types';
import { framedPrint } from './printBorder';
import type { GlueTypeId, PaperType, PieceLook, Vec2 } from '../model/types';
import { getInkBleed, getPaperType } from '../model/papers';
import { sheetAlbedo, sheetRelief } from '../papermill/maps';
import { applyHomePrint, homePrintKind } from './homePrint';
import { applyHomeInk, printsDull } from './homeInk';
import { applyWatercolourPrint, inkBleedScale } from './watercolour';
import { stampCornerLifts } from './cornerLift';
import { bleedSubject } from './marginBleed';
import { applyMarks } from './marks/media';
import { pressedLift } from '../glue/contact';
import { buildGlueMap, glueOutsetMm, type GlueMapArgs } from '../glue/glueMap';
import { bounds, pointInRing } from '../geometry/polygon';
import { rasterizeInside, boxBlur } from '../geometry/raster';
import { propagateClosestPoints } from '../geometry/edt';
import { fbm2D } from '../geometry/noise';
import { hashSeed } from '../util/random';
import { leansOf, stampLeans } from '../cut/lean';
import { bladesLean, rimWander } from '../model/rimWander';
import { colouredThrough } from '../model/paperSides';
import { paintRubbed, rubbedOff, wornFold } from './rubbed';
import { paintUsedSheet } from './usedSheet';
import { paintsPage } from './readyToPrint';
import { drewRound, paintRemains, paintTemplateLine } from '../cut/templateLine';
import { hash01 } from '../render/util';
import { paperSpot } from '../render/paperGrainAngle';

export { TORN_LINE_BIAS };

/** Exact point-segment distances are computed within this many px of the outline. */
const BAND = 2.5;

/** Step timings (ms) of the last rasterizePiece call (debug / perf tests). */
export const lastRasterTimings: Record<string, number> = {};
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Padding (px) around the cut outline for a piece of the given size (before glue overspray). */
export function piecePad(sizePx: number, pxPerMm: number): number {
  const sizeMm = sizePx / pxPerMm;
  const padMm = Math.min(13, Math.max(8, 7 + 0.05 * sizeMm));
  return Math.ceil(padMm * pxPerMm);
}

/** Texture rect of a piece in its mask px (pixel (0,0) at (ox, oy)), incl. padding. */
export interface PieceRect {
  ox: number;
  oy: number;
  w: number;
  h: number;
  pad: number;
}

export function pieceRect(src: PieceSource, cut: CutResult, pxPerMm: number): PieceRect {
  const mm = pxPerMm;
  const b = bounds(cut.rings);
  bounds(cut.flaps, b);
  for (const s of cut.slits) bounds([s.points], b);
  if (!isFinite(b.minX)) {
    b.minX = 0;
    b.minY = 0;
    b.maxX = 1;
    b.maxY = 1;
  }
  const glueOut = Math.min(22, glueOutsetMm(src.look.glue) + 1) * mm;
  const pad = Math.max(piecePad(Math.max(b.maxX - b.minX, b.maxY - b.minY), mm), Math.ceil(glueOut));
  const ox = Math.floor(b.minX) - pad;
  const oy = Math.floor(b.minY) - pad;
  const w = Math.ceil(b.maxX) + pad - ox;
  const h = Math.ceil(b.maxY) + pad - oy;
  return { ox, oy, w, h, pad };
}

/** Worker transfer hooks (build/pieceJobs.ts). Nothing here changes pixels. */
export interface RasterizeOptions {
  /** The fill already drawn over the piece rect (drawFillBase output, drawn on the main thread for 'printed' fills). */
  albedoBase?: Uint8ClampedArray;
  /** Cut rings of every piece of the layer, in this piece's mask px (GlueMapArgs.groupRings). */
  groupRings?: Ring[][];
}

/** Everything rasterizePiece computes before the albedo (distance / flap / crease / glue / lift fields); the albedo needs only the rect. */
export interface RasterStage {
  src: PieceSource;
  cut: CutResult;
  paper: PaperType;
  rect: PieceRect;
  fields: Float32Array;
  glue: Uint8ClampedArray | null;
  /** px per mm of this build (the print stage's physical sizes). */
  pxPerMm: number;
}

/** From this skill up (Weekend crafter) no foam pad shows from above. */
const PADS_HIDDEN = 0.5;

export function rasterizePiece(src: PieceSource, cut: CutResult, pxPerMm: number, opts: RasterizeOptions = {}): BuiltPiece {
  return rasterizeFinish(rasterizeFields(src, cut, pxPerMm, opts), opts.albedoBase);
}

/**
 * An adult cuts foam pads smaller than the piece and keeps them under it: drop whatever of them sticks out (the glue
 * map's G and B; the part under the paper, in R, stays). Below Weekend crafter (PADS_HIDDEN) they may still peep out.
 */
export function tuckPads(glue: Uint8ClampedArray): void {
  for (let k = 0; k < glue.length; k += 4) glue[k + 1] = glue[k + 2] = 0;
}

/** First half of rasterizePiece: everything but the albedo + version (the worker can overlap the picture drawing with it). */
export function rasterizeFields(src: PieceSource, cut: CutResult, pxPerMm: number, opts: RasterizeOptions = {}): RasterStage {
  // (a worn print: its folds stand up more sharply)
  const rubbed = cut.creases.length ? rubbedOff(src.look.paper, !(rimWander(src.look.cut) > 0)) : 0;
  if (rubbed) cut = { ...cut, creases: cut.creases.map((c) => ({ ...c, strength: wornFold(c.strength, rubbed) })) };
  const paper = getPaperType(src.look.paper.type);
  const mm = pxPerMm;
  // ---- rect
  const rect = pieceRect(src, cut, pxPerMm);
  const { ox, oy, w, h } = rect;
  const n = w * h;
  const T = lastRasterTimings;
  let t = now();
  const lap = (k: string) => {
    const t2 = now();
    T[k] = t2 - t;
    t = t2;
  };

  // All passes write straight into the interleaved RGBA float fields (no extra full-size copies).
  const fields = new Float32Array(n * 4);

  // ---- signed distance (R)
  signedDistance(cut.rings, w, h, ox, oy, rect.pad, fields, 4);
  lap('sdf');

  // ---- the second line of a tear (G below 0; torn pieces have no flaps). Before the slits: their lips have no core band
  if (cut.front?.length && !cut.flaps.length) {
    stampTornLine(cut.front, fields, w, h, ox, oy, rect.pad);
    if (cut.thin) stampThin(cut.thin, fields, w, h, ox, oy);
  }
  // ---- slits: subtract thin capsules, darken (B)
  // (from drawV 5 a scissors slit is stamped after the lift: found before it, the glue's gap ran round the tip and stood it up as a round blister)
  const flatSlits = !!src.look.cut.lips && src.look.cut.tool === 'scissors';
  if (!flatSlits) for (const s of cut.slits) stampSlit(s.points, s.widthPx, fields, w, h, ox, oy, mm);
  // ---- flaps (G) unioned into R
  for (const f of cut.flaps) stampFlap(f, fields, w, h, ox, oy);
  // ---- creases (B)
  const creaseW = Math.min(0.8, Math.max(0.3, 0.3 + paper.thicknessMm * 1.2)) * mm;
  for (const c of cut.creases) stampCrease(c.a, c.b, c.strength, creaseW, fields, w, h, ox, oy);
  lap('details');

  // ---- glue map + lift (A)
  const glueArgs: GlueMapArgs & { groupRings?: Ring[][] } = { cut, rectX: ox, rectY: oy, width: w, height: h, look: src.look, paper, pxPerMm: mm, seed: src.seed };
  if (opts.groupRings) glueArgs.groupRings = opts.groupRings;
  const glue = buildGlueMap(glueArgs);
  if (glue && src.look.glue.type === 'foam-pads' && handSkill(src.look, 'gluing') >= PADS_HIDDEN) tuckPads(glue);
  lap('glue');
  computeLift(fields, glue, w, h, ox, oy, mm, src.look, paper, src.seed, cut);
  if (flatSlits) for (const s of cut.slits) stampSlit(s.points, s.widthPx, fields, w, h, ox, oy, mm);
  if (src.look.paper.sheet) sheetRelief(src.look.paper.sheet, fields, w, h, ox, oy, mm, sheetSeed(src));
  if (src.folds) stampFolds(fields, w, h, ox, oy, mm, src.folds);
  if (bladesLean(src.look.cut)) {
    const wander = rimWander(src.look.cut), near = new Float32Array(n).fill(1e9);
    if (wander > 0) cut.rings.forEach((r, i) => stampLeans(r, leansOf(r, { mm, wander, cut: src.look.cut, seed: hashSeed(src.seed, src.key, i) }), fields, w, h, ox, oy, mm, near));
  }
  lap('lift');
  return { src, cut, paper, rect, fields, glue, pxPerMm };
}

/** Second half: albedo (the fill drawn over the rect + margin fill + alpha), rings, version hash. */
export function rasterizeFinish(st: RasterStage, albedoBase?: Uint8ClampedArray): BuiltPiece {
  const { src, cut, paper, rect, fields, glue } = st;
  const { ox, oy, w, h, pad } = rect;
  const T = lastRasterTimings;
  let t = now();
  const lap = (k: string) => {
    const t2 = now();
    T[k] = t2 - t;
    t = t2;
  };
  // ---- albedo
  const albedo = buildAlbedo(src, paper, w, h, ox, oy, albedoBase, st.pxPerMm, cut.rings, cut.creases);
  if (src.folds) shadeFolds(albedo, w, h, ox, oy, st.pxPerMm, src.folds);
  lap('albedo');

  const rings: Ring[] = cut.rings.map((r) => r.map(([x, y]) => [x + src.originX, y + src.originY] as Vec2));
  const version = contentVersion(src, cut, w, h, ox, oy, pad, albedo, glue);
  lap('hash');
  return {
    key: src.key,
    x: ox + src.originX,
    y: oy + src.originY,
    width: w,
    height: h,
    pad,
    albedo: { width: w, height: h, data: albedo },
    fields,
    glue,
    look: src.look,
    paper,
    elevationMm: src.elevationMm,
    rings,
    // the renderer's paper texture offset: a property of the sheet, kept when the piece is re-cut
    seed: src.paperSeed ?? src.seed,
    ...(cut.creases.length ? { creases: cut.creases.map(({ a, b, strength }) => ({ a: [a[0] - ox, a[1] - oy] as Vec2, b: [b[0] - ox, b[1] - oy] as Vec2, strength })) } : {}),
    version,
  };
}
/**
 * The folds of an opened-out sheet: the paper rises from each valley to each mountain crease, more the further from the
 * middle (flat facets, so the light catches them differently), with a faint line in every crease.
 */
/**
 * The same facets in the colour of the paper, faintly: the lamp alone shows a few degrees of lean too little to see across
 * the card (in any renderer), and a folded sheet never looks one even tone.
 */
function shadeFolds(rgba: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, mm: number, folds: NonNullable<PieceSource['folds']>): void {
  const sector = Math.PI / 6;
  for (let j = 0; j < h; j++) {
    const y = oy + j + 0.5 - folds.y;
    for (let i = 0; i < w; i++) {
      const k = (j * w + i) * 4;
      if (!rgba[k + 3]) continue;
      const x = ox + i + 0.5 - folds.x;
      const r = Math.hypot(x, y);
      let a = Math.atan2(y, x) / sector;
      if (a < 0) a += 12;
      const s = Math.floor(a) % 12, t = a - Math.floor(a);
      // one facet lighter, the next darker; more where the fold runs across the light from the upper left
      const tone = (n: number) => (n % 2 ? 1 : -1) * (0.026 + 0.022 * Math.abs(Math.sin((n + 0.5) * sector - Math.PI / 4)));
      // (the two meet softly over a millimetre)
      const off = r * Math.min(t, 1 - t) * sector;
      const blend = Math.max(0, 0.5 - off / mm);
      const near = t < 0.5 ? s + 11 : s + 1;
      const v = (tone(s) * (1 - blend) + tone(near % 12) * blend) * Math.min(1, r / (3 * mm));
      for (let c = 0; c < 3; c++) rgba[k + c] = v > 0 ? rgba[k + c] + (255 - rgba[k + c]) * v * 1.6 : rgba[k + c] * (1 + v);
    }
  }
}
/** How far a mountain crease stands above the valleys beside it (lift units; one is about 2.5 mm): the facets lean 5 to 10 degrees. */
const FOLD_PLEAT = 0.5;
function stampFolds(F: Float32Array, w: number, h: number, ox: number, oy: number, mm: number, folds: NonNullable<PieceSource['folds']>): void {
  const sector = Math.PI / 6;
  const lineW = 0.6 * mm, flank = 5 * mm;
  for (let j = 0; j < h; j++) {
    const y = oy + j + 0.5 - folds.y;
    for (let i = 0; i < w; i++) {
      const k = (j * w + i) * 4;
      if (F[k] < -2) continue;
      const x = ox + i + 0.5 - folds.x;
      const r = Math.hypot(x, y);
      let a = Math.atan2(y, x) / sector;
      if (a < 0) a += 12;
      const s = Math.floor(a) % 12, t = a - Math.floor(a);
      // the crease it is nearest to: a little ridge (folded up) or furrow (folded down) with a flank on each side. Both
      // neighbours count, or there would be a step half way between them near the middle of the sheet
      const near = CREASE_UP[t < 0.5 ? s : (s + 1) % 12];
      const d = r * Math.sin(Math.min(t, 1 - t) * sector);
      let ridge = 0;
      for (let n = 0; n < 2; n++) {
        const off = r * Math.sin((n ? 1 - t : t) * sector);
        if (off < flank) ridge += (1 - off / flank) ** 2 * (CREASE_UP[(s + n) % 12] ? 1 : -1);
      }
      ridge = Math.max(-1, Math.min(1, ridge)) * Math.min(1, r / (8 * mm));
      // the sheet does not lie flat again: it stays pleated, every twelfth a flat facet leaning against its neighbours
      // (mountain and valley in turn), so that the lamp finds them even from across the card
      const rise = s % 2 ? t : 1 - t;
      const pleat = FOLD_PLEAT * rise * Math.min(1, r / (10 * mm));
      F[k + 3] = Math.min(1, F[k + 3] + folds.lift * 0.2 * (1 + ridge) + pleat);
      if (d < lineW) F[k + 2] = Math.max(F[k + 2], (near ? 0.06 : 0.085) * (1 - d / lineW) * Math.min(1, r / (4 * mm)));
    }
  }
}

const TORN_LINE_MAX = 23;

/**
 * G = signed distance to the end of the printed skin (never outside the outline), biased below 0. Upwards it stops at
 * TORN_LINE_MAX, so that it can never be read as a flap; downwards it goes as far as R does (the padding): the readers take the
 * width of the band from it, R - G, and a tighter clamp makes every wide band look as narrow as the clamp.
 */
export const stampTornLine = (...a: Parameters<typeof stampTornLineSteps>): void => finish(stampTornLineSteps(...a));
/** stampTornLine() in small parts. */
export function* stampTornLineSteps(front: readonly Ring[], fields: Float32Array, w: number, h: number, ox: number, oy: number, pad: number): Generator<void, void> {
  const d = yield* signedDistanceSteps(front, w, h, ox, oy, Math.max(pad, TORN_LINE_MAX));
  for (let i = 0, k = 0; i < d.length; i++, k += 4) {
    const v = Math.min(d[i], fields[k]);
    fields[k + 1] = (v < -pad ? -pad : v > TORN_LINE_MAX ? TORN_LINE_MAX : v) - TORN_LINE_BIAS;
  }
}

/** B = -1 (soft towards the rim of each disc) around the stretches of a tear where the back skin is missing (before the slits and creases: theirs wins). */
export function stampThin(thin: readonly number[], fields: Float32Array, w: number, h: number, ox: number, oy: number): void {
  for (let j = 0; j + 2 < thin.length; j += 3) {
    const cx = thin[j] - ox - 0.5, cy = thin[j + 1] - oy - 0.5, r = thin[j + 2], r2 = r * r;
    const y0 = Math.max(0, Math.ceil(cy - r)), y1 = Math.min(h - 1, Math.floor(cy + r));
    const x0 = Math.max(0, Math.ceil(cx - r)), x1 = Math.min(w - 1, Math.floor(cx + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (d2 >= r2) continue;
        const v = Math.max(-1, (Math.sqrt(d2) / r - 1) / 0.45), k = (y * w + x) * 4 + 2;
        if (v < fields[k]) fields[k] = v;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Signed distance
// ---------------------------------------------------------------------------

/*
 * The parts of signedDistance. Each is a small function that is called for every segment or row: a large one that runs once for a piece, with all
 * the loops in it, is never compiled as a whole, only a loop at a time and that again and again.
 */

/** The pixels within BAND of a line, each with the nearest place on it: exact. */
class Band {
  /** Per pixel its slot, -1: none. */
  readonly slot: Int32Array;
  cnt = 0;
  private cap = 1 << 14;
  /** Per slot: the distance squared, the nearest place, the pixel. */
  best = new Float32Array(this.cap);
  qx = new Float32Array(this.cap);
  qy = new Float32Array(this.cap);
  pix = new Int32Array(this.cap);

  constructor(private readonly w: number, private readonly h: number) {
    this.slot = new Int32Array(w * h).fill(-1);
  }

  /** One segment, row by row: only the pixels that part of it within BAND above and below the row can be near to. */
  along(ax: number, ay: number, bx: number, by: number): void {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, il2 = l2 > 1e-12 ? 1 / l2 : 0;
    const y0 = Math.max(0, Math.floor((ay < by ? ay : by) - BAND - 0.5)), y1 = Math.min(this.h - 1, Math.ceil((ay > by ? ay : by) + BAND - 0.5));
    const flat = Math.abs(dy) < 1e-9;
    for (let y = y0; y <= y1; y++) {
      let xa = ax, xb = bx;
      if (!flat) {
        const up = (y + 0.5 - BAND - ay) / dy, down = (y + 0.5 + BAND - ay) / dy;
        const from = Math.max(0, Math.min(up, down)), to = Math.min(1, Math.max(up, down));
        if (from > to) continue;
        xa = ax + from * dx;
        xb = ax + to * dx;
      }
      // (a millionth of a pixel to spare, for the rounding; what is too far is told by its distance)
      const x0 = Math.max(0, Math.floor((xa < xb ? xa : xb) - BAND - 0.5 - 1e-6)), x1 = Math.min(this.w - 1, Math.ceil((xa > xb ? xa : xb) + BAND - 0.5 + 1e-6));
      this.row(y, x0, x1, ax, ay, dx, dy, il2);
    }
  }

  /** One segment, in boxes round every 3 px of it: gives out the slots in the order they were always given out. */
  inBoxes(ax: number, ay: number, bx: number, by: number): void {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, il2 = l2 > 1e-12 ? 1 / l2 : 0;
    const parts = Math.max(1, Math.ceil(Math.sqrt(l2) / 3));
    for (let p = 0; p < parts; p++) {
      const t0 = p / parts, t1 = (p + 1) / parts;
      const sx = ax + dx * t0, sy = ay + dy * t0, ex = ax + dx * t1, ey = ay + dy * t1;
      const x0 = Math.max(0, Math.floor((sx < ex ? sx : ex) - BAND - 0.5));
      const x1 = Math.min(this.w - 1, Math.ceil((sx > ex ? sx : ex) + BAND - 0.5));
      const y0 = Math.max(0, Math.floor((sy < ey ? sy : ey) - BAND - 0.5));
      const y1 = Math.min(this.h - 1, Math.ceil((sy > ey ? sy : ey) + BAND - 0.5));
      for (let y = y0; y <= y1; y++) this.row(y, x0, x1, ax, ay, dx, dy, il2);
    }
  }

  private row(y: number, x0: number, x1: number, ax: number, ay: number, dx: number, dy: number, il2: number): void {
    // (room for a whole row more)
    if (this.cnt + x1 - x0 >= this.cap) this.grow();
    const { slot, best, qx, qy, pix } = this, cy = y + 0.5, row = y * this.w, B2 = BAND * BAND;
    let cnt = this.cnt;
    for (let x = x0; x <= x1; x++) {
      const cx = x + 0.5;
      let tt = ((cx - ax) * dx + (cy - ay) * dy) * il2;
      tt = tt < 0 ? 0 : tt > 1 ? 1 : tt;
      const px = ax + tt * dx, py = ay + tt * dy;
      const d2 = (cx - px) * (cx - px) + (cy - py) * (cy - py);
      if (d2 >= B2) continue;
      const k = row + x;
      let sl = slot[k];
      if (sl < 0) {
        sl = slot[k] = cnt++;
        best[sl] = d2;
        qx[sl] = px;
        qy[sl] = py;
        pix[sl] = k;
      } else if (d2 < best[sl]) {
        best[sl] = d2;
        qx[sl] = px;
        qy[sl] = py;
      }
    }
    this.cnt = cnt;
  }

  private grow(): void {
    while (this.cnt + this.w >= this.cap) this.cap *= 2;
    const wider = <T extends Float32Array | Int32Array>(a: T, b: T): T => (b.set(a), b);
    this.best = wider(this.best, new Float32Array(this.cap));
    this.qx = wider(this.qx, new Float32Array(this.cap));
    this.qy = wider(this.qy, new Float32Array(this.cap));
    this.pix = wider(this.pix, new Int32Array(this.cap));
  }
}

/** The slot of each cell of `f` x `f` pixels: of the band's pixels in it the one whose place is nearest to the cell's middle. */
function coarseSlots(pix: Int32Array, qx: Float32Array, qy: Float32Array, cnt: number, w: number, cw: number, ch: number, f: number): Int32Array {
  const cslot = new Int32Array(cw * ch).fill(-1);
  const cbest = new Float32Array(cw * ch).fill(Infinity);
  for (let s = 0; s < cnt; s++) {
    const k = pix[s];
    const y = (k / w) | 0, x = k - y * w;
    const cx = (x / f) | 0, cy = (y / f) | 0;
    const c = cy * cw + cx;
    const ccx = (cx + 0.5) * f, ccy = (cy + 0.5) * f;
    const d2 = (ccx - qx[s]) * (ccx - qx[s]) + (ccy - qy[s]) * (ccy - qy[s]);
    if (d2 < cbest[c]) {
      cbest[c] = d2;
      cslot[c] = s;
    }
  }
  return cslot;
}

/** The distances of one row, where every pixel is a cell of its own. */
function fineRow(y: number, w: number, clampPx: number, slot: Int32Array, cslot: Int32Array, best: Float32Array, qx: Float32Array, qy: Float32Array, inside: Uint8Array, res: Float32Array, stride: number): void {
  const row = y * w, cy = y + 0.5, clampSq = clampPx * clampPx;
  for (let x = 0; x < w; x++) {
    const k = row + x, sl = slot[k];
    let d = clampPx;
    if (sl >= 0) d = Math.sqrt(best[sl]);
    else {
      const s = cslot[k];
      if (s >= 0) {
        const ddx = x + 0.5 - qx[s], ddy = cy - qy[s], e = ddx * ddx + ddy * ddy;
        // (beyond the clamp the exact root is not needed: sqrt is monotone, clampPx is an integer)
        if (e < clampSq) d = Math.sqrt(e);
      }
    }
    if (d > clampPx) d = clampPx;
    res[k * stride] = inside[k] ? d : -d;
  }
}

/** The same where a cell is `f` pixels wide. */
function coarseRow(y: number, w: number, cw: number, ch: number, f: number, clampPx: number, slot: Int32Array, cslot: Int32Array, best: Float32Array, qx: Float32Array, qy: Float32Array, inside: Uint8Array, res: Float32Array, stride: number): void {
  const NEAR2 = 16 * 16;
  const clampSq = clampPx * clampPx;
  const row = y * w;
  const cy = y + 0.5;
  const gy = (y / f) | 0;
  const crow = gy * cw;
  // with a coarse grid also try the neighbouring cells on this pixel's side of its cell (fixes
  // the medial-axis error of using the cell centre's closest point)
  const ey = f > 1 ? (y - gy * f >= f / 2 ? (gy + 1 < ch ? cw : 0) : gy > 0 ? -cw : 0) : 0;
  for (let x = 0; x < w; x++) {
    const k = row + x;
    let d: number;
    const sl = slot[k];
    if (sl >= 0) d = Math.sqrt(best[sl]);
    else {
      const gx = (x / f) | 0;
      const c = crow + gx;
      const s = cslot[c];
      if (s < 0) d = clampPx;
      else {
        const cx = x + 0.5;
        let ddx = cx - qx[s], ddy = cy - qy[s];
        let e = ddx * ddx + ddy * ddy;
        // far from the edge the cell's closest point is within ~1 px of exact: skip the fix-up
        if (f > 1 && e < NEAR2) {
          const ex = x - gx * f >= f / 2 ? (gx + 1 < cw ? 1 : 0) : gx > 0 ? -1 : 0;
          if (ex !== 0) {
            const s2 = cslot[c + ex];
            if (s2 >= 0 && s2 !== s) {
              ddx = cx - qx[s2];
              ddy = cy - qy[s2];
              const e2 = ddx * ddx + ddy * ddy;
              if (e2 < e) e = e2;
            }
          }
          if (ey !== 0) {
            const s3 = cslot[c + ey];
            if (s3 >= 0 && s3 !== s) {
              ddx = cx - qx[s3];
              ddy = cy - qy[s3];
              const e3 = ddx * ddx + ddy * ddy;
              if (e3 < e) e = e3;
            }
            if (ex !== 0) {
              const s4 = cslot[c + ey + ex];
              if (s4 >= 0 && s4 !== s) {
                ddx = cx - qx[s4];
                ddy = cy - qy[s4];
                const e4 = ddx * ddx + ddy * ddy;
                if (e4 < e) e = e4;
              }
            }
          }
        }
        // (beyond the clamp the exact root is not needed: sqrt is monotone, clampPx is an integer)
        d = e >= clampSq ? clampPx : Math.sqrt(e);
      }
    }
    if (d > clampPx) d = clampPx;
    res[k * stride] = inside[k] ? d : -d;
  }
}

/**
 * Exact signed distance (px, + inside) of the ring set on a w x h grid whose pixel (0,0) is at
 * (ox, oy) in ring coordinates. Written to out[k * stride] (a new array if not given).
 */
export const signedDistance = (...a: Parameters<typeof signedDistanceSteps>): Float32Array => finish(signedDistanceSteps(...a));
/** signedDistance() in small parts. */
export function* signedDistanceSteps(rings: readonly Ring[], w: number, h: number, ox: number, oy: number, clampPx: number, out?: Float32Array, stride = 1): Generator<void, Float32Array> {
  const n = w * h;
  const res = out ?? new Float32Array(n * stride);
  if (!rings.length) {
    for (let k = 0; k < n; k++) res[k * stride] = -clampPx;
    return res;
  }
  let tt0 = now();
  const sub = (k: string) => {
    const t2 = now();
    lastRasterTimings[k] = t2 - tt0;
    tt0 = t2;
  };
  const inside = rasterizeInside(rings as Ring[], w, h, ox, oy);
  sub('sdf.inside');
  yield;
  // Propagate closest edge points (dead reckoning, true point distances) on a (possibly 2x coarser)
  // grid: every pixel then measures its exact distance to its cell's closest edge point.
  const f = n > 300_000 ? 2 : 1;
  // exact distances in a band around every segment; band pixels get a compact slot
  const band = new Band(w, h);
  for (const r of rings) {
    const m = r.length;
    for (let i = 0; i < m; i++) {
      const A = r[i], B = r[(i + 1) % m];
      // (the order in which slots are given out only matters where a cell has several pixels)
      if (f > 1) band.inBoxes(A[0] - ox, A[1] - oy, B[0] - ox, B[1] - oy);
      else band.along(A[0] - ox, A[1] - oy, B[0] - ox, B[1] - oy);
    }
  }
  sub('sdf.band');
  yield;
  const { slot, best, qx, qy, pix, cnt } = band;
  const cw = Math.ceil(w / f), ch = Math.ceil(h / f);
  const cslot = f > 1 ? coarseSlots(pix, qx, qy, cnt, w, cw, ch, f) : slot.slice();
  propagateClosestPoints(cslot, qx, qy, cw, ch, f);
  sub('sdf.prop');
  yield;
  for (let y = 0; y < h; y++) {
    if (y % 256 === 255) yield;
    if (f > 1) coarseRow(y, w, cw, ch, f, clampPx, slot, cslot, best, qx, qy, inside, res, stride);
    else fineRow(y, w, clampPx, slot, cslot, best, qx, qy, inside, res, stride);
  }
  sub('sdf.final');
  return res;
}

// ---------------------------------------------------------------------------
// Slits, flaps, creases (fields: R = k*4, G = k*4+1, B = k*4+2, A = k*4+3)
// ---------------------------------------------------------------------------

const SLIT_STEEP = 3.5;

function stampSlit(pts: Vec2[], widthPx: number, F: Float32Array, w: number, h: number, ox: number, oy: number, mm: number): void {
  const half = Math.max(0.05, widthPx / 2);
  const sig = Math.max(0.7, widthPx * 1.2, 0.05 * mm);
  const reach = half + 3 * sig + 1;
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  let acc = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const ax = pts[i][0] - ox, ay = pts[i][1] - oy, bx = pts[i + 1][0] - ox, by = pts[i + 1][1] - oy;
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const segL = Math.sqrt(l2);
    const il2 = l2 > 1e-12 ? 1 / l2 : 0;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - reach)), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + reach));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - reach)), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + reach));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const cx = x + 0.5, cy = y + 0.5;
        let tt = ((cx - ax) * dx + (cy - ay) * dy) * il2;
        tt = tt < 0 ? 0 : tt > 1 ? 1 : tt;
        const px = ax + tt * dx - cx, py = ay + tt * dy - cy;
        const ds = Math.sqrt(px * px + py * py);
        const along = total > 0 ? (acc + tt * segL) / total : 0;
        // the slit closes up towards its tip
        const hw = half * (1 - 0.7 * along);
        const k = (y * w + x) * 4;
        // A slit's lips lie against each other: it should read as a hairline gap with a dark
        // groove (B), not as two full cut edges (bright core bevels a few px wide on each side).
        // The steep distance keeps the renderer's edge bands to ~1/SLIT_STEEP of their width.
        const cut = (ds - hw) * SLIT_STEEP;
        if (F[k] > 0 && cut < F[k]) F[k] = cut;
        const g = Math.exp(-(ds * ds) / (2 * sig * sig)) * (1 - 0.5 * along);
        if (g > F[k + 2] && (F[k + 2] >= 0 || g > 0.12)) {
          // (its faint far tail must not wipe the -1 of a thin torn edge; the groove itself has no pale core there: skin all over)
          if (F[k + 2] < 0) F[k + 1] = TORN_LINE_MAX - TORN_LINE_BIAS;
          F[k + 2] = g;
        }
      }
    acc += segL;
  }
}

function stampFlap(ring: Ring, F: Float32Array, w: number, h: number, ox: number, oy: number): void {
  const b = bounds([ring]);
  const x0 = Math.max(0, Math.floor(b.minX - ox - 2)), x1 = Math.min(w - 1, Math.ceil(b.maxX - ox + 2));
  const y0 = Math.max(0, Math.floor(b.minY - oy - 2)), y1 = Math.min(h - 1, Math.ceil(b.maxY - oy + 2));
  const m = ring.length;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 + ox, py = y + 0.5 + oy;
      let d2 = Infinity;
      for (let i = 0; i < m; i++) {
        const A = ring[i], B = ring[(i + 1) % m];
        const dx = B[0] - A[0], dy = B[1] - A[1];
        const l2 = dx * dx + dy * dy;
        let tt = l2 > 0 ? ((px - A[0]) * dx + (py - A[1]) * dy) / l2 : 0;
        tt = tt < 0 ? 0 : tt > 1 ? 1 : tt;
        const ex = A[0] + tt * dx - px, ey = A[1] + tt * dy - py;
        const e2 = ex * ex + ey * ey;
        if (e2 < d2) d2 = e2;
      }
      const d = pointInRing(px, py, ring) ? Math.sqrt(d2) : -Math.sqrt(d2);
      const k = (y * w + x) * 4;
      const g = Math.min(1, Math.max(0, d + 0.5));
      if (g > F[k + 1]) F[k + 1] = g;
      if (d > F[k]) F[k] = d;
    }
}

export function stampCrease(a: Vec2, b: Vec2, strength: number, widthPx: number, F: Float32Array, w: number, h: number, ox: number, oy: number): void {
  const sig = widthPx / 2.355;
  const reach = 3 * sig + 1;
  const ax = a[0] - ox, ay = a[1] - oy, bx = b[0] - ox, by = b[1] - oy;
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const il2 = l2 > 1e-12 ? 1 / l2 : 0;
  const inv = 1 / (2 * sig * sig);
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - reach)), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + reach));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by) - reach)), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + reach));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const k = (y * w + x) * 4;
      if (F[k] < -1) continue;
      const cx = x + 0.5, cy = y + 0.5;
      let tt = ((cx - ax) * dx + (cy - ay) * dy) * il2;
      tt = tt < 0 ? 0 : tt > 1 ? 1 : tt;
      const px = ax + tt * dx - cx, py = ay + tt * dy - cy;
      const g = strength * Math.exp(-(px * px + py * py) * inv);
      if (g > F[k + 2] && (F[k + 2] >= 0 || g > 0.12)) {
          // (its faint far tail must not wipe the -1 of a thin torn edge; the groove itself has no pale core there: skin all over)
          if (F[k + 2] < 0) F[k + 1] = TORN_LINE_MAX - TORN_LINE_BIAS;
          F[k + 2] = g;
        }
    }
}

// ---------------------------------------------------------------------------
// Lift
// ---------------------------------------------------------------------------

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Heuristic adhesive coverage (0..1) at depth dMm inside the piece when no glue map exists. */
function heuristicAdhesive(type: GlueTypeId, amount: number, dMm: number, open: number, nz: number): number {
  const a = Math.min(1, Math.max(0, amount));
  switch (type) {
    case 'none':
      return 0;
    case 'stitched':
      // the middle cannot lift: the seam goes all round it (the seam itself: computeLift)
      return smoothstep(2.6, 3.4, dMm) * 0.8;
    case 'foam-pads':
      return 1;
    case 'glue-stick': {
      const gap = (0.6 + 4.5 * (1 - a)) * (0.6 + 0.8 * (nz * 0.5 + 0.5));
      return smoothstep(gap, gap + 2, dMm);
    }
    case 'pva':
    case 'glitter-glue': {
      const gap = (0.5 + 3 * (1 - a)) * (0.5 + nz * 0.5 + 0.5);
      return smoothstep(gap, gap + 3, dMm);
    }
    case 'hot-glue':
      return smoothstep(6, 12, dMm) * (0.6 + 0.4 * nz);
    case 'tape-corners':
      // held only where tape goes over the corners
      return smoothstep(0.62, 0.72, open) * smoothstep(-1, 1, dMm);
    case 'rubber-cement':
    case 'spray':
    default:
      return smoothstep(0.2 + (1 - a), 1 + 2 * (1 - a), dMm);
  }
}

function computeLift(
  F: Float32Array,
  glue: Uint8ClampedArray | null,
  w: number,
  h: number,
  ox: number,
  oy: number,
  mm: number,
  look: PieceLook,
  paper: PaperType,
  seed: number,
  cut: CutResult,
): void {
  const L = pressedLift(look);
  const type = look.glue.type;
  const hasFlaps = cut.flaps.length > 0;
  const stiff = Math.min(1, Math.max(0, paper.stiffness));
  if (L > 0.001 && type !== 'foam-pads') {
    // coarse grid (~0.4 mm)
    const c = Math.max(2, Math.round(0.4 * mm));
    const cw = Math.ceil(w / c), ch = Math.ceil(h / c);
    const cn = cw * ch;
    const cov = new Float32Array(cn);
    const dmm = new Float32Array(cn);
    const adh = new Float32Array(cn);
    for (let j = 0; j < ch; j++)
      for (let i = 0; i < cw; i++) {
        const x = Math.min(w - 1, i * c + (c >> 1)), y = Math.min(h - 1, j * c + (c >> 1));
        const k = y * w + x;
        const d = F[k * 4];
        cov[j * cw + i] = d > 0 ? 1 : 0;
        dmm[j * cw + i] = d / mm;
        if (glue) adh[j * cw + i] = glue[k * 4] / 255;
      }
    const zoneMm = 2.5 + 8 * stiff;
    const open = boxBlur(cov, cw, ch, Math.max(1, Math.round((zoneMm * mm) / c / 2)));
    const ns = hashSeed(seed, 'lift');
    if (!glue) {
      for (let j = 0; j < ch; j++)
        for (let i = 0; i < cw; i++) {
          const k = j * cw + i;
          if (dmm[k] < -1) continue;
          const px = ox + (i + 0.5) * c, py = oy + (j + 0.5) * c;
          const nz = fbm2D(px, py, ns ^ 0x51ed27, 18 * mm, 2);
          adh[k] = heuristicAdhesive(type, look.glue.amount, dmm[k], 1 - open[k], nz);
          // held at the stitches, a few mm apart: the edge between them can lift a little
          if (type === 'stitched' && dmm[k] > 1.2 && dmm[k] <= 3) adh[k] = smoothstep(-0.15, 0.2, fbm2D(px, py, ns ^ 0x2c9, 5 * mm, 1));
        }
    }
    // distance from glue: blur the adhesive
    const freeR = Math.max(1, Math.round((zoneMm * 0.4 * mm) / c));
    const adhB = boxBlur(adh, cw, ch, freeR);
    const coarse = new Float32Array(cn);
    for (let j = 0; j < ch; j++)
      for (let i = 0; i < cw; i++) {
        const k = j * cw + i;
        const d = Math.max(0, dmm[k]);
        if (d >= zoneMm) continue;
        const op = 1 - open[k];
        const edge = 1 - d / zoneMm;
        const shape = stiff > 0.5 ? edge : edge * edge;
        const cornerBoost = 0.3 + smoothstep(0.45, 0.85, op) * 0.9;
        const boost = cornerBoost + (1 - stiff) * 0.35;
        const px = ox + (i + 0.5) * c, py = oy + (j + 0.5) * c;
        // some stretches lie tight, others stand up a little
        const nz = 0.15 + 1.05 * smoothstep(0.25, 0.75, fbm2D(px, py, ns, 14 * mm, 2) * 0.5 + 0.5);
        const free = 1 - Math.min(1, adhB[k] * 1.15);
        coarse[k] = Math.min(1, L * 1.6 * shape * boost * nz * free);
      }
    // Enlarged with a slope that has no jumps (quadratic B-spline, three cells each way): the light on a lifted part follows its SLOPE, and
    // straight lines from cell to cell drew every cell as a square of its own tone
    const xi = new Int32Array(w), xw = new Float32Array(3 * w), line = new Float32Array(cw + 2);
    for (let x = 0; x < w; x++) {
      const g = (x + 0.5) / c - 0.5, n = Math.min(cw - 1, Math.round(g)), t = Math.min(0.5, g - n);
      xi[x] = n;
      xw[3 * x] = 0.5 * (0.5 - t) ** 2;
      xw[3 * x + 1] = 0.75 - t * t;
      xw[3 * x + 2] = 0.5 * (0.5 + t) ** 2;
    }
    for (let y = 0; y < h; y++) {
      const g = (y + 0.5) / c - 0.5, n = Math.min(ch - 1, Math.round(g)), t = Math.min(0.5, g - n);
      const r0 = Math.max(0, n - 1) * cw, r1 = n * cw, r2 = Math.min(ch - 1, n + 1) * cw;
      const w0 = 0.5 * (0.5 - t) ** 2, w1 = 0.75 - t * t, w2 = 0.5 * (0.5 + t) ** 2;
      let any = 0;
      for (let i = 0; i < cw; i++) any += line[i + 1] = w0 * coarse[r0 + i] + w1 * coarse[r1 + i] + w2 * coarse[r2 + i];
      if (any === 0) continue;
      line[0] = line[1];
      line[cw + 1] = line[cw];
      for (let x = 0, k = y * w * 4 + 3; x < w; x++, k += 4) {
        const i = xi[x], v = xw[3 * x] * line[i] + xw[3 * x + 1] * line[i + 1] + xw[3 * x + 2] * line[i + 2];
        if (v > 0) F[k] = v;
      }
    }
  }
  stampCornerLifts(F, glue, w, h, ox, oy, mm, look, paper, seed, cut.rings); // (all its inputs are in contentVersion already)
  // dog-ear flaps never lie flat: they rise towards their tip
  if (hasFlaps) {
    for (const f of cut.flaps) {
      if (f.length < 3) continue;
      // flap ring = [P1, tip, P2]: fold line P1-P2
      const P1 = f[0], P2 = f[f.length - 1];
      const ux = P2[0] - P1[0], uy = P2[1] - P1[1];
      const ul = Math.hypot(ux, uy) || 1;
      let maxD = 0;
      for (const q of f) maxD = Math.max(maxD, Math.abs(((q[0] - P1[0]) * uy - (q[1] - P1[1]) * ux) / ul));
      const fb = bounds([f]);
      const x0 = Math.max(0, Math.floor(fb.minX - ox)), x1 = Math.min(w - 1, Math.ceil(fb.maxX - ox));
      const y0 = Math.max(0, Math.floor(fb.minY - oy)), y1 = Math.min(h - 1, Math.ceil(fb.maxY - oy));
      // (a sliver of a mm folded over by the blades lies nearly flat; a dog-ear rises towards its tip)
      const rise = look.cut.lips && look.cut.tool === 'scissors' ? 0.07 : 0.25 + 0.35 * (1 - stiff * 0.5);
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const k = (y * w + x) * 4;
          const fl = F[k + 1];
          if (fl <= 0) continue;
          const px = x + 0.5 + ox, py = y + 0.5 + oy;
          const dist = Math.abs(((px - P1[0]) * uy - (py - P1[1]) * ux) / ul) / Math.max(1e-6, maxD);
          const v = rise * dist * fl;
          if (v > F[k + 3]) F[k + 3] = v;
        }
    }
  }
}

// ---------------------------------------------------------------------------
// Albedo
// ---------------------------------------------------------------------------

/** The pencil line a child drew round the template (cut/templateLine.ts): coloured shapes and letters cut with scissors. */
function templateLine(src: PieceSource, paper: PaperType, data: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, mm: number, rings: readonly Ring[]): void {
  const { look } = src;
  if (!(look.paper.template || look.paper.remains) || look.cut.tool !== 'scissors' || look.cut.punched || src.fill.kind !== 'color' || !src.outline?.length) return;
  const print = look.paper.printMode === 'auto' ? paper.defaultPrint : look.paper.printMode;
  if (print !== 'none' && print !== 'silhouette' && print !== 'posterize') return;
  const key = hashSeed(src.seed >>> 0, src.key);
  // (a card with the mark tracedAs: only short remains of the line, where the piece was cut)
  if (look.paper.remains) paintRemains(data, w, h, ox, oy, mm, rings, look.cut.skill, key);
  else if (drewRound(look.cut, key)) paintTemplateLine(data, w, h, ox, oy, mm, src.outline, key);
}

/** Where on a handmade sheet a piece was cut: from its layer id (copies keep layer.seed); image layers' paperSeed is this already. */
const sheetSeed = (src: PieceSource): number => (src.layerId ? hashSeed(src.layerId, 'sheet') : (src.paperSeed ?? src.seed));

function hexRgb(hex: string): [number, number, number] {
  const s = hex.replace('#', '');
  const v = parseInt(s.length === 3 ? s.split('').map((c) => c + c).join('') : s.slice(0, 6), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function buildAlbedo(src: PieceSource, paper: PaperType, w: number, h: number, ox: number, oy: number, base?: Uint8ClampedArray, pxPerMm?: number, rings: readonly Ring[] = [], creases: CutResult['creases'] = []): Uint8ClampedArray {
  const look = src.look;
  const paperColor = look.paper.tint ?? paper.baseColor;
  const data = base ?? drawFillBase(src, paper, w, h, ox, oy);
  // handmade paper: a coloured fill becomes the sheet itself; a picture or print lies on it
  if (look.paper.sheet && pxPerMm) sheetAlbedo(look.paper.sheet, data, w, h, ox, oy, pxPerMm, sheetSeed(src), src.fill.kind === 'color');
  if (pxPerMm && look.paper.used === 'page' && src.fill.kind === 'color' && !look.paper.sheet) paintsPage()?.(data, w, h, ox, oy, pxPerMm, { paper: paper.id, seed: hashSeed(sheetSeed(src), src.key), through: look.paper.usedThrough ?? paper.showThrough });
  else if (pxPerMm && look.paper.used && src.fill.kind === 'color' && !look.paper.sheet) paintUsedSheet(data, w, h, ox, oy, pxPerMm, { kind: look.paper.used, seed: hashSeed(sheetSeed(src), src.key), roll: look.paper.usedRoll ?? 0, through: look.paper.showThrough ?? paper.showThrough });
  const rubbed = pxPerMm ? rubbedOff(look.paper, !(rimWander(look.cut) > 0)) : 0;
  if (pxPerMm && rubbed && !colouredThrough(paper, src.fill.kind !== 'color') && (paper.metallic ?? 0) === 0) paintRubbed(data, w, h, ox, oy, { rings: rings as Ring[], creases }, { mm: pxPerMm, much: rubbed, ridge: hashSeed(src.seed, src.key, 'kept'), seed: hashSeed(src.seed, src.key), core: hexRgb(paper.coreColor), splits: !!look.paper.splits, edged: !!look.paper.edged });
  if (pxPerMm) templateLine(src, paper, data, w, h, ox, oy, pxPerMm, rings);
  if (pxPerMm && typeof OffscreenCanvas !== 'undefined') {
    if (src.fill.kind === 'image' && look.paper.homeInk && !look.paper.clearFilm && printsDull(paper.id, look.paper.printMode)) applyHomeInk(data);
    if (!paintOnWatercolour(src, paper, data, w, h, ox, oy, pxPerMm)) printAtHome(src, paper, data, w, h, ox, oy, pxPerMm);
    // drawn over the print or the painting, so not in drawFillBase either: the painter would repaint the strokes
    const marks = src.look.paper.marks;
    // (on the tooth Standard draws: the piece's spot of its sheet)
    const seed = src.paperSeed ?? src.seed;
    if (marks) applyMarks(data, w, h, ox + src.originX, oy + src.originY, pxPerMm, paper, src.layerId ? paperSpot(src.layerId, src.key) : [hash01(seed, src.key, 'x') * 400, hash01(seed, src.key, 'y') * 400], src.grainAngle ?? 0, marks);
  }
  // margin fill + alpha = subject mask
  const mode = look.cut.marginFill;
  const mcol = mode === 'white' ? whiteFor(paper) : mode === 'paper' ? hexRgb(paperColor) : null;
  const { width: mw, height: mh, data: md } = src.mask;
  const mr = mcol ? mcol[0] : 0, mg = mcol ? mcol[1] : 0, mb = mcol ? mcol[2] : 0;
  // clear-film sticker: drawFillBase already left the printed-ink coverage in the alpha channel (the shader's u_clear reads it);
  // the cut outline comes from the fields, so the alpha is not overwritten with the mask
  const keepInkAlpha = look.paper.clearFilm === true;
  if (!mcol) {
    if (keepInkAlpha) return data;
    if (mode === 'subject' && src.fill.kind === 'image' && pxPerMm) bleedSubject(data, maskIn(src.mask, w, h, ox, oy), w, h, pxPerMm);
    // no margin fill: only the alpha channel (= the mask) is written
    const xa = Math.min(w, Math.max(0, -ox)), xb = Math.max(xa, Math.min(w, mw - ox));
    for (let y = 0; y < h; y++) {
      const my = y + oy;
      const k0 = y * w * 4 + 3;
      if (my < 0 || my >= mh) {
        for (let x = 0, k = k0; x < w; x++, k += 4) data[k] = 0;
        continue;
      }
      const mrow = my * mw + ox;
      for (let x = 0, k = k0; x < xa; x++, k += 4) data[k] = 0;
      for (let x = xa, k = k0 + xa * 4; x < xb; x++, k += 4) data[k] = md[mrow + x];
      for (let x = xb, k = k0 + xb * 4; x < w; x++, k += 4) data[k] = 0;
    }
    return data;
  }
  for (let y = 0; y < h; y++) {
    const my = y + oy;
    const inRow = my >= 0 && my < mh;
    const mrow = my * mw;
    let k = y * w * 4;
    for (let x = 0; x < w; x++, k += 4) {
      const mx = x + ox;
      const a = inRow && mx >= 0 && mx < mw ? md[mrow + mx] : 0;
      if (mcol && a < 255) {
        const t = a / 255;
        data[k] = mr + (data[k] - mr) * t;
        data[k + 1] = mg + (data[k + 1] - mg) * t;
        data[k + 2] = mb + (data[k + 2] - mb) * t;
      }
      if (!keepInkAlpha) data[k + 3] = a;
    }
  }
  return data;
}

/**
 * Pictures and colours on absorbent paper are painted (build/watercolour.ts); papers without a row there stay untouched. Runs
 * here and not in drawFillBase because the painter needs the cut-out mask, which the split build does not send along. True = painted.
 */
function paintOnWatercolour(src: PieceSource, paper: PaperType, data: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, pxPerMm: number): boolean {
  const bleed = getInkBleed(paper.id);
  const look = src.look.paper, mode = look.printMode;
  // look.paper.inkBleed: undefined / 0.5 = the designed look, 0 = crisp (untouched), 1 = twice as much water
  const ink = inkBleedScale(look.inkBleed);
  if (!bleed || !(ink > 0) || look.clearFilm === true || mode === 'none' || mode === 'silhouette') return false;
  applyWatercolourPrint(data, w, h, ox, oy, pxPerMm, src.paperSeed ?? src.seed, hexRgb(look.tint ?? paper.baseColor), { ...bleed, amount: bleed.amount * ink }, {
    skill: src.look.cut.skill,
    uniform: src.fill.kind === 'color',
    mask: src.mask,
    subject: src.subject,
  });
  return true;
}

/** A picture off a home printer: how badly it came out is the maker's skill (model/materials.ts printFaults). */
function printAtHome(src: PieceSource, paper: PaperType, data: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, pxPerMm: number): void {
  const look = src.look.paper;
  if (!look.printFaults || src.fill.kind !== 'image' || look.clearFilm === true) return;
  const mode = look.printMode === 'auto' ? paper.defaultPrint : look.printMode;
  const kind = homePrintKind(mode === 'auto' ? 'inkjet' : mode);
  if (kind) applyHomePrint(data, w, h, ox, oy, pxPerMm, src.paperSeed ?? src.seed, hexRgb(look.tint ?? paper.baseColor), look.printFaults, kind);
}

/**
 * The four bytes of an opaque colour (#rgb, #rrggbb) as one number of this computer, null for any other way to say a colour. Plain paper is filled with
 * it and not by a canvas: reading a canvas back is one wait after the other for the browser, a third of a second for the first letter
 * that is typed after a pause (NFR-208), and what is read is this colour in every pixel.
 */
export function plainRgba(color: string): number | null {
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) return null;
  return new Uint32Array(Uint8Array.of(...hexRgb(color), 255).buffer)[0];
}

/** The piece's fill (picture / colour / printed) drawn over its texture rect, RGBA, before margin fill + alpha. */
export function drawFillBase(src: PieceSource, paper: PaperType, w: number, h: number, ox: number, oy: number): Uint8ClampedArray {
  const paperColor = src.look.paper.tint ?? paper.baseColor;
  let data: Uint8ClampedArray;
  const f = src.fill;
  const plain = f.kind === 'color' ? plainRgba(f.color) : null;
  if (plain !== null) data = new Uint8ClampedArray(new Uint32Array(w * h).fill(plain).buffer);
  else if (typeof OffscreenCanvas !== 'undefined') {
    const cv = new OffscreenCanvas(w, h);
    const ctx = cv.getContext('2d', { willReadFrequently: true })!;
    // clear film: the printed picture is drawn on a transparent canvas, so its alpha is the ink coverage (filled with film colour below)
    const clearFilm = f.kind === 'printed' && src.look.paper.clearFilm === true;
    if (!clearFilm) {
      ctx.fillStyle = f.kind === 'printed' ? f.paperColor : paperColor;
      ctx.fillRect(0, 0, w, h);
    }
    if (f.kind === 'color') {
      ctx.fillStyle = f.color;
      ctx.fillRect(0, 0, w, h);
    } else if (f.kind === 'image') {
      ctx.imageSmoothingQuality = 'high';
      if (f.frame) framedPrint(ctx, f.frame, ox, oy, w, h, whiteFor(paper));
      ctx.drawImage(f.image, f.sx, f.sy, f.sw, f.sh, f.dx - ox, f.dy - oy, f.dw, f.dh);
      if (f.frame) ctx.restore();
    } else {
      ctx.save();
      ctx.translate(-ox, -oy);
      f.draw(ctx, src.mask.width, src.mask.height);
      ctx.restore();
    }
    data = ctx.getImageData(0, 0, w, h).data;
    if (clearFilm && f.kind === 'printed') {
      // under-ink colour = the film's own colour: rgb = film + (ink - film) x coverage; the alpha stays the coverage
      const [fr, fg, fb] = hexRgb(f.paperColor);
      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3];
        if (a === 255) continue;
        const t = a / 255;
        data[i] = fr + (data[i] - fr) * t;
        data[i + 1] = fg + (data[i + 1] - fg) * t;
        data[i + 2] = fb + (data[i + 2] - fb) * t;
      }
    }
  } else {
    // headless (tests): flat colour
    data = new Uint8ClampedArray(w * h * 4);
    const [r, g, b] = hexRgb(f.kind === 'color' ? f.color : f.kind === 'printed' ? f.paperColor : paperColor);
    for (let i = 0; i < w * h; i++) {
      data[i * 4] = r;
      data[i * 4 + 1] = g;
      data[i * 4 + 2] = b;
    }
  }
  return data;
}

/** The subject mask over the piece's texture rect; outside the mask's own picture there is none. */
function maskIn(m: PieceSource['mask'], w: number, h: number, ox: number, oy: number): Uint8Array {
  const out = new Uint8Array(w * h), x0 = Math.max(0, -ox), x1 = Math.min(w, m.width - ox);
  if (x1 > x0) for (let y = Math.max(0, -oy); y < Math.min(h, m.height - oy); y++) out.set(m.data.subarray((y + oy) * m.width + x0 + ox, (y + oy) * m.width + x1 + ox), y * w + x0);
  return out;
}

/** "White" margin: the paper's own white (warm/cool tinted) rather than pure #fff. */
function whiteFor(paper: PaperType): [number, number, number] {
  const [r, g, b] = hexRgb(paper.dyedThrough ? '#f7f5ef' : paper.coreColor);
  const lum = (r + g + b) / 3;
  if (lum < 200) return [247, 245, 239];
  return [r, g, b];
}

// ---------------------------------------------------------------------------
// Version hash
// ---------------------------------------------------------------------------

function contentVersion(src: PieceSource, cut: CutResult, w: number, h: number, ox: number, oy: number, pad: number, albedo: Uint8ClampedArray, glue: Uint8ClampedArray | null): string {
  let hh = 0x811c9dc5 | 0;
  const words: number[] = [w, h, ox, oy, pad, src.seed | 0];
  if (src.paperSeed !== undefined) words.push(src.paperSeed | 0);
  // (where it lies on its sheet shows only in handmade paper and marks)
  const str = (src.layerId && (src.look.paper.sheet || src.look.paper.marks) ? src.layerId : '') + src.key + JSON.stringify(src.look) + src.elevationMm + (src.folds ? JSON.stringify(src.folds) : '');
  for (let i = 0; i < str.length; i++) words.push(str.charCodeAt(i));
  const q = (v: number) => Math.round(v * 64) | 0;
  for (const r of cut.rings) {
    words.push(r.length);
    for (const p of r) words.push(q(p[0]), q(p[1]));
  }
  for (const s of cut.slits) for (const p of s.points) words.push(q(p[0]), q(p[1]), q(s.widthPx));
  for (const c of cut.creases) words.push(q(c.a[0]), q(c.a[1]), q(c.b[0]), q(c.b[1]), q(c.strength));
  for (const f of cut.flaps) for (const p of f) words.push(q(p[0]), q(p[1]));
  for (const f of cut.front ?? []) for (const p of f) words.push(q(p[0]), q(p[1]));
  for (const v of cut.thin ?? []) words.push(q(v));
  for (let i = 0; i < words.length; i++) hh = Math.imul(hh ^ words[i], 16777619);
  hh = hashWords(albedo, hh, 1);
  if (glue) hh = hashWords(glue, hh, 5);
  return `${src.key}:${w}x${h}:${(hh >>> 0).toString(36)}`;
}

function hashWords(bytes: Uint8ClampedArray, seed: number, stride: number): number {
  const a32 = new Int32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 2);
  let h1 = seed | 0, h2 = (seed ^ 0x5bd1e995) | 0;
  const n = a32.length;
  let i = 0;
  for (; i + stride < n; i += 2 * stride) {
    h1 = Math.imul(h1 ^ a32[i], 16777619);
    h2 = Math.imul(h2 ^ a32[i + stride], 0x01000193);
  }
  for (; i < n; i += stride) h1 = Math.imul(h1 ^ a32[i], 16777619);
  return (h1 ^ Math.imul(h2, 0x9e3779b1)) | 0;
}
