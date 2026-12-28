/**
 * Where the flakes of a deposit lie, as a few boxes in card mm. A pour on one patch of glue covers a small part of the card, and a
 * drag of that glue then changes the picture only there (render/influence.ts). Pure; worked out once per deposit, whose bytes never
 * change once it is stored (a move puts a map in the layer: glitter/follow.ts).
 */
import { STAT_BELOW_PX } from '../render/look';
import type { Deposit } from './format';

/** x0, y0, x1, y1 in card mm. */
export type MmBox = [number, number, number, number];

/** So many boxes at most: each may become a picture of its own. */
export const MOST_PLACES = 6;
/** Flakes this near each other belong together (mm); wider where that gives too many places to compare. */
const CELL_MM = 6;
const MOST_CELLS_APART = 48;
/** How far beyond its slots a lattice is drawn, in slots (glitter/render/glitterPass.ts u_box: a flake reaches out of its slot). */
export const BESIDE_SLOTS = 1.5;

const area = (b: MmBox): number => (b[2] - b[0]) * (b[3] - b[1]);
const both = (a: MmBox, b: MmBox): MmBox => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

/** The occupied part of every cell of a grid over the card. */
function cells(dep: Deposit, cell: number): Map<string, MmBox> {
  const out = new Map<string, MmBox>();
  for (const { data, w, h, pitchMm: p } of dep.lattices)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (!data[y * w + x]) continue;
        const key = `${Math.floor((x * p) / cell)},${Math.floor((y * p) / cell)}`, b = out.get(key);
        const x0 = (x - BESIDE_SLOTS) * p, y0 = (y - BESIDE_SLOTS) * p, x1 = (x + 1 + BESIDE_SLOTS) * p, y1 = (y + 1 + BESIDE_SLOTS) * p;
        if (!b) out.set(key, [x0, y0, x1, y1]);
        else {
          if (x0 < b[0]) b[0] = x0;
          if (y0 < b[1]) b[1] = y0;
          if (x1 > b[2]) b[2] = x1;
          if (y1 > b[3]) b[3] = y1;
        }
      }
  return out;
}

/** Cells that touch, corner to corner too, as one box each. */
function clusters(grid: Map<string, MmBox>): MmBox[] {
  const left = new Map(grid), out: MmBox[] = [];
  for (const start of grid.keys()) {
    if (!left.has(start)) continue;
    let box = left.get(start)!;
    left.delete(start);
    for (const todo = [start]; todo.length; ) {
      const [i, j] = todo.pop()!.split(',').map(Number);
      for (let v = j - 1; v <= j + 1; v++)
        for (let u = i - 1; u <= i + 1; u++) {
          const key = `${u},${v}`, b = left.get(key);
          if (!b) continue;
          left.delete(key);
          box = both(box, b);
          todo.push(key);
        }
    }
    out.push(box);
  }
  return out;
}

function work(dep: Deposit): MmBox[] {
  let list: MmBox[] = [];
  for (let cell = CELL_MM; ; cell *= 2) {
    list = clusters(cells(dep, cell));
    if (list.length <= MOST_CELLS_APART) break;
  }
  // the two that waste least together, until they are few
  while (list.length > 1) {
    let at: [number, number] = [0, 1], least = Infinity;
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const more = area(both(list[i], list[j])) - area(list[i]) - area(list[j]);
        if (more < least) (least = more), (at = [i, j]);
      }
    if (list.length <= MOST_PLACES && least > 0) break;
    const one = both(list[at[0]], list[at[1]]);
    list = [...list.filter((_, n) => n !== at[0] && n !== at[1]), one];
  }
  return list;
}

/** So near (target px) to the line between two pixels the last bit of a place says on which side it is, and with room to spare. */
const ON_THE_LINE_PX = 2e-3;
/**
 * Flakes smaller than a pixel: one number per pixel says how it glints, and which number that is comes from rounding the pixel's place on
 * the glitter down (glitter/render/shaders.ts, the statistical path). Where the pixels lie on the lines between two numbers (a pour moved by
 * half a pixel, or turned: then some always do) the last bit decides, and that is another one in a small frame. `m`: the move of its glue in
 * canvas px, `pic`: target px per canvas px and the canvas px of the picture's corner.
 */
export function glintsUnsure(dep: Pick<Deposit, 'lattices'>, m: readonly number[] | undefined, pxPerMm: number, pic: { k: number; x: number; y: number }): boolean {
  const [a, b, c, d, e, f] = m ?? [1, 0, 0, 1, 0, 0], size = Math.sqrt(Math.abs(a * d - b * c));
  if (!dep.lattices.some((l) => l.pitchMm * pxPerMm * pic.k * size < STAT_BELOW_PX + 0.01)) return false;
  if (Math.max(Math.abs(b), Math.abs(c), Math.abs(Math.abs(a) - size), Math.abs(Math.abs(d) - size)) > 1e-6 * size) return true;
  return [(pic.x - e) * pic.k + 0.5, (pic.y - f) * pic.k + 0.5].some((v) => Math.abs(v - Math.round(v)) < ON_THE_LINE_PX);
}

const kept = new WeakMap<Deposit, MmBox[]>();
/** Boxes that hold every flake of the deposit with all that is drawn of it. None: it is empty. */
export function flakePlaces(dep: Deposit): MmBox[] {
  let out = kept.get(dep);
  if (!out) kept.set(dep, (out = work(dep)));
  return out;
}
