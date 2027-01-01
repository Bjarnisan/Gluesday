/**
 * A thread of hot glue being drawn: the slender jet of Eggers and Dupont (J. Fluid Mech. 262, 1994, 205) with an Oldroyd-B melt that cools.
 * So thick and so thin a liquid has no inertia to speak of (Oh = mu / sqrt(rho gamma R) is 40 and more), so what is left of their momentum
 * equation is that the pull is the same all along the thread (its weight is left out: 40 mm of hair weigh less than half of what its skin pulls):
 *
 *     F = A (3 mu_s e' + s_zz - s_rr) - A gamma / r + 2 pi r gamma,     e' = the rate of stretching
 *
 * solved on pieces that go with the melt (each keeps its volume, so dr/dt = - r e' / 2). One end sits in the bead, the other is carried off by
 * the nozzle, and F is whatever makes the pieces together as much longer as the nozzle has gone on. PURE; seeded.
 */
import { mulberry32 } from '../../util/random';
import { AT_ONCE, cooling, GAMMA, HOT_C, LAMBDA_HOT, LEAST_R, ROOM_C, tearsAt, thicker, viscosity } from './melt';

export interface Pull {
  /** How fast the nozzle goes, m/s, and how far at most, m (then the hand twists it off). */
  speed: number;
  most: number;
  seed: number;
  /** Radius of the neck between bead and nozzle as the pull begins, and its height, m. */
  neck?: number;
  gap?: number;
  startC?: number;
  pieces?: number;
  /** For checking against the textbook: it does not cool; no skin tension, or no spring in it. */
  only?: { warm?: boolean; skin?: number; spring?: number; seconds?: number; flows?: number };
}
export interface Drawn {
  /** Along the thread from the bead: length and radius of each piece, m, and its temperature, C. */
  long: Float64Array;
  r: Float64Array;
  c: Float64Array;
  /** It tore at this piece, after so many seconds; `off`: it did not, the hand broke it at the nozzle. */
  at: number;
  seconds: number;
  off: boolean;
  /** Length when it tore, m. */
  length: number;
  /** The pull while it was drawn, N, and the thinnest place, m, at some moments (s): for tables. */
  told: { t: number; force: number; least: number; length: number }[];
}

/** Pieces longer than this are cut in two, mm in m; and how much one half may be thicker than the other (the melt is never quite even). */
const LONGEST = 0.0006, UNEVEN = 0.012;

export function drawThread(o: Pull): Drawn {
  const gap = o.gap ?? 0.002, neck = o.neck ?? 0.0008, rnd = mulberry32(o.seed);
  let n = o.pieces ?? 80;
  const start = n, uneven = Array.from({ length: 6 }, () => [rnd() * 2 * Math.PI, (rnd() - 0.5) * 0.02] as const);
  // (the melt between bead and nozzle: wide where it sits on either, uneven by a hundredth)
  let long = new Float64Array(n), r = new Float64Array(n), c = new Float64Array(n).fill(o.startC ?? HOT_C), zz = new Float64Array(n).fill(1), rr = new Float64Array(n).fill(1);
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / start;
    long[i] = gap / n;
    r[i] = neck * (1 + 1.1 * Math.abs(2 * u - 1) ** 3) * (1 + uneven.reduce((s, [p, a], k) => s + a * Math.sin(2 * Math.PI * (k + 2) * u + p), 0));
  }
  const told: Drawn['told'] = [], G = ((o.only?.spring ?? 1 - AT_ONCE) * viscosity(HOT_C)) / LAMBDA_HOT, skin = o.only?.skin ?? GAMMA, flows = o.only?.flows ?? AT_ONCE;
  let pull = new Float64Array(n), give = new Float64Array(n), t = 0, length = gap, nextTold = 0, at = -1;
  /** Cuts what has become too long. */
  const cut = (): void => {
    let more = 0;
    for (let i = 0; i < n; i++) if (long[i] > LONGEST) more++;
    if (!more) return;
    const by = [long, r, c, zz, rr].map((a) => [a, new Float64Array(n + more)] as const);
    for (let i = 0, k = 0; i < n; i++, k++) {
      const two = long[i] > LONGEST;
      for (const [from, to] of by) { to[k] = from[i]; if (two) to[k + 1] = from[i]; }
      if (!two) continue;
      // (as long as before and as much of it as before, one half a little thicker)
      const q = (rnd() - 0.5) * UNEVEN, [L, R] = [by[0][1], by[1][1]];
      L[k] = L[k + 1] = long[i] / 2;
      R[k] = r[i] * Math.sqrt(1 + q); R[k + 1] = r[i] * Math.sqrt(1 - q);
      k++;
    }
    [long, r, c, zz, rr] = by.map(([, to]) => to);
    n += more;
    pull = new Float64Array(n); give = new Float64Array(n);
  };
  for (let step = 0; step < 200000 && at < 0; step++) {
    // how fast each piece would shorten under no force (`pull`), and how it gives way to one
    let sum = 0, by = 0;
    for (let i = 0; i < n; i++) {
      const A = Math.PI * r[i] * r[i], mu3 = 3 * flows * viscosity(c[i]);
      // (gamma: the skin pulls with 2 pi r gamma, the pressure inside pushes with pi r gamma)
      pull[i] = (skin / r[i] + G * (zz[i] - rr[i])) / mu3;
      give[i] = 1 / (A * mu3);
      sum += long[i] * pull[i];
      by += long[i] * give[i];
    }
    const F = (o.speed + sum) / by;
    let fastest = 1e-9;
    for (let i = 0; i < n; i++) fastest = Math.max(fastest, Math.abs(F * give[i] - pull[i]));
    const dt = Math.min(0.001, 0.05 / fastest);
    if (t >= nextTold) { let least = Infinity; for (const v of r) least = Math.min(least, v); told.push({ t, force: F, least, length }); nextTold = t + 0.02; }
    let worst = 0, s = 0;
    for (let i = 0; i < n; i++) {
      const e = (F * give[i] - pull[i]) * dt, half = Math.exp(-e / 2), f = Math.exp(-dt / (LAMBDA_HOT * thicker(c[i]))), wide = Math.exp(e);
      long[i] *= wide; r[i] *= half;
      // (stretched with the melt, then what it forgets)
      zz[i] = 1 + (zz[i] * wide * wide - 1) * f;
      rr[i] = 1 + (rr[i] / wide - 1) * f;
      s += long[i];
      // (each place of it goes through the air as fast as it is far along)
      if (!o.only?.warm) c[i] -= Math.min(c[i] - ROOM_C, cooling(c[i], r[i], (o.speed * s) / Math.max(length, s)) * dt);
      const load = Math.max(F / (Math.PI * r[i] * r[i]) / tearsAt(c[i]), LEAST_R / r[i]);
      if (load >= 1 && load > worst) { worst = load; at = i; }
    }
    length = s;
    t += dt;
    if (length >= o.most || t >= (o.only?.seconds ?? Infinity)) break;
    if (at < 0) cut();
  }
  const off = at < 0;
  if (off) at = n - 1;
  return { long, r, c, at, seconds: t, off, length, told };
}
