/**
 * Pure re-cut and copy rules (no store, no DOM). Requirements CUT-080..085, CUT-099, CUT-101..107, CUT-109, CUT-112.
 *
 * - Resize: a piece keeps the scale its edges were cut at (Layer.cutScale). A resize within +-13 % of it only magnifies the
 *   existing cut (free); crossing the band re-cuts once and the new scale becomes the reference. A missing cutScale is
 *   materialised from the pre-edit scale and never causes a re-cut. The re-cut itself is done by the builder (it cuts at
 *   cutScale, build/builder.ts buildScaleFor), so moving cutScale IS the re-cut.
 * - Mirror: flipX never re-cuts; the grain angle maps to -theta.
 * - Copy: an imperfect copy keeps the design (layer.seed), the paper and the sheet, gets its own cut seed, a crooked placement
 *   by the Placing skill (anchored to the chain root, so chained copies never drift) and, at low skill, sometimes a
 *   quarter-turned grain. An exact copy changes only the id and the offset.
 */
import type { Layer } from '../model/types';
import { hashSeed, mulberry32 } from '../util/random';
import { grainAngleFor } from '../model/grain';

/** CUT-081: a resize within this fraction of cutScale is free. */
export const RECUT_BAND = 0.13;

export type ScaleEditKind = 'free' | 'materialise' | 'recut';

export interface ScaleEdit {
  kind: ScaleEditKind;
  /** The cutScale after the edit. */
  cutScale: number;
  /** The scale ratio against the reference cut scale (1 = same). */
  ratio: number;
}

/** True when `scale` is outside the +-13 % band around the scale the edges were cut at. */
export function outsideBand(cutScale: number, scale: number): boolean {
  const r = scale / cutScale;
  return r > 1 + RECUT_BAND || r < 1 - RECUT_BAND;
}

/**
 * Classifies a scale edit. `preScale` is the scale before the edit; it becomes the reference when the layer has no cutScale
 * yet (CUT-085: that first edit never re-cuts, even when it is large: the piece was cut at preScale).
 */
export function classifyScaleEdit(layer: Pick<Layer, 'cutScale'>, preScale: number, newScale: number): ScaleEdit {
  const ref = layer.cutScale !== undefined && layer.cutScale > 0 ? layer.cutScale : undefined;
  if (ref === undefined) {
    // an absent cutScale is set from the pre-edit scale; a large one-shot edit then re-cuts against that reference
    if (!outsideBand(preScale, newScale)) return { kind: 'materialise', cutScale: preScale, ratio: newScale / preScale };
    return { kind: 'recut', cutScale: newScale, ratio: newScale / preScale };
  }
  if (!outsideBand(ref, newScale)) return { kind: 'free', cutScale: ref, ratio: newScale / ref };
  return { kind: 'recut', cutScale: newScale, ratio: newScale / ref };
}

/**
 * Applies a (committed, e.g. at drag release) scale edit to a layer: sets transform.scale and the cutScale per the rule.
 * Returns a new layer plus the classification. Never mutates.
 */
export function applyScaleEdit(layer: Layer, newScale: number): { layer: Layer; edit: ScaleEdit } {
  const edit = classifyScaleEdit(layer, layer.transform.scale, newScale);
  const next = { ...layer, transform: { ...layer.transform, scale: newScale }, cutScale: edit.cutScale } as Layer;
  return { layer: next, edit };
}

/** Kinds whose edges are cut by the builder at a scale (tape, glue and glitter have no scale-dependent cut). */
export const canRecut = (layer: Pick<Layer, 'kind'>): boolean => layer.kind === 'image' || layer.kind === 'text' || layer.kind === 'shape';

/**
 * In-place form of applyScaleEdit for an immer draft inside an undo recipe: sets transform.scale and cutScale by the rule.
 * A kind without a scale-dependent cut only gets the scale. Returns the classification (null when nothing was cut).
 */
export function setScaleEdit(layer: Layer, newScale: number): ScaleEdit | null {
  if (!canRecut(layer)) {
    layer.transform.scale = newScale;
    return null;
  }
  const edit = classifyScaleEdit(layer, layer.transform.scale, newScale);
  layer.transform.scale = newScale;
  layer.cutScale = edit.cutScale;
  return edit;
}

/** True when an edit changes the built pixels (the builder cuts again): only a re-cut moves cutScale to a new value. */
export const isRecut = (edit: ScaleEdit): boolean => edit.kind === 'recut';

// ---------------------------------------------------------------------------------------------------------------
// Mirror (CUT-097, CUT-099)
// ---------------------------------------------------------------------------------------------------------------

/** Grain angle (radians, piece frame) after mirroring: -theta, wrapped to (-pi/2, pi/2] (grain has no direction). */
export function mirroredGrainAngle(theta: number): number {
  let a = -theta;
  const H = Math.PI;
  a = ((a % H) + H) % H; // [0, pi)
  return a > H / 2 ? a - H : a;
}

/** Mirroring a layer: flips flipX only; nothing else (so edges, seeds and cutScale are untouched and nothing re-cuts). */
export function mirrorLayer(layer: Layer): Layer {
  return { ...layer, transform: { ...layer.transform, flipX: !layer.transform.flipX } } as Layer;
}

// ---------------------------------------------------------------------------------------------------------------
// Copies (CUT-101..107, CUT-109, CUT-112)
// ---------------------------------------------------------------------------------------------------------------

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
function knots(k: readonly (readonly [number, number])[], x: number): number {
  if (x <= k[0]![0]) return k[0]![1];
  for (let i = 1; i < k.length; i++) {
    const [x1, y1] = k[i]!;
    const [x0, y0] = k[i - 1]!;
    if (x <= x1) return lerp(y0, y1, (x - x0) / (x1 - x0));
  }
  return k[k.length - 1]![1];
}

/** Placing wobble half-range in degrees by ladder skill: 6.4 Daycare, 1.3 Weekend crafter, 0.2 God-like (CUT-106). */
export const placingWobbleDeg = (skill: number): number => knots([[0, 6.4], [0.5, 1.3], [1, 0.2]], skill);

/** Chance a copy is cut with the template turned a quarter on the sheet: 35 % at Daycare, 0 from Master paper artist (CUT-107). */
export const grainQuarterTurnChance = (skill: number): number => knots([[0, 0.35], [0.75, 0], [1, 0]], skill);

export interface CopyOptions {
  /** The id of the new layer. */
  id: string;
  /** Entropy for this copy (e.g. randomSeed()); the same value gives the same copy. */
  copySeed: number;
  /** Offset in canvas px (a glitter layer passes 0). */
  offsetPx: number;
  /** Placing skill on the 0..1 ladder. */
  skill: number;
  /**
   * Rotation (radians) the chain started from: the first original's angle. Passing the root keeps 200 chained pastes within
   * one wobble of it (no drift). Default: the source's own rotation.
   */
  anchorRotation?: number;
}

export interface ImperfectCopy {
  layer: Layer;
  /** The grain was quarter-turned on the sheet for this copy (CUT-107). */
  grainQuarterTurn: boolean;
}

const cleanName = (n: string): string => (/copy( \d+)?$/.test(n) ? n : `${n} copy`);

/**
 * An imperfect copy: same design (layer.seed, kind data, paper), new cut seed (so the defects sit in other places but come
 * from the same statistics, same tool and skill), crooked placement without drift, cutScale reset to the copy's own scale
 * (a fresh cut-out starts clean), unlocked. Never mutates the source.
 */
export function imperfectCopy(src: Layer, o: CopyOptions): ImperfectCopy {
  const c = structuredClone(src) as Layer;
  const rnd = mulberry32(hashSeed(o.copySeed, 'copy'));
  c.id = o.id;
  delete c.sibling; // a copy you make is yours, also of the little sibling's things
  c.name = cleanName(src.name);
  c.look = { ...c.look, cut: { ...c.look.cut, seed: hashSeed(o.copySeed, 'cut', src.look.cut?.seed ?? src.seed) } };
  const w = (placingWobbleDeg(o.skill) * Math.PI) / 180;
  const anchor = o.anchorRotation ?? src.transform.rotation;
  const quarter = rnd() < grainQuarterTurnChance(o.skill);
  c.transform = {
    ...c.transform,
    x: c.transform.x + o.offsetPx,
    y: c.transform.y + o.offsetPx,
    rotation: anchor + (rnd() * 2 - 1) * w,
  };
  c.cutScale = c.transform.scale;
  if (quarter) {
    // CUT-107: the template was turned a quarter on the sheet, so the copy's grain (piece frame) is the source's + pi/2
    c.grainAngle = grainAngleFor({ grainAngle: src.grainAngle, transform: { rotation: 0 } }, { quarterTurn: true });
  }
  c.locked = false; // own flag: a copy starts unlocked
  return { layer: c, grainQuarterTurn: quarter };
}

/** An exact copy (CUT-109): identical in every derivation, new id and offset only. */
export function exactCopy(src: Layer, id: string, offsetPx: number): Layer {
  const c = structuredClone(src) as Layer;
  c.id = id;
  delete c.sibling;
  c.transform = { ...c.transform, x: c.transform.x + offsetPx, y: c.transform.y + offsetPx };
  c.locked = false; // own flag: a copy starts unlocked
  return c;
}
