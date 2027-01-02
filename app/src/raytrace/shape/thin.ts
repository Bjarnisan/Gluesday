/**
 * The thin creases of paper that small hands held, carried and laid flat again (pieces made from now on, layer.handV 5): a sparse net on some pieces, none on others. Not a sheet that was
 * crumpled to a ball (crumple/, sheet/folds.ts): there the net is dense and of one kind all over. Seen by the reviewing session on real strips of some 10 x 4 cm: 10 to 20 of them, 5 to 30 mm long,
 * straight or with one bend, meeting in threes at a few points, closer together near the edges and corners than in the middle, with empty places of 2 to 3 cm.
 * Each is very shallow: 2 to 5 % lighter on one side and as much darker on the other, within a mm. They mostly end at a large fold (grips.ts) and at one another. Paper dyed through has no pale line
 * there, only a speck at some of the points where they meet.
 * They are lines of kinks.ts, so 3D paper and a photo have the same. HOW MANY and HOW STEEP by eye. Pure; mm of the flat sheet, u right, v up.
 */
import { pointInRings, signedArea, type Ring } from '../../geometry/polygon';
import { hashSeed, mulberry32 } from '../../util/random';
import { givesWay } from './bend';
import type { Kink } from './kinks';
import { byLevel } from './mess';

type P = [number, number];
/** How many pieces have any: Daycare, Kindergarten, Weekend crafter and up. */
const SHARE = [0.67, 0.5, 0, 0, 0];
/** How many on 1000 mm2 of paper, and on 100 mm of its edge: some 14 on a strip of 10 x 4 cm at Daycare, half as many at Kindergarten. */
const ON_AREA = [2.2, 1.1, 0, 0, 0], ON_EDGE = [2, 1, 0, 0, 0], MOST = 40;
/** A piece shorter than this was hardly held: half as often, half as many. */
const SMALL_MM = 20, LEAST_MM = 7;
const LONG_MM = [5, 30] as const;
/** How steep beside the line, rise over run, and how far that reaches, mm. */
const STEEP = [0.08, 0.155] as const, REACH_MM = [0.9, 1.3] as const;
/** So deep into the sheet they thin out; and places without any, mm across. */
const EDGE_MM = 7, EMPTY_MM = [20, 30] as const;
const STEP_MM = 0.5;

export interface Held { seed: number; rings: readonly Ring[]; thicknessMm: number; skill: number; /** The large folds of this piece: a thin crease ends at them. */ folds: readonly Kink[] }
/** Can a piece cut so have any at all (a torn one has none: it was not held in blades)? */
export const showsThin = ({ tool, skill }: { tool: string; skill: number }): boolean => tool !== 'torn' && byLevel(SHARE, skill) > 0;

/** Where a to b crosses c to d: how far along a to b, 0..1; above 1: not. */
function meets([ax, ay]: P, [bx, by]: P, [cx, cy]: P, [dx, dy]: P): number {
  const ex = bx - ax, ey = by - ay, fx = dx - cx, fy = dy - cy, det = ex * fy - ey * fx;
  if (Math.abs(det) < 1e-9) return 2;
  const t = ((cx - ax) * fy - (cy - ay) * fx) / det, s = ((cx - ax) * ey - (cy - ay) * ex) / det;
  return t > 1e-3 && t <= 1 && s >= 0 && s <= 1 ? t : 2;
}

export function thinOf(o: Held): Kink[] {
  const out: Kink[] = [], share = byLevel(SHARE, o.skill);
  if (!(share > 0) || !o.rings.length) return out;
  const r = mulberry32(hashSeed(o.seed, 'thin')), outer = o.rings.reduce((m, q) => (Math.abs(signedArea(q)) > Math.abs(signedArea(m)) ? q : m));
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, round = 0;
  outer.forEach(([x, y], i) => { const [a, b] = outer[(i + 1) % outer.length]; round += Math.hypot(a - x, b - y); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); });
  const small = Math.max(x1 - x0, y1 - y0) < SMALL_MM ? 0.5 : 1;
  if (Math.min(x1 - x0, y1 - y0) < LEAST_MM || r() >= share * small) return out;
  const want = Math.min(MOST, Math.round(small * (0.6 + 0.8 * r()) * ((byLevel(ON_AREA, o.skill) * Math.abs(signedArea(outer))) / 1000 + (byLevel(ON_EDGE, o.skill) * round) / 100)));
  const gives = Math.sqrt(Math.min(1, givesWay(o.thicknessMm))), edges = o.rings.flatMap((q) => q.map((a, i): [P, P] => [a as P, q[(i + 1) % q.length] as P]));
  const toEdge = (x: number, y: number): number => { let d = 1e9; for (const [[ax, ay], [bx, by]] of edges) { const ex = bx - ax, ey = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1))); d = Math.min(d, Math.hypot(x - ax - ex * t, y - ay - ey * t)); } return d; };
  const inside = (x: number, y: number): boolean => pointInRings(x, y, o.rings);
  const bare = Math.min(x1 - x0, y1 - y0) > 26 ? Array.from({ length: 1 + Math.round(((x1 - x0) * (y1 - y0)) / 4000) }, () => ({ x: x0 + (x1 - x0) * r(), y: y0 + (y1 - y0) * r(), by: (EMPTY_MM[0] + (EMPTY_MM[1] - EMPTY_MM[0]) * r()) / 2 })) : [];
  const empty = (x: number, y: number): boolean => bare.some((q) => Math.hypot(x - q.x, y - q.y) < q.by);
  // what stops a crease: the large folds, and the creases there are
  const walls: { a: P; b: P; fold: boolean }[] = o.folds.filter((k) => !k.beside).flatMap((k) => k.at.slice(1).map((b, i) => ({ a: k.at[i], b, fold: true })));
  /** From `from` the way `way` goes, until something stops it; false: too short to be one. */
  const crease = (from: P, way: number): boolean => {
    const long = LONG_MM[0] + (LONG_MM[1] - LONG_MM[0]) * r() ** 1.8, bend = r() < 0.45 ? 0.3 + 0.4 * r() : 2, turn = (r() < 0.5 ? -1 : 1) * (0.25 + 0.45 * r()), at: P[] = [from], through = r() < 0.25;
    const legs: [number, number][] = bend < 1 ? [[way, long * bend], [way + turn, long * (1 - bend)]] : [[way, long]];
    let here = from, done = 0, stopped = false;
    for (const [dir, leg] of legs) {
      if (stopped) break;
      const end: P = [here[0] + Math.cos(dir) * leg, here[1] + Math.sin(dir) * leg];
      let t = 1, over = false;
      for (const w of walls) if (w.fold || !through) t = Math.min(t, meets(here, end, w.a, w.b));
      for (const [a, b] of edges) { const q = meets(here, end, a, b); if (q <= t) { t = Math.min(t, q + 0.6 / leg); over = true; } }
      for (let s = 1; s * 2 < leg * t; s++) if (empty(here[0] + Math.cos(dir) * 2 * s, here[1] + Math.sin(dir) * 2 * s)) { t = (2 * s) / leg; break; }
      // (over the edge it has come to its end)
      stopped = t < 1 || over;
      const n = Math.max(1, Math.round((leg * t) / STEP_MM));
      for (let i = 1; i <= n; i++) at.push([here[0] + (Math.cos(dir) * leg * t * i) / n, here[1] + (Math.sin(dir) * leg * t * i) / n]);
      here = at[at.length - 1];
      done += leg * t;
    }
    if (done < LONG_MM[0] * 0.9 || at.length < 4) return false;
    const steep = (STEEP[0] + (STEEP[1] - STEEP[0]) * r()) * gives, reach = REACH_MM[0] + (REACH_MM[1] - REACH_MM[0]) * r();
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
    for (const [x, y] of at) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
    for (let i = 1; i < at.length; i++) walls.push({ a: at[i - 1], b: at[i], fold: false });
    out.push({ at, long: done, peak: 0.5, high: (r() < 0.6 ? 1 : -1) * 0.5 * steep * reach, left: reach, right: reach, wide: 0.12, rest: 0, broken: 0.27, pale: [], beside: true, thin: true, box: [a - reach, b - reach, c + reach, d + reach] });
    return true;
  };
  const spot = (): P | null => { for (let k = 0; k < 60; k++) { const x = x0 + (x1 - x0) * r(), y = y0 + (y1 - y0) * r(); if (inside(x, y) && !empty(x, y) && r() < 0.18 + 0.82 * Math.exp(-toEdge(x, y) / EDGE_MM)) return [x, y]; } return null; };
  for (let tries = 0; out.length < want && tries < 4 * want; tries++) {
    const p = spot();
    if (!p) break;
    const way = 2 * Math.PI * r();
    // (three of them meet, or one runs by itself)
    if (want - out.length >= 2 && r() < 0.45) {
      const first = out.length, speck = r() < 0.6;
      for (let k = 0; k < 3; k++) crease(p, way + (k * 2 + 0.7 * (r() - 0.5)) * (Math.PI / 3));
      // (a crumb of its surface is gone where they meet)
      if (speck && out.length === first + 3) out[first] = { ...out[first], pale: [[-0.3, 0.7, 1]] };
    } else crease(p, way);
  }
  return out;
}
