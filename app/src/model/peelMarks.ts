/**
 * Peel marks (docs/REQUIREMENTS.md DOC-079..139), first slice: WHAT a lifted glued piece leaves behind, as plain data.
 * Pure (model imports only). Nothing here draws: render/peelBake.ts and peelDraw.ts do.
 *
 * Rules (a first, tunable model; the physics table of DOC-111 is not built):
 *  - Loose / Dry fit pieces (glue 'none') leave nothing (DOC-138).
 *  - Glue decides the kind: PVA tears fibres, glue stick / rubber cement / spray / glitter glue leave residue, hot glue
 *    leaves a few chunks, tape leaves pale scars at the corners, foam pads a faint scar.
 *  - Skill decides how much (model/skillTasks.ts 'tidy.peel'): Daycare (0) tears nearly everything, the everyday adult
 *    leaves small marks, a Master at most a faint scar (PVA no longer tears fibres), God-like (1) nothing at all.
 *  - Paper decides how much fibre tears: fuzzy soft pulp tears most, coated or stiff stock least.
 */
import type { GlueTypeId, ID, Layer, PaperType, PeelKind, PeelMark, Project, StitchKind, Vec2 } from './types';
import { GLUE_TYPES } from './glues';
import { peelDamage, peelStrength } from './glueCure';
import { hashSeed, mulberry32 } from '../util/random';
import { layerScaleXY } from '../engine/layerGeometry';
import { estimateLines } from './textWrap';
import { seamLines, sew, SEAM_INSET_MM, SEAM_ROOM_MM, SEAM_THREAD_MM, STITCH_MM } from '../craftbox/stitches';

/** DOC-132: a card keeps at most this many peel marks (the faintest go first). */
export const PEEL_MAX = 1000;
const MM_PER_IN = 25.4;
/** A resize inside this band (CUT-082) does not lift the piece. */
export const PEEL_SCALE_BAND = 0.13;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : Number.isFinite(v) ? v : 0);
// (+ 0: never minus zero, which a file gives back as zero)
const r3 = (v: number): number => Math.round(v * 1000) / 1000 + 0;

/** Where a piece sat, in card mm: centre, turn and box in its own axes. */
export interface PeelFootprint {
  x: number;
  y: number;
  rotation: number;
  w: number;
  h: number;
  /** The cut outline in the piece's own axes (mm from the centre), when the piece has been built. */
  outline?: Vec2[][];
}

/** Where the cut outlines of built pieces come from (the engine registers it): piece axes, mm from the centre; null = not built. */
export type PieceOutlineSource = (layer: Layer, dpi: number) => Vec2[][] | null;
let outlineSource: PieceOutlineSource | null = null;
/** How far from the centre of its layer such an outline reaches at most, mm: what can be told without working the outline out. */
export type PieceReachSource = (layer: Layer, dpi: number) => number | null;
let reachSource: PieceReachSource | null = null;
export const setPieceOutlineSource = (source: PieceOutlineSource | null, reach: PieceReachSource | null = null): void => {
  outlineSource = source;
  reachSource = reach;
};

/** Most points a mark keeps of an outline (all rings together), and the spacing they are thinned to at first (mm). */
export const OUTLINE_POINTS = 260;
const OUTLINE_STEP_MM = 0.4;

/** The rings thinned to a few hundred points, rounded to 0.01 mm. */
function thinRings(rings: readonly Vec2[][]): Vec2[][] | undefined {
  for (let step = OUTLINE_STEP_MM; step < 50; step *= 1.4) {
    const out: Vec2[][] = [];
    let n = 0;
    for (const ring of rings) {
      const keep: Vec2[] = [];
      for (const [x, y] of ring) {
        const last = keep[keep.length - 1];
        if (!last || Math.hypot(x - last[0], y - last[1]) >= step) keep.push([Math.round(x * 100) / 100, Math.round(y * 100) / 100]);
      }
      if (keep.length >= 3) {
        out.push(keep);
        n += keep.length;
      }
    }
    if (n <= OUTLINE_POINTS) return out.length ? out : undefined;
  }
  return undefined;
}

function insideRings(rings: readonly Vec2[][], x: number, y: number): boolean {
  let inside = false;
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++)
      if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
  return inside;
}

/** A point of the piece near its (sx, sy) corner: the outline point furthest that way, drawn a quarter back in. */
export function cornerOf(rings: readonly Vec2[][], sx: number, sy: number, w: number, h: number): Vec2 {
  let best: Vec2 = [0, 0], score = -Infinity;
  for (const r of rings)
    for (const p of r) {
      const s = (sx * p[0]) / (w || 1) + (sy * p[1]) / (h || 1);
      if (s > score) {
        score = s;
        best = p;
      }
    }
  return [best[0] * 0.75, best[1] * 0.75];
}

export interface PeelArgs {
  layerId: ID;
  glue: GlueTypeId;
  /** Ladder skill 0..1 of the piece (its effective look.cut.skill). */
  skill: number;
  /** The stitch of a sewn piece. */
  stitch?: StitchKind;
  paper: Pick<PaperType, 'edgeFuzz' | 'stiffness'>;
  footprint: PeelFootprint;
  /** Layer seed; with the layer id and the event number it makes the marks deterministic (DOC-131). */
  seed: number;
  /** Which lift of this card this is (0, 1, 2 ...): two lifts of one piece differ. */
  event?: number;
  /** Seconds since the piece was glued (DOC-088): a young join leaves weaker, smaller marks. Absent = set glue. */
  ageSeconds?: number;
}

/** Base strength and kind per glue (before skill and paper). */
const BASE: Record<GlueTypeId, { kind: PeelKind; strength: number } | null> = {
  none: null,
  'glue-stick': { kind: 'residue', strength: 0.3 },
  pva: { kind: 'fibre-tear', strength: 0.75 },
  'rubber-cement': { kind: 'residue', strength: 0.45 },
  spray: { kind: 'residue', strength: 0.15 },
  'glitter-glue': { kind: 'residue', strength: 0.55 },
  'hot-glue': { kind: 'residue', strength: 0.85 },
  'foam-pads': { kind: 'scar', strength: 0.15 },
  'tape-corners': { kind: 'scar', strength: 0.4 },
  stitched: { kind: 'holes', strength: 1 },
};

/** What kind of mark a piece held by `glue` leaves when this hand lifts it, or null: it comes off clean. (The marks themselves: peelMarksFor.) */
export function peelKind(glue: GlueTypeId, skill: number): PeelKind | null {
  const base = BASE[glue];
  if (!base) return null;
  if (glue === 'stitched') return 'holes';
  const clumsy = peelDamage(clamp01(skill), base.kind === 'residue' ? 'residue' : 'skinnedPaper');
  if (clumsy <= 0) return null; // God-like: no mistakes
  return base.kind === 'fibre-tear' && clumsy < 0.1 ? 'scar' : base.kind; // (an expert peels it off clean, leaving only a faint scar)
}

/** Most needle holes one mark keeps. */
export const HOLE_POINTS = 600;

/**
 * The needle holes something sewn leaves in the card when its thread is cut: `points` are mm from the centre in the
 * thing's own axes. Holes are not a mistake, so even God-like leaves them.
 */
export function holeMark(a: { layerId: ID; x: number; y: number; rotation: number; points: readonly Vec2[]; skill: number; seed: number }): PeelMark | null {
  if (!a.points.length) return null;
  const points = a.points.slice(0, HOLE_POINTS).map(([x, y]): Vec2 => [r3(x), r3(y)]);
  const w = 2 * Math.max(...points.map((p) => Math.abs(p[0]))) + 2, h = 2 * Math.max(...points.map((p) => Math.abs(p[1]))) + 2;
  return { x: r3(a.x), y: r3(a.y), rotation: r3(a.rotation), w: r3(w), h: r3(h), kind: 'holes', strength: 1, seed: a.seed >>> 0, glue: 'stitched', layerId: a.layerId, skill: r3(clamp01(a.skill)), points };
}

/**
 * The marks left when a piece held by `glue` is lifted from where `footprint` says. [] for Loose. Deterministic.
 * Tape: four corner scars. Hot glue: two to four chunks inside the footprint. Everything else: one mark over the footprint.
 */
export function peelMarksFor(a: PeelArgs): PeelMark[] {
  const base = BASE[a.glue];
  if (!base) return [];
  const skill = clamp01(a.skill);
  if (a.glue === 'stitched') {
    const f = a.footprint;
    const hw = f.w / 2, hh = f.h / 2;
    const outline = f.outline ?? [[[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]] as Vec2[]];
    const sewn = sew({ stitch: a.stitch ?? 'running', lines: seamLines(outline, SEAM_INSET_MM), skill, seed: a.seed >>> 0, len: STITCH_MM, room: SEAM_ROOM_MM, r: SEAM_THREAD_MM / 2, seam: true });
    const mark = holeMark({ layerId: a.layerId, x: f.x, y: f.y, rotation: f.rotation, points: sewn.holes.map((o): Vec2 => [o.x, o.y]), skill, seed: hashSeed(a.seed, a.layerId, 'holes', a.event ?? 0) });
    return mark ? [mark] : [];
  }
  // how much goes wrong on this peel (tidy.peel): glue left behind for a residue, torn paper for tears and scars
  const clumsy = peelDamage(skill, base.kind === 'residue' ? 'residue' : 'skinnedPaper');
  const kind = peelKind(a.glue, skill);
  if (!kind) return [];
  const rng = mulberry32(hashSeed(a.seed, a.layerId, a.glue, a.event ?? 0));
  const f = a.footprint;
  const cure = a.ageSeconds === undefined ? 1 : peelStrength(a.glue, a.ageSeconds);
  const sz = 0.5 + 0.5 * cure; // 1 for set glue: marks are unchanged
  let strength = base.strength * clumsy * cure;
  if (base.kind === 'fibre-tear') {
    const fuzz = Math.min(1.4, Math.max(0, a.paper.edgeFuzz));
    strength *= (0.6 + 0.4 * fuzz) * (1 + (1 - clamp01(a.paper.stiffness)) * 0.3);
  }
  const mk = (x: number, y: number, w: number, h: number, str: number, k: PeelKind, i: number): PeelMark => ({
    x: r3(x),
    y: r3(y),
    rotation: r3(f.rotation),
    w: r3(w * sz),
    h: r3(h * sz),
    kind: k,
    strength: r3(clamp01(str)),
    seed: hashSeed(a.seed, a.layerId, a.glue, a.event ?? 0, i),
    glue: a.glue,
    layerId: a.layerId,
    skill: r3(skill),
    // a glue spread over the whole piece leaves the piece's own shape, never its box
    ...(f.outline && a.glue !== 'tape-corners' && a.glue !== 'hot-glue' ? { outline: f.outline } : {}),
  });
  const at = (u: number, v: number): [number, number] => {
    // (u, v) in the piece's own axes, mm from the centre -> card mm
    const c = Math.cos(f.rotation), s = Math.sin(f.rotation);
    return [f.x + u * c - v * s, f.y + u * s + v * c];
  };
  if (a.glue === 'tape-corners') {
    const size = Math.max(2, Math.min(8, Math.min(f.w, f.h) * 0.3));
    const out: PeelMark[] = [];
    let i = 0;
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        const [x, y] = f.outline ? at(...cornerOf(f.outline, sx, sy, f.w, f.h)) : at((sx * (f.w - size)) / 2, (sy * (f.h - size)) / 2);
        out.push(mk(x, y, size, size, strength * (0.8 + 0.4 * rng()), 'scar', i++));
      }
    return out;
  }
  if (a.glue === 'hot-glue') {
    const n = 2 + Math.floor(rng() * 3);
    const out: PeelMark[] = [];
    for (let i = 0; i < n; i++) {
      let u = (rng() - 0.5) * f.w * 0.7, v = (rng() - 0.5) * f.h * 0.7;
      // (the chunks lie on the piece: try again when the spot is outside its cut outline)
      for (let t = 0; f.outline && t < 20 && !insideRings(f.outline, u, v); t++) [u, v] = [(rng() - 0.5) * f.w * 0.8, (rng() - 0.5) * f.h * 0.8];
      const [x, y] = at(u, v);
      const d = (3 + rng() * 4) * (0.5 + 0.5 * clumsy);
      out.push(mk(x, y, d, d, strength * (0.8 + 0.4 * rng()), 'residue', i));
    }
    return out;
  }
  const cover = Math.sqrt(0.3 + 0.7 * clumsy);
  // (with its outline the mark keeps the piece's shape and size; without one the box shrinks with a neater hand)
  const k = f.outline ? 1 : cover;
  return [mk(f.x, f.y, f.w * k, f.h * k, strength, kind, 0)];
}

/**
 * The mark of a whole strip of tape pulled off the card: the same pale scar, by the same hand (tidy.peel), as tape on a
 * piece's corners, and more of it on soft fibrous paper. God-like leaves nothing.
 */
export function tapeLiftMarks(a: { layerId: ID; x: number; y: number; rotation: number; lengthMm: number; widthMm: number; skill: number; paper: Pick<PaperType, 'edgeFuzz' | 'stiffness'>; seed: number; event: number; over?: readonly (readonly Vec2[])[] }): PeelMark[] {
  const skill = clamp01(a.skill);
  const clumsy = peelDamage(skill, 'skinnedPaper');
  if (clumsy <= 0) return [];
  const fuzz = Math.min(1.4, Math.max(0, a.paper.edgeFuzz));
  const strength = BASE['tape-corners']!.strength * clumsy * (0.6 + 0.4 * fuzz) * (1 + (1 - clamp01(a.paper.stiffness)) * 0.3);
  // the pieces the strip lay on (card mm) kept the card under them from it: even-odd, a box around the strip less them
  let within: Vec2[][] | undefined;
  if (a.over?.length) {
    const c = Math.cos(a.rotation), s = Math.sin(a.rotation), r = a.lengthMm + a.widthMm;
    const own = a.over.map((ring) => ring.map(([x, y]): Vec2 => [(x - a.x) * c + (y - a.y) * s, -(x - a.x) * s + (y - a.y) * c]));
    within = thinRings([[[-r, -r], [r, -r], [r, r], [-r, r]], ...own]);
  }
  return [{ x: r3(a.x), y: r3(a.y), rotation: r3(a.rotation), w: r3(a.lengthMm), h: r3(a.widthMm), kind: 'scar', strength: r3(clamp01(strength)), seed: hashSeed(a.seed, a.layerId, 'lifted', a.event), glue: 'tape-corners', layerId: a.layerId, skill: r3(skill), along: true, ...(within ? { within } : {}) }];
}

/** A piece that tore on its way off (fx/tear.ts). */
export interface TornAt {
  kind: 'small' | 'half';
  /** The corner it was taken by (0 top left, then clockwise, piece axes). */
  corner: number;
  /** A small rip: the share of the piece that stayed behind. */
  share: number;
}

/**
 * The patch of skinned paper where a piece tore, whatever its glue otherwise leaves: a small rip at the corner opposite the
 * one it was taken by, a tear in half across the middle of its long side.
 */
export function tornMark(a: PeelArgs, torn: TornAt): PeelMark {
  const f = a.footprint;
  let u = 0, v = 0, w: number, h: number, slant = 0;
  if (torn.kind === 'half') [w, h] = f.w >= f.h ? [Math.max(3, 0.12 * f.w), 0.8 * f.h] : [0.8 * f.w, Math.max(3, 0.12 * f.h)];
  else {
    const c = (torn.corner + 2) % 4;
    const sx = c === 0 || c === 3 ? -1 : 1, sy = c < 2 ? -1 : 1;
    // a short patch lying across the corner, the way the tear ran
    const size = Math.max(4, Math.min(16, Math.sqrt(torn.share * f.w * f.h)));
    [w, h, slant] = [size, 0.55 * size, (-sx * sy * Math.PI) / 4];
    [u, v] = f.outline ? cornerOf(f.outline, sx, sy, f.w, f.h) : [(sx * (f.w - w)) / 2, (sy * (f.h - w)) / 2];
  }
  const cos = Math.cos(f.rotation), sin = Math.sin(f.rotation);
  return {
    x: r3(f.x + u * cos - v * sin),
    y: r3(f.y + u * sin + v * cos),
    rotation: r3(f.rotation + slant),
    w: r3(w),
    h: r3(h),
    kind: 'fibre-tear',
    strength: 1,
    seed: hashSeed(a.seed, a.layerId, 'torn', a.event ?? 0),
    glue: a.glue,
    layerId: a.layerId,
    skill: r3(clamp01(a.skill)),
  };
}

/** The rough box of a piece, mm (see pieceFootprint). */
function roughBox(layer: Layer, dpi: number): { w: number; h: number } | null {
  const t = layer.transform;
  const [sx, sy] = layerScaleXY(t);
  const mm = MM_PER_IN / Math.max(1, dpi);
  let w: number, h: number;
  if (layer.kind === 'image') {
    w = layer.crop.w * layer.sourceScale * sx * mm;
    h = layer.crop.h * layer.sourceScale * sy * mm;
  } else if (layer.kind === 'shape') {
    w = layer.width * sx * mm;
    h = layer.height * sy * mm;
  } else if (layer.kind === 'text') {
    const { longest, lines } = estimateLines(layer);
    w = longest * layer.sizeMm * 0.75 * sx;
    h = (1 + (lines - 1) * layer.lineSpacing) * layer.sizeMm * 1.4 * sy;
  } else return null;
  if (!(w > 0) || !(h > 0)) return null;
  return { w, h };
}

/**
 * The piece's footprint in card mm (centre, turn, box), or null for layers that are not stuck-down pieces (tape, glue,
 * glitter). A rough box: images use the crop, shapes their natural size, lettering an estimate from its text.
 */
export function pieceFootprint(layer: Layer, dpi: number): PeelFootprint | null {
  const box = roughBox(layer, dpi);
  if (!box) return null;
  const { w, h } = box, t = layer.transform, mm = MM_PER_IN / Math.max(1, dpi);
  const rings = outlineSource?.(layer, dpi);
  const outline = rings ? thinRings(rings) : undefined;
  return { x: t.x * mm, y: t.y * mm, rotation: t.rotation, w, h, ...(outline ? { outline } : {}) };
}

/**
 * May any of the piece lie in this box (card mm)? Yes when in doubt; a no is certain. Most pieces of a card are far from whatever is asked
 * about, and their outlines need not be worked out for that.
 */
export function mayReach(layer: Layer, dpi: number, box: { x0: number; y0: number; x1: number; y1: number }): boolean {
  if (!outlineSource) return true; // (its box: as quickly worked out)
  const r = reachSource?.(layer, dpi), rough = roughBox(layer, dpi);
  if (r === undefined || r === null || !rough) return true;
  // (an outline is rounded to 0.01; where it comes to nothing, the rough box counts)
  const mm = MM_PER_IN / Math.max(1, dpi), x = layer.transform.x * mm, y = layer.transform.y * mm, far = Math.max(r, Math.hypot(rough.w, rough.h) / 2) + 0.05;
  return x + far >= box.x0 && x - far <= box.x1 && y + far >= box.y0 && y - far <= box.y1;
}

/** The upright bounding box of a turned box (card mm). */
function boundsOf(x: number, y: number, rotation: number, w: number, h: number): { x0: number; y0: number; x1: number; y1: number } {
  const c = Math.abs(Math.cos(rotation)), s = Math.abs(Math.sin(rotation));
  const hw = (w * c + h * s) / 2, hh = (w * s + h * c) / 2;
  return { x0: x - hw, y0: y - hh, x1: x + hw, y1: y + hh };
}

/** Below this overlap (mm squared) nothing is left on the piece beneath. */
export const BENEATH_MIN_AREA = 1;
/** How much of the strength the piece beneath keeps (the glue let go of it more easily than of the lifted piece). */
export const BENEATH_STRENGTH = 0.6;

/**
 * The marks left on the piece BENEATH (the one the lifted piece was stuck to): each mark of the lifted piece, clipped to the
 * beneath piece's box (an upright bound, rough), becomes a mark of the beneath layer where the two overlap. Weaker than the
 * lifted piece's own marks. [] when nothing overlaps by BENEATH_MIN_AREA.
 */
export function beneathMarks(marks: readonly PeelMark[], beneathId: ID, beneath: PeelFootprint): PeelMark[] {
  const b = boundsOf(beneath.x, beneath.y, beneath.rotation, beneath.w, beneath.h);
  const out: PeelMark[] = [];
  marks.forEach((m, i) => {
    // (needle holes go through both, at the same places)
    if (m.kind === 'holes') return;
    const a = boundsOf(m.x, m.y, m.rotation, m.w, m.h);
    const x0 = Math.max(a.x0, b.x0), x1 = Math.min(a.x1, b.x1), y0 = Math.max(a.y0, b.y0), y1 = Math.min(a.y1, b.y1);
    if (!(x1 > x0) || !(y1 > y0) || (x1 - x0) * (y1 - y0) < BENEATH_MIN_AREA) return;
    const cx = r3((x0 + x1) / 2), cy = r3((y0 + y1) / 2);
    // both outlines into the new mark's (upright) axes
    const move = (rings: readonly Vec2[][], x: number, y: number, rot: number): Vec2[][] => {
      const c = Math.cos(rot), s = Math.sin(rot);
      return rings.map((r) => r.map(([u, v]): Vec2 => [r3(x + u * c - v * s - cx), r3(y + u * s + v * c - cy)]));
    };
    const hw = beneath.w / 2, hh = beneath.h / 2;
    const under: Vec2[][] = beneath.outline ?? [[[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]];
    out.push({
      ...m,
      ...(m.outline ? { outline: move(m.outline, m.x, m.y, m.rotation), within: move(under, beneath.x, beneath.y, beneath.rotation) } : {}),
      x: cx, y: cy, rotation: 0, w: r3(x1 - x0), h: r3(y1 - y0),
      strength: r3(clamp01(m.strength * BENEATH_STRENGTH)),
      seed: hashSeed(m.seed, beneathId, 'beneath', i),
      layerId: beneathId,
    });
  });
  return out;
}

/**
 * Did this edit lift the piece (a move, turn, flip, or a resize beyond the free band)? The band is measured from the scale the
 * edges were cut at (CUT-082), so many small resizes add up. A resize from one side also shifts the middle, by half of what the
 * piece grew: that much is the resize itself, not a move.
 */
export function liftedBy(prev: Layer, next: Layer | undefined): boolean {
  if (!next) return true; // removed
  const a = prev.transform, b = next.transform;
  if (a === b) return false;
  if (Math.abs(a.rotation - b.rotation) > 1e-3 || a.flipX !== b.flipX) return true;
  const ratio = (p: number, q: number): number => Math.abs(q / (p || 1) - 1);
  const resized = a.scale !== b.scale || (a.aspect ?? 1) !== (b.aspect ?? 1);
  const cut = prev.cutScale !== undefined && prev.cutScale > 0 ? prev.cutScale : a.scale;
  if (resized && (ratio(cut, b.scale) > PEEL_SCALE_BAND + 1e-9 || ratio(a.aspect ?? 1, b.aspect ?? 1) > PEEL_SCALE_BAND)) return true;
  if (Math.abs(a.x - b.x) <= 0.5 && Math.abs(a.y - b.y) <= 0.5) return false;
  if (!resized) return true;
  // (at 25.4 dots per inch a footprint's millimetres are canvas px)
  const was = pieceFootprint(prev, MM_PER_IN), is = pieceFootprint(next, MM_PER_IN);
  return !was || !is || Math.hypot(a.x - b.x, a.y - b.y) > Math.hypot(is.w - was.w, is.h - was.h) / 2 + 0.5;
}

/** Keeps the strongest PEEL_MAX marks (DOC-132), in their original order. */
export function capPeels(list: PeelMark[]): PeelMark[] {
  if (list.length <= PEEL_MAX) return list;
  const keep = new Set(
    list
      .map((p, i) => [p, i] as const)
      .sort((x, y) => y[0].strength - x[0].strength || y[1] - x[1])
      .slice(0, PEEL_MAX)
      .map(([, i]) => i),
  );
  return list.filter((_, i) => keep.has(i));
}

const KINDS: ReadonlySet<string> = new Set(['fibre-tear', 'residue', 'scar', 'holes']);
const GLUE_IDS: ReadonlySet<string> = new Set(GLUE_TYPES.map((g) => g.id));
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** An untrusted outline: rings of finite points, within the point budget; anything else is dropped. */
function ringsField(key: 'outline' | 'within', raw: unknown): Partial<Record<'outline' | 'within', Vec2[][]>> {
  if (!Array.isArray(raw)) return {};
  let n = 0;
  for (const r of raw) {
    if (!Array.isArray(r) || r.length < 3 || !r.every((p) => Array.isArray(p) && p.length === 2 && fin(p[0]) && fin(p[1]))) return {};
    n += r.length;
  }
  return n > 0 && n <= 4 * OUTLINE_POINTS ? { [key]: raw as Vec2[][] } : {};
}

/**
 * Validates an untrusted `peels` value (project.json): invalid entries are dropped, numbers clamped, capped at PEEL_MAX;
 * an empty result is undefined (never an empty list).
 */
export function normalizePeels(raw: unknown): PeelMark[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: PeelMark[] = [];
  for (const e of raw as Record<string, unknown>[]) {
    if (!e || typeof e !== 'object') continue;
    if (!fin(e.x) || !fin(e.y) || !fin(e.rotation) || !fin(e.w) || !fin(e.h) || !fin(e.strength) || !fin(e.seed) || !fin(e.skill)) continue;
    if (typeof e.kind !== 'string' || !KINDS.has(e.kind) || typeof e.glue !== 'string' || !GLUE_IDS.has(e.glue) || e.glue === 'none') continue;
    if (typeof e.layerId !== 'string') continue;
    out.push({
      x: e.x, y: e.y, rotation: e.rotation,
      w: Math.max(0, e.w), h: Math.max(0, e.h),
      kind: e.kind as PeelKind, strength: clamp01(e.strength), seed: e.seed >>> 0,
      glue: e.glue as GlueTypeId, layerId: e.layerId, skill: clamp01(e.skill),
      ...(e.along === true ? { along: true as const } : {}),
      ...ringsField('outline', e.outline),
      ...ringsField('within', e.within),
      ...(Array.isArray(e.points) ? { points: (e.points as unknown[]).filter((p): p is Vec2 => Array.isArray(p) && fin(p[0]) && fin(p[1])).slice(0, HOLE_POINTS) } : {}),
    });
  }
  return out.length ? capPeels(out) : undefined;
}

export type PeelProject = Pick<Project, 'layers' | 'peels' | 'canvas'>;
