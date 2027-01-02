/**
 * What small hands leave in a piece of paper that they held, turned and pressed down (pieces made from now on, layer.handV 4). Owner, 1 Jan: "the bends are too smooth given the
 * skill of the person cutting out the paper": a strip by a child lay in one soft even wave. Paper that was handled is flat, and here and there it has given way:
 *   corner   a tip caught on a finger: bent over along a slanting line, pressed back, and never quite flat again. The most common one
 *   across   a strip or a petal gave way while the rest of it was turned in the blades: a line that begins at an edge, slants in and runs out before it reaches the other
 *   thumb    where the other hand held it near the edge while the blades closed: a short curved one
 * It is ONE line each time. At it the sheet turns sharply, by a few degrees, and from there it eases back to flat within some 5 to 15 mm, on one side sooner than on the other: the tone is
 * a peak with a slope on either side. (Flat faces that end at a second and a third line looked like tape laid across.) Where the fingers were the fibres are broken for a few mm.
 * A surer hand makes fewer, a perfect one none. The lines are those of kinks.ts, so 3D paper and a photo have the same ones.
 * HOW MANY, HOW STEEP and HOW LONG are set BY EYE: nothing was measured on a child's paper. Pure; mm of the flat sheet, u right, v up.
 */
import { signedArea, type Ring } from '../../geometry/polygon';
import { hashSeed, mulberry32 } from '../../util/random';
import { givesWay } from './bend';
import type { Kink } from './kinks';
import { byLevel } from './mess';
import { YIELD } from './yields';

/** How many there are on 100 mm of outline: Daycare, Kindergarten, Weekend crafter, Master, God-like. */
const MANY = [0.75, 0.52, 0.16, 0.04, 0];
/** No piece has more. */
const MOST = 7;
/** How much of the soft even wave of an unhandled sheet goes, and how often the one broad bend of its own with it (bend.ts), by level. */
const CRISP = [0.85, 0.8, 0.35, 0.1, 0];
export const crispOf = (skill: number): number => byLevel(CRISP, skill);
/** A piece cut so looks otherwise with its kinks than without (a torn one has none: it was not turned in blades). */
export const showsGrips = ({ tool, skill }: { tool: string; skill: number }): boolean => tool !== 'torn' && crispOf(skill) > 0;
/** A piece is folded across where it is narrower than this; a piece whose shorter side is less than LEAST_MM is too small to be held by more than a fingertip. */
const NARROW_MM = 24, LEAST_MM = 7;
/** From one to the next, mm. */
const APART_MM = 9;
/** A bent tip stands no higher than this at its end, mm. */
const TIP_MM = 1.3;
/** By how much a sheet turns at a line: most of them 5 to 8 degrees, now and then a little more. */
const turnBy = (r: () => number): number => (5 + 3.5 * r() + (r() < 0.15 ? 4 * r() : 0)) * DEG;
const DEG = Math.PI / 180;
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
  /** A line from `a` the way `d` goes, `long` mm. No ruler was laid along it: it wanders by half a mm, in soft bends. */
  const line = (a: P, d: P, long: number, bow = 0): P[] => {
    const steps = Math.max(3, Math.round(long / LINE_MM)), step = long / steps, far = (0.25 + 0.35 * r()) * Math.min(1, long / 12), [w1, w2] = [1.1 + 0.9 * r(), 2.3 + 1.4 * r()], [f1, f2] = [2 * Math.PI * r(), 2 * Math.PI * r()];
    return Array.from({ length: steps + 1 }, (_, i): P => {
      const s = i * step, t = s / long, w = far * (Math.sin(w1 * Math.PI * t + f1) + 0.4 * Math.sin(w2 * Math.PI * t + f2)) + bow * s * (long - s);
      return [a[0] + d[0] * s - d[1] * w, a[1] + d[1] * s + d[0] * w];
    });
  };
  const add = (pts: P[], mid: P, k: Pick<Kink, 'high' | 'left' | 'right'> & Partial<Kink>, more: readonly P[] = []): void => {
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9, long = 0;
    pts.forEach(([x, y], i) => { if (i) long += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]); });
    for (const [x, y] of [...pts, ...more]) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
    const e = Math.max(k.left, k.right) + 1;
    out.push({ at: pts, long, peak: 0.5, wide, rest: 0, broken: 0.4, box: [a - e, b - e, c + e, d + e], ...k });
    mids.push(mid);
  };
  /** One line: where it is strongest the sheet turns by `turn`; near and far: where its two sides are flat again. */
  const eased = (turn: number, near: number, far: number, peak: number, begins: number, broken: number): Parameters<typeof add>[2] => {
    // (the height goes as the square of what is left of the way: the slope is twice height over reach at the line and fades evenly to nothing)
    const high = Math.tan(turn) / (2 / near + 2 / far), side = r() < 0.5;
    return { high, left: side ? near : far, right: side ? far : near, peak, eases: begins, broken: broken * gives };
  };
  /** It gives way where it is narrow: of a few places the narrowest. Seldom square across, and the line runs out on the way. */
  const fold = (): boolean => {
    let i = -1, width = NARROW_MM, way: P = [0, 0];
    for (let k = 0; k < 5; k++) {
      const q = Math.floor(n * r()), slant = (r() < 0.5 ? -1 : 1) * (0.2 + 0.65 * r()), c = Math.cos(slant), s = Math.sin(slant), d: P = [inward[q][0] * c - inward[q][1] * s, inward[q][0] * s + inward[q][1] * c];
      if (Math.abs(turn[q]) > 0.5) continue;
      const w = across(o.rings, at[q], d);
      if (w > 4 && w < width && free([at[q][0] + (d[0] * w) / 2, at[q][1] + (d[1] * w) / 2])) { i = q; width = w; way = d; }
    }
    const k = eased(turnBy(r) * gives, 4 + 3 * r(), 8 + 7 * r(), 0.3 + 0.3 * r(), 0.5 + 0.4 * r(), 0.3 + 0.4 * r()), part = 0.7 + 0.25 * r();
    if (i < 0) return false;
    const a: P = [at[i][0] - BEYOND_MM * way[0], at[i][1] - BEYOND_MM * way[1]];
    add(line(a, way, part * width + BEYOND_MM), [at[i][0] + (way[0] * width) / 2, at[i][1] + (way[1] * width) / 2], k);
    return true;
  };
  const corner = (): boolean => {
    const c = corners.length ? corners[Math.floor(corners.length * r())] : -1, deep = Math.min(4 + 7 * r() ** 1.3, 0.55 * short), lean = 0.9 * (r() - 0.5), rest = (4 + 10 * r() ** 1.3) * DEG * gives, broken = 0.45 + 0.4 * r();
    if (c < 0 || deep < 2.5 || !free(at[c])) return false;
    const [ix, iy] = inward[c], q: P = [at[c][0] + ix * deep, at[c][1] + iy * deep], cs = Math.cos(lean), sn = Math.sin(lean), ux = -iy * cs - ix * sn, uy = ix * cs - iy * sn;
    const one = across(o.rings, q, [ux, uy]), two = across(o.rings, q, [-ux, -uy]);
    // (the line runs so that the tip lies to its left; a tip so blunt that the line would go far into the piece stays as it is)
    if (!(one + two < 5 * deep)) return false;
    const left = ux * (at[c][1] - q[1]) - uy * (at[c][0] - q[0]) > 0 ? 1 : -1, d: P = [ux * left, uy * left], back = (left > 0 ? two : one) + BEYOND_MM, pts = line([q[0] - d[0] * back, q[1] - d[1] * back], d, one + two + 2 * BEYOND_MM);
    // (what bends is this tip alone: where the line, drawn on, would lift another part of the piece with it, as the next point of a star, the tip stays as it is)
    const room = one + two + deep, own = Math.max(one, two) + deep + 3;
    for (let j = 0; j < n; j++) { const x = at[j][0] - q[0], y = at[j][1] - q[1], way = Math.min((j - c + n) % n, (c - j + n) % n) * STEP_MM; if (way > own && d[0] * y - d[1] * x > 0.5 && Math.hypot(x, y) < room) return false; }
    add(pts, at[c], { high: 0.015, left: 0.9, right: 0.9, rest: Math.min(Math.tan(rest), TIP_MM / deep), broken, even: true }, [at[c]]);
    return true;
  };
  const thumb = (): boolean => {
    const i = Math.floor(n * r()), long = Math.min(5 + 6 * r(), 0.5 * short), into = 3 + 5 * r(), lean = 1.1 * (r() - 0.5), k = eased(turnBy(r) * gives, 2.5 + 1.5 * r(), 5 + 4 * r(), 0.35 + 0.3 * r(), 0, 0.15 + 0.25 * r());
    const [ix, iy] = inward[i], m: P = [at[i][0] + ix * into, at[i][1] + iy * into], c = Math.cos(lean), s = Math.sin(lean), d: P = [-iy * c - ix * s, ix * c - iy * s];
    if (across(o.rings, at[i], inward[i]) < 1.5 * into || !free(m)) return false;
    // (round towards the middle of the sheet, as a nail is)
    add(line([m[0] - (d[0] * long) / 2, m[1] - (d[1] * long) / 2], d, long, -0.9 / long ** 1.3), m, k);
    return true;
  };
  const want = Math.min(MOST, Math.floor((per * n * STEP_MM) / 100 + r()));
  for (let k = 0; k < want; k++) {
    const what = r();
    if (what < 0.45 ? !corner() : what < 0.9 ? !fold() : !thumb()) if (r() < 0.5) fold();
  }
  return out;
}
