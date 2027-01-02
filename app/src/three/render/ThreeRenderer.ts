/**
 * The '3D paper' renderer: the standard Renderer with its scene passes replaced by three.js drawing real sheets (scene3d). Everything
 * around the scene is inherited: zoom and pan frames, the desk, capture looks, print borders, tiled exports.
 *
 * A picture is the average of many passes (AA offset + one light sample set each, lighting.ts). The viewport shows the first few at
 * once and refines while nothing moves; exports run all of them.
 */
import * as THREE from 'three';
import { IDLE, SLICE_MS, SOON, runInSteps, yieldToMain, type StepJob } from '../../util/stepRunner';
import { createGluePass } from '../../glue/gluePass';
import { ProgramShelf } from './programShelf';
import { tapePrograms } from '../../raytrace/photo/programs';
import { BURN_CARD } from '../../render/burnCard';
import { foreseeMarks } from '../../render/peelBake';
import { warmPaperTextures } from '../material/textures';
import type { EngineRenderer, ExportQuality, OrbitShot, OrbitView, PixelImage, RenderModeHost, RenderProgress, ScenePose } from '../../engine/renderModes';
import { openPage } from '../../model/pages';
import type { LightInfo, RenderInput, RenderLayer } from '../../render/contracts';
import type { CaptureSettings } from '../../model/types';
import type { BuiltPiece } from '../../build/types';
import { mat3Mul, mat3Translate } from '../../render/glkit';
import { getPaperType } from '../../model/papers';
import { straightEdge } from '../../crumple/record';
import { hasHoles } from '../../model/burn';
import { beyondCard } from '../../model/cardShapes';
import { layoutOf } from '../../render/capture/caps';
import { edgeOcclusionSoft } from '../../render/edgeOcclusion';
import { tablePlacement } from '../../render/tablePlace';
import { resolveCapture } from '../../model/capture';
import type { RasterSpec } from '../../model/captureLayout';
import { screenLookFor } from '../../render/capture/screenLook';
import { Renderer, type Frame, type Region, type RenderResult, type SceneInfo, type ViewState } from '../../render/Renderer';
import { askFire } from '../../burn/ask';
import { getPiecePool } from '../../build/worker/pool';
import { SceneBuilder, hexLinear, singeAsk, type Scene3D, type Sheet3D } from '../scene3d';
import { followSteps } from '../scene3d/follow';
import { CalmSwell, paintSwell, type PaintSwell } from '../../spill/paintRelief';
import type { Project } from '../../model/types';
import { SampledLights, sample2, type Bounds2, MOVING_SKY, TILE, spotsOf, glowSpot } from './lighting';
import { changedAhead, changedBoxes, rect, type Seen, seenOf, shadowOf, sumFor } from './sumMask';
import { EdgeRing, facesOf, type RingLight } from './ring';
import { SheetSet, type Held } from './sheets';
import { canHold, liftNeeded, movedShape, movedSince, muchChanged, sameSheet, underOf, type Under } from './held';
import { hashSeed } from '../../util/random';
import { unpark } from './solidLook';
import { DecalPainter, type DecalSource } from './decals';
import { HoleShade } from './holeShade';
import { FLAT_PROGRAMS, FlatPainter } from './flat';
import { Table } from './table';
import { fadeAt, ROUND_IT, WorkDesk } from './workDesk';
import { deskLightFor, surfaceForView } from '../../render/deskPass';
import { liesOnMat, matInPicture, paintMatUnder } from '../../render/deskSheet';
import { photographTilted, wholeWindow } from '../../render/tiltedLook';
import { computeLight } from '../../render/light';
import { DeskThings } from './desk';
import { hotSimGeneration, hotSlowReady, slowShapePending } from '../../glue/hotSim/cache';
import { battery } from '../../util/battery';
import type { DeskTop } from '../../desk/top';

/** Passes of a settled viewport picture, of a kept export, of a small preview and of a viewport native-raster picture. */
export const PASSES = { view: 64, final: 96, preview: 12, native: 24 } as const;
/** Passes before the first picture of a changed scene, and per refining frame. */
const FIRST = 4;
const STEP = 4;
/** What the passes of one picture on screen may hold the page (ms): on a busy graphics card they are fewer at a time. */
const HELD_MS = 150;
/** The longest that choosing 3D paper waits for hot glue being worked out (ms); then the card comes without it, and it follows. */
const GLUE_WAIT_MS = 3000;
/** A hand that rests this long with pieces held: the hot glue of that place is asked for, in case they are let go there. */
const GLUE_REST_MS = 80;
/** A card that is built within this (ms) is shown at once, whatever changed (rebuilt). */
const QUICK_MS = 40;
/** A small picture waits no longer than this for its hot glue, ms. */
const FILE_GLUE_MS = 30_000;
/** One thing that changes is not waited for longer than this, ms, while its pieces are being cut: what is there by then is shown. */
const CUT_WAIT_MS = 250;
/** No move at all (held.ts Move). */
const STILL = [1, 0, 0, 1, 0, 0] as const;

const RESOLVE_VS = `#version 300 es
layout(location=0) in vec2 a_unit;
void main() { gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0); }`;
/** Mean of the passes over the surround, encoded; three draws y up, the app's frames have the top row first. */
const RESOLVE_FS = `#version 300 es
precision highp float;
uniform sampler2D u_sum;
uniform sampler2D u_z;
uniform vec3 u_around;
uniform float u_aroundH;
uniform float u_h;
uniform float u_flip;
uniform float u_flat;
uniform float u_open;        // nothing at all around the card: the picture says how much paper there is (render/cutSheet.ts)
layout(location=0) out vec4 o_color;
layout(location=1) out vec4 o_height;
vec3 enc(vec3 v) { return mix(v * 12.92, 1.055 * pow(v, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, v)); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  if (u_flip > 0.5) p.y = int(u_h) - 1 - p.y;
  vec4 c = texelFetch(u_sum, p, 0);
  o_color = u_open > 0.5 ? vec4(enc(max(c.rgb / max(c.a, 1e-4), vec3(0.0))) * c.a, c.a) : vec4(enc(max(c.rgb + u_around * (1.0 - c.a), vec3(0.0))), 1.0);
  vec4 z = texelFetch(u_z, p, 0);
  o_height = vec4(z.a > 0.5 && u_flat < 0.5 ? z.r : u_aroundH, 0.0, 0.0, 1.0);
}`;

/** Pixels of a tilted picture at most (it is drawn in one piece, some 60 bytes each); the Engine enlarges it when more are asked for. */
const TILTED_MAX_PX = 9e6;
/** Upright field of view of the tilted view (degrees). */
const ORBIT_FOV = 28;

const TARGET: THREE.RenderTargetOptions = { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false };

/** The running average of one view of one scene. */
interface Sum {
  key: string;
  w: number;
  h: number;
  mean: THREE.WebGLRenderTarget;
  z: THREE.WebGLRenderTarget;
  n: number;
  used: number;
  /** It holds the one pass of a moving card (MOVING_SKY): a still picture starts afresh. */
  moving?: boolean;
  /** What it was summed from: where that card and the next one are the same, the sum is kept (sumMask.ts). */
  from?: { scene: Seen; view: string; lit: Bounds2; looks: Map<string, string>; shade: unknown; light: string };
  /** Pieces in the hand (their meshes moved where they are drawn): the card at rest keeps its own sum meanwhile. */
  held?: boolean;
  /** Kept in part from the sum of another card (a mask): never for a file. */
  masked?: boolean;
  /** Only here is it summed again, up to `upTo` passes: everywhere else it has them already. `box`: x, y, w, h in its pixels. */
  mask?: { target: THREE.WebGLRenderTarget; box: [number, number, number, number]; upTo: number } | null;
}

type GlObject = 'Texture' | 'Framebuffer' | 'Buffer' | 'VertexArray' | 'Renderbuffer';

/**
 * three.js on the app's context, and the undo of what its constructor makes: WebGLRenderer.dispose() leaves the empty textures of
 * its state tracker and three scratch framebuffers behind (r188), which on a shared context would pile up with every switch.
 */
/** The size of the picture that only asks for the programs (precompile). */
const PRECOMPILE_SCALE = 0.1;

/**
 * The builder of the 3D view that was left last. Its meshes still fit whatever did not change since, so a later switch builds only
 * what did (building every sheet anew was the largest part of it). One view owns it at a time.
 */
let leftBuilder: SceneBuilder | null = null;
function takeBuilder(): SceneBuilder {
  const b = leftBuilder ?? new SceneBuilder();
  leftBuilder = null;
  return b;
}

const NOT_ASKED = new Set(['WEBGL_clip_cull_distance', 'WEBGL_multisampled_render_to_texture', 'WEBGL_render_shared_exponent']);

export function threeOn(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext): { three: THREE.WebGLRenderer; free: () => void } {
  const undo: (() => void)[] = [];
  const spied: (() => void)[] = [];
  const own = gl as unknown as Record<string, unknown>;
  for (const kind of ['Texture', 'Framebuffer', 'Buffer', 'VertexArray', 'Renderbuffer'] as GlObject[]) {
    const name = `create${kind}`;
    const real = own[name] as (() => object | null) | undefined;
    if (!real) continue;
    const had = Object.prototype.hasOwnProperty.call(own, name);
    own[name] = () => {
      const o = real.call(gl);
      if (o) undo.push(() => (own[`delete${kind}`] as (x: object) => void).call(gl, o));
      return o;
    };
    spied.push(() => (had ? (own[name] = real) : delete own[name]));
  }
  // three.js asks for these and the app uses none of them; the first one asked for waits for every shader that is compiling
  // (NFR-096), so it is told the computer has none
  const hadAsk = Object.prototype.hasOwnProperty.call(own, 'getExtension'), ask = own.getExtension as ((name: string) => unknown) | undefined;
  if (ask) own.getExtension = (name: string) => (NOT_ASKED.has(name) ? null : ask.call(gl, name));
  if (ask) spied.push(() => (hadAsk ? (own.getExtension = ask) : delete own.getExtension));
  try {
    const three = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false, alpha: false, preserveDrawingBuffer: true });
    return { three, free: () => undo.splice(0).forEach((f) => f()) };
  } finally {
    spied.forEach((f) => f());
  }
}

/** The card as it was when a hand picked pieces up, while they are drawn somewhere else (held.ts). `whole`: pieces made whole in the hand. */
type Held0 = {
  base: NonNullable<ThreeRenderer['scene']> & { from: RenderInput; whole?: ReadonlySet<string> };
  ids: string;
  under: Under;
  lift: number;
  /** The card being built again since the hand let go; `built` once it is. */
  job: { job: StepJob<Scene3D>; key: unknown[]; shapes: number; built: Scene3D | null } | null;
  /** The hot glue of where the pieces now lie has been asked for. */
  glue?: true;
};

/** The fewest passes a sum must hold before a change is summed again in part only (maskFor): below, it starts again whole. */
const MASK_FROM = 16;

export class ThreeRenderer extends Renderer implements EngineRenderer {
  private three: THREE.WebGLRenderer;
  private freeThree: () => void;
  private builder = takeBuilder();
  /** The waves of wet paint: the view waits for the brush to rest, a file takes the newest (spill/paintRelief.ts). */
  private calm = new CalmSwell();
  private filing = false;
  private lights = new SampledLights();
  private sheets = new SheetSet(this.lights.u);
  private holeShade = new HoleShade();
  private ring = new EdgeRing(this.lights.u);
  private ringLight: RingLight = { k: 0, dir: [0, 0, 1], soft: 0 };
  private table = new Table(this.lights.u);
  /** The mat of the straight-down view, for the tilted one. */
  private work = new WorkDesk(this.kit, this.lights.u);
  /** Beside the card, in the tilted view only. */
  private desk = new DeskThings(this.lights.u);
  private decals: DecalPainter;
  private flats: FlatPainter;
  private noise3: THREE.ExternalTexture | null = null;
  private world = new THREE.Scene();
  private ortho = new THREE.OrthographicCamera();
  private eye = new THREE.PerspectiveCamera(30, 1, 10, 5000);
  private one: THREE.WebGLRenderTarget | null = null;
  private heightMat = new THREE.ShaderMaterial({
    vertexShader: 'varying float vz; void main() { vz = position.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float vz; void main() { gl_FragColor = vec4(vz, 0.0, 0.0, 1.0); }',
  });
  private blend: { mat: THREE.ShaderMaterial; quad: THREE.Mesh; scene: THREE.Scene; cam: THREE.OrthographicCamera };
  private env3: THREE.ExternalTexture | null = null;
  /** Where the tilted picture passes through the capture stage (the size of the canvas). */
  private tilted: Frame | null = null;
  private sums: Sum[] = [];
  private clock = 0;
  private gone = false;
  private building: StepJob<Scene3D> | null = null;
  /** `from`: the card it was built from; `raw`: the same as it was asked for (a card that stands open is built from a changed one, sceneAsk). */
  private scene: { key: unknown[]; built: Scene3D; pose?: string; scene: Scene3D; epoch: number; shapes?: number; from?: RenderInput; raw?: RenderInput } | null = null;
  private held: Held0 | null = null;
  /** Makes the pieces a hand made whole: only those, on a card of their own, so the meshes of the card itself are kept. */
  private readonly hands = new SceneBuilder();
  /** How long the last madeWhole took, ms (for the tests and the logs). */
  wholeMs = 0;
  /**
   * `base` with the pieces `ids` as they are in `input`: whole. Their old sheets and solids give way to new ones; the rest is the very
   * same. Null: they have nothing to show (the card is built then, as before).
   */
  private madeWhole(base: Held0['base'], input: RenderInput, ids: ReadonlySet<string>, light: LightInfo, swell: PaintSwell | null): Held0['base'] | null {
    const t0 = performance.now();
    // (on the card as it lay, not grown: a piece in the hand needs no ground beyond the edge, and that card is the same at every press)
    const made = this.hands.build({ ...input, project: base.from.project, layers: input.layers.filter((rl) => ids.has(rl.layer.id)) }, { light, swell, later: () => {} });
    const old = base.built, mine = (q: { layerId: string | null }) => ids.has(q.layerId ?? '');
    // (each piece's sheets are one run, in the card as in what was made for it; were they not, the card is built, as before)
    const runOf = (all: readonly Sheet3D[], id: string): readonly [number, number] | null => {
      const a = all.findIndex((q) => q.layerId === id);
      let b = a;
      while (b >= 0 && b < all.length && all[b].layerId === id) b++;
      return a < 0 || all.slice(b).some((q) => q.layerId === id) ? null : [a, b];
    };
    const was = new Map<string, readonly [number, number]>(), now = new Map<string, readonly [number, number]>();
    // (a piece that lay all beside the card had no sheets: its own go where the pieces under it end)
    const order = new Map(base.from.layers.map((rl, i) => [rl.layer.id, i]));
    const after = (id: string): number => {
      const mine = order.get(id) ?? -1;
      // (over the card and its peels at least, which have no layer and lead; the sheets behind the card that come last are no paper of theirs)
      let at = 0;
      while (at < old.sheets.length && old.sheets[at].layerId === null && old.sheets[at].kind !== 'paper') at++;
      old.sheets.forEach((q, i) => { const o = order.get(q.layerId ?? '') ?? -1; if (o >= 0 && o < mine) at = Math.max(at, i + 1); });
      return at;
    };
    for (const id of ids) {
      const n = runOf(made.sheets, id), none = !old.sheets.some((q) => q.layerId === id), o = none ? [after(id), after(id)] as const : runOf(old.sheets, id);
      if (!o || !n || (none && order.get(id) === undefined)) return null;
      was.set(id, o);
      now.set(id, n);
    }
    // each piece's new sheets where its old ones were; `to`: where a place between the old sheets (how many lie below) is now
    const sheets: Sheet3D[] = [], to = new Int32Array(old.sheets.length + 1), start = new Map<string, number>();
    // (those that had none: before what lies at `i`)
    const ins: { at: number; order: number; n: number }[] = [];
    const into = (i: number) => {
      for (const [id, r] of [...was].sort((x, y) => order.get(x[0])! - order.get(y[0])!)) if (r[0] === i && r[1] === i) {
        const [a, b] = now.get(id)!;
        start.set(id, sheets.length);
        sheets.push(...made.sheets.slice(a, b));
        ins.push({ at: i, order: order.get(id)!, n: b - a });
      }
    };
    old.sheets.forEach((q, i) => {
      to[i] = sheets.length;
      into(i);
      const id = q.layerId ?? '', r = was.get(id);
      if (!r) return void sheets.push(q);
      if (i !== r[0]) return;
      const [a, b] = now.get(id)!;
      start.set(id, sheets.length);
      sheets.push(...made.sheets.slice(a, b));
    });
    to[old.sheets.length] = sheets.length;
    into(old.sheets.length);
    const kept = <T extends { above?: number; layerId?: string | null }>(q: T): T => {
      if (q.above === undefined) return q;
      // (glue or ink of a layer younger than a piece put in at that place lies over it; older, under it)
      const o = order.get(q.layerId ?? '') ?? -1;
      return { ...q, above: to[q.above] + ins.reduce((n, p) => n + (p.at === q.above && p.order < o ? p.n : 0), 0) };
    };
    // (what is drawn on a piece lies over its sheets: the same there)
    const moved = <T extends { above: number; layerId: string | null }>(q: T): T => {
      const [a, b] = now.get(q.layerId ?? '')!;
      return { ...q, above: start.get(q.layerId ?? '')! + Math.min(b - a, Math.max(0, q.above - a)) };
    };
    // (the glue under and on the pieces stays as it was until the hand lets go: whether they have any of their own depends on what else
    // lies under them, and only they were made here)
    const solids = old.solids.map(kept);
    const inks = [...old.inks.filter((q) => !mine(q)).map(kept), ...made.inks.filter(mine).map(moved)];
    const own = sheets.filter(mine);
    const built: Scene3D = { ...old, sheets, solids, inks, roomMm: Math.ceil((beyondCard(input.project)?.px ?? 0) / (input.project.canvas.dpi / 25.4)) || undefined, version: `${old.version}+${hashSeed(...own.map((q) => q.meshVersion + q.materialVersion))}` };
    const layers = base.from.layers.map((rl) => (ids.has(rl.layer.id) ? input.layers.find((q) => q.layer.id === rl.layer.id)! : rl));
    this.wholeMs = performance.now() - t0;
    return { ...base, built, scene: built, from: { ...base.from, project: input.project, layers }, whole: new Set([...(base.whole ?? []), ...ids]) };
  }
  private letGoOfHeld(): void {
    this.restAt(null);
    if (this.held?.job) this.held.job.job.cancel(), this.dropAhead();
    this.held = null;
  }

  /**
   * The hand has let go (Engine.setInteracting): the build of the card as it now lies starts now, as the next picture would start it
   * (heldScene), which may first wait for the graphics chip to be through with the last picture of the drag. That picture finds it
   * on its way, by its key; where the card has changed meanwhile it starts it anew, as before.
   */
  letGo(input: RenderInput): void {
    if (!this.ready || !this.held || this.held.job || this.filing || !this.want.spread || this.host.interacting?.() || this.gone) return;
    const { project } = input;
    const thick = project.background.paper.thicknessMm ?? getPaperType(project.background.paper.type).thicknessMm;
    const { input: asked, key, swell } = this.sceneAsk(input);
    // (what render() does first, before the build is on its way: the next picture is drawn anew)
    this.heldLetGo();
    this.heldScene(asked, key, this.sceneLight(input, thick).light, swell);
  }

  /** The hand has let go: nothing of the card has changed since the last picture, and the next one is still to be drawn anew. */
  private heldLetGo(): void {
    if (!this.held || this.held.job || this.host.interacting?.()) return;
    for (const f of this.frames) f.sceneKey = null;
    if (this.viewFrame) this.viewFrame.sceneKey = null;
  }

  /**
   * The card to draw while a hand moves pieces, or after it has let go and the card is not built yet: the one from before, with
   * those pieces where they are now. Null: draw as ever.
   */
  private heldScene(input: RenderInput, key: unknown[], light: LightInfo, swell: PaintSwell | null): { input: RenderInput; scene: Scene3D; shown: Scene3D; pose: Held } | null {
    const holding = !!this.host.interacting?.();
    if ((!holding && !this.held) || this.filing || !this.want.spread) return null;
    const same = (a: unknown[]) => a.length === key.length && key.every((v, i) => v === a[i]);
    const from = this.scene;
    // (also a card whose hot glue is still coming: held, the glue stays as it was until the hand lets go, and the card is built anew
    // then. Refused, every picture of the drag built the whole card again, each one behind once more, until the hand rested)
    let base: Held0['base'] | null = this.held?.base ?? (from?.from ? { ...from, from: from.from } : null);
    const whole = new Set<string>();
    let moved = base && !this.pose ? movedSince(base.from, input, whole) : null;
    if (base && moved && whole.size) {
      // (picked up over the card's edge: only that piece is made whole, the rest of the card stays as it was)
      base = this.madeWhole(base, input, whole, light, swell);
      moved = base && movedSince(base.from, input);
    }
    // (a piece made whole stays held where it was picked up, also before the hand moves)
    if (moved && base?.whole) moved = new Map(input.layers.flatMap((rl) => { const m = moved!.get(rl.layer.id) ?? (base!.whole!.has(rl.layer.id) ? STILL : null); return m ? [[rl.layer.id, m] as const] : []; }));
    if (!base || !moved?.size || !canHold(base.built, moved, (id) => (input.layers.find((l) => l.layer.id === id)?.layer.opacity ?? 1) <= 0.001)) {
      // (back where it was, or more has changed than where things are)
      this.letGoOfHeld();
      return null;
    }
    const ids = [...moved.keys()].join();
    if (this.held?.ids !== ids) {
      this.again?.job.cancel();
      this.again = null;
      this.letGoOfHeld();
      this.held = { base, ids, under: underOf(base.built, new Set(moved.keys())), lift: 0, job: null };
    }
    const held = this.held!;
    held.lift = Math.max(held.lift, liftNeeded(base.built, moved, held.under));
    let job = held.job;
    // (only more hot glue has come, the count in the key: the build is finished and shown, and rebuilt() then adds the glue behind
    // the picture, all that came meanwhile at once)
    const glueOnly = (j: NonNullable<typeof job>) => j.key.length === key.length && key.every((v, i) => v === j.key[i] || (v === hotSimGeneration() && j.key[i] === j.shapes));
    if (job && (holding || (!same(job.key) && !glueOnly(job)))) {
      job.job.cancel();
      this.dropAhead();
      job = held.job = null;
    }
    if (!holding) {
      if (job?.built) {
        // the change-over: the card as it is now, in this very picture
        this.scene = { key: job.key, built: job.built, scene: job.built, epoch: (this.scene?.epoch ?? 0) + 1, shapes: job.shapes, from: input, raw: input };
        this.held = null;
        this.justCame = true;
        return null;
      }
      // (the hot glue the pieces now lie under or on is worked out again off the page: asked at once, not when the build comes to it)
      if (!held.glue) (held.glue = true), this.builder.hotGlue(input);
      if (!job) {
        const off = this.putOff(), run = runInSteps(this.builder.buildSteps(input, { light, swell, later: off.later }), { urgency: SOON });
        const next = (held.job = { job: run, key, shapes: hotSimGeneration(), built: null as Scene3D | null });
        void run.done.then(async (built) => {
          if (this.held?.job !== next || this.gone || !built) return;
          // (made ready beside the picture of the held pieces, or all of it came in the picture that changes over)
          await this.dress(input, built, () => this.held?.job === next, held.base.built);
          if (this.held?.job !== next || this.gone) return;
          next.built = off.note(built);
          this.invalidate();
        }, (e: unknown) => {
          // (the next picture builds it in one go, and says what went wrong)
          console.error('[three] building the card again', e);
          if (this.held?.job === next) this.held = this.scene = null;
        });
      }
      // (pictures go on being asked for until the new scene is in one)
      this.pending ??= { n: 0, of: this.want.passes };
    }
    // (under a moving hand every picture is another card: two light samples first, the rest when it rests)
    if (holding) this.want.first = 2;
    const shapes: Held['shapes'] = new Map();
    let topMm = base.built.topMm;
    for (const s of [...base.built.sheets, ...base.built.solids]) {
      const m = moved.get(s.layerId ?? '');
      if (!m) continue;
      const made = movedShape(s.mesh, m, held.lift);
      shapes.set(s.id, made);
      // (the shadow maps end at topMm)
      for (let i = 2; i < made.position.length; i += 3) if (made.position[i] > topMm) topMm = made.position[i];
    }
    const name = String(hashSeed(held.lift, ...[...moved.values()].flat()));
    this.restAt(holding ? name : null, input);
    return { input: base.from, scene: base.built, shown: { ...base.built, topMm, version: `${base.built.version}@${name}` }, pose: { key: name, shapes } };
  }
  /** Where the hand last rested with pieces held, and what was asked for there (glue only: nothing on screen changes). */
  private rest: { name: string; timer: ReturnType<typeof setTimeout>; asked: RenderInput | null } | null = null;
  /**
   * The hand holds pieces at the place `name` (null: it let go). Resting there GLUE_REST_MS, the hot glue they would lie under or on is
   * asked for in the workers (about a millisecond on the page), so a let-go there finds it and the card is built once; moved on, that
   * question is dropped. Not on the battery: it would keep the processor busy for a place the pieces may never be let go at.
   */
  private restAt(name: string | null, input?: RenderInput): void {
    const r = this.rest;
    if (r && r.name === name) return;
    if (r) clearTimeout(r.timer);
    if (r?.asked && name !== null) this.builder.dropHotGlue(r.asked);
    if (name === null) return void (this.rest = null);
    const now = (this.rest = { name, asked: null as RenderInput | null, timer: setTimeout(() => {
      if (this.rest !== now || this.gone || !input || !this.host.interacting?.() || battery().on()) return;
      now.asked = input;
      this.builder.hotGlue(input);
    }, GLUE_REST_MS) });
  }
  /** Scenes that show some hot glue as it was a moment ago, and when the right one has come: they are built again then, and no file takes them. */
  private readonly behind = new WeakMap<Scene3D, Promise<unknown>>();
  /** `later` for one build, and what notes its scene if anything was put off. */
  private putOff(): { later(until: Promise<unknown>): void; note(built: Scene3D): Scene3D } {
    let wait: Promise<unknown> | undefined;
    return { later: (until) => { wait = until; }, note: (built) => { if (wait) this.behind.set(built, wait); return built; } };
  }
  /** The card being built again in steps because slow shapes of hot glue have come (rebuilt); `built` once it is. */
  private again: { job: StepJob<Scene3D>; key: unknown[]; shapes: number; built: Scene3D | null } | null = null;
  /**
   * The card as it now is, of which much is different, on its way (shownFor): no `job` while its pieces are still being cut, `built` once it is. `until`
   * ends when it is in a picture, or is not made after all. `input`: what it is built from. `one`: only one thing on it changed.
   */
  private anew: { job: StepJob<Scene3D> | null; key: unknown[]; shapes: number; built: Scene3D | null; input: RenderInput | null; one: boolean; since: number; note(built: Scene3D): Scene3D; until: Promise<void>; tell(): void } | null = null;
  private dropAnew(shown = false): void {
    if (!this.anew) return;
    this.anew.job?.cancel();
    this.anew.tell();
    this.anew = null;
    if (!shown) this.dropAhead();
  }
  /** What was made ready for a card that is not shown after all. */
  private dropAhead(): void {
    this.sheets.dropSpare();
    this.flats.dropSpare();
    this.decals.dropSpare();
  }
  /**
   * What the first picture of a card on its way would otherwise do in one go: the pictures its glue is painted from go to the graphics card, its papers get
   * their looks, new programs are compiled and waited for, and every new sheet is drawn once, into a single dot. A few milliseconds a turn, while the card
   * from before is in the picture. `wanted`: false once the card has changed again. `from`: the card in the picture, where this one takes its place: the traces
   * on it are painted too, and what differs between the two is looked for (sumMask.ts).
   */
  private async dress(...a: Parameters<ThreeRenderer['dressNow']>): Promise<void> {
    // (only what is made ready is lost by a fault here: the picture makes it itself, and says what went wrong)
    await this.dressNow(...a).catch((e: unknown) => console.warn('[three] making a card ready', e));
  }
  /**
   * What the films of these cards need and only such cards do: what fire left on tape, and the programs that draw it. Each was compiled where it was first
   * drawn with, the page waiting for it: seconds for one of the tapes, where the driver goes through Direct3D.
   */
  private async filmsReady(of: RenderInput[]): Promise<void> {
    const programs = [...of.flatMap(({ project }) => [...tapePrograms(project), ...(project.burn ? [BURN_CARD] : [])]), ...FLAT_PROGRAMS];
    await Promise.all([
      ...programs.map((p) => this.kit.programAsync(p[0], p[1], p[2]).catch(() => undefined)),
      ...of.flatMap(({ project, layers }) => layers.map(({ layer }) => (layer.kind === 'tape' ? this.glue.tapeReady?.(layer, project.canvas.dpi / 25.4) : null))),
    ]);
  }
  private async dressNow(input: RenderInput, built: Scene3D, wanted: () => boolean, from?: Scene3D): Promise<void> {
    const t3 = this.three, { gl } = this.kit;
    let at = performance.now();
    /** Lets the browser have its turn; false: give up. */
    const turn = async (): Promise<boolean> => {
      if (performance.now() - at < SLICE_MS) return true;
      t3.resetState();
      await yieldToMain();
      at = performance.now();
      return wanted() && !this.gone && !gl.isContextLost();
    };
    if (from) {
      // (the films first, each in the light of this card: pictures of the one before come in between)
      const { paper } = input.project.background, thick = paper.thicknessMm ?? getPaperType(paper.type).thicknessMm, { lastFilms } = this;
      await this.filmsReady([input]);
      if (!wanted() || this.gone || gl.isContextLost()) return;
      at = performance.now();
      const source = (): DecalSource => { const { light, cam } = this.sceneLight(input, thick); return this.filmSource(input, input, light, cam, this.roomIn(light), lastFilms!.seen); };
      if (lastFilms) for (const _ of this.decals.ahead(built, source, lastFilms.pxPerMm)) if (!(await turn())) return;
      this.glue.trim?.();
      // (then those that the standard renderer paints)
      for (const _ of this.flats.ahead(built, input)) if (!(await turn())) return;
      t3.resetState();
      // (each sum that is kept may be of another card: that of another size, of the glare)
      for (const s of [...this.sums]) if (s.from) for (const _ of changedAhead(s.from.scene, built)) if (!(await turn())) return;
    }
    for (const s of built.sheets) {
      if (!s.piece || !s.material.decal) continue;
      this.pieceTex(input, s.piece);
      if (!(await turn())) return;
    }
    const patterns = this.sheets.patterns(built, input.project);
    if (patterns) {
      t3.resetState();
      await patterns;
      if (!wanted() || this.gone || gl.isContextLost()) return;
      at = performance.now();
    }
    const steps = this.sheets.ahead(built, input.project);
    let r = steps.next();
    for (; !r.done; r = steps.next()) if (!(await turn())) return;
    const meshes = r.value;
    // (each beside the world, lit as in it)
    for (const m of meshes) {
      t3.compile(m, this.ortho, this.world);
      if (!(await turn())) return;
    }
    const programs = t3.info.programs as unknown as { isReady(): boolean; getUniforms(): unknown }[];
    while (programs.some((p) => !p.isReady())) {
      t3.resetState();
      await new Promise((ok) => setTimeout(ok, 16));
      if (!wanted() || this.gone || gl.isContextLost()) return;
    }
    for (const p of programs) {
      p.getUniforms();
      if (!(await turn())) return;
    }
    const dot = (this.dot ??= new THREE.WebGLRenderTarget(1, 1)), alone = new THREE.Scene();
    alone.matrixWorldAutoUpdate = false;
    for (const m of meshes) {
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      m.frustumCulled = false;
      alone.add(m);
      t3.resetState();
      t3.setRenderTarget(dot);
      t3.render(alone, this.ortho);
      t3.setRenderTarget(null);
      alone.remove(m);
      if (!(await turn())) return;
    }
    t3.resetState();
  }
  private dot: THREE.WebGLRenderTarget | null = null;
  /** The next picture is the first of a card that was built behind the one before: its new sheets go up with it, the light follows in the pictures after. */
  private justCame = false;
  current(): boolean {
    return !this.anew;
  }
  /**
   * Pieces come one by one from the workers, and the scene is not built before the last is there. What is painted into each for this view is made meanwhile, by
   * the workers too; the scene takes what is there and makes the rest itself.
   */
  layerBuilt({ built, layerMatrix }: Pick<RenderLayer, 'built' | 'layerMatrix'>, pxPerMm: number): void {
    const pool = getPiecePool(), { signal } = this.leaving;
    if (!pool) return;
    for (const piece of built?.pieces ?? []) {
      const q = singeAsk(piece, mat3Mul(layerMatrix, mat3Translate(piece.x, piece.y)), pxPerMm);
      if (q) void askFire<'singe'>({ what: 'singe', piece: q.ask }, { signal, priority: 1, pool }).then(q.came, () => {});
    }
  }
  private readonly leaving = new AbortController();
  /** The open page of a card that is going to stand open, built ahead (poseSoon): for the picture that asks for it. */
  private ahead: { key: unknown[]; /** the count of the slow shapes of hot glue in that key */ shapes: number; built: Scene3D } | null = null;
  private posing: StepJob<unknown> | null = null;
  /**
   * Before a card is shown standing open, or has changed there: its open page, and what `make` makes of it, in steps beside the picture. Undefined: given up,
   * as something else is made since. The next picture with a pose finds the page ready.
   */
  async poseSoon<T>(input: RenderInput, make: (open: Scene3D, input: RenderInput, light: LightInfo) => Generator<void, T>, parts?: (made: T) => Iterable<Scene3D>, shown = false): Promise<T | undefined> {
    const { input: asked, key, swell } = this.sceneAsk(input, true, false), shapes = hotSimGeneration(), { background } = input.project, now = this.scene, { builder } = this;
    const { light } = this.sceneLight(input, background.paper.thicknessMm ?? getPaperType(background.paper.type).thicknessMm);
    const had = now && now.key.length === key.length && key.every((v, i) => v === now.key[i]) ? now.built : null;
    this.posing?.cancel();
    // (its hot glue comes later, as in every picture on screen)
    const off = this.putOff(), job = runInSteps((function* () {
      const built = had ?? off.note(yield* builder.buildSteps(asked, { light, swell, later: off.later }));
      return { built, made: yield* make(built, asked, light) };
    })(), { urgency: SOON });
    this.posing = job;
    const done = await job.done;
    if (!done || this.gone) return undefined;
    await this.filmsReady([input, ...Object.values(this.pose?.pages ?? {})]);
    // (the programs and pictures its pages need, page by page: the sheets themselves are made for the pose)
    for (const part of parts?.(done.made) ?? []) await this.dress(input, part, () => this.posing === job);
    // (`shown`: that is the very card of the next picture, which takes them)
    if (!shown) this.sheets.dropSpare();
    // (something else is made since: whoever asked puts this away)
    if (this.posing !== job || this.gone) return done.made;
    // (a job that is over still holds all it was made from)
    this.posing = null;
    this.ahead = { key, shapes, built: done.built };
    return done.made;
  }
  /**
   * What the next picture on screen shows (Engine.renderFrame asks; a file never does). A card of which much changed at once (burnt, crumpled, another edge,
   * skill or style, undone, turned to another page) is cut and laid down anew in many places, up to two seconds. It is built in steps, and until it is there
   * the picture is of the card from before: all of it, its table, light and camera too, never a mix. What is done within QUICK_MS is shown at once:
   * nobody sees an older card for nothing. What was made is thrown away when the card changes meanwhile.
   */
  shownFor(input: RenderInput): RenderInput {
    const old = this.scene, { pose } = this;
    // (what a hand moved is drawn where it now lies, and the scene there is has it where it was: it would jump back)
    if (!this.ready || this.gone || !old?.raw || this.held) return this.dropAnew(), input;
    const wait = (key: unknown[], shapes: number, one = false, since = performance.now()) => {
      if (this.anew) return this.anew;
      let tell = (): void => {};
      const on = (this.anew = { job: null, key, shapes, built: null, input: null, one, since, note: (built: Scene3D) => built, until: new Promise<void>((shown) => (tell = shown)), tell: () => tell() });
      if (one) setTimeout(() => { if (this.anew === on && !on.input) this.host.requestRender(); }, CUT_WAIT_MS + 1);
      return on;
    };
    const before = (on: NonNullable<ThreeRenderer['anew']>): RenderInput => {
      this.lack('the card as it is now, in 3D', on.until);
      return old.raw!;
    };
    if (pose) {
      // (a card that stands open is made whole beside the picture, all its pages: poseSoon)
      if (pose.late && old.pose !== undefined) return before(wait([], 0));
      // (what was made ready for it stays until it is taken: sceneFor)
      this.dropAnew(!!this.ahead);
      return input;
    }
    const { key, swell } = this.sceneAsk(input), shapes = hotSimGeneration();
    // (nothing differs but the count of the slow shapes of hot glue)
    const but = (from: unknown[], n: number | undefined) => n !== undefined && from.length === key.length && key.every((v, i) => v === from[i] || (v === shapes && from[i] === n));
    const same = (from: unknown[]) => from.length === key.length && key.every((v, i) => v === from[i]);
    const show = (built: Scene3D, key: unknown[], shapes: number, of: RenderInput): RenderInput => {
      this.scene = { key, built, scene: built, epoch: old.epoch + (built.version === old.built.version ? 0 : 1), shapes, from: of, raw: of };
      this.dropAnew(true);
      this.justCame = true;
      return of;
    };
    // (while a hand is at it the card has to follow, in one go as ever, unless it is this very card that is on its way. Another hand, at a slider, can wait
    // for one thing)
    const mine = !!this.anew && but(this.anew.key, this.anew.shapes), much = muchChanged(old.raw, input), one = !much && sameSheet(old.raw, input), last = this.anew;
    if (old.pose !== undefined || same(old.key) || but(old.key, old.shapes) || !(much || one)) return this.dropAnew(), input;
    if (!mine && (one ? this.host.interacting?.() : (this.host.handled ?? this.host.interacting)?.())) {
      // (one thing changed just before the hand took hold: that is finished now, and the hand goes on from there)
      const made = last?.one && last.input && !last.built ? last.job?.now() : null, built = made ? last!.note(made) : last?.one ? last.built : null;
      if (built && last) show(built, last.key, last.shapes, last.input!);
      else this.dropAnew();
      return input;
    }
    // (somebody types, or moves a slider: each that is on its way is finished and shown before the next is begun, or nothing would be seen until the end)
    const goesOn = !mine && one && !!last?.one && !!last.input;
    if (goesOn && !last!.built) return before(last!);
    if (!mine && !goesOn) this.dropAnew();
    // (the card from before is not built again for hot glue that comes late: it would take the place of the new one)
    this.again?.job.cancel();
    this.again = null;
    const on = goesOn ? last! : wait(key, shapes, one, one && last?.one ? last.since : undefined);
    if (on.built) {
      if (goesOn) this.host.requestRender();
      return show(on.built, on.key, on.shapes, on.input!);
    }
    // (its pieces are still being cut and printed: begun now, the card would be built once for each, a mix of old and new ones. For one thing that goes on
    // changing, not for long)
    if (on.job || (this.host.building?.() && !(one && performance.now() - on.since > CUT_WAIT_MS))) return before(on);
    on.input = input;
    // (what a piece that came off leaves is worked out meanwhile)
    const mm = 25.4 / input.project.canvas.dpi, left = input.project.peels?.filter((p) => !old.raw!.project.peels?.includes(p));
    if (left?.length) foreseeMarks(left, input.project.peels!.filter((p) => !left.includes(p)), input.project.canvas.widthPx * mm, input.project.canvas.heightPx * mm);
    const { background } = input.project, light = this.sceneLight(input, background.paper.thicknessMm ?? getPaperType(background.paper.type).thicknessMm).light;
    const off = this.putOff(), steps = this.builder.buildSteps(input, { light, swell, later: off.later });
    on.note = off.note;
    for (const t0 = performance.now(); performance.now() - t0 < QUICK_MS; ) {
      const r = steps.next();
      if (r.done) return show(off.note(r.value), key, shapes, input);
    }
    on.job = runInSteps(steps, { urgency: SOON });
    void on.job.done.then(async (built) => {
      if (this.anew !== on || this.gone) return;
      if (built) await this.dress(input, built, () => this.anew === on, old.built);
      if (this.anew !== on || this.gone) return;
      if (built) on.built = off.note(built);
      else this.dropAnew();
      this.host.requestRender();
    }, (e: unknown) => {
      // (the next picture builds it in one go, and says what went wrong)
      console.error('[three] building the card anew', e);
      if (this.anew === on) this.dropAnew();
      this.scene = null;
      this.host.requestRender();
    });
    return before(on);
  }
  /**
   * Moves the finished sheets (a card that stands open). `apply` leaves `scene` alone and returns a NEW one, whose version holds `key` and
   * whose moved meshes have a new meshVersion. When only `key` changes nothing is built again. `layers`: what the films and flat pictures
   * of sheets it adds are painted from, when their layers are not in the picture's own input.
   */
  pose?: ScenePose;
  /** Passes wanted now, and whether they may be spread over frames. */
  private want: { passes: number; spread: boolean; first?: number } = { passes: PASSES.view, spread: true };
  private pending: { n: number; of: number } | null = null;
  /** How long a pass of the last picture on screen held the page (ms). */
  private passHeld = 0;
  /** Timing of the last picture (ms of main thread) and what it drew (docs, tests). */
  readonly info3 = { sceneMs: 0, passMs: 0, passes: 0, triangles: 0, bytes: 0, maskMs: 0, mask: '' };

  constructor(private host: RenderModeHost) {
    super(host.kit, createGluePass(host.kit));
    const made = threeOn(host.canvas, host.gl);
    this.three = made.three;
    this.freeThree = made.free;
    this.sheets.shelf = new ProgramShelf(made.three.properties as { get(m: THREE.Material): unknown });
    this.three.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.three.toneMapping = THREE.NoToneMapping;
    this.three.autoClear = false;
    this.three.setClearColor(0x000000, 0);
    this.three.info.autoReset = false;
    this.world.matrixWorldAutoUpdate = false;
    this.world.add(this.sheets.group);
    this.world.add(this.holeShade.root);
    this.world.add(this.table.mesh);
    this.world.add(this.work.group);
    this.world.add(this.desk.group);
    this.decals = new DecalPainter(this.kit, this.glue);
    this.flats = new FlatPainter(this.kit, (input, reg) => this.standardScene(input, reg), (f) => this.disposeFrame(f), () => !!super.pieceWait());
    const mat = new THREE.ShaderMaterial({
      uniforms: { t: { value: null }, a: { value: 1 }, m: { value: null }, masked: { value: 0 } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      // (`m`: where the sum is drawn again, sumMask.ts; elsewhere it keeps what it has)
      fragmentShader: 'uniform sampler2D t; uniform float a; uniform sampler2D m; uniform float masked; void main() { if (masked > 0.5 && texelFetch(m, ivec2(gl_FragCoord.xy), 0).r < 0.5) discard; gl_FragColor = vec4(texelFetch(t, ivec2(gl_FragCoord.xy), 0) * a); }',
      depthTest: false, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusConstantAlphaFactor,
    });
    const scene = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    scene.add(quad);
    this.blend = { mat, quad, scene, cam: new THREE.OrthographicCamera() };
    host.gl.getExtension('EXT_float_blend');
    this.three.resetState();
  }

  /**
   * Makes the programs this card needs before its first picture, without stopping the page. three.js links a program where it
   * first draws with it and waits for it there (about half a second each on this computer, ten of them: NFR-096). So a small
   * picture of the card is made first with three only compiling: every program goes to the driver at once, and is waited for here.
   * The Engine calls this at the end of the warm-up, when nothing is drawn yet.
   */
  async precompile(input: RenderInput): Promise<void> {
    const warm = Promise.all([warmPaperTextures(), this.kit.programAsync('three-resolve', RESOLVE_VS, RESOLVE_FS), ...tapePrograms(input.project).map((p) => this.kit.programAsync(...p))]);
    // (the card is built while those are on their way: one after the other, the wait was as long as both)
    await Promise.all([warm, this.prebuild(input, warm)]);
    if (this.gone) return;
    const t3 = this.three, draw = t3.render;
    const stand = new THREE.Scene(), mesh = new THREE.Mesh(this.blend.quad.geometry);
    mesh.frustumCulled = false;
    stand.add(mesh);
    // what the picture would draw is only noted, and compiled after it, a few materials a turn (in one go: 0.6 s)
    const wanted: { mesh: THREE.Mesh; material: THREE.Material; camera: THREE.Camera; scene: THREE.Scene }[] = [];
    const noted = new Set<string>();
    const note = (o: THREE.Mesh, material: THREE.Material, camera: THREE.Camera, scene: THREE.Scene) => {
      const k = `${material.id}|${o.type}`;
      if (!noted.has(k)) wanted.push({ mesh: o, material, camera, scene });
      noted.add(k);
    };
    t3.render = (scene, camera) => {
      const s = scene as THREE.Scene;
      if (s.overrideMaterial) return note(mesh, s.overrideMaterial, camera, stand);
      s.traverse((o) => {
        const m = (o as THREE.Mesh).material;
        for (const one of Array.isArray(m) ? m : m ? [m] : []) note(o as THREE.Mesh, one, camera, s);
      });
    };
    try {
      this.renderToPixels(input, PRECOMPILE_SCALE, 'preview');
    } finally {
      t3.render = draw;
      // (another renderer may draw on this context before this one does)
      t3.resetState();
    }
    let from = performance.now();
    for (const w of wanted) {
      const had = w.mesh.material;
      w.mesh.material = w.material;
      t3.compile(w.mesh, w.camera, w.scene);
      w.mesh.material = had;
      if (performance.now() - from < SLICE_MS) continue;
      t3.resetState();
      await yieldToMain();
      if (this.gone || this.kit.gl.isContextLost()) return;
      from = performance.now();
    }
    t3.resetState();
    const made = t3.info.programs as unknown as { isReady(): boolean }[];
    while (!this.gone && !this.kit.gl.isContextLost() && made.some((p) => !p.isReady())) await new Promise((r) => setTimeout(r, 16));
    // (what the first picture would otherwise ask or work out in one go: each program's uniforms, each mesh's bounds)
    const jobs: (() => unknown)[] = t3.info.programs!.map((q) => () => q.getUniforms());
    this.world.traverse((o) => {
      const g = (o as THREE.Mesh).geometry;
      if (g && !g.boundingSphere) jobs.push(() => g.computeBoundingSphere());
    });
    from = performance.now();
    for (const job of jobs) {
      if (this.gone || this.kit.gl.isContextLost()) return;
      job();
      if (performance.now() - from < SLICE_MS) continue;
      await yieldToMain();
      from = performance.now();
    }
    await this.uploadFirst();
  }

  /**
   * Textures and shapes go to the graphics card here, a mesh at a time, each drawn once into a single dot: left to the first
   * picture they all went in one go, with the page held. Nothing is kept of what is drawn.
   */
  private async uploadFirst(): Promise<void> {
    if (this.gone || this.kit.gl.isContextLost()) return;
    const meshes: THREE.Mesh[] = [];
    this.world.traverseVisible((o) => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    });
    const t3 = this.three, dot = new THREE.WebGLRenderTarget(1, 1);
    let from = performance.now();
    for (const [i, mesh] of meshes.entries()) {
      const culled = mesh.frustumCulled;
      for (const o of meshes) o.visible = o === mesh; // own flag (a mesh of three, not a piece)
      mesh.frustumCulled = false;
      t3.resetState();
      t3.setRenderTarget(dot);
      t3.render(this.world, this.ortho);
      t3.setRenderTarget(null);
      mesh.frustumCulled = culled;
      for (const o of meshes) o.visible = true; // own flag (a mesh of three)
      if (i + 1 === meshes.length || performance.now() - from < SLICE_MS) continue;
      // (another renderer draws on this context meanwhile)
      t3.resetState();
      await yieldToMain();
      if (this.gone || this.kit.gl.isContextLost()) break;
      from = performance.now();
    }
    dot.dispose();
    t3.resetState();
  }

  /**
   * The card is built for 3D before its first picture, in steps (util/stepRunner.ts): in one go it held the page for most of
   * a second. sceneFor() then finds it built; if the card has changed meanwhile it builds again, as ever.
   */
  private async prebuild(input: RenderInput, warm: Promise<unknown>): Promise<void> {
    const { project } = input;
    const thick = project.background.paper.thicknessMm ?? getPaperType(project.background.paper.type).thicknessMm;
    const { light, cam } = this.sceneLight(input, thick);
    const off = this.putOff();
    // (its hot glue first, off the page: the quick shapes, then the map; the view before stays on screen meanwhile)
    for (let n = 0; n < 4 && !this.gone; n++) {
      const wait = this.builder.hotGlue(this.toBuild(this.sceneAsk(input).input));
      if (!wait) break;
      await Promise.race([wait, new Promise((r) => setTimeout(r, GLUE_WAIT_MS))]);
    }
    if (this.gone) return;
    const ask = this.sceneAsk(input), shapes = hotSimGeneration();
    this.building = runInSteps(this.builder.buildSteps(this.toBuild(ask.input), { light, swell: ask.swell, later: off.later }), { urgency: SOON });
    const built = await this.building.done;
    this.building = null;
    if (!built || this.gone) return;
    off.note(built);
    await this.paperFirst(input, built);
    await warm;
    if (this.gone || this.kit.gl.isContextLost()) return;
    this.scene ??= { key: ask.key, built, pose: this.pose && '', scene: built, epoch: 0, shapes, from: ask.input, raw: input };
    // (the films are painted in a turn of their own, for the small picture that follows)
    await yieldToMain();
    if (this.gone || this.kit.gl.isContextLost()) return;
    this.sceneFor(input, this.sceneLight(input, thick).light, cam, (PRECOMPILE_SCALE * project.canvas.dpi) / 25.4);
    await yieldToMain();
  }

  /**
   * The card of a small picture is built in steps before it is drawn, when nothing more urgent waits; renderToPixels() then finds it. Its hot glue is that of
   * a file: the scene is taken once all of it has come from the workers and lies still, which is what a file presses itself, bit for bit (follow.ts).
   */
  async readyFile(input: RenderInput): Promise<void> {
    if (!this.ready || this.gone || this.pose || this.scene?.pose !== undefined) return;
    const asFile = <T>(make: () => T): T => { const was = this.filing; this.filing = true; try { return make(); } finally { this.filing = was; } };
    const ask = asFile(() => this.sceneAsk(input)), had = this.scene, same = (from: unknown[], key: unknown[]) => from.length === key.length && key.every((v, i) => v === from[i]);
    if (had && same(had.key, ask.key)) return;
    const { background } = input.project, { light } = asFile(() => this.sceneLight(input, background.paper.thicknessMm ?? getPaperType(background.paper.type).thicknessMm));
    const hot = input.layers.some((rl) => (rl.layer.kind === 'glue' && rl.layer.glue === 'hot-glue') || rl.built?.pieces.some((p) => p.look.glue.type === 'hot-glue'));
    let built: Scene3D | undefined;
    if (hot) {
      const part = await runInSteps(followSteps(this.toBuild(ask.input), { light, swell: ask.swell, whose: 'a file' }, () => {}, this.builder), { urgency: IDLE }).done;
      // (glue that does not come is pressed with the drawing)
      const there = part && (await Promise.race([part.settled().then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), FILE_GLUE_MS))]));
      built = there ? part.scene : undefined;
      part?.stop();
    } else built = await runInSteps(this.builder.buildSteps(this.toBuild(ask.input), { light, swell: ask.swell }), { urgency: IDLE }).done;
    if (!built || this.gone || this.scene !== had) return;
    await this.dress(input, built, () => this.scene === had);
    if (this.gone || this.kit.gl.isContextLost() || this.scene !== had) return;
    // (the count of slow shapes is in the key)
    const now = asFile(() => this.sceneAsk(input));
    this.scene = { key: now.key, built, scene: built, epoch: (had?.epoch ?? 0) + 1, shapes: hotSimGeneration(), from: now.input, raw: input };
  }

  /** A piece's textures for what is painted on it. */
  private pieceTex(input: RenderInput, piece: BuiltPiece) {
    return this.cache.bare(piece, Math.min(320, Math.ceil((12 * input.project.canvas.dpi) / 25.4)));
  }

  /**
   * The textures of the pieces something is painted on, a few a turn: left to the painting, all of them were made in one go,
   * the longest stop of the switch.
   */
  private async paperFirst(input: RenderInput, built: Scene3D): Promise<void> {
    let from = performance.now();
    for (const s of built.sheets) {
      const what = s.material.decal?.what;
      if (!s.piece || (what !== 'under' && what !== 'over')) continue;
      this.pieceTex(input, s.piece);
      if (performance.now() - from < SLICE_MS) continue;
      await yieldToMain();
      if (this.gone || this.kit.gl.isContextLost()) return;
      from = performance.now();
    }
  }

  /** What a built scene depends on, and the card as it is built from. */
  private sceneAsk(input: RenderInput, pose = !!this.pose, apart = !!this.pose?.apart): { input: RenderInput; key: unknown[]; swell: PaintSwell | null } {
    const key = super.sceneKey(input, 0);
    const swell = this.swellOf(input.project);
    key.push(swell?.key);
    // (a crumpled card that stands open: its leaves meet at a straight fold)
    if (pose && input.project.crease) input = { ...input, project: straightEdge(input.project) };
    if (input.project.crease) key.push(pose);
    if (apart) key.push('apart');
    return { input, key, swell };
  }
  /** What the builder is given: a picture that is put together elsewhere has none of its pieces built here (ScenePose.apart). */
  private toBuild(input: RenderInput): RenderInput {
    return this.pose?.apart ? { ...input, layers: [] } : input;
  }

  /** No pictures of a held piece (Renderer.heldFor): the sheets themselves are moved here (heldScene). */
  protected override holdsPictures(): boolean {
    return false;
  }

  /** The sheets themselves have the wavy edge of a crumpled card (scene3d/build.ts). */
  protected override bentIn(): boolean {
    return true;
  }

  /** A small picture for the camera's glare is being made (DecalSource.small). */
  private small = false;

  /**
   * The glare is worked out from a small picture of the whole card, between the pictures on screen. Painted to suit it, every
   * film in the window would go coarse here and be painted sharp again for the window (seconds on a crowded card). Files as before.
   * Its passes ask for no frames: it is kept by its key (viewGlow) and never refined, and frames asked for it would be drawn for nothing.
   */
  protected override glowPrepass(...args: Parameters<Renderer['glowPrepass']>): ReturnType<Renderer['glowPrepass']> {
    this.small = this.want.spread && !this.filing;
    const pending = this.pending, want = this.want;
    // (it is kept and never refined: the passes of an ordinary first picture, also when the wheel or a turning pose asked for fewer)
    this.want = { ...want, first: undefined };
    try {
      return super.glowPrepass(...args);
    } finally {
      this.small = false;
      this.pending = pending;
      this.want = want;
    }
  }

  /** The card is seen from the side (renderOrbit) since the last picture straight down (beginView). */
  private sideways = false;

  /**
   * The glare made ahead for the first zoom (Renderer.glowAhead) is not made while the card is seen from the side: its timer, begun by
   * the last picture straight down, ran out in the tilted view, and drew the folded card in its pose straight down for nothing.
   */
  protected override straightOnScreen(): boolean {
    return !this.sideways;
  }

  // ------------------------------------------------------------------ the scene, straight down
  protected override drawScene(input: RenderInput, reg: Region, f: Frame): SceneInfo {
    const { project } = input;
    const gl = this.kit.gl;
    const cardThick = project.background.paper.thicknessMm ?? getPaperType(project.background.paper.type).thicknessMm;
    this.stats.sceneRenders++;
    const { light, cam } = this.sceneLight(input, cardThick);
    // (through a hole burnt in the card one sees the table it lies on)
    const { surround } = layoutOf(project), open = surround === 'cut';
    const onTable = surround === 'table' || (hasHoles(project.burn) && !open);
    const mm = 25.4 / project.canvas.dpi;
    // (on screen only, and on a card that lies flat: what is outside the window need not be painted as sharp; decals.ts)
    const shown = this.want.spread && !this.filing && !this.pose ? [reg.cx0 * mm, reg.cy0 * mm, reg.cx1 * mm, reg.cy1 * mm] : undefined;
    const scene = this.sceneFor(input, light, cam, reg.w / ((reg.cx1 - reg.cx0) * mm), shown);
    // (only a hole burnt through: the cutting mat lies there, as in the flat view)
    const under = matInPicture(project) ? paintMatUnder(this.kit, input, light, [reg.cx0, reg.cy0], reg.w, reg.h, reg.scale) : null;
    const mat = under && new THREE.ExternalTexture(under.textures[0]);
    // (a big card in a narrow or a wide picture shows more of it)
    const [rx0, ry0, rx1, ry1] = layoutOf(project).frameRect, { widthPx, heightPx, dpi } = project.canvas;
    const reach = Math.max(200, (25.4 / dpi) * Math.max(-rx0, -ry0, rx1 - widthPx, ry1 - heightPx) + 20);
    this.setTable(scene, project, onTable ? (mat ? 'cutting-mat' : project.background.surface) : null, reach, 0, mat);
    this.work.show(null);
    this.sheets.showCardEdge(onTable);
    this.desk.show(null);
    const k = 25.4 / project.canvas.dpi;
    const b: Bounds2 = { x0: reg.cx0 * k, x1: reg.cx1 * k, y0: -reg.cy1 * k, y1: -reg.cy0 * k };
    const c = this.ortho;
    c.position.set(cam[0], -cam[1], cam[2]);
    c.near = 1;
    c.far = cam[2] + 10;
    const aim = (jx: number, jy: number) => {
      const px = (b.x1 - b.x0) / reg.w, py = (b.y1 - b.y0) / reg.h;
      c.left = b.x0 - c.position.x + jx * px;
      c.right = b.x1 - c.position.x + jx * px;
      c.bottom = b.y0 - c.position.y + jy * py;
      c.top = b.y1 - c.position.y + jy * py;
      c.updateProjectionMatrix();
      c.updateMatrixWorld();
      return c;
    };
    // An export fits the shadow maps to the whole frame, not to the tile: every tile then reads the same maps (no seam where a shadow
    // crosses a tile edge), and the file does not depend on the tile size. The viewport fits them to what it shows (sharper zoomed in).
    const [fx0, fy0, fx1, fy1] = layoutOf(project).frameRect;
    const seen: Bounds2 = this.want.spread ? b : { x0: fx0 * k, x1: fx1 * k, y0: -fy1 * k, y1: -fy0 * k };
    // (from straight above, what faces down gives no pixel: left out of these passes, not of the shadow maps; sheets.ts hideDown)
    if ((globalThis as { __downOn?: boolean }).__downOn !== false) this.sheets.hideDown(true);
    let sum: Sum;
    try {
      sum = this.accumulate(scene, [reg.cx0, reg.cy0, reg.cx1, reg.cy1].map((v) => v.toFixed(3)).join(), reg.w, reg.h, aim, shadowBounds(seen, scene));
    } finally {
      this.sheets.hideDown(false);
    }
    mat?.dispose();
    under?.dispose();
    const around = this.surround(input, scene.topMm, cardThick);
    f.acc.bind();
    f.acc.bindDrawBuffers([true, true]);
    this.resolve(sum, around.color, around.height, true, false, open);
    f.acc.bindDrawBuffers([true, false]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const rig = light.rig!;
    return {
      maxH: scene.topMm, cardH: cardThick, lampFalloff: rig.lampFalloff, finishWbS: [...rig.finishWbS], lightDir: [light.dir[0], light.dir[1], light.dir[2]],
      sceneWhite: [...rig.sceneWhite], mWhite: [...rig.mWhite], classic: rig.classic,
    };
  }

  /** The standard renderer's own picture of a scene, for what has no shape in 3D (flat.ts). Leaves the state of the 3D picture alone. */
  private standardScene(input: RenderInput, reg: Region): Frame {
    const { ambient, envFrame, clip, cardScissor, stats } = this;
    const kept = { ...stats }, marks = input.project.peels?.length ? null : this.peelTex;
    // (the card is painted with its marks and without them, in turn: a picture without them does not throw them away)
    if (marks) this.peelTex = null;
    const f = this.makeFrame(reg.w, reg.h);
    // (the films of a folded card are each painted from its own page, one after another: each with its own outline)
    this.outlineNow = true;
    try {
      super.drawScene(input, reg, f);
    } finally {
      this.outlineNow = false;
      if (marks) this.peelTex = marks;
      Object.assign(this, { ambient, envFrame, clip, cardScissor });
      Object.assign(stats, kept);
    }
    return f;
  }

  /** (a film painted while something is still on its way is painted again when that is there: flat.ts `early`) */
  protected override burnLater(): boolean {
    return this.deferFullPiece;
  }

  protected override keepsParts(): boolean {
    return false;
  }
  protected override sceneKey(input: RenderInput, scale: number): unknown[] {
    return [...super.sceneKey(input, scale), this.pose?.key, this.swellOf(input.project)?.key];
  }

  private swellOf(project: Project): PaintSwell | null {
    return this.filing ? paintSwell(project) : this.calm.of(project);
  }

  /** (the engine draws again when this resolves) */
  override pieceWait(): Promise<void> | null {
    return super.pieceWait() ?? this.calm.wait;
  }

  private roomIn(light: LightInfo) {
    return light.rig!.envOn > 0.5 && this.envFrame ? { tex: this.envFrame.tex, floor: this.envFrame.floor, m: light.rig!.envM } : undefined;
  }
  /** What the films of tape, glue and glitter are painted from. */
  private filmSource(input: RenderInput, drawn: RenderInput, light: LightInfo, camera: [number, number, number], env: ReturnType<ThreeRenderer['roomIn']>, seen?: readonly number[]): DecalSource {
    return {
      input: drawn, light, camera, noise: this.noise, fibreK: this.fibreStrength(input.project), env, seen, small: this.small,
      gpu: (rl, piece) => {
        const t = this.pieceTex(input, piece);
        return { albedo: t.albedo, fields: t.fields, glue: t.glue, matrix: mat3Mul(rl.layerMatrix, mat3Translate(piece.x, piece.y)), width: piece.width, height: piece.height };
      },
    };
  }
  /** How sharp the films of the last picture on screen were asked for, and which part of the card it showed. */
  private lastFilms: { pxPerMm: number; seen?: readonly number[] } | null = null;

  /** The scene, its painted films as sharp as `pxPerMm` asks for, and the light on it. */
  private sceneFor(input: RenderInput, light: LightInfo, camera: [number, number, number], pxPerMm: number, seen?: readonly number[]): Scene3D {
    const t0 = performance.now();
    // (hot glue whose slow shape is still being worked out: a file waits for it, render/onItsWay.ts)
    if (slowShapePending(input.layers.map((rl) => rl.layer.id))) this.lack('the slow shape of the hot glue', hotSlowReady());
    const { pose } = this;
    const { input: asked, key, swell } = this.sceneAsk(input), given = input, flat0 = this.flats.painted;
    const shapes = hotSimGeneration();
    const held = this.heldScene(asked, key, light, swell);
    // (while a hand holds pieces, all that is painted is painted as it was: they are only moved)
    input = held?.input ?? asked;
    const old = held ? this.scene : this.rebuilt(input, key, shapes, light, swell);
    // (as old as it is while the new one is on its way: rebuilt)
    const off = this.want.spread && !this.filing ? this.putOff() : undefined;
    const same = !held && !!old && (!!this.again || (!!this.anew && given === old.raw) || (old.key.length === key.length && key.every((v, i) => v === old.key[i]))) && (!!off || !this.behind.has(old.built));
    // (more of its hot glue has come since it was begun: it is shown as it is, and built again with that in steps, as a card that has been shown: rebuilt.
    // Thrown away for it, a full card that stands open was built a second time in one go)
    const made = this.ahead, glueCame = !!off && made?.shapes !== shapes;
    const ready = made && !held && !same && made.key.length === key.length && key.every((v, i) => v === made.key[i] || (glueCame && v === shapes && made.key[i] === made.shapes)) ? made : null;
    if (pose && !same) this.ahead = null;
    if (ready && glueCame) this.pending ??= { n: 0, of: this.want.passes };
    const fresh = held || same ? null : ready?.built ?? this.builder.build(this.toBuild(input), { light, swell, later: off?.later }), built = held?.scene ?? (fresh ? (off?.note(fresh) ?? fresh) : old!.built);
    const glue = this.behind.get(built);
    if (glue) this.lack('the shape of the hot glue', glue);
    const scene = held ? held.scene : same && old!.pose === pose?.key ? old!.scene : pose ? pose.apply(built, input, light) : built;
    const drawn = pose?.layers?.length ? { ...input, layers: [...input.layers, ...pose.layers] } : input;
    const env = this.roomIn(light);
    const painted = this.decals.painted + this.flats.painted;
    const films = this.decals.sync(scene, this.filmSource(input, drawn, light, camera, env, seen), pxPerMm);
    if (this.want.spread && !this.filing && !pose && !this.small) this.lastFilms = { pxPerMm, seen };
    this.flats.sync(scene, drawn, pxPerMm, films, pose?.pages && { ...pose.pages, [openPage(input.project)]: input }, this.small);
    // (the standard renderer painted those, in a room without the photographer: the map of the room is one for both, and the first passes of this picture
    // were lit by that one. A file is left as it always was)
    if (this.flats.painted !== flat0 && this.want.spread && !this.filing) this.sceneLight(given, given.project.background.paper.thicknessMm ?? getPaperType(given.project.background.paper.type).thicknessMm);
    if (this.peelTex && !pose && !input.project.peels?.length) (this.peelTex.tex && this.kit.gl.deleteTexture(this.peelTex.tex)), (this.peelTex = null);
    // (the glue pass's backdrop is only wanted while films are painted, and is as large as the largest of them: up to 125 MB)
    if (this.decals.painted + this.flats.painted !== painted) this.glue.trim?.();
    // (films still to be painted sharp: another picture follows)
    if (this.decals.waiting && this.want.spread) this.pending ??= { n: 0, of: this.want.passes };
    this.three.resetState();
    // (only on a card that lies flat on the table)
    const shade = this.holeShade.sync(pose || input.project.crease ? null : input.project), changed = this.sheets.sync(scene, films, input.project, held?.pose) || shade;
    if (pose && ready) this.sheets.dropSpare();
    if (held) {
      // (the card that is kept stays noted as it was; only the pictures of it start anew)
      if (changed && this.scene) this.scene = { ...this.scene, epoch: this.scene.epoch + 1 };
    } else this.scene = { key: this.again ? old!.key : ready?.key ?? key, built, pose: pose?.key, scene, epoch: (old?.epoch ?? 0) + (changed ? 1 : 0), shapes: this.again ? old!.shapes : ready?.shapes ?? shapes, from: this.again ? old!.from : input, raw: this.again ? old!.raw : given };
    this.info3.sceneMs = performance.now() - t0;
    // room and bounce
    const u = this.lights.u;
    const rig = light.rig!;
    const face = scene.sheets[0].material.picture ? ([0.5, 0.5, 0.5] as const) : scene.sheets[0].material.faceColor;
    u.gdBounce.value.set(0.45 * face[0], 0.45 * face[1], 0.45 * face[2]);
    const e = rig.envOn > 0.5 ? this.envFrame : null;
    if (e) {
      if (!this.env3 || this.env3.sourceTexture !== e.tex) this.env3 = new THREE.ExternalTexture(e.tex);
      u.gdEnvTex.value = this.env3;
      u.gdEnvFloor.value.set(e.floor[0], e.floor[1], e.floor[2]);
      u.gdEnvM.value.fromArray(Array.from(rig.envM));
    }
    u.gdEnvOn.value = e ? 1 : 0;
    u.gdLampSpec.value = e ? 0 : 1;
    const amb = light.ambientColor ?? this.ambient;
    u.gdRoom.value.set(amb[0], amb[1], amb[2], light.ambient);
    const [lx, ly, lz] = light.dir;
    this.ringLight = { k: this.edgeStrength(input.project), dir: [lx, -ly, lz], soft: edgeOcclusionSoft(rig.shadow.par[1]) };
    u.gdKey.value.set(light.dir[0], -light.dir[1], light.dir[2], rig.roomWin);
    return held?.shown ?? scene;
  }

  /**
   * The slow shapes of hot glue arrive one by one, long after the card is on screen, and building it again for each held the
   * page for a fifth of a second or more. On screen, while that is all that has changed, the card is built in steps and the
   * one there is goes on being drawn (this.again is then set). Returns the scene to go on from.
   */
  private rebuilt(input: RenderInput, key: unknown[], shapes: number, light: LightInfo, swell: PaintSwell | null): ThreeRenderer['scene'] {
    let old = this.scene;
    // (nothing differs but the count of those shapes)
    const onlyShapes = () => !!old && old.shapes !== undefined && old.key.length === key.length && key.every((v, i) => v === old!.key[i] || (v === shapes && old!.key[i] === old!.shapes));
    if (!this.want.spread || this.filing || !onlyShapes()) {
      this.again?.job.cancel();
      this.again = null;
      return old;
    }
    const done = this.again;
    if (done?.built) {
      // (built again to the same card, which the glue that came often gives: the light sum goes on, it is not begun anew)
      old = this.scene = { key: done.key, built: done.built, scene: done.built, epoch: old!.epoch + (done.built.version === old!.built.version ? 0 : 1), shapes: done.shapes, from: input, raw: old!.raw };
      this.again = null;
    }
    if (!this.again && old!.shapes !== shapes) {
      const off = this.putOff(), { builder, pose } = this, asked = this.toBuild(input);
      const job = runInSteps((function* () {
        const built = yield* builder.buildSteps(asked, { light, swell, later: off.later });
        // (what a pose makes of it, too)
        if (pose?.ready) yield* pose.ready(built, asked, light);
        return built;
      })(), { urgency: SOON });
      const next: NonNullable<ThreeRenderer['again']> = { job, key, shapes, built: null };
      this.again = next;
      void job.done.then(async (built) => {
        if (this.again !== next || this.gone) return;
        if (!built) return void (this.again = null);
        // (not beside a card that is on its way: that one is next, and there is one set of things made ready)
        const wanted = (): boolean => this.again === next && !this.anew;
        if (!this.pose && wanted()) await this.dress(input, built, wanted, old!.built);
        if (this.again !== next || this.gone) return;
        next.built = off.note(built);
        this.invalidate();
      }, (e: unknown) => {
        // (the next picture builds it in one go, and says what went wrong)
        console.error('[three] building the card again', e);
        this.again = this.scene = null;
      });
    }
    // (pictures go on being asked for until the new scene is in one)
    if (this.again) this.pending ??= { n: 0, of: this.want.passes };
    return old;
  }

  private setTable(s: Scene3D, project: RenderInput['project'], surface: string | null, reach: number, fade = 0, mat: THREE.Texture | null = null): void {
    if (!surface) return this.table.set(null);
    if (!this.noise3 || this.noise3.sourceTexture !== this.noise) this.noise3 = new THREE.ExternalTexture(this.noise);
    this.table.set({ surface, mat, noise: this.noise3, widthMm: s.widthMm, heightMm: s.heightMm, reach, fade, turn: tablePlacement(project.id, s.widthMm, s.heightMm).turn });
  }

  /** What shows where there is no paper. */
  private surround(input: RenderInput, top: number, cardThick: number): { color: [number, number, number]; height: number } {
    const s = layoutOf(input.project).surround;
    if (s === 'scanner-lid') return { color: [0.85, 0.85, 0.83], height: top };
    if (s === 'scanner-void' || s === 'black') return { color: [0.003, 0.003, 0.0035], height: -200 };
    return { color: hexLinear(input.project.background.color), height: s === 'table' || s === 'cut' ? 0 : cardThick };
  }

  /** Brings the average of this view up to what is wanted now. */
  private accumulate(scene: Scene3D, view: string, w: number, h: number, aim: (jx: number, jy: number) => THREE.Camera, lit: Bounds2): Sum {
    const t3 = this.three;
    const key = `${scene.version}|${this.scene?.epoch}|${view}|${w}x${h}`;
    const held = !!this.held && this.want.spread;
    if (!held) for (const x of this.sums.filter((q) => q.held)) this.freeSum(x);
    // (a file, an export or a photo takes no sum that was kept in part: sumMask.ts)
    const pick = sumFor(this.sums, key, w, h, held, this.filing || !this.want.spread);
    let s = pick.s;
    // (a card that stands up off the table and is on the move: see MOVING_SKY)
    const moving = this.want.first === 1 && scene.topMm > 20;
    if (!s) {
      const { was } = pick;
      s = was ?? this.newSum(w, h, held);
      // (the card changed in places: the sum is kept where it cannot have, and only the rest is summed again)
      const keep = was && !held && !moving && !was.moving && this.want.spread && !this.filing && !this.pose && (globalThis as { __sumMaskOn?: boolean }).__sumMaskOn !== false ? this.maskFor(was, scene, view, lit, aim, w, h) : null;
      if (keep !== 'all') {
        if (!keep) this.dropMask(s);
        s.mask = keep;
        s.masked = !!keep;
        s.n = 0;
      }
      s.key = key;
      // (a pose or a hand draws its meshes elsewhere than the scene has them)
      s.from = held || this.pose ? undefined : { scene: seenOf(scene), view, lit, looks: this.sheets.looks(), shade: this.holeShade.of, light: this.lightKey() };
    }
    s.used = ++this.clock;
    if (s.moving && !moving) (s.n = 0), this.dropMask(s);
    s.moving = moving;
    // (while the card is built behind a picture of pieces just let go, that picture is not refined: the build comes first)
    const goal = (this.held?.job || this.anew) && !this.filing ? 1 : this.want.passes;
    const fit = Math.max(1, Math.floor(HELD_MS / this.passHeld));
    const run = this.want.spread ? Math.min(goal - s.n, fit, s.n === 0 ? this.want.first ?? (this.justCame ? 1 : FIRST) : STEP) : goal - s.n;
    this.justCame = false;
    if (run > 0) {
      const t0 = performance.now();
      t3.resetState();
      t3.info.reset();
      if (!this.one || this.one.width !== w || this.one.height !== h) {
        this.one?.dispose();
        this.one = new THREE.WebGLRenderTarget(w, h, { ...TARGET, type: THREE.HalfFloatType, depthBuffer: true });
      }
      const only = s.mask?.box;
      if (s.n === 0) {
        this.world.overrideMaterial = this.heightMat;
        this.sheets.showFilms(false);
        if (only) (s.z.scissor.set(...only), (s.z.scissorTest = true));
        t3.setRenderTarget(s.z);
        t3.clear(true, true, false);
        t3.render(this.world, aim(0, 0));
        s.z.scissorTest = false;
        this.world.overrideMaterial = null;
        this.sheets.showFilms(true);
      }
      if (only) (this.one.scissor.set(...only), (this.one.scissorTest = true));
      this.blend.mat.uniforms.m.value = s.mask?.target.texture ?? null;
      this.blend.mat.uniforms.masked.value = s.mask ? 1 : 0;
      const u = this.lights.u;
      u.gdLeaves.value = scene.leaves?.length ?? 0;
      scene.leaves?.forEach((l, i) => u.gdLeafM.value[i]?.set(...(l.toLeaf as Parameters<THREE.Matrix3['set']>)));
      const faces = facesOf(scene, this.ringLight, lit, scene.leaves ? this.sheets.filmKey : `${this.scene?.epoch}`);
      this.ring.update(t3, this.ringLight, faces, !!scene.leaves, this.sheets.asTops);
      for (let i = 0; i < run; i++) {
        const n = s.n;
        this.sheets.startPass(n);
        this.lights.pass(t3, this.sheets.casters, scene, n, lit, this.sheets.glowing, moving ? MOVING_SKY : 1);
        // a soft pixel: offsets with a tent profile of one pixel each way
        const [a, b] = sample2(n, 0);
        const tent = (q: number) => (q < 0.5 ? Math.sqrt(2 * q) - 1 : 1 - Math.sqrt(2 - 2 * q));
        t3.setRenderTarget(this.one);
        t3.clear(true, true, false);
        t3.render(this.world, aim(tent(a) * 0.8, tent(b) * 0.8));
        const { mat, scene: q, cam } = this.blend;
        mat.uniforms.t.value = this.one.texture;
        mat.uniforms.a.value = 1 / (n + 1);
        mat.blendAlpha = 1 / (n + 1);
        t3.setRenderTarget(s.mean);
        t3.render(q, cam);
        s.n++;
      }
      this.one.scissorTest = false;
      if (s.mask && s.n >= s.mask.upTo) this.dropMask(s);
      t3.setRenderTarget(null);
      this.info3.passMs = performance.now() - t0;
      this.info3.passes = run;
      if (this.want.spread) this.passHeld = this.info3.passMs / run;
      this.info3.triangles = t3.info.render.triangles;
      t3.resetState();
    }
    // (the target of one sample is as large as the view and only wanted while passes are being added)
    if (this.one && s.n >= this.want.passes) {
      this.one.dispose();
      this.one = null;
    }
    this.info3.bytes = this.bytes3();
    this.pending = this.want.spread && s.n < goal ? { n: s.n, of: goal } : this.pending;
    return s;
  }

  /** The light every pixel is lit with, besides the scene's own (room, key, bounce, the room map, the ring light): as a key. */
  private lightKey(): string {
    const u = this.lights.u;
    return JSON.stringify([u.gdRoom.value, u.gdKey.value, u.gdBounce.value, u.gdEnvOn.value, u.gdEnvOn.value ? [u.gdEnvM.value, u.gdEnvFloor.value, this.env3?.id] : 0, u.gdLampSpec.value, this.ringLight]);
  }

  private dropMask(s: Sum): void {
    s.mask?.target.dispose();
    s.mask = null;
  }

  /**
   * Where the sum `was` has to be drawn again for `scene` (sumMask.ts), drawn into a mask of its size; 'all': nowhere, it is the same
   * card. Null: everywhere (more than some sheets changed, or they reach over half of the view).
   */
  private maskFor(was: Sum, scene: Scene3D, view: string, lit: Bounds2, aim: (jx: number, jy: number) => THREE.Camera, w: number, h: number): NonNullable<Sum['mask']> | 'all' | null {
    const f = was.from, t0 = performance.now(), upTo = was.mask?.upTo ?? was.n;
    const why = (w: string) => ((this.info3.mask = w), null);
    if (!f || !upTo || f.view !== view || (['x0', 'y0', 'x1', 'y1'] as const).some((k) => f.lit[k] !== lit[k])) return why(`view ${!!f} ${was.n}`);
    if (f.shade !== this.holeShade.of || f.light !== this.lightKey()) return why('light');
    const changed = changedBoxes(f.scene, scene, f.looks, this.sheets.looks());
    if (!changed) return why('scene');
    if (!changed.length) return (this.info3.mask = 'all'), 'all';
    // (a sum only a few passes in: summing it whole again costs about what making and drawing a mask would; never slower than that)
    if (upTo < MASK_FROM) return why(`few ${upTo}`);
    const c = aim(0, 0);
    if (!(c instanceof THREE.OrthographicCamera)) return null;
    const vx0 = c.position.x + c.left, vx1 = c.position.x + c.right, vy0 = c.position.y + c.bottom, vy1 = c.position.y + c.top;
    const px = Math.max((vx1 - vx0) / w, (vy1 - vy0) / h), texel = Math.max(lit.x1 - lit.x0, lit.y1 - lit.y0) / TILE;
    // what is seen there (a soft pixel each way), the ring light's reach (ring.ts), and what tissue paper looks through (14 px)
    const near = 2.6 + 2 * texel + 2 * px + 15 * px;
    // the shadow maps' lookup (2 x 2 texels and the offset along the normal), a thin sheet's back, a soft pixel, tissue paper
    const far = 3 * texel + 1.2 + 2 * px + 15 * px;
    const glows = !!this.sheets.glowing, polys: [number, number][][] = [];
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    const grow = (q: [number, number][]) => {
      polys.push(q);
      for (const [x, y] of q) (bx0 = Math.min(bx0, x)), (by0 = Math.min(by0, y)), (bx1 = Math.max(bx1, x)), (by1 = Math.max(by1, y));
    };
    // (over half of the view, with what an unfinished mask holds: drawn again whole, and known as soon as it is so)
    const old = was.mask?.box;
    const over = () => {
      const X0 = Math.max(0, ((Math.max(bx0, vx0) - vx0) / (vx1 - vx0)) * w), X1 = Math.min(w, ((Math.min(bx1, vx1) - vx0) / (vx1 - vx0)) * w);
      const Y0 = Math.max(0, ((Math.max(by0, vy0) - vy0) / (vy1 - vy0)) * h), Y1 = Math.min(h, ((Math.min(by1, vy1) - vy0) / (vy1 - vy0)) * h);
      if (!(X1 > X0 && Y1 > Y0)) return false;
      const [a, b, c, d] = old ? [Math.min(X0, old[0]), Math.min(Y0, old[1]), Math.max(X1, old[0] + old[2]), Math.max(Y1, old[1] + old[3])] : [X0, Y0, X1, Y1];
      return (c - a) * (d - b) > 0.5 * w * h;
    };
    for (const { box } of changed) grow(rect(box[0] - near, box[1] - near, box[3] + near, box[4] + near));
    if (over()) return why(`half near ${changed.length} boxes`);
    const spots = Array.from({ length: upTo }, (_, i) => [...spotsOf(scene, i), ...(glows ? [glowSpot(i)] : [])]);
    // (the tallest first: their shadows reach furthest, and a region that will be too big is mostly known after a pass or two)
    for (const { box, out } of [...changed].sort((a, b) => b.box[5] - a.box[5]))
      for (const pass of spots) {
        for (const spot of pass) {
          const q = shadowOf(box, far + out, spot, 0);
          if (!q) return why('lamp');
          grow(q);
        }
        if (over()) return why(`half shadows ${changed.length} boxes`);
      }
    let n = 0;
    for (const q of polys) n += q.length - 2;
    const pos = new Float32Array(9 * n);
    let k = 0;
    for (const q of polys) for (let i = 1; i + 1 < q.length; i++) for (const [x, y] of [q[0], q[i], q[i + 1]]) (pos[k++] = x), (pos[k++] = y), (pos[k++] = 0);
    const X0 = Math.max(0, Math.floor(((bx0 - vx0) / (vx1 - vx0)) * w) - 1), X1 = Math.min(w, Math.ceil(((bx1 - vx0) / (vx1 - vx0)) * w) + 1);
    const Y0 = Math.max(0, Math.floor(((by0 - vy0) / (vy1 - vy0)) * h) - 1), Y1 = Math.min(h, Math.ceil(((by1 - vy0) / (vy1 - vy0)) * h) + 1);
    this.info3.maskMs = performance.now() - t0;
    if ((X1 <= X0 || Y1 <= Y0) && !was.mask) return 'all';
    // (a mask not yet summed up to its end: what it holds is summed again too, from nothing)
    // (drawn 16 px beyond what is kept: tissue paper looks through to 14 px of the pass around it, which has to be of this pass too)
    const G = 16;
    const [gx0, gy0, gx1, gy1] = [Math.max(0, X0 - G), Math.max(0, Y0 - G), Math.min(w, X1 + G), Math.min(h, Y1 + G)];
    const [x0, y0, x1, y1] = old && X1 > X0 && Y1 > Y0 ? [Math.min(gx0, old[0]), Math.min(gy0, old[1]), Math.max(gx1, old[0] + old[2]), Math.max(gy1, old[1] + old[3])] : old ? [old[0], old[1], old[0] + old[2], old[1] + old[3]] : [gx0, gy0, gx1, gy1];
    this.info3.mask = `${changed.length} boxes ${x1 - x0}x${y1 - y0} of ${w}x${h} upTo ${upTo}`;
    if ((x1 - x0) * (y1 - y0) > 0.5 * w * h) return why(`half ${this.info3.mask}`);
    const target = was.mask?.target ?? new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
    mesh.frustumCulled = false;
    const sc = new THREE.Scene();
    sc.add(mesh);
    const t3 = this.three, color = t3.getClearColor(new THREE.Color()), alpha = t3.getClearAlpha();
    t3.setRenderTarget(target);
    t3.setClearColor(0x000000, 0);
    if (!was.mask) t3.clear(true, false, false);
    t3.render(sc, c);
    t3.setClearColor(color, alpha);
    t3.setRenderTarget(null);
    geo.dispose();
    (mesh.material as THREE.Material).dispose();
    this.info3.maskMs = performance.now() - t0;
    return { target, box: [x0, y0, x1 - x0, y1 - y0], upTo };
  }

  private freeSum(o: Sum): void {
    this.sums.splice(this.sums.indexOf(o), 1);
    o.mean.dispose();
    this.dropMask(o);
    o.z.dispose();
  }

  private newSum(w: number, h: number, held = false): Sum {
    // (two views at most: the whole card and the zoomed region; an older one makes room. An export needs one at a time. One in the hand)
    for (let k = this.sums.filter((x) => !!x.held === held); k.length >= (held ? 1 : this.want.spread ? 2 : 1); k = this.sums.filter((x) => !!x.held === held))
      this.freeSum(k.sort((a, b) => a.used - b.used)[0]);
    const s: Sum = {
      key: '', w, h, n: 0, used: 0, held,
      mean: new THREE.WebGLRenderTarget(w, h, { ...TARGET, depthBuffer: false }),
      z: new THREE.WebGLRenderTarget(w, h, { ...TARGET, type: THREE.HalfFloatType, depthBuffer: true }),
    };
    this.sums.push(s);
    return s;
  }

  /** The average into the bound framebuffer. `flatH`: the height picture says `aroundH` everywhere (tilted view). */
  private resolve(s: Sum, around: readonly number[], aroundH: number, flip: boolean, flatH = false, open = false): void {
    const raw = (t: THREE.Texture) => (this.three.properties.get(t) as { __webglTexture: WebGLTexture }).__webglTexture;
    const gl = this.kit.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.colorMask(true, true, true, true);
    this.kit.program('three-resolve', RESOLVE_VS, RESOLVE_FS).use()
      .tex('u_sum', raw(s.mean.texture))
      .tex('u_z', raw(s.z.texture))
      .f('u_around', around[0], around[1], around[2])
      .f('u_aroundH', aroundH)
      .f('u_h', s.h)
      .f('u_flip', flip ? 1 : 0)
      .f('u_flat', flatH ? 1 : 0)
      .f('u_open', open ? 1 : 0);
    this.kit.drawQuad();
  }

  /**
   * The few-pixel pictures of the native camera looks (old digicam, retro computer) are drawn once and kept by the capture stage,
   * which would keep the first, grainy passes: they are finished at once. (Small pictures; an export asks for all passes anyway.)
   */
  protected override nativeScene(input: RenderInput, raster: RasterSpec, ss: number): SceneInfo {
    const keep = this.want;
    if (keep.spread) this.want = { passes: PASSES.native, spread: false };
    try {
      return super.nativeScene(input, raster, ss);
    } finally {
      this.want = keep;
    }
  }

  protected override holdsGrid(): boolean | null {
    return this.filing ? null : !!this.host.interacting?.();
  }

  // ------------------------------------------------------------------ frames: refine while nothing moves
  override render(input: RenderInput, scale: number): RenderResult {
    this.beginView('whole');
    this.heldLetGo();
    const r = super.render(input, scale);
    this.dropOtherSizes();
    this.keepRefining();
    return r;
  }

  override renderView(input: RenderInput, view: ViewState, want: { scale: number; draft: boolean; panning?: boolean }): RenderResult {
    // (where pictures take long a zoom has none near the close view in which the glare could be begun, glareOnTheWay: on a packed card it went from half
    // the size to a third over it, and the picture where it landed made the glare as well, the longest stop of the whole zoom)
    const first = this.glareFirst();
    if (first) return (this.closeNext = true), first;
    this.beginView('view');
    this.heldLetGo();
    const r = super.renderView(input, view, want);
    this.keepRefining();
    return r;
  }

  /** The close view was asked for and is the next picture: the one before it was needed for its glare. */
  private closeNext = false;

  /** How the last frame on screen was drawn: the whole card, the part in the window, or from the side. */
  private way: 'whole' | 'view' | null = null;

  private beginView(way: 'whole' | 'view'): void {
    this.freeTilted();
    // The standard renderer keeps the frames of the other way for a zoom back; here each way's frames are 100 to 150 MB, and
    // they are filled again from the sums, which stay
    if (this.way && this.way !== way) {
      const kept = this as unknown as { dropWhole?(): void; disposeViewFrame(): void };
      if (way === 'view') kept.dropWhole?.();
      else kept.disposeViewFrame();
    }
    this.way = way;
    this.closeNext = false;
    this.sideways = false;
    this.want = { passes: PASSES.view, spread: true };
    this.pending = null;
  }

  /** Of the whole card only the frame just drawn is kept: another size is filled again from its sum. */
  private dropOtherSizes(): void {
    const kept = this as unknown as { frames: Frame[]; wholeNow: Frame | null; disposeFrame(f: Frame): void };
    if (!kept.wholeNow || kept.frames.length < 2) return;
    for (const f of kept.frames) if (f !== kept.wholeNow) kept.disposeFrame(f);
    kept.frames = kept.frames.filter((f) => f === kept.wholeNow);
  }

  /** An unfinished picture must not count as drawn: the next frame adds passes to it. */
  private keepRefining(): void {
    if (!this.pending) return;
    for (const f of this.frames) f.sceneKey = null;
    if (this.viewFrame) this.viewFrame.sceneKey = null;
  }

  wantsFrame(): boolean {
    return !!(this.pending || this.closeNext);
  }

  progress(): RenderProgress | null {
    const p = this.pending;
    return p ? { value: p.n / p.of, label: `${p.n} of ${p.of} light samples` } : { value: 1 };
  }

  override renderToPixels(input: RenderInput, scale: number, quality: ExportQuality = 'final'): PixelImage {
    const keep = this.want;
    const pending = this.pending;
    this.want = { passes: PASSES[quality], spread: false };
    this.filing = true;
    try {
      return super.renderToPixels(input, scale);
    } finally {
      this.filing = false;
      this.want = keep;
      this.pending = pending;
      // (export tiles are big: free their targets at once)
      this.freeTargets();
    }
  }

  private freeTargets(): void {
    for (const s of this.sums.splice(0)) {
      s.mean.dispose();
      s.z.dispose();
      this.dropMask(s);
    }
    this.one?.dispose();
    this.one = null;
  }

  // ------------------------------------------------------------------ tilted view
  renderOrbit(input: RenderInput, view: ViewState, opts: { interacting: boolean }): void {
    this.sideways = true;
    if (!this.ready || !view.orbit) return;
    if (this.way === 'view') {
      // (the zoomed frame goes, as in beginView; the whole card's are small and give the way back at once)
      (this as unknown as { disposeViewFrame(): void }).disposeViewFrame();
      this.way = null;
    }
    const w = Math.max(1, Math.round(view.viewportW * view.dpr));
    const h = Math.max(1, Math.round(view.viewportH * view.dpr));
    this.want = { passes: PASSES.view, spread: true };
    this.pending = null;
    // (another view: what was built for the straight one in the meantime is not shown)
    this.letGoOfHeld();
    this.dropEarlier(input);
    // (a card that is opening is another scene in every frame: one pass each, or it stutters)
    if (opts.interacting && this.pose) this.want.first = 1;
    const tilt = this.drawTilted(input, view.orbit, w, h, w / h, 12, view.desk);
    if (opts.interacting) this.pending = null;
    const { frame, capture } = this.photograph(input, tilt);
    this.present(...wholeWindow(frame, input, view, capture));
  }

  /** The tilted view as a picture: from the same place, its frame drawn round what of the card shows in the window. */
  orbitToPixels(input: RenderInput, shot: OrbitShot, w: number, h: number, quality: ExportQuality = 'final'): PixelImage {
    const gl = this.kit.gl;
    const most = Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
    const k = Math.min(1, Math.sqrt(TILTED_MAX_PX / (w * h)), most / w, most / h);
    const pw = Math.max(1, Math.round(w * k)), ph = Math.max(1, Math.round(h * k));
    const keep = this.want;
    const pending = this.pending;
    this.want = { passes: PASSES[quality], spread: false };
    this.freeTilted();
    this.filing = true;
    try {
      const mm = (25.4 * Math.min(input.project.canvas.widthPx, input.project.canvas.heightPx)) / input.project.canvas.dpi;
      const { frame } = this.photograph(input, this.drawTilted(input, shot, pw, ph, shot.aspect, Math.min(24, Math.max(12, Math.min(pw, ph) / mm))));
      const data = new Uint8Array(pw * ph * 4);
      frame.out.bind();
      gl.readPixels(0, 0, pw, ph, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const look = screenLookFor(resolveCapture(input.project.finish));
      if (look.kind > 0 && resolveCapture(input.project.finish).mode === 'vhs') this.lookPixels(data, pw, ph, look, most);
      return { width: pw, height: ph, data };
    } finally {
      this.filing = false;
      this.want = keep;
      this.pending = pending;
      this.freeTilted();
      this.freeTargets();
    }
  }

  /** Draws the card from the side into a picture of w x h. `window`: the shape of the window the view is seen in (OrbitShot.aspect). */
  private drawTilted(input: RenderInput, orbit: OrbitView, w: number, h: number, window: number, pxPerMm: number, desk?: DeskTop): Tilted {
    const { project } = input;
    const cardThick = project.background.paper.thicknessMm ?? getPaperType(project.background.paper.type).thicknessMm;
    const { light, cam } = this.sceneLight(input, cardThick);
    const scene = this.sceneFor(input, light, cam, pxPerMm);
    this.sheets.showCardEdge(true);
    const mat = liesOnMat(project) ? surfaceForView(input.workSurface, project.canvas) : null;
    this.setTable(scene, project, mat ? null : project.background.surface, 900, fadeAt(orbit.tiltDeg));
    // (a card that is not one of ours, the pop-up, stands in the middle of it)
    const [mx, my] = this.pose?.desk ?? (this.pose && mat ? [scene.camera.target[0] - mat.mat.cx, scene.camera.target[1] + mat.mat.cy] : [0, 0]);
    this.work.show(mat && { spec: mat, light: deskLightFor(computeLight(project)), at: [mx, my], tiltDeg: orbit.tiltDeg, size: [w, h] });
    this.desk.show(desk ?? null, this.pose?.desk, this.ringLight.dir, this.pose && scene.sheets.filter((s) => s.kind === 'card').map((s) => s.mesh), mat);
    const { yawDeg, tiltDeg, zoom } = orbit;
    const c = this.eye;
    const yaw = (yawDeg * Math.PI) / 180, tilt = (tiltDeg * Math.PI) / 180;
    const out = 2 * (scene.roomMm ?? 0), diag = Math.hypot(scene.widthMm + out, scene.heightMm + out);
    c.fov = ORBIT_FOV;
    c.aspect = w / h;
    const up = Math.tan((ORBIT_FOV * Math.PI) / 360);
    const fit = (0.56 * diag) / up / Math.min(1, window);
    const dist = fit / zoom;
    const target = new THREE.Vector3(...scene.camera.target);
    const [panX, panY] = orbit.pan ?? [0, 0];
    // tilt 0 = straight down with the card's top up; yaw turns round the card's normal
    c.position.set(target.x + dist * Math.sin(tilt) * Math.sin(yaw), target.y - dist * Math.sin(tilt) * Math.cos(yaw), target.z + dist * Math.cos(tilt));
    c.up.set(-Math.sin(yaw), Math.cos(yaw), 0);
    if (tilt > 0.02) c.up.set(0, 0, 1);
    // (from low down the table at the lower edge of the picture is much nearer than the card)
    c.near = Math.max(2, Math.min(dist - diag, 0.1 * dist));
    c.far = dist + 6 * diag;
    c.lookAt(target);
    c.updateMatrixWorld();
    if (Math.abs(window - c.aspect) > 1e-6) c.fov = (360 / Math.PI) * Math.atan(frameHalf(cardHalf(c, scene), up, window, c.aspect));
    const aim = (jx: number, jy: number) => {
      c.setViewOffset(w, h, jx - panX * w, jy - panY * h, w, h);
      return c;
    };
    const lit = standingBounds(scene);
    const sum = this.accumulate(scene, `orbit|${yawDeg.toFixed(2)}|${tiltDeg.toFixed(2)}|${zoom.toFixed(3)}|${panX.toFixed(4)}|${panY.toFixed(4)}|${c.fov.toFixed(3)}|${desk?.version ?? ''}`, w, h, aim, lit);
    return { sum, light, cardThick };
  }

  /** The tilted picture through the capture stage (render/tiltedLook.ts). */
  private photograph(input: RenderInput, { sum, light, cardThick }: Tilted): { frame: Frame; capture: CaptureSettings } {
    const w = sum.w, h = sum.h;
    if (!this.tilted || this.tilted.w !== w || this.tilted.h !== h) {
      this.freeTilted();
      this.tilted = this.makeFrame(w, h);
    }
    const f = this.tilted;
    f.acc.bindDrawBuffers([true, true]);
    this.resolve(sum, [...ROUND_IT], cardThick, true, true);
    f.acc.bindDrawBuffers([true, false]);
    return { frame: f, capture: photographTilted(this.optical(), f, input, light, cardThick) };
  }

  private freeTilted(): void {
    if (this.tilted) this.disposeFrame(this.tilted);
    this.tilted = null;
  }

  // ------------------------------------------------------------------ memory
  private bytes3(): number {
    let n = this.lights.bytes + this.ring.bytes + this.sheets.bytes + this.decals.bytes + this.flats.bytes + this.work.bytes;
    for (const s of this.sums) n += s.w * s.h * (16 + 8 + 4);
    if (this.one) n += this.one.width * this.one.height * 12;
    return n;
  }

  /**
   * The last picture was made and the next may be long in coming (the small pictures of the pages, ui/panels/historyEngine.ts): the card in it, its sheets on the
   * graphics card and its sums go. What the builder knows of the meshes stays.
   */
  putAway(): void {
    this.again?.job.cancel();
    this.dropAnew();
    this.letGoOfHeld();
    this.again = this.scene = this.ahead = null;
    this.three.resetState();
    this.sheets.empty();
    this.decals.empty();
    this.flats.dispose();
    this.freeTargets();
    unpark();
  }

  override dispose(): void {
    this.gone = true;
    this.leaving.abort();
    this.building?.cancel();
    this.again?.job.cancel();
    this.posing?.cancel();
    this.dot?.dispose();
    this.dropAnew();
    this.letGoOfHeld();
    this.three.resetState();
    this.three.setRenderTarget(null);
    this.sheets.dispose();
    unpark();
    leftBuilder = this.builder;
    this.holeShade.dispose();
    this.ring.dispose();
    this.decals.dispose();
    this.flats.dispose();
    this.table.dispose();
    this.work.dispose();
    this.desk.dispose();
    this.lights.dispose();
    this.freeTilted();
    this.freeTargets();
    this.heightMat.dispose();
    this.blend.mat.dispose();
    this.blend.quad.geometry.dispose();
    this.three.dispose();
    this.three.resetState();
    this.freeThree();
    super.dispose();
  }
}

/** A tilted picture before the camera look. */
interface Tilted {
  sum: Sum;
  light: LightInfo;
  cardThick: number;
}

/** How far the card reaches from the middle of the picture, sideways and up (tangents of the angles), with a little air for its shadow. */
function cardHalf(c: THREE.PerspectiveCamera, s: Scene3D): [number, number] {
  const p = new THREE.Vector3();
  const o = s.roomMm ?? 0;
  let x = 0, y = 0;
  for (const X of [-o, s.widthMm + o]) for (const Y of [o, -s.heightMm - o]) for (const Z of [0, s.topMm]) {
    p.set(X, Y, Z).applyMatrix4(c.matrixWorldInverse);
    x = Math.max(x, Math.abs(p.x / p.z));
    y = Math.max(y, Math.abs(p.y / p.z));
  }
  return [1.08 * x, 1.08 * y];
}

/**
 * Half the height (as a tangent) of a picture of shape `aspect` that has in it all of the card that a window of half height `up` and shape
 * `window` shows. A tall picture of what a wide window shows would otherwise be mostly table.
 */
export function frameHalf(card: readonly [number, number], up: number, window: number, aspect: number): number {
  return Math.max(Math.min(card[1], up), Math.min(card[0], up * window) / aspect);
}

/** What the shadow maps of the tilted view cover: the card and 20 mm round it, and as far as the shadow of a standing one falls (at most 250 mm). */
export function standingBounds(s: Pick<Scene3D, 'widthMm' | 'heightMm' | 'topMm' | 'lights' | 'roomMm'>): Bounds2 {
  const b = { x0: 0, x1: s.widthMm, y0: -s.heightMm, y1: 0 };
  for (const { direction: [x, y, z] } of s.lights) {
    const far = (v: number): number => Math.max(-250, Math.min(250, (-v / Math.max(z, 0.05)) * s.topMm));
    const dx = far(x), dy = far(y);
    b.x0 = Math.min(b.x0, dx);
    b.x1 = Math.max(b.x1, s.widthMm + dx);
    b.y0 = Math.min(b.y0, dy - s.heightMm);
    b.y1 = Math.max(b.y1, dy);
  }
  // (a low flat card keeps its sharp maps)
  const flat = s.topMm < 20 ? { x0: 0, x1: s.widthMm, y0: -s.heightMm, y1: 0 } : b;
  const m = 20 + (s.roomMm ?? 0);
  return { x0: flat.x0 - m, x1: flat.x1 + m, y0: flat.y0 - m, y1: flat.y1 + m };
}

/** The card-plane rectangle whose light matters for what is seen in `b`: paper above it is seen where its rays cross the plane. */
function shadowBounds(b: Bounds2, s: Scene3D): Bounds2 {
  // (a point at height z looks its light up at most 6 z further on, for the lowest light that matters)
  const m = Math.min(25, 0.5 + 3 * (s.topMm - s.cardThicknessMm));
  const most = 30 + (s.roomMm ?? 0);
  return { x0: Math.max(-most, b.x0 - m), y0: Math.max(-s.heightMm - most, b.y0 - m), x1: Math.min(s.widthMm + most, b.x1 + m), y1: Math.min(most, b.y1 + m) };
}
