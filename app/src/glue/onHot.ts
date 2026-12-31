/**
 * Does a piece lie on hot glue? A piece that was laid onto a bead of hot glue is held by that glue: its own glue (the
 * glue stick or white glue of its look, with its smears beside the piece) is not there. One rule for every view.
 *
 * "On hot glue": a hot-glue layer below the piece in the draw order has a stroke that runs under the piece's outline.
 */
import type { BuiltPiece } from '../build/types';
import { layerFootprints } from '../engine/stacking';
import type { RenderLayer } from '../render/contracts';
import { mat3Invert, mat3Mul, type Mat3 } from '../render/glkit';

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
  // The rings' box, 1 unit wider: a point outside it is outside every ring, so it is not tested (same answer, far fewer
  // tests while a piece is dragged over a card with long beads). The unit keeps float rounding at the box edge harmless.
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const r of rings) for (const [x, y] of r) (bx0 = Math.min(bx0, x)), (by0 = Math.min(by0, y)), (bx1 = Math.max(bx1, x)), (by1 = Math.max(by1, y));
  bx0 -= 1; by0 -= 1; bx1 += 1; by1 += 1;
  const under = (x: number, y: number): boolean => x >= bx0 && x <= bx1 && y >= by0 && y <= by1 && insideRings(rings, x, y);
  for (let n = 0; n < pts.length; n++) {
    const [x0, y0] = pts[n];
    if (under(x0, y0)) return true;
    if (n + 1 >= pts.length) break;
    const [x1, y1] = pts[n + 1];
    // (every point looked at between the two lies in their box: none can be under when that box misses the rings')
    if (Math.max(x0, x1) < bx0 || Math.min(x0, x1) > bx1 || Math.max(y0, y1) < by0 || Math.min(y0, y1) > by1) continue;
    const parts = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step);
    for (let q = 1; q < parts; q++) if (under(x0 + ((x1 - x0) * q) / parts, y0 + ((y1 - y0) * q) / parts)) return true;
  }
  return false;
}

/**
 * Where a piece lies, for a key: moved by a hundredth of a px, turned or sized by a hundred-thousandth. (All to a hundredth, a turn of a
 * sixth of a degree was no change, and what was worked out before it stayed: 0.1 mm off at the ends of a piece.)
 */
export const placeKey = (m: Mat3): string => Array.from(m, (v, i) => Math.round(v * (i < 6 ? 1e5 : 100))).join();

const told = new WeakMap<BuiltPiece, { key: string; on: boolean }>();

/** `layers`: the shown layers in the draw order (what is hidden, also by a group, never gets here); `rl`: the piece's own. */
export function liesOnHotGlue(layers: readonly RenderLayer[] | undefined, rl: RenderLayer, piece: BuiltPiece, pxPerMm: number): boolean {
  const at = layers ? layers.indexOf(rl) : -1;
  if (at <= 0 || !rl.built) return false;
  const hot = layers!.slice(0, at).filter((o) => o.layer.kind === 'glue' && o.layer.glue === 'hot-glue' && (o.layer.opacity ?? 1) > 0.001 && o.layer.strokes.length > 0);
  if (!hot.length) return false;
  let key = `${rl.built.version}|${placeKey(rl.layerMatrix)}`;
  for (const o of hot) {
    if (o.layer.kind !== 'glue') continue;
    let h = 2166136261;
    for (const s of o.layer.strokes) for (const [x, y] of s.points) { h = Math.imul(h ^ Math.round(x * 4), 16777619); h = Math.imul(h ^ Math.round(y * 4), 16777619); }
    key += `|${o.layer.id}.${h >>> 0}.${placeKey(o.layerMatrix)}`;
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
