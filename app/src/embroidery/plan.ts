/**
 * Sewing on the card: the pure part. Shapes and words become holes and thread, in the order a needle would make them.
 * Everything is in card mm (y down). Stitches alternate front, back, front: the back side is never invented, it is the
 * way the thread really has to go to reach the next hole.
 */
import { glyphFor } from '../fonts/handwriting/alphabet';

export type P = [number, number];
export type Rgb = [number, number, number];
export type StitchKind = 'running' | 'back' | 'cross' | 'star';

/** A point of a thread: place (mm) and height of its axis above the card (mm). */
export type P3 = [number, number, number];

export interface Hole {
  x: number;
  y: number;
  r: number;
  /** Rank in the pricking order. */
  order: number;
  used: boolean;
  /** A tear between two holes: the far end. */
  to?: P;
}

export interface Thread {
  pts: P3[];
  color: Rgb;
  r: number;
  seed: number;
  /** Frayed cut end at the last point. */
  fray?: boolean;
}

export interface Stitch extends Thread {
  a: P;
  b: P;
  /** Surface the thread lies on (a sewn piece, a button). */
  base: number;
}

export interface Piece {
  poly: P[];
  color: Rgb;
  /** How far the free edges stand up (mm). */
  lift: number;
  pins: P[];
}

export interface Button {
  x: number;
  y: number;
  r: number;
  color: Rgb;
}

export interface Tape {
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number;
}

export interface Plan {
  w: number;
  h: number;
  holes: Hole[];
  stitches: Stitch[];
  /** Tails, tangles and loops on the front, shown once the stitch of the same rank is done. */
  extras: (Thread & { after: number })[];
  back: Thread[];
  tapes: Tape[];
  pieces: Piece[];
  buttons: Button[];
  /** The pencil pattern on the reverse. */
  pencil: P[][];
}

export interface Element {
  kind: StitchKind;
  /** Paths the stitches follow. For 'cross': cell centres (one point each). For 'star': [centre, ...tips]. */
  paths: P[][];
  color: Rgb;
  len?: number;
  /** Thread radius (mm) where it is not the card's. */
  r?: number;
  piece?: { poly: P[]; color: Rgb };
  button?: Button;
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
const dist = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/* ---------------------------------------------------------------- shapes */

export function heart(cx: number, cy: number, size: number, n = 48): P[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = (i / n) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    return [cx + (x / 32) * size, cy - ((y + 2) / 32) * size] as P;
  });
}

export function starOutline(cx: number, cy: number, R: number, inner = 0.45): P[] {
  return Array.from({ length: 11 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? R * inner : R;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as P;
  });
}

export function treeOutline(cx: number, cy: number, s: number): P[] {
  const pts: P[] = [[0, -0.5], [0.22, -0.2], [0.1, -0.2], [0.32, 0.1], [0.18, 0.1], [0.42, 0.38], [0.07, 0.38], [0.07, 0.5], [-0.07, 0.5], [-0.07, 0.38], [-0.42, 0.38], [-0.18, 0.1], [-0.32, 0.1], [-0.1, -0.2], [-0.22, -0.2], [0, -0.5]];
  return pts.map(([x, y]) => [cx + x * s, cy + y * s] as P);
}

/** Catmull-Rom through the points. */
function curve(pts: P[]): P[] {
  const out: P[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < 8; k++) {
      const t = k / 8;
      const f = (j: 0 | 1) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** A word in the app's own printing alphabet, `cap` mm high, centred on (cx, baseline). */
export function wordPaths(text: string, cx: number, baseline: number, cap: number): P[][] {
  const k = cap / 15;
  const glyphs = [...text].map((ch) => (ch === ' ' ? null : glyphFor(ch)));
  const gap = 3.2;
  const total = glyphs.reduce((n, g) => n + (g ? g[0] : 6) + gap, -gap);
  let x = cx - (total * k) / 2;
  const out: P[][] = [];
  for (const g of glyphs) {
    if (g)
      for (let st of g[1].split('|')) {
        const smoothIt = st.startsWith('~');
        if (smoothIt) st = st.slice(1);
        const pts = st.trim().split(/\s+/).map((q) => q.split(',').map(Number)).map(([u, v]) => [x + u * k, baseline + v * k] as P);
        out.push(smoothIt ? curve(pts) : pts);
      }
    x += ((g ? g[0] : 6) + gap) * k;
  }
  return out;
}

/* ---------------------------------------------------------------- stitching */

/** Corners sharper than 40 degrees get a hole of their own. */
function splitAtCorners(path: P[]): P[][] {
  const out: P[][] = [];
  let cur: P[] = [path[0]];
  for (let i = 1; i < path.length; i++) {
    cur.push(path[i]);
    if (i + 1 < path.length) {
      const a = Math.atan2(path[i][1] - path[i - 1][1], path[i][0] - path[i - 1][0]);
      const b = Math.atan2(path[i + 1][1] - path[i][1], path[i + 1][0] - path[i][0]);
      let d = Math.abs(b - a);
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

function along(path: P[], s: number): P {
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
function spaced(path: P[], len: number, slop: number, rand: () => number, odd: boolean): P[] {
  const total = path.slice(1).reduce((n, p, i) => n + dist(path[i], p), 0);
  let n = Math.max(1, Math.round(total / len));
  if (odd && n % 2 === 0) n += 1;
  const w = Array.from({ length: n }, () => 1 + (rand() - 0.5) * 1.5 * slop);
  const sum = w.reduce((a, b) => a + b, 0);
  let s = 0;
  const out: P[] = [along(path, 0)];
  for (let i = 0; i < n; i++) {
    s += (w[i] / sum) * total;
    out.push(along(path, s));
  }
  return out;
}

export interface SewOptions {
  skill: number;
  seed: number;
  threadR?: number;
}

/** The whole card: holes, stitches, the mess and the reverse. */
export function sew(w: number, h: number, elements: Element[], o: SewOptions): Plan {
  const skill = o.skill;
  const slop = 1 - skill;
  const rand = rng(o.seed);
  const R = o.threadR ?? 0.42;
  const plan: Plan = { w, h, holes: [], stitches: [], extras: [], back: [], tapes: [], pieces: [], buttons: [], pencil: [] };
  const jit = 1.5 * slop ** 1.6;

  // one hole per place: two stitches that meet share it
  const hole = (p: P, share = 0.45): P => {
    for (const q of plan.holes) if (Math.hypot(q.x - p[0], q.y - p[1]) < share) return [q.x, q.y];
    plan.holes.push({ x: p[0], y: p[1], r: 0.32 * (1 + slop * 0.7 * rand()), order: plan.holes.length, used: true });
    return p;
  };
  const shaky = (p: P): P => [p[0] + (rand() - 0.5) * 2 * jit, p[1] + (rand() - 0.5) * 2 * jit];

  let last: P | null = null;
  let lastColor: Rgb | null = null;

  const backRun = (from: P, to: P, color: Rgb) => {
    const L = dist(from, to);
    const sag = (0.15 + 2.6 * slop * slop) * Math.min(1, L / 8);
    const nx = -(to[1] - from[1]) / (L || 1), ny = (to[0] - from[0]) / (L || 1);
    const bow = (rand() - 0.5) * 2 * sag, wob = (rand() - 0.5) * sag;
    const pts: P3[] = Array.from({ length: 25 }, (_, i) => {
      const t = i / 24;
      const off = Math.sin(Math.PI * t) * bow + Math.sin(2 * Math.PI * t) * wob;
      const z = R * (-0.7 + 1.6 * smooth(0, 0.7, Math.min(t, 1 - t) * L)) + Math.sin(Math.PI * t) * slop * 0.5;
      return [lerp(from[0], to[0], t) + nx * off, lerp(from[1], to[1], t) + ny * off, z];
    });
    plan.back.push({ pts, color, r: R, seed: rand() * 100 });
  };

  /** A knot: the thread wound tight around itself, with a tail. */
  const knot = (at: P, color: Rgb, out: Thread[], tailMm: number, big: number) => {
    const pts: P3[] = [];
    const turns = 3 + big * 5;
    let a = rand() * 6.28;
    for (let i = 0; i <= turns * 14; i++) {
      const t = i / (turns * 14);
      a += (Math.PI * 2) / 14;
      const rr = (0.35 + big * 1.1) * (0.6 + 0.5 * Math.sin(t * 17 + o.seed));
      const tilt = Math.sin(t * 9) * 1.4 * big;
      pts.push([at[0] + Math.cos(a + tilt) * rr, at[1] + Math.sin(a) * rr * 0.75, R * (0.6 + 1.6 * Math.sin(Math.PI * t))]);
    }
    let [x, y] = pts[pts.length - 1];
    let dir = rand() * 6.28;
    const n = Math.max(2, Math.round(tailMm * 2));
    for (let i = 1; i <= n; i++) {
      dir += (rand() - 0.5) * 0.45;
      x = Math.min(w - 1, Math.max(1, x + Math.cos(dir) * 0.5));
      y = Math.min(h - 1, Math.max(1, y + Math.sin(dir) * 0.5));
      pts.push([x, y, R * (0.9 + 1.5 * slop * Math.sin((Math.PI * i) / n))]);
    }
    out.push({ pts, color, r: R, seed: rand() * 100, fray: true });
  };

  const front = (from: P, to: P, color: Rgb, base: number, r = R) => {
    const a = from, b = to;
    const L = dist(a, b);
    if (L < 0.2) return;
    if (lastColor && lastColor !== color && last) knot(last, lastColor, plan.back, 3 + 9 * slop, 0.15 + 0.6 * slop * slop);
    if (lastColor !== color) knot([a[0] + 0.6, a[1] + 0.4], color, plan.back, 3 + 8 * slop, 0.15 + 0.6 * slop * slop);
    else if (last) backRun(last, a, color);
    last = b;
    lastColor = color;
    const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
    // slack: the stitch bellies out sideways and stands off the paper
    const slack = (rand() - 0.5) * 2 * (slop ** 1.8 * 1.7) * Math.min(1, L / 4);
    const loop = rand() < slop ** 3 * 0.16 ? 1 : 0;
    const wave = (rand() - 0.5) * slop * slop * 1.2;
    const n = 28;
    const pts: P3[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const s = Math.sin(Math.PI * t);
      const off = s * slack * (1 + loop * 1.6) + Math.sin(2 * Math.PI * t) * wave;
      const z = base + r * (-0.3 + 1.2 * smooth(0, 1.1, Math.min(t, 1 - t) * L)) + s * (slop * slop * 0.5 + loop * 1.6);
      pts.push([lerp(a[0], b[0], t) + nx * off, lerp(a[1], b[1], t) + ny * off, z]);
    }
    plan.stitches.push({ a, b, base, pts, color, r, seed: rand() * 100 });
  };

  for (const el of elements) {
    const len = (el.len ?? 3.6) * (1 + 0.8 * slop * slop);
    let base = 0;
    if (el.piece) {
      plan.pieces.push({ poly: el.piece.poly, color: el.piece.color, lift: 1.5 + slop * 1.2, pins: [] });
      base = 0.3;
    }
    if (el.button) {
      plan.buttons.push(el.button);
      base = el.button.r * 0.2 + 0.2;
    }
    const piece = el.piece ? plan.pieces[plan.pieces.length - 1] : null;
    if (el.kind !== 'cross') plan.pencil.push(...el.paths);
    if (el.kind === 'running' || el.kind === 'back') {
      for (const whole of el.paths)
        for (const path of el.button || el.piece ? [whole] : splitAtCorners(whole)) {
          const q = spaced(path, len, el.button ? 0 : slop, rand, el.kind === 'running').map((p) => hole(shaky(p)));
          if (el.kind === 'running') for (let i = 0; i + 1 < q.length; i += 2) front(q[i], q[i + 1], el.color, base, el.r);
          else for (let i = 0; i + 1 < q.length; i++) front(q[i + 1], q[i], el.color, base, el.r);
          if (piece) piece.pins.push(...q);
        }
    } else if (el.kind === 'cross') {
      const half = len / 2;
      for (const path of el.paths) {
        const [cx, cy] = path[0];
        plan.pencil.push([[cx - half, cy - half], [cx + half, cy + half]], [[cx + half, cy - half], [cx - half, cy + half]]);
        front(hole(shaky([cx - half, cy + half])), hole(shaky([cx + half, cy - half])), el.color, base);
        front(hole(shaky([cx + half, cy + half])), hole(shaky([cx - half, cy - half])), el.color, base);
      }
    } else {
      // a filled star: long stitches from a small ring in the middle out to the outline (one shared hole would tear)
      const [c, ...ring] = el.paths[0];
      const R2 = Math.max(...ring.map((p) => dist(c, p)));
      const edge: P[] = [];
      for (let i = 0; i + 1 < ring.length; i++) for (let k = 0; k < 2; k++) edge.push([lerp(ring[i][0], ring[i + 1][0], k / 2), lerp(ring[i][1], ring[i + 1][1], k / 2)]);
      for (const e of edge) {
        const d = dist(c, e);
        const inner: P = [lerp(c[0], e[0], (R2 * 0.14) / d), lerp(c[1], e[1], (R2 * 0.14) / d)];
        front(hole(shaky(inner), 0.9), hole(shaky(e)), el.color, base, el.r);
      }
    }
  }
  if (last && lastColor) knot(last, lastColor, plan.back, 4 + 10 * slop, 0.2 + 0.8 * slop * slop);

  /* ---- what goes wrong on the front ---- */
  const N = plan.stitches.length;
  const pick = () => Math.floor(rand() * N);
  // loose ends that were never pulled through
  const tails = skill < 0.42 ? Math.round(lerp(1, 5, smooth(0.42, 0, skill))) : 0;
  for (let k = 0; k < tails && N; k++) {
    const i = k === 0 ? 0 : pick();
    const s = plan.stitches[i];
    let [x, y] = s.a;
    let dir = k === 0 ? 2.5 + rand() * 0.5 : rand() * 6.28;
    const pts: P3[] = [[x, y, -0.3]];
    const n = Math.round(6 + 26 * slop * slop);
    const turn = (rand() - 0.5) * 0.25;
    for (let j = 1; j <= n; j++) {
      dir += turn + (rand() - 0.5) * 0.4;
      x += Math.cos(dir) * 0.6;
      y += Math.sin(dir) * 0.6;
      pts.push([x, y, R * 0.9 + 1.6 * slop * Math.sin((Math.PI * j) / (n * 1.4))]);
    }
    plan.extras.push({ after: i, pts, color: s.color, r: R, seed: rand() * 100, fray: true });
  }
  // the thread tangles
  const tangles = skill < 0.3 ? 1 + (skill < 0.12 ? 1 : 0) : 0;
  for (let k = 0; k < tangles && N; k++) {
    const i = Math.floor(N * (0.35 + 0.4 * k));
    const s = plan.stitches[i];
    const pts: P3[] = [[s.b[0], s.b[1], 0]];
    let x = s.b[0], y = s.b[1], dir = rand() * 6.28;
    let turn = 0.5;
    for (let j = 1; j < 170; j++) {
      // loops of all sizes, now and then twisting back the other way
      if (rand() < 0.07) turn = (rand() < 0.3 ? -1 : 1) * (0.15 + rand() * 0.65);
      dir += turn + (rand() - 0.5) * 0.5;
      if (Math.hypot(x - s.b[0], y - s.b[1]) > 3.8) dir = Math.atan2(s.b[1] - y, s.b[0] - x) + (rand() - 0.5) * 2;
      x += Math.cos(dir) * 0.7;
      y += Math.sin(dir) * 0.7;
      pts.push([x, y, R + (1 + Math.sin(j * 0.23) * Math.sin(j * 0.071)) * 0.8]);
    }
    plan.extras.push({ after: i, pts, color: s.color, r: R, seed: rand() * 100 });
  }
  // holes too close tear into one
  if (skill < 0.35) {
    let left = skill < 0.15 ? 5 : 2;
    const hs = plan.holes;
    for (let k = 0; k < 400 && left > 0; k++) {
      const p = hs[Math.floor(rand() * hs.length)], q = hs[Math.floor(rand() * hs.length)];
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      if (p !== q && !p.to && d < 4.2 && d > 1) {
        p.to = [q.x, q.y];
        left--;
      }
    }
  }
  // pricked and never used
  const spare = Math.round(slop * slop * slop * 14);
  for (let k = 0; k < spare && plan.holes.length; k++) {
    const q = plan.holes[Math.floor(rand() * plan.holes.length)];
    plan.holes.push({ x: q.x + (rand() - 0.5) * 4, y: q.y + (rand() - 0.5) * 4, r: 0.33, order: q.order + 0.5, used: false });
  }
  plan.holes.sort((a, b) => a.order - b.order);

  // where an end was too long to leave, tape holds it down
  const ends = plan.back.filter((t) => t.fray);
  ends.forEach((t, i) => {
    if (rand() > 0.25 + slop * 0.65 && i > 0) return;
    const [x, y] = t.pts[t.pts.length - 4] ?? t.pts[0];
    plan.tapes.push({ x, y, w: 8 + 7 * slop + rand() * 3, h: 5 + rand() * 1.5, angle: (rand() - 0.5) * (0.3 + 2 * slop) });
  });

  // threads that lie in the same place must not interleave: the later one is a hair higher
  plan.back.forEach((t, i) => t.pts.forEach((p) => (p[2] += i * 0.012)));
  liftCrossings(plan.stitches);
  liftCrossings(plan.back);
  return plan;
}

/** Where a later thread crosses an earlier one it has to ride over it. */
function liftCrossings(ts: Thread[]): void {
  const box = ts.map((t) => {
    const xs = t.pts.map((p) => p[0]), ys = t.pts.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  });
  for (let j = 1; j < ts.length; j++) {
    const add = new Float32Array(ts[j].pts.length);
    for (let i = 0; i < j; i++) {
      if (box[i][0] > box[j][2] || box[i][2] < box[j][0] || box[i][1] > box[j][3] || box[i][3] < box[j][1]) continue;
      ts[j].pts.forEach((p, k) => {
        let best = 0;
        for (const q of ts[i].pts) {
          if (q[2] < 0) continue;
          const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
          const need = q[2] + (ts[i].r + ts[j].r) * 0.8 * (1 - smooth(ts[j].r, ts[j].r * 4, d)) - p[2];
          if (d < ts[j].r * 2.4 && need > best) best = Math.min(need, ts[j].r * 2);
        }
        add[k] = Math.max(add[k], best);
      });
    }
    ts[j].pts.forEach((p, k) => {
      const edge = smooth(0, 4, Math.min(k, ts[j].pts.length - 1 - k));
      p[2] += add[k] * edge;
    });
  }
}
