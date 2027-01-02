/**
 * Builds layers into GPU-ready pieces, with caching. Rebuilds only when something that
 * affects the pixels changes (not on move/rotate). Scale changes are bucketed so dragging a
 * scale handle doesn't rebuild every frame; the renderer stretches the stale build meanwhile.
 *
 * Responsiveness:
 *  - Sources (fonts, shapes, Canvas2D fills) are generated on the main thread; cut + rasterize +
 *    glue map (and the resampling of image-layer masks) run in a pool of piece workers
 *    (build/pieceJobs.ts, build/worker/*), with a main-thread fallback (tests, no Worker support,
 *    worker failure). Both give bit-identical pieces.
 *  - Per layer at most one full build runs; newer requests coalesce (latest wins). A superseded
 *    full build is cancelled (its queued worker jobs never start).
 *  - While a heavy layer (last full build >= previewMinMs) is edited in quick succession by the user
 *    (slider / handle drags, typing; setGesture, fed by the Engine), it is rebuilt at half
 *    build scale ("preview", BuiltLayer.preview) and rebuilt at full scale once the edits pause for
 *    idleMs or the pointer is released. Programmatic bursts (style switch + lettering restyle) build
 *    the final state at full scale directly. A single edit of a heavy layer runs a preview next to
 *    the full build (first look sooner). The last build stays on screen until the next is ready.
 *  - When more layers are to be made anew than can be worked on at once (the skill of the whole card, "Every piece"), they take
 *    turns (takeTurns): one layer more than there are workers at a time, each begun with the value of that moment, so nothing waits
 *    in the workers' queue for a value passed by. While the hand is at work each gets quick looks only, those in sight, the one that
 *    had the fewest first and then the one that changes most on the screen for its work; the whole builds come when it rests or lets
 *    go, in the same order.
 *  - ensure() / Engine.whenIdle() resolve on FULL builds only (export and the harness never see a preview).
 */
import { AssetMissing } from '../assets/assetStore';
import { handSkill } from '../model/tasks';
import type { BuiltLayer, BuiltPiece, FillSpec, PieceSource, SourceContext } from './types';
import type { Layer, Project, TextLayer } from '../model/types';
import { homeOf } from '../model/overPage';
import { resolveLook } from '../model/look';
import { makerOf } from '../model/maker';
import { sheetColour } from '../model/pulp';
import { getStyle } from '../model/styles';
import { pxPerMm } from '../model/units';
import { layerWornChance, pressedCorners } from '../model/wornCorners';
import { imageBuildScaleCap, imageSources, layerCutGrain } from './imageSources';
import { joinGrain } from './oneGrain';
import { buildDrawn } from './drawn';
import { fromBehind } from './marks/throughSheet';
import { buildWritten, writtenKey } from './written';
import { layWord, type LaidWord } from '../fonts/lettering';
import { cutWord, lettersGoAlone, newLetters, sameHand, wordMoved, type CutWord } from './movedLetters';
import { shapeSources } from './shapes';
import { applySticker } from './stickerSource';
import { craftSpec } from '../craftbox/model';
import { buildCraft, CRAFT_PREVIEW_FACTOR, mendFactor, POST_FACTOR } from '../craftbox/build';
import { BuildCancelledError, buildPieces, sliced, yieldToMain, type BuildPiecesStats } from './pieceJobs';
import { SOON } from '../util/stepRunner';
import { finish } from '../util/steps';
import { PastBuilds } from './pastBuilds';
import { sourceSign } from './sourceSign';
import { keptBeside } from './beside';
import { getPiecePool, registerImageBlob, type PieceWorkerPool } from './worker/pool';
import type { WornParts } from './cornerPiece';
import { getAssetBitmap, getAssetBlob } from '../assets/assetStore';

export function isPieceLayer(l: Layer): boolean {
  return l.kind === 'image' || l.kind === 'text' || l.kind === 'shape';
}

/** Layers the builder makes something for: paper pieces, and craft box things (a sprite, no pieces). */
export function isBuiltLayer(l: Layer): boolean {
  return isPieceLayer(l) || l.kind === 'craft';
}

/** Quantise scale to 1/8-octave steps to limit rebuilds while scaling. */
export function bucketScale(s: number): number {
  const step = 8;
  return Math.pow(2, Math.round(Math.log2(Math.max(1e-3, s)) * step) / step);
}

/**
 * Scale the pieces are rasterised at. A stretched layer (Transform.aspect) is built at its LARGER axis factor,
 * scale * max(1, aspect), so neither axis is ever magnified by the renderer (sharp at any stretch); the renderer
 * then shrinks the other axis (layerMatrix: scale * aspect / buildScale horizontally, scale / buildScale vertically).
 * Without aspect (or aspect <= 1) this is the old bucketScale(scale), so existing builds and keys do not change.
 */
export function buildScaleFor(layer: Layer): number {
  const t = layer.transform;
  // (cutScale: the scale the edges were cut at; inside the +-13 % band the existing cut is only magnified, CUT-081)
  const base = layer.cutScale !== undefined && layer.cutScale > 0 ? layer.cutScale : t.scale;
  let s = bucketScale(t.aspect !== undefined && t.aspect > 1 ? base * t.aspect : base);
  if (layer.kind === 'image') s = Math.min(s, imageBuildScaleCap(layer));
  return s;
}

/**
 * The part of the lighting that changes built pixels: origami-facet lettering prints its facet
 * shading from the lamp azimuth, quantised to 15 degree steps (same as fonts/lettering.ts
 * makeLetterEnv) so small light tweaks don't rebuild lettering.
 */
export function lightKey(project: Project): number {
  return Math.round((project.lighting?.azimuthDeg ?? 120) / 15) * 15;
}

function onItsSheet(project: Project, { fill, look }: PieceSource): FillSpec {
  const of = (colour: string): string => sheetColour(project.id, look.paper.type, colour, handSkill(look, 'materials'));
  if (fill.kind === 'color') return { ...fill, color: of(fill.color) };
  return fill.kind === 'printed' ? { ...fill, paperColor: of(fill.paperColor) } : fill;
}

/** The last key of a layer, and the card (its layers apart) it was made with. */
const keyed = new WeakMap<Layer, { card: object; key: string }>();
let cardOf: { project: Project; card: object } | null = null;
/** The same object as long as nothing of the card but its layers (and when it was changed last) is another. */
function cardApart(project: Project): object {
  const was = cardOf?.project;
  if (was !== project) {
    const a = was as unknown as Record<string, unknown> | undefined, b = project as unknown as Record<string, unknown>;
    const same = !!a && Object.keys(b).length === Object.keys(a).length && Object.keys(b).every((k) => k === 'layers' || k === 'updatedAt' || a[k] === b[k]);
    cardOf = { project, card: same ? cardOf!.card : {} };
  }
  return cardOf!.card;
}
/**
 * buildKey, remembered: at every key and every step of a slider one piece of the card is another, and all of them were asked. Not for what goes by
 * the other layers of the card: handwriting (the paper under it) and craft things (what holds them).
 */
export function keyOf(project: Project, layer: Layer): string {
  if (layer.kind === 'craft' || (layer.kind === 'text' && layer.written)) return buildKey(project, layer);
  const card = cardApart(project), had = keyed.get(layer);
  if (had?.card === card) return had.key;
  const key = buildKey(project, layer);
  keyed.set(layer, { card, key });
  return key;
}

/** Everything that changes pixels of the built pieces. */
export function buildKey(project: Project, layer: Layer): string {
  // a craft thing: only its shape, never its place (craftbox/model.ts craftSpec)
  if (layer.kind === 'craft') return JSON.stringify([craftSpec(project, layer, buildScaleFor(layer)), buildScaleFor(layer), project.canvas.dpi, ...(layer.burn ? [layer.burn] : []), ...(layer.spill ? [layer.spill] : []), ...(layer.pokes ? [layer.pokes] : [])]);
  const look = resolveLook(project, layer);
  const { transform, name, visible, locked, opacity, elevationMm, ...rest } = layer;
  const light = layer.kind === 'text' ? lightKey(project) : null;
  // lettering without a Wonkiness of its own climbs or sags the way this card's maker does
  const climb = layer.kind === 'text' && layer.jitter === undefined && !layer.written ? [makerOf(project).lineSign] : [];
  // handwriting also depends on the card's width (line breaks), the card's hand and the paper it lies on
  const written = layer.kind === 'text' && layer.written ? writtenKey(project, layer) : null;
  // (project.id: which sheets it was cut from, model/sheetShade.ts)
  // (worn corners: by the hand and the piece's wrinkles; 0 for every piece made before they were)
  const worn = layerWornChance(project, layer, look);
  return JSON.stringify([rest, look, buildScaleFor(layer), project.canvas.dpi, project.styleId, light, project.id, ...climb, ...(written ? [written] : []), ...(worn ? [`worn ${worn}${pressedCorners(layer) ? ' pressed' : ''}`] : [])]);
}

/** The key of the cut alone: the cut reads none of what is put on the pieces afterwards. */
function cutKeyOf(project: Project, layer: Layer): string {
  return buildKey(project, { ...layer, burn: undefined, spill: undefined, pokes: undefined, pinches: undefined } as Layer);
}

/** Edits closer together than this (ms) form a burst (slider drag). */
export const RAPID_MS = 400;
/** A burst ends (full rebuild) when the layer was not edited for this long (ms). */
export const IDLE_MS = 220;
/** Layers whose last full build took at least this long (ms) get previews while edited in bursts. */
export const PREVIEW_MIN_MS = 140;
/** Build scale of previews relative to the full build. */
export const PREVIEW_FACTOR = 0.5;

type Listener = (layerId: string, built: BuiltLayer) => void;

interface Done {
  key: string;
  built: BuiltLayer;
  gen: number;
  preview: boolean;
}

/** A requested (full) build and whoever waits for it. */
interface Want {
  key: string;
  project: Project;
  layer: Layer;
  promise: Promise<BuiltLayer | null>;
  resolve: (b: BuiltLayer | null) => void;
}

interface Running {
  key: string;
  preview: boolean;
  gen: number;
  ctl: AbortController;
  /** Waiters of a full build (null for previews: the want stays queued). */
  want: Want | null;
  started: number;
}

interface LayerState {
  /** Latest requested key: what the layer should look like. */
  target: string | null;
  want: Want | null;
  running: Running | null;
  /** A preview running next to the full build of the same state (quick first look at a single edit). */
  side: Running | null;
  lastReq: number;
  burst: number;
  /** Duration of the last full build (ms, 0 = unknown). */
  fullMs: number;
  timer: ReturnType<typeof setTimeout> | 0;
  /** Key whose build last failed (not retried for RETRY_FAILED_MS, e.g. while the pointer moves). */
  failedKey: string | null;
  failedAt: number;
  /** Quick looks it got since the hand began, where many layers take turns. */
  looks: number;
  /** What the workers spent on its last whole build (ms, 0 = unknown): without the time it stood in their queue. */
  work: number;
}

const RETRY_FAILED_MS = 2000;
/** So long the pieces of a card may outlive its pictures while the next one is opened. */
const LEAVING_MS = 3000;
/** Cut pieces kept per layer: the one in use and the one before. */
const CUTS_PER_LAYER = 2;

/** Debug timeline of one layer build (LayerBuilder.timings). */
export interface BuildTiming {
  layerId: string;
  preview: boolean;
  /** 'worker' | 'main' | 'main-fallback' | 'cancelled' | 'failed' */
  path: string;
  /** performance.now() when the build started. */
  start: number;
  /** Source generation on the main thread (ms). */
  sourcesMs: number;
  /** Cut + rasterize wall time (ms). */
  piecesMs: number;
  /** Sum of worker job times (ms). */
  workerMs: number;
  totalMs: number;
  pieces: number;
}

export interface BuilderStatus {
  /** Layers waiting for (or running) a build. */
  building: number;
  /** Duration of the last finished full layer build (ms). */
  lastBuildMs?: number;
}

export interface BuilderOptions {
  /** Build in the piece workers when available (default true). */
  workers?: boolean;
  /** Overrides of RAPID_MS / IDLE_MS / PREVIEW_MIN_MS (tests). */
  rapidMs?: number;
  idleMs?: number;
  previewMinMs?: number;
  /** Coarse quick looks before a full build (default true). */
  quickLooks?: boolean;
  /** Worn corners in short slices, so that the page can answer meanwhile (default false: at once). */
  inSlices?: boolean;
  /** Layers made anew at once (default: one more than there are piece workers; without workers no limit, they go one by one anyway). */
  atOnce?: number;
  /** Bytes of earlier builds to keep for undo and redo (default 0: none; see keepPast). */
  pastBytes?: number;
}

const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function makeWant(key: string, project: Project, layer: Layer): Want {
  let resolve!: (b: BuiltLayer | null) => void;
  const promise = new Promise<BuiltLayer | null>((r) => (resolve = r));
  return { key, project, layer, promise, resolve };
}

/** `from`'s waiters get whatever `into` resolves with. */
function chain(from: Want, into: Want): void {
  if (from === into) return;
  void into.promise.then(from.resolve);
}

/** The letters of a word as they were cut last, by what each was cut from (sourceSign.ts). */
type Letters = Map<string, { piece: BuiltPiece; worn?: WornParts | null }>;

/** Holds the pieces of a card that is only asked about yet (project/openAhead.ts): the others take them from it. */
let ahead: LayerBuilder | null = null;
export function setAhead(b: LayerBuilder | null): void {
  ahead = b;
}

/** A build given away by the builder that made it, with what it knows of it. */
interface Given {
  built: BuiltLayer;
  ms: number;
  cut: BuiltLayer | null;
}

/**
 * The cut of a build whose pieces are as they were cut, or nearly: it is the build's own pictures and costs nothing to keep with it. (Kept beside it and counted
 * like the others, those of a full card did not fit: nearly every piece was cut again when it burnt.)
 */
const own = new WeakMap<BuiltLayer, { key: string; cut: BuiltLayer }>();
const holds = (built: BuiltLayer, cut: BuiltLayer): boolean => {
  const has = new Set<unknown>(built.pieces.flatMap((p) => [p.fields, p.albedo.data]));
  return cut.pieces.every((p) => has.has(p.fields) && has.has(p.albedo.data));
};

export class LayerBuilder {
  private done = new Map<string, Done>();
  private past: PastBuilds;
  /** Pieces as cut, before burn, holes, creases and the like: a change to only those does not cut again. */
  private cuts: PastBuilds;
  /** The letters of every text layer's last full build: a change to one of them does not cut the others again. */
  private letters = new Map<string, Letters>();
  /** The same letters as they lie on the card, for a first look at a word that only moved apart (movedLetters.ts). */
  private words = new Map<string, CutWord>();
  private states = new Map<string, LayerState>();
  private listeners = new Set<Listener>();
  private statusListeners = new Set<(s: BuilderStatus) => void>();
  private generation = 0;
  private lastBuildMs: number | undefined;
  private lastEmitted = -1;
  private useWorkers: boolean;
  /** Debug: timelines of the most recent builds (newest last). */
  readonly timings: BuildTiming[] = [];
  private rapidMs: number;
  private idleMs: number;
  private previewMinMs: number;
  private quickLooks: boolean;
  private inSlices: boolean;
  /**
   * Active user input (Engine: true while a pointer is down, e.g. a slider or handle drag, and
   * shortly after a key press, e.g. typing lettering). Burst previews only run then: programmatic
   * bursts (a style switch followed by the lettering restyle and its width fit, 2-3 states within
   * ~100 ms) must build the final state at full scale right away instead of previewing intermediate
   * states. null = unknown (tests, no DOM): bursts alone decide.
   */
  private gesture: boolean | null = null;
  /** Layers on screen that wait for their turn to be made anew. */
  private readonly line = new Set<string>();
  private turning = false;
  private restTimer: ReturnType<typeof setTimeout> | 0 = 0;
  private readonly atOnce: number | undefined;
  /** How much of the screen a layer takes, for whose turn it is; 0: it is out of sight. The Engine sets this. */
  inSight: ((layer: Layer) => number) | null = null;

  constructor(opts: BuilderOptions = {}) {
    this.useWorkers = opts.workers ?? true;
    this.rapidMs = opts.rapidMs ?? RAPID_MS;
    this.idleMs = opts.idleMs ?? IDLE_MS;
    this.previewMinMs = opts.previewMinMs ?? PREVIEW_MIN_MS;
    this.quickLooks = opts.quickLooks ?? true;
    this.inSlices = opts.inSlices ?? false;
    this.atOnce = opts.atOnce;
    this.past = new PastBuilds(opts.pastBytes ?? 0);
    this.cuts = new PastBuilds((opts.pastBytes ?? 0) / 2, CUTS_PER_LAYER);
  }

  /** Keeps up to this many bytes of earlier builds (pastBuilds.ts). The card on screen does; one-off engines do not. */
  keepPast(bytes: number): void {
    this.past = new PastBuilds(bytes);
    this.cuts = new PastBuilds(bytes / 2, CUTS_PER_LAYER);
  }

  /** An earlier build that no longer is the layer's current one. */
  private retire(id: string, d: Done | undefined): void {
    if (d && !d.preview) this.past.put(id, d.key, d.built);
  }

  /** Puts an earlier build of exactly this state back as the layer's current one. */
  private recall(id: string, key: string): void {
    const d = this.done.get(id);
    if (d && d.key === key && !d.preview) return;
    const built = this.past.take(id, key);
    if (!built) return;
    this.retire(id, d);
    this.done.set(id, { key, built, gen: ++this.generation, preview: false });
    // (as after a build: the listeners hear it later, not inside the caller's ensure)
    queueMicrotask(() => {
      if (this.done.get(id)?.built === built) this.listeners.forEach((f) => f(id, built));
    });
  }

  /** The pieces of this layer as cut, where they are still there. */
  private cutFor(id: string, cutKey: string): BuiltLayer | null {
    const d = this.done.get(id), mine = d && own.get(d.built);
    return mine?.key === cutKey ? mine.cut : this.cuts.get(id, cutKey);
  }

  /** The finished full build of exactly this state, once: it belongs to who takes it. */
  private give(id: string, key: string, cutKey: string): Given | null {
    const d = this.done.get(id);
    if (!d || d.key !== key || d.preview) return null;
    this.done.delete(id);
    const ms = this.states.get(id)?.fullMs ?? 0;
    this.states.delete(id);
    return { built: d.built, ms, cut: this.cuts.take(id, cutKey) };
  }

  /** The same for one that is still being made (null: it is not, or it comes to nothing). */
  private giveSoon(id: string, key: string, cutKey: string): Promise<Given | null> | null {
    const want = this.states.get(id)?.running?.want;
    return want?.key === key ? want.promise.then(() => this.give(id, key, cutKey)) : null;
  }

  /**
   * Another builder whose builds are used here too, where the key is the same (so it is the same build): the small pictures of the pages and of the
   * history cut and held every piece of the card on screen a second time. It uses what is finished here in turn, and never waits for it.
   */
  private lender: LayerBuilder | null = null;
  private readonly borrowers = new Set<LayerBuilder>();
  /** null: no more. */
  borrowFrom(lender: LayerBuilder | null): void {
    this.lender?.borrowers.delete(this);
    this.lender = lender;
    lender?.borrowers.add(this);
  }
  /** The finished build of exactly this state that another builder has, and how long it took. */
  private twin(id: string, key: string): { built: BuiltLayer; ms: number } | null {
    for (const o of this.lender ? [this.lender] : this.borrowers) {
      const d = o.done.get(id), built = d && d.key === key && !d.preview ? d.built : o === this.lender ? o.past.get(id, key) : null;
      if (built) return { built, ms: o.states.get(id)?.fullMs ?? 0 };
    }
    return null;
  }
  private borrow(id: string, key: string): void {
    if (!this.lender && !this.borrowers.size) return;
    const had = this.done.get(id);
    if (had && had.key === key && !had.preview) return;
    const t = this.twin(id, key);
    if (!t) return;
    this.retire(id, had);
    this.done.set(id, { key, built: t.built, gen: ++this.generation, preview: false });
    // (what it took: a layer slow to build gets quick looks while it is dragged)
    if (t.ms) this.stateOf(id).fullMs = t.ms;
    queueMicrotask(() => {
      if (this.done.get(id)?.built === t.built) this.listeners.forEach((f) => f(id, t.built));
    });
  }

  /** (asked by who borrows) The build of exactly this state once it is there, if it is being made here or waits to be; null: not here. */
  private async soon(id: string, key: string): Promise<BuiltLayer | null> {
    const st = this.states.get(id), want = [st?.want, st?.running?.want].find((w) => w?.key === key);
    await want?.promise;
    const d = this.done.get(id);
    return d && d.key === key && !d.preview ? d.built : null;
  }

  /** Takes over what was made ahead of exactly this state. */
  private takeAhead(id: string, project: Project, layer: Layer, key: string): void {
    if (!ahead || ahead === this || this.states.get(id)?.running?.key === key) return;
    const cutKey = cutKeyOf(project, layer), g = ahead.give(id, key, cutKey);
    if (!g) return;
    this.retire(id, this.done.get(id));
    this.done.set(id, { key, built: g.built, gen: ++this.generation, preview: false });
    this.keepGiven(id, cutKey, g);
    // (as after a build: the listeners hear it later, not inside the caller's ensure)
    queueMicrotask(() => {
      if (this.done.get(id)?.built === g.built) this.listeners.forEach((f) => f(id, g.built));
    });
  }

  private keepGiven(id: string, cutKey: string, g: Given): void {
    this.stateOf(id).fullMs = g.ms;
    if (g.cut) this.cuts.put(id, cutKey, g.cut);
  }

  /** The build of a state: taken over if it is being made ahead already, else made. */
  private async made(id: string, w: Want, run: Running): Promise<BuiltLayer> {
    const cutKey = cutKeyOf(w.project, w.layer);
    const lent = await this.lender?.soon(id, w.key);
    if (lent) return lent;
    const g = await (ahead && ahead !== this ? ahead.giveSoon(id, w.key, cutKey) : null);
    if (!g) return this.build(id, w.project, w.layer, w.key, false, run.ctl.signal);
    this.keepGiven(id, cutKey, g);
    run.started = nowMs() - g.ms; // (what it took: a layer slow to build gets quick looks while it is dragged)
    return g.built;
  }

  /**
   * User input started (true) / ended (false) / unknown (null). On release, layers showing a preview
   * of their latest state get their full build now instead of after the idle delay.
   */
  setGesture(on: boolean | null): void {
    if (on === this.gesture) return;
    this.gesture = on;
    if (on) for (const st of this.states.values()) st.looks = 0;
    if (on !== false) return;
    const many = this.many();
    for (const [id, st] of this.states) {
      // (a quick look at a value passed by would only hold up the whole builds)
      if (many && st.running?.preview && st.want && st.running.key !== st.want.key) this.abort(st);
      else if (!st.timer) continue;
      if (st.timer) clearTimeout(st.timer);
      st.timer = 0;
      this.pump(id);
    }
    this.takeTurns();
  }

  /** How many layers may be made anew at once. */
  private room(): number {
    return this.atOnce ?? (this.useWorkers ? (getPiecePool()?.size ?? Infinity) + 1 : Infinity);
  }

  /** Are more layers to be made than can be worked on at once? */
  private many(): boolean {
    return this.pendingCount() > this.room();
  }

  /** Begins what may be begun of the layers that wait for their turn. Once for all that is asked for in one go (Engine.ensureBuilt). */
  private takeTurns(): void {
    if (this.turning || !this.line.size) return;
    this.turning = true;
    queueMicrotask(() => {
      this.turning = false;
      const room = this.room(), many = this.many(), now = nowMs();
      let running = 0;
      for (const st of this.states.values()) if (st.running) running++;
      const size = new Map<string, number>();
      for (const id of [...this.line]) {
        const st = this.states.get(id);
        if (!st?.want || st.running) this.line.delete(id);
        else size.set(id, many ? (this.inSight?.(st.want.layer) ?? 1) : 1);
      }
      const at = (id: string): LayerState => this.states.get(id)!;
      // (what changes most on the screen for the work it takes: the largest alone kept every worker busy for half a second at first)
      const worth = (id: string): number => size.get(id)! / Math.max(20, at(id).work);
      const order = [...this.line].sort((a, b) => (many && this.gesture ? at(a).looks - at(b).looks : 0) || worth(b) - worth(a));
      let later = false;
      for (const id of order) {
        if (running >= room) return;
        const st = at(id);
        // (out of sight: when the hand rests)
        if (many && this.gesture && !size.get(id) && now - st.lastReq < this.idleMs) {
          later = true;
          continue;
        }
        this.line.delete(id);
        this.pump(id, many);
        if (st.running) running++;
      }
      if (later && !this.restTimer)
        this.restTimer = setTimeout(() => {
          this.restTimer = 0;
          this.takeTurns();
        }, this.idleMs + 1);
    });
  }

  onBuilt(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Called whenever the number of layers waiting for a build changes. */
  onStatus(fn: (s: BuilderStatus) => void): () => void {
    this.statusListeners.add(fn);
    return () => this.statusListeners.delete(fn);
  }

  getStatus(): BuilderStatus {
    return { building: this.pendingCount(), lastBuildMs: this.lastBuildMs };
  }

  /** Use the piece workers (true) or build on the main thread (false). */
  setWorkers(on: boolean): void {
    this.useWorkers = on;
  }

  /** Starts the piece workers early (their modules take a moment to load). */
  warm(): void {
    if (this.useWorkers) getPiecePool()?.warm();
  }

  /** Latest finished build for a layer (may be stale, or a preview, relative to the current layer state). */
  latest(layerId: string): BuiltLayer | undefined {
    return this.done.get(layerId)?.built;
  }

  isUpToDate(project: Project, layer: Layer): boolean {
    const d = this.done.get(layer.id);
    return !!d && !d.preview && d.key === keyOf(...homeOf(project, layer));
  }

  /** Did the last try to make this layer go wrong (a picture that is not there)? Then nothing of it is on its way. */
  failed(layerId: string): boolean {
    return (this.states.get(layerId)?.failedKey ?? null) !== null;
  }

  /** Number of layers waiting for a build (queued, building, or showing only a preview). */
  pendingCount(): number {
    let n = 0;
    for (const st of this.states.values()) if (st.want || st.running) n++;
    return n;
  }

  isBusy(): boolean {
    return this.pendingCount() > 0;
  }

  /**
   * Ensures a full build for the current state is done or underway. Resolves with that build
   * (or a newer one if the layer changed again meanwhile; null if the build failed).
   */
  ensure(project: Project, layer: Layer): Promise<BuiltLayer | null> {
    if (!isBuiltLayer(layer)) return Promise.resolve(null);
    [project, layer] = homeOf(project, layer);
    const key = keyOf(project, layer);
    const st = this.stateOf(layer.id);
    if (st.target !== key) {
      const t = nowMs();
      st.burst = st.target !== null && t - st.lastReq < this.rapidMs ? st.burst + 1 : 1;
      st.lastReq = t;
      st.target = key;
      // a side preview of a state that is no longer wanted would only hold up a worker
      if (st.side && st.side.key !== key) {
        st.side.ctl.abort();
        st.side = null;
      }
    }
    this.recall(layer.id, key);
    this.borrow(layer.id, key);
    this.takeAhead(layer.id, project, layer, key);
    const d = this.done.get(layer.id);
    if (d && d.key === key && !d.preview) {
      // already built (e.g. undo back to it): anything queued for another state is obsolete
      if (st.want) {
        const w = st.want;
        st.want = null;
        w.resolve(d.built);
      }
      if (st.running && st.running.key !== key) this.abort(st);
      this.emitStatus();
      return Promise.resolve(d.built);
    }
    if (st.failedKey === key && nowMs() - st.failedAt < RETRY_FAILED_MS) return Promise.resolve(null);
    if (st.want && st.want.key === key) return st.want.promise;
    const r = st.running;
    if (r && !r.preview && r.key === key && r.want) {
      // back to the state that is being built: a queued newer state is obsolete
      if (st.want) {
        const w = st.want;
        st.want = null;
        chain(w, r.want);
      }
      if (st.timer) {
        clearTimeout(st.timer);
        st.timer = 0;
      }
      this.emitStatus();
      return r.want.promise;
    }
    const want = makeWant(key, project, layer);
    if (st.want) chain(st.want, want);
    st.want = want;
    if (st.running && st.running.key !== key) this.supersede(st);
    this.pump(layer.id);
    this.emitStatus();
    return want.promise;
  }

  /** Drop cache entries (and cancel builds) of layers that no longer exist. */
  prune(layerIds: Set<string>): void {
    for (const [id, d] of [...this.done]) {
      if (layerIds.has(id)) continue;
      this.retire(id, d);
      this.done.delete(id);
    }
    for (const id of [...this.letters.keys()]) if (!layerIds.has(id)) this.letters.delete(id);
    for (const id of [...this.words.keys()]) if (!layerIds.has(id)) this.words.delete(id);
    for (const id of [...this.line]) if (!layerIds.has(id)) this.line.delete(id);
    for (const [id, st] of [...this.states]) {
      if (layerIds.has(id)) continue;
      this.abort(st);
      st.side?.ctl.abort();
      st.side = null;
      if (st.want) st.want.resolve(null);
      if (st.timer) clearTimeout(st.timer);
      this.states.delete(id);
    }
    this.takeTurns();
    this.emitStatus();
  }

  clear(): void {
    this.line.clear();
    if (this.restTimer) clearTimeout(this.restTimer);
    this.restTimer = 0;
    for (const st of this.states.values()) {
      this.abort(st);
      st.side?.ctl.abort();
      st.side = null;
      if (st.want) st.want.resolve(null);
      if (st.timer) clearTimeout(st.timer);
    }
    this.states.clear();
    this.done.clear();
    this.past.clear();
    this.cuts.clear();
    this.letters.clear();
    this.words.clear();
    this.emitStatus();
  }

  // -------------------------------------------------------------------------------------------

  private stateOf(id: string): LayerState {
    let st = this.states.get(id);
    if (!st) {
      st = { target: null, want: null, running: null, side: null, lastReq: 0, burst: 0, fullMs: 0, timer: 0, failedKey: null, failedAt: 0, looks: 0, work: 0 };
      this.states.set(id, st);
    }
    return st;
  }

  /** A newer state was requested while a build runs. */
  private supersede(st: LayerState): void {
    const r = st.running;
    if (!r) return;
    // previews are cheap: let them finish (latest wins afterwards)
    if (r.preview) return;
    // light layers edited in a burst: coalesce instead of cancelling (no starvation; where many take turns the others wait for its place)
    if (!this.many() && st.burst >= 2 && st.fullMs < this.previewMinMs) return;
    this.abort(st);
  }

  /** Cancels the running build (its waiters move to the current want). */
  private abort(st: LayerState): void {
    const r = st.running;
    if (!r) return;
    r.ctl.abort();
    st.running = null;
    this.takeTurns(); // (its place is free)
    if (r.want) {
      if (st.want) chain(r.want, st.want);
      else {
        const d = this.done.get(this.idOf(st));
        r.want.resolve(d?.built ?? null);
      }
    }
  }

  private idOf(st: LayerState): string {
    for (const [id, s] of this.states) if (s === st) return id;
    return '';
  }

  /** Starts the next build of a layer if nothing runs. `turn`: it is this layer's turn (takeTurns), and whether many wait for theirs. */
  private pump(id: string, turn?: boolean): void {
    const st = this.states.get(id);
    if (!st || st.running || !st.want) return;
    if (st.timer) {
      clearTimeout(st.timer);
      st.timer = 0;
    }
    const w = st.want;
    const d = this.done.get(id);
    if (d && d.key === w.key && !d.preview) {
      st.want = null;
      w.resolve(d.built);
      this.emitStatus();
      return;
    }
    // (a new layer has nothing on the screen yet: it is made at once)
    if (d && turn === undefined) {
      this.line.add(id);
      return this.takeTurns();
    }
    const t = nowMs();
    // (with many to be made each waits for the others, however light it is)
    const many = !!turn && w.layer.kind !== 'craft';
    const heavy = many || (st.fullMs > 0 && st.fullMs >= this.previewMinMs);
    const sinceReq = t - st.lastReq;
    // a burst of edits by the user (slider / handle drag, typing); see `gesture`
    const dragging = (st.burst >= 2 || (many && this.gesture === true)) && sinceReq < this.rapidMs && this.gesture !== false;
    if (d && heavy && dragging && !(d.preview && d.key === w.key)) {
      st.looks++;
      this.start(id, st, w, true);
      return;
    }
    if (d && heavy && d.preview && sinceReq < this.idleMs && this.gesture !== false) {
      // the newest state is on screen as a preview: full build once the edits pause (or the input ends)
      st.timer = setTimeout(() => {
        st.timer = 0;
        this.pump(id);
      }, this.idleMs - sinceReq + 1);
      return;
    }
    st.want = null;
    this.start(id, st, w, false);
    // A single edit of a heavy layer (not a mass rebuild like a style switch): a half-scale preview
    // runs next to the full build (in another worker, first in the queue) for a quick first look.
    // Decided in a microtask: Engine.setProject ensures every layer synchronously, so only then
    // does pendingCount() tell a lone edit from the first layer of a mass rebuild.
    // (not when a preview is on screen already, e.g. the full build after a slider drag)
    // (a new craft thing has nothing to show meanwhile: it always gets the coarse look, also next to a few others)
    const fresh = !d && w.layer.kind === 'craft';
    if (!this.quickLooks) return;
    // (no quick look where the cut is kept: it would cut anew, and do the steps on this thread twice)
    if ((fresh || (d && (heavy || this.words.has(id)) && !d.preview && !(isPieceLayer(w.layer) && this.cutFor(id, cutKeyOf(w.project, w.layer))))) && !st.side && this.useWorkers && (getPiecePool()?.size ?? 0) >= 2) {
      const run = st.running;
      queueMicrotask(() => {
        if (this.states.get(id) !== st || st.running !== run || st.side || this.pendingCount() > (fresh ? 4 : 1)) return;
        this.start(id, st, w, true, true);
      });
    }
  }

  private start(id: string, st: LayerState, w: Want, preview: boolean, side = false): void {
    const gen = ++this.generation;
    const ctl = new AbortController();
    const run: Running = { key: w.key, preview, gen, ctl, want: preview ? null : w, started: nowMs() };
    if (side) st.side = run;
    else st.running = run;
    (preview || (!ahead && !this.lender) ? this.build(id, w.project, w.layer, w.key, preview, ctl.signal) : this.made(id, w, run)).then(
      (built) => this.finish(id, st, run, built, null),
      (err) => this.finish(id, st, run, null, err),
    );
  }

  private finish(id: string, st: LayerState, run: Running, built: BuiltLayer | null, err: unknown): void {
    if (st.side === run) st.side = null;
    const current = this.states.get(id) === st && st.running === run;
    if (current) st.running = null;
    const cancelled = err instanceof BuildCancelledError || run.ctl.signal.aborted;
    // (both made it at the same time: one of the two is kept)
    if (built && !run.preview && !cancelled) built = this.twin(id, run.key)?.built ?? built;
    if (built && !cancelled && this.states.get(id) === st) {
      const d = this.done.get(id);
      const isTarget = run.key === st.target;
      // a full build of the target always wins; a preview never replaces a full build of the same
      // state; a stale build is shown only if what's on screen is older still (intermediate states
      // of a drag)
      const install = isTarget ? !(run.preview && d && !d.preview && d.key === run.key) : !d || (d.key !== st.target && d.gen < run.gen);
      if (install) {
        if (d && d.key !== run.key) this.retire(id, d);
        this.done.set(id, { key: run.key, built, gen: run.gen, preview: run.preview });
        this.listeners.forEach((f) => f(id, built));
      }
      if (!run.preview) {
        const ms = nowMs() - run.started;
        st.fullMs = ms;
        this.lastBuildMs = ms;
        st.failedKey = null;
      }
    } else if (err && !cancelled) {
      const tell = (): void => console.error('build failed', id, err);
      // (another card is being opened and has taken the pictures of this one away under its pieces: they go in a moment. A piece that is
      // still wanted after that really lacks its picture)
      if (err instanceof AssetMissing) setTimeout(() => { if (this.states.get(id) === st && st.failedKey === run.key) tell(); }, LEAVING_MS);
      else tell();
      if (!run.preview) {
        st.failedKey = run.key;
        st.failedAt = nowMs();
      } else st.fullMs = 0; // no more previews for this layer until a full build succeeds
    }
    if (run.want && !cancelled) {
      // full build finished (or failed): its waiters get it, or a newer build if one is queued
      if (built) run.want.resolve(built);
      else if (st.want && st.want.key !== run.key) chain(run.want, st.want);
      else run.want.resolve(null);
    }
    if (st.want && st.failedKey === st.want.key) {
      const w = st.want;
      st.want = null;
      w.resolve(null);
    }
    if (current) this.pump(id);
    this.takeTurns();
    this.emitStatus();
  }

  private emitStatus(): void {
    const n = this.pendingCount();
    if (n === this.lastEmitted) return;
    this.lastEmitted = n;
    const s = this.getStatus();
    this.statusListeners.forEach((f) => f(s));
  }

  private async build(id: string, project: Project, layer: Layer, key: string, preview: boolean, signal: AbortSignal): Promise<BuiltLayer> {
    const t0 = nowMs();
    const timing: BuildTiming = { layerId: id, preview, path: 'cancelled', start: t0, sourcesMs: 0, piecesMs: 0, workerMs: 0, totalMs: 0, pieces: 0 };
    this.timings.push(timing);
    if (this.timings.length > 64) this.timings.shift();
    // one layer per task: source generation (fonts, masks) of many layers must not add up to one long task
    // (a first look is for a hand that is at work now: its keys would hold this back otherwise)
    await yieldToMain();
    if (signal.aborted) throw new BuildCancelledError();
    const t1 = nowMs();
    const style = getStyle(project.styleId);
    const look = resolveLook(project, layer, style);
    const mat = this.useWorkers && look.paper.type === 'felt' ? feltSoon() : null;
    const full = buildScaleFor(layer);
    const post = layer.kind === 'craft' && layer.craft === 'post';
    const factor = !preview ? (post ? POST_FACTOR : layer.kind === 'craft' && layer.mend ? mendFactor(project.canvas.widthPx * full, project.canvas.heightPx * full, pxPerMm(project.canvas.dpi) * full) : 1) : layer.kind === 'craft' ? CRAFT_PREVIEW_FACTOR : PREVIEW_FACTOR;
    const buildScale = full * factor;
    const canvasPxPerMm = pxPerMm(project.canvas.dpi);
    /** What fire did to the layer is worked out beside the page too. */
    const byWorkers = { signal, pool: this.useWorkers ? getPiecePool() : null, priority: preview ? 1 : 0 };
    if (layer.kind === 'craft') {
      const spec = craftSpec(project, layer, buildScale);
      const t = nowMs();
      const { sprite, path } = await buildCraft(spec, canvasPxPerMm * buildScale, factor, this.useWorkers ? getPiecePool() : null, signal, preview ? 1 : 0);
      Object.assign(timing, { path, piecesMs: nowMs() - t, totalMs: nowMs() - t0 });
      let craft = sprite;
      // (a ball and a tinsel stem have the fire in them already: craftSpec)
      if (layer.burn && !spec.fire) {
        const { burnSpriteSoon } = await import('../burn/ask');
        const bpmm = preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm;
        craft = await burnSpriteSoon(sprite, { map: layer.burn, buildScale, pxPerMm: bpmm, tag: '' }, layer.craft === 'cotton' || layer.craft === 'yarn' || layer.craft === 'thread' || layer.craft === 'pins' || layer.craft === 'pompom', byWorkers);
      }
      if (layer.spill) {
        const { spillSprite } = await import('./spillPiece');
        craft = spillSprite(craft, { map: layer.spill, buildScale, pxPerMm: preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm, tag: '' });
      }
      if (layer.pokes) craft = (await import('./pokePiece')).pokeSprite(craft, { pokes: layer.pokes, buildScale, pxPerMm: canvasPxPerMm, tag: '' });
      return { layerId: layer.id, buildScale, pieces: [], craft, version: `:${hashString(key)}${preview ? ':lo' : ''}`, preview: preview || undefined };
    }
    const ctx: SourceContext = { project, style, pxPerMm: canvasPxPerMm, buildScale, look };
    // with only what is put on the pieces changed (burn, spill, holes, creases), the kept cut is used
    const cutKey = cutKeyOf(project, layer);
    const cut = preview ? null : this.cutFor(id, cutKey);
    const worn = layerWornChance(project, layer, look);
    /** What the workers made of the last step (below) already. */
    const corners = new Map<BuiltPiece, WornParts | null>();
    let pieces: BuiltPiece[], fresh = cut;
    let laid: LaidWord | null = null;
    const { pool } = byWorkers;
    if (preview && lettersGoAlone(layer, look)) {
      const moved = await this.movedWord(id, project, layer, key, { ...ctx, buildScale: full }, worn, byWorkers, timing);
      if (moved) return Object.assign(timing, { totalMs: nowMs() - t0 }), moved;
    }
    let t2 = nowMs();
    const stats: BuildPiecesStats = { path: 'kept', workerMs: 0 };
    if (cut) {
      pieces = cut.pieces.map((p) => ({ ...p }));
      timing.sourcesMs = t2 - t1;
    } else {
      let sources: PieceSource[] = [];
      if (layer.kind === 'image') sources = await imageSources(layer, ctx);
      else if (layer.kind === 'text' && !layer.written) {
        laid = await layWord(layer, ctx);
        sources = await sliced(laid.sources(), signal, SOON);
      }
      else if (layer.kind === 'shape') sources = await shapeSources(layer, ctx);
      // the colour of the sheet each piece was cut from (a die-cut sticker is printed in a factory: it keeps its own)
      if (!('sticker' in layer && layer.sticker)) for (const s of sources) s.fill = onItsSheet(project, s);
      for (const s of sources) s.layerId = layer.id;
      const setGrain = layerCutGrain(layer);
      if (setGrain !== undefined) for (const s of sources) s.grainAngle = setGrain;
      const oneGrain = !!look.paper.oneGrain;
      // die-cut sticker (image / shape layers): the main piece gets the machine-clean sticker outline and its printed border
      if ((layer.kind === 'image' || layer.kind === 'shape') && layer.sticker && sources.length) {
        const k = Math.max(0, sources.findIndex((s) => s.key === 'main'));
        sources[k] = applySticker(sources[k], layer.sticker, preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm);
      } else if (layer.kind === 'text' && layer.sticker && sources.length) {
        // lettering: every letter (keys g<N> / g<N>.<part>) is its own die-cut sticker; letter backings (b<N>) stay as they are
        const pxmm = preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm;
        const st = layer.sticker;
        sources = sources.map((s) => (/^g\d/.test(s.key) ? applySticker(s, st, pxmm) : s));
      }
      // (after the sticker step: the sources are as the cut will get them)
      const grains = oneGrain ? joinGrain(sources) : null;
      if (signal.aborted) throw new BuildCancelledError();
      // (the workers do the last steps too, where no step below comes in between and the pieces are drawn at all)
      const straight = !(layer.fromDesk || layer.spill || layer.burn || layer.pokes || layer.pinches || layer.reverse || sources.some((s) => s.look.paper.vinyl !== undefined));
      if (pool) await registerLayerImages(layer);
      t2 = nowMs();
      timing.sourcesMs = t2 - t1;
      const group = sources.some((s) => s.look.glue.type === 'tape-corners');
      const last = straight ? { worn, pressed: pressedCorners(layer), pxPerMm: preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm, shade: { pxPerMm: canvasPxPerMm, buildScale } } : null;
      // (letters whose glue goes by the letters beside them are cut together)
      const word = layer.kind === 'text' && !preview && !group && sources.length > 1 && new Set(sources.map((s) => s.key)).size === sources.length;
      const how = JSON.stringify([canvasPxPerMm, last]), signs = word ? sources.map((s) => sourceSign(s, how)) : null, had = signs ? this.letters.get(id) : undefined;
      const same = (i: number) => (signs?.[i] ? had?.get(signs[i]!) : undefined);
      const cutNow = await buildPieces(
        had ? sources.filter((_, i) => !same(i)) : sources,
        {
          // physical sizes in build px: a preview has half as many build px per mm
          pxPerMm: preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm,
          group,
          signal,
          pool,
          priority: preview ? 1 : 0,
          ...(last ? { last: { ...last, corners } } : {}),
        },
        stats,
      );
      pieces = cutNow;
      if (signs) {
        const now: Letters = new Map(), byKey = new Map(cutNow.map((p) => [p.key, p]));
        pieces = sources.flatMap((s, i) => {
          const old = same(i), piece = old ? { ...old.piece } : byKey.get(s.key);
          if (!piece) return [];
          if (old && old.worn !== undefined) corners.set(piece, old.worn);
          if (signs[i]) now.set(signs[i]!, { piece: { ...piece }, worn: corners.get(piece) });
          return [piece];
        });
        if (!signal.aborted) this.letters.set(id, now);
      }
      if (setGrain !== undefined) for (const p of pieces) p.grainAngle = setGrain;
      else if (grains) for (const p of pieces) p.grainAngle = grains.get(p.key);
      // (copies: the steps below put others in their places, they never write into these)
      if (!preview) fresh = { layerId: id, buildScale, version: '', pieces: pieces.map((p) => ({ ...p })) };
      // (the steps below take long then, and may be given up)
      if (fresh && (layer.burn || layer.spill || layer.fromDesk || layer.pokes || layer.pinches)) this.cuts.put(id, cutKey, fresh);
    }
    // a sticker pressed on: its rim, and air under it where the hand was clumsy (build/stickerPiece.ts)
    if (pieces.some((p) => p.look.paper.vinyl !== undefined)) {
      const { pressedStickers } = await import('./stickerPiece');
      pieces.splice(0, pieces.length, ...pressedStickers(pieces, preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm));
    }
    // handwriting is ink, not cut pieces (build/written.ts)
    if (layer.kind === 'text' && layer.written) {
      const inkPx = preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm;
      if (layer.written.strokes) pieces.push(...(await buildDrawn(project, layer, layer.written.strokes, ctx, inkPx)));
      else pieces.push(await buildWritten(project, layer, ctx, inkPx, hashString(key)));
    }
    // fetched back from the desk (build/keptPiece.ts, loaded only for such a layer): before stains and burns, which lie on it
    const kept = layer.fromDesk;
    if (kept && (kept.text === undefined || (layer.kind === 'text' && layer.text === kept.text))) {
      const kpmm = preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm;
      pieces.splice(0, pieces.length, ...(await keptBeside(pieces, { map: kept, buildScale, pxPerMm: kpmm, tag: `d${hashString(JSON.stringify(kept))}` }, byWorkers)));
    }
    // what spilt cocoa left on it (build/spillPiece.ts, loaded only for a stained layer)
    if (layer.spill) {
      const { spillPieces } = await import('./spillPiece');
      const spmm = preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm;
      pieces.splice(0, pieces.length, ...spillPieces(pieces, { map: layer.spill, buildScale, pxPerMm: spmm, tag: `s${hashString(layer.spill.data)}` }));
    }
    // what fire left on it (build/burnPiece.ts, by the workers: burn/ask.ts, loaded only for a burnt layer)
    if (layer.burn) {
      const { burnPiecesSoon } = await import('../burn/ask');
      const bpmm = preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm;
      pieces.splice(0, pieces.length, ...(await burnPiecesSoon(pieces, { map: layer.burn, buildScale, pxPerMm: bpmm, tag: `b${hashString(layer.burn.data)}` }, byWorkers)));
    }
    // holes poked through it (build/pokePiece.ts, loaded only for a layer that has any)
    const poked = layer.pokes && { pokes: layer.pokes, buildScale, pxPerMm: canvasPxPerMm, tag: `h${hashString(JSON.stringify(layer.pokes))}` };
    // (in steps, also where nothing else is: an old card brought up to date gets many new holes at once, project/updateCard.ts)
    if (poked) pieces.splice(0, pieces.length, ...(await sliced((await import('./pokePiece')).pokeSteps(pieces, layer, poked), signal, SOON)));
    // a crease or pucker put on it (build/pinchPiece.ts, loaded only for a layer that has one)
    if (layer.pinches) {
      const { pinchPieces } = await import('./pinchPiece');
      pieces.splice(0, pieces.length, ...pinchPieces(pieces, { pinches: layer.pinches, buildScale, pxPerMm: preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm, tag: `p${hashString(JSON.stringify(layer.pinches))}` }));
    }
    // a corner now and then crushed or bent (build/cornerPiece.ts): last, so that what lay on the piece before goes with it
    if (worn) {
      const { cornerSteps, withCorners } = await import('./cornerPiece');
      const steps = cornerSteps(pieces, { pxPerMm: preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm, chance: worn, pressed: pressedCorners(layer) });
      pieces = pieces.every((p) => corners.has(p)) ? pieces.map((p) => withCorners(p, corners.get(p)!)) : this.inSlices || layer.burn ? await sliced(steps, signal) : finish(steps);
    }
    // needle and thread round the edge (or the holes it left): loaded only for such a piece
    let seam: import('../craftbox/canvas').Sprite | undefined;
    if (look.glue.type === 'stitched' || layer.pricked) {
      const { seamSpec } = await import('../craftbox/sewn');
      const spec = seamSpec(look, layer.seed, pieces, canvasPxPerMm * buildScale, look.glue.type !== 'stitched', layer.reverse);
      if (spec) seam = (await buildCraft(spec, canvasPxPerMm * buildScale, factor, pool, signal, preview ? 1 : 0)).sprite;
    // (cotton thread burns with the paper it lies on)
    if (seam && layer.burn) seam = await (await import('../burn/ask')).burnSpriteSoon(seam, { map: layer.burn, buildScale, pxPerMm: preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm, tag: '' }, true, byWorkers);
    if (seam && poked) seam = (await import('./pokePiece')).pokeSprite(seam, poked);
    }
    const t3 = nowMs();
    await mat;
    Object.assign(timing, { path: stats.path, piecesMs: t3 - t2, workerMs: stats.workerMs, totalMs: t3 - t0, pieces: pieces.length });
    const of = this.states.get(id);
    if (of && !preview && stats.workerMs) of.work = stats.workerMs;
    // (the map of a shadow is good only for the fields it was made from; kept past that, it held those too: 400 MB on a full card that burnt)
    pieces = pieces.map((p) => { if (!p.shade || p.shade.of === p.fields) return p; const { shade: _, ...rest } = p; return rest; });
    if (!preview && !signal.aborted) {
      const word = laid && lettersGoAlone(layer, look) ? cutWord(buildKey(project, sameHand(layer)), laid.places, laid.cap, pieces) : null;
      if (word) this.words.set(id, word);
      // (the same cut with something else put on it: its letters are as they were)
      else if (!cut) this.words.delete(id);
    }
    // (seen from behind there is no piece, only its thread)
    const made: BuiltLayer = { layerId: layer.id, buildScale, pieces: layer.reverse ? (layer.kind === 'text' && layer.written ? pieces.map((p) => (p.ink ? fromBehind(p, project.background.paper) : p)) : []) : pieces, ...(seam ? { seam } : {}), version: `${layer.id}:${hashString(key)}${preview ? ':lo' : ''}`, preview: preview || undefined };
    if (fresh && holds(made, fresh)) own.set(made, { key: cutKey, cut: fresh }), this.cuts.take(id, cutKey);
    else if (fresh && !signal.aborted) this.cuts.put(id, cutKey, fresh);
    return made;
  }

  /** A first look at a word whose letters were all cut before, or nearly all: those where they stand now, and the few new ones cut. null: it needs more than that. */
  private async movedWord(id: string, project: Project, layer: TextLayer, key: string, ctx: SourceContext, worn: number, by: { signal: AbortSignal; pool: PieceWorkerPool | null; priority: number }, timing: BuildTiming): Promise<BuiltLayer | null> {
    const word = this.words.get(id);
    if (!word || word.of !== buildKey(project, sameHand(layer))) return null;
    const { places, cap, sources } = await layWord(layer, ctx), fresh = newLetters(word, places, cap);
    if (by.signal.aborted) throw new BuildCancelledError();
    if (!fresh) return null;
    const t = nowMs(), corners = new Map<BuiltPiece, WornParts | null>(), stats: BuildPiecesStats = { path: 'kept', workerMs: 0 }, pxmm = ctx.pxPerMm;
    if (fresh.length) {
      const grain = layerCutGrain(layer), src = finish(sources(new Set(fresh.map((p) => p.index))));
      for (const s of src) Object.assign(s, { fill: onItsSheet(project, s), layerId: layer.id, ...(grain !== undefined ? { grainAngle: grain } : {}) });
      const grains = grain === undefined && resolveLook(project, layer).paper.oneGrain ? joinGrain(src) : null;
      const made = await buildPieces(src, { pxPerMm: pxmm, group: false, ...by, last: { worn, pxPerMm: pxmm, shade: { pxPerMm: pxmm, buildScale: ctx.buildScale }, corners } }, stats);
      const { withCorners } = await import('./cornerPiece');
      const cut = cutWord(word.of, fresh, cap, made.map((p) => {
        const c = corners.get(p), q = c === undefined ? p : withCorners(p, c);
        if (grain !== undefined || grains) q.grainAngle = grain ?? grains!.get(p.key);
        return q;
      }));
      if (by.signal.aborted) throw new BuildCancelledError();
      if (!cut) return null;
      // (the next key finds them there; the whole word takes their place when it is cut)
      for (const [sign, l] of cut.letters) word.letters.set(sign, l);
    }
    Object.assign(timing, { path: stats.path, piecesMs: nowMs() - t, workerMs: stats.workerMs, pieces: fresh.length });
    return { layerId: layer.id, ...wordMoved(word, places, cap, ctx.buildScale), version: `${layer.id}:${hashString(key)}:mv`, preview: true };
  }
}

/** The mat of felt (three/material/feltTile.ts) takes a second or two to work out, once: beside the page, and no piece of it is shown before. */
let felted: Promise<void> | null = null;
const feltSoon = (): Promise<void> =>
  (felted ??= import('../raytrace/photo/heavy').then((m) => m.tilesSoon(['felt'])).catch((e: unknown) => {
    // (the page then makes it itself, when it is first drawn)
    console.warn('[builder] the mat of felt', e);
  }));

/**
 * Picture fills come from asset bitmaps (getAssetBitmap is cached per asset, so the fill's image
 * IS that bitmap): tell the worker pool which file each was decoded from.
 */
async function registerLayerImages(layer: Layer): Promise<void> {
  const id = layer.kind === 'image' ? layer.sourceAssetId : layer.kind === 'shape' && layer.fill.kind === 'image' ? layer.fill.assetId : null;
  if (!id) return;
  try {
    registerImageBlob(await getAssetBitmap(id), getAssetBlob(id));
  } catch {
    /* missing asset: the source generator reports it */
  }
}

export function hashString(s: string): string {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(36);
}
