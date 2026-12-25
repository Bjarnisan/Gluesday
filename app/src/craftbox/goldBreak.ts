/**
 * Where a card broke that is mended with gold the Japanese way (kintsugi, docs/GOLD_AND_POST.md 1): from one point, in a few parts,
 * as old bowls do. Cracks run nearly straight between small turns, fork, stop at each other or at the card's edge, and now and then a
 * chip is missing. Made once, when the card is mended, and kept in the card point by point. Pure; canvas px in and out.
 */
import type { GoldMend, Vec2 } from '../model/types';
import { hashSeed } from '../util/random';
import { resample, wave } from './goldTear';

export const PIECES = { min: 2, max: 8, start: 4 };

/** Along a crack: a small turn every so many mm, by so many radians. */
const TURN_EVERY = [5, 20], TURN = [0.06, 0.42];
/** Two places where cracks meet, or the ends of two on the card's edge, are at least this far apart (mm). */
const APART = 13;
/** Points along a crack, mm. */
const STEP = 0.8;

type Rand = (key: string) => number;
interface Run {
  line: Vec2[];
  /** It ran into another crack (else to the card's edge, or it died out). */
  met?: boolean;
}

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const dist = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lengthOf = (l: readonly Vec2[]): number => l.reduce((s, p, i) => (i ? s + dist(p, l[i - 1]) : 0), 0);

/** How far p is from a line, and the nearest point of it. */
function toLine(p: Vec2, line: readonly Vec2[]): { d: number; at: Vec2 } {
  let d = Infinity, at: Vec2 = line[0];
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, ay] = line[i], dx = line[i + 1][0] - ax, dy = line[i + 1][1] - ay;
    const t = clamp(((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy || 1e-9), 0, 1), q: Vec2 = [ax + dx * t, ay + dy * t], e = dist(p, q);
    if (e < d) (d = e), (at = q);
  }
  return { d, at };
}

/** One crack from p in direction a (mm), until the card ends, another crack is met, or it has gone `far`. */
function run(rand: Rand, seed: number, key: string, p: Vec2, a: number, w: number, h: number, others: readonly Vec2[][], far = Infinity): Run {
  const line: Vec2[] = [p];
  const bow = (rand(`${key}bow`) - 0.5) * 0.007; // (it curves a little, one way)
  let next = TURN_EVERY[0] * (0.4 + rand(`${key}first`)), lean = 0, want = 0, side = rand(`${key}side`) < 0.5 ? -1 : 1, n = 0;
  let [x, y] = p;
  for (let s = 0; s < far && s < 900; s += STEP) {
    if (s > next) {
      want = side * (TURN[0] + (TURN[1] - TURN[0]) * rand(`${key}t${n}`) ** 1.5);
      side = rand(`${key}s${n}`) < 0.78 ? -side : side;
      next = s + TURN_EVERY[0] + (TURN_EVERY[1] - TURN_EVERY[0]) * rand(`${key}n${n++}`) ** 1.4;
    }
    lean += (want - lean) * 0.8;
    const to = a + bow * s + lean;
    x += Math.cos(to) * STEP;
    y += Math.sin(to) * STEP;
    // (the finest teeth: fibres that let go on one side or the other)
    const o = Math.min(1, s / 3) * (0.26 * wave(seed, `${key}m`, s / 3.6) + 0.13 * wave(seed, `${key}f`, s / 1.5));
    line.push([x - Math.sin(to) * o, y + Math.cos(to) * o]);
    if (x < -2 || y < -2 || x > w + 2 || y > h + 2) return { line };
    if (s > 7) for (const l of others) {
      const q = toLine([x, y], l);
      if (q.d < 1.1) {
        line.push(q.at);
        return { line, met: true };
      }
    }
  }
  return { line };
}

/** The drawn line as a crack: with a crack's fine teeth, and on from both its ends to the edge of the card. */
function drawn(points: readonly Vec2[], w: number, h: number, seed: number, rand: Rand): { line: Vec2[]; from: number; to: number } {
  const even = resample(points, STEP);
  // (a hand draws in small shakes; what broke did not)
  const calm = even.map((p, i): Vec2 => {
    const r = Math.min(4, i, even.length - 1 - i);
    let sx = 0, sy = 0;
    for (let k = -r; k <= r; k++) (sx += even[i + k][0]), (sy += even[i + k][1]);
    return r ? [sx / (2 * r + 1), sy / (2 * r + 1)] : p;
  });
  const torn = calm.map(([x, y], i): Vec2 => {
    const p = calm[Math.max(0, i - 1)], q = calm[Math.min(calm.length - 1, i + 1)], l = dist(p, q) || 1, s = i * STEP;
    const o = Math.min(1, i / 4, (calm.length - 1 - i) / 4) * (0.45 * wave(seed, 'dragb', s / 9) + 0.2 * wave(seed, 'dragm', s / 4.3) + 0.08 * wave(seed, 'dragf', s / 1.5));
    return [x - ((q[1] - p[1]) / l) * o, y + ((q[0] - p[0]) / l) * o];
  });
  const n = calm.length - 1, back = Math.min(n, 10), off = ([x, y]: Vec2) => x < 0 || y < 0 || x > w || y > h;
  const on = (key: string, p: Vec2, from: Vec2): Vec2[] => (off(p) ? [] : run(rand, seed, key, p, Math.atan2(p[1] - from[1], p[0] - from[0]), w, h, []).line.slice(1));
  const before = on('on-a', calm[0], calm[back]).reverse(), after = on('on-b', calm[n], calm[n - back]);
  return { line: [...before, ...torn, ...after], from: before.length, to: before.length + n };
}

const headingAt = (l: readonly Vec2[], i: number): number => {
  const p = l[Math.max(0, i - 4)], q = l[Math.min(l.length - 1, i + 4)];
  return Math.atan2(q[1] - p[1], q[0] - p[0]);
};

/** An uneven patch along the way from a to b: what splintered off there. `bulge`: how far it reaches on one side of that way and on the other. */
function patch(rand: Rand, key: string, a: Vec2, b: Vec2, bulge: readonly [number, number]): Vec2[] {
  const ux = b[0] - a[0], uy = b[1] - a[1], l = Math.hypot(ux, uy) || 1, out: Vec2[] = [a];
  const side = (s: 1 | -1, from: number, to: number) => {
    for (let i = 1; i < 5; i++) {
      const t = from + ((to - from) * (i + 0.5 * (rand(`${key}j${s}${i}`) - 0.5))) / 5;
      const d = s * bulge[s < 0 ? 0 : 1] * Math.sin(Math.PI * t) ** 0.7 * (0.72 + 0.5 * rand(`${key}b${s}${i}`));
      out.push([a[0] + ux * t - (uy / l) * d, a[1] + uy * t + (ux / l) * d]);
    }
  };
  side(1, 0, 1);
  out.push(b);
  side(-1, 1, 0);
  return out;
}

const tenth = (v: number): number => Math.round(v * 10) / 10;

/**
 * The break of a w x h card (canvas px) through `points`: one point = it was hit there, more = the main crack was drawn. In more pieces
 * it is the same break with more cracks: those of a card in few pieces stay where they are.
 */
export function breakCard(points: readonly Vec2[], wPx: number, hPx: number, pxPerMm: number, seed: number, pieces: number): GoldMend {
  const w = wPx / pxPerMm, h = hPx / pxPerMm, many = clamp(Math.round(pieces), PIECES.min, PIECES.max);
  const rand: Rand = (key) => hashSeed(seed, 'break', key) / 4294967296;
  const mm = points.map(([x, y]): Vec2 => [x / pxPerMm, y / pxPerMm]);
  const size = clamp(Math.min(w, h) / 120, 0.45, 1.5);
  const cracks: GoldMend['cracks'] = [], lines: Vec2[][] = [];
  const add = (width: number, line: Vec2[]): void => void (cracks.push({ w: width, line }), lines.push(line));
  let hit: Vec2;
  if (mm.length > 1) {
    const { line: main, from, to } = drawn(mm, w, h, seed, rand);
    add(1, main);
    // (hit somewhere near its middle)
    const i = Math.round(from + (to - from) * (0.38 + 0.24 * rand('where')));
    hit = main[i];
    if (many > 2) {
      const s = rand('third') < 0.5 ? -1 : 1, go = (k: number) => run(rand, seed, 'c', hit, headingAt(main, i) + k * (1.1 + 0.75 * rand('third-a')), w, h, [main]);
      const a = go(s), b = go(-s);
      add(0.86, (!a.met && lengthOf(a.line) > 0.55 * lengthOf(b.line) ? a : b).line);
    }
  } else {
    hit = [clamp(mm[0][0], w * 0.06, w * 0.94), clamp(mm[0][1], h * 0.06, h * 0.94)];
    // across the shorter way and askew, bent where it was hit; the third where there is most room, not quite in the middle of it
    const side = rand('askew') < 0.5 ? -1 : 1, bend = (rand('bend') < 0.5 ? -1 : 1) * (0.22 + 0.4 * rand('bend-a'));
    const a0 = (w >= h * 0.9 ? Math.PI / 2 : 0) + side * (0.2 + 0.42 * rand('angle')), a1 = a0 + Math.PI + bend;
    const a2 = a0 + (Math.PI + bend) / 2 + (bend > 0 ? 0 : Math.PI) + (rand('third') - 0.5) * 0.7;
    const one = run(rand, seed, 'a', hit, a0, w, h, []).line, two = run(rand, seed, 'b', hit, a1, w, h, []).line;
    add(1, [...one.slice(1).reverse(), ...two]);
    if (many > 2) add(0.9, run(rand, seed, 'c', hit, a2, w, h, []).line);
  }
  // every further piece: a crack that leaves another one and runs on to the edge or into a third
  for (let n = 3; n < many; n++) {
    let best: { score: number; line: Vec2[] } | null = null;
    const joints = [hit, ...lines.flatMap((l) => [l[0], l[l.length - 1]])];
    for (let k = 0; k < 26; k++) {
      const key = `n${n}k${k}`, from = lines[Math.floor(rand(`${key}of`) * lines.length)], i = clamp(Math.round(from.length * (0.12 + 0.76 * rand(`${key}at`))), 1, from.length - 2), p = from[i];
      if (Math.min(p[0], p[1], w - p[0], h - p[1]) < 6 * size || joints.some((q) => dist(q, p) < APART * size)) continue;
      // (a crack forks the way it runs, away from the blow)
      const out = dist(from[Math.min(i + 4, from.length - 1)], hit) > dist(from[Math.max(i - 4, 0)], hit) ? 0 : Math.PI;
      const r = run(rand, seed, key, p, headingAt(from, i) + out + (rand(`${key}s`) < 0.5 ? -1 : 1) * (0.6 + 0.72 * rand(`${key}a`)), w, h, lines);
      const end = r.line[r.line.length - 1], long = lengthOf(r.line);
      if (long < 24 * size || joints.some((q) => dist(q, end) < APART * size)) continue;
      const room = Math.min(...[0.35, 0.6, 0.85].map((t) => Math.min(...lines.map((l) => toLine(r.line[Math.floor(t * (r.line.length - 1))], l).d))));
      const score = room * Math.sqrt(long) * (r.met ? 1.1 : 1) * (0.8 + 0.4 * rand(`${key}l`));
      if (!best || score > best.score) best = { score, line: r.line };
    }
    if (!best) break;
    add(0.62 + 0.24 * rand(`n${n}w`), best.line);
  }
  // a hair crack or two that died out: filled as well, thinner and thinner
  for (let k = 0, tried = 0; k < (many < 3 ? 0 : rand('hairs') < 0.45 ? 2 : 1) && tried < 14; tried++) {
    const key = `h${tried}`, from = lines[Math.floor(rand(`${key}of`) * lines.length)], i = clamp(Math.round(from.length * (0.15 + 0.7 * rand(`${key}at`))), 1, from.length - 2), p = from[i];
    if (Math.min(p[0], p[1], w - p[0], h - p[1]) < 12 * size) continue;
    const r = run(rand, seed, key, p, headingAt(from, i) + (rand(`${key}s`) < 0.5 ? -1 : 1) * (0.55 + 0.6 * rand(`${key}a`)), w, h, lines, (9 + 14 * rand(`${key}f`)) * size);
    if (r.met || lines.some((l) => l !== from && toLine(p, l).d < 7 * size)) continue;
    cracks.push({ w: 0.46, line: r.line, hair: true });
    k++;
  }
  // chips: where it was hit, and where a crack reaches the card's edge
  const chips: Vec2[][] = [];
  if (rand('chip') < 0.85) {
    const l = lines[rand('chip-on') < 0.5 || lines.length < 2 ? 0 : 1], at = l.reduce((b, p, i) => (dist(p, hit) < dist(l[b], hit) ? i : b), 0), go = rand('chip-way') < 0.5 || at < 8 ? 1 : -1;
    const far = Math.round(((3.5 + 4 * rand('chip-l')) * size) / STEP);
    chips.push(patch(rand, 'chip', hit, l[clamp(at + go * far, 0, l.length - 1)], [(0.9 + 1.5 * rand('chip-a')) * size, (0.5 + 0.9 * rand('chip-b')) * size]));
  }
  if (rand('edge') < 0.6) {
    const ends = lines.flatMap((l) => [l[0], l[l.length - 1]]).filter(([x, y]) => x < 0 || y < 0 || x > w || y > h), e = ends[Math.floor(rand('edge-of') * ends.length)];
    if (e) {
      const upright = e[0] < 0 || e[0] > w, x = clamp(e[0], 0, w), y = clamp(e[1], 0, h);
      const one = (2 + 5 * rand('edge-1')) * size, two = (2 + 5 * rand('edge-2')) * size, deep = (2.2 + 2.4 * rand('edge-d')) * size;
      // (the outer half of the patch lies beyond the card and is cut off there)
      const inner = upright ? x > w / 2 : y < h / 2;
      chips.push(patch(rand, 'edge', upright ? [x, y - one] : [x - one, y], upright ? [x, y + two] : [x + two, y], inner ? [2, deep] : [deep, 2]));
    }
  }
  const px = (l: readonly Vec2[]): Vec2[] => l.map(([x, y]) => [tenth(x * pxPerMm), tenth(y * pxPerMm)]);
  return { v: 2, pieces: many, from: points.map(([x, y]) => [tenth(x), tenth(y)]), cracks: cracks.map((c) => ({ ...c, w: Math.round(c.w * 100) / 100, line: px(c.line) })), chips: chips.map(px) };
}

/** The same break, moved by (x, y). */
export const movedMend = (m: GoldMend, x: number, y: number): GoldMend => {
  const by = (l: readonly Vec2[]): Vec2[] => l.map((p) => [tenth(p[0] + x), tenth(p[1] + y)]);
  return { ...m, from: by(m.from), cracks: m.cracks.map((c) => ({ ...c, line: by(c.line) })), chips: m.chips.map(by) };
};
