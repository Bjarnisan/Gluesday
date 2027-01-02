/**
 * The 'Ray traced' renderer. It is the standard Renderer with the finished light laid over its scene: the WebGPU tracer
 * (tracer.ts) works in the background on the card as real sheets (three/scene3d), and every time its picture has become
 * clearly better the frame is drawn again with it. Zoom, pan, the desk, the camera looks and the exports are inherited.
 *
 * Until the first traced picture of a changed card is there, the standard picture shows, so editing never waits.
 *
 * Tape, glue and glitter are painted by the app's own passes and lie on the card as see-through films (films.ts).
 * LIMITS: docs/RAYTRACING.md.
 */
import { craftSpec } from '../craftbox/model';
import { strandOf, type StrandOf } from '../craftbox/strandOf';
import { SEAM_ID } from '../craftbox/seamLayer';
import { seamSpec } from '../craftbox/sewn';
import { holesOf, threadRuns } from './shape/stitches';
import { laySlow, type LayProgress } from '../glue/hotSim/cache';
import { dropPhotoGlue } from '../three/scene3d/glue';
import { TEST_SWITCHES } from '../testSwitches';
import { photoGlue, photoStrokes } from '../three/scene3d/photoGlue';
import { builtWhole } from '../three/scene3d/whole';
import type { StrokeJob } from '../glue/hotSim/stroke';
import { handled } from './matter/nature';
import { allGone, hasHoles } from '../model/burn';
import type { EngineRenderer, ExportQuality, PixelImage, RenderModeHost, RenderProgress } from '../engine/renderModes';
import { createGluePass } from '../glue/gluePass';
import { burnsAsPaper } from '../burn/tape';
import { tapeReal } from '../glue/tapeSkill';
import type { OpenDoor } from '../mech/left';
import { reachOf } from '../model/cardShapes';
import { getPaperType } from '../model/papers';
import { resolveLook } from '../model/look';
import { paperPbr } from '../three/material/params';
import { openPage, PAGE_IDS, type PageId } from '../model/pages';
import { getStyle } from '../model/styles';
import type { CraftLayer, PaperTypeId, Project } from '../model/types';
import type { Riser } from '../popup/photo';
import { hashSeed } from '../util/random';
import type { LightInfo, RenderInput } from '../render/contracts';
import { exportSize, layoutOf } from '../render/capture/caps';
import { Renderer, resolvePrintMode, type Frame, type Region, type RenderResult, type SceneInfo, type ViewState } from '../render/Renderer';
import { mat3Mul, mat3Translate } from '../render/glkit';
import { hash01 } from '../render/util';
import { hexLinear, SceneBuilder, type Scene3D } from '../three/scene3d';
import type { DecalSource } from '../three/render/decals';
import type { DeskTop } from '../desk/top';
import { liesOnMat } from '../render/deskSheet';
import { surfaceForView } from '../render/deskPass';
import { photographTilted, wholeWindow } from '../render/tiltedLook';
import { isViewScale, viewScale } from '../render/viewRegion';
import type { WorkSurface } from '../render/workSurface';
import { layDesk } from './desk';
import { FilmReader, type RtFilm } from './films';
import { fromScene3D, fromScene3DSteps, type AdapterOptions } from './fromScene3d';
import { dustSeed, dustStrength } from './matter/dust';
import { aim, ANGLES, anglesOf, partOf, type Body, type PhotoAngle } from './photo/camera';
import { boxOf, FINER, HALO, handyBy, OPENING, partsOf, SOFT, takeInParts, twoParts } from './photo/fine';
import { casual, lensTint, lightOf, nightOf, warmLean, warmLit, whiteOf, type Take } from './photo/casual';
import { deviceOf } from './photo/device';
import { addFlash, brightest, FLASH, hasFlash, leaned, ofLamps, roomShare, spotsOn } from './photo/flash';
import { finished, finishingOf } from './photo/finish';
import { framed, isFramed, UNFRAMED, type Ground } from './photo/framing';
import { cast } from './photo/person/cast';
import { pose, sized, sizeFor, type Person } from './photo/person/pose';
import type { ShotSize } from './photo/session';
import { breathe, givenUp, heavy, painted, tilesSoon } from './photo/heavy';
import { lightnessSteps, metered } from './photo/meter';
import { needsOf, needsOfCard, type Need } from './photo/needs';
import { covers, dropAhead, refused, takeTracer, tracerFor } from './photo/ready';
import { RESTARTED } from './photo/take';
import { aimByLamp, aimOf, evened, onPages, PAPER, WHITE_LAMP, whiteOnPages } from './photo/standingWhite';
import { aliasTable, exposureOf, intoTurn, keptWarmth, makeSky, placeLamps, ROOM_SHARE, roomYaw, shareOut, skyFlat, turned, turnOf, usualRoomLight, whiteAt, withRoomLight, type ShotLight } from './photo/light';
import { addSecond, byDay, hazeIn, hazeOf, mainWay } from './photo/places/second';
import { darker, leftOf, mostDarker, paperOf, takenIn, within } from './photo/places/limit';
import { masksOf, sheetTriangles } from './photo/redraw/keepMask';
import { lying, SHADED, shaded, shadowSteps, standing } from './photo/places/shadow';
import { colourWalls } from './photo/places/walls';
import { tapePrograms } from './photo/programs';
import { footprint, layTable, onMat, paintTable, tablePrograms, tiles } from './photo/table';
import { layTilted, paintMat, paintTilted, TABLE_PROGRAM, type Tilted } from './table';
import { develop, type PhotoHooks } from './photo/take';
import { environmentDef } from '../render/environmentDefs';
import { RoomBaker } from './room';
import { luminance, type RtCamera, type RtLight, type RtRigLight, type RtRoom, type RtScene, type RtTexture, type V3 } from './scene';
import type { Quality } from './quality';
import type { Map3 } from '../ui/pages/card3d/book';
import { doorInputs, doorScenes, outlineOf, swing, without, type DoorScene } from './shape/doors';
import { holesIn, wholeInput } from '../holes/whole';
import { shadeSheet } from '../holes/shadeSheet';
import { punched, punchedNow, withShade } from './shape/poked';
import { withLaced } from './shape/laced';
import { sceneBeside, type Workers } from './shape/sceneBeside';
import { getPiecePool } from '../build/worker/pool';
import { sheetsBeside, type SheetsBeside } from './shape/sheetsBeside';
import { LIFE, lies } from './shape/life';
import { cornerOf, placeRiser, raise, riserInputs, riserScenes, type RiserScene } from './shape/popup';
import type { CalendarScene, CalendarShot } from './shape/calendar';
import { addFold, bend, exposed, foldedCard, join, otherSide, stand, type CardShot, type FoldedCard, type Pages } from './shape/standing';
import { RayTracer, sheetFlags } from './tracer';
import { AUX_BYTES, fitOf, pictureFits, SURE_BINDING, TOO_BIG } from './fit';

/** Samples per pixel of a settled viewport picture, a kept export and a small preview. */
export const SAMPLES = { view: 256, final: 256, preview: 32 } as const;
/** Samples before the first traced picture shows. */
const FIRST = 4;
/** An edit waits this long for the next one before the card is traced again. */
const QUIET_MS = 220;
/** Largest traced viewport picture (px); a bigger window is traced smaller and scaled. */
const VIEW_MAX_PX = 4.5e6;
/** Largest export tile side, and how far tiles overlap (the noise filter reaches 62 px). */
const TILE = 2048;
const OVERLAP = 64;

const OVER_VS = `#version 300 es
layout(location=0) in vec2 a_unit;
out vec2 v_uv;
void main() { v_uv = a_unit; gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0); }`;
/** Both the app's frames and the tracer's pictures have the top row first (u_flip: the canvas itself has not). */
const OVER_FS = `#version 300 es
precision highp float;
uniform sampler2D u_pic;
uniform vec4 u_reg;
uniform vec4 u_rect;
uniform vec4 u_clip;
uniform float u_flip;
in vec2 v_uv;
layout(location=0) out vec4 o_color;
void main() {
  vec2 uv = u_flip > 0.5 ? vec2(v_uv.x, 1.0 - v_uv.y) : v_uv;
  vec2 p = mix(u_reg.xy, u_reg.zw, uv);
  if (any(lessThan(p, u_clip.xy)) || any(greaterThanEqual(p, u_clip.zw))) discard;
  o_color = vec4(texture(u_pic, (p - u_rect.xy) / (u_rect.zw - u_rect.xy)).rgb, 1.0);
}`;

type Box = [number, number, number, number];

/** A traced picture: which canvas px it covers (`rect`), and which part of it may be used (`clip`). */
interface Pic {
  tex: WebGLTexture;
  rect: Box;
  clip: Box;
}

interface Job {
  /** What is on the card and how it is lit. */
  scene: unknown[];
  input: RenderInput;
  light: LightInfo;
  /** Canvas px rect, or a tilted camera. */
  rect: Box;
  camera?: RtCamera;
  /** What lies beside the card, and the mat under it (tilted view); no mat: the table the user chose. */
  desk?: DeskTop;
  mat?: WorkSurface | null;
  /** The next picture is only asked for when this one is there (OrbitView.gliding). */
  calm?: boolean;
  /** Absent: live. */
  quality?: Quality;
  w: number;
  h: number;
}

/** What a photo is taken of. */
interface Subject {
  /** Room it takes on the table, mm, and the height of the middle of its face. */
  w: number;
  h: number;
  top: number;
  rig: Scene3D['rig'];
  lamps: ReturnType<typeof placeLamps>;
  body?: Body;
  /** What else has to be in the picture: the doors of a card that lies there. */
  more?: readonly V3[];
  /** Of a card that stands: the middle of its front, back and two insides, and where each looks. */
  sides?: readonly [V3, V3][];
  angles: readonly PhotoAngle[];
  /** How much more light it gets on what it shows to `eye` than a sheet that lies: the camera takes in less. */
  gain(eye: V3): number;
  /** The middle of the card from where it would be if it lay there as one page, mm. */
  beside: [number, number];
  lay(pxPerMm: number, view: RtScene['view']): Promise<RtScene>;
}
/** How dark the print on the card's picture gets: on cards with the mark printedAs it is ink on paper like the pieces' prints, not the picture file. */
function cardInkOf({ project }: RenderInput): { cardInk?: number } {
  if (!project.printedAs || !project.background.imageAssetId) return {};
  const bg = project.background.paper, paper = getPaperType(bg.type), mode = resolvePrintMode(bg, paper);
  return { cardInk: paperPbr(paper, 'front', { print: mode === 'none' ? 'photo' : mode }).inkFloor };
}

/** The hot glue of a folded card in a photo is laid with the slow solver, as that of a flat card (GLU-166; owner, 31 Dec: "Yes, take the time").
 *  `?foldedglue=0` in a test build keeps the quick shapes, to compare. */
const FOLDED_GLUE = !(TEST_SWITCHES && typeof location !== 'undefined' && /[?&]foldedglue=0(&|$)/.test(location.search));

/** A folded card to be photographed: its pages as cards of their own, and how it stands. */
export interface FoldedShot { project: Project; pages: Pages<RenderInput>; shot: CardShot; /** What stands on a pop-up card, and what each of them is cut from. */ risers?: { list: readonly Riser[]; inputs: readonly RenderInput[] } }

const same = (a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((v, i) => Object.is(v, b[i]));

/** Who has taken a photo and is still there: when the last of them goes, so does what only photos have of the glue. */
const photographers = new Set<object>();
/** The papers of a scene, or of all scenes in what a photo is made from (doors, pages, risers). */
function papersIn(made: unknown): PaperTypeId[] {
  if (Array.isArray(made)) return made.flatMap(papersIn);
  if (!made || typeof made !== 'object') return [];
  const { sheets, scene, scenes } = made as { sheets?: Scene3D['sheets']; scene?: Scene3D; scenes?: Record<string, Scene3D> };
  return sheets ? sheets.map((s) => s.material.paper.id) : [...papersIn(scene), ...Object.values(scenes ?? {}).flatMap(papersIn)];
}

export class RayRenderer extends Renderer implements EngineRenderer {
  private tracer: RayTracer | null = null;
  private surface: OffscreenCanvas | null = null;
  private gpu: GPUCanvasContext | null = null;
  private builder = new SceneBuilder();
  /** The sheets of a final picture (shape/): a set of their own, so that the view keeps its. */
  private photoBuilder = new SceneBuilder();
  private job: Job | null = null;
  /** The job the tracer holds, and the picture made from it. */
  private traced: { job: Job; scene: unknown[] } | null = null;
  private films: FilmReader;
  private rooms: RoomBaker;
  /** The sheets the tracer holds, the films painted for them, and how sharp those are (px per mm). */
  private held: { sheets: Scene3D; films: Map<string, RtFilm>; pxPerMm: number; quality: Quality } | null = null;
  private pic: { pic: Pic; job: Job; samples: number } | null = null;
  /** Pictures of an export under way: they replace the viewport's. */
  private exportPics: Pic[] | null = null;
  /** Counts finished pictures: part of every scene key, so the frame is drawn again. */
  private generation = 0;
  /** The next drawScene is the frame the user looks at (not a glare prepass or an export tile). */
  private armed = false;
  private under = new WeakMap<Frame, { key: unknown[]; info: SceneInfo }>();
  private traceIn = new WeakSet<Frame>();
  private toldAt = 0;
  private running = false;
  private exporting = false;
  private gone = false;
  /** The photo's hot glue is being laid by the slow solver (glue/hotSim/cache.ts laySlow). */
  private laying: LayProgress | null = null;
  private failed: string | null = null;
  private quiet: ReturnType<typeof setTimeout> | 0 = 0;
  private wake: (() => void) | null = null;
  /** The view is traced only while the tab is seen: work nobody sees is waste on every computer. */
  private seen = (): void => this.kick();
  private ground: { key: unknown[]; tex: RtTexture; rect: Box } | null = null;
  private cardPic: { image: ImageBitmap; tex: RtTexture } | null = null;
  /** Times of the last traced scene (docs, tests). */
  readonly infoRt = { sceneMs: 0, filmMs: 0, filmReads: 0, adaptMs: 0, uploadMs: 0, startMs: 0, wallMs: 0, publishMs: 0, triangles: 0, samples: 0, traceMs: 0, sceneBytes: 0, imageBytes: 0, firstMs: 0 };

  constructor(private host: RenderModeHost) {
    super(host.kit, createGluePass(host.kit));
    this.films = new FilmReader(this.kit, this.glue, (input, reg) => this.standardScene(input, reg), (f) => this.disposeFrame(f), () => !!this.pieceWait());
    this.rooms = new RoomBaker(this.kit, () => this.prog('render-env-bake'));
    if (host.photo) return; // (its tracer: photoSoon)
    globalThis.document?.addEventListener?.('visibilitychange', this.seen);
    RayTracer.create().then(
      (t) => {
        if (this.gone) return t.dispose();
        this.tracer = t;
        this.surface = new OffscreenCanvas(8, 8);
        this.gpu = this.surface.getContext('webgpu') as unknown as GPUCanvasContext;
        this.gpu.configure({ device: t.device, format: 'rgba8unorm', alphaMode: 'opaque' });
        t.onLost = () => this.fail('The graphics card stopped the ray tracing. Choose "Ray traced" again to restart it.');
        this.kick();
      },
      (e: unknown) => this.fail(e instanceof Error ? e.message : String(e)),
    );
  }

  private fail(reason: string): void {
    if (this.gone || this.failed) return;
    this.failed = reason;
    console.warn(`ray tracing: ${reason}`);
    this.pic = null;
    this.generation++;
    this.wake?.();
    this.host.requestRender();
    this.host.progressChanged();
  }

  // ------------------------------------------------------------------ what the frame shows
  protected override keepsParts(): boolean {
    return false;
  }
  protected override sceneKey(input: RenderInput, scale: number): unknown[] {
    return [...super.sceneKey(input, scale), this.generation];
  }

  override render(input: RenderInput, scale: number): RenderResult {
    this.armed = true;
    return super.render(input, scale);
  }

  override renderView(input: RenderInput, view: ViewState, want: { scale: number; draft: boolean; panning?: boolean }): RenderResult {
    this.armed = true;
    return super.renderView(input, view, want);
  }

  /** No pictures of a held piece (Renderer.heldFor): nothing is dragged in a traced picture. */
  protected override holdsPictures(): boolean {
    return false;
  }

  /** A traced picture has the wavy edge of a crumpled card; the Standard picture that stands in for it until then gets it like Standard's. */
  protected override bentIn(f: Frame): boolean {
    return this.traceIn.has(f);
  }

  protected override drawScene(input: RenderInput, reg: Region, f: Frame): SceneInfo {
    this.traceIn.delete(f);
    const main = this.armed;
    this.armed = false;
    const box: Box = [reg.cx0, reg.cy0, reg.cx1, reg.cy1];
    // the standard scene below (its heights feed the camera looks) stays in the frame while only the traced picture improves
    const key = [...this.lookKey(input), ...box, reg.w, reg.h, this.exportPics];
    const have = this.under.get(f);
    const p = this.pic, r = p?.pic.rect;
    const hidden = !!p && !!r && !p.job.camera && box.every((v, i) => (i < 2 ? v >= r[i] - 1e-6 : v <= r[i] + 1e-6));
    // (nothing around the card: the standard scene says where there is paper, and is painted anew each time, render/cutSheet.ts)
    const open = layoutOf(input.project).surround === 'cut';
    const info = have && hidden && !open && same(have.key, key) ? have.info : super.drawScene(input, reg, f);
    this.under.set(f, { key, info });
    if (this.exportPics) {
      for (const p of this.exportPics) this.lay(p, box, f, open);
      return info;
    }
    const scene = this.lookKey(input);
    if (main) {
      const native = reg.tileY !== 0 && reg.fullH > reg.h * 1.5 && reg.tileX === 0 && reg.w === reg.fullW; // one band of a pixel capture
      const fr = layoutOf(input.project).frameRect as unknown as Box;
      const rect = native ? ([...fr] as Box) : box;
      const k = Math.min(1, Math.sqrt(VIEW_MAX_PX / (reg.w * (native ? reg.fullH : reg.h))));
      this.ask({ scene, input, light: this.lightOf(input), rect, w: Math.max(8, Math.round(reg.w * k)), h: Math.max(8, Math.round((native ? reg.fullH : reg.h) * k)) });
    }
    if (this.pic && !this.pic.job.camera && same(this.pic.job.scene, scene)) this.lay(this.pic.pic, box, f, open);
    return info;
  }

  /** What decides the traced light: everything the scene reads, without the frame's scale. */
  private lookKey(input: RenderInput): unknown[] {
    return super.sceneKey({ ...input, candle: undefined }, 0); // (windows and the candle are drawn over it: nothing to trace again)
  }

  private lightOf(input: RenderInput): LightInfo {
    const bg = input.project.background.paper;
    return this.sceneLight(input, bg.thicknessMm ?? getPaperType(bg.type).thicknessMm).light;
  }

  /** `onPaper`: only where the frame has paper already, and as much of it. */
  private lay(p: Pic, reg: Box, f: Frame | null, onPaper = false): void {
    const gl = this.kit.gl;
    if (f) {
      this.traceIn.add(f);
      f.acc.bind();
      f.acc.bindDrawBuffers([true, false]);
    }
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.SCISSOR_TEST);
    if (onPaper) {
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFuncSeparate(gl.DST_ALPHA, gl.ZERO, gl.ZERO, gl.ONE);
    } else gl.disable(gl.BLEND);
    gl.colorMask(true, true, true, true);
    this.kit.program('raytrace-over', OVER_VS, OVER_FS).use()
      .tex('u_pic', p.tex)
      .f('u_reg', ...reg)
      .f('u_rect', ...p.rect)
      .f('u_clip', ...p.clip)
      .f('u_flip', f ? 0 : 1);
    this.kit.drawQuad();
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // ------------------------------------------------------------------ the background work
  private ask(j: Job): void {
    const o = this.job;
    if (o && o.w === j.w && o.h === j.h && o.rect.every((v, i) => v === j.rect[i]) && !!o.camera === !!j.camera && (!j.camera || same(Object.values(o.camera!).flat(), Object.values(j.camera).flat())) && same(o.scene, j.scene)) return;
    const edited = !!o && !same(o.scene, j.scene);
    this.job = j;
    if (this.quiet) clearTimeout(this.quiet);
    this.quiet = 0;
    if (edited) this.quiet = setTimeout(() => { this.quiet = 0; this.kick(); }, QUIET_MS);
    else this.kick();
  }

  private kick(): void {
    this.wake?.();
    if (this.running || this.gone || this.failed || !this.tracer) return;
    this.running = true;
    this.work().then(
      () => { this.running = false; },
      (e: unknown) => {
        this.running = false;
        this.fail(e instanceof Error ? e.message : String(e));
      },
    );
  }

  /** Traces the current job; a newer one takes over at the next step. Ends only with the renderer. */
  private async work(): Promise<void> {
    const t = this.tracer!;
    while (!this.gone && !this.failed) {
      const j = this.job;
      if (!j || this.quiet || this.exporting || globalThis.document?.hidden || (this.traced?.job === j && t.samples >= SAMPLES.view)) {
        await new Promise<void>((res) => { this.wake = res; });
        this.wake = null;
        continue;
      }
      if (this.traced?.job !== j) {
        await this.load(j);
        this.infoRt.traceMs = this.infoRt.publishMs = 0;
        this.infoRt.startMs = performance.now();
        this.host.progressChanged();
        continue;
      }
      const t0 = performance.now();
      await t.step(28, SAMPLES.view);
      this.infoRt.traceMs += performance.now() - t0;
      this.infoRt.samples = t.samples;
      if (this.gone || this.failed || this.job !== j || this.exporting) continue;
      const shown = this.pic?.job === j ? this.pic.samples : 0;
      const orbit = !!j.camera;
      if (t.samples >= (orbit ? (j.calm ? 2 : 1) : FIRST) && t.samples > shown && (t.samples >= shown * 1.6 || t.samples >= SAMPLES.view)) {
        if (!shown) this.infoRt.firstMs = this.infoRt.traceMs;
        const tp = performance.now();
        this.publish(j);
        this.infoRt.publishMs += performance.now() - tp;
        this.infoRt.wallMs = performance.now() - this.infoRt.startMs;
      } else if (performance.now() - this.toldAt > 250) {
        this.toldAt = performance.now();
        this.host.progressChanged();
      }
    }
  }

  /** Gives the tracer the job's sheets (skipped when only the view changed). */
  private async load(j: Job, tile?: { rect: Box; w: number; h: number }): Promise<void> {
    const t = this.tracer!;
    const dpmm = j.input.project.canvas.dpi / 25.4;
    const r = tile?.rect ?? j.rect;
    const w = tile?.w ?? j.w, h = tile?.h ?? j.h;
    const view: RtScene['view'] = { x: r[0] / dpmm, y: r[1] / dpmm, width: (r[2] - r[0]) / dpmm, height: (r[3] - r[1]) / dpmm };
    // how many pixels a mm of the card gets
    const c = j.camera;
    const pxPerMm = c ? (w * Math.max(1e-3, -c.forward[2])) / (2 * Math.hypot(...c.right) * Math.max(1, c.eye[2])) : w / view.width;
    const quality = j.quality ?? 'live', its = quality === 'photo' ? wholeInput(j.input) : j.input;
    const old = this.traced && same(this.traced.scene, j.scene) && t.stats && this.held?.quality === quality ? this.held : null;
    const t0 = performance.now(), left = (): boolean => this.gone || (!tile && (this.exporting || this.job !== j));
    // A photo lays its hot glue with the slow solver (glue/hotSim): its strokes are laid in workers, with a word on how far it is, then
    // what is pressed into them and their heights are worked out there too, and only then the sheets are made. Another job, or leaving,
    // stops the laying at once; a stroke that could not be laid keeps its quick shape.
    if (quality === 'photo' && !old) {
      photographers.add(this);
      const toLay = photoStrokes([its]), stop = new AbortController();
      const watch = setInterval(() => { if (left()) stop.abort(); }, 200);
      try {
        if (toLay.length) {
          this.laying = { done: 0, of: toLay.length, text: `Laying the glue, 1 of ${toLay.length}` };
          this.host.progressChanged();
          await laySlow(toLay, { signal: stop.signal, progress: (p) => { this.laying = p; this.host.progressChanged(); } });
        }
        if (!left()) await photoGlue([its], { signal: stop.signal });
      } finally {
        clearInterval(watch);
        this.laying = null;
      }
      if (left()) return;
    }
    // (the view one works in: Standard's picture is on screen until this one is traced, so it waits for its glue too)
    const scene = old?.sheets ?? (quality === 'photo' ? this.photoBuilder.build(its, { light: j.light, photo: LIFE }) : await builtWhole(this.builder, its, { light: j.light }, breathe, left));
    if (!scene) return;
    const t1 = performance.now();
    // (a closer look at the same card wants sharper films; one from further away keeps them. An export has its own sharpness:
    // the file must not depend on how close the user has looked)
    let films = old && (tile ? Math.abs(pxPerMm / old.pxPerMm - 1) < 0.01 : pxPerMm <= old.pxPerMm) ? old.films : null;
    if (!films) {
      const missed = this.missedFullPiece;
      this.missedFullPiece = false;
      films = this.paintFilms(scene, its, pxPerMm, quality);
      // a clear sticker was painted without its shine, its program is still compiling: wait for it (Standard's picture shows)
      const wait = this.missedFullPiece ? this.pieceWait() : null;
      this.missedFullPiece = missed;
      if (wait) {
        await wait;
        // (an export has taken the tracer meanwhile, or the card has changed: work() comes back to the view)
        if (this.gone || (!tile && (this.exporting || this.job !== j))) return;
        films = this.paintFilms(scene, its, pxPerMm, quality);
      }
    }
    const t2 = performance.now();
    const sameSheets = !!old && films.size === old.films.size && [...films.keys()].every((id) => old.films.has(id));
    const kept = sameSheets && [...films].every(([id, f]) => old.films.get(id) === f);
    this.held = { sheets: scene, films, pxPerMm: tile ? pxPerMm : Math.max(pxPerMm, old?.pxPerMm ?? 0), quality };
    if (kept) t.setView(view, w, h, j.camera);
    else {
      const table = j.camera && !tile ? await this.tableOf(j.input.project, j.mat ?? null) : null;
      if (this.gone || (table && (this.exporting || this.job !== j))) return;
      const adapted = this.adapt(scene, its), whole = fromScene3D(scene, { quality, ...adapted, view, films, room: this.rooms.get(j.input.project, scene.rig, scene.cardThicknessMm), ground: table ? { color: [0.3, 0.3, 0.3] } : this.groundOf(j.input) });
      const holes = quality === 'photo' ? withLaced(whole, holesIn(its), adapted.yarn, its.project) : holesIn(its), lying = holes ? punchedNow(whole, holes) : withShade(whole, quality === 'photo' ? null : shadeSheet(its.project));
      if (table) layTilted(lying, table);
      const rt = layDesk(lying, j.desk, j.mat);
      const t3 = performance.now();
      if (sameSheets && rt.materials.length === t.materialCount) {
        t.setLook(rt);
        t.setView(view, w, h, j.camera);
      } else t.setScene({ ...rt, camera: j.camera }, w, h);
      const s = t.stats!;
      Object.assign(this.infoRt, { sceneMs: t1 - t0, filmMs: t2 - t1, filmReads: this.films.reads, adaptMs: t3 - t2, uploadMs: performance.now() - t3, triangles: s.triangles, sceneBytes: s.sceneBytes, imageBytes: s.imageBytes });
    }
    this.traced = { job: j, scene: j.scene };
    // (compiling and uploads happen on the graphics card's own time: let the page breathe first)
    await new Promise((res) => setTimeout(res, 0));
  }

  /** `where`: which sheet of the card it is, a page (else the one that is open) or one that stands on it. */
  private adapt(scene: Scene3D, input: RenderInput, where: string = openPage(input.project)): Pick<AdapterOptions, 'seed' | 'dustSeed' | 'card' | 'wear' | 'perfect' | 'bent' | 'tape' | 'tapeReal' | 'tapeBurnt' | 'tapeTurn' | 'tapeFlakes' | 'felt' | 'glitter' | 'yarn' | 'stick' | 'cardPicture' | 'cardInk' | 'dust' | 'mirrors' | 'sheen'> {
    const seed = hashSeed(input.project.id, 'raytrace');
    return { seed, dustSeed: dustSeed(input.project, seed, where), dust: dustStrength(input.project), mirrors: input.project.mirroredAs, sheen: input.project.sheenAs === 1, ...handled(input.project), tapeTurn: new Map(input.layers.map(({ layer: l, layerMatrix: m }) => [l.id, Math.atan2(m[1], m[0])])),
      tape: new Map(input.layers.flatMap(({ layer: l }) => (l.kind === 'tape' ? [[l.id, l.tape] as const] : []))), tapeReal: new Set(input.layers.flatMap(({ layer: l }) => (l.kind === 'tape' && tapeReal(l.laid) ? [l.id] : []))), tapeBurnt: new Set(input.layers.flatMap(({ layer: l }) => (l.kind === 'tape' && l.burn && l.tape === 'masking' && burnsAsPaper(l) ? [l.id] : []))), tapeFlakes: new Set(input.layers.flatMap(({ layer: l }) => (l.kind === 'tape' && l.flakeV === 2 ? [l.id] : []))), felt: new Set(input.layers.flatMap(({ layer: l }) => (l.kind !== 'tape' && l.kind !== 'glue' && resolveLook(input.project, l).paper.type === 'felt' ? [l.id] : []))), glitter: new Set(input.layers.flatMap(({ layer: l }) => (l.kind === 'glitter' ? [l.id] : []))),
      yarn: new Map(input.layers.flatMap((rl): [string, StrandOf & { holes?: () => ReturnType<typeof holesOf> }][] => {
        const { layer: l, layerMatrix: m, built } = rl;
        const px = input.project.canvas.dpi / 25.4, by = built?.buildScale ?? 1, big = Math.abs(l.transform.scale);
        // (sewn words and seams, by the very spec the other views draw. Burnt ones stay the picture: what the fire took is only in there; but a tinsel stem knows it itself, craftbox/tinsel.ts. So does the back, with its knots and tape)
        // (a seam is a layer of its own here, craftbox/seamLayer.ts: its stitches go by the pieces it holds)
        const of = l.id.endsWith(SEAM_ID) ? input.layers.find((q) => q.layer.id + SEAM_ID === l.id) : undefined, held = of?.built?.pieces[0]?.look;
        const sewn = l.burn || l.reverse || of?.layer.burn || l.kind !== 'craft' || l.craft !== 'thread' ? null : !of ? craftSpec(input.project, l, by) : held?.glue.type === 'stitched' ? seamSpec(held, of.layer.seed, of.built!.pieces, px * by, false) : null;
        // (thread sewn before version 2 stays the picture it was)
        const thread = sewn?.v === 2 ? sewn : null;
        if (!thread) { const yarn = strandOf(input, rl); return yarn ? [[l.id, yarn]] : []; }
        return [[l.id, {
          lines: () => threadRuns(thread, px * by).map((q) => ({ ...q, lift: q.lift.map((v) => v * big) })),
          look: { sizeMm: thread.sizeMm * big, soft: false, seed: thread.seed, thread: hexLinear(thread.color), ...(thread.fitV === 1 && { fit: true as const }), poor: Math.max(0, 1 - 2 * thread.skill) },
          holes: () => holesOf(thread, px * by), to: (x: number, y: number): [number, number] => [(m[0] * x + m[3] * y) * by + m[6] / px, (m[1] * x + m[4] * y) * by + m[7] / px],
        }]];
      })),
      stick: new Set(input.layers.flatMap(({ layer: l, built }) => ((l.kind === 'glue' ? l.glue === 'glue-stick' && !l.laid?.film : built?.pieces.some((q) => q.look.glue.type === 'glue-stick')) ? [l.id] : []))), cardPicture: this.cardPicture(scene.sheets[0].material.picture?.image ?? null), ...cardInkOf(input) };
  }

  // ------------------------------------------------------------------ a photo (photo/)
  /**
   * The card on its table, in a room, through a lens (RND-178). Minutes of work with a tracer of its own: ask it of a renderer that is
   * not on screen (photo/session.ts).
   */
  private photoTracer: ReturnType<typeof takeTracer> | null = null;
  /** The scene the photo tracer holds: what it was made for, and all but the camera of it. */
  private staged: { key: unknown[]; view: RtScene['view']; /** How light it is, by angle (meter.ts). */ card: ReadonlyMap<string, number>; /** All of it but whoever takes the photo, and who is in the tracer with it ('' nobody). */ rt: RtScene; body: string; /** How much more light the camera takes in, for what is in the way of the lamp (places/shadow.ts). */ gain: number; /** Every sheet by itself, for what "Make it more real" keeps (redraw/keepMask.ts). */ sheetsSeen: ReadonlyMap<string, Float32Array> } | null = null;

  /** The camera of the last shot asked for, for any framing of it (photo/framing.ts). */
  private aimer: ((angle: PhotoAngle, size: Pick<ShotSize, 'width' | 'height' | 'take' | 'framing' | 'flash'>) => { camera: RtCamera; ground: Ground }) | null = null;
  photoAim(angle: PhotoAngle, size: Pick<ShotSize, 'width' | 'height' | 'take' | 'framing' | 'flash'>): { camera: RtCamera; ground: Ground } | null {
    return this.aimer?.(angle, size) ?? null;
  }

  /** What a photo of this card needs from the driver, asked for before anything else (it takes seconds and runs beside the page). */
  photoSoon(project: Project, warm: Promise<void>, needs: ReadonlySet<Need> = needsOfCard(project), desk?: WorkSurface, folded?: FoldedShot, doors: readonly OpenDoor[] = [], calendar: CalendarShot | null = null): void {
    this.photoFolded = folded ? { ...folded, pages: Object.fromEntries(Object.entries(folded.pages).map(([k, v]) => [k, wholeInput(v)])) as FoldedShot['pages'], ...(folded.risers ? { risers: { ...folded.risers, inputs: folded.risers.inputs.map(wholeInput) } } : {}) } : null;
    this.photoDoors = doors;
    this.photoCalendar = calendar;
    this.photoWarm = warm;
    this.photoDesk = desk;
    this.photoTracer ??= takeTracer(needs);
    for (const p of [...tablePrograms(project), ...tapePrograms(project)]) this.kit.programAsync(...p).catch(() => undefined); // (told at the draw)
  }

  /** The mat of the straight-down view. */
  private photoDesk?: WorkSurface;
  /** The card is folded, and photographed so (shape/standing.ts). */
  private photoFolded: FoldedShot | null = null;
  /** The next photo is of the same card, standing or lying otherwise. */
  photoPose(shot: CardShot): void {
    if (this.photoFolded) this.photoFolded = { ...this.photoFolded, shot };
  }
  /** Doors that stand open (shape/doors.ts). */
  private photoDoors: readonly OpenDoor[] = [];
  /** The card is an advent calendar (shape/calendar.ts). */
  private photoCalendar: CalendarShot | null = null;
  private calendarMade: CalendarScene | null = null;
  /** The app's own programs are compiled. */
  private photoWarm: Promise<void> = Promise.resolve();

  async photo(...of: Parameters<RayRenderer['takePhoto']>): Promise<PixelImage> {
    try {
      if (this.photoLost) throw new Error(RESTARTED);
      return await this.takePhoto(...of);
    } catch (e) {
      if (of[3]?.signal?.aborted || !this.photoLost) throw e;
      console.warn('photo:', e);
      throw new Error(RESTARTED);
    }
  }

  /** The photo is with its tracer, which gets over a restart by itself (photo/take.ts). */
  photoGoesOn = false;
  /** The graphics card was restarted: the engine around it has put this renderer away (or is about to). */
  get photoLost(): boolean {
    return this.gone || this.kit.gl.isContextLost();
  }

  private async takePhoto(input: RenderInput, angle: PhotoAngle, size: ShotSize, on?: PhotoHooks): Promise<PixelImage> {
    photographers.add(this);
    input = wholeInput(input);
    // (the light of this shot, of the first one with the camera held still, or (null) just as it was set; `light` says it outright, to copy the light of a real photo. dark: something takes light from the
    // card, places/shadow.ts, and then the light falls off less by itself)
    const { width, height, samples, things } = size, take: Take | null = size.take === undefined && !size.light ? { n: 0, words: [], still: true } : size.take ?? null, id = (this.photoFolded?.project ?? input.project).id, framing = angle.clean ? UNFRAMED : size.framing ?? UNFRAMED, measured = size.measured, flash = !measured && (size.flash ?? hasFlash(this.photoFolded?.project ?? input.project)), who = take && !flash && !angle.clean && size.person && size.person !== 'none' ? size.person : null, dark = !!take && !flash && !angle.clean && !measured && shaded(id, take.n), lit0 = (this.photoFolded?.project ?? input.project).lighting, shot = take ? withRoomLight(lightOf(id, take.n, Math.hypot(input.project.canvas.widthPx, input.project.canvas.heightPx) * (25.4 / input.project.canvas.dpi), this.photoFolded?.shot.pose === 'standing'), lit0.ambient, usualRoomLight(lit0, getStyle((this.photoFolded?.project ?? input.project).styleId).lighting)) : undefined, light: ShotLight = { high: 1, loss: 1, ...shot, ...(dark && shot && { loss: SHADED * shot.loss, dusk: shot.dusk && { ...shot.dusk, loss: SHADED * (shot.dusk.loss ?? shot.loss) } }), ...size.light, ...(size.light && { dusk: undefined }) }, rest = async (): Promise<void> => {
      await breathe();
      if (on?.signal?.aborted) throw givenUp();
    };
    // (a picture of 700 px or less is a preview: its hot glue keeps the quick shapes, so its glue, pressed pieces included,
    // differs a little from the photo's, which is laid by the slow solver first)
    const { w, h, top, rig, lamps, body, more: besides, sides, angles: ready, gain, beside, lay } = this.photoFolded ? await this.photoPosed(this.photoFolded, rest, light, on?.signal, FOLDED_GLUE && Math.max(width, height) > 700 ? on : undefined) : await this.photoFlat(input, rest, light, Math.max(width, height) > 700 ? on : undefined, on?.signal), long = Math.max(width, height);
    const from = (a: PhotoAngle, aspect: number): { camera: RtCamera; pxPerMm: number; seen: number } => {
      const camera = measured?.camera ?? aim(a, w, h, top, aspect, lamps.key?.dir[0], body, this.photoFolded ? undefined : reachOf(input.project), besides), px = aspect > 1 ? long : long * aspect;
      return { camera, pxPerMm: px / (2 * Math.hypot(...camera.right) * Math.hypot(camera.eye[0] - camera.lens!.at[0], camera.eye[1] - camera.lens!.at[1], camera.eye[2] - top)), seen: footprint(camera, [w / 2, h / 2], 900) + 5 };
    };
    // (held by hand: shot number `take` of this card; without a number exactly as asked for)
    const folded = this.photoFolded, words = folded ? [] : take?.words;
    const held = (a: PhotoAngle, aspect = width / height, by = take, said = words): PhotoAngle => (!by ? a : (by.still ? (to: PhotoAngle): PhotoAngle => ({ ...a, bright: to.bright, white: to.white }) : (to: PhotoAngle): PhotoAngle => to)(casual(a, folded?.project.id ?? input.project.id, by.n, { w, h, aspect, words: said, lightX: lamps.key?.dir[0], standing: folded?.shot.pose === 'standing' || folded?.shot.popup })));
    const device = deviceOf(folded?.project ?? input.project), through = (a: PhotoAngle, lit = flash, aspect?: number, by: Take | null = take, said?: Take['words']): PhotoAngle => {
      if (a.clean) return a;
      const to = held(a, aspect, by, said);
      return { ...(lit && by && !by.still ? leaned(to, id, by.n) : to), blur: a.blur * device.deep + device.open };
    };
    const angles = ready.map((a) => through(a));
    angle = framed(through(angle), framing);
    // a card that stands: the lamps where the Light tab has them, a little further round from shot to shot, and with the camera to the inside
    let turn = body?.yaw === undefined ? 0 : turnOf(folded!.project.lighting.azimuthDeg) + (take && angle.lit ? intoTurn(light) : light.turn ?? 0) - ((angle.lit ?? 0) * Math.PI) / 180;
    turned(lamps, [w / 2, h / 2, 0], turn);
    // what is behind a card that stands: whoever looks into it from behind has it on the other side, and no lamp stands where it is
    const behind = body?.yaw === undefined ? null : input.project.background.surface === 'grey-paper' ? 'paper' : size.wall ? 'wall' : null, places = behind && (await import('./photo/places/behind'));
    const back = places?.backOf(body!.yaw! + (angle.lit ? (ready.find((a) => a.lit)?.yaw ?? 180) : 0)), dice = (k: string): number => hash01(id, 'behind', k), clear = () => places && places.roomFor(lamps, body!.face, back!, 2 * body!.face[2], behind!, dice);
    clear();
    const own = from(size.fine ? { ...angle, blur: angle.blur * OPENING } : angle, width / height), sheet = { w, h, mid: body?.face ?? ([w / 2, h / 2, top] as V3), stands: body?.yaw !== undefined };
    // (what the tracer is to work on first: all of it, a part, or for the very best photo the whole of it as a quick picture)
    // (a picture too large for one binding of the graphics card here: in two halves after a small one of all of it, as the very best is. Only then)
    const part = size.part, halved = !part && !size.fine && width * height * AUX_BYTES > SURE_BINDING && !pictureFits(width, height, await RayTracer.limitsHere());
    const shown = part ? partOf(own.camera, width, height, part) : own.camera, first = part ?? (size.fine || halved ? { width: Math.round(width / FINER), height: Math.round(height / FINER) } : { width, height });
    // whoever takes it, round the camera; and the lamps so that their shadow lies on the card as much as is asked for (photo/person/)
    const lampWas = lamps.lamps[0] ? ([w / 2, h / 2, top].map((m, k) => lamps.lamps[0].center[k] - m) as V3) : lamps.suns[0]?.direction;
    let someone: Person | null = null;
    const faceOf = () => (sides ? standing(angle.lit ? sides.slice(2) : sides.slice(0, 2), body!.wide, input.project.canvas.heightPx * (25.4 / input.project.canvas.dpi), lamps) : { ...lying(w, h, sheet.mid), top: Math.max(0, ...(besides ?? []).map((q) => q[2])) });
    // (near lamps, the bend of the card and its colour together: never one side darker than in a real photo; each shot has its own limit)
    const limit = mostDarker(byDay(lamps), hash01(id, 'uneven', take?.n ?? 0));
    const paper = paperOf(input.project), bow = folded ? null : lies(input.project)?.z, takes = takenIn(paper, nightOf(lamps.key?.kind), exposureOf(lamps.key, input.project)), even = (warm: V3) => take && !angle.clean && within(lamps, sheet, hazeOf(lamps, sheet.mid, warm), bow, paper, takes, dark, sheet.stands ? (angle.lit ? sides!.slice(2) : sides!.slice(0, 2)) : undefined, sheet.stands ? [body!.wide, input.project.canvas.heightPx * (25.4 / input.project.canvas.dpi)] : undefined, limit);
    if (who) someone = sized(pose({ camera: own.camera, upright: height > width, card: { mid: sheet.mid, reach: Math.hypot(w, h) / 2 }, id }), own.camera.eye, sizeFor(size.shadow ?? 0.5));
    const taken = gain(own.camera.eye), warm = keptWarmth(rig, flash ? FLASH.roomColour : undefined);
    for (const l of lamps.lamps) l.radiance = l.radiance.map((x, c) => x * warm[c]) as V3;
    for (const l of lamps.suns) l.color = l.color.map((x, c) => x * warm[c]) as V3;
    // the second light of a shot, from one side and of another colour; in about half of them something takes light from the card, and less colour comes with it
    const keyColour = [0, 1, 2].map((c) => rig.col[c] * warm[c]) as V3;
    if (take) addSecond(lamps, sheet, warm, (k) => hash01(id, 'light', take.n, k), take.n, dark ? Math.max(lamps.hard ?? 0, 0.8) : lamps.hard, light.second ?? 1 - 0.8 * aimOf(keyColour, [0, 0]).cool);
    even(warm);
    // (their shadow: a shade on the finished light; no lamp is touched by it)
    const shade = someone ? cast(faceOf(), size.shadow ?? 0.5, someone, own.camera, size.softness, size.strength, byDay(lamps), lamps.lamps).data : undefined;
    const free = clear();
    const ofWhite = lamps.lamps[0]?.radiance ?? lamps.suns[0]?.color ?? [1, 1, 1], most = Math.max(...ofWhite, 1e-6), night = nightOf(lamps.key?.kind), middle: V3 = [w / 2, h / 2, top];
    // (of a card that stands it goes by the pages in the picture, not by the table)
    // (by lamp light, or by a window that was given the colour of one)
    const lampLit = night >= 0.5 || warmLit(keyColour), day = !!take && !angle.clean && !lampLit && !flash, evening = !!take && lampLit && !flash, upright = (day || evening) && !!sides, roomOf = (): RtRoom => {
      const room = this.rooms.bare(input.project, rig, roomYaw(rig, lamps.key) - turn, environmentDef('daylight-window')!);
      for (let i = 0; i < room.data.length; i++) if (i % 4 < 3) room.data[i] *= warm[i % 4] * lamps.roomTint[i % 4];
      if (take) colourWalls(room.data, room.size, mainWay(lamps), (k) => hash01(id, 'walls', k));
      return room;
    }, bare = day || evening || flash ? roomOf() : null;
    const sky = (n: V3): V3 => { const c = skyFlat(bare!.data, bare!.size, n).map((x, i) => x / (warm[i] * lamps.roomTint[i])) as V3, y = luminance(c); return c.map((x) => x / Math.max(1e-9, y)) as V3; };
    const up = bare ? sky([0, 0, 1]) : null, above = up ? (warm.map((x, c) => x * up[c]) as V3) : warm, asked: [number, number] = angle.white ?? [0, 0];
    // (in the evening at nine places of a card that lies: its lamps have colours further apart than those of the day, and all of the sheet is to look white)
    const pages = upright ? onPages(lamps, middle, warm, sides, [body!.wide, input.project.canvas.heightPx * (25.4 / input.project.canvas.dpi)], own.camera.eye, sky) : evening ? [0.05, 0.5, 0.95].flatMap((x) => [0.05, 0.5, 0.95].map((y) => whiteAt(lamps, [w * x, h * y, top], above))) : [];
    // (only a lamp stands so low that the wood before a standing card colours it)
    const low = upright && night >= 0.5, goal = evening ? aimByLamp(keyColour, asked, low, night < 0.5) : aimOf(keyColour, asked, upright), onPage = !pages.length ? null : evening ? whiteOnPages(pages, goal.missed, goal.aim, undefined, WHITE_LAMP, low ? PAPER.UP_BY_LAMP : upright ? PAPER.STANDING : PAPER.BY_LAMP) : whiteOnPages(pages, goal.missed, goal.aim);
    if (onPage) evened(lamps, onPage, above);
    const white = onPage?.away ?? whiteAt(lamps, middle, warm), missed = onPage?.white ?? (day ? whiteOnPages([whiteAt(lamps, middle, above)], goal.missed, goal.aim, white).white : null), more = shareOut(lamps);
    // the flash, last of all, so that nothing evens it out: the camera goes by it, for the exposure and for what is white
    let dim = 1;
    if (flash) {
      const high = input.project.canvas.heightPx * (25.4 / input.project.canvas.dpi), [x0, y0, x1, y1] = reachOf(input.project) ?? [0, 0, w, h];
      const at = brightest(own.camera, height >= width, sheet.stands && sides ? (angle.lit ? sides.slice(2) : sides.slice(0, 2)).flatMap(([m, n]) => spotsOn(m, n, body!.wide, high)) : spotsOn([(x0 + x1) / 2, (y0 + y1) / 2, top], [0, 0, 1], x1 - x0, y1 - y0));
      const k = ((ROOM_SHARE / (1 - ROOM_SHARE)) * lamps.white) / Math.max(1e-6, luminance(skyFlat(bare!.data, bare!.size))), haze = skyFlat(bare!.data, bare!.size, at[1]), seen = ofLamps(lamps, ...at).map((x, c) => x + k * haze[c]) as V3;
      dim = lamps.white / (1 - ROOM_SHARE) / addFlash(lamps, own.camera, height >= width, at, seen, more, roomShare(night));
    }
    // (the camera takes away the colour that all light together has on the card; what it leaves of a warm lamp is in `missed`. Without a shot a lamp keeps its colour)
    const mixed = (flash ? more : night < 0.5 || take ? more.map((x, c) => x / white[c]) : more) as V3, level = luminance(mixed) / luminance(more);
    // (the small pictures of all the angles are taken of one and the same scene, sharp enough for each of them)
    const small = long <= 700, all = small ? angles.map((a) => from(a, a.id === angle.id ? width / height : width > height ? 4 / 3 : 3 / 4)) : [own];
    // (and in steps, so that "Another shot" is of that same scene too)
    const steps = (v: number, by: number): number => (small && take ? by ** Math.ceil(Math.log(v) / Math.log(by)) : v);
    const seen = steps(Math.max(0.5 * Math.max(w, h) + 65, ...all.map((x) => x.seen)), 1.6), pxPerMm = steps(Math.max(...all.map((x) => x.pxPerMm)), 1.4);
    const key = [input, pxPerMm, seen, small && !(folded && things) && !dark ? undefined : take?.n, small ? '' : `${angle.id} ${width} ${height}`, JSON.stringify(this.photoFolded?.shot), ...(things && !angle.clean ? [`things ${angle.id}`] : []), ...(take ? ['shot'] : []), ...(flash && !small ? ['flash'] : []), ...(dark ? ['shadow', turn] : []), ...(behind ? [behind, !!angle.lit, turn] : []), ...(behind && isFramed(framing) ? ['tall'] : []), ...((dark || !small) && isFramed(framing) ? [JSON.stringify(framing)] : [])], view = { x: 0, y: 0, width: w, height: h };
    // (the graphics card was restarted since the last picture: what was on it is made again)
    if (await refused(this.photoTracer)) this.photoTracer = this.staged = null;
    if (this.staged && (await this.photoTracer?.tracer)?.lost) this.photoTracer = this.staged = null;
    const tracer = async (needs: ReadonlySet<Need> = new Set(), anew = false, split = false): Promise<RayTracer> => {
      // (a card too large for one binding of its triangles: the program that reads them in halves, fit.ts, made at once with all that the card
      // needs, so that the driver builds it once: half a minute each time on some graphics cards. Rare, and only on some of them)
      if (split && ((await this.photoTracer?.tracer.catch(() => null))?.split == null || !covers(this.photoTracer!.needs, needs))) {
        const had = this.photoTracer, all = new Set([...(had?.needs ?? []), ...needs]);
        void had?.tracer.then((t) => t.dispose(), () => undefined);
        dropAhead();
        this.photoTracer = { needs: all, tracer: RayTracer.create('photo', all, undefined, true) };
        this.staged = null;
      }
      const held = tracerFor(this.photoTracer, needs, takeTracer);
      if (held !== this.photoTracer) this.staged = null;
      this.photoTracer = held;
      const t = await this.photoTracer.tracer.catch((e: unknown) => ((this.photoTracer = null), Promise.reject(e)));
      if (t.lost) return (this.photoTracer = this.staged = null), needs.size && !anew ? tracer(needs, true, split) : Promise.reject(new Error(RESTARTED));
      return t;
    };
    // (their shade goes with the scene: sent anew when it is another)
    const inIt = flash ? `flash ${dim}` : shade ? shade.join() : '';
    const upload = async (rt: RtScene): Promise<void> => {
      await rest();
      const room = bare ?? roomOf(), sky = makeSky(room.data, room.size, lamps.white);
      // (exposure 1 = a white card under the lamps and the room shows as white; the camera gives it a little less, or white paper would have no light and dark)
      const white = lamps.white / (1 - ROOM_SHARE) / exposureOf(flash ? null : lamps.key, input.project) / dim;
      const { materials, meshes } = rt;
      const sheets = await heavy('sheets', { meshes, flags: sheetFlags(materials) }, on?.signal);
      // (what fits is known from the sizes and the graphics card, before a tracer is chosen)
      const fit = fitOf({ nodes: sheets.nodes.byteLength, tris: sheets.tris.byteLength, attrs: sheets.attrs.byteLength }, await RayTracer.limitsHere());
      if (fit === 'too big') throw new Error(TOO_BIG);
      const t = await tracer(needsOf(materials), false, fit === 'split');
      const todo = t.pictures(rt.textures);
      const pictures = await this.gently(todo, breathe); // (to the end: they are on the graphics card)
      if (on?.signal?.aborted) return pictures.atlas.destroy(), Promise.reject(givenUp());
      this.staged = null;
      if (this.kit.gl.isContextLost()) throw new Error(RESTARTED); // (its pictures would be empty)
      const lit = measured ? { lights: measured.lamps, rigLights: [], sky: { ...measured.sky, table: aliasTable(measured.sky.data, measured.sky.size) }, exposure: measured.exposure } : { lights: lamps.lamps, rigLights: lamps.suns, sky, exposure: 0.89 / Math.max(1e-6, white) };
      t.setScene({ ...rt, materials, meshes, ...lit, shade, room: undefined, camera: shown }, first.width, first.height, { bounces: 16 }, { sheets, pictures });
    };
    if (!this.staged || !same(this.staged.key, key)) {
      const rt = await this.withCrew(() => lay(pxPerMm, view)), sheetsSeen = await this.gently(sheetTriangles(rt.meshes), rest);
      const room = bare ?? roomOf();
      // (how light the card is from each angle, held straight: the same for every shot)
      const card = new Map<string, number>();
      for (const a of ready) if (small || a.id === angle.id) card.set(a.id, await this.gently(lightnessSteps(rt, from(a, width / height).camera), rest));
      const cut = onMat(input.project) ? surfaceForView(this.photoDesk, input.project.canvas).mat : null, mat = cut && this.photoFolded ? { ...cut, x: cut.x + beside[0], y: cut.y + beside[1] } : cut;
      layTable(rt, await paintTable(this.kit, this.noise, input.project, tiles(all.map((x) => ({ camera: x.camera, tall: height })), [w / 2, h / 2], seen, mat), mat, size.fine), mat);
      if (free) {
        const high = Math.max(isFramed(framing) ? 1000 : 0, Math.max(...all.map((x) => x.camera.eye[2])) + 150);
        if (behind === 'wall') places!.wallBehind(rt, sheet.mid, back!, free, high, dice);
        else places!.riseBehind(rt, sheet.mid, back!, free, high, [w / 2 - 1500, h / 2 - 1500, 3000, 3000]);
      }
      // ("Things on the table": loaded only when it is on; a sun alone has no lamp in the room)
      if (things && !angle.clean) (await import('./photo/things')).addThings(rt, input.project, { w, h, top, mat, angle: angle.id, stands: body && { body, angle: angles[0], aspect: width > height ? 4 / 3 : 3 / 4 }, lamp: lampWas });
      let gain = 1;
      if (dark) {
        const over = await this.gently(shadowSteps(lamps, faceOf(), hazeIn(lamps, warm), [own, ...angles.filter((a) => !a.clean && !!a.lit === !!angle.lit).map((a) => from(a, width > height ? 4 / 3 : 3 / 4))].map((x) => x.camera), (k) => hash01(id, 'shadow', take!.n, k), paper, sheet.stands ? undefined : (by) => darker(lamps, sheet, hazeIn(lamps, warm), bow, paper, takes, by) <= leftOf(limit)), rest);
        if (over) { rt.meshes.push(...over.body.put(rt.materials, 0, 0, 0, 0)); gain = over.gain; }
      }
      measured?.scene?.(rt);
      this.staged = null;
      await upload(rt);
      this.staged = { key, view, card, gain, sheetsSeen, rt, body: inIt };
    } else if (this.staged.body !== inIt) {
      const kept = this.staged;
      await upload(kept.rt);
      this.staged = { ...kept, body: inIt };
    } else {
      const held = await tracer();
      held.setLights(measured?.lamps ?? lamps.lamps, measured ? [] : lamps.suns);
      held.setView(view, first.width, first.height, shown);
    }
    // where the camera of this shot is for any other framing, at once (the window draws it while one drags)
    const flatCard = reachOf(input.project) ?? [0, 0, w, h];
    const round = body?.points ?? [[flatCard[0], flatCard[1]], [flatCard[2], flatCard[1]], [flatCard[0], flatCard[3]], [flatCard[2], flatCard[3]]].map(([x, y]): V3 => [x, y, top]);
    const wallAt = free && back ? { back, from: free.from + free.round, high: Math.max(1000, own.camera.eye[2] + 150), half: behind === 'wall' ? 1500 : 680 } : null;
    this.aimer = (a, shot) => {
      const aspect = shot.width / shot.height, plain = through(ready.find((x) => x.id === a.id) ?? a, shot.flash ?? hasFlash(folded?.project ?? input.project), aspect, shot.take, folded ? [] : shot.take?.words);
      const at = (to: PhotoAngle): RtCamera => aim(to, w, h, top, aspect, lamps.key?.dir[0], body, folded ? undefined : reachOf(input.project), besides);
      return { camera: at(framed(plain, shot.framing ?? UNFRAMED)), ground: { card: round, mid: sheet.mid, wall: wallAt, ready: at(plain), zoom: shot.framing?.zoom } };
    };
    // (in the dots of the picture that "Make it more real" works on: fine.ts handy())
    const by = handyBy(width, height);
    if (!part) on?.mask?.(masksOf(this.staged!.sheetsSeen, input.project, own.camera, Math.floor(width / by), Math.floor(height / by)));
    const t = await tracer();
    // (never more than white paper can take: what the shot lets in on top of the meter burns nothing out)
    t.bright = ((take && !angle.clean ? Math.min(0.97, angle.bright * metered(this.staged!.card.get(angle.id) ?? 0, flash ? 0 : night)) : angle.bright) * this.staged!.gain) / (flash ? 1 : taken);
    t.whole = part ? [width, height, part.x, part.y] : null;
    t.fine = !!size.fine && !!part;
    t.night = flash ? 0 : night;
    t.noise = device.noise;
    t.deep = !!take && !angle.clean;
    t.drift = take && !angle.clean ? lensTint(id, take.n) : [0, 0, 0];
    // (a card that stands keeps its pages alike: their white has limits of its own)
    const warmth = (x: number, y: number): number => { const [r, , b] = whiteAt(lamps, [x, y, top], above); return r / Math.max(1e-9, b); };
    t.lean = evening && !sides ? warmLean(id, take!.n, { w, h }, warmth, mainWay(lamps), own.camera.right, own.camera.down) : [0, 0, 0, 0];
    // (the last step, as a camera does it: photo/finish.ts. It comes on top of the camera pass's own fine sharpening, which is of a dot or two:
    // so the owner saw it and said yes, and without it edges seen small are wider)
    const how = take && !angle.clean ? finishingOf(folded?.project ?? input.project) : null;
    t.finish = [device.edge, device.halo * (t.fine ? HALO : 1), device.colour, angle.clean ? 0 : device.full];
    t.soft = small || angle.clean ? 0 : t.fine ? SOFT : (device.soft * (part ? long : Math.max(first.width, first.height))) / 1200;
    t.balance = (flash ? [1, 1, 1] : missed ?? whiteOf(angle, t.night)).map((x, c) => (x * mixed[c]) / level) as V3;
    t.lamp = flash ? [1, 1, 1] : (ofWhite.map((x) => x / most) as V3);
    t.sensor = small || angle.clean ? 0 : 1; // (made smaller, the grain of a photo is gone)
    // (a measured camera: nothing that stands in for one; its light is in its own colours)
    if (measured) { t.bright = 1; t.night = 0; t.drift = [0, 0, 0]; t.lean = [0, 0, 0, 0]; t.balance = [1, 1, 1]; }
    // (after a restart the photo needs only its tracer: this renderer has been put away by then, with the pictures it drew)
    let spare: RayTracer | null = null;
    if (this.photoLost) throw new Error(RESTARTED);
    this.photoGoesOn = true;
    try {
      const again = async (lost: RayTracer): Promise<RayTracer> => (spare = await lost.again(on?.signal));
      // (on the way only the light end and the contrast, which cost little; sharpened once, when it is all there, and a preview not at all)
      const hooks: PhotoHooks | undefined = how && on?.look ? { ...on, look: (px) => on.look!(finished(px, { tone: how.tone, sharp: 0 })) } : on;
      const last = (px: PixelImage): PixelImage => finished(px, how && (small || part ? { tone: how.tone, sharp: 0 } : how));
      if ((!size.fine && !halved) || part) {
        const px = await develop(t, samples, hooks, device.corner, again);
        measured?.linear?.(await t.readLinear(true), t.width, t.height);
        return last(px);
      }
      const parts = halved ? twoParts(width, height, samples) : partsOf(width, height, samples, boxOf([...round, ...(besides ?? [])], own.camera, width, height));
      const soft = angle.clean ? 0 : halved ? (device.soft * long) / 1200 : SOFT;
      return last(await takeInParts(t, { width, height, camera: own.camera, view, first, parts, corner: device.corner, soft, same: halved }, hooks ?? {}, again));
    } finally {
      this.photoGoesOn = false;
      if (spare && !this.gone && this.photoTracer) this.photoTracer = { ...this.photoTracer, tracer: Promise.resolve(spare) };
      else (spare as RayTracer | null)?.dispose();
    }
  }

  /** A card of one sheet, lying on the table. */
  private async photoFlat(input: RenderInput, rest: () => Promise<void>, light: ShotLight, lay?: PhotoHooks, signal?: AbortSignal): Promise<Subject> {
    const whole = input;
    if (this.photoDoors.length) input = this.photoShut?.of === input ? this.photoShut.input : (this.photoShut = { of: input, input: without(input, this.photoDoors) }).input;
    const scene = await this.photoSheets(input, rest, lay, signal), w = scene.widthMm, h = scene.heightMm, behind = this.photoCalendar, made = behind && (await import('./shape/calendar'));
    if (made && !this.calendarMade) await photoGlue([behind.back], { signal });
    if (this.photoDoors.length && !this.doorsMade) await photoGlue(doorInputs(whole, this.photoDoors), { signal });
    const cal = made && (this.calendarMade ??= await this.besidePage((b) => made.calendarScene(input, scene, behind.back, behind.leaves, this.lightOf(input), b), rest)), top = scene.cardThicknessMm + (cal?.lift ?? 0);
    const doors = (this.doorsMade ??= await this.besidePage((b) => doorScenes(whole, this.photoDoors, scene, this.lightOf(input), false, b), rest));
    return {
      more: [...doors.flatMap((d) => outlineOf(d)), ...(cal?.points ?? [])],
      w, h, top, rig: scene.rig, lamps: placeLamps(scene.rig, [w / 2, h / 2, top], light), angles: ANGLES, gain: () => 1, beside: [0, 0],
      lay: async (pxPerMm, view) => {
        const films = await this.photoFilms(scene, input, pxPerMm, rest);
        const rt = await this.sheetsLaid(rest, input, scene, { quality: 'photo', ...this.adapt(scene, input), view, films, ground: { color: [0.5, 0.5, 0.5] } });
        if (cal) {
          const { input: its, scene: sheet } = cal.back, papers = await this.photoFilms(sheet, its, pxPerMm, rest);
          const under = await this.sheetsLaid(rest, its, sheet, { quality: 'photo', ...this.adapt(sheet, its), view, films: papers, ground: { color: [0.5, 0.5, 0.5] } });
          return join(rt, [under, ...(await this.gently(made!.openUp(rt, under, cal), rest))]);
        }
        return doors.length ? join(rt, [rt, ...(await this.photoAjar(doors, pxPerMm, view, rest))]) : rt;
      },
    };
  }

  /** A folded card as it stands or lies: its four pages on one sheet. */
  private async photoPosed(f: FoldedShot, rest: () => Promise<void>, light: ShotLight, signal?: AbortSignal, lay?: PhotoHooks): Promise<Subject> {
    await this.progSoon('render-env-bake');
    const open = f.project.opening!.open, pages = this.photoDoors.length ? { ...f.pages, [open]: without(f.pages[open], this.photoDoors) } : f.pages;
    // (FOLDED_GLUE: its glue is laid with the slow solver first, as a flat card's is)
    if (lay) {
      const all = [...Object.values(pages), ...(this.photoDoors.length ? doorInputs(f.pages[open], this.photoDoors) : []), ...(f.risers ? riserInputs(f.risers.list, f.risers.inputs) : [])], toLay = photoStrokes(all);
      if (toLay.length) await this.layGlue(toLay, lay);
      // (made before for the small pictures of the angles, with the quick shapes)
      if (toLay.length || this.posedQuick) this.posedCard = this.doorsMade = this.risersMade = null;
      this.posedQuick = false;
    } else if (FOLDED_GLUE && !this.posedCard) this.posedQuick = true;
    if (!this.posedCard) await photoGlue(Object.values(pages), { signal });
    if (this.photoDoors.length && !this.doorsMade) await photoGlue(doorInputs(f.pages[open], this.photoDoors), { signal });
    if (f.risers && !this.risersMade) await photoGlue(riserInputs(f.risers.list, f.risers.inputs), { signal });
    const card = (this.posedCard ??= await this.besidePage((b) => foldedCard(f.project, pages, this.lightOf(f.pages.front), b), rest)), { W, H, t } = card.book, { rig } = card.scenes.front;
    // (the lamps stand round the middle of one page: now round the middle of the card as it stands there)
    const lamps = placeLamps(rig, [W / 2, H / 2, t], light), key = lamps.key?.dir ?? [-0.6, -0.4, 0.7], at = stand(f.project, card, f.shot, Math.atan2(key[1], key[0]));
    const beside: [number, number] = [(at.w - W) / 2, (at.h - H) / 2];
    const doors = (this.doorsMade ??= await this.besidePage((b) => doorScenes(f.pages[open], this.photoDoors, card.scenes[open], this.lightOf(f.pages.front), true, b), rest));
    const corner = f.risers && cornerOf(at.place, W, H, t), risers = f.risers && (this.risersMade ??= await this.besidePage((b) => riserScenes(f.risers!.list, f.risers!.inputs, this.lightOf(f.pages.front), b), rest)).map((r) => ({ r, at: placeRiser(r.riser, corner!, r.scene, f.risers!.list, f.project) }));
    for (const l of lamps.lamps) l.center = [l.center[0] + beside[0], l.center[1] + beside[1], l.center[2]];
    const pictures = new Map<PageId, RtTexture | null>();
    const picture = (page: PageId): RtTexture | null => {
      if (!pictures.has(page)) pictures.set(page, this.cardPicture(card.scenes[page].sheets[0].material.picture?.image ?? null));
      return pictures.get(page)!;
    };
    return {
      w: at.w, h: at.h, top: at.face[2], rig, lamps, angles: anglesOf({ ...f.shot, fold: f.project.opening?.fold }), beside, gain: (eye) => exposed(at, lamps, eye),
      body: { points: [...at.points, ...doors.flatMap((d) => outlineOf(d, at.place[open])), ...(risers ?? []).flatMap((x) => x.at.points)], face: at.face, wide: W, yaw: at.yaw }, sides: at.yaw === undefined ? undefined : f.shot.popup ? [...at.seen.slice(2), ...at.seen.slice(2)] : at.seen,
      lay: async (pxPerMm, view) => {
        const parts: RtScene[] = [];
        for (const page of PAGE_IDS) {
          const scene = card.scenes[page], input = card.inputs[page], films = await this.photoFilms(scene, input, pxPerMm, rest);
          const rt = await this.sheetsLaid(rest, input, scene, { quality: 'photo', ...this.adapt(scene, input, page), cardPicture: picture(page), otherSide: otherSide(card, page, picture), view, films, ground: { color: [0.5, 0.5, 0.5] } });
          addFold(rt, f.project, card, page);
          await this.gently(bend(rt, card, at, page), rest);
          parts.push(rt);
          if (page === open) parts.push(...(await this.photoAjar(doors, pxPerMm, view, rest, at.place[page])));
        }
        for (const [i, { r, at: to }] of (risers ?? []).entries()) {
          const films = await this.photoFilms(r.scene, r.input, pxPerMm, rest);
          const rt = await this.sheetsLaid(rest, r.input, r.scene, { quality: 'photo', ...this.adapt(r.scene, r.input, `standing ${i}`), view, films, ground: { color: [0.5, 0.5, 0.5] } });
          await this.gently(raise(rt, r, to), rest);
          parts.push(rt);
        }
        return join(parts[0], parts);
      },
    };
  }
  private posedCard: FoldedCard | null = null;
  /** Was it made with quick shapes of its glue (FOLDED_GLUE)? */
  private posedQuick = false;
  private doorsMade: DoorScene[] | null = null;
  private risersMade: RiserScene[] | null = null;
  private photoShut: { of: RenderInput; input: RenderInput } | null = null;

  /** The open doors, each where it stands. `page`: where the page they hang on is. */
  private async photoAjar(doors: readonly DoorScene[], pxPerMm: number, view: RtScene['view'], rest: () => Promise<void>, page?: Map3): Promise<RtScene[]> {
    const out: RtScene[] = [];
    for (const d of doors) {
      const films = await this.photoFilms(d.scene, d.input, pxPerMm, rest);
      const rt = await this.sheetsLaid(rest, d.input, d.scene, { quality: 'photo', ...this.adapt(d.scene, d.input), view, films, ground: { color: [0.5, 0.5, 0.5] } });
      await this.gently(swing(rt, d, page), rest);
      out.push(rt);
    }
    return out;
  }

  /** The sheets for the tracer, with the holes that were poked through them as paper (holes/whole.ts took them out before the sheets were made). */
  private *laidOut(input: RenderInput, ...of: Parameters<typeof fromScene3DSteps>): ReturnType<typeof fromScene3DSteps> {
    const rt = yield* fromScene3DSteps(...of), holes = of[1].quality === 'photo' ? withLaced(rt, holesIn(input), of[1].yarn, input.project) : holesIn(input);
    return holes ? yield* punched(rt, holes) : rt;
  }

  /** The workers that make sheets for a photo (shape/sheetsBeside.ts): they load while its films are painted, serve all of its pages, and end with it. */
  private sheetCrew: SheetsBeside | null = null;
  private async withCrew<T>(lay: () => Promise<T>): Promise<T> {
    const mine = (this.sheetCrew = sheetsBeside());
    mine.warm();
    try {
      return await lay();
    } finally {
      mine.close();
      if (this.sheetCrew === mine) this.sheetCrew = null;
    }
  }
  /** laidOut() for a photo: whoever is free makes the next sheet, a worker or the page. */
  private sheetsLaid(rest: () => Promise<void>, input: RenderInput, scene: Scene3D, o: Parameters<typeof fromScene3DSteps>[1]): Promise<RtScene> {
    const beside = this.sheetCrew ?? undefined;
    return this.gently(this.laidOut(input, scene, { ...o, beside }), rest, beside);
  }

  /** Work that stops now and then, so that the page can answer. */
  private async gently<T>(steps: Generator<void, T>, rest: () => Promise<void>, beside?: { there(): Promise<void> }): Promise<T> {
    for (;;) {
      const r = steps.next();
      if (r.done) return r.value;
      await beside?.there();
      await rest();
    }
  }
  /** gently() for the scenes of a photo: their sheets are laid in workers (shape/sceneBeside.ts), which end with it or when the photo is given up. */
  private async besidePage<T>(scenes: (beside: Workers) => Generator<void, T>, rest: () => Promise<void>): Promise<T> {
    // (the workers that made its pieces are done, and hold more than these need)
    getPiecePool()?.goHome();
    const beside = sceneBeside();
    try {
      const made = await this.gently(scenes(beside), rest, beside);
      await tilesSoon(papersIn(made));
      return made;
    } finally {
      beside.close();
    }
  }

  /** The sheets of a photo; the same ones for every picture of this card. */
  private async photoSheets(input: RenderInput, rest: () => Promise<void>, lay?: PhotoHooks, signal?: AbortSignal): Promise<Scene3D> {
    // (the glue is worked out in workers and all there before a sheet is made: no photo has glue that is half done)
    const build = async (): Promise<Scene3D> => {
      await photoGlue([input], { signal });
      if (signal?.aborted) throw givenUp();
      return this.besidePage((beside) => this.photoBuilder.buildSteps(input, { light: this.lightOf(input), photo: LIFE, beside }), rest);
    };
    if (this.photoOf?.input !== input) {
      await this.progSoon('render-env-bake'); // (sceneLight)
      this.photoOf = { input, scene: null, toLay: photoStrokes([input]) };
    }
    // The photo itself (`lay`; not the small pictures of the angles, which keep the quick shapes) lays the card's hot glue with
    // the slow solver first (glue/hotSim): in workers, with a line on how far it is, stopped by the photo's own signal.
    // Then the card is built (again) with the laid strokes; a stroke that failed keeps its quick shape.
    const of = this.photoOf;
    if (lay && of.toLay.length) {
      await this.layGlue(of.toLay, lay);
      const made = await build();
      of.toLay = [];
      this.doorsMade = null; // (the doors are cut from these sheets)
      this.calendarMade = null; // (and the calendar's leaves)
      of.scene = made;
    }
    return (of.scene ??= await build());
  }
  /** Lays these strokes with the slow solver, with a line on how far it is. */
  private async layGlue(jobs: readonly StrokeJob[], lay: PhotoHooks): Promise<void> {
    const told = (text: string): void => lay.progress?.({ samples: 0, of: 1, leftMs: null, speed: 0, doing: text });
    told(`Laying the glue, 1 of ${jobs.length}`);
    const r = await laySlow(jobs, { signal: lay.signal, progress: (p) => told(p.text) });
    if (lay.signal?.aborted || r.stopped) throw givenUp();
  }
  private photoOf: { input: RenderInput; /** Null: not made yet. */ scene: Scene3D | null; /** Hot-glue strokes the slow solver has not laid yet. */ toLay: StrokeJob[] } | null = null;

  /** Its painted films, one after the other (the painter keeps them too). */
  private async photoFilms(scene: Scene3D, input: RenderInput, pxPerMm: number, rest: () => Promise<void>): Promise<Map<string, RtFilm>> {
    await Promise.all([this.photoWarm, ...[...tablePrograms(input.project), ...tapePrograms(input.project)].map((p) => this.kit.programAsync(...p))]);
    await rest();
    for (const [i, s] of scene.sheets.entries()) {
      if (!s.material.decal) continue;
      const part = { ...scene, sheets: scene.sheets.slice(0, i + 1) };
      this.films.paint(part, this.filmSource(scene, input, 'photo'), pxPerMm);
      await painted(this.kit.gl);
      await rest();
      this.paintFilms(part, input, pxPerMm, 'photo');
      await rest();
    }
    let films = this.paintFilms(scene, input, pxPerMm, 'photo');
    for (let tries = 0; this.missedFullPiece && tries < 3; tries++) {
      await this.pieceWait();
      this.missedFullPiece = false;
      films = this.paintFilms(scene, input, pxPerMm, 'photo');
    }
    return films;
  }

  /** The standard renderer's own picture of a scene, for what has no shape in 3D (three/render/flat.ts). */
  private standardScene(input: RenderInput, reg: Region): Frame {
    const { ambient, envFrame, clip, cardScissor, stats } = this, kept = { ...stats };
    const f = this.makeFrame(reg.w, reg.h);
    // (a film keeps its picture until its project changes: it must not take an older outline, CardTearTex.of `later`)
    this.outlineNow = true;
    try {
      super.drawScene(input, reg, f);
    } finally {
      this.outlineNow = false;
      Object.assign(this, { ambient, envFrame, clip, cardScissor });
      Object.assign(stats, kept);
    }
    return f;
  }

  /** Tape, glue, glitter and what has no shape, as the app paints them, at least as sharp as the picture. */
  private paintFilms(scene: Scene3D, input: RenderInput, pxPerMm: number, quality: Quality = 'live'): Map<string, RtFilm> {
    return this.films.sync(scene, this.filmSource(scene, input, quality), pxPerMm);
  }

  private filmSource(scene: Scene3D, input: RenderInput, quality: Quality): DecalSource {
    const { project } = input;
    const { light: real, cam } = this.sceneLight(input, scene.cardThicknessMm);
    // (in a photo the relief is lit by the photo's own light: it is painted as if the lamp hung straight above)
    const light = quality === 'photo' ? { ...real, dir: [0, 0, 1] as [number, number, number], intensity: real.intensity * real.dir[2] } : real;
    const room = light.rig!.envOn > 0.5 ? this.envFrame : null;
    return {
      input, light, camera: cam, noise: this.noise, noTapeEdge: true, fibreK: this.fibreStrength(project),
      env: room ? { tex: room.tex, floor: room.floor, m: light.rig!.envM } : undefined,
      gpu: (rl, piece) => {
        const t = this.cache.bare(piece, Math.min(320, Math.ceil((12 * project.canvas.dpi) / 25.4)));
        return { albedo: t.albedo, fields: t.fields, glue: t.glue, matrix: mat3Mul(rl.layerMatrix, mat3Translate(piece.x, piece.y)), width: piece.width, height: piece.height };
      },
    };
  }

  /** The tracer's picture as a WebGL texture. */
  private grab(old: WebGLTexture | null): WebGLTexture {
    const t = this.tracer!, c = this.surface!, gl = this.kit.gl;
    if (c.width !== t.width || c.height !== t.height) {
      c.width = t.width;
      c.height = t.height;
    }
    t.present(this.gpu!, true);
    const tex = old ?? gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }

  private publish(j: Job): void {
    const tex = this.grab(this.pic?.pic.tex ?? null);
    this.pic = { pic: { tex, rect: j.rect, clip: j.rect }, job: j, samples: this.tracer!.samples };
    this.generation++;
    this.host.requestRender();
  }

  // ------------------------------------------------------------------ pictures the scene needs
  private cardPicture(image: ImageBitmap | null): RtTexture | null {
    if (!image) return null;
    if (this.cardPic?.image === image) return this.cardPic.tex;
    const k = Math.min(1, 4000 / Math.max(image.width, image.height));
    const width = Math.max(1, Math.round(image.width * k)), height = Math.max(1, Math.round(image.height * k));
    const x = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
    x.drawImage(image, 0, 0, width, height);
    const tex = { width, height, data: x.getImageData(0, 0, width, height).data };
    this.cardPic = { image, tex };
    return tex;
  }

  /** The table of the tilted view (table.ts), painted again only for another table or card. */
  private async tableOf(p: Project, mat: WorkSurface | null): Promise<Tilted> {
    const key = mat ? [JSON.stringify(mat)] : [p.id, p.background.surface, p.canvas.widthPx, p.canvas.heightPx, p.canvas.dpi];
    if (this.table && same(this.table.key, key)) return this.table.laid;
    if (!mat) await this.kit.programAsync(...TABLE_PROGRAM);
    this.table = { key, laid: mat ? paintMat(this.kit, mat) : paintTilted(this.kit, this.noise, p) };
    return this.table.laid;
  }
  private table: { key: unknown[]; laid: Tilted } | null = null;

  /** The table, as the standard renderer paints it with nothing on the card and no shadow; its light is already near 1. */
  private groundOf(input: RenderInput): AdapterOptions['ground'] {
    const { project } = input;
    const l = layoutOf(project);
    // (a hole burnt through the card shows the table, whatever surrounds the card)
    const holed = hasHoles(project.burn);
    if (l.surround !== 'table' && !holed) return { color: l.surround === 'scanner-lid' ? [0.75, 0.75, 0.73] : l.surround === 'none' || l.surround === 'cut' ? [0.3, 0.27, 0.24] : [0.01, 0.01, 0.01] };
    // (and a crumpled card has drawn its edges in: the table lies under all of it)
    const seen = holed || !!project.crease;
    const key = [project.canvas, project.background, project.lighting, project.finish, !!project.crease, input.workSurface];
    const rect = [...l.frameRect] as Box;
    const dpmm = project.canvas.dpi / 25.4;
    const mm: Box = [rect[0] / dpmm, rect[1] / dpmm, (rect[2] - rect[0]) / dpmm, (rect[3] - rect[1]) / dpmm];
    if (this.ground && same(this.ground.key, key)) return { texture: this.ground.tex, rect: mm };
    const gl = this.kit.gl;
    const k = Math.min(1, 1600 / Math.max(rect[2] - rect[0], rect[3] - rect[1]));
    const w = Math.round((rect[2] - rect[0]) * k), h = Math.round((rect[3] - rect[1]) * k);
    const f = this.makeFrame(w, h);
    const data = new Uint8Array(w * h * 4);
    try {
      super.drawScene({ ...input, project: seen ? { ...project, crease: undefined, burn: allGone(project.canvas.widthPx, project.canvas.heightPx) } : project, underImage: null, layers: [], style: { ...input.style, shadowStrength: 0 } }, { cx0: rect[0], cy0: rect[1], cx1: rect[2], cy1: rect[3], w, h, scale: k, tileX: 0, tileY: 0, fullW: w, fullH: h }, f);
      f.acc.bind();
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      if (this.floatTargets) {
        const v = new Float32Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, v);
        for (let i = 0; i < v.length; i++) data[i] = Math.round(255 * Math.min(1, Math.max(0, v[i])));
      } else gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.disposeFrame(f);
    }
    this.ground = { key, tex: { width: w, height: h, data }, rect: mm };
    return { texture: this.ground.tex, rect: mm };
  }

  // ------------------------------------------------------------------ Engine: progress, exports, tilted view
  current(): boolean {
    return !!this.failed || !this.job || this.pic?.job === this.job;
  }

  wantsFrame(): boolean {
    return false; // finished pictures ask for their frame themselves
  }

  progress(): RenderProgress | null {
    if (this.failed) return { value: 1, label: this.failed };
    if (this.laying) return { value: 0, label: this.laying.text };
    if (!this.tracer || !this.job || this.traced?.job !== this.job) return { value: 0, label: 'Getting the light ready' };
    const n = this.tracer.samples;
    return n >= SAMPLES.view ? { value: 1 } : { value: n / SAMPLES.view, label: `${n} of ${SAMPLES.view} light samples` };
  }

  async renderToPixelsAsync(input: RenderInput, scale: number, quality: ExportQuality): Promise<PixelImage> {
    while (!this.tracer && !this.failed && !this.gone) await new Promise((res) => setTimeout(res, 50));
    // no silent swap: a kept picture that cannot be traced is an error, only a thumbnail may fall back
    if (this.failed || this.gone) {
      if (quality === 'preview') return this.renderToPixels(input, scale);
      throw new Error(this.failed ?? 'The renderer was closed.');
    }
    while (this.exporting) await new Promise((res) => setTimeout(res, 50));
    this.exporting = true;
    const pics: Pic[] = [];
    const gl = this.kit.gl;
    const t = this.tracer!;
    try {
      const fr = layoutOf(input.project).frameRect;
      const size = exportSize(input.project, scale);
      const sx = size.w / (fr[2] - fr[0]), sy = size.h / (fr[3] - fr[1]);
      const job: Job = { scene: this.lookKey(input), input, light: this.lightOf(input), rect: [...fr] as Box, w: size.w, h: size.h };
      const inner = TILE - 2 * OVERLAP;
      for (let y = 0; y < size.h; y += inner) for (let x = 0; x < size.w; x += inner) {
        const x1 = Math.min(size.w, x + inner), y1 = Math.min(size.h, y + inner);
        const canvas = (a: number, b: number, c: number, d: number): Box => [fr[0] + a / sx, fr[1] + b / sy, fr[0] + c / sx, fr[1] + d / sy];
        const rect = canvas(x - OVERLAP, y - OVERLAP, x1 + OVERLAP, y1 + OVERLAP);
        await this.load(job, { rect, w: x1 - x + 2 * OVERLAP, h: y1 - y + 2 * OVERLAP });
        while (t.samples < SAMPLES[quality]) {
          await t.step(60, SAMPLES[quality]);
          if (this.gone || this.failed) throw new Error(this.failed ?? 'The renderer was closed.');
        }
        // the outermost tiles also fill the strip round the picture that blurs reach into
        const clip = canvas(x === 0 ? -OVERLAP : x, y === 0 ? -OVERLAP : y, x1 === size.w ? x1 + OVERLAP : x1, y1 === size.h ? y1 + OVERLAP : y1);
        pics.push({ tex: this.grab(null), rect, clip });
      }
      this.exportPics = pics;
      this.generation++; // (a pixel capture must not reuse its viewport image)
      return this.renderToPixels(input, scale);
    } finally {
      this.exportPics = null;
      for (const p of pics) gl.deleteTexture(p.tex);
      this.generation++;
      this.exporting = false;
      this.traced = this.traced ? { ...this.traced, job: null as unknown as Job } : null; // the viewport's picture has to be set up again
      this.kick();
      if (!this.gone) this.host.requestRender();
    }
  }

  renderOrbit(input: RenderInput, view: ViewState, opts: { interacting: boolean }): void {
    if (!this.ready || !view.orbit) return;
    const gl = this.kit.gl;
    const W = Math.max(1, Math.round(view.viewportW * view.dpr)), H = Math.max(1, Math.round(view.viewportH * view.dpr));
    const { project } = input;
    const dpmm = project.canvas.dpi / 25.4;
    const cw = project.canvas.widthPx / dpmm, ch = project.canvas.heightPx / dpmm;
    const { yawDeg, tiltDeg, zoom } = view.orbit;
    const yaw = (yawDeg * Math.PI) / 180, tilt = (tiltDeg * Math.PI) / 180;
    const half = Math.tan((14 * Math.PI) / 180), aspect = W / H;
    const dist = (0.56 * Math.hypot(cw, ch)) / half / Math.min(1, aspect) / zoom;
    // tilt 0 = straight down with the card's top up; canvas axes (y down)
    const out: [number, number, number] = [Math.sin(tilt) * Math.sin(yaw), Math.sin(tilt) * Math.cos(yaw), Math.cos(tilt)];
    const right: [number, number, number] = [Math.cos(yaw), -Math.sin(yaw), 0];
    const down: [number, number, number] = [Math.cos(tilt) * Math.sin(yaw), Math.cos(tilt) * Math.cos(yaw), -Math.sin(tilt)];
    // (the middle of the card may be beside the middle of the window: the same picture, moved)
    const [panX, panY] = view.orbit.pan ?? [0, 0];
    const camera: RtCamera = {
      eye: [cw / 2 + out[0] * dist, ch / 2 + out[1] * dist, out[2] * dist],
      forward: out.map((v, i) => -v - 2 * half * (panX * aspect * right[i] + panY * down[i])) as [number, number, number],
      right: right.map((v) => v * half * aspect) as [number, number, number],
      down: down.map((v) => v * half) as [number, number, number],
    };
    const k = Math.min(opts.interacting ? 0.5 : 1, Math.sqrt(VIEW_MAX_PX / (W * H)));
    const rect: Box = [0, 0, W, H];
    const { desk } = view;
    const mat = liesOnMat(project) ? surfaceForView(view.workSurface, project.canvas) : null;
    this.ask({ mat, calm: view.orbit.gliding, scene: [...this.lookKey(input), desk?.version, mat && `${mat.look} ${mat.handed}`], input, light: this.lightOf(input), rect, camera, desk, w: Math.max(8, Math.round(W * k)), h: Math.max(8, Math.round(H * k)) });
    // (the first tilted picture takes a while: until then the card is seen straight down)
    if (!this.pic?.job.camera && !this.failed && tiltDeg === 0) return this.flatMeanwhile(input, { ...view, orbit: undefined });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0.24, 0.22, 0.2, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!this.pic?.job.camera) return;
    // through the camera look, as the straight-down picture
    if (this.through?.w !== W || this.through.h !== H) {
      if (this.through) this.disposeFrame(this.through);
      this.through = this.makeFrame(W, H);
    }
    const f = this.through, thick = project.background.paper.thicknessMm ?? getPaperType(project.background.paper.type).thicknessMm;
    this.lay({ ...this.pic.pic, rect, clip: rect }, rect, f);
    f.acc.bindDrawBuffers([false, true]);
    gl.clearBufferfv(gl.COLOR, 1, [thick, 0, 0, 1]);
    f.acc.bindDrawBuffers([true, false]);
    const capture = photographTilted(this.optical(), f, input, this.lightOf(input), thick);
    this.present(...wholeWindow(f, input, view, capture));
  }

  /** Where the tilted picture passes through the capture stage. */
  private through: Frame | null = null;

  private flatMeanwhile(input: RenderInput, view: ViewState): void {
    const S = viewScale(view.zoom, view.dpr);
    this.armed = false;
    this.present(isViewScale(S) ? super.renderView(input, view, { scale: S, draft: false }) : super.render(input, Math.max(0.05, Math.min(1, view.zoom * view.dpr * 1.25))), view, input);
  }

  override dispose(): void {
    this.gone = true;
    if (photographers.delete(this) && !photographers.size) dropPhotoGlue();
    globalThis.document?.removeEventListener?.('visibilitychange', this.seen);
    if (this.quiet) clearTimeout(this.quiet);
    this.wake?.();
    if (this.pic) this.kit.gl.deleteTexture(this.pic.pic.tex);
    this.pic = null;
    this.tracer?.dispose();
    void this.photoTracer?.tracer.then((t) => t.dispose(), () => undefined);
    this.tracer = null;
    this.films.dispose();
    if (this.through) this.disposeFrame(this.through);
    super.dispose();
  }
}
