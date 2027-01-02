/**
 * Card compositor (WebGL2). OWNER: renderer agent.
 *
 * Pass structure (see render/contracts.ts):
 *   table surface (photo with showSurface) -> background card (paper shader, card edge, card shadow)
 *   for each layer bottom->top, each piece:
 *     glue underlay (gluePass) -> height-aware soft shadow (multiply) -> paper piece (colour + height)
 *     -> height copy -> piece overlay (gluePass)
 *   tape / glue-brush layers (gluePass)
 *   finish (clean / scan / photo) -> RGBA8 (mipmapped for the viewport)
 * present(): the world pass (render-desk: cutting mat on a table, light, shadows) then the card composite with pan/zoom.
 *
 * The accumulation colour is sRGB-ENCODED, premultiplied (RGBA16F when available, values may exceed 1
 * at specular highlights); attachment 1 is the height (mm above the table) premultiplied by coverage.
 */
import { taskLevel } from '../model/pieceDefaults';
import { handSkill } from '../model/tasks';
import { effectiveDefault } from '../state/pieceDefaults';
import type { GluePassApi, LightInfo, PassContext, PieceGpu, RenderInput, RenderLayer, RigGpu } from './contracts';
import type { Lacks } from './onItsWay';
import { GLKit, RenderTarget, mat3Invert, mat3Mul, mat3Scale, mat3Translate, mat3Apply, type Mat3, type Program } from './glkit';
import type { BuiltLayer, BuiltPiece } from '../build/types';
import type { EnvironmentId, CutToolId, Layer, PaperParams, PaperType, PaperTypeId, PrintModeId, Project, TapeKind } from '../model/types';
import { fineOf, formationOf, gainOf, getPaperSurface, grainOf, getPaperType, paleFibresOf, paleness, sheetTransmittance, specksOf, thinPaperSeeThrough, toothOf, whiteness } from '../model/papers';
import { framingOf, pictureRect } from '../model/cardFraming';
import { candleCode } from '../candle/load';
import { STEADY, type Flame } from '../candle/flame';
import type { CandlePass } from '../candle/pass';
import { paperGrainAngle, paperSpot } from './paperGrainAngle';
import { dropFolds, foldsReady, setFolds } from './foldsDraw';
import { cardPaperOf } from '../model/look';
import { InkPass } from './inkPass';
import { GLUE_TRANSLUCENCY, PATTERN_ID, PATTERN_SHAPE, PRINT_ID, TOOL_ID, clamp, hash01, hexToRgb, marginFillRgb, matRot, matScale } from './util';
import { TRANSMIT_MIN_T, ambientColor, castShadowSoftTrim, castShadowStrength, pieceTilt, computeLight, effectiveLighting, lightNorm, lightRoleKey, lightRoleOf } from './light';
import { HEIGHT_FS, PIECE_FS, PIECE_FS_LEAN, PIECE_FS_LEGACY_TORN, PIECE_VS, legacyTornRequested, piecePathNeedsFull } from './shaders/piece';
import { fragMap } from './fragMap';
import { FOIL_FOLLOWS, FOIL_MM, foilRough, isCutFoil } from '../sheet/foilEdge';
import { FACET_SHARE, facetDeep } from '../sheet/foilRelief';
import { setFilmContact } from '../sticker/filmContact';
import { defaultPressing } from '../glue/contact';
import { EF_REACH_MAX_MM, edgeFibresOn, edgeFibresStrength, packEdgeFibreUniforms, resolveEdgeFibres, type EdgeFibreParams } from './edgeFibres';
import { bladeLip, bladeSharpnessFor } from '../cut/scale';
import { SHADOW_FS, SHADOW_VS } from './shaders/shadow';
import { LIT_FS, TABLE_FS, TABLE_LIT_FS, TABLE_VS } from './shaders/surface';
import { CARD_REST_MM, tablePlacement } from './tablePlace';
import { tapePressedTop } from './tapePress';
import { DESK_FS, DESK_UNIFORMS, DESK_VS } from './shaders/desk';
import { deskCaptureFor, deskFrameUniforms, deskLightFor, surfaceForView } from './deskPass';
import { isWorkingView } from '../engine/workingView';
import { matInPicture, paintMatUnder } from './deskSheet';
import type { DeskTop } from '../desk/top';
import type { WorkSurface } from './workSurface';
import { KEPT_MAT_FS, KEPT_MAT_VS, MatKept } from './matKept';
import { facetData } from '../three/material/noise';
import { drawnOnce, feltTone, paperTile, standardTile, standardTileScale, tileTone, warmSpecks } from '../three/material/paperTiles';
import { BAKE_FS, CRUMPLE_BAKE_FS, FULLSCREEN_VS, PAPER2_BAKE_FS, PRESENT_FS, PRESENT_VIEW_FS, PRESENT_VS } from './shaders/finish';
import { LOOK_EXPORT_FS } from './shaders/screenLook';
import { lookTimeFor, screenLookFor, type ScreenLook } from './capture/screenLook';
import { OSD_H, OSD_W } from './capture/osd';
import { PieceCache, bakeCrumpleTexture, bakeFormationTexture, bakePaperTexture, bakeWearTexture, createNoiseTexture } from './resources';
import { shadowSize } from './shadowMap';
import { WEAR_BAKE_FS } from './shaders/imperfections';
import { imperfections, scratchGlint, setImperfections, type ImperfUniforms } from './imperfections';
import { adhesiveAgeTint, bigSheetBow, glossySlideSmear, tornEdgeCurl, foamPadShow, glitterGlueCurl, glueCockleFactor, hotGlueFoilWarp, hotGlueShow, inkFeatherShow, pressBubbleShow } from '../glue/glueMap';
import { ENV_BAKE_FS, ENV_FILTER_FS } from './shaders/environment';
import { EnvironmentMaps, cardFloor, lampsFromRig } from './environment';
import { captureSceneKey, finishSceneKey, legacyLook, resolveCapture } from '../model/capture';
import { glitterEpoch } from '../glitter/deposit/cache';
import { placesOf } from '../glitter/deposit/live';
import { hotSimGeneration, hotState, type HotState } from '../glue/hotSim/cache';
import { CraftPass } from '../craftbox/craftPass';
import { craftTopMm } from '../craftbox/model';
import { captureRaster, outputSize, type CaptureLayout, type RasterSpec } from '../model/captureLayout';
import type { CaptureSettings } from '../model/types';
import { layoutOf, renderedCapture } from './capture/caps';
import { COARSEST_LEVEL, alignFor, apronFor, gatherLevel, planCapture, regionReachMm, ringSceneStepMm, tileGrid, viewApron, TAPE_TENT_REACH_MM } from './capture/plan';
import { EDGE_AO_REACH_MM, edgeOcclusionOn, edgeOcclusionSceneReach, edgeOcclusionSoft, edgeOcclusionStrength } from './edgeOcclusion';
import {
  CAPTURE_IDLE_PROGRAMS_SRC, CAPTURE_PROGRAMS_SRC, OpticalCapture, idleProgramsFor, setCaptureProgramsReady, setIdleProgramReady, type GlowSource,
} from './capture/CaptureStage';
import { NativeCapture, nativeBands } from './capture/NativeStage';
import { digicamKey, digicamUniforms } from './capture/native';
import { captureMarks, marksKey } from './capture/marks';
import { CAPTURE_MASK_FS } from './shaders/capture';
import { captureUniforms, captureUniformsKey, type CaptureFrameInfo } from './capture/uniforms';
import type { Tile } from './contracts';
import { VIEW_FRAME_LINGER_MS, touchLru, viewFrameDims, viewFrameExpired } from './frameLru';
import {
  GLIDE_STEP, VIEW_ALIGN, VIEW_FRAME_MAX_PX, VIEW_PAN_MARGIN_MAX, acceptsScale, draftMargin, reachPx, regionCovers, regionFor, snapOrigin,
  VIEW_PAN_MIN_SLACK, glideShows, isViewScale, landingScale, panDraftScaleFor, panDraftWanted, viewPlan, viewScale, wholeScale, widestView, alignUp, alignedSpan,
  grownGrid, type Grid, type Landing, type ViewRegion,
} from './viewRegion';
import { beyondHumanScale, ladderToResearch } from '../model/skill';
import { rimWander } from '../model/rimWander';
import { styleDefaultOf } from '../model/pieceDefaults';
import { printRegistrationScale, thicknessFor } from './thickness';
import { drawPeels, peelsSoon, type PeelTexture } from './peelDraw';
import { foreseeMarks } from './peelBake';
import { BurnCardPass } from './burnCard';
import { fireOf, hasHoles, type BurnMap } from '../model/burn';
import { PieceBridge, type Source } from './pieceBridge';
import { RARE_PROGRAMS, rareFor } from './rarePrograms';
import { BESIDE, BESIDE_AT_A_TIME, CARD_KNOWN_MS, ProgramSteps } from './programSteps';
import { madeBefore, noteMade, stampOf } from './madeBefore';
import { SheetSoon } from './sheetSoon';
import { pageGone } from './pageSight';
import type { SmallPiece } from './shaders/pieceSmall';
import { programsAnew } from './screenShown';
import { bareCard, BLANK_SHEET, CUT_PIECE, KNIFE_PIECE, ownSheet, piecesNeed, sheetNeeds } from './standIns';
import { withFire } from '../holes/drawn';
import { afterFire, keepBeyond, knowsBeyond, pastTheEdge, wholeCard } from './burntShape';
import { askFire } from '../burn/ask';
import { creaseRuns, CreasePass, type CreaseFrame } from './creaseDraw';
import { EdgeWarp, wavyEdge } from './edgeWarp';
import { SpillCardPass } from './spillCard';
import { spillRelief } from '../spill/relief';
import { cardSheet, type CardSheet } from '../sheet/card';
import type { LiftedCorner } from '../sheet/sheet';
import { maxLift } from '../build/lift';
import { meanColor, pieceSides } from '../build/pieceColour';
import { colouredThrough } from '../model/paperSides';
import { FLOC_CELL, FLOC_SUM, flocAmounts } from '../sheet/flocs';
import { cardColour, sheetColour, sheetNature, type SheetNature } from '../sheet/nature';
import { bendLight, cornerOf, SheetPass, setCorner, setRim, sheetLight } from './sheetDraw';
import { SHEET_FS, SHEET_VS } from './shaders/sheet';
import { TentShelf } from '../glue/tentShelf';
import { besides, throughWindow } from './window';
import { withTheirs } from '../marks/among';
import { HeldAbove, onHeldPicked, onHeldPressed, picked, trialOn as heldTrialOn, type Raw, noFurther } from './heldAbove';
import { changedBoxes, drawnAnew, farLooks, grow, holds, join, layerBoxes, groundCarries, layerSlants, meets, moveOrder, patchRects, shifted, solidBoxes, unsteadyBoxes, type Box, type Held, type Setting, type Slant } from './influence';
import { AT_REST_MAX_BYTES, cutBelow, keepsUnder, sameBelow, UNDER_LINGER_MS, UNDER_MAX_BYTES, UNDER_SMALL_BYTES, type Drawn, type Under } from './under';
import { CORNER_KEEP_FS, CornerKeep, dotsOnCard, type Box4, type OwnLineTex } from './cornerKeep';
import type { OwnEdge } from '../build/ownTear';
import { endsOnItsLine } from '../build/tapeHoles';
import { cardEdgeTool, type CardOutline } from '../cut/cardOutline';
import { sticksOut } from '../model/cardShapes';
import { CutSheet } from './cutSheet';
import { CardTearTex, setTear, type CardTearOn } from './cardTearTex';
import { hasSpill } from '../model/spill';
import { creaseEpoch } from '../crumple/maps';

/** RMS slope of one size of foil's facets (the shader adds two). */
const FOIL_SLOPE = 0.34;
/** FOIL_TILE_MM of render/shaders/paper.ts. */
const FOIL_TILE = 38.4;

/** The card's own edge and handling skill, a LADDER value (model/skill.ts): .475 = research .7, the pre-ladder look. */
const CARD_EDGE_SKILL = 0.475;

export { layoutOf, renderedCapture };

/** Every program the renderer uses: [name, vertex, fragment]. Biggest first (warmUp starts them in this order). */
export const RENDER_PROGRAMS: readonly [string, string, string][] = [
  // the LEAN piece program (shaders/piece.ts PIECE_FS_LEAN): the first-frame one; a piece that needs a feature it leaves out
  // (PIECE_FULL, Renderer.pieceFor) draws with the full program, compiled in the background after the warm-up
  ['render-piece', PIECE_VS, legacyTornRequested() ? PIECE_FS_LEGACY_TORN : PIECE_FS_LEAN],
  ['render-table', TABLE_VS, TABLE_FS],
  // the editing view's world pass (mat on a table, shaders/desk.ts): first frame, never on the export path (lane W1)
  ['render-desk', DESK_VS, DESK_FS],
  ['mat-kept', KEPT_MAT_VS, KEPT_MAT_FS],
  ['render-present', PRESENT_VS, PRESENT_FS],
  // the card composite of the view frame (S = zoom x dpr above 1, lane W2): texelFetch 1:1 at the snapped pan
  ['render-present-view', PRESENT_VS, PRESENT_VIEW_FS],
  // the capture stage (render/capture/CaptureStage.ts): the optical final pass + its util passes
  ...CAPTURE_PROGRAMS_SRC,
  ['render-shadow', SHADOW_VS, SHADOW_FS],
  ['render-height', PIECE_VS, HEIGHT_FS],
  ['render-table-lit', TABLE_VS, TABLE_LIT_FS],
  ['render-lit', SHADOW_VS, LIT_FS],
  ['render-sheet', SHEET_VS, SHEET_FS],
  ['render-corner-keep', SHEET_VS, CORNER_KEEP_FS],
  ['render-paper-bake', FULLSCREEN_VS, BAKE_FS],
  ['render-paper2-bake', FULLSCREEN_VS, PAPER2_BAKE_FS],
  ['render-wear-bake', FULLSCREEN_VS, WEAR_BAKE_FS],
  ['render-crumple-bake', FULLSCREEN_VS, CRUMPLE_BAKE_FS],
  // the room environment (render/environment.ts): small, last
  ['render-env-bake', FULLSCREEN_VS, ENV_BAKE_FS],
  ['render-env-filter', FULLSCREEN_VS, ENV_FILTER_FS],
];
const PROG: Record<string, [string, string, string]> = Object.fromEntries(RENDER_PROGRAMS.map((p) => [p[0], p]));
/** The full piece program (every print mode, back-side print, glitter sparkle, transmitting sheets): not warmed, see pieceFor. */
const PIECE_FULL: [string, string, string] = ['render-piece-full', PIECE_VS, PIECE_FS];
/** What draws over the card's edge has nothing to give back there (Renderer.holdCorner). */
const NO_RIM = (): (() => void) => () => {};

/** Of those, what the first picture waits for only if its card needs it (stillFor). In a new browser the whole piece program takes 12 s, and
 * small ones stand in for it (standIns.ts); the table takes 3 s, and most cards lie on none. */
const RENDER_LATER = ['render-piece', 'render-table'];
/** What a card with nothing on it is drawn with (standIns.ts bareCard), beside its sheet's own stand-in: handed over first, and that card waits for no other. */
export const BARE = ['render-capture', 'render-desk', 'render-present', 'render-capture-util', 'render-sheet', 'render-paper-bake', 'render-paper2-bake', 'render-wear-bake', 'render-crumple-bake', 'render-grain-bake', 'render-env-bake', 'render-env-filter'];
/** The view's glare is made ahead (Renderer.glowAhead) once the hand has been away or still this long at fit: not at every rest after an edit. */
const GLOW_AHEAD_MS = 4000;
/** A card of at most so many layers has the pictures of a held piece made at the press (Renderer.heldSoon). */
const HELD_SMALL = 24;
/** The first picture of a card waits at most so long for the small programs that only it needs (rareSoon), ms. */
const RARE_WAIT_MS = 600;
/** ... and between two pictures of a zoom that goes in and lands this close to the view frame's first scale (1). */
const GLARE_NEAR = 0.8;
/** False with ?legacytorn=1 (the identity proof draws everything with its one full legacy program). */
const LEAN_PIECE = !legacyTornRequested();
/** The full piece program is compiled in the background this long after the warm-up (the first frame is on screen by then). */
const PIECE_FULL_PREFETCH_MS = 4000;
/** The VHS / CRT look composites: not in RENDER_PROGRAMS (never warmed, never in the first frame) but idle programs (CaptureStage.ts). */
const LOOK_PRESENT = 'render-present-look';
const LOOK_PRESENT_VIEW = 'render-present-view-look';
const LOOK_EXPORT = 'render-look-export';
/** [A7] [A8] The capture's 'idle' programs (compiled after the first frame, or when a capture needs them). */
const IDLE_PROG: Record<string, [string, string, string]> = Object.fromEntries(CAPTURE_IDLE_PROGRAMS_SRC.map((p) => [p[0], p]));
/** Idle programs start compiling this long after the warm-up finished (the first frame is on screen by then). */
const NATIVE_PROGRAMS = idleProgramsFor('camera.compact');
const MARKS_PROGRAM = 'render-capture-marks';

/** Camera (mm, canvas mm x/y, height z) above the card centre at 1.4x the card diagonal. */
export function cameraFor(project: Project): [number, number, number] {
  const { widthPx: W, heightPx: H, dpi } = project.canvas;
  const pxPerMm = dpi / 25.4;
  return [W / 2 / pxPerMm, H / 2 / pxPerMm, (1.4 * Math.hypot(W, H)) / pxPerMm];
}

export { hexToRgb };

export interface ViewState {
  zoom: number; // screen CSS px per canvas px
  panX: number; // CSS px
  panY: number;
  viewportW: number; // CSS px
  viewportH: number;
  dpr: number;
  /** The mat and table the card lies on in the viewport (render/workSurface.ts; follows the UI look; missing = the Kraft look's). */
  workSurface?: WorkSurface;
  /** Tilted look at the card (3D render modes only, engine/renderModes.ts). Absent = straight down. */
  orbit?: { yawDeg: number; tiltDeg: number; zoom: number; pan?: readonly [number, number]; gliding?: boolean };
  /** What lies on the desk beside the card, for the tilted look only (desk/top.ts); straight down it is painted over the viewport. */
  desk?: DeskTop;
}

export interface RenderResult {
  texture: WebGLTexture;
  width: number;
  height: number;
  /**
   * Canvas px rect covered by the texture (x0, y0, x1, y1). Larger than the card when the table is shown, and
   * padded right / down to whole alignPx target px (capture/plan.ts: pyramid phases match the export's).
   */
  rect?: [number, number, number, number];
  /** Canvas px rect of the picture itself (the frame, inside `rect`); present() fades to the desk at its edge. */
  frameRect?: [number, number, number, number];
  /** How the viewport shows the frame (captureLayout presentAs). */
  presentAs?: CaptureLayout['presentAs'];
  /** A crumpled card: the picture shows the paper near the edge where it really is (3D paper, Ray traced: Renderer.bentIn). */
  bent?: boolean;
  /** The picture is see-through beside the card (render/cutSheet.ts). */
  cut?: boolean;
  /** Canvas px: the part of the frame that was drawn (RenderInput.shown), when the picture is see-through beside the card. */
  shown?: [number, number, number, number];
  /**
   * [W2] 'whole' (missing = whole): the whole frame at a scale <= 1, mipmapped (render()). 'view': a region of the frame
   * (renderView(), S = zoom x dpr above 1); then `region` says which frame px the texture holds and at what scale, `exact`
   * that the region's scale is S (the present is a 1:1 texelFetch at the snapped origin), `draft` that the settled view
   * would render at another scale (a glide step or a slow drag: the Engine asks for a settled frame), `devOrigin` the
   * snapped device origin of the frame it was placed for. `rect` is the region's canvas rect (width / rect = its scale).
   */
  mode?: 'whole' | 'view';
  region?: ViewRegion;
  exact?: boolean;
  draft?: boolean;
  devOrigin?: [number, number];
}

/** [W2] The renderer's own GPU memory accounting (gate G10, amendment Z5; GPU memory cannot be read headlessly). */
export interface GpuAccounting {
  /** Bytes held now by frame targets (whole, view, export, native band; cread included), 'lin' and the glow pyramid. */
  steadyBytes: number;
  /** High-water mark of steadyBytes since the last reset. */
  peakBytes: number;
  /** Largest single allocation since the last reset (one frame's targets, a cread, the lin image). */
  maxSingleBytes: number;
  makeFrameCalls: number;
  byKind: { whole: number; view: number; other: number; cread: number; under: number; lin: number; glow: number; native: number; held: number };
}

/** What the capture passes need from the scene render (stored per frame: capture-only edits reuse it). */
export type SceneInfo = Omit<CaptureFrameInfo, 'scale' | 'pxPerMm' | 'frameW'>;

export interface Frame {
  w: number;
  h: number;
  acc: RenderTarget;
  /** Framebuffer with acc's height texture as its only attachment (HEIGHT_FS draws). */
  hw: WebGLFramebuffer;
  hread: RenderTarget;
  out: RenderTarget;
  /** Read copy of the colour attachment (translucent papers), created on demand. */
  cread?: RenderTarget;
  /** Where there is paper in this picture, when nothing is around the card (render/cutSheet.ts). */
  cover?: RenderTarget;
  used: number;
  /** [A3] Scene key of what acc holds (null = nothing valid) + what the scene render reported for the capture. */
  sceneKey?: unknown[] | null;
  info?: SceneInfo;
  /** Key of the capture that produced `out` from that scene. */
  capKey?: string | null;
  /** The candle flame acc was lit with. */
  flame?: Flame;
  /** What the last scene was drawn from, and the part of it that did not change (render/under.ts). */
  drawn?: Drawn | null;
  under?: Under;
  /** What its scene shows and where, to draw only what is different next time (render/influence.ts). */
  held?: (Held & { at: Region }) | null;
  /** The parts of the scene that were drawn last (null: all of it), and what `out` was made with beside the scene. */
  fresh?: Box[] | null;
  capFor?: string;
  /** How the strips of tape in `held` drape. */
  tents?: TentShelf;
  /** Parts with tape or glue in them were put in: those can be a last digit off (their shaders take their place from the frame's corner). */
  loose?: boolean;
}

/** Draw counters (harness / gates: a capture-only edit must not re-render the scene). */
export interface RenderStats {
  sceneRenders: number;
  pieceDraws: number;
  capturePasses: number;
  /** ms of the last capture-only run (CPU submit; the harness syncs for GPU time). */
  lastCaptureMs: number;
}

export interface Region {
  /** Canvas px covered by this tile. */
  cx0: number;
  cy0: number;
  cx1: number;
  cy1: number;
  /** Tile size in target px. */
  w: number;
  h: number;
  /** Target px per canvas px. */
  scale: number;
  tileX: number;
  tileY: number;
  fullW: number;
  fullH: number;
  /** A part of a picture that is there already (Renderer.patchScene). */
  part?: boolean;
  /**
   * A frame grown under the hand (render, 3D paper): the frame at rest, for the camera look to take its numbers from (where it is
   * centred, how wide it is, where its grain lies), and how far (target px) its corner lies inside this one. The grown part continues it.
   */
  rest?: { frameRect: readonly number[]; imageRect: readonly number[]; fullW: number; fullH: number; dx: number; dy: number };
  /** ... drawn into it: nothing outside this box changes (render/window.ts). */
  cut?: Box;
}

/** What lies under the moved piece in one part of the picture, kept from one picture of a drag to the next. */
interface PartKept extends Pick<Frame, 'w' | 'h' | 'used' | 'drawn' | 'under'> {
  /** Which part of the card. */
  at: string;
}
/** A place to put a piece of a picture (colour, height, and the finished picture) while another is drawn over it. */
type Aside = Pick<Frame, 'w' | 'h' | 'acc' | 'hw' | 'out'>;

/** Canvas px to clip space for what a region shows. */
const viewOf = (r: Region): Mat3 => mat3Mul(mat3Mul(mat3Translate(-1, -1), mat3Scale(2 / (r.cx1 - r.cx0), 2 / (r.cy1 - r.cy0))), mat3Translate(-r.cx0, -r.cy0));

/** 'cutting-mat': a picture of the mat on screen (deskSheet.ts), not a pattern. */
const SURFACE_ID: Record<string, number> = { none: 0, wood: 1, 'cutting-mat': 2, linen: 3, 'kraft-desk': 4, felt: 5, 'dark-wood': 6, 'grey-paper': 7 };
const LIFT_MM = 3.0;
/** Drawing parts of a picture is worth it up to this share of the whole (fewer pixels, and the layers beside it are left out). */
const PATCH_MOST = 0.8;
/** For so many parts what lies under the moved piece is kept. */
const PARTS_KEPT = 4;
/** Largest diffusion radius (mm) of what is seen through a translucent paper. */
const FROST_MAX_MM = 3.5;
/** Largest neighbourhood (mm) the SCENE passes read in screen space (the frost of translucent papers reads acc). */
const SCENE_REACH_MM = FROST_MAX_MM;
/** Scanner bed around the card until A4 lights it: the closed lid's white, the open lid's dark void (sRGB). */
const SCANNER_LID: [number, number, number] = [0.93, 0.93, 0.92];
const SCANNER_VOID: [number, number, number] = [0.035, 0.035, 0.04];
/** Distance (mm) below the glass of what the open lid shows (the room: far out of the scanner's focus). */
const SCANNER_VOID_MM = 60;

/** Highest paper surface (mm above the table) of a scene: the scanner glass, the camera's 'front' focus. */
function sceneMaxH(input: RenderInput, cardThick: number): number {
  let maxH = cardThick;
  for (const { layer: l, baseHeightMm } of input.layers) if (l.kind === 'craft') maxH = Math.max(maxH, cardThick + baseHeightMm + 0.6 + craftTopMm(l.craft, l.sizeMm, l.handle) * Math.abs(l.transform.scale));
  for (const rl of input.layers) if (rl.built) for (const p of rl.built.pieces) maxH = Math.max(maxH, cardThick + rl.baseHeightMm + rl.elevationMm + p.elevationMm + p.paper.thicknessMm);
  return maxH;
}

/**
 * Light transport inside a sheet (papers.ts PaperSurface.sss; LIGHTS): transmittance at the sheet's
 * thickness (KM: S*X ~ thickness), the dye exponent of kmT, and whether it shows what is below it
 * (T >= TRANSMIT_MIN_T: tissue, vellum, newspaper, parchment; thin office / magazine / wrapping stay
 * opaque) and blurs it (T >= 0.25).
 */
function sheetOptics(paper: PaperType, pp: PaperParams, print: Exclude<PrintModeId, 'auto'>) {
  const s = Renderer.debugFlags.noSss ? { ellMm: 0, wrap: 0, edgeGlow: 0 } : getPaperSurface(paper.id).sss;
  const T = Renderer.debugFlags.noSss ? 0 : sheetTransmittance(paper, pp.thicknessMm);
  const dyed = print === 'none' || print === 'posterize' || print === 'silhouette';
  const pKM = Math.min(12, 0.6 + 0.45 * (1 / Math.max(T, 0.02) - 1));
  return { T, p: dyed ? Math.min(2.5, pKM) : pKM, dyed, transmit: T >= TRANSMIT_MIN_T, blur: T >= 0.25, ellMm: s.ellMm, wrap: s.wrap, edgeGlow: s.edgeGlow };
}

export function resolvePrintMode(pp: PaperParams, paper: PaperType): Exclude<PrintModeId, 'auto'> {
  const m = pp.printMode === 'auto' ? paper.defaultPrint : pp.printMode;
  return m === 'auto' ? 'inkjet' : m;
}

/** [A3] Canvas rect rendered for a project: captureLayout(...).sceneRect (the card, plus the table margin). */
export function renderRect(project: Project): [number, number, number, number] {
  return [...layoutOf(project).sceneRect] as [number, number, number, number];
}

/** Grain / noise seed: the capture's own ("New variation") or derived from the project id (today's value). */
function captureSeed(project: Project, c: CaptureSettings): number {
  return c.seed > 0 ? c.seed : Math.floor(hash01(project.id, 'grain') * 65535);
}

/**
 * What PieceCache is asked for with a piece: the empty border of its shadow coverage, wide enough for the penumbra of a piece ~40 mm
 * above what it shades, and over how many texels its paper bends (as in 3D paper).
 */
const coverage = (p: BuiltPiece, pxPerMm: number, buildScale: number): [covPad: number, bend: number] => shadowSize(p.paper, pxPerMm, buildScale);

/** `fn` at the next frame (a timer where there are no frames). */
function nextFrame(fn: () => void): { stop(): void } {
  if (typeof requestAnimationFrame === 'function') {
    const id = requestAnimationFrame(fn);
    return { stop: () => cancelAnimationFrame(id) };
  }
  const id = setTimeout(fn, 16);
  return { stop: () => clearTimeout(id) };
}

/** The same region of the frame (render() makes a new object each time). */
const sameRegion = (a: Region, b: Region): boolean =>
  a.cx0 === b.cx0 && a.cy0 === b.cy0 && a.cx1 === b.cx1 && a.cy1 === b.cy1 && a.w === b.w && a.h === b.h && a.scale === b.scale && a.tileX === b.tileX && a.tileY === b.tileY && a.fullW === b.fullW && a.fullH === b.fullH;

export class Renderer {
  private craftPass: CraftPass | null = null;
  /**
   * Debug switches (harness): noSss = sheet optics off (T, diffusion, wrap, edge glow 0) for classic-parity checks;
   * maxTile = export tile size limit in target px (0 = default 4096; harness `tile=`: seam checks);
   * captureMask = the gate P masks (highlight / scanner depth / lens corners) instead of the capture (harness
   * `capmask=1`); presentParts = which half of present() draws ('desk' = world pass only, 'card' / 'cardWhite' = card composite only
   * over a black / white clear, from which the coverage is recovered on a canvas without alpha; tests/zoom/identity.mjs checks the frame-edge composite law with them). (The gate P reference, today's FINISH_FS, retired after gate P: see the A2 hand-off.)
   */
  static debugFlags: { /** The mat is worked out for every picture, as before (NFR-190). */ matAnew?: boolean; noSss: boolean; maxTile: number; captureMask: boolean; presentParts: 'both' | 'desk' | 'card' | 'cardWhite'; viewReach0: boolean; viewMarginMax: number | null; viewSnapOffset: number; viewPanDraftOff: boolean; viewReachShort: number; viewRingFull: boolean; drawAll: boolean; noPatch: boolean; noRest: boolean } = { noSss: false, maxTile: 0, captureMask: false, presentParts: 'both', viewReach0: false, viewMarginMax: null, viewSnapOffset: 0, viewPanDraftOff: false, viewReachShort: 1, viewRingFull: false, drawAll: false, noPatch: false, noRest: false };
  /** Tiles of the last renderToPixels (frame px) and its apron (harness `tiles` scene, seam checks). */
  lastExport: { tiles: Tile[]; apronPx: number; alignPx: number; width: number; height: number } | null = null;
  /** present() shows the bare desk: the card is in the air (crumple/show). Never touches an export. */
  cardAway = false;
  readonly kit: GLKit;
  protected cache: PieceCache;
  protected noise: WebGLTexture;
  /** Baked paper micro-structure (lazily: its program compiles during warmUp or on first use). */
  protected paperTexture: WebGLTexture | null = null;
  /** Baked paper formation (flocs, mottle, coating peel; same lifecycle as paperTexture). */
  protected paperTexture2: WebGLTexture | null = null;
  /** Baked tileable crumple crease network (same lifecycle as paperTexture). */
  protected crumpleTexture: WebGLTexture | null = null;
  private foilTexture: WebGLTexture | null = null;
  private ownTiles = new Map<PaperTypeId, WebGLTexture>();
  /** Baked tileable wear texture: dust / lint, micro-scratches, dents (same lifecycle as paperTexture). */
  protected wearTexture: WebGLTexture | null = null;
  /** Baked peel marks of the card (render/peelBake.ts), by key of project.peels + card size; null key = none. */
  protected peelTex: PeelTexture | null = null;
  private burnPass: BurnCardPass | null = null;
  /** The cocoa stain of the card (render/spillCard.ts); null until a card has one. */
  private spillPass: SpillCardPass | null = null;
  /** The creases of a crumpled card (render/creaseDraw.ts); null until a card has any. */
  private creases: CreasePass | null = null;
  private edgeWarp: EdgeWarp | null = null;
  private sheetPass: SheetPass | null = null;
  private readonly sheetSoon = new SheetSoon();
  /** Per-piece handling-mark uniforms (BuiltPiece objects are replaced on rebuild: never stale). */
  protected impCache = new WeakMap<BuiltPiece, { k: string; u: ImperfUniforms }>();
  /** Pending warmUp() (null: never started). */
  protected warming: Promise<void> | null = null;
  protected warmDone = false;
  /** What every card needs is there (the rest is still being made), and the promise of it. */
  private firstDone = false;
  /** What a card with nothing on it needs of them is there, and the wait for that. */
  private bareDone = false;
  private bareWarm: Promise<void> | null = null;
  private firstWarm: Promise<void> | null = null;
  private tableWait: Promise<void> | null = null;
  /** The same for the whole piece program and for its two stand-ins (null: there, or not asked for). */
  private wholeWait: Promise<void> | null = null;
  private sheetWait: Promise<void> | null = null;
  private cutWait: Promise<void> | null = null;
  /** The same for those that only some cards need, asked for by such a card (ownStandIn). */
  private ownWaits = new Map<SmallPiece, Promise<void> | null>();
  private askOwn: ((s: SmallPiece) => Promise<void>) | null = null;
  /** At a start that makes its programs for the first time: those that only some cards need, until they are there (rarePrograms.ts). */
  private readonly rareWaits = new Map<string, Promise<void>>();
  /** At such a start too: the piece cut with scissors is begun now, or when the card's picture is out (null: it is begun, or waits there). */
  private cutNow: (() => void) | null = null;
  private cutLater: (() => void) | null = null;
  /** Drawing in software, what the first picture does not need is made one after another (programSteps.ts). Null: all is handed over at once. */
  private steps: ProgramSteps | null = null;
  /** Draws on screen in place of the whole piece program until that is there (pieceProgram). */
  private bridge: PieceBridge | null = null;
  /** The scene that is being drawn is the one on screen. */
  private onScreen = false;
  /** Something in the picture on screen is left out: a piece that no stand-in fits, or tape or glue whose program is not there. */
  private leftOut = false;
  /** Called when one of the programs that the first picture did not wait for has come (the Engine sets this). */
  laterCame: (() => void) | null = null;
  /** Duration of the last warmUp() in ms (for diagnostics). */
  warmUpMs = 0;
  /** ms after warmUp() started at which each program (and the glue passes) was ready (diagnostics). */
  warmTimes: Record<string, number> = {};
  protected frames: Frame[] = [];
  /**
   * [W2] The VIEW frame (S above 1): one persistent frame outside the 2-frame LRU (frameLru.ts), the region it holds, and
   * its lifecycle: when view mode last drew (ms), the linger timer that disposes it VIEW_FRAME_LINGER_MS after view mode
   * ended, since when it has been bigger than needed (shrink rule), whether the last frame was a view frame.
   */
  protected viewFrame: Frame | null = null;
  protected viewRegion: ViewRegion | null = null;
  protected lastViewAt = 0;
  protected viewTimer: ReturnType<typeof setTimeout> | 0 = 0;
  protected viewOversize: number | null = null;
  protected inView = false;
  /** The scale of the last whole frame, and the timer that gives the whole frames back a while after view mode began. */
  private wholeSq = 0;
  private wholeTimer: ReturnType<typeof setTimeout> | 0 = 0;
  /** The whole frame used last, and the timer that gives the other one back. */
  private wholeNow: Frame | null = null;
  private spareTimer: ReturnType<typeof setTimeout> | 0 = 0;
  /** [W2] The view frame's cached whole-frame glare prepass (independent of S and pan), in a small picture of its own (glowKept). */
  protected viewGlowCache: { key: unknown[]; tex: WebGLTexture; pFullW: number; pFullH: number; pw: number; ph: number; gen: number } | null = null;
  protected viewGlowGen = 0;
  private glowKept: RenderTarget | null = null;
  /** [W2] Every frame made by makeFrame and not yet disposed (accounting), and the counters of gpuAccounting(). */
  protected liveFrames = new Set<Frame>();
  protected acct = { peak: 0, maxSingle: 0, makeFrameCalls: 0 };
  protected bg: { bmp: ImageBitmap; tex: WebGLTexture; w: number; h: number } | null = null;
  protected frameCounter = 0;
  protected lastResult: RenderResult | null = null;
  /** The optical capture's GL side (lin / pyramid targets, tone LUT), created on first use. */
  protected opticalStage: OpticalCapture | null = null;
  /** [A8] The native raster capture's GL side + its band frame (outside the 2-frame LRU), created on first use. */
  protected nativeStage: NativeCapture | null = null;
  protected nativeBand: Frame | null = null;
  /** [A8] What the native stage holds: the scene info of its scene render, a version per new native image. */
  protected nativeInfo: SceneInfo | null = null;
  protected nativeVersion = 0;
  /** [A8] The settle signal asked for the full supersample (a new scene renders a 1x draft first). */
  protected nativeWantFull = false;
  /** [A8] The last viewport frame was drawn without a stage (draft supersample, idle program still compiling). */
  protected settlePending = false;
  /** [A7] [A8] Idle programs compiling, and their compile times (ms, G1). */
  protected idlePending = new Set<string>();
  /** (CP-10) prefetchCapturePrograms was asked before the warm-up ended. */
  protected prefetchWanted: false | 'ahead' | 'now' = false;
  idleCompileMs: Record<string, number> = {};
  protected floatTargets: boolean;
  /** Timing of the last render() call (CPU submit time, ms). */
  lastRenderMs = 0;
  protected ambient: [number, number, number] = [1, 1, 1];
  /** Card trim for pieces: card w, h (canvas px), on (table shown), card edge tool id. */
  protected clip: [number, number, number, number] = [1, 1, 0, 8];
  /** The outline of the card in the frame being drawn, where a corner of it stands up. */
  private corner: LiftedCorner | null = null;
  /** Enables a scissor to the card rect for glue passes when the table is shown (set per frame). */
  protected cardScissor: () => void = () => {};
  /** Before something is drawn that must stay on the card: keeps the table beside a corner that stands up. Call what it gives afterwards. */
  private holdCorner: (box: Box4 | null, gone?: WebGLTexture | null, air?: boolean, own?: OwnLineTex | null) => () => void = NO_RIM;
  /** Tape lines across a torn edge as textures, newest last (a few: they are small). */
  private ownLines: { edge: OwnEdge; tex: OwnLineTex }[] = [];
  private cornerKeep: CornerKeep | null = null;
  /** The torn edge of the card (null: it is not torn, or nothing lies around it). */
  private tears: CardTearTex | null = null;
  /** The outline that fire left of a card with a shape, for its shadow on the table. */
  private fireTears: CardTearTex | null = null;
  private tear: CardTearOn | null = null;
  /** The outline along which what burnt away is gone beside the paper too (render/burntShape.ts); null: only the fire's own map counts. */
  private fireAt: CardOutline | null = null;
  /** The room around the card: baked radiance map + SH ambient (ENVIRONMENT; re-baked only when its content changes). */
  readonly env: EnvironmentMaps;
  /** This frame's room map and floor for setLight (null: classic / 'plain', a dummy is bound). */
  protected envFrame: { tex: WebGLTexture; floor: readonly number[] } | null = null;

  constructor(kit: GLKit, protected glue: GluePassApi) {
    this.kit = kit;
    this.cache = new PieceCache(kit);
    this.noise = createNoiseTexture(kit);
    this.floatTargets = kit.colorBufferFloat;
    this.env = new EnvironmentMaps(kit, (n) => this.prog(n));
  }

  // ------------------------------------------------------------------ programs
  /**
   * Compiles every shader program (the renderer's and the glue/tape passes') without blocking the
   * main thread: all programs are handed to the driver at once and compile in parallel on its
   * worker threads (KHR_parallel_shader_compile; completion is polled, never waited for). Without
   * the extension they are finished one per tick. Resolves when everything is ready (compile errors
   * are logged, not thrown: the next render() reports them). While it runs, render() returns a plain
   * placeholder instead of blocking on a half-compiled program.
   * Drawing in software (GLKit.software) only what every card needs is handed over at once; table, tape and glue go through `steps`.
   */
  warmUp(): Promise<void> {
    if (this.warming) return this.warming;
    const t0 = performance.now();
    const kit = this.kit;
    const times: Record<string, number> = (this.warmTimes = {});
    const ask = (list: readonly Source[], ahead: boolean | 'alone' = false): Promise<void>[] => list.map(([n, vs, fs]) =>
      kit.programAsync(n, vs, fs, ahead).then(
        () => {
          times[n] = Math.round(performance.now() - t0);
          if (CAPTURE_PROGRAMS_SRC.every(([cn, cvs, cfs]) => kit.isReady(cn, cvs, cfs))) setCaptureProgramsReady(true);
          if (n === 'render-paper-bake') this.paper();
          if (n === 'render-paper2-bake') this.paper2();
          if (n === 'render-wear-bake') this.wear();
          if (n === 'render-grain-bake') this.optical().grainTexture();
          if (n === 'render-crumple-bake') this.crumple();
          if (n === 'render-env-bake') this.roomSoon();
          if (n.endsWith('-bake')) kit.sent();
        },
        (e: unknown) => console.error(`[renderer] ${e instanceof Error ? e.message.split('\n')[0] : e}`, e),
      ),
    );
    const app = this.deferFullPiece && this.constructor === Renderer;
    // (an engine that is not on screen waits for all of them anyway: Engine.whenWarm asks hurry())
    // (and with a graphics card in a browser that makes them for the first time: a card's own sheet waited there for 13 kinds of tape and glue that were not on it)
    const stamp = app && !kit.software ? stampOf([...RENDER_PROGRAMS, ...(this.glue.programs?.() ?? [])].map(([, , fs]) => fs)) : '', anew = !!stamp && !madeBefore(stamp);
    const steps = (this.steps = app && (kit.software || anew) ? new ProgramSteps(() => kit.hand() === 0, () => kit.gpuIdle(), kit.software ? undefined : BESIDE) : null);
    if (anew) (kit.atATime = BESIDE_AT_A_TIME), programsAnew();
    const inTurn = ([name, vs, fs]: (typeof RENDER_PROGRAMS)[number], make: (ahead?: boolean) => Promise<unknown>): Promise<unknown> =>
      (steps ? steps.later(name, make, () => void kit.programAsync(name, vs, fs).catch(() => {})) : make());
    // (a later start: all come from the disk, and what a card waits for is only the asking. First whether what every card needs is there)
    const kept = app && !steps;
    if (kept) kit.first = (n) => BARE.includes(n) || n === BLANK_SHEET.name;
    const glueWarm = async (part: 'first' | 'small' | 'surfaces' | 'later'): Promise<void> => {
      try {
        await this.glue.warmUp?.(part, steps ?? undefined);
        times[part === 'later' ? 'glueLater' : part === 'surfaces' ? 'glueSurfaces' : 'glue'] = Math.round(performance.now() - t0);
      } catch (e) {
        console.error('[renderer] glue warmUp failed', e);
      }
    };
    // all are handed over in one go, those of every card first: the browser keeps on disk only what is linked before the first is asked
    // about (GLKit.parallel), and takes them in this order
    const isLater = ([n]: (typeof RENDER_PROGRAMS)[number]): boolean => RENDER_LATER.includes(n);
    const first = RENDER_PROGRAMS.filter((p) => !isLater(p)), rest = RENDER_PROGRAMS.filter(isLater);
    // (let the driver finish whatever it defers to a program's first draw, off the main thread)
    // (in software one by one: what the page asks meanwhile, and a page that is left, then wait for one of them and not for all. And not
    // at all where the real draw makes the program anew: the first picture came 3 s later for it)
    const primed = async (list: readonly Source[]): Promise<void> => {
      if (kit.software === 'per draw') return;
      for (const part of kit.software ? list.map((p) => [p]) : [list]) {
        if (pageGone()) return;
        this.prime(part);
        kit.sent();
        await kit.gpuIdle();
      }
    };
    const small = app && LEAN_PIECE ? (this.bridge = new PieceBridge(kit, PROG['render-piece'] as Source)) : null;
    const standIn = (s: SmallPiece): Promise<void> => small!.ask(s).then(() => primed([small!.source(s)])).catch(() => {});
    // (what a card with nothing on it needs, the largest of it first: that card is what a new browser shows)
    const bare = first.filter(([n]) => BARE.includes(n)), more = first.filter(([n]) => !BARE.includes(n));
    if (small) this.sheetWait = standIn(BLANK_SHEET).then(() => void (this.sheetWait = null));
    const bareJobs = ask(bare);
    if (small)
      this.bareWarm = Promise.all(bareJobs)
        .then(() => primed(bare))
        .catch(() => {}) // (firstWarm says what is wrong)
        .then(() => {
          this.bareDone = true;
          times.bare = Math.round(performance.now() - t0);
        });
    const firstJobs = [...bareJobs, ...ask(more), glueWarm(kept ? 'small' : 'first')];
    // (handed over where they always were, but a card waits only for the glue that is on it: every card with a piece on it stood behind five kinds)
    const surfaces = kept ? glueWarm('surfaces') : null;
    this.firstWarm = Promise.all(firstJobs)
      .then(() => {
        times.compiled = Math.round(performance.now() - t0);
        return Promise.all([this.bareWarm, primed(small ? more : first)]);
      })
      .catch((e: unknown) => console.error('[renderer] warm-up priming failed', e))
      .then(() => {
        this.firstDone = true;
        times.first = Math.round(performance.now() - t0);
        this.invalidate();
      });
    if (small) {
      // (a driver makes about three large programs at a time: with this one before them, the knife of a card that has nothing cut with scissors came 2 s later)
      const cut = anew ? new Promise<void>((done) => {
        const soon = setTimeout(() => this.cutNow?.(), CARD_KNOWN_MS);
        this.cutNow = () => ((this.cutNow = this.cutLater = null), clearTimeout(soon), void standIn(CUT_PIECE).then(done));
        this.cutLater = () => ((this.cutLater = null), clearTimeout(soon), void steps!.later(CUT_PIECE.name, async () => this.cutNow?.()));
      }) : standIn(CUT_PIECE);
      this.cutWait = cut.then(() => void (this.cutWait = null));
      this.askOwn = standIn;
    }
    // (before them: small, and where one is missing the page stands still at the draw that needs it, behind all of these)
    if (anew) for (const p of RARE_PROGRAMS) this.rareWaits.set(p[0], steps!.later(p[0], (ahead) => Promise.all(ask([p], ahead && 'alone')), () => void kit.programAsync(...p).catch(() => {})).then(() => void this.rareWaits.delete(p[0])));
    // (the whole piece program does not wait for its turn: the first drag needs it, for the pictures of what lies above the piece in hand. But where it is made for the first
    // time it takes 11 s, and the first picture of a card that does without it stood behind it: there it comes first of all that waits for that picture)
    const [whole, table] = rest.map((p) => {
      const big = p[0] === 'render-piece', make = (ahead = false): Promise<unknown> => Promise.all(ask([p], ahead && big ? 'alone' : ahead)).then(() => primed([p])).catch(() => {});
      return big && !anew ? make() : inTurn(p, make);
    });
    this.wholeWait = whole.then(() => {
      this.wholeWait = null;
      this.invalidate(); // (what a stand-in drew is drawn again)
    });
    this.tableWait = table.then(() => void (this.tableWait = null));
    const glueLater = glueWarm('later');
    for (const p of [this.sheetWait, this.cutWait, this.wholeWait, this.tableWait, ...(this.glue.stillFor?.(null) ?? [])]) void p?.then(() => this.laterCame?.());
    this.warming = Promise.all([this.firstWarm, this.wholeWait, this.tableWait, surfaces, glueLater])
      .catch((e: unknown) => console.error('[renderer] warm-up priming failed', e))
      .then(() => {
        this.warmDone = true;
        this.warmUpMs = performance.now() - t0;
        times.idle = Math.round(this.warmUpMs);
        if (stamp) noteMade(stamp);
        this.invalidate();
        if (LEAN_PIECE) setTimeout(() => this.prefetchFullPiece(), PIECE_FULL_PREFETCH_MS);
        console.info(`[renderer] shaders ready in ${Math.round(this.warmUpMs)} ms`, JSON.stringify(times));
        // [A7] [A8] (CP-10) the idle programs compile only when wanted: the Render tab opened before the warm-up ended
        if (this.prefetchWanted) this.prefetchCapturePrograms(this.prefetchWanted === 'ahead');
      });
    return this.warming;
  }

  /**
   * What `project` cannot be drawn without and what is still being made after the start (none: it can be drawn). Its tape and glue would
   * be left out for now (GluePass, PassContext.lack), but a card that is opened is shown whole.
   */
  stillFor(project: Project, beside: readonly Layer[] = [], S = 0): Promise<unknown>[] {
    if (this.warmDone || !this.warming || this.constructor !== Renderer) return [];
    const need = this.askStandIns(project, beside), sheet = this.sheetFor(project, beside, S);
    if (need === 'whole' || sheetNeeds(project) === null) this.steps?.want((n) => n === 'render-piece');
    const pieces = need === 'whole' ? [this.wholeOr(undefined)] : [...need].map((tool) => this.wholeOr(tool === 'knife' ? this.ownWaits.get(KNIFE_PIECE) : this.cutWait));
    const rare = this.rareWaits.size ? rareFor(project, beside) : [];
    if (rare.length) this.steps?.want((n) => rare.includes(n));
    return [
      ...(sheet ? [sheet] : []),
      ...rare.flatMap((n) => this.rareWaits.get(n) ?? []),
      ...pieces.filter((w) => w !== null),
      ...(this.glue.stillFor?.(project, beside) ?? []),
      ...(project.layers.some((l) => l.kind === 'glitter') && !this.glitterThere ? [this.primeGlitter()] : []),
    ];
  }
  /** A card was opened: what it is drawn with is begun now, if it still waited for its turn (stillFor). */
  wantFor(project: Project, beside: readonly Layer[] = []): void {
    if (this.wholeWait) this.askStandIns(project, beside); // (the wrinkled sheet and the craft knife have theirs only where they are needed)
    if (!this.steps?.left) return;
    this.steps.hold();
    this.stillFor(project, beside);
  }
  /** Does this start make its programs for the first time? Then it is worth a while to say early which card may come (expect). */
  makesPrograms(): boolean {
    return !!this.kit.atATime && !!this.steps?.left;
  }
  /** A card that is asked about ("Restore it?"): what it is drawn with is made while the question stands. */
  expect(project: Project, beside: readonly Layer[] = []): void {
    if (this.makesPrograms()) this.wantFor(project, beside);
    else this.rareSoon(project, beside);
  }
  /**
   * At a later start: the small programs that this card is drawn with and no start makes (rarePrograms.ts) are begun beside the page, and its first picture waits for them (sheetFor).
   * Made at the draw that needs them the page stood still: 0.12 s on a graphics card for the marks where something was peeled off, once a card was there so soon that they were not.
   */
  private rareSoon(project: Project, beside: readonly Layer[] = []): void {
    if (this.kit.software || this.kit.atATime) return;
    const names = rareFor(project, beside);
    for (const p of names.length ? RARE_PROGRAMS : []) {
      const n = p[0];
      if (!names.includes(n) || this.rareWaits.has(n) || this.kit.isReady(...p)) continue;
      // (should it take long after all, the draw makes it)
      const wait = Promise.race([this.kit.programAsync(...p).catch(() => {}), new Promise((done) => setTimeout(done, RARE_WAIT_MS))]).then(() => void (this.rareWaits.get(n) === wait && this.rareWaits.delete(n)));
      this.rareWaits.set(n, wait);
    }
  }
  /** The tape or the glue was taken in hand: its programs are begun now. */
  wantTool(tool: 'tape' | 'glue'): void {
    this.steps?.want((n) => n.startsWith(tool === 'tape' ? 'glue-tape-' : 'glue-surface-'));
  }
  /** Somebody waits for every program (a file, the Render tab): those that wait for their turn are begun now. Null: none does. */
  hurry(): Promise<void> | null {
    return this.steps?.left ? this.steps.all() : null;
  }
  /**
   * A card was opened: the marks where something was peeled off, its glue and the bend of its sheet are made while its pieces are cut, and
   * not all in the first picture (they took a sixth of a second of it).
   */
  foresee(project: Project, beside: readonly Layer[] = []): void {
    if (this.constructor !== Renderer) return;
    const mm = 25.4 / project.canvas.dpi;
    if (this.kit.software && project.peels?.length) peelsSoon(this.kit);
    this.rareSoon(project, beside);
    if (project.peels?.length) foreseeMarks(project.peels, undefined, project.canvas.widthPx * mm, project.canvas.heightPx * mm);
    this.glue.foresee?.(project);
    this.sheetSoon.foresee(project, renderedCapture(project).mode === 'scanner');
    const rig = computeLight(project, { cardThickMm: 0.3 }).rig!;
    this.room = rig.classic || rig.envId === 'plain' ? null : rig.envId;
    this.roomSoon();
  }
  /** The room round the card that was opened: its light is read back before a picture waits for it, once the program is there that draws it. */
  private room: EnvironmentId | null = null;
  private roomSoon(): void {
    const [n, vs, fs] = PROG['render-env-bake'] as Source;
    if (this.room && this.kit.software !== 'per draw' && this.kit.isReady(n, vs, fs)) this.env.ahead(this.room);
  }
  takesTurns(): boolean {
    return !!this.steps?.left;
  }
  /** The table under this card, or what the card's own sheet is drawn with, if it is not there yet: then no picture can be made at all. */
  sheetFor(project: Project, beside: readonly Layer[] = [], S = 0): Promise<unknown> | null {
    if (this.rareWaits.size && !this.kit.atATime && this.constructor === Renderer) {
      const own = rareFor(project, beside).flatMap((n) => this.rareWaits.get(n) ?? []);
      if (own.length) return Promise.all(own);
    }
    if (this.warmDone || !this.warming || this.constructor !== Renderer) return null;
    const table = this.tableWait && (layoutOf(project).surround === 'table' || hasHoles(project.burn));
    // (begun at once, not when those of every card are there)
    if (table) this.steps?.want((n) => n === 'render-table');
    // (what every card needs; one with nothing on it far less)
    if (!this.firstDone) {
      const bare = this.bareWarm && bareCard(project, beside, S);
      if (!bare) return this.firstWarm;
      if (!this.bareDone) return this.bareWarm;
    }
    if (table) return this.tableWait;
    const need = sheetNeeds(project);
    const own = ownSheet(project);
    if (own && !this.ownWaits.has(own)) this.steps?.want((n) => n === 'render-piece');
    return this.wholeOr(need === 'blank' ? this.sheetWait : own ? this.ownWaits.get(own) : undefined);
  }
  /** A stand-in that is made only for a card that needs it: every other start would be the slower for it. */
  private ownStandIn(s: SmallPiece): void {
    if (this.ownWaits.has(s) || !this.wholeWait || !this.askOwn) return;
    const wait = this.askOwn(s).then(() => void this.ownWaits.set(s, null));
    this.ownWaits.set(s, wait);
    void wait.then(() => this.laterCame?.());
  }
  /** This card is on its way to the screen: those that only it needs are begun. None where a piece on it waits for the whole program anyway. */
  private askStandIns(project: Project, beside: readonly Layer[]): ReturnType<typeof piecesNeed> {
    const need = piecesNeed(project, beside);
    // (there is a card, and now it is known whether it needs scissors; one that is still empty says nothing)
    if (need !== 'whole') need.has('scissors') ? this.cutNow?.() : project.layers.length && this.cutLater?.();
    if (need !== 'whole') {
      const sheet = ownSheet(project);
      // (one whose edge is seen has the whole program from the disk at a later start, and that is made there as it always was)
      if (sheet && (layoutOf(project).surround === 'none' || this.kit.atATime)) this.ownStandIn(sheet);
      if (need.has('knife')) this.ownStandIn(KNIFE_PIECE);
    }
    return need;
  }
  /** What is still to be waited for: the whole piece program or a stand-in, whichever comes first (`standIn` null: it is there; undefined: none fits). */
  private wholeOr(standIn: Promise<void> | null | undefined): Promise<void> | null {
    if (!this.wholeWait || (standIn === null && this.bridge)) return null;
    return standIn ? Promise.race([standIn, this.wholeWait]) : this.wholeWait;
  }
  /** The picture on screen may be a stand-in's, a step of 255 off here and there: nothing is to be kept of it. */
  standsIn(): boolean {
    return this.bridge !== null;
  }
  /** What sheets are drawn with: the whole piece program. While that is still being made, the picture on screen takes stand-ins. */
  private pieceProgram(): Program {
    const b = this.bridge;
    if (b?.over) {
      b.settle(); // (every value set so far goes over to it)
      this.bridge = null;
    }
    return this.bridge && this.onScreen && !this.warmDone ? this.bridge : this.prog('render-piece');
  }
  /** Right before a sheet is drawn: false = it cannot be drawn yet. What a stand-in draws is drawn again when the whole program is there. */
  private canDraw(p: Program, layer?: string): boolean {
    if (!(p instanceof PieceBridge)) return true;
    const wait = p.settle();
    if (p.over) return true;
    const whole = this.wholeWait ?? this.kit.programAsync(...(PROG['render-piece'] as Source)).then(() => {});
    this.lack("the shader 'render-piece'", whole, layer === undefined ? undefined : [layer]);
    if (!wait) return true;
    this.leftOut = true;
    if (!this.askedFor.has(wait)) {
      this.askedFor.add(wait);
      const come = (): void => this.laterCame?.();
      void wait.then(come, come);
    }
    return false;
  }
  private readonly askedFor = new WeakSet<Promise<unknown>>();
  /** Resolves when the card can be drawn: what every card needs, and what this one does (asked again each time: it may be another by then). */
  async warmFor(card: () => { project: Project; beside: readonly Layer[]; S?: number } | null): Promise<void> {
    // (the other modes draw with programs of their own, asked for when all of these are there)
    if (this.constructor !== Renderer) return this.warmUp();
    void this.warmUp();
    const need = (): Promise<unknown>[] => {
      const c = card();
      if (c) return this.stillFor(c.project, c.beside, c.S);
      // (begun before there is a card (engine/early.ts): asked again when the least that any card needs is there)
      return this.firstDone ? [] : [this.bareWarm && !this.bareDone ? this.bareWarm : this.firstWarm!];
    };
    const now = card();
    if (this.steps) need(); // (its own are begun beside those of every card)
    else if (now) this.askStandIns(now.project, now.beside);
    for (;;) {
      const wait = need();
      if (!wait.length) break;
      await Promise.allSettled(wait);
    }
    this.steps?.begin();
  }
  /** Is tape, or glue, still being made after the start? 'piece': something in the picture on screen is left out until it can be drawn. */
  coming(): ('tape' | 'glue' | 'piece')[] {
    return [...(this.glue.coming?.() ?? []), ...(this.leftOut && this.bridge ? (['piece'] as const) : [])];
  }
  private glitterThere = false;

  /** The glitter program is compiled and primed at the first use of the glitter tool, not in every card's warm-up (glitter-startup-cost). */
  primeGlitter(): Promise<void> {
    const p = this.glue.primeGlitter?.();
    const there = (): void => {
      this.glitterThere = true;
      this.invalidate();
    };
    return p ? p.then(there) : Promise.resolve(there());
  }

  /**
   * [A7] [A8] (CP-10, contracts.ts) The Render tab opened: start compiling the idle capture programs in the driver's
   * compile threads, so the gallery tiles stop "Preparing...". Before the warm-up ends it is remembered. `ahead`: the
   * tab is only made ready behind the others, and nobody waits (a mode needing one compiles it on first use: idleReady).
   */
  prefetchCapturePrograms(ahead = false): void {
    if (!this.warmDone) {
      if (this.prefetchWanted !== 'now') this.prefetchWanted = ahead ? 'ahead' : 'now';
      if (!ahead && this.firstDone) void this.hurry();
      return;
    }
    this.prefetchWanted = false;
    for (const [n] of CAPTURE_IDLE_PROGRAMS_SRC) if (!this.kit.gl.isContextLost()) this.compileIdle(n, ahead);
  }

  /** [A7] [A8] Starts compiling an idle program (non-blocking); its readiness is reported to CAPTURE_CAPS. */
  protected compileIdle(name: string, ahead = false): void {
    const [n, vs, fs] = IDLE_PROG[name];
    if (this.kit.isReady(n, vs, fs)) {
      setIdleProgramReady(n);
      return;
    }
    if (this.idlePending.has(n)) {
      if (!ahead) void this.kit.programAsync(n, vs, fs); // (now somebody waits for it)
      return;
    }
    this.idlePending.add(n);
    const t0 = performance.now();
    this.kit.programAsync(n, vs, fs, ahead).then(
      () => {
        this.idleCompileMs[n] = Math.round(performance.now() - t0);
        this.idlePending.delete(n);
        setIdleProgramReady(n);
      },
      (e: unknown) => {
        this.idlePending.delete(n);
        console.error(`[renderer] ${e instanceof Error ? e.message.split('\n')[0] : e}`, e);
      },
    );
  }

  /** True when every named idle program is compiled; otherwise starts the missing ones (viewport: never blocks). */
  protected idleReady(names: readonly string[]): boolean {
    let all = true;
    for (const name of names) {
      const [n, vs, fs] = IDLE_PROG[name];
      if (this.kit.isReady(n, vs, fs)) setIdleProgramReady(n);
      else {
        all = false;
        this.compileIdle(n);
      }
    }
    return all;
  }

  /** An idle program, compiled synchronously if needed (exports wait for every program they need). */
  protected idleProg(name: string): Program {
    const [n, vs, fs] = IDLE_PROG[name];
    const p = this.kit.program(n, vs, fs);
    setIdleProgramReady(n);
    return p;
  }

  /** One 1x1 draw with each of these programs (first-draw driver work happens now). */
  private prime(list: readonly Source[]): void {
    const kit = this.kit;
    const gl = kit.gl;
    const tex = kit.texture({ width: 1, height: 1 });
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.viewport(0, 0, 1, 1);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.cache.dummyTex());
    for (const [n, vs, fs] of list) {
      if (!kit.isReady(n, vs, fs)) continue;
      gl.useProgram(kit.program(n, vs, fs).program);
      kit.drawQuad();
    }
    gl.useProgram(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
  }

  /** True when what every card needs is there (render() draws the real image). */
  get ready(): boolean {
    return !this.warming || this.warmDone || ((this.firstDone || this.bareDone) && this.constructor === Renderer && (!this.wholeWait || this.bridge !== null));
  }

  /**
   * The piece program for one draw: the lean one (the first-frame program) unless the sheet needs a feature it leaves out (print
   * modes 3-7, a printed back side, glitter sparkle, a transmitting sheet, clear film), then the full one (piecePathNeedsFull).
   * The full program is normally already compiled by the background prefetch. If it is not: with deferFullPiece (the app) the
   * lean one draws the sheet for now, without the feature, and the compile runs in the background (pieceWait says when to draw
   * again; nothing on the main thread ever waits for it); without (tests, harness) kit.program() compiles it now.
   */
  protected pieceFor(paper: PaperType, print: Exclude<PrintModeId, 'auto'>, transmit: boolean, lean: Program, clear = false, layer?: string): Program {
    if (!LEAN_PIECE) return lean;
    const need = piecePathNeedsFull({ printId: PRINT_ID[print], backPrint: getPaperSurface(paper.id).backPrint, sparkle: paper.sparkle ?? 0, transmit, clear });
    if (!need) return lean;
    if (!this.deferFullPiece || this.kit.isReady(...PIECE_FULL)) return this.kit.program(...PIECE_FULL);
    if (this.fullPieceFailed) {
      // (it will not come: a file says so by its name, and the picture is as finished as it gets)
      this.lacks.set(`the shader '${PIECE_FULL[0]}'`, null);
      return lean;
    }
    this.standInDrawn = true;
    this.fullPieceWait ??= this.kit.programAsync(...PIECE_FULL).then(
      () => {
        this.fullPieceWait = null;
        this.invalidate();
      },
      (e: unknown) => {
        this.fullPieceWait = null;
        this.fullPieceFailed = true;
        if (!this.kit.gl.isContextLost()) console.error('[renderer] full piece program', e);
      },
    );
    this.lack(`the shader '${PIECE_FULL[0]}'`, this.fullPieceWait, layer === undefined ? undefined : [layer]);
    return lean;
  }

  /** Draw with the lean piece program while the full one compiles, instead of waiting for it (the Engine sets this). */
  deferFullPiece = false;
  /**
   * Draw the card's own outline, never an older one of the same size while a newer is made (CardTearTex.of `later`): for a draw of
   * another page than the last (the 3D card's marks films, three/render/flat.ts), which would take that page's outline.
   */
  protected outlineNow = false;
  /** Set by a draw that did without something still on its way, such as the full piece program (an export then waits and draws again). */
  missedFullPiece = false;
  /** What that was, by name (render/onItsWay.ts: a file and the gates ask there whether a picture is finished). */
  readonly lacks: Lacks = new Map();
  /** All of it that has not come yet, of whichever picture. */
  private readonly awaited = new Set<Promise<unknown>>();
  awaits(): boolean {
    return this.awaited.size > 0;
  }
  protected lack(what: string, until: Promise<unknown>, layers?: readonly string[]): void {
    this.missedFullPiece = true;
    this.lackCount++;
    if (this.onScreen && /'glue-(tape|surface)-/.test(what)) this.leftOut = true;
    if (!this.awaited.has(until)) {
      const come = (): void => void this.awaited.delete(until);
      this.awaited.add(until);
      void until.then(come, come);
    }
    if (layers) {
      const it = { come: false }, here = (): void => void (it.come = true);
      this.lackNamed++;
      for (const id of layers) this.lackOf.set(id, it);
      void until.then(here, here);
    }
    this.lacks.set(what, until);
  }
  private fullPieceWait: Promise<void> | null = null;
  private fullPieceFailed = false;
  /** The new torn edge of the card that a draw did without (cardTearTex.ts). */
  private tearWait: Promise<void> | null = null;
  /** What fire left on the card, being painted by a worker (burnCard.ts). */
  private burnWait: Promise<void> | null = null;
  /** What fire means beyond the card's edge, being worked out by one (beyondThere). */
  private beyondWait: Promise<void> | null = null;

  /** The picture on screen holds a lean stand-in (cleared whenever the view's scene is drawn again). */
  private standInDrawn = false;

  /** True while something in the picture on screen is waiting for the full piece program. */
  pieceStandIn(): boolean {
    return this.standInDrawn && this.fullPieceWait !== null;
  }

  /** What draws are waiting for (a compile, the torn edge, a burn), or null. It resolves when the next frame will have it. */
  pieceWait(): Promise<void> | null {
    // (the burn first: it comes soon, and the frame drawn then asks for the next)
    return this.beyondWait ?? this.burnWait ?? this.fullPieceWait ?? this.tearWait ?? this.lookWait ?? null;
  }

  private lookWait: Promise<void> | null = null;
  private lookFailed = false;
  /** Is the screen look's program there? If not it is started, and the view draws the card without the look until then: never a stop. */
  private lookSoon(name: string): boolean {
    const [n, vs, fs] = IDLE_PROG[name];
    if (this.kit.isReady(n, vs, fs)) return true;
    if (!this.lookFailed)
      this.lookWait ??= this.kit.programAsync(n, vs, fs).then(
        () => void (this.lookWait = null),
        (e: unknown) => {
          this.lookWait = null;
          this.lookFailed = true;
          if (!this.kit.gl.isContextLost()) console.error('[renderer] screen look', e);
        },
      );
    return false;
  }

  /** Starts the full piece program's compile in the driver's worker threads (non-blocking), a little after the first frame. */
  protected prefetchFullPiece(): void {
    if (!LEAN_PIECE || this.kit.gl.isContextLost() || this.kit.isReady(...PIECE_FULL)) return;
    this.kit.programAsync(...PIECE_FULL, true).catch((e: unknown) => {
      // (a throw-away renderer, the making-of film's, may give its context back while this is still compiling)
      if (!this.kit.gl.isContextLost()) console.error('[renderer] full piece program', e);
    });
  }

  protected prog(name: string): Program {
    const [n, vs, fs] = PROG[name];
    return this.kit.program(n, vs, fs);
  }
  /** The same, waited for without blocking the page. */
  protected progSoon(name: string): Promise<Program> {
    return this.kit.programAsync(...(PROG[name] as [string, string, string]));
  }

  /** The sheet's fine structure: the shared tile, or the paper's own (three/material/paperTiles.ts), made when it is first drawn. */
  protected paperOf(id: PaperTypeId): WebGLTexture {
    const t = paperTile(id);
    if (!t) return this.paper();
    let tex = this.ownTiles.get(id);
    if (!tex) this.ownTiles.set(id, (tex = this.kit.texture({ width: t.n, height: t.n, data: standardTile(t), wrap: this.kit.gl.REPEAT, filter: this.kit.gl.LINEAR, mipmap: true })));
    return tex;
  }

  protected paper(): WebGLTexture {
    if (!this.paperTexture) this.paperTexture = bakePaperTexture(this.kit, this.noise);
    return this.paperTexture;
  }

  protected paper2(): WebGLTexture {
    if (!this.paperTexture2) this.paperTexture2 = bakeFormationTexture(this.kit, this.noise);
    return this.paperTexture2;
  }

  /** Foil's own relief, made when a foil sheet is first drawn. */
  private foilRelief(): WebGLTexture {
    return (this.foilTexture ??= this.kit.texture({ width: 1024, height: 1024, data: facetData(), wrap: this.kit.gl.REPEAT, filter: this.kit.gl.LINEAR, mipmap: true }));
  }

  protected crumple(): WebGLTexture {
    if (!this.crumpleTexture) this.crumpleTexture = bakeCrumpleTexture(this.kit, this.noise);
    return this.crumpleTexture;
  }

  protected wear(): WebGLTexture {
    if (!this.wearTexture) this.wearTexture = bakeWearTexture(this.kit, this.noise);
    return this.wearTexture;
  }

  // ------------------------------------------------------------------ targets
  protected makeFrame(w: number, h: number): Frame {
    const gl = this.kit.gl;
    const cf = this.floatTargets
      ? { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }
      : { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
    const acc = this.kit.target(w, h, [cf, cf]);
    const hread = this.kit.target(w, h, [cf]);
    const out = this.kit.target(w, h, [{ internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }]);
    const f: Frame = { w, h, acc, hw: this.heightOnly(acc), hread, out, used: 0 };
    this.liveFrames.add(f);
    this.acct.makeFrameCalls++;
    this.acct.maxSingle = Math.max(this.acct.maxSingle, this.frameBytes(f));
    this.noteMemory();
    return f;
  }

  /** The height of a scene as a target of its own. */
  private heightOnly(acc: RenderTarget): WebGLFramebuffer {
    const gl = this.kit.gl, hw = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, hw);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, acc.textures[1], 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return hw;
  }

  /** [W2] Bytes of a frame's targets: acc (2 x colour), hread (colour), out (RGBA8), + cread when it has one. */
  protected frameBytes(f: Frame): number {
    const c = this.floatTargets ? 8 : 4;
    return f.w * f.h * (3 * c + 4) + (f.cread ? f.w * f.h * c : 0);
  }

  /** [W2] Updates the peak of the accounting counter (called after every allocation). */
  protected noteMemory(): void {
    this.acct.peak = Math.max(this.acct.peak, this.gpuAccounting().steadyBytes);
  }

  /**
   * [W2] Gate G10's accounting counter (amendment Z5): what makeFrame, cread, the capture's 'lin' image and its glow
   * pyramid (and the native stage) hold now, the high-water mark and the largest single allocation since the last
   * gpuAccountingReset(), and the number of makeFrame calls.
   */
  gpuAccounting(): GpuAccounting {
    const by = { whole: 0, view: 0, other: 0, cread: 0, under: 0, lin: 0, glow: 0, native: 0, held: (this.heldAbove?.bytes() ?? 0) + this.heldKeep };
    const c = this.floatTargets ? 8 : 4;
    for (const f of this.partFrames) if (f.under) by.under += f.w * f.h * 2 * c;
    if (this.aside) by.other += this.aside.w * this.aside.h * (2 * c + 4);
    for (const f of this.liveFrames) {
      if (f.under) by.under += f.w * f.h * 2 * c;
      const b = f.w * f.h * (3 * c + 4);
      if (f === this.viewFrame) by.view += b;
      else if (this.frames.includes(f)) by.whole += b;
      else if (f === this.nativeBand) by.native += b;
      else by.other += b;
      if (f.cread) by.cread += f.w * f.h * c;
    }
    const ob = this.opticalStage?.bytes();
    by.lin = ob?.lin ?? 0;
    by.glow = (ob?.glow ?? 0) + (this.glowKept ? this.glowKept.width * this.glowKept.height * c : 0);
    by.native += this.nativeStage?.bytes() ?? 0;
    const steady = by.whole + by.view + by.other + by.cread + by.under + by.lin + by.glow + by.native + by.held;
    return { steadyBytes: steady, peakBytes: Math.max(this.acct.peak, steady), maxSingleBytes: Math.max(this.acct.maxSingle, ob?.maxSingle ?? 0), makeFrameCalls: this.acct.makeFrameCalls, byKind: by };
  }

  /** [W2] Restarts the peak, the largest single allocation and the makeFrame count of gpuAccounting(). */
  gpuAccountingReset(): void {
    this.acct = { peak: 0, maxSingle: 0, makeFrameCalls: 0 };
    this.acct.peak = this.gpuAccounting().steadyBytes;
  }

  protected frameFor(w: number, h: number): Frame {
    let f = this.frames.find((x) => x.w === w && x.h === h);
    if (!f) {
      // (in a drag a whole frame of another size is the frame grown under the hand: the frames of the sizes before are not drawn on again
      // before the hand lets go, nor the pictures of the held piece made for them. They go before the new one is made, not after)
      if (this.kit.hand() === 2) this.dropGrown();
      this.makeRoom(w * h);
      f = this.makeFrame(w, h);
    }
    // marked most recently used BEFORE evicting: a new frame must never be the one disposed
    for (const old of touchLru(this.frames, f, ++this.frameCounter, 2)) this.disposeFrame(old);
    if (f !== this.wholeNow) this.spareLater(f);
    return f;
  }

  /** A frame grown in a drag: the whole frames there were, and the held piece's pictures if they were made for one of them. */
  private dropGrown(): void {
    if (!this.frames.length) return;
    if (this.heldAt && this.frames.includes(this.heldAt.f)) (this.heldAbove?.forget('not ready'), (this.heldAt = null));
    for (const f of this.frames) this.disposeFrame(f);
    this.frames = [];
  }
  /** The whole frame of the zoom before stays for a zoom back; a while later it goes, where all together hold more than they may at rest. */
  private spareLater(now: Frame): void {
    this.wholeNow = now;
    if (this.spareTimer) clearTimeout(this.spareTimer);
    this.spareTimer = this.frames.length < 2 ? 0 : setTimeout(() => {
      this.spareTimer = 0;
      if (this.kit.gl.isContextLost() || this.gpuAccounting().steadyBytes <= AT_REST_MAX_BYTES) return;
      for (const f of this.frames) if (f !== this.wholeNow) this.disposeFrame(f);
      this.frames = this.frames.filter((f) => f === this.wholeNow);
    }, VIEW_FRAME_LINGER_MS + 100);
  }

  /**
   * A frame of so many pixels is about to be made. What is only kept for a while goes FIRST where the two together would be too much
   * (under.ts underRoom): the picture under a moved piece, then the frame of the other way of drawing (whole card / part of it). Where
   * there is room they stay, and a zoom to and fro across 100 % makes nothing anew.
   */
  private makeRoom(px: number): void {
    const bytes = px * (this.floatTargets ? 28 : 16), room = () => this.gpuAccounting().steadyBytes + bytes <= UNDER_MAX_BYTES;
    if (room()) return;
    this.freeKept();
    if (room()) return;
    if (this.inView) this.dropWhole();
    else {
      if (this.viewTimer) clearTimeout(this.viewTimer);
      this.viewTimer = 0;
      this.disposeViewFrame();
    }
  }

  /** The candle flame at this moment; pictures and prints use the steady one. */
  flame: Flame = STEADY;
  protected candlePass: CandlePass | null = null;

  /** One picture of the scene: what the render mode draws, then the windows and the candle over it (candle/pass.ts). */
  protected sceneAndCandle(input: RenderInput, reg: Region, f: Frame): SceneInfo {
    const info = this.drawScene(input, reg, f);
    if (layoutOf(input.project).surround === 'cut') {
      this.copyColor(f, [0, 0, f.w, f.h]);
      f.cover = (this.cutSheet ??= new CutSheet(this.kit)).split(f.acc, this.colorRead(f), f.cover, hexToRgb(input.project.background.color));
    } else if (f.cover) f.cover = (f.cover.dispose(), undefined);
    if (input.project.crease) return this.wavySceneAndCandle(input, reg, f, info);
    if (this.edgeWarp) this.edgeWarp = (this.edgeWarp.rest(), null);
    return this.candleOver(input, reg, f, info);
  }

  private cutSheet: CutSheet | null = null;

  /** The windows and the candle, over what the render mode drew. */
  private candleOver(input: RenderInput, reg: Region, f: Frame, info: SceneInfo): SceneInfo {
    const c = input.candle;
    const code = c ? candleCode() : null;
    if (c && code) {
      this.candlePass ??= new code.CandlePass({ kit: this.kit, cache: this.cache, float: this.floatTargets, noise: () => this.noise, picture: (i) => this.bgTexture(i.backgroundImage), creases: (p) => (this.creases ??= new CreasePass(this.kit, this.floatTargets)).sheet(p), burn: (p) => p.burn ? this.burnt((pass) => pass.mask(p.burn!, p.canvas.widthPx, p.canvas.heightPx, p.canvas.dpi / 25.4, !!getPaperType(p.background.paper.type).metallic, p, null)) : null, spill: (p) => p.spill ? (this.spillPass ??= new SpillCardPass(this.kit)).mask(p.spill, p.canvas.widthPx, p.canvas.heightPx, p.canvas.dpi / 25.4) : null,
        outline: (p, project, k) => void setTear(p.f('u_pxPerMm', project.canvas.dpi / 25.4), this.kit, project.background.shape ? this.tear : null, k, this.cache.dummyTex()) });
      if (this.bentCandle) [this.candlePass.bent, this.bentCandle] = [this.bentCandle, null];
      this.candlePass.after(input, c, reg, f, info.lightDir, this.flame);
      f.flame = this.flame;
    }
    if (!c?.lit) this.candlePass?.rest();
    return info;
  }

  /** The flame moved and nothing else did: only the light is drawn again. True = f.acc is new. */
  protected relight(input: RenderInput, reg: Region, f: Frame): boolean {
    if (!input.candle?.lit || !this.candlePass || f.flame === this.flame) return false;
    f.flame = this.flame;
    const wavy = input.project.crease ? wavyEdge(input.project) : null;
    if (wavy) this.candlePass.bent = this.bentIn(f) ? { edge: wavy.edge, tex: this.edges().back(wavy.edge) } : null;
    if (!this.candlePass.relight(input, input.candle, reg, f, this.flame)) return false;
    if (wavy && f.info) this.bend(wavy, input, reg, f, f.info);
    return true;
  }

  // ---- a crumpled card: its wavy outline (render/edgeWarp.ts)
  creasesSoon(): Promise<unknown> {
    return Promise.all([CreasePass.soon(this.kit), EdgeWarp.soon(this.kit)]);
  }
  cutSoon(): Promise<unknown> {
    return CutSheet.soon(this.kit);
  }
  private edges(): EdgeWarp {
    return (this.edgeWarp ??= new EdgeWarp(this.kit, this.floatTargets));
  }
  /** What this mode drew into f shows the paper near the edge where it really is. The Standard picture is flat and is moved afterwards. */
  protected bentIn(_f: Frame): boolean {
    return false;
  }
  private wavySceneAndCandle(input: RenderInput, reg: Region, f: Frame, info: SceneInfo): SceneInfo {
    const wavy = wavyEdge(input.project);
    const pass = wavy && this.bentIn(f) ? { edge: wavy.edge, tex: this.edges().back(wavy.edge) } : null;
    if (this.candlePass) this.candlePass.bent = pass;
    else this.bentCandle = pass;
    this.candleOver(input, reg, f, info);
    if (wavy) this.bend(wavy, input, reg, f, info);
    return info;
  }
  /** For a candle pass that is not made yet. */
  private bentCandle: CandlePass['bent'] = null;
  /** Something is around the card in the picture (a table; or nothing, see-through, for a card with a shape): the edge is made here, everything after this reads the wavy card. */
  private bend(wavy: NonNullable<ReturnType<typeof wavyEdge>>, input: RenderInput, reg: Region, f: Frame, info: SceneInfo): void {
    if (wavy.in !== 'scene' || this.bentIn(f)) return;
    const k = 25.4 / input.project.canvas.dpi;
    this.edges().scene(f.acc, wavy.edge, {
      mm: [reg.cx0 * k, reg.cy0 * k, ((reg.cx1 - reg.cx0) * k) / reg.w, ((reg.cy1 - reg.cy0) * k) / reg.h],
      light: info.lightDir,
      cast: layoutOf(input.project).surround === 'table' ? 0.42 * castShadowStrength(input.style.shadowStrength) : 0,
      holes: this.seenThrough(input),
      tear: (p) => setTear(p.f('u_pxPerMm', 1 / k), this.kit, this.tear, reg.scale, this.cache.dummyTex()),
      cover: f.cover,
    });
  }
  /** Where one looks through the card at what lies under it. */
  private seenThrough({ project: p, underImage }: RenderInput): WebGLTexture | null {
    if (!p.burn || underImage || !hasHoles(p.burn)) return null;
    return this.burnt((pass) => pass.mask(this.burnOf(p.burn!), p.canvas.widthPx, p.canvas.heightPx, p.canvas.dpi / 25.4, !!getPaperType(p.background.paper.type).metallic, p, this.tear?.tear.shaped ? this.tear.tear : null));
  }
  /** Something done with the card's own burn. Where it is not painted yet it is drawn without it, or as it was, and drawn again when it is there. */
  private burnt<T>(draw: (pass: BurnCardPass) => T): T {
    const pass = (this.burnPass ??= new BurnCardPass(this.kit));
    pass.later = this.burnLater();
    pass.former = !this.outlineNow;
    const made = draw(pass), wait = pass.wait;
    pass.wait = null;
    if (wait) {
      if (wait !== this.burnComes) {
        this.burnComes = wait;
        this.burnWait = wait.then(() => {
          if (this.burnComes === wait) this.burnComes = this.burnWait = null;
          this.invalidate();
        });
      }
      this.lack('what fire left on the card', this.burnWait!);
    }
    return made;
  }
  private burnComes: Promise<void> | null = null;
  /** What fire means beyond the edge, on its way, by the fire: the view and a file may each want one, and neither stops the other. */
  private readonly beyondComes = new Map<BurnMap, { key: string; wait: Promise<void>; stop: AbortController }>();
  private readonly beyondHere = new WeakSet<BurnMap>();
  /** Is it known what the fire means beyond the edge `o` (burntShape.ts)? If not a worker finds out, and the draw does without for now. */
  private beyondThere(fire: BurnMap, o: CardOutline): boolean {
    if (!this.burnLater() || this.beyondHere.has(fire) || knowsBeyond(fire, o)) return true;
    let c = this.beyondComes.get(fire);
    if (c?.key !== o.key) {
      c?.stop.abort();
      const stop = new AbortController(), wait = askFire<'beyond'>({ what: 'beyond', map: fire, outline: o }, { signal: stop.signal, priority: 2 }).then(
        (made) => keepBeyond(fire, o, made),
        (e: unknown) => {
          if (stop.signal.aborted) return;
          // (then the page does it, as it would without this)
          console.error('what fire left of the card could not be worked out beside the page', e);
          this.beyondHere.add(fire);
        },
      ).then(() => {
        if (this.beyondComes.get(fire)?.stop !== stop) return;
        this.beyondComes.delete(fire);
        this.beyondWait = this.beyondComes.values().next().value?.wait ?? null;
        this.invalidate();
      });
      this.beyondComes.set(fire, (c = { key: o.key, wait, stop }));
    }
    this.beyondWait = c.wait;
    this.lack('what fire left of the card', c.wait);
    return false;
  }
  /** May a draw do without what is still worked out of a burn? Not where its picture is kept (outlineNow). */
  protected burnLater(): boolean {
    return this.deferFullPiece && !this.outlineNow;
  }
  /** The card's burn: on a card with a shape its holes run on past the edge. null: that is being worked out. */
  private burnOf(burn: BurnMap): BurnMap | null {
    const fire = this.fireAt ? fireOf(burn) : undefined;
    if (!fire || !hasHoles(fire)) return burn;
    if (!this.beyondThere(fire, this.fireAt!)) return null;
    const past = pastTheEdge(fire, this.fireAt!);
    return burn.pokes ? withFire(burn, past) : past;
  }
  /** The pixels of a finished file: see-through beyond the edge when there is nothing around the card (engine/Engine.ts asks for that). */
  private cutPixels(input: RenderInput, px: { width: number; height: number; data: Uint8Array }, bent: boolean): typeof px {
    const wavy = input.project.crease ? wavyEdge(input.project) : null;
    if (wavy?.in === 'sheet') this.edges().file(wavy.edge, px, bent, this.seenThrough(input));
    return px;
  }

  protected disposeFrame(f: Frame): void {
    this.candlePass?.drop(f.acc);
    this.edgeWarp?.drop(f.acc);
    this.liveFrames.delete(f);
    this.kit.gl.deleteFramebuffer(f.hw);
    f.acc.dispose();
    f.hread.dispose();
    f.out.dispose();
    f.cread?.dispose();
    f.cread = undefined;
    f.cover?.dispose();
    f.cover = undefined;
    f.tents?.dispose();
    this.dropUnder(f);
    f.drawn = null;
  }

  // ---- what lies under the piece that is being moved (render/under.ts)
  /** The frame on screen, while its scene is drawn: only there parts are kept (exports, films and prepasses draw everything). */
  private keepIn: Frame | PartKept | null = null;
  /** The card the last scene showed, and how often it became another one: its outline, peel marks and burns are textures shared by all frames. */
  private cardNow: unknown[] = [];
  private cardCount = 0;
  /** The small frame of the glare close up, while a card is being changed. */
  private glowFrame: Frame | null = null;
  /** Things a draw did without: what was drawn meanwhile is not kept. */
  private lackCount = 0;
  /** ... and how many of them belong to some layers, and which: the rest of such a picture is right. */
  private lackNamed = 0;
  private lackOf = new Map<string, { come: boolean }>();
  /** Layers of hot glue that got another shape in this scene. */
  private shapedNow = new Map<string, Box[] | null>();
  /** Was the last scene on screen drawn from end to end? (Then another scale costs nothing more: Engine, one scale for a drag.) */
  drewWhole = true;
  private underTimer: ReturnType<typeof setTimeout> | 0 = 0;
  private underUsedAt = 0;
  /** A mode that draws the scene its own way keeps no parts of it. */
  protected keepsParts(): boolean {
    return true;
  }
  private sceneOnScreen(input: RenderInput, reg: Region, f: Frame): SceneInfo {
    this.onScreen = true;
    this.leftOut = false;
    try {
      return this.drawOnScreen(input, reg, f);
    } finally {
      this.onScreen = false;
      this.steps?.hold();
    }
  }
  private drawOnScreen(input: RenderInput, reg: Region, f: Frame): SceneInfo {
    const now = this.patches(input) ? this.heldNow(input, reg) : null, was = f.held, lacked = this.lackCount - this.lackNamed;
    f.held = null;
    this.lackOf = new Map();
    this.shapedNow.clear();
    // (the same place at the same size: what drapes over the card is kept where nothing under it changed)
    const same = now && was && was.at.w === reg.w && was.at.h === reg.h && sameKey(was.base, now.base), anew = new Set<number>();
    const pxPerMm = input.project.canvas.dpi / 25.4, again = same ? drawnAnew(was, now, () => this.glue.hotHeldBack?.({ project: input.project, layers: input.layers, pxPerMm }) ?? []) : new Set<string>();
    const boxes = same ? changedBoxes(was, now, pxPerMm, anew, again) : null;
    if (now) f.tents ??= new TentShelf(this.kit);
    if (now && boxes && was!.at.tileX === reg.tileX && was!.at.tileY === reg.tileY) f.tents!.keep(new Set(now.layers.filter((_, i) => !anew.has(i)).map((rl) => rl.layer.id)));
    else f.tents?.clear();
    this.tents = (now && f.tents) || null;
    let info = boxes ? this.patchScene(input, reg, f, was!, now!, boxes) : null;
    // (a strand of hot glue that a part only touched was given another shape there: the rest of it too)
    const done = [...(boxes ?? [])];
    for (let turn = 0; info && turn < 4; turn++) {
      const told = this.shapedNow, fresh = f.fresh, rest: Box[] = [];
      this.shapedNow = new Map();
      now!.layers.forEach((rl, i) => {
        const at = told.get(rl.layer.id);
        if (at === undefined || anew.has(i)) return;
        if (!at) (anew.add(i), rest.push(now!.boxes[i]));
        else rest.push(...at.filter((q) => !done.some((d) => holds(d, q))));
      });
      if (!rest.length) break;
      done.push(...rest);
      info = this.patchScene(input, reg, f, now!, now!, rest);
      if (info) f.fresh = [...(fresh ?? []), ...(f.fresh ?? [])];
    }
    const part = !!info;
    if (f !== this.glowFrame) this.drewWhole = !part;
    if (!info) {
      f.fresh = null;
      f.loose = false;
      this.keepIn = this.keepsParts() && !Renderer.debugFlags.drawAll ? f : null;
      // (close up most of a crowded card lies outside: nothing is set up for it)
      if (now) this.reaches = this.reachesInto(now.boxes, reg);
      try {
        info = this.sceneAndCandle(input, reg, f);
      } finally {
        this.keepIn = this.reaches = this.tents = null;
      }
    }
    this.tents = null;
    // (something of the whole card was still on its way: the next picture is drawn whole. Something of one layer: that layer is drawn again when it has come)
    if (now && this.lackCount - this.lackNamed === lacked) {
      const kept = part ? [...(was!.lacking ?? [])].filter(([id]) => !again.has(id) && !this.lackOf.has(id)) : [];
      f.held = { ...now, hot: this.hotNow(input), ...(kept.length || this.lackOf.size ? { lacking: new Map([...kept, ...this.lackOf]) } : {}) };
    }
    return info;
  }

  // ---- only what changed (render/influence.ts)
  /** The small picture that the lens glow close up is made of was mended near tape or glue (Frame.loose; its frame may be gone by then). */
  private glowLoose = false;
  /** The card at fit whose view glare is still to be made (viewGlow), so the first zoom past 1 does not stop for it; and its one timer. */
  private glowSoon: { input: RenderInput; info: SceneInfo } | null = null;
  private glowTimer = 0;
  /** How often it was (tests/zoom/glareahead.mjs). */
  glowAheadMade = 0;
  private partFrames: PartKept[] = [];
  private aside: Aside | null = null;
  private heldAbove: HeldAbove | null = null;
  /** While a scene on screen is drawn: where the drape of its tape is kept. */
  private tents: TentShelf | null = null;
  /** While a part of the card is drawn: does this layer reach it? */
  private reaches: ((i: number) => boolean) | null = null;

  /** Can the picture of this card be made in parts? Not where one thing runs through all of it: creases, a candle's light, the cut-out sheet, holes, a stain (one on a piece bends the paper round it too). */
  private patches(input: RenderInput): boolean {
    const p = input.project, flags = Renderer.debugFlags;
    // (see-through beside the card: in parts too, when only pieces stick out of a straight card; a shape or a torn edge is drawn whole)
    return this.constructor === Renderer && !flags.drawAll && !flags.noPatch && !p.crease && !p.burn && !hasSpill(p) && !input.candle && (layoutOf(p).surround !== 'cut' || (!p.background.shape && p.background.edge === 'clean'));
  }

  private heldNow(input: RenderInput, reg: Region): Held & { at: Region } {
    const p = input.project, pxPerMm = p.canvas.dpi / 25.4, cardThickMm = p.background.paper.thicknessMm ?? getPaperType(p.background.paper.type).thicknessMm;
    const base = this.sceneKey({ ...input, layers: [] }, reg.scale, 0).map((v) => (p.peels && v === p.peels ? undefined : v));
    // (what presses on a scanner's glass is as high as the highest paper)
    if (renderedCapture(p).mode === 'scanner') base.push(sceneMaxH(input, 0));
    const set: Setting = { pxPerMm, cardThickMm, shadowSoftness: input.style.shadowSoftness, shadow: this.sceneLight(input, cardThickMm).light.rig!.shadow, liftMm: (q) => 1.01 * LIFT_MM * maxLift(q.fields), skill: effectiveDefault(p, 'skill'), flakes: placesOf };
    const boxes = layerBoxes(input.layers, set);
    return { base, peels: p.peels, layers: input.layers, boxes, solids: solidBoxes(input.layers, boxes, pxPerMm), slants: layerSlants(input.layers, set), carries: groundCarries(input.layers, boxes, set), hot: this.hotNow(input), at: { ...reg } };
  }
  private hotNow(input: RenderInput): HotState {
    return hotState(input.layers.filter((rl) => rl.layer.kind === 'glue' && rl.layer.glue === 'hot-glue').map((rl) => rl.layer.id));
  }

  /** How far (target px) the scene looks round a pixel, and the capture after it (renderView's apron, in its two parts). */
  private looksRound(input: RenderInput, scale: number): { scene: number; capture: number } {
    const p = input.project, k = p.canvas.dpi / 25.4, fr = layoutOf(p).frameRect;
    // (each see-through sheet blurs what lies under it, also what the one below it has blurred)
    let sheets = 0;
    for (const rl of input.layers) for (const q of rl.built?.pieces ?? []) if (!q.ink && sheetOptics(q.paper, q.look.paper, resolvePrintMode(q.look.paper, q.paper)).blur) sheets++;
    return {
      scene: viewApron(0, sheets > 0, SCENE_REACH_MM, this.stagesReachMm(input), k)(scale) + Math.ceil(Math.min(3, Math.max(0, sheets - 1)) * SCENE_REACH_MM * k * scale),
      capture: viewApron(regionReachMm(renderedCapture(p), fr[2] - fr[0], k, true), false, 0, 0, k)(scale),
    };
  }

  /** f holds the scene `was`: what is different now is drawn into it, part by part. Null: that would be no less work. */
  private patchScene(input: RenderInput, reg: Region, f: Frame, was: Held & { at: Region }, now: Held, boxes: readonly Box[]): SceneInfo | null {
    const at = was.at, tents = f.tents!;
    const reach = this.looksRound(input, reg.scale), kx = reg.w / (reg.cx1 - reg.cx0), ky = reg.h / (reg.cy1 - reg.cy0);
    // the same card seen a little further on: what both pictures have is moved, the strip that came into view is drawn
    const dx = at.tileX - reg.tileX, dy = at.tileY - reg.tileY;
    // (see-through beside the card: where the paper ends is kept beside the picture, moved along with it and split again where drawn)
    const open = layoutOf(input.project).surround === 'cut';
    if (open && !f.cover) return null;
    let move: ReturnType<typeof shifted> = null;
    if (dx || dy) {
      const e = reach.scene + reach.capture;
      move = shifted(reg, dx, dy, [at.tileX > 0 ? e : 0, at.tileY > 0 ? e : 0, at.tileX + at.w < at.fullW ? e : 0, at.tileY + at.h < at.fullH ? e : 0]);
      if (!move) return null;
    }
    const todo = patchRects(boxes, { scale: kx, dx: -reg.cx0 * kx, dy: -reg.cy0 * kx }, reg, reach.scene, PATCH_MOST, move?.strips, ...this.tapeOf(now, tents), farLooks(now, input.project.canvas.dpi / 25.4));
    if (!todo || (move && !todo.length)) return null;
    const unsteady = unsteadyBoxes(now).map((b): Box => [(b[0] - reg.cx0) * kx, (b[1] - reg.cy0) * kx, (b[2] - reg.cx0) * kx, (b[3] - reg.cy0) * kx]);
    if (unsteady.length && todo.some((t) => t.puts.some((put) => unsteady.some((b) => meets(b, put))))) return null;
    // (what lies under the piece stays kept for the next picture that has to be drawn whole)
    if (f.under && f.drawn && f.under.at <= sameBelow(f.drawn.layers, input.layers)) f.drawn = { ...f.drawn, layers: input.layers };
    else (this.dropUnder(f), (f.drawn = null));
    if (move) this.moveIn(f, move.have, dx, dy, this.asideFor(todo[0].draw[2] - todo[0].draw[0], todo[0].draw[3] - todo[0].draw[1]));
    let info: SceneInfo | null = null;
    for (const { puts, draw: [x0, y0, x1, y1] } of todo) {
      const w = x1 - x0, h = y1 - y0, alike = todo.filter((t) => t.draw[2] - t.draw[0] === w && t.draw[3] - t.draw[1] === h).length;
      const part = this.partKept(w, h, `${reg.scale}|${reg.tileX + x0},${reg.tileY + y0}`, alike);
      const sub: Region = { ...reg, cx0: reg.cx0 + x0 / kx, cy0: reg.cy0 + y0 / ky, cx1: reg.cx0 + x1 / kx, cy1: reg.cy0 + y1 / ky, w, h };
      // (what is drawn round the places that change, only for them to look at, is put back as it was)
      const cut: Box = [x0, y0, x1, y1], round = besides(cut, puts), aside = round.length ? this.asideFor(w, h) : null;
      const inPart = (b: Box): Box => [b[0] - x0, b[1] - y0, b[2] - x0, b[3] - y0];
      if (aside) for (const b of round) this.putIn(f, aside, b, inPart(b), false);
      this.reaches = this.reachesInto(now.boxes, sub);
      tents.reading = true;
      tents.whole = (id) => now.layers.every((rl, i) => {
        const b = now.boxes[i];
        if (rl.layer.id !== id) return true;
        return Math.max(0, (b[0] - reg.cx0) * kx - 4) >= x0 && Math.max(0, (b[1] - reg.cy0) * ky - 4) >= y0 && Math.min(reg.w, (b[2] - reg.cx0) * kx + 4) <= x1 && Math.min(reg.h, (b[3] - reg.cy0) * ky + 4) <= y1;
      });
      // (in a drag the same part comes again and again: only the moved piece and what lies over it is drawn then)
      this.keepIn = this.keepsParts() ? part : null;
      try {
        info = throughWindow(this.kit.gl, cut, f.w, f.h, () => this.drawScene(input, { ...reg, part: true, cut }, f, part));
      } finally {
        this.keepIn = this.reaches = null;
        tents.reading = false;
        tents.whole = () => true;
      }
      if (aside) for (const b of round) this.putIn(aside, f, inPart(b), b, false);
      // (what was drawn again is split as the whole picture was: its colour, and where the paper ends. All copies first: the boxes may
      // lie over each other, and a place read after it was split would count as paper)
      if (open) {
        for (const b of puts) this.copyColor(f, b);
        for (const b of puts) (this.cutSheet ??= new CutSheet(this.kit)).split(f.acc, this.colorRead(f), f.cover, hexToRgb(input.project.background.color), b);
      }
    }
    // (each layer at a torn edge gives the whole rim back, which can move a last bit all along it: a part does that for fewer layers)
    f.loose ||= this.holdCorner !== NO_RIM || now.layers.some((rl, i) => {
      const b = now.boxes[i], q: Box = [(b[0] - reg.cx0) * kx, (b[1] - reg.cy0) * ky, (b[2] - reg.cx0) * kx, (b[3] - reg.cy0) * ky];
      return ['tape', 'glue', 'glitter'].includes(rl.layer.kind) && todo.some((t) => t.puts.some((put) => meets(q, put)));
    });
    // (what the capture makes again: a row of boxes that touch is one piece of work there)
    f.fresh = todo.map((t) => t.puts.reduce(join));
    if (todo.length || move) this.restUnder();
    return info ?? this.infoOf(input);
  }

  /** Are pictures of a held piece made here? Not in 3D paper, which moves the sheets themselves (ThreeRenderer.heldScene) and never lays them over. */
  protected holdsPictures(): boolean {
    return true;
  }
  /** A held piece: what lies above it as one picture, laid over every picture of the drag (render/heldAbove.ts, a trial). */
  private heldFor(input: RenderInput, r: Region, f: Frame, draft: boolean, whole = 0): HeldAbove {
    const ha = (this.heldAbove ??= new HeldAbove(this.kit));
    this.heldInput = input;
    if (this.heldAt?.f !== f || this.heldAt.r !== r) this.heldAt = { f, r, whole };
    ha.begin(f, this.heldBase(input, r), f.held?.layers ?? null, input.layers, draft && this.patches(input), seeThrough, input);
    // (at rest with a piece picked: its pictures are made, or made anew where it now lies)
    if (!ha.use && !draft && picked().length) this.heldSoon();
    return ha;
  }
  /**
   * The frame the pictures of a held piece are for, and its region: the view frame (zoomed in, renderView), or the whole frame with the whole
   * card in view (render; `whole` the scale it was asked at, which a drag keeps while its pictures are laid over).
   */
  private heldAt: { f: Frame; r: Region; whole: number } | null = null;
  /**
   * Whether a frame that grows now keeps the grid of the frame at rest (render): a hand at work. Null: never (3D paper keeps it; the
   * Standard view's pictures stay as they are).
   */
  protected holdsGrid(): boolean | null {
    return null;
  }
  /** The frame at rest and its grid, for that (render). */
  private restGrid: (Grid & { sq: number; W: number; H: number; imageRect: readonly number[] }) | null = null;
  /** Is the last picture this frame's? (the pictures are made, and laid over, only on the frame that is on the screen) */
  private heldShown(f: Frame): boolean {
    return this.lastResult?.texture === f.out.textures[0];
  }
  private heldBase(input: RenderInput, r: Region): unknown[] {
    // (a piece lifted off its glue leaves a peel when the drag begins: what lies above keeps what it had while the hand moves)
    return [...this.sceneKey({ ...input, project: { ...input.project, peels: undefined }, layers: [] }, r.scale, 0), r.cx0, r.cy0, r.cx1, r.cy1, r.tileX, r.tileY, r.w, r.h];
  }
  /** After a picture of the drag: laid over, it is drawn exactly at rest; drawn the exact way, a strip of the pictures may be made beside it. */
  private heldAfter(input: RenderInput, r: Region, f: Frame, ha: HeldAbove, draft: boolean): void {
    // (made at the press: not again with the first picture; the first picture after a press that made nothing, as the piece reached past
    // the frame, is drawn as before with nothing more. Every picture after that may make them)
    const made = this.heldMade || this.heldPast;
    this.heldMade = this.heldPast = false;
    if (ha.use) return void (f.loose = true);
    // (no strip beside the pictures of a drag or a glide: in a drag what is left of them is made at once as soon as nothing is pending, else
    // the drag goes as it went before)
    if (draft) return void (!made && this.kit.hand() === 2 && this.heldAllNow(true));
    if (!this.holdsPictures()) return;
    const box = ha.nextStrip(f.w, f.h);
    if (box) this.heldStrip(input, r, f, ha, box);
  }
  /** A strip of the pictures: the scene drawn there twice, what lies above onto 0 and onto 1 (Renderer.drawScene), and the frame put back. */
  private heldStrip(input: RenderInput, r: Region, f: Frame, ha: HeldAbove, kept: Box, exact = false): void {
    // (drawn as far round the strip as the scene looks round a pixel: what reads round it sees what lies there, and only the strip is kept)
    const m = (this.heldApron ??= { scale: r.scale, px: this.looksRound(input, r.scale).scene }).scale === r.scale ? this.heldApron.px : (this.heldApron = { scale: r.scale, px: this.looksRound(input, r.scale).scene }).px;
    const box: Box = [Math.max(0, kept[0] - m), Math.max(0, kept[1] - m), Math.min(f.w, kept[2] + m), Math.min(f.h, kept[3] + m)];
    // (the whole frame at once: nothing is put aside, the frame's scene is put together again from the pictures afterwards. `exact`: it is put
    // aside, as no picture may follow that would draw the frame exactly again, and a frame that is not exact makes none for the next piece)
    const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, all = !exact && w === f.w && h === f.h && ha.canLay(), aside = all ? null : this.asideFor(w, h), here: Box = [0, 0, w, h];
    const kx = r.w / (r.cx1 - r.cx0), ky = r.h / (r.cy1 - r.cy0);
    // (only the layers that reach into the strip: below it too, for the heights what lies above stands on)
    const near = f.held ? this.reachesInto(f.held.boxes, { ...r, cx0: r.cx0 + x0 / kx, cy0: r.cy0 + y0 / ky, cx1: r.cx0 + x1 / kx, cy1: r.cy0 + y1 / ky, w, h }) : null;
    // (the scene under the piece is drawn once: kept where the piece begins, the second picture is drawn on from there; only its heights,
    // as the colour there is cleared again. Never above hot glue (render/under.ts): the rise of what lies on it is known only from drawing it)
    const lo0 = ha.making!.lo >= 0 ? ha.making!.lo : ha.making!.from, lo = cutBelow(input.layers, lo0), gl = this.kit.gl, c = this.floatTargets ? 8 : 4;
    const cf = this.floatTargets ? { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT } : { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
    const cw = lo === lo0 ? 1 : w, ch = lo === lo0 ? 1 : h;
    const under: PartKept = { w, h, used: 0, at: 'held', under: { at: -1, colour: this.kit.target(cw, ch, [cf]), height: this.kit.target(w, h, [cf]), tape: null, card: null, cardOf: 0 } };
    this.heldKeep = (w * h + cw * ch) * c;
    this.noteMemory();
    if (aside) this.putIn(f, aside, box, here, false);
    let ok = false;
    this.heldDrawn = true;
    try {
      for (const onto of [0, 1] as const) {
        ha.making!.onto = onto;
        this.reaches = near;
        this.heldPlan = onto === 0 ? { from: -1, keepAt: lo } : under.under?.at === lo ? { from: lo, keepAt: -1 } : null;
        throughWindow(this.kit.gl, box, f.w, f.h, () => this.drawScene(input, { ...r, part: true, cut: box }, f, under));
        this.blit(f.acc.fbo, ha.into(onto).fbo, kept, kept);
      }
      ok = true;
    } finally {
      this.heldDrawn = false;
      this.heldPlan = null;
      this.dropUnder(under);
      this.heldKeep = 0;
      this.reaches = null;
      try {
        if (aside) this.putIn(aside, f, here, box, false);
        // (as made, but for the rounding of the pictures: drawn exactly again at rest)
        else if (ok) ha.whole(f.acc, f.w, f.h), (f.loose = true);
        // (a strip that went wrong leaves the frame as it is drawn now: drawn exactly again)
        else f.loose = true;
        this.copyHeight(f, box);
      } finally {
        if (ok) ha.made(kept);
        else ha.forget('fault');
      }
    }
  }
  private heldApron: { scale: number; px: number } | null = null;
  /** Bytes of the heights kept while the pictures are made (heldStrip), for gpuAccounting. */
  private heldKeep = 0;
  /** Where a picture of what lies above starts and keeps the scene (heldStrip): null, all of it. */
  private heldPlan: { from: number; keepAt: number } | null = null;
  /** Such a picture is being drawn: on the sheet that is on screen, which is there (sheetOf), not worked out again. */
  private heldDrawn = false;
  private heldInput: RenderInput | null = null;
  /** (3D paper from the side) The straight pictures show an earlier card than this one: what they were made of is let go, and they are drawn anew on the way back. */
  protected dropEarlier({ layers }: RenderInput): void {
    const had = this.heldInput?.layers;
    if (!had || (had.length === layers.length && had.every((rl, i) => rl.built === layers[i].built))) return;
    this.heldInput = null;
    for (const f of [...this.frames, ...(this.viewFrame ? [this.viewFrame] : [])]) f.sceneKey = f.held = null;
  }
  private heldTimer: { stop(): void } | null = null;
  /** Tried once in this press (heldSoon). */
  private heldTried = false;
  private heldOff = onHeldPicked(() => this.heldSoon());
  private heldPressOff = onHeldPressed(() => ((this.heldMade = this.heldPast = this.heldOut = false), this.heldAllNow()));
  /** The pictures were made at the press: not made again before the first picture of the drag is drawn. */
  private heldMade = false;
  /** The first move took the piece out past the part of the frame that is drawn: the frame grows with it, nothing is made in this drag. */
  private heldOut = false;
  /** At the press the piece reached past the part of the frame that is drawn: nothing was made, nor is with the first picture. */
  private heldPast = false;
  /** Page ms of the pictures made at a press, all at once (tests/perf/heldabove.mjs). */
  heldAllMs: number[] = [];
  /**
   * At the first move of a drag: what is still to be made of its pictures is made now, in one go over the whole frame (no apron, the chip's fixed
   * part once), before the piece leaves its place (a quick grab and pull). Not when the last picture is not the exact one: then as before. `press`: the
   * button is down and nothing has moved yet (a small card, heldSoon). True: they were made.
   */
  private heldAllNow(later = false, press = false): boolean {
    const f = this.heldAt?.f, r = this.heldAt?.r, input = this.heldInput, ha = this.heldAbove;
    // (`later`: a picture of the drag that went the earlier way, its scene just drawn (heldAfter): made from it, whether it is shown yet or not)
    if (!heldTrialOn() || !this.holdsPictures() || !f || !r || !input || !ha || this.kit.gl.isContextLost() || (!later && !this.heldShown(f))) return false;
    if (this.kit.pendingCount || (!later && (f.loose || !f.sceneKey))) return (this.heldWaits[later ? 'later' : 'press'] = (this.heldWaits[later ? 'later' : 'press'] ?? 0) + 1), false;
    if (!ha.ahead(f, this.heldBase(input, r), input.layers, withTheirs(picked(), input.layers), seeThrough, input) || ha.ready()) return false;
    if (this.heldMade || this.heldOut) return (this.heldWaits[this.heldOut ? 'out' : 'again'] = (this.heldWaits[this.heldOut ? 'out' : 'again'] ?? 0) + 1), false;
    // (a piece that reaches past the part of the frame that is drawn grows it at the first move outwards: what would be made for this frame
    // is thrown away then. Made at a later picture, for the frame as it is then. Only drawn at view scale (zoom x dpr above 1), where the
    // making is dear; with the whole card in view it is cheap and pays for itself in the pictures laid over between the growths)
    const v = this.drawnView, c = !later && v && v.zoom * v.dpr > 1 && this.pieceBoxOf(f, r, ha.runNow()) ? this.heldCard : null, s = this.drawnShown;
    if (c && s && (c[0] < s[0] || c[1] < s[1] || c[2] > s[2] || c[3] > s[3]))
      return (this.heldPast = true), (this.heldWaits.past = (this.heldWaits.past ?? 0) + 1), false;
    const t0 = performance.now(), box = ha.nextStrip(f.w, f.h, () => this.pieceBoxOf(f, r, ha.runNow()), f.h);
    if (!box) return false;
    this.heldMade = !later && !press;
    this.heldStrip(input, r, f, ha, box, press);
    this.heldAllMs.push(performance.now() - t0);
    // (a piece without pictures of its own was made with the frame put aside: that goes again)
    if (ha.ready()) (this.heldReach = { scale: r.scale, px: this.looksRound(input, r.scale).capture }), this.dropAside();
    return true;
  }
  /** The chip's mark after the last strip: the next waits until it is through with it, so strips never pile up in the chip. */
  private heldFence: WebGLSync | null = null;
  /**
   * The pictures of a picked piece are made a strip a frame from the picture of the pick on, the chip through with the last before the
   * next, and none while a pointer is pressed or a drag goes on: never in the way of a picture of the drag. (A strip has a large part that does not shrink with it, the layers reaching into
   * it and its apron: smaller strips cost more in all, on the chip most.) A drag that comes first goes the usual way
   * (its pictures are loose: no strips are made then) and the strips go on when it rests.
   */
  private heldSoon(): void {
    if (this.heldTimer || !heldTrialOn() || !this.holdsPictures()) return;
    this.heldTimer = nextFrame(() => {
      this.heldTimer = null;
      const f = this.heldAt?.f, r = this.heldAt?.r, input = this.heldInput, ha = this.heldAbove, gl = this.kit.gl;
      // (nothing picked any more: the pictures go now, not at the next pick)
      if (ha && !picked().length) return ha.forget('not picked'), this.dropAside();
      if (!f || !r || !input || !ha || gl.isContextLost() || !this.heldShown(f)) return;
      const busy = this.heldFence && gl.getSyncParameter(this.heldFence, gl.SYNC_STATUS) !== gl.SIGNALED;
      // (pressed or dragging: the hand comes first, the pictures of the drag get the chip; a click's pick goes on as soon as it is let go)
      const wait = this.kit.hand(true) === 2 ? 'hand' : busy ? 'chip' : this.kit.pendingCount ? 'pending' : f.loose ? 'loose' : !f.sceneKey ? 'scene' : '';
      // (a small card: made between the press and the first move, a tenth of a second in which nothing else goes on. A click makes them so too,
      // and the piece it picks would have had them made strip by strip)
      if (wait !== 'hand') this.heldTried = false;
      else if (!busy && !this.heldTried && input.layers.length <= HELD_SMALL) {
        this.heldTried = true;
        if (this.heldAllNow(false, true)) return;
      }
      if (wait) this.heldWaits[wait] = (this.heldWaits[wait] ?? 0) + 1;
      // (a picture that is not the exact one, a drag's: the exact one that follows it asks again, heldFor)
      if (wait === 'loose' || wait === 'scene') return;
      if (wait) return this.heldSoon();
      if (this.heldFence) gl.deleteSync(this.heldFence), (this.heldFence = null);
      if (!ha.ahead(f, this.heldBase(input, r), input.layers, withTheirs(picked(), input.layers), seeThrough, input)) return;
      const box = ha.nextStrip(f.w, f.h, () => this.pieceBoxOf(f, r, ha.runNow()));
      if (!box) return;
      const t0 = performance.now();
      this.heldStrip(input, r, f, ha, box);
      this.heldStripMs.push(performance.now() - t0);
      this.heldFence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      // (made: how far the capture looks round a pixel, for the pictures of the drag put together from them, heldMove)
      // (the place a strip was put aside while made is given back with the last: the patches of a drag take a smaller one)
      if (ha.ready()) (this.heldReach = { scale: r.scale, px: this.looksRound(input, r.scale).capture }), this.dropAside();
      else this.heldSoon();
    });
  }
  /** Page ms of each strip made while the hand rested (tests/perf/heldabove.mjs). */
  heldStripMs: number[] = [];
  /** The rule of what lets light through, for tests/perf/heldabove.mjs (--want thin). */
  static seeThroughOf = seeThrough;
  /** What the strips waited for, and how often (tests/perf/heldabove.mjs). */
  heldWaits: Record<string, number> = {};
  private heldReach: { scale: number; px: number } | null = null;
  /** The capture of the last picture of the view drawn whole (heldMove runs it again where the piece moved), and the view it was for. */
  private lastCap: { r: Region; glow: GlowSource; marks: { data: Float32Array; key: string } | null; u: ReturnType<Renderer['uniformsFor']> } | null = null;
  private drawnView: ViewState | null = null;
  /** Why the last picture of a drag was not put together from pictures (tests/perf/heldabove.mjs). */
  heldMoveNot = '';
  /** The last picture was laid over (heldMove): it costs the chip a millisecond or two (Engine: one more may be on its way). */
  heldLaidLast = false;

  /** Where layers lo..hi reach in the frame (frame px), their shadows with them; null where nothing is known of them. */
  private pieceBoxOf(f: Frame, r: Region, run: { lo: number; hi: number } | null): Box | null {
    const bs = f.held?.boxes;
    if (!run || !bs || run.hi >= bs.length) return null;
    const kx = r.w / (r.cx1 - r.cx0), ky = r.h / (r.cy1 - r.cy0);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = run.lo; i <= run.hi; i++) [x0, y0, x1, y1] = [Math.min(x0, bs[i][0]), Math.min(y0, bs[i][1]), Math.max(x1, bs[i][2]), Math.max(y1, bs[i][3])];
    // (the piece itself, without its shadow: what makes the part of the frame that is drawn grow, Engine.shownNow)
    const ss = f.held!.solids;
    this.heldCard = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = run.lo; i <= run.hi; i++) this.heldCard = [Math.min(this.heldCard[0], ss[i][0]), Math.min(this.heldCard[1], ss[i][1]), Math.max(this.heldCard[2], ss[i][2]), Math.max(this.heldCard[3], ss[i][3])];
    const b: Box = [Math.max(0, Math.floor((x0 - r.cx0) * kx)), Math.max(0, Math.floor((y0 - r.cy0) * ky)), Math.min(f.w, Math.ceil((x1 - r.cx0) * kx)), Math.min(f.h, Math.ceil((y1 - r.cy0) * ky))];
    return b[2] > b[0] && b[3] > b[1] ? b : null;
  }

  /**
   * (Engine.frame) The render input of a picture: while a hand drags a piece whose pictures are made, the last one with the piece where it
   * is now, without going through the layers (render/heldAbove.ts inputFor); else `make()`.
   */
  heldInputFor(raw: Raw, view: ViewState, make: () => RenderInput): { input: RenderInput; quick: boolean } {
    const ha = this.heldAbove, last = this.heldRaw, v = this.drawnView;
    // (the press made nothing, as the piece reached past what is drawn: where the first move keeps it within (heldInside), the frame stays as
    // it is and the pictures are made now, before its picture, as at the press. Where not, the frame grows, and goes on growing while the
    // piece goes out further: nothing is made in this drag, it goes the plain way)
    if (this.heldPast && ha && !ha.ready() && this.kit.hand() === 2) {
      const d = ha.movedBy(raw);
      if (d) (this.heldPast = false), this.heldInside(d[0], d[1]) ? this.heldAllNow(true) : (this.heldOut = true);
    }
    const quick = ha && last && v && this.kit.hand() === 2 && this.patches(last.input) && view.zoom === v.zoom && view.panX === v.panX && view.panY === v.panY && view.dpr === v.dpr && view.viewportW === v.viewportW && view.viewportH === v.viewportH ? ha.inputFor(raw, last.raw, last.input, this.heldInside) : null;
    const input = quick ? { ...last!.input, layers: quick } : make();
    this.heldRaw = { raw, input };
    this.heldQuick = !!quick;
    return { input, quick: !!quick };
  }
  private heldRaw: { raw: Raw; input: RenderInput } | null = null;
  /** The input of this picture is the last one with the piece moved: no other layer changed. */
  private heldQuick = false;
  /** Where the moving piece lay when its pictures were made (card px, the piece itself), and the part of the frame last drawn. */
  private heldCard: Box | null = null;
  private drawnShown: readonly number[] | null = null;
  /**
   * The piece moved by dx, dy (card px) reaches no further than the part of the frame that is drawn (RenderInput.shown), or than it reached
   * where it was picked. Over the card's edge the frame itself grows (model/cardShapes.ts stickOutPx), so all of the frame being drawn
   * says nothing: a picture put together from the old ones would end at the edge.
   */
  private heldInside = (dx: number, dy: number): boolean => {
    const b = this.heldCard, s = this.drawnShown;
    return !!b && !!s && noFurther(b, s, dx, dy);
  };

  /**
   * A picture of a drag put together from pictures alone (render/heldAbove.ts move()): the scene under the piece, the piece moved, what
   * lies above, and the capture only where the piece was and is. Nothing in it goes through the layers. Null: not this way.
   */
  private heldMove(input: RenderInput, view: ViewState): RenderResult | null {
    const ha = this.heldAbove, f = this.heldAt?.f, r = this.heldAt?.r, lr = this.lastResult, cap = this.lastCap, v = this.drawnView, reach = this.heldReach;
    const no = (why: string) => ((this.heldMoveNot = why), null);
    // (the view frame: the picture is the view's, of its region; the whole frame: render() found the region the same)
    const its = this.heldAt?.whole ? !lr?.mode : lr?.mode === 'view' && lr.region === r;
    if (!ha || !f || !r || !cap || !v || !this.patches(input) || cap.r !== r || reach?.scale !== r.scale || !its || !this.heldShown(f) || f.cover || !f.info || this.constructor !== Renderer) return no(`frame ${!!f} ${!!cap} ${cap?.r === r} ${reach?.scale}/${r?.scale} ${lr?.mode} ${its} ${!!f?.cover}`);
    if (view.zoom !== v.zoom || view.panX !== v.panX || view.panY !== v.panY || view.dpr !== v.dpr || view.viewportW !== v.viewportW || view.viewportH !== v.viewportH) return no('view');
    // (the whole frame, from an input made anew: render() found it the same size, so it has room for the piece or cannot have more)
    const at = ha.shift(input.layers, input, r.w / (r.cx1 - r.cx0), r.h / (r.cy1 - r.cy0), this.heldAt!.whole && !this.heldQuick ? () => true : this.heldInside, () => this.heldBase(input, r), this.heldQuick);
    if (!at) return no(`shift ${ha.shiftNot}${ha.shiftNot === 'outside' ? ` ${this.heldCard?.map(Math.round)} in ${this.drawnShown}` : ''}`);
    const boxes = ha.move(f.acc, at, f.w, f.h);
    if (!boxes.length) return lr;
    const k = reach.px, out = boxes.map((b): Box => [Math.max(0, b[0] - k), Math.max(0, b[1] - k), Math.min(r.w, b[2] + k), Math.min(r.h, b[3] + k)]);
    this.renderRegion(input, r, f, cap.glow, cap.marks, f.info, cap.u, out);
    // (exact again at rest; the glare too)
    f.loose = true;
    this.glowLoose = true;
    this.kit.gl.bindFramebuffer(this.kit.gl.FRAMEBUFFER, null);
    return lr;
  }

  /** The mat on the screen is a moved picture of it: drawn as it will stay when the view rests (matKept.ts). */
  matMoved(): boolean {
    return !!this.matKept?.draft;
  }
  private matKept: MatKept | null = null;

  /** Is there a picture that was mended near tape or glue, or on a card with a torn edge? Then it is drawn whole once the hand rests (Engine.scheduleSettle). */
  loose(): boolean {
    return !Renderer.debugFlags.noRest && (this.glowLoose || [...this.frames, ...(this.viewFrame ? [this.viewFrame] : [])].some((f) => f.loose));
  }
  /** The next frame draws such a picture whole (what is kept of the layers below serves for it: Frame.under). */
  exactAgain(): void {
    for (const f of [...this.frames, ...(this.viewFrame ? [this.viewFrame] : [])]) if (f.loose) (f.sceneKey = f.held = null), (f.loose = false);
    if (!this.glowLoose) return;
    this.glowLoose = false;
    this.viewGlowCache = null;
    if (this.glowFrame) this.glowFrame.held = null;
  }

  /** The strips of tape that have to be drawn from end to end: how they drape is not known. */
  private tapeOf(now: Held, tents: TentShelf): [Box[], (Slant[] | undefined)[]] {
    const on = now.boxes.map((_, i) => i).filter((i) => now.layers[i].layer.kind === 'tape' && !tents.has(now.layers[i].layer.id));
    return [on.map((i) => now.boxes[i]), on.map((i) => now.slants?.[i])];
  }

  private reachesInto(boxes: readonly Box[], reg: Region): (i: number) => boolean {
    const seen: Box = grow([reg.cx0, reg.cy0, reg.cx1, reg.cy1], (4 * (reg.cx1 - reg.cx0)) / reg.w);
    return (i) => meets(boxes[i], seen);
  }

  /** What is kept for this part of the card: from last time, if it was drawn then. `alike`: so many of this size are drawn in turn. */
  private partKept(w: number, h: number, at: string, alike: number): PartKept {
    const size = this.partFrames.filter((x) => x.w === w && x.h === h).sort((a, b) => a.used - b.used);
    const f = size.find((x) => x.at === at) ?? (size.length < alike ? undefined : size[0]) ?? { w, h, at, used: 0 };
    f.at = at;
    for (const old of touchLru(this.partFrames, f, ++this.frameCounter, PARTS_KEPT)) this.dropUnder(old);
    return f;
  }
  /** One for all parts, as large as the largest of them. */
  private asideFor(w: number, h: number): Aside {
    const a = this.aside, gl = this.kit.gl;
    if (a && a.w >= w && a.h >= h) return a;
    this.dropAside();
    const cf = this.floatTargets ? { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT } : { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
    w = Math.max(w, a?.w ?? 0), (h = Math.max(h, a?.h ?? 0));
    const acc = this.kit.target(w, h, [cf, cf]), out = this.kit.target(w, h, [{ internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }]);
    this.aside = { w, h, acc, out, hw: this.heightOnly(acc) };
    this.noteMemory();
    return this.aside;
  }
  private dropAside(): void {
    const a = this.aside;
    if (!a) return;
    this.kit.gl.deleteFramebuffer(a.hw);
    a.acc.dispose();
    a.out.dispose();
    this.aside = null;
  }

  /** A box of the scene (and of the finished picture) of one frame into another. */
  private putIn(from: Aside, to: Aside, a: Box, b: Box, out: boolean): void {
    const gl = this.kit.gl;
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.acc.fbo);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    to.acc.bindDrawBuffers([true, false]);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.acc.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.acc.fbo);
    gl.blitFramebuffer(...a, ...b, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.readBuffer(gl.COLOR_ATTACHMENT1);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.hw);
    gl.blitFramebuffer(...a, ...b, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    if (out) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.out.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.out.fbo);
      gl.blitFramebuffer(...a, ...b, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  }

  /** What the picture has already goes to its new place (by way of another one: a picture cannot be copied onto itself). */
  private moveIn(f: Frame, have: Box, dx: number, dy: number, by: Aside): void {
    for (const b of moveOrder(have, dx, dy, by.w, by.h)) {
      const here: Box = [0, 0, b[2] - b[0], b[3] - b[1]];
      this.putIn(f, by, [b[0] - dx, b[1] - dy, b[2] - dx, b[3] - dy], here, true);
      this.putIn(by, f, here, b, true);
      if (!f.cover) continue;
      this.blit(f.cover.fbo, by.out.fbo, [b[0] - dx, b[1] - dy, b[2] - dx, b[3] - dy], here);
      this.blit(by.out.fbo, f.cover.fbo, here, b);
    }
  }

  /** The parts of the finished picture to make again after `fresh`; null: all of it. `by`: what else it was made with. */
  private freshOut(input: RenderInput, reg: Region, f: Frame, by: string): Box[] | null {
    if (!f.fresh || f.capFor !== by) return null;
    const r = this.looksRound(input, reg.scale).capture;
    return f.fresh.map((b): Box => [Math.max(0, b[0] - r), Math.max(0, b[1] - r), Math.min(reg.w, b[2] + r), Math.min(reg.h, b[3] + r)]);
  }
  private dropUnder(f: Pick<Frame, 'under'>): void {
    f.under?.colour.dispose();
    f.under?.height.dispose();
    f.under = undefined;
  }
  /** Which part of the frame's last scene is still right (`from` layers; -1: draw it all), and after how many layers to keep it (-1: not). */
  private planUnder(input: RenderInput, reg: Region, f: Frame | PartKept, into: Frame): { from: number; keepAt: number } {
    const none = { from: -1, keepAt: -1 };
    const p = input.project, card = [p.id, p.canvas, p.background, p.peels, p.burn, p.spill, p.crease, input.underImage];
    if (!sameKey(card, this.cardNow)) this.cardCount++;
    this.cardNow = card;
    if (this.keepIn !== f || !keepsUnder(input)) {
      this.dropUnder(f);
      f.drawn = null;
      return none;
    }
    // (hot glue and what comes after it is never kept: a new shape of it changes nothing below)
    const base = [...this.sceneKey({ ...input, layers: [] }, reg.scale, 0), reg.cx0, reg.cy0, reg.cx1, reg.cy1, reg.tileX, reg.tileY, renderedCapture(input.project).mode === 'scanner' ? sceneMaxH(input, 0) : 0, into, ...(reg.cut ?? [])];
    const last = f.drawn;
    f.drawn = { base, layers: input.layers };
    if (!last || !sameKey(base, last.base)) {
      this.dropUnder(f);
      return none;
    }
    const same = sameBelow(last.layers, input.layers), cut = cutBelow(input.layers, same);
    const u = f.under;
    const from = u && u.cardOf === this.cardCount && u.at <= same && cutBelow(input.layers, u.at) === u.at ? u.at : -1;
    if (u && from < 0) this.dropUnder(f);
    // (nothing changed, the same card once more: no sign of a drag, nothing to keep)
    const still = same === input.layers.length && same === last.layers.length;
    return { from, keepAt: from === cut || still ? -1 : cut };
  }
  /** `f` keeps it (its size is that of the part), `from`: where it is drawn, `x`, `y`: that frame's pixel that is the first of `f`. */
  private keepUnder(f: Frame | PartKept, at: number, ctx: PassContext, from: Frame, x: number, y: number): void {
    const gl = this.kit.gl, c = this.floatTargets ? 8 : 4;
    if (!f.under) {
      const bytes = f.w * f.h * 2 * c;
      if (bytes > UNDER_SMALL_BYTES && this.gpuAccounting().steadyBytes + bytes > UNDER_MAX_BYTES) return;
      const cf = this.floatTargets ? { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT } : { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
      f.under = { at, colour: this.kit.target(f.w, f.h, [cf]), height: this.kit.target(f.w, f.h, [cf]), tape: null, card: null, cardOf: 0 };
      this.noteMemory();
    }
    f.under.at = at;
    f.under.tape = this.glue.tapeSoFar?.(ctx) ?? null;
    f.under.card = { corner: this.corner, tear: this.tear, fireAt: this.fireAt, clip: this.clip, holdCorner: this.holdCorner };
    f.under.cardOf = this.cardCount;
    const there: Box = [x, y, x + f.w, y + f.h], here: Box = [0, 0, f.w, f.h];
    f.under.colour.bind();
    this.blit(from.acc.fbo, f.under.colour.fbo, there, here);
    this.blit(from.hw, f.under.height.fbo, there, here);
    from.acc.bindDrawBuffers([true, false]);
  }
  private restoreUnder(f: Frame | PartKept, ctx: PassContext, to: Frame, x: number, y: number): void {
    const u = f.under!, there: Box = [x, y, x + f.w, y + f.h], here: Box = [0, 0, f.w, f.h];
    to.acc.bindDrawBuffers([true, false]);
    this.blit(u.colour.fbo, to.acc.fbo, here, there);
    this.blit(u.height.fbo, to.hw, here, there);
    this.copyHeight(to, there);
    if (u.tape) this.glue.tapeFrom?.(ctx, u.tape);
  }
  /** Everything about the card that drawing it would have set. */
  private sameCard(f: Frame | PartKept): void {
    Object.assign(this, f.under!.card);
  }
  private blit(from: WebGLFramebuffer, to: WebGLFramebuffer, a: Box, b: Box): void {
    const gl = this.kit.gl;
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to);
    gl.blitFramebuffer(...a, ...b, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  }
  /** Gives the memory back a while after the last change. */
  private restUnder(): void {
    this.underUsedAt = performance.now();
    this.underTimer ||= setTimeout(() => this.underRests(), UNDER_LINGER_MS);
  }
  private underRests(): void {
    this.underTimer = 0;
    if (this.kit.gl.isContextLost()) return;
    const left = this.underUsedAt + UNDER_LINGER_MS - performance.now();
    if (left > 20) return void (this.underTimer = setTimeout(() => this.underRests(), left));
    for (const f of [...this.liveFrames, ...this.partFrames]) this.dropUnder(f);
    // (what is set aside for the next change stays where there is room for it)
    if (this.gpuAccounting().steadyBytes > AT_REST_MAX_BYTES) this.freeKept();
  }
  /** What is only kept to be quicker goes: after a while without a change, and before a new frame is made. */
  private freeKept(): void {
    if (this.glowFrame) this.glowFrame = (this.disposeFrame(this.glowFrame), null);
    this.dropAside();
    for (const f of [...this.liveFrames, ...this.partFrames]) this.dropUnder(f);
    this.partFrames = [];
  }

  // ------------------------------------------------------------------ public API
  render(input: RenderInput, scale: number, hand: { draft?: boolean; view?: ViewState } = {}): RenderResult {
    const t0 = performance.now();
    this.leaveView();
    // (a held piece with what lies above it made: the drag stays at the scale they were made for, the Engine's slow drag notwithstanding)
    const held = hand.draft && this.heldAbove?.ready() && this.heldAt?.whole ? this.heldAt : null;
    if (held) scale = held.whole;
    const asked = scale;
    // quantise the viewport scale (1/4 octave) so zooming doesn't reallocate every frame
    const sq = (this.wholeSq = Math.min(1, Math.pow(2, Math.ceil(Math.log2(Math.max(0.02, scale)) * 4 - 1e-6) / 4)));
    const layout = layoutOf(input.project);
    // [A5] the rendered region is the delivered frame: the scene rect plus a bordered layout's border (instant print)
    let rect = [...layout.frameRect] as [number, number, number, number];
    let fullW = Math.max(1, Math.round((rect[2] - rect[0]) * sq));
    let fullH = Math.max(1, Math.round((rect[3] - rect[1]) * sq));
    let sx = fullW / (rect[2] - rect[0]);
    let sy = fullH / (rect[3] - rect[1]);
    // [R2] the frame target is padded right / down to whole alignPx, so the half-res mips and the glow pyramid
    // have the same texel phase as an export tile's (whose origins are multiples of alignPx)
    const align = alignFor(COARSEST_LEVEL);
    // (3D paper, a hand at work: a frame that a piece over the edge grows keeps the grid of the frame at rest, grown outward by whole
    // alignPx, so the card keeps each sample's and mip's place and does not shimmer; at rest, and on files, the frame is as above)
    const { widthPx: W, heightPx: H } = input.project.canvas, g = this.restGrid, hold = this.holdsGrid();
    let rest: Region['rest'];
    if (hold === false) this.restGrid = { rect, sq, W, H, fullW, fullH, sx, sy, imageRect: layout.imageRect };
    // (not for a look with a raster of its own: that is a picture of the frame as it is, drawn over all of the target)
    else if (hold && g && !captureRaster(layout, renderedCapture(input.project)) && g.sq === sq && g.W === W && g.H === H && rect.some((v, i) => v !== g.rect[i])) {
      ({ rect, fullW, fullH, sx, sy } = grownGrid(g, rect, align));
      rest = { frameRect: g.rect, imageRect: g.imageRect, fullW: g.fullW, fullH: g.fullH, dx: Math.round((g.rect[0] - rect[0]) * sx), dy: Math.round((g.rect[1] - rect[1]) * sy) };
    }
    // (the screen: only the part of the frame that has anything in it, a tile of the whole on the same grid)
    const shown = this.shownOf(input, rect);
    const [tileX, endX] = alignedSpan(shown[0] - rect[0], shown[2] - rect[0], sx, align);
    const [tileY, endY] = alignedSpan(shown[1] - rect[1], shown[3] - rect[1], sy, align);
    const padW = Math.min(endX, alignUp(fullW, align)) - tileX;
    const padH = Math.min(endY, alignUp(fullH, align)) - tileY;
    const texRect: [number, number, number, number] = [rect[0] + tileX / sx, rect[1] + tileY / sy, rect[0] + (tileX + padW) / sx, rect[1] + (tileY + padH) / sy];
    const f = this.frameFor(padW, padH);
    const gl = this.kit.gl;
    let reg: Region = { cx0: texRect[0], cy0: texRect[1], cx1: texRect[2], cy1: texRect[3], w: padW, h: padH, scale: sx, tileX, tileY, fullW, fullH, ...(rest ? { rest } : {}) };
    // (the region the pictures of a held piece were made for, if it is this one: one object, as the view frame's)
    const was = this.heldAt;
    if (was?.whole && was.f === f && sameRegion(was.r, reg)) reg = was.r;
    if (hand.view) (this.drawnView = { ...hand.view }), (this.drawnShown = shown);
    this.heldLaidLast = false;
    if (held && held.f === f && held.r === reg && hand.view) {
      const moved = this.heldMove(input, hand.view);
      if (moved) {
        this.heldLaidLast = true;
        // (the smaller copies of the picture, for the screen: the whole of it, a fraction of a millisecond)
        gl.bindTexture(gl.TEXTURE_2D, f.out.textures[0]);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.bindTexture(gl.TEXTURE_2D, null);
        return moved;
      }
    }
    let changed = true;
    if (!this.ready) {
      // still warming up (glue/tape programs included): a plain card of the background colour,
      // redrawn for real once every program is ready -- never block on a half-compiled program
      f.out.bind();
      const c = hexToRgb(input.project.background.color);
      gl.disable(gl.SCISSOR_TEST);
      gl.colorMask(true, true, true, true);
      gl.clearColor(c[0], c[1], c[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      f.sceneKey = null;
      f.capKey = null;
    } else {
      this.settlePending = false;
      const rc = renderedCapture(input.project);
      const raster = Renderer.debugFlags.captureMask ? null : captureRaster(layout, rc);
      if (raster && this.idleReady(NATIVE_PROGRAMS)) {
        // [A8] native raster: the native image is independent of the zoom; only 'smooth' runs per viewport frame
        const tc = performance.now();
        const ran = this.nativeImage(input, raster, false);
        const ck = `native|${this.nativeVersion}|${fullW}x${fullH}`;
        if (f.capKey === ck) changed = false;
        else {
          this.native().smooth(f.out, 0, 0, fullW, fullH);
          f.capKey = ck;
          f.sceneKey = null;
          this.stats.capturePasses++;
          if (!ran.scene) this.stats.lastCaptureMs = performance.now() - tc;
        }
      } else {
        // not native, or its programs are still compiling (drawn optically until the settle hook re-renders)
        if (raster) this.settlePending = true;
        else this.freeNative();
        // [A3] [RV5] the scene is re-rendered only when its key changes; a capture-only edit re-runs the capture passes
        const sk = named([...this.sceneKey(input, sq), tileX, tileY, padW, padH]);
        let sceneRan = false;
        if (!f.info || !f.sceneKey || !sameKey(sk, f.sceneKey)) {
          this.standInDrawn = false;
          // (a held piece: the same as in the view frame, heldFor)
          const ha = this.heldFor(input, reg, f, !!hand.draft, asked);
          f.info = this.sceneOnScreen(input, reg, f);
          this.heldAfter(input, reg, f, ha, !!hand.draft);
          f.sceneKey = sk;
          f.capKey = null;
          sceneRan = true;
        } else if (this.relight(input, reg, f)) f.capKey = null;
        const u = this.uniformsFor(input, reg, f.info);
        const marks = this.marksFor(input);
        const marksOn = marks.data.length > 0 && this.idleReady([MARKS_PROGRAM]);
        if (marks.data.length > 0 && !marksOn) this.settlePending = true;
        const ck = `${captureUniformsKey(u)}|${captureSeed(input.project, rc)}|${Renderer.debugFlags.captureMask}|${marksOn ? marks.key : '-'}`;
        if (f.capKey === ck) changed = false;
        else {
          const tc = performance.now();
          const part = sceneRan && !(u.glowAmt > 0) ? this.freshOut(input, reg, f, ck) : null;
          this.runCapture(input, reg, f, f.info, u.glowAmt > 0 ? 'own' : null, u, part);
          if (marksOn) this.optical().marks(f.out, marks.data, marks.key, marksMap(reg), part);
          this.lastCap = { r: reg, glow: u.glowAmt > 0 ? 'own' : null, marks: marksOn ? marks : null, u };
          f.capFor = ck;
          if (f.cover) this.cutSheet!.end(f.out, f.cover);
          f.capKey = ck;
          if (!sceneRan) this.stats.lastCaptureMs = performance.now() - tc;
        }
        this.glowAhead(input, f.info, u.glowAmt > 0);
      }
    }
    const tex = f.out.textures[0];
    if (changed) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!changed && this.lastResult && this.lastResult.texture === tex) return this.lastResult;
    this.lastResult = { texture: tex, width: padW, height: padH, rect: texRect, frameRect: [...layout.frameRect] as [number, number, number, number], presentAs: layout.presentAs, ...(f.cover ? { cut: true, shown } : {}), ...(input.project.crease ? { bent: this.bentIn(f) } : {}) };
    this.lastRenderMs = performance.now() - t0;
    this.noteMemory();
    return this.lastResult;
  }

  // ------------------------------------------------------------------ the view frame (lane W2)
  /** [W2] A whole-frame render: view mode ended; the view frame lingers VIEW_FRAME_LINGER_MS, then is disposed. */
  protected leaveView(): void {
    if (this.inView) {
      this.inView = false;
      this.lastViewAt = performance.now();
    }
    if (this.wholeTimer) clearTimeout(this.wholeTimer);
    this.wholeTimer = 0;
    this.scheduleViewExpiry();
  }

  protected scheduleViewExpiry(): void {
    if (!this.viewFrame || this.viewTimer || this.inView) return;
    const wait = Math.max(0, VIEW_FRAME_LINGER_MS - (performance.now() - this.lastViewAt)) + 5;
    this.viewTimer = setTimeout(() => {
      this.viewTimer = 0;
      if (this.kit.gl.isContextLost()) return;
      if (viewFrameExpired(this.lastViewAt, performance.now(), this.inView)) this.disposeViewFrame();
      else this.scheduleViewExpiry();
    }, wait);
  }

  protected disposeViewFrame(): void {
    if (this.viewFrame) this.disposeFrame(this.viewFrame);
    this.viewFrame = null;
    this.viewRegion = null;
    this.viewOversize = null;
  }

  /** [W2] View mode starts (again): the whole frames go a while later (or at once where there is no room: makeRoom). */
  protected enterView(): void {
    this.inView = true;
    this.lastViewAt = performance.now();
    if (this.viewTimer) clearTimeout(this.viewTimer);
    this.viewTimer = 0;
    if (this.frames.length)
      this.wholeTimer ||= setTimeout(() => {
        this.wholeTimer = 0;
        if (this.inView && !this.kit.gl.isContextLost()) this.dropWhole();
      }, VIEW_FRAME_LINGER_MS);
  }

  private dropWhole(): void {
    for (const f of this.frames) this.disposeFrame(f);
    this.frames = [];
    this.wholeNow = null;
  }

  /** [W2c] True when the scene has a tape or glue layer (the tape drapes over raised pieces with its tent field: TAPE_TENT_REACH_MM). */
  protected sceneHasTape(input: RenderInput): boolean {
    return input.layers.some((rl) => rl.layer.kind === 'tape' || rl.layer.kind === 'glue');
  }

  /**
   * The hair reach (mm, with the quad margin) this scene really needs: the farthest hair of any piece's tool on its paper (and of the
   * card's own edge) at the current strength, not the 2.7 mm worst case of a watercolour tear at Edge fibres 2. 0 with Edge fibres 0.
   * (The worst case cut the view's pixel budget of every scene with a tape: gate G2's exact-S rows went to S 12.)
   */
  protected pieceFibReach = new WeakMap<BuiltPiece, { k: number; r: number }>();
  protected fibreSceneReachMm(input: RenderInput, project: Project): number {
    const k = this.fibreStrength(project);
    if (!edgeFibresOn(k)) return 0;
    const bgp = project.background;
    let m = resolveEdgeFibres(cardEdgeTool(project), getPaperType(bgp.paper.type).id, bladeSharpnessFor(CARD_EDGE_SKILL), k).reachMm;
    for (const rl of input.layers) {
      if (!rl.built || rl.layer.kind === 'tape' || rl.layer.kind === 'glue') continue;
      for (const p of rl.built.pieces) {
        let c = this.pieceFibReach.get(p);
        if (!c || c.k !== k) {
          const { tool: pt, skill: ladder } = p.look.cut; // a LADDER value, passed on (cut/scale.ts)
          c = { k, r: resolveEdgeFibres(pt, p.paper.id, bladeSharpnessFor(ladder), k).reachMm };
          this.pieceFibReach.set(p, c);
        }
        if (c.r > m) m = c.r;
      }
    }
    return m > 0 ? Math.min(EF_REACH_MAX_MM, m) + 0.3 : 0;
  }
  /** The softness 0..1 of the key (shadow slot 0), cached per lighting / finish / card thickness. */
  protected ringSoftCache: { lighting: unknown; finish: unknown; card: number; soft: number } | null = null;
  protected keySoftness(project: Project, cardThick: number): number {
    const c = this.ringSoftCache;
    if (c && c.lighting === project.lighting && c.finish === project.finish && c.card === cardThick) return c.soft;
    const soft = edgeOcclusionSoft(computeLight(project, { cardThickMm: cardThick }).rig!.shadow.par[1]);
    this.ringSoftCache = { lighting: project.lighting, finish: project.finish, card: cardThick, soft };
    return soft;
  }

  /**
   * [Z19 remedy] The reach (mm) the edge-shadow ring really needs in this scene: from the tallest step any piece has (its top over
   * the card plus its largest lift) and the key's softness (edgeOcclusionSceneReach), not the 3.3 mm worst case of a 2 mm board.
   * 0 when the ring is off or no piece draws.
   */
  protected edgeRingReachMm(input: RenderInput, project: Project): number {
    const bgp = project.background;
    const cardThick = bgp.paper.thicknessMm ?? getPaperType(bgp.paper.type).thicknessMm;
    const steps: number[] = [];
    const tapes: { kind: TapeKind; liftMm: number }[] = [];
    const corners: number[] = [];
    for (const rl of input.layers) {
      if (rl.layer.kind === 'tape') tapes.push({ kind: rl.layer.tape, liftMm: 0.35 + 0.9 * (rl.layer.look.glue?.lift ?? 0.3) });
      if (!rl.built || rl.layer.kind === 'tape' || rl.layer.kind === 'glue') continue;
      for (const p of rl.built.pieces) {
        steps.push(rl.baseHeightMm + rl.elevationMm + p.elevationMm + (p.look.paper.thicknessMm ?? p.paper.thicknessMm) + LIFT_MM * maxLift(p.fields)); // (the lift raises a corner's step)
        if (p.look.glue.type === 'tape-corners') corners.push(0.35 + 0.9 * p.look.glue.lift);
      }
    }
    // [U069] tape strips step over what they lie on too (capture/plan.ts ringSceneStepMm): thickness, lifted end, what they drape over
    const hMax = ringSceneStepMm(steps, tapes, corners);
    return edgeOcclusionSceneReach(hMax, this.keySoftness(project, cardThick));
  }

  /** [W2] True when some piece of the scene shows (and frosts) what lies below it: the view frame then keeps the frost reach. */
  protected sceneTransmits(input: RenderInput): boolean {
    for (const rl of input.layers) {
      if (!rl.built) continue;
      for (const p of rl.built.pieces) if (sheetOptics(p.paper, p.look.paper, resolvePrintMode(p.look.paper, p.paper)).blur) return true;
    }
    return false;
  }

  /**
   * [W2] The view frame (docs/ZOOM_TEXTURES.md 3.2): the visible region of the frame at `want.scale` (S, a glide step,
   * a slow drag's scale), within the pixel budget (S_eff), into ONE persistent frame; a region that still covers the view
   * (and was rendered at an acceptable scale) is kept, so a pan inside its margin is present-only. The scene and the
   * capture re-run only when their keys change (the region and its scale are part of both). Export arithmetic throughout
   * (regionFor, renderRegion): the region equals the crop of renderToPixels at the same scale (gate G2).
   */
  renderView(input: RenderInput, view: ViewState, want: { scale: number; draft: boolean; panning?: boolean }): RenderResult {
    // (a held piece with what lies above it made: the drag stays at the scale they were made for, the Engine's slow drag notwithstanding)
    // (and in the region they were made for: a draft plans its own, a little smaller where the frame budget trims the scale)
    this.heldLaidLast = false;
    if (want.draft && !want.panning && this.heldAbove?.ready() && this.viewRegion) {
      const moved = this.heldMove(input, view);
      if (moved) return (this.heldLaidLast = true), moved;
      want = { ...want, scale: this.viewRegion.scale };
    }
    return this.drawView(input, view, want)!;
  }

  /**
   * A step of a zoom that glides to `to` (the wheel). The picture there is is shown, a little larger or smaller, for as long as it may
   * be (gate G14); then one is drawn for where the zoom will land, or as near to that as may be shown now. Null: not this way (the
   * programs are still compiling, one of the 3D modes, or a capture with a raster of its own, which does not depend on the zoom).
   */
  renderGlide(input: RenderInput, view: ViewState, to: Landing): RenderResult | null {
    this.glareOnTheWay(viewScale(view.zoom, view.dpr), viewScale(to.zoom, view.dpr));
    if (this.constructor !== Renderer || !this.ready || captureRaster(layoutOf(input.project), renderedCapture(input.project))) return null;
    const S = viewScale(view.zoom, view.dpr), St = viewScale(to.zoom, view.dpr), last = this.lastResult;
    if (last?.mode === 'view') {
      const kept = this.drawView(input, view, { scale: S, draft: true, land: to, keptOnly: true });
      if (kept) return kept;
    }
    const have = last && last.mode !== 'view' ? this.wholeSq : 0;
    if (glideShows(Math.min(have, S), S)) return this.render(input, have);
    // (the whole card where that is what will lie there; from just above S = 1 on, on the way down)
    if (!isViewScale(St) && glideShows(Math.min(1, S), S)) return this.render(input, glideShows(Math.min(S, wholeScale(St)), S) ? wholeScale(St) : wholeScale(S));
    return this.drawView(input, view, { scale: S, draft: true, land: to });
  }

  /** How far (mm) the tape's tent, the edge-shadow ring and the hairs of cut edges read the scene. */
  private stagesReachMm(input: RenderInput): number {
    const project = input.project;
    const ringMm = edgeOcclusionOn(this.edgeStrength(project)) ? (Renderer.debugFlags.viewRingFull ? EDGE_AO_REACH_MM : this.edgeRingReachMm(input, project)) : 0;
    return Math.max(this.sceneHasTape(input) ? TAPE_TENT_REACH_MM : 0, ringMm, this.fibreSceneReachMm(input, project));
  }

  /** The part of the frame to draw: what the screen asks for. The other ways of drawing (3D paper, Ray traced) draw all of it. */
  private shownOf(input: RenderInput, frame: readonly number[]): [number, number, number, number] {
    const [a, b, c, d] = frame, s = this.constructor === Renderer ? input.shown : undefined;
    return s ? [Math.max(a, s[0]), Math.max(b, s[1]), Math.min(c, s[2]), Math.min(d, s[3])] : [a, b, c, d];
  }

  /** (`keptOnly`: null unless the picture there is can be shown again.) */
  private drawView(input: RenderInput, view: ViewState, want0: { scale: number; draft: boolean; panning?: boolean; land?: Landing; keptOnly?: boolean }): RenderResult | null {
    const t0 = performance.now();
    const gl = this.kit.gl;
    const project = input.project;
    const layout = layoutOf(project);
    const fr = layout.frameRect;
    // (the screen draws only the part of the frame that has anything in it; the camera's looks go by all of it)
    const shown = this.shownOf(input, fr);
    const frameW = fr[2] - fr[0];
    const frameH = fr[3] - fr[1];
    const S = viewScale(view.zoom, view.dpr);
    const vpW = Math.max(1, Math.round(view.viewportW * view.dpr));
    const vpH = Math.max(1, Math.round(view.viewportH * view.dpr));
    const pxPerMm = project.canvas.dpi / 25.4;
    this.enterView();
    const rc = renderedCapture(project);
    const raster = Renderer.debugFlags.captureMask ? null : captureRaster(layout, rc);
    const capReach = raster ? 0 : regionReachMm(rc, frameW, pxPerMm, true);
    const transmits = this.sceneTransmits(input);
    // W2c D3: the scene stages that read round a pixel besides the frost: the tape's tent over a raised piece (when a tape or glue
    // layer exists) and the edge-shadow ring (while the Edge shadow setting is above 0). The view keeps the largest of them with the
    // frost, as the export's apron does (viewReachMm). debugFlags.viewReachShort scales it: the NEGATIVE CONTROL of gate G2's tape row.
    // (the ring's reach is the scene's own, edgeOcclusionSceneReach: 3.3 mm only for steps of about 2 mm and more)
    // F1: the hairs of the Edge fibres setting reach up to EF_REACH_MAX_MM + 0.3 (the quad margin) beyond a piece: the view keeps that
    // too (the export's 3.5 mm apron already holds it), so the view shows the same hairs as the export (viewReachMm).
    const stagesMm = this.stagesReachMm(input) * Renderer.debugFlags.viewReachShort;
    // the view apron: the export's formula (reach + 3 texels of the coarsest mip the gather reads + 8) without its rounding; the mip term follows the capture and frost blur only
    const still = viewApron(capReach, transmits, SCENE_REACH_MM, stagesMm, pxPerMm);
    // (a crumpled card: as far as the picture is moved in the part one sees)
    const wavy = project.crease ? wavyEdge(project) : null;
    const css = view.zoom * pxPerMm;
    const bendMm = wavy ? wavy.edge.reach(-view.panX / css, -view.panY / css, (view.viewportW - view.panX) / css, (view.viewportH - view.panY) / css) : 0;
    const apron = bendMm > 0 ? (sc: number) => still(sc) + Math.ceil((bendMm + 0.3) * pxPerMm * sc) : still;
    const within = [shown[0] - fr[0], shown[1] - fr[1], shown[2] - fr[0], shown[3] - fr[1]] as const;
    const planArgs = { S, vpW, vpH, frameW, frameH, within, budgetPx: VIEW_FRAME_MAX_PX, align: VIEW_ALIGN };
    // the settled plan (the pan margin, as far as the budget allows) and, for drafts, the draft plan (a small margin)
    // D3: the reach (the apron) is the floor of the margin at every scale; the budget lowers S_eff before it cuts the reach
    // (debugFlags.viewReach0 is the NEGATIVE CONTROL of gate G2's full-viewport row: the plan before D3, reach cut to the margin)
    const noReach = Renderer.debugFlags.viewReach0;
    const reachAt = noReach ? undefined : apron;
    // (debugFlags.viewMarginMax: gate G2's full-viewport row asks for NO pan slack, so that the edge band is exactly the reach)
    const panMax = Renderer.debugFlags.viewMarginMax ?? VIEW_PAN_MARGIN_MAX;
    const exactPlan = viewPlan({ ...planArgs, want: S, marginMax: noReach ? panMax : apron(S) + panMax, reachAt });
    // W2b D1: a pan on a frame that cannot hold one (no slack, or S_eff below S) is a draft at 0.5 S (or less: panDraftScaleFor) with a pan's worth of slack
    let want = want0;
    // (debugFlags.viewPanDraftOff is the NEGATIVE CONTROL of the owner-window pan rows of perf.mjs: no pan draft, so they must go red)
    // a PAN draft keeps its pan slack (at least VIEW_PAN_MIN_SLACK target px at the draft scale) ON TOP of the reach (W2c D3: the old "reach clamped to 128..256" left none)
    const panDraftMax = (sc: number) => (noReach ? draftMargin(apron(sc)) : apron(sc) + Math.max(draftMargin(apron(sc)), VIEW_PAN_MIN_SLACK));
    if (want0.panning && !want0.draft && S > 1 && !Renderer.debugFlags.viewPanDraftOff && panDraftWanted(exactPlan, S)) {
      const planAt = (sc: number) => viewPlan({ ...planArgs, want: sc, marginMax: panDraftMax(sc), reachAt, scaleStep: 1 / GLIDE_STEP });
      want = { scale: panDraftScaleFor(S, planAt), draft: true };
    }
    let plan = exactPlan;
    if (want.draft) {
      // a draft fits the frame there is (no allocation per glide step) unless that costs more than one glide step of scale
      const dMax = want0.panning ? panDraftMax(want.scale) : noReach ? draftMargin(apron(want.scale)) : Math.max(draftMargin(apron(want.scale)), apron(want.scale));
      const dArgs = { ...planArgs, want: want.scale, marginMax: dMax, reachAt, scaleStep: 1 / GLIDE_STEP };
      plan = viewPlan(dArgs);
      const cur = this.viewFrame;
      if (cur && (plan.need.w > cur.w || plan.need.h > cur.h)) {
        const inFrame = viewPlan({ ...dArgs, maxDims: { w: cur.w, h: cur.h } });
        if (inFrame.scale * GLIDE_STEP >= plan.scale) plan = inFrame;
      }
    }
    const cover = { frameRect: fr, within: shown, panX: view.panX, panY: view.panY, zoom: view.zoom, dpr: view.dpr, vpW, vpH };
    // a glide of the zoom that says where it lands: drawn for there, placed so that it can stay as long as possible
    const land = want0.land ?? null;
    let place: Landing = view, settled = exactPlan, short = 1;
    if (land) {
      const St = viewScale(land.zoom, view.dpr);
      const planAt = (v: Landing, scale: number, more: number) => {
        const a = { ...planArgs, S: viewScale(v.zoom, view.dpr), want: scale, marginMax: apron(scale) + more, reachAt: apron, scaleStep: 1 / GLIDE_STEP };
        const p = viewPlan(a), cur = this.viewFrame;
        if (!cur || (p.need.w <= cur.w && p.need.h <= cur.h)) return p;
        // (less room to pan rather than another frame)
        const q = viewPlan({ ...a, maxDims: { w: cur.w, h: cur.h } });
        return q.scale === p.scale ? q : p;
      };
      if (isViewScale(St)) settled = viewPlan({ ...planArgs, S: St, want: St, marginMax: apron(St) + panMax, reachAt: apron });
      short = Math.min(1, settled.scale / (settled === exactPlan ? S : St), exactPlan.scale / S);
      const scale = landingScale(S, isViewScale(St) ? settled.scale : St);
      place = widestView(view, land, scale, view.dpr);
      plan = planAt(place, scale, panMax);
      if (plan.scale !== scale && place !== view) plan = planAt((place = view), scale, panMax);
    }
    // keep the current region? Same scene (at its own scale), an acceptable scale, still covering the view with its apron
    let vf = this.viewFrame;
    let reg = this.viewRegion;
    const keep =
      !!vf && !!reg && !!vf.info && !!vf.sceneKey &&
      (land ? glideShows(reg.scale, S, short) : acceptsScale(reg.scale, S, plan.scale, want.draft)) &&
      regionCovers(reg, { ...cover, reach: noReach ? Math.min(apron(reg.scale), plan.margin) : apron(reg.scale) }) &&
      sameKey(this.viewSceneKey(input, reg), vf.sceneKey);
    if (!keep && want0.keptOnly) return null;
    if (!keep || !vf || !reg) {
      // the frame is sized for the settled plan whenever the draft fits in it (a glide then a settle never reallocate)
      const e = settled.need;
      const need = plan.need.w <= e.w && plan.need.h <= e.h ? e : plan.need;
      const dec = viewFrameDims(vf ? { w: vf.w, h: vf.h } : null, need, VIEW_FRAME_MAX_PX, t0, this.viewOversize);
      this.viewOversize = dec.oversizeSince;
      if (dec.realloc || !vf) {
        if (vf) this.disposeFrame(vf);
        this.viewFrame = null;
        this.makeRoom(dec.dims.w * dec.dims.h);
        vf = this.viewFrame = this.makeFrame(dec.dims.w, dec.dims.h);
      }
      reg = this.viewRegion = regionFor({ ...cover, panX: place.panX, panY: place.panY, zoom: place.zoom, scale: plan.scale, margin: plan.margin, size: { w: vf.w, h: vf.h } });
    }
    const f = vf;
    const r = reg;
    this.settlePending = false;
    if (!this.ready) {
      // (the Engine routes to the view only when ready; an explicit call during the warm-up draws the plain card)
      f.out.bind();
      const c = hexToRgb(project.background.color);
      gl.disable(gl.SCISSOR_TEST);
      gl.colorMask(true, true, true, true);
      gl.clearColor(c[0], c[1], c[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      f.sceneKey = null;
      f.capKey = null;
    } else if (raster && this.idleReady(NATIVE_PROGRAMS)) {
      // [A8] native raster: the native image is independent of the zoom; 'smooth' runs for the region only
      const tc = performance.now();
      const ran = this.nativeImage(input, raster, false);
      const ck = `native|${this.nativeVersion}|${r.tileX},${r.tileY},${r.w}x${r.h}|${r.scale}`;
      if (f.capKey !== ck) {
        this.native().smooth(f.out, r.tileX, r.tileY, r.fullW, r.fullH);
        f.capKey = ck;
        f.sceneKey = null;
        this.stats.capturePasses++;
        if (!ran.scene) this.stats.lastCaptureMs = performance.now() - tc;
      }
    } else {
      if (raster) this.settlePending = true;
      else this.freeNative();
      const sk = this.viewSceneKey(input, r);
      let sceneRan = false;
      if (!f.info || !f.sceneKey || !sameKey(sk, f.sceneKey)) {
        this.standInDrawn = false;
        const held = this.heldFor(input, r, f, want0.draft);
        f.info = this.sceneOnScreen(input, r, f);
        this.heldAfter(input, r, f, held, want0.draft);
        f.sceneKey = sk;
        f.capKey = null;
        sceneRan = true;
      } else if (this.relight(input, r, f)) f.capKey = null;
      const u = this.uniformsFor(input, r, f.info);
      const marks = this.marksFor(input);
      const marksOn = marks.data.length > 0 && this.idleReady([MARKS_PROGRAM]);
      if (marks.data.length > 0 && !marksOn) this.settlePending = true;
      const baseCk = `${captureUniformsKey(u)}|${captureSeed(project, rc)}|${Renderer.debugFlags.captureMask}|${marksOn ? marks.key : '-'}`;
      // the glare of a view frame: the export's whole-frame prepass (never a region's own pyramid), cached per scene + capture
      const glow = u.glowAmt > 0 && !Renderer.debugFlags.captureMask ? this.viewGlow(input, fr, r, f.info) : null;
      const by = `${baseCk}|${r.scale}|glow${glow ? this.viewGlowCache!.gen : '-'}`, ck = `${by}|${r.tileX},${r.tileY},${r.w}x${r.h}`;
      if (f.capKey !== ck) {
        const tc = performance.now();
        this.renderRegion(input, r, f, glow, marksOn ? marks : null, f.info, u, sceneRan ? this.freshOut(input, r, f, by) : null);
        this.lastCap = { r, glow, marks: marksOn ? marks : null, u };
        f.capFor = by;
        // (smaller copies for its soft shadow on the desk)
        if (f.cover) {
          gl.bindTexture(gl.TEXTURE_2D, f.out.textures[0]);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.bindTexture(gl.TEXTURE_2D, null);
        }
        f.capKey = ck;
        if (!sceneRan) this.stats.lastCaptureMs = performance.now() - tc;
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const origin = snapOrigin(fr, view.panX, view.panY, S, view.dpr);
    const tex = f.out.textures[0];
    const lr = this.lastResult;
    this.drawnView = { ...view };
    this.drawnShown = shown;
    if (lr && lr.mode === 'view' && lr.texture === tex && lr.region === r && (!lr.shown || sameKey(lr.shown, shown)) && lr.devOrigin && lr.devOrigin[0] === origin[0] && lr.devOrigin[1] === origin[1] && lr.exact === (r.scale === S)) return lr;
    this.lastResult = {
      mode: 'view',
      texture: tex,
      width: r.w,
      height: r.h,
      rect: [r.cx0, r.cy0, r.cx1, r.cy1],
      frameRect: [fr[0], fr[1], fr[2], fr[3]],
      presentAs: layout.presentAs,
      region: r,
      ...(f.cover ? { cut: true, shown } : {}),
      ...(project.crease ? { bent: this.bentIn(f) } : {}),
      exact: r.scale === S,
      draft: r.scale !== exactPlan.scale,
      devOrigin: origin,
    };
    this.lastRenderMs = performance.now() - t0;
    this.noteMemory();
    return this.lastResult;
  }

  /** [W2] Scene key of a view region: the scene at the region's scale plus where the region lies (design 3.2). */
  protected viewSceneKey(input: RenderInput, r: ViewRegion): unknown[] {
    return named([...this.sceneKey(input, r.scale), r.tileX, r.tileY, r.w, r.h, r.scale.toFixed(6)]);
  }

  /**
   * [W2] The view frame's glare: the export's whole-frame prepass (glowPrepass at the plan's global scale, independent of S
   * and of the pan), built once per scene + capture. Its uv map is the export's own formula for this region's frame size, so
   * the region reads exactly the glare an export of scale S reads. The key is what the prepass itself is drawn from: the
   * capture at ITS scale. (It was that of the region: another at every zoom step, and the whole card was drawn again each time.)
   */
  protected viewGlow(input: RenderInput, fr: readonly number[], r: ViewRegion, info: SceneInfo): GlowSource {
    const k = this.viewGlowKey(input, fr, r.scale, info);
    if (!k) return null;
    const { gScale, d, key } = k;
    let c = this.viewGlowCache;
    // (a held piece laid over: the glare stays as it was while the hand moves, and is made anew at rest: render/heldAbove.ts)
    if (c && this.heldAbove?.use) this.glowLoose = true;
    else if (!c || !sameKey(c.key, key)) {
      // (its frame stays while the card is being changed: made and thrown away for every step of a drag it cost more than the drawing)
      const g = this.glowPrepass(input, fr, gScale, r.fullW, r.fullH, (w, h) => {
        if (this.glowFrame && (this.glowFrame.w !== w || this.glowFrame.h !== h)) this.glowFrame = (this.disposeFrame(this.glowFrame), null);
        return (this.glowFrame ??= this.makeFrame(w, h));
      }, (w, h) => {
        if (this.glowKept && (this.glowKept.width !== w || this.glowKept.height !== h)) this.glowKept = (this.glowKept.dispose(), null);
        const gl = this.kit.gl;
        return (this.glowKept ??= this.kit.target(w, h, [this.floatTargets ? { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT } : { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }]));
      });
      this.noteMemory();
      this.glowLoose = !!this.glowFrame?.loose;
      // (kept for the next change, while there is room)
      if (this.gpuAccounting().steadyBytes <= UNDER_MAX_BYTES) this.restUnder();
      else if (this.glowFrame) this.glowFrame = (this.disposeFrame(this.glowFrame), null);
      if (!g || g === 'own') return null;
      c = this.viewGlowCache = { key, tex: g.tex, pFullW: d.fullW, pFullH: d.fullH, pw: d.padW, ph: d.padH, gen: ++this.viewGlowGen };
    }
    // buildGlow's map, for this frame size: export frame px -> prepass frame px -> U1 uv
    return { tex: c.tex, map: [c.pFullW / r.fullW / c.pw, c.pFullH / r.fullH / c.ph, 0, 0] };
  }

  /** What viewGlow's picture is made from at view scale `S`: null where there is no glare prepass. */
  private viewGlowKey(input: RenderInput, fr: readonly number[], S: number, info: SceneInfo) {
    const project = input.project;
    const plan = planCapture(project, renderedCapture(project), S, S, { export: true, tiled: true });
    if (!plan.globalGlow) return null;
    const gScale = plan.globalGlow.scale;
    const d = glowPrepassDims(fr, gScale);
    return { gScale, d, key: named([...this.sceneKey(input, -gScale), captureUniformsKey(this.uniformsFor(input, glowRegion(fr, d), info)), captureSeed(project, renderedCapture(project))]) };
  }

  /**
   * At fit, after a picture: is the view's glare made yet? If not it is made, whole, once the hand has been away or still for
   * GLOW_AHEAD_MS and no program is compiling (one timer, begun anew by every picture at fit; put off again while the hand is at it).
   * It is the very picture the first zoom past 1 would make: viewGlow at a view scale whose prepass scale is that of every view scale
   * (the card's long side over 1024 px; a smaller card is left alone, as is one without a glare).
   */
  private glowAhead(input: RenderInput, info: SceneInfo, glare: boolean): void {
    const fr = layoutOf(input.project).frameRect, k = glare && !Renderer.debugFlags.captureMask ? this.viewGlowKey(input, fr, 1, info) : null;
    this.glowSoon = k && k.gScale < 1 && !(this.viewGlowCache && sameKey(this.viewGlowCache.key, k.key)) ? { input, info } : null;
    clearTimeout(this.glowTimer);
    this.glowTimer = this.glowSoon ? setTimeout(() => this.glowNow(), GLOW_AHEAD_MS) : 0;
  }
  /** Is the card on screen still the one seen straight down that glowAhead was for? (A 3D mode may be showing it from the side.) */
  protected straightOnScreen(): boolean {
    return true;
  }
  /**
   * A zoom goes in before the glare was made ahead, and is near the close view (a notch of the wheel is a twentieth): it is made between two
   * pictures, in a turn of its own. The first close view made it beside itself, and that picture took twice as long (the page's part of it as well as
   * the chip's). It is drawn once either way; where the zoom stops short of 1 it would have been made GLOW_AHEAD_MS later.
   */
  private glareOnTheWay(now: number, landing: number): void {
    if (!(landing > now && landing >= GLARE_NEAR) || !this.glowSoon || this.glareTurn) return;
    this.glareTurn = setTimeout(() => {
      this.glareTurn = 0;
      this.makeGlare();
    }, 0);
  }
  private glareTurn: ReturnType<typeof setTimeout> | 0 = 0;
  private glowNow(): void {
    this.glowTimer = 0;
    if (!this.glowSoon) return;
    if (this.kit.hand() !== 0 || this.kit.pendingCount) return void (this.glowTimer = setTimeout(() => this.glowNow(), GLOW_AHEAD_MS));
    if (!this.makeGlare()) return;
    this.glowAheadMade++;
    // (sent off now: kept back, it is done only when somebody asks the graphics process for something, and that was the first drag, which copies
    //  the picture on screen: drawing in software it stood still for 2.3 s, seconds after the glare was asked for)
    this.kit.gl.flush();
  }
  /** The glare of `glowSoon`, now. False: the card is not on screen that way any more. */
  private makeGlare(): boolean {
    const s = this.glowSoon;
    if (!s || this.kit.gl.isContextLost() || this.lastResult?.mode === 'view' || !this.straightOnScreen()) return false;
    clearTimeout(this.glowTimer);
    this.glowTimer = 0;
    this.glowSoon = null;
    // (whole, not mended from what it was: the picture the zoom then shows is exact)
    this.viewGlowCache = null;
    if (this.glowFrame) this.glowFrame.held = null;
    const fr = layoutOf(s.input.project).frameRect, w = fr[2] - fr[0], h = fr[3] - fr[1], S = 1.0001;
    this.viewGlow(s.input, fr, { scale: S, fullW: Math.round(w * S), fullH: Math.round(h * S) } as ViewRegion, s.info);
    return true;
  }

  /**
   * [W2] The pixels of the view frame's region (dev hook `Engine.readViewRegion`, tests/zoom/equiv.mjs): null when the
   * last frame was drawn by the whole-frame path. Row 0 is the region's top row, as renderToPixels returns.
   */
  readViewRegion(): { S: number; tileX: number; tileY: number; width: number; height: number; data: Uint8Array } | null {
    const lr = this.lastResult;
    const f = this.viewFrame;
    const r = this.viewRegion;
    if (!lr || lr.mode !== 'view' || !f || !r) return null;
    const gl = this.kit.gl;
    f.out.bind();
    const data = new Uint8Array(r.w * r.h * 4);
    gl.readPixels(0, 0, r.w, r.h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { S: r.scale, tileX: r.tileX, tileY: r.tileY, width: r.w, height: r.h, data };
  }

  /**
   * [RV5] Settled-frame stage (Engine calls it ~150 ms after the last frame). Optical captures have none. [A8] Phase A:
   * a native raster mode whose scene was drawn as a 1x draft asks for the full supersample, and a frame drawn without
   * a stage whose idle program was still compiling asks again until it is ready (no CPU stage yet: error diffusion
   * and adaptive palettes come with phase C). True = render again (the Engine requests a frame).
   */
  settle(): boolean {
    if (!this.settlePending) return false;
    this.nativeWantFull = true;
    return true;
  }

  /** [A3] Draw counters (harness `capture-edit`: proof that a capture-only edit does not re-render the scene). */
  readonly stats: RenderStats & { captureDraws: number } = { sceneRenders: 0, pieceDraws: 0, capturePasses: 0, captureDraws: 0, lastCaptureMs: 0 };

  /** The on-screen display bitmap of the look programs (RG8, one texel per font dot): re-uploaded only when its text changes. */
  protected osdTex: { key: string; tex: WebGLTexture } | null = null;

  /**
   * The OSD texture of a look. Call it BEFORE the program's textures are bound (creating a texture binds it on the active unit).
   */
  protected osdTexture(look: ScreenLook): WebGLTexture {
    const gl = this.kit.gl;
    if (!this.osdTex || this.osdTex.key !== look.osd.key) {
      if (this.osdTex) gl.deleteTexture(this.osdTex.tex);
      const tex = this.kit.texture({ width: OSD_W, height: OSD_H, internalFormat: gl.RG8, format: gl.RG, type: gl.UNSIGNED_BYTE, data: look.osd.data, filter: gl.NEAREST, wrap: gl.CLAMP_TO_EDGE });
      this.osdTex = { key: look.osd.key, tex };
    }
    return this.osdTex.tex;
  }

  /** `time` = the look clock in seconds (lookTimeFor in the viewport, always 0 in exports). `osdTex` from osdTexture(look). */
  protected setLook(p: Program, look: ScreenLook, time: number, osdTex: WebGLTexture): void {
    const osd = look.osd;
    p.f('u_look', look.kind).f('u_lookA', ...look.a).f('u_lookB', ...look.b).f('u_lookLines', look.lines).f('u_lookTime', time)
      .f('u_osdPlay', osd.play?.w ?? 0, osd.play?.h ?? 0, osd.play?.row ?? 0, look.osdPlace[0])
      .f('u_osdStamp', osd.stamp?.w ?? 0, osd.stamp?.h ?? 0, osd.stamp?.row ?? 0, look.osdPlace[1])
      .tex('u_osdTex', osdTex);
  }

  /** True while the look in this input animates in the viewport (VHS with Animate on): the Engine then re-presents on a timer. */
  lookAnimates(input: RenderInput): boolean {
    return screenLookFor(resolveCapture(input.project.finish)).animate;
  }

  present(result: RenderResult, view: ViewState, input: RenderInput): void {
    const gl = this.kit.gl;
    const W = Math.max(1, Math.round(view.viewportW * view.dpr));
    const H = Math.max(1, Math.round(view.viewportH * view.dpr));
    const project = input.project;
    const { widthPx, heightPx, dpi } = project.canvas;
    const rect = result.rect ?? [0, 0, widthPx, heightPx];
    const fr = result.frameRect ?? rect;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.DEPTH_TEST);
    // [A3] presentAs 'card': the frame lies on the desk; with the table in the render its margin fades into the desk,
    // otherwise the frame casts a drop shadow. [A5] 'print' (instant photo): a print on the desk, always shadowed
    const lay = layoutOf(project);
    const showTable = lay.surround === 'table' && (result.presentAs ?? lay.presentAs) !== 'print';
    if (!this.ready && !this.kit.isReady('render-present', PRESENT_VS, PRESENT_FS)) {
      gl.clearColor(0.24, 0.22, 0.2, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    // the sheet whose own edge is the edge of the picture: it shapes the shadow on the desk and the outline
    const ownEdge = fr[0] === 0 && fr[1] === 0 && fr[2] === project.canvas.widthPx && fr[3] === project.canvas.heightPx ? this.sheetOf(project, true) : null;
    // (a print or a scan that lies on the desk is cut straight)
    const corner = (result.presentAs ?? lay.presentAs) === 'print' || showTable ? null : cornerOf(ownEdge, project.lighting.rig?.unevenness ?? 1);
    // (1) the WORLD pass, full frame: the mat on the table in the rig's light (render-desk). A warm-up that timed out
    // before it was compiled draws a flat desk instead of stalling on a synchronous compile.
    const parts = Renderer.debugFlags.presentParts;
    const deskReady = this.ready || this.kit.isReady('render-desk', DESK_VS, DESK_FS);
    // [W2] a view frame's PICTURE sits at the snapped device origin (whole device px: a pan moves it by whole px, no
    // resampling; design 3.2, Q7, Z11); the desk and the card's edge coverage keep the true pan, like the overlays
    const vr = result.mode === 'view' ? result.region : undefined;
    const S = viewScale(view.zoom, view.dpr);
    const origin = vr ? snapOrigin(fr, view.panX, view.panY, S, view.dpr) : null;
    const { panX, panY } = view;
    // a crumpled card without a table in the picture: the desk shows behind its wavy edge
    const found = project.crease && !this.cardAway && (result.presentAs ?? 'card') === 'card' ? wavyEdge(project) : null;
    const wavy = found?.in === 'sheet' ? found.edge : null;
    // a card with a shape, or with pieces that stick out: the same
    const cut = !!result.cut && !this.cardAway;
    if (parts === 'card' || parts === 'cardWhite') {
      const v = parts === 'card' ? 0 : 1;
      gl.clearColor(v, v, v, v);
      gl.clear(gl.COLOR_BUFFER_BIT);
    } else if (deskReady) {
      const spec = surfaceForView(view.workSurface, project.canvas);
      const li = computeLight(project);
      // the camera look of the desk (noise, tone, white balance); the working view (Render off) keeps the plain desk
      const capture = deskCaptureFor({
        capture: renderedCapture(project), rig: li.rig, lightDir: li.dir, working: isWorkingView(project), zoom: view.zoom, dpr: view.dpr,
        canvas: project.canvas, legacy: legacyLook(project.finish),
      });
      const u = deskFrameUniforms({
        spec, zoom: view.zoom, panX, panY, dpr: view.dpr, vpW: W, vpH: H, canvas: project.canvas,
        frameRect: fr as [number, number, number, number], tableInRender: showTable, light: deskLightFor(li), capture,
        rim: cut ? undefined : ownEdge?.rim,
      });
      // (a rectangle turned inside out lies infinitely far away from everything: no hole, no shadow; its middle stays, for the lamp)
      if (this.cardAway || wavy || cut) {
        const [x0, y0, x1, y1] = u.u_cardRect as readonly number[];
        u.u_cardRect = [x1 + 1e4, y1 + 1e4, x0 - 1e4, y0 - 1e4];
      }
      const run = (margin: number): void => {
        const d = this.prog('render-desk').use();
        for (const { name, type } of DESK_UNIFORMS) {
          const v = name === 'u_margin' ? margin : u[name];
          if (type === 'int') d.i(name, v as number);
          else if (typeof v === 'number') d.f(name, v);
          else d.f(name, ...(v as readonly number[]));
        }
        this.kit.drawQuad();
      };
      // (one picture of it serves until its look or the view changes: matKept.ts)
      if (Renderer.debugFlags.matAnew) run(0);
      else (this.matKept ??= new MatKept(this.kit)).put(u, W, H, run);
    } else {
      gl.clearColor(0.24, 0.22, 0.2, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    if (input.candle?.lit && !this.cardAway) this.candlePass?.desk([W, H], view, project, input.candle.light, this.flame);
    if (parts === 'desk' || this.cardAway) return;
    // (2) the CARD composite over it: premultiplied (rgb x coverage, coverage), so the card interior is the frame's own pixel
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // VHS / CRT capture: the look composites (uniform-free for every other mode: the plain programs below run untouched).
    // Mode comes from the resolved capture, not renderedCapture: vhs / crt are not shipped capture-chain features yet.
    const look = screenLookFor(resolveCapture(project.finish));
    if (wavy || cut) {
      const pxPerMm = dpi / 25.4, k = vr ? vr.scale / S : 0;
      const put = {
        tex: result.texture, mips: !vr, exact: vr?.scale === S, vp: [W, H] as [number, number], view, pxPerMm,
        // device px -> texels of the picture: a view's lies at the snapped origin (as render-present-view), a whole one at the true pan
        to: (vr && origin ? [origin[0] + vr.tileX / k, origin[1] + vr.tileY / k, k, k]
          : [(panX + rect[0] * view.zoom) * view.dpr, (panY + rect[1] * view.zoom) * view.dpr, result.width / ((rect[2] - rect[0]) * view.zoom * view.dpr), result.height / ((rect[3] - rect[1]) * view.zoom * view.dpr)]) as [number, number, number, number],
        perMm: pxPerMm * (vr ? vr.scale : result.width / (rect[2] - rect[0])),
        last: (vr ? [Math.min(vr.w, vr.fullW - vr.tileX) - 1, Math.min(vr.h, vr.fullH - vr.tileY) - 1] : [result.width - 1, result.height - 1]) as [number, number],
        light: deskLightFor(computeLight(project)), shade: input.candle?.lit ? 0.35 : 1,
      };
      if (cut) (this.cutSheet ??= new CutSheet(this.kit)).onDesk({ ...put, frame: result.shown ?? fr });
      else this.edges().onDesk(wavy!, { ...put, moved: !!result.bent, holes: this.seenThrough(input) });
      gl.disable(gl.BLEND);
      return;
    }
    const lookName = vr && origin ? LOOK_PRESENT_VIEW : LOOK_PRESENT;
    // (the app does not wait for it on the main thread; tests and the harness compile it here)
    if (look.kind > 0 && (!this.deferFullPiece || this.lookSoon(lookName))) {
      const osdTex = this.osdTexture(look);
      const lp = this.idleProg(lookName);
      setCorner(lp.use(), corner, dpi / 25.4).tex('u_tex', result.texture)
        .f('u_frameRect', fr[0], fr[1], fr[2], fr[3])
        .f('u_pan', view.panX, view.panY).f('u_zoom', view.zoom).f('u_dpr', view.dpr).f('u_vp', W, H)
        .f('u_pxPerMm', dpi / 25.4).f('u_tableFade', showTable ? 1 : 0);
      if (vr && origin) {
        lp.f('u_region', vr.tileX, vr.tileY, vr.w, vr.h)
          .f('u_devOrigin', origin[0] + Renderer.debugFlags.viewSnapOffset, origin[1] + Renderer.debugFlags.viewSnapOffset)
          .f('u_k', vr.scale / S);
      } else lp.f('u_texRect', rect[0], rect[1], rect[2], rect[3]);
      this.setLook(lp, look, lookTimeFor(look, performance.now()), osdTex);
      this.kit.drawQuad();
      gl.disable(gl.BLEND);
      return;
    }
    if (vr && origin) {
      setCorner(this.prog('render-present-view').use(), corner, dpi / 25.4)
        .tex('u_tex', result.texture)
        .f('u_region', vr.tileX, vr.tileY, vr.w, vr.h)
        // (viewSnapOffset: the NEGATIVE CONTROL of the Z11 overlay row, a deliberately broken snap; 0 in the app)
        .f('u_devOrigin', origin[0] + Renderer.debugFlags.viewSnapOffset, origin[1] + Renderer.debugFlags.viewSnapOffset)
        .f('u_k', vr.scale / S)
        .f('u_exact', vr.scale === S ? 1 : 0)
        .f('u_frameRect', fr[0], fr[1], fr[2], fr[3])
        .f('u_pan', panX, panY)
        .f('u_zoom', view.zoom)
        .f('u_dpr', view.dpr)
        .f('u_vp', W, H)
        .f('u_pxPerMm', dpi / 25.4)
        .f('u_tableFade', showTable ? 1 : 0);
      this.kit.drawQuad();
      gl.disable(gl.BLEND);
      return;
    }
    const p = this.prog('render-present');
    setCorner(p.use(), corner, dpi / 25.4)
      .tex('u_tex', result.texture)
      .f('u_texRect', rect[0], rect[1], rect[2], rect[3])
      .f('u_frameRect', fr[0], fr[1], fr[2], fr[3])
      .f('u_pan', view.panX, view.panY)
      .f('u_zoom', view.zoom)
      .f('u_dpr', view.dpr)
      .f('u_vp', W, H)
      .f('u_pxPerMm', dpi / 25.4)
      .f('u_tableFade', showTable ? 1 : 0);
    this.kit.drawQuad();
    gl.disable(gl.BLEND);
  }

  /**
   * Export: the frame at `scale`, outputSize(layout, scale) px (A3: the frame rect, table margin included), in
   * seam-free tiles (plan.ts tileGrid). Every tile renders its apron (scene + capture reach, RV10); a capture with
   * glare reads ONE whole-frame glare prepass in every tile, so all tilings see the same glare.
   */
  renderToPixels(input: RenderInput, scale: number): { width: number; height: number; data: Uint8Array } {
    const gl = this.kit.gl;
    const project = input.project;
    const capture = renderedCapture(project);
    const layout = layoutOf(project);
    // [A5] the frame (sceneRect + a bordered layout's border, painted by the capture pass outside imageRect)
    const rect = layout.frameRect;
    const { w: fullW, h: fullH } = outputSize(layout, scale);
    const sx = fullW / (rect[2] - rect[0]);
    const sy = fullH / (rect[3] - rect[1]);
    const maxTex = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, 8192);
    const maxTile = Math.min(Renderer.debugFlags.maxTile > 0 ? Renderer.debugFlags.maxTile : 4096, maxTex);
    const plan = planCapture(project, capture, sx, sx, { export: true, tiled: true });
    if (plan.raster && !Renderer.debugFlags.captureMask) return this.cutPixels(input, this.nativeToPixels(input, plan.raster, fullW, fullH, plan.alignPx, maxTile), false);
    // [R2] [RV10] seam-free tiling: rendered origins on whole alignPx, the apron (scene + capture neighbourhood)
    // ALWAYS rendered, so the outer frame border sees the same neighbourhood in every tiling
    const pxPerMm = project.canvas.dpi / 25.4;
    const alignPx = plan.alignPx;
    const wavy = project.crease ? wavyEdge(project) : null;
    const bendMm = wavy?.in === 'scene' ? wavy.edge.reach(0, 0, wavy.edge.widthMm, wavy.edge.heightMm) + 0.3 : 0;
    const apronPx = apronFor(SCENE_REACH_MM + bendMm + plan.reachMm, pxPerMm, sx, Math.max(plan.glowLevels, gatherLevel(plan.reachMm * pxPerMm * sx)), alignPx);
    const tiles = tileGrid(fullW, fullH, apronPx, alignPx, maxTile);
    const data = new Uint8Array(fullW * fullH * 4);
    // one frame per rendered size (edge tiles are smaller), freed at the end
    const frames = new Map<string, Frame>();
    const frameOf = (w: number, h: number): Frame => {
      const fk = `${w}x${h}`;
      let f = frames.get(fk);
      if (!f) frames.set(fk, (f = this.makeFrame(w, h)));
      return f;
    };
    const marks = this.marksFor(input);
    let bent = false;
    try {
      let glow: GlowSource = null;
      if (plan.globalGlow && !Renderer.debugFlags.captureMask) glow = this.glowPrepass(input, rect, plan.globalGlow.scale, fullW, fullH, frameOf);
      for (const t of tiles) {
        const f = frameOf(t.rw, t.rh);
        const reg: Region = { cx0: rect[0] + t.rx / sx, cy0: rect[1] + t.ry / sy, cx1: rect[0] + (t.rx + t.rw) / sx, cy1: rect[1] + (t.ry + t.rh) / sy, w: t.rw, h: t.rh, scale: sx, tileX: t.rx, tileY: t.ry, fullW, fullH };
        this.renderRegion(input, reg, f, glow, marks);
        bent = this.bentIn(f);
        f.out.bind();
        const buf = new Uint8Array(t.w * t.h * 4);
        // GL row 0 is the frame's top row (drawScene's view matrix), as are the PNG's
        gl.readPixels(t.x - t.rx, t.y - t.ry, t.w, t.h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        if (t.w === fullW) data.set(buf, t.y * fullW * 4);
        else for (let r = 0; r < t.h; r++) data.set(buf.subarray(r * t.w * 4, (r + 1) * t.w * 4), ((t.y + r) * fullW + t.x) * 4);
      }
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      for (const f of frames.values()) this.disposeFrame(f);
    }
    this.lastExport = { tiles, apronPx, alignPx, width: fullW, height: fullH };
    // VHS / CRT: the screen look over the finished whole frame (every other mode returns the tiles untouched, as before)
    const look = screenLookFor(resolveCapture(project.finish));
    if (look.kind > 0) this.lookPixels(data, fullW, fullH, look, maxTex);
    return this.cutPixels(input, { width: fullW, height: fullH, data }, bent);
  }

  /**
   * The VHS / CRT look over a finished export frame, in place: the pixels go up as one texture, the look program draws them
   * into a target, and they are read back. The look reads neighbours across the whole frame (curvature, glow, smear), so it
   * cannot run per tile; a frame larger than the GPU's texture limit keeps its plain pixels.
   */
  protected lookPixels(data: Uint8Array, w: number, h: number, look: ScreenLook, maxTex: number): void {
    if (w > maxTex || h > maxTex) return;
    const gl = this.kit.gl;
    const osdTex = this.osdTexture(look);
    const src = this.kit.texture({ width: w, height: h, data });
    const out = this.kit.target(w, h, [{ internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }]);
    try {
      out.bind();
      gl.disable(gl.BLEND);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.DEPTH_TEST);
      const p = this.kit.program(LOOK_EXPORT, PRESENT_VS, LOOK_EXPORT_FS);
      p.use().tex('u_tex', src).f('u_size', w, h);
      this.setLook(p, look, 0, osdTex); // exports are deterministic: the look clock stays at 0
      this.kit.drawQuad();
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      out.dispose();
      gl.deleteTexture(src);
    }
  }

  /**
   * [W2] One region of the frame into f: the scene (unless `info` says f.acc already holds it), the capture passes with
   * `glow`, the capture's marks. The body of every export tile AND of the view frame, so both produce the same pixels for
   * the same region (gate G2). `u` = the capture uniforms when the caller already computed them.
   */
  protected renderRegion(input: RenderInput, reg: Region, f: Frame, glow: GlowSource, marks: { data: Float32Array; key: string } | null, info?: SceneInfo, u?: ReturnType<Renderer['uniformsFor']>, boxes: Box[] | null = null): SceneInfo {
    const si = info ?? this.sceneAndCandle(input, reg, f);
    this.runCapture(input, reg, f, si, glow, u, boxes);
    if (marks && marks.data.length > 0 && !Renderer.debugFlags.captureMask) this.optical().marks(f.out, marks.data, marks.key, marksMap(reg), boxes);
    if (f.cover) this.cutSheet!.end(f.out, f.cover);
    return si;
  }

  /**
   * [A8] Export of a native raster mode: the native image at the full supersample (whole textures: no apron), then
   * 'smooth' per tile in global frame coordinates (tiles cannot seam). Waits for (compiles) its programs.
   */
  protected nativeToPixels(input: RenderInput, raster: RasterSpec, fullW: number, fullH: number, alignPx: number, maxTile: number): { width: number; height: number; data: Uint8Array } {
    const gl = this.kit.gl;
    for (const n of NATIVE_PROGRAMS) this.idleProg(n);
    this.nativeImage(input, raster, true);
    const ns = this.native();
    const tiles = tileGrid(fullW, fullH, 0, alignPx, maxTile);
    const data = new Uint8Array(fullW * fullH * 4);
    const targets = new Map<string, RenderTarget>();
    try {
      for (const t of tiles) {
        const k = `${t.rw}x${t.rh}`;
        let out = targets.get(k);
        if (!out) targets.set(k, (out = this.kit.target(t.rw, t.rh, [{ internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }])));
        ns.smooth(out, t.rx, t.ry, fullW, fullH);
        out.bind();
        const buf = new Uint8Array(t.w * t.h * 4);
        gl.readPixels(t.x - t.rx, t.y - t.ry, t.w, t.h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        if (t.w === fullW) data.set(buf, t.y * fullW * 4);
        else for (let r = 0; r < t.h; r++) data.set(buf.subarray(r * t.w * 4, (r + 1) * t.w * 4), ((t.y + r) * fullW + t.x) * 4);
      }
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      for (const t of targets.values()) t.dispose();
    }
    this.lastExport = { tiles, apronPx: 0, alignPx, width: fullW, height: fullH };
    return { width: fullW, height: fullH, data };
  }

  /** [A8] The native rasters of the current native capture (harness `dump=native`): encoded RGBA8, native size. */
  readNative(): { width: number; height: number; data: Uint8Array } | null {
    const ns = this.nativeStage;
    if (!ns || !this.nativeInfo) return null;
    const gl = this.kit.gl;
    const t = ns.outTarget();
    t.bind();
    const data = new Uint8Array(t.width * t.height * 4);
    gl.readPixels(0, 0, t.width, t.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { width: t.width, height: t.height, data };
  }

  /**
   * [RV10] The whole-frame glare prepass of an export: the scene at `gScale` (long side <= 1024 px), its 'lin' and
   * pyramid; returns the up-chain U1 + its uv map in export frame px. Rendered once per export.
   */
  protected glowPrepass(input: RenderInput, rect: readonly number[], gScale: number, exportW: number, exportH: number, frameOf: (w: number, h: number) => Frame, keep?: (w: number, h: number) => RenderTarget): GlowSource {
    const d = glowPrepassDims(rect, gScale), { fullW, fullH, padW, padH } = d;
    const f = frameOf(padW, padH);
    const reg = glowRegion(rect, d);
    const info = f === this.glowFrame ? this.sceneOnScreen(input, reg, f) : this.sceneAndCandle(input, reg, f);
    const u = this.uniformsFor(input, reg, info);
    const seed = captureSeed(input.project, renderedCapture(input.project));
    return this.optical().buildGlow({ acc: f.acc, w: padW, h: padH, tileX: 0, tileY: 0, fullW, fullH, seed }, u, exportW, exportH, keep);
  }

  /** [A10] The next render() re-runs only the capture passes (harness `perf` CAPTURE timing; the scene is kept). */
  invalidateCapture(): void {
    for (const f of this.frames) f.capKey = null;
    if (this.viewFrame) this.viewFrame.capKey = null;
    if (this.nativeStage) this.nativeStage.devKey = null;
  }

  /** [A10] Compiles every idle program now (harness: timings without the async warm-up path). */
  compileIdleNow(): void {
    for (const [n] of CAPTURE_IDLE_PROGRAMS_SRC) this.idleProg(n);
  }

  /** Forces the next render() to redraw even if nothing changed (e.g. after async resources arrived). */
  invalidate(): void {
    for (const f of this.viewFrame ? [...this.frames, this.viewFrame] : this.frames) {
      f.sceneKey = null;
      f.capKey = null;
      f.drawn = f.held = null;
    }
    for (const f of this.partFrames) f.drawn = null;
    this.viewGlowCache = null;
    if (this.glowFrame) this.glowFrame.drawn = this.glowFrame.held = null;
    if (this.nativeStage) {
      this.nativeStage.sceneKey = null;
      this.nativeStage.devKey = null;
    }
  }

  /** Puts a piece that is not on the card yet on the graphics card, a texture at a time (Engine.readyAhead). */
  *piecesAhead(built: BuiltLayer, pxPerMm: number): Generator<void, void> {
    for (const p of built.pieces) {
      yield* this.cache.ahead(p, ...coverage(p, pxPerMm, built.buildScale));
      // (and what a drawing would first look up in all of its texels)
      maxLift(p.fields);
      yield;
      meanColor(p);
      yield;
    }
  }

  /** Free textures of piece versions not in `keep`. */
  gc(keep: Set<string>): void {
    this.cache.gc(keep);
    this.craftPass?.gc(keep);
  }

  dispose(): void {
    const gl = this.kit.gl;
    this.steps?.dispose();
    this.steps = null;
    this.heldOff();
    this.heldTimer?.stop();
    this.heldPressOff();
    if (this.heldFence) this.kit.gl.deleteSync(this.heldFence);
    this.heldAbove?.dispose();
    this.heldAbove = null;
    clearTimeout(this.glowTimer);
    this.glowSoon = null;
    this.candlePass?.dispose();
    this.candlePass = null;
    dropFolds(this.kit);
    this.cache.dispose();
    this.craftPass?.dispose();
    this.craftPass = null;
    for (const f of this.frames) this.disposeFrame(f);
    this.frames = [];
    this.matKept?.free();
    this.matKept = null;
    if (this.viewTimer) clearTimeout(this.viewTimer);
    this.viewTimer = 0;
    if (this.wholeTimer) clearTimeout(this.wholeTimer);
    this.wholeTimer = 0;
    if (this.spareTimer) clearTimeout(this.spareTimer);
    this.spareTimer = 0;
    this.disposeViewFrame();
    if (this.underTimer) clearTimeout(this.underTimer);
    this.underTimer = 0;
    this.freeKept();
    this.glowKept?.dispose();
    this.glowKept = null;
    this.viewGlowCache = null;
    if (this.bg) gl.deleteTexture(this.bg.tex);
    this.bg = null;
    gl.deleteTexture(this.noise);
    if (this.paperTexture) gl.deleteTexture(this.paperTexture);
    if (this.paperTexture2) gl.deleteTexture(this.paperTexture2);
    if (this.crumpleTexture) gl.deleteTexture(this.crumpleTexture);
    if (this.foilTexture) gl.deleteTexture(this.foilTexture);
    for (const t of this.ownTiles.values()) gl.deleteTexture(t);
    if (this.wearTexture) gl.deleteTexture(this.wearTexture);
    if (this.peelTex?.tex) gl.deleteTexture(this.peelTex.tex);
    this.peelTex = null;
    this.spillPass?.dispose();
    this.spillPass = null;
    this.burnPass?.dispose();
    this.burnPass = null;
    for (const c of this.beyondComes.values()) c.stop.abort();
    this.beyondComes.clear();
    this.beyondWait = null;
    this.creases?.rest();
    this.creases = null;
    this.sheetPass?.rest();
    this.cornerKeep?.rest();
    this.cornerKeep = null;
    this.tears?.rest();
    this.tears = null;
    this.fireTears?.rest();
    this.fireTears = null;
    this.tear = null;
    this.holdCorner = NO_RIM;
    for (const q of this.ownLines) gl.deleteTexture(q.tex.tex);
    this.ownLines = [];
    this.sheetPass = null;
    this.edgeWarp?.rest();
    this.edgeWarp = null;
    if (this.osdTex) gl.deleteTexture(this.osdTex.tex);
    this.osdTex = null;
    this.paperTexture = null;
    this.paperTexture2 = null;
    this.crumpleTexture = null;
    this.foilTexture = null;
    this.ownTiles.clear();
    this.wearTexture = null;
    this.lastResult = null;
    this.opticalStage?.dispose();
    this.opticalStage = null;
    this.freeNative();
    this.env.dispose();
    this.envFrame = null;
    this.glue.dispose();
  }

  /** A tape's own line (build/ownTear.ts tapeTear) as a texture for the keep pass (render/cornerKeep.ts). */
  private ownLineTex(e: OwnEdge): OwnLineTex {
    const had = this.ownLines.find((q) => q.edge === e);
    if (had) return had.tex;
    const gl = this.kit.gl, tex = this.kit.texture({ width: e.w, height: e.h, internalFormat: gl.R16F, format: gl.RED, type: gl.FLOAT, data: e.f, filter: gl.LINEAR, wrap: gl.CLAMP_TO_EDGE });
    const out: OwnLineTex = { tex, at: [e.x0 - 0.5 * e.cell, e.y0 - 0.5 * e.cell, 1 / (e.cell * e.w), 1 / (e.cell * e.h)] };
    this.ownLines.push({ edge: e, tex: out });
    while (this.ownLines.length > 16) gl.deleteTexture(this.ownLines.shift()!.tex.tex);
    return out;
  }

  // ------------------------------------------------------------------ scene
  /**
   * [RV5] Scene cache key: every project field the scene passes read, by identity, EXCEPT finish (withCapture
   * rewrites the legacy mirrors on every capture slider step) + finishSceneKey + captureSceneKey + the capture's
   * light role (scanner lamp, photographer, flash: light.ts lightRoleOf) and whether it is a scanner (handling
   * marks). Not name / updatedAt / assets (never drawn). A film-stock / white-balance switch changes none of them.
   */
  protected sceneKey(input: RenderInput, scale: number, hot = hotSimGeneration()): unknown[] {
    const p = input.project;
    const rc = renderedCapture(p);
    const k: unknown[] = [
      p.id, p.styleId, p.canvas, p.background, p.lighting,
      finishSceneKey(p.finish), captureSceneKey(p.canvas, p.finish, rc), lightRoleKey(lightRoleOf(p)), rc.mode === 'scanner', [...layoutOf(p).frameRect, layoutOf(p).surround].join(','),
      input.style, input.backgroundImage, scale, input.layers.length, glitterEpoch(), hot, p.peels, p.burn, p.spill, p.pinches, input.underImage, p.pieceDefaults?.skill, p.pieceDefaults?.tasks,
      matInPicture(p) || input.candle?.windows.length ? input.workSurface : null,
    ];
    if (p.crease) k.push(p.crease, creaseEpoch(), p.opening?.open);
    k.push(foldsReady()); // (the sheet that wrinkles are cut from)
    for (const rl of input.layers) {
      k.push(rl.layer, rl.built, rl.baseHeightMm, rl.elevationMm);
      for (let i = 0; i < 9; i++) k.push(rl.layerMatrix[i]);
    }
    for (const h of input.hands ?? []) k.push(h.host, h.place, h.rl.built!.version, ...h.rl.layerMatrix);
    const c = input.candle;
    if (c) {
      k.push(c.lit, c.light, c.print, candleCode(), c.windows.length);
      for (const w of c.windows) k.push(w.at, w.tissue, w.rl.layer, w.rl.built, ...w.rl.layerMatrix);
      for (const rl of c.behind) k.push(rl.layer, rl.built, ...rl.layerMatrix);
    }
    return k;
  }

  /** `shown`: for the desk round the picture that is on screen: the sheet that is in it. */
  private sheetOf(project: Project, shown = this.heldDrawn): CardSheet | null {
    const underLid = renderedCapture(project).mode === 'scanner';
    if (!(this.onScreen || shown) || !this.deferFullPiece) return cardSheet(project, underLid);
    const s = this.sheetSoon.of(project, underLid), { wait } = this.sheetSoon;
    if (wait && !shown) {
      this.lack('the bend of the card', wait);
      if (!this.askedFor.has(wait)) {
        this.askedFor.add(wait);
        void wait.then(() => (this.invalidate(), this.laterCame?.()));
      }
    }
    return s;
  }

  /** What draws the creases of a crumpled card, called before each layer and after the last; null for every other card. */
  private creasesFor(project: Project, input: RenderInput, f: Frame, view: Mat3, pxPerMm: number, rig: RigGpu, restore: () => void): ((next: number) => void) | null {
    // a card that was wet stands in waves (spill/relief.ts): drawn after the last layer, with or without creases
    const waves = hasSpill(project) ? spillRelief(project) : null;
    if (!waves) return this.foldsFor(project, input, f, view, pxPerMm, rig, restore);
    const folds = this.foldsFor(project, input, f, view, pxPerMm, rig, restore);
    const pass = (this.creases ??= new CreasePass(this.kit, this.floatTargets));
    return (next) => {
      folds?.(next);
      if (next !== input.layers.length) return;
      restore();
      const beside = this.besideTear(restore);
      this.cardScissor();
      this.copyHeight(f, null);
      this.cardScissor();
      pass.drawWaves(
        {
          project, view, pxPerMm,
          heights: f.hread.textures[0],
          size: [f.w, f.h],
          cardH: 0,
          setRig: (p) => this.setRig(p, rig),
          copyHeights: () => {},
        },
        waves,
      );
      restore();
      beside();
    };
  }

  /** Before a draw over the card's whole rectangle: gives the table beside a torn edge back afterwards (nothing for any other card). */
  private besideTear(restore: () => void): () => void {
    if (!this.tear) return () => {};
    const back = this.holdCorner(null);
    return () => {
      restore();
      back();
    };
  }

  private foldsFor(project: Project, input: RenderInput, f: Frame, view: Mat3, pxPerMm: number, rig: RigGpu, restore: () => void): ((next: number) => void) | null {
    if (!project.crease) {
      if (this.creases && !hasSpill(project)) this.creases.rest();
      if (!hasSpill(project)) this.creases = null;
      return null;
    }
    const pass = (this.creases ??= new CreasePass(this.kit, this.floatTargets));
    const runs = creaseRuns(project.crease.at, input.layers.map((rl) => rl.layer));
    const frame: CreaseFrame = {
      project, view, pxPerMm,
      heights: f.hread.textures[0],
      size: [f.w, f.h],
      cardH: project.background.paper.thicknessMm ?? getPaperType(project.background.paper.type).thicknessMm,
      setRig: (p) => this.setRig(p, rig),
      copyHeights: (to) => this.copyHeight(f, null, to),
    };
    return (next) => {
      for (const run of runs) {
        if (run.from === next) pass.note(frame);
        if (run.after !== next - 1) continue;
        restore();
        const beside = this.besideTear(restore);
        this.cardScissor();
        this.copyHeight(f, null);
        this.cardScissor();
        pass.draw(frame, run);
        restore();
        beside();
      }
    };
  }

  protected bgTexture(bmp: ImageBitmap | null): { tex: WebGLTexture; w: number; h: number } | null {
    if (!bmp) return null;
    if (this.bg && this.bg.bmp === bmp) return this.bg;
    const gl = this.kit.gl;
    if (this.bg) gl.deleteTexture(this.bg.tex);
    const tex = this.kit.texture({ width: bmp.width, height: bmp.height, source: bmp, mipmap: true });
    this.bg = { bmp, tex, w: bmp.width, h: bmp.height };
    return this.bg;
  }

  protected setLight(p: Program, li: LightInfo, cam: [number, number, number]): void {
    const amb = li.ambientColor ?? this.ambient;
    p.f('u_L', li.dir[0], li.dir[1], li.dir[2])
      .f('u_Lcol', li.color[0], li.color[1], li.color[2])
      .f('u_Acol', amb[0], amb[1], amb[2])
      .f('u_amb', li.ambient)
      .f('u_int', li.intensity)
      .f('u_soft', li.softness)
      .f('u_lnorm', lightNorm(li))
      .f('u_cam', cam[0], cam[1], cam[2]);
    if (li.rig) this.setRig(p, li.rig);
    // the room environment (shaders/environment.ts): ALWAYS bind a sampler (a dummy when off). The
    // texture tap is per paper (setPaper), off for everything else
    const r = li.rig;
    const e = r && r.envOn > 0.5 ? this.envFrame : null;
    const fl = e?.floor ?? [0, 0, 0];
    p.tex('u_envTex', e ? e.tex : this.cache.dummyTex())
      .f('u_envFloor', fl[0], fl[1], fl[2])
      .f('u_envOn', e ? 1 : 0)
      .mat3('u_envM', r ? r.envM : [1, 0, 0, 0, 1, 0, 0, 0, 1])
      .f('u_shRefl', e && r ? r.shRefl : 0)
      .f('u_envTap', 0);
  }

  /** The light rig (shaders/rig.ts RIG): lights, ambient SH, photographer, room flags. */
  protected setRig(p: Program, r: RigGpu): void {
    p.i('u_nL', r.n)
      .f4v('u_lPos', r.pos)
      .f4v('u_lCol', r.col)
      .f4v('u_lFall', r.fall)
      .f4v('u_lShp', r.shape)
      .f3v('u_sh', r.sh)
      .f('u_occ', r.occ[0], r.occ[1], r.occ[2], r.occ[3])
      .f('u_roomWin', r.roomWin)
      .f('u_envGain', r.envGain);
  }

  /** The layer's w x h rectangle (canvas px, centre origin) becomes a surface both shadow lamps reach (shaders/shadow.ts). */
  private markLit(f: Frame, view: Mat3, rl: { layerMatrix: Mat3 }, w: number, h: number): void {
    const gl = this.kit.gl;
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.hw);
    gl.viewport(0, 0, f.w, f.h);
    gl.colorMask(false, true, true, false);
    this.prog('render-lit').use().mat3('u_view', view).mat3('u_piece', rl.layerMatrix).f('u_quadMin', -w / 2, -h / 2).f('u_quadMax', w / 2, h / 2);
    this.kit.drawQuad();
    gl.colorMask(true, true, true, true);
  }

  /** Shadow slots (key + at most one fill) for the table's card shadow. */
  protected setShadowSlots(p: Program, r: RigGpu): void {
    p.i('u_nS', r.shadow.n).f4v('u_sPos', r.shadow.pos).f4v('u_sPar', r.shadow.par).f3v('u_sTint', r.shadow.tint);
  }

  /** Shadow slot k of the rig into the piece shadow program's single slot (one draw per slot). */
  protected setShadowSlot(p: Program, r: RigGpu, k: number): void {
    const s = r.shadow;
    const j = 3 * (1 - k);
    const two = s.n > 1;
    p.f4v('u_sPos', s.pos.subarray(4 * k, 4 * k + 4)).f4v('u_sPar', s.par.subarray(4 * k, 4 * k + 4)).f3v('u_sTint', s.tint.subarray(3 * k, 3 * k + 3));
    p.f('u_sOther', two ? s.tint[j] : 0, two ? s.tint[j + 1] : 0, two ? s.tint[j + 2] : 0).f('u_slot', k, 0);
  }

  protected setPaper(
    p: Program,
    paper: PaperType,
    pp: PaperParams,
    cut: { tool: CutToolId | 'clean'; skill: number; roughness: number; lip?: number; unevenRim?: true },
    base: [number, number, number],
    print: Exclude<PrintModeId, 'auto'>,
    tex: { strength: number; grain: [number, number] },
    thickSeed?: number, // per-piece caliper variation (render/thickness.ts); absent = the paper's constant
    own?: readonly [number, number, number] | null, // linear colour of an unprinted sheet where it is not `base` (a yellow star on white stock)
    nature?: SheetNature, // what this sheet is like among others of its kind (model/pulp.ts)
    through = paper.dyedThrough, // the colour of its front all through (model/paperSides.ts)
  ): void {
    const surf = getPaperSurface(paper.id);
    const { skill: regLadder } = cut; // a LADDER value: printRegistrationScale takes the ladder (render/thickness.ts)
    const fs = paper.fiberScaleMm;
    // paper-texture strength: albedo amplitudes follow it, relief (lighting, not dye) at 70 %;
    // gloss mottle and coating peel are physical and unscaled
    const ts = clamp(tex.strength, 0, 2);
    const rs = 1 + (ts - 1) * 0.7;
    const hT = surf.bump[0] * fs * (0.5 + paper.roughness) * rs;
    // (the tooth of the baked tile has its fibres standing up by 0.12: finish.ts)
    const down = surf.matted ? 0.12 * hT : 0;
    const hF = surf.bump[1] * fs * (0.2 + 0.5 * paper.fiberStrength) * rs * (surf.matted ? 0 : 1) - down;
    const hK = surf.bump[2] * fs * rs - down;
    const hC = surf.bump[3] * fs * rs;
    const pat = surf.pattern;
    const gloss = pp.gloss ?? paper.gloss;
    // (cut foil since Project.foiledAs: no thickness and no white core, and its outline goes with its creases, sheet/foilEdge.ts)
    const { foil } = cut as { foil?: true };
    const core = !foil ? hexToRgb(paper.coreColor) : own ? own.map((v) => Math.min(1, v) ** (1 / 2.2)) : base;
    // such a sheet has its own colour on the back, not the catalogue's (a green piece folded over red)
    const back = through ? [-1, -1, -1] : hexToRgb(paper.backColor);
    // laminated foil is a slightly hazy mirror (rolled film), not optically flat
    const specRough = clamp(0.03 + (1 - gloss) * 0.8 + paper.roughness * 0.15, (paper.metallic ?? 0) > 0.5 ? 0.09 : 0.03, 1);
    // average tone of the textured sheet (papers.ts PaperSurface.tone), with the texture strength
    const tone = 1 + ((surf.tone ?? 1) - 1) * ts;
    // sheet optics: the diffuse light sees relief finer than ~2 pi ell smoothed by the lateral light
    // diffusion inside the sheet (MTF per texture band; wavelengths in fibre-scale units)
    const so = sheetOptics(paper, pp, print);
    // (floored at 0.5: the relief of light sheets must survive a soft, high key: critic paper-B)
    const mtf = (lam: number) => (so.ellMm > 0 ? Math.max(0.5, 1 / (1 + ((2 * Math.PI * so.ellMm) / (lam * fs)) ** 2)) : 1);
    // pale fibre hairs in a near-black sheet: half the contrast (real black stock is a fine felt, not
    // light scratches: critic paper-I)
    const baseLum = 0.2126 * base[0] ** 2.2 + 0.7152 * base[1] ** 2.2 + 0.0722 * base[2] ** 2.2;
    const pale = own ? paleness(own[0], own[1], own[2]) : paleness(base[0] ** 2.2, base[1] ** 2.2, base[2] ** 2.2);
    // coloured card is uneven in how light it is, not in its hue (REAL: the yellow and blue card of references/11 scissor-cut-teardrops). Dye
    // density alone moves only the blue of a yellow sheet: it mottled orange and green
    const plain = print === 'none' ? 1 - whiteness(pale) : 0, form = formationOf(surf, pale);
    // set by what the eye sees: a percentage of a dark blue is next to nothing (papers.ts gainOf). White: 1
    const gain = own && plain > 0 ? gainOf(surf, 0.2126 * own[0] + 0.7152 * own[1] + 0.0722 * own[2], pale) : 1;
    // no two pieces are quite the same shade, about +-0.6 L*
    const shade = own && thickSeed !== undefined ? 1 + (((thickSeed * 977.13) % 1) - 0.5) * 0.036 * gain * plain * Math.min(ts, 1) : 1;
    // (a tile of its own covers more of the sheet than the shader reckons with: the sheet keeps its colour)
    const keep = 1 / tileTone(paper.id, own ?? [base[0] ** 2.2, base[1] ** 2.2, base[2] ** 2.2], surf.fleckTint, surf.albedo[1] * ts, surf.albedo[2] * ts);
    const light = Math.min(1, Math.max(0, (baseLum - 0.3) / 0.5));
    // how uneven its pulp is, through the part that is plain light and dark (lightK: its sign does not matter, near 0 there is little to see)
    const lightK = light * light * (3 - 2 * light) * (1 - plain) - 0.42 * gain * plain;
    // of a dyed sheet most of it is more and less dye (as in 3D paper)
    const cloud = nature ? flocAmounts(FLOC_SUM * nature.share, own ?? [base[0] ** 2.2, base[1] ** 2.2, base[2] ** 2.2], plain) : null;
    const flocs = cloud ? (cloud.light * lightK) / (lightK * lightK + 0.01) : 0;
    // (beside what its kind has already, u_surfA.x: the piece shader's own factors)
    const dark = Math.min(1, baseLum / 0.35), had = form * (nature?.clouds ?? 1) * (0.45 + 0.55 * dark * dark * (3 - 2 * dark)) * (1 - 0.7 * plain);
    const flocDye = cloud?.dye ? Math.max(0, cloud.dye - had) * ts : 0;
    const formW = surf.whiteFormation + (0.35 * form - surf.whiteFormation) * plain;
    const hairK = 0.5 + 0.5 * Math.min(1, Math.max(0, (baseLum - 0.01) / 0.09));
    // (cheap paper in a clumsy hand's kit is cloudy: patches of more and less pulp inside one sheet, thin spots with them; PAP-43)
    const patchy = (cut as { v?: 2 }).v === 2 ? 1 + 2.5 * (1 - (pp.evenness ?? 1)) : 1;
    p.f('u_base', Math.min(base[0] * tone, 1), Math.min(base[1] * tone, 1), Math.min(base[2] * tone, 1))
      .f('u_coreC', core[0], core[1], core[2])
      .f('u_backC', back[0], back[1], back[2])
      .f('u_thick', thicknessFor(paper, cut['skill'], thickSeed, pp.thicknessMm ?? (foil ? FOIL_MM : paper.thicknessMm), pp.evenness))
      .f('u_foilEdge', foil ? foilRough(regLadder) * FOIL_FOLLOWS * FOIL_SLOPE * FOIL_TILE * facetDeep() * FACET_SHARE : 0)
      .f('u_gloss', gloss)
      .f('u_rough', specRough)
      .f('u_fibScale', standardTileScale(paper.id))
      .f('u_Tw', so.T)
      .f('u_dyeP', so.p)
      .f('u_sssMm', so.ellMm)
      .f('u_sssWrap', so.wrap)
      .f('u_edgeGlow', so.edgeGlow)
      .f('u_showThr', pp.showThrough ?? paper.showThrough)
      .f('u_inkAbs', paper.inkAbsorption)
      .f('u_tearFiber', paper.tearFiberMm)
      .f('u_tearCore', paper.tearCoreMm)
      .f('u_cockle', paper.cockle)
      .f('u_stiff', paper.stiffness)
      .f('u_metal', paper.metallic ?? 0)
      .f('u_foil', paper.id === 'foil' ? FOIL_SLOPE : 0)
      .f('u_sparkle', paper.sparkle ?? 0)
      // reflections from the room map (glossy photo, magazine, wrapping, foil, glitter); only acts when u_envOn
      .f('u_envTap', gloss >= 0.3 || (paper.metallic ?? 0) > 0 || (paper.sparkle ?? 0) > 0 ? 1 : 0)
      .f('u_surfH', hT, hF, hK, hC)
      .f('u_warpMm', surf.formMm)
      .f('u_twoTaps', drawnOnce(paper.id) ? 0 : 1)
      .f('u_own', paperTile(paper.id) ? 1 : 0)
      .f('u_felt', feltTone(paper.id) * ts)
      .f('u_warm', warmSpecks(paper.id) ? 1 : 0)
      .f('u_surfHd', hT * mtf(1.3), hF * mtf(0.15), hK * mtf(0.35), hC * mtf(1.7))
      // (dyed card: fewer loose pale hairs, they look combed. The real one is a felt: references/14 construction-paper__magenta)
      .f('u_surfA', form * (nature?.clouds ?? 1) * ts * patchy, (paleFibresOf(surf, pale) / gain) * (nature?.fibres ?? 1) * (nature?.loose ?? 1) * ts * (surf.fine === undefined && !paperTile(paper.id) ? 1 - 0.55 * plain : 1), surf.albedo[2] * ts, surf.albedo[3] * (nature?.clouds ?? 1) * ts)
      .f('u_surfA2', toothOf(surf, pale) * (nature?.grain ?? 1) * ts, (cloud?.dye || Math.abs(flocs) > formW ? flocs : formW) * ts * patchy, surf.glossMottle, surf.peel)
      .f('u_flocDye', flocDye)
      .f('u_mottle', 1 - 0.7 * plain, lightK, grainOf(surf, pale) / Math.max(toothOf(surf, pale), 1e-6), shade * keep)
      .f('u_fine', specksOf(surf, pale, gain) * (nature?.fibres ?? 1) * ts, fineOf(surf, plain))
      .f('u_formMm', nature ? FLOC_CELL * nature.mm : surf.formMm)
      .f('u_grainV', tex.grain[0], tex.grain[1])
      .f('u_pattern', pat ? PATTERN_ID[pat.kind] : 0, pat?.pitchMm ?? 1, (pat?.slope ?? 0) * rs)
      .f('u_patShape', ...(pat ? PATTERN_SHAPE[pat.kind].shape : PATTERN_SHAPE.laid.shape))
      .f('u_patWarp', ...(pat ? PATTERN_SHAPE[pat.kind].warp : PATTERN_SHAPE.laid.warp))
      .f('u_fibTint', surf.fibreTint[0] * hairK, surf.fibreTint[1] * hairK, surf.fibreTint[2] * hairK)
      .f('u_fleckTint', surf.fleckTint[0], surf.fleckTint[1], surf.fleckTint[2])
      .f('u_crinkle', surf.crinkle)
      .i('u_backPrint', surf.backPrint)
      .i('u_print', PRINT_ID[print])
      .f('u_lpi', pp.halftoneLpi || 85)
      .f('u_regScale', printRegistrationScale(regLadder)) // plate misregistration by skill (full piece program only; the lean one has no such uniform)
      .f('u_wrinkle', setFolds(p, this.kit, paper.id, pp))
      .f('u_aging', clamp(pp.aging, 0, 1))
      // (the cut of felt leaves no squeezed lip: it springs back soft, drawn as what a machine cut)
      .i('u_tool', paper.id === 'felt' && [0, 1, 5].includes(TOOL_ID[cut.tool] ?? 0) ? 8 : TOOL_ID[cut.tool] ?? 0)
      .f('u_lip', cut.lip ?? 0)
      .f('u_rimWander', rimWander(cut))
      // cut.skill is a LADDER value (model/skill.ts); the edge shader is calibrated on the research index
      .f('u_skill', ladderToResearch(cut.skill))
      .f('u_cutRough', clamp(cut.roughness, 0, 1))
      .f('u_fresh', (cut as { eaten?: boolean }).eaten ? 1 : 0);
  }

  /** The light of a frame, with the baked room when the rig has one (this.envFrame), and the camera (canvas mm). */
  protected sceneLight(input: RenderInput, cardThick: number): { light: LightInfo; cam: [number, number, number] } {
    const { project } = input;
    const W = project.canvas.widthPx;
    const H = project.canvas.heightPx;
    const pxPerMm = project.canvas.dpi / 25.4;
    const bgp = project.background;
    const cardPaper = getPaperType(bgp.paper.type);
    const role = lightRoleOf(project);
    // the light rig (classic projects: the exact 1-light equivalent of the old lamp)
    let light = computeLight(project, { cardThickMm: cardThick });
    // the room around the card (a rig in a baked room): its lights are painted into the map, its SH is
    // the ambient. The bake (binds its own program / framebuffer) re-runs only when what shows changes:
    // never per view or export tile
    this.envFrame = null;
    const r0 = light.rig!;
    const roomDef = !r0.classic && r0.envId !== 'plain' ? project.lighting.rig : undefined;
    if (roomDef) {
      const C = [W / 2 / pxPerMm, H / 2 / pxPerMm, cardThick];
      this.env.update(r0.envId, lampsFromRig(r0, C), r0.envYawRad, role.lamp ? 0 : roomDef.fairyLights, roomDef.fairyPalette, role.photographer && roomDef.photographer);
      const cardC = hexToRgb(bgp.paper.tint ?? cardPaper.baseColor);
      const cardBase = input.backgroundImage ? cardC : hexToRgb(bgp.color);
      const floor = cardFloor(r0, cardBase.map((v) => Math.pow(v, 2.2)));
      light = computeLight(project, { cardThickMm: cardThick, env: this.env.ambient(r0.envId, r0.envYawRad, floor) });
      const tex = this.env.texture();
      if (tex) this.envFrame = { tex, floor: light.rig!.envOn > 0.5 ? floor : [0, 0, 0] };
    }
    const rig = light.rig!;
    // a flatbed's line sensor looks straight down everywhere (orthographic); otherwise the camera above the card
    const cam: [number, number, number] = rig.orthoCamera ? [W / 2 / pxPerMm, H / 2 / pxPerMm, 1e5] : cameraFor(project);
    this.ambient = light.ambientColor ?? ambientColor(effectiveLighting(project).warmth);
    return { light, cam };
  }

  /** The table or what else lies around, the card and what is on the card itself: everything under the first layer. */
  private drawCard(input: RenderInput, reg: Region, f: Frame, view: Mat3, light: LightInfo, cam: [number, number, number], cardThick: number, maxH: number): void {
    const kit = this.kit, gl = kit.gl;
    const { project, style } = input;
    const W = project.canvas.widthPx, H = project.canvas.heightPx, pxPerMm = project.canvas.dpi / 25.4, scale = reg.scale;
    const surround = layoutOf(project).surround;
    const showTable = surround === 'table';
    // the card lies on something (table, scanner bed): its cut edge shows and trims the pieces
    const onSurface = surround !== 'none';
    const scanner = renderedCapture(project).mode === 'scanner';
    const bgp = project.background;
    const cardPaper = getPaperType(bgp.paper.type);
    const rig = light.rig!;
    const onMat = matInPicture(project) ? paintMatUnder(kit, input, light, [reg.cx0, reg.cy0], reg.w, reg.h, scale) : null;

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.colorMask(true, true, true, true);
    f.acc.bindDrawBuffers([true, true]);
    const bgc = hexToRgb(bgp.color);
    // the scanner bed around the card (until the lid is lit, A4): the closed lid's white or the dark open void
    // [A5] 'black' (an instant print / whole frame without the table): the card against a dark room, far behind it
    const sc = surround === 'scanner-lid' ? SCANNER_LID : surround === 'scanner-void' || surround === 'black' ? SCANNER_VOID : bgc;
    // (nothing at all around it: see-through, render/cutSheet.ts)
    const open = surround === 'cut';
    gl.clearBufferfv(gl.COLOR, 0, open ? [0, 0, 0, 0] : [sc[0], sc[1], sc[2], 1]);
    // height: the table is 0, the card its thickness (a clear: every program here has ONE output,
    // see shaders/piece.ts HEIGHT_FS)
    const cardBox = cardBoxIn(reg, W, H);
    // (the closed lid presses on the glass: as high as the highest paper, sharp; the open void is far away)
    const surroundH = surround === 'scanner-lid' ? maxH : surround === 'scanner-void' || surround === 'black' ? -SCANNER_VOID_MM : showTable || open ? 0 : cardThick;
    const fullCard = surroundH !== cardThick;
    // (G, B: how much of the two shadow lamps reaches the surface, shaders/shadow.ts: everything is lit to begin with)
    gl.clearBufferfv(gl.COLOR, 1, [surroundH, 1, 1, 1]);
    if (fullCard && cardBox[2] > cardBox[0] && cardBox[3] > cardBox[1]) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(cardBox[0], cardBox[1], cardBox[2] - cardBox[0], cardBox[3] - cardBox[1]);
      gl.clearBufferfv(gl.COLOR, 1, [cardThick, 1, 1, 1]);
      gl.disable(gl.SCISSOR_TEST);
    }
    f.acc.bindDrawBuffers([true, false]);

    // the shape of the card's own sheet (sheet/card.ts): the light on it, below, and the shadow its edge throws
    const sheet = this.sheetOf(project);
    const cardTool = cardEdgeTool(project);
    // (what a rectangular sheet does with its corners and its rim says nothing about a card with a shape)
    this.corner = bgp.shape ? null : cornerOf(sheet, project.lighting.rig?.unevenness ?? 1);
    // (it bends as much as a rectangle does, and stands off the table by the mean of that all round)
    const rim = bgp.shape && sheet ? { ...sheet, rim: sheet.rim.map(() => sheet.rim.reduce((a, b) => a + b, 0) / sheet.rim.length) } : sheet;
    this.tear = onSurface && (bgp.shape || cardTool === 'torn' || (cardTool === 'burned' && project.burnedAs)) ? (this.tears ??= new CardTearTex(kit)).of(project, this.deferFullPiece && !this.outlineNow) : null;
    // (an older tear for now: draw again when the new one is there, and a file waits for it: missedFullPiece)
    if (this.tear && this.tears!.wait && !this.tearWait) {
      const wait = (this.tearWait = this.tears!.wait.then(() => {
        if (this.tearWait === wait) this.tearWait = null;
        this.invalidate();
      }));
    }
    if (this.tearWait) this.lack('the torn edge of the card', this.tearWait);
    // ---- table (also under a hole burnt through the card: without a table in the picture, the cutting mat lies there)
    const burntThrough = hasHoles(project.burn);
    const keepAround = !!project.crease && wavyEdge(project)?.in === 'scene';
    const shaped = this.tear?.tear.shaped ?? false;
    // (a card that opens: under what burnt away lies its inside, which still has the whole shape and its shadow)
    this.fireAt = burntThrough && hasHoles(fireOf(project.burn)) && (shaped || showTable) && !input.underImage ? this.tear?.tear ?? wholeCard(W, H, pxPerMm) : null;
    // (the table: what fire took from the card throws no shadow)
    const ground = this.fireAt && showTable && !this.tears?.wait && this.beyondThere(fireOf(project.burn)!, this.fireAt) ? (this.fireTears ??= new CardTearTex(kit)).shadowOf(afterFire(fireOf(project.burn)!, this.fireAt)) ?? this.tear : this.tear;
    if (ground === this.tear) this.fireTears?.rest();
    const beside = (low: number, shadow: number): void => {
      // the card's rectangle was filled with the card's height: beside its shape lies something else
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.hw);
      gl.viewport(0, 0, f.w, f.h);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(cardBox[0], cardBox[1], cardBox[2] - cardBox[0], cardBox[3] - cardBox[1]);
      const tl = this.prog('render-table-lit');
      setRim(tl.use(), rim);
      setTear(setCorner(tl, this.corner, pxPerMm), kit, ground, scale, this.cache.dummyTex());
      tl.mat3('u_view', view).f('u_rect', reg.cx0, reg.cy0, reg.cx1, reg.cy1).f('u_cardSize', W, H).f('u_pxPerMm', pxPerMm)
        .f('u_cardH', cardThick + CARD_REST_MM).f('u_shadowStr', shadow).f('u_low', low)
        .i('u_nS', rig.shadow.n).f4v('u_sPos', rig.shadow.pos).f4v('u_sPar', rig.shadow.par);
      kit.drawQuad();
      gl.disable(gl.SCISSOR_TEST);
      f.acc.bindDrawBuffers([true, false]);
    };
    if (showTable || (burntThrough && !open)) {
      const place = tablePlacement(project.id, W / pxPerMm, H / pxPerMm);
      const tp = this.prog('render-table');
      setRim(tp.use(), rim);
      if (onMat) tp.tex('u_mat', onMat.textures[0]);
      setTear(tp, kit, ground, scale, this.cache.dummyTex());
      tp.tex('u_noise', this.noise)
        .mat3('u_view', view)
        .f('u_rect', reg.cx0, reg.cy0, reg.cx1, reg.cy1)
        .i('u_surface', onMat ? 2 : SURFACE_ID[bgp.surface] ?? 1)
        .f('u_cardSize', W, H)
        .f('u_pxPerMm', pxPerMm)
        .f('u_scale', scale)
        .f('u_turn', ...place.turn)
        .f('u_cardH', cardThick + CARD_REST_MM)
        .f('u_shadowStr', castShadowStrength(style.shadowStrength));
      this.setLight(tp, light, cam);
      this.setShadowSlots(tp, rig);
      if (keepAround) {
        // (once without the card's shadow: the wavy edge needs the table itself)
        tp.f('u_shadowStr', 0);
        kit.drawQuad();
        this.edges().keepAround(f.acc);
        tp.f('u_shadowStr', castShadowStrength(style.shadowStrength));
      }
      kit.drawQuad();
      // the card already blocks its lamps there: a raised piece at the edge must not darken the table a second time
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.hw);
      gl.viewport(0, 0, f.w, f.h);
      gl.colorMask(false, true, true, false);
      const tl = this.prog('render-table-lit');
      setRim(tl.use(), rim);
      setTear(tl, kit, ground, scale, this.cache.dummyTex());
      setCorner(tl, null, pxPerMm);
      tl.f('u_low', 0);
      tl.mat3('u_view', view)
        .f('u_rect', reg.cx0, reg.cy0, reg.cx1, reg.cy1)
        .f('u_cardSize', W, H)
        .f('u_pxPerMm', pxPerMm)
        .f('u_cardH', cardThick + CARD_REST_MM)
        .f('u_shadowStr', castShadowStrength(style.shadowStrength));
      tl.i('u_nS', rig.shadow.n).f4v('u_sPos', rig.shadow.pos).f4v('u_sPar', rig.shadow.par);
      kit.drawQuad();
      if (cardBox[2] > cardBox[0] && cardBox[3] > cardBox[1]) {
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(cardBox[0], cardBox[1], cardBox[2] - cardBox[0], cardBox[3] - cardBox[1]);
        gl.clearBufferfv(gl.COLOR, 0, [cardThick, 1, 1, 1]);
        // where a corner stands up the table shows inside the card's rectangle: its height and its light, not the card's
        if (showTable && (this.corner || shaped || ground !== this.tear)) {
          gl.colorMask(true, true, true, true);
          setTear(setCorner(tl.use(), this.corner, pxPerMm), kit, ground, scale, this.cache.dummyTex());
          kit.drawQuad();
        }
        gl.disable(gl.SCISSOR_TEST);
      }
      gl.colorMask(true, true, true, true);
      f.acc.bindDrawBuffers([true, false]);
      onMat?.dispose();
    } else if (keepAround) this.edges().keepAround(f.acc);
    if (shaped && !showTable && cardBox[2] > cardBox[0] && cardBox[3] > cardBox[1]) beside(surroundH, 0);

    // ---- background card (the piece program with u_card = 1)
    const pieceProg = this.pieceProgram();
    {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (burntThrough) (this.burnPass ??= new BurnCardPass(kit)).keepUnder(f.acc);
      const img = this.bgTexture(input.backgroundImage);
      let print = resolvePrintMode(bgp.paper, cardPaper);
      // (a card of handmade paper: the sheet lies on it as it is, nothing was printed)
      if (!img || (!bgp.imageAssetId && bgp.paper.sheetId)) print = 'none';
      else if (print === 'none') print = 'photo';
      const cp = this.pieceFor(cardPaper, print, false, pieceProg);
      let imgMap: [number, number, number, number] = [0, 0, 1, 1];
      if (img) {
        // the card picture's place: covers the card, zoomed and slid by the project's framing (model/cardFraming.ts: the same
        // function the Style tab's preview uses; no framing = the old centred cover)
        const pr = pictureRect(img.w, img.h, W, H, framingOf(bgp));
        imgMap = [pr.x, pr.y, 1 / pr.w, 1 / pr.h];
      }
      const edge = onSurface ? cardTool : 'clean';
      this.clip = [W, H, onSurface ? 1 : 0, TOOL_ID[edge] ?? 8];
      const dummy = this.cache.dummyTex();
      cp.use()
        .tex('u_noise', this.noise)
        .tex('u_paperTex', this.paperOf(cardPaper.id))
        .tex('u_paperTex2', this.paper2())
        .tex('u_crumple', cardPaper.id === 'foil' ? this.foilRelief() : this.crumple())
        .tex('u_wearTex', this.wear())
        .tex('u_albedo', img ? img.tex : dummy)
        .tex('u_fields', dummy)
        .tex('u_glue', dummy)
        .tex('u_below', dummy)
        .tex('u_hread', dummy)
        .f('u_card', 1)
        .f('u_transmit', 0)
        .f('u_glueT', 0)
        .f('u_legacyTr', 0)
        .f('u_hasGlue', 0)
        .f('u_wet', 0)
        .f('u_targetSize', reg.w, reg.h)
        .f('u_frostMax', FROST_MAX_MM)
        .mat3('u_view', view)
        .mat3('u_piece', mat3Translate(0, 0))
        .f('u_texSize', W, H)
        .f('u_quadMin', 0, 0)
        .f('u_quadMax', W, H)
        .f('u_pieceScale', 1)
        .f('u_pieceRotV', 1, 0, 0, 1)
      .f('u_tilt', 0, 0)
        .f('u_pxPerMm', pxPerMm)
        .f('u_scale', scale)
        .f('u_seedOff', hash01(project.id, 'bx') * 300, hash01(project.id, 'by') * 300)
        .f('u_baseH', 0)
        .f('u_liftMm', 0)
        .f('u_opacity', 1)
        .f('u_hasImg', img ? 1 : 0)
        .f('u_imgMap', imgMap[0], imgMap[1], imgMap[2], imgMap[3])
        .f('u_marginC', 0, 0, 0, 0)
        // what only a piece has: said here too, or the card keeps what the last piece of the frame before had
        .f('u_clear', 0).f('u_char', 0)
        .f('u_seeThru', 0)
        .f('u_padShow', 0)
        .f('u_hotShow', 0)
        .f('u_feather', 0)
        .f('u_ageTint', 0)
        .f('u_bubble', 0)
        .f('u_foilWarp', 0)
        .f('u_gCurl', 0)
        .f('u_sheetBow', 0)
        .f('u_tornCurl', 0)
        .f('u_slide', 0)
        .f('u_clip', this.clip[0], this.clip[1], this.clip[2], this.clip[3]);
      setTear(setCorner(cp, this.corner, pxPerMm), kit, this.tear, scale, dummy);
      this.setLight(cp, light, cam);
      const base = img ? hexToRgb(bgp.paper.tint ?? cardPaper.baseColor) : bgc;
      // the card's machine direction runs along its long side. Card skill on the ladder: CARD_EDGE_SKILL (.475 =
      // research .7, the pre-ladder card look)
      // (a card burnt since Project.burnedAs has the same edge as in a photo: render/shaders/paper.ts)
      const fired = edge === 'burned' && project.burnedAs ? { eaten: true } : {};
      this.setPaper(cp, cardPaper, cardPaperOf(project), { tool: edge, skill: CARD_EDGE_SKILL, roughness: 0.2, ...fired }, base, print, {
        strength: project.finish.paperTexture ?? 1,
        grain: W >= H ? [1, 0] : [0, 1],
      }, undefined, null, sheetNature(project, cardPaper.id, cardColour(img ? bgp.paper.tint ?? cardPaper.baseColor : bgp.color)), colouredThrough(cardPaper, !!img));
      // edge fibres of the card's own cut edge (only with the table shown: nothing exists beyond the card without it);
      // the quad grows by the hairs' reach
      const cardFib = this.edgeFibreParams(project, cardPaper, edge, CARD_EDGE_SKILL, onSurface);
      this.setEdgeFibres(cp, cardFib, Math.floor(hash01(project.id, 'ef') * 4093));
      this.setFragMap(cp, mat3Translate(0, 0), reg);
      if (cardFib.reachMm > 0) {
        const rq = cardFib.reachMm * pxPerMm + 2;
        cp.f('u_quadMin', -rq, -rq).f('u_quadMax', W + rq, H + rq);
      }
      const cardImp = imperfections({
        handling: project.finish.handling ?? 0,
        paper: cardPaper,
        paperParams: bgp.paper,
        skill: CARD_EDGE_SKILL,
        maker: taskLevel(project, 'tidiness'),
        glueAmount: 1,
        print,
        kind: 'card',
        sheetKey: project.id,
        pieceKey: `${project.id}:card`,
        sizeMm: [W / pxPerMm, H / pxPerMm],
        scan: scanner,
      });
      setImperfections(cp, cardImp, scratchGlint(cardImp, [1, 0, 0, 1], light.dir));
      if (this.canDraw(cp)) kit.drawQuad();
      // (with nothing around a card, whatever ran over its cut edge would hang in the air)
      // (under a hole burnt through lies the table: glue on the card ends there too, but not on a piece that lies over it)
      const hole = burntThrough && !open ? this.seenThrough({ ...input, underImage: null }) : null;
      if (onSurface && (this.corner || this.tear || open || hole)) {
        const keep = (this.cornerKeep ??= new CornerKeep(kit, this.floatTargets)), corner = this.corner, tear = this.tear;
        this.holdCorner = (box, gone, air, own) =>
          keep.keep({ own, acc: f.acc, x0: reg.cx0, y0: reg.cy0, scale, view, noise: this.noise, corner, tear, dummy, gone, size: [W, H], pxPerMm, tool: this.clip[3], open, air: air && open && burntThrough, hole: air && hole ? { gone: hole, heights: f.hread.textures[0], top: cardThick + 0.02 } : null }, box) ?? (() => {});
      } else if (input.layers.some(endsOnItsLine)) {
        // (tape with holes in it, or that burnt, build/tapeHoles.ts: only along its own line, whatever is around the card)
        const keep = (this.cornerKeep ??= new CornerKeep(kit, this.floatTargets));
        this.holdCorner = (box, _gone, _air, own) =>
          (own && keep.keep({ own, acc: f.acc, x0: reg.cx0, y0: reg.cy0, scale, view, noise: this.noise, corner: null, tear: null, dummy, size: [W, H], pxPerMm, tool: this.clip[3] }, box)) || (() => {});
      } else this.holdCorner = NO_RIM;
      // peel marks on the card (render/peelDraw.ts)
      const marked = project.peels?.length || project.spill || project.burn ? this.holdCorner(null, this.tear || this.corner ? this.seenThrough(input) : null) : null;
      this.peelTex = drawPeels(kit, project.peels, this.peelTex, {
        width: W, height: H, pxPerMm, view, base: img ? hexToRgb(bgp.paper.tint ?? cardPaper.baseColor) : bgc,
        core: hexToRgb(cardPaper.coreColor), dyedThrough: colouredThrough(cardPaper, !!img), light: light.dir, image: img ? img.tex : null, imgMap,
      }, dummy);
      // what spilt cocoa left on the card (render/spillCard.ts)
      if (project.spill) (this.spillPass ??= new SpillCardPass(kit)).draw(project.spill, { view, widthPx: W, heightPx: H, pxPerMm });
      // what fire left on the card (render/burnCard.ts)
      if (project.burn) {
        try {
          this.burnt((pass) => pass.draw(this.burnOf(project.burn!), {
            view, widthPx: W, heightPx: H, pxPerMm, foil: !!cardPaper.metallic, light: light.dir, inside: input.underImage ?? null,
            beyondPx: this.tear ? EF_REACH_MAX_MM * pxPerMm : this.fireAt ? 0.6 * pxPerMm : 0, open, cast: ground !== this.tear, shape: this.tear?.tear.shaped ? this.tear.tear : null, project, edge: this.tear?.tear ?? null,
          }));
        } catch (e) {
          console.error('burn marks failed', e);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        }
      }
      marked?.();
    }
    this.copyHeight(f, null);
  }

  /**
   * [A3] The SCENE of one frame / tile into f.acc (colour + height): table or surround, card, layers. No capture:
   * the capture passes read acc (runCapture), so a capture-only edit re-runs only them. Returns what they need.
   */
  protected drawScene(input: RenderInput, reg: Region, f: Frame, keeper: Frame | PartKept = f): SceneInfo {
    const kit = this.kit;
    const gl = kit.gl;
    const { project, style } = input;
    const W = project.canvas.widthPx;
    const H = project.canvas.heightPx;
    const pxPerMm = project.canvas.dpi / 25.4;
    this.stats.sceneRenders++;
    const surround = layoutOf(project).surround;
    const showTable = surround === 'table';
    // the card lies on something (table, scanner bed): its cut edge shows and trims the pieces
    const onSurface = surround !== 'none';
    // [A4] what the capture asks of the lights (scanner / copier lamp, photographer, flash)
    const role = lightRoleOf(project);
    const scanner = renderedCapture(project).mode === 'scanner';
    const view = viewOf(reg);
    const scale = reg.scale;
    const bgp = project.background;
    const cardPaper = getPaperType(bgp.paper.type);
    const cardThick = bgp.paper.thicknessMm ?? cardPaper.thicknessMm;
    const maxH = sceneMaxH(input, cardThick);
    const { light, cam } = this.sceneLight(input, cardThick);
    const rig = light.rig!;
    // one-off bakes (they bind their own program / framebuffer): before any pass state is set up
    this.paper();
    this.paper2();
    this.wear();
    this.crumple();
    const pieceProg = this.pieceProgram();
    const sheet = this.sheetOf(project), open = surround === 'cut', cardBox = cardBoxIn(reg, W, H);
    // (render/heldAbove.ts: what lies above a held piece is made, or laid over)
    const ha = f === this.viewFrame || f === this.heldAt?.f ? this.heldAbove : null, making = ha?.making ?? null, laid = making ? null : (ha?.use ?? null);
    // (made: the whole scene there, for the heights what lies above stands on, its colour cleared where it begins)
    const lacked = this.lackCount, plan = making ? (this.heldPlan ?? { from: -1, keepAt: -1 }) : this.planUnder(input, reg, keeper, f), [atX, atY] = reg.cut ?? [0, 0];
    if (plan.from < 0) this.drawCard(input, reg, f, view, light, cam, cardThick, maxH);
    else this.sameCard(keeper);
    const shaped = this.tear?.tear.shaped ?? false;

    const ctx: PassContext = {
      lack: (what, until, layers) => this.lack(what, until, layers),
      olderWillDo: this.onScreen && this.deferFullPiece,
      shaped: (layers, at) => layers.forEach((id) => { const had = this.shapedNow.get(id); this.shapedNow.set(id, at && had !== null ? [...(had ?? []), at] : null); }),
      gl,
      kit,
      target: f.acc,
      view,
      scale,
      pxPerMm,
      light,
      heightTex: f.hread.textures[0],
      targetSize: [reg.w, reg.h],
      style,
      project,
      noiseTex: this.noise,
      layers: input.layers,
      camera: cam,
      tents: this.tents ?? undefined,
      // [U069] the tape's edge shadow: the Edge shadow strength and the card rectangle (the ring stops at the card edge with the table shown)
      edgeK: this.edgeStrength(project),
      fibreK: this.fibreStrength(project),
      edgeClip: [this.clip[0], this.clip[1], this.clip[2]],
      env: light.rig && light.rig.envOn > 0.5 && this.envFrame ? { tex: this.envFrame.tex, floor: this.envFrame.floor, m: light.rig.envM } : undefined,
    };

    const shadowProg = this.prog('render-shadow');
    // Every draw into acc enables ONLY the colour attachment (the height has its own framebuffer,
    // f.hw): a draw with both enabled makes ANGLE/D3D11 recompile that program's pixel shader
    // synchronously (seconds for the big ones).
    // (blending too: ink, tape and glue count on it, and on a card with nothing but a drawing no piece had switched it on)
    const restore = () => {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.CULL_FACE);
      gl.colorMask(true, true, true, true);
      f.acc.bindDrawBuffers([true, false]);
    };

    // glue never ends up on the table: scissor glue passes to the card when the table is shown
    {
      // (with nothing around the card only dots whose middle is on it: glue takes what is under it for paper, and wrote "nothing" back as black)
      const [sx0, sy0, sx1, sy1] = open ? dotsOnCard(reg, W, H) : cardBox;
      this.cardScissor = onSurface
        ? () => {
            gl.enable(gl.SCISSOR_TEST);
            gl.scissor(sx0, sy0, Math.max(0, sx1 - sx0), Math.max(0, sy1 - sy0));
          }
        : () => {};
    }

    // (`free`: on a piece that sticks out it goes as far as that)
    const drawInk = (piece: BuiltPiece, m: Mat3, opacity: number, free = false) => {
      restore();
      const back = free ? () => {} : this.holdCorner(boxOf(m, piece.width, piece.height, 0));
      if (!free) this.cardScissor();
      (this.inkPass ??= new InkPass(this.kit)).draw(piece, m, ctx.view, light, ctx.pxPerMm, opacity);
      restore();
      back();
    };
    // drawing on a piece: drawn right after that piece (so it goes where the piece goes, under whatever lies over it);
    // gone or hidden piece: not drawn
    const drawnOn = new Map<string, { piece: BuiltPiece; scale: number; opacity: number }[]>();
    for (const rl of input.layers)
      for (const piece of rl.built?.pieces ?? []) {
        const on = piece.ink?.on;
        if (!on) continue;
        const list = drawnOn.get(on.id) ?? [];
        list.push({ piece, scale: rl.built!.buildScale, opacity: rl.layer.opacity ?? 1 });
        drawnOn.set(on.id, list);
      }

    const creases = this.creasesFor(project, input, f, view, pxPerMm, rig, restore);
    if (plan.from >= 0) this.restoreUnder(keeper, ctx, f, atX, atY);
    let laidOver = false;
    for (let i = Math.max(0, plan.from); i < input.layers.length; i++) {
      if (making && (i === making.from || i === making.lo)) {
        restore();
        const clear = ha!.mark(i, f.acc);
        restore();
        if (clear) {
          gl.clearColor(making.onto, making.onto, making.onto, making.onto);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.clearColor(0, 0, 0, 0);
        }
      }
      if (i === laid?.from) {
        restore();
        ha!.lay(f.w, f.h);
        restore();
        laidOver = true;
        break;
      }
      if (i === plan.keepAt && this.lackCount === lacked) {
        restore();
        this.keepUnder(keeper, i, ctx, f, atX, atY);
      }
      const rl = input.layers[i];
      creases?.(i);
      if (this.reaches && !this.reaches(i)) continue;
      const layer = rl.layer;
      // glitter slice (docs/GLITTER.md 1.10): poured glitter draws like glue (scissored to the card, no height)
      if (layer.kind === 'tape' || layer.kind === 'glue' || layer.kind === 'glitter') {
        try {
          restore();
          if (layer.kind === 'tape') {
            // (on the table a strip may run on past a straight edge; it is cut along with a shape)
            // (across a torn edge it tore on its own line: what lies beyond that line is put back, beside the card too)
            const own = rl.ownEdge, back = own ? this.holdCorner([own.x0, own.y0, own.x0 + own.cell * own.w, own.y0 + own.cell * own.h], null, false, this.ownLineTex(own)) : (shaped || open) && !sticksOut(project, layer) ? this.holdCorner(null) : null;
            if (back && !own) this.cardScissor();
            this.glue.drawTapeLayer(ctx, layer, rl, tapePressedTop(input.layers, rl, cardThick, pxPerMm));
            if (back) {
              restore();
              back();
            }
            // the strip is a new, fully lit surface (clear tape is not: the shadows below show through it)
            if (layer.tape !== 'clear' && (layer.opacity ?? 1) > 0.5) this.markLit(f, view, rl, layer.lengthMm * pxPerMm, layer.widthMm * pxPerMm);
          } else if (layer.kind === 'glitter') {
            const back = this.holdCorner(null, null, true);
            this.cardScissor();
            this.glue.drawGlitterLayer?.(ctx, layer, rl);
            restore();
            back();
          } else {
            const back = this.holdCorner(null, null, true);
            this.cardScissor();
            this.glue.drawGlueLayer(ctx, layer, rl);
            restore();
            back();
          }
        } catch (e) {
          console.error('glue pass failed', e);
        }
        restore();
        // (the readable copy of the heights follows what changed in them. Glue and glitter change none; a strip of tape says that it is
        // lit, and where it tore along a line of its own it gives back what was there. Folds change them anywhere)
        if (creases) this.copyHeight(f, null);
        else if (layer.kind === 'tape') {
          const l = layer.lengthMm * pxPerMm, w = layer.widthMm * pxPerMm, o = rl.ownEdge;
          this.copyHeight(f, pxIn(reg, boxOf(mat3Mul(rl.layerMatrix, mat3Translate(-l / 2, -w / 2)), l, w, 0)));
          if (o) this.copyHeight(f, pxIn(reg, [o.x0, o.y0, o.x0 + o.cell * o.w, o.y0 + o.cell * o.h]));
        }
        continue;
      }
      // craft box (no paper): a sprite with its own shadow and height (craftbox/craftPass.ts)
      if (layer.kind === 'craft') {
        restore();
        const free = sticksOut(project, layer), back = free ? null : this.holdCorner(null);
        if (!free) this.cardScissor();
        if (creases) this.copyHeight(f, null);
        (this.craftPass ??= new CraftPass(kit)).draw(rl, {
          view,
          pxPerMm,
          rigShadow: rig.shadow,
          strength: clamp(style.shadowStrength, 0, 2),
          clip: [this.clip[0], this.clip[1], free ? 0 : this.clip[2]],
          target: { w: reg.w, h: reg.h, cx0: reg.cx0, cy0: reg.cy0, scale: reg.scale },
          hread: f.hread.textures[0],
          accDraw: restore,
          heightBind: () => {
            gl.bindFramebuffer(gl.FRAMEBUFFER, f.hw);
            gl.viewport(0, 0, f.w, f.h);
          },
          setLight: (p) => {
            this.setLight(p, light, cam);
            p.f('u_envTap', layer.craft === 'button' || layer.craft === 'eyes' ? 1 : 0);
          },
        });
        restore();
        back?.();
        const s = rl.built?.craft;
        this.copyHeight(f, creases || !s ? null : pxIn(reg, boxOf(mat3Mul(rl.layerMatrix, mat3Translate(s.x0, s.y0)), s.w, s.h, 0)));
        continue;
      }
      if (!rl.built) continue;
      for (const piece of rl.built.pieces) {
        if (piece.ink) {
          // handwriting and drawing: ink over whatever is there (render/inkPass.ts); ink on a piece is drawn with it
          if (!piece.ink.on) drawInk(piece, mat3Mul(rl.layerMatrix, mat3Translate(piece.x, piece.y)), rl.layer.opacity ?? 1);
          continue;
        }
        this.drawPiece(ctx, f, reg, rl, piece, shadowProg, pieceProg, light, cam, cardThick, restore);
      }
      // what was drawn on this layer goes where it goes (its base matrix: the layer's, without the build scale)
      // (lettering that has let go comes in several parts, Engine.looseLetters: once, after the last)
      for (const ink of input.layers[i + 1]?.layer === rl.layer ? [] : (drawnOn.get(rl.layer.id) ?? [])) {
        const { m } = ink.piece.ink!.on!;
        const toHost = mat3Mul(mat3Mul(rl.layerMatrix, mat3Scale(rl.built.buildScale, rl.built.buildScale)), Float32Array.from(m));
        drawInk(ink.piece, mat3Mul(mat3Mul(toHost, mat3Scale(1 / ink.scale, 1 / ink.scale)), mat3Translate(ink.piece.x, ink.piece.y)), ink.opacity, sticksOut(project, rl.layer));
      }
    }
    creases?.(input.layers.length);
    // (made too, into what lies above onto 0 and onto 1: both multiply what is there, so they multiply a picture put together from those;
    // laid over, they are in it already)
    if (sheet && !laidOver) {
      restore();
      const beside = this.besideTear(restore);
      this.cardScissor();
      this.copyHeight(f, null);
      this.cardScissor();
      (this.sheetPass ??= new SheetPass(kit)).draw(this.prog('render-sheet'), sheet, {
        view, widthPx: W, heightPx: H, pxPerMm, cardH: cardThick, heights: f.hread.textures[0], setRig: (p) => this.setRig(p, rig),
        light: sheetLight(sheet.sheet, rig, project.lighting.rig?.unevenness ?? 1, sheet.slopes), corner: onSurface ? this.corner : null,
      });
      beside();
    }
    if (!laidOver) try {
      restore();
      const back = this.glue.hasGlueDomes?.(ctx) ? this.holdCorner(null) : null;
      this.cardScissor();
      this.glue.drawGlueDomes?.(ctx);
      restore();
      back?.();
    } catch (e) {
      console.error('glue pass failed', e);
    }
    restore();

    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (keeper.under) this.restUnder();
    return this.infoOf(input, light, cardThick, maxH);
  }

  /** What the capture has to know of the scene. */
  private infoOf(input: RenderInput, light0?: LightInfo, cardThick = input.project.background.paper.thicknessMm ?? getPaperType(input.project.background.paper.type).thicknessMm, maxH = sceneMaxH(input, cardThick)): SceneInfo {
    const light = light0 ?? this.sceneLight(input, cardThick).light, rig = light.rig!;
    return {
      maxH,
      cardH: cardThick,
      lampFalloff: rig.lampFalloff,
      finishWbS: [...rig.finishWbS],
      lightDir: [light.dir[0], light.dir[1], light.dir[2]],
      sceneWhite: [...rig.sceneWhite],
      mWhite: [...rig.mWhite],
      classic: rig.classic,
    };
  }

  /**
   * [A3] The capture passes of one frame / tile: f.acc -> f.out with the project's rendered capture. `glow`:
   * 'own' (viewport: the frame's own pyramid), a prepass (exports) or null (no glare).
   */
  protected runCapture(input: RenderInput, reg: Region, f: Frame, info: SceneInfo, glow: GlowSource, u = this.uniformsFor(input, reg, info), boxes: Box[] | null = null): void {
    const project = input.project;
    if (Renderer.debugFlags.captureMask) {
      this.captureMask(reg, f, info);
      return;
    }
    this.optical().run(
      // (a frame grown under the hand: the look of the frame at rest, continued: reg.rest)
      { acc: f.acc, w: reg.w, h: reg.h, tileX: reg.tileX - (reg.rest?.dx ?? 0), tileY: reg.tileY - (reg.rest?.dy ?? 0), fullW: reg.rest?.fullW ?? reg.fullW, fullH: reg.rest?.fullH ?? reg.fullH, seed: captureSeed(project, renderedCapture(project)), ...(reg.rest ? { glowShift: [reg.rest.dx, reg.rest.dy] as [number, number] } : {}) },
      f.out,
      u,
      glow,
      boxes,
    );
    this.stats.capturePasses++;
    this.stats.captureDraws += this.optical().lastDraws;
  }

  /** The capture parameter vector of a frame (pure; its key decides whether the capture passes re-run). */
  protected uniformsFor(input: RenderInput, reg: Region, info: SceneInfo) {
    const project = input.project;
    const frameW = reg.rest?.fullW ?? reg.fullW;
    const layout = layoutOf(project);
    const c = renderedCapture(project);
    return captureUniforms(c, {
      ...info, scale: reg.scale, pxPerMm: project.canvas.dpi / 25.4, frameW,
      frameRect: reg.rest?.frameRect ?? layout.frameRect, imageRect: reg.rest?.imageRect ?? layout.imageRect, seed: captureSeed(project, c), legacy: legacyLook(project.finish),
    });
  }

  protected optical(): OpticalCapture {
    if (!this.opticalStage) this.opticalStage = new OpticalCapture(this.kit, (n) => (IDLE_PROG[n] ? this.idleProg(n) : this.prog(n)), () => this.cache.dummyTex(), this.floatTargets);
    return this.opticalStage;
  }

  protected native(): NativeCapture {
    if (!this.nativeStage) this.nativeStage = new NativeCapture(this.kit, (n) => this.idleProg(n), this.floatTargets);
    return this.nativeStage;
  }

  /** [A8] Frees the native stage and its band frame (an optical capture is drawn: VRAM gate G6). */
  protected freeNative(): void {
    if (this.nativeBand) this.disposeFrame(this.nativeBand);
    this.nativeBand = null;
    this.nativeStage?.dispose();
    this.nativeStage = null;
    this.nativeInfo = null;
  }

  /** [A8] VRAM (bytes) held by the native stage: its targets and its band frame (harness / gate G6). */
  nativeBytes(): number {
    const b = this.nativeBand ? this.nativeBand.w * this.nativeBand.h * (this.floatTargets ? 28 : 16) : 0;
    return b + (this.nativeStage?.bytes() ?? 0);
  }

  /**
   * [A8] The native image of the current capture: the scene over raster.rect at native x supersample (in bands,
   * apron = the scene's reach), 'downsample', then 'sensor' + JPEG ('develop'). Each part re-runs only when its key
   * changes; a new scene is a 1x draft in the viewport until the settle hook asks for the full supersample (exports:
   * always full). Returns what ran.
   */
  protected nativeImage(input: RenderInput, raster: RasterSpec, exporting: boolean): { scene: boolean; develop: boolean } {
    const ns = this.native();
    const project = input.project;
    const rc = renderedCapture(project);
    const nk = named([...this.sceneKey(input, 0), raster.nativeW, raster.nativeH, raster.rect.join(',')]);
    const sceneChanged = !this.nativeInfo || !ns.sceneKey || !sameKey(nk, ns.sceneKey);
    if (sceneChanged && !exporting) this.nativeWantFull = false;
    const keepFull = !sceneChanged && ns.sceneSs === raster.supersample;
    const ss = exporting || this.nativeWantFull || keepFull ? raster.supersample : 1;
    let scene = false;
    if (sceneChanged || ns.sceneSs !== ss) {
      this.nativeInfo = this.nativeScene(input, raster, ss);
      ns.sceneKey = nk;
      ns.sceneSs = ss;
      ns.devKey = null;
      scene = true;
    }
    if (!exporting && ns.sceneSs < raster.supersample) this.settlePending = true;
    const du = digicamUniforms(rc, this.nativeInfo!);
    const dk = `${digicamKey(du)}|${captureSeed(project, rc)}`;
    let develop = false;
    if (ns.devKey !== dk) {
      ns.develop(du, captureSeed(project, rc));
      ns.devKey = dk;
      this.nativeVersion++;
      this.stats.captureDraws += ns.lastDraws;
      develop = true;
    }
    return { scene, develop };
  }

  /** [A8] Draws the scene band by band at native x ss and downsamples each band into the native linear image. */
  protected nativeScene(input: RenderInput, raster: RasterSpec, ss: number): SceneInfo {
    const ns = this.native();
    const nW = raster.nativeW;
    const nH = raster.nativeH;
    ns.ensure(nW, nH);
    ns.lastDraws = 0;
    const pxPerMm = input.project.canvas.dpi / 25.4;
    const scaleX = ss / raster.pixelW;
    const scaleY = ss / raster.pixelH;
    const bands = nativeBands(nW, nH, ss, Math.ceil(SCENE_REACH_MM * pxPerMm * scaleX) + 8);
    const sw = nW * ss;
    const fh = Math.max(...bands.map((b) => b.sceneH));
    if (!this.nativeBand || this.nativeBand.w !== sw || this.nativeBand.h !== fh) {
      if (this.nativeBand) this.disposeFrame(this.nativeBand);
      this.nativeBand = this.makeFrame(sw, fh);
    }
    const F = this.nativeBand;
    const r = raster.rect;
    let info: SceneInfo | null = null;
    for (const b of bands) {
      const y0 = b.r0 * ss - b.apron;
      const cy0 = r[1] + y0 / scaleY;
      const reg: Region = { cx0: r[0], cy0, cx1: r[0] + sw / scaleX, cy1: cy0 + fh / scaleY, w: sw, h: fh, scale: scaleX, tileX: 0, tileY: y0, fullW: sw, fullH: nH * ss };
      const bi = this.sceneAndCandle(input, reg, F);
      info ??= bi;
      ns.downsample(F.acc, b, ss);
    }
    return info!;
  }

  /** [A7] The marks of the current capture (canvas px) and their key. */
  protected marksFor(input: RenderInput): { data: Float32Array; key: string } {
    const p = input.project;
    const rc = renderedCapture(p);
    const fr = layoutOf(p).frameRect;
    const pxPerMm = p.canvas.dpi / 25.4;
    const seed = captureSeed(p, rc);
    const key = marksKey(rc, fr, pxPerMm, seed);
    if (this.marksCache && this.marksCache.key === key) return this.marksCache;
    this.marksCache = { key, data: captureMarks(rc, fr, pxPerMm, seed) };
    return this.marksCache;
  }
  protected marksCache: { key: string; data: Float32Array } | null = null;

  /** Gate P only (harness `capmask=1`): the highlight / scanner-depth / lens-corner masks (CAPTURE_MASK_FS). */
  protected captureMask(reg: Region, f: Frame, info: SceneInfo): void {
    const gl = this.kit.gl;
    f.out.bind();
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    this.kit
      .program('render-capture-mask', FULLSCREEN_VS, CAPTURE_MASK_FS)
      .use()
      .tex('u_acc', f.acc.textures[0])
      .tex('u_height', f.acc.textures[1])
      .f('u_tileOrigin', reg.tileX, reg.tileY)
      .f('u_fullSize', reg.fullW, reg.fullH)
      .f('u_imgRect', 0, 0, reg.fullW, reg.fullH)
      .f('u_coc2', info.maxH, info.maxH, 0, 1);
    this.kit.drawQuad();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /**
   * Handling-mark uniforms of a piece (render/imperfections.ts), cached per BuiltPiece. Projects
   * without finish.handling (saved before it existed) render pristine: `?? 0`.
   */
  protected pieceImperf(project: Project, rl: RenderLayer, piece: BuiltPiece, print: Exclude<PrintModeId, 'auto'>, mmPerTex: number): ImperfUniforms {
    const handling = project.finish.handling ?? 0;
    const scan = renderedCapture(project).mode === 'scanner';
    const even = bendLight(project.lighting.rig?.unevenness ?? 1);
    const key = `${handling}|${scan}|${even}|${print}|${mmPerTex.toFixed(5)}|${rl.layer.id}`;
    const hit = this.impCache.get(piece);
    if (hit && hit.k === key) return hit.u;
    const { look } = piece;
    const g = look.glue;
    const u = imperfections({
      handling,
      paper: piece.paper,
      paperParams: look.paper,
      skill: look.cut.skill,
      maker: handSkill(look, 'tidiness'),
      glueAmount: g.type === 'none' || g.type === 'foam-pads' || g.type === 'tape-corners' ? 0 : g.amount,
      print,
      kind: rl.layer.kind,
      sheetKey: rl.layer.id,
      pieceKey: `${piece.seed}:${piece.key}`,
      sizeMm: [(piece.width - 2 * piece.pad) * mmPerTex, (piece.height - 2 * piece.pad) * mmPerTex],
      scan,
      light: even,
    });
    this.impCache.set(piece, { k: key, u });
    return u;
  }

  /** The Edge shadow strength of a project (finish.edgeOcclusion times the capture-variant trim), cached per finish object. */
  protected edgeKCache: { finish: Project['finish']; k: number } | null = null;
  protected edgeStrength(project: Project): number {
    const c = this.edgeKCache;
    if (c && c.finish === project.finish) return c.k;
    // (flat light has no shadow of any kind; all of it is ambient, so the ring would draw as a black outline)
    const k = lightRoleOf(project).flat ? 0 : edgeOcclusionStrength(project.finish, renderedCapture(project));
    this.edgeKCache = { finish: project.finish, k };
    return k;
  }

  /** The Edge fibres strength of a project (finish.edgeFibres times the capture-variant trim), cached per finish object. */
  protected fibKCache: { finish: Project['finish']; k: number } | null = null;
  protected fibreStrength(project: Project): number {
    const c = this.fibKCache;
    if (c && c.finish === project.finish) return c.k;
    const k = edgeFibresStrength(project.finish, renderedCapture(project));
    this.fibKCache = { finish: project.finish, k };
    return k;
  }
  /**
   * The resolved hair field of one edge (docs/EDGE_FIBRES.md): the tool on the paper at the blade sharpness of the cut's ladder
   * skill and the project's strength. `on` false (a card without its table) resolves at strength 0: nothing draws, the reach is 0.
   */
  protected edgeFibreParams(project: Project, paper: PaperType, tool: CutToolId | 'clean', ladderSkill: number, on: boolean): EdgeFibreParams {
    const k = on ? this.fibreStrength(project) : 0;
    return resolveEdgeFibres(tool, paper.id, bladeSharpnessFor(ladderSkill), edgeFibresOn(k) ? k : 0);
  }
  /** Uploads a resolved hair field to the piece program (every term is 0 when the strength is 0: the shader skips the lot). */
  /**
   * The piece program's position inputs (shaders/piece.ts u_fragToTex): texel = Minv * (global pixel / scale), in doubles here, so the
   * shader's value depends on the global pixel only (not on the quad's clipped, interpolated corners, which differ between a view
   * frame and an export tile and moved the bilinear filter's 8-bit weights: the Edge fibres view-vs-export gap, 19 Dec).
   */
  protected setFragMap(p: Program, m: Mat3, reg: Region): void {
    const g = fragMap(m, reg);
    p.mat3('u_fragToTex', g.toTex).f('u_tileOrg', ...g.org).f('u_fragScale', ...g.scale);
  }

  protected setEdgeFibres(p: Program, q: EdgeFibreParams, seed: number): void {
    const u = packEdgeFibreUniforms(q);
    p.f('u_efS', ...(u.cs as [number, number, number, number]))
      .f('u_efS2', u.cs2[0], u.cs2[1], q.anisotropy, u.cs2[3])
      .f('u_efL', ...(u.cl as [number, number, number, number]))
      .f('u_efL2', u.cl2[0], u.cl2[1], u.cl2[2], u.cl2[3])
      .f('u_efGen', ...(u.gen as [number, number, number, number]))
      .f('u_efA', q.setting, seed, q.opacity, q.reachMm)
      .f('u_efB', q.rimMm, q.bandFrac, q.bandMm, q.colour === 'ash' ? 1 : 0);
  }

  /** The second hair field of a piece that is torn along a part of its outline; null: there is none. */
  protected setRippedFibres(p: Program, q: EdgeFibreParams | null): void {
    p.f('u_efRip', q?.reachMm ? 1 : 0);
    if (!q?.reachMm) return;
    const u = packEdgeFibreUniforms(q);
    p.f('u_efTS', ...(u.cs as [number, number, number, number]))
      .f('u_efTS2', u.cs2[0], u.cs2[1], q.anisotropy, u.cs2[3])
      .f('u_efTL', ...(u.cl as [number, number, number, number]))
      .f('u_efTL2', u.cl2[0], u.cl2[1], u.cl2[2], u.cl2[3])
      .f('u_efTGen', ...(u.gen as [number, number, number, number]))
      .f('u_efTA', q.setting, 0, q.opacity, q.reachMm)
      .f('u_efTB', q.rimMm, q.bandFrac, q.bandMm, q.colour === 'ash' ? 1 : 0);
  }

  protected inkPass: InkPass | null = null;

  protected drawPiece(
    ctx: PassContext,
    f: Frame,
    reg: Region,
    rl: RenderLayer,
    piece: BuiltPiece,
    shadowProg: Program,
    pieceProg: Program,
    light: LightInfo,
    cam: [number, number, number],
    cardThick: number,
    restore: () => void,
  ): void {
    const kit = this.kit;
    const gl = kit.gl;
    this.stats.pieceDraws++;
    const { project, style } = ctx;
    const pxPerMm = ctx.pxPerMm;
    const tex = this.cache.get(piece, ...coverage(piece, pxPerMm, rl.built?.buildScale ?? 1));
    const m = mat3Mul(rl.layerMatrix, mat3Translate(piece.x, piece.y));
    const gpu: PieceGpu = { albedo: tex.albedo, fields: tex.fields, glue: tex.glue, matrix: m, width: piece.width, height: piece.height };
    const look = piece.look;
    const paper = piece.paper;
    const ps = matScale(m);
    // (a stretched layer, Transform.aspect, has unequal axis factors: its slopes / edge normals turn by the pure
    // rotation + flip part of the matrix, see stretchedRot; an unstretched layer keeps matRot bit for bit)
    const stretched = isStretched(m);
    const rot = stretched ? stretchedRot(m) : matRot(m);
    const mmPerTex = ps / pxPerMm;
    // quads that must cover a physical reach in texels use the SMALLER axis factor (= ps unstretched) and the exact inverse
    const psMin = stretched ? Math.min(Math.hypot(m[0], m[1]), Math.hypot(m[3], m[4])) : ps;
    const mmPerTexMin = psMin / pxPerMm;
    const mInv = stretched ? mat3Invert(m) : null;
    const thick = look.paper.thicknessMm ?? paper.thicknessMm;
    const underside = cardThick + rl.baseHeightMm + rl.elevationMm + piece.elevationMm;
    const top = underside + thick;
    const opacity = clamp(rl.layer.opacity ?? 1, 0, 1);
    if (opacity <= 0.001) return;

    // what reaches over the card's edge is cut off there, or sticks out
    const free = sticksOut(project, rl.layer), trim = free ? 0 : this.clip[2];
    // (how far its glue can be squeezed out and pull threads)
    const reach = boxOf(m, piece.width, piece.height, 12 * ctx.pxPerMm);

    // 1. glue on the surface below
    try {
      restore();
      const back = this.holdCorner(reach, null, true);
      this.cardScissor();
      this.glue.drawGlueUnderlay(ctx, piece, gpu, rl);
      restore();
      back();
    } catch (e) {
      console.error('glue underlay failed', e);
    }

    // outline bbox (texels)
    const pad = Math.max(0, Math.min(piece.pad, Math.floor(Math.min(piece.width, piece.height) / 2) - 1));
    const bx0 = pad, by0 = pad, bx1 = piece.width - pad, by1 = piece.height - pad;

    // sheet optics of this piece (transmittance, dye exponent, see-through) and how much its glue
    // soaked in (a wet film makes the sheet clearer)
    const print = resolvePrintMode(look.paper, paper);
    // a colour-filled shape in silhouette print on dyed-through paper is cut from paper of its fill
    // colour (a red snowflake stays red, like silhouette lettering: fonts/common silhouetteLook),
    // unless the layer picks a paper tint itself; a picture-filled one is plain paper of the sheet's
    // colour, and on white stock "silhouette" stays the unprinted sheet (critic regress-F2)
    const lay = rl.layer;
    const fillTint = print === 'silhouette' && paper.dyedThrough && !lay.look.paper?.tint && lay.kind === 'shape' && lay.fill.kind === 'color' ? lay.fill.color : null;
    const base = hexToRgb(fillTint ?? look.paper.tint ?? paper.baseColor);
    const so = sheetOptics(paper, look.paper, print);
    const glueT = tex.glue ? (GLUE_TRANSLUCENCY[look.glue.type] ?? 0) * (0.6 + 0.4 * clamp(look.glue.amount, 0, 1)) * (0.3 + 0.7 * paper.inkAbsorption) : 0;

    // 2. shadow (one per shadow slot; translucent casters let their filtered light through: casterT)
    const softMul = castShadowSoftTrim(style.shadowSoftness);
    const maxDh = top + LIFT_MM;
    const liftMm = LIFT_MM * (0.7 + 0.3 * (1 - paper.stiffness)); // (as the piece itself is drawn, below)
    const strength = castShadowStrength(style.shadowStrength, opacity);
    // the edge shadow (docs/EDGE_OCCLUSION.md): its own setting, independent of the cast shadow's strength
    const edgeK = this.edgeStrength(project) * opacity;
    const rig = light.rig!;
    if (strength > 0.001 || edgeK > 0.001) {
      // shadow of slot k lands at p = q - dir*dh (away from its light): its quad spans the bbox
      // corners' offsets (finite lights fan out). Slot 0 also carries the edge shadow ring; later slots do not.
      const sh = rig.shadow;
      const quad = (k: number): [number, number, number, number] => {
        // (penumbra slope >= 0.32, the classic quad: a tighter quad clips the faint outer penumbra / AO)
        const penK = Math.max(0.32, sh.par[4 * k]);
        let ox0 = 0, oy0 = 0, ox1 = 0, oy1 = 0;
        for (const [tx, ty] of [[bx0, by0], [bx1, by0], [bx0, by1], [bx1, by1]]) {
          const [cx, cy] = mat3Apply(m, tx, ty);
          const w = sh.pos[4 * k + 3];
          const d = [sh.pos[4 * k] - (cx / pxPerMm) * w, sh.pos[4 * k + 1] - (cy / pxPerMm) * w, sh.pos[4 * k + 2]];
          const dz = Math.max(d[2], 0.12 * Math.hypot(d[0], d[1], d[2]));
          const offC = [(-d[0] / dz) * maxDh * pxPerMm, (-d[1] / dz) * maxDh * pxPerMm];
          const offT = mInv
            ? [mInv[0] * offC[0] + mInv[3] * offC[1], mInv[1] * offC[0] + mInv[4] * offC[1]]
            : [(rot[0] * offC[0] + rot[1] * offC[1]) / ps, (rot[2] * offC[0] + rot[3] * offC[1]) / ps];
          ox0 = Math.min(ox0, offT[0]); oy0 = Math.min(oy0, offT[1]); ox1 = Math.max(ox1, offT[0]); oy1 = Math.max(oy1, offT[1]);
        }
        const pen = ((0.12 + maxDh * penK * softMul) * 1.4 + (k === 0 ? EDGE_AO_REACH_MM : 0)) * pxPerMm / psMin + 2;
        return [bx0 + ox0 - pen, by0 + oy0 - pen, bx1 + ox1 + pen, by1 + oy1 + pen];
      };
      const [qx0, qy0, qx1, qy1] = quad(0);
      // edge shadow tint: the receiver's colour (a read copy of the colour target under the quad); none when the edge shadow is off
      const tintOn = edgeK > 0.001;
      const quadBox = (q: [number, number, number, number]): [number, number, number, number] => {
        const qc = [mat3Apply(m, q[0], q[1]), mat3Apply(m, q[2], q[1]), mat3Apply(m, q[0], q[3]), mat3Apply(m, q[2], q[3])];
        return [
          clamp(Math.floor((Math.min(...qc.map((c) => c[0])) - reg.cx0) * reg.scale) - 1, 0, reg.w),
          clamp(Math.floor((Math.min(...qc.map((c) => c[1])) - reg.cy0) * reg.scale) - 1, 0, reg.h),
          clamp(Math.ceil((Math.max(...qc.map((c) => c[0])) - reg.cx0) * reg.scale) + 1, 0, reg.w),
          clamp(Math.ceil((Math.max(...qc.map((c) => c[1])) - reg.cy0) * reg.scale) + 1, 0, reg.h),
        ];
      };
      if (tintOn) {
        const tb = quadBox([qx0, qy0, qx1, qy1]);
        if (tb[2] > tb[0] && tb[3] > tb[1]) this.copyColor(f, tb);
      }
      restore();
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.DST_COLOR, gl.ZERO);
      shadowProg
        .use()
        .tex('u_cov', tex.cov)
        .tex('u_height', f.hread.textures[0])
        .mat3('u_view', ctx.view)
        .mat3('u_piece', m)
        .f('u_quadMin', qx0, qy0)
        .f('u_quadMax', qx1, qy1)
        .f('u_targetSize', reg.w, reg.h)
        .mat3('u_toTex', mat3Invert(m))
        .f('u_texSize', piece.width, piece.height)
        .f('u_pieceScale', ps)
        .f('u_pxPerMm', pxPerMm)
        .f('u_casterH', top)
        .f('u_liftMm', liftMm)
        .f('u_liftTop', 1.01 * liftMm * tex.liftTop)
        .f('u_strength', strength)
        .f('u_softMul', softMul)
        .f('u_edgeK', edgeK)
        .f('u_tintOn', tintOn ? 1 : 0)
        .tex('u_below', tintOn ? this.colorRead(f).textures[0] : this.cache.dummyTex())
        .tex('u_albedo', tex.albedo)
        .f('u_Tw', so.T)
        .f('u_dyeP', so.p)
        .f('u_dyed', so.dyed ? 1 : 0)
        .f('u_clear', look.paper.clearFilm ? 1 : 0)
      .f('u_char', rl.layer.burn?.met ? 1 : 0)
        .f('u_paperLin', Math.pow(base[0], 2.2), Math.pow(base[1], 2.2), Math.pow(base[2], 2.2))
        .f('u_transmit', so.transmit ? 1 : 0)
        .f('u_thick', thick)
        .f('u_covPad', tex.covPad)
        .f('u_maxLod', Math.max(0, Math.log2(Math.max(2, tex.covPad + pad)) - 1.1))
        .f('u_clip', this.clip[0], this.clip[1], trim);
      setTear(setCorner(shadowProg, this.corner, pxPerMm), kit, this.tear, ctx.scale, this.cache.dummyTex());
      // (the few percent that ordinary card lets through leave it scattered: they cannot draw the shape of the piece above it)
      const thru = so.T >= TRANSMIT_MIN_T || !!look.paper.clearFilm;
      shadowProg.f('u_thru', thru ? 1 : 0);
      this.setShadowSlot(shadowProg, rig, 0);
      kit.drawQuad();
      // store what is left of this lamp under the piece's shadow, so that the next piece's shadow of the SAME lamp only takes what
      // is still there (shaders/shadow.ts): down to its own full shadow for ordinary paper and card, multiplied for a sheet that lets light through (thru)
      const storeLit = (k: number, q: [number, number, number, number]) => {
        const b = quadBox(q);
        if (strength <= 0.001 || b[2] <= b[0] || b[3] <= b[1]) return;
        gl.bindFramebuffer(gl.FRAMEBUFFER, f.hw);
        gl.viewport(0, 0, f.w, f.h);
        gl.colorMask(false, k === 0, k === 1, false);
        gl.disable(gl.BLEND);
        shadowProg.f('u_slot', k, 1).f('u_edgeK', 0).f('u_tintOn', 0);
        kit.drawQuad();
        gl.colorMask(true, true, true, true);
        this.copyHeight(f, b);
        restore();
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.DST_COLOR, gl.ZERO);
      };
      storeLit(0, [qx0, qy0, qx1, qy1]);
      // the fill that casts a shadow: a second multiplicative pass (its own caster point, no 2nd edge shadow)
      for (let k = 1; strength > 0.001 && k < rig.shadow.n; k++) {
        const qk = quad(k);
        shadowProg.f('u_edgeK', 0).f('u_tintOn', 0).f('u_quadMin', qk[0], qk[1]).f('u_quadMax', qk[2], qk[3]);
        this.setShadowSlot(shadowProg, rig, k);
        kit.drawQuad();
        storeLit(k, qk);
      }
    }

    // bbox of the piece in target px
    const corners = [mat3Apply(m, 0, 0), mat3Apply(m, piece.width, 0), mat3Apply(m, 0, piece.height), mat3Apply(m, piece.width, piece.height)];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [cx, cy] of corners) {
      x0 = Math.min(x0, cx); y0 = Math.min(y0, cy); x1 = Math.max(x1, cx); y1 = Math.max(y1, cy);
    }
    const tbox = (grow: number): [number, number, number, number] => [
      clamp(Math.floor((x0 - reg.cx0) * reg.scale) - 1 - grow, 0, reg.w),
      clamp(Math.floor((y0 - reg.cy0) * reg.scale) - 1 - grow, 0, reg.h),
      clamp(Math.ceil((x1 - reg.cx0) * reg.scale) + 1 + grow, 0, reg.w),
      clamp(Math.ceil((y1 - reg.cy0) * reg.scale) + 1 + grow, 0, reg.h),
    ];

    // 3. paper. Transmitting sheets (tissue, vellum, newspaper, parchment: T >= 0.18) show what is
    // below them, filtered by the sheet + print and (T >= 0.25) diffused: they read a copy of the
    // colour target (one texel around the piece when unblurred)
    const transmit = so.transmit;
    const clearFilm = look.paper.clearFilm === true;   // lights what is seen through it, so it reads the copy too
    if (transmit || clearFilm) {
      const b = tbox(so.blur ? Math.ceil(FROST_MAX_MM * pxPerMm * reg.scale) + 2 : 2);
      if (b[2] > b[0] && b[3] > b[1]) this.copyColor(f, b);
    }
    const prog = this.pieceFor(paper, print, transmit, pieceProg, look.paper.clearFilm === true, rl.layer.id);
    restore();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const tool = look.cut.tool;
    // edge fibres: the hair field's reach (0 with Edge fibres 0) grows the quad past the old 0.6 mm margin, at most 2.7 mm + pad
    const { skill: ladderSkill } = look.cut; // a LADDER value, passed on: bladeSharpnessFor takes the ladder (cut/scale.ts)
    const fib = this.edgeFibreParams(project, paper, tool, ladderSkill, true);
    // a torn half fetched back from the desk: the hairs of a torn edge along the run that is torn (shaders/piece.ts u_efRip)
    const ripFib = tool !== 'torn' && rl.layer.kind !== 'craft' && rl.layer.fromDesk?.torn ? this.edgeFibreParams(project, paper, 'torn', ladderSkill, true) : null;
    const hairMm = Math.max(fib.reachMm, ripFib?.reachMm ?? 0);
    const reachMm = Math.max((tool === 'torn' ? paper.tearFiberMm + 0.3 : 0) + 0.6, hairMm > 0 ? hairMm + 0.3 : 0);
    const r = reachMm / mmPerTexMin + 2;
    const dummy = this.cache.dummyTex();
    prog
      .use()
      .tex('u_below', transmit || clearFilm ? this.colorRead(f).textures[0] : dummy)
      .tex('u_hread', f.hread.textures[0])
      .f('u_transmit', transmit ? 1 : 0)
      .f('u_clear', look.paper.clearFilm ? 1 : 0)
      .f('u_char', rl.layer.burn?.met ? 1 : 0)
      .f('u_glueT', glueT)
      // classic projects keep their old alpha see-through on papers that do not transmit
      .f('u_legacyTr', rig.classic && !transmit ? paper.translucency : 0)
      .f('u_seeThru', rig.classic || transmit ? 0 : thinPaperSeeThrough(paper, so.T))
      .f('u_targetSize', reg.w, reg.h)
      .f('u_frostMax', FROST_MAX_MM)
      .f('u_card', 0)
      .f('u_hasImg', 1)
      .f('u_imgMap', 0, 0, 1 / piece.width, 1 / piece.height)
      .f('u_marginC', ...marginUniform(look.cut.marginFill, look.paper.tint ?? paper.baseColor, paper))
      .tex('u_noise', this.noise)
      .tex('u_paperTex', this.paperOf(paper.id))
      .tex('u_paperTex2', this.paper2())
      .tex('u_crumple', paper.id === 'foil' ? this.foilRelief() : this.crumple())
      .tex('u_wearTex', this.wear())
      .tex('u_albedo', tex.albedo)
      .tex('u_fields', tex.fields)
      .tex('u_glue', tex.glue ?? dummy)
      .f('u_hasGlue', tex.glue ? 1 : 0)
      .f('u_wet', tex.glue ? clamp(glueCockleFactor(look, paper), 0, 1.5) : 0)
      .f('u_padShow', tex.glue ? foamPadShow(look, paper) : 0)
      .f('u_hotShow', tex.glue ? hotGlueShow(look, paper) : 0)
      .f('u_feather', tex.glue ? inkFeatherShow(look, paper) : 0)
      .f('u_ageTint', tex.glue ? adhesiveAgeTint(look, paper) : 0)
      .f('u_bubble', tex.glue ? pressBubbleShow(look) : 0)
      .f('u_foilWarp', tex.glue ? hotGlueFoilWarp(look, paper) : 0)
      .f('u_gCurl', tex.glue ? glitterGlueCurl(look, paper) * (look.glue.v ? -1 : 1) : 0) // below 0: drawn the new way
      .f('u_sheetBow', tex.glue ? bigSheetBow(look, paper, (Math.max(piece.width, piece.height) * ps) / pxPerMm) : 0)
      .f('u_tornCurl', tex.glue ? tornEdgeCurl(look, paper) : 0)
      .f('u_slide', tex.glue ? glossySlideSmear(look, paper) * (look.glue.v ? -1 : 1) : 0)
      .mat3('u_view', ctx.view)
      .mat3('u_piece', m)
      .f('u_texSize', piece.width, piece.height)
      .f('u_quadMin', Math.max(0, bx0 - r), Math.max(0, by0 - r))
      .f('u_quadMax', Math.min(piece.width, bx1 + r), Math.min(piece.height, by1 + r))
      .f('u_pieceScale', ps)
      .f('u_pieceRotV', rot[0], rot[1], rot[2], rot[3])
      .f('u_tilt', ...pieceTilt(piece.seed, piece.key, beyondHumanScale(ladderSkill)))
      .f('u_pxPerMm', pxPerMm)
      .f('u_scale', ctx.scale)
      .f('u_seedOff', ...paperSpot(rl.layer.id, piece.key))
      .f('u_baseH', underside)
      .f('u_liftMm', LIFT_MM * (0.7 + 0.3 * (1 - paper.stiffness)))
      .f('u_opacity', opacity)
      .f('u_clip', this.clip[0], this.clip[1], trim, this.clip[3]);
    setTear(setCorner(prog, this.corner, pxPerMm), kit, this.tear, ctx.scale, dummy);
    // a clear sticker touches the card sheet's bumps: the same offset and grain as the card draw
    if (look.paper.clearFilm) {
      setFilmContact(prog, {
        paper: project.background.paper,
        seedOff: [hash01(project.id, 'bx') * 300, hash01(project.id, 'by') * 300],
        grain: project.canvas.widthPx >= project.canvas.heightPx ? [1, 0] : [0, 1],
        textureStrength: project.finish.paperTexture ?? 1,
        // the maker's skill (the die cut itself is machine clean); rubbing it down harder counts as a better hand
        skill: (look.paper.filmSkill ?? 0.5) + (look.glue.pressing === undefined ? 0 : (look.glue.pressing - defaultPressing(look.paper.filmSkill ?? 0.5)) * 0.5),
        filmMm: 0.08,
        centre: [(x0 + x1) / 2 / pxPerMm, (y0 + y1) / 2 / pxPerMm],
        // the cut film, not the texture rect with its padding
        half: [((x1 - x0) / 2 / pxPerMm) * (1 - (2 * piece.pad) / piece.width), ((y1 - y0) / 2 / pxPerMm) * (1 - (2 * piece.pad) / piece.height)],
        seed: hash01(rl.layer.id, piece.key, 'film'),
      });
    }
    this.setLight(prog, light, cam);
    this.setEdgeFibres(prog, fib, Math.floor(hash01(piece.seed, piece.key, 'ef') * 4093));
    this.setRippedFibres(prog, ripFib);
    this.setFragMap(prog, m, reg);
    // all pieces of a layer are cut from one sheet: they share its grain (machine direction, along or
    // across the piece texture), with a tiny per-piece wobble. pmm lives in the piece's texel space,
    // so the grain turns with the layer (the paper is cut first, then rotated when glued)
    const ga = paperGrainAngle(piece, (hash01(rl.layer.id, 'grain') < 0.5 ? 0 : Math.PI / 2) + (hash01(rl.layer.id, piece.key, 'gw') - 0.5) * 0.07);
    const lip = look.paper.clearFilm ? 0 : look.cut.punched ? bladeLip('punch', look.cut.skill) : look.cut.tool === 'knife' ? bladeLip('knife', look.cut.skill) : 0;
    const own = print === 'none' ? meanColor(piece) : null;
    this.setPaper(prog, paper, look.paper, { ...look.cut, lip, ...(project.foiledAs && isCutFoil(look, rl.layer) ? { foil: true } : {}) }, base, print, {
      strength: project.finish.paperTexture ?? 1,
      grain: [Math.cos(ga), Math.sin(ga)],
    }, hash01(piece.seed, piece.key, 'caliper'), own, sheetNature(project, paper.id, sheetColour(paper, print, own, fillTint ?? look.paper.tint ?? paper.baseColor)), paper.dyedThrough || pieceSides(rl.layer, piece, print).own);
    const imp = this.pieceImperf(project, rl, piece, print, mmPerTex);
    setImperfections(prog, imp, scratchGlint(imp, rot, light.dir));
    if (!this.canDraw(prog, rl.layer.id)) return;
    kit.drawQuad();

    // 3b. its height (own single-attachment framebuffer on the height texture; same blend)
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.hw);
    gl.viewport(0, 0, f.w, f.h);
    // (clear film is no new surface for the shadow lamps: the shadows below show through it, G and B stay)
    if (look.paper.clearFilm) gl.colorMask(true, false, false, true);
    setTear(setCorner(this.prog('render-height').use(), this.corner, pxPerMm), kit, this.tear, ctx.scale, dummy)
      .tex('u_fields', tex.fields)
      .mat3('u_view', ctx.view)
      .mat3('u_piece', m)
      .f('u_texSize', piece.width, piece.height)
      .f('u_quadMin', Math.max(0, bx0 - 2), Math.max(0, by0 - 2))
      .f('u_quadMax', Math.min(piece.width, bx1 + 2), Math.min(piece.height, by1 + 2))
      .f('u_pieceScale', ps)
      .f('u_pxPerMm', pxPerMm)
      .f('u_scale', ctx.scale)
      .f('u_baseH', underside)
      .f('u_liftMm', LIFT_MM * (0.7 + 0.3 * (1 - paper.stiffness)))
      .f('u_thick', thick)
      .f('u_clip', this.clip[0], this.clip[1], trim, this.clip[3]);
    kit.drawQuad();
    gl.colorMask(true, true, true, true);

    // 4. height copy for the next shadows
    const hb = tbox(0);
    if (hb[2] > hb[0] && hb[3] > hb[1]) this.copyHeight(f, hb);

    // 5. overlay (tape corners, glitter beads, hot glue over the edge)
    try {
      restore();
      const back = free ? null : this.holdCorner(reach);
      if (!free) this.cardScissor();
      this.glue.drawPieceOverlay(ctx, piece, gpu, rl);
      restore();
      back?.();
    } catch (e) {
      console.error('glue overlay failed', e);
    }
    void project;
  }

  /** Lazily created read copy of the accumulation colour (for translucent papers). */
  protected colorRead(f: Frame): RenderTarget {
    if (!f.cread) {
      const gl = this.kit.gl;
      const cf = this.floatTargets
        ? { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }
        : { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
      f.cread = this.kit.target(f.w, f.h, [cf]);
      this.acct.maxSingle = Math.max(this.acct.maxSingle, f.w * f.h * (this.floatTargets ? 8 : 4));
      this.noteMemory();
    }
    return f.cread;
  }

  protected copyColor(f: Frame, box: [number, number, number, number]): void {
    const gl = this.kit.gl;
    const dst = this.colorRead(f);
    const [x0, y0, x1, y1] = box;
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, f.acc.fbo);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst.fbo);
    gl.blitFramebuffer(x0, y0, x1, y1, x0, y0, x1, y1, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    f.acc.bindDrawBuffers([true, false]);
  }

  protected copyHeight(f: Frame, box: [number, number, number, number] | null, to: WebGLFramebuffer = f.hread.fbo): void {
    const gl = this.kit.gl;
    const [x0, y0, x1, y1] = box ?? [0, 0, f.w, f.h];
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, f.acc.fbo);
    gl.readBuffer(gl.COLOR_ATTACHMENT1);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to);
    gl.blitFramebuffer(x0, y0, x1, y1, x0, y0, x1, y1, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    f.acc.bindDrawBuffers([true, false]);
  }
}

/**
 * Thin see-through paper (render/heldAbove.ts): what lies under it shows blurred. (All paper that lets light through reads what lies under
 * it in linear light, which laying over does not give exactly: up to some 27 of 255 where only a little comes through; the owner judges.)
 * `strict`: any paper that lets light through (the moving piece itself: what shows through it is another thing at every place).
 */
function seeThrough(rl: RenderLayer, strict = false): boolean {
  const lets = strict || (globalThis as { __heldLets?: boolean }).__heldLets;
  return !!rl.built?.pieces.some((q) => { const o = !q.ink && sheetOptics(q.paper, q.look.paper, resolvePrintMode(q.look.paper, q.paper)); return !!o && (lets ? o.transmit : o.blur); });
}

/** The card's rectangle in the picture (target px). */
const cardBoxIn = (reg: Region, W: number, H: number): [number, number, number, number] => [
  clamp(Math.floor((0 - reg.cx0) * reg.scale), 0, reg.w),
  clamp(Math.floor((0 - reg.cy0) * reg.scale), 0, reg.h),
  clamp(Math.ceil((W - reg.cx0) * reg.scale), 0, reg.w),
  clamp(Math.ceil((H - reg.cy0) * reg.scale), 0, reg.h),
];

/** A canvas px box in target px: a pixel or two more, inside the picture. */
const pxIn = (reg: Region, b: Box4): [number, number, number, number] => [
  clamp(Math.floor((b[0] - reg.cx0) * reg.scale) - 2, 0, reg.w),
  clamp(Math.floor((b[1] - reg.cy0) * reg.scale) - 2, 0, reg.h),
  clamp(Math.ceil((b[2] - reg.cx0) * reg.scale) + 2, 0, reg.w),
  clamp(Math.ceil((b[3] - reg.cy0) * reg.scale) + 2, 0, reg.h),
];

/** Canvas px box around w x h texels and `more` px beyond. */
function boxOf(m: Mat3, w: number, h: number, more: number): Box4 {
  const x = [0, m[0] * w, m[3] * h, m[0] * w + m[3] * h], y = [0, m[1] * w, m[4] * h, m[1] * w + m[4] * h];
  return [m[6] + Math.min(...x) - more, m[7] + Math.min(...y) - more, m[6] + Math.max(...x) + more, m[7] + Math.max(...y) + more];
}

/** True when the matrix's two axes have different scale factors (a layer stretched by Transform.aspect). */
function isStretched(m: Mat3): boolean {
  const a = m[0] * m[0] + m[1] * m[1];
  const b = m[3] * m[3] + m[4] * m[4];
  return Math.abs(a - b) > 1e-6 * Math.max(a, b);
}

/**
 * The rotation (with flip) of a stretched layer matrix: each column normalised on its own (layer matrices are
 * rotation x diag(kx, ky), so the columns are orthogonal). Unit-length normals keep the edge bevel and the paper
 * relief the same strength on both axes; the stretch itself only changes where the edges are.
 */
function stretchedRot(m: Mat3): Float32Array {
  const n0 = Math.hypot(m[0], m[1]) || 1;
  const n1 = Math.hypot(m[3], m[4]) || 1;
  return new Float32Array([m[0] / n0, m[1] / n0, m[3] / n1, m[4] / n1]);
}

/** u_marginC: the albedo's flat margin fill (rgb, w = 1) or (0,0,0,0) when the margin shows the photo. */
function marginUniform(
  fill: Parameters<typeof marginFillRgb>[0],
  paperColor: string,
  paper: PaperType,
): [number, number, number, number] {
  const m = marginFillRgb(fill, paperColor, paper);
  return m ? [m[0], m[1], m[2], 1] : [0, 0, 0, 0];
}

/** [RV10] Size of the whole-frame glare prepass at gScale: its frame, scale and the target padded to whole alignPx. */
function glowPrepassDims(rect: readonly number[], gScale: number) {
  const rw = rect[2] - rect[0];
  const rh = rect[3] - rect[1];
  const fullW = Math.max(1, Math.round(rw * gScale));
  const fullH = Math.max(1, Math.round(rh * gScale));
  const align = alignFor(COARSEST_LEVEL);
  return { fullW, fullH, sx: fullW / rw, sy: fullH / rh, padW: Math.ceil(fullW / align) * align, padH: Math.ceil(fullH / align) * align };
}

/** The whole frame as the glare prepass draws it. */
function glowRegion(rect: readonly number[], { fullW, fullH, sx, sy, padW, padH }: ReturnType<typeof glowPrepassDims>): Region {
  return { cx0: rect[0], cy0: rect[1], cx1: rect[0] + padW / sx, cy1: rect[1] + padH / sy, w: padW, h: padH, scale: sx, tileX: 0, tileY: 0, fullW, fullH };
}

/** [A7] Canvas px -> target px of a rendered region (the marks pass's u_map). */
function marksMap(reg: Region): [number, number, number, number] {
  const sx = reg.w / (reg.cx1 - reg.cx0);
  const sy = reg.h / (reg.cy1 - reg.cy0);
  return [sx, sy, -reg.cx0 * sx, -reg.cy0 * sy];
}

/**
 * A key that is kept, with a name for each object in it: two are the same where the objects are. (Kept with the objects themselves, the key of a glare
 * that is not wanted just now held all the pieces of an earlier card, up to a gigabyte on a full one.)
 */
export function named(key: unknown[]): unknown[] {
  return key.map((v) => {
    if ((typeof v !== 'object' || v === null) && typeof v !== 'function') return v;
    let n = names.get(v);
    if (!n) names.set(v, (n = `\u0000${++lastName}`));
    return n;
  });
}
const names = new WeakMap<object, string>();
let lastName = 0;

function sameKey(a: unknown[], b: unknown[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
