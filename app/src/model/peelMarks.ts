/**
 * Peel marks (docs/REQUIREMENTS.md DOC-079..139), first slice: WHAT a lifted glued piece leaves behind, as plain data.
 * Pure (model imports only). Nothing here draws; Project.peels is not rendered yet.
 *
 * Rules (a first, tunable model; the physics table of DOC-111 is not built):
 *  - Loose / Dry fit pieces (glue 'none') leave nothing (DOC-138).
 *  - Glue decides the kind: PVA tears fibres, glue stick / rubber cement / spray / glitter glue leave residue, hot glue
 *    leaves a few chunks, tape leaves pale scars at the corners, foam pads a faint scar.
 *  - Skill decides how much (model/skillTasks.ts 'tidy.peel'): Daycare (0) tears nearly everything, the everyday adult
 *    leaves small marks, a Master at most a faint scar (PVA no longer tears fibres), God-like (1) nothing at all.
 *  - Paper decides how much fibre tears: fuzzy soft pulp tears most, coated or stiff stock least.
 */
import type { GlueTypeId, ID, Layer, PaperType, PeelKind, PeelMark, Project } from './types';
import { GLUE_TYPES } from './glues';
import { peelDamage, peelStrength } from './glueCure';
import { hashSeed, mulberry32 } from '../util/random';
import { layerScaleXY } from '../engine/layerGeometry';

/** DOC-132: a card keeps at most this many peel marks (the faintest go first). */
export const PEEL_MAX = 1000;
const MM_PER_IN = 25.4;
/** A resize inside this band (CUT-082) does not lift the piece. */
export const PEEL_SCALE_BAND = 0.13;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : Number.isFinite(v) ? v : 0);
const r3 = (v: number): number => Math.round(v * 1000) / 1000;

/** Where a piece sat, in card mm: centre, turn and box in its own axes. */
export interface PeelFootprint {
  x: number;
  y: number;
  rotation: number;
  w: number;
  h: number;
}

export interface PeelArgs {
  layerId: ID;
  glue: GlueTypeId;
  /** Ladder skill 0..1 of the piece (its effective look.cut.skill). */
  skill: number;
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
};

/**
 * The marks left when a piece held by `glue` is lifted from where `footprint` says. [] for Loose. Deterministic.
 * Tape: four corner scars. Hot glue: two to four chunks inside the footprint. Everything else: one mark over the footprint.
 */
export function peelMarksFor(a: PeelArgs): PeelMark[] {
  const base = BASE[a.glue];
  if (!base) return [];
  const skill = clamp01(a.skill);
  // how much goes wrong on this peel (tidy.peel): glue left behind for a residue, torn paper for tears and scars
  const clumsy = peelDamage(skill, base.kind === 'residue' ? 'residue' : 'skinnedPaper');
  if (clumsy <= 0) return []; // God-like: no mistakes
  const rng = mulberry32(hashSeed(a.seed, a.layerId, a.glue, a.event ?? 0));
  const f = a.footprint;
  let kind = base.kind;
  const cure = a.ageSeconds === undefined ? 1 : peelStrength(a.glue, a.ageSeconds);
  const sz = 0.5 + 0.5 * cure; // 1 for set glue: marks are unchanged
  let strength = base.strength * clumsy * cure;
  if (kind === 'fibre-tear') {
    if (clumsy < 0.1) kind = 'scar'; // an expert peels it off clean, leaving only a faint scar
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
        const [x, y] = at((sx * (f.w - size)) / 2, (sy * (f.h - size)) / 2);
        out.push(mk(x, y, size, size, strength * (0.8 + 0.4 * rng()), 'scar', i++));
      }
    return out;
  }
  if (a.glue === 'hot-glue') {
    const n = 2 + Math.floor(rng() * 3);
    const out: PeelMark[] = [];
    for (let i = 0; i < n; i++) {
      const [x, y] = at((rng() - 0.5) * f.w * 0.7, (rng() - 0.5) * f.h * 0.7);
      const d = (3 + rng() * 4) * (0.5 + 0.5 * clumsy);
      out.push(mk(x, y, d, d, strength * (0.8 + 0.4 * rng()), 'residue', i));
    }
    return out;
  }
  const cover = Math.sqrt(0.3 + 0.7 * clumsy);
  return [mk(f.x, f.y, f.w * cover, f.h * cover, strength, kind, 0)];
}

/**
 * The piece's footprint in card mm (centre, turn, box), or null for layers that are not stuck-down pieces (tape, glue,
 * glitter). A rough box: images use the crop, shapes their natural size, lettering an estimate from its text.
 */
export function pieceFootprint(layer: Layer, dpi: number): PeelFootprint | null {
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
    const lines = layer.text.split('\n');
    const longest = Math.max(1, ...lines.map((l) => l.length));
    w = longest * layer.sizeMm * 0.75 * sx;
    h = (1 + (lines.length - 1) * layer.lineSpacing) * layer.sizeMm * 1.4 * sy;
  } else return null;
  if (!(w > 0) || !(h > 0)) return null;
  return { x: t.x * mm, y: t.y * mm, rotation: t.rotation, w, h };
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
    const a = boundsOf(m.x, m.y, m.rotation, m.w, m.h);
    const x0 = Math.max(a.x0, b.x0), x1 = Math.min(a.x1, b.x1), y0 = Math.max(a.y0, b.y0), y1 = Math.min(a.y1, b.y1);
    if (!(x1 > x0) || !(y1 > y0) || (x1 - x0) * (y1 - y0) < BENEATH_MIN_AREA) return;
    out.push({
      ...m,
      x: r3((x0 + x1) / 2), y: r3((y0 + y1) / 2), rotation: 0, w: r3(x1 - x0), h: r3(y1 - y0),
      strength: r3(clamp01(m.strength * BENEATH_STRENGTH)),
      seed: hashSeed(m.seed, beneathId, 'beneath', i),
      layerId: beneathId,
    });
  });
  return out;
}

/** Did this edit lift the piece (a move, turn, flip, or a resize beyond the free band)? */
export function liftedBy(prev: Layer, next: Layer | undefined): boolean {
  if (!next) return true; // removed
  const a = prev.transform, b = next.transform;
  if (a === b) return false;
  if (Math.abs(a.x - b.x) > 0.5 || Math.abs(a.y - b.y) > 0.5) return true;
  if (Math.abs(a.rotation - b.rotation) > 1e-3 || a.flipX !== b.flipX) return true;
  const ratio = (p: number, q: number): number => Math.abs(q / (p || 1) - 1);
  return ratio(a.scale, b.scale) > PEEL_SCALE_BAND || ratio(a.aspect ?? 1, b.aspect ?? 1) > PEEL_SCALE_BAND;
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

const KINDS: ReadonlySet<string> = new Set(['fibre-tear', 'residue', 'scar']);
const GLUE_IDS: ReadonlySet<string> = new Set(GLUE_TYPES.map((g) => g.id));
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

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
    });
  }
  return out.length ? capPeels(out) : undefined;
}

export type PeelProject = Pick<Project, 'layers' | 'peels' | 'canvas'>;
