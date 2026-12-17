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
 *       glitter-glue / hot-glue: gel beads, blobs, strings;
 *       foam-pads: part of a foam pad sticking out from under the piece (opaque white foam).
 *  B  BEAD / BLOB HEIGHT, 0..1, scaled per glue type by glueHeightMm(type) (normals/specular).
 *  A  GLITTER density (glitter glue), 0..1. Individual flakes are generated in the shader.
 *
 * Everything is seeded (seed + glue type) and deterministic. Features outside the piece fade to
 * zero before the rect border. Generation runs at ~0.25 mm/cell and is upsampled (fast: a full
 * card photo piece takes ~40-90 ms); fine detail (fingerprint ridges, hot-glue strings) is
 * stamped at full resolution, micro detail (speckles, glitter flakes) is done on the GPU.
 */
import type { CutResult } from '../build/types';
import type { GlueParams, GlueTypeId, PaperType, PieceLook } from '../model/types';
import { hashSeed } from '../util/random';
import { GlueField } from './field';
import { paintFoamPads, paintGlitterGlue, paintGlueStick, paintHotGlue, paintPva, paintRubberCement, paintSpray, type PaintArgs } from './painters';
import { planTapeStrips } from './tapePlan';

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
}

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
};

/** Height in mm that B = 1 represents, per glue type. */
export const GLUE_HEIGHT_MM: Record<GlueTypeId, number> = {
  none: 0,
  'glue-stick': 0.25,
  pva: 0.7,
  'rubber-cement': 0.35,
  spray: 0.12,
  'glitter-glue': 1.1,
  'hot-glue': 1.8,
  'foam-pads': 2,
  'tape-corners': 0,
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
  return wet * paper.cockle * (0.5 + 0.5 * look.glue.amount) * (0.6 + 0.4 * paper.inkAbsorption);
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
  if (type === 'none' || args.width <= 0 || args.height <= 0) return null;
  const seed = hashSeed(args.seed, 'glue', type);
  const f = new GlueField({ width: args.width, height: args.height, pxPerMm: args.pxPerMm });
  f.setShape(args.cut.rings, args.rectX, args.rectY);
  if (f.area <= 0) return null;
  const pa: PaintArgs = {
    amount: clamp(glue.amount),
    mess: clamp(glue.mess),
    seed,
    paper: args.paper,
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
  // visible glue lives outside the paper: clear it under the piece (one cell of slack for AA)
  for (let k = 0; k < f.sd.length; k++) {
    if (f.sd[k] > f.mm * 1.5) {
      f.surf[k] = 0;
      f.height[k] = 0;
      f.glit[k] = 0;
    }
  }
  f.fadeBorder(2.5);
  return f.toRGBA();
}

/** Tape-corners: the piece is held only where the tape strips cover it. */
function paintTapeFootprint(f: GlueField, args: GlueMapArgs): void {
  const rings = args.cut.rings.map((r) => r.map(([x, y]) => [x - args.rectX, y - args.rectY] as [number, number]));
  const strips = planTapeStrips(rings, args.pxPerMm, args.seed);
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
