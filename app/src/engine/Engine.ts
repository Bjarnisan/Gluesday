/**
 * Engine: glue between the store (document), the layer builder (CPU) and the renderer (GPU).
 *  - watches the project, (re)builds changed layers in the background (piece workers)
 *  - renders the card on demand and presents it in the viewport canvas (Render view off: setRenderOn(false) draws the
 *    working view of engine/workingView.ts instead; exports always use the full render)
 *  - hit testing, export
 *  - status (getStatus / onStatus): `warming` from attach until the renderer has compiled its
 *    shader programs (Renderer.warmUp, non-blocking), `building` = layers waiting for a build.
 *    While warming no frames are rendered (a render would force a blocking compile).
 */
import { cardFace, cardFaceKey } from '../build/cardInk';
import { wornFace, wornPiece } from '../build/worn';
import { cardSheetImage } from '../papermill/maps';
import type { GlueLayer, Layer, Project, TapeLayer } from '../model/types';
import type { BuiltLayer } from '../build/types';
import { LayerBuilder, isBuiltLayer, isPieceLayer } from '../build/builder';
import { Practice } from '../build/worker/practice';
import { runInSteps, SOON, type StepJob } from '../util/stepRunner';
import { edgeSoon } from '../build/cardEdgeSoon';
import { ownBuilt, ownLine, ownLineSteps, tapeTear, type OwnEdge, type OwnLine } from '../build/ownTear';
import { riddenInk, settledInk } from '../build/settle';
import { tapeHoles } from '../build/tapeHoles';
import { keptPieces } from '../build/keptPiece';
import { getPiecePool } from '../build/worker/pool';
import { keptFromWire, keptToWire } from '../build/worker/protocol';
import { cardOutline } from '../cut/cardOutline';
import { craftLocalBox, craftRings, hitCraft } from '../craftbox/model';
import { seamLayer } from '../craftbox/seamLayer';
import { backLayers } from '../craftbox/backSide';
import { isPins, punctureLayers } from '../craftbox/pins';
import { burntOver, underChar } from '../burn/layered';
import { fireOf, hasHoles } from '../model/burn';
import { GLKit, type Hand, mat3Apply, mat3Invert, mat3Mul, mat3Rotate, mat3Scale, mat3Translate, type Mat3 } from '../render/glkit';
import { Renderer, type RenderResult, type ViewState } from '../render/Renderer';
import { asCut, asRectangle, canStickOut, reachesEdge, wholeInHand } from '../model/cardShapes';
import { withFire, withHoles } from '../holes/drawn';
import { exportSize, layoutOf, screenRect } from '../render/capture/caps';
import { forFile } from '../render/edgeWarp';
import { sameButPlace } from '../render/heldAbove';
import { firstPictureWaits } from '../project/onItsWay';
import { createGluePass } from '../glue/gluePass';
import type { CandleInput, HandMark, RenderInput, RenderLayer, LightInfo } from '../render/contracts';
import type { Scene3D } from '../three/scene3d/types';
import { FLAME_FPS, STEADY, flameAt, flameMoves, type Flame } from '../candle/flame';
import { candleCode, loadCandle } from '../candle/load';
import { candleOf, inView, isBehind, isWindow, needsCandle } from '../model/candle';
import { prefersReducedMotion } from '../ui/kit/useExit';
import { getStyle } from '../model/styles';
import { groupIndex } from '../model/groups';
import { resolveLook } from '../model/look';
import { getAssetBlob } from '../assets/assetStore';
import { allLayers, asBackSide, creasesDrawn } from '../model/pages';
import { getPaperType } from '../model/papers';
import { pxPerMm } from '../model/units';
import { setPieceOutlineSource } from '../model/peelMarks';
import type { LetterPose } from '../crumple/record';
import { creaseMap, onCreasesReady, startBake, whenCreasesReady } from '../crumple/maps';
import { hotLetGo, hotSimSync, keepSettleLayers, onHotGlueReady } from '../glue/hotSim/cache';
import { drawWhole } from '../render/onItsWay';
import { pageLeaving } from '../render/pageSight';
import { programsLine } from '../render/keptPrograms';
import { log } from '../diag/log';
import { depositCache, isBadDeposit, onGlitterDecoded, startDecode, whenGlitterReady } from '../glitter/deposit/cache';
import { glueLocalBox, hitGlueStrokes, layerScaleXY, strokeOutline, type LocalBox } from './layerGeometry';
import { layerMatrix } from './layerMatrix';
import { tapeOutline, tapePose } from '../glue/tapePose';
import { handsShow } from '../marks/amount';
import { withHands } from '../marks/among';
import type { HandMarks } from '../marks/layers';
import { onPlanned, plannedOf, type Planned } from './planned';
import { layerFootprints, layersOverlap, restsOn, type Footprint, type Placed } from './stacking';
import { isStuckDown } from '../glue/stuckDown';
import { isWorkingView, workingView } from './workingView';
import { DEFAULT_RENDER_MODE, renderModeDef, type Availability, type EngineRenderer, type ExportQuality, type OrbitShot, type RenderModeId, type RenderModeModule, type RenderModeStatus, type RenderProgress, type ScenePose } from './renderModes';
import { onGpuDeviceLost, gpuAlive, redoIfLost, watchGpu } from '../gpu/loss';
import { stir } from '../diag/awake';
import { ChipAwake } from './chipAwake';
import { gpuSlow, isViewScale, nextGpuBusy, targetViewScale, viewScale, wholeScale, type Landing, type ViewMode } from '../render/viewRegion';

/**
 * Layer-local (build px when `built`, else canvas px at scale 1) -> canvas px. The horizontal factor is
 * scale * aspect, the vertical one scale (Transform.aspect), both over the build scale of the pieces; the
 * rotation comes after the stretch, so the stretch follows the layer's own axes.
 */
/** Layers that are drawn and built but are in no list: what shows through from behind, and the holes of pierced pieces. */
function extraLayers(p: Project): Layer[] {
  return [...backLayers(p), ...punctureLayers(p).values()];
}

/** The layers whose pieces a card needs to be drawn (a piece hidden by its group is not built). */
export function layersToBuild(p: Project): Layer[] {
  const gi = groupIndex(p);
  return [...p.layers.filter((l) => gi.visible(l)), ...extraLayers(p)];
}

export { layerMatrix };

/** The card as it is drawn under paper that burnt through with it (burn/layered.ts). Holes from before (no `met`) keep their look. */
function charredUnder(p: Project): Project {
  if (!p.burn) return p;
  const over = burntOver(p);
  // (holes poked through the card are not fire's: only the fire's own map is charred, else every punched hole would get a burnt ring)
  const fire = fireOf(p.burn);
  if (!fire) return p;
  const charred = underChar(fire, over.map((l) => ({ map: l.burn!, matrix: layerMatrix(l, null) })), pxPerMm(p.canvas.dpi));
  const burn = charred === fire ? p.burn : p.burn.pokes ? withFire(p.burn, charred) : charred;
  return burn === p.burn ? p : { ...p, burn };
}

/** A piece that much over what it lies on is held up there, and does not come down beside it (three/scene3d/build.ts RAISED_MM). */
const STANDS_MM = 1;
/** Effective elevation (mm) of a layer above what it rests on. */
export function effectiveElevationMm(project: Project, layer: Layer): number {
  const style = getStyle(project.styleId);
  let e = layer.elevationMm * style.depthScale;
  if (isPieceLayer(layer)) {
    const glue = resolveLook(project, layer, style).glue.type;
    if (glue === 'foam-pads') e += 2.0 * Math.max(0.5, style.depthScale / 2);
    else if (glue === 'hot-glue') e += 0.8;
  }
  return e;
}

/** A layer in the picture on screen: what it shows, and what comes in its place (Engine.forScreen). */
interface OnChip {
  shown: BuiltLayer | null;
  next: BuiltLayer | null;
  job: StepJob<void> | null;
  there: boolean;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface EngineStatus {
  /** The renderer is compiling its shaders (first start); nothing is rendered meanwhile. */
  warming: boolean;
  /** Layers waiting for a (re)build, or built and on their way to the graphics card. */
  building: number;
  /** Duration of the last finished layer build (ms). */
  lastBuildMs?: number;
  /** Something in the picture is drawn without its paper effect while the full piece program compiles. */
  finishing?: boolean;
  /** At a first start: tape or glue that is still being made ready ('piece': a piece that is left out until then). It shows up by itself. */
  coming?: ('tape' | 'glue' | 'piece')[];
  /** The picture is of the card from before: the one of now is being put together (pictureIsCurrent). */
  older?: boolean;
}

/** Glue strokes are hit within half their (scaled) width + this (canvas mm). */
const GLUE_HIT_TOL_MM = 1;
/** Rendering starts anyway if the renderer's warm-up takes longer than this. */
export const WARM_TIMEOUT_MS = 90_000;
/** A key press counts as active editing (builder burst previews) for this long (ms; > key repeat interval). */
const KEY_INPUT_MS = 500;
/** So long after the last input the graphics process is asked nothing yet that can wait (GLKit.hand), ms. */
const HAND_STILL_MS = 500;
/** The same once it has been put off for long: any pause will do, ms. */
const SHORT_PAUSE_MS = 100;
/** A press that moves less far is a click: what it opens is not put off, css px. */
const CLICK_PX = 4;
/**
 * So many pictures may be on their way through the graphics chip when the next one is begun. A chip that needs longer than a screen frame
 * is otherwise given one after another, and what is seen follows the hand by as many pictures as lie in wait.
 */
const MOST_QUEUED = 1;
/** Then it is drawn whether the chip has got there or not, ms (it may be making a program). */
const QUEUED_MS = 1000;
/** Memory for earlier builds of the pieces on screen (undo and redo without cutting again). */
const PAST_BUILD_BYTES = 256e6;
/** [RV5] Quiet time (ms) after the last frame before the renderer's settled-frame stage runs (Renderer.settle). */
const SETTLE_MS = 150;
/** A picture that was mended near tape or glue is drawn whole (Renderer.loose) once the hand has done nothing for so long. */
const REST_MS = 600;
/** ... and nothing it needs is still on its way (Renderer.awaits), but no longer than this: then it comes without. */
const REST_AWAITED_MS = 5000;
/** Texels of pieces new to the screen that one frame takes (Engine.bringIn); about 30 ms of work. */
const BRING_IN_TEXELS = 300_000;
/** Texels of pieces cut anew that go to the graphics card within a frame; more than that goes there between the frames (Engine.forScreen). */
const SWAP_TEXELS = 100_000;
/** A zoom step so long (ms) after the last one stands alone. */
const ZOOM_ALONE_MS = 250;
/** Look animation: re-presents per second = 1000 / this (20 fps). */
const LOOK_TICK_MS = 50;

/** A lost context that is not back after this long gets a new canvas (the browser may refuse the old one for good). */
export const NEW_CANVAS_AFTER_MS = 4_000;
/** Lost twice within this: the card is drawn with the Standard renderer, which needs the least. */
export const LOST_AGAIN_MS = 60_000;

/** Said when another renderer than the standard one lost its graphics card twice. */
export const CONTEXT_FALLBACK_TEXT = 'The graphics card was reset, so your card is drawn with the Standard renderer again.';

type WarmableRenderer = EngineRenderer;

/** How long a layer across a torn card edge must lie still before it is torn where it lies, ms. */
const OWN_EDGE_STILL_MS = 160;

/**
 * Two states of a card that differ only in where pieces lie and how they are turned (a drag): the same keys, and the layers the same
 * but for x, y and rotation. Scale, aspect and flips are built from (buildKey: buildScaleFor, printBorder), so they are not places.
 */
export function placesOnly(a: Project, b: Project): boolean {
  const ka = Object.keys(a), kb = Object.keys(b) as (keyof Project)[];
  if (ka.length !== kb.length || a.layers.length !== b.layers.length) return false;
  for (const k of kb) if (k !== 'layers' && k !== 'updatedAt' && a[k] !== b[k]) return false;
  return b.layers.every((l, i) => {
    const o = a.layers[i];
    if (o === l) return true;
    const kl = Object.keys(l) as (keyof Layer)[];
    return o.id === l.id && Object.keys(o).length === kl.length && kl.every((k) => (k === 'transform' ? sameButPlace(o.transform, l.transform, true) : o[k] === l[k]));
  });
}

export class Engine {
  /** Harness switches: boxStacking = the pre-R2 layer stacking by world bounding boxes (A/B renders only). */
  /** lateLetGo: the build after letting go is asked by the next picture, as before (the negative control of letGo). */
  static debugFlags = { boxStacking: false, mostQueued: MOST_QUEUED, mayDoze: false, lateLetGo: false };
  readonly builder = new LayerBuilder();
  /** [R2] World footprints per build (and its matrix), and the overlap answers between two of them. */
  private fpCache = new WeakMap<BuiltLayer, { mk: string; fp: Footprint[] }>();
  private olCache = new WeakMap<Footprint[], WeakMap<Footprint[], boolean>>();
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private kit: GLKit | null = null;
  private renderer: EngineRenderer | null = null;
  private scenePose: ScenePose | null = null;
  /** The render mode that draws (engine/renderModes.ts), the one being loaded, and why the last switch did not happen. */
  private mode: RenderModeId = DEFAULT_RENDER_MODE;
  private pendingMode: RenderModeId | null = null;
  private modeError: string | null = null;
  private modeToken = 0;
  /** The mode that draws shares programs with the standard renderer (RenderModeModule.beside): they stay on the way back. */
  private besideKit = false;
  /** A renderer warming up beside the one that draws. */
  private preparing: { r: EngineRenderer; stop: () => void } | null = null;
  /** While the WebGL context is lost: the mode that drew (or was being loaded) when it went. */
  private lostIn: RenderModeId | null = null;
  private lostAt = -Infinity;
  /** The last loss came soon after the one before: not the same renderer again. */
  private lostAgain = false;
  private newCanvasTimer: ReturnType<typeof setTimeout> | 0 = 0;
  private deadCanvasListeners = new Set<() => void>();
  private unwatchDevice: (() => void) | null = null;
  private modeListeners = new Set<(s: RenderModeStatus) => void>();
  private lastModeStatus = '';
  private capturePrefetch: false | 'ahead' | 'now' = false;
  /** The glitter tool was used on this engine: a re-attached renderer (lost context) primes the glitter program again. */
  private glitterWanted = false;
  private project: Project | null = null;
  /**
   * Render view (the viewport switch, ui.renderOn): on = the card photographed with the Render tab's lights, room,
   * mood and camera; off = the working view (engine/workingView.ts: plain work light, Clean capture, no table).
   * Viewport frames only: exports, the Export preview and saved-file thumbnails (exportPng) always use the full render.
   */
  private renderOn = true;
  private view: ViewState = { zoom: 0.4, panX: 0, panY: 0, viewportW: 800, viewportH: 600, dpr: 1 };
  private raf = 0;
  private bgImage: { id: string; bmp: ImageBitmap } | null = null;
  private lastResult: RenderResult | null = null;
  private interacting = false;
  /** The pieces a hand holds: whole while it does, on a card that trims too. */
  private inHand: ReadonlySet<string> = new Set();
  /**
   * [W2] The view frame's frame policy (docs/ZOOM_TEXTURES.md 3.2): the zoom of the previous frame (a different zoom
   * now = the zoom glides: a 1/8-octave draft region), the fence placed after the last frame and the smoothed share of
   * frames whose fence was still pending when the next one started (the GPU did not keep up: a drag then renders at
   * max(1, S / 2), or at most 0.5 below S = 1).
   */
  private lastFrameZoom: number | null = null;
  /** [W2b D1] The pan of the previous frame: a different pan at the same zoom = the view is panning (a pan draft, viewRegion.ts). */
  private lastFramePan: [number, number] | null = null;
  private fence: WebGLSync | null = null;
  /** The fences of the pictures the chip is not known to be through with, oldest first; the last one is `fence`. */
  private queued: { sync: WebGLSync; at: number }[] = [];
  /** This fence was looked at when the next picture was wanted (gpuBusy). */
  private fenceSeen = false;
  private gpuBusy = 0;
  /** The scale of the drag that is going on: null, none is. */
  private dragSlow: boolean | null = null;
  /** Pending settle signal (SETTLE_MS after the last frame). */
  private settleTimer: ReturnType<typeof setTimeout> | 0 = 0;
  /** Pending look animation tick (VHS 'Animate': the card composite is presented again, nothing else is re-rendered). */
  private lookTimer: ReturnType<typeof setTimeout> | 0 = 0;
  /** The candle's flame (candle/flame.ts): its clock runs only while it is seen to move. */
  private flameTimer: ReturnType<typeof setTimeout> | 0 = 0;
  private flameClock = 0;
  private flameRests = false;
  private lastInputAt = 0;
  /** The workers' practice pieces (build/worker/practice.ts). */
  private readonly practice = new Practice({
    free: () => (this.project && !this.warming && this.mode !== 'raytrace' && !this.raf && !this.interacting && !this.pointersDown.size && !this.builder.isBusy() && performance.now() - this.lastWorkAt > 250 && document.visibilityState !== 'hidden' ? this.project : null),
  });
  /** The last moment something was dragged, zoomed, nudged by key or typed, and whether the press going on is a drag. */
  private lastWorkAt = -Infinity;
  private pressedAt: { x: number; y: number; drag: boolean } | null = null;
  /** The flame in files; a film moves it on from picture to picture. */
  exportFlame: Flame = STEADY;
  /** Look behind the card: the front is a ghost, what is glued behind is shown and can be clicked. Viewport only. */
  private behindView = false;
  private ghosts = new WeakMap<object, object>();
  private listeners = new Set<() => void>();
  private statusListeners = new Set<(s: EngineStatus) => void>();
  private warming = false;
  private warmPromise: Promise<void> | null = null;
  private warmToken = 0;
  /** Releases whoever waits for the warm-up of a renderer that is being dropped (its programs never finish). */
  private endWarmUp: (() => void) | null = null;
  private lastStatus: EngineStatus = { warming: false, building: 0 };
  /** Pointers currently down anywhere in the window (slider / handle drags: builder burst previews; see listenPointers). */
  private pointersDown = new Set<number>();
  private unlistenPointers: (() => void) | null = null;
  /** Called after every frame (overlays redraw). */
  /** The picture on screen shows what was asked for last (a slow renderer shows the one from before for a while). */
  pictureIsCurrent(): boolean {
    return !this.edgeOf && (this.renderer?.current?.() ?? true);
  }

  /** The renderer has drawn the card at least once. */
  hasDrawn(): boolean {
    return !!this.lastResult;
  }

  onFrame(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** How far the rings of a build reach from its middle, build px, across and down. */
  private readonly reaches = new WeakMap<BuiltLayer, [number, number]>();

  /**
   * `viewport: false` = an offscreen engine (the History hover preview): it never draws viewport frames (requestRender is a
   * no-op), only exportPng(). The live engine is `new Engine()` and behaves exactly as before.
   */
  constructor(private readonly opts: { viewport?: boolean; aside?: boolean; photo?: boolean } = {}) {
    // peel marks take the shape of the piece that was lifted: its cut outline, in the piece's own axes (model/peelMarks.ts)
    // (`aside`: a second view of a copy of the card, e.g. the pop-up's picture; the card on screen keeps its own hooks)
    // (the card on screen keeps its last builds for undo and redo, build/pastBuilds.ts)
    if (opts.viewport !== false && !opts.aside) this.builder.keepPast(PAST_BUILD_BYTES);
    if (opts.viewport !== false && !opts.aside)
      setPieceOutlineSource((layer, dpi) => {
        const built = this.builder.latest(layer.id);
        if (!built) return null;
        const m = layerMatrix(layer, built), t = layer.transform, k = 25.4 / Math.max(1, dpi);
        const c = Math.cos(t.rotation), s = Math.sin(t.rotation);
        return built.pieces.flatMap((pc) =>
          pc.rings.map((ring) =>
            ring.map(([rx, ry]): [number, number] => {
              const [x, y] = mat3Apply(m, rx, ry);
              return [((x - t.x) * c + (y - t.y) * s) * k, (-(x - t.x) * s + (y - t.y) * c) * k];
            }),
          ),
        );
      }, (layer, dpi) => {
        const built = this.builder.latest(layer.id);
        if (!built) return null;
        // (how far its rings reach in its own build px, once for each build)
        let far = this.reaches.get(built);
        if (!far) {
          far = [0, 0];
          for (const pc of built.pieces) for (const ring of pc.rings) for (const [x, y] of ring) far = [Math.max(far[0], Math.abs(x)), Math.max(far[1], Math.abs(y))];
          this.reaches.set(built, far);
        }
        const [kx, ky] = layerScaleXY(layer.transform, built.buildScale);
        return Math.hypot(far[0] * kx, far[1] * ky) * (25.4 / Math.max(1, dpi));
      });
    this.builder.onBuilt((id, built) => {
      const p = this.project, layer = !built.preview && p && this.renderer?.layerBuilt && allLayers(p).find((l) => l.id === id);
      if (layer) this.renderer!.layerBuilt!({ layer, built, layerMatrix: layerMatrix(layer, built) }, p.canvas.dpi / 25.4);
      if (!this.burntAhead(id, built)) this.requestRender();
    });
    // (nothing more is being built: what 3D paper was kept from is shown)
    this.builder.onStatus((s) => {
      if (s.building) return;
      if (!this.pictureIsCurrent()) this.requestRender();
      for (const [id, it] of [...this.burntSoon]) if (it.withAll) this.burntSoon.delete(id), this.requestRender();
    });
    if (opts.viewport !== false) this.builder.inSight = (l) => this.onScreenPx(l.id);
    onGlitterDecoded(() => this.requestRender()); // a glitter deposit finished decoding: draw it
    onCreasesReady(() => this.requestRender());
    onHotGlueReady(() => this.requestRender()); // a hot-glue stroke's shape has come from its worker: draw it
    this.builder.onStatus(() => this.emitStatus());
    if (opts.viewport !== false) this.onStatus((s) => void (!s.warming && !s.building && this.practice.soon()));
  }

  attach(canvas: HTMLCanvasElement): void {
    if (this.canvas === canvas) return;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is not available');
    // (a new canvas in the place of a lost one: the mode goes with it, see detach)
    let fellBack: string | null = null;
    if (this.lostIn) {
      const again = this.lostAgain && this.lostIn !== DEFAULT_RENDER_MODE;
      if (again) fellBack = CONTEXT_FALLBACK_TEXT;
      this.mode = DEFAULT_RENDER_MODE;
      this.pendingMode = again || this.lostIn === DEFAULT_RENDER_MODE ? null : this.lostIn;
    }
    this.detach();
    this.canvas = canvas;
    this.gl = gl;
    if (canvas.dataset) canvas.dataset.blank = ''; // black until something is drawn on it: not shown before that (app.css)
    watchGpu(canvas);
    this.unwatchDevice = onGpuDeviceLost(this.onDeviceLost);
    canvas.addEventListener?.('webglcontextlost', this.onContextLost);
    canvas.addEventListener?.('webglcontextrestored', this.onContextRestored);
    this.kit = this.newKit(gl);
    // a mode picked before the canvas was there (?renderer=, the remembered choice): the standard renderer is never built for it
    const want = this.pendingMode;
    this.pendingMode = null;
    if (want && want !== DEFAULT_RENDER_MODE) {
      this.builder.warm();
      this.listenPointers();
      this.warming = this.first = true;
      this.emitStatus();
      void this.setRenderMode(want); // it cannot run here: the standard renderer takes over
      return;
    }
    this.mode = DEFAULT_RENDER_MODE;
    this.renderer = new Renderer(this.kit, (this.gluePass = createGluePass(this.kit, () => this.interacting)));
    // piece workers load their modules while the shaders compile
    this.builder.warm();
    this.listenPointers();
    this.startRenderer(this.renderer);
    if (fellBack) {
      this.modeError = fellBack;
      this.emitMode();
    }
  }

  /**
   * The graphics card was reset (driver update, sleep, too much memory): everything on it is gone, the canvas and its context object are not.
   * The browser gives the context back only when asked to; until then nothing is drawn. If it stays away a new canvas is made
   * (onDeadCanvas), and if that does not help either diag/install.ts tells the user. The card and undo are in the store: untouched.
   */
  private readonly onContextLost = (e: Event): void => {
    e.preventDefault();
    if (this.lostIn) return;
    const now = performance.now();
    this.lostAgain = now - this.lostAt < LOST_AGAIN_MS;
    this.lostAt = now;
    this.lostIn = this.pendingMode ?? this.mode;
    this.modeToken++; // (a mode still being loaded would start on a dead context)
    this.pendingMode = null;
    this.fence = null;
    this.queued = [];
    this.dropRenderer();
    this.hideCanvas(true); // (or the browser puts its sad face there)
    this.newCanvasTimer = setTimeout(this.replaceCanvas, NEW_CANVAS_AFTER_MS);
    this.emitStatus();
  };

  /** Starts again in the same mode; with Standard if this mode has now lost the card twice in a row. */
  private readonly onContextRestored = (): void => {
    const was = this.lostIn;
    this.lostIn = null;
    if (this.newCanvasTimer) clearTimeout(this.newCanvasTimer);
    this.newCanvasTimer = 0;
    this.hideCanvas(false);
    if (!was || !this.gl) return;
    if (was === DEFAULT_RENDER_MODE || this.lostAgain) {
      this.modeError = was === DEFAULT_RENDER_MODE ? null : CONTEXT_FALLBACK_TEXT;
      this.startStandard();
    } else void this.setRenderMode(was);
  };

  private hideCanvas(hide: boolean): void {
    if (this.canvas?.style) this.canvas.style.visibility = hide ? 'hidden' : '';
  }

  /** The canvas of an on-screen engine belongs to whoever made it: asked for a new one, attach() takes it over. */
  onDeadCanvas(fn: () => void): () => void {
    this.deadCanvasListeners.add(fn);
    return () => void this.deadCanvasListeners.delete(fn);
  }

  /** The context did not come back: a fresh canvas, as soon as the graphics card gives one. */
  private readonly replaceCanvas = (): void => {
    this.newCanvasTimer = 0;
    if (!this.lostIn || !this.canvas) return;
    if (!gpuAlive()) {
      this.newCanvasTimer = setTimeout(this.replaceCanvas, 2_000);
      return;
    }
    if (this.canvas.isConnected) this.deadCanvasListeners.forEach((f) => f());
    else if (typeof document !== 'undefined') {
      const fresh = document.createElement('canvas');
      fresh.width = fresh.height = 16;
      this.attach(fresh);
    }
  };

  /** The WebGPU device went while the WebGL context stayed: the ray tracer is made again (once in a while). */
  private readonly onDeviceLost = (): void => {
    setTimeout(() => {
      if (this.mode !== 'raytrace' || !this.renderer || this.lostIn || this.pendingMode) return;
      const now = performance.now();
      if (now - this.lostAt < LOST_AGAIN_MS) return; // (the renderer says itself what happened)
      this.lostAt = now;
      this.dropRenderer();
      void this.setRenderMode('raytrace');
    }, 0);
  };

  /** Resolves when the context is there again (or after `waitMs`). */
  async whenRestored(waitMs = 30_000): Promise<void> {
    // (the context knows before the event is here: asked too, or the second try starts on the dead one)
    for (let t = 0; (this.lostIn || this.gl?.isContextLost?.()) && t < waitMs; t += 100) await new Promise((r) => setTimeout(r, 100));
  }

  private startRenderer(r: EngineRenderer, warmed = false): void {
    r.deferFullPiece = true;
    if (this.project) this.compileAhead(this.project);
    if (!warmed) this.startWarmUp(r as WarmableRenderer);
    if (this.capturePrefetch) r.prefetchCapturePrograms(this.capturePrefetch === 'ahead');
    if (this.glitterWanted) this.primeGlitter();
    this.requestRender();
  }

  // ---- render modes ----------------------------------------------------------------------------

  /** Warms a renderer up while another one draws. Resolves when it can take over, or when it was given up (endPreparing). */
  private async prepare(r: EngineRenderer, token: number): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | 0 = 0;
    const stopped = new Promise<void>((stop) => {
      this.preparing = { r, stop };
      timer = setTimeout(stop, WARM_TIMEOUT_MS);
    });
    r.deferFullPiece = true;
    const ready = (async () => {
      this.freeSpares();
      await r.warmUp?.();
      this.freeSpares();
      const p = this.project;
      if (token === this.modeToken && p && r.precompile) await r.precompile(this.renderInput(this.renderOn ? p : workingView(p), this.behindView, this.byLamp, true));
    })().catch((e) => console.warn('renderer warm-up failed', e));
    await Promise.race([ready, stopped]);
    clearTimeout(timer);
  }

  /**
   * While two renderers are held, what the drawing one only keeps for later goes first, as texture memory is limited
   * (512 MB): the picture under a moved piece, and the frames of the other way of drawing (whole card / part of it),
   * before the next frame is made and not only after. `next` is the way the coming frame is drawn.
   */
  private freeSpares(next?: 'view' | 'whole'): void {
    const r = this.renderer as unknown as { makeRoom?(px: number): void; dropWhole?(): void; disposeViewFrame?(): void } | null;
    r?.makeRoom?.(Number.MAX_SAFE_INTEGER);
    if (next === 'view') r?.dropWhole?.();
    else if (next === 'whole') r?.disposeViewFrame?.();
  }

  /** Frees a renderer that was being prepared and will not take over. */
  private endPreparing(): void {
    const p = this.preparing;
    this.preparing = null;
    p?.stop();
    p?.r.dispose();
  }

  /** Stops and frees the renderer that draws now, with its shader programs unless the kit stays; the canvas and its context stay. */
  private dropRenderer(keepKit = false, keepShown = false): void {
    this.endPreparing();
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.settleTimer = 0;
    if (this.lookTimer) clearTimeout(this.lookTimer);
    this.lookTimer = 0;
    this.stopFlame();
    this.dropFences();
    this.gpuBusy = 0;
    this.lastFrameZoom = null;
    this.lastFramePan = null;
    this.lastResult = null;
    this.cancelWarmUp();
    this.warming = false;
    this.renderer?.dispose();
    this.renderer = null;
    this.gluePass = null;
    if (!keepShown) this.shown.clear();
    this.dropSwap();
    this.lastAsked = this.edgeCame = null;
    if (keepKit) return;
    this.kit?.dispose();
    this.kit = null;
  }

  private startStandard(): void {
    if (!this.gl) return;
    // (not while it warms up: what it waits for would then be made for a renderer that is gone)
    const keep = this.besideKit && !!this.kit && !this.warming;
    this.dropRenderer(keep);
    if (!keep) this.kit = this.newKit(this.gl);
    this.besideKit = false;
    this.renderer = new Renderer(this.kit!, (this.gluePass = createGluePass(this.kit!, () => this.interacting)));
    this.mode = DEFAULT_RENDER_MODE;
    this.startRenderer(this.renderer);
    this.emitStatus();
    this.emitMode();
  }

  getRenderMode(): RenderModeId {
    return this.mode;
  }

  /**
   * Draws the same card with another renderer from now on (also exports). The old one keeps drawing until the new one is loaded and
   * says it can run here; then its GPU memory is freed. The project, the piece builds, the view and the selection are not
   * touched. The latest call wins. Before attach() it only notes the mode to start in.
   */
  async setRenderMode(id: RenderModeId): Promise<Availability> {
    const token = ++this.modeToken;
    this.endPreparing();
    this.modeError = null;
    if (!this.canvas || !this.gl) {
      this.pendingMode = id;
      this.emitMode();
      return { ok: true };
    }
    if (this.lostIn) {
      this.modeError = 'The graphics card is being reset. Try again in a moment.';
      this.emitMode();
      return { ok: false, reason: this.modeError };
    }
    if (id === this.mode && this.renderer) {
      this.pendingMode = null;
      this.emitMode();
      return { ok: true };
    }
    if (id === DEFAULT_RENDER_MODE) {
      this.pendingMode = null;
      this.startStandard();
      return { ok: true };
    }
    this.pendingMode = id;
    this.emitMode();
    const canvas = this.canvas;
    const gl = this.gl;
    const fail = (reason: string): Availability => {
      if (token === this.modeToken) {
        this.pendingMode = null;
        this.modeError = reason;
        if (!this.renderer) this.startStandard();
        this.emitMode();
      }
      return { ok: false, reason };
    };
    let mod: RenderModeModule;
    let can: Availability;
    try {
      const def = renderModeDef(id);
      if (!def) return fail('This renderer is not part of this version.');
      mod = await def.load();
      can = await mod.availability(gl);
    } catch (e) {
      console.error(`render mode ${id} failed to load`, e);
      return fail('This renderer could not be loaded.');
    }
    if (token !== this.modeToken || this.canvas !== canvas) return { ok: false, reason: 'Another renderer was chosen meanwhile.' };
    if (!can.ok) return fail(can.reason);
    // beside: the old renderer draws on while the new one warms up in the same kit, and goes only then
    const beside = !!mod.beside && !!this.renderer && !!this.kit;
    if (!beside) {
      this.dropRenderer();
      this.kit = this.newKit(gl);
    }
    let next: EngineRenderer;
    try {
      next = mod.create({ canvas, gl, kit: this.kit!, requestRender: () => this.requestRender(), progressChanged: () => this.emitMode(), interacting: () => this.interacting, handled: () => this.interacting || this.pointersDown.size > 0, building: () => this.builder.isBusy() || this.heldBack || this.ownPending.size > 0 || this.ownWaits, photo: this.opts.photo });
    } catch (e) {
      console.error(`render mode ${id} failed to start`, e);
      if (!beside) this.renderer = null;
      return fail('This renderer could not start here.');
    }
    if (beside) {
      await this.prepare(next, token);
      // (given up meanwhile: endPreparing has freed it)
      if (token !== this.modeToken || this.canvas !== canvas) return { ok: false, reason: 'Another renderer was chosen meanwhile.' };
      this.preparing = null;
      // (3D paper has made the whole card beside: held back a few layers a frame it would be built again for each, and seen to pop in)
      this.dropRenderer(true, id === 'three');
    }
    this.renderer = next;
    this.besideKit = !!mod.beside;
    this.mode = id;
    this.pendingMode = null;
    if (this.scenePose) this.setScenePose(this.scenePose);
    this.startRenderer(next, beside);
    this.emitStatus();
    this.emitMode();
    return { ok: true };
  }

  getModeStatus(): RenderModeStatus {
    return { mode: this.mode, pending: this.pendingMode, error: this.modeError, progress: this.modeProgress(), canOrbit: !!this.renderer?.renderOrbit };
  }

  onModeStatus(cb: (s: RenderModeStatus) => void): () => void {
    this.modeListeners.add(cb);
    return () => void this.modeListeners.delete(cb);
  }

  private modeProgress(): RenderProgress | null {
    return this.renderer?.progress?.() ?? null;
  }

  private emitMode(): void {
    if (!this.modeListeners.size) return;
    const s = this.getModeStatus();
    const k = JSON.stringify(s);
    if (k === this.lastModeStatus) return;
    this.lastModeStatus = k;
    this.modeListeners.forEach((f) => f(s));
  }

  /**
   * Tells the builder when the user is actively editing: a pointer is down anywhere (panel sliders,
   * viewport handles) or a key was pressed within the last KEY_INPUT_MS (typing lettering, arrow keys
   * on a slider, repeated undo). Only then does a burst of edits get quick half-scale previews;
   * programmatic bursts (a style switch and the lettering restyle + width fit that follow it) build
   * the final state at full scale directly.
   */
  private listenPointers(): void {
    if (this.unlistenPointers || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    let lastKey = -Infinity;
    let keyTimer: ReturnType<typeof setTimeout> | 0 = 0;
    const sync = () => this.builder.setGesture(this.pointersDown.size > 0 || performance.now() - lastKey < KEY_INPUT_MS);
    const down = (e: PointerEvent) => {
      this.noteInput();
      this.pressedAt = { x: e.clientX, y: e.clientY, drag: false };
      this.pointersDown.add(e.pointerId);
      sync();
    };
    const up = (e: PointerEvent) => {
      this.lastInputAt = performance.now();
      if (this.pressedAt?.drag) this.lastWorkAt = this.lastInputAt;
      this.pointersDown.delete(e.pointerId);
      sync();
    };
    const move = (e: PointerEvent) => {
      this.noteInput();
      const from = this.pointersDown.size ? this.pressedAt : null;
      if (from && (from.drag ||= Math.hypot(e.clientX - from.x, e.clientY - from.y) > CLICK_PX)) this.lastWorkAt = this.lastInputAt;
      // released outside the window (no pointerup arrived)
      if (e.buttons === 0 && this.pointersDown.delete(e.pointerId)) sync();
      if (e.buttons === 0) this.wakeChip();
    };
    const key = (e: KeyboardEvent) => {
      this.noteInput();
      const at = e.target as HTMLElement | null;
      if (e.key?.startsWith('Arrow') || at?.isContentEditable || at?.matches?.('input, textarea')) this.lastWorkAt = this.lastInputAt;
      lastKey = performance.now();
      sync();
      if (keyTimer) clearTimeout(keyTimer);
      keyTimer = setTimeout(() => {
        keyTimer = 0;
        sync();
      }, KEY_INPUT_MS + 5);
    };
    const reset = () => {
      this.pointersDown.clear();
      lastKey = -Infinity;
      sync();
    };
    const wheel = () => void (this.lastWorkAt = this.lastInputAt = performance.now());
    const opts = { capture: true, passive: true } as const;
    window.addEventListener('wheel', wheel, opts);
    window.addEventListener('pointerdown', down, opts);
    window.addEventListener('pointerup', up, opts);
    window.addEventListener('pointercancel', up, opts);
    window.addEventListener('pointermove', move, opts);
    window.addEventListener('keydown', key, opts);
    window.addEventListener('blur', reset);
    const seen = () => this.noteInput(); // (the flame stops in a hidden tab)
    const doc = typeof document === 'undefined' ? null : document;
    doc?.addEventListener?.('visibilitychange', seen);
    this.unlistenPointers = () => {
      doc?.removeEventListener?.('visibilitychange', seen);
      window.removeEventListener('wheel', wheel, opts);
      window.removeEventListener('pointerdown', down, opts);
      window.removeEventListener('pointerup', up, opts);
      window.removeEventListener('pointercancel', up, opts);
      window.removeEventListener('pointermove', move, opts);
      window.removeEventListener('keydown', key, opts);
      window.removeEventListener('blur', reset);
      if (keyTimer) clearTimeout(keyTimer);
    };
    sync();
  }

  /** The hand comes to the card: the graphics chip is awake by the time it does something (chipAwake.ts). */
  private wakeChip(): void {
    const kit = this.kit;
    if (!kit || !this.keepable() || Engine.debugFlags.mayDoze) return; // (nor while the first start's programs are still being made)
    if (this.chip?.kit !== kit) {
      this.chip?.awake.dispose();
      this.chip = { kit, awake: new ChipAwake(kit, () => this.kit === kit && !this.pointersDown.size && !this.raf && !this.interacting && !this.warming) };
    }
    this.chip.awake.moved(this.lastWorkAt);
  }
  private chip: { kit: GLKit; awake: ChipAwake } | null = null;

  detach(): void {
    this.practice.stop();
    this.chip?.awake.dispose();
    this.chip = null;
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.settleTimer = 0;
    if (this.handsSoon) clearTimeout(this.handsSoon);
    this.handsSoon = 0;
    this.handsFor = '';
    if (this.lookTimer) clearTimeout(this.lookTimer);
    this.lookTimer = 0;
    this.unlistenPointers?.();
    this.unlistenPointers = null;
    this.pointersDown.clear();
    this.builder.setGesture(null);
    this.cancelWarmUp();
    if (this.warming) {
      this.warming = false;
      this.emitStatus();
    }
    this.dropFences();
    this.lastFrameZoom = null;
    this.endPreparing();
    this.renderer?.dispose();
    this.renderer = null;
    this.kit?.dispose();
    this.modeToken++;
    this.canvas?.removeEventListener?.('webglcontextlost', this.onContextLost);
    this.canvas?.removeEventListener?.('webglcontextrestored', this.onContextRestored);
    if (this.newCanvasTimer) clearTimeout(this.newCanvasTimer);
    this.newCanvasTimer = 0;
    this.unwatchDevice?.();
    this.unwatchDevice = null;
    this.hideCanvas(false);
    this.lostIn = null;
    // (the same mode starts again on the next attach)
    if (!this.pendingMode && this.mode !== DEFAULT_RENDER_MODE) this.pendingMode = this.mode;
    this.mode = DEFAULT_RENDER_MODE;
    this.kit = null;
    this.gl = null;
    this.canvas = null;
  }

  // ---- status ----------------------------------------------------------------------------------

  getStatus(): EngineStatus {
    const b = this.builder.getStatus(), coming = this.warming ? undefined : this.renderer?.coming?.();
    return { warming: this.warming, building: b.building + this.ownPending.size + this.swaps, lastBuildMs: b.lastBuildMs, ...(this.renderer?.pieceStandIn?.() || this.heldBack || this.gluePass?.compiling?.() ? { finishing: true } : {}), ...(coming?.length ? { coming } : {}), ...(!this.warming && this.mode === 'three' && !this.pictureIsCurrent() ? { older: true } : {}) };
  }

  onStatus(cb: (s: EngineStatus) => void): () => void {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }

  /** Is the picture on screen fit to be kept (a thumbnail)? Not in the first seconds of a first start (Renderer.standsIn). */
  keepable(): boolean {
    return !this.warming && !this.renderer?.standsIn?.() && !this.swaps;
  }

  /** Resolves when the graphics card has done all it was asked for so far. */
  chipRests(): Promise<void> {
    return this.kit?.gpuIdle() ?? Promise.resolve();
  }

  /** Resolves when the card can be shown: at a first start that is before every drawing program is there (whenWarm). */
  whenShowable(): Promise<void> {
    if (!this.warming) return Promise.resolve();
    return new Promise((done) => {
      const off = this.onStatus((s) => {
        if (s.warming) return;
        off();
        done();
      });
    });
  }

  /**
   * Resolves once the renderer finished warming up, all of it: what a file is made with (immediately if it doesn't need to). Drawing in
   * software, what still waited for its turn is begun at once for that; `hurry` false: nobody waits, it only wants to know.
   */
  whenWarm(hurry = true): Promise<void> {
    const warm = this.warmPromise ?? Promise.resolve(), rest = hurry ? this.renderer?.hurry?.() : null;
    return rest ? Promise.all([warm, rest]).then(() => {}) : warm;
  }

  /** The tape or the glue is in hand and not ready yet (EngineStatus.coming): it does not wait for its turn any longer. */
  wantTool(tool: 'tape' | 'glue'): void {
    this.renderer?.wantTool?.(tool);
  }

  private emitStatus(): void {
    const s = this.getStatus();
    const l = this.lastStatus;
    if (s.warming === l.warming && s.building === l.building && s.lastBuildMs === l.lastBuildMs && s.finishing === l.finishing && s.older === l.older && s.coming?.join() === l.coming?.join()) return;
    this.lastStatus = s;
    this.statusListeners.forEach((f) => f(s));
  }

  private startWarmUp(r: WarmableRenderer): void {
    if (typeof r.warmUp !== 'function') {
      this.warmPromise = null;
      return;
    }
    const token = ++this.warmToken;
    this.warming = this.first = true;
    this.emitStatus();
    let timer: ReturnType<typeof setTimeout> | 0 = 0;
    let timedOut = false;
    const timeout = new Promise<void>((res) => {
      timer = setTimeout(() => {
        timedOut = true;
        if (!r.takesTurns?.()) console.warn(`renderer warm-up still running after ${WARM_TIMEOUT_MS / 1000} s; rendering anyway`);
        res();
      }, WARM_TIMEOUT_MS);
    });
    const cancelled = new Promise<void>((res) => {
      this.endWarmUp = () => {
        if (timer) clearTimeout(timer);
        res();
      };
    });
    let warm: Promise<void>;
    try {
      warm = Promise.resolve(r.warmUp());
      // (what only this card asks for: the renderer is shown the card while nothing is drawn yet)
      if (r.precompile)
        warm = warm.then(() => {
          const p = this.project;
          return token === this.warmToken && p ? r.precompile!(this.renderInput(this.renderOn ? p : workingView(p), this.behindView, this.byLamp, true)) : undefined;
        });
    } catch (e) {
      warm = Promise.reject(e);
    }
    // (the card is on screen before all of it is there: as soon as what it is drawn with is)
    if (r.warmFor) {
      r.laterCame = () => {
        if (token !== this.warmToken) return;
        this.emitStatus();
        this.requestRender();
      };
      this.showWhenThere(r);
    }
    const settled = warm.catch((e) => console.warn('renderer warm-up failed', e));
    void settled.then(() => {
      const line = programsLine((r as { warmTimes?: Record<string, number> }).warmTimes);
      if (line) log.info('perf', line);
    });
    this.warmPromise = Promise.race([settled, timeout, cancelled]).then(() => {
      if (timer) clearTimeout(timer);
      if (token !== this.warmToken) return;
      this.warming = false;
      this.emitStatus();
      this.requestRender();
    });
    // A warm-up that finishes after the timeout (frames were already rendered meanwhile): render
    // once more so the canvas shows what the now-ready programs draw.
    void settled.then(() => {
      if (timedOut && token === this.warmToken) this.requestRender();
    });
  }

  private showWhenThere(r: EngineRenderer): void {
    const token = this.warmToken;
    const card = () => (this.project ? { project: this.renderOn ? this.project : workingView(this.project), beside: extraLayers(this.project), S: this.view.zoom * this.view.dpr } : null);
    void r.warmFor!(card).then(() => {
      if (token !== this.warmToken || !this.warming) return;
      this.warming = false;
      this.emitStatus();
      this.requestRender();
    });
  }

  /** The renderer that warms up is going away: no timer, no late frame, and nobody keeps waiting for it. */
  private cancelWarmUp(): void {
    this.warmToken++;
    this.endWarmUp?.();
    this.endWarmUp = null;
    this.warmPromise = null;
  }

  // ---- view / project --------------------------------------------------------------------------

  setView(v: Partial<ViewState>): void {
    this.view = { ...this.view, ...v };
    this.requestRender();
  }

  /** (CP-10) The Render tab opened: compile the idle capture programs (gallery tiles). Remembered across attach. */
  prefetchCapturePrograms(ahead = false): void {
    if (this.capturePrefetch !== 'now') this.capturePrefetch = ahead ? 'ahead' : 'now';
    this.renderer?.prefetchCapturePrograms(ahead);
  }

  /**
   * The glitter tool was chosen (or a card with glitter is shown): compile and prime the glitter program now, so the
   * first pour does not hitch (glitter-startup-cost). Idempotent per renderer; a no-op before the canvas is attached.
   */
  primeGlitter(): void {
    this.glitterWanted = true;
    void this.renderer?.primeGlitter().then(() => this.requestRender());
  }

  /**
   * How the 3D paper mode shows the sheet: posed (a folded card held in three dimensions, ui/pages/card3d), or as built.
   * Kept across a change of renderer; a renderer without poses ignores it.
   */
  setScenePose(pose: ScenePose | null): void {
    this.scenePose = pose;
    if (this.renderer?.renderOrbit) (this.renderer as { pose?: ScenePose }).pose = pose ?? undefined;
    this.requestRender();
  }

  /** Makes ready what a pose needs of the card as it is now (EngineRenderer.poseSoon). `parts`: scenes whose programs and pictures are wanted with it (`shown`: the very one that the next picture shows). Undefined: given up, or this view makes it at its first picture. */
  async poseSoon<T>(make: (open: Scene3D, input: RenderInput, light: LightInfo) => Generator<void, T>, parts?: (made: T) => Iterable<Scene3D>, shown = false): Promise<T | undefined> {
    const p = this.project;
    if (!p || !this.renderer?.poseSoon) return undefined;
    return this.renderer.poseSoon(this.renderInput(this.renderOn ? p : workingView(p), this.behindView, this.byLamp, true), make, parts, shown);
  }

  /** Render inputs for cards that are not on screen (the other pages of a folded card), their pieces built. */
  async renderInputs(projects: Project[]): Promise<RenderInput[]> {
    await this.whenIdle();
    await Promise.all(projects.flatMap((p) => {
      const gi = groupIndex(p);
      return [...p.layers.filter((l) => gi.visible(l)), ...extraLayers(p)].map((l) => this.builder.ensure(p, l));
    }));
    return Promise.all(projects.map(async (p) => {
      await this.edgesReady(this.renderOn ? p : workingView(p));
      const input = this.renderInput(this.renderOn ? p : workingView(p));
      const id = p.background.imageAssetId;
      return { ...input, backgroundImage: id ? await cardFace(p).then((face) => wornFace(p, face), () => null) : cardSheetImage(p) };
    }));
  }

  setInteracting(on: boolean, holds?: readonly string[]): void {
    if (!on) this.inHand = new Set();
    else if (holds) this.inHand = new Set(holds);
    // (hot glue was held as it was while the hand held something: drawn anew, or nothing would tell the renderer to)
    if (this.interacting && !on && this.project?.layers.some((l) => l.kind === 'glue' && l.glue === 'hot-glue')) hotLetGo();
    this.interacting = on;
    // (what a drag only moved was not looked at for building: it is now, once)
    if (!on && this.buildLater && this.project) this.ensureBuilt(this.project);
    // (the card as it now lies is built at once: the next picture may first wait for the graphics chip, chipBehind)
    if (!on && this.project && this.renderer?.letGo && this.opts.viewport !== false && !Engine.debugFlags.lateLetGo)
      this.renderer.letGo(this.renderInput(this.renderOn ? this.project : workingView(this.project), this.behindView, this.byLamp, true));
    if (!on) this.requestRender();
  }

  setProject(p: Project): void {
    if (p === this.project) return;
    const prev = this.project;
    const another = p.id !== this.project?.id;
    if (another) this.shown.clear();
    this.project = p;
    if (another && this.opts.viewport !== false) this.renderer?.foresee?.(this.renderOn ? p : workingView(p), extraLayers(p));
    // (opened in the first seconds of a first start: it is shown when it can be shown whole)
    if (another && !this.warming && this.renderer?.warmFor && this.renderer.stillFor?.(this.renderOn ? p : workingView(p), extraLayers(p)).length) {
      this.warming = this.first = true;
      this.emitStatus();
      this.showWhenThere(this.renderer);
    }
    this.compileAhead(p);
    // (a drag that only moves pieces: nothing a piece is built from is its own place; what lies under handwriting is looked at on letting go)
    if (!another && this.interacting && prev && placesOnly(prev, p)) {
      this.buildLater = true;
      return this.requestRender();
    }
    this.ensureBuilt(p);
  }

  /** Every piece of the card built as it is now, or on its way. */
  private buildLater = false;
  private ensureBuilt(p: Project): void {
    this.buildLater = false;
    const behind = extraLayers(p);
    const ids = new Set([...p.layers, ...behind].map((l) => l.id));
    this.builder.prune(ids);
    for (const id of this.lastShown.keys()) if (!ids.has(id)) this.lastShown.delete(id), this.burntSoon.get(id)?.stop.abort(), this.burntSoon.delete(id);
    for (const id of [...this.onChip.keys()]) if (!ids.has(id)) this.dropSwap(id);
    // (a deleted hot-glue layer's slow shape is not worked out any more, nor one whose last stroke was undone; only the card on
    // screen says what is on it)
    if (this.opts.viewport !== false && !this.opts.aside) keepSettleLayers(new Set([...p.layers, ...behind].filter((l) => l.kind !== 'glue' || l.strokes.length).map((l) => l.id)));
    const gi = groupIndex(p); // (a piece hidden by its group is not built either)
    for (const l of p.layers) if (gi.visible(l)) void this.builder.ensure(p, l);
    for (const l of behind) void this.builder.ensure(p, l);
    // a card that has glitter on it compiles the flake program ahead of its first draw (a card without glitter never does)
    if (!this.glitterWanted && p.layers.some((l) => l.kind === 'glitter')) this.primeGlitter();
    if (needsCandle(p) && !candleCode()) void loadCandle().then(() => this.requestRender());
    const face = cardFaceKey(p);
    if (face && this.bgImage?.id !== face) {
      cardFace(p).then((bmp) => {
        this.bgImage = { id: face, bmp };
        this.requestRender();
      }, () => {});
    }
    this.requestRender();
  }

  /**
   * The shader programs a card will need once its crease maps and its settled hot glue have come: compiled beside the page as
   * soon as the card is set, or the first frame that needs one holds the page until it is there (0.1 to 3 s).
   */
  private compileAhead(p: Project): void {
    this.renderer?.wantFor?.(this.renderOn ? p : workingView(p), extraLayers(p));
    if (p.crease) void this.renderer?.creasesSoon?.()?.catch(() => {});
    // (a piece that reaches over the edge is whole in the hand, and the frame is then cut round the card: CutSheet)
    if (p.layers.some((l) => canStickOut(l) && reachesEdge(p, l))) void this.renderer?.cutSoon?.()?.catch(() => {});
    if (p.layers.some((l) => l.kind === 'glue' && l.glue === 'hot-glue' && l.laid?.over)) this.gluePass?.prepareOver?.('hot-glue');
  }

  /** "Restore it?" is being asked: the programs of that card are begun, all of them where this start makes them for the first time, else the few that no start makes. */
  expectCard(card: () => Project): void {
    if (!this.renderer?.expect) return;
    const p = card();
    this.renderer.expect?.(this.renderOn ? p : workingView(p), extraLayers(p));
  }

  /** ... and what its first picture is made of beside its pieces (the marks where something was peeled off, the bend of its sheet, its glue) is made while the question stands. */
  foreseeCard(p: Project): void {
    this.renderer?.foresee?.(this.renderOn ? p : workingView(p), extraLayers(p));
  }

  /** The standard renderer's glue pass (compileAhead asks it). */
  private gluePass: ReturnType<typeof createGluePass> | null = null;
  /** Layers whose pieces have been on screen, and whether some still wait for their turn (bringIn). */
  private readonly shown = new Set<string>();
  private heldBack = false;

  /** What the picture on screen shows of each layer, and what comes in its place as soon as it is on the graphics card (forScreen). */
  private readonly onChip = new Map<string, OnChip>();
  private swapRoom = SWAP_TEXELS;
  /**
   * The next picture is the first since the drawing programs were waited for: it takes all that is built at once. Each program stops the page
   * at its first use, without a graphics card for seconds: the card stood there bare that long, its pieces in a second picture.
   */
  private first = true;
  /** How many of them are on their way. */
  private swaps = 0;

  /**
   * The build of a layer for the picture on screen. A new one is in it at once if it is small; else it goes to the graphics card in slices
   * between the frames, and the one that is seen (none, if the layer is new) stays that long: the pieces of a card that are all cut
   * anew (its skill, its style), or come with a card that is opened, held the page for up to a tenth of a second in a frame. Files
   * always take the newest.
   */
  private forScreen(id: string, project: Project): BuiltLayer | undefined {
    const built = this.builder.latest(id), had = this.onChip.get(id);
    if (!built || this.mode !== DEFAULT_RENDER_MODE || !this.renderer?.piecesAhead) return this.dropSwap(id), built;
    if (!had) return this.onChip.set(id, { shown: null, next: null, job: null, there: false }), this.forScreen(id, project);
    if (had.shown === built) return this.endSwap(had), built;
    if (had.next !== built) {
      this.endSwap(had);
      // (a letter that only moved is there already)
      const there = new Set(had.shown?.pieces.map((p) => p.version)), texels = built.pieces.reduce((n, p) => n + (there.has(p.version) ? 0 : p.width * p.height), 0);
      if (texels > this.swapRoom) {
        const job = (had.job = runInSteps(this.renderer.piecesAhead(built, project.canvas.dpi / 25.4)));
        had.next = built;
        this.swaps++;
        for (const p of built.pieces) this.readied.add(p.version);
        const ready = (): void => {
          if (had.job !== job) return;
          had.there = true;
          this.requestRender();
        };
        // (a lost graphics card: it uploads when it is drawn)
        void job.done.then(ready, ready);
        return had.shown ?? undefined;
      }
      this.swapRoom -= texels;
    } else if (!had.there) return had.shown ?? undefined;
    this.endSwap(had);
    had.shown = built;
    return built;
  }

  private endSwap(o: OnChip): void {
    if (!o.next) return;
    this.swaps--;
    const { job, next } = o;
    [o.next, o.job, o.there] = [null, null, false];
    job?.cancel();
    for (const p of next.pieces) this.readied.delete(p.version);
  }

  private dropSwap(id?: string): void {
    for (const k of id === undefined ? [...this.onChip.keys()] : [id]) {
      const o = this.onChip.get(k);
      if (o) (this.onChip.delete(k), this.endSwap(o));
    }
  }

  /**
   * Layers that come on screen for the first time go to the graphics card a few in each frame, the lowest first: a card whose
   * pieces are all cut at once held the page for a sixth of a second in one frame. Screen only; a file always has them all.
   */
  private bringIn(input: RenderInput): void {
    let room = BRING_IN_TEXELS;
    this.heldBack = false;
    input.layers = input.layers.map((rl) => {
      const pieces = rl.built?.pieces;
      if (!pieces?.length || this.shown.has(rl.layer.id)) return rl;
      if (room <= 0) {
        this.heldBack = true;
        return { ...rl, built: null };
      }
      for (const q of pieces) room -= q.width * q.height;
      this.shown.add(rl.layer.id);
      return rl;
    });
  }

  getProject(): Project | null {
    return this.project;
  }

  /** Is something that the picture on screen did without still on its way (Renderer.lack)? */
  awaits(): boolean {
    return this.burntSoon.size > 0 || !!this.renderer?.awaits?.();
  }

  /** whenIdle, and all of the card as it is now is in the picture on screen: before something that lies over it is taken away. */
  async whenShown(): Promise<void> {
    await this.whenIdle();
    do await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    while (this.awaits() || !this.pictureIsCurrent());
  }

  /** What each layer looked like in the last picture on screen. */
  private readonly lastShown = new Map<string, BuiltLayer>();
  /** Layers that burnt, and whose new pieces go to the graphics card just now: the screen shows them as they were until all of it is there. */
  private readonly burntSoon = new Map<string, { built: BuiltLayer; before: BuiltLayer; stop: AbortController; /** (3D paper) until no piece is being built any more */ withAll?: true }>();
  /**
   * Fire changes many large pieces at once. Their pictures and shadow maps are made ahead a texture at a time, or the picture that shows them first would
   * hold the page (some 20 ms for each). 3D paper builds its whole scene anew for whatever comes: there they all come at once, with the last of them.
   * False: shown at once, as every other change.
   */
  private burntAhead(id: string, built: BuiltLayer): boolean {
    const before = this.lastShown.get(id), p = this.project;
    this.burntSoon.get(id)?.stop.abort();
    this.burntSoon.delete(id);
    if (!p || !before || before === built || built.preview || !built.pieces.length || (this.mode !== 'standard' && this.mode !== 'three') || this.opts.viewport === false || !p.layers.some((l) => l.id === id && l.burn)) return false;
    if (this.mode === 'three') {
      if (this.builder.isBusy()) this.burntSoon.set(id, { built, before, stop: new AbortController(), withAll: true });
      return this.burntSoon.has(id);
    }
    if (!this.renderer?.piecesAhead) return false;
    const it = { built, before, stop: new AbortController() }, pxPerMm = p.canvas.dpi / 25.4, versions = built.pieces.map((q) => q.version);
    this.burntSoon.set(id, it);
    for (const v of versions) this.readied.add(v);
    const over = (): void => {
      for (const v of versions) this.readied.delete(v);
      if (this.burntSoon.get(id) === it) {
        this.burntSoon.delete(id);
        // (all of it is there: all that burnt changes in one picture)
        const o = this.onChip.get(id);
        if (o) (this.endSwap(o), (o.shown = built));
      }
      this.requestRender();
    };
    void (async () => {
      const { shadowsSoon } = await import('../burn/ask');
      await shadowsSoon(built.pieces, pxPerMm, built.buildScale, { signal: it.stop.signal });
      const steps = this.burntSoon.get(id) === it && this.renderer?.piecesAhead?.(built, pxPerMm);
      if (steps) await runInSteps(steps).done;
      // (given up, or a lost graphics card: it uploads when it is drawn)
    })().then(over, over);
    return true;
  }

  /**
   * The same for a picture drawn off screen (the small pages of a folded card, a step of the history), which draws all its pieces for the first time: their
   * shadow maps are made by the workers and their textures one at a time. Ends at once where there is nothing to do ahead.
   */
  async piecesReady(): Promise<void> {
    await this.modeSettled();
    await this.whenIdle();
    const p = this.project, r = this.renderer, mm = p && p.canvas.dpi / 25.4, stop = new AbortController();
    if (!p || !mm || !r?.piecesAhead) return;
    const { shadowsSoon } = await import('../burn/ask');
    for (const l of p.layers) {
      const built = this.builder.latest(l.id);
      if (!built?.pieces.length) continue;
      for (const q of built.pieces) this.readied.add(q.version);
      try {
        await shadowsSoon(built.pieces, mm, built.buildScale, { signal: stop.signal });
        if (this.renderer !== r || this.project !== p) return;
        await runInSteps(r.piecesAhead!(built, mm)).done;
      } finally {
        for (const q of built.pieces) this.readied.delete(q.version);
      }
    }
  }

  /**
   * Render view on / off (viewport only, see `renderOn`). A change re-renders the viewport once; it never touches the
   * project, the builds, hit testing, the fit or the view (zoom / pan): pieces keep their canvas coordinates.
   */
  setRenderOn(on: boolean): void {
    if (on === this.renderOn) return;
    this.renderOn = on;
    this.requestRender();
  }

  /** The lamp in the room is on for a moment (crumpling the card): the window shows the card as if the candle were out. Exports are not touched. */
  setByLamp(on: boolean): void {
    if (on === this.byLamp) return;
    this.byLamp = on;
    this.requestRender();
  }
  private byLamp = false;

  setBehindView(on: boolean): void {
    if (on === this.behindView) return;
    this.behindView = on;
    this.requestRender();
  }

  isRenderOn(): boolean {
    return this.renderOn;
  }

  /** Pieces made ready ahead (readyAhead): their textures stay although the card does not show them. */
  private readonly readied = new Set<string>();

  /**
   * Makes a piece that is about to be laid down (cut, glued, on the graphics card) while there is time for it. Laid down with the same
   * id and look it is in the next picture; otherwise it is made as always. Returns how to let go of it: to be called when it lies on the
   * card, or is not wanted.
   */
  readyAhead(project: Project, layer: Layer): () => void {
    let over = false, job: StepJob<void> | null = null;
    const held: string[] = [];
    void this.builder.ensure(project, layer).then((built) => {
      const steps = !over && built && !built.preview && this.renderer?.piecesAhead?.(built, project.canvas.dpi / 25.4);
      if (!steps) return;
      for (const p of built.pieces) this.readied.add(p.version), held.push(p.version);
      job = runInSteps(steps);
      // (a lost graphics card: it uploads when it is drawn)
      job.done.catch(() => {});
    });
    return () => {
      over = true;
      job?.cancel();
      for (const v of held) this.readied.delete(v);
    };
  }

  /** Frees the GPU textures of every built piece (they upload again on the next draw). For an offscreen engine after a one-off render. */
  releaseGpu(): void {
    this.renderer?.gc(new Set());
  }
  /** After the last picture of an engine off screen for now: all that only this picture needed, the card in it too. The next one makes it anew. */
  putAway(): void {
    this.releaseGpu();
    this.builder.prune(new Set());
    this.renderer?.putAway?.();
  }

  /** The card is in the air (crumple/show): the viewport shows the bare desk where it lay. Exports are not touched. */
  liftCard(up: boolean): void {
    this.lifted = up;
    this.liftedAs = up ? this.project : null;
    this.requestRender();
  }
  private lifted = false;
  /** (as long as it is this one, nobody sees the card: it is not drawn again behind what covers it) */
  private liftedAs: Project | null = null;
  /** Resolves (soon, and always) when the programs that draw creases are there, compiled beside the page. */
  async creasesSoon(): Promise<void> {
    await Promise.race([this.renderer?.creasesSoon?.().catch(() => {}), new Promise((r) => setTimeout(r, 8000))]);
  }

  /** Where the zoom that glides now will end, or null (the viewport sets this: ui/viewport/viewActions.ts glideLanding). */
  landing: (() => Landing | null) | null = null;
  /** Told the view of a picture while it is drawn (state/shownView.ts): what the page lays over it moves in the same frame. */
  drawing: ((v: Readonly<ViewState>, of: Project) => void) | null = null;
  /** Has the graphics process got through what was sent for the card? Only where programs are made for the first time is there a wait worth asking about (GLKit.sent). */
  atRest(): boolean {
    return this.kit?.through?.() ?? true;
  }

  /** Do pictures come when they are asked for? */
  canDraw(): boolean {
    return !!this.renderer && !!this.project && !!this.canvas && !this.warming;
  }
  /** The last frame was one of such a glide. */
  private gliding = false;
  private zoomMovedAt = -Infinity;

  requestRender(): void {
    if (this.raf || this.opts.viewport === false) return;
    stir();
    const turn = (): void => {
      if (this.chipBehind()) return void setTimeout(turn, 4); // (what the card and the view are by then is drawn)
      // (without a graphics card the browser waits for each picture, and a page that is left with it: none is begun then)
      if (this.kit?.software && pageLeaving()) return void setTimeout(turn, 50);
      this.raf = 0;
      this.frame();
    };
    this.raf = requestAnimationFrame(turn);
  }

  /** Are as many pictures on their way through the graphics chip as may be? (the fences are looked at, never waited for) */
  private chipBehind(): boolean {
    const gl = this.gl, now = performance.now();
    if (!gl || !this.renderer || gl.isContextLost()) return false;
    this.seeFence(gl);
    try {
      while (this.queued.length && gl.getSyncParameter(this.queued[0].sync, gl.SYNC_STATUS) === gl.SIGNALED) this.dropFence(gl);
    } catch {
      this.queued = []; // (context lost)
    }
    while (this.queued.length && now - this.queued[0].at > QUEUED_MS) this.dropFence(gl);
    // (a picture of a drag laid over costs the chip a millisecond or two: one more may be on its way, as the wait for the chip's answer
    // is then longer than its work)
    return this.queued.length >= Engine.debugFlags.mostQueued + (this.renderer.heldLaidLast ? 1 : 0);
  }
  /** Did the chip finish the last picture before the next one was wanted? Told once for each picture. */
  private seeFence(gl: WebGL2RenderingContext): void {
    if (!this.fence || this.fenceSeen) return;
    this.fenceSeen = true;
    try {
      this.gpuBusy = nextGpuBusy(this.gpuBusy, gl.getSyncParameter(this.fence, gl.SYNC_STATUS) !== gl.SIGNALED);
    } catch {
      /* context lost */
    }
  }
  private placeFence(gl: WebGL2RenderingContext): void {
    this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    this.fenceSeen = false;
    this.kit?.sent?.();
    if (!this.fence) return;
    gl.flush?.();
    this.queued.push({ sync: this.fence, at: performance.now() });
    // (pictures that did not ask first: a flame, a film)
    while (this.queued.length > 8) this.dropFence(gl);
  }
  private dropFence(gl: WebGL2RenderingContext): void {
    const { sync } = this.queued.shift()!;
    if (sync === this.fence) this.fence = null;
    gl.deleteSync(sync);
  }
  private dropFences(): void {
    if (this.gl) while (this.queued.length) this.dropFence(this.gl);
    this.fence = null;
    this.queued = [];
  }

  /**
   * Builds the render input from the current project and the latest (possibly stale) builds.
   * [R2] A layer rests on the earlier layers whose PAPER it overlaps (piece outlines, engine/stacking.ts), not on
   * every layer whose bounding box touches its own. `Engine.debugFlags.boxStacking` restores the old box test
   * (harness `stack=box`: A/B renders against images made before the fix).
   */
  renderInput(project: Project, behindView = false, byLamp = false, onScreen = false): RenderInput {
    project = charredUnder(this.asDrawn(project));
    if (onScreen && this.shapes && this.inHand.size) project = wholeInHand(project, this.inHand);
    const style = getStyle(project.styleId);
    const layers: RenderLayer[] = [];
    const placed: Placed[] = [], lies = project.liesAs === 1, over = (a: Footprint[], b: Footprint[]): boolean => this.overlapping(a, b);
    const gi = groupIndex(project);
    const windows: CandleInput['windows'] = [];
    const behind: RenderLayer[] = [];
    // (the back of what is sewn through from the page behind lies under everything on this one)
    for (const layer of backLayers(project)) {
      const built = this.builder.latest(layer.id);
      if (!built) continue;
      const rl: RenderLayer = { layer, built, baseHeightMm: 0, elevationMm: 0, layerMatrix: layerMatrix(layer, built) };
      if (layer.kind === 'craft') layers.push(rl);
      else if (built.seam) layers.push(seamLayer(rl));
      // (and what was written there with a hard pen, on thin paper)
      else if (layer.kind === 'text' && layer.written) layers.push(rl);
    }
    // pin holes (craftbox/pins.ts): those in the card lie under everything, a pierced piece shows its own on top
    const punct = punctureLayers(project);
    const torn = this.tearsPieces(project);
    if (onScreen) this.ownWaits = false;
    const ordered = project.layers.some(isPins) ? [...project.layers.filter(isPins), ...project.layers.filter((l) => !isPins(l))] : project.layers;
    // (the post came after everything: its ink and dirt lie on whatever stands highest, so it is drawn last)
    const posted: RenderLayer[] = [];
    for (const layer of ordered) {
      if (!gi.visible(layer)) continue;
      const newest = isBuiltLayer(layer) ? this.builder.latest(layer.id) : undefined, soon = onScreen ? this.burntSoon.get(layer.id) : undefined;
      // (what burnt just now has its own way there: burntAhead)
      const built = !newest ? null : !onScreen ? newest : soon?.built === newest ? soon.before : this.forScreen(layer.id, project) ?? null;
      if (isBuiltLayer(layer) && !built) continue;
      if (onScreen && built) this.lastShown.set(layer.id, built);
      const m = layerMatrix(layer, built);
      if (isWindow(layer)) {
        windows.push({ rl: { layer, built, baseHeightMm: 0, elevationMm: 0, layerMatrix: m }, at: layers.length, tissue: layer.window.tissue });
        continue;
      }
      if (isBehind(layer)) {
        behind.push({ layer, built, baseHeightMm: 0, elevationMm: 0, layerMatrix: m });
        continue;
      }
      // (a craft thing rests on the height under it, which the renderer reads itself: it takes no part in the stacking)
      const box = built && !built.craft ? worldBox(built, m) : null;
      const fp = built && !built.craft ? this.footprints(built, m) : null;
      let base = 0;
      if (box && fp && lies) base = restsOn(placed.filter((b) => overlaps(b.box, box) && this.overlapping(fp, b.fp)), over);
      else if (box && fp)
        for (const b of placed) {
          if (b.top <= base || !overlaps(b.box, box)) continue;
          if (Engine.debugFlags.boxStacking || this.overlapping(fp, b.fp)) base = b.top;
        }
      const elevationMm = effectiveElevationMm(project, layer);
      if (box && fp && built) {
        const thick = Math.max(0, ...built.pieces.map((p) => p.paper.thicknessMm + p.elevationMm));
        placed.push({ fp, box, top: base + elevationMm + thick, adds: elevationMm + thick, level: elevationMm >= STANDS_MM || !built.pieces.every(isStuckDown) });
      }
      let rl: RenderLayer = { layer, built, baseHeightMm: base, elevationMm, layerMatrix: m };
      if (layer.kind === 'craft' && layer.craft === 'post') {
        posted.push(rl);
        continue;
      }
      if (built && torn) rl = this.ownEdge(project, rl, onScreen);
      else if (layer.kind === 'tape' && (torn || layer.pokes || layer.burn)) rl = this.ownTape(project, rl, onScreen, torn);
      // (its print broke where it was creased)
      rl = wornPiece(project, rl, onScreen && this.interacting);
      // (writing takes hold of the very sheets under it: their bumps, their edges)
      if (layer.kind === 'text' && layer.written && built) rl = settledInk(project, rl, layers, onScreen && this.interacting, {
        of: (id) => { const q = project.layers.find((l) => l.id === id), made = q && this.builder.latest(id); return made ? { layer: q, built: made } : null; },
        thick: (l) => effectiveElevationMm(project, l),
        ...(onScreen ? { more: () => this.requestRender() } : {}),
      });
      // (a drawing from before that, on card with ribs or a weave pressed in, rides on them all the same)
      if (layer.kind === 'text' && layer.written?.strokes && built) rl = riddenInk(project, rl, layers, onScreen && this.interacting);
      if (project.crease?.letters && built) layers.push(...this.looseLetters(project, rl));
      else layers.push(rl);
      if (built?.seam) layers.push(seamLayer(rl));
      const holed = punct.get(layer.id);
      const marks = holed && this.builder.latest(holed.id);
      if (holed && marks) layers.push({ layer: holed, built: marks, baseHeightMm: base, elevationMm, layerMatrix: layerMatrix(holed, marks) });
    }
    const hands = this.handsOn(project, layers, onScreen);
    // (the Standard view compares and keeps layers: there they are some of them)
    const all = this.mode === 'standard' && this.renderer && hands?.length ? withHands({ layers, hands }) : layers;
    if (all !== layers) {
      for (const w of windows) w.at = w.at < layers.length ? all.indexOf(layers[w.at]) : all.length;
      layers.splice(0, layers.length, ...all);
    }
    layers.push(...posted);
    const bgImage = project.background.imageAssetId && this.bgImage?.id === cardFaceKey(project) ? wornFace(project, this.bgImage.bmp) : null;
    // a hole through a folded card: the page behind shows (burn/underPage.ts, loaded only then)
    let underImage: ImageBitmap | null = null;
    if (project.opening && project.burn) {
      if (this.under) underImage = this.under.underImage(project, () => this.requestRender());
      else void this.loadUnder().then(() => this.requestRender());
    }
    const { on, light } = candleOf(project);
    const lit = on && !behindView && !byLamp && !isWorkingView(project);
    const candle: CandleInput | undefined = lit || windows.length ? { lit, light, print: project.candle?.print === true, windows, behind } : undefined;
    if (behindView) return this.backOf({ project, style, layers, backgroundImage: null, candle, workSurface: this.matOnScreen() }, behind);
    const card: RenderInput = { project, style, layers, ...(hands?.length && all === layers ? { hands } : {}), backgroundImage: bgImage ?? cardSheetImage(project), underImage, workSurface: this.matOnScreen() };
    if (onScreen) card.shown = this.shownNow(project);
    return candle ? { ...card, candle } : card;
  }

  private shownKept: { id: string; rect: readonly number[]; full: readonly boolean[] } | null = null;
  /**
   * The part of the picture the screen draws. Every other size of it is drawn anew, so in a drag a side that needs more gets all the file
   * has there at once, and none gives room back before the hand lets go.
   */
  private shownNow(project: Project): [number, number, number, number] {
    const now = screenRect(project), had = this.interacting && this.shownKept?.id === project.id ? this.shownKept : null;
    const file = had ? layoutOf(project).frameRect : now;
    // (left and top grow downwards, right and bottom upwards)
    const full = now.map((v, i) => !!had && (had.full[i] || (i < 2 ? v < had.rect[i] : v > had.rect[i])));
    const rect = now.map((v, i) => {
      if (!had) return v;
      const out = full[i] ? file[i] : i < 2 ? Math.min(v, had.rect[i]) : Math.max(v, had.rect[i]);
      return i < 2 ? Math.max(file[i], out) : Math.min(file[i], out);
    }) as [number, number, number, number];
    this.shownKept = { id: project.id, rect, full };
    return rect;
  }

  /** An engine beside the one on screen has no desk of its own: its pictures show the mat the user looks at. */
  private matOnScreen(): ViewState['workSurface'] {
    return this.view.workSurface ?? engine.view.workSurface;
  }

  /**
   * The card as this engine draws it. Some of what draws with an engine of its own does not know shapes yet: there the card is its
   * rectangle (the interface says so, ui/cardShape/words.ts). From a card that opens nothing sticks out: it could not be shut.
   */
  asDrawn(p: Project): Project {
    // (creases that came through from the other pages)
    p = creasesDrawn(p);
    // (holes poked through the card: every way of drawing it looks through them, holes/drawn.ts)
    // (last, the inside of a gold card: its holes go by the sheet's own paper, model/pages.ts)
    return asBackSide(withHoles(!this.shapes ? asRectangle(p) : p.opening ? asCut(p) : p));
  }
  /** Draws cards with a shape, and pieces that stick out. An engine off screen only when its owner is ready for such pictures. */
  shapes = true;

  private under: typeof import('../burn/underPage') | null = null;
  private async loadUnder(): Promise<typeof import('../burn/underPage')> {
    return (this.under ??= await import('../burn/underPage'));
  }

  /** Looking behind the card (not mirrored: everything stays where it is on the front): the front is a ghost. */
  private backOf(input: RenderInput, behind: RenderLayer[]): RenderInput {
    const ghost = <T extends object>(o: T, make: (o: T) => T): T => {
      let g = this.ghosts.get(o) as T | undefined;
      if (!g) this.ghosts.set(o, (g = make(o)));
      return g;
    };
    const front = input.layers.map((rl) => ({ ...rl, layer: ghost(rl.layer, (l) => ({ ...l, opacity: 0.16 * (l.opacity ?? 1) })) }));
    const top = Math.max(0, ...front.map((r) => r.baseHeightMm + r.elevationMm));
    return {
      ...input,
      project: { ...input.project, background: ghost(input.project.background, (b) => ({ ...b, imageAssetId: null })) },
      layers: [...front, ...behind.map((rl) => ({ ...rl, baseHeightMm: top }))],
      candle: input.candle && { ...input.candle, behind: [] },
    };
  }

  /** `line` undefined: not looked for yet; null: nothing of it is torn, or `out` is there. `job`: until it has been torn beside the page. */
  private ownCache = new WeakMap<BuiltLayer, { mk: string; line?: OwnLine | null; out: { runs: number[][]; built: BuiltLayer } | null; job?: Promise<void>; layer?: [Layer, Layer] }>();
  /** Per layer: what it was last drawn as, and since when (it is torn once it has lain still). */
  private ownSeen = new Map<string, { sig: string; since: number }>();
  /** Tears being worked out beside the page. */
  private ownPending = new Set<Promise<unknown>>();
  /** Those of ownSoon that a picture is asked for after. */
  private ownAsked = new WeakSet<Promise<void>>();
  /** In the last input for the screen something still waits until it has lain still. */
  private ownWaits = false;
  private ownName(project: Project, rl: RenderLayer): string {
    const l = rl.layer;
    return `${cardOutline(project)?.key}|${l.seed}|${l.overEdge}|${project.background.overEdge}|${Array.from(rl.layerMatrix).map((v) => v.toFixed(3)).join(',')}`;
  }
  /** The tearing of a layer beside the page: its line in steps, its pieces in a worker. Null: it is there, or has to be made here. */
  private ownSoon(project: Project, rl: RenderLayer, mk: string): Promise<void> | null {
    const built = rl.built!, had = this.ownCache.get(built);
    if (had?.mk === mk) return had.job ?? null;
    const pool = getPiecePool();
    if (!pool) return null;
    const h: NonNullable<typeof had> = { mk, out: null };
    this.ownCache.set(built, h);
    return (h.job = (async () => {
      try {
        const line = await runInSteps(ownLineSteps(project, rl.layer, built, rl.layerMatrix)).done;
        // (a file could not wait and made it: ownNow)
        if (h.out || h.line !== undefined) return;
        if (!(h.line = line ?? null)) return;
        const { near, opts, runs } = h.line;
        const { reply } = await pool.submit((id) => ({ type: 'kept', id, pieces: near.map(keptToWire), opts }), { priority: 1 }).promise;
        if (reply.type !== 'kept' || h.out) return;
        const back = reply.pieces.map((w) => keptFromWire(w, near.find((p) => p.key === w.key)!));
        h.out = { runs, built: ownBuilt(h.line!, built, back).built };
        h.line = null;
      } catch {
        // (no worker: torn here the next time it is drawn)
      } finally {
        h.job = undefined;
      }
    })());
  }
  /** What ownSoon has not made is made here. */
  private ownNow(project: Project, rl: RenderLayer, mk: string): NonNullable<ReturnType<Engine['ownCache']['get']>> {
    const built = rl.built!;
    let h = this.ownCache.get(built);
    if (h?.mk !== mk) this.ownCache.set(built, (h = { mk, out: null }));
    if (h.line === undefined) h.line = ownLine(project, rl.layer, built, rl.layerMatrix);
    if (h.line) (h.out = ownBuilt(h.line, built, keptPieces(h.line.near, h.line.opts))), (h.line = null);
    return h;
  }
  /**
   * A layer across a torn card edge, torn along its own line (build/ownTear.ts): its pieces, and a layer that says so to the
   * views (`fromDesk.torn` for the band and hairs of a torn run, `overEdge` 'out' as it trims itself). On screen
   * (`onScreen`) a layer being moved, turned or scaled keeps today's trim at the card's line until it has lain still for a
   * moment, and the tearing runs beside the page; an export or a photo has it torn before it draws (edgesReady), or tears it at once, here.
   */
  private ownEdge(project: Project, rl: RenderLayer, onScreen: boolean): RenderLayer {
    const built = rl.built!, l = rl.layer, mk = this.ownName(project, rl);
    let hit = this.ownCache.get(built);
    if (onScreen && hit?.mk !== mk) {
      const sig = `${built.version}|${mk}`, now = performance.now();
      const seen = this.ownSeen.get(l.id);
      // (the first time a layer is seen it is torn at once: a card opened, a page turned)
      if (!seen) this.ownSeen.set(l.id, { sig, since: now - OWN_EDGE_STILL_MS });
      else if (seen.sig !== sig) (seen.sig = sig), (seen.since = now);
      if (now - this.ownSeen.get(l.id)!.since < OWN_EDGE_STILL_MS) {
        this.ownWaits = true;
        setTimeout(() => this.requestRender(), OWN_EDGE_STILL_MS + 10);
        return rl;
      }
    }
    const job = onScreen ? this.ownSoon(project, rl, mk) : null;
    if (job) {
      if (!this.ownAsked.has(job)) {
        this.ownAsked.add(job);
        const done = job.then(() => {
          this.ownPending.delete(done);
          this.emitStatus();
          this.requestRender();
        });
        this.ownPending.add(done);
        this.emitStatus();
      }
      return rl;
    }
    hit = this.ownCache.get(built);
    if (hit?.mk !== mk || (!hit.out && hit.line !== null)) hit = this.ownNow(project, rl, mk);
    if (!hit.out) return rl;
    if (hit.layer?.[0] !== l) hit.layer = [l, { ...l, overEdge: 'out', fromDesk: { ...(l.fromDesk ?? { v: 1 }), torn: [...(l.fromDesk?.torn ?? []), ...hit.out.runs] } }];
    return { ...rl, layer: hit.layer[1], built: hit.out.built };
  }

  /** Before a card is drawn that nobody sees change (a file, another page, a small picture): its torn edges are made beside the page. */
  private async edgesReady(asked: Project): Promise<void> {
    const project = charredUnder(this.asDrawn(asked));
    // (again if other cards' have pushed it out meanwhile: only a few are kept)
    for (let n = 0, wait = edgeSoon(project); wait && n < 3; n++, wait = edgeSoon(project)) await wait;
    if (!this.tearsPieces(project)) return;
    const gi = groupIndex(project);
    await Promise.all(project.layers.map((layer) => {
      const built = isBuiltLayer(layer) && gi.visible(layer) && !isWindow(layer) && !isBehind(layer) && layer.kind !== 'craft' ? this.builder.latest(layer.id) : undefined;
      if (!built) return null;
      const rl: RenderLayer = { layer, built, baseHeightMm: 0, elevationMm: 0, layerMatrix: layerMatrix(layer, built) };
      return this.ownSoon(project, rl, this.ownName(project, rl));
    }));
  }
  /** (a torn card: what lies across its edge tears along a line of its own, build/ownTear.ts. Not where Standard draws the card as its
   * plain rectangle, with nothing around it: there is no torn edge to see there) */
  private tearsPieces(project: Project): boolean {
    return !!cardOutline(project)?.torn && (this.mode !== 'standard' || layoutOf(project).surround !== 'none');
  }

  /** The card whose torn edge is being made for the screen; the one whose edge came last and is not in a picture yet; what the last picture was made from. */
  private edgeOf: Project | null = null;
  private edgeCame: Project | null = null;
  private lastAsked: { input: RenderInput; as: string } | null = null;
  private viewedAs = (): string => `${this.behindView}|${this.byLamp}|${this.renderOn}|${this.mode}`;
  /**
   * What the next picture is made from when the torn edge of this card is still on its way from a worker (build/cardEdgeSoon.ts): the input of the last
   * picture, or, when the card goes on changing (a slider), the last one whose edge has come; null: no picture of this card is there yet. Undefined: it is there,
   * or a hand is at work and the page makes it, as ever.
   */
  private edgeAway(p: Project): RenderInput | Project | null | undefined {
    if (this.interacting || this.pointersDown.size) return undefined;
    const came = this.edgeCame;
    this.edgeCame = null;
    const wait = edgeSoon(this.asDrawn(p));
    if (!wait) return undefined;
    if (!this.edgeOf) {
      this.edgeOf = p;
      const done = wait.then(() => {
        this.edgeCame = this.edgeOf;
        this.edgeOf = null;
        this.ownPending.delete(done);
        this.emitStatus();
        this.requestRender();
      });
      this.ownPending.add(done);
      this.emitStatus();
    }
    if (came && came.id === p.id && !edgeSoon(this.asDrawn(came))) return came;
    const was = this.lastAsked;
    if (!was || was.as !== this.viewedAs()) return null;
    const { id, canvas } = was.input.project;
    return id === p.id && canvas.widthPx === p.canvas.widthPx && canvas.heightPx === p.canvas.heightPx ? was.input : null;
  }

  private tapeCache = new WeakMap<Layer, { mk: string; out: ReturnType<typeof tapeTear>; whole?: Layer; holes: OwnEdge | null }>();
  /** Tape across a torn card edge (build/ownTear.ts tapeTear): paper tape torn on its own line, film whole over the table. As ownEdge, it waits until it lies still.
   *  And tape with holes in it, or burnt through (build/tapeHoles.ts), on any card. */
  private ownTape(project: Project, rl: RenderLayer, onScreen: boolean, torn: boolean): RenderLayer {
    const l = rl.layer;
    if (l.kind !== 'tape') return rl;
    const mk = `${torn && cardOutline(project)?.key}|${l.seed}|${l.tape}|${l.lengthMm}|${l.widthMm}|${l.laid?.skill}|${l.overEdge}|${project.background.overEdge}|${Array.from(rl.layerMatrix).map((v) => v.toFixed(3)).join(',')}`;
    let hit = this.tapeCache.get(l);
    if (hit?.mk !== mk) {
      if (onScreen && torn) {
        const now = performance.now(), seen = this.ownSeen.get(l.id);
        if (!seen) this.ownSeen.set(l.id, { sig: mk, since: now - OWN_EDGE_STILL_MS });
        else if (seen.sig !== mk) (seen.sig = mk), (seen.since = now);
        if (now - this.ownSeen.get(l.id)!.since < OWN_EDGE_STILL_MS) {
          setTimeout(() => this.requestRender(), OWN_EDGE_STILL_MS + 10);
          return rl;
        }
      }
      const out = torn ? tapeTear(project, l, rl.layerMatrix) : null;
      this.tapeCache.set(l, (hit = { mk, out, holes: tapeHoles(project, out === 'whole' ? { ...l, overEdge: 'out' } : l, rl.layerMatrix, out && out !== 'whole' ? out.torn : null) }));
    }
    const holes = hit.holes ? { ownEdge: hit.holes } : null;
    if (!hit.out) return holes ? { ...rl, ...holes } : rl;
    if (hit.out === 'whole') return { ...rl, ...holes, layer: (hit.whole ??= { ...l, overEdge: 'out' }) };
    if (holes) return { ...rl, ...holes };
    return { ...rl, ownEdge: hit.out.torn };
  }

  private letterCache = new WeakMap<BuiltLayer, { at: object; out: { built: BuiltLayer; pose: LetterPose | null }[] }>();
  /** Lettering of a crumpled card: the letters that let go hang where they hang, or are gone (crumple/record.ts). */
  private looseLetters(project: Project, rl: RenderLayer): RenderLayer[] {
    const loose = project.crease!.letters![rl.layer.id];
    if (!loose || rl.layer.kind !== 'text' || rl.layer.text !== loose.text) return [rl];
    const built = rl.built!;
    let hit = this.letterCache.get(built);
    if (!hit || hit.at !== loose) {
      const no = (key: string): string => /\d+$/.exec(key)?.[0] ?? key;
      const out = [{ built: { ...built, pieces: built.pieces.filter((p) => !loose.at[no(p.key)]) }, pose: null as LetterPose | null }];
      for (const [k, pose] of Object.entries(loose.at)) if (!pose.gone) out.push({ built: { ...built, pieces: built.pieces.filter((p) => no(p.key) === k) }, pose });
      this.letterCache.set(built, (hit = { at: loose, out: out.filter((o) => o.built.pieces.length) }));
    }
    return hit.out.map(({ built: part, pose }) => {
      if (!pose) return { ...rl, built: part };
      const p = part.pieces[0];
      const [x, y] = mat3Apply(rl.layerMatrix, p.x + p.width / 2, p.y + p.height / 2);
      return { ...rl, built: part, layerMatrix: mat3Mul(mat3Mul(mat3Mul(mat3Translate(x + pose.dx, y + pose.dy), mat3Rotate(pose.turn)), mat3Translate(-x, -y)), rl.layerMatrix) };
    });
  }

  private footprints(built: BuiltLayer, m: Mat3): Footprint[] {
    const mk = m.join(',');
    const hit = this.fpCache.get(built);
    if (hit && hit.mk === mk) return hit.fp;
    const fp = layerFootprints(built, m);
    this.fpCache.set(built, { mk, fp });
    return fp;
  }

  private overlapping(a: Footprint[], b: Footprint[]): boolean {
    let row = this.olCache.get(a);
    if (!row) this.olCache.set(a, (row = new WeakMap()));
    let v = row.get(b);
    if (v === undefined) row.set(b, (v = layersOverlap(a, b)));
    return v;
  }

  private newKit(gl: WebGL2RenderingContext): GLKit {
    const kit = new GLKit(gl);
    // (while it warms up there is no picture yet, or only the kept one: nothing is put off)
    kit.hand = (shortPause): Hand => {
      const now = performance.now(), still = shortPause ? SHORT_PAUSE_MS : HAND_STILL_MS;
      if (this.warming) return 0;
      if (this.pointersDown.size || now - this.lastWorkAt < still) return 2;
      return now - this.lastInputAt < still ? 1 : 0;
    };
    return kit;
  }

  /** How long the hand has rested, ms: no key in a field, no drag, no wheel; 0 while the button is down. */
  handRestsFor(): number {
    return this.pointersDown.size ? 0 : performance.now() - this.lastWorkAt;
  }

  // ---- the candle's flame ----------------------------------------------------------------------
  private noteInput(): void {
    this.lastInputAt = performance.now();
    // (it stays `resting` until a frame really starts the flame again: one that comes to nothing, while programs compile, must not end it)
    if (this.flameRests) this.requestRender();
  }

  private stopFlame(): void {
    if (this.flameTimer) clearTimeout(this.flameTimer);
    this.flameTimer = 0;
  }

  /** While the candle is lit and somebody looks, the light is drawn again a few times a second (Renderer.relight: one pass). */
  private scheduleFlame(input: RenderInput): void {
    this.stopFlame();
    this.flameRests = false;
    if (!input.candle?.lit || !candleCode()) return;
    const still = prefersReducedMotion();
    if (still && this.renderer) this.renderer.flame = STEADY;
    if (!flameMoves({ lit: true, hidden: document.visibilityState === 'hidden', reducedMotion: still, sinceInputMs: performance.now() - this.lastInputAt, busy: this.interacting })) {
      this.flameRests = !this.interacting;
      return;
    }
    const next = (): void => {
      this.flameTimer = 0;
      if (!this.renderer) return;
      if (this.raf || this.interacting || this.warming) {
        this.flameTimer = setTimeout(next, 1000 / FLAME_FPS); // (not now: another frame is on its way, or none can be drawn)
        return;
      }
      this.flameClock += 1 / FLAME_FPS;
      this.renderer.flame = flameAt(this.flameClock);
      this.frame(true);
    };
    this.flameTimer = setTimeout(next, 1000 / FLAME_FPS);
  }

  /** `quiet`: only the flame moved. */
  private frame(quiet = false): void {
    stir();
    if (!this.renderer || !this.project || !this.canvas) return;
    // rendering now would compile the remaining shader programs synchronously (frozen UI)
    if (this.warming) return;
    // (nor an empty card for somebody who has just asked for theirs: it took the page's time from that one)
    if (!this.lastResult && !this.project.layers.length && this.opts.viewport !== false && firstPictureWaits()) return void setTimeout(() => this.requestRender(), 30);
    // (nor without the table that it lies on, or its own sheet: the picture before this one stays until that is there)
    const sheet = this.renderer.sheetFor?.(this.renderOn ? this.project : workingView(this.project), this.project.layers.length ? undefined : extraLayers(this.project), this.view.zoom * (window.devicePixelRatio || 1));
    if (sheet) return void sheet.then(() => this.requestRender());
    const c = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const W = Math.round(c.clientWidth * dpr);
    const H = Math.round(c.clientHeight * dpr);
    // (in a new browser: a canvas takes its size when the graphics process is through with what was sent before, and the page waits for it)
    if (!this.lastResult && (c.width !== W || c.height !== H) && !this.atRest()) return void setTimeout(() => this.requestRender(), 4);
    this.drawing?.(this.view, this.project);
    this.swapRoom = this.first ? Infinity : SWAP_TEXELS;
    this.first = false;
    if (c.dataset?.blank !== undefined) delete c.dataset.blank;
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    }
    this.view.viewportW = c.clientWidth;
    this.view.viewportH = c.clientHeight;
    this.view.dpr = dpr;
    // render view off: the working view (same layers and builds, plain work light, Clean capture, no table)
    const now0 = this.renderOn ? this.project : workingView(this.project), away = this.edgeAway(now0);
    if (away === null) return;
    const before = away && 'layers' in away && 'project' in away ? away : null, src = away && !before ? (away as Project) : now0, make = () => before ?? this.renderInput(src, this.behindView, this.byLamp, true);
    // (a held piece dragged: the last input with the piece where it is now; everything in it was brought in already)
    const held = !this.behindView && !this.byLamp ? this.renderer.heldInputFor?.(src, this.view, make) : undefined, asked = held?.input ?? make();
    if (!held?.quick && !before) this.bringIn(asked);
    this.lastAsked = { input: asked, as: this.viewedAs() };
    // (3D paper builds a card of which much changed in steps: meanwhile the picture is wholly of the one from before)
    const input = this.renderer.shownFor?.(asked) ?? asked;
    if (this.heldBack) this.requestRender();
    // [W2] did the GPU finish the last frame before this one started? (a fence, never waited for)
    const gl = this.gl;
    if (gl) this.seeFence(gl);
    // (one scale for a drag: another one is another picture, drawn whole. It may drop once, where the picture is being drawn whole anyway)
    const behind = gpuSlow(this.gpuBusy);
    if (!this.interacting) this.dragSlow = null;
    else if (this.dragSlow === null || (behind && this.renderer.drewWhole !== false)) this.dragSlow = behind;
    const slow = this.dragSlow ?? behind;
    const zoomMoved = this.lastFrameZoom !== null && this.view.zoom !== this.lastFrameZoom;
    // a wheel glide says where it ends: drawn once for there (Renderer.renderGlide), and sharp the moment it lands. A single jump (the
    // zoom buttons, Fit) is drawn as it will stay at once; only zoom steps that keep coming get drafts
    const to = this.view.orbit || this.interacting ? null : this.landing?.() ?? null;
    const land = to && to.zoom !== this.view.zoom ? to : null;
    const now = performance.now(), zoomAtOnce = !land && (this.gliding || now - this.zoomMovedAt > ZOOM_ALONE_MS);
    this.gliding = !!land;
    if (zoomMoved) this.zoomMovedAt = now;
    // (asked for by the next step itself it comes a screen frame late: that step is made in the frame's own turn, after which nothing is
    // drawn any more, and only every second frame of the zoom showed something new)
    if (land && zoomMoved) this.requestRender();
    this.lastFrameZoom = this.view.zoom;
    const panMoved = !zoomMoved && this.lastFramePan !== null && (this.view.panX !== this.lastFramePan[0] || this.view.panY !== this.lastFramePan[1]);
    this.lastFramePan = [this.view.panX, this.view.panY];
    const S = viewScale(this.view.zoom, dpr);
    // the tilted view of a 3D mode draws itself onto the canvas; the straight-down path below never runs for it
    if (this.view.orbit && this.renderer.renderOrbit) {
      try {
        this.lastResult = null;
        this.renderer.renderOrbit(input, this.view, { interacting: this.interacting });
        this.afterModeFrame();
      } catch (e) {
        console.error('render failed', e);
      }
      this.listeners.forEach((f) => f());
      return;
    }
    try {
      const unseen = this.lifted && this.liftedAs === this.project && !!this.lastResult;
      if (unseen) {
        this.renderer.cardAway = true;
        this.renderer.present(this.lastResult!, this.view, input);
        if (gl) this.placeFence(gl);
        this.listeners.forEach((f) => f());
        return;
      }
      if (this.preparing) this.freeSpares();
      const glide = land && this.renderer.renderGlide?.(input, this.view, land);
      if (glide) this.lastResult = glide;
      else if (isViewScale(S) && this.renderer.ready) {
        // [W2] S = zoom x dpr above 1: the view frame, the visible region at S (design 3.2). Pan and wheel never set
        // `interacting` (Z10); a drag renders at S unless the GPU falls behind; a zoom step renders a 1/8-octave draft and
        // the settle signal (SETTLE_MS after the last frame) re-renders at S exactly.
        const mode: ViewMode = this.interacting ? (slow ? 'interact-slow' : 'interact') : zoomMoved && !zoomAtOnce ? 'glide' : panMoved ? 'pan' : 'exact';
        // ('pan' draws exact unless the exact plan cannot hold a pan: the Renderer then plans a draft, panDraftWanted)
        if (this.preparing) this.freeSpares('view');
        this.lastResult = this.renderer.renderView(input, this.view, { scale: targetViewScale(S, mode), draft: mode !== 'exact' && mode !== 'pan', panning: mode === 'pan' });
      } else {
        // Render the composite at the resolution the viewport needs (never above full res). A drag halves it only while
        // the GPU falls behind (it was always halved: the frame popped sharp on release, gate G5).
        let scale = wholeScale(this.view.zoom * dpr);
        if (this.interacting && slow) scale = Math.min(scale, 0.5);
        if (this.preparing) this.freeSpares('whole');
        this.lastResult = this.renderer.render(input, scale, { draft: this.interacting, view: this.view });
      }
      if (this.preparing) this.freeSpares();
      this.renderer.cardAway = this.lifted;
      this.renderer.present(this.lastResult, this.view, input);
      if (gl) this.placeFence(gl);
      // GPU memory hygiene
      const keep = new Set<string>();
      for (const rl of input === asked ? input.layers : [...input.layers, ...asked.layers]) rl.built?.pieces.forEach((p) => keep.add(p.version));
      for (const v of this.readied) keep.add(v);
      if (input.candle) for (const rl of [...input.candle.behind, ...input.candle.windows.map((w) => w.rl)]) rl.built?.pieces.forEach((p) => keep.add(p.version));
      for (const rl of input.layers) if (rl.built?.craft) keep.add(rl.built.version);
      this.renderer.gc(keep);
      this.scheduleFlame(input);
      if (quiet) return;
      this.scheduleSettle();
      this.scheduleLookTick(input);
      this.afterModeFrame();
    } catch (e) {
      console.error('render failed', e);
    }
    this.listeners.forEach((f) => f());
  }

  /** The compile whose end already has a frame asked for (Renderer.pieceWait). */
  private pieceWaited: Promise<void> | null = null;

  /** A progressive mode asks for its next frame here; the standard renderer has neither member. */
  private afterModeFrame(): void {
    this.emitStatus();
    const wait = this.renderer?.pieceWait?.();
    if (wait && wait !== this.pieceWaited) {
      this.pieceWaited = wait;
      void wait.then(() => this.requestRender());
    }
    if (this.renderer?.wantsFrame?.()) this.requestRender();
    if (this.renderer?.progress) this.emitMode();
  }

  /**
   * VHS 'Animate' (viewport only, off by default): while the look in `input` animates and nothing is being dragged, the last
   * rendered frame is presented again every LOOK_TICK_MS with a new look clock. Only the card composite and the desk are
   * redrawn; the scene render, the capture passes and the exports never run for a tick.
   */
  private scheduleLookTick(input: RenderInput): void {
    if (this.lookTimer) clearTimeout(this.lookTimer);
    this.lookTimer = 0;
    if (this.interacting || !this.renderer?.lookAnimates?.(input)) return;
    this.lookTimer = setTimeout(() => {
      this.lookTimer = 0;
      const r = this.renderer;
      const project = this.project;
      if (!r || !project || !this.lastResult || this.raf || this.interacting || this.warming || this.heldBack || !this.pictureIsCurrent()) return;
      const next = this.renderInput(this.renderOn ? project : workingView(project), this.behindView, this.byLamp, true);
      try {
        r.present(this.lastResult, this.view, next);
      } catch (e) {
        console.error('look tick failed', e);
        return;
      }
      this.scheduleLookTick(next);
    }, LOOK_TICK_MS);
  }

  /**
   * [RV5] The settle signal: SETTLE_MS after the last frame (no interaction in progress) the renderer may run its
   * settled-frame stage (native raster modes: error diffusion, adaptive palettes); if that changed the image,
   * the frame is presented again. Optical captures have no such stage (Renderer.settle() returns false).
   */
  private scheduleSettle(): void {
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => {
      this.settleTimer = 0;
      if (this.interacting || !this.renderer) return;
      // [W2] a draft view frame (a zoom glide step) is re-rendered at S exactly once the zoom has rested
      const draftView = this.lastResult?.mode === 'view' && !!this.lastResult.draft;
      if (this.renderer.settle() || draftView || this.renderer.matMoved?.()) this.requestRender();
      else if (this.renderer.loose?.()) this.scheduleRest(REST_MS);
    }, SETTLE_MS);
  }

  /** Since when it waits for something on its way, and with which card: an edit or the hand starts that anew. */
  private restDue: { of: Project | null; at: number } | null = null;
  /** One whole drawing for all that was moved before it. A hand that is at it goes first: then it waits again (every new frame starts the wait anew). */
  private scheduleRest(ms: number): void {
    this.settleTimer = setTimeout(() => {
      this.settleTimer = 0;
      if (!this.renderer?.loose?.()) return;
      const left = this.pointersDown.size || this.interacting || this.raf ? REST_MS : this.lastInputAt + REST_MS - performance.now();
      if (left > 0) return this.scheduleRest(left);
      // (an answer that comes is drawn, and that starts the wait anew)
      if (this.renderer.awaits?.()) {
        const now = performance.now();
        if (this.restDue?.of !== this.project || this.lastInputAt > this.restDue!.at) this.restDue = { of: this.project, at: now };
        const more = this.restDue!.at + REST_AWAITED_MS - now;
        if (more > 0) return this.scheduleRest(Math.min(REST_MS, more));
      }
      this.restDue = null;
      this.renderer.exactAgain?.();
      this.requestRender();
    }, ms);
  }

  /**
   * [W2] Dev / gate hook (tests/zoom/equiv.mjs): the pixels of the view frame's region, or null when the last frame was
   * drawn by the whole-frame path (S <= 1). { S, tileX, tileY, width, height, data }: RGBA8, row 0 = the region's top row.
   */
  readViewRegion(): { S: number; tileX: number; tileY: number; width: number; height: number; data: Uint8Array } | null {
    return this.renderer?.readViewRegion?.() ?? null;
  }

  // ---- hit testing / geometry ------------------------------------------------------------------

  /** The lines a piece is going to be cut along (planned.ts), as long as there is no cut of it; null also for one that cannot be made. */
  planned(p: Project, l: Layer): Planned | null {
    return this.builder.latest(l.id) || this.builder.failed(l.id) ? null : plannedOf(p, l);
  }

  /** Top-most visible, unlocked layer under the canvas point (piece cut outlines, tape strips, glue strokes). */
  hitTest(x: number, y: number, opts: { includeLocked?: boolean } = {}): string | null {
    const p = this.project;
    if (!p) return null;
    const pxmm = pxPerMm(p.canvas.dpi);
    const gi = groupIndex(p);
    for (let i = p.layers.length - 1; i >= 0; i--) {
      const l = p.layers[i];
      if (!gi.visible(l) || (gi.locked(l) && !opts.includeLocked) || !inView(l, this.behindView)) continue;
      if (l.kind === 'tape') {
        const [lx, ly] = mat3Apply(mat3Invert(layerMatrix(l, null)), x, y);
        // (the strip as it lies: turned and pinched by the hand, glue/tapePose.ts)
        if (pointInRings([tapeRingPx(l, pxmm)], lx, ly)) return l.id;
        continue;
      }
      if (l.kind === 'glue') {
        if (!l.strokes.length) continue;
        const [lx, ly] = mat3Apply(mat3Invert(layerMatrix(l, null)), x, y);
        // stroke widths scale with the layer; the extra tolerance is in canvas mm
        if (hitGlueStrokes(l.strokes, lx, ly, pxmm, GLUE_HIT_TOL_MM / Math.max(1e-3, Math.abs(l.transform.scale)))) return l.id;
        continue;
      }
      if (l.kind === 'craft') {
        const [lx, ly] = mat3Apply(mat3Invert(layerMatrix(l, null)), x, y);
        if (hitCraft(p, l, pxmm, lx, ly)) return l.id;
        continue;
      }
      const built = this.builder.latest(l.id);
      if (!built) {
        // just laid down and still being cut: it lies on top all the same
        const is = this.planned(p, l);
        if (is && onPlanned(is, ...mat3Apply(mat3Invert(layerMatrix(l, null)), x, y))) return l.id;
        continue;
      }
      const inv = mat3Invert(layerMatrix(l, built));
      const [lx, ly] = mat3Apply(inv, x, y);
      for (const piece of built.pieces) if (pointInRings(piece.rings, lx, ly)) return l.id;
    }
    return null;
  }

  /**
   * World-space (canvas px) outline rings of a layer, for selection overlays: cut outlines of the
   * pieces, the tape strip's rectangle, or the outline around each glue stroke.
   */
  outlines(layerId: string): [number, number][][] {
    const p = this.project;
    const l = p?.layers.find((x) => x.id === layerId);
    if (!p || !l) return [];
    if (l.kind === 'tape') {
      const m = layerMatrix(l, null);
      return [tapeRingPx(l, pxPerMm(p.canvas.dpi)).map(([x, y]) => mat3Apply(m, x, y))];
    }
    if (l.kind === 'glue') {
      const m = layerMatrix(l, null);
      const k = pxPerMm(p.canvas.dpi);
      return l.strokes.map((s) => strokeOutline(s.points, (s.widthMm * k) / 2).map(([x, y]) => mat3Apply(m, x, y))).filter((r) => r.length > 2);
    }
    if (l.kind === 'craft') {
      const m = layerMatrix(l, null);
      return craftRings(p, l, pxPerMm(p.canvas.dpi)).map((r) => r.map(([x, y]) => mat3Apply(m, x, y)));
    }
    const built = this.builder.latest(l.id);
    if (!built) return [];
    const m = layerMatrix(l, built);
    return built.pieces.flatMap((pc) => pc.rings.map((r) => r.map(([x, y]) => mat3Apply(m, x, y))));
  }

  /** Bounding box (canvas px) of a layer, or null. */
  layerBounds(layerId: string): Box | null {
    const p = this.project;
    const l = p?.layers.find((x) => x.id === layerId);
    if (!p || !l) return null;
    if (l.kind === 'tape') {
      const m = layerMatrix(l, null);
      return ptsBox(tapeRingPx(l, pxPerMm(p.canvas.dpi)).map(([x, y]) => mat3Apply(m, x, y)));
    }
    if (l.kind === 'glue') {
      const b = localBoxOf(p, l);
      if (!b) return null;
      const m = layerMatrix(l, null);
      return ptsBox(boxCorners(b).map(([x, y]) => mat3Apply(m, x, y)));
    }
    if (l.kind === 'craft') {
      const m = layerMatrix(l, null);
      return ptsBox(boxCorners(craftLocalBox(p, l, pxPerMm(p.canvas.dpi))).map(([x, y]) => mat3Apply(m, x, y)));
    }
    const built = this.builder.latest(l.id);
    if (!built) return null;
    return worldBox(built, layerMatrix(l, built));
  }

  /** How many screen px of the box round a layer are in the view; 0: none, it is out of sight. */
  private onScreenPx(layerId: string): number {
    const b = this.layerBounds(layerId), { zoom, panX, panY, viewportW, viewportH, orbit } = this.view;
    if (!b) return 1;
    const w = (b.x1 - b.x0) * zoom, h = (b.y1 - b.y0) * zoom;
    // (seen from the side, or not shown yet: all of it counts)
    if (orbit || !(viewportW > 0 && viewportH > 0)) return Math.max(1, w * h);
    const across = Math.min(viewportW, b.x1 * zoom + panX) - Math.max(0, b.x0 * zoom + panX), down = Math.min(viewportH, b.y1 * zoom + panY) - Math.max(0, b.y0 * zoom + panY);
    return across > 0 && down > 0 ? across * down : 0;
  }

  // ---- what hands left on it (src/marks): its program is fetched once the card is seen, and planned anew whenever the card has come to rest
  private handsOf: typeof import('../marks/layers')['HandMarks'] | null = null;
  private handsComing: Promise<void> | null = null;
  /** The marks on the card on screen, and those of the last picture for a file or a photo: that may be of another card, or of another page. */
  private hands: HandMarks | null = null;
  private handsInFile = new Map<string, HandMarks>();
  private handsSoon: ReturnType<typeof setTimeout> | 0 = 0;
  /** The card as it lay when its marks were last asked for. */
  private handsFor = '';

  private loadHands(): Promise<void> {
    // (what was rubbed off lies on the bumps of the paper)
    return (this.handsComing ??= Promise.all([import('../marks/layers'), import('../build/inkClient').then((m) => m.bumpsReady())]).then(([{ HandMarks }]) => {
      this.handsOf = HandMarks;
      if (this.renderer) this.requestRender();
    }, () => void (this.handsComing = null)));
  }

  private handsOn(project: Project, layers: readonly RenderLayer[], onScreen: boolean): HandMark[] | undefined {
    if (!handsShow(project)) return undefined;
    if (!this.handsOf) {
      if (!onScreen || this.lastResult) void this.loadHands();
      return undefined;
    }
    const ppm = pxPerMm(project.canvas.dpi);
    const hands = (this.hands ??= new this.handsOf());
    const along = this.mode === 'standard';
    // (in the hand nothing is planned anew)
    if (onScreen && this.interacting) return hands.lying(layers, along);
    const key = hands.keyOf(project, layers);
    if (hands.key === key) return hands.lying(layers, along);
    if (!onScreen) {
      // (a folded card asks for all its pages, one after the other)
      let of = this.handsInFile.get(key);
      if (!of) {
        (of = new this.handsOf()).plan(project, layers, ppm);
        this.handsInFile.set(key, of);
        if (this.handsInFile.size > 6) this.handsInFile.delete(this.handsInFile.keys().next().value!);
      }
      return of.lying(layers, along);
    }
    if (this.handsFor !== key) {
      this.handsFor = key;
      if (this.handsSoon) clearTimeout(this.handsSoon);
      // (as they are now: once the marks are known they are put among these very layers)
      const now = [...layers];
      const go = (): void => {
        this.handsSoon = 0;
        if (this.interacting) return void (this.handsFor = ''); // (letting go draws again, and asks again)
        // (not while the pieces are still being cut)
        if (this.builder.getStatus().building) return void (this.handsSoon = setTimeout(go, 150));
        // (in steps: the hand goes on; what it begins meanwhile makes a newer plan, which drops this one)
        void runInSteps(hands.inSteps(project, now, ppm), { key: 'hands', urgency: SOON }).done.then(() => this.requestRender());
      };
      this.handsSoon = setTimeout(go, 60);
    }
    return hands.lying(layers, along);
  }

  /** Waits until all visible layers have a full (non-preview) build of the current project state. */
  async whenIdle(): Promise<void> {
    for (let guard = 0; guard < 100; guard++) {
      const p = this.project;
      if (!p) return;
      // the card's printed picture too (an export just after a page turn or a load must not come out blank)
      const face = cardFaceKey(p);
      if (face && this.bgImage?.id !== face) await cardFace(p).then((bmp) => void (this.bgImage = { id: face, bmp }), () => {});
      const gi = groupIndex(p);
      await Promise.all([...p.layers.filter((l) => gi.visible(l)), ...extraLayers(p)].map((l) => this.builder.ensure(p, l)));
      // glitter deposits: start the decode of any visible one that is not in memory (after an Undo, a Redo or a reopen it may
      // have been evicted, and the draw only ASKS for a decode), then wait for every decode in flight, so a frame drawn after
      // this (an export) never meets a layer whose flakes are not ready: the draw skips such a layer and the frame is final
      // only after the decode (docs/GLITTER.md 1.4)
      for (const l of p.layers) {
        if (l.kind !== 'glitter' || !l.depositId || !gi.visible(l)) continue;
        if (depositCache.get(l.depositId) || isBadDeposit(l.depositId)) continue;
        const blob = getAssetBlob(l.depositId);
        if (blob) void startDecode(l.depositId, blob);
      }
      await whenGlitterReady();
      if (p.opening && (p.burn || p.pokes)) {
        const under = await this.loadUnder();
        under.underImage(this.asDrawn(p), () => this.requestRender());
        await under.underReady();
      }
      if (needsCandle(p)) await loadCandle();
      for (const id of p.crease?.sheets ?? []) {
        const blob = creaseMap(id) === undefined ? getAssetBlob(id) : undefined;
        if (blob) void startBake(id, blob);
      }
      if (p.crease) await whenCreasesReady();
      if (handsShow(p)) await this.loadHands();
      if (this.ownPending.size) await Promise.all(this.ownPending);
      if (this.project === p) return;
    }
  }

  /**
   * Renders the captured frame at `scale` × canvas resolution and returns a PNG blob. [A3] Its size is
   * exportSize(project, scale) = outputSize(captureLayout(...), scale): the frame, table margin included.
   * Always the full render of the project, whatever the Render view switch says (exports, the Export dialog preview
   * and saved-file thumbnails: a toggle never changes exported pixels).
   * Straight down, unless the caller asks for the `tilted` picture and the mode can make one (same size either way).
   */
  async exportPng(scale = 1, quality: ExportQuality = 'final', as?: Project, tilted?: OrbitShot | null, edit?: (input: RenderInput) => RenderInput): Promise<Blob> {
    return (await this.exportCanvas(scale, quality, as, tilted, edit)).convertToBlob({ type: 'image/png' });
  }

  /** The same frame as exportPng, ready to use as a picture: no PNG is written and read back. */
  async exportBitmap(scale: number, as?: Project, quality: ExportQuality = 'final', edit?: (input: RenderInput) => RenderInput): Promise<ImageBitmap> {
    return (await this.exportCanvas(scale, quality, as, null, edit)).transferToImageBitmap();
  }

  /** Only the card's own rectangle out of that picture, whatever lies around it: what the fire, the spill and the hands work on. */
  async exportCard(scale: number, as: Project, quality: ExportQuality = 'final', edit?: (input: RenderInput) => RenderInput): Promise<ImageBitmap> {
    const shot = await this.exportBitmap(scale, as, quality, edit);
    const [x, y] = layoutOf(this.asDrawn(as)).frameRect;
    if (!x && !y) return shot;
    return createImageBitmap(shot, Math.round(-x * scale), Math.round(-y * scale), Math.round(as.canvas.widthPx * scale), Math.round(as.canvas.heightPx * scale));
  }

  /** A picture that the graphics card was restarted under is taken again, once (gpu/loss.ts). */
  private async exportCanvas(scale: number, quality: ExportQuality, as?: Project, tilted?: OrbitShot | null, edit?: (input: RenderInput) => RenderInput): Promise<OffscreenCanvas> {
    if (this.lostIn) throw new Error('The graphics card is being reset. Try again in a moment.');
    return redoIfLost('picture', () => this.takeCanvas(scale, quality, as, tilted, edit), { uses: () => [this.canvas], before: () => this.whenRestored() });
  }

  private async takeCanvas(scale: number, quality: ExportQuality, as?: Project, tilted?: OrbitShot | null, edit?: (input: RenderInput) => RenderInput): Promise<OffscreenCanvas> {
    // (again while the renderer changes under us: the file must come from the one the user sees now, with its programs ready)
    for (let tries = 0; tries < 20; tries++) {
      await this.modeSettled();
      if (this.lostIn) throw new Error('The graphics card is being reset. Try again in a moment.');
      if (!this.renderer || !this.project) throw new Error('engine not attached');
      await this.whenWarm();
      await this.whenIdle();
      if (!this.pendingMode && !this.warming) break;
    }
    if (!this.renderer || !this.project) throw new Error('engine not attached');
    // (`as`: the throw-away copy of the card that the Export dialog renders for a choice, export/choices.ts)
    // (a crumpled card without a table: a straight edge, unless the file may be see-through, render/edgeWarp.ts)
    const project = this.asDrawn(tilted ? as ?? this.project : forFile(as ?? this.project));
    // (whenIdle waited for what the card on screen needs; a copy with the candle lit may be the first to need it)
    if (needsCandle(project)) await loadCandle();
    await this.edgesReady(project);
    if (!this.renderer || !this.project) throw new Error('engine not attached');
    const want = exportSize(project, scale);
    // (edit: the time view leaves single pieces out of the picture, src/timemachine/maps.ts)
    const made = (): RenderInput => (edit ? edit(this.renderInput(project)) : this.renderInput(project));
    if (this.opts.viewport === false && !tilted) await this.renderer.readyFile?.(made())?.catch((e: unknown) => console.warn('a file: made ready with its drawing', e));
    const draw = async () => {
      if (!this.renderer || !this.project) throw new Error('engine not attached');
      const r = this.renderer, input = made();
      const flame = r.flame;
      r.flame = this.exportFlame;
      // a file is always the flat card, also while the folded card is being looked at
      const posed = this.scenePose ? (r as { pose?: ScenePose }) : null;
      if (posed) posed.pose = undefined;
      // (a file does not go out with today's simple glue where a hot-glue stroke's shape has not come yet: it is worked out now)
      hotSimSync(true);
      try {
        const px = tilted && r.orbitToPixels ? r.orbitToPixels(input, tilted, want.w, want.h, quality) : r.renderToPixelsAsync ? await r.renderToPixelsAsync(input, scale, quality) : r.renderToPixels(input, scale, quality);
        return px;
      } finally {
        hotSimSync(false);
        if (posed) posed.pose = this.scenePose ?? undefined;
        r.flame = flame;
      }
    };
    // an export never leaves a feature out: what is still on its way is waited for (without blocking), then it draws again
    const { drawn: px } = await drawWhole(() => this.renderer, draw);
    if (!tilted && (px.width !== want.w || px.height !== want.h)) console.warn(`export: ${px.width}x${px.height} px, outputSize says ${want.w}x${want.h}`);
    const c = new OffscreenCanvas(px.width, px.height);
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(px.width, px.height);
    img.data.set(px.data);
    ctx.putImageData(img, 0, 0);
    this.requestRender();
    if (tilted && (px.width !== want.w || px.height !== want.h)) {
      // (more pixels than a tilted picture is drawn with)
      const big = new OffscreenCanvas(want.w, want.h);
      const g = big.getContext('2d')!;
      g.imageSmoothingQuality = 'high';
      g.drawImage(c, 0, 0, want.w, want.h);
      return big;
    }
    return c;
  }

  /** For what draws a card with this engine's renderer in a way of its own (raytrace/photo): the renderer and what to draw, once all is ready.
   * `warm` = false: as soon as the card is cut and glued; its programs may still be compiling (whenWarm). */
  async readyToDraw(project: Project, warm = true): Promise<{ renderer: EngineRenderer; input: RenderInput }> {
    await this.modeSettled();
    if (warm) await this.whenWarm();
    await this.whenIdle();
    if (!this.renderer) throw new Error('engine not attached');
    return { renderer: this.renderer, input: this.renderInput(project) };
  }

  /** The tilted view on screen, when there is one and it can be saved as a picture (not of the folded card: a file is always the flat one). */
  tiltedShot(): OrbitShot | null {
    if (this.scenePose) return null;
    const { orbit, viewportW, viewportH } = this.view;
    return orbit && this.renderer?.orbitToPixels && viewportW > 0 && viewportH > 0 ? { yawDeg: orbit.yawDeg, tiltDeg: orbit.tiltDeg, zoom: orbit.zoom, aspect: viewportW / viewportH } : null;
  }

  /** Waits for a renderer that is still being loaded (an export right after a switch uses the mode the user chose). */
  private async modeSettled(): Promise<void> {
    if (!this.pendingMode || !this.canvas) return;
    await new Promise<void>((res) => {
      const off = this.onModeStatus((s) => {
        if (s.pending) return;
        off();
        res();
      });
    });
  }

  getView(): ViewState {
    return this.view;
  }
}

/** A tape strip's outline in layer-local px, as the hand laid it. */
function tapeRingPx(l: TapeLayer, k: number): [number, number][] {
  return tapeOutline(tapePose(l), l.lengthMm, l.widthMm).map(([x, y]) => [x * k, y * k]);
}

function localBoxOf(p: Project, l: GlueLayer): LocalBox | null {
  return glueLocalBox(l.strokes, pxPerMm(p.canvas.dpi));
}

function boxCorners(b: LocalBox): [number, number][] {
  return [
    [b.x0, b.y0],
    [b.x1, b.y0],
    [b.x1, b.y1],
    [b.x0, b.y1],
  ];
}

function worldBox(built: BuiltLayer, m: Mat3): Box {
  const pts: [number, number][] = [];
  for (const p of built.pieces) {
    pts.push(mat3Apply(m, p.x, p.y), mat3Apply(m, p.x + p.width, p.y), mat3Apply(m, p.x, p.y + p.height), mat3Apply(m, p.x + p.width, p.y + p.height));
  }
  return ptsBox(pts);
}

function ptsBox(pts: number[][]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1 };
}

function overlaps(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

export function pointInRings(rings: [number, number][][], x: number, y: number): boolean {
  let inside = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i];
      const [xj, yj] = r[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

export const engine = new Engine();
// Paper registry is used by overlays; re-exported for convenience.
export { getPaperType };
