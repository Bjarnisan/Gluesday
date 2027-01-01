/**
 * GPU passes for glue underlays, piece overlays (auto tape, glitter/hot-glue over the edge),
 * tape strips and painted glue. OWNER: glue/tape agent.
 *
 * Every draw first copies the affected region of the accumulation target into a scratch
 * texture ("backdrop"), then shades in linear light (refraction through beads, wet darkening,
 * tinted film...) and writes the final colour with alpha 1 (or discards). Blend contract on exit:
 * BLEND enabled, blendFunc(ONE, ONE_MINUS_SRC_ALPHA), target bound with drawBuffers [true,false].
 */
import { layoutOf } from '../render/capture/caps';
import { handSkill } from '../model/tasks';
import type { GluePassApi, PassContext, PieceGpu, RenderLayer } from '../render/contracts';
import { type GLKit, type Mat3, type Program, mat3Apply, mat3Invert, mat3Mul, mat3Rotate, mat3Scale, mat3Translate } from '../render/glkit';
import type { ProgramSteps } from '../render/programSteps';
import { reliefSoon, type ReliefAsk } from '../build/relief';
import { getStyle } from '../model/styles';
import type { BuiltPiece } from '../build/types';
import type { GlitterLayer, GlueLayer, GlueTypeId, Layer, Project, TapeLayer } from '../model/types';
import { GLITTER_PROGRAM, createGlitterPass } from '../glitter/render/glitterPass';
import { charTexture } from '../burn/charTex';
import { burnsAsPaper } from '../burn/tape';
import { TapeFire, type TapeFireOn } from '../burn/tapeFire';
import { GLITTER_SLOTS_FS, GLITTER_SLOTS_VS } from '../glitter/render/shaders';
import { getPaperType } from '../model/papers';
import { GLITTER_GLUE as GG } from '../three/render/markLook';
import { meetAt, meetKey, meetOf, type MeetOn } from './hotSim/meet';
import { resolveLook } from '../model/look';
import { glueNeeds } from './needs';
import { ambientColor, effectiveLighting, lightNorm } from '../render/light';
import { EDGE_AO_REACH_MM, edgeOcclusionSoft } from '../render/edgeOcclusion';
import { effectiveDefault } from '../state/pieceDefaults';
import { boxesOverlap, layerFootprints } from '../engine/stacking';
import { liesOnHotGlue, placeKey } from './onHot';
import { effectivePressing } from './contact';
import type { PressInput } from './hotPress';
import { lean, type Lean } from './hotSim/lean';
import { hashSeed } from '../util/random';
import { GLUE_HEIGHT_MM } from './glueMap';
import { buildOverlayMap } from './overlay';
import { buildStringMap } from './hotStringMap';
import { threadsState } from './strings/pieces';
import { hotCluster } from './hotMerge';
import { buildStrokeMap, paintHere, planHotLayerMap, riseBox, settledHotWork, type HandedMap, type Rise, type HotPlan, type HotStroke, type MapWork, type StrokeMap } from './strokes';
import { askHotMap, dropHotMap, hotMapAsked, hotMapFailed, hotMapsDone, hotMapWorker, takeHotMap, warmHotMap } from './hotMapClient';
import { hotMapStale, hotSettle, hotSettleKey, hotShaped, hotAnew, hotArrived, hotSimGeneration, hotSimReady, hotSimSyncing, hotSlowReady, slowShapePending } from './hotSim/cache';
import { assemblySeed, planTapeStrips, type TapeStrip } from './tapePlan';
import { DUCT_FIB_MAX, DUCT_LONG_FIB_MAX, DUCT_WEFT_MM, TAPE_KIND_ID, cornerTapeFor, profileMips, tapeLongEdges, tapeProfile, tapeSpec, type TapeLongEdges, type TapeSpec } from './tapeLook';
import { MAX_WRINKLES, tapeHand, tapeLoose, tapeReal } from './tapeSkill';
import { tapeParts, tapePose } from './tapePose';
import { TapeLight } from '../holes/tapeLight';
import { seamInTopFrame, tapeOverlap, type StripFrame } from './tapeSeam';
import type { Tent } from './tentShelf';
import { COPY_FS, COPY_VS, GLUE_VS, SEAM_FS, TAPE_OFF_FS, TAPE_VS, TENT_FINAL_FS, TENT_INIT_FS, TENT_JFA_FS, TENT_STIFF_FS, glueFS, tapeFS } from './shaders';

/** Size of the (reused) tent field textures. */
const TENT_TEX = 512;
/** How steeply tape drapes down from a raised support (rise / run). */
const TENT_SLOPE = 0.6;
/**
 * Largest sag slope ACROSS the tape width (a strip is stiff across: no valley along its middle).
 * Low enough that a bridging strip is nearly a ruled surface: with 0.14 the cones from one high
 * point (a branch tip or a bauble hanger under one edge) still bent the cross-section into a ridge,
 * which read as a dark inset "window" with a light frame on tape over dark card at low zoom.
 */
const TENT_ACROSS_SLOPE = 0.06;
/** Tent reach (mm) for tape layers: the surface below is unknown on the CPU (2.5D stacks can be 10+ mm high). */
const TENT_REACH_LAYER = Infinity;

const GLUE_TYPE_ID: Partial<Record<GlueTypeId, number>> = {
  'glue-stick': 1,
  pva: 2,
  'rubber-cement': 3,
  spray: 4,
  'glitter-glue': 5,
  'hot-glue': 6,
  'foam-pads': 7,
};

/** Film thickness (mm) represented by G = 1, per type (only affects normals/refraction). */
const GLUE_FILM_MM: Partial<Record<GlueTypeId, number>> = {
  'glue-stick': 0.03,
  pva: 0.05,
  'rubber-cement': 0.04,
  spray: 0,
  'glitter-glue': 0.05,
  'hot-glue': 0, // hot glue codes the outline distance in G (hotGlueCodec.ts), not a film
  'foam-pads': 0,
};

/** Christmas-weighted glitter colours (gold and silver most common). */
const GLITTER_COLORS: { c: string; holo: number }[] = [
  { c: '#d9b04a', holo: 0 }, // gold
  { c: '#cfd3da', holo: 0 }, // silver
  { c: '#c8283c', holo: 0 }, // red
  { c: '#e0b850', holo: 0 }, // gold
  { c: '#d6d9df', holo: 0 }, // silver
  { c: '#2f9e55', holo: 0 }, // green
  { c: '#e8e8f0', holo: 1 }, // holographic
  { c: '#b8202e', holo: 0 }, // red
  { c: '#3a6fd8', holo: 0 }, // blue
];

/**
 * Accumulated CPU time (ms) of the lazily built GPU resources, by kind (program compiles,
 * overlay / stroke / tape-profile builds). Calls slower than 60 ms are logged with console.debug.
 */
export const glueTimings: Record<string, number> = {};

function timed<T>(label: string, fn: () => T): T {
  const t0 = performance.now();
  const r = fn();
  const dt = performance.now() - t0;
  const key = label.replace(/-\d+$/, '');
  glueTimings[key] = (glueTimings[key] ?? 0) + dt;
  if (dt > 60) console.debug(`[glue] ${label} took ${dt.toFixed(0)} ms`);
  return r;
}

/** What "Still wet" changes for the surface shader: wet glue has not yet slumped to its dried height, and reads opaque and glossy. */
export function glueSurface(type: GlueTypeId, wet: boolean | undefined): { heightMm: number; wet: 0 | 1 } {
  return { heightMm: (GLUE_HEIGHT_MM[type] ?? 0) * (wet ? 1.7 : 1), wet: wet ? 1 : 0 };
}

/**
 * Every program the glue/tape passes use: [name, vs, fs, render target layout] (layout 2: the
 * renderer's accumulation target, 2 colour attachments with drawBuffers [true, false]; 1: a
 * single-attachment scratch / tent target). Names match the ones used at draw time.
 */
export function glueProgramList(): [string, string, string, 1 | 2][] {
  const list: [string, string, string, 1 | 2][] = [];
  for (const tid of [...new Set(Object.values(GLUE_TYPE_ID))] as number[]) list.push([`glue-surface-${tid}`, GLUE_VS, glueFS(tid), 2]);
  for (const kid of [...new Set(Object.values(TAPE_KIND_ID))] as number[]) list.push([`glue-tape-${kid}`, TAPE_VS, tapeFS(kid, 0), 2]);
  list.push(
    ['glue-seam', TAPE_VS, SEAM_FS, 2],
    ['glue-copy', COPY_VS, COPY_FS, 1],
    ['glue-tent-init', COPY_VS, TENT_INIT_FS, 1],
    ['glue-tent-jfa', COPY_VS, TENT_JFA_FS, 1],
    ['glue-tent-final', COPY_VS, TENT_FINAL_FS, 1],
    ['glue-tent-stiff', COPY_VS, TENT_STIFF_FS, 1],
  );
  return list;
}

/** The large ones (about 2 s each in a new browser): the first picture waits for those of its own card only (Renderer.warmFor). */
const LATER = /^glue-(tape-\d|surface-[56])$/;
/** Drawing in software (render/programSteps.ts): any glue that the card does not have is made later. */
const LATER_IN_STEPS = /^glue-(tape|surface)-\d$/;

/**
 * The glitter flake program (docs/GLITTER.md 1.2). Owner answer glitter-startup-cost (19 Dec 2026): it is NOT in
 * glueProgramList(), so a card that never uses glitter never compiles it; it is compiled and primed by
 * GluePass.primeGlitter() when the glitter tool is first chosen (or a card with glitter is shown), else at the first draw.
 */
export function glitterProgramEntry(): [string, string, string, 2] {
  return [GLITTER_PROGRAM, GLITTER_SLOTS_VS, GLITTER_SLOTS_FS, 2];
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function glitterColorFor(seed: number): { c: string; holo: number } {
  return GLITTER_COLORS[hashSeed(seed, 'glitter') % GLITTER_COLORS.length];
}

function hexToRgb(hex: string): [number, number, number] {
  const h = (hex || '#000000').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  if (!isFinite(n)) return [0, 0, 0];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Column-major mat2 helpers. */
function lin(m: Mat3): Float32Array {
  return new Float32Array([m[0], m[1], m[3], m[4]]);
}
function mul2(a: Float32Array, b: Float32Array): Float32Array {
  return new Float32Array([a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3]]);
}
function det2(a: Float32Array): number {
  return a[0] * a[3] - a[2] * a[1];
}
function normRot(a: Float32Array): Float32Array {
  const s = Math.sqrt(Math.abs(det2(a))) || 1;
  return new Float32Array([a[0] / s, a[1] / s, a[2] / s, a[3] / s]);
}

interface TexEntry {
  tex: WebGLTexture;
  w: number;
  h: number;
  used: number;
}
interface StrokeEntry extends TexEntry {
  cell: number;
  x0: number;
  y0: number;
  /** The rise a covering piece makes over this glue (hot glue only). */
  dome?: WebGLTexture | null;
  /** Glue that runs over the edges of pieces: its heights (hot glue only). */
  steps?: WebGLTexture | null;
}

/**
 * GluePassApi plus warmUp (the renderer calls it as an optional member) and the glitter draw (the same member as the
 * optional one in render/contracts.ts GluePassApi once that hunk lands, docs/GLITTER.md 1.10).
 */
export type GluePass = GluePassApi & {
  warmUp(part?: 'first' | 'later', steps?: ProgramSteps): Promise<void>;
  /** Compiles and primes the glitter program once (glitter-startup-cost); the same promise on every later call. */
  primeGlitter(): Promise<void>;
  /** Compiles beside the page what hot glue over other things needs; compiling() is true until it is there. */
  prepareOver(type: GlueTypeId): void;
  compiling(): boolean;
  drawGlitterLayer?(ctx: PassContext, layer: GlitterLayer, rl: RenderLayer): void;
};

/** Steps of the blend when a piece is lifted off hot glue. */
const LIFT_STEPS = 4;
/** A piece that has moved this far (mm) has left its place. */
const LEFT_MM = 3;
/** Where the glue's own layer and every layer with pieces stood. */
type Stood = Map<string, Mat3>;
const standing = (ctx: PassContext, rl: RenderLayer, before?: Stood, gone?: Set<string>): Stood => new Map((ctx.layers ?? []).filter((o) => o.built || o === rl)
  .map((o) => [o.layer.id, (gone?.has(o.layer.id) && before?.get(o.layer.id)) || (Array.from(o.layerMatrix) as unknown as Mat3)]));
/** The beads a layer of hot glue draws (hotMerge.ts), whose map that is and what it is made of but for what lies on it. Null: another layer draws them. */
function hotMass(ctx: Pick<PassContext, 'project' | 'pxPerMm'>, layer: GlueLayer) {
  const skillOf = (l: GlueLayer): number => (l.laid ? l.laid.skill : effectiveDefault(ctx.project, 'skill'));
  const cluster = hotCluster(ctx.project, layer.id, ctx.pxPerMm, skillOf);
  if (!cluster) return null;
  const beads: HotStroke[] = cluster.strokes.length ? cluster.strokes : layer.strokes;
  const own = `${layer.seed}|${skillOf(layer)}|${ctx.pxPerMm}|${beads.map((st) => `${st.thread ? 't' : ''}${st.layerSeed}.${st.index}.${st.skill}.${st.widthMm}:${hashPoints(st.points)}`).join(',')}`;
  return { cluster, beads, slot: `${layer.id}|hot`, own };
}
const hotTarget = (press: string, own: string, settle: string): string => `hotlayer|${press}|${own}|${settle}`;
/** The layers that have left their place since (null: none, or the glue itself has moved). */
function leftPlace(stood: Stood | undefined, ctx: PassContext, rl: RenderLayer): Set<string> | null {
  if (!stood || !ctx.layers) return null;
  const far = (a: Mat3, b: Mat3): boolean => ([[0, 0], [400, 0], [0, 400]] as const).some(([x, y]) => {
    const [ax, ay] = mat3Apply(a, x, y), [bx, by] = mat3Apply(b, x, y);
    return Math.hypot(ax - bx, ay - by) > LEFT_MM * ctx.pxPerMm;
  });
  const own = stood.get(rl.layer.id);
  if (!own || far(own, rl.layerMatrix)) return null;
  const gone = new Set<string>();
  for (const o of ctx.layers) {
    const was = o !== rl && o.built ? stood.get(o.layer.id) : undefined;
    if (was && far(was, o.layerMatrix)) gone.add(o.layer.id);
  }
  return gone.size ? gone : null;
}

/** Which pass asks the worker for a map (two renderers do not take each other's). */
let passes = 0;

/** `held`: is a hand holding something on the card just now (Engine.setInteracting)? Hot glue is then not made anew for every
 *  place a piece passes: see drawGlueLayer. */
export function createGluePass(kit: GLKit, held: () => boolean = () => false): GluePass {
  const gl = kit.gl;
  let scratch: { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number } | null = null;
  let scratchH: { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number } | null = null;
  let dummyHeight: WebGLTexture | null = null;
  const overlays = new Map<string, TexEntry | null>();
  const strips = new Map<string, TapeStrip[]>();
  /** BuiltLayer.version -> piece key -> the tape-corners assembly the piece belongs to. */
  const assemblies = new Map<string, Map<string, BuiltPiece[]>>();
  const strokes = new Map<string, StrokeEntry | null>();
  const hotStrs = new Map<string, StrokeEntry | null>();
  /** Glue-layer stroke slot (`layer id|stroke index`) -> its current key in `strokes`. */
  const strokeSlots = new Map<string, string>();
  /** This frame's rises over hot glue, drawn after all layers. */
  const domes = new WeakMap<PassContext, { tex: WebGLTexture; w: number; h: number; m: Mat3; mmPerTexel: number; opacity: number }[]>();
  const profiles = new Map<string, TexEntry & { halfH: number }>();
  let tentTex: { tex: WebGLTexture; fbo: WebGLFramebuffer }[] | null = null;
  let serial = 0;
  const passNo = ++passes;
  /**
   * The renderer may enable a scissor (to the card rect) for glue passes. Copies into our own
   * scratch textures must not be clipped by it, the final draw must be.
   */
  let scissorOn = false;
  function enter() {
    scissorOn = gl.isEnabled(gl.SCISSOR_TEST);
  }
  function noScissor() {
    if (scissorOn) gl.disable(gl.SCISSOR_TEST);
  }
  function withScissor() {
    if (scissorOn) gl.enable(gl.SCISSOR_TEST);
  }
  function leave(ctx: PassContext) {
    restore(ctx);
    withScissor();
    scissorOn = false;
  }

  function ensureScratch(w: number, h: number) {
    if (scratch && scratch.w === w && scratch.h === h) return scratch;
    if (scratch) {
      gl.deleteFramebuffer(scratch.fbo);
      gl.deleteTexture(scratch.tex);
    }
    const useFloat = kit.colorBufferFloat;
    const tex = kit.texture({
      width: w,
      height: h,
      internalFormat: useFloat ? gl.RGBA16F : gl.RGBA8,
      format: gl.RGBA,
      type: useFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
      filter: gl.LINEAR,
    });
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    scratch = { tex, fbo, w, h };
    return scratch;
  }

  function dummy(): WebGLTexture {
    if (!dummyHeight) dummyHeight = kit.texture({ width: 1, height: 1, internalFormat: gl.R8, format: gl.RED, type: gl.UNSIGNED_BYTE, data: new Uint8Array([0]) });
    return dummyHeight;
  }

  /**
   * Height buffer for reading. Sampling a texture that is attached to the bound framebuffer is a
   * feedback loop in WebGL (even with that draw buffer set to NONE), so when ctx.heightTex is the
   * target's own attachment, the needed region is copied into a scratch texture first.
   */
  function heightFor(ctx: PassContext, box: [number, number, number, number]): { tex: WebGLTexture; has: number } {
    if (!ctx.heightTex) return { tex: dummy(), has: 0 };
    if (!ctx.target.textures.includes(ctx.heightTex)) return { tex: ctx.heightTex, has: 1 };
    if (!kit.colorBufferFloat) return { tex: dummy(), has: 0 };
    const [W, H] = ctx.targetSize;
    if (!scratchH || scratchH.w !== W || scratchH.h !== H) {
      if (scratchH) {
        gl.deleteFramebuffer(scratchH.fbo);
        gl.deleteTexture(scratchH.tex);
      }
      const tex = kit.texture({ width: W, height: H, internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR });
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      scratchH = { tex, fbo, w: W, h: H };
    }
    noScissor();
    gl.bindFramebuffer(gl.FRAMEBUFFER, scratchH.fbo);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);
    const p = kit.program('glue-copy', COPY_VS, COPY_FS);
    p.use()
      .f('u_rect', (box[0] / W) * 2 - 1, (box[1] / H) * 2 - 1, (box[2] / W) * 2 - 1, (box[3] / H) * 2 - 1)
      .tex('u_src', ctx.heightTex);
    kit.drawQuad();
    restore(ctx);
    withScissor();
    return { tex: scratchH.tex, has: 1 };
  }

  function ensureTent() {
    if (tentTex) return tentTex;
    tentTex = [0, 1].map(() => {
      const tex = kit.texture({ width: TENT_TEX, height: TENT_TEX, internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR });
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      return { tex, fbo };
    });
    return tentTex;
  }

  /**
   * Tent field for a tape strip (see shaders.ts TENT_*): tape-aligned grid over the strip's quad
   * [x0,x1]x[y0,y1] (tape mm), supports = the strip's footprint, jump-flooded out to `reach` mm.
   */
  function buildTent(
    ctx: PassContext,
    height: WebGLTexture,
    m: Mat3,
    q: [number, number, number, number],
    spec: TapeSpec,
    reach: number,
    tpmm: number,
    top: number,
    id: string,
  ): Tent | null {
    if (!kit.colorBufferFloat) return null;
    const key = m.join(), kept = ctx.tents?.get(id, key);
    if (kept) return kept;
    const [x0, y0, x1, y1] = q;
    const qw = x1 - x0, qh = y1 - y0;
    const cell = Math.max(0.2, 0.7 / Math.max(tpmm, 1e-3), Math.max(qw, qh) / (TENT_TEX - 4));
    const nx = Math.min(TENT_TEX, Math.ceil(qw / cell));
    const ny = Math.min(TENT_TEX, Math.ceil(qh / cell));
    const tt = ensureTent();
    const [W, H] = ctx.targetSize;
    const toPx = mat3Mul(mat3Translate(W / 2, H / 2), mat3Scale(W / 2, H / 2));
    const mm2t = mat3Mul(mat3Mul(toPx, ctx.view), m);
    noScissor();
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, tt[0].fbo);
    gl.viewport(0, 0, nx, ny);
    timed('program glue-tent-init', () => kit.program('glue-tent-init', COPY_VS, TENT_INIT_FS))
      .use()
      .f('u_rect', -1, -1, 1, 1)
      .tex('u_height', height)
      .mat3('u_mm2t', mm2t)
      .f('u_targetSize', W, H)
      .f('u_grid', x0, y0, cell)
      .f('u_top', top)
      .f('u_half', Math.max(0.5, spec.lengthMm / 2 - 0.6), Math.max(0.3, spec.widthMm / 2 - 0.25));
    kit.drawQuad();
    const jfa = timed('program glue-tent-jfa', () => kit.program('glue-tent-jfa', COPY_VS, TENT_JFA_FS));
    // jump flooding reaches (2k - 1) cells per axis: start at the power of two covering `reach`
    let k = 1;
    while (k * 2 - 1 < Math.min(reach / cell, Math.max(nx, ny))) k *= 2;
    const steps: number[] = [];
    for (; k >= 1; k >>= 1) steps.push(k);
    steps.push(1);
    let cur = 0;
    for (const s of steps) {
      const dst = 1 - cur;
      gl.bindFramebuffer(gl.FRAMEBUFFER, tt[dst].fbo);
      gl.viewport(0, 0, nx, ny);
      jfa.use().f('u_rect', -1, -1, 1, 1).tex('u_src', tt[cur].tex).i('u_k', s).f('u_drop', TENT_SLOPE * cell);
      const ln = jfa.loc('u_n');
      if (ln) gl.uniform2i(ln, nx, ny);
      kit.drawQuad();
      cur = dst;
    }
    {
      const dst = 1 - cur;
      gl.bindFramebuffer(gl.FRAMEBUFFER, tt[dst].fbo);
      gl.viewport(0, 0, nx, ny);
      timed('program glue-tent-final', () => kit.program('glue-tent-final', COPY_VS, TENT_FINAL_FS))
        .use()
        .f('u_rect', -1, -1, 1, 1)
        .tex('u_src', tt[cur].tex)
        .f('u_drop', TENT_SLOPE * cell);
      kit.drawQuad();
      cur = dst;
    }
    {
      // stiffness across the width (no sag valley along the middle of the strip)
      const dst = 1 - cur;
      gl.bindFramebuffer(gl.FRAMEBUFFER, tt[dst].fbo);
      gl.viewport(0, 0, nx, ny);
      const st = timed('program glue-tent-stiff', () => kit.program('glue-tent-stiff', COPY_VS, TENT_STIFF_FS));
      st.use()
        .f('u_rect', -1, -1, 1, 1)
        .tex('u_src', tt[cur].tex)
        .f('u_grid', x0, y0, cell)
        .f('u_half', Math.max(0.5, spec.lengthMm / 2 - 0.6), Math.max(0.3, spec.widthMm / 2 - 0.25))
        .f('u_drop', ((globalThis as { __glueTentAcross?: number }).__glueTentAcross ?? TENT_ACROSS_SLOPE) * cell);
      const ln = st.loc('u_n');
      if (ln) gl.uniform2i(ln, nx, ny);
      kit.drawQuad();
      cur = dst;
    }
    const tent: Tent = { tex: tt[cur].tex, grid: [x0, y0, cell], n: [nx, ny], size: [TENT_TEX, TENT_TEX] };
    ctx.tents?.put(id, key, tent, tt[cur].fbo);
    restore(ctx);
    withScissor();
    return tent;
  }

  /** Bounding box (target px) of a quad given by 4 canvas points, padded. */
  function targetBox(ctx: PassContext, pts: [number, number][], pad: number): [number, number, number, number] | null {
    const [W, H] = ctx.targetSize;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [cx, cy] of pts) {
      const [vx, vy] = mat3Apply(ctx.view, cx, cy);
      const px = (vx * 0.5 + 0.5) * W;
      const py = (vy * 0.5 + 0.5) * H;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px);
      y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    x0 = Math.max(0, Math.floor(x0 - pad));
    y0 = Math.max(0, Math.floor(y0 - pad));
    x1 = Math.min(W, Math.ceil(x1 + pad));
    y1 = Math.min(H, Math.ceil(y1 + pad));
    if (x1 <= x0 || y1 <= y0) return null;
    return [x0, y0, x1, y1];
  }

  /** Copy a region of the accumulation colour into the scratch backdrop. */
  function grab(ctx: PassContext, box: [number, number, number, number]) {
    const [W, H] = ctx.targetSize;
    const s = ensureScratch(W, H);
    noScissor();
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.fbo);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);
    const p = kit.program('glue-copy', COPY_VS, COPY_FS);
    p.use()
      .f('u_rect', (box[0] / W) * 2 - 1, (box[1] / H) * 2 - 1, (box[2] / W) * 2 - 1, (box[3] / H) * 2 - 1)
      .tex('u_src', ctx.target.textures[0]);
    kit.drawQuad();
    restore(ctx);
    withScissor();
  }

  function restore(ctx: PassContext) {
    ctx.target.bindDrawBuffers([true, false]);
    if (ctx.mirror === 'map') gl.disable(gl.BLEND);
    else gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Same camera as render/Renderer.ts: above the card centre at 1.4x the card diagonal. */
  function camera(ctx: PassContext): [number, number, number] {
    const { widthPx, heightPx } = ctx.project.canvas;
    return [widthPx / 2 / ctx.pxPerMm, heightPx / 2 / ctx.pxPerMm, (1.4 * Math.hypot(widthPx, heightPx)) / ctx.pxPerMm];
  }

  function setLight(p: Program, ctx: PassContext) {
    const li = ctx.light;
    const ac = li.ambientColor ?? ambientColor(effectiveLighting(ctx.project).warmth);
    p.f('u_L', li.dir[0], li.dir[1], li.dir[2])
      .f('u_Lcol', li.color[0], li.color[1], li.color[2])
      .f('u_Acol', ac[0], ac[1], ac[2])
      .f('u_amb', li.ambient)
      .f('u_int', li.intensity)
      .f('u_soft', li.softness)
      .f('u_lnorm', lightNorm(li))
      .f('u_mirror', ctx.mirror === 'map' ? 2 : ctx.mirror === 'none' ? 1 : 0);
    const c = ctx.camera ?? camera(ctx);
    p.f('u_cam', c[0], c[1], c[2]);
    // the room environment, for the glossy hot glue only (declared in hotGlueShader.ts): u_envOn 0 keeps the old look
    const env = ctx.env;
    if (env) {
      p.tex('u_envTex', env.tex).f('u_envFloor', env.floor[0], env.floor[1], env.floor[2]).f('u_envOn', 1).mat3('u_envM', env.m as Float32Array);
    } else p.f('u_envOn', 0);
  }

  /**
   * What the tape's edge shadow needs of the frame (docs/EDGE_FIBRES.md section 9): the Edge shadow strength (the Renderer's, with
   * the capture trim; 0 = no ring, the shader then runs exactly as before), the key's softness and ambient share (the shadow slot
   * the paper's ring reads), and the card rectangle (the ring stops there when the table shows). `globalThis.__glueTapeRing = 0`
   * switches ONLY the tape ring off (the harness: tests/edgeao/identity-tape-off.mjs).
   */
  function tapeRing(ctx: PassContext): { k: number; soft: number; amb: [number, number, number]; clip: [number, number, number] } {
    const off = (globalThis as { __glueTapeRing?: number }).__glueTapeRing === 0;
    const k = off ? 0 : Math.max(0, ctx.edgeK ?? 0);
    const li = ctx.light;
    const sh = li.rig?.shadow;
    const soft = sh ? edgeOcclusionSoft(sh.par[1]) : Math.min(1, Math.max(0, li.softness));
    const key = li.intensity * li.dir[2];
    const share = li.ambient / Math.max(1e-3, li.ambient + key);
    const amb: [number, number, number] = sh ? [1 - sh.tint[0], 1 - sh.tint[1], 1 - sh.tint[2]] : [share, share, share];
    return { k, soft, amb, clip: ctx.edgeClip ?? [0, 0, 0] };
  }

  function setMat2(p: Program, name: string, m: Float32Array) {
    const l = p.loc(name);
    if (l) gl.uniformMatrix2fv(l, false, m);
  }

  function viewToTarget(ctx: PassContext): Float32Array {
    const v = lin(ctx.view);
    const [W, H] = ctx.targetSize;
    return new Float32Array([v[0] * W * 0.5, v[1] * H * 0.5, v[2] * W * 0.5, v[3] * H * 0.5]);
  }

  function surfacePorosity(ctx: PassContext): number {
    return getPaperType(ctx.project.background.paper.type).inkAbsorption;
  }

  /** Poured glitter (docs/GLITTER.md 1.8): lattice textures and the draw live in glitter/render/glitterPass.ts. */
  const glitter = createGlitterPass(kit, {
    restore,
    setLight,
    targetPxPerCanvasPx: (ctx) => Math.sqrt(Math.abs(det2(viewToTarget(ctx)))) || 1,
    program: (name, vs, fs) => timed(`program ${name}`, () => kit.program(name, vs, fs)),
  });

  /** The programs of warmUp('later') that are not there yet. */
  const later = new Map<string, Promise<void>>();
  /** Those are made one after another (drawing in software), unless somebody waits for one. */
  let inSteps: ProgramSteps | null = null;
  /** Is this program there? If it is still being made, the picture goes without what it draws, and says so. */
  function there(ctx: PassContext, name: string, layer?: string): boolean {
    const made = later.get(name);
    if (!made || !ctx.lack) return true;
    inSteps?.want((n) => n === name);
    ctx.lack(`the shader '${name}'`, made, layer ? [layer] : undefined);
    return false;
  }

  /** Strokes that a worker makes in another hand, by their place in the layer. */
  const reliefWait = new Map<string, Promise<void>>();
  /** What a stroke hangs on: its key, the part of it that is the stroke itself and not the hand, and what a worker is asked for. */
  function strokeOf(layer: GlueLayer, i: number, pxPerMm: number, mess: number, skill: number): { key: string; where: string; ask: Extract<ReliefAsk, { what: 'stroke' }> } {
    const st = layer.strokes[i], where = `|${layer.glue}|${layer.seed}|${i}|${st.widthMm}|${pxPerMm}|${layer.wet ? 1 : 0}|${layer.laid?.film ?? 0}|${hashPoints(st.points)}`;
    return { key: `${mess}|${skill}${where}`, where, ask: { what: 'stroke', args: [layer.glue, st, pxPerMm, hashSeed(layer.seed, i), mess, skill, layer.wet, !!layer.laid?.film] } };
  }
  /** Strokes of a card that was just opened, made while its pieces are cut (foresee): `map` undefined, not there yet. */
  const foreseen = new Map<string, { wait: Promise<void>; map?: StrokeMap | null }>();

  /** Null: it has to be made here. `was`: what is drawn meanwhile, and goes when the new one is there. */
  function strokeSoon(slot: string, was: string, key: string, ask: ReliefAsk): Promise<void> | null {
    const made = reliefSoon(ask);
    if (!made) return null;
    const wait = made.then((r) => {
      reliefWait.delete(slot);
      // (changed, or gone, meanwhile: the next picture asks for what it needs)
      if (r?.what === 'stroke' && strokeSlots.get(slot) === was && !gl.isContextLost()) {
        const old = strokes.get(was), sm = r.map;
        if (old) gl.deleteTexture(old.tex);
        strokes.delete(was);
        strokeSlots.set(slot, key);
        strokes.set(key, sm ? { tex: uploadRGBA(sm.data, sm.w, sm.h), w: sm.w, h: sm.h, cell: sm.cell, x0: sm.x0, y0: sm.y0, used: ++serial } : null);
      }
      hotArrived(); // (it is drawn)
    });
    reliefWait.set(slot, wait);
    return wait;
  }

  /** Draw a glue texture (G/B/A) whose texel (0..w, 0..h) maps to canvas by `m`. */
  function drawGlueTex(
    ctx: PassContext,
    tex: WebGLTexture,
    w: number,
    h: number,
    m: Mat3,
    type: GlueTypeId,
    o: { seed: number; aging: number; opacity?: number; glitSeed?: number; wet?: boolean; clear?: boolean; sparse?: boolean; /** White glue or a stick's swipe laid since it dries to a thin film (GlueLayer.laid.film). */ film?: boolean; steps?: WebGLTexture | null; meet?: number | null; foot?: boolean; shade?: boolean },
    layer?: string,
  ) {
    const tid = GLUE_TYPE_ID[type];
    if (!tid || !there(ctx, `glue-surface-${tid}`, layer)) return;
    const corners: [number, number][] = [mat3Apply(m, 0, 0), mat3Apply(m, w, 0), mat3Apply(m, 0, h), mat3Apply(m, w, h)];
    const box = targetBox(ctx, corners, 3);
    if (!box) return;
    grab(ctx, box);
    const m2 = lin(m);
    const t2t = mul2(viewToTarget(ctx), m2);
    const k = Math.sqrt(Math.abs(det2(m2))) || 1; // canvas px per texel
    const glit = glitterColorFor(o.glitSeed ?? o.seed);
    const gc = hexToRgb(glit.c);
    const surface = glueSurface(type, o.wet);
    // (while that program is on its way the screen draws the same glue without the shading of one bead over another; a file waits)
    const over = !!o.steps && (!overComing.has(tid) || hotSimSyncing());
    const p = over
      ? timed(`program glue-surface-${tid}-over`, () => kit.program(...(overProgram(tid).slice(0, 3) as [string, string, string])))
      : timed(`program glue-surface-${tid}`, () => kit.program(`glue-surface-${tid}`, GLUE_VS, glueFS(tid)));
    p.use()
      .mat3('u_view', ctx.view)
      .mat3('u_mat', m)
      .f('u_size', w, h)
      .tex('u_map', tex)
      .tex('u_backdrop', scratch!.tex)
      .f('u_targetSize', ctx.targetSize[0], ctx.targetSize[1])
      .f('u_mmPerTexel', k / ctx.pxPerMm)
      .f('u_tpx', Math.sqrt(Math.abs(det2(t2t))))
      .f('u_pxPerMm', ctx.pxPerMm)
      .f('u_hmm', surface.heightMm)
      .f('u_wet', o.film ? (o.wet ? 1 : -1) : surface.wet * (o.clear && type === 'glitter-glue' ? 2 : 1))
      .f('u_film', GLUE_FILM_MM[type] ?? 0)
      .f('u_porosity', surfacePorosity(ctx))
      .f('u_seed', (o.seed % 1000) + 0.37)
      .f('u_aging', o.aging)
      .f('u_glitter', gc[0], gc[1], gc[2])
      .f('u_holo', glit.holo)
      .f('u_few', o.sparse && type === 'glitter-glue' ? GG.few : 0)
      .f('u_opacity', o.opacity ?? 1);
    if (o.steps) p.tex('u_steps', o.steps);
    // (hot glue on its paper, hotSim/meet.ts: whether it takes it up, and how much the paper drinks)
    if (type === 'hot-glue') p.f('u_meet', o.meet == null ? 0 : o.shade ? 3 : o.foot ? 2 : 1, o.meet ?? 0);
    const char = charTexture(gl, ctx.project.burn);
    p.tex('u_char', char.tex).f('u_charRect', ...char.rect);
    setMat2(p, 'u_rot', normRot(m2));
    setMat2(p, 'u_t2t', t2t);
    setLight(p, ctx);
    kit.drawQuad();
  }

  /**
   * Draw one tape strip; `m` maps tape mm (centre origin, x along the length) to canvas px.
   * `reach` (mm) > 0 drapes the tape over big height steps with the tent field (costs ~8 tiny
   * passes); 0 uses a cheap local ring (fine for tape over flat-glued paper).
   */
  function drawTape(ctx: PassContext, spec: TapeSpec, m: Mat3, opacity = 1, reach = 0, part: [number, number, number] = [0, 0, 0], pressedTop = Infinity, id = '', layer = id, fire: { on: TapeFireOn; uv: Mat3 } | null = null) {
    if (!there(ctx, `glue-tape-${TAPE_KIND_ID[spec.kind] ?? 0}`, layer)) return;
    const ring = tapeRing(ctx);
    // room for the shadow of tape spanning a step (offset ~ step height / tan(light elevation)), and for the edge-shadow ring
    // (reach EDGE_AO_REACH_MM at most: the same margin as a piece's shadow quad)
    const margin = Math.max(3.2 + (reach > 0 ? Math.min(5, reach * TENT_SLOPE * 0.8) : 0), ring.k > 0 ? EDGE_AO_REACH_MM : 0);
    // a scrim tear (duct tape) steps up to 2 weft threads out of line and leaves threads up to DUCT_FIB_MAX poking out
    const endReach = spec.ends[0] === 4 || spec.ends[1] === 4 ? DUCT_FIB_MAX + 2 * DUCT_WEFT_MM + 1 : 0;
    // a clumsy hand's ends reach further out of line (tear depth, cut wobble, a crooked cut over half the width)
    const handReach = spec.tear !== undefined ? Math.max(0, 3 * spec.tear + (spec.waver ?? 0) + (spec.jag ?? 0) + 0.5 * spec.widthMm * Math.max(...spec.endAngles.map((a) => Math.abs(Math.tan(a)))) - 3) : 0;
    const x0 = -spec.lengthMm / 2 - margin - endReach - handReach, x1 = spec.lengthMm / 2 + margin + endReach + handReach;
    // a lengthwise-torn duct strip (GLU-118) has loose threads up to DUCT_LONG_FIB_MAX beyond the nominal long edge
    // (no paper fray along the sides: tape comes off the roll with two straight edges at one width)
    const longEdges = tapeLongEdges(spec);
    const longReach = longEdges && spec.kind === 'duct' ? DUCT_LONG_FIB_MAX : 0;
    const y0 = -spec.widthMm / 2 - margin - longReach, y1 = spec.widthMm / 2 + margin + longReach;
    const corners: [number, number][] = [mat3Apply(m, x0, y0), mat3Apply(m, x1, y0), mat3Apply(m, x0, y1), mat3Apply(m, x1, y1)];
    const box = targetBox(ctx, corners, 2);
    if (!box) return;
    const m2 = lin(m);
    const m2t = mul2(viewToTarget(ctx), m2);
    const tpmm = Math.sqrt(Math.abs(det2(m2t)));
    // the tape shader reads heights up to ~1.3 mm around each fragment
    const hp = Math.ceil(1.6 * tpmm) + 2;
    const [W, H] = ctx.targetSize;
    const ht = heightFor(ctx, [Math.max(0, box[0] - hp), Math.max(0, box[1] - hp), Math.min(W, box[2] + hp), Math.min(H, box[3] + hp)]);
    const tent = ht.has && reach > 0 ? buildTent(ctx, ht.tex, m, [x0, y0, x1, y1], spec, reach, tpmm, Math.min(pressedTop, 1e4), id) : null;
    grab(ctx, box);
    const col = hexToRgb(spec.color);
    const col2 = hexToRgb(spec.color2);
    const creases = new Float32Array(MAX_WRINKLES * 4);
    spec.creases.slice(0, MAX_WRINKLES).forEach((c, i) => creases.set(c, i * 4));
    const bubbles = new Float32Array(12);
    spec.bubbles.slice(0, 3).forEach((b, i) => bubbles.set(b, i * 4));
    const kid = TAPE_KIND_ID[spec.kind] ?? 0;
    const prof = profileFor(spec);
    // debug views of the tape height model (harness: &tdebug=1 gap/height/shadow, 2 slope,
    // 10-12 grey gap/shadow/tent height; see the end of tapeFS)
    const dbg = ctx.noTapeShadow ? 5 : ((globalThis as { __glueTapeDebug?: number }).__glueTapeDebug ?? 0) | 0;
    const p = timed(`program glue-tape-${kid}`, () => kit.program(`glue-tape-${kid}${fire ? '-fire' : ''}${dbg ? `-d${dbg}` : ''}`, TAPE_VS, tapeFS(kid, dbg, !!fire)));
    p.use()
      .mat3('u_view', ctx.view)
      .mat3('u_mat', m)
      .f('u_quad', x0, y0, x1, y1)
      .tex('u_backdrop', scratch!.tex)
      .tex('u_height', ht.tex)
      .tex('u_prof', prof.tex)
      .f('u_profH', prof.halfH)
      .tex('u_long', longEdges ? longEdgeTex(spec, longEdges) : dummy())
      .f('u_longOn', longEdges ? 1 : 0)
      .f('u_longSides', longEdges?.edges[0] ? 1 : 0, longEdges?.edges[1] ? 1 : 0)
      .f('u_hasHeight', ht.has)
      .f('u_top', Math.min(pressedTop, 1e4))
      .f('u_targetSize', ctx.targetSize[0], ctx.targetSize[1])
      .f('u_tpmm', tpmm)
      .f('u_pxPerMm', ctx.pxPerMm)
      .f('u_len', spec.lengthMm)
      .f('u_wid', spec.widthMm)
      .f('u_seed', spec.seed)
      .f('u_col', col[0], col[1], col[2])
      .f('u_col2', col2[0], col2[1], col2[2])
      .f('u_bare', ...hexToRgb(ctx.project.background.color), layoutOf(ctx.project).surround === 'cut' ? 1 : 0)
      .i('u_pattern', Math.max(0, Math.floor(spec.pattern)))
      .f('u_lift', spec.lift[0], spec.lift[1], spec.lift[2], spec.lift[3])
      .f('u_matte', spec.matte)
      .f('u_loose', spec.loose ?? 0)
      .f('u_real', spec.real ? 1 : 0)
      .f('u_fold', spec.fold?.[0] ?? 0, spec.fold?.[1] ?? 0, spec.fold?.[2] ?? 0, spec.fold ? 1 : 0)
      .f('u_press', spec.press ?? 0)
      .f('u_part', part[0], part[1], part[2])
      .f('u_porosity', surfacePorosity(ctx))
      .f('u_aging', 0)
      .f('u_opacity', opacity)
      .tex('u_tent', tent ? tent.tex : dummy())
      .f('u_tentOn', tent ? 1 : 0)
      .f('u_tentGrid', ...(tent ? tent.grid : [0, 0, 1]))
      .f('u_tentN', ...(tent ? tent.n : [1, 1]))
      .f('u_tentTex', ...(tent ? tent.size : [TENT_TEX, TENT_TEX] as [number, number]))
      .f('u_eoK', ring.k)
      .f('u_efK', Math.max(0, ctx.fibreK ?? 0))
      .f('u_eoSoft', ring.soft)
      .f('u_eoAmb', ring.amb[0], ring.amb[1], ring.amb[2])
      .f('u_eoClip', ring.clip[0], ring.clip[1], ring.clip[2]);
    const lc = p.loc('u_crease');
    if (lc) gl.uniform4fv(lc, creases);
    const lb = p.loc('u_bubble');
    if (lb) gl.uniform4fv(lb, bubbles);
    setMat2(p, 'u_rot', normRot(m2));
    setMat2(p, 'u_m2t', m2t);
    if (fire) p.tex('u_fireMul', fire.on.mul).tex('u_fireAdd', fire.on.add).mat3('u_fireUv', fire.uv).f('u_fireOwn', ...fire.on.own);
    setLight(p, ctx);
    kit.drawQuad();
    // clear tape shows where it leaves the card (TAP-006): only on a card whose surroundings are seen
    const around = layoutOf(ctx.project).surround;
    if (spec.edge && spec.kind === 'clear' && !ctx.noTapeEdge && ctx.mirror !== 'map' && (around === 'cut' || around === 'table')) {
      const q = kit.program('glue-tape-off', TAPE_VS, TAPE_OFF_FS).use()
        .mat3('u_view', ctx.view)
        .mat3('u_mat', m)
        .f('u_quad', x0, y0, x1, y1)
        .tex('u_prof', prof.tex)
        .f('u_profH', prof.halfH)
        .f('u_len', spec.lengthMm)
        .f('u_wid', spec.widthMm)
        .f('u_seed', spec.seed)
        .f('u_tpmm', tpmm)
        .f('u_pxPerMm', ctx.pxPerMm)
        .f('u_card', ctx.project.canvas.widthPx, ctx.project.canvas.heightPx)
        .f('u_fold', spec.fold?.[0] ?? 0, spec.fold?.[1] ?? 0, spec.fold?.[2] ?? 0, spec.fold ? 1 : 0)
        .f('u_part', part[0], part[1], part[2])
        .f('u_opacity', opacity);
      setMat2(q, 'u_rot', normRot(m2));
      setLight(q, ctx);
      kit.drawQuad();
    }
  }

  let tapeFire: TapeFire | null = null;
  /** Programs for burnt tape that are being made. */
  const fireComing = new Map<string, Promise<void>>();
  /** What fire left on this strip, for drawTape; null: nothing, or it is not there yet (then the picture says so). */
  function fireOn(ctx: PassContext, layer: TapeLayer, rl: RenderLayer, color: string): { on: TapeFireOn; uv: Mat3 } | null {
    if (!layer.burn || !burnsAsPaper(layer)) return null;
    const kid = TAPE_KIND_ID[layer.tape], name = `glue-tape-${kid}-fire`, k = kit as GLKit & { programAsync?: GLKit['programAsync'] };
    if (ctx.lack && typeof k.programAsync === 'function' && !kit.isReady(name, TAPE_VS, tapeFS(kid, 0, true))) {
      let made = fireComing.get(name);
      if (!made) {
        made = k.programAsync(name, TAPE_VS, tapeFS(kid, 0, true)).then(() => {}, (e: unknown) => console.error(`[glue] ${e instanceof Error ? e.message.split('\n')[0] : e}`)).then(() => hotAnew());
        fireComing.set(name, made);
      }
      ctx.lack(`the shader '${name}'`, made, [layer.id]);
      return null;
    }
    const on = (tapeFire ??= new TapeFire(kit, hotAnew)).of(layer.id, layer.burn, hexToRgb(color), ctx.pxPerMm, ctx.lack);
    return on && { on, uv: mat3Mul(on.toUv, mat3Invert(rl.layerMatrix)) };
  }

  /**
   * The doubled film where strip `top` (already drawn, matrix `m`: tape mm to canvas px) lies over strip `under`:
   * tapeSeam.tapeOverlap says whether and how much, SEAM_FS darkens it (multiply) with a faint line at the under strip's edge.
   */
  /** The tape layers already laid in this frame's pass (strip frames in canvas mm), for the overlap seams. */
  const tapeFrames = new WeakMap<PassContext, StripFrame[]>();

  function drawSeam(ctx: PassContext, top: StripFrame, under: StripFrame, kind: TapeSpec['kind'], skill: number, m: Mat3, opacity: number) {
    const ov = tapeOverlap(top, under, kind, { skill });
    if (!ov.polygon.length || ctx.mirror === 'map') return;
    const hw = top.widthMm / 2, hl = top.lengthMm / 2;
    const corners: [number, number][] = [mat3Apply(m, -hl, -hw), mat3Apply(m, hl, -hw), mat3Apply(m, -hl, hw), mat3Apply(m, hl, hw)];
    if (!targetBox(ctx, corners, 2)) return;
    const tpmm = Math.sqrt(Math.abs(det2(mul2(viewToTarget(ctx), lin(m)))));
    const u = seamInTopFrame(top, under);
    kit.program('glue-seam', TAPE_VS, SEAM_FS).use()
      .mat3('u_view', ctx.view)
      .mat3('u_mat', m)
      .f('u_quad', -hl, -hw, hl, hw)
      .f('u_under', u.dx, u.dy, u.cos, u.sin)
      .f('u_half', u.hl, u.hw)
      .f('u_topHalf', hl, hw)
      .f('u_dark', ov.darken * Math.max(0, Math.min(1, opacity)))
      .f('u_tpmm', tpmm);
    kit.drawQuad();
  }

  function profileFor(spec: TapeSpec): { tex: WebGLTexture; halfH: number } {
    const key = `${spec.kind}|${spec.seed}|${spec.widthMm}|${spec.ends.join(',')}|${spec.endAngles.join(',')}|${spec.tear}|${spec.waver}|${spec.jag}|${spec.real ?? false}`;
    let e = profiles.get(key);
    if (e) {
      e.used = ++serial;
      return e;
    }
    const pr = timed('tape profile', () => tapeProfile(spec));
    const tex = kit.texture({ width: pr.n, height: 1, internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.FLOAT, data: pr.data, filter: gl.LINEAR });
    // box-filtered mip chain (tapeLook.profileMips; uploaded from the CPU: generateMipmap would need a
    // colour-renderable RGBA16F): the shader reads the level of its pixel footprint
    const mips = profileMips(pr.data, pr.n);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (let k = 1; k < mips.length; k++) gl.texImage2D(gl.TEXTURE_2D, k, gl.RGBA16F, mips[k].length / 4, 1, 0, gl.RGBA, gl.FLOAT, mips[k]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, null);
    e = { tex, w: pr.n, h: 1, used: ++serial, halfH: pr.halfH };
    profiles.set(key, e);
    evict(profiles, 256);
    return e;
  }

  /** The lengthwise rip of a duct strip as a 1-D RGBA16F texture (R,G = off, fib of the y < 0 edge; B,A = those of the y > 0 edge) with a mip chain. */
  function longEdgeTex(spec: TapeSpec, le: TapeLongEdges): WebGLTexture {
    const key = `long|${spec.kind}|${spec.seed}|${spec.lengthMm}|${spec.tear}|${spec.longTear?.join(',')}`;
    let e = profiles.get(key);
    if (e) {
      e.used = ++serial;
      return e.tex;
    }
    const data = new Float32Array(le.n * 4);
    for (let i = 0; i < le.n; i++) {
      const a = le.edges[0], b = le.edges[1];
      data[i * 4] = a ? a.off[i] : 0;
      data[i * 4 + 1] = a ? a.fib[i] : 0;
      data[i * 4 + 2] = b ? b.off[i] : 0;
      data[i * 4 + 3] = b ? b.fib[i] : 0;
    }
    const tex = kit.texture({ width: le.n, height: 1, internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.FLOAT, data, filter: gl.LINEAR });
    const mips = profileMips(data, le.n);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (let k = 1; k < mips.length; k++) gl.texImage2D(gl.TEXTURE_2D, k, gl.RGBA16F, mips[k].length / 4, 1, 0, gl.RGBA, gl.FLOAT, mips[k]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, null);
    e = { tex, w: le.n, h: 1, used: ++serial, halfH: 0 };
    profiles.set(key, e);
    evict(profiles, 256);
    return tex;
  }

  function uploadRGBA(data: Uint8ClampedArray, w: number, h: number): WebGLTexture {
    return kit.texture({ width: w, height: h, data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength), filter: gl.LINEAR });
  }

  /** A hot layer's map; `gen` is set while shapes of it are still being worked out (hotSim/cache.ts). */
  type HotEntry = StrokeEntry & { gen?: number; own: string; press: string; soak: number | null; foot: boolean; shade: boolean;
    /** Where everything stood when it was made, and what it was made from (looked at only when a hand lifts a piece off it: put away until then). */
    stood?: Stood; plan?: Lean<HotPlan>;
    /** A step of the blend to the map without a lifted piece: from what, to which, how far. */
    from?: Lean<HotPlan>; to?: string; step?: number;
    /** Was its soft rise over the pieces on it drawn? And where on the map it is. */
    rises?: boolean; rise?: Rise | null };
  /** What presses without the lifted pieces (worked out once a drag). */
  let lifted: { sig: string; press: ReturnType<typeof hotPress> } | null = null;
  /** The map last planned for and not to be had yet: not planned again until something has come. */
  let notYet: { key: string; gen: number; why: Promise<void> } | null = null;
  /** The heights of glue over the edges of pieces (strokes.ts HotMap.steps), two numbers per cell. */
  function uploadSteps(data: Float32Array, w: number, h: number): WebGLTexture {
    return kit.texture({ width: w, height: h, internalFormat: gl.RG16F, format: gl.RG, type: gl.FLOAT, data, filter: gl.LINEAR });
  }
  function freeStroke(e: TexEntry & { dome?: WebGLTexture | null; steps?: WebGLTexture | null }) {
    gl.deleteTexture(e.tex);
    if (e.steps) gl.deleteTexture(e.steps);
    if (e.dome) gl.deleteTexture(e.dome);
  }

  function evict<T extends TexEntry>(map: Map<string, T | null>, max: number) {
    if (map.size <= max) return;
    const entries = [...map.entries()].sort((a, b) => (a[1]?.used ?? 0) - (b[1]?.used ?? 0));
    for (const [k, v] of entries.slice(0, map.size - max)) {
      if (v) freeStroke(v);
      map.delete(k);
    }
  }

  function overlayFor(piece: BuiltPiece, pxPerMm: number): TexEntry | null {
    const g = piece.look.glue;
    const key = `${piece.version}|${g.type}|${g.amount}|${g.mess}|${handSkill(piece.look, 'gluing')}|${pxPerMm}`;
    if (overlays.has(key)) {
      const e = overlays.get(key)!;
      if (e) e.used = ++serial;
      return e;
    }
    const om = timed('overlay map', () => buildOverlayMap(piece, pxPerMm));
    const e = om ? { tex: uploadRGBA(om.data, om.w, om.h), w: om.w, h: om.h, used: ++serial, cell: om.cell } : null;
    overlays.set(key, e as TexEntry | null);
    evict(overlays, 96);
    return e;
  }

  /** The long hot-glue strings of a piece (hotStringMap.ts): own small map, placed past the piece rect. */
  function stringsFor(piece: BuiltPiece, pxPerMm: number): StrokeEntry | null {
    const g = piece.look.glue;
    const { skill } = piece.look.cut;
    // (drawn out of the melt: a file has them at once)
    const drawn = hotSimSyncing() && g.threadV === 1 ? '|drawn' : threadsState(piece, pxPerMm);
    const key = `${piece.version}|${g.mess}|${skill}|${pxPerMm}${drawn}`;
    if (hotStrs.has(key)) {
      const e = hotStrs.get(key)!;
      if (e) e.used = ++serial;
      return e;
    }
    const sm = timed('hot string map', () => buildStringMap(piece, pxPerMm));
    const e = sm ? { tex: uploadRGBA(sm.data, sm.w, sm.h), w: sm.w, h: sm.h, cell: sm.cell, x0: sm.x0, y0: sm.y0, used: ++serial } : null;
    hotStrs.set(key, e);
    evict(hotStrs, 48);
    return e;
  }

  /**
   * Multi-piece shapes (gift = box + lid + ribbon + bow): pieces whose outlines' bounds overlap
   * form an assembly that a crafter glues together first and then tapes down as a whole. Returns
   * the pieces of `piece`'s assembly in draw order (just [piece] when it stands alone).
   * Must match glueMap.tapeAssembly exactly (it plans the held-down areas of every sub-piece from
   * GlueMapArgs.groupRings): ALL pieces of the layer take part, whatever their own glue type (a
   * puffy lettering layer mixes foam-padded letters with taped backings), and bounds are the
   * integer bounds of the cut rings (not the padded texture rect, which also covers flaps).
   */
  function assemblyOf(piece: BuiltPiece, layer: RenderLayer): BuiltPiece[] {
    const built = layer.built;
    if (!built || built.pieces.length < 2) return [piece];
    const gk = `${built.layerId}|${built.version}`;
    let g = assemblies.get(gk);
    if (!g) {
      const ps = built.pieces;
      const parent = ps.map((_, i) => i);
      const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
      const r = ps.map((q) => ringBoundsPx(q.rings));
      for (let i = 0; i < ps.length; i++)
        for (let j = i + 1; j < ps.length; j++)
          if (r[i][0] < r[j][2] && r[j][0] < r[i][2] && r[i][1] < r[j][3] && r[j][1] < r[i][3]) parent[find(i)] = find(j);
      g = new Map();
      const byRoot = new Map<number, BuiltPiece[]>();
      ps.forEach((q, i) => {
        const k = find(i);
        const list = byRoot.get(k) ?? [];
        list.push(q);
        byRoot.set(k, list);
      });
      for (const list of byRoot.values()) for (const q of list) g.set(q.key, list);
      assemblies.set(gk, g);
      if (assemblies.size > 64) assemblies.delete(assemblies.keys().next().value as string);
    }
    return g.get(piece.key) ?? [piece];
  }

  /** Tape strips for an assembly (in `piece`'s texel coords), planned on the union of its outlines. */
  function stripsFor(group: BuiltPiece[], piece: BuiltPiece, pxPerMm: number): TapeStrip[] {
    const key = `${group.map((q) => q.version).join(',')}|${piece.key}|${pxPerMm}`;
    let s = strips.get(key);
    if (!s) {
      const rings = group.flatMap((q) => q.rings.map((r) => r.map(([x, y]) => [x - piece.x, y - piece.y] as [number, number])));
      // multi-piece assemblies: geometry-derived seed, the same one every sub-piece's glue map uses
      // (glueMap.tapeAssembly), so the drawn strips and the held-down areas agree
      const seed = group.length > 1 ? assemblySeed(rings, pxPerMm) : group[0].seed;
      s = timed('tape plan', () => planTapeStrips(rings, pxPerMm, seed));
      strips.set(key, s);
      if (strips.size > 512) strips.delete(strips.keys().next().value as string);
    }
    return s;
  }

  /**
   * One tiny draw with every program into targets of the same layout as at draw time, then wait
   * (polling a fence, never blocking) until the GPU has run them: ANGLE/D3D11 compiles the final
   * pixel shader for a render-target layout lazily at the first draw, which otherwise stalls the
   * first real frame that shows glue or tape.
   */
  /** Glue types whose program for glue over other things is being compiled beside the page (prepareOver). */
  const overComing = new Set<number>();
  const overProgram = (tid: number): [string, string, string, 2] => [`glue-surface-${tid}-over`, GLUE_VS, glueFS(tid).replace('\n', '\n#define HG_OVER\n'), 2];

  // (in a new browser a few at a time, and the page its turn between them: render/pageTurns.ts)
  const prime = (list: [string, string, string, 1 | 2][]): Promise<void> => (kit.turns ? kit.turns.each(list, ([, vs, fs]) => vs.length + fs.length, (some) => void primeNow(some)) : primeNow(list));
  async function primeNow(list: readonly [string, string, string, 1 | 2][]): Promise<void> {
    // (drawing in software: the first real draw makes it anew, gpu/software.ts)
    if (gl.isContextLost() || kit.software === 'per draw') return;
    const cf = kit.colorBufferFloat
      ? { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }
      : { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
    let t1: ReturnType<GLKit['target']> | null = null;
    let t2: ReturnType<GLKit['target']> | null = null;
    try {
      t1 = kit.target(4, 4, [cf]);
      t2 = kit.target(4, 4, [cf, cf]);
      const dum = dummy();
      const id = mat3Scale(1, 1);
      const blend = gl.isEnabled(gl.BLEND);
      gl.disable(gl.BLEND);
      for (const [name, vs, fs, layout] of list) {
        if (!kit.isReady(name, vs, fs)) continue;
        const p = kit.program(name, vs, fs);
        if (layout === 2) t2.bindDrawBuffers([true, false]);
        else t1.bind();
        p.use().mat3('u_view', id).mat3('u_mat', id).f('u_size', 1, 1).f('u_quad', 0, 0, 1, 1).f('u_rect', -1, -1, 1, 1);
        for (let u = 0; u < 8; u++) {
          gl.activeTexture(gl.TEXTURE0 + u);
          gl.bindTexture(gl.TEXTURE_2D, dum);
        }
        gl.activeTexture(gl.TEXTURE0);
        kit.drawQuad();
      }
      if (blend) gl.enable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      if (sync) {
        const t0 = performance.now();
        while (!gl.isContextLost() && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - t0 < 15000) await sleep(16);
        gl.deleteSync(sync);
      }
    } finally {
      if (!gl.isContextLost()) {
        t1?.dispose();
        t2?.dispose();
      }
    }
  }

  /** Compiles `list` beside the page and primes it. Never fails: what did not compile is logged, and reported again where it is drawn. */
  async function warm(list: [string, string, string, 1 | 2][]): Promise<void> {
    const k = kit as GLKit & { programAsync?: GLKit['programAsync'] };
    const failed = (e: unknown): void => console.error(`[glue] ${e instanceof Error ? e.message.split('\n')[0] : e}`);
    if (typeof k.programAsync === 'function') await Promise.all(list.map(([n, vs, fs]) => k.programAsync(n, vs, fs).then(() => undefined, failed)));
    else {
      for (const [n, vs, fs] of list) {
        await sleep(0);
        try {
          kit.program(n, vs, fs);
        } catch (e) {
          failed(e);
        }
      }
    }
    await prime(list);
  }

  let glitterPrimed: Promise<void> | null = null;
  let tapeLight: TapeLight | null = null;

  return {
    /**
     * A card with hot glue is being shown: the program for glue over other things is compiled beside the page now, not at the
     * first draw that needs it (it held the page for 2 to 3 s there). Draws do without it until it is there.
     */
    prepareOver(type: GlueTypeId): void {
      const tid = GLUE_TYPE_ID[type];
      const k = kit as GLKit & { programAsync?: GLKit['programAsync'] };
      if (!tid || typeof k.programAsync !== 'function') return;
      const entry = overProgram(tid);
      if (overComing.has(tid) || kit.isReady(entry[0], entry[1], entry[2])) return;
      overComing.add(tid);
      void k
        .programAsync(entry[0], entry[1], entry[2])
        .then(() => prime([entry]))
        .catch((e: unknown) => console.error(`[glue] ${e instanceof Error ? e.message.split('\n')[0] : e}`))
        .finally(() => {
          overComing.delete(tid);
          hotAnew();
        });
    },
    compiling: (): boolean => overComing.size > 0,

    primeGlitter(): Promise<void> {
      if (glitterPrimed) return glitterPrimed;
      const entry = glitterProgramEntry();
      const k = kit as GLKit & { programAsync?: GLKit['programAsync'] };
      glitterPrimed = (async () => {
        const t0 = performance.now();
        try {
          if (typeof k.programAsync === 'function') await k.programAsync(entry[0], entry[1], entry[2]);
          else {
            await sleep(0);
            kit.program(entry[0], entry[1], entry[2]);
          }
          await prime([entry]);
        } catch (e) {
          console.error(`[glue] glitter program: ${e instanceof Error ? e.message.split('\n')[0] : e}`);
        }
        glueTimings['glitter prime'] = performance.now() - t0;
      })();
      return glitterPrimed;
    },

    /**
     * Compiles every glue/tape program without blocking (GLKit.programAsync: in parallel on the
     * driver's threads with KHR_parallel_shader_compile, else one per tick), then primes them with
     * a tiny draw each. Errors are logged; the draw-time kit.program() calls report them again.
     */
    async warmUp(part?: 'first' | 'later', steps?: ProgramSteps): Promise<void> {
      const t0 = performance.now();
      if (steps) inSteps = steps;
      const isLater = steps ? LATER_IN_STEPS : LATER;
      const list = glueProgramList().filter(([n]) => !part || isLater.test(n) === (part === 'later'));
      if (part !== 'later') await warm(list);
      // (each by itself: tape can be laid as soon as its own program is there)
      else await Promise.all(list.map((entry) => {
        const make = (): Promise<void> => warm([entry]).catch(() => {});
        const made = (steps ? steps.later(entry[0], make) : make()).then(() => void later.delete(entry[0]));
        later.set(entry[0], made);
        return made;
      }));
      glueTimings['warmUp total'] = performance.now() - t0;
    },
    stillFor(project: Project | null, beside?: readonly Layer[]): Promise<void>[] {
      if (!project || !later.size) return [...later.values()];
      const { tapes, glues } = glueNeeds(project, beside);
      const names = [...[...tapes].map((k) => `glue-tape-${TAPE_KIND_ID[k] ?? 0}`), ...[...glues].map((g) => `glue-surface-${GLUE_TYPE_ID[g] ?? 0}`)];
      inSteps?.want((n) => names.includes(n));
      return [...later].filter(([n]) => names.includes(n)).map(([, made]) => made);
    },
    coming: (): ('tape' | 'glue')[] => (['tape', 'glue'] as const).filter((w) => [...later.keys()].some((n) => n.includes(w === 'tape' ? '-tape-' : '-surface-'))),

    drawGlueUnderlay(ctx: PassContext, piece: BuiltPiece, gpu: PieceGpu, layer: RenderLayer) {
      if (!gpu.glue) return;
      const type = piece.look.glue.type;
      if (!GLUE_TYPE_ID[type]) return;
      // (a piece laid onto hot glue is held by that: none of its own glue, and no smears of it beside the piece)
      if (liesOnHotGlue(ctx.layers, layer, piece, ctx.pxPerMm)) return;
      enter();
      try {
        drawGlueTex(ctx, gpu.glue, gpu.width, gpu.height, gpu.matrix, type, { wet: piece.look.glue.wet, seed: piece.seed, aging: piece.look.paper.aging, opacity: layer.layer.opacity, glitSeed: layer.layer.seed }, layer.layer.id);
      } finally {
        leave(ctx);
      }
    },

    drawPieceOverlay(ctx: PassContext, piece: BuiltPiece, gpu: PieceGpu, layer: RenderLayer) {
      const type = piece.look.glue.type;
      if (type !== 'tape-corners' && type !== 'glitter-glue' && type !== 'hot-glue') return;
      enter();
      try {
        if (type === 'tape-corners') {
          // an assembly of overlapping pieces is taped as a whole, over its top-most taped piece
          // (drawn last, so no other taped piece of it covers the tape)
          const group = assemblyOf(piece, layer);
          let top: BuiltPiece | undefined;
          for (const q of group) if (q.look.glue.type === 'tape-corners') top = q;
          const list = top === piece ? stripsFor(group, piece, ctx.pxPerMm) : [];
          // one roll per layer: all strips of a multi-piece shape use the same tape
          const feel = cornerTapeFor(ctx.style, layer.layer.seed);
          // a piece held up in the air (2.5D elevation) makes the tape drape down to the card
          const elev = Math.max(...group.map((q) => q.elevationMm));
          const step = layer.elevationMm + elev + (piece.look.paper.thicknessMm ?? piece.paper.thicknessMm);
          const reach = step > 0.7 ? step / TENT_SLOPE + 1.5 : 0;
          // the strips are laid by the hand of the piece's skill (a LADDER value, passed on: tapeHand takes the ladder), as the Tape tool's strips are (GLU-135)
          const { skill: ladder } = piece.look.cut;
          const hand = tapeHand(ladder);
          const laid: StripFrame[] = [];
          for (const s of list) {
            const spec = tapeSpec(feel.kind, s.lengthMm, s.widthMm, feel.color, feel.pattern, s.seed, piece.look.glue.lift, hand);
            let m = mat3Mul(gpu.matrix, mat3Translate(s.cx, s.cy));
            m = mat3Mul(m, mat3Rotate(s.angle));
            m = mat3Mul(m, mat3Scale(ctx.pxPerMm, ctx.pxPerMm));
            drawTape(ctx, spec, m, layer.layer.opacity, reach, undefined, undefined, '', layer.layer.id);
            // strips that cross an earlier one of this assembly: the doubled film is denser (tapeSeam)
            const frame: StripFrame = { cx: s.cx, cy: s.cy, angle: s.angle, lengthMm: s.lengthMm, widthMm: s.widthMm };
            for (const under of laid) drawSeam(ctx, frame, under, spec.kind, hand.skill, m, layer.layer.opacity);
            laid.push(frame);
          }
        } else {
          const ov = overlayFor(piece, ctx.pxPerMm);
          if (ov) {
            const cell = (ov as TexEntry & { cell: number }).cell;
            const m = mat3Mul(gpu.matrix, mat3Scale(cell, cell));
            drawGlueTex(ctx, ov.tex, ov.w, ov.h, m, type, { wet: piece.look.glue.wet, seed: piece.seed, aging: piece.look.paper.aging, opacity: layer.layer.opacity, glitSeed: layer.layer.seed }, layer.layer.id);
          }
          if (type === 'hot-glue') {
            const hs = stringsFor(piece, ctx.pxPerMm);
            if (hs) {
              const m = mat3Mul(mat3Mul(gpu.matrix, mat3Translate(hs.x0, hs.y0)), mat3Scale(hs.cell, hs.cell));
              drawGlueTex(ctx, hs.tex, hs.w, hs.h, m, type, { seed: piece.seed, aging: piece.look.paper.aging, opacity: layer.layer.opacity, glitSeed: layer.layer.seed }, layer.layer.id);
            }
          }
        }
      } finally {
        leave(ctx);
      }
    },

    drawTapeLayer(ctx: PassContext, layer: TapeLayer, rl: RenderLayer, pressedTop = Infinity) {
      enter();
      try {
        const lift = layer.look.glue?.lift ?? 0.3;
        const spec = tapeSpec(layer.tape, Math.max(1, layer.lengthMm), Math.max(1, layer.widthMm), layer.color, layer.pattern, layer.seed, lift, tapeHand(layer.laid ? layer.laid.skill : effectiveDefault(ctx.project, 'skill')));
        if (layer.edgeV) spec.edge = true;
        spec.loose = tapeLoose(layer.laid); // strips laid before have none
        spec.real = tapeReal(layer.laid);
        const flat = mat3Mul(rl.layerMatrix, mat3Scale(ctx.pxPerMm, ctx.pxPerMm));
        // the hand's lay: a small turn, and now and then a pinch that sends the rest of the strip off at an angle (tapePose)
        const pose = tapePose(layer);
        const fire = fireOn(ctx, layer, rl, spec.color);
        for (const q of tapeParts(pose, spec.widthMm)) {
          const side = pose?.pinch?.side ?? 0;
          drawTape(ctx, spec, mat3Mul(flat, q.m), layer.opacity, TENT_REACH_LAYER, [q.x, q.keep, side], pressedTop, layer.id, layer.id, fire);
        }
        // (holes poked through it: it goes down with the paper round them)
        if (layer.pokes) { ctx.target.bindDrawBuffers([true, false]); withScissor(); (tapeLight ??= new TapeLight(kit)).draw(ctx, layer, rl, hexToRgb(spec.color)); }
        const m = mat3Mul(flat, tapeParts(pose, spec.widthMm)[0].m);
        // a tape strip laid across an earlier tape layer of this frame: the doubled film is denser (tapeSeam). Frames in mm of this render.
        const o = mat3Apply(m, 0, 0), ax = mat3Apply(m, 1, 0);
        const k = ctx.pxPerMm;
        const frame: StripFrame = { cx: o[0] / k, cy: o[1] / k, angle: Math.atan2(ax[1] - o[1], ax[0] - o[0]), lengthMm: spec.lengthMm, widthMm: spec.widthMm };
        const laid = tapeFrames.get(ctx) ?? [];
        for (const under of laid) drawSeam(ctx, frame, under, spec.kind, tapeHand(layer.laid ? layer.laid.skill : effectiveDefault(ctx.project, 'skill')).skill, m, layer.opacity);
        laid.push(frame);
        tapeFrames.set(ctx, laid);
      } finally {
        leave(ctx);
      }
    },

    tapeReady(layer: TapeLayer, pxPerMm: number) {
      return layer.burn && burnsAsPaper(layer) ? (tapeFire ??= new TapeFire(kit, hotAnew)).ready(layer.id, layer.burn, hexToRgb(layer.color), pxPerMm) : null;
    },

    drawGlueLayer(ctx: PassContext, layer: GlueLayer, rl: RenderLayer) {
      if (!GLUE_TYPE_ID[layer.glue] || !layer.strokes.length) return;
      enter();
      try {
        const mess = glueLayerMess(ctx, layer);
        // the hand that squeezed the beads: the layer's stored skill if it has one, else the project's default (as the tape strips do)
        const skill = layer.laid ? layer.laid.skill : effectiveDefault(ctx.project, 'skill');
        if (layer.glue === 'hot-glue') {
          // one liquid: every bead of the layer is one map, so crossing beads melt into one mass. Beads of the smears next to
          // it in the draw order that touch these melt in too (hotMerge.ts); then only the topmost of them draws.
          const mass = hotMass(ctx, layer);
          if (!mass) return;
          const { cluster, beads, slot, own } = mass;
          // (the worker is started with the first hot glue seen: warm when it is needed)
          const worker = !hotSimSyncing() && hotMapWorker();
          // While a hand holds a piece, the glue stays as it was (the same beads, the same picture): what is pressed or
          // laid over is worked out when it is let go, not at every place the piece passes. A piece that has left its
          // place is no longer on the glue, though: the map without it is asked for (off the page) and blended in.
          const at = held() ? (strokes.get(strokeSlots.get(slot) ?? '') as HotEntry | null | undefined) : undefined;
          const kept = at && at.own === own ? at : undefined;
          const gone = kept && worker ? leftPlace(kept.stood, ctx, rl) : null;
          const around = gone ? { ...ctx, layers: ctx.layers!.filter((o) => !gone.has(o.layer.id)) } : ctx;
          let e: HotEntry | null | undefined = kept, old = false, other = false;
          if (!kept || gone) {
            const sig = gone ? `${slot}|${own}|${[...gone].join()}` : '';
            const press = gone && lifted?.sig === sig ? lifted.press : hotPress(around, layer, beads, rl);
            if (gone) lifted = { sig, press };
            const target = hotTarget(press.key, own, gone ? 'lift' : hotSettleKey(layer.id));
            // (how far the blend to the map without the lifted piece has come)
            const done = gone && kept!.to === target ? kept!.step! : 0;
            if (!gone || (done < LIFT_STEPS && (done > 0 || press.key !== kept!.press))) {
              const step = gone ? done + 1 : 0, key = gone ? `${target}|${step}` : target;
              const mine = `${passNo}|${slot}`;
              e = strokes.get(key) as HotEntry | null | undefined;
              // (made while a stroke's shape was still being worked out: made again now that one has come, and always for a file)
              const stale = !!e && hotMapStale(e.gen);
              if (e === undefined || stale) {
                const prev = strokeSlots.get(slot);
                // (the same beads already on the screen: they stay until the new map is whole, rather than one painted
                // from shapes that are not all here yet, and that one is painted off the page; a file never waits)
                const before = prev !== undefined && !hotSimSyncing() ? (strokes.get(prev) as HotEntry | null | undefined) : undefined;
                const same = !!before && before.own === own;
                const from = gone ? (done ? kept!.from : kept!.plan) : undefined;
                let waiting: Promise<void> | null = null, sm: HandedMap | null = null, plan: HotPlan | undefined, made = key;
                const wait = same ? (): void => { waiting = hotSimReady(); } : undefined;
                const planFor = (end: 'from' | 'to') => planHotLayerMap(beads, ctx.pxPerMm, layer.seed, skill, press.input, { sim: 'live', owner: layer.id, end, wait, warm: warmHotMap });
                const workOf = (): MapWork | null => {
                  if (!gone) return settledHotWork(planFor, hotSettle(layer.id));
                  const to = planFor('to');
                  if (!to) return null;
                  // (not the simple glue in place of the study's while the piece is in the hand)
                  if (kept!.plan?.value.paint.sim && !to.paint.sim) { waiting = hotSlowReady(); return null; }
                  return from && step < LIFT_STEPS ? { plans: [from.value, to], blend: step / LIFT_STEPS } : { plans: [to] };
                };
                if (same && worker && !hotMapFailed(key)) {
                  // (steps of one settling are one change: the step being painted is shown, then the one wanted now)
                  const change = gone ? key : `${press.key}|${own}`;
                  const got = takeHotMap(mine, change);
                  if (got) { sm = got.map; plan = got.work.plans[got.work.plans.length - 1]; made = got.key; }
                  else {
                    if (notYet?.key === key && notYet.gen === hotSimGeneration()) waiting = notYet.why;
                    else if (!hotMapAsked(mine, change)) {
                      const work = timed('stroke map plan', workOf);
                      notYet = !work && waiting ? { key, gen: hotSimGeneration(), why: waiting } : null;
                      if (work) askHotMap(mine, key, change, work);
                    }
                    if (hotMapAsked(mine, change)) waiting = hotMapsDone();
                  }
                }
                if (!sm && !waiting) {
                  dropHotMap(mine);
                  sm = timed('stroke map', () => { const work = workOf(); plan = work?.plans[work.plans.length - 1]; return work && paintHere(work); });
                }
                if (!sm && waiting) { e = before; old = true; ctx.lack?.('the shape of the hot glue', waiting, cluster.ids); }
                else {
                  if (prev !== undefined && prev !== made) {
                    const was = strokes.get(prev);
                    if (was) freeStroke(was);
                    strokes.delete(prev);
                  }
                  { const was = strokes.get(made); if (was) freeStroke(was); }
                  strokeSlots.set(slot, made);
                  e = sm ? { tex: uploadRGBA(sm.data, sm.w, sm.h), w: sm.w, h: sm.h, cell: sm.cell, x0: sm.x0, y0: sm.y0, used: 0, dome: sm.dome ? uploadRGBA(sm.dome, sm.w, sm.h) : null, rise: sm.dome ? (sm.rise !== undefined ? sm.rise : riseBox(sm.dome, sm.w, sm.h)) : null, steps: sm.steps ? uploadSteps(sm.steps, sm.w, sm.h) : null, gen: sm.pending ? hotSimGeneration() : undefined,
                    own, press: press.key, soak: press.input.above.length && !press.input.meet?.foot ? null : soakUnder(press.input.meet, beads, ctx.pxPerMm), foot: !!press.input.meet?.foot, shade: !!press.input.meet?.shade,
                    // (a lifted piece stays noted where it was, so the draws to come still see it as lifted)
                    stood: gone ? standing(ctx, rl, kept!.stood, gone) : standing(ctx, rl), plan: plan && lean(plan), ...(gone ? { from, to: target, step } : {}) } : null;
                  strokes.set(made, e);
                  other = true;
                  // (the next step of the blend, or the one wanted by now: draw again)
                  if ((gone && step < LIFT_STEPS) || made !== key) setTimeout(() => hotArrived(cluster.ids), 30);
                }
              } else {
                if (strokeSlots.get(slot) !== key) other = true;
                strokeSlots.set(slot, key);
              }
            }
          }
          if (e) {
            if (e.gen !== undefined) ctx.lack?.('the shape of the hot glue', hotSimReady(), cluster.ids);
            if (slowShapePending([layer.id])) ctx.lack?.('the slow shape of the hot glue', hotSlowReady(), cluster.ids);
            e.used = ++serial;
            let m = mat3Mul(rl.layerMatrix, mat3Translate(e.x0, e.y0));
            m = mat3Mul(m, mat3Scale(e.cell, e.cell));
            drawGlueTex(ctx, e.tex, e.w, e.h, m, layer.glue, { wet: layer.wet, seed: layer.seed, aging: 0, opacity: layer.opacity, glitSeed: layer.seed, clear: !!layer.laid?.gel, sparse: layer.laid?.gel === 2, steps: e.steps, meet: e.soak, foot: e.foot, shade: e.shade }, layer.id);
            // (the soft rise over a piece stands where that piece was: not drawn while it is somewhere else in the hand)
            // (nor does it go while the next step is waited for: the shape shown says what lies on it)
            const rises = !!e.dome && ((!old && e !== kept) || hotPress(around, layer, beads, rl).key === e.press);
            // (the same glue with or without its rise: only where that is looks different, most often under the piece that was moved)
            if (rises !== (e.rises ?? rises) && e.rise && !other) {
              const [x0, y0, x1, y1] = e.rise, at = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => mat3Apply(m, x, y)), xs = at.map((q) => q[0]), ys = at.map((q) => q[1]);
              hotShaped(cluster.ids);
              ctx.shaped?.([layer.id], [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
            }
            e.rises = rises;
            if (rises) {
              const list = domes.get(ctx) ?? [];
              list.push({ tex: e.dome!, w: e.w, h: e.h, m, mmPerTexel: (e.cell / ctx.pxPerMm) * Math.sqrt(Math.abs(det2(lin(rl.layerMatrix)))), opacity: layer.opacity });
              domes.set(ctx, list);
            }
          }
          if (other) (hotShaped(cluster.ids), ctx.shaped?.(cluster.ids));
          evict(strokes, 256);
          return;
        }
        layer.strokes.forEach((st, i) => {
          const { key, where, ask } = strokeOf(layer, i, ctx.pxPerMm, mess, skill);
          let e = strokes.get(key);
          // the same stroke in another hand: the one that is there stays until a worker has made the new one (build/relief.ts)
          if (e === undefined && ctx.olderWillDo && ctx.lack) {
            const slot = `${layer.id}|${i}`, was = strokeSlots.get(slot), old = was?.endsWith(where) ? strokes.get(was) : undefined;
            const wait = old && (reliefWait.get(slot) ?? strokeSoon(slot, was!, key, ask));
            if (wait) {
              ctx.lack('the glue in another hand', wait, [layer.id]);
              e = old;
            }
          }
          const ahead = e === undefined ? foreseen.get(key) : undefined;
          // (it comes with the pieces that are still being cut)
          if (ahead && ahead.map === undefined && ctx.olderWillDo && ctx.lack) return ctx.lack('the glue of a card just opened', ahead.wait, [layer.id]);
          if (e === undefined) {
            foreseen.delete(key);
            // the stroke changed (mess slider, edit): free its previous map now instead of keeping up
            // to 256 stale (multi-MB) textures around until LRU eviction
            const slot = `${layer.id}|${i}`;
            const prev = strokeSlots.get(slot);
            if (prev !== undefined && prev !== key) {
              const old = strokes.get(prev);
              if (old) gl.deleteTexture(old.tex);
              strokes.delete(prev);
            }
            strokeSlots.set(slot, key);
            if (strokeSlots.size > 1024) strokeSlots.delete(strokeSlots.keys().next().value as string);
            const sm = ahead?.map !== undefined ? ahead.map : timed('stroke map', () => buildStrokeMap(...ask.args));
            e = sm ? { tex: uploadRGBA(sm.data, sm.w, sm.h), w: sm.w, h: sm.h, cell: sm.cell, x0: sm.x0, y0: sm.y0, used: 0 } : null;
            strokes.set(key, e);
          }
          if (!e) return;
          e.used = ++serial;
          let m = mat3Mul(rl.layerMatrix, mat3Translate(e.x0, e.y0));
          m = mat3Mul(m, mat3Scale(e.cell, e.cell));
          drawGlueTex(ctx, e.tex, e.w, e.h, m, layer.glue, { wet: layer.wet, film: !!layer.laid?.film, clear: !!layer.laid?.gel, sparse: layer.laid?.gel === 2, seed: hashSeed(layer.seed, i), aging: 0, opacity: layer.opacity, glitSeed: layer.seed }, layer.id);
        });
        evict(strokes, 256);
      } finally {
        leave(ctx);
      }
    },

    foresee(project: Project) {
      foreseen.clear();
      const style = getStyle(project.styleId), k = project.canvas.dpi / 25.4;
      for (const l of project.layers) {
        if (l.kind !== 'glue' || l.glue === 'hot-glue' || !GLUE_TYPE_ID[l.glue]) continue;
        const mess = glueLayerMess({ project, style }, l), skill = l.laid ? l.laid.skill : effectiveDefault(project, 'skill');
        l.strokes.forEach((_, i) => {
          const { key, ask } = strokeOf(l, i, k, mess, skill), made = strokes.has(key) ? null : reliefSoon(ask);
          if (!made) return;
          const it: { wait: Promise<void>; map?: StrokeMap | null } = { wait: made.then((r) => {
            // (not made there after all: at the picture that needs it)
            if (r?.what === 'stroke') it.map = r.map;
            else foreseen.delete(key);
            hotArrived();
          }) };
          foreseen.set(key, it);
        });
      }
    },

    hotHeldBack: (ctx) => (ctx.layers ?? []).flatMap((rl) => {
      const l = rl.layer, mass = l.kind === 'glue' && l.glue === 'hot-glue' && l.strokes.length ? hotMass(ctx, l) : null;
      if (!mass) return [];
      const shows = strokeSlots.get(mass.slot);
      return shows === hotTarget(hotPress(ctx, l as GlueLayer, mass.beads, rl).key, mass.own, hotSettleKey(l.id)) ? [] : mass.cluster.ids;
    }),

    hasGlueDomes: (ctx: PassContext) => domes.has(ctx),

    tapeSoFar: (ctx: PassContext) => [...(tapeFrames.get(ctx) ?? [])],
    tapeFrom: (ctx: PassContext, laid: unknown) => void tapeFrames.set(ctx, [...(laid as StripFrame[])]),

    drawGlueDomes(ctx: PassContext) {
      const list = domes.get(ctx);
      if (!list) return;
      domes.delete(ctx);
      enter();
      try {
        // multiply blend around 1 (result = 2 * source * destination): slopes facing the light brighten, the others darken
        gl.blendFunc(gl.DST_COLOR, gl.SRC_COLOR);
        const p = kit.program('glue-dome', GLUE_VS, DOME_FS);
        for (const d of list) {
          p.use()
            .mat3('u_view', ctx.view)
            .mat3('u_mat', d.m)
            .f('u_size', d.w, d.h)
            .tex('u_map', d.tex)
            .f('u_mmPerTexel', d.mmPerTexel)
            .f('u_opacity', d.opacity);
          setMat2(p, 'u_rot', normRot(lin(d.m)));
          setLight(p, ctx);
          kit.drawQuad();
        }
      } finally {
        leave(ctx);
      }
    },

    drawGlitterLayer(ctx: PassContext, layer: GlitterLayer, rl: RenderLayer) {
      enter();
      try {
        glitter.draw(ctx, layer, rl);
      } finally {
        leave(ctx);
      }
    },

    trim() {
      if (!scratch) return;
      gl.deleteFramebuffer(scratch.fbo);
      gl.deleteTexture(scratch.tex);
      scratch = null;
    },

    dispose() {
      glitter.dispose();
      tapeLight?.dispose();
      tapeFire?.dispose();
      for (const e of overlays.values()) if (e) gl.deleteTexture(e.tex);
      for (const e of strokes.values()) if (e) freeStroke(e);
      for (const e of profiles.values()) gl.deleteTexture(e.tex);
      profiles.clear();
      for (const e of hotStrs.values()) if (e) gl.deleteTexture(e.tex);
      overlays.clear();
      strokes.clear();
      hotStrs.clear();
      strokeSlots.clear();
      foreseen.clear();
      strips.clear();
      assemblies.clear();
      if (scratch) {
        gl.deleteFramebuffer(scratch.fbo);
        gl.deleteTexture(scratch.tex);
        scratch = null;
      }
      if (scratchH) {
        gl.deleteFramebuffer(scratchH.fbo);
        gl.deleteTexture(scratchH.tex);
        scratchH = null;
      }
      if (dummyHeight) gl.deleteTexture(dummyHeight);
      dummyHeight = null;
      if (tentTex) {
        for (const t of tentTex) {
          gl.deleteFramebuffer(t.fbo);
          gl.deleteTexture(t.tex);
        }
        tentTex = null;
      }
    },
  };
}

/** Was all of this hot glue laid since it goes over pieces (GlueLayer.laid.over)? What was saved before keeps its look. */
export const laidOver = (layer: GlueLayer, beads: readonly HotStroke[]): boolean => (beads.length ? beads.every((s) => s.over ?? layer.laid?.over === 1) : layer.laid?.over === 1);

/** And since a piece laid on it is pressed onto it over the edges too (GlueLayer.laid.bridge)? */
export const bridges = (layer: GlueLayer, beads: readonly HotStroke[]): boolean => (beads.length ? beads.every((s) => s.bridge ?? layer.laid?.bridge === 1) : layer.laid?.bridge === 1);

/** And since its foot goes by the paper everywhere (GlueLayer.laid.foot)? */
export const footPaper = (layer: GlueLayer, beads: readonly HotStroke[]): boolean => (beads.length ? beads.every((s) => s.foot ?? layer.laid?.foot === 1) : layer.laid?.foot === 1);

/** And since it throws a soft shadow (GlueLayer.laid.shade)? */
export const castsShade = (layer: GlueLayer, beads: readonly HotStroke[]): boolean => (beads.length ? beads.every((s) => s.shade ?? layer.laid?.shade === 1) : layer.laid?.shade === 1);

/** How much the paper under these beads drinks, on average; null: glue that does not take up its paper. */
function soakUnder(on: MeetOn | undefined, beads: readonly HotStroke[], pxPerMm: number): number | null {
  if (!on) return null;
  let sum = 0, n = 0;
  for (const s of beads) for (const [x, y] of s.points) { sum += meetAt(on, x / pxPerMm, y / pxPerMm).soak; n++; }
  return n ? sum / n : on.base.soak;
}

/** Was all of this hot glue laid since it takes up its paper (GlueLayer.laid.meet)? What was saved before keeps its look. */
export const meetsPaper = (layer: GlueLayer, beads: readonly HotStroke[]): boolean => (beads.length ? beads.every((s) => s.meet ?? layer.laid?.meet === 1) : layer.laid?.meet === 1);

/**
 * The pieces above and below a hot-glue layer (in the draw order) that its beads reach, as rings in the layer's local mm.
 * `key` changes when any of them moves or is pressed differently.
 */
export function hotPress(ctx: Pick<PassContext, 'layers' | 'pxPerMm'> & { project?: PassContext['project'] }, layer: GlueLayer, beads: readonly HotStroke[], rl: RenderLayer): { input: PressInput; key: string } {
  const input: PressInput = { above: [], below: [] };
  // (glue that takes up its paper: the card's, and each piece's under it)
  const meet: MeetOn | null = ctx.project && meetsPaper(layer, beads) ? { base: meetOf(getPaperType(ctx.project.background.paper.type)), pieces: [], ...(footPaper(layer, beads) ? { foot: true as const, ...(castsShade(layer, beads) ? { shade: true as const } : {}) } : {}) } : null;
  if (meet) input.meet = meet;
  const at = ctx.layers?.indexOf(rl) ?? -1;
  if (at < 0) return { input, key: meet ? `m${meetKey(meet)}` : '' };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of beads.length ? beads : layer.strokes)
    for (const [x, y] of s.points) {
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
  const pad = 12 * ctx.pxPerMm;
  const box = { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
  const inv = mat3Invert(rl.layerMatrix);
  let key = '';
  ctx.layers!.forEach((other, i) => {
    const built = other.built;
    if (!built || i === at) return;
    const toLocal = mat3Mul(inv, other.layerMatrix);
    built.pieces.forEach((piece, n) => {
      const g = layerFootprints({ ...built, pieces: [piece] }, toLocal)[0];
      if (!g || !boxesOverlap(g.box, box)) return;
      const rings = g.rings.map((r) => r.map(([x, y]) => [x / ctx.pxPerMm, y / ctx.pxPerMm] as [number, number]));
      const pressing = effectivePressing(piece.look);
      // (a piece on foam pads stands about 1.5 mm higher than its paper)
      const foam = piece.look.glue.type === 'foam-pads' ? 1.5 : 0;
      const mm = other.elevationMm + piece.elevationMm + foam + (piece.look.paper.thicknessMm ?? piece.paper.thicknessMm);
      const thick = piece.look.paper.thicknessMm ?? piece.paper.thicknessMm;
      (i > at ? input.above : input.below).push({ rings, pressing, mm, thick, raise: other.elevationMm + piece.elevationMm, ...(meet?.foot && i > at ? { meet: meetOf(getPaperType(piece.look.paper.type)) } : {}) });
      if (meet && i < at) meet.pieces.push({ rings, meet: meetOf(getPaperType(piece.look.paper.type)) });
      key += `${i > at ? 'a' : 'b'}${built.version}.${n}.${pressing.toFixed(2)}.${mm.toFixed(2)}.${placeKey(toLocal)};`;
    });
  });
  // (glue laid before it went over edges keeps the look it was saved with)
  if (input.below.length && laidOver(layer, beads)) {
    input.over = true;
    key += 'o';
    if (bridges(layer, beads)) { input.bridge = true; key += 'b'; }
  }
  if (meet) key += `m${meetKey(meet)}`;
  return { input, key };
}

/** The soft rise of paper over the glue under it, as a lighting factor around 0.5 (blended 2 * source * destination). */
const DOME_FS = `#version 300 es
precision highp float;
in vec2 v_tex;
uniform sampler2D u_map;
uniform vec2 u_size;
uniform float u_mmPerTexel, u_opacity;
uniform mat2 u_rot;
uniform vec3 u_L;
out vec4 o;
void main() {
  vec2 t = 2.0 / u_size;
  float gx = texture(u_map, v_tex / u_size + vec2(t.x, 0.0)).r - texture(u_map, v_tex / u_size - vec2(t.x, 0.0)).r;
  float gy = texture(u_map, v_tex / u_size + vec2(0.0, t.y)).r - texture(u_map, v_tex / u_size - vec2(0.0, t.y)).r;
  vec2 g = u_rot * (vec2(gx, gy) * 2.4 / (4.0 * u_mmPerTexel));
  float k = clamp(-dot(g, u_L.xy) / max(u_L.z, 0.35) * 0.32, -0.12, 0.11) * u_opacity;
  o = vec4(vec3(0.5 * (1.0 + k)), 0.5);
}`;

/**
 * Mess of a glue brush layer: its look override, else the project style's (0.5 if unknown).
 * Quantised to 0.05: dragging the mess slider rebuilds each stroke map at most 20 times.
 */
export function glueLayerMess(ctx: Pick<PassContext, 'project' | 'style'>, layer: GlueLayer): number {
  try {
    const m = resolveLook(ctx.project, layer, ctx.style)?.glue?.mess;
    return typeof m === 'number' && Number.isFinite(m) ? Math.round(Math.max(0, Math.min(1, m)) * 20) / 20 : 0.5;
  } catch {
    return 0.5;
  }
}

/** Integer bounds [floor x0, floor y0, ceil x1, ceil y1] of a ring set (glueMap.ringBounds rule). */
function ringBoundsPx(rings: readonly (readonly [number, number])[][]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings)
    for (const [x, y] of r) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  return [Math.floor(x0), Math.floor(y0), Math.ceil(x1), Math.ceil(y1)];
}

function hashPoints(pts: [number, number][]): string {
  let h = 2166136261 >>> 0;
  for (const [x, y] of pts) {
    h ^= Math.round(x * 16);
    h = Math.imul(h, 16777619) >>> 0;
    h ^= Math.round(y * 16);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return `${pts.length}:${h.toString(36)}`;
}
