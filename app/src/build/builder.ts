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
 *  - ensure() / Engine.whenIdle() resolve on FULL builds only (export and the harness never see a preview).
 */
import { AssetMissing } from '../assets/assetStore';
import { handSkill } from '../model/tasks';
import type { BuiltLayer, BuiltPiece, FillSpec, PieceSource, SourceContext } from './types';
import type { Layer, Project } from '../model/types';
import { resolveLook } from '../model/look';
import { makerOf } from '../model/maker';
import { sheetColour } from '../model/pulp';
import { getStyle } from '../model/styles';
import { pxPerMm } from '../model/units';
import { layerWornChance } from '../model/wornCorners';
import { imageBuildScaleCap, imageSources, layerCutGrain } from './imageSources';
import { joinGrain } from './oneGrain';
import { buildDrawn } from './drawn';
import { buildWritten, writtenKey } from './written';
import { letteringSources } from '../fonts/lettering';
import { shapeSources } from './shapes';
import { applySticker } from './stickerSource';
import { craftSpec } from '../craftbox/model';
import { buildCraft, CRAFT_PREVIEW_FACTOR, mendFactor, POST_FACTOR } from '../craftbox/build';
import { BuildCancelledError, buildPieces, yieldToMain, type BuildPiecesStats } from './pieceJobs';
import { IDLE, runInSteps, SOON } from '../util/stepRunner';
import { finish } from '../util/steps';
import { PastBuilds } from './pastBuilds';
import { sourceSign } from './sourceSign';
import { getPiecePool, registerImageBlob } from './worker/pool';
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
  return JSON.stringify([rest, look, buildScaleFor(layer), project.canvas.dpi, project.styleId, light, project.id, ...climb, ...(written ? [written] : []), ...(worn ? [`worn ${worn}`] : [])]);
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

export class LayerBuilder {
  private done = new Map<string, Done>();
  private past: PastBuilds;
  /** Pieces as cut, before burn, holes, creases and the like: a change to only those does not cut again. */
  private cuts: PastBuilds;
  /** The letters of every text layer's last full build: a change to one of them does not cut the others again. */
  private letters = new Map<string, Letters>();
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

  constructor(opts: BuilderOptions = {}) {
    this.useWorkers = opts.workers ?? true;
    this.rapidMs = opts.rapidMs ?? RAPID_MS;
    this.idleMs = opts.idleMs ?? IDLE_MS;
    this.previewMinMs = opts.previewMinMs ?? PREVIEW_MIN_MS;
    this.quickLooks = opts.quickLooks ?? true;
    this.inSlices = opts.inSlices ?? false;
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
    if (on !== false) return;
    for (const [id, st] of this.states) {
      if (!st.timer) continue;
      clearTimeout(st.timer);
      st.timer = 0;
      this.pump(id);
    }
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
    return !!d && !d.preview && d.key === buildKey(project, layer);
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
    const key = buildKey(project, layer);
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
    for (const [id, st] of [...this.states]) {
      if (layerIds.has(id)) continue;
      this.abort(st);
      st.side?.ctl.abort();
      st.side = null;
      if (st.want) st.want.resolve(null);
      if (st.timer) clearTimeout(st.timer);
      this.states.delete(id);
    }
    this.emitStatus();
  }

  clear(): void {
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
    this.emitStatus();
  }

  // -------------------------------------------------------------------------------------------

  private stateOf(id: string): LayerState {
    let st = this.states.get(id);
    if (!st) {
      st = { target: null, want: null, running: null, side: null, lastReq: 0, burst: 0, fullMs: 0, timer: 0, failedKey: null, failedAt: 0 };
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
    // light layers edited in a burst: coalesce instead of cancelling (no starvation)
    if (st.burst >= 2 && st.fullMs < this.previewMinMs) return;
    this.abort(st);
  }

  /** Cancels the running build (its waiters move to the current want). */
  private abort(st: LayerState): void {
    const r = st.running;
    if (!r) return;
    r.ctl.abort();
    st.running = null;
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

  /** Starts the next build of a layer if nothing runs. */
  private pump(id: string): void {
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
    const t = nowMs();
    const heavy = st.fullMs > 0 && st.fullMs >= this.previewMinMs;
    const sinceReq = t - st.lastReq;
    // a burst of edits by the user (slider / handle drag, typing); see `gesture`
    const dragging = st.burst >= 2 && sinceReq < this.rapidMs && this.gesture !== false;
    if (d && heavy && dragging && !(d.preview && d.key === w.key)) {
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
    if ((fresh || (d && heavy && !d.preview && !(isPieceLayer(w.layer) && this.cuts.get(id, cutKeyOf(w.project, w.layer))))) && !st.side && this.useWorkers && (getPiecePool()?.size ?? 0) >= 2) {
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
    (preview || !ahead ? this.build(id, w.project, w.layer, w.key, preview, ctl.signal) : this.made(id, w, run)).then(
      (built) => this.finish(id, st, run, built, null),
      (err) => this.finish(id, st, run, null, err),
    );
  }

  private finish(id: string, st: LayerState, run: Running, built: BuiltLayer | null, err: unknown): void {
    if (st.side === run) st.side = null;
    const current = this.states.get(id) === st && st.running === run;
    if (current) st.running = null;
    const cancelled = err instanceof BuildCancelledError || run.ctl.signal.aborted;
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
    await yieldToMain();
    if (signal.aborted) throw new BuildCancelledError();
    const t1 = nowMs();
    const style = getStyle(project.styleId);
    const look = resolveLook(project, layer, style);
    const full = buildScaleFor(layer);
    const post = layer.kind === 'craft' && layer.craft === 'post';
    const factor = !preview ? (post ? POST_FACTOR : layer.kind === 'craft' && layer.mend ? mendFactor(project.canvas.widthPx * full, project.canvas.heightPx * full, pxPerMm(project.canvas.dpi) * full) : 1) : layer.kind === 'craft' ? CRAFT_PREVIEW_FACTOR : PREVIEW_FACTOR;
    const buildScale = full * factor;
    const canvasPxPerMm = pxPerMm(project.canvas.dpi);
    if (layer.kind === 'craft') {
      const spec = craftSpec(project, layer, buildScale);
      const t = nowMs();
      const { sprite, path } = await buildCraft(spec, canvasPxPerMm * buildScale, factor, this.useWorkers ? getPiecePool() : null, signal, preview ? 1 : 0);
      Object.assign(timing, { path, piecesMs: nowMs() - t, totalMs: nowMs() - t0 });
      let craft = sprite;
      if (layer.burn) {
        const { burnSprite } = await import('./burnPiece');
        const bpmm = preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm;
        craft = burnSprite(sprite, { map: layer.burn, buildScale, pxPerMm: bpmm, tag: '' }, layer.craft === 'cotton' || layer.craft === 'yarn' || layer.craft === 'thread' || layer.craft === 'pins' || layer.craft === 'pompom');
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
    const cut = preview ? null : this.cuts.get(id, cutKey);
    const worn = layerWornChance(project, layer, look);
    /** What the workers made of the last step (below) already. */
    const corners = new Map<BuiltPiece, WornParts | null>();
    let pieces: BuiltPiece[];
    const pool = this.useWorkers ? getPiecePool() : null;
    let t2 = nowMs();
    const stats: BuildPiecesStats = { path: 'kept', workerMs: 0 };
    if (cut) {
      pieces = cut.pieces.map((p) => ({ ...p }));
      timing.sourcesMs = t2 - t1;
    } else {
      let sources: PieceSource[] = [];
      if (layer.kind === 'image') sources = await imageSources(layer, ctx);
      else if (layer.kind === 'text' && !layer.written) sources = await letteringSources(layer, ctx);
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
      const last = straight ? { worn, pxPerMm: preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm, shade: { pxPerMm: canvasPxPerMm, buildScale } } : null;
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
      if (!preview) this.cuts.put(id, cutKey, { layerId: id, buildScale, version: '', pieces: pieces.map((p) => ({ ...p })) });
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
      const { keptPieces } = await import('./keptPiece');
      const kpmm = preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm;
      pieces.splice(0, pieces.length, ...keptPieces(pieces, { map: kept, buildScale, pxPerMm: kpmm, tag: `d${hashString(JSON.stringify(kept))}` }));
    }
    // what spilt cocoa left on it (build/spillPiece.ts, loaded only for a stained layer)
    if (layer.spill) {
      const { spillPieces } = await import('./spillPiece');
      const spmm = preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm;
      pieces.splice(0, pieces.length, ...spillPieces(pieces, { map: layer.spill, buildScale, pxPerMm: spmm, tag: `s${hashString(layer.spill.data)}` }));
    }
    // what fire left on it (build/burnPiece.ts, loaded only for a burnt layer)
    if (layer.burn) {
      const { burnPieces } = await import('./burnPiece');
      const bpmm = preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm;
      pieces.splice(0, pieces.length, ...burnPieces(pieces, { map: layer.burn, buildScale, pxPerMm: bpmm, tag: `b${hashString(layer.burn.data)}` }));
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
      const steps = cornerSteps(pieces, { pxPerMm: preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm, chance: worn });
      pieces = pieces.every((p) => corners.has(p)) ? pieces.map((p) => withCorners(p, corners.get(p)!)) : this.inSlices ? await sliced(steps, signal) : finish(steps);
    }
    // needle and thread round the edge (or the holes it left): loaded only for such a piece
    let seam: import('../craftbox/canvas').Sprite | undefined;
    if (look.glue.type === 'stitched' || layer.pricked) {
      const { seamSpec } = await import('../craftbox/sewn');
      const spec = seamSpec(look, layer.seed, pieces, canvasPxPerMm * buildScale, look.glue.type !== 'stitched', layer.reverse);
      if (spec) seam = (await buildCraft(spec, canvasPxPerMm * buildScale, factor, pool, signal, preview ? 1 : 0)).sprite;
    // (cotton thread burns with the paper it lies on)
    if (seam && layer.burn) seam = (await import('./burnPiece')).burnSprite(seam, { map: layer.burn, buildScale, pxPerMm: preview ? canvasPxPerMm * (buildScale / full) : canvasPxPerMm, tag: '' }, true);
    if (seam && poked) seam = (await import('./pokePiece')).pokeSprite(seam, poked);
    }
    const t3 = nowMs();
    Object.assign(timing, { path: stats.path, piecesMs: t3 - t2, workerMs: stats.workerMs, totalMs: t3 - t0, pieces: pieces.length });
    // (seen from behind there is no piece, only its thread)
    return { layerId: layer.id, buildScale, pieces: layer.reverse ? [] : pieces, ...(seam ? { seam } : {}), version: `${layer.id}:${hashString(key)}${preview ? ':lo' : ''}`, preview: preview || undefined };
  }
}

/** `steps` with pauses for the page; given up when the build is. */
async function sliced<T>(steps: Generator<void, T>, signal: AbortSignal, urgency = IDLE): Promise<T> {
  if (signal.aborted) throw new BuildCancelledError();
  const job = runInSteps(steps, { urgency });
  signal.addEventListener('abort', job.cancel, { once: true });
  const made = await job.done;
  signal.removeEventListener('abort', job.cancel);
  if (made === undefined) throw new BuildCancelledError();
  return made;
}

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
