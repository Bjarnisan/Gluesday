/**
 * What small hands leave in a piece of paper that they held, turned and pressed down (pieces made from now on, layer.handV 4). Owner, 1 Jan: "the bends are too smooth given the
 * skill of the person cutting out the paper": a strip by a child lay in one soft even wave. Paper that was handled is flat from one small kink to the next, and each kink has its
 * place from what the hand did there:
 *   across   a strip or a petal gave way at a narrow place while the rest of it was turned in the blades: a line from edge to edge, two flat faces
 *   corner   a tip caught on a finger: bent over, pressed back, and never quite flat again
 *   thumb    where the other hand held it near the edge while the blades closed: a small crescent, steep on one side
 * A surer hand makes fewer, a perfect one none. The lines are those of kinks.ts, so 3D paper and a photo have the same ones, and in a photo the fibres are broken along them.
 * HOW MANY, HOW STEEP and HOW LONG are set BY EYE: nothing was measured on a child's paper. Pure; mm of the flat sheet, u right, v up.
 */
import { signedArea, type Ring } from '../../geometry/polygon';
import { hashSeed, mulberry32 } from '../../util/random';
import { givesWay } from './bend';
import type { Kink } from './kinks';
import { byLevel } from './mess';
import { YIELD } from './yields';

/** How many there are on 100 mm of outline: Daycare, Kindergarten, Weekend crafter, Master, God-like. */
const MANY = [2.4, 2, 0.5, 0.12, 0];
/** No piece has more. */
const MOST = 14;
/** How much of the soft even wave of an unhandled sheet goes, and how sharp the one bend of its own gets (bend.ts), by level. */
const CRISP = [0.85, 0.8, 0.35, 0.1, 0];
export const crispOf = (skill: number): number => byLevel(CRISP, skill);
/** A piece cut so looks otherwise with its kinks than without (a torn one has none: it was not turned in blades). */
export const showsGrips = ({ tool, skill }: { tool: string; skill: number }): boolean => tool !== 'torn' && crispOf(skill) > 0;
/** A piece is folded across where it is narrower than this; a piece whose shorter side is less than LEAST_MM is too small to be held by more than a fingertip. */
const NARROW_MM = 24, LEAST_MM = 7;
/** From one to the next, mm. */
const APART_MM = 9;
/** Nothing stands higher than this, mm: it was pressed down with the rest. */
const HIGH_MM = 0.95;
/** ... but a bent tip, which no glue reached: so high at its end. */
const TIP_MM = 1.4;
const DEG = Math.PI / 180;
/** A fold runs out over the edge: as a line of kinks.ts sinks at its ends, it goes on so far beyond, mm. */
const BEYOND_MM = 2.5;
/** Steps along the outline, mm, and along a line. */
const STEP_MM = 1.5, LINE_MM = 1.4;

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
  const per = byLevel(MANY, o.skill), out: Kink[] = [];
  if (!(per > 0.01) || !o.rings.length) return out;
  const outer = o.rings.reduce((m, r) => (Math.abs(signedArea(r)) > Math.abs(signedArea(m)) ? r : m));
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [x, y] of outer) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const short = Math.min(x1 - x0, y1 - y0);
  if (short < LEAST_MM) return out;
  const r = mulberry32(hashSeed(o.seed, 'grips')), bell = (): number => r() + r() + r() + r() + r() + r() - 3, { at, inward, turn } = edgeOf(outer), n = at.length;
  const gives = Math.sqrt(Math.min(1, givesWay(o.thicknessMm))), wide = YIELD.wide({ thicknessMm: o.thicknessMm }), mids: P[] = [];
  const corners = Array.from(turn.keys()).filter((i) => turn[i] > 50 * DEG && turn[i] >= turn[(i + 1) % n] && turn[i] > turn[(i + n - 1) % n]);
  const free = ([x, y]: P): boolean => mids.every(([a, b]) => Math.hypot(a - x, b - y) > APART_MM);
  /** A line from `a` the way `d` goes, `long` mm: no ruler was laid along it. */
  const line = (a: P, d: P, long: number, bow = 0): P[] => {
    const steps = Math.max(3, Math.round(long / LINE_MM)), step = long / steps, pts: P[] = [], most = Math.min(0.5, 0.035 * long);
    let off = 0, tilt = 0;
    for (let i = 0; i <= steps; i++) {
      const s = i * step, w = off + bow * s * (long - s);
      pts.push([a[0] + d[0] * s - d[1] * w, a[1] + d[1] * s + d[0] * w]);
      tilt = 0.8 * tilt + 0.04 * bell();
      off = Math.min(most, Math.max(-most, 0.96 * off + step * tilt));
    }
    return pts;
  };
  const add = (pts: P[], mid: P, k: Pick<Kink, 'high' | 'left' | 'right'> & Partial<Kink>, more: readonly P[] = []): void => {
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9, long = 0;
    pts.forEach(([x, y], i) => { if (i) long += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]); });
    for (const [x, y] of [...pts, ...more]) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
    const e = Math.max(k.left, k.right) + 1;
    out.push({ at: pts, long, peak: 0.5, wide, rest: 0, broken: 0.4, box: [a - e, b - e, c + e, d + e], ...k });
    mids.push(mid);
  };
  /** It gives way where it is narrow: of a few places the narrowest. */
  const fold = (): boolean => {
    let i = -1, width = NARROW_MM, way: P = [0, 0];
    for (let k = 0; k < 5; k++) {
      const q = Math.floor(n * r()), slant = 0.5 * (r() - 0.5), c = Math.cos(slant), s = Math.sin(slant), d: P = [inward[q][0] * c - inward[q][1] * s, inward[q][0] * s + inward[q][1] * c];
      if (Math.abs(turn[q]) > 0.5) continue;
      const w = across(o.rings, at[q], d);
      if (w > 3 && w < width && free([at[q][0] + (d[0] * w) / 2, at[q][1] + (d[1] * w) / 2])) { i = q; width = w; way = d; }
    }
    const steep = (10 + 12 * r() ** 1.3) * DEG * gives, near = 3 + 3 * r(), far = near + 2 + 7 * r(), side = r() < 0.5, broken = 0.35 + 0.4 * r();
    if (i < 0) return false;
    const high = Math.min(HIGH_MM, Math.tan(steep) / (1 / near + 1 / far)), a: P = [at[i][0] - BEYOND_MM * way[0], at[i][1] - BEYOND_MM * way[1]];
    add(line(a, way, width + 2 * BEYOND_MM), [at[i][0] + (way[0] * width) / 2, at[i][1] + (way[1] * width) / 2], { high, left: side ? near : far, right: side ? far : near, broken: broken * gives, even: true, faces: true });
    return true;
  };
  const corner = (): boolean => {
    const c = corners.length ? corners[Math.floor(corners.length * r())] : -1, deep = Math.min(4 + 7 * r() ** 1.4, 0.35 * short), lean = 0.6 * (r() - 0.5), rest = (7 + 13 * r() ** 1.3) * DEG * gives, broken = 0.45 + 0.4 * r();
    if (c < 0 || deep < 2.5 || !free(at[c])) return false;
    const [ix, iy] = inward[c], q: P = [at[c][0] + ix * deep, at[c][1] + iy * deep], cs = Math.cos(lean), sn = Math.sin(lean), ux = -iy * cs - ix * sn, uy = ix * cs - iy * sn;
    const one = across(o.rings, q, [ux, uy]), two = across(o.rings, q, [-ux, -uy]);
    // (the line runs so that the tip lies to its left; a tip so blunt that the line would go far into the piece stays as it is)
    if (!(one + two < 4.5 * deep)) return false;
    const left = ux * (at[c][1] - q[1]) - uy * (at[c][0] - q[0]) > 0 ? 1 : -1, d: P = [ux * left, uy * left], back = (left > 0 ? two : one) + BEYOND_MM, pts = line([q[0] - d[0] * back, q[1] - d[1] * back], d, one + two + 2 * BEYOND_MM);
    add(pts, at[c], { high: 0.04, left: 0.9, right: 0.9, rest: Math.min(Math.tan(rest), TIP_MM / deep), broken, even: true }, [at[c]]);
    return true;
  };
  const thumb = (): boolean => {
    const i = Math.floor(n * r()), long = Math.min(5 + 6 * r(), 0.5 * short), into = 3 + 5 * r(), lean = 1.1 * (r() - 0.5), high = (0.16 + 0.2 * r()) * gives, near = 0.9 + 0.8 * r(), far = 3.5 + 3.5 * r(), broken = 0.15 + 0.3 * r();
    const [ix, iy] = inward[i], m: P = [at[i][0] + ix * into, at[i][1] + iy * into], c = Math.cos(lean), s = Math.sin(lean), d: P = [-iy * c - ix * s, ix * c - iy * s];
    if (across(o.rings, at[i], inward[i]) < 1.5 * into || !free(m)) return false;
    // (the nail is round towards the middle of the sheet, and the steep side is the nail's)
    add(line([m[0] - (d[0] * long) / 2, m[1] - (d[1] * long) / 2], d, long, -0.9 / long ** 1.3), m, { high, left: near, right: far, broken: broken * gives });
    return true;
  };
  const want = Math.min(MOST, Math.floor((per * n * STEP_MM) / 100 + r()));
  for (let k = 0; k < want; k++) {
    const what = r();
    if (what < 0.55 ? !fold() : what < 0.8 ? !corner() : !thumb()) if (r() < 0.6) thumb();
  }
  return out;
}
