/**
 * Does a piece lie on hot glue? A piece that was laid onto a bead of hot glue is held by that glue: its own glue (the
 * glue stick or white glue of its look, with its smears beside the piece) is not there. One rule for every view.
 *
 * "On hot glue": a hot-glue layer below the piece in the draw order has a stroke that runs under the piece's outline.
 */
import type { BuiltPiece } from '../build/types';
import { layerFootprints } from '../engine/stacking';
import type { RenderLayer } from '../render/contracts';
import { mat3Invert, mat3Mul } from '../render/glkit';

/** Even-odd: is the point inside these rings? */
export function insideRings(rings: readonly (readonly (readonly [number, number])[])[], x: number, y: number): boolean {
  let inside = false;
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  return inside;
}

/** Does this line of points (a dot when it is one point) run under the rings? Looked at every `step` along it. */
export function runsUnder(rings: readonly (readonly (readonly [number, number])[])[], pts: readonly (readonly [number, number])[], step: number): boolean {
  for (let n = 0; n < pts.length; n++) {
    const [x0, y0] = pts[n];
    if (insideRings(rings, x0, y0)) return true;
    if (n + 1 >= pts.length) break;
    const [x1, y1] = pts[n + 1], parts = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step);
    for (let q = 1; q < parts; q++) if (insideRings(rings, x0 + ((x1 - x0) * q) / parts, y0 + ((y1 - y0) * q) / parts)) return true;
  }
  return false;
}

const told = new WeakMap<BuiltPiece, { key: string; on: boolean }>();

/** `layers`: the shown layers in the draw order (what is hidden, also by a group, never gets here); `rl`: the piece's own. */
export function liesOnHotGlue(layers: readonly RenderLayer[] | undefined, rl: RenderLayer, piece: BuiltPiece, pxPerMm: number): boolean {
  const at = layers ? layers.indexOf(rl) : -1;
  if (at <= 0 || !rl.built) return false;
  const hot = layers!.slice(0, at).filter((o) => o.layer.kind === 'glue' && o.layer.glue === 'hot-glue' && (o.layer.opacity ?? 1) > 0.001 && o.layer.strokes.length > 0);
  if (!hot.length) return false;
  let key = `${rl.built.version}|${Array.from(rl.layerMatrix, (v) => Math.round(v * 100)).join()}`;
  for (const o of hot) {
    if (o.layer.kind !== 'glue') continue;
    let h = 2166136261;
    for (const s of o.layer.strokes) for (const [x, y] of s.points) { h = Math.imul(h ^ Math.round(x * 4), 16777619); h = Math.imul(h ^ Math.round(y * 4), 16777619); }
    key += `|${o.layer.id}.${h >>> 0}.${Array.from(o.layerMatrix, (v) => Math.round(v * 100)).join()}`;
  }
  const was = told.get(piece);
  if (was?.key === key) return was.on;
  let on = false;
  for (const o of hot) {
    if (on || o.layer.kind !== 'glue') continue;
    // (the piece's outline in the glue layer's own units, where its strokes are)
    const g = layerFootprints({ ...rl.built, pieces: [piece] }, mat3Mul(mat3Invert(o.layerMatrix), rl.layerMatrix))[0];
    if (!g) continue;
    on = o.layer.strokes.some((s) => runsUnder(g.rings, s.points, 0.5 * pxPerMm));
  }
  told.set(piece, { key, on });
  return on;
}
