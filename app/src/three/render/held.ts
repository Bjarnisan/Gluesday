/**
 * A piece in the hand (3D paper). While a drag moves, turns or sizes pieces, the card is not built again: the meshes of the card as it
 * was are moved to where the pointer is, lifted just clear of what is under them. When the hand lets go, the card is built in steps and
 * changes over in one frame (ThreeRenderer). No three.js and no GL here.
 */
import type { RenderInput, RenderLayer } from '../../render/contracts';
import { reachesEdge } from '../../model/cardShapes';
import { mat3Apply } from '../../render/glkit';
import type { Scene3D } from '../scene3d';

/** World mm (x right, y up): x' = a x + c y + e, y' = b x + d y + f. */
export type Move = readonly [a: number, b: number, c: number, d: number, e: number, f: number];

/** What the hand holds above what is under it, mm. */
export const HELD_GAP_MM = 0.6;
/** The cells that what lies under the hand is noted in, mm. */
const CELL_MM = 4;

/** Every field but those named is the very same value. */
function sameBut(a: object, b: object, but: readonly string[]): boolean {
  if (a === b) return true;
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (!but.includes(k) && x[k] !== y[k]) return false;
  return true;
}

/** Where `now` puts what `was` had: world mm. Null: the layer has no size there. */
export function moveOf(was: RenderLayer, now: RenderLayer, ppm: number): Move | null {
  const at = (m: RenderLayer['layerMatrix']) => {
    const [ox, oy] = mat3Apply(m, 0, 0), [ux, uy] = mat3Apply(m, 1000, 0), [vx, vy] = mat3Apply(m, 0, 1000);
    // (the frame in the world: its two axes per px of the layer, and its origin; world y is up)
    return [(ux - ox) / 1000 / ppm, -(uy - oy) / 1000 / ppm, (vx - ox) / 1000 / ppm, -(vy - oy) / 1000 / ppm, ox / ppm, -oy / ppm] as const;
  };
  const [a, b, c, d, e, f] = at(was.layerMatrix), [A, B, C, D, E, F] = at(now.layerMatrix);
  const det = a * d - c * b;
  if (!(Math.abs(det) > 1e-12)) return null;
  // T = now o was^-1
  const ia = d / det, ib = -b / det, ic = -c / det, id = a / det;
  const p = A * ia + C * ib, q = B * ia + D * ib, r = A * ic + C * id, s = B * ic + D * id;
  return [p, q, r, s, E - p * e - r * f, F - q * e - s * f];
}

/** What a layer notes down that no picture shows: what a tape holds is written on it as the first piece under it is pulled away. */
const NOT_SEEN = ['holds'];

/**
 * The layers that have only been moved since `was`, and where to. Null: something else is different as well, and the card has to be
 * built. (The marks a peeled piece leaves come with the card that is built at the end.) `whole`: also take a piece that was cut off
 * at the card's edge and is now whole in the hand, and note it there: its mesh has to be made anew, as it is now.
 */
export function movedSince(was: RenderInput, now: RenderInput, whole?: Set<string>): Map<string, Move> | null {
  if (!sameBut(was.project, now.project, ['layers', 'peels', 'updatedAt'])) return null;
  if (was.style !== now.style || was.backgroundImage !== now.backgroundImage || was.underImage !== now.underImage || was.workSurface !== now.workSurface) return null;
  if (was.candle || now.candle || was.layers.length !== now.layers.length) return null;
  const moved = new Map<string, Move>(), ppm = now.project.canvas.dpi / 25.4;
  for (let i = 0; i < now.layers.length; i++) {
    const a = was.layers[i], b = now.layers[i];
    if (a.layer.id !== b.layer.id) return null;
    const still = a.layerMatrix.every((v, k) => v === b.layerMatrix[k]);
    // (in the hand a piece is whole: that asks for no new mesh unless the one it was picked up with was trimmed; as it is let go, the
    // whole one goes on being shown until the card is built)
    const flips = a.layer.overEdge !== b.layer.overEdge, made = flips && b.layer.overEdge === 'out' && reachesEdge(was.project, a.layer);
    if (made && !whole) return null;
    const hand = flips ? ['overEdge', ...NOT_SEEN] : NOT_SEEN;
    if (made) whole!.add(b.layer.id);
    if (still) {
      // (whole in the hand, or trimmed again as it is let go, the piece is built anew: only for that)
      // (its transform may be a new object of the same values: the matrix says it is where it was)
      if (!sameBut(a.layer, b.layer, ['transform', ...hand]) || (a.built !== b.built && !flips)) return null;
      continue;
    }
    if (!sameBut(a.layer, b.layer, ['transform', ...hand])) return null;
    const m = moveOf(a, b, ppm);
    if (!m) return null;
    moved.set(b.layer.id, m);
  }
  return moved;
}

/**
 * Has fire been at the card between these two, or been taken back, with everything still where it was? Then the picture from before can stay until the
 * card is built anew (ThreeRenderer.rebuilt). A thing that was moved as well would jump back in it.
 */
export function burntSince(was: RenderInput, now: RenderInput): boolean {
  if (was.project.id !== now.project.id || was.project.canvas !== now.project.canvas) return false;
  let burnt = was.project.burn !== now.project.burn;
  const before = new Map(was.layers.map((rl) => [rl.layer.id, rl]));
  for (const rl of now.layers) {
    const old = before.get(rl.layer.id);
    if (!old) continue;
    // (or its pieces have only now come)
    if (old.layer.burn !== rl.layer.burn || (rl.layer.burn && old.layer === rl.layer && old.built !== rl.built)) burnt = true;
    if (!old.layerMatrix.every((v, k) => v === rl.layerMatrix[k])) return false;
  }
  return burnt;
}

/** Whether all that was moved has something to move in `scene` (a drawing on a piece that stays has not). */
export function canHold(scene: Scene3D, moved: ReadonlyMap<string, Move>, unseen: (layerId: string) => boolean): boolean {
  const shaped = new Set([...scene.sheets, ...scene.solids].map((s) => s.layerId));
  const host = new Map(scene.sheets.map((s) => [s.id, s.layerId ?? '']));
  const along = new Set(scene.inks.filter((q) => moved.has(host.get(q.sheet) ?? '')).map((q) => q.layerId));
  return !scene.leaves && [...moved.keys()].every((id) => shaped.has(id) || along.has(id) || unseen(id));
}

/** The highest thing in each cell of the card that the held pieces may come over. */
export interface Under {
  x0: number;
  y0: number;
  w: number;
  h: number;
  z: Float32Array;
}

type Box = [number, number, number, number];
function boxOf(positions: Float32Array[]): Box {
  const b: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of positions) for (let i = 0; i < p.length; i += 3) {
    b[0] = Math.min(b[0], p[i]);
    b[1] = Math.min(b[1], p[i + 1]);
    b[2] = Math.max(b[2], p[i]);
    b[3] = Math.max(b[3], p[i + 1]);
  }
  return b;
}

/** What is under the held layers on their way: all that stays, but not what lay on them when they were picked up. */
export function underOf(scene: Scene3D, held: ReadonlySet<string>): Under {
  const room = 30, x0 = -room, y0 = -scene.heightMm - room;
  const w = Math.ceil((scene.widthMm + 2 * room) / CELL_MM), h = Math.ceil((scene.heightMm + 2 * room) / CELL_MM);
  const z = new Float32Array(w * h).fill(scene.cardThicknessMm);
  const mine = (id: string | null) => held.has(id ?? '');
  const own = boxOf(scene.sheets.filter((s) => mine(s.layerId)).map((s) => s.mesh.position));
  const lowest = scene.sheets.findIndex((s) => mine(s.layerId));
  const onIt = (p: Float32Array): boolean => {
    const b = boxOf([p]);
    return b[0] < own[2] && own[0] < b[2] && b[1] < own[3] && own[1] < b[3];
  };
  const stamp = (p: Float32Array): void => {
    for (let i = 0; i < p.length; i += 3) {
      const u = Math.floor((p[i] - x0) / CELL_MM), v = Math.floor((p[i + 1] - y0) / CELL_MM);
      if (u >= 0 && v >= 0 && u < w && v < h && p[i + 2] > z[v * w + u]) z[v * w + u] = p[i + 2];
    }
  };
  scene.sheets.forEach((s, n) => {
    if (mine(s.layerId) || s.kind === 'film') return;
    if (s.kind !== 'card' && lowest >= 0 && n > lowest && onIt(s.mesh.position)) return;
    stamp(s.mesh.position);
  });
  for (const s of scene.solids) if (!mine(s.layerId) && !(lowest >= 0 && (s.above ?? 0) > lowest && onIt(s.mesh.position))) stamp(s.mesh.position);
  return { x0, y0, w, h, z };
}

/** How high the held meshes have to be to pass over all that is under them where they are now, mm. */
export function liftNeeded(scene: Scene3D, moved: ReadonlyMap<string, Move>, under: Under): number {
  let need = 0;
  for (const s of [...scene.sheets, ...scene.solids]) {
    const m = moved.get(s.layerId ?? '');
    if (!m || s.kind === 'film') continue;
    const p = s.mesh.position;
    for (let i = 0; i < p.length; i += 3) {
      const u = Math.floor((m[0] * p[i] + m[2] * p[i + 1] + m[4] - under.x0) / CELL_MM), v = Math.floor((m[1] * p[i] + m[3] * p[i + 1] + m[5] - under.y0) / CELL_MM);
      if (u >= 0 && v >= 0 && u < under.w && v < under.h) need = Math.max(need, under.z[v * under.w + u] - p[i + 2]);
    }
  }
  return need + HELD_GAP_MM;
}

export interface Shape {
  position: Float32Array;
  normal: Float32Array;
}

/** A mesh moved and lifted; the mesh itself is left alone. */
export function movedShape(mesh: Shape, [a, b, c, d, e, f]: Move, lift: number): Shape {
  const from = mesh.position, n = mesh.normal, position = new Float32Array(from.length), normal = new Float32Array(n.length);
  // (normals turn with the inverse transpose)
  const det = a * d - c * b || 1, p = d / det, q = -b / det, r = -c / det, s = a / det;
  for (let i = 0; i < from.length; i += 3) {
    position[i] = a * from[i] + c * from[i + 1] + e;
    position[i + 1] = b * from[i] + d * from[i + 1] + f;
    position[i + 2] = from[i + 2] + lift;
    const x = p * n[i] + q * n[i + 1], y = r * n[i] + s * n[i + 1], z = n[i + 2], l = Math.hypot(x, y, z) || 1;
    normal[i] = x / l;
    normal[i + 1] = y / l;
    normal[i + 2] = z / l;
  }
  return { position, normal };
}
