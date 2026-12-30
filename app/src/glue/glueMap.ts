/**
 * Procedural glue maps. OWNER: glue/tape agent.
 *
 * buildGlueMap() returns an RGBA8 image over the piece's texture rect (same size/origin as the
 * BuiltPiece rect), or null when the glue leaves no trace at all ('none').
 *
 * CHANNELS (all 0..255 -> 0..1):
 *
 *  R  ADHESIVE BOND under the paper. Only meaningful where the texel is inside the cut
 *     (signed distance > 0); it is 0 outside. 1 = this bit of paper is firmly stuck down,
 *     0 = no adhesive here (free to lift). It is "coverage x bond", already including the
 *     typical misses of each glue: glue-stick swaths that stop short of an edge or leave
 *     streaky gaps, PVA dots/lines that never reached the corners, a handful of hot-glue blobs,
 *     foam-pad squares, and for 'tape-corners' the footprint of the tape strips.
 *     Intended uses by the renderer/rasterizer:
 *       - LIFT: paper near an edge/corner whose R is ~0 may lift and curl (scaled by
 *         look.glue.lift and paper stiffness). E.g. lift = look.glue.lift * (1 - R_blurred).
 *       - COCKLE: wet glue makes thin paper buckle: cockle = R * glueCockleFactor(look, paper)
 *         (0 for dry adhesives: spray, rubber cement, hot glue, foam pads, tape).
 *       - Translucent papers (tissue, vellum, thin newsprint) may show R as darker wet patches.
 *
 *  G  VISIBLE GLUE on the surface below/around the piece (outside the cut), 0..1, already
 *     scaled by mess x amount (mess 0 leaves essentially nothing outside). Meaning by type:
 *       glue-stick: smear swaths with streaks, faint line pushed out at the edge;
 *       pva: squeeze-out bead hugging the edge, smudges, fingerprints, drips (film thickness);
 *       rubber-cement: amber rubbery film band around the edge;
 *       spray: overspray DROPLET DENSITY (speckles are generated in the shader);
 *       glitter-glue: gel beads, blobs;
 *       foam-pads: part of a foam pad sticking out from under the piece (opaque white foam);
 *       hot-glue: NOT a coverage: the signed distance to the glue outline (hotGlueCodec.ts).
 *  B  BEAD / BLOB HEIGHT, 0..1, scaled per glue type by glueHeightMm(type) (normals/specular).
 *  A  GLITTER density (glitter glue), 0..1. Individual flakes are generated in the shader.
 *     Hot glue: the distance code of the thin strings (angel hair).
 *
 * Everything is seeded (seed + glue type) and deterministic. Features outside the piece fade to
 * zero before the rect border. Generation runs on a coarse grid (0.25 mm cells for normal pieces,
 * coarser for very big rects: at most GLUE_MAP_MAX_CELLS cells, ~0.45 mm for a full-card photo)
 * and is bilinearly upsampled; glue features are mm-scale. Fine detail (fingerprint ridges,
 * hot-glue strings) is stamped at full resolution, micro detail (speckles, glitter flakes, foam
 * cells) is done on the GPU. A 2200 x 2100 px rect takes ~60-90 ms.
 *
 * WORKER SAFE: buildGlueMap is a pure function of its (structured-cloneable) arguments over typed
 * arrays: no DOM, no canvas, no globals. The result can be transferred (result.buffer).
 */
import { handSkill } from '../model/tasks';
import type { CutResult, Ring } from '../build/types';
import type { GlueParams, GlueTypeId, PaperType, PieceLook } from '../model/types';
import { beyondHumanScale, beyondPhysicsScale, ladderToResearch } from '../model/skill';
import { taskSkill } from '../model/skillTasks';
import { cockleRidgeAngle } from '../model/grain';
import { isOpaqueSheet } from '../model/papers';
import { hashSeed } from '../util/random';
import { pressingSpreadScale, pressingWetScale } from './contact';
import { GlueField } from './field';
import { HOT_HEIGHT_MM } from './hotGlueCodec';
import {
  messCountScale,
  messSizeScale,
  paintFoamPads,
  paintGlitterGlue,
  paintGlueStick,
  paintHotGlue,
  paintPva,
  paintRubberCement,
  paintSpray,
  type PaintArgs,
} from './painters';
import { rasterizeRings } from './sdf';
import { assemblySeed, planTapeStrips } from './tapePlan';

/** Cell budget of the glue generation grid (bigger rects get coarser cells, never finer than 0.25 mm). */
export const GLUE_MAP_MAX_CELLS = 170_000;

export interface GlueMapArgs {
  cut: CutResult;
  /** Texture rect origin in the cut's (mask px) coordinates, and its size. */
  rectX: number;
  rectY: number;
  width: number;
  height: number;
  look: PieceLook;
  paper: PaperType;
  pxPerMm: number;
  seed: number;
  /**
   * 'tape-corners' only (optional): the cut rings of EVERY piece of the same layer, one entry per
   * piece, in stacking order (= BuiltLayer.pieces order, this piece included), each translated
   * into THIS piece's cut coordinates (build/worker/protocol.ts groupRingsFor).
   * Pieces whose ring bounds overlap form an assembly that is taped down as a whole (same rule as
   * gluePass.assemblyOf), so the held-down map of every sub-piece matches the tape strips that are
   * drawn over the assembly (planned on the union, seeded by tapePlan.assemblySeed). Without it
   * each piece plans its own strips (fine for single-piece layers).
   */
  groupRings?: Ring[][];
}

/** Step timings (ms) of the last buildGlueMap call (debug / perf tests). */
export const glueMapTimings: Record<string, number> = {};
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** How wet (water content) each adhesive is: drives paper cockle. */
export const GLUE_WETNESS: Record<GlueTypeId, number> = {
  none: 0,
  'glue-stick': 0.35,
  pva: 1,
  'rubber-cement': 0.05,
  spray: 0.05,
  'glitter-glue': 0.8,
  'hot-glue': 0,
  'foam-pads': 0,
  'tape-corners': 0,
  stitched: 0,
};

/** Height in mm that B = 1 represents, per glue type. */
export const GLUE_HEIGHT_MM: Record<GlueTypeId, number> = {
  none: 0,
  'glue-stick': 0.25,
  pva: 0.7,
  'rubber-cement': 0.35,
  spray: 0.12,
  'glitter-glue': 1.1,
  'hot-glue': HOT_HEIGHT_MM,
  'foam-pads': 2,
  'tape-corners': 0,
  stitched: 0,
};

export function glueHeightMm(type: GlueTypeId): number {
  return GLUE_HEIGHT_MM[type] ?? 0;
}

/**
 * Multiplier for paper cockle caused by wet glue: cockle = R * glueCockleFactor(look, paper).
 * Thin, porous papers buckle most under wet glue.
 */
export function glueCockleFactor(look: PieceLook, paper: PaperType): number {
  const wet = GLUE_WETNESS[look.glue.type] ?? 0;
  return wet * paper.cockle * (0.5 + 0.5 * look.glue.amount) * (0.6 + 0.4 * paper.inkAbsorption) * wetSkillMult(handSkill(look, 'gluing')) * pressingWetScale(look);
}

/**
 * Direction the wet-glue cockle ridges run (radians, wrapped to (-pi/2, pi/2]): along the paper grain. Absent or zero
 * strength gives the ridge angle of a grain at 0. For the shader to pick up once it has a ridge-angle uniform (none yet:
 * u_wet is a scalar), and for any CPU consumer of the cockle direction.
 */
export function glueCockleRidgeAngle(grainAngle: number | undefined): number {
  return cockleRidgeAngle(Number.isFinite(grainAngle) ? (grainAngle as number) : 0);
}

/** Glue laid as a multiple of what the piece needs (task 'glue.pvaLine'); a perfect hand lays just enough, never less. */
function glueAmount(skill: number): number {
  return Math.max(1, taskSkill(skill, 'glue.pvaLine').measures.amountFactor.value);
}

/**
 * How much wetter a clumsy hand makes the job: too much glue, left to soak (the task curve of how much is laid; the excess
 * soaks in less than in proportion, much of it squeezes out). Weekend crafter (0.5) is 1, the value every earlier look was
 * tuned at; God-like lays just enough, which is still wet (even a perfect hand cannot make water dry).
 */
export function wetSkillMult(skill: number): number {
  return (glueAmount(skill) / glueAmount(0.5)) ** 0.6;
}

/**
 * A curl or warp as two parts: the material's own (dried glue shrinks whoever laid it; x 0.75 at God-like) and the hand's
 * (how much too much was laid). 1 at Weekend crafter.
 */
function curlHand(skill: number, physical: number): number {
  const hand = Math.min(1.5, (glueAmount(skill) - 1) / (glueAmount(0.5) - 1));
  return physical * beyondPhysicsScale(skill) + (1 - physical) * hand;
}

/**
 * How much of a foam pad shows through the paper above it: see-through paper (tissue, vellum, newspaper, parchment) lets the
 * white pad lighten the spot. 0 for opaque paper, by the renderer's own rule (papers.ts isOpaqueSheet: office, magazine and
 * wrapping paper too): there a pad only lifts the piece. The pad's footprint comes from the glue map's R channel.
 */
export function foamPadShow(look: PieceLook, paper: PaperType): number {
  if (look.glue.type !== 'foam-pads' || isOpaqueSheet(paper, look.paper?.thicknessMm)) return 0;
  return Math.min(0.4, (paper.translucency * 0.5 + paper.showThrough) * 0.7);
}

/**
 * Hot glue under thin paper: a clear lump that reads as a slightly darker, glossier spot (0 = nothing, opaque papers).
 * Same paper dependence as the foam pads, weaker, and it follows the glue's R footprint.
 */
export function hotGlueShow(look: PieceLook, paper: PaperType): number {
  if (look.glue.type !== 'hot-glue') return 0;
  return Math.min(0.3, (paper.translucency * 0.5 + paper.showThrough) * 0.5);
}

/**
 * Wet glue on newsprint or other thin, absorbent printed paper: the ink feathers slightly and the paper darkens where wet
 * (0 = nothing: dry adhesives, opaque or non-absorbent papers). Small by design, capped at 0.35.
 */
export function inkFeatherShow(look: PieceLook, paper: PaperType): number {
  const wet = GLUE_WETNESS[look.glue.type] ?? 0;
  if (wet < 0.9 || paper.inkAbsorption < 0.6 || paper.stiffness > 0.3) return 0;
  return Math.min(0.35, (paper.inkAbsorption - 0.4) * (0.5 + 0.5 * look.glue.amount) * wetSkillMult(handSkill(look, 'gluing')) * 0.8);
}

/**
 * Pressing paper onto really wet glue (PVA, glitter glue; never the nearly dry glue stick) leaves a few low air blisters and
 * creases: the share of 15 mm cells that hold one. Most at Daycare (at most 0.3), about a quarter of that at Weekend crafter,
 * none from Master paper artist up (a practised hand rubs the air out).
 */
export function pressBubbleShow(look: PieceLook): number {
  const wet = GLUE_WETNESS[look.glue.type] ?? 0;
  if (wet < 0.7) return 0;
  const clumsy = 1 - ladderToResearch(handSkill(look, 'gluing')); // 1 Daycare, 0.25 Weekend crafter, 0 from Master up
  return 0.3 * wet * (0.4 + 0.6 * look.glue.amount) * clumsy;
}

/**
 * Hot glue on thin metallic foil: the sheet buckles and dents over each bead and shows its outline as a raised bump with a
 * bright edge (0 = nothing: other glues, non-metallic paper). Thin foil warps most; stiff foil card barely; clumsy hands lay
 * fatter blobs. Capped at 1.
 */
export function hotGlueFoilWarp(look: PieceLook, paper: PaperType): number {
  if (look.glue.type !== 'hot-glue') return 0;
  const metal = paper.metallic ?? 0;
  if (!(metal > 0)) return 0;
  const clumsy = curlHand(handSkill(look, 'gluing'), 0.7);
  return Math.min(1, metal * (1 - 0.6 * paper.stiffness) * clumsy * (0.7 + 0.3 * look.glue.amount) * 1.1);
}

/**
 * Glitter glue: a heavy dried layer shrinks and curls thin paper toward the glitter side (0 = nothing: other glues). Grows
 * with the amount laid, falls with stiffness. The shrinking is physics (God-like too); a clumsy hand lays it heavier. Capped at 0.6.
 */
export function glitterGlueCurl(look: PieceLook, paper: PaperType): number {
  if (look.glue.type !== 'glitter-glue') return 0;
  const stiff = Math.min(1, Math.max(0, paper.stiffness));
  return Math.min(0.6, look.glue.amount * look.glue.amount * (1 - stiff) * (1 - stiff) * curlHand(handSkill(look, 'gluing'), 0.7) * 0.9);
}

/**
 * Big thin sheet glued only at the edges / centre: the unglued stretches between glue points bow up and puff (0 = nothing:
 * small pieces, stiff paper, no adhesive, and the foam pads / tape which hold the sheet flat or lift it on purpose). More with
 * thin paper and wet glue, more for a clumsy hand. sizeMm = the piece's longer side. Capped at 1.
 */
export function bigSheetBow(look: PieceLook, paper: PaperType, sizeMm: number): number {
  const wet = GLUE_WETNESS[look.glue.type] ?? 0;
  if (!(wet > 0.04) || !(sizeMm > 80)) return 0;
  const size = Math.min(1, (sizeMm - 80) / 120); // full bow from 200 mm (was 300: a 100 mm piece bowed only 9 %, invisible, look check 21 Dec)
  const thin = (1 - Math.min(1, Math.max(0, paper.stiffness))) ** 2;
  return Math.min(1, size * thin * (0.3 + 0.7 * wet) * (wetSkillMult(handSkill(look, 'gluing')) / 1.5) * 2.2);
}

/**
 * Torn edge curl: a torn paper edge lifts and curls a little where glue is wet or missing near it (0 = nothing: other cut
 * tools, no adhesive, stiff card). Thin paper curls most; wet glue adds a little; a skilled hand curls it least but never to
 * zero (the fibres relax on their own). Capped at 1.
 */
export function tornEdgeCurl(look: PieceLook, paper: PaperType): number {
  if (look.cut.tool !== 'torn' || look.glue.type === 'none') return 0;
  const wet = GLUE_WETNESS[look.glue.type] ?? 0;
  const thin = 1 - Math.min(1, Math.max(0, paper.stiffness));
  return Math.min(1, thin * thin * (0.6 + 0.4 * wet) * curlHand(handSkill(look, 'gluing'), 0.7) * 1.2);
}

/**
 * Glossy / coated photo paper on wet glue slides when pressed: the glue cannot soak in, so it squeezes out along one side as
 * a bright smear (0 = nothing: matt papers, foil, dry adhesives, and exactly none at God-like). How much of a smear follows
 * how often the hand lets a piece slide (task 'press.down'); Weekend crafter is unchanged.
 * No CPU placement hook exists outside the forbidden state/ files, so this is shading only: the piece does not move.
 * Capped at 0.9 (gain raised in look check round 2).
 */
export function glossySlideSmear(look: PieceLook, paper: PaperType): number {
  const wet = GLUE_WETNESS[look.glue.type] ?? 0;
  if (wet < 0.3 || paper.gloss < 0.85 || (paper.metallic ?? 0) > 0) return 0;
  const slip = (s: number) => taskSkill(s, 'press.down').faults.slide.rate;
  const hand = Math.min(2, slip(handSkill(look, 'gluing')) / slip(0.5));
  return Math.min(0.9, wet * (0.4 + 0.6 * look.glue.amount) * hand * 1.3);
}

/**
 * Adhesive yellowing with age: how strongly the glue footprint under the paper turns yellow-brown (0 = nothing).
 * Rubber cement yellows most, foam pads (under see-through paper only: foamPadShow) and tape adhesive medium, glue stick / PVA / hot glue not at all. Scales with the
 * paper's aging slider; exactly 0 when aging is 0. Capped at 0.75 (raised from 0.5 / k 0.5 and 0.3 after the 21 Dec look check: 2.5/255 was invisible).
 */
export function adhesiveAgeTint(look: PieceLook, paper: PaperType): number {
  const aging = look.paper?.aging ?? 0;
  if (!(aging > 0)) return 0;
  if (look.glue.type === 'foam-pads' && isOpaqueSheet(paper, look.paper?.thicknessMm)) return 0;
  const k = look.glue.type === 'rubber-cement' ? 0.75 : look.glue.type === 'foam-pads' || look.glue.type === 'tape-corners' ? 0.45 : 0;
  return Math.min(0.75, k * Math.min(1, aging));
}

/**
 * How far (mm) visible glue may extend outside the piece edge. Rasterizers can use
 * max(pad, glueOutsetMm(glue)) for the texture padding so overspray / smears are not clipped.
 */
export function glueOutsetMm(glue: GlueParams): number {
  const m = glue.mess;
  switch (glue.type) {
    case 'glue-stick':
      return 3 + m * 18;
    case 'pva':
      return 2 + m * 10;
    case 'rubber-cement':
      return 2 + m * 9;
    case 'spray':
      return 3 + m * 22;
    case 'glitter-glue':
      return 3 + m * 12;
    case 'hot-glue':
      return 3 + m * 30;
    case 'foam-pads':
      return 4;
    default:
      return 0;
  }
}

export function buildGlueMap(args: GlueMapArgs): Uint8ClampedArray | null {
  const glue = args.look.glue;
  const type = glue.type;
  if (type === 'none' || type === 'stitched' || args.width <= 0 || args.height <= 0) return null;
  const T = glueMapTimings;
  let t = now();
  const lap = (k: string) => {
    const t2 = now();
    T[k] = t2 - t;
    t = t2;
  };
  const seed = hashSeed(args.seed, 'glue', type);
  const f = new GlueField({ width: args.width, height: args.height, pxPerMm: args.pxPerMm, maxCells: GLUE_MAP_MAX_CELLS });
  f.setShape(args.cut.rings, args.rectX, args.rectY);
  lap('shape');
  if (f.area <= 0) return null;
  const pa: PaintArgs = {
    amount: clamp(glue.amount),
    mess: clamp(glue.mess),
    seed,
    paper: args.paper,
    count: messCountScale(f.area),
    size: messSizeScale(f.area),
    skill: handSkill(args.look, 'gluing'), // a LADDER value, passed on (painters: beyondPhysicsScale)
    ...(glue.v === 3 ? { byHand: true } : {}),
    spread: pressingSpreadScale(args.look), // 1 unless pressing is set explicitly (squeeze-out width of wet glues)
  };
  switch (type) {
    case 'glue-stick':
      paintGlueStick(f, pa);
      break;
    case 'pva':
      paintPva(f, pa);
      break;
    case 'rubber-cement':
      paintRubberCement(f, pa);
      break;
    case 'spray':
      paintSpray(f, pa);
      break;
    case 'glitter-glue':
      paintGlitterGlue(f, pa);
      break;
    case 'hot-glue':
      paintHotGlue(f, pa);
      break;
    case 'foam-pads':
      paintFoamPads(f, pa);
      break;
    case 'tape-corners':
      paintTapeFootprint(f, args);
      break;
  }
  lap('paint');
  // visible glue lives outside the paper: clear it under the piece (one cell of slack for AA).
  // Hot glue codes a distance in G (hotGlueCodec.ts): it ends itself 0.5 mm under the edge and
  // before the rect border (hotGlue.ts finishHot), so these generic steps must not touch it.
  if (type !== 'hot-glue') {
    const lim = f.mm * 1.5;
    for (let k = 0; k < f.sd.length; k++) {
      if (f.sd[k] > lim) {
        f.surf[k] = 0;
        f.height[k] = 0;
        f.glit[k] = 0;
      }
    }
    f.fadeBorder(2.5);
  }
  lap('clear');
  const out = f.toRGBA();
  lap('upsample');
  T.cells = f.w * f.h;
  T.cellMm = f.mm;
  return out;
}

function ringBounds(rings: Ring[]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings)
    for (const [x, y] of r) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  // the same integer rect the rasterizer derives (BuiltPiece x + pad .. x + width - pad)
  return [Math.floor(x0), Math.floor(y0), Math.ceil(x1), Math.ceil(y1)];
}

function sameRings(a: Ring[], b: Ring[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const p = a[i], q = b[i];
    if (p.length !== q.length) return false;
    const step = Math.max(1, Math.floor(p.length / 8));
    for (let j = 0; j < p.length; j += step) if (Math.abs(p[j][0] - q[j][0]) > 1e-3 || Math.abs(p[j][1] - q[j][1]) > 1e-3) return false;
  }
  return true;
}

/**
 * The tape-corners assembly this piece belongs to (pieces whose ring bounds overlap, like
 * gluePass.assemblyOf): returns the rings to plan the strips on, the plan seed, and the rings of
 * assembly pieces under this one (built earlier: this piece is glued onto them).
 */
export function tapeAssembly(args: GlueMapArgs): { planRings: Ring[]; planSeed: number; below: Ring[] } {
  const own = args.cut.rings;
  const g = args.groupRings;
  if (!g || g.length < 2) return { planRings: own, planSeed: args.seed, below: [] };
  let self = g.findIndex((r) => sameRings(r, own));
  const list = self >= 0 ? g : [...g, own];
  if (self < 0) self = list.length - 1;
  const r = list.map(ringBounds);
  const parent = list.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++)
      if (r[i][0] < r[j][2] && r[j][0] < r[i][2] && r[i][1] < r[j][3] && r[j][1] < r[i][3]) parent[find(i)] = find(j);
  const root = find(self);
  const comp: number[] = [];
  for (let i = 0; i < list.length; i++) if (find(i) === root) comp.push(i);
  if (comp.length < 2) return { planRings: own, planSeed: args.seed, below: [] };
  const planRings = comp.flatMap((i) => list[i]);
  return {
    planRings,
    planSeed: assemblySeed(planRings, args.pxPerMm),
    below: comp.filter((i) => i < self).flatMap((i) => list[i]),
  };
}

/**
 * Tape-corners: the piece is held only where the tape strips cover it (strips planned on its
 * whole assembly, as drawn by gluePass), and where it lies on an earlier piece of its assembly
 * (a crafter glues the parts of a gift / bauble together, then tapes the whole thing down).
 */
function paintTapeFootprint(f: GlueField, args: GlueMapArgs): void {
  const { planRings, planSeed, below } = tapeAssembly(args);
  const rings = planRings.map((r) => r.map(([x, y]) => [x - args.rectX, y - args.rectY] as [number, number]));
  const strips = planTapeStrips(rings, args.pxPerMm, planSeed);
  if (below.length) {
    const m = rasterizeRings(below, args.rectX, args.rectY, f.cell, f.w, f.h);
    for (let k = 0; k < m.length; k++) if (m[k] && f.inside[k]) f.under[k] = Math.max(f.under[k], 0.92);
  }
  for (const s of strips) {
    const cx = s.cx / args.pxPerMm;
    const cy = s.cy / args.pxPerMm;
    const ca = Math.cos(s.angle), sa = Math.sin(s.angle);
    const hl = s.lengthMm / 2, hw = s.widthMm / 2;
    const R = hl + hw;
    f.box(cx - R, cy - R, cx + R, cy + R, (k, x, y) => {
      if (!f.inside[k]) return;
      const dx = x - cx, dy = y - cy;
      const u = Math.abs(dx * ca + dy * sa);
      const v = Math.abs(-dx * sa + dy * ca);
      if (u < hl - 1 && v < hw) f.under[k] = 1;
    });
  }
}

function clamp(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : Number.isFinite(x) ? x : 0;
}
