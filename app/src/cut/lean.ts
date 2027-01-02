/**
 * How the blades leaned, snip by snip (pieces made from now on, layer.coreV). The pale core of a printed sheet shows beside the print where the cut side looks up: broad where the blades
 * leaned outwards, and not at all where they leaned inwards, under the sheet. A hand holds its tilt while the blades close once and takes another with the next snip; a little of it is the
 * hand's own and runs through the whole piece. Every piece has some of each: drawn by luck alone, a heart of five snips had four that leaned outwards, and its rim was as even as ever. Before (model/rimWander.ts, drawV 7) the rim came and went by slow waves over the sheet, which knew nothing of the cuts.
 *
 * It goes by the outline as it was cut: a snip ends where the line turns, or where the blades were closed. The share of the even width (rimWander.ts MOST at most) is laid into the third
 * number of the piece's fields near its edge, below 0 (LEAN_AT), where only torn pieces had anything below 0 before. Standard (the lip, render/shaders/paper.ts) and the 3D views (the slant
 * of the wall, three/scene3d/build.ts) read the same number there. Pure; px of the piece's picture, `mm` of them to a mm.
 */
import type { Ring } from '../geometry/polygon';
import { RIM_MOST, rimShareOf } from '../model/rimWander';
import { hashSeed, Rng } from '../util/random';

/** The line turns by this much within WINDOW_MM: there one snip ended and the next began; or it has turned by so much in all since the snip began. */
const TURN = 0.24, TURN_IN_ALL = 0.6, WINDOW_MM = 0.9;
/** ... a knife is drawn round a curve in one go, for much longer. */
const KNIFE_TURN_IN_ALL = 2.2;
/** The longest snip, mm: children's scissors are short, a practised hand closes long blades all the way. At Daycare, Kindergarten, Weekend crafter, Master, God-like. */
const LONG_MM = [14, 17, 24, 30, 30], KNIFE_LONG_MM = 60;
/** How far each snip strays from the hand's own tilt, that tilt itself, and how far it goes over within one snip, as the wrist turns (one standard deviation; the range). */
const STRAY = 1.1, HAND = 0.1, ROLL = 1;
/** (in so many mm or more: a short snip leaves the wrist no time) */
const ROLL_MM = 12;
/** How far from the outline the number is laid down, mm: as far as any rim is broad, and for the lattice round it. */
const REACH_MM = 1.2;

export interface Leans {
  /** Of every edge of the ring, from its first point on: the share of the even width where it begins and where it ends. */
  from: Float32Array;
  to: Float32Array;
  /** Where the snips begin (points of the ring). */
  starts: number[];
}
export interface LeanOptions {
  mm: number;
  /** model/rimWander.ts rimWander: how unsure the hand is. */
  wander: number;
  /** Of the piece: its skill (ladder value) and its tool. */
  cut: { skill: number; tool: string };
  seed: number;
}

export function leansOf(ring: Ring, o: LeanOptions): Leans {
  const n = ring.length, from = new Float32Array(n).fill(1), to = new Float32Array(n).fill(1), starts: number[] = [];
  if (n < 3 || !(o.wander > 0)) return { from, to, starts };
  const knife = o.cut.tool === 'knife', rng = new Rng(hashSeed(o.seed, 'lean')), long = new Float64Array(n), t = Math.min(1, Math.max(0, o.cut.skill)) * 4, k = Math.min(3, Math.floor(t)), most = knife ? KNIFE_LONG_MM : LONG_MM[k] + (LONG_MM[k + 1] - LONG_MM[k]) * (t - k);
  let around = 0;
  for (let i = 0; i < n; i++) around += long[i] = Math.hypot(ring[(i + 1) % n][0] - ring[i][0], ring[(i + 1) % n][1] - ring[i][1]) / o.mm;
  // how much the line turns at each point, from what comes before it to what follows: over a little way, or a round snip would be many
  const turn = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let a = i, b = i;
    for (let d = 0; d < WINDOW_MM && a > i - n + 1; ) { a--; d += long[(a + n) % n]; }
    for (let d = 0; d < WINDOW_MM && b < i + n - 1; b++) d += long[b % n];
    const p = ring[(a + n) % n], q = ring[i], r = ring[b % n], ux = q[0] - p[0], uy = q[1] - p[1], vx = r[0] - q[0], vy = r[1] - q[1];
    turn[i] = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  }
  const ends = (i: number): boolean => { const v = Math.abs(turn[i]); return v > TURN && v >= Math.abs(turn[(i + 1) % n]) && v > Math.abs(turn[(i + n - 1) % n]); };
  let first = 0;
  while (first < n && !ends(first)) first++;
  if (first === n) first = Math.floor(rng.float() * n);
  // (a hand's own tilt, and with it which way round it cut)
  const own = HAND * rng.gauss(), snips: { begin: number; done: number; len: number }[] = [];
  for (let done = 0; done < n; ) {
    const cap = Math.min(most * rng.range(0.6, 1.2), Math.max(3, around / 4)), begin = done;
    let len = 0, all = 0;
    do {
      const i = (first + done) % n;
      len += long[i];
      done++;
      all += turn[(first + done) % n] * Math.min(1, long[i] / WINDOW_MM);
    } while (done < n && !ends((first + done) % n) && len < cap && Math.abs(all) < (knife ? KNIFE_TURN_IN_ALL : TURN_IN_ALL));
    starts.push((first + begin) % n);
    snips.push({ begin, done, len });
  }
  // (each takes another part of the range, as much of it as it is long, in any order: so on every piece as much of the edge leans each way, be it cut in five snips or in thirty)
  const turnOf = snips.map((_, j) => j);
  for (let j = turnOf.length - 1; j > 0; j--) { const q = Math.floor(rng.float() * (j + 1)); [turnOf[j], turnOf[q]] = [turnOf[q], turnOf[j]]; }
  let sofar = 0;
  for (const which of turnOf) {
    const { begin, done, len } = snips[which], u = Math.min(0.985, Math.max(0.015, (sofar + len * rng.range(0.25, 0.75)) / (around || 1))), stray = Math.log(u / (1 - u)) / 1.7;
    const mid = own + STRAY * stray, roll = ROLL * Math.min(1, len / ROLL_MM) * (rng.float() - 0.5), a = mid - roll, b = mid + roll;
    for (let j = begin, s = 0; j < done; j++) {
      const i = (first + j) % n, s1 = s + long[i], at = (x: number): number => rimShareOf(a + ((b - a) * x) / (len || 1), o.wander);
      from[i] = at(s);
      to[i] = at(s1);
      s = s1;
    }
    sofar += len;
  }
  return { from, to, starts };
}

/** The share as it stands in the fields: -0.5 (none) to -1 (RIM_MOST); 0 and more is a crease, as ever. */
export const leanIn = (share: number): number => -0.5 - (0.5 * share) / RIM_MOST;
/** ... and read again; nothing there: even. */
export const leanOut = (b: number): number => (b < -0.25 ? Math.min(RIM_MOST, Math.max(0, (-b - 0.5) * 2 * RIM_MOST)) : 1);

/** Lays the leans of a ring into the fields (4 numbers a pixel; the third), w x h px from ox, oy. */
export function stampLeans(ring: Ring, l: Leans, F: Float32Array, w: number, h: number, ox: number, oy: number, mm: number, best: Float32Array): void {
  const n = ring.length, reach = REACH_MM * mm;
  for (let i = 0; i < n; i++) {
    const ax = ring[i][0] - ox, ay = ring[i][1] - oy, dx = ring[(i + 1) % n][0] - ox - ax, dy = ring[(i + 1) % n][1] - oy - ay, l2 = dx * dx + dy * dy;
    const x0 = Math.max(0, Math.floor(Math.min(ax, ax + dx) - reach)), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, ax + dx) + reach)), y0 = Math.max(0, Math.floor(Math.min(ay, ay + dy) - reach)), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, ay + dy) + reach));
    for (let y = y0; y <= y1; y++) for (let x = x0, k = y * w + x0; x <= x1; x++, k++) {
      const px = x + 0.5 - ax, py = y + 0.5 - ay, t = l2 > 0 ? Math.min(1, Math.max(0, (px * dx + py * dy) / l2)) : 0, d = (px - t * dx) ** 2 + (py - t * dy) ** 2;
      if (d >= best[k] || d > reach * reach) continue;
      best[k] = d;
      // (a crease or a slit that meets the edge stays what it is)
      if (F[4 * k + 2] <= 0) F[4 * k + 2] = leanIn(l.from[i] + (l.to[i] - l.from[i]) * t);
    }
  }
}
