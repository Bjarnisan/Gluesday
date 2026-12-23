/**
 * The free tips of a piece: teeth, the points of a star, pointed leaf ends, the arms of a snowflake. A tip is what a disc that fits well
 * into the broad part of the piece cannot reach. So a square corner is none, nor the stroke of a letter or anything round.
 */
import type { BuiltPiece } from '../../build/types';

const CELL_MM = 0.6;
/** The disc, as a share of the broadest part, and no larger than this, mm. */
const DISC = 0.6, DISC_MM = 14;
/** It must reach out this many disc radii: a corner of 60 degrees does by 1, one of 90 by 0.41. */
const SHARP = 0.5;
/** A tip bends up from its root: its end is this share of its length high, and no higher than so many mm. */
const RISE = 0.26, HIGHEST_MM = 3;

/** Distances (mm) from the cells that are 0, in two passes over a grid of `cell` mm; the others start large. */
export function chamfer(far: Float32Array, w: number, h: number, cell: number): void {
  const D = cell, Q = cell * Math.SQRT2;
  const see = (k: number, x: number, y: number, d: number): void => { if (x >= 0 && y >= 0 && x < w && y < h) far[k] = Math.min(far[k], far[y * w + x] + d); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y * w + x; see(k, x - 1, y, D); see(k, x, y - 1, D); see(k, x - 1, y - 1, Q); see(k, x + 1, y - 1, Q); }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const k = y * w + x; see(k, x + 1, y, D); see(k, x, y + 1, D); see(k, x + 1, y + 1, Q); see(k, x - 1, y + 1, Q); }
}

interface Tips { w: number; h: number; /** How far out along its tip a cell lies, mm. */ out: Float32Array; /** Its tip, from 1; 0 = none. */ of: Int32Array; long: number[]; /** The disc's radius, mm. */ disc: number }
const found = new WeakMap<BuiltPiece, Tips>();

function find(p: BuiltPiece, mm: number): Tips {
  const f = CELL_MM / mm, w = Math.max(3, Math.ceil(p.width / f)), h = Math.max(3, Math.ceil(p.height / f)), n = w * h;
  const inner = new Float32Array(n), core = new Float32Array(n).fill(1e6), out = new Float32Array(n), of = new Int32Array(n), long: number[] = [];
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
    const x = Math.floor((i + 0.5) * f), y = Math.floor((j + 0.5) * f);
    inner[k] = x < p.width && y < p.height && p.fields[4 * (y * p.width + x)] > 0 ? 1e6 : 0;
  }
  const inside = Uint8Array.from(inner, (v) => (v > 0 ? 1 : 0));
  chamfer(inner, w, h, CELL_MM);
  let deep = 0;
  for (const v of inner) if (v < 1e5 && v > deep) deep = v;
  const disc = Math.min(DISC_MM, DISC * deep), made = { w, h, out, of, long, disc };
  if (disc < 1.5 * CELL_MM) return made;
  for (let k = 0; k < n; k++) if (inner[k] >= disc) core[k] = 0;
  chamfer(core, w, h, CELL_MM);
  // (such distances are up to 8 % too long)
  const root = 1.17 * disc;
  for (let k = 0; k < n; k++) if (inside[k] && core[k] < 1e5) out[k] = Math.max(0, core[k] - root);
  const todo: number[] = [];
  for (let s = 0; s < n; s++) {
    if (!(out[s] > 0) || of[s]) continue;
    const id = long.length + 1, cells = [s];
    let most = 0;
    of[s] = id;
    todo.push(s);
    while (todo.length) {
      const k = todo.pop()!, x = k % w;
      most = Math.max(most, out[k]);
      for (const q of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) if (q >= 0 && q < n && !of[q] && out[q] > 0) (of[q] = id), cells.push(q), todo.push(q);
    }
    if (most + 0.12 * disc < SHARP * disc || most < 1.5 * CELL_MM) for (const k of cells) (out[k] = 0), (of[k] = -1);
    else long.push(most);
  }
  return made;
}

/**
 * How far the tips stand up at (x, y), mm of the flat sheet, y down. `by`: how freely tip number n rises, about 1; `slim`: its length against the disc
 * (a point of 60 degrees 0.8, of 45 1.4, of 36 2). `bows`: 1 = stiff, straight from its root; more = it bends on up towards its end. Null: the piece has none.
 */
export function tipsOf(p: BuiltPiece, mm: number, by: (n: number, slim: number, all: readonly number[]) => number, bows = 1.15): ((x: number, y: number) => number) | null {
  let t = found.get(p);
  if (!t) found.set(p, (t = find(p, mm)));
  const { w, h, out, of, long, disc } = t;
  if (!long.length) return null;
  const top = long.map((l, i) => Math.min(HIGHEST_MM, RISE * l) * by(i, l / disc, long));
  if (!top.some((v) => v > 0)) return null;
  // (the outline runs between the cells: they go on a little beyond it)
  const z = new Float32Array(w * h).fill(-1);
  for (let k = 0; k < z.length; k++) if (of[k] > 0) z[k] = top[of[k] - 1] * (out[k] / long[of[k] - 1]) ** bows; else if (p.fields[4 * (Math.min(p.height - 1, Math.floor(((Math.floor(k / w) + 0.5) * CELL_MM) / mm)) * p.width + Math.min(p.width - 1, Math.floor((((k % w) + 0.5) * CELL_MM) / mm)))] > 0) z[k] = 0;
  for (let pass = 0; pass < 3; pass++) {
    const old = z.slice();
    for (let k = 0; k < z.length; k++) {
      if (old[k] >= 0) continue;
      const x = k % w;
      let s = 0, n = 0;
      for (const q of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) if (q >= 0 && q < z.length && old[q] >= 0) (s += old[q]), n++;
      if (n) z[k] = s / n;
    }
  }
  return (x, y) => {
    const fx = Math.min(w - 1.001, Math.max(0, x / CELL_MM - 0.5)), fy = Math.min(h - 1.001, Math.max(0, y / CELL_MM - 0.5)), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, k = j * w + i;
    const at = (q: number): number => Math.max(0, z[q]);
    return (at(k) * (1 - u) + at(k + 1) * u) * (1 - v) + (at(k + w) * (1 - u) + at(k + w + 1) * u) * v;
  };
}
