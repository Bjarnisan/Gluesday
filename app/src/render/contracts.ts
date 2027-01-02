/**
 * CONTRACTS for the GPU side.
 *
 * Renderer (render/Renderer.ts) composites the card bottom-to-top into an accumulation
 * target at card resolution * scale:
 *   background card (+ optional table surface)
 *   for each visible layer, bottom -> top:
 *     image/text/shape layer: for each piece (in order):
 *        1. glue underlay      -> glue/gluePass.drawGlueUnderlay   (glue smear, beads, overspray on what's below)
 *        2. shadow             -> renderer (multiplies accumulation; height-aware using the height buffer)
 *        3. paper piece        -> renderer (paper shading, print model, edges, folds, lift) + writes height buffer
 *     tape layer               -> glue/gluePass.drawTapeLayer
 *     glue layer (brush)       -> glue/gluePass.drawGlueLayer
 *   finish pass (vignette, grain, scan/photo look) -> final texture
 *
 * The accumulation target has 2 colour attachments:
 *   0: RGBA8/RGBA16F colour (premultiplied alpha, opaque after the background)
 *   1: R16F/RGBA16F height (mm above the table) — written by paper pieces, read by shadows.
 * Passes that only colour must disable attachment 1 (target.bindDrawBuffers([true,false])).
 */
import type { OwnEdge } from '../build/ownTear';
import type { CaptureProjectView, CaptureSettings, EnvironmentId, GlitterLayer, GlueLayer, Layer, Project, ProjectStyle, Rect, RGB3, TapeLayer } from '../model/types';
import type { CaptureEnvInfo, CaptureFeature, CaptureLightingRequest } from '../model/capture';
import type { CaptureLayout, RasterSpec } from '../model/captureLayout';
import type { BuiltLayer, BuiltPiece } from '../build/types';
import type { GLKit, Mat3, RenderTarget } from './glkit';
import type { ProgramSteps } from './programSteps';
import type { WorkSurface } from './workSurface';
import type { TentShelf } from '../glue/tentShelf';

export interface RenderLayer {
  layer: Layer;
  /** Pieces (null for tape / glue layers). */
  built: BuiltLayer | null;
  /** Height (mm) of the surface this layer rests on, estimated from layers below it. */
  baseHeightMm: number;
  /** This layer's own elevation (mm) after the style's depthScale. */
  elevationMm: number;
  /** Layer-local build px -> canvas px affine. */
  layerMatrix: Mat3;
  /** Tape across the card's torn edge: where it tore on its own line (build/ownTear.ts tapeTear), in place of the card's. */
  ownEdge?: OwnEdge;
  /** Only among the layers the Standard view draws: a mark of hands (marks/among.ts), and the layer it goes with (null: none). */
  rides?: string | null;
}

/** A mark that hands left (src/marks): ink, and what it belongs to. `under`: on whatever lies under that layer; `on`: on that layer; without one on the bare card, or (`top`) over all. */
export interface HandMark {
  host: string | null;
  place: 'under' | 'on' | 'top';
  rl: RenderLayer;
}

export interface RenderInput {
  project: Project;
  style: ProjectStyle;
  layers: RenderLayer[];
  /** Decoded background image (project.background.imageAssetId) or null. */
  backgroundImage: ImageBitmap | null;
  /** A card that opens with a hole burnt through it: a picture of the page that shows through (burn/underPage.ts). */
  underImage?: ImageBitmap | null;
  /** The mat and table on screen: what a card on the cutting mat lies on in every picture. Missing = the Kraft look's (deskPass.ts surfaceForView). */
  workSurface?: WorkSurface;
  /** Windows in the card, pieces glued behind it, and the candle (model/candle.ts). Absent on a card without any of them. */
  candle?: CandleInput;
  /** The screen only: the part of the frame it has to draw, canvas px (capture/caps.ts screenRect). Missing: all of it (files). */
  shown?: readonly [number, number, number, number];
  /** Marks of hands. Not in `layers`, but for the Standard view, which has them there in their places (marks/among.ts). */
  hands?: readonly HandMark[];
}

/** None of these layers is in RenderInput.layers: every render mode draws the card without them, candle/pass.ts adds them. */
export interface CandleInput {
  lit: boolean;
  /** Candlelight, 0..1. */
  light: number;
  /** A picture for a printer: windows are white with a line to cut along. */
  print: boolean;
  /** `at`: how many of RenderInput.layers lie below the window (it is cut through those). */
  windows: { rl: RenderLayer; at: number; tissue: string | null }[];
  behind: RenderLayer[];
}

/**
 * Ambient light of a room (environment), CONTRACT v1 section 6. Produced by ENVIRONMENT, consumed by
 * render/light.ts computeLight.
 */
export interface EnvAmbient {
  /**
   * 27 floats: 9 x rgb, FOLDED POLYNOMIAL SH9 of the room's irradiance/pi (no rig lamps), canvas axes (x right, y down, z up),
   * normalised so lum(E(up)) = 1:  e(n) = c0 + c1*y + c2*z + c3*x + c4*xy + c5*yz + c6*(3z^2-1) + c7*xz + c8*(x^2-y^2).
   */
  sh9: Float32Array;
  /** Raw luminance of E(up) in env units (lit white paper = 1); used for matte reflections. */
  avg: number;
  /** Radiance below the horizon (card/table), env units, linear rgb. */
  floor: [number, number, number];
}

/** GPU-ready light rig (CONTRACT v1 section 6). Built by render/light.ts (LIGHTS); ENVIRONMENT fills the env fields. */
export interface RigGpu {
  /** Active lights 1..4, key first. */
  n: number;
  /** 4 x vec4: xyz canvas mm (x right, y down, z up) if w = 1; unit direction towards the light if w = 0. */
  pos: Float32Array;
  /** 4 x vec4: rgb = flat irradiance at the card centre after camera M and exposure k; a = 1/L.z(centre). */
  col: Float32Array;
  /** 4 x vec4: D^2+a^2, a^2 (mm^2), 1/L.z(centre), tau   (directional: 1, 0, 1/L.z, 0). */
  fall: Float32Array;
  /** 4 x vec4: highlight half-angle rad, glow k, 0 disc / 1 rect, rect aspect w/h. */
  shape: Float32Array;
  /** 27: ambient SH9 (folded polynomial) x ambient x k x M. */
  sh: Float32Array;
  /** Photographer: centre mm xy, 1/(2 sigma^2) (1/mm^2), depth (0 = off). */
  occ: [number, number, number, number];
  /** 1: classic fake window panel in envRoom; 0 if the rig has a window-kind light or envOn. */
  roomWin: number;
  /** u_envGain: classic 1; rig = rig.reflection. */
  envGain: number;
  /** 4 x vec4: rgb = I*rgb(K)/lum(Ec) PRE-camera (env units); a = kind index in LIGHT_KINDS order. envM*emit.rgb == col.rgb*col.a */
  emit: Float32Array;
  /** 9, column-major mat3: env-unit radiance -> output = k*lum(Ec)*M. Identity for classic. */
  envM: Float32Array;
  /** lum of the pre-camera total flat irradiance at the centre. */
  lumEc: number;
  /** u_shRefl: LIGHTS ships 0; ENV sets lumEc*avg/ambient (0 if ambient < 1e-3). */
  shRefl: number;
  /** 0 classic/'plain' (LIGHTS ships 0 always); ENV sets 1 for rigs with a baked room. */
  envOn: number;
  /** 'plain' for classic. */
  envId: EnvironmentId;
  envYawRad: number;
  shadow: {
    n: number;
    /** 2 x vec4. */
    pos: Float32Array;
    /** 2 x vec4: x = penumbra slope; y = the softness setting as 0.06 + 0.26 x softness (the edge ring reads it: edgeOcclusionSoft). */
    par: Float32Array;
    /** 2 x vec3. */
    tint: Float32Array;
  };
  /**
   * Reference only since A4: classic photo's legacy partial white balance lightColor(warmth)^-0.6/lum; rig 1,1,1.
   * The capture pass computes its gain from sceneWhite (capture/uniforms.ts finishGains: classic wbGains).
   */
  finishWb: [number, number, number];
  /** u_wbS (every mode, on the finished display values): classic 1,1,1; rig: gradeRgb(grade)^(1/2.2) (ENV). */
  finishWbS: [number, number, number];
  /** u_lampFalloff: classic 1, rig 0. */
  lampFalloff: number;
  /** ENV: true for scan finish with a rig (u_cam.z = 1e5); LIGHTS ships false. */
  orthoCamera: boolean;
  /** true = legacyRig (no project.lighting.rig). */
  classic: boolean;
  /** Diagnostics/tests. */
  k: number;
  tau: number;
  flatRange: number;
  /** The same range with the pure inverse-square falloff (before the cap). */
  physRange: number;
  /**
   * [A4] [RV4] Linear rgb, luminance 1: the white at the card centre BEFORE the camera matrix M, incl. a capture's
   * flash. Classic: the lamp colour (today's u_wb basis), mixed with the flash when one is on. The capture pass
   * applies the device white balance to it (capture/uniforms.ts finishGains).
   */
  sceneWhite: [number, number, number];
  /** [A4] sceneWhite after M (luminance 1): neutral under auto white balance; classic = sceneWhite (no M). */
  mWhite: [number, number, number];
  /** [A4] [RV8] Id of the fill the capture's flash replaces for this render (4 lights on), else null. */
  flashDropped: string | null;
}

export interface LightInfo {
  /**
   * Unit vector pointing TOWARDS the light, in canvas space (x right, y down, z up out of the card).
   * For rigs this is the COLLAPSED key for single-lamp consumers (glue, present pass, envRoom,
   * glitter/scratch glints); for rigs lightNorm(li) == 1.
   */
  dir: [number, number, number];
  /** Linear RGB light colour (warmth applied). */
  color: [number, number, number];
  ambient: number;
  intensity: number;
  /** 0 hard .. 1 soft (shadow penumbra, specular spread). */
  softness: number;
  /** Fill colour for single-lamp consumers. Classic: ambientColor(warmth). */
  ambientColor?: [number, number, number];
  /** GPU light rig. Optional in the type; render/light.ts computeLight always fills it once LIGHTS lands. */
  rig?: RigGpu;
}

/** Everything a pass needs to draw into the accumulation target. */
export interface PassContext {
  gl: WebGL2RenderingContext;
  kit: GLKit;
  target: RenderTarget;
  /** Canvas px -> clip space (includes the render scale). Use: gl_Position = vec4((u_view * vec3(canvasPx,1)).xy, 0, 1). */
  view: Mat3;
  /** Render scale: target px per canvas px. */
  scale: number;
  /** Canvas px per mm. */
  pxPerMm: number;
  light: LightInfo;
  /** Height buffer texture (mm) of what has been drawn so far (read-only during colour passes). */
  heightTex: WebGLTexture;
  /** Size of the target in px. */
  targetSize: [number, number];
  style: ProjectStyle;
  project: Project;
  /** Shared 256x256 RGBA noise texture (repeat wrap): r,g,b,a independent value noise. */
  noiseTex: WebGLTexture;
  /**
   * Camera position in mm (canvas mm x, y; height z above the table) used for specular / view
   * vectors (the `u_cam` of the paper shaders). Filled by the renderer; passes should use it
   * instead of re-deriving it.
   */
  camera?: [number, number, number];
  /**
   * The Edge shadow strength of the project (finish.edgeOcclusion x the capture-variant trim; render/edgeOcclusion.edgeOcclusionStrength),
   * for the tape's ring (docs/EDGE_FIBRES.md section 9). Absent or 0: no ring.
   */
  edgeK?: number;
  /** The Edge fibres strength of the project (finish.edgeFibres x the capture-variant trim), for the tape's fuzzy long edges. Absent or 0: no hairs. */
  fibreK?: number;
  /** The card rectangle (canvas px w, h) and 1 when the table shows (a piece's ring stops at the card edge; the tape's ring too). */
  edgeClip?: [number, number, number];
  /** Where the drape of each strip of tape is kept for the next picture (the card on screen only). */
  tents?: TentShelf;
  /** True: the tape draws no shadow of its own (the 3D renderer: the strip in the scene casts the real one). */
  noTapeShadow?: boolean;
  /** A film for a photo: clear tape is painted without what shows it past the card's edge (TAP-006; the tracer makes its own). */
  noTapeEdge?: boolean;
  /**
   * For a renderer that mirrors lamps and room in tape and glue itself. 'none': they are painted without any mirror image. 'map': instead of
   * the colour, how they mirror (three/render/decals.ts Decal3D.skin). Absent: as the eye sees them.
   */
  mirror?: 'none' | 'map';
  /** The baked room environment (the skybox) for glossy glue (hot glue reflects it): texture, below-horizon radiance, env -> output matrix (3x3). Absent: no environment. */
  env?: { tex: WebGLTexture; floor: readonly number[]; m: ArrayLike<number> };
  /** The frame's layers in draw order (hot glue is pressed flat by pieces lying on it and steps over pieces under it). */
  layers?: readonly RenderLayer[];
  /** Something is drawn in a simpler way for now, `until` it has come: a file waits for it and draws again (render/onItsWay.ts). */
  lack?: (what: string, until: Promise<unknown>, layers?: readonly string[]) => void;
  /** It is the picture on screen: a relief in the hand of before may be drawn while the new one is made (build/relief.ts), and said so. */
  olderWillDo?: boolean;
  /** These layers of hot glue look different from now on, wherever they are seen (`at`, canvas px: only there). */
  shaped?: (layers: readonly string[], at?: [number, number, number, number]) => void;
}

/** Textures of a piece, uploaded by the renderer. */
export interface PieceGpu {
  albedo: WebGLTexture;
  fields: WebGLTexture;
  glue: WebGLTexture | null;
  /** Piece texel (0..width, 0..height) -> canvas px. */
  matrix: Mat3;
  width: number;
  height: number;
}

/** Implemented by glue/gluePass.ts. */
export interface GluePassApi {
  /** Frees what is only kept between draws and is as large as a target (the backdrop copy); made again when needed. */
  trim?(): void;
  /** Before the piece's shadow and paper: glue on the surface below (smears, beads, overspray). */
  drawGlueUnderlay(ctx: PassContext, piece: BuiltPiece, gpu: PieceGpu, layer: RenderLayer): void;
  /**
   * After the piece's paper pass: things on top of / straddling the piece edge
   * (auto tape pieces for 'tape-corners', glitter-glue beads, hot-glue blobs over the edge).
   */
  drawPieceOverlay(ctx: PassContext, piece: BuiltPiece, gpu: PieceGpu, layer: RenderLayer): void;
  /** `pressedTop`: no paper under the strip stands above this height (mm; tapePress.ts). */
  drawTapeLayer(ctx: PassContext, layer: TapeLayer, rl: RenderLayer, pressedTop?: number): void;
  /** Before a strip is drawn that has to be whole at once: until what fire left on it has been made beside the page. Null: nothing to wait for. */
  tapeReady?(layer: TapeLayer, pxPerMm: number): Promise<unknown> | null;
  drawGlueLayer(ctx: PassContext, layer: GlueLayer, rl: RenderLayer): void;
  /** Layers of hot glue that show another shape than they should now that no hand holds anything. */
  hotHeldBack?(ctx: Pick<PassContext, 'project' | 'layers' | 'pxPerMm'>): string[];
  /** After all layers: the soft rise of the pieces that lie on hot glue. `hasGlueDomes`: there are any in this frame. */
  drawGlueDomes?(ctx: PassContext): void;
  hasGlueDomes?(ctx: PassContext): boolean;
  /** The tape strips laid so far in this frame, and giving them to another frame that starts above them (render/under.ts). */
  tapeSoFar?(ctx: PassContext): unknown;
  tapeFrom?(ctx: PassContext, laid: unknown): void;
  /** Poured glitter (docs/GLITTER.md 1.8): drawn after the glue layers, scissored to the card, writes no height. */
  drawGlitterLayer?(ctx: PassContext, layer: GlitterLayer, rl: RenderLayer): void;
  /**
   * Compile/prime the glue programs ahead of the first frame (Renderer.warmUp awaits it). `part`: only the small ones ('first'), or
   * only the large ones that a card without that tape or glue does not need ('later'). Absent: all. The small ones in two halves: what every card needs
   * ('small'), and the glues among them, each for itself ('surfaces'): a card waits only for those it has (stillFor). `steps`: the later ones go through it.
   */
  warmUp?(part?: 'first' | 'small' | 'surfaces' | 'later', steps?: ProgramSteps): Promise<void>;
  /** The programs warmUp() makes: name, and the texts of its two halves. */
  programs?(): readonly (readonly [string, string, string, ...unknown[]])[];
  /**
   * What is still being made of the programs that this card draws with (`beside`: layers that are drawn but lie elsewhere in the card), or
   * of all. Those of a card are begun now if they still waited for their turn.
   */
  stillFor?(project: Project | null, beside?: readonly Layer[]): Promise<void>[];
  /** A card was opened: what can be made of its glue beside the page is begun now. */
  foresee?(project: Project): void;
  /** Is tape, or glue, among what is still being made? */
  coming?(): ('tape' | 'glue')[];
  /** Compile/prime the glitter program once, off the card warm-up (glitter-startup-cost): on the first use of the glitter tool. */
  primeGlitter?(): Promise<void>;
  dispose(): void;
}

// =====================================================================================================
// Capture stage (CAPTURE CONTRACT PART 6 and PART 7, types only). The pure plan functions (alignFor, apronFor,
// tileGrid) go to render/capture/plan.ts (step A1); CaptureStage / CAPTURE_CAPS to render/capture/CaptureStage.ts.
// The contract's opaque TexHandle / TargetHandle are the glkit types here: WebGLTexture / RenderTarget.
// =====================================================================================================

export interface CapturePlan {
  capture: CaptureSettings;
  layout: CaptureLayout;
  raster: RasterSpec | null;
  /** [R3] util pass 'lin': acc -> RGBA16F LINEAR rgb + CoC (a), HALF resolution, mipmapped. Level 0 reads acc. */
  linMips: boolean;
  /** Bright pyramid (bloom rgb + halation a) at half resolution, NO Karis weighting [R14]. */
  glow: boolean;
  /** Pyramid levels built PER TILE (below globalGlow.fromLevel when a prepass exists). */
  glowLevels: number;
  /**
   * [RV10] Tiled exports only (null for the viewport and single-tile exports). Glow (sigma 1.5 % of the frame
   * width) and halation (skirt up to 3 % of the width) reach 4 sigma = 6-12 % of the frame width: 212-425 px at
   * 2x 5x7 with the table. An apron that covers that makes every tile render ~1.8x its area (G5 <= 1.25x fails).
   * Instead the coarse pyramid levels >= fromLevel come from ONE whole-frame prepass of the scene at `scale`
   * (frame long side <= 1024 px; about 1/16 of the export's pixels), sampled by every tile in GLOBAL frame
   * coordinates, so they cannot seam. Tiles build only the fine levels, and the apron covers only those.
   */
  globalGlow: null | { scale: number; fromLevel: number };
  /**
   * Largest neighbourhood (mm on the card) any per-tile optical effect reads. [RV10] Not capped at 3.5 mm: it
   * includes the DOF disc radius (2.5 % of the frame width x depthOfField; 124 px = 5.2 mm on a 2x A4) and the toy
   * smear; glow/halation levels from globalGlow are excluded.
   */
  reachMm: number;
  /** [R2] Tile/frame origins and sizes are multiples of alignPx. */
  alignPx: number;
  /** [R2] Export apron, target px; 0 for raster modes. */
  apronPx: number;
  /** [R8] Viewport: display px per target px; export: 1. */
  displayScale: number;
  lighting: CaptureLightingRequest;
  /** Marks pass instances (dust, specks, streaks, foxing, comets) + stamp glyph quads. */
  marks: number;
}

export interface Tile {
  /** Output region of this tile (target px, relative to the frame origin). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Rendered region including apron (target px); origin and size are multiples of alignPx. */
  rx: number;
  ry: number;
  rw: number;
  rh: number;
}

/**
 * [R7] Programs. Rules: textureLod / texelFetch only; uniforms float/int/vec/mat3 + uniform1fv arrays (glkit Program
 * f/i/fv/mat3/tex); u_seed is a FLOAT; palettes, LUTs and curves are TEXTURES; no non-constant loops; every heavy
 * helper has ONE call site; each program writes ONE colour output; no getExtension after warm-up starts.
 * Optical modes are a uniform-parameterised chain (no per-mode branches around heavy helpers): a mode is a
 * parameter vector built on the CPU (captureUniforms), so adding a sub-type adds no shader code.
 */
export type CaptureProgramId =
  | 'render-capture' // optical final pass at output res (replaces render-finish)
  | 'render-capture-util' // lin+CoC (half res), bright, down13, up9, gauss, height-mip AO combine
  | 'render-capture-marks' // instanced blended quads: dust, specks, streaks, foxing, comets, glyph stamps
  | 'render-grain-bake' // one-off: grain / sensor / toner textures (RGBA16F, zero mean, mipmapped)
  | 'render-raster' // native-grid ops: downsample (area/medoid/point), sensor, palette+dither, flatten+outline, early3d
  | 'render-video' // separable 8-32 tap ops: encode, filterH, filterV+decode, dctRow, dctColQ, idctCol, idctRow
  | 'render-capture-native'; // native -> output: nearest (snapped cells), smooth, video (CRT mask, lines, curve, glow)

export interface CaptureProgramSpec {
  id: CaptureProgramId;
  /** 'first-frame' compiles with today's warm-up; 'idle' compiles after the first frame is presented. */
  warm: 'first-frame' | 'idle';
  phase: 'A' | 'B' | 'C';
  /** [R7] gate: compile (warmTimes) must stay below render-table's on the reference ANGLE/D3D11 machine. */
  maxCompileVsTable: number;
}
/**
 * [RV11] render-grain-bake is 'first-frame': grain, sensor or toner noise is on in all 10 styles' new cards AND in
 * every legacy photo / scan file (noise derived from grain), so an idle bake would make the first frame grain-less
 * and pop. 'idle' programs needed by the CURRENT capture compile right after the first present (the Renderer
 * re-renders when they are ready; until then the frame is drawn without that stage and export waits for them);
 * the others compile when the Render tab is first opened (prefetch) or a mode needing them is picked.
 * [RV11] If a multi-op program (render-raster, render-video) misses its compile gate, split it per op: the program
 * COUNT is not a gate (KHR_parallel_shader_compile compiles small programs in parallel).
 */
export const CAPTURE_PROGRAMS: readonly CaptureProgramSpec[] = [
  { id: 'render-capture', warm: 'first-frame', phase: 'A', maxCompileVsTable: 1 },
  { id: 'render-capture-util', warm: 'first-frame', phase: 'A', maxCompileVsTable: 0.5 },
  { id: 'render-capture-marks', warm: 'idle', phase: 'A', maxCompileVsTable: 0.3 },
  { id: 'render-grain-bake', warm: 'first-frame', phase: 'A', maxCompileVsTable: 0.5 },
  { id: 'render-raster', warm: 'idle', phase: 'A', maxCompileVsTable: 0.8 },
  { id: 'render-video', warm: 'idle', phase: 'A', maxCompileVsTable: 0.8 },
  { id: 'render-capture-native', warm: 'idle', phase: 'A', maxCompileVsTable: 1 },
];

/**
 * The editing view's WORLD programs (docs/ZOOM_TEXTURES.md 3.7, amendment Z17; lane W1): drawn by Renderer.present()
 * under the card composite, never by an export (an export contains no desk, so it never compiles or runs one).
 * `render-desk` compiles with the first frame, next to render-present, so the first picture already shows the mat.
 * Gates (cold ANGLE D3D11, tests/zoom/compilebench.mjs, ratios because a headless cold compile is about 3x the warm
 * app's): `maxCompileVsTable` is Z17's relaxed 0.50 x render-table (the design asked 0.35; the cheaper cuts each lose
 * visible realism), `maxWithPresentVsOldPresent` is the second clause: render-present + render-desk at most 1.05 x
 * the render-present that carried the desk before the split.
 */
export interface WorldProgramSpec {
  id: 'render-desk';
  warm: 'first-frame';
  maxCompileVsTable: number;
  maxWithPresentVsOldPresent: number;
}
export const WORLD_PROGRAMS: readonly WorldProgramSpec[] = [{ id: 'render-desk', warm: 'first-frame', maxCompileVsTable: 0.5, maxWithPresentVsOldPresent: 1.05 }];

/** The scene the capture reads: acc (sRGB-encoded premultiplied RGBA16F) + height. */
export interface SceneOutput {
  acc: WebGLTexture;
  height: WebGLTexture;
  /** Target px of this scene render and its canvas origin. */
  w: number;
  h: number;
  canvasRect: Rect;
  pxPerMm: number;
}

export interface CaptureContext {
  plan: CapturePlan;
  /** Classic projects only (rig projects fold M into the lights). */
  env: CaptureEnvInfo | null;
  /**
   * [RV4] Linear, luminance 1: the white at the card centre BEFORE the camera matrix M, incl. a flash
   * (rig: from RigGpu emit / lumEc; classic: env.sceneWhite). wbTarget reads it under 'device'.
   */
  sceneWhite: RGB3;
  /**
   * [RV4] The ONE colour gain FINISH applies (linear; optical: render-capture step 8, native: 'downsample'):
   * gradeApplies ? RigGpu.finishWb (the grade) : wbTarget(capture, sceneWhite). Classic: wbGains(capture, env).
   */
  finishWb: RGB3;
  seed: number;
  /** Export tile (null = viewport). */
  tile: Tile | null;
}

/** render/capture/CaptureStage.ts: owned by the render agent. Renderer.ts calls only these. */
export interface CaptureStage {
  /** Pure planning (no GL): layout, raster, reach, alignment, apron. */
  plan(project: CaptureProjectView, capture: CaptureSettings, scale: number, displayScale: number): CapturePlan;
  /** Optical: acc -> out (RGBA8) for one frame or tile. */
  runOptical(ctx: CaptureContext, scene: SceneOutput, out: RenderTarget): void;
  /** Raster: scene (rendered at native * supersample over plan.raster.rect) -> native targets (cached by key). */
  runNative(ctx: CaptureContext, scene: SceneOutput): void;
  /** Raster: native -> out (whole frame or one export tile; no apron needed). */
  presentNative(ctx: CaptureContext, out: RenderTarget): void;
  /** Settled-frame CPU stage (error diffusion, adaptive palette). Returns true if the image changed (re-present). */
  settle(ctx: CaptureContext): boolean;
  dispose(): void;
}

/**
 * What this build can render (exported by render/capture/CaptureStage.ts as CAPTURE_CAPS). The UI hides tiles and
 * chips whose feature is missing; the renderer draws renderableCapture(c, shipped) for files that ask for more.
 */
export interface CaptureCaps {
  shipped: ReadonlySet<CaptureFeature>;
  /** Programs compiled and ready (UI shows "Preparing..." on a tile whose program is still compiling). */
  ready(feature: CaptureFeature): boolean;
}

/** render/capture/diffuse.ts: pure CPU functions (unit-tested, deterministic, no DOM). */
export interface DiffuseApi {
  /** Median cut in OKLab, n <= 256, each entry snapped to the 6-bit DAC when dac6 (c8 = (c6 << 2) | (c6 >> 4)). */
  buildPalette(rgba: Uint8Array, w: number, h: number, n: number, dac6: boolean): Uint8Array;
  /** Nearest index (and best 2-colour mix for ordered dither) per 32^3 RGB cell -> RGBA8 1024 x 32 texture data. */
  buildInverseLut(palette: Uint8Array, pairs: boolean): Uint8Array;
  /** Error diffusion to palette indices. 'fs' = Floyd-Steinberg serpentine, 'atkinson' = 6/8 propagated, no serpentine. */
  diffuse(rgba: Uint8Array, w: number, h: number, palette: Uint8Array, kernel: 'fs' | 'atkinson', strength: number): Uint8Array;
}
