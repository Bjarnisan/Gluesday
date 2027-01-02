/**
 * A sheet is pressed down by what is glued over it (Project.liesAs): a corner or an edge that stood up is squashed flat where another piece was stuck on top of it and rubbed down.
 * Without this the upper sheet, which follows closely what is under it (lieDown.ts), showed a loose corner below as a pebble under the paper. What is left is a little spring: a tenth of a
 * mm in card stock, next to nothing in printer paper, and more here and there where a poor hand did not press. Beside the cover it may stand up again, no steeper than
 * that paper can go.
 * What holds its height on purpose is not touched: this takes away only what a sheet has over the way it was laid. Pure; millimetres, y up.
 */
import { fbmAt } from '../../geometry/noise';
import { isStuckDown } from '../../glue/stuckDown';
import { layerFootprints } from '../../engine/stacking';
import type { RenderLayer } from '../../render/contracts';
import { handOf } from './lieDown';
import type { Grid } from './heightfield';

type Box = { x0: number; y0: number; x1: number; y1: number };
/** A piece that was glued down: its place among the layers and in its own, its outline, how well it was pressed. */
export interface Cover { layer: number; piece: number; box: Box; rings: [number, number][][]; poor: number; seed: number }
/** Over the box of one sheet, cell by cell: how high it may still stand over the way it was laid, mm. */
export interface Pressed { x0: number; y0: number; w: number; h: number; left: Float32Array }

const CELL_MM = 1;
/** Of a sheet of this stiffness: how high it springs up under a cover, mm. */
const springMm = (stiffness: number): number => 0.01 + 0.15 * stiffness * stiffness;
/** ... over so many mm beside the cover it begins to rise, and so much of the steepest slope it takes: nothing forces it up. */
const BEGINS_MM = 2, GENTLY = 0.55;
/** From here on it is as free as without a cover: so a piece that is put down changes nothing further off. */
const FREE_MM = 15, FREE = 99;
/** The worst hand leaves up to so much more, mm, over spots of about this size. */
const MISSED_MM = 0.2, SPOT_MM = 10;

/** All pieces that were glued down flat and press on what lies under them; `raisedMm`: one that stands so high stands on something. */
export function coversOf(layers: readonly RenderLayer[], ppm: number, raisedMm: number): Cover[] {
  const out: Cover[] = [];
  layers.forEach((rl, layer) => {
    if (!rl.built || (rl.layer.opacity ?? 1) <= 0.001 || !rl.built.pieces.some((p) => !p.ink && isStuckDown(p) && rl.elevationMm + p.elevationMm < raisedMm)) return;
    layerFootprints(rl.built, rl.layerMatrix).forEach((f, piece) => {
      const p = rl.built!.pieces[piece];
      if (p.ink || !isStuckDown(p) || rl.elevationMm + p.elevationMm >= raisedMm) return;
      out.push({ layer, piece, box: { x0: f.box.x0 / ppm, y0: -f.box.y1 / ppm, x1: f.box.x1 / ppm, y1: -f.box.y0 / ppm }, rings: f.rings.map((r) => r.map(([x, y]): [number, number] => [x / ppm, -y / ppm])), poor: 1 - handOf(p), seed: p.seed });
    });
  });
  return out;
}

type Rings = readonly (readonly (readonly [number, number])[])[];
/** Is this place inside these rings (even-odd)? */
export function inRings(rings: Rings, x: number, y: number): boolean {
  let c = false;
  for (const r of rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) if (r[i][1] > y !== r[k][1] > y && x < r[i][0] + ((r[k][0] - r[i][0]) * (y - r[i][1])) / (r[k][1] - r[i][1])) c = !c;
  return c;
}
/** Does it reach over the rim of a sheet with this outline? One that lies wholly in the middle rides on the bow the sheet has: it pressed a hollow round itself into a wing. */
function overRim(c: Cover, rings: Rings): boolean {
  for (const r of rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) {
    const [ax, ay] = r[k], [bx, by] = r[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
    for (let q = 0; q < n; q++) { const x = ax + ((bx - ax) * q) / n, y = ay + ((by - ay) * q) / n; if (x > c.box.x0 && x < c.box.x1 && y > c.box.y0 && y < c.box.y1 && inRings(c.rings, x, y)) return true; }
  }
  return false;
}

/**
 * In 3D paper: how much of the bow of a sheet is gone because others were glued over its rim, 0..1, by how much of its length they take up. In three steps, and for the whole sheet: one
 * works there, and a sheet that went by each place of what lies on it was laid anew, with all that lies on it, whenever a piece was moved.
 */
export function flattened(covers: readonly Cover[], layer: number, piece: number, box: Box, rings: () => Rings): number {
  const wide = box.x1 - box.x0 >= box.y1 - box.y0, [from, to]: readonly ['x0' | 'y0', 'x1' | 'y1'] = wide ? ['x0', 'x1'] : ['y0', 'y1'], parts: [number, number][] = [];
  let own: Rings | null = null;
  for (const c of covers) {
    if (!(c.layer > layer || (c.layer === layer && c.piece > piece)) || !(c.box.x0 < box.x1 && box.x0 < c.box.x1 && c.box.y0 < box.y1 && box.y0 < c.box.y1)) continue;
    if (overRim(c, (own ??= rings()))) parts.push([Math.max(box[from], c.box[from]), Math.min(box[to], c.box[to])]);
  }
  let taken = 0, at = -Infinity;
  for (const [a, b] of parts.sort((p, q) => p[0] - q[0])) if (b > at) (taken += b - Math.max(a, at)), (at = b);
  const share = taken / (box[to] - box[from]);
  return share > 0.45 ? 1 : share > 0.15 ? 0.5 : 0;
}

/** So much of what its loose edges stand up is gone with the bow, where all of a sheet lies close to what is glued over it: on a strip, no wider than twice what is free beside a cover (FREE_MM). */
export const RUBBED_FLAT = 0.9;
export function isStrip(rings: Rings): boolean {
  let area = 0, round = 0;
  for (const r of rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) (area += (r[k][0] * r[i][1] - r[i][0] * r[k][1]) / 2), (round += Math.hypot(r[i][0] - r[k][0], r[i][1] - r[k][1]));
  return Math.abs(area) < FREE_MM * round;
}

/** Does one of them cover all of this outline: nothing of it is to be seen, and a snippet no thicker than paper lifts nothing that is pressed on it. */
export const coveredBy = (covers: readonly Cover[], layer: number, piece: number, rings: Rings): boolean => covers.some((c) => (c.layer > layer || (c.layer === layer && c.piece > piece)) && rings.every((r) => r.every(([x, y]) => x > c.box.x0 && x < c.box.x1 && y > c.box.y0 && y < c.box.y1 && inRings(c.rings, x, y))));

/** What presses on the sheet in `box`, with this outline, that is piece `piece` of layer `layer`. Null: nothing does. */
export function pressedUnder(covers: readonly Cover[], layer: number, piece: number, box: Box, rings: Rings, stiffness: number, steep: number): Pressed | null {
  const over = covers.filter((c) => (c.layer > layer || (c.layer === layer && c.piece > piece)) && c.box.x0 < box.x1 && box.x0 < c.box.x1 && c.box.y0 < box.y1 && box.y0 < c.box.y1 && overRim(c, rings));
  if (!over.length) return null;
  const x0 = Math.floor(box.x0) - 2, y0 = Math.floor(box.y0) - 2, w = Math.ceil(box.x1) + 3 - x0, h = Math.ceil(box.y1) + 3 - y0, far = new Float32Array(w * h).fill(99), poor = new Float32Array(w * h).fill(1), seed = new Int32Array(w * h);
  let any = false;
  for (const c of over) for (let j = Math.max(0, Math.ceil(c.box.y0 - y0)); j < h && y0 + j <= c.box.y1; j++) {
    // (even-odd, line by line)
    const y = y0 + j * CELL_MM + 1e-4, xs: number[] = [];
    for (const r of c.rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) if (r[i][1] > y !== r[k][1] > y) xs.push(r[i][0] + ((r[k][0] - r[i][0]) * (y - r[i][1])) / (r[k][1] - r[i][1]));
    xs.sort((a, b) => a - b);
    for (let n = 0; n + 1 < xs.length; n += 2) for (let i = Math.max(0, Math.ceil(xs[n] - x0)); i < w && x0 + i <= xs[n + 1]; i++) {
      const q = j * w + i;
      any = true;
      // (the best of the hands that pressed here)
      if (far[q] || c.poor < poor[q]) (poor[q] = c.poor), (seed[q] = c.seed);
      far[q] = 0;
    }
  }
  if (!any) return null;
  const from = (q: number, p: number, mm: number): void => { if (far[p] + mm < far[q]) (far[q] = far[p] + mm), (poor[q] = poor[p]), (seed[q] = seed[p]); };
  for (let j = 0, q = 0; j < h; j++) for (let i = 0; i < w; i++, q++) { if (i) from(q, q - 1, 1); if (j) { from(q, q - w, 1); if (i) from(q, q - w - 1, Math.SQRT2); if (i < w - 1) from(q, q - w + 1, Math.SQRT2); } }
  for (let j = h - 1, q = w * h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--, q--) { if (i < w - 1) from(q, q + 1, 1); if (j < h - 1) { from(q, q + w, 1); if (i) from(q, q + w - 1, Math.SQRT2); if (i < w - 1) from(q, q + w + 1, Math.SQRT2); } }
  const spring = springMm(stiffness), spots = new Map<number, (x: number, y: number) => number>(), left = new Float32Array(w * h);
  for (let q = 0; q < left.length; q++) {
    const d = far[q];
    left[q] = d >= FREE_MM ? FREE : Math.min(FREE, spring + (GENTLY * steep * d * d) / (d + BEGINS_MM) / (1 - (d / FREE_MM) ** 4));
    if (poor[q] < 0.05 || d > 8) continue;
    let at = spots.get(seed[q]);
    if (!at) spots.set(seed[q], (at = fbmAt(seed[q] ^ 0x71c3, SPOT_MM, 2)));
    left[q] += MISSED_MM * poor[q] * poor[q] * Math.max(0, 2 * at(x0 + (q % w), y0 + Math.floor(q / w))) * (1 - d / 8);
  }
  return { x0, y0, w, h, left };
}

/** `left` between the cells. */
function leftAt({ x0, y0, w, h, left: a }: Pressed, x: number, y: number): number {
  const u = Math.min(w - 1.001, Math.max(0, x - x0)), v = Math.min(h - 1.001, Math.max(0, y - y0)), i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, q = j * w + i;
  return (a[q] * (1 - s) + a[q + 1] * s) * (1 - t) + (a[q + w] * (1 - s) + a[q + w + 1] * s) * t;
}
/** The lower of the two, and where they are about the same, softly a little less. */
const within = (up: number, most: number): number => up / (1 + (up / most) ** 4) ** 0.25;
/** What stood `up` mm over the way it was laid (or under it, a bow goes both ways), pressed down. */
export const heldUnder = (p: Pressed, x: number, y: number, up: number): number => Math.sign(up) * within(Math.abs(up), leftAt(p, x, y));
/** Takes away from `b` what it has over `laid`, where it is pressed. */
export function pressFlat(b: Grid, laid: Float32Array, p: Pressed): void {
  for (let j = 0, k = 0; j < b.h; j++) for (let i = 0; i < b.w; i++, k++) {
    const up = b.z[k] - laid[k];
    if (up > 1e-3) b.z[k] = laid[k] + heldUnder(p, b.x0 + i * b.cell, b.y0 + j * b.cell, up);
  }
}
