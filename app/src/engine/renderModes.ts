/**
 * Render modes: the ways one and the same card can be drawn, swappable while the app runs (View > Renderer, `?renderer=<id>`).
 *
 *   standard  the WebGL2 paper compositor (render/Renderer.ts): the default, always there, loaded with the app
 *   three     real 3D paper drawn with three.js (three/mode.ts)
 *   raytrace  the same 3D card, ray traced (registered by the ray-tracing module)
 *
 * A mode is ONE object with the members the Engine calls (EngineRenderer). It is loaded on first use (dynamic import: a mode
 * nobody picks costs nothing), says whether it can run here, and gets the canvas, its WebGL2 context and a fresh GLKit. The
 * document, the piece builds, hit testing, zoom, pan, selection and undo belong to the store and the Engine, so a switch
 * cannot touch them. The choice is remembered per browser (state/renderMode.ts), never in the card file.
 *
 * TO ADD A MODE: `registerRenderMode({ id, label, hint, load: () => import('./my/mode') })`, whose module exports
 * `availability()` and `create(host)` (RenderModeModule). An id is registered once; a later registration replaces it.
 * This file must stay free of imports with side effects or weight (it is loaded in standard mode).
 */
import type { BuiltLayer } from '../build/types';
import type { GLKit } from '../render/glkit';
import type { LightInfo, RenderInput, RenderLayer } from '../render/contracts';
import type { Scene3D } from '../three/scene3d/types';
import type { Lacks } from '../render/onItsWay';
import type { RenderResult, ViewState } from '../render/Renderer';
import type { Landing } from '../render/viewRegion';
import type { Flame } from '../candle/flame';
import type { PageId } from '../model/pages';
import type { Layer, Project } from '../model/types';

export type RenderModeId = 'standard' | 'three' | 'raytrace';
export const DEFAULT_RENDER_MODE: RenderModeId = 'standard';

export interface PixelImage {
  width: number;
  height: number;
  /** RGBA8, row 0 = the top row. */
  data: Uint8Array;
}

/** What a progressive mode shows about its refinement. */
export interface RenderProgress {
  /** 0..1; 1 = finished. */
  value: number;
  /** Plain words, e.g. "24 of 64 passes". */
  label?: string;
}

/** Tilted look at the card. Absent in ViewState = straight down, which matches the editing overlays pixel for pixel. */
export interface OrbitView {
  /** Turn round the card's own vertical axis (degrees). */
  yawDeg: number;
  /** Tilt away from straight down (degrees, 0..80). */
  tiltDeg: number;
  /** Magnification; 1 = the card fits the window. */
  zoom: number;
  /** Where the card's middle is, from the middle of the window, in shares of its width and height (on the way from and to straight down). */
  pan?: readonly [number, number];
  /** The eye is moved by the program, which waits for each picture: a renderer whose pictures begin as noise can finish them a little. */
  gliding?: boolean;
}

/** A tilted view to save as a picture. */
export interface OrbitShot extends OrbitView {
  /** Width over height of the window it is seen in: with the zoom that says how much of the card shows. */
  aspect: number;
}

/** 'preview': a small picture for a dialog or a file thumbnail (be quick). 'final': the file the user keeps. */
export type ExportQuality = 'preview' | 'final';

/** The members of a renderer the Engine uses. render/Renderer.ts satisfies it as it is. */
/** A way of posing the built scene (the folded card): the 3D paper mode calls it, every other renderer ignores it. */
export interface ScenePose {
  /** Changes with every move. */
  readonly key: string;
  /** Layers that are not on the open page, for what is painted from them. */
  readonly layers?: RenderLayer[];
  /** Each page as drawn on its own: what its own marks (burn, peels, spills) are painted from. */
  readonly pages?: Partial<Record<PageId, RenderInput>>;
  apply(scene: Scene3D, input: RenderInput, light: LightInfo): Scene3D;
  /** What `apply` will have to make of a scene that is not in the picture yet, in steps. The picture goes on being of the one before. */
  ready?(scene: Scene3D, input: RenderInput, light: LightInfo): Generator<void, void>;
  /** The card has changed and its pages are still being made ready: the picture stays of the card from before. */
  readonly late?: boolean;
  /** The picture is put together from scenes of its own (the pop-up card): `scene` is the bare card, no piece of it is built for nothing. */
  readonly apart?: boolean;
  /** Where the corner of the card that is edited lies in the posed scene (world x, y): the desk goes with it. Absent = (0, 0). */
  readonly desk?: readonly [number, number];
}

export interface EngineRenderer {
  readonly ready: boolean;
  /** Prepare without blocking; no frame is asked for before it settles. */
  warmUp?(): Promise<void>;
  /** Before warmUp() is through: when the card that `card` gives can be drawn, whole. Absent: when warmUp() is through. */
  warmFor?(card: () => { project: Project; beside: readonly Layer[]; S?: number } | null): Promise<void>;
  /** What this card would have to be drawn without for now, or cannot be drawn without (Renderer.stillFor, sheetFor). `S`: zoom x dpr. */
  stillFor?(project: Project, beside?: readonly Layer[], S?: number): Promise<unknown>[];
  sheetFor?(project: Project, beside?: readonly Layer[], S?: number): Promise<unknown> | null;
  /** Drawing in software, programs wait for their turn (render/programSteps.ts): this card needs its own now; so does
   * this tool; somebody waits for all. */
  wantFor?(project: Project, beside?: readonly Layer[]): void;
  /** A card that is only asked about yet, at a start that makes its programs for the first time (`makesPrograms`): those it needs are begun. */
  makesPrograms?(): boolean;
  expect?(project: Project, beside?: readonly Layer[]): void;
  wantTool?(tool: 'tape' | 'glue'): void;
  hurry?(): Promise<void> | null;
  /** Are some still waiting for their turn (the page out of sight, a hand at work)? Then a long warm-up is no fault. */
  takesTurns?(): boolean;
  /** Another card was opened: what its first picture needs beside the pieces is begun. */
  foresee?(project: Project, beside?: readonly Layer[]): void;
  /** The picture on screen may be drawn by stand-ins: nothing is to be kept of it. */
  standsIn?(): boolean;
  /** What is still being made after the start, and who wants to hear when something of it has come. */
  coming?(): ('tape' | 'glue' | 'piece')[];
  laterCame?: (() => void) | null;
  /** After warmUp, for the card about to be drawn: whatever else would be compiled at its first picture. Without blocking. */
  precompile?(input: RenderInput): Promise<void>;
  /** The whole frame at `scale` (at most 1). `hand`: a hand drags (draft) in this view: a held piece may then be laid over (Renderer). */
  render(input: RenderInput, scale: number, hand?: { draft?: boolean; view?: ViewState }): RenderResult;
  /** The visible region at zoom x dpr above 1. */
  renderView(input: RenderInput, view: ViewState, want: { scale: number; draft: boolean; panning?: boolean }): RenderResult;
  /** A step of a zoom that will land at `to`; null: draw this step as any other. */
  renderGlide?(input: RenderInput, view: ViewState, to: Landing): RenderResult | null;
  /** The hand has let go (Engine.setInteracting): what the next picture would start for the card as it now lies may start now. */
  letGo?(input: RenderInput): void;
  /**
   * The render input of a picture on screen: while a hand drags a piece whose pictures are made (render/heldAbove.ts), the last one with
   * the piece where it is now, without going through the layers; else `make()`. `quick` says which.
   */
  heldInputFor?(raw: Project, view: ViewState, make: () => RenderInput): { input: RenderInput; quick: boolean };
  /** The last picture was laid over (render/heldAbove.ts): it costs the chip almost nothing. */
  heldLaidLast?: boolean;
  /** present() leaves the card out: it is in the air (Engine.liftCard). A renderer without a desk of its own can ignore it. */
  cardAway?: boolean;
  /** Puts the last result on the canvas. */
  present(result: RenderResult, view: ViewState, input: RenderInput): void;
  /** Export pixels, exportSize(project, scale) large. */
  renderToPixels(input: RenderInput, scale: number, quality?: ExportQuality): PixelImage;
  /** When present, exports use this instead: for slow renders and for pictures made by the local backend. */
  renderToPixelsAsync?(input: RenderInput, scale: number, quality: ExportQuality): Promise<PixelImage>;
  /** Before a file or a small picture of this card is drawn by a renderer that nobody looks at: what it needs, without holding the page. */
  readyFile?(input: RenderInput): Promise<void>;
  settle(): boolean;
  /** Was the picture mended in parts that can be a last digit off, and: draw it whole with the next frame. */
  loose?(): boolean;
  /** Is what lies under the card a moved picture of it (render/matKept.ts)? Then one more frame when the view rests. */
  matMoved?(): boolean;
  /** Was the last scene on screen drawn from end to end? */
  drewWhole?: boolean;
  exactAgain?(): void;
  /** Is something that a picture did without still on its way (Renderer.lack)? Such a whole drawing waits for it: it would be drawn once more when it has come. */
  awaits?(): boolean;
  gc(keep: Set<string>): void;
  /** Nothing is drawn for a while: what only the last picture needed goes. */
  putAway?(): void;
  /** Uploads the pieces of a layer that is not on the card yet, in steps (Engine.readyAhead). Absent: they upload when they are drawn. */
  piecesAhead?(built: BuiltLayer, pxPerMm: number): Generator<void, void>;
  /** A layer was built (whole, not a quick look): what this view will have to work out for it can be begun beside the page. */
  layerBuilt?(rl: Pick<RenderLayer, 'layer' | 'built' | 'layerMatrix'>, pxPerMm: number): void;
  prefetchCapturePrograms(ahead?: boolean): void;
  primeGlitter(): Promise<void>;
  lookAnimates?(input: RenderInput): boolean;
  /** The candle flame at this moment (candle/flame.ts); the next render shows it. */
  flame?: Flame;
  readViewRegion?(): { S: number; tileX: number; tileY: number; width: number; height: number; data: Uint8Array } | null;
  /** render/Renderer.ts pieceFor: draw without a feature while its program compiles, never wait for it on the main thread. */
  deferFullPiece?: boolean;
  missedFullPiece?: boolean;
  /** What the draws did without, by name (render/onItsWay.ts). */
  lacks?: Lacks;
  pieceWait?(): Promise<void> | null;
  pieceStandIn?(): boolean;
  /** The card is about to be crumpled: compile what draws its creases, without holding up the page. */
  creasesSoon?(): Promise<unknown>;
  /** The card has pieces that may stick out of it: compile what cuts the frame round the card, without holding up the page. */
  cutSoon?(): Promise<unknown>;
  /** Progressive modes: true = draw another frame of the same scene (asked after every present). A mode whose picture arrives
   *  later (backend) returns false and calls host.requestRender() when it does. */
  wantsFrame?(): boolean;
  /** What the next picture on screen is drawn from: what is asked for, or for a while all of the card from before (large changes in 3D paper). Asked once
   *  for every picture on screen, never for a file. */
  shownFor?(input: RenderInput): RenderInput;
  /** What a card that is shown standing open is made of, in steps beside the picture (ThreeRenderer). Undefined: given up for something newer. */
  poseSoon?<T>(input: RenderInput, make: (open: Scene3D, input: RenderInput, light: LightInfo) => Generator<void, T>, parts?: (made: T) => Iterable<Scene3D>, shown?: boolean): Promise<T | undefined>;
  /** Modes whose picture comes later: the one on screen shows what was asked for last. Absent: always. */
  current?(): boolean;
  /** Progressive modes: how far the picture is; null = nothing to report. host.progressChanged() re-reads it between frames. */
  progress?(): RenderProgress | null;
  /** Draws the tilted view straight onto the canvas (ViewState.orbit is set). Absent = the mode has no tilted view. */
  renderOrbit?(input: RenderInput, view: ViewState, opts: { interacting: boolean }): void;
  /** The tilted view as a picture of w x h px (its shape need not be the window's: all of the card that shows there is in it). */
  orbitToPixels?(input: RenderInput, shot: OrbitShot, w: number, h: number, quality: ExportQuality): PixelImage;
  /** Frees every GPU object, listener and timer of the mode. The GL context and the kit's programs are the Engine's. */
  dispose(): void;
}

/** What a mode gets from the Engine. The canvas and the context are shared by all modes in turn (a canvas has only one). */
export interface RenderModeHost {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  kit: GLKit;
  requestRender(): void;
  progressChanged(): void;
  /** A hand holds something right now (Engine.setInteracting). */
  interacting?(): boolean;
  /** A hand is at anything: it holds something, or a pointer is down (on a slider too). */
  handled?(): boolean;
  /** Pieces of the card are still being cut and printed (LayerBuilder.isBusy). */
  building?(): boolean;
  /** Only photos are taken with it (raytrace/photo): nothing for a view has to be made. */
  photo?: boolean;
}

export type Availability = { ok: true } | { ok: false; reason: string };

export interface RenderModeModule {
  /** Can it run here and now? `reason` is shown to the user: plain words. Asked on every switch. */
  availability(gl: WebGL2RenderingContext): Availability | Promise<Availability>;
  create(host: RenderModeHost): EngineRenderer;
  /**
   * The mode's renderer can be made and warmed up while another one still draws, on the same context and kit: it takes over
   * when it is ready. Its programs that both have are then compiled once, and the card stays usable meanwhile.
   */
  beside?: boolean;
}

export interface RenderModeDef {
  id: RenderModeId;
  /** View menu. */
  label: string;
  hint: string;
  load(): Promise<RenderModeModule>;
}

const ORDER: readonly RenderModeId[] = ['standard', 'three', 'raytrace'];
const modes = new Map<RenderModeId, RenderModeDef>();
const listeners = new Set<() => void>();

export function registerRenderMode(def: RenderModeDef): void {
  modes.set(def.id, def);
  listeners.forEach((f) => f());
}

export function renderModeDef(id: RenderModeId): RenderModeDef | undefined {
  return modes.get(id);
}

/** Registered modes in menu order. */
export function renderModeList(): RenderModeDef[] {
  return ORDER.map((id) => modes.get(id)).filter((d): d is RenderModeDef => !!d);
}

export function onRenderModesChanged(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export function isRenderModeId(v: unknown): v is RenderModeId {
  return typeof v === 'string' && (ORDER as readonly string[]).includes(v);
}

/** What the Engine says about its mode. `mode` draws now; `pending` is being loaded; `error` = why the last switch did not happen. */
export interface RenderModeStatus {
  mode: RenderModeId;
  pending: RenderModeId | null;
  error: string | null;
  progress: RenderProgress | null;
  /** The mode has a tilted view. */
  canOrbit: boolean;
}

// ---- the built-in modes. 'standard' is constructed by the Engine itself, synchronously, exactly as before there were modes.
registerRenderMode({
  id: 'standard',
  label: 'Standard',
  hint: 'The quick paper renderer. Every effect works here.',
  load: () => Promise.reject(new Error('the standard renderer is built into the Engine')),
});
registerRenderMode({
  id: 'three',
  label: '3D paper',
  hint: 'Every piece is a real sheet with thickness, and shadows come from its shape. You can tilt the card.',
  load: () => import('../three/mode'),
});
registerRenderMode({
  id: 'raytrace',
  label: 'Ray traced',
  hint: 'The 3D card with traced light. Slow, for finished pictures.',
  load: () => import('../raytrace/mode'),
});