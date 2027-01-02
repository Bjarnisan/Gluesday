/**
 * What small hands leave in a piece of paper that they held, turned and pressed down (pieces made from now on, layer.handV 4). Owner, 1 Jan: "the bends are too smooth given the
 * skill of the person cutting out the paper": a strip by a child lay in one soft even wave. Paper that was handled is flat, and here and there it has given way:
 *   corner   a tip caught on a finger: bent over along a slanting line, pressed back, and never quite flat again. The most common one
 *   across   a strip or a petal gave way while the rest of it was turned in the blades: a line that begins at an edge, slants across and comes out at the other
 * It is ONE line each time. At it the sheet is steepest, 11 to 22 degrees on either side, and from there it eases back to flat within some 6 to 10 mm: one side is lighter, the other darker, and the tone is
 * a peak with a slope on either side. (Flat faces that end at a second and a third line looked like tape laid across.) Where the fingers were the fibres are broken for a few mm.
 * From it two to five short creases slant off, weaker than it.
 * A surer hand makes fewer, a perfect one none. The lines are those of kinks.ts, so 3D paper and a photo have the same ones.
 * HOW MANY, HOW STEEP and HOW LONG are set BY EYE: nothing was measured on a child's paper. Pure; mm of the flat sheet, u right, v up.
 */
import type { BuiltPiece } from '../../build/types';
import { pointInRings, signedArea, type Ring } from '../../geometry/polygon';
import { hashSeed, mulberry32 } from '../../util/random';
import { givesWay } from './bend';
import type { Kink } from './kinks';
import { byLevel } from './mess';
import { thinOf } from './thin';
import { YIELD } from './yields';

/** How many pieces have one: Daycare, Kindergarten, Weekend crafter, Master, God-like. Large or small: one sees so many on a card. Only a long one has a second, now and then. */
const SHARE = [0.34, 0.26, 0.035, 0, 0];
const LONG_MM = 180, SECOND = 0.2;
/** Of ten, eight are at a tip or a corner. Of those a quarter is bent down, so that the fold stands up and the tip goes down from it; as many were, and the tip stayed up behind it; the others are bent up. */
const TIPS = 0.8, DOWN = 0.25, BEHIND = 0.25;
/** How much of the soft even wave of an unhandled sheet goes, and how often the one broad bend of its own with it (bend.ts), by level. */
const CRISP = [1, 1, 0.35, 0.1, 0];
export const crispOf = (skill: number): number => byLevel(CRISP, skill);
/** A piece cut so looks otherwise with its kinks than without (a torn one has none: it was not turned in blades). */
export const showsGrips = ({ tool, skill }: { tool: string; skill: number }): boolean => tool !== 'torn' && crispOf(skill) > 0;
/** A piece is folded across where it is narrower than this; a piece whose shorter side is less than LEAST_MM is too small to be held by more than a fingertip. */
const NARROW_MM = 24, LEAST_MM = 7;
/** From one to the next, mm. */
const APART_MM = 9;
/** How steep the sheet is right at a line, on either side of it, rise over run: from, to, by level. Across the usual light a slope of 0.2 is some 9 % lighter or darker, 0.3 some 13. */
const STEEP = [[0.28, 0.2, 0.13, 0.1, 0.1], [0.4, 0.29, 0.18, 0.14, 0.14]] as const;
/** From the line to where the sheet lies flat again, mm. */
const REACH_MM = [6, 10] as const;
/**
 * A fold shows by the light that falls across it; one that runs along the light is there and nobody sees it. So as many as a child's paper should SHOW are asked for, and those that the usual lamp
 * (from the upper left, model/factory.ts DEFAULT_LIGHTING) would not show are not made: LAMP is where it stands, as seen from above, and a line must lie at least so far across it
 * (1: square). It goes by the piece as it is before it is turned: on a petal that is turned on the card, or by another lamp, the folds stay where they are in the paper and show as they fall.
 */
const LAMP = [Math.cos((120 * Math.PI) / 180), Math.sin((120 * Math.PI) / 180)] as const, ACROSS = 0.84;
const shows = (dx: number, dy: number): boolean => Math.abs(dx * LAMP[1] - dy * LAMP[0]) >= ACROSS;
const DEG = Math.PI / 180;
/**
 * How far the fibres let go along the line. Measured by the reviewing session on a real card of coloured paper that was folded by hand: the line is 1.16 times as bright as the paper beside it at the
 * 95th percentile, 1.29 at the 99th; one sees a fold by its two sides, one lighter and one darker. At 0.27 it is 1.35 times at most on dark paper, and hardly anything on yellow (matter/crease.ts
 * tornDye). Under a print, or where the sheet is white inside, the same shows more: its core.
 */
const BROKEN = 0.27;
/** A line that begins at an edge begins a little before it, mm: it runs out over it. */
const BEYOND_MM = 1.5;
/** Steps along the outline, mm, and along a line. */
const STEP_MM = 1.5, LINE_MM = 0.9;

type P = [number, number];
interface Edge { at: P[]; /** Into the paper. */ inward: P[]; /** Of a corner: how far it turns, radians; else 0. */ turn: Float32Array }

/** The outline in even steps. */
function edgeOf(ring: Ring): Edge {
  const n0 = ring.length, at: P[] = [], sign = signedArea(ring) > 0 ? 1 : -1;
  let left = 0;
  for (let i = 0; i < n0; i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % n0], l = Math.hypot(bx - ax, by - ay);
    for (; left < l; left += STEP_MM) at.push([ax + ((bx - ax) * left) / l, ay + ((by - ay) * left) / l]);
    left -= l;
  }
  const n = at.length, inward: P[] = [], turn = new Float32Array(n), w = Math.max(1, Math.min(3, Math.floor(n / 8)));
  for (let i = 0; i < n; i++) {
    const a = at[(i + n - w) % n], b = at[i], c = at[(i + w) % n], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    inward.push([(-sign * (c[1] - a[1])) / l, (sign * (c[0] - a[0])) / l]);
    turn[i] = sign * Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]));
  }
  return { at, inward, turn };
}

/** How far it is from a point to the next edge in direction d; Infinity: none. */
function across(rings: readonly Ring[], [x, y]: P, [dx, dy]: P): number {
  let best = Infinity;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const ex = r[i][0] - r[j][0], ey = r[i][1] - r[j][1], det = dx * ey - dy * ex;
    if (Math.abs(det) < 1e-9) continue;
    const qx = r[j][0] - x, qy = r[j][1] - y, t = (qx * ey - qy * ex) / det, s = (qx * dy - qy * dx) / det;
    if (t > 0.3 && t < best && s >= 0 && s <= 1) best = t;
  }
  return best;
}

export interface Gripped { seed: number; rings: readonly Ring[]; thicknessMm: number; skill: number }

/** The kinks of one piece. */
export function gripsOf(o: Gripped): Kink[] {
  const out: Kink[] = [];
  if (!(byLevel(SHARE, o.skill) > 0) || !o.rings.length) return out;
  const outer = o.rings.reduce((m, r) => (Math.abs(signedArea(r)) > Math.abs(signedArea(m)) ? r : m));
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [x, y] of outer) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const short = Math.min(x1 - x0, y1 - y0);
  if (short < LEAST_MM) return out;
  const r = mulberry32(hashSeed(o.seed, 'grips')), bell = (): number => r() + r() + r() + r() + r() + r() - 3, { at, inward, turn } = edgeOf(outer), n = at.length;
  const gives = Math.sqrt(Math.min(1, givesWay(o.thicknessMm))), wide = YIELD.wide({ thicknessMm: o.thicknessMm }), mids: P[] = [];
  const corners = Array.from(turn.keys()).filter((i) => turn[i] > 38 * DEG && turn[i] >= turn[(i + 1) % n] && turn[i] > turn[(i + n - 1) % n]);
  const free = ([x, y]: P): boolean => mids.every(([a, b]) => Math.hypot(a - x, b - y) > APART_MM);
  /**
   * A line from `a` the way `d` goes, `long` mm. Paper folds in straight pieces of 5 to 15 mm with a small corner between two of them: no fold is ruled from side to side, and none is a soft bow.
   * Over 30 mm it strays 0.5 to 1.5 mm from the straight way, a short one less. (`bend`: numbers of its own.)
   */
  const line = (a: P, d: P, long: number): P[] => {
    const q = mulberry32(hashSeed(o.seed, 'bend', out.length)), far = Math.min(1, long / 30) ** 0.6, knots: P[] = [[0, 0]];
    let side = q() < 0.5 ? 1 : -1;
    for (let s = 0; ; ) {
      s += Math.min(5 + 10 * q(), Math.max(5, 0.62 * long));
      if (s > long - 3) break;
      knots.push([s, side * (0.5 + q()) * far]);
      if (q() < 0.75) side = -side;
    }
    if (knots.length === 1) knots.push([long * (0.35 + 0.3 * q()), side * (0.5 + q()) * far]);
    knots.push([long, 0]);
    const steps = Math.max(3, Math.round(long / LINE_MM));
    return Array.from({ length: steps + 1 }, (_, i): P => {
      const s = (i * long) / steps, k = Math.min(knots.length - 2, knots.findLastIndex((e) => e[0] <= s)), [s0, w0] = knots[k], [s1, w1] = knots[k + 1], w = w0 + ((w1 - w0) * (s - s0)) / (s1 - s0);
      return [a[0] + d[0] * s - d[1] * w, a[1] + d[1] * s + d[0] * w];
    });
  };
  const add = (pts: P[], mid: P, k: Pick<Kink, 'high' | 'left' | 'right'> & Partial<Kink>, more: readonly P[] = []): void => {
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9, long = 0;
    pts.forEach(([x, y], i) => { if (i) long += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]); });
    for (const [x, y] of [...pts, ...more]) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
    const e = Math.max(k.left, k.right) + 1;
    // where its surface broke: in runs, over a third to a half of it. By numbers of its own, or every fold after this one would be another
    const q = mulberry32(hashSeed(o.seed, 'pale', out.length)), pale: [number, number, number][] = [];
    for (let s = 3 * q() - 0.5; s < long; ) { const run = 1 + 5 * q() ** 1.4; pale.push([s, s + run, 0.6 + 0.4 * q()]); s += run + 1 + 6 * q(); }
    out.push({ at: pts, long, peak: 0.5, wide, rest: 0, broken: BROKEN, pale, box: [a - e, b - e, c + e, d + e], ...k });
    mids.push(mid);
  };
  const steepBy = (): number => { const a = byLevel(STEEP[0], o.skill); return (a + (byLevel(STEEP[1], o.skill) - a) * r()) * gives; }, reach = (): number => REACH_MM[0] + (REACH_MM[1] - REACH_MM[0]) * r();
  /** A fold that stands up: both sides go down from it, as steep on one as on the other but for a little, and ease to flat. (The height goes as the square of what is left of the way: the slope is twice height over reach.) */
  const ridge = (steep: number, peak: number, begins: number): Parameters<typeof add>[2] => { const left = reach(), right = Math.min(REACH_MM[1], Math.max(REACH_MM[0], left * (0.8 + 0.45 * r()))); return { high: (steep * (left + right)) / 4, left, right, peak, eases: begins }; };
  /**
   * Paper that gives way along a line gives way beside it, too: two to five short creases start at it, slanting off by 30 to 70 degrees, each weaker than the fold and with the same fading light and
   * shade. As many as there is room for, by the length of the fold: they end inside the piece, and come and go gently, as paper has to that bends and does not stretch. `steep`: of the fold. (By numbers of its own: what else the piece has stays as it is.)
   */
  const spread = (steep: number): void => {
    const main = out[out.length - 1], q = mulberry32(hashSeed(o.seed, 'beside', out.length)), want = Math.min(2 + Math.floor(4 * q()), 1 + Math.floor(main.long / 9)), from: number[] = [];
    const inPaper = main.at.flatMap(([x, y], i) => (i > 0 && i < main.at.length - 1 && pointInRings(x, y, o.rings) ? [i] : []));
    for (let tries = 0; tries < 40 && from.length < want && inPaper.length > 4; tries++) {
      const i = inPaper[Math.floor((0.08 + 0.84 * q()) * inPaper.length)], a = main.at[i], [bx, by] = main.at[i - 1], [cx, cy] = main.at[i + 1], l = Math.hypot(cx - bx, cy - by), side = q() < 0.5 ? 1 : -1, way = (q() < 0.5 ? 1 : -1) * side;
      const angle = (30 + 40 * q()) * DEG, ux = ((cx - bx) / l) * way, uy = ((cy - by) / l) * way, turnOff = side * way * angle, c = Math.cos(turnOff), s = Math.sin(turnOff), d: P = [ux * c - uy * s, ux * s + uy * c];
      const long = Math.min(4 + 8 * q() ** 1.3, 0.88 * across(o.rings, a, d)), part = 0.3 + 0.2 * q(), wideness = 3 + 2.5 * q();
      if (long < 4 || !pointInRings(a[0] + d[0] * long, a[1] + d[1] * long, o.rings) || from.some((e) => Math.abs(e - i) * LINE_MM < 2.2)) continue;
      from.push(i);
      const keep = mids.length;
      // (it has nothing at the fold itself, or there were a step in it, and is strongest a little way out)
      add(line(a, d, long), a, { high: (part * steep * wideness) / 2, left: wideness, right: wideness, peak: 0.45, eases: 0, pale: [], beside: true });
      mids.length = keep;
    }
  };
  /** It gives way where it is narrow: of a few places the narrowest. Seldom square across; and right through to the other edge: one that ended in the middle of the sheet would have to stretch it (lieDown.test.ts asks). */
  const fold = (): boolean => {
    let i = -1, width = NARROW_MM, way: P = [0, 0];
    for (let k = 0; k < 12; k++) {
      const q = Math.floor(n * r()), slant = (r() < 0.5 ? -1 : 1) * (0.35 + 0.6 * r()), c = Math.cos(slant), s = Math.sin(slant), d: P = [inward[q][0] * c - inward[q][1] * s, inward[q][0] * s + inward[q][1] * c];
      if (Math.abs(turn[q]) > 0.5 || !shows(d[0], d[1])) continue;
      const w = across(o.rings, at[q], d);
      if (w > 4 && w < width && free([at[q][0] + (d[0] * w) / 2, at[q][1] + (d[1] * w) / 2])) { i = q; width = w; way = d; }
    }
    const steep = steepBy(), k = ridge(steep, 0.3 + 0.3 * r(), 1);
    if (i < 0) return false;
    const a: P = [at[i][0] - BEYOND_MM * way[0], at[i][1] - BEYOND_MM * way[1]];
    add(line(a, way, width + 2 * BEYOND_MM), [at[i][0] + (way[0] * width) / 2, at[i][1] + (way[1] * width) / 2], { ...k, even: true });
    spread(steep);
    return true;
  };
  const corner = (): boolean => {
    const c = corners.length ? corners[Math.floor(corners.length * r())] : -1, deep = Math.min(5.5 + 5 * r(), 0.72 * short), lean = 0.9 * (r() - 0.5), steep = steepBy();
    if (c < 0 || deep < 2.5 || !free(at[c])) return false;
    const [ix, iy] = inward[c], q: P = [at[c][0] + ix * deep, at[c][1] + iy * deep], cs = Math.cos(lean), sn = Math.sin(lean), ux = -iy * cs - ix * sn, uy = ix * cs - iy * sn;
    if (!shows(ux, uy)) return false;
    const one = across(o.rings, q, [ux, uy]), two = across(o.rings, q, [-ux, -uy]);
    // (the line runs so that the tip lies to its left; a tip so blunt that the line would go far into the piece stays as it is)
    if (!(one + two < 3.2 * deep)) return false;
    const left = ux * (at[c][1] - q[1]) - uy * (at[c][0] - q[0]) > 0 ? 1 : -1, d: P = [ux * left, uy * left], back = (left > 0 ? two : one) + BEYOND_MM, pts = line([q[0] - d[0] * back, q[1] - d[1] * back], d, one + two + 2 * BEYOND_MM);
    // (what bends is this tip alone: where the line, drawn on, would lift another part of the piece with it, as the next point of a star, the tip stays as it is)
    const room = one + two + deep, own = Math.max(one, two) + deep + 3;
    for (let j = 0; j < n; j++) { const x = at[j][0] - q[0], y = at[j][1] - q[1], way = Math.min((j - c + n) % n, (c - j + n) % n) * STEP_MM; if (way > own && d[0] * y - d[1] * x > 0.5 && Math.hypot(x, y) < room) return false; }
    const kind = r(), all = { peak: 0.5, eases: 1, even: true } as const;
    if (kind < DOWN) add(pts, at[c], { ...ridge(steep, 0.5, 1), even: true }, [at[c]]);
    else if (kind < DOWN + BEHIND) {
      // (bent down and not quite back: the fold stands up, and the tip stays up behind it)
      const left = 3.5 + 1.5 * r(), right = REACH_MM[1], high = (steep * right) / 2;
      add(pts, at[c], { ...all, high, left, right, stays: high - (steep * left) / 2 }, [at[c]]);
    } else {
      // (out of the dip it levels sooner than beside a ridge: so a little steeper right at the line)
      const left = Math.min(REACH_MM[1], Math.max(5, deep)) * (0.85 + 0.15 * r());
      add(pts, at[c], { ...all, high: 0, left, right: 9 + r(), stays: (steep * left) / 2, dips: 1.25 * steep }, [at[c]]);
    }
    spread(steep);
    return true;
  };
  // (a tip that cannot be bent leaves it to another one, and a piece without any to a line across it)
  const tip = (): boolean => Array.from({ length: 16 }).some(corner), one = (): boolean => (r() < TIPS ? tip() || fold() : fold() || tip());
  if (r() < byLevel(SHARE, o.skill) && one() && n * STEP_MM > LONG_MM && r() < SECOND) one();
  return out;
}

const known = new WeakMap<BuiltPiece, { key: string; folds: Kink[] }>();
/** The same of a piece as it was built, `mm` to a pixel: asked for its shape and for its outline (three/scene3d/nicks.ts). */
export function gripsOn(p: BuiltPiece, mm: number, thicknessMm: number, skill: number, thin = false): Kink[] {
  const key = `${mm}|${thicknessMm}|${skill}|${p.version}|${thin}`, old = known.get(p);
  if (old?.key === key) return old.folds;
  const o = { seed: hashSeed(p.seed, p.key), rings: p.rings.map((r) => r.map(([x, y]): P => [(x - p.x) * mm, -(y - p.y) * mm])), thicknessMm, skill }, folds = gripsOf(o);
  if (thin) folds.push(...thinOf({ ...o, folds: [...folds] }));
  known.set(p, { key, folds });
  return folds;
}
