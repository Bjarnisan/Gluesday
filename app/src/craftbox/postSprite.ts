/**
 * The marks of a trip through the post (docs/GOLD_AND_POST.md 2): grime, rubbed edges and corners, the sorting belts' streaks,
 * hairline scratches, a thumb print and an invented postmark. A flat sprite over the whole card, made from the same trip as the
 * creases (post/trip.ts). The postmark's town and letters are made up: no postal service's. Pure; runs in a piece worker.
 */
import { wave } from './goldTear';
import type { CraftSpec } from './model';
import { Canvas, noise, rng, type Sprite } from './sprites';
import { earOf } from '../post/sheet';
import { cornerAt, planTrip, type Trip } from '../post/trip';

type Rgb = [number, number, number];
const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const GRIME: Rgb = [0.33, 0.28, 0.22];
const PAPER_WORN: Rgb = [0.93, 0.91, 0.86];
const INK: Rgb = [0.14, 0.13, 0.19];
const RUBBER: Rgb = [0.1, 0.09, 0.09];

/** Strokes of the few letters the postmark needs, on a 4 x 6 grid: x0 y0 x1 y1 ... per stroke. */
const GLYPHS: Record<string, number[][]> = {
  A: [[0, 6, 2, 0, 4, 6], [1, 4, 3, 4]], D: [[0, 0, 0, 6, 2, 6, 4, 4, 4, 2, 2, 0, 0, 0]], E: [[4, 0, 0, 0, 0, 6, 4, 6], [0, 3, 3, 3]],
  F: [[4, 0, 0, 0, 0, 6], [0, 3, 3, 3]], H: [[0, 0, 0, 6], [4, 0, 4, 6], [0, 3, 4, 3]], I: [[2, 0, 2, 6]], L: [[0, 0, 0, 6, 4, 6]],
  M: [[0, 6, 0, 0, 2, 3, 4, 0, 4, 6]], N: [[0, 6, 0, 0, 4, 6, 4, 0]], O: [[1, 0, 3, 0, 4, 2, 4, 4, 3, 6, 1, 6, 0, 4, 0, 2, 1, 0]],
  R: [[0, 6, 0, 0, 3, 0, 4, 1, 4, 2, 3, 3, 0, 3], [2, 3, 4, 6]], S: [[4, 1, 3, 0, 1, 0, 0, 1, 0, 2, 1, 3, 3, 3, 4, 4, 4, 5, 3, 6, 1, 6, 0, 5]],
  T: [[0, 0, 4, 0], [2, 0, 2, 6]], W: [[0, 0, 1, 6, 2, 2, 3, 6, 4, 0]], X: [[0, 0, 4, 6], [4, 0, 0, 6]], '2': [[0, 1, 1, 0, 3, 0, 4, 1, 4, 2, 0, 6, 4, 6]],
  '4': [[3, 6, 3, 0, 0, 4, 4, 4]], '.': [[2, 5.6, 2.2, 6]],
};

/** The postmark as line segments, card mm around its middle (before it is turned). */
function postmark(r: number): [number, number, number, number, number][] {
  const out: [number, number, number, number, number][] = [];
  const line = (x0: number, y0: number, x1: number, y1: number, w: number) => out.push([x0, y0, x1, y1, w]);
  const ring = (rad: number, w: number) => {
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * 6.2832, b = ((i + 1) / 48) * 6.2832;
      line(Math.cos(a) * rad, Math.sin(a) * rad, Math.cos(b) * rad, Math.sin(b) * rad, w);
    }
  };
  const k = r / 11;
  ring(r, 0.55 * k);
  ring(r * 0.62, 0.3 * k);
  /** A word round the ring: its middle at angle `at`, reading left to right (`out`: tops of the letters outwards). */
  const round = (text: string, at: number, out_: boolean) => {
    const size = 2.5 * k, gap = (0.9 * size) / (r * 0.8), dir = out_ ? 1 : -1;
    [...text].forEach((ch, n) => {
      const a = at + dir * (n - (text.length - 1) / 2) * gap;
      const cx = Math.cos(a) * r * 0.81, cy = Math.sin(a) * r * 0.81;
      // the letter's own axes: down towards the middle (or away), right along the ring
      const dx = -Math.cos(a) * dir, dy = -Math.sin(a) * dir, rx = dy, ry = -dx;
      for (const s of GLYPHS[ch] ?? [])
        for (let i = 0; i + 3 < s.length; i += 2) {
          const p = (j: number) => {
            const u = ((s[j] - 2) / 6) * size, v = ((s[j + 1] - 3) / 6) * size;
            return [cx + rx * u + dx * v, cy + ry * u + dy * v];
          };
          const [a0, a1] = [p(i), p(i + 2)];
          line(a0[0], a0[1], a1[0], a1[1], 0.34 * k);
        }
    });
  };
  round('SNOWDRIFT', -Math.PI / 2, true);
  round('NORTHMOST', Math.PI / 2, false);
  const word = (text: string, y: number, size: number) => {
    [...text].forEach((ch, n) => {
      const x = (n - (text.length - 1) / 2) * size * 0.85;
      for (const s of GLYPHS[ch] ?? [])
        for (let i = 0; i + 3 < s.length; i += 2) line(x + ((s[i] - 2) / 6) * size, y + ((s[i + 1] - 3) / 6) * size, x + ((s[i + 2] - 2) / 6) * size, y + ((s[i + 3] - 3) / 6) * size, 0.36 * k);
    });
  };
  word('24 XII', -0.5 * k, 2.9 * k);
  word('LATE', 3 * k, 1.8 * k);
  // the wavy bars that run off towards the middle of the card
  for (let n = 0; n < 4; n++)
    for (let i = 0; i < 40; i++) {
      const x = -r * 1.15 - i * 0.55 * k, y = (n - 1.5) * 2.6 * k;
      line(x, y + 0.75 * k * Math.sin(i * 0.55), x - 0.55 * k, y + 0.75 * k * Math.sin((i + 1) * 0.55), 0.5 * k);
    }
  return out;
}

export function postSprite(it: CraftSpec, ppm: number): Sprite {
  const [x0, y0, W, H] = it.card ?? [-100, -100, 200, 200];
  const cv = new Canvas(Math.floor(x0), Math.floor(y0), Math.ceil(W), Math.ceil(H), ppm);
  const t: Trip = planTrip(it.seed, it.trip ?? 0.5, W / ppm, H / ppm);
  const { w, h, rough, seed } = t;
  const rand = rng(seed + 3);
  const flat = { gloss: 0.02, rough: 0.9, op: 0 };
  const put = (i: number, a: number, c: Rgb) => cv.put(i, a, c, 0, flat);
  /** A soft stroke, card mm. */
  const stroke = (ax: number, ay: number, bx: number, by: number, wide: number, c: Rgb, alpha: (x: number, y: number) => number) => {
    const R = wide / 2, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9;
    const xa = Math.max(0, Math.floor((Math.min(ax, bx) - R) * ppm - 1)), xb = Math.min(cv.w - 1, Math.ceil((Math.max(ax, bx) + R) * ppm + 1));
    const ya = Math.max(0, Math.floor((Math.min(ay, by) - R) * ppm - 1)), yb = Math.min(cv.h - 1, Math.ceil((Math.max(ay, by) + R) * ppm + 1));
    for (let y = ya; y <= yb; y++)
      for (let x = xa; x <= xb; x++) {
        const X = (x + 0.5) / ppm, Y = (y + 0.5) / ppm;
        const u = clamp(((X - ax) * dx + (Y - ay) * dy) / l2);
        const cov = clamp((R - Math.hypot(X - ax - dx * u, Y - ay - dy * u)) * ppm + 0.5);
        if (cov > 0) put(y * cv.w + x, cov * alpha(X, Y), c);
      }
  };

  // grime: a grey bloom that gathers at the edges and corners, clouds of it elsewhere, and specks
  const dirt = 0.015 + 0.14 * rough;
  const G = 0.8, gw = Math.ceil(w / G) + 3, gh = Math.ceil(h / G) + 3;
  const bloom = new Float32Array(gw * gh);
  const [lx, ly] = cornerAt(w, h, t.lead);
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      const X = i * G, Y = j * G;
      const edge = Math.max(0, Math.min(X, w - X, Y, h - Y));
      const lead = Math.exp(-Math.hypot(X - lx, Y - ly) / 26);
      const cloud = noise(X / 17, Y / 17, seed) * 0.65 + noise(X / 5.5, Y / 5.5, seed + 1) * 0.35;
      bloom[j * gw + i] = dirt * (0.85 * Math.exp(-edge / (1.2 + 2.5 * rough)) * (0.6 + 0.7 * smooth(-0.3, 0.7, noise(X / 6, Y / 6, seed + 4))) + 0.55 * smooth(0.05, 0.75, cloud) + 0.8 * lead * smooth(-0.4, 0.6, cloud));
    }
  for (let y = 0; y < cv.h; y++)
    for (let x = 0; x < cv.w; x++) {
      const X = (x + 0.5) / ppm, Y = (y + 0.5) / ppm;
      const gx = X / G, gy = Y / G, i = Math.floor(gx), j = Math.floor(gy), fx = gx - i, fy = gy - j, k = j * gw + i;
      const soft = (bloom[k] * (1 - fx) + bloom[k + 1] * fx) * (1 - fy) + (bloom[k + gw] * (1 - fx) + bloom[k + gw + 1] * fx) * fy;
      if (!(soft > 0.005)) continue;
      const a = soft * (1 + 0.45 * noise(X / 0.5, Y / 0.5, seed + 2));
      if (a > 0.006) put(y * cv.w + x, Math.min(0.55, a), GRIME);
    }
  for (let k = 0, n = Math.round((w * h * (0.001 + 0.012 * rough * rough))); k < n; k++) {
    const X = rand() * w, Y = rand() * h, len = rand() < 0.15 ? 0.8 + rand() * 1.6 : 0.01, a = rand() * 6.283;
    const v = 0.2 + 0.5 * rand();
    stroke(X, Y, X + Math.cos(a) * len, Y + Math.sin(a) * len, len > 0.1 ? 0.09 : 0.12 + 0.4 * rand() * rand(), RUBBER, () => v);
  }

  // the sorter: belts that ran along the long side, grey where they gripped, and on a rough trip black rubber
  /** A stroke that fades in and out along its own length, broken by the grain it rubbed over. */
  const faded = (ax: number, ay: number, bx: number, by: number, wide: number, c: Rgb, strength: number, key: number) => {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9;
    stroke(ax, ay, bx, by, wide, c, (X, Y) => {
      const u = clamp(((X - ax) * dx + (Y - ay) * dy) / l2);
      return strength * smooth(0, 0.42, u) * smooth(1, 0.45, u) * smooth(-0.3, 0.55, noise(X / 3.5, Y / 3.5, seed + key)) * (0.75 + 0.6 * noise(X / 0.3, Y / 0.3, seed + 21));
    });
  };
  const belts = 1 + Math.round(1.6 * rough);
  const [len, broad] = t.along === 'x' ? [w, h] : [h, w];
  const at = (u: number, v: number): [number, number] => (t.along === 'x' ? [u, v] : [v, u]);
  for (let k = 0; k < belts; k++) {
    const v = broad * (k === 0 ? (rand() < 0.5 ? 0.12 : 0.84) : 0.08 + 0.84 * rand());
    // one to three degrees off straight, each its own way
    const tilt = (rand() < 0.5 ? -1 : 1) * (0.018 + 0.035 * rand());
    const long = len * (0.3 + 0.45 * rand()) * (0.7 + 0.5 * rough), from = rand() * Math.max(0, len - long);
    const lines = 2 + Math.floor(rand() * 3), body = (0.09 + 0.26 * rough) * (0.55 + 0.75 * rand());
    for (let j = 0; j < lines; j++) {
      const off = (j - lines / 2) * (0.5 + 0.8 * rand()), own = long * (0.35 + 0.65 * rand()), a = from + (long - own) * rand();
      const lean = tilt + (rand() - 0.5) * 0.018;
      const [ax, ay] = at(a, v + off), [bx, by] = at(a + own, v + off + lean * own);
      faded(ax, ay, bx, by, 0.35 + 1.1 * rand() * rand(), GRIME, body * (0.5 + rand()), 20 + j);
    }
  }
  // the odd short scuff across the way it travelled: a jam, a turn at a gate
  for (let k = 0, n = Math.round(1 + 6 * rough * rough); k < n; k++) {
    const X = rand() * w, Y = rand() * h, a = (t.along === 'x' ? 1.5708 : 0) + (rand() - 0.5) * 1.3, l = 3 + 9 * rand();
    for (let j = 0, m = 1 + Math.floor(rand() * 3); j < m; j++) {
      const o = j * (0.5 + 0.5 * rand()), cx = X - Math.sin(a) * o, cy = Y + Math.cos(a) * o;
      faded(cx, cy, cx + Math.cos(a) * l, cy + Math.sin(a) * l, 0.2 + 0.5 * rand(), GRIME, (0.12 + 0.3 * rough) * (0.6 + 0.6 * rand()), 40 + j);
    }
  }
  for (let k = 0, n = Math.round(smooth(0.4, 1, rough) * 7); k < n; k++) {
    let [X, Y] = [rand() * w, rand() * h];
    let a = (t.along === 'x' ? 0 : Math.PI / 2) + (rand() - 0.5) * 0.6;
    const wide = 0.3 + 1.1 * rand(), strength = 0.18 + 0.35 * rand(), turn = (rand() - 0.5) * 0.14;
    for (let j = 0, m = 5 + Math.floor(rand() * 9); j < m; j++) {
      const nx = X + Math.cos(a) * 1.6, ny = Y + Math.sin(a) * 1.6;
      stroke(X, Y, nx, ny, wide * (1 - (0.7 * j) / m), RUBBER, (x, y) => strength * (1 - (0.8 * j) / m) * (0.6 + 0.4 * noise(x / 0.4, y / 0.4, seed + 30)));
      [X, Y, a] = [nx, ny, a + turn];
    }
  }
  // hairline scratches, pale: the coat or the print is cut to the paper
  for (let k = 0, n = Math.round(3 + 34 * rough * rough); k < n; k++) {
    const X = rand() * w, Y = rand() * h, a = (t.along === 'x' ? 0 : Math.PI / 2) + (rand() - 0.5) * 1.6, l = 2 + 22 * rand() * rand();
    const v = 0.22 + 0.45 * rand();
    stroke(X, Y, X + Math.cos(a) * l, Y + Math.sin(a) * l, 0.1 + 0.14 * rand(), PAPER_WORN, (x, y) => v * smooth(-0.5, 0.3, noise(x / 2, y / 2, seed + 40)));
  }

  // rubbed edges and corners: the print worn off to the paper, in broken bands, most at the corners
  const band = 0.25 + 1.5 * rough;
  for (let y = 0; y < cv.h; y++)
    for (let x = 0; x < cv.w; x++) {
      const X = (x + 0.5) / ppm, Y = (y + 0.5) / ppm;
      const edge = Math.min(X, w - X, Y, h - Y);
      let reach = 0;
      for (let k = 0; k < 4; k++) {
        const [cx, cy] = cornerAt(w, h, k), d = Math.hypot(X - cx, Y - cy), most = 1.6 + t.blunt[k] * 2;
        if (d >= most * 1.7) continue;
        const far = most * (0.75 + 0.5 * noise(X / 1.7, Y / 1.7, seed + 50 + k));
        reach = Math.max(reach, clamp(1.3 - d / far));
      }
      if (edge > band * 2.2 + 1 && reach <= 0) continue;
      const patchy = noise(X / 9, Y / 9, seed + 60) + 0.5 * noise(X / 2.4, Y / 2.4, seed + 61);
      const fuzz = noise(X / 0.28, Y / 0.28, seed + 62) + 0.6 * noise(X / 0.7, Y / 0.7, seed + 63);
      const side = smooth(0, 1, (band * (0.35 + 0.8 * Math.max(0, patchy + 0.35)) - edge) / 0.8);
      const a = Math.max(side * (0.25 + 0.6 * rough), reach * (0.5 + 0.45 * rough)) * smooth(-0.75, 0.35, fuzz);
      if (a > 0.02) put(y * cv.w + x, Math.min(0.92, a), PAPER_WORN);
    }
  /**
   * A straight line of the card, card mm: every pixel near it gets to know how far off it is (+ to the side of `nx, ny`)
   * and how far along (0 .. 1). One stroke, so that nothing doubles where pieces of a line would meet.
   */
  const along = (ax: number, ay: number, bx: number, by: number, reach: number, side: number, hit: (i: number, off: number, u: number, X: number, Y: number) => void) => {
    const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1e-9, nx = (-dy / l) * side, ny = (dx / l) * side;
    const xa = Math.max(0, Math.floor((Math.min(ax, bx) - reach) * ppm)), xb = Math.min(cv.w - 1, Math.ceil((Math.max(ax, bx) + reach) * ppm));
    const ya = Math.max(0, Math.floor((Math.min(ay, by) - reach) * ppm)), yb = Math.min(cv.h - 1, Math.ceil((Math.max(ay, by) + reach) * ppm));
    for (let y = ya; y <= yb; y++)
      for (let x = xa; x <= xb; x++) {
        const X = (x + 0.5) / ppm, Y = (y + 0.5) / ppm;
        const off = (X - ax) * nx + (Y - ay) * ny, u = ((X - ax) * dx + (Y - ay) * dy) / (l * l);
        if (u > 0 && u < 1 && off < reach && off > -reach) hit(y * cv.w + x, off, u, X, Y);
      }
  };
  /** A soft ridge of weight across a line: 1 at `at`, gone `wide` mm either side. */
  const hump = (off: number, at: number, wide: number) => {
    const v = 1 - ((off - at) / wide) ** 2;
    return v > 0 ? v * v : 0;
  };

  // the soft creases: a shaded side and a narrow light one, as a crease in a card looks in any light
  t.creases.forEach((c, k) => {
    // (light from the upper left: the shaded side of a ridge is the one away from it)
    const away = (-c.dy + c.dx >= 0 ? 1 : -1) * c.up;
    along(c.x + c.dx * c.from, c.y + c.dy * c.from, c.x + c.dx * c.to, c.y + c.dy * c.to, 3.2, away, (i, off, u) => {
      const s = c.from + (c.to - c.from) * u;
      const end = Math.sqrt(Math.sin(Math.PI * u));
      const v = c.sharp * end * (0.85 + 0.45 * wave(seed + k, 'crease', s / 7));
      const o = off + 0.12 * wave(seed + k, 'bend', s / 5);
      const dark = v * (0.13 * hump(o, 1, 2) + 0.12 * hump(o, 0.2, 0.45));
      if (dark > 0.004) put(i, dark, GRIME);
      const pale = v * 0.6 * hump(o, -0.35, 0.6);
      if (pale > 0.004) put(i, pale, PAPER_WORN);
    });
  });
  // the bent corners: the turned part is a plane of its own, darker or lighter than the card
  for (const b of t.bent) {
    const e = earOf(t, b), [cx, cy] = cornerAt(w, h, b.corner);
    const away = b.corner === 2 ? 1 : b.corner === 0 ? 0.45 : 0.75;
    const xa = Math.max(0, Math.floor((Math.min(cx, e.x) - b.a) * ppm)), xb = Math.min(cv.w - 1, Math.ceil((Math.max(cx, e.x) + b.a) * ppm));
    const ya = Math.max(0, Math.floor((cy - b.b - 3) * ppm)), yb = Math.min(cv.h - 1, Math.ceil((cy + b.b + 3) * ppm));
    for (let y = ya; y <= yb; y++)
      for (let x = xa; x <= xb; x++) {
        const X = (x + 0.5) / ppm, Y = (y + 0.5) / ppm;
        const d = (X - e.x) * e.nx + (Y - e.y) * e.ny;
        // (only by this corner)
        if (Math.abs(X - cx) > b.a * 1.15 || Math.abs(Y - cy) > b.b * 1.15) continue;
        const a = d > 0 ? (0.14 + 0.16 * clamp(b.sharp / 2)) * away * (1 - 0.45 * smooth(0, Math.hypot(b.a, b.b) * 0.45, d)) : 0.2 * away * smooth(-3, 0, d);
        if (a > 0.004) put(y * cv.w + x, a, GRIME);
      }
  }
  // a pale cracked line where they folded, dirt that stayed in it, a fluffed tip
  t.bent.forEach((b, k) => {
    const e = earOf(t, b), [cx, cy] = cornerAt(w, h, b.corner);
    const by = cy + (b.corner >= 2 ? -b.b : b.b);
    const long = Math.hypot(b.a, b.b);
    // (positive: towards the corner)
    const side = (-(by - e.y) * e.nx + (cx - e.x) * e.ny) >= 0 ? 1 : -1;
    along(e.x, e.y, cx, by, 3, side, (i, off, u, X, Y) => {
      const s = u * long;
      const o = off + 0.14 * wave(seed + k, 'ear', s / 2.4);
      const dirty = (0.14 + 0.2 * rough) * hump(o, -0.45, 0.9);
      if (dirty > 0.004) put(i, dirty, GRIME);
      // the print cracked: a broken pale line with ragged sides
      const strength = clamp(b.sharp / 2) * (0.6 + 0.55 * wave(seed + k, 'crack', s / 1.9)) + 0.2 * noise(X / 0.35, Y / 0.35, seed + 70);
      const crack = clamp(strength) * hump(o, 0.05, 0.16 + 0.24 * clamp(strength));
      if (strength > 0.12 && crack > 0.01) put(i, Math.min(0.95, crack * 1.3), PAPER_WORN);
      const lit = 0.3 * hump(o, 0.75, 0.7);
      if (lit > 0.004) put(i, lit, PAPER_WORN);
    });
    for (let i = 0; i < 90 * (0.3 + rough); i++) {
      const u = rand() * rand() * 0.5, v = rand() * rand() * 0.5;
      const X = cx + (cx ? -1 : 1) * u * b.a, Y = cy + (cy ? -1 : 1) * v * b.b;
      const g = rand() < 0.5;
      stroke(X, Y, X + (rand() - 0.5) * 0.7, Y + (rand() - 0.5) * 0.7, 0.12 + 0.2 * rand(), g ? GRIME : PAPER_WORN, () => (g ? 0.35 : 0.8));
    }
  });

  // a thumb that held it: faint ridges
  if (rough > 0.45) {
    const X0 = w * (0.18 + 0.64 * rand()), Y0 = h * (0.55 + 0.33 * rand()), a = rand() * 3.14, strength = 0.07 + 0.14 * (rough - 0.45);
    const R = 8.5;
    for (let y = Math.max(0, Math.floor((Y0 - R) * ppm)); y <= Math.min(cv.h - 1, (Y0 + R) * ppm); y++)
      for (let x = Math.max(0, Math.floor((X0 - R) * ppm)); x <= Math.min(cv.w - 1, (X0 + R) * ppm); x++) {
        const X = (x + 0.5) / ppm - X0, Y = (y + 0.5) / ppm - Y0;
        const u = (X * Math.cos(a) + Y * Math.sin(a)) / 6, v = (Y * Math.cos(a) - X * Math.sin(a)) / 8.5, q = Math.hypot(u, v);
        if (q >= 1) continue;
        const ridge = 0.5 + 0.5 * Math.sin(q * 46 + 2.6 * noise(X / 2.5, Y / 2.5, seed + 80) + Math.atan2(v, u));
        const press = smooth(1, 0.45, q) * smooth(-0.55, 0.4, noise(X / 3.5, Y / 3.5, seed + 81));
        put(y * cv.w + x, strength * press * (0.35 + 0.9 * smooth(0.35, 0.75, ridge)), GRIME);
      }
  }

  // the postmark: inked unevenly, dragged by the belt on a rough trip, struck twice on the roughest
  const { stamp } = t, cos = Math.cos(stamp.turn), sin = Math.sin(stamp.turn);
  const marks = postmark(stamp.r);
  const hit = new Float32Array(cv.n);
  const ink = (shiftX: number, shiftY: number, weight: number) => {
    for (const [ax, ay, bx, by, wide] of marks) {
      const p = (x: number, y: number): [number, number] => [stamp.x + shiftX + x * cos - y * sin, stamp.y + shiftY + x * sin + y * cos];
      const [x0_, y0_] = p(ax, ay), [x1_, y1_] = p(bx, by);
      const R = wide / 2, dx = x1_ - x0_, dy = y1_ - y0_, l2 = dx * dx + dy * dy || 1e-9;
      for (let y = Math.max(0, Math.floor((Math.min(y0_, y1_) - R) * ppm - 1)); y <= Math.min(cv.h - 1, (Math.max(y0_, y1_) + R) * ppm + 1); y++)
        for (let x = Math.max(0, Math.floor((Math.min(x0_, x1_) - R) * ppm - 1)); x <= Math.min(cv.w - 1, (Math.max(x0_, x1_) + R) * ppm + 1); x++) {
          const X = (x + 0.5) / ppm, Y = (y + 0.5) / ppm, u = clamp(((X - x0_) * dx + (Y - y0_) * dy) / l2);
          const cov = clamp((R - Math.hypot(X - x0_ - dx * u, Y - y0_ - dy * u)) * ppm + 0.5) * weight;
          const i = y * cv.w + x;
          if (cov > hit[i]) hit[i] = cov;
        }
    }
  };
  ink(0, 0, 1);
  const [ux, uy] = t.along === 'x' ? [-1, 0.06] : [0.06, 1];
  const drag = Math.max(0, rough - 0.2) * 4.5;
  for (let k = 1; k <= 5; k++) if (drag > 0.1) ink((ux * drag * k) / 5, (uy * drag * k) / 5, 0.55 * (1 - k / 6) * smooth(0.2, 0.6, rough));
  if (rough > 0.72) ink(1.1, 0.8, 0.45);
  for (let y = 0; y < cv.h; y++)
    for (let x = 0; x < cv.w; x++) {
      const i = y * cv.w + x;
      if (hit[i] <= 0) continue;
      const X = (x + 0.5) / ppm, Y = (y + 0.5) / ppm;
      // one side of the stamp met the paper harder than the other, and the pad was never even
      const press = 0.72 + 0.34 * wave(seed, 'press', ((X - stamp.x) * 0.8 + (Y - stamp.y) * 0.6) / 9);
      const grain = smooth(-0.75 + 0.35 * rough, 0.25 + 0.35 * rough, noise(X / 0.32, Y / 0.32, seed + 90) + 0.8 * noise(X / 2.6, Y / 2.6, seed + 91));
      put(i, clamp(hit[i] * press * (0.35 + 0.65 * grain)) * 0.82, INK);
    }
  const out = cv.sprite(true);
  for (const bead of it.bare ?? []) wipe(out, bead.line, bead.r);
  return out;
}

/** Nothing of the marks within `r` build px of the line (a bead of glue), with a soft edge. */
function wipe(s: Sprite, line: readonly (readonly number[])[], r: number): void {
  for (let k = 0; k < Math.max(1, line.length - 1); k++) {
    const [ax, ay] = line[k], [bx, by] = line[Math.min(line.length - 1, k + 1)];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - r - 1 - s.y0)); y <= Math.min(s.h - 1, Math.max(ay, by) + r + 1 - s.y0); y++)
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - r - 1 - s.x0)); x <= Math.min(s.w - 1, Math.max(ax, bx) + r + 1 - s.x0); x++) {
        const X = s.x0 + x + 0.5, Y = s.y0 + y + 0.5, u = clamp(((X - ax) * dx + (Y - ay) * dy) / l2);
        const keep = clamp(Math.hypot(X - ax - dx * u, Y - ay - dy * u) - r + 0.5);
        const i = 4 * (y * s.w + x) + 3;
        s.alb[i] = Math.min(s.alb[i], Math.round(255 * keep));
      }
  }
}
