/**
 * The corners of a glued piece that was handled (photo and 3D paper): now and then one is crushed, rounded and ragged, or bent up a little. A player of
 * the guessing game knew our card by its perfect corners. Only pieces made from now on (layer.handV); none from a perfect hand. Sizes by eye.
 */
import { pointInRing, type Ring } from '../../geometry/polygon';
import { hashSeed, mulberry32 } from '../../util/random';

type P = [number, number];
/** How often a corner is knocked, per skill level (Daycare to God-like), on a card handled as usual. */
const OFTEN = [0.24, 0.18, 0.12, 0.05, 0];
/** At most so many of one piece (a letter has a dozen corners). */
const MOST = 2;
/** The arms a corner is measured with, mm, and the widest angle that still is one. */
const ARM_MM = 2, CORNER = (125 * Math.PI) / 180;

export const cornerChance = (skill: number, wear: number): number => {
  if (skill > 0.97 || !(wear > 0.05)) return 0;
  const t = 4 * Math.max(0, Math.min(1, skill)), i = Math.min(3, Math.floor(t));
  return (OFTEN[i] + (OFTEN[i + 1] - OFTEN[i]) * (t - i)) * Math.min(2, wear);
};

interface Walk { total: number; at: (s: number) => P; from: number[] }
function walk(r: Ring): Walk {
  const from = [0];
  for (let i = 1; i <= r.length; i++) from.push(from[i - 1] + Math.hypot(r[i % r.length][0] - r[i - 1][0], r[i % r.length][1] - r[i - 1][1]));
  const total = from[r.length];
  const at = (s: number): P => {
    const q = ((s % total) + total) % total;
    let lo = 0, hi = r.length;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (from[m] <= q) lo = m; else hi = m; }
    const a = r[lo], b = r[(lo + 1) % r.length], t = (q - from[lo]) / (from[lo + 1] - from[lo] || 1);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  return { total, at, from };
}

export interface Corner { ring: number; s: number; at: P; /** Unit vector into the paper, along the middle of the corner. */ in: P }

/** The corners that stick out, of the outer rings (sheet mm). */
export function cornersOf(rings: readonly Ring[]): Corner[] {
  const out: Corner[] = [];
  rings.forEach((r, ring) => {
    if (r.length < 3 || rings.some((o, j) => j !== ring && pointInRing(r[0][0], r[0][1], o))) return;
    const w = walk(r);
    if (w.total < 8 * ARM_MM) return;
    const found: (Corner & { angle: number })[] = [];
    for (let s = 0; s < w.total; s += 0.25) {
      const p = w.at(s), a = w.at(s - ARM_MM), b = w.at(s + ARM_MM), ax = a[0] - p[0], ay = a[1] - p[1], bx = b[0] - p[0], by = b[1] - p[1], la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
      if (la < 0.9 * ARM_MM || lb < 0.9 * ARM_MM) continue;
      const angle = Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb))));
      const mx = (ax + bx) / 2, my = (ay + by) / 2, l = Math.hypot(mx, my);
      // (into the paper, not into a notch)
      if (angle < CORNER && l > 1e-3 && pointInRing(p[0] + mx, p[1] + my, r)) found.push({ ring, s, at: p, in: [mx / l, my / l], angle });
    }
    const kept: Corner[] = [];
    for (const c of found.sort((x, y) => x.angle - y.angle)) if (!kept.some((k) => Math.hypot(k.at[0] - c.at[0], k.at[1] - c.at[1]) < 2.5 * ARM_MM)) kept.push(c);
    out.push(...kept.sort((x, y) => x.s - y.s));
  });
  return out;
}

/** The point `s` along a ring (mm from its first point, round and round). */
export const along = (r: Ring): ((s: number) => P) => walk(r).at;

/** Puts each new stretch `line` in place of what the ring had between s0 and s1. */
export function relay(rings: Ring[], laid: readonly { ring: number; s0: number; s1: number; line: P[] }[]): void {
  rings.forEach((r, ring) => {
    const here = laid.filter((l) => l.ring === ring);
    if (!here.length) return;
    const w = walk(r), { total } = w, wrap = (s: number): number => ((s % total) + total) % total;
    const parts: { s: number; points: Ring }[] = [
      ...r.flatMap((p, i) => (here.some((l) => wrap(w.from[i] - l.s0) <= l.s1 - l.s0) ? [] : [{ s: w.from[i], points: [p] as Ring }])),
      ...here.map((l) => ({ s: wrap(l.s0), points: l.line as Ring })),
    ];
    rings[ring] = parts.sort((a, b) => a.s - b.s).flatMap((p) => p.points);
  });
}

export function toLine(line: readonly P[], u: number, v: number): number {
  let d = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], dx = line[i][0] - ax, dy = line[i][1] - ay, t = Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / (dx * dx + dy * dy || 1)));
    d = Math.min(d, Math.hypot(u - ax - t * dx, v - ay - t * dy));
  }
  return d;
}

export interface Knocked {
  key: string;
  rings: Ring[];
  /** The distance to the outline, mm, + inside, with what was crushed off taken into account. */
  edge: (d: number, u: number, v: number) => number;
  /** How high a knocked corner stands, mm. */
  up: (u: number, v: number) => number;
}

/** The corners of one piece that were knocked, or null. `rings`: sheet mm; `short`: the shorter side of the piece, mm. */
export function knocked(rings: readonly Ring[], seed: number, chance: number, short: number): Knocked | null {
  if (!(chance > 0) || short < 7) return null;
  const all = cornersOf(rings), each = chance * Math.min(1, 5 / Math.max(1, all.length));
  const hit = all.flatMap((c, i) => {
    const r = mulberry32(hashSeed(seed, 'corner', i));
    return r() < each ? [{ c, crush: r() < 0.5, a: r(), b: r(), r }] : [];
  }).slice(0, MOST);
  if (!hit.length) return null;
  const out = rings.map((r) => r.slice() as Ring), cuts: { at: P; a: number; line: P[]; gone: Ring }[] = [], ups: { at: P; in: P; long: number; high: number }[] = [];
  // (all are measured on the ring as it was, and put into it together)
  const laid: { ring: number; s0: number; s1: number; line: P[] }[] = [];
  for (const h of hit) {
    const { c } = h;
    if (h.crush) {
      const a = Math.min(1.3 + 1.9 * h.a, 0.16 * short), w = walk(rings[c.ring]);
      const s0 = c.s - a, s1 = c.s + a, pa = w.at(s0), pb = w.at(s1);
      const line: P[] = [pa];
      for (let i = 1; i < 8; i++) {
        const t = i / 8, rag = (0.05 + 0.2 * h.r()) * Math.sin(Math.PI * t);
        line.push([(1 - t) ** 2 * pa[0] + 2 * t * (1 - t) * c.at[0] + t * t * pb[0] + c.in[0] * rag, (1 - t) ** 2 * pa[1] + 2 * t * (1 - t) * c.at[1] + t * t * pb[1] + c.in[1] * rag]);
      }
      line.push(pb);
      laid.push({ ring: c.ring, s0, s1, line });
      cuts.push({ at: c.at, a, line, gone: [pa, c.at, pb, ...line.slice(1, -1).reverse()] as Ring });
      ups.push({ at: c.at, in: c.in, long: 2.4 * a, high: 0.3 + 0.6 * h.b });
    } else ups.push({ at: c.at, in: c.in, long: Math.min(4.5 + 4.5 * h.a, 0.32 * short), high: (0.8 + 1.2 * h.b) * Math.min(1, short / 25) });
  }
  relay(out, laid);
  return {
    key: `knocked ${hit.map((h) => `${h.c.ring},${h.c.s.toFixed(2)},${h.crush ? 'c' : 'b'}${h.a.toFixed(3)},${h.b.toFixed(3)}`).join(';')}`,
    rings: out,
    edge: (d, u, v) => {
      for (const c of cuts) {
        if (Math.hypot(u - c.at[0], v - c.at[1]) > 2.5 * c.a) continue;
        const to = toLine(c.line, u, v);
        d = pointInRing(u, v, c.gone) ? Math.min(d, -to) : Math.min(d, to);
      }
      return d;
    },
    up: (u, v) => {
      let z = 0;
      for (const q of ups) {
        const x = u - q.at[0], y = v - q.at[1];
        if (Math.hypot(x, y) > 1.8 * q.long) continue;
        const t = 1 - (x * q.in[0] + y * q.in[1]) / q.long;
        // (a flat face from the line it was bent along)
        if (t > 0) z = Math.max(z, (q.high * 1.15 * t * t) / (t + 0.15));
      }
      return z;
    },
  };
}
