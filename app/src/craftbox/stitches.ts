/**
 * Sewing, the pure part: lines in mm become holes and thread in the order a needle makes them. Stitches alternate front,
 * back, front: the back is never invented, it is the way the thread really has to go to reach the next hole.
 * The maker's skill decides how even it is; God-like makes no mistakes, and even Daycare keeps words readable (what goes
 * wrong is capped by how big the thing sewn is, and knots and tangles stay at the ends).
 */
import { glyphFor } from '../fonts/handwriting/alphabet';
import type { StitchKind } from '../model/types';

/** How far inside its cut edge a sewn piece is stitched (mm), and how wide things round a seam are taken to be. */
export const SEAM_INSET_MM = 2.2;
export const SEAM_ROOM_MM = 20;
export const STITCH_MM = 3.6;
export const SEAM_THREAD = '#b3262c';
export const SEAM_THREAD_MM = 0.85;
/**
 * Version 2 of sewing (look.glue.sewV, CraftLayer.sewV): pulled flat, thinner, small crisp holes. The hand also sets what it sews with, at the five
 * levels: thick wool, a thinner wool, embroidery thread, fine thread, the finest (measured by stitch length on references 11 and 24: 0.1 to
 * 0.25 of it; the millimetres are a guess from the size of the cards).
 */
const BY_SKILL_MM = [2, 1.45, 1, 0.6, 0.55] as const;
export function threadMm(skill: number): number {
  const at = Math.min(1, Math.max(0, skill)) * 4, i = Math.min(3, Math.floor(at));
  return Math.round(100 * (BY_SKILL_MM[i] + (BY_SKILL_MM[i + 1] - BY_SKILL_MM[i]) * (at - i))) / 100;
}
/** How loose the hand leaves it: 1 at Daycare (arching, much as in version 1), 0 from Weekend crafter up. */
export const looseness = (skill: number): number => Math.min(1, Math.max(0, 1 - 2 * skill));

export type P = [number, number];
/** A point of a thread: place (mm) and height of its axis above what it lies on (mm). */
export type P3 = [number, number, number];

export interface Hole {
  x: number;
  y: number;
  r: number;
  /** The far end of a tear between two holes. */
  to?: P;
}

export interface Thread {
  pts: P3[];
  seed: number;
  /** A cut end at the last point. */
  fray?: boolean;
}

export interface Sewing {
  holes: Hole[];
  /** The stitches on the front, in sewing order. */
  stitches: (Thread & { a: P; b: P })[];
  /** Loose ends and tangles on the front. */
  extras: Thread[];
  /** The way the thread goes on the reverse, with its knots (same coordinates: not yet mirrored). */
  back: Thread[];
  /** Tape over the ends on the reverse. */
  tapes: { x: number; y: number; w: number; h: number; angle: number }[];
}

export interface SewSpec {
  stitch: StitchKind;
  /** The lines to sew, mm. */
  lines: readonly (readonly (readonly [number, number])[])[];
  skill: number;
  seed: number;
  /** Stitch length (mm). */
  len: number;
  /** How big the smallest thing that must stay readable is (mm): letter height, piece width. */
  room: number;
  /** Thread radius (mm). */
  r: number;
  /** A seam round a piece: corners need no hole of their own and nothing hangs out. */
  seam?: boolean;
  /** Version 2: pulled flat. The holes land where they always did. */
  flat?: boolean;
  /** (CraftLayer.fitV) Back stitch at a corner goes into the hole it has just made, not into another beside it. */
  fit?: boolean;
}

export function rng(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const dist = (a: readonly [number, number], b: readonly [number, number]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/* ---------------------------------------------------------------- words */

/** Catmull-Rom through the points. */
function curve(pts: P[]): P[] {
  const out: P[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < 5; k++) {
      const t = k / 5;
      const f = (j: 0 | 1) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** A word in the app's own printing alphabet, capitals `cap` high (any unit), centred on (0, 0). */
export function wordLines(text: string, cap: number): P[][] {
  const k = cap / 15;
  const glyphs = [...text].map((ch) => (ch === ' ' ? null : glyphFor(ch)));
  const gap = 3.4;
  const total = glyphs.reduce((n, g) => n + (g ? g[0] : 6) + gap, -gap);
  let x = -(total * k) / 2;
  const out: P[][] = [];
  for (const g of glyphs) {
    if (g)
      for (let st of g[1].split('|')) {
        const smoothIt = st.startsWith('~');
        if (smoothIt) st = st.slice(1);
        const pts = st.trim().split(/\s+/).map((q) => q.split(',').map(Number)).map(([u, v]) => [x + u * k, (v + 7.5) * k] as P);
        out.push(smoothIt ? curve(pts) : pts);
      }
    x += ((g ? g[0] : 6) + gap) * k;
  }
  return out;
}

/* ---------------------------------------------------------------- holes along a line */

/** Corners sharper than 40 degrees get a hole of their own. */
export function splitAtCorners(path: P[]): P[][] {
  const out: P[][] = [];
  let cur: P[] = [path[0]];
  for (let i = 1; i < path.length; i++) {
    cur.push(path[i]);
    if (i + 1 < path.length) {
      let d = Math.abs(Math.atan2(path[i + 1][1] - path[i][1], path[i + 1][0] - path[i][0]) - Math.atan2(path[i][1] - path[i - 1][1], path[i][0] - path[i - 1][0]));
      if (d > Math.PI) d = 2 * Math.PI - d;
      if (d > 0.7) {
        out.push(cur);
        cur = [path[i]];
      }
    }
  }
  out.push(cur);
  return out;
}

const lengthOf = (path: readonly P[]): number => path.slice(1).reduce((n, p, i) => n + dist(path[i], p), 0);

function along(path: readonly P[], s: number): P {
  for (let i = 1; i < path.length; i++) {
    const d = dist(path[i - 1], path[i]);
    if (s <= d || i === path.length - 1) {
      const t = d ? Math.min(1, s / d) : 0;
      return [lerp(path[i - 1][0], path[i][0], t), lerp(path[i - 1][1], path[i][1], t)];
    }
    s -= d;
  }
  return path[0];
}

/** Holes along a path, about `len` apart; a careless hand spaces them unevenly. */
function spaced(path: readonly P[], len: number, slop: number, rand: () => number, odd: boolean): P[] {
  const total = lengthOf(path);
  let n = Math.max(1, Math.round(total / len));
  if (odd && n % 2 === 0) n += 1;
  const w = Array.from({ length: n }, () => 1 + (rand() - 0.5) * 1.3 * slop);
  const sum = w.reduce((a, b) => a + b, 0);
  let s = 0;
  const out: P[] = [along(path, 0)];
  for (let i = 0; i < n; i++) {
    s += (w[i] / sum) * total;
    out.push(along(path, s));
  }
  return out;
}

/* ---------------------------------------------------------------- sewing */

/** Longest seam that is sewn (holes): beyond this the stitches grow. */
const MOST_STITCHES = 500;

export function sew(spec: SewSpec): Sewing {
  const { skill, r: R } = spec;
  const slop = 1 - skill;
  const rand = rng(spec.seed);
  const out: Sewing = { holes: [], stitches: [], extras: [], back: [], tapes: [] };
  const lines = spec.lines.map((l) => l.map((p) => [p[0], p[1]] as P)).filter((l) => l.length);
  const total = lines.reduce((n, l) => n + lengthOf(l), 0);
  const len = Math.max(spec.len * (1 + 0.6 * slop * slop), total / MOST_STITCHES);
  // what goes wrong stays small beside what is sewn: a word is still read, a little heart is still a heart
  const jit = Math.min(1.5 * slop ** 1.6, spec.room * 0.055);
  const wild = Math.min(1, spec.room / 18);
  const loose = spec.flat ? looseness(skill) : 1, taut = spec.flat ? 0.4 + 0.6 * loose : 1;

  const hole = (p: P, share = 0.45): P => {
    for (const q of out.holes) if (Math.hypot(q.x - p[0], q.y - p[1]) < share) return [q.x, q.y];
    out.holes.push({ x: p[0], y: p[1], r: R * 0.76 * (1 + slop * 0.6 * rand()) });
    return p;
  };
  const shaky = (p: P): P => [p[0] + (rand() - 0.5) * 2 * jit, p[1] + (rand() - 0.5) * 2 * jit];

  const backRun = (from: P, to: P) => {
    const L = dist(from, to);
    const sag = (0.12 + 2.4 * slop * slop) * Math.min(1, L / 8);
    const nx = -(to[1] - from[1]) / (L || 1), ny = (to[0] - from[0]) / (L || 1);
    const bow = (rand() - 0.5) * 2 * sag, wob = (rand() - 0.5) * sag;
    const n = Math.max(8, Math.min(40, Math.round(L)));
    const pts: P3[] = Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      const off = Math.sin(Math.PI * t) * bow + Math.sin(2 * Math.PI * t) * wob;
      return [lerp(from[0], to[0], t) + nx * off, lerp(from[1], to[1], t) + ny * off, R * (-0.2 + 1.1 * smooth(0, 0.7, Math.min(t, 1 - t) * L)) + Math.sin(Math.PI * t) * slop * 0.4];
    });
    out.back.push({ pts, seed: rand() * 100 });
  };

  /** A knot: the thread wound tight round itself, with its cut end. */
  const knot = (at: P, tailMm: number) => {
    const big = 0.12 + 0.7 * slop * slop;
    const pts: P3[] = [];
    const turns = 2 + Math.round(big * 5);
    let a = rand() * 6.28;
    for (let i = 0; i <= turns * 12; i++) {
      const t = i / (turns * 12);
      a += (Math.PI * 2) / 12;
      const rr = (0.3 + big) * (0.6 + 0.5 * Math.sin(t * 17 + spec.seed));
      pts.push([at[0] + Math.cos(a + Math.sin(t * 9) * big) * rr, at[1] + Math.sin(a) * rr * 0.75, R * (0.6 + 1.5 * Math.sin(Math.PI * t))]);
    }
    let [x, y] = pts[pts.length - 1];
    let dir = rand() * 6.28;
    const n = Math.max(2, Math.round(tailMm * 2));
    for (let i = 1; i <= n; i++) {
      dir += (rand() - 0.5) * 0.45;
      x += Math.cos(dir) * 0.5;
      y += Math.sin(dir) * 0.5;
      pts.push([x, y, R * (0.9 + 1.2 * slop * Math.sin((Math.PI * i) / n))]);
    }
    out.back.push({ pts, seed: rand() * 100, fray: true });
    if (rand() < 0.3 + slop * 0.6) out.tapes.push({ x, y, w: 7 + 6 * slop + rand() * 3, h: 4.5 + rand() * 1.5, angle: (rand() - 0.5) * (0.3 + 2 * slop) });
  };

  let last: P | null = null;
  const front = (a: P, b: P) => {
    const L = dist(a, b);
    if (L < 0.2) return;
    if (!last) knot([a[0] + 0.5, a[1] + 0.4], 3 + 7 * slop);
    else backRun(last, a);
    last = b;
    const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
    // slack: the stitch bellies out sideways and stands off the paper
    const slack = (rand() - 0.5) * 2 * Math.min(1.7 * slop ** 1.8, spec.room * 0.07) * Math.min(1, L / 4) * taut;
    const loop = rand() < slop ** 3 * 0.14 * wild ? 1 : 0;
    const wave = (rand() - 0.5) * slop * slop * 1.2 * wild;
    const n = Math.max(6, Math.min(28, Math.round(L * 5)));
    const pts: P3[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const s = Math.sin(Math.PI * t);
      const off = s * slack * (1 + loop * 1.6) + Math.sin(2 * Math.PI * t) * wave;
      // (flat: out of one hole, down on the paper at once, and into the other; its middle rests a little pressed in)
      const z = spec.flat
        ? R * (-0.5 + 0.2 * loose + (1.25 - 0.05 * loose) * smooth(0, 0.5 + 0.6 * loose, Math.min(t, 1 - t) * L)) + s * (slop * slop * 0.5 * loose + loop * 1.4)
        : R * (-0.3 + 1.2 * smooth(0, 1.1, Math.min(t, 1 - t) * L)) + s * (slop * slop * 0.5 + loop * 1.4);
      pts.push([lerp(a[0], b[0], t) + nx * off, lerp(a[1], b[1], t) + ny * off, z]);
    }
    out.stitches.push({ a, b, pts, seed: rand() * 100 });
  };

  for (const line of lines) {
    if (spec.stitch === 'cross') {
      const half = len * 0.4;
      const whole = lengthOf(line);
      const n = Math.max(1, Math.round(whole / (half * 2.5)));
      for (let k = 0; k <= (whole < half ? 0 : n); k++) {
        const [cx, cy] = along(line, (whole * k) / n);
        front(hole(shaky([cx - half, cy + half])), hole(shaky([cx + half, cy - half])));
        front(hole(shaky([cx + half, cy + half])), hole(shaky([cx - half, cy - half])));
      }
      continue;
    }
    if (line.length < 2 || lengthOf(line) < 0.6) {
      // a dot (over an i): one short stitch
      const [x, y] = line[0];
      front(hole(shaky([x, y - 0.8])), hole(shaky([x, y + 0.8])));
      continue;
    }
    let end: P | null = null;
    for (const path of spec.seam ? [line] : splitAtCorners(line)) {
      // (running stitch shows every other step, so its steps are shorter for the same length of thread on top)
      const q = spaced(path, spec.stitch === 'running' ? len * 0.85 : len, slop, rand, spec.stitch === 'running').map((p, i) => {
        const had = out.holes.length, at = hole(shaky(p));
        if (i || !end || !spec.fit || spec.stitch !== 'back') return at;
        // (every die is still thrown: the other holes land where they did)
        out.holes.length = had;
        return end;
      });
      end = q[q.length - 1];
      if (spec.stitch === 'running') for (let i = 0; i + 1 < q.length; i += 2) front(q[i], q[i + 1]);
      else for (let i = 0; i + 1 < q.length; i++) front(q[i + 1], q[i]);
    }
  }
  if (last) knot(last, 4 + 9 * slop);
  const N = out.stitches.length;
  if (!N) return out;
  // a careless hand leaves an end standing out of a hole now and then
  if (spec.flat && skill < 0.4) {
    const more = rng(spec.seed + 991);
    for (const s of out.stitches) {
      if (more() > 0.4 * (0.4 - skill)) continue;
      let [x, y] = s.b, dir = more() * 6.28;
      const pts: P3[] = [[x, y, -0.2]];
      for (let j = 1; j <= 5; j++) {
        dir += (more() - 0.5) * 0.9;
        pts.push([(x += Math.cos(dir) * 0.45 * (0.5 + wild)), (y += Math.sin(dir) * 0.45 * (0.5 + wild)), R * (0.7 + 0.8 * Math.sin((Math.PI * j) / 6))]);
      }
      out.extras.push({ pts, seed: more() * 100, fray: true });
    }
  }

  // loose ends that were never pulled through: at the two ends of the sewing, leading down and away
  const tails = spec.seam ? (skill < 0.15 ? 1 : 0) : skill < 0.15 ? 2 : skill < 0.4 ? 1 : 0;
  for (let k = 0; k < tails; k++) {
    const s = out.stitches[k ? N - 1 : 0];
    let [x, y] = k ? s.b : s.a;
    let dir = (k ? 0.6 : 2.4) + rand() * 0.5;
    const pts: P3[] = [[x, y, -0.2]];
    const n = Math.round((6 + 18 * slop * slop) * (0.4 + 0.6 * wild));
    const turn = (rand() - 0.5) * 0.16;
    for (let j = 1; j <= n; j++) {
      dir += turn + (rand() - 0.5) * 0.4;
      x += Math.cos(dir) * 0.6;
      y += Math.abs(Math.sin(dir)) * 0.6;
      pts.push([x, y, R * 0.9 + 1.2 * slop * Math.sin((Math.PI * j) / (n * 1.4))]);
    }
    out.extras.push({ pts, seed: rand() * 100, fray: true });
  }
  // the thread tangles where the sewing ended
  if (skill < 0.15) {
    const [bx, by] = out.stitches[N - 1].b;
    const cx = bx + 2 * wild + 1, cy = by + 1.5 * wild + 1;
    const big = 1 + 2 * wild;
    const pts: P3[] = [[bx, by, 0]];
    let x = bx, y = by, dir = rand() * 6.28, turn = 0.5;
    for (let j = 1; j < 90; j++) {
      if (rand() < 0.08) turn = (rand() < 0.3 ? -1 : 1) * (0.2 + rand() * 0.6);
      dir += turn + (rand() - 0.5) * 0.5;
      if (Math.hypot(x - cx, y - cy) > big) dir = Math.atan2(cy - y, cx - x) + (rand() - 0.5) * 2;
      x += Math.cos(dir) * 0.6;
      y += Math.sin(dir) * 0.6;
      pts.push([x, y, R + (1 + Math.sin(j * 0.23) * Math.sin(j * 0.071)) * 0.6]);
    }
    out.extras.push({ pts, seed: rand() * 100 });
  }
  // sewn flat it is no scribble but a clumsy knot: an overhand knot (a trefoil cut open), pulled askew, its end cut off
  // (in the tangle's place and by its own dice, so that the holes that tear stay the same ones)
  if (skill < 0.15 && spec.flat) {
    const own = rng(spec.seed + 313);
    const [bx, by] = out.stitches[N - 1].b;
    const k = R * (1.55 + 0.4 * wild), turn = own() * 6.28, c = Math.cos(turn), s = Math.sin(turn), squash = 0.7 + 0.25 * own();
    const cx = bx + 4.2 * k, cy = by + 2.6 * k;
    const pts: P3[] = [[bx, by, -0.2]];
    for (let j = 0; j <= 60; j++) {
      const t = Math.PI / 3 + 0.2 + (j / 60) * (2 * Math.PI - 0.4), loose = 1 + 0.16 * Math.sin(2.3 * t + spec.seed);
      const u = (Math.sin(t) + 2 * Math.sin(2 * t)) * k * loose, v = (Math.cos(t) - 2 * Math.cos(2 * t)) * k * loose * squash;
      pts.push([cx + u * c - v * s, cy + u * s + v * c, R * (1.25 - 1.15 * Math.sin(3 * t))]);
    }
    let [x, y] = pts[pts.length - 1];
    let dir = Math.atan2(y - cy, x - cx);
    for (let j = 1; j <= 9; j++) {
      dir += (own() - 0.5) * 0.35;
      x += Math.cos(dir) * 0.6;
      y += Math.sin(dir) * 0.6;
      pts.push([x, y, R * (0.9 + 0.9 * Math.sin((Math.PI * j) / 12))]);
    }
    out.extras[out.extras.length - 1] = { pts, seed: own() * 100, fray: true };
    // (the knot takes the place of the loose end there)
    out.extras.splice(-2, 1);
  }
  // holes too close tear into one
  if (skill < 0.15) {
    let left = Math.min(3, Math.ceil(out.holes.length / 14));
    for (let k = 0; k < 400 && left > 0; k++) {
      const p = out.holes[Math.floor(rand() * out.holes.length)], q = out.holes[Math.floor(rand() * out.holes.length)];
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      if (p !== q && !p.to && d < len * 1.15 && d > 1) {
        p.to = [q.x, q.y];
        left--;
      }
    }
  }
  return out;
}

/* ---------------------------------------------------------------- a seam just inside a cut edge */

function segDist(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy || 1e-9;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}

function inside(rings: readonly (readonly (readonly [number, number])[])[], x: number, y: number): boolean {
  let yes = false;
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++)
      if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) yes = !yes;
  return yes;
}

const edgeDist = (rings: readonly (readonly (readonly [number, number])[])[], x: number, y: number): number => {
  let d = Infinity;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) d = Math.min(d, segDist(x, y, r[j][0], r[j][1], r[i][0], r[i][1]));
  return d;
};

/**
 * Where a piece with these outlines (mm) is sewn: a line `inset` inside its edge. A piece too narrow for that (a letter's
 * thin stroke) gets a few short stitches across it instead. Always at least one line when there is an outline at all.
 */
export function seamLines(rings: readonly (readonly (readonly [number, number])[])[], inset: number): P[][] {
  const out: P[][] = [];
  const short: P[][] = [];
  for (const ring of rings) {
    if (ring.length < 3) continue;
    const closed: P[] = [...ring, ring[0]].map((p) => [p[0], p[1]]);
    const total = lengthOf(closed);
    if (total < 6) continue;
    let area = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) area += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    // (the width of a thin thing, roughly)
    const width = Math.abs(area) / total;
    const d = Math.min(inset, width * 0.75);
    const step = 0.7;
    const n = Math.max(8, Math.round(total / step));
    let run: P[] = [];
    let kept = 0;
    const flush = () => {
      if (run.length > 3) out.push(run);
      run = [];
    };
    for (let i = 0; i <= n; i++) {
      const s = (total * i) / n;
      const p = along(closed, s), a = along(closed, Math.max(0, s - 0.8)), b = along(closed, Math.min(total, s + 0.8));
      const l = dist(a, b) || 1;
      let q: P = [p[0] - ((b[1] - a[1]) / l) * d, p[1] + ((b[0] - a[0]) / l) * d];
      if (!inside(rings, q[0], q[1])) q = [2 * p[0] - q[0], 2 * p[1] - q[1]];
      if (inside(rings, q[0], q[1]) && edgeDist(rings, q[0], q[1]) > d * 0.8) {
        run.push(q);
        kept++;
      } else flush();
    }
    flush();
    if (kept < n * 0.35) {
      // too narrow to go round: stitched across in three places
      for (const at of [0.08, 0.41, 0.74]) {
        const p = along(closed, total * at), a = along(closed, Math.max(0, total * at - 0.6)), b = along(closed, total * at + 0.6);
        const l = dist(a, b) || 1;
        let nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
        if (!inside(rings, p[0] + nx * 0.4, p[1] + ny * 0.4)) (nx = -nx), (ny = -ny);
        let w = 0.4;
        while (w < 8 && inside(rings, p[0] + nx * (w + 0.3), p[1] + ny * (w + 0.3))) w += 0.3;
        short.push([[p[0] + nx * w * 0.12, p[1] + ny * w * 0.12], [p[0] + nx * w * 0.88, p[1] + ny * w * 0.88]]);
      }
    }
  }
  const lines = out.filter((l) => lengthOf(l) > 3);
  return lines.length + short.length ? [...lines, ...short] : out;
}
