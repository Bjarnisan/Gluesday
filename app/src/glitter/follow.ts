/**
 * Glitter follows the glue it was poured on (owner answer glitter-follow-pieces, "Follow the glue"; docs/GLITTER.md 1.3).
 *
 * Design (small and deterministic):
 *  - The deposit stays a card-sized lattice in card mm, never rewritten by a move. The glitter layer instead carries
 *    `follow = { glue, m }`: `glue` are the ids of the glue layers a pour landed on, `m` is a 2D affine map in canvas px
 *    (a, b, c, d, e, f: x' = a x + c y + e, y' = b x + d y + f) from where the deposit was made to where it is drawn now.
 *  - Every project edit passes `followGlitter(prev, next)` (state/store.ts updateProject). For each anchored glue layer it
 *    works out how that glue moved in this edit (its layer matrix before and after; a mirror, which negates the stroke
 *    points, is recognised too) and composes that map into `m`. It is exactly reversible: undo restores the snapshot.
 *  - The render draws the lattice through `m` (render/glitterPass.ts). A new pour or a blow first BAKES the deposit through
 *    `m` (`bakeBytes`, a nearest-slot resample into card space; flakes that land off the card count as gone) and resets `m`.
 *  - Rule when a glitter layer sits on several glue layers: it follows only when every one of them moved by the same map in
 *    one edit (a group move, turn, scale or mirror). If only some moved, the glitter stays put (OPEN owner decision).
 *
 * Pure and DOM-free. Everything here is plain float64 maths, so the result is identical on every machine.
 */
import { produce } from 'immer';
import type { GlitterLayer, GlueLayer, ID, Project } from '../model/types';
import { layerScaleXY } from '../engine/layerGeometry';
import { cloneDeposit, decodeDeposit, encodeDeposit, type Deposit } from './deposit/format';
import type { SimScene } from './simPort';

/** [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f (canvas px). */
export type Affine = readonly [number, number, number, number, number, number];
export interface GlitterFollow {
  /** The glue layers (ids) this layer's glitter sits on. */
  glue: ID[];
  m: Affine;
}

export const IDENTITY: Affine = [1, 0, 0, 1, 0, 0];

export const affMul = (p: Affine, q: Affine): Affine => [
  p[0] * q[0] + p[2] * q[1],
  p[1] * q[0] + p[3] * q[1],
  p[0] * q[2] + p[2] * q[3],
  p[1] * q[2] + p[3] * q[3],
  p[0] * q[4] + p[2] * q[5] + p[4],
  p[1] * q[4] + p[3] * q[5] + p[5],
];
export const affDet = (m: Affine): number => m[0] * m[3] - m[1] * m[2];
export function affInvert(m: Affine): Affine | null {
  const det = affDet(m);
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  const i = 1 / det;
  return [m[3] * i, -m[1] * i, -m[2] * i, m[0] * i, (m[2] * m[5] - m[3] * m[4]) * i, (m[1] * m[4] - m[0] * m[5]) * i];
}
export const affApply = (m: Affine, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export function affNear(a: Affine, b: Affine, eps = 1e-6): boolean {
  for (let i = 0; i < 6; i++) if (Math.abs(a[i] - b[i]) > eps * (1 + Math.abs(a[i]) + Math.abs(b[i]))) return false;
  return true;
}
export const isIdentity = (m: Affine | undefined | null, eps = 1e-9): boolean => !m || affNear(m, IDENTITY, eps);

/** A glue layer's own matrix, layer-local px to canvas px (the same as engine/Engine.ts `layerMatrix(layer, null)`). */
export function glueAffine(layer: Pick<GlueLayer, 'transform'>): Affine {
  const t = layer.transform;
  const [kx, ky] = layerScaleXY(t, 1);
  const fx = t.flipX ? -kx : kx;
  const c = Math.cos(t.rotation);
  const s = Math.sin(t.rotation);
  return [c * fx, s * fx, -s * ky, c * ky, t.x, t.y];
}

const MIRROR: Affine = [-1, 0, 0, 1, 0, 0];

/** True when `next` holds exactly the stroke points of `prev` with every x negated (what `applyFlip` does to a glue smear). */
function mirrored(prev: GlueLayer, next: GlueLayer): boolean {
  if (prev.strokes === next.strokes || prev.strokes.length !== next.strokes.length || !prev.strokes.length) return false;
  for (let i = 0; i < prev.strokes.length; i++) {
    const a = prev.strokes[i].points;
    const b = next.strokes[i].points;
    if (a.length !== b.length) return false;
    for (let j = 0; j < a.length; j++) if (Math.abs(a[j][0] + b[j][0]) > 1e-6 || Math.abs(a[j][1] - b[j][1]) > 1e-6) return false;
  }
  return true;
}

/** How the glue's paint moved between two states of the same layer, as a canvas-px map. Null = not measurable. */
export function glueDelta(prev: GlueLayer, next: GlueLayer): Affine | null {
  if (prev === next) return IDENTITY;
  const inv = affInvert(glueAffine(prev));
  if (!inv) return null;
  const nm = glueAffine(next);
  if (prev.strokes !== next.strokes) {
    // strokes were edited: a mirror moves the paint; painting, erasing or undoing a stroke does not move the glitter
    return mirrored(prev, next) ? affMul(affMul(nm, MIRROR), inv) : IDENTITY;
  }
  return affMul(nm, inv);
}

const hasFollow = (l: { kind: string }): l is GlitterLayer => l.kind === 'glitter' && !!(l as GlitterLayer).follow;

/**
 * The project after an edit, with every glitter layer's `follow.m` carried along with its glue. Returns `next` itself when
 * nothing follows (the common case: a pair of reference checks).
 */
export function followGlitter(prev: Project, next: Project): Project {
  if (prev === next || prev.layers === next.layers) return next;
  if (!next.layers.some(hasFollow)) return next;
  const before = new Map<string, GlueLayer>();
  for (const l of prev.layers) if (l.kind === 'glue') before.set(l.id, l);
  const after = new Map<string, GlueLayer>();
  for (const l of next.layers) if (l.kind === 'glue') after.set(l.id, l);
  const updates = new Map<string, Affine>();
  for (const l of next.layers) {
    if (!hasFollow(l)) continue;
    const f = l.follow as GlitterFollow;
    const maps: Affine[] = [];
    for (const gid of f.glue) {
      const a = before.get(gid);
      const b = after.get(gid);
      if (!a || !b) continue; // a deleted (or new) glue layer takes no part
      const d = glueDelta(a, b);
      if (d) maps.push(d);
    }
    if (!maps.length || maps.every((m) => isIdentity(m))) continue;
    if (!maps.every((m) => affNear(m, maps[0]))) continue; // only some of its glue moved: it stays (open decision)
    updates.set(l.id, affMul(maps[0], f.m));
  }
  if (!updates.size) return next;
  return produce(next, (d) => {
    for (const l of d.layers) {
      const m = updates.get(l.id);
      if (m && l.kind === 'glitter' && l.follow) l.follow = { glue: l.follow.glue.slice(), m: [m[0], m[1], m[2], m[3], m[4], m[5]] };
    }
  });
}

/** Stable text of a layer's follow state (a running job compares it to see that the glue did not move meanwhile). */
export const followKey = (l: GlitterLayer): string => (l.follow ? `${l.follow.glue.join(',')}|${l.follow.m.join(',')}` : '');

// ---------------------------------------------------------------------------------------------------------------------
// Bake: draw the deposit where it is now, into card space
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Resamples a deposit through `m` (canvas px) into a new deposit in card space. Each destination slot reads the source slot
 * under its centre (nearest, byte copied as it is). Source flakes whose slot centre lands off the card are counted into
 * `offCard`. Same input, same output.
 */
export function bakeDeposit(dep: Deposit, m: Affine, dpi: number): Deposit {
  const k = dpi / 25.4;
  const mm: Affine = [m[0], m[1], m[2], m[3], m[4] / k, m[5] / k];
  const inv = affInvert(mm);
  const out = cloneDeposit(dep);
  if (!inv) return out;
  for (let li = 0; li < dep.lattices.length; li++) {
    const src = dep.lattices[li];
    const dst = out.lattices[li];
    const p = src.pitchMm;
    dst.data.fill(0);
    for (let y = 0; y < src.h; y++) {
      for (let x = 0; x < src.w; x++) {
        const v = src.data[y * src.w + x];
        if (!v) continue;
        const [fx, fy] = affApply(mm, (x + 0.5) * p, (y + 0.5) * p);
        if (fx < 0 || fy < 0 || fx >= dep.wMm || fy >= dep.hMm) out.offCard += 1;
      }
    }
    for (let y = 0; y < dst.h; y++) {
      for (let x = 0; x < dst.w; x++) {
        const [sx, sy] = affApply(inv, (x + 0.5) * p, (y + 0.5) * p);
        const ix = Math.floor(sx / p);
        const iy = Math.floor(sy / p);
        if (ix < 0 || iy < 0 || ix >= src.w || iy >= src.h) continue;
        dst.data[y * dst.w + x] = src.data[iy * src.w + ix];
      }
    }
  }
  return out;
}

/** `bakeDeposit` on stored bytes. */
export function bakeBytes(bytes: Uint8Array, m: Affine, dpi: number): Uint8Array {
  return encodeDeposit(bakeDeposit(decodeDeposit(bytes), m, dpi));
}

// ---------------------------------------------------------------------------------------------------------------------
// Which glue a pour landed on
// ---------------------------------------------------------------------------------------------------------------------

function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  const qx = ax + t * dx - px;
  const qy = ay + t * dy - py;
  return qx * qx + qy * qy;
}

/**
 * The ids of the glue layers a pour touched: all glue the simulation saw for a pour over everything (`path` null), else
 * those with a stroke within the stream's reach of the dragged path (card mm).
 */
export function glueTouched(scene: SimScene, project: Pick<Project, 'layers'>, path: readonly (readonly [number, number])[] | null, streamMm: number): ID[] {
  const ids: ID[] = [];
  for (const g of scene.glue) {
    const layer = project.layers[g.order];
    if (!layer || layer.kind !== 'glue') continue;
    let hit = path === null;
    if (!hit) {
      scan: for (const s of g.strokes) {
        const reach = streamMm / 2 + s.widthMm / 2 + 1;
        const r2 = reach * reach;
        const pts = s.points;
        for (const q of path as readonly (readonly [number, number])[]) {
          if (pts.length === 1 ? (pts[0][0] - q[0]) ** 2 + (pts[0][1] - q[1]) ** 2 <= r2 : false) {
            hit = true;
            break scan;
          }
          for (let i = 1; i < pts.length; i++) {
            if (segDist2(q[0], q[1], pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= r2) {
              hit = true;
              break scan;
            }
          }
        }
      }
    }
    if (hit && !ids.includes(layer.id)) ids.push(layer.id);
  }
  return ids;
}

/** The anchors after a pour: what was already there plus the glue the pour touched. */
export function mergeAnchors(old: readonly ID[] | undefined, touched: readonly ID[]): ID[] {
  const out = [...(old ?? [])];
  for (const id of touched) if (!out.includes(id)) out.push(id);
  return out.slice(0, 32);
}
