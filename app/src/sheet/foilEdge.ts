/**
 * The cut edge of a piece of foil (RND-231, cards with Project.foiledAs). Foil is some hundredths of a millimetre thick: its creases do not stop at the cut, they
 * run out over it. Before, the face was crinkled and the outline as smooth as that of card, with a white core of even width: foil printed on card.
 *
 * The outline bends in and out where a crease of the very relief that lights the face (foilRelief.ts) meets it, stands up and dips with it, has a small nick at a few
 * sharp creases, and a few bits of it are folded over and show their bare back.
 *
 * MEASURED on one photo of a sheet from a roll lying flat (openly licensed; its scale is taken from the usual 30 cm of such a roll, so within some tens of per cent): the
 * edge wanders 0.25 mm RMS about its mean over 6 mm and 0.4 mm over 15 mm, in nearly straight stretches with a turn of 9 degrees or so every 3 mm. How high it stands is estimated by
 * eye. A small piece just cut with scissors is less knocked about than a sheet torn off a roll, so Weekend crafter has about half of that.
 *
 * SKILL decides how rough the outline is. The creases are in the foil whoever cuts it, so how it stands up does not change.
 */
import { pointInRing, type Ring } from '../geometry/polygon';
import type { Layer, PieceLook } from '../model/types';
import { mulberry32 } from '../util/random';
import type { FoilRelief } from './foilRelief';

/** Kitchen foil is 0.015 to 0.025 mm; a little more keeps both faces of the mesh apart. */
export const FOIL_MM = 0.03;
/** Is this a piece of foil with a cut edge? (Not a tear, not fire, not film: those have edges of their own. A snowflake's outline is all folds.) */
export const isCutFoil = (look: PieceLook, layer: Layer): boolean =>
  look.paper.type === 'foil' && look.cut.tool !== 'torn' && look.cut.tool !== 'burned' && !look.paper.clearFilm && look.paper.vinyl === undefined
  && !(layer.kind === 'shape' && layer.snow) && !(layer.kind !== 'craft' && layer.fromDesk?.torn) && !layer.burn?.met;
/** By level: Daycare, Kindergarten, Weekend crafter, Master, God-like. How far the outline follows its creases, nicks and folded bits per spot that could have one. */
const ROUGH = [1.8, 1.4, 1, 0.4, 0.06] as const, NICKS = [0.5, 0.38, 0.26, 0.07, 0] as const, FOLDED = [0.5, 0.4, 0.3, 0.08, 0] as const;
const byLevel = (v: readonly number[], skill: number): number => {
  const s = Math.min(4, Math.max(0, skill * 4)), i = Math.min(3, Math.floor(s));
  return v[i] + (v[i + 1] - v[i]) * (s - i);
};
export const foilRough = (skill: number): number => byLevel(ROUGH, skill);
/** The outline leaves its line by this much of a crease's height, and never by more than so many mm. */
export const FOIL_FOLLOWS = 2.4, FOIL_OUT_MM = 0.4;
/** How far the outline is out (+) or in at a crease of this height, mm. */
export const foilOut = (height: number, skill: number): number => FOIL_OUT_MM * Math.tanh((foilRough(skill) * FOIL_FOLLOWS * height) / FOIL_OUT_MM);

/** Points along the edge, mm; a crease sharper than this over 0.6 mm to each side can tear or fold. */
const STEP = 0.2, SHARP = 0.035;
/** A piece smaller than this round, mm, has neither nicks nor folded bits; between two of them the edge runs on for a while. */
const SMALL_MM = 24, APART_MM = 5;

/** A bit of the edge that is folded over: its outline as it lies on the face, and the line it is folded at. */
export interface FoldedBit { ring: Ring; line: readonly [number, number, number, number] }

/**
 * The outline of a piece (sheet mm, v up) as its creases leave it. `inside`: distance to the outline, mm, + inside (a folded bit has to lie on the piece).
 */
export function foilOutline(rings: readonly Ring[], relief: FoilRelief, o: { skill: number; seed: number; inside(u: number, v: number): number }): { rings: Ring[]; folded: FoldedBit[] } {
  const folded: FoldedBit[] = [], nicks = byLevel(NICKS, o.skill), folds = byLevel(FOLDED, o.skill);
  const out = rings.map((ring, at) => {
    const p = evenly(ring);
    const n = p.length;
    if (n < 12) return ring;
    let area = 0;
    for (let i = 0; i < n; i++) area += p[i][0] * p[(i + 1) % n][1] - p[(i + 1) % n][0] * p[i][1];
    // (way 1: the paper lies to the left. Round a hole it lies outside the ring, whichever way that runs)
    const round = area > 0 ? 1 : -1, way = o.inside(...off(p, 0, round, 0.3)) >= o.inside(...off(p, 0, round, -0.3)) ? round : -round;
    const h = p.map(([x, y]) => relief.height(x, y));
    // (a narrow strip or a small letter keeps its shape)
    const size = Math.min(1, (n * STEP) / 40);
    const q = p.map((_, i) => off(p, i, way, -size * foilOut(h[i], o.skill)));
    if (n * STEP < SMALL_MM || (!nicks && !folds)) return q;
    const rnd = mulberry32((o.seed + 7919 * at) >>> 0), wrap = (i: number): number => ((i % n) + n) % n;
    // the spots: a crease with a sharp back that runs out here, and the points of the piece
    const bend = h.map((_, i) => Math.abs(h[wrap(i - 3)] - 2 * h[i] + h[wrap(i + 3)]));
    const turn = p.map((_, i) => turned(p, i, 5) * way);
    const cut = new Map<number, { to: number; by: [number, number][] }>();
    let free = 0;
    for (let i = 8; i < n - 24; i++) {
      if (i < free) continue;
      const point = turn[i] > 1.05 && turn[i] >= turn[i - 1] && turn[i] > turn[i + 1], crease = bend[i] > SHARP && bend[i] === Math.max(...bend.slice(i - 6, i + 7));
      if (!point && !crease) continue;
      const luck = rnd(), a = rnd(), b = rnd(), c = rnd();
      if (point) {
        // the very end of a point is folded over, a little askew
        if (luck < folds) {
          const e = ends(q, i, 0.45 + 0.5 * a, 0.7 * (b - 0.5));
          if (e && lay(e[0], e[1], q)) free = i + Math.round(APART_MM / STEP);
        }
        continue;
      }
      if (luck >= nicks) continue;
      const deep = (0.22 + 0.36 * a) * Math.min(1.25, 0.6 + foilRough(o.skill) * 0.4), tip = off(q, i, way, deep);
      if (c < folds / nicks * 0.25) {
        // torn a little at the crease, and the bit beside the tear is folded over
        const long = Math.round((1.5 + 1.9 * b) / STEP), to = i + long;
        // (no tear runs in square to the edge: this one leans to the side of the bit that is folded, or it is a stair)
        const on = Math.max(1, Math.round((0.5 + 0.9 * a) * (deep + 0.15) / STEP)), root = off(q, i + on, way, deep + 0.15);
        if (to < n - 8 && lay(i, to, q, root)) { free = to + Math.round(APART_MM / STEP); continue; }
      }
      cut.set(i, { to: i, by: [tip] });
      free = i + Math.round((0.5 * APART_MM) / STEP);
    }
    /** Folds what lies between two places of the edge over the line between them. False: it would not lie on the piece. */
    function lay(from: number, to: number, r: readonly [number, number][], tear?: [number, number]): boolean {
      const [ax, ay] = tear ?? r[from], [bx, by] = r[to], l = Math.hypot(bx - ax, by - ay);
      if (l < 0.5) return false;
      const ux = (bx - ax) / l, uy = (by - ay) / l, bit: [number, number][] = [], side = way;
      for (let k = tear ? from + 1 : from; k <= to; k++) {
        const x = r[k][0] - ax, y = r[k][1] - ay, along = x * ux + y * uy, across = -x * uy + y * ux;
        // (`across` below 0 on the outer side of a ring that runs counter-clockwise)
        if (across * side > 0.03) return false;
        bit.push([ax + along * ux + across * uy, ay + along * uy - across * ux]);
      }
      if (tear) bit.unshift(tear);
      if (bit.some(([x, y]) => o.inside(x, y) < -0.05)) return false;
      folded.push({ ring: bit as unknown as Ring, line: [ax, ay, ux, uy] });
      cut.set(from, { to, by: tear ? [r[from], tear, r[to]] : [r[from], r[to]] });
      return true;
    }
    /** Where a line across a point, so far in from it and so much askew, meets the two sides. */
    function ends(r: readonly [number, number][], i: number, deep: number, askew: number): [number, number] | null {
      const [px, py] = r[i], [ix, iy] = [(r[i - 6][0] + r[i + 6][0]) / 2 - px, (r[i - 6][1] + r[i + 6][1]) / 2 - py], l = Math.hypot(ix, iy) || 1;
      const c = Math.cos(askew), s = Math.sin(askew), dx = (ix * c - iy * s) / l, dy = (ix * s + iy * c) / l, in_ = (k: number): number => (r[k][0] - px) * dx + (r[k][1] - py) * dy;
      let a = i, b = i;
      while (a > 1 && in_(a) < deep) if (i - --a > 22) return null;
      while (b < n - 2 && in_(b) < deep) if (++b - i > 22) return null;
      return [a, b];
    }
    const made: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const c = cut.get(i);
      if (!c) { made.push(q[i]); continue; }
      made.push(...c.by);
      i = c.to;
    }
    return made as unknown as Ring;
  });
  return { rings: out as Ring[], folded };
}

/** So far (mm) to the left of a ring (way 1) at one of its points. */
function off(p: readonly (readonly [number, number])[], i: number, way: number, mm: number): [number, number] {
  const n = p.length, a = p[(i + n - 2) % n], b = p[(i + 2) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [p[i][0] - ((b[1] - a[1]) / l) * mm * way, p[i][1] + ((b[0] - a[0]) / l) * mm * way];
}
/** How far a ring turns to the left over k points before and after one of them, radians. */
function turned(p: readonly (readonly [number, number])[], i: number, k: number): number {
  const n = p.length, a = p[(i + n - k) % n], m = p[i], b = p[(i + k) % n];
  const x = m[0] - a[0], y = m[1] - a[1], u = b[0] - m[0], v = b[1] - m[1];
  return Math.atan2(x * v - y * u, x * u + y * v);
}
/** The same ring with a point every STEP mm. Its corners are kept to within half of that. */
function evenly(ring: Ring): [number, number][] {
  const n = ring.length, far = [0];
  for (let i = 0; i < n; i++) far.push(far[i] + Math.hypot(ring[(i + 1) % n][0] - ring[i][0], ring[(i + 1) % n][1] - ring[i][1]));
  const m = Math.max(3, Math.round(far[n] / STEP)), out: [number, number][] = [];
  for (let k = 0, i = 0; k < m; k++) {
    const at = (k * far[n]) / m;
    while (i < n - 1 && far[i + 1] < at) i++;
    const t = (at - far[i]) / (far[i + 1] - far[i] || 1), a = ring[i], b = ring[(i + 1) % n];
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

/** From the edge so far in (mm) the sheet stands up with its creases; further in only its shading has them, as before. */
export const FOIL_LIFT_MM = 4;
/** The blades press the very rim down, so far in and so far, mm: that is the thin line which catches the light. More of it where a crease runs out. */
export const FOIL_RIM_MM = 0.25;
const RIM_DOWN = 0.07;
/** z: height at sheet mm (never below 0) that the creases and bows give the outer few mm. rim: the part of it that no shading of the face has yet, below 0. */
export function foilLift(relief: FoilRelief, edge: (u: number, v: number) => number, skill: number): { z(u: number, v: number): number; rim(u: number, v: number): number } {
  const down = (h: number, e: number): number => {
    const t = 1 - Math.max(0, e + foilOut(h, skill)) / FOIL_RIM_MM;
    return t > 0 ? -RIM_DOWN * t * t * Math.min(1.4, 0.7 + 4 * Math.abs(h)) : 0;
  };
  return {
    z(u, v) {
      const e = edge(u, v);
      if (e >= FOIL_LIFT_MM) return 0;
      const t = 1 - Math.max(0, e) / FOIL_LIFT_MM, h = relief.height(u, v);
      return Math.max(0, t * t * (3 - 2 * t) * Math.max(0, 0.05 + 1.2 * h + 0.7 * relief.slow(u, v)) + down(h, e));
    },
    rim(u, v) {
      const e = edge(u, v);
      return e < FOIL_RIM_MM + FOIL_OUT_MM ? down(relief.height(u, v), e) : 0;
    },
  };
}
/** Distance to the outline of a folded bit, mm, + inside. */
export function foldedEdge({ ring }: FoldedBit): (u: number, v: number) => number {
  return (u, v) => {
    let d = Infinity;
    for (let i = 0; i < ring.length; i++) {
      const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length], x = bx - ax, y = by - ay, t = Math.min(1, Math.max(0, ((u - ax) * x + (v - ay) * y) / (x * x + y * y || 1)));
      d = Math.min(d, Math.hypot(ax + x * t - u, ay + y * t - v));
    }
    return pointInRing(u, v, ring) ? d : -d;
  };
}
/** Height of a folded bit over what it lies on: it opens a little from its fold. */
export const foldedLift = ({ line: [x, y, ux, uy] }: FoldedBit): ((u: number, v: number) => number) => (u, v) => 0.02 + 0.3 * Math.abs(-(u - x) * uy + (v - y) * ux);
