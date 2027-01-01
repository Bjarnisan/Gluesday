/**
 * Edge fibres (the loose paper fibres and fuzz that stick out of every cut and torn edge): the pure half of
 * docs/EDGE_FIBRES.md sections 3 to 9. No GL, no DOM. Lane F0 owns this file; lane F1 interpolates the GLSL text into the
 * piece shader (render/shaders/paper.ts `edgeHairs` replaces `tornFibres`) and unit-tests that text against the functions here.
 *
 * What it is: a SHADER-SIDE, analytic hair field. Hair roots are hashed on the 2-D cell of the edge foot (piece-local
 * millimetres, the piece seed, the class), each hair a thin curved, tapered capsule that leans a little from the outward normal.
 * Two classes share one loop body: S (short, dense fuzz) and L (long hairs, with tuft zones). A pixel visits the 3 x 3 cells
 * around its edge foot and keeps the hairs whose root lies within C / 2 of the edge line (the band rule, efBand: fix of D1). Everything is physical
 * millimetres, so a hair is the same at every zoom, dpi, export tile, frame origin, rotation and mirror: the footprint of a pixel
 * only widens the stroke (area preserving), it never moves or re-rolls a hair.
 *
 * Mirror rule: every formula the shader runs is written ONCE here, as a TS function and as GLSL text built from the same
 * constants (EDGE_FIBRE_GLSL_CONSTANTS). The scalar helpers (ef*) are float-only GLSL, so the unit tests interpret that text as JS
 * and compare it with the TS functions; the loop (edgeHairs) uses the app's hash42 / hash12 (render/shaders/common.ts NOISE),
 * which hash42() / hash12() below mirror bit for bit (the 16-bit halves are rounded to float32 as the GPU does).
 * Starting values: lane F3 calibrates them against the REAL bands (section 11.2 G1); the numbers here are the design's.
 */
import type { CaptureSettings, CutToolId, Finish, PaperTypeId, RenderVariant, TapeKind } from '../model/types';
import { getPaperType } from '../model/papers';
import { getPaperGrain } from '../model/grain';
import { anisotropyOf, fuzzOf } from '../cut/scale';

// ---------------------------------------------------------------------------------------------------------- constants
/** The setting's range and step (the Paper section slider). */
export const EDGE_FIBRES_MAX = 2;
export const EDGE_FIBRES_STEP = 0.05;
/** The farthest a hair may reach from the edge (mm): the quad margin and the export apron stay below it (3.5 mm). */
export const EF_REACH_MAX_MM = 2.7;
/** Reach beyond the longest hair of the row (mm): the capsule's tip taper and the anti-aliasing ramp. */
export const EF_REACH_PAD_MM = 0.15;
/** Capsule width floor in pixels: a hair thinner than 0.8 px is drawn 0.8 px wide and correspondingly fainter (area preserving). */
export const EF_PIXW = 0.8;
/**
 * The visibility floor (owner answer fibres-default-zoom "a little bolder", docs/EDGE_FIBRES.md 13.1 and 14): at the normal view
 * every hair counts as at least EF_FLOORW pixels wide (about 0.4 px) and is never fainter than EF_FLOOR_OP (about 0.15) before the
 * tool's opacity. The floor is a weight that fades with the pixel size: 1 for a pixel of EF_FLOOR_FULL_MM or larger (zoom 2 of the
 * 300 dpi frame and below), 0 from EF_FLOOR_ZERO_MM down (zoom 4 and up), so a zoomed view is as honest as before and a hair is the
 * same hair at every zoom (only its brightness at the small zooms differs, as the area-preserving law already did).
 */
export const EF_FLOORW = 0.4;
export const EF_FLOOR_OP = 0.15;
export const EF_FLOOR_FULL_MM = 0.0423;
export const EF_FLOOR_ZERO_MM = 0.0212;
/** The cell must hold a leaning hair: C >= cap * (sin(maxAng) + EF_CAPS) / EF_CAPK (detail.ts used the same guard). */
export const EF_CAPK = 0.95;
export const EF_CAPS = 0.25;
/**
 * Length law exponent: len = Lmed * exp(EF_LENEXP * (u1 + u2 + u3 - 1.5)), clamped to [lenMin, lenMax]. The design said 1.5; section 1.2
 * asks the build to narrow the spread to fit the REAL median of the long hairs (G1: 0.25 to 0.55 mm; 1.5 gave 0.62 on torn printer), so
 * F0 starts at 1.0 (0.52).
 */
export const EF_LENEXP = 1.0;
/** The capsule profile: solid core 0.4 width, soft shoulder 0.9 width, tip fade from 0.7 of the length. */
export const EF_WCORE = 0.4;
export const EF_WSOFT = 0.9;
/** Curl: the largest sideways excursion of a hair as a share of its length (short fuzz, long hairs: the long ones are tangled). */
export const EF_BEND_S = 0.25;
export const EF_BEND_L = 0.5;
/** The long class's cell must hold the curl too (EF_CAPS_L replaces EF_CAPS there); long hairs are finer than the fuzz (x width). */
export const EF_CAPS_L = 0.5;
export const EF_LONGW = 0.65;
/**
 * A long hair is one fine fibre against the dense fuzz at its foot: it draws at this share of the fuzz's strength (22 Dec, against the
 * real torn sheet references/03 white-core__black-paper-jagged-tear-white-fibres: at full strength they read as drawn eyelashes).
 */
export const EF_LONGOP = 0.6;
/** Regions (mm): the lean of a hair is mostly its own, partly its region's (tufts lean the same way); the density clumps by region. */
export const EF_REG_MM = 0.5;
export const EF_REG_CLS = 4;
export const EF_REG_LEAN = 0.4;
export const EF_CLUMP0 = 0.6;
export const EF_CLUMP1 = 0.8;
export const EF_TIP0 = 0.7;
/** Hash domain: x = cell.x + seed * EF_SEEDK, y = cell.y + EF_KEY_Y0 + class * EF_CLS + seed * EF_SEEDY (all exact in float32). */
export const EF_SEEDK = 1013;
export const EF_SEEDY = 7;
export const EF_CLS = 100003;
export const EF_KEY_Y0 = 91;
/** Derived draws of a cell's one hash: sub-hair j >= 1 and the second draw h2 (the shipped "hair1" form of detail.ts). */
export const EF_J0 = 23.17;
export const EF_J1 = 9.3;
export const EF_J2 = 7.31;
export const EF_J3 = 0.113;
export const EF_H2A = 37.31;
export const EF_H2B = 11.77;
/** Tuft zones: cell of the zone hash (mm), the weakest zone strength, the length gain at full strength. */
export const EF_ZONE_MM = 8;
export const EF_ZONE_U0 = 0.35;
export const EF_ZONE_LEN = 0.6;
/** Zone class index in the hash key (S = 0, L = 1, zones = 2). */
export const EF_ZONE_CLS = 2;
/**
 * Across the grain the fringe is longer: x (1 + k * across). On a tear k = the paper's fringeFactor - 1 (model/grain.ts); a blade
 * cuts most fibres short, so there k = EF_GRAIN_K, and only on papers with anisotropy >= EF_GRAIN_MIN (efGrainK).
 */
export const EF_GRAIN_K = 0.5;
export const EF_GRAIN_MIN = 0.8;
/** Rim micro-roughness: two octaves of 2-D value noise (wavelengths in mm) and their weights. */
export const EF_RIM_L1 = 0.17;
export const EF_RIM_L2 = 0.06;
export const EF_RIM_W1 = 0.65;
export const EF_RIM_W2 = 0.35;
/** Inside band: the hashed modulation of the core band width (x 0.6 .. 1.4 by a noise of this wavelength, mm). */
export const EF_BAND_MOD: readonly [number, number] = [0.6, 1.4];
export const EF_BAND_MOD_MM = 0.3;
/** Capture-variant trims (only while capture.mode === 'render'): clay a little cleaner, early 3D none. Studio is 1. */
export const EF_VARIANT_TRIM: Readonly<Record<RenderVariant, number>> = { studio: 1, clay: 0.3, early3d: 0 };
/** Below this strength the whole term is skipped (the shader's `u_efK = 0` branch). */
export const EF_ON_MIN = 0.001;
/** Candidate cells along the tangent: k = -1, 0, 1 (a leaning hair stays within three cells). */
export const EF_CELLS = 3;
/** Hairs per cell: at most this many (a class's n is 1 to 3). */
export const EF_MAX_PER_CELL = 3;

const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
const clamp01 = (v: number) => clamp(v, 0, 1);

// -------------------------------------------------------------------------------------------------- the hash (GPU mirror)
const mulU = (a: number, b: number): number => Math.imul(a, b) >>> 0;
const F32_65535 = Math.fround(1 / 65535);
const F32_HASH12 = Math.fround(2.3283064e-10);

/** render/shaders/common.ts `uhash2`. */
function uhash2(x: number, y: number): number {
  let h = (mulU(x, 0x8da6b343) ^ mulU(y, 0xd8163841)) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  h = mulU(h, 0x7feb352d);
  h = (h ^ (h >>> 15)) >>> 0;
  h = mulU(h, 0x846ca68b);
  h = (h ^ (h >>> 16)) >>> 0;
  return h;
}
/** `cellU(p)`: uvec2(ivec2(floor(p)) + ivec2(1048576)). */
const cellU = (v: number): number => (Math.floor(v) + 1048576) >>> 0;

/** `hash42(p)`: four uniform draws in [0, 1], the 16-bit halves rounded to float32 as the GPU does. */
export function hash42(px: number, py: number): [number, number, number, number] {
  const h = uhash2(cellU(px), cellU(py));
  let g = (mulU(h, 0x9e3779b9) + 0x7f4a7c15) >>> 0;
  g = (g ^ (g >>> 15)) >>> 0;
  g = mulU(g, 0x2c1b3c6d);
  g = (g ^ (g >>> 12)) >>> 0;
  g = mulU(g, 0x297a2d39);
  g = (g ^ (g >>> 15)) >>> 0;
  const f = (v: number) => Math.fround(v * F32_65535);
  return [f(h & 0xffff), f(h >>> 16), f(g & 0xffff), f(g >>> 16)];
}
/** `hash12(p)`: one uniform draw in [0, 1). */
export function hash12(px: number, py: number): number {
  // GLSL `float(uint)` rounds the 32-bit hash to float32 BEFORE the multiply (above 2^24 that is not exact): mirror both roundings
  return Math.fround(Math.fround(uhash2(cellU(px), cellU(py))) * F32_HASH12);
}

const fract = (v: number) => v - Math.floor(v);

// ------------------------------------------------------------------------------------------------------ scalar laws (TS)
/** Hash key of a cell for a class (0 = S, 1 = L, 2 = zones) and a piece seed. */
export const efKeyX = (cx: number, seed: number): number => cx + seed * EF_SEEDK;
export const efKeyY = (cy: number, cls: number, seed: number): number => cy + EF_KEY_Y0 + cls * EF_CLS + seed * EF_SEEDY;
/** The lean from the outward normal: uniform on +-maxAng (REAL torn paper: 60 % within 20 degrees at maxAng 0.5). */
export const efLean = (u: number, zl: number, maxAng: number): number => ((1 - EF_REG_LEAN) * (2 * u - 1) + EF_REG_LEAN * (2 * zl - 1)) * maxAng;
/** Density gain of a region (mean 1): the fuzz clumps a little, it is not a comb. */
export const efClump = (zc: number): number => EF_CLUMP0 + EF_CLUMP1 * zc;
/** Hair length: log-normal-like (the sum of three uniforms), clamped. `mul` is the zone and grain gain. */
export const efLen = (lmed: number, lmin: number, lmax: number, mul: number, u1: number, u2: number, u3: number): number =>
  clamp(lmed * mul * Math.exp(EF_LENEXP * (u1 + u2 + u3 - 1.5)), lmin, lmax);
/**
 * Band rule (fix of defect D1, 19 Dec): a hair belongs to the edge point when its root lies inside the band of width C centred on
 * the edge line (|dot(root - foot, nOut)| <= C / 2). The expected number of roots in a band of width C and length ell is
 * ell * C * (n p / C^2) = ell * n p / C for ANY line offset and ANY angle (the roots are uniform in their cells), so the density per
 * mm of edge is orientation and offset free. The old rule (visit the three cells along the tangent, divide by |tx| + |ty|) only
 * corrected the mean over offsets: an edge through cell corners visited half the cells and carried half the hairs.
 */
export const efBand = (b: number, C: number): boolean => Math.abs(b) <= 0.5 * C;
/** Probability threshold of a hair (the draw hj.w must be <= it). */
export const efThr = (p: number, zm: number): number => Math.min(1, p * zm);
/** Length gain across the grain, from the tangent (tx, ty), the grain direction (gx, gy) (piece mm, unit) and the gain k straight across (efGrainK). */
export const efGrain = (tx: number, ty: number, gx: number, gy: number, k: number): number => {
  const across = Math.abs(ty * gx - tx * gy);
  return 1 + k * across;
};
/** The gain `k` of efGrain for a tool on a paper. */
export const efGrainK = (tool: EdgeFibreTool, paper: PaperTypeId): number =>
  tool === 'torn' || tool === 'deckle' ? getPaperGrain(paper).fringeFactor - 1 : anisotropyOf(paper) >= EF_GRAIN_MIN ? EF_GRAIN_K : 0;
/** Zone strength 0..1 from the zone draw `zh` (hash12 of the 8 mm zone cell of the root): 0 outside a zone. */
export const efZoneU = (zh: number, rate: number): number => (zh < rate ? EF_ZONE_U0 + ((1 - EF_ZONE_U0) * zh) / Math.max(rate, 1e-4) : 0);
/** Probability gain of a zone of strength u: 1 + (mult - 1) u (mult 3 = three times the long hairs at full strength). */
export const efZoneP = (u: number, mult: number): number => 1 + (mult - 1) * u;
export const efZoneLen = (u: number): number => 1 + EF_ZONE_LEN * u;
const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** The weight of the visibility floor at a pixel of `pixMm` mm: 1 at EF_FLOOR_FULL_MM and larger, 0 at EF_FLOOR_ZERO_MM and smaller. */
export const efFloor = (pixMm: number): number => smoothstep(EF_FLOOR_ZERO_MM, EF_FLOOR_FULL_MM, pixMm);
/**
 * Coverage of ONE hair at the pixel: (rx, ry) = (distance along the edge from the root's projection, distance outside the edge)
 * in mm; len, lean a, curl draw bw (0..1), width W and the TRUE pixel footprint pixMm. Area preserving: a hair thinner or shorter
 * than 0.8 px is drawn 0.8 px wide and correspondingly fainter. Returns 0..1 (the opacity of the tool is applied by the caller).
 */
export function efCapsule(rx: number, ry: number, len: number, a: number, bw: number, W: number, pixMm: number, bend: number = EF_BEND_S, lref: number = len): number {
  const wE = Math.max(W, EF_PIXW * pixMm);
  const lenE = Math.max(len, wE);
  const fl = efFloor(pixMm);
  // (the visibility floor: the hair counts as at least EF_FLOORW px wide, and is at least EF_FLOOR_OP strong, while fl > 0)
  const amp = Math.max((Math.max(W, EF_FLOORW * pixMm * fl) / wE) * (len / lenE), EF_FLOOR_OP * fl);
  const ux = Math.sin(a);
  const uy = Math.cos(a);
  const t = clamp(rx * ux + ry * uy, 0, lenE);
  const tn = t / lenE;
  // curl: a one-sided bend (0.7) plus a slow S wave (0.3, its own draw from bw), at most `bend` x the length sideways
  // (the sign of the wave is a second draw from bw: a C or an S curl; bw = 0.5 is straight)
  const wsg = fract(bw * 13.7 + 0.31) < 0.5 ? -1 : 1;
  // (the curve is a function of the distance along the hair over lref, the class's longest hair, NOT of its own length: a shorter hair at a smaller
  // setting is the start of the same curve, so the set at 0.5 stays a subset of the set at 1)
  const lr = Math.max(lref, lenE);
  const tr = t / lr;
  const off = bend * lr * (2 * bw - 1) * (0.7 * tr * tr + 0.3 * wsg * Math.sin(Math.PI * tr));
  const qx = rx - ux * t - uy * off;
  const qy = ry - uy * t + ux * off;
  const wT = wE * (1 - 0.5 * tn);
  const s = clamp((Math.sqrt(qx * qx + qy * qy) - EF_WCORE * wT) / (EF_WSOFT * wT), 0, 1);
  return amp * (1 - s * s * (3 - 2 * s)) * (1 - smoothstep(EF_TIP0, 1, tn));
}

// -------------------------------------------------------------------------------------------------------------- tables
/** The tools an edge can be made with (a cut tool, or `clean` = the card's own guillotine edge). */
export type EdgeFibreTool = CutToolId | 'clean';
export const EDGE_FIBRE_TOOLS: readonly EdgeFibreTool[] = ['torn', 'deckle', 'scissors', 'pinking', 'knife', 'clean', 'burned', 'laser', 'folded'];

/** Class S: probability per hair at setting 1 on printer at `fibreK` 1, hairs per cell, cell mm, median / min / max length (mm). */
export interface ClassS {
  p: number;
  n: number;
  C: number;
  lenMed: number;
  lenMin: number;
  lenMax: number;
}
/** Class L: DENSITY per mm of edge at setting 1 on printer at `fibreK` 1 (the cell grows with the lean and the curl, so a per-cell probability would thin the hairs out); median and cap (mm) from the paper's fibre length L. */
export interface ClassL {
  p: number;
  med: (L: number) => number;
  cap: (L: number) => number;
}
export interface ToolRow {
  S: ClassS | null;
  L: ClassL | null;
  /** Hair width (mm), largest lean from the outward normal (rad), opacity at full coverage. */
  W: number;
  maxAng: number;
  opacity: number;
  /** Tuft zones: share of the edge in a zone at `fibreK` 1, and the long-hair gain at full strength. */
  zoneRate: number;
  zoneMult: number;
  /** NEW rim roughness amplitude (mm): the displacement of the cut line itself (torn and deckle keep their existing geometry: 0). */
  rimMm: number;
  /** Inside lightening of the rim: fraction and width (mm). */
  bandFrac: number;
  bandMm: number;
  /** Colour of the hairs: the sheet's core, or ash grey for burned flakes. */
  colour: 'core' | 'ash';
  /** How a dull blade scales the row (section 6): the weight of the dull term of `fibreK`; 'tear' = physics, 'fixed' = 1. */
  dullK: number | 'tear' | 'fixed';
}

const L_TORN: ClassL = { p: 0.4, med: (L) => L / 2.3, cap: (L) => Math.min(2.2, Math.max(0.3, L)) };
const L_DECKLE: ClassL = { p: 0.32, med: (L) => L / 1.8, cap: (L) => Math.min(2.2, 1.2 * L) };
const L_SCISSORS: ClassL = { p: 0.2, med: (L) => 0.06 + 0.04 * L, cap: (L) => 0.25 + 0.25 * L };
const L_KNIFE: ClassL = { p: 0.2, med: (L) => 0.04 + 0.03 * L, cap: (L) => 0.15 + 0.15 * L };

/**
 * Per tool (section 5.2): base values at a reference blade (`fibreK` 1), printer paper, setting 1.
 * Deviation from the table (F1 test of 3.2, the cell must hold a leaning hair): deckle class S uses C 0.26 and p 0.78 (the design
 * said C 0.2 and p 0.6 with lengths to 0.3 mm, which a 0.2 mm cell cannot hold at maxAng 0.6); the density 0.78 x 3 / 0.26 = 9 per
 * mm is the design's 0.6 x 3 / 0.2. 22 Dec: deckle S is 0.86 x 3 / 0.256 = 10 per mm (p leaves room for the slider above 1), longer and stronger, and the long class is
 * about a third as dense: fitted to a real tear (0.13 to 0.27 hairs of 0.5 mm or more per mm of edge). Burned flakes use p 0.22 (the design said 0.3, 2.4 per mm; its own gate G1 wants 0.5 to 2).
 */
export const TOOL_ROWS: Readonly<Record<EdgeFibreTool, ToolRow>> = {
  torn: {
    // (12.6 per mm: many short fibres on both edges of the core band; the few long ones are class L)
    S: { p: 0.86, n: 3, C: 0.205, lenMed: 0.145, lenMin: 0.05, lenMax: 0.2 }, L: L_TORN,
    W: 0.02, maxAng: 0.8, opacity: 1, zoneRate: 0.35, zoneMult: 3, rimMm: 0, bandFrac: 0, bandMm: 0, colour: 'core', dullK: 'tear',
  },
  deckle: {
    S: { p: 0.86, n: 3, C: 0.256, lenMed: 0.14, lenMin: 0.05, lenMax: 0.25 }, L: L_DECKLE,
    W: 0.02, maxAng: 0.8, opacity: 0.8, zoneRate: 0.4, zoneMult: 3, rimMm: 0, bandFrac: 0, bandMm: 0, colour: 'core', dullK: 0.5,
  },
  scissors: {
    S: { p: 0.6, n: 2, C: 0.16, lenMed: 0.08, lenMin: 0.03, lenMax: 0.15 }, L: L_SCISSORS,
    W: 0.014, maxAng: 0.8, opacity: 0.65, zoneRate: 0.12, zoneMult: 4, rimMm: 0.012, bandFrac: 0.08, bandMm: 0.1, colour: 'core', dullK: 1,
  },
  pinking: {
    S: { p: 0.7, n: 2, C: 0.16, lenMed: 0.08, lenMin: 0.03, lenMax: 0.15 }, L: L_SCISSORS,
    W: 0.014, maxAng: 0.8, opacity: 0.65, zoneRate: 0.15, zoneMult: 4, rimMm: 0.015, bandFrac: 0.08, bandMm: 0.1, colour: 'core', dullK: 1,
  },
  knife: {
    S: { p: 0.42, n: 2, C: 0.14, lenMed: 0.065, lenMin: 0.03, lenMax: 0.1 }, L: L_KNIFE,
    W: 0.012, maxAng: 0.7, opacity: 0.6, zoneRate: 0.05, zoneMult: 3, rimMm: 0.006, bandFrac: 0.05, bandMm: 0.05, colour: 'core', dullK: 0.6,
  },
  clean: {
    S: { p: 0.25, n: 2, C: 0.14, lenMed: 0.035, lenMin: 0.02, lenMax: 0.06 }, L: null,
    W: 0.01, maxAng: 0.7, opacity: 0.4, zoneRate: 0, zoneMult: 1, rimMm: 0.004, bandFrac: 0.03, bandMm: 0.05, colour: 'core', dullK: 0.2,
  },
  burned: {
    S: { p: 0.22, n: 2, C: 0.25, lenMed: 0.07, lenMin: 0.03, lenMax: 0.15 }, L: null,
    W: 0.05, maxAng: 0.9, opacity: 0.5, zoneRate: 0, zoneMult: 1, rimMm: 0.04, bandFrac: 0, bandMm: 0, colour: 'ash', dullK: 'fixed',
  },
  laser: {
    S: null, L: null, W: 0, maxAng: 0, opacity: 0, zoneRate: 0, zoneMult: 1, rimMm: 0.004, bandFrac: 0, bandMm: 0, colour: 'core', dullK: 'fixed',
  },
  folded: {
    S: null, L: null, W: 0, maxAng: 0, opacity: 0, zoneRate: 0, zoneMult: 1, rimMm: 0, bandFrac: 0, bandMm: 0, colour: 'core', dullK: 'fixed',
  },
};
/** Felt is all loose fibres: however it is cut, a haze of them stands round it (references/39-felt; the same as three/scene3d/feltRim.ts, as near as this field can). */
const FELT_ROW: ToolRow = {
  S: { p: 0.95, n: 3, C: 0.2, lenMed: 0.11, lenMin: 0.03, lenMax: 0.189 }, L: { p: 1.3, med: () => 0.24, cap: () => 0.8 },
  W: 0.026, maxAng: 0.85, opacity: 0.8, zoneRate: 0.3, zoneMult: 1.5, rimMm: 0.03, bandFrac: 0.05, bandMm: 0.35, colour: 'core', dullK: 'fixed',
};
const rowOf = (tool: EdgeFibreTool, paper: PaperTypeId): ToolRow => (paper === 'felt' && (tool === 'scissors' || tool === 'pinking' || tool === 'knife' || tool === 'laser') ? FELT_ROW : TOOL_ROWS[tool]);
/** Ash grey of burned flakes (linear). */
export const EF_ASH_LIN = 0.3;

/** Paper length multiplier `sc` (section 5.1): construction 0.7, parchment 0.8, the rest 1. */
export const EDGE_FIBRE_LENGTH_SC: Readonly<Partial<Record<PaperTypeId, number>>> = { construction: 0.7, parchment: 0.8 };
/** Watercolour paper is made of long cotton fibres: a tear pulls longer ones out (the long class only). Washi: long as its fibres are, most of what a tear pulls out is a part of one. */
export const EDGE_FIBRE_TEAR_LENGTH: Readonly<Partial<Record<PaperTypeId, number>>> = { watercolor: 1.35, 'watercolor-smooth': 1.35, 'watercolor-rough': 1.35, washi: 0.6 };
/** Cardboard's ply fuzz raises the long cap on tears (mm). */
export const EDGE_FIBRE_TEAR_CAP_BONUS: Readonly<Partial<Record<PaperTypeId, number>>> = { cardboard: 0.6, greyboard: 0.4 };
/** Newsprint is mechanical wood pulp, hardly bonded: a tear pulls out more long fibres than from office paper. */
export const EDGE_FIBRE_LONG_K: Readonly<Partial<Record<PaperTypeId, number>>> = { newspaper: 1.5, washi: 4 };
/** Washi's fibres are not single ones but strands of bark: wide enough to be seen. */
export const EDGE_FIBRE_WIDTH: Readonly<Partial<Record<PaperTypeId, number>>> = { washi: 2 };
/** Density factor of a sticker's face (no paper fibres on vinyl, clear and foil; a paper sticker uses the printer paper row at 0.5). */
export const EDGE_FIBRE_STICKER_RHO = { paper: 0.5, vinyl: 0, clear: 0, foil: 0 } as const;

/** The paper's density factor `rho` (model/papers.ts `edgeFuzz`). */
export const edgeFuzzOf = (paper: PaperTypeId): number => getPaperType(paper).edgeFuzz;
export const edgeFibreLengthSc = (paper: PaperTypeId): number => EDGE_FIBRE_LENGTH_SC[paper] ?? 1;

// ---------------------------------------------------------------------------------------------------------- skill: fibreK
/** Blade sharpness anchors of a TORN edge's `fibreK`: a careless tear 1.15, the paper's own 1.0 at Weekend crafter, God-like 0.85. */
const TORN_K: ReadonlyArray<readonly [number, number]> = [[0.15, 1.15], [0.8, 1], [1, 0.85]];

/**
 * The blade factor of the fibres (section 6): 1 = the reference blade. Cut tools: clamp(0.5 + 2 (1 - sharpness) fuzz x dullK,
 * 0.5, 3) with the paper's dull-fuzz factor (cut/scale.ts DULL_FUZZ), weighted per tool (scissors, pinking 1; knife 0.6; deckle
 * 0.5; clean 0.2). Torn: physics (the fibres are the paper's, torn.ts:13), 1.15 at Daycare, 1.0 at Weekend crafter, 0.85 at
 * God-like. Burned, laser, folded: 1. Non-increasing in `sharpness`.
 */
export function fibreK(sharpness: number, paper: PaperTypeId | string | undefined, tool: EdgeFibreTool): number {
  const s = clamp01(Number.isFinite(sharpness) ? sharpness : 1);
  const row = TOOL_ROWS[tool];
  if (row.dullK === 'fixed') return 1;
  if (row.dullK === 'tear') {
    if (s <= TORN_K[0][0]) return TORN_K[0][1];
    for (let i = 1; i < TORN_K.length; i++) {
      const [s1, k1] = TORN_K[i];
      const [s0, k0] = TORN_K[i - 1];
      if (s <= s1) return k0 + ((k1 - k0) * (s - s0)) / (s1 - s0);
    }
    return TORN_K[TORN_K.length - 1][1];
  }
  return clamp(0.5 + 2 * (1 - s) * row.dullK * fuzzOf(paper), 0.5, 3);
}

// ---------------------------------------------------------------------------------------------------------- resolved params
/** One resolved hair class: what the shader's vec4 pair carries. p = 0 means the class is off. */
export interface HairClass {
  /** Cell (mm). */
  C: number;
  /** Probability per hair, scaled by the setting, `fibreK` and the paper, capped at 1. */
  p: number;
  /** Hairs per cell (1 to 3). */
  n: number;
  lenMed: number;
  lenMin: number;
  lenMax: number;
  /** Curl (EF_BEND_S / EF_BEND_L). */
  bend: number;
}
/** Everything the shader needs for one edge (a tool on a paper at a sharpness and a setting). */
export interface EdgeFibreParams {
  /** False when the term is skipped (setting 0, no hairs for this tool or paper). */
  on: boolean;
  tool: EdgeFibreTool;
  paper: PaperTypeId;
  /** The effective strength K (setting times the capture trim). */
  setting: number;
  fibreK: number;
  S: HairClass;
  L: HairClass;
  W: number;
  maxAng: number;
  opacity: number;
  zoneRate: number;
  zoneMult: number;
  /** Rim roughness amplitude (mm) times the setting; 0 for torn and deckle (their geometry already carries it). */
  rimMm: number;
  /** Inside band lightening (fraction, already times rho and the setting) and its width (mm). */
  bandFrac: number;
  bandMm: number;
  colour: 'core' | 'ash';
  /** Anisotropy of the paper (0..1). */
  anisotropy: number;
  /** Length gain of the fringe straight across the grain (efGrainK). */
  grainK: number;
  /** The farthest a hair reaches from the edge (mm), 0 when off. */
  reachMm: number;
}

const OFF_CLASS: HairClass = { C: 1, p: 0, n: 1, lenMed: 0, lenMin: 0, lenMax: 0, bend: 0 };

/**
 * Resolves a tool on a paper. `setting` is the effective strength (edgeFibresStrength, 0..2); `sharpness` the blade
 * (cut/scale.ts bladeSharpnessFor, later the Materials channel). Density x setting x fibreK x rho (capped at probability 1);
 * length x (0.5 + 0.5 setting) x (0.8 + 0.2 fibreK) x sc, clamped to the row's cap, so the cell (which depends on the cap
 * only) never changes with the setting and the hair set at a smaller setting is a subset of the set at a larger one.
 */
export function resolveEdgeFibres(tool: EdgeFibreTool, paper: PaperTypeId, sharpness: number, setting: number): EdgeFibreParams {
  const row = rowOf(tool, paper);
  const pt = getPaperType(paper);
  const K = clamp(Number.isFinite(setting) ? setting : 1, 0, EDGE_FIBRES_MAX);
  const rho = pt.edgeFuzz;
  const fk = row === FELT_ROW ? 1 : fibreK(sharpness, paper, tool);
  const sc = edgeFibreLengthSc(paper);
  const lenK = (0.5 + 0.5 * K) * (0.8 + 0.2 * fk) * sc;
  const densK = K * fk * rho;
  const rough = tool === 'torn' || tool === 'deckle';
  let L: HairClass = OFF_CLASS;
  if (row.L) {
    const cap = row.L.cap(pt.tearFiberMm) + (rough ? EDGE_FIBRE_TEAR_CAP_BONUS[paper] ?? 0 : 0);
    // F1 calibration: the table's `p` is the probability per cell on PRINTER paper, so the density per mm of the long class is
    // p / C(printer), and it is held across papers (x rho x fibreK x setting): a paper with a longer fibre has a larger cell (the cell
    // must hold the longest hair), which would thin the hairs out (torn watercolour: 0.3 per mm against the REAL 0.5 to 2). The
    // density is realised as n hairs per cell (1 to 3) at probability p = density C / n, so a large cell carries several.
    const cOf = (cp: number) => (cp * (Math.sin(row.maxAng) + EF_CAPS_L)) / EF_CAPK;
    const C = cOf(cap);
    const densRef = row.L.p * (rough ? EDGE_FIBRE_LONG_K[paper] ?? 1 : 1);
    const want = densRef * densK * C;
    // (n depends on the paper only, never on the setting or the blade: the hair set at a smaller setting stays a subset)
    const nL = clamp(Math.ceil((densRef * rho * C) / 0.8), 1, EF_MAX_PER_CELL);
    L = {
      C,
      p: Math.min(1, want / nL),
      n: nL,
      lenMed: Math.min(cap, row.L.med(pt.tearFiberMm) * lenK * (rough ? EDGE_FIBRE_TEAR_LENGTH[paper] ?? 1 : 1)),
      lenMin: 0,
      lenMax: cap,
      bend: EF_BEND_L,
    };
  }
  let S: HairClass = OFF_CLASS;
  if (row.S) {
    // "0.03 to min(0.25, Lcap)": the short class never outgrows the long class's cap
    const lenMax = row.L ? Math.min(row.S.lenMax, L.lenMax) : row.S.lenMax;
    S = { C: row.S.C, p: Math.min(1, row.S.p * densK), n: row.S.n, lenMed: Math.min(row.S.lenMed * lenK, lenMax), lenMin: row.S.lenMin, lenMax, bend: EF_BEND_S };
  }
  const hairs = (S.p > 0 || L.p > 0) && K > EF_ON_MIN && rho > 0;
  const reach = hairs ? Math.min(EF_REACH_MAX_MM, Math.max(S.p > 0 ? S.lenMax : 0, L.p > 0 ? L.lenMax : 0) + EF_REACH_PAD_MM) : 0;
  return {
    on: hairs || (K > EF_ON_MIN && row.rimMm > 0),
    tool,
    paper,
    setting: K,
    fibreK: fk,
    S: hairs ? S : OFF_CLASS,
    L: hairs ? L : OFF_CLASS,
    W: row.W * (rough ? EDGE_FIBRE_WIDTH[paper] ?? 1 : 1),
    maxAng: row.maxAng,
    opacity: row.opacity,
    zoneRate: Math.min(0.6, row.zoneRate * fk),
    zoneMult: row.zoneMult,
    rimMm: row.rimMm * K,
    bandFrac: row.bandFrac * rho * K,
    bandMm: row.bandMm,
    colour: row.colour,
    anisotropy: anisotropyOf(paper),
    grainK: efGrainK(tool, paper),
    reachMm: reach,
  };
}

/** Reach (mm) of the hairs of a tool on a paper at a setting: 0 when nothing grows; never above EF_REACH_MAX_MM. */
export const edgeFibreReachMm = (tool: EdgeFibreTool, paper: PaperTypeId, sharpness: number, setting: number): number =>
  resolveEdgeFibres(tool, paper, sharpness, setting).reachMm;
/** How far a dyed-through sheet's hairs are lifted toward white: less on a tear, where they would add up to a pale outline. */
export const EF_DYED_LIFT = { torn: 0.1, cut: 0.3 } as const;

/** The hair colour (linear RGB, before the rig's flat light): the sheet's core, lifted toward white for dyed-through sheets (3.5). */
export function edgeFibreColourLin(paper: PaperTypeId, tool: EdgeFibreTool): [number, number, number] {
  if (TOOL_ROWS[tool].colour === 'ash') return [EF_ASH_LIN, EF_ASH_LIN, EF_ASH_LIN];
  const pt = getPaperType(paper);
  const lin = (hex: string): [number, number, number] => {
    const v = /^#?([0-9a-f]{6})$/i.exec(hex)?.[1] ?? 'ffffff';
    return [0, 2, 4].map((i) => Math.pow(parseInt(v.slice(i, i + 2), 16) / 255, 2.2)) as [number, number, number];
  };
  const core = lin(pt.coreColor);
  if (pt.dyedThrough) return core.map((c) => c + (0.9 - c) * (tool === 'torn' ? EF_DYED_LIFT.torn : EF_DYED_LIFT.cut)) as [number, number, number];
  return core.map((c) => Math.min(1, c * 0.96)) as [number, number, number];
}

/**
 * The expected hairs per mm of a straight edge (no zones averaging beyond their mean): { short, long (>= 0.3 mm), total }.
 * Analytic: p n / C for the short class; the long class sums p (1 + (mult - 1) u) over the zone strengths. The length
 * distribution is the Irwin-Hall law of efLen, integrated numerically.
 */
export function expectedHairsPerMm(q: EdgeFibreParams, longMm = 0.3): { short: number; long: number; total: number } {
  const lenCdfAbove = (cls: HairClass, mul: number): number => {
    // P(len >= longMm): len = clamp(lmed mul exp(1.5 (s - 1.5)), lmin, lmax), s = sum of three uniforms (Irwin-Hall)
    if (cls.lenMax < longMm) return 0;
    if (cls.lenMed * mul <= 0) return 0;
    const need = Math.log(longMm / (cls.lenMed * mul)) / EF_LENEXP + 1.5; // s must exceed this
    return 1 - irwinHall3Cdf(need);
  };
  const dens = (cls: HairClass): number => (cls.p > 0 ? (cls.p * cls.n) / cls.C : 0);
  let short = dens(q.S) * 1;
  let shortLong = dens(q.S) * lenCdfAbove(q.S, 1);
  let lng = 0;
  let lngLong = 0;
  if (q.L.p > 0) {
    // outside zones, then zones at 16 strengths between EF_ZONE_U0 and 1
    const steps = 16;
    const pOut = Math.min(1, q.L.p);
    lng += (1 - q.zoneRate) * ((pOut * q.L.n) / q.L.C);
    lngLong += (1 - q.zoneRate) * ((pOut * q.L.n) / q.L.C) * lenCdfAbove(q.L, 1);
    for (let i = 0; i < steps; i++) {
      const u = EF_ZONE_U0 + ((1 - EF_ZONE_U0) * (i + 0.5)) / steps;
      const pz = Math.min(1, q.L.p * efZoneP(u, q.zoneMult));
      lng += (q.zoneRate / steps) * ((pz * q.L.n) / q.L.C);
      lngLong += (q.zoneRate / steps) * ((pz * q.L.n) / q.L.C) * lenCdfAbove(q.L, efZoneLen(u));
    }
  }
  return { short, long: shortLong + lngLong, total: short + lng };
}

/** CDF of the sum of three uniforms. */
function irwinHall3Cdf(x: number): number {
  if (x <= 0) return 0;
  if (x >= 3) return 1;
  if (x <= 1) return (x * x * x) / 6;
  if (x <= 2) return (-2 * x * x * x + 9 * x * x - 9 * x + 3) / 6;
  const y = 3 - x;
  return 1 - (y * y * y) / 6;
}

// ---------------------------------------------------------------------------------------------------- the hair reference
/** One hair that passes its probability threshold: everything the capsule needs, no pixel footprint in it. */
export interface Hair {
  /** Stable identity: class, cell, sub-hair, in piece millimetres (the same at every zoom). */
  id: string;
  cls: 0 | 1;
  cell: [number, number];
  j: number;
  /** Root (mm, piece-local). Only its projection on the edge matters to the capsule. */
  root: [number, number];
  /** Lean from the outward normal (rad), length (mm), curl draw (0..1), the probability threshold it passed and its draw. */
  a: number;
  len: number;
  bw: number;
  thr: number;
  draw: number;
  /** Zone strength 0..1 at the root (0 outside a zone). */
  zone: number;
}

/** Calls `f` for every candidate hair of the 2 x 3 cells around a pixel (hairs that FAIL the threshold included, flagged). */
function forEachHair(
  foot: readonly [number, number], tng: readonly [number, number], q: EdgeFibreParams, seed: number, lenGrain: number,
  f: (h: Hair, passes: boolean) => void,
): void {
  for (let c = 0; c < 2; c++) {
    const cls = c === 0 ? q.S : q.L;
    if (!(cls.p > 0)) continue;
    const C = cls.C;
    const fcx = Math.floor(foot[0] / C);
    const fcy = Math.floor(foot[1] / C);
    for (let k = 0; k < 9; k++) {
      const cx = fcx + (k % 3) - 1;
      const cy = fcy + Math.floor(k / 3) - 1;
      const h = hash42(efKeyX(cx, seed), efKeyY(cy, c, seed));
      for (let j = 0; j < EF_MAX_PER_CELL; j++) {
        if (!(j < cls.n)) break;
        const hj: [number, number, number, number] = j === 0
          ? h
          : [
              fract(h[2] * (EF_J0 + EF_J1 * j) + h[1] * (EF_J2 * j) + EF_J3 * j),
              fract(h[3] * (EF_J0 + EF_J1 * j) + h[0] * (EF_J2 * j) + EF_J3 * j),
              fract(h[0] * (EF_J0 + EF_J1 * j) + h[3] * (EF_J2 * j) + EF_J3 * j),
              fract(h[1] * (EF_J0 + EF_J1 * j) + h[2] * (EF_J2 * j) + EF_J3 * j),
            ];
        const h2: [number, number, number, number] = [
          fract(hj[3] * EF_H2A + hj[1] * EF_H2B + 0.5),
          fract(hj[0] * EF_H2A + hj[2] * EF_H2B + 0.5),
          fract(hj[1] * EF_H2A + hj[3] * EF_H2B + 0.5),
          fract(hj[2] * EF_H2A + hj[0] * EF_H2B + 0.5),
        ];
        const root: [number, number] = [(cx + hj[0]) * C, (cy + hj[1]) * C];
        let zu = 0;
        if (c === 1) {
          zu = efZoneU(hash12(efKeyX(Math.floor(root[0] / EF_ZONE_MM), seed), efKeyY(Math.floor(root[1] / EF_ZONE_MM), EF_ZONE_CLS, seed)), q.zoneRate);
        }
        const zr = hash42(efKeyX(Math.floor(root[0] / EF_REG_MM), seed), efKeyY(Math.floor(root[1] / EF_REG_MM), EF_REG_CLS, seed));
        const thr = efBand((root[0] - foot[0]) * tng[1] - (root[1] - foot[1]) * tng[0], C) ? efThr(cls.p, efZoneP(zu, q.zoneMult) * efClump(zr[1])) : -1;
        const hair: Hair = {
          id: `${c}:${cx},${cy}:${j}`,
          cls: c as 0 | 1,
          cell: [cx, cy],
          j,
          root,
          a: efLean(hj[2], zr[0], q.maxAng),
          len: efLen(cls.lenMed, cls.lenMin, cls.lenMax, lenGrain * (c === 1 ? efZoneLen(zu) : 1), h2[0], h2[1], h2[2]),
          bw: h2[3],
          thr,
          draw: hj[3],
          zone: zu,
        };
        f(hair, thr >= hj[3]);
      }
    }
  }
}

/** The hairs a pixel at `foot` (piece mm) on an edge with tangent `tng` considers and that pass their threshold. No pixel footprint. */
export function edgeHairsAt(foot: readonly [number, number], tng: readonly [number, number], q: EdgeFibreParams, seed: number, lenGrain = 1): Hair[] {
  const out: Hair[] = [];
  if (!q.on) return out;
  forEachHair(foot, tng, q, seed, lenGrain, (h, ok) => {
    if (ok) out.push(h);
  });
  return out;
}

/** Coverage of one hair at the pixel: the capsule of the TS reference (distance `d` outside the edge, true footprint `pixMm`). */
export function hairCoverage(h: Hair, foot: readonly [number, number], tng: readonly [number, number], d: number, q: EdgeFibreParams, pixMm: number): number {
  const rx = (foot[0] - h.root[0]) * tng[0] + (foot[1] - h.root[1]) * tng[1];
  return (h.cls === 1 ? EF_LONGOP : 1) * efCapsule(rx, d, h.len, h.a, h.bw, q.W * (h.cls === 1 ? EF_LONGW : 1), pixMm, h.cls === 1 ? q.L.bend : q.S.bend, h.cls === 1 ? q.L.lenMax : q.S.lenMax);
}

/**
 * The hair coverage at a pixel (0..1, before the tool's opacity): the TS mirror of the shader's `edgeHairs`. `foot` is the edge
 * point under the pixel in piece millimetres, `tng` the unit edge tangent (-nOut.y, nOut.x), `d` the distance OUTSIDE the edge
 * (mm, negative inside), `seed` the piece's integer seed, `pixMm` the TRUE size of a canvas pixel in mm, `lenGrain` the
 * across-the-grain length gain (`efGrain`, 1 when the paper has no grain rule).
 */
export function edgeHairCoverage(
  foot: readonly [number, number], tng: readonly [number, number], d: number, q: EdgeFibreParams, seed: number, pixMm: number, lenGrain = 1,
): number {
  if (!q.on) return 0;
  let cov = 0;
  forEachHair(foot, tng, q, seed, lenGrain, (h, ok) => {
    if (ok) {
      const c = hairCoverage(h, foot, tng, d, q, pixMm);
      cov = cov + c - cov * c; // probabilistic union: overlapping widened sub-pixel hairs keep the area (a max would lose it)
    }
  });
  return cov;
}

// ------------------------------------------------------------------------------------------------------- rim roughness
const vn2 = (x: number, y: number, seed: number): number => {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const at = (i: number, j: number) => hash12(efKeyX(i, seed), efKeyY(j, EF_ZONE_CLS + 1, seed));
  const a = at(ix, iy);
  const b = at(ix + 1, iy);
  const c = at(ix, iy + 1);
  const dd = at(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + dd) * ux * uy;
};
/**
 * The displacement (mm) of the cut line itself at the edge point `foot` (piece mm): two octaves of 2-D value noise of
 * wavelengths EF_RIM_L1 and EF_RIM_L2, in [-aR, aR], mean 0. It moves the alpha and the core band only, never the signed-distance
 * field the shadow and glue passes read. aR = ToolRow.rimMm times the setting (not the skill).
 */
export function edgeRimOffsetMm(foot: readonly [number, number], seed: number, aR: number): number {
  const n = EF_RIM_W1 * vn2(foot[0] / EF_RIM_L1, foot[1] / EF_RIM_L1, seed) + EF_RIM_W2 * vn2(foot[0] / EF_RIM_L2 + 17, foot[1] / EF_RIM_L2 + 31, seed + 1);
  return aR * (2 * n - 1);
}

// --------------------------------------------------------------------------------------------------------- the setting
/**
 * The effective strength K the renderer uses: clamp(finish.edgeFibres ?? 1, 0, 2) times the capture-variant trim. The trim applies
 * ONLY while capture.mode === 'render' (the render block, with its variant, persists in the stored capture while another mode
 * is active); with no capture (the working view's plain look) it is 1. The layer opacity is applied by the caller.
 */
export function edgeFibresStrength(finish: Pick<Finish, 'edgeFibres'>, capture?: Pick<CaptureSettings, 'mode' | 'render'> | null): number {
  const raw = finish.edgeFibres;
  const base = typeof raw === 'number' && Number.isFinite(raw) ? clamp(raw, 0, EDGE_FIBRES_MAX) : 1;
  const trim = capture && capture.mode === 'render' ? (EF_VARIANT_TRIM[capture.render.variant] ?? 1) : 1;
  return base * trim;
}

/** True when the term draws at all (the shader's `u_efK > 0` gate). */
export function edgeFibresOn(k: number): boolean {
  return k > EF_ON_MIN;
}

// ---- plain words for the slider (Paper section)
/** none below 0.05, faint below 0.6, natural up to 1.25, fuzzy above. */
export function edgeFibresWord(v: number): 'none' | 'faint' | 'natural' | 'fuzzy' {
  return v < 0.05 ? 'none' : v < 0.6 ? 'faint' : v <= 1.25 ? 'natural' : 'fuzzy';
}
/** The slider's value text: "none", "faint 0.40×", "natural 1.00×", "fuzzy 1.50×". */
export function edgeFibresText(v: number): string {
  const w = edgeFibresWord(v);
  return w === 'none' ? w : `${w} ${v.toFixed(2)}×`;
}

// ---------------------------------------------------------------------------------------------------------------- tape
/** Thickness of each tape (mm), film plus adhesive pressed (section 9.2). Clear, washi and masking from the REAL notes; electrical and duct are estimates. */
export const TAPE_THICKNESS_MM: Readonly<Record<TapeKind, number>> = { clear: 0.06, washi: 0.09, masking: 0.13, electrical: 0.15, duct: 0.2, glitter: 0.12 };
export const tapeThicknessMm = (kind: TapeKind): number => TAPE_THICKNESS_MM[kind] ?? TAPE_THICKNESS_MM.clear;

/** Hairs on the LONG edges of a tape (section 8): density per mm and length range (mm) per class; clear film and electrical vinyl have none. */
export interface TapeEdgeRow {
  S: { perMm: number; lenMin: number; lenMax: number } | null;
  L: { perMm: number; lenMed: number; lenMax: number } | null;
}
export const TAPE_EDGE_FIBRES: Readonly<Record<TapeKind, TapeEdgeRow>> = {
  // (clear: owner answer fibres-tape-edges "very faint": a sparse, short, almost transparent glint along the cut, not paper fibres)
  clear: { S: { perMm: 1, lenMin: 0.04, lenMax: 0.15 }, L: null },
  electrical: { S: null, L: null },
  masking: { S: { perMm: 3, lenMin: 0.05, lenMax: 0.3 }, L: null },
  washi: { S: { perMm: 2, lenMin: 0.1, lenMax: 0.6 }, L: { perMm: 0.8, lenMed: 0.2, lenMax: 1 } },
  duct: { S: null, L: null }, // duct tape's long sides are factory cut: threads only at torn ends
  glitter: { S: null, L: null }, // (flakes glued over the paper's own fibres, to the slit edge)
};

/**
 * How a tape's long-edge hairs look (owner answer fibres-tape-edges, docs/EDGE_FIBRES.md 14): the colour of the hair (the tape's own
 * paper colour for masking and washi; a faint white glint for clear), the width W (mm), the largest lean from the edge normal (rad),
 * the curl as a share of the length (`bend`, `bendL` for the long class) and the opacity at full coverage. Duct and electrical tape
 * have clean factory-cut sides.
 */
export interface TapeEdgeLook {
  colour: 'paper' | 'white';
  W: number;
  maxAng: number;
  bend: number;
  bendL: number;
  opacity: number;
}
export const TAPE_EDGE_LOOK: Readonly<Record<TapeKind, TapeEdgeLook | null>> = {
  clear: { colour: 'white', W: 0.01, maxAng: 0.8, bend: 0.25, bendL: 0.5, opacity: 0.12 },
  electrical: null,
  masking: { colour: 'paper', W: 0.014, maxAng: 0.8, bend: 0.25, bendL: 0.5, opacity: 0.55 },
  washi: { colour: 'paper', W: 0.012, maxAng: 0.8, bend: 0.3, bendL: 0.5, opacity: 0.55 },
  duct: null,
  glitter: null,
};
/** How far past the long edge a tape hair can reach (mm): the longest hair of the row plus the tip pad. */
export function tapeEdgeReachMm(kind: TapeKind): number {
  const r = TAPE_EDGE_FIBRES[kind];
  return Math.max(r.S ? r.S.lenMax : 0, r.L ? r.L.lenMax : 0) + EF_REACH_PAD_MM;
}

// ------------------------------------------------------------------------------------------------------------------ GLSL
const glf = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(n));

/** [GLSL name, value] of every constant the shader needs (the unit test reads them back from the shader text). */
export const EDGE_FIBRE_GLSL_CONSTANTS: ReadonlyArray<readonly [string, number]> = [
  ['EF_PIXW', EF_PIXW], ['EF_FLOORW', EF_FLOORW], ['EF_FLOOR_OP', EF_FLOOR_OP], ['EF_FLOOR_FULL_MM', EF_FLOOR_FULL_MM], ['EF_FLOOR_ZERO_MM', EF_FLOOR_ZERO_MM], ['EF_CAPK', EF_CAPK], ['EF_CAPS', EF_CAPS], ['EF_LENEXP', EF_LENEXP], ['EF_WCORE', EF_WCORE], ['EF_WSOFT', EF_WSOFT],
  ['EF_TIP0', EF_TIP0], ['EF_SEEDK', EF_SEEDK], ['EF_SEEDY', EF_SEEDY], ['EF_CLS', EF_CLS], ['EF_KEY_Y0', EF_KEY_Y0],
  ['EF_J0', EF_J0], ['EF_J1', EF_J1], ['EF_J2', EF_J2], ['EF_J3', EF_J3], ['EF_H2A', EF_H2A], ['EF_H2B', EF_H2B],
  ['EF_ZONE_MM', EF_ZONE_MM], ['EF_ZONE_U0', EF_ZONE_U0], ['EF_ZONE_LEN', EF_ZONE_LEN], ['EF_ZONE_CLS', EF_ZONE_CLS],
  ['EF_GRAIN_K', EF_GRAIN_K], ['EF_GRAIN_MIN', EF_GRAIN_MIN],
  ['EF_RIM_L1', EF_RIM_L1], ['EF_RIM_L2', EF_RIM_L2], ['EF_RIM_W1', EF_RIM_W1], ['EF_RIM_W2', EF_RIM_W2],
  ['EF_CAPS_L', EF_CAPS_L], ['EF_LONGW', EF_LONGW], ['EF_LONGOP', EF_LONGOP], ['EF_REG_MM', EF_REG_MM], ['EF_REG_CLS', EF_REG_CLS], ['EF_REG_LEAN', EF_REG_LEAN], ['EF_CLUMP0', EF_CLUMP0], ['EF_CLUMP1', EF_CLUMP1],
  ['EF_REACH_MAX', EF_REACH_MAX_MM], ['EF_REACH_PAD', EF_REACH_PAD_MM],
];

/** The float-only scalar helpers (the JS-interpretable subset: the unit test evaluates this text and compares it with the TS laws). */
export function edgeFibresScalarGlsl(): string {
  const consts = EDGE_FIBRE_GLSL_CONSTANTS.map(([n, v]) => `const float ${n} = ${glf(v)};`).join('\n');
  return `${consts}
float efKeyX(float cx, float seed) { return cx + seed * EF_SEEDK; }
float efKeyY(float cy, float cls, float seed) { return cy + EF_KEY_Y0 + cls * EF_CLS + seed * EF_SEEDY; }
float efLean(float u, float zl, float maxAng) { return ((1.0 - EF_REG_LEAN) * (2.0 * u - 1.0) + EF_REG_LEAN * (2.0 * zl - 1.0)) * maxAng; }
float efClump(float zc) { return EF_CLUMP0 + EF_CLUMP1 * zc; }
float efLen(float lmed, float lmin, float lmax, float mul, float u1, float u2, float u3) { return clamp(lmed * mul * exp(EF_LENEXP * (u1 + u2 + u3 - 1.5)), lmin, lmax); }
bool efBand(float b, float C) { return abs(b) <= 0.5 * C; }
float efThr(float p, float zm) { return min(1.0, p * zm); }
float efGrain(float tx, float ty, float gx, float gy, float k) { return 1.0 + k * abs(ty * gx - tx * gy); }
float efZoneU(float zh, float rate) { return zh < rate ? EF_ZONE_U0 + (1.0 - EF_ZONE_U0) * zh / max(rate, 0.0001) : 0.0; }
float efZoneP(float u, float mult) { return 1.0 + (mult - 1.0) * u; }
float efZoneLen(float u) { return 1.0 + EF_ZONE_LEN * u; }
float efFloor(float pixMm) { return smoothstep(EF_FLOOR_ZERO_MM, EF_FLOOR_FULL_MM, pixMm); }
float efCapsule(float rx, float ry, float len, float a, float bw, float W, float pixMm, float bend, float lref) {
  float wE = max(W, EF_PIXW * pixMm);
  float lenE = max(len, wE);
  float fl = efFloor(pixMm);
  float amp = max((max(W, EF_FLOORW * pixMm * fl) / wE) * (len / lenE), EF_FLOOR_OP * fl);
  float ux = sin(a), uy = cos(a);
  float t = clamp(rx * ux + ry * uy, 0.0, lenE);
  float tn = t / lenE;
  float wsg = fract(bw * 13.7 + 0.31) < 0.5 ? -1.0 : 1.0;
  float lr = max(lref, lenE);
  float tr = t / lr;
  float off = bend * lr * (2.0 * bw - 1.0) * (0.7 * tr * tr + 0.3 * wsg * sin(3.14159265358979 * tr));
  float qx = rx - ux * t - uy * off;
  float qy = ry - uy * t + ux * off;
  float wT = wE * (1.0 - 0.5 * tn);
  float s = clamp((sqrt(qx * qx + qy * qy) - EF_WCORE * wT) / (EF_WSOFT * wT), 0.0, 1.0);
  return amp * (1.0 - s * s * (3.0 - 2.0 * s)) * (1.0 - smoothstep(EF_TIP0, 1.0, tn));
}`;
}

/** The capsule law alone (constants it needs, efFloor, efCapsule): what the TAPE fragment shader includes (docs/EDGE_FIBRES.md 14). */
const CAPSULE_CONSTS = ['EF_PIXW', 'EF_FLOORW', 'EF_FLOOR_OP', 'EF_FLOOR_FULL_MM', 'EF_FLOOR_ZERO_MM', 'EF_WCORE', 'EF_WSOFT', 'EF_TIP0', 'EF_LONGW'];
export function edgeFibresCapsuleGlsl(): string {
  const full = edgeFibresScalarGlsl();
  const consts = EDGE_FIBRE_GLSL_CONSTANTS.filter(([n]) => CAPSULE_CONSTS.includes(n)).map(([n, v]) => `const float ${n} = ${glf(v)};`).join('\n');
  return `${consts}\n${full.slice(full.indexOf('float efFloor('))}`;
}

/**
 * The #defines of one tape kind's long-edge hairs for the tape fragment shader (TEF_ON 0 for electrical: no code at all). Classes:
 * TEF_PERMM hairs per mm (S plus L), TEF_PL the share of them that are the long class (washi's kozo hairs); per class the length range (S) or median and cap (L); the look.
 */
export function tapeEdgeDefinesGlsl(kind: TapeKind): string {
  const row = TAPE_EDGE_FIBRES[kind];
  const look = TAPE_EDGE_LOOK[kind];
  if (!look || !row.S) return '#define TEF_ON 0';
  const L = row.L;
  return [
    '#define TEF_ON 1',
    `#define TEF_HASL ${L ? 1 : 0}`,
    `#define TEF_PERMM ${glf(row.S.perMm + (L ? L.perMm : 0))}`,
    `#define TEF_PL ${glf(L ? Math.round((1000 * L.perMm) / (row.S.perMm + L.perMm)) / 1000 : 0)}`,
    `#define TEF_S_LMIN ${glf(row.S.lenMin)}`,
    `#define TEF_S_LMAX ${glf(row.S.lenMax)}`,
    `#define TEF_L_LMED ${glf(L ? L.lenMed : 0.2)}`,
    `#define TEF_L_LMAX ${glf(L ? L.lenMax : 0.5)}`,
    `#define TEF_W ${glf(look.W)}`,
    `#define TEF_ANG ${glf(look.maxAng)}`,
    `#define TEF_BEND_S ${glf(look.bend)}`,
    `#define TEF_BEND_L ${glf(look.bendL)}`,
    `#define TEF_OP ${glf(look.opacity)}`,
    `#define TEF_WHITE ${look.colour === 'white' ? 1 : 0}`,
    `#define TEF_REACH ${glf(Math.round(tapeEdgeReachMm(kind) * 1000) / 1000)}`,
  ].join('\n');
}

/**
 * GLSL ES 3.00 text for the piece shader: the scalar helpers, the loop `edgeHairs` (one nested constant loop, ONE call site of
 * efCapsule: the Z3 rule) and the rim noise `edgeRim`. Needs `hash42` and `hash12` of render/shaders/common.ts NOISE (the text
 * does not define them). Argument packing (what lane F1 uploads, see packEdgeFibreUniforms):
 *   cs = (C, p, n, lenMed) and cs2 = (lenMin, lenMax, 0, 0) of the short class, cl / cl2 the same for the long class,
 *   gen = (W, maxAng, zoneRate, zoneMult), lg = efGrain(...), pixMm the TRUE canvas pixel in mm, seed the piece's integer seed.
 * Returns the hair coverage 0..1 (the caller multiplies by the tool's opacity and the setting's trim).
 */
export function edgeFibresGlsl(): string {
  return `${edgeFibresScalarGlsl()}
float edgeHairs(vec2 foot, vec2 tng, float d, vec4 cs, vec4 cs2, vec4 cl, vec4 cl2, vec4 gen, float lg, float pixMm, float seed) {
  float cov = 0.0;
  for (int c = 0; c < 2; c++) {
    vec4 q = c == 0 ? cs : cl;
    vec4 q2 = c == 0 ? cs2 : cl2;
    if (q.y > 0.0) {
      float C = q.x;
      vec2 cell0 = floor(foot / C);
      for (int k = 0; k < 9; k++) {
        vec2 cell = cell0 + vec2(float(k % 3 - 1), float(k / 3 - 1));
        vec4 h = hash42(vec2(efKeyX(cell.x, seed), efKeyY(cell.y, float(c), seed)));
        for (int j = 0; j < 3; j++) {
          if (float(j) < q.z) {
            float jf = float(j);
            vec4 hj = j == 0 ? h : fract(h.zwxy * (EF_J0 + EF_J1 * jf) + h.yxwz * (EF_J2 * jf) + EF_J3 * jf);
            vec4 h2 = fract(hj.wxyz * EF_H2A + hj.yzwx * EF_H2B + 0.5);
            vec2 root = (cell + hj.xy) * C;
            if (efBand(dot(root - foot, vec2(tng.y, -tng.x)), C)) {
              float zu = 0.0;
              if (c == 1) zu = efZoneU(hash12(vec2(efKeyX(floor(root.x / EF_ZONE_MM), seed), efKeyY(floor(root.y / EF_ZONE_MM), EF_ZONE_CLS, seed))), gen.z);
              vec4 zr = hash42(vec2(efKeyX(floor(root.x / EF_REG_MM), seed), efKeyY(floor(root.y / EF_REG_MM), EF_REG_CLS, seed)));
              if (efThr(q.y, efZoneP(zu, gen.w) * efClump(zr.y)) >= hj.w) {
                float len = efLen(q.w, q2.x, q2.y, lg * (c == 1 ? efZoneLen(zu) : 1.0), h2.x, h2.y, h2.z);
                float hc = (c == 1 ? EF_LONGOP : 1.0) * efCapsule(dot(foot - root, tng), d, len, efLean(hj.z, zr.x, gen.y), h2.w, gen.x * (c == 1 ? EF_LONGW : 1.0), pixMm, q2.w, q2.y);
                cov = cov + hc - cov * hc;
              }
            }
          }
        }
      }
    }
  }
  return cov;
}
float edgeRimVn(vec2 p, float seed) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(vec2(efKeyX(i.x, seed), efKeyY(i.y, EF_ZONE_CLS + 1.0, seed)));
  float b = hash12(vec2(efKeyX(i.x + 1.0, seed), efKeyY(i.y, EF_ZONE_CLS + 1.0, seed)));
  float c = hash12(vec2(efKeyX(i.x, seed), efKeyY(i.y + 1.0, EF_ZONE_CLS + 1.0, seed)));
  float e = hash12(vec2(efKeyX(i.x + 1.0, seed), efKeyY(i.y + 1.0, EF_ZONE_CLS + 1.0, seed)));
  return a + (b - a) * u.x + (c - a) * u.y + (a - b - c + e) * u.x * u.y;
}
float edgeRim(vec2 foot, float seed, float aR) {
  float n = EF_RIM_W1 * edgeRimVn(foot / EF_RIM_L1, seed) + EF_RIM_W2 * edgeRimVn(foot / EF_RIM_L2 + vec2(17.0, 31.0), seed + 1.0);
  return aR * (2.0 * n - 1.0);
}`;
}

/** The uniform values the loop `edgeHairs` takes, from resolved params (so F1 uploads exactly what the reference computed). */
export function packEdgeFibreUniforms(q: EdgeFibreParams): { cs: number[]; cs2: number[]; cl: number[]; cl2: number[]; gen: number[] } {
  return {
    cs: [q.S.C, q.S.p, q.S.n, q.S.lenMed],
    cs2: [q.S.lenMin, q.S.lenMax, 0, q.S.bend],
    cl: [q.L.C, q.L.p, q.L.n, q.L.lenMed],
    cl2: [q.L.lenMin, q.L.lenMax, q.grainK, q.L.bend],
    gen: [q.W, q.maxAng, q.zoneRate, q.zoneMult],
  };
}
