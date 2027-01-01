/**
 * How a cord or a strand of wool comes to rest on the card (CraftLayer.cordSim, an experiment). The hand's line says where it was laid; a real one is a
 * bundle of twisted strands as thick as it is, so
 *   - it is stiff and takes no bend tighter than its thickness allows: a corner comes out as a round (the hand uses that much less of it),
 *   - it lies beside itself, not in itself, and where it crosses itself the later part goes over the earlier in a bow,
 *   - its round section gives: broad and low in a tight bend, where two parts press on each other, and under tape.
 * Points on the line held together by what may not happen (position based: each rule moves the points it is broken by, over and over), in two goes:
 * the line as it is seen from above, then its height. No chance in it, so the same line rests the same way each time. PURE; mm.
 */
type P = [number, number];

export interface Rest {
  /** The line of its middle, and how high its underside is over what it lies on, mm. */
  pts: P[];
  lift: number[];
  /** Its half width and its half height there, 1: as round as it is. */
  wide: number[];
  low: number[];
}
/** A four-cornered place that is held down (a strip of tape over it). */
export type Held = readonly (readonly [number, number])[];

/** The tightest bend its middle takes, in half widths (a hard twist less than soft wool; at 1 its two legs lie against each other), and how near the
 *  middles of two parts come, in widths: one over the other, where they press on each other, and side by side, where nothing presses them. */
const TIGHT = { cord: 1.7, wool: 1.1 }, NEAR = { cord: 0.84, wool: 0.72 }, BESIDE = 1;
/** How stiff it is against how well the glue holds it where it was laid: a share of each a round. Its height in that many widths at most: a scribble is pressed down, not piled up. */
const STIFF = 0.5, HOLDS = 0.004, PILE = 2;
/** No part of it ends up further from where the hand laid it, in half widths. */
const STRAY = 1.6;
/** So much broader it is in its tightest bend, under another part, and under tape. */
const BENT = { cord: 0.15, wool: 0.05 }, CROSSED = 0.1, TAPED = 0.2;
/** How strongly its own weight and the hand's press draw it down beside a place where it goes over itself, in half widths a round: little, a cord is stiff and comes up well before. */
const SINKS = 0.0006;
const ROUNDS = 160, EASE_MM = 3;

/** `line`: every `step` mm; `r`: half its thickness; `lift`: how high the hand left it there (where it never touched the glue). */
export function comeToRest(line: readonly (readonly [number, number])[], step: number, r: number, soft: boolean, lift: readonly number[], held: readonly Held[] = []): Rest {
  const n = line.length, kind = soft ? 'wool' : 'cord', R = TIGHT[kind] * r, near = 2 * r * NEAR[kind], sideBySide = 2 * r * BESIDE;
  // (rounded, so that a coarse look and the full build start from the same numbers)
  const at = line.map(([x, y]): P => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4]), x = Float64Array.from(at, (p) => p[0]), y = Float64Array.from(at, (p) => p[1]);
  // --- from above
  // (a chord over half a turn's worth of points is no shorter than on a round of the tightest bend)
  const spans = [...new Set([1, 2, 3].map((k) => Math.max(1, Math.round((k * 0.45 * R) / step))))].map((m) => ({ m, least: 2 * R * Math.sin(Math.min(Math.PI / 2, (m * step) / R)) }));
  const apart = Math.ceil((Math.PI * Math.max(R, 1.05 * r)) / step), grid = new Map<number, number[]>(), cell = 2 * r;
  const key = (i: number, dx = 0, dy = 0): number => (Math.floor(x[i] / cell) + dx + 5000) * 10007 + Math.floor(y[i] / cell) + dy;
  const fill = (): void => { grid.clear(); for (let i = 0; i < n; i++) { const k = key(i), c = grid.get(k); if (c) c.push(i); else grid.set(k, [i]); } };
  /** Every two points nearer than a width that are no neighbours; i before j. */
  const pairs = (see: (i: number, j: number, d: number) => void): void => {
    for (let i = 0; i < n; i++) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const j of grid.get(key(i, dx, dy)) ?? []) {
      if (j < i + apart) continue;
      const d = Math.hypot(x[j] - x[i], y[j] - y[i]);
      if (d < 2 * r) see(i, j, d);
    }
  };
  /** Where it crosses itself: at which two points, and over how many points to each side the two parts are over each other. */
  let over: { a: number; b: number; reach: number }[] = [];
  const crossings = (): void => {
    over = [];
    pairs((i, j) => {
      if (i + 1 >= n || j + 1 >= n) return;
      const [ux, uy, vx, vy, wx, wy] = [x[i + 1] - x[i], y[i + 1] - y[i], x[j + 1] - x[j], y[j + 1] - y[j], x[j] - x[i], y[j] - y[i]], cr = ux * vy - uy * vx;
      if (Math.abs(cr) < 1e-9) return;
      const s = (wx * vy - wy * vx) / cr, t = (wx * uy - wy * ux) / cr;
      if (s >= 0 && s < 1 && t >= 0 && t < 1) over.push({ a: i, b: j, reach: Math.min(9 * r, (2.4 * r) / Math.max(0.2, Math.abs(cr) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1))) / step });
    });
  };
  const crosses = (i: number, j: number): boolean => over.some((o) => Math.abs(i - o.a) <= o.reach && Math.abs(j - o.b) <= o.reach);
  let beside: number[] = [];
  for (let round = 0; round < ROUNDS; round++) {
    if (round % 20 === 0) { fill(); crossings(); beside = []; pairs((i, j) => { if (!crosses(i, j)) beside.push(i, j); }); }
    for (const { m, least } of spans) for (let i = m; i < n - m; i++) {
      const dx = x[i + m] - x[i - m], dy = y[i + m] - y[i - m], d = Math.hypot(dx, dy);
      if (d >= least) continue;
      // (its ends go apart, and its middle in between them)
      const push = (0.25 * (least - d)) / (d || 1), mx = (x[i + m] + x[i - m]) / 2 - x[i], my = (y[i + m] + y[i - m]) / 2 - y[i];
      x[i + m] += dx * push; y[i + m] += dy * push; x[i - m] -= dx * push; y[i - m] -= dy * push;
      const k = 0.12 * Math.min(1, (least - d) / least);
      x[i] += mx * k; y[i] += my * k;
    }
    for (let k = 0; k < beside.length; k += 2) {
      const i = beside[k], j = beside[k + 1], dx = x[j] - x[i], dy = y[j] - y[i], d = Math.hypot(dx, dy);
      if (d >= sideBySide || d < 1e-6) continue;
      const push = (0.3 * (sideBySide - d)) / d;
      x[i] -= dx * push; y[i] -= dy * push; x[j] += dx * push; y[j] += dy * push;
    }
    for (let q = 1; q < n - 1; q++) {
      const i = round % 2 ? n - 1 - q : q, o = Math.max(0, i - 2), e = Math.min(n - 1, i + 2);
      // (stiff: it runs on evenly; and its points stay evenly apart along it)
      const near2 = o === i - 2 && e === i + 2, ex = near2 ? (4 * (x[i - 1] + x[i + 1]) - x[o] - x[e]) / 6 : (x[i - 1] + x[i + 1]) / 2, ey = near2 ? (4 * (y[i - 1] + y[i + 1]) - y[o] - y[e]) / 6 : (y[i - 1] + y[i + 1]) / 2;
      const tx = x[i + 1] - x[i - 1], ty = y[i + 1] - y[i - 1], t2 = tx * tx + ty * ty || 1, off = ((x[i + 1] + x[i - 1]) / 2 - x[i]) * tx + ((y[i + 1] + y[i - 1]) / 2 - y[i]) * ty;
      x[i] += STIFF * (ex - x[i]) + (0.3 * off * tx) / t2; y[i] += STIFF * (ey - y[i]) + (0.3 * off * ty) / t2;
    }
    // (glue and the hand hold it where it was laid; its ends stay)
    for (let i = 0; i < n; i++) {
      const k = i === 0 || i === n - 1 ? 0.5 : HOLDS;
      x[i] += k * (at[i][0] - x[i]); y[i] += k * (at[i][1] - y[i]);
      const dx = x[i] - at[i][0], dy = y[i] - at[i][1], d = Math.hypot(dx, dy), most = STRAY * r;
      if (d > most) { x[i] = at[i][0] + (dx * most) / d; y[i] = at[i][1] + (dy * most) / d; }
    }
  }
  // --- its height
  fill(); crossings();
  const taped = Array.from({ length: n }, (_, i) => (held.some((q) => within(q, x[i], y[i])) ? 1 : 0)), z = Float64Array.from(lift, (v, i) => (taped[i] ? 0 : v)), base = z.slice(), pressed = new Float64Array(n);
  const lies: number[] = [], sum: number[] = [];
  pairs((i, j, d) => { if (d < 0.9 * near) { lies.push(i, j); sum.push(Math.sqrt(near * near - d * d)); if (d < 0.6 * near) { pressed[i] = 1; pressed[j] = 1; } } });
  if (lies.length) for (let round = 0; round < ROUNDS; round++) {
    // (it is stiff: its height runs on evenly, and it is drawn down to the card)
    for (let q = 2; q < n - 2; q++) {
      const i = round % 2 ? n - 1 - q : q, even = (4 * (z[i - 1] + z[i + 1]) - (z[i - 2] + z[i + 2])) / 6;
      z[i] = Math.max(base[i], z[i] + 0.85 * (even - z[i]) - SINKS * r);
    }
    for (const i of [1, 0]) { z[i] = Math.max(base[i], z[i + 1] - SINKS * r); z[n - 1 - i] = Math.max(base[n - 1 - i], z[n - 2 - i] - SINKS * r); }
    for (let k = 0; k < sum.length; k++) { const i = lies[2 * k], j = lies[2 * k + 1]; z[j] = Math.max(z[j], Math.min(PILE * near, z[i] + sum[k])); }
  }
  // --- its section
  const m = Math.max(1, Math.round((0.6 * R) / step)), bend = Array.from({ length: n }, (_, i) => {
    if (i < m || i >= n - m) return 0;
    const [ax, ay, bx, by] = [x[i] - x[i - m], y[i] - y[i - m], x[i + m] - x[i], y[i + m] - y[i]], turn = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) / (m * step);
    return Math.min(1, turn * R) ** 2;
  });
  const ease = (v: ArrayLike<number>, mm: number): number[] => { const w = Math.max(1, Math.round(mm / step / 2)); let a = Array.from(v); for (let q = 0; q < 2; q++) { const b = a; a = b.map((_, i) => { let t = 0, c = 0; for (let k = Math.max(0, i - w); k <= Math.min(n - 1, i + w); k++) { t += b[k]; c++; } return t / c; }); } return a; };
  const b = ease(bend, r), c = ease(pressed, 1.5 * r), t = ease(taped, EASE_MM), wide = b.map((v, i) => 1 + BENT[kind] * v + CROSSED * c[i] + TAPED * t[i]);
  // (points at even distances along it, as whoever paints it counts on)
  const out: Rest = { pts: [[x[0], y[0]]], lift: [z[0]], wide: [wide[0]], low: [1 / wide[0]] };
  for (let i = 1, done = 0, next = step; i < n; i++) {
    const d = Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]);
    for (; d > 0 && next <= done + d + 1e-7; next += step) {
      const k = (next - done) / d, w = wide[i - 1] + (wide[i] - wide[i - 1]) * k;
      out.pts.push([x[i - 1] + (x[i] - x[i - 1]) * k, y[i - 1] + (y[i] - y[i - 1]) * k]); out.lift.push(z[i - 1] + (z[i] - z[i - 1]) * k); out.wide.push(w); out.low.push(1 / w);
    }
    done += d;
  }
  return out;
}

function within(q: Held, x: number, y: number): boolean {
  let side = 0;
  for (let k = 0; k < q.length; k++) {
    const [ax, ay] = q[k], [bx, by] = q[(k + 1) % q.length], s = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (s * side < 0) return false;
    if (s) side = s;
  }
  return true;
}
