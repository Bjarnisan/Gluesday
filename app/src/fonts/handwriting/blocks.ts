/**
 * Big letters as children make them (WrittenText.block): capitals whose strokes are narrow boxes, drawn round first and coloured in with the same
 * pen. The bones are the capitals of alphabet.ts. Each bone is given its breadth, all of them together one outline; a hand goes round it a few sides at a
 * time, past a corner or not quite to it, here and there twice, and then fills it back and forth along one slant, over the line in one place and short of
 * it in the next. The letters stand on a shallow arc, no two alike, and are squeezed where the line runs out. How much of all that: by skill.
 * Pure (no DOM), lengths in mm, the same every time for the same seed.
 */
import type { MarkStroke, MarkTool } from '../../build/marks/types';
import { noise1 } from '../../build/marks/hand';
import { marchingSquares } from '../../geometry/contour';
import { rdp } from '../../geometry/polygon';
import { hashSeed, mulberry32 } from '../../util/random';
import { expand, glyphFor } from './alphabet';
import { follow } from './flow';
import type { Squeeze, WriteOptions, Written } from './write';

type Pt = [number, number];

/** Values at Daycare, Kindergarten, Weekend crafter, Master, God-like. Lengths are shares of the cap height unless said otherwise. */
const BLOCK = {
  sizeVar: [0.16, 0.09, 0.055, 0.015, 0],
  wideVar: [0.2, 0.13, 0.08, 0.025, 0],
  turn: [0.17, 0.085, 0.045, 0.012, 0], // rad
  seat: [0.09, 0.05, 0.028, 0.006, 0], // one letter off the line
  arc: [0.3, 0.24, 0.13, 0.03, 0], // how far the line bends
  corner: [0.045, 0.026, 0.015, 0.004, 0], // a corner that is not where it should be
  warp: [0.03, 0.02, 0.012, 0.003, 0], // a side that is not straight
  cross: [0.045, 0.034, 0.022, 0.006, 0], // past the corner, or short of it
  twice: [0.34, 0.3, 0.2, 0.05, 0], // share of the strokes gone over again
  sides: [1.7, 2.2, 2.8, 4, 6], // sides drawn before the pen is lifted
  over: [0.05, 0.032, 0.017, 0.004, 0], // how far the filling misses the line, both ways
  slip: [0.1, 0.05, 0.02, 0, 0], // share of its turns that run right out
  row: [0.98, 0.9, 0.84, 0.78, 0.74], // from one line of the filling to the next, times the breadth of the line
  rowVar: [0.5, 0.36, 0.22, 0.07, 0],
  hole: [0.11, 0.07, 0.035, 0, 0], // share of its lines left out
  slant: [0.2, 0.14, 0.09, 0.02, 0], // rad, from one patch to the next
  again: [0.3, 0.24, 0.12, 0, 0], // share of the letters with a patch the other way on top
  squeeze: [0.34, 0.24, 0.1, 0, 0], // how much too long a line may be before a new one is begun
  grow: [0.2, 0.13, 0.06, 0, 0], // the letters get larger or smaller along the line
  gap: [0.13, 0.12, 0.11, 0.11, 0.11],
  gapVar: [0.55, 0.4, 0.25, 0.06, 0],
} satisfies Record<string, number[]>;
function at(k: keyof typeof BLOCK, skill: number): number {
  const v = BLOCK[k], x = Math.max(0, Math.min(1, skill)) * 4, i = Math.min(3, Math.floor(x));
  return v[i] + (v[i + 1] - v[i]) * (x - i);
}

/** [share of the cap height, thinnest, thickest mm] of the line, and how hard it is pressed: round the letter, and filling it. */
const PENS: Record<MarkTool, { line: [number, number, number]; fill: [number, number, number]; round: number; inside: number }> = {
  crayon: { line: [0.058, 0.9, 2.1], fill: [0.085, 1.2, 3], round: 1, inside: 0.43 },
  felt: { line: [0.05, 0.7, 2], fill: [0.06, 0.8, 2.4], round: 0.8, inside: 0.42 },
  pencil: { line: [0.04, 0.75, 1.1], fill: [0.045, 0.8, 1.2], round: 1, inside: 0.44 },
  ballpoint: { line: [0.02, 0.38, 0.6], fill: [0.016, 0.3, 0.42], round: 1, inside: 0.5 },
  poster: { line: [0.075, 1.2, 3.2], fill: [0.1, 1.6, 4.5], round: 0.95, inside: 0.6 },
};
const broad = ([share, least, most]: [number, number, number], cap: number): number => Math.max(least, Math.min(most, share * cap));
/** A pencil's or a ballpoint's line is as thin as the point, whatever the letter's size (marks/bite.ts): what its rows are laid by. */
const reach = (tool: MarkTool, widthMm: number): number => (tool === 'pencil' ? 0.72 : tool === 'ballpoint' ? 0.8 : widthMm);

/** Breadth of a bone, glyph units (a capital is 15 high). */
const BONE = 2.9;
/** Bones of letters that want other ones to be boxes. */
const OWN: Record<string, [number, string]> = {
  I: [0, '0,-15 0,0'],
  '1': [3.6, '0,-11.6 3.6,-15 3.6,0'],
  M: [13.5, '0,0 0,-15 6.75,-3.8 13.5,-15 13.5,0'],
  // (two legs that lean on each other: the top, or the foot, is level)
  A: [11, '0,0 4.9,-15|6.1,-15 11,0|2,-5 9,-5'],
  V: [11, '0,-15 4.9,0|6.1,0 11,-15'],
  W: [17, '0,-15 3.5,0|4.6,0 8.5,-11.5 12.4,0|13.5,0 17,-15'],
  N: [10.5, '0,0 0,-15 10.5,0 10.5,-15'],
  '!': [0, '0,-15 0,-6.8|0,-1 0,0'],
  '¡': [0, '0,-15 0,-14|0,-8.2 0,0'],
};
/** What is an outline of its own, no bones in it. */
const WHOLE: Record<string, [number, string]> = {
  '♥': [15, '~7.5,-11.2 4.6,-14.9 1.2,-14 0,-10.6 2.2,-6.2 7.5,0 7.5,0 12.8,-6.2 15,-10.6 13.8,-14 10.4,-14.9 7.5,-11.2'],
  '★': [15, '7.5,-15 9.4,-9.6 15,-9.4 10.6,-5.9 12.1,0 7.5,-3.3 2.9,0 4.4,-5.9 0,-9.4 5.6,-9.6 7.5,-15'],
};
/** Signs too crowded for a box of full breadth. */
const SLIM = /[@%#&€£$☺*=+<>°"'()/\\–_~?-]/;

interface Shape { w: number; rings: Pt[][] }
const shapes = new Map<string, Shape>();

/** The outline of a letter, glyph units, its left side at 0, and the way round each of its rings. */
function shapeOf(ch: string): Shape | null {
  const had = shapes.get(ch);
  if (had) return had;
  const g = glyphFor(ch);
  if (!g) return null;
  let made: Shape;
  const whole = WHOLE[ch];
  if (whole) made = { w: whole[0], rings: [whole[1].startsWith('~') ? follow(whole[1]) : whole[1].split(' ').map((p) => p.split(',').map(Number) as Pt).slice(0, -1)] };
  else {
    const base = [...ch.normalize('NFD')][0], plain = glyphFor(base)!, own = OWN[base], [w, body] = own ?? plain;
    // (the accents come after the strokes of the letter under them, alphabet.ts compose)
    const marks = base === ch ? [] : g[1].split('|').slice(plain[1].split('|').length);
    const slim = SLIM.test(base) ? 0.62 : 1, W = BONE * slim, h = W / 2;
    const X = (x: number): number => h + x * (own ? 1 : 0.94), Y = (y: number): number => -h + (y * (15 - W)) / 15;
    const bones: Bone[] = body.split('|').map((part) => boneOf(part, h, X, Y));
    const over = (w - plain[0]) / 2, thin = 0.62;
    for (const m of marks) bones.push(boneOf(m, thin, (x) => h + (x + over) * (own ? 1 : 0.94), (y) => y - 0.9));
    made = { w: X(w) + h, rings: outline(bones) };
  }
  // its left side at 0
  const left = made.rings.flat().reduce((a, p) => Math.min(a, p[0]), Infinity), right = made.rings.flat().reduce((a, p) => Math.max(a, p[0]), -Infinity);
  made = { w: right - left, rings: made.rings.map((r) => r.map(([x, y]): Pt => [x - left, y])) };
  shapes.set(ch, made);
  return made;
}

interface Bone { pts: Pt[]; half: number; curve: boolean; /** cut off level with the top and the foot of the letter */ level: boolean }
function boneOf(part: string, half: number, X: (x: number) => number, Y: (y: number) => number): Bone {
  const curve = part.startsWith('~'), raw = curve ? follow(part) : part.split(' ').map((p) => p.split(',').map(Number) as Pt);
  return { pts: raw.map(([x, y]): Pt => [X(x), Y(y)]), half, curve, level: raw.every(([, y]) => y <= 0.05 && y >= -15.05) };
}

const CELL = 0.14;
/** How far a point is from a line. */
function near(l: Pt[], [x, y]: Pt): number {
  let d = Infinity;
  for (let i = 0; i + 1 < l.length; i++) {
    const [ax, ay] = l[i], vx = l[i + 1][0] - ax, vy = l[i + 1][1] - ay, t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / Math.max(1e-9, vx * vx + vy * vy)));
    d = Math.min(d, Math.hypot(x - ax - t * vx, y - ay - t * vy));
  }
  return d;
}
/** Does it turn back more than it goes on? */
const sharp = (a: Pt, b: Pt, c: Pt): boolean => (a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1]) > 0.1 * Math.hypot(a[0] - b[0], a[1] - b[1]) * Math.hypot(c[0] - b[0], c[1] - b[1]);
/** The outline of all the bones together: how well each cell is covered, and the line where half of it is. */
function outline(bones: Bone[]): Pt[][] {
  const all = bones.flatMap((b) => b.pts), pad = 3.5;
  const x0 = Math.min(...all.map((p) => p[0])) - pad, y0 = Math.min(...all.map((p) => p[1])) - pad;
  const W = Math.ceil((Math.max(...all.map((p) => p[0])) + pad - x0) / CELL), H = Math.ceil((Math.max(...all.map((p) => p[1])) + pad - y0) / CELL);
  const on = new Float32Array(W * H), c01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
  const lay = (bx0: number, by0: number, bx1: number, by1: number, cover: (x: number, y: number) => number): void => {
    for (let j = Math.max(0, Math.floor((by0 - y0) / CELL)); j < Math.min(H, Math.ceil((by1 - y0) / CELL)); j++)
      for (let i = Math.max(0, Math.floor((bx0 - x0) / CELL)); i < Math.min(W, Math.ceil((bx1 - x0) / CELL)); i++) {
        const v = cover(x0 + (i + 0.5) * CELL, y0 + (j + 0.5) * CELL);
        if (v > on[j * W + i]) on[j * W + i] = v;
      }
  };
  for (const b of bones) {
    const { pts, half } = b, n = pts.length, m = half * 3.2;
    for (let i = 0; i + 1 < n; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1], len = Math.hypot(bx - ax, by - ay);
      if (len < 1e-6) continue;
      const ux = (bx - ax) / len, uy = (by - ay) / len;
      // How far the box goes on past the end of the bone. An upright one always as far as it is thick: the letter's corners are square. A level or a slanting
      // one that ends on another bone stops there, a loose one goes on (a slanting one is cut off level with the letter); round a sharp bend it is rounded.
      const past = (p: Pt | undefined, end: Pt, dx: number, dy: number): number => {
        if (b.curve) return 0.02;
        const slanting = Math.abs(dy) > 0.2 && Math.abs(dx) > 0.2;
        if (!p) return Math.abs(dx) <= 0.2 ? half : bones.some((o) => o !== b && near(o.pts, end) < 1.05 * Math.max(half, o.half)) ? 0 : slanting && b.level ? half * 2.6 : half;
        const l = Math.hypot(p[0] - end[0], p[1] - end[1]) || 1, cos = -((p[0] - end[0]) * dx + (p[1] - end[1]) * dy) / l;
        return !slanting ? half : cos < -0.1 ? 0.35 * half : half * Math.sqrt(Math.max(0, (1 - cos) / Math.max(1e-3, 1 + cos)));
      };
      const e0 = past(pts[i - 1], pts[i], -ux, -uy), e1 = past(pts[i + 2], pts[i + 1], ux, uy);
      lay(Math.min(ax, bx) - m, Math.min(ay, by) - m, Math.max(ax, bx) + m, Math.max(ay, by) + m, (x, y) => {
        const u = (x - ax) * ux + (y - ay) * uy, v = Math.abs((y - ay) * ux - (x - ax) * uy);
        let q = Math.min(c01(0.5 + (half - v) / CELL), c01(0.5 + (u + e0) / CELL), c01(0.5 + (len + e1 - u) / CELL));
        if (b.level) q = Math.min(q, c01(0.5 + (y + 15) / CELL), c01(0.5 - y / CELL));
        return q;
      });
      if (i && (b.curve || sharp(pts[i - 1], pts[i], pts[i + 1]))) lay(ax - half - CELL, ay - half - CELL, ax + half + CELL, ay + half + CELL, (x, y) => c01(0.5 + (half - Math.hypot(x - ax, y - ay)) / CELL));
    }
  }
  return marchingSquares(on, W, H, 0.5)
    .map((r) => r.map(([x, y]): Pt => [x0 + x * CELL, y0 + y * CELL]))
    // (an eye too small to be drawn round is coloured over)
    .filter((r) => Math.abs(r.reduce((a, [x, y], i) => a + x * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * y, 0) / 2) > 0.9);
}

/** A ring as its sides, from corner to corner. */
function sidesOf(ring: Pt[]): Pt[][] {
  const n = ring.length, s: number[] = [0];
  for (let i = 1; i <= n; i++) s.push(s[i - 1] + Math.hypot(ring[i % n][0] - ring[i - 1][0], ring[i % n][1] - ring[i - 1][1]));
  const L = s[n], look = 0.65;
  const on = (d: number): Pt => {
    const q = ((d % L) + L) % L;
    let lo = 0, hi = n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m] <= q) lo = m; else hi = m; }
    const t = (q - s[lo]) / Math.max(1e-9, s[lo + 1] - s[lo]), a = ring[lo], b = ring[(lo + 1) % n];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  const bend = (d: number): number => {
    const a = on(d - look), b = on(d), c = on(d + look);
    let t = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (t > Math.PI) t -= 2 * Math.PI;
    if (t < -Math.PI) t += 2 * Math.PI;
    return Math.abs(t);
  };
  const step = 0.12, N = Math.max(8, Math.round(L / step)), turn = Array.from({ length: N }, (_, i) => bend((i * L) / N)), near = Math.round(0.9 / step);
  const corners: number[] = [];
  for (let i = 0; i < N; i++) {
    if (turn[i] < 0.72) continue;
    let top = true;
    for (let k = -near; k <= near && top; k++) if (k && (turn[(i + k + N) % N] > turn[i] || (turn[(i + k + N) % N] === turn[i] && k < 0))) top = false;
    if (top) corners.push((i * L) / N);
  }
  // (a round one has none: it is begun at the top, and a second time at the foot)
  if (!corners.length) { const top = ring.reduce((b, p, i) => (p[1] < ring[b][1] ? i : b), 0); corners.push(s[top], (s[top] + L / 2) % L); corners.sort((a, b) => a - b); }
  return corners.map((from, i) => {
    const to = i + 1 < corners.length ? corners[i + 1] : corners[0] + L, k = Math.max(1, Math.round((to - from) / 0.5));
    return Array.from({ length: k + 1 }, (_, q) => on(from + ((to - from) * q) / k));
  });
}

interface Block { ch: string; w: number; /** rings as drawn, each a list of sides, mm, origin at the left foot */ rings: Pt[][][]; m: number }

/** One letter as this hand sees it before it: a little too wide, its corners not quite where they should be, its sides not quite straight. */
function build(ch: string, o: WriteOptions, index: number, cap: number, m: number): Block | null {
  const shape = shapeOf(ch);
  if (!shape) return null;
  const r = mulberry32(hashSeed(o.seed, 'block', ch, index)), two = (): number => r() - 0.5 + (r() - 0.5), s = o.skill, spread = 0.6 + o.wonkiness;
  const k = ((cap * m) / 15) * (1 + two() * at('sizeVar', s)), wide = 1 + two() * at('wideVar', s) * spread;
  const nx = noise1(hashSeed(o.seed, 'bx', index)), ny = noise1(hashSeed(o.seed, 'by', index)), warp = at('warp', s) * 15 * spread, off = at('corner', s) * 15 * spread;
  const bent = ([x, y]: Pt): Pt => [x + warp * nx((x + 2 * y) / 7 + 40), y + warp * ny((y - 2 * x) / 7 + 80)];
  const rings = shape.rings.map((ring) => {
    const sides = sidesOf(ring), moved = sides.map((): Pt => [two() * off, two() * off]);
    return sides.map((side, i) => side.map((p, q): Pt => {
      const t = q / (side.length - 1), a = moved[i], b = moved[(i + 1) % sides.length], [x, y] = bent(p);
      return [(x + a[0] * (1 - t) + b[0] * t) * k * wide, (y + a[1] * (1 - t) + b[1] * t) * k];
    }));
  });
  return { ch, w: shape.w * k * wide, rings, m };
}

type Pen = { add: (pts: number[][], widthMm: number, seed: number, filling: boolean) => void; r: () => number; cap: number; o: WriteOptions };

/** Round the letter: a few sides in one go, past the corner or short of it, some of it a second time. */
function drawRound(rings: Pt[][][], p: Pen): void {
  const { r, o, cap } = p, s = o.skill, pen = PENS[o.tool], width = broad(pen.line, cap), two = (): number => r() - 0.5 + (r() - 0.5), cross = at('cross', s) * cap;
  const clean = s >= 0.999;
  for (const sides of rings) {
    for (let i = 0; i < sides.length; ) {
      const many = Math.max(1, Math.round(at('sides', s) * (0.5 + r()))), part = sides.slice(i, i + many);
      i += many;
      const weight = pen.round * (1 + 0.1 * two());
      const go = (dx: number, dy: number, press: number, from: number, to: number): void => {
        // (a corner inside the stroke is a doubled point, or a quick hand's round one)
        const pts: Pt[] = part.flatMap((side, q) => {
          const line = thin(side, cap).map(([x, y]): Pt => [x + dx, y + dy]);
          return q ? (r() < 0.75 || clean ? line : line.slice(1)) : line;
        });
        const a = Math.floor(from * (pts.length - 1)), b = Math.ceil(to * (pts.length - 1)), cut = pts.slice(a, b + 1);
        if (cut.length < 2) return;
        if (!clean) {
          stretch(cut, cross * (0.35 + 1.3 * two()), true);
          stretch(cut, cross * (0.45 + 1.5 * two()), false);
        }
        p.add(cut.map(([x, y], q) => [x, y, Math.max(0.3, Math.min(1, press * (1 - 0.14 * Math.abs((2 * q) / (cut.length - 1) - 1) ** 3)))]), width, Math.floor(r() * 1e5), false);
      };
      go(0, 0, weight, 0, 1);
      // (a thin point leaves a thin line: it is gone over until it stands out)
      const fine = o.tool === 'pencil' || o.tool === 'ballpoint';
      if (fine) go(two() * 0.008 * cap, two() * 0.008 * cap, weight, 0, 1);
      if (r() < at('twice', s)) {
        const from = r() * 0.5;
        go(two() * 0.03 * cap, two() * 0.03 * cap, weight * 0.92, from, Math.min(1, from + 0.45 + 0.5 * r()));
      }
    }
  }
}
/** A side with only as many points as its shape needs. */
function thin(side: Pt[], cap: number): Pt[] {
  const all = rdp(side, cap * 0.004, false) as Pt[], a = side[0], b = side[side.length - 1], close = 0.06 * cap;
  // (one right beside a corner would have the line swing far past it)
  const kept = all.filter((p, i) => i === 0 || i === all.length - 1 || (Math.hypot(p[0] - a[0], p[1] - a[1]) > close && Math.hypot(p[0] - b[0], p[1] - b[1]) > close));
  return kept.length < 2 ? side : kept;
}
/** Longer (or shorter) at one end, along the way it was going. */
function stretch(pts: Pt[], by: number, start: boolean): void {
  const e = start ? 0 : pts.length - 1, q = start ? 1 : pts.length - 2, len = Math.hypot(pts[e][0] - pts[q][0], pts[e][1] - pts[q][1]) || 1, d = Math.max(by, -0.45 * len) / len;
  pts[e] = [pts[e][0] + (pts[e][0] - pts[q][0]) * d, pts[e][1] + (pts[e][1] - pts[q][1]) * d];
}

/** Back and forth between the lines, along `slant`; `only`: this stretch of the letter (0..1 across the rows). */
function fill(rings: Pt[][][], p: Pen, slant: number, press: number, only: [number, number] = [0, 1]): void {
  const { r, o, cap } = p, s = o.skill, pen = PENS[o.tool], width = broad(pen.fill, cap), two = (): number => r() - 0.5 + (r() - 0.5);
  const cos = Math.cos(slant), sin = Math.sin(slant), loops = rings.map((sides) => sides.flatMap((side) => side.slice(0, -1)).map(([x, y]): Pt => [x * cos + y * sin, y * cos - x * sin]));
  const ys = loops.flat().map((q) => q[1]), lo = Math.min(...ys), hi = Math.max(...ys), step = reach(o.tool, width) * at('row', s), over = at('over', s) * cap, inset = Math.min(0.42 * width, 0.02 * cap + 0.2 * width);
  const back = (x: number, y: number): Pt => [x * cos - y * sin, x * sin + y * cos];
  type Chain = { pts: number[][]; x0: number; x1: number; right: boolean; left: number };
  let open: Chain[] = [];
  const end = (c: Chain): void => {
    if (c.pts.length > 1) p.add(c.pts, width, Math.floor(r() * 1e5), true);
  };
  const first = lo + (hi - lo) * only[0], last = lo + (hi - lo) * only[1];
  for (let y = first + step * (0.3 + 0.4 * r()); y < last; y += step * Math.max(0.35, 1 + 2 * two() * at('rowVar', s))) {
    const xs: number[] = [];
    for (const l of loops)
      for (let i = 0; i < l.length; i++) {
        const a = l[i], b = l[(i + 1) % l.length];
        if (a[1] <= y !== b[1] <= y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
    xs.sort((a, b) => a - b);
    const next: Chain[] = [], taken = new Set<Chain>(), leave = r() < at('hole', s);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const x0 = xs[i], x1 = xs[i + 1];
      if (x1 - x0 < 0.25 * width) continue;
      // the line before it that it lies under: the hand goes on from there
      const c = open.find((q) => !taken.has(q) && Math.min(x1, q.x1) - Math.max(x0, q.x0) > 0.35 * Math.min(x1 - x0, q.x1 - q.x0) && Math.max(x1 - x0, q.x1 - q.x0) < 2.6 * Math.min(x1 - x0, q.x1 - q.x0) + width && q.left > 0);
      const k: Chain = c ?? { pts: [], x0, x1, right: r() < 0.5, left: 6 + Math.floor(r() * (10 + 26 * s)) };
      if (c) taken.add(c);
      if (!leave || !c) {
        const slip = (): number => (r() < at('slip', s) ? 2.2 : 1), a = Math.min(x0 + inset - over * 1.7 * two() * slip(), (x0 + x1) / 2), b = Math.max(x1 - inset + over * 1.7 * two() * slip(), (x0 + x1) / 2), bow = 0.06 * step * two();
        const ends = k.right ? [a, b] : [b, a], heavy = press * (1 + 0.1 * two());
        // (pressed where it turns, lighter on the way)
        k.pts.push([...back(ends[0], y - 0.16 * step), Math.min(1, heavy * 1.18), 1], [...back((ends[0] + ends[1]) / 2, y + bow), heavy * 0.9, 1], [...back(ends[1], y + 0.16 * step), Math.min(1, heavy * 1.2), 1]);
        k.right = !k.right;
        k.left--;
      }
      k.x0 = x0;
      k.x1 = x1;
      next.push(k);
    }
    for (const c of open) if (!taken.has(c)) end(c);
    open = next;
  }
  open.forEach(end);
}

/** Which of the chosen colours the n-th letter has: a child takes the first for most of them and another where it pleases; a neat hand takes turns. */
export function blockColour(palette: readonly string[], n: number, seed: number, skill: number): string {
  if (palette.length < 2) return palette[0];
  if (skill >= 0.7) return palette[n % palette.length];
  const r = mulberry32(hashSeed(seed, 'colour', n));
  return r() < 0.62 ? palette[0] : palette[1 + Math.floor(r() * (palette.length - 1))];
}

/** The whole text in big letters. */
export function layoutBlocks(o: WriteOptions, q: Squeeze): Written {
  const s = o.skill, hr = mulberry32(hashSeed(o.handSeed, 'block')), gr = mulberry32(hashSeed(o.seed, 'block gaps'));
  const words = o.text.replace(/\r/g, '').split('\n').map((p) => p.split(/[ \t]+/).filter(Boolean).map((w) => [...w.normalize('NFC')].flatMap((c) => [...expand(c)]).flatMap((c) => (shapeOf(c.toLocaleUpperCase('en')[0]) ? [...c.toLocaleUpperCase('en')] : [c]))));
  const all = words.flat(2).length, pen = PENS[o.tool], grow = at('grow', s) * (gr() < 0.5 ? -1 : 1) * (0.5 + gr());
  const gapOf = (cap: number): number => cap * at('gap', s) + o.letterSpacing * cap * 0.6 + 0.6 * broad(pen.line, cap);
  const natural = (w: string[], cap: number): number => w.reduce((a, c) => a + ((shapeOf(c)?.w ?? 0) * cap) / 15 + gapOf(cap), -gapOf(cap));
  // a word is never broken: when the longest is too long even squeezed, all of it is drawn smaller
  const may = 1 + at('squeeze', s), longest = Math.max(0, ...words.flat().map((w) => natural(w, o.sizeMm)));
  const fit = Math.min(1, (o.maxWidthMm * may) / Math.max(1e-6, longest * (1 + 0.5 * at('wideVar', s)))), cap0 = o.sizeMm * q.all * fit;

  interface Line { items: { b: Block; x: number; n: number; squash: number }[]; width: number; cap: number }
  const lines: Line[] = [];
  let index = 0, n = 0;
  const rows: string[][][] = words.flatMap((paragraph) => {
    const out: string[][][] = [];
    let row: string[][] = [], w = 0;
    for (const word of paragraph) {
      const long = natural(word, cap0);
      if (row.length && w + cap0 * 0.55 + long > o.maxWidthMm * (1 + 0.5 * at('squeeze', s))) { out.push(row); row = []; w = 0; }
      w += (row.length ? cap0 * 0.55 : 0) + long;
      row.push(word);
    }
    out.push(row);
    return out;
  });
  rows.forEach((row) => {
    const count = row.flat().length, items: Line['items'] = [];
    let x = 0, k = 0;
    row.forEach((word, wi) => {
      if (wi) x += cap0 * (0.5 + 0.2 * (gr() - 0.5) * (1 - s));
      word.forEach((ch, ci) => {
        const t = index / Math.max(1, all - 1), m = (t <= q.from ? 1 : 1 + ((q.end - 1) * (t - q.from)) / Math.max(1e-6, 1 - q.from)) * (1 + grow * (count > 1 ? k / (count - 1) - 0.5 : 0));
        const b = build(ch, o, index++, cap0, m);
        k++;
        if (!b) return;
        if (ci) x += gapOf(cap0) * m * (1 + 2 * (gr() - 0.5) * at('gapVar', s));
        items.push({ b, x, n: n++, squash: 1 });
        x += b.w;
      });
    });
    // no room left: the letters after the middle are made narrower, the last ones most
    if (x > o.maxWidthMm && items.length) {
      const from = items.length > 3 ? 0.3 : 0, need = x - o.maxWidthMm, part = items.map((_, i) => Math.max(0, i / Math.max(1, items.length - 1) - from) + (from ? 0 : 0.3));
      const weight = items.reduce((a, it, i) => a + it.b.w * part[i], 0);
      let moved = 0;
      items.forEach((it, i) => {
        it.squash = Math.max(0.42, 1 - (need * part[i]) / Math.max(1e-6, weight));
        it.x -= moved;
        moved += it.b.w * (1 - it.squash);
      });
      x -= moved;
    }
    lines.push({ items, width: x, cap: Math.max(...items.map((i) => i.b.m), 0.3) * cap0 });
  });

  const strokes: MarkStroke[] = [], box: Written['box'] = [Infinity, Infinity, -Infinity, -Infinity];
  const widest = Math.max(0, ...lines.map((l) => l.width)), spacing = Math.max(o.lineSpacing, 1.05);
  // every letter on its line: on the arc, turned with it, and a little by itself
  const placed = lines.map((ln) => {
    const x0 = o.align === 'left' ? -widest / 2 : o.align === 'right' ? widest / 2 - ln.width : -ln.width / 2;
    const bow = at('arc', s) * cap0 * Math.min(1, ln.width / (4 * cap0)) * (hr() < 0.72 ? -1 : 1) * (0.5 + hr());
    return ln.items.map(({ b, x, n: nth, squash }) => {
      const r = mulberry32(hashSeed(o.seed, 'draw', nth)), two = (): number => r() - 0.5 + (r() - 0.5), cap = cap0 * b.m, spread = 0.6 + o.wonkiness;
      const mid = (x + (b.w * squash) / 2) / Math.max(1e-6, ln.width), slope = ln.width ? (4 * bow * (1 - 2 * mid)) / ln.width : 0;
      const turn = Math.atan(slope) + two() * at('turn', s) * spread, c = Math.cos(turn), d = Math.sin(turn), cx = (b.w * squash) / 2, cy = -cap / 2;
      const px = x0 + x, py = 4 * bow * mid * (1 - mid) + two() * at('seat', s) * spread * cap;
      return { r, cap, nth, rings: b.rings.map((ring) => ring.map((side) => side.map(([u, v]): Pt => { const a = u * squash - cx, e = v - cy; return [px + cx + a * c - e * d, py + cy + a * d + e * c]; }))) };
    });
  });
  // a line goes as far under the one before as its letters reach up there, place by place
  const base: number[] = [0], BIN = cap0 * 0.15, bins = (li: number, pick: (a: number, b: number) => number): Map<number, number> => {
    const m = new Map<number, number>();
    for (const [x, y] of placed[li].flatMap((l) => l.rings.flat(2))) for (const q of [-1, 0, 1]) { const k = Math.round(x / BIN) + q; m.set(k, m.has(k) ? pick(m.get(k)!, y) : y); }
    return m;
  };
  for (let i = 1; i < lines.length; i++) {
    const down = bins(i - 1, Math.max), up = bins(i, Math.min);
    let need = lines[i].cap * (spacing - 0.06);
    for (const [k, y] of up) if (down.has(k)) need = Math.max(need, down.get(k)! - y + (0.05 + 0.1 * Math.max(0, spacing - 1.05)) * cap0);
    base.push(base[i - 1] + need);
  }
  const top = -(base[base.length - 1] + (lines[0]?.cap ?? cap0)) / 2 + (lines[0]?.cap ?? cap0);
  const hand = 0.62 + 0.3 * hr(), main = -Math.PI / 2 + hand; // (the slant of the filling: up to the right, as most people's arm goes)
  const clean = s >= 0.999;
  placed.forEach((line, li) => {
    for (const { r, cap, nth, rings: flat } of line) {
      const two = (): number => r() - 0.5 + (r() - 0.5), rings = flat.map((ring) => ring.map((side) => side.map(([x, y]): Pt => [x, y + top + base[li]]))), color = o.colorOf(nth);
      const p: Pen = {
        r, o, cap,
        add: (pts, widthMm, seed, filling) => {
          for (const [u, v] of pts) { box[0] = Math.min(box[0], u); box[1] = Math.min(box[1], v); box[2] = Math.max(box[2], u); box[3] = Math.max(box[3], v); }
          strokes.push({
            tool: o.tool, color, widthMm, points: pts.map((q) => (q.length > 3 ? q : [...q, 1])), skill: s, shake: clean ? 0 : (cap / 15) * (filling ? 0.25 : 0.5), seed, flow: true,
            ...(filling ? { drawn: true } : {}), ...(clean ? { clean: true } : {}),
          });
        },
      };
      drawRound(rings, p);
      const slant = main + two() * at('slant', s) * 2;
      fill(rings, p, slant, pen.inside);
      if (r() < at('again', s)) { const from = r() * 0.55; fill(rings, p, slant + 0.7 + 0.5 * r(), pen.inside * 0.9, [from, from + 0.3 + 0.2 * r()]); }
    }
  });
  const pad = broad(pen.fill, cap0) * 1.4 + cap0 * 0.05;
  const squeeze: [number, number] = [q.all * q.end, q.all];
  if (!strokes.length) return { strokes, box: [-pad, -pad, pad, pad], lines: [], squeeze };
  return { strokes, box: [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad], lines: lines.map((l) => l.items.map((i) => i.b.ch).join('')), squeeze };
}
