/**
 * On a curve the hand turns the sheet one way, never back. Where the errors of two strokes would bend the line against the curve, the ends of
 * the strokes give way to each other until it no longer does. Large, slow errors of the shape stay.
 *
 * How far a stroke end bends is counted with the strokes as long as they are on the plan. "Bends no further back than this" is then a linear
 * rule about three neighbouring ends, and an even error (or a slope between two ends that must stay) keeps every one of them. Each step is the
 * shortest way to one rule (a projection), and that brings the line nearer to everything that keeps the rules: however many steps are taken, the
 * errors cannot grow beyond what they were. (Counted with the strokes as they had become, an end that was pushed out got a longer lever, was
 * pushed further still, and in rare cases left the picture altogether.)
 */
export interface StrokeEnds {
  /** Sideways error at each stroke end, mm (+ is out of the paper); changed in place. The ends run round a closed line. */
  off: Float64Array;
  /** Length on the plan of the stroke that starts at each end, mm. */
  length: ArrayLike<number>;
  /** How the plan turns at each end, radians (+ is round the paper). */
  turn: ArrayLike<number>;
  /** The part of that turn that must be left, 0..1; NaN where the line may bend as it likes. */
  keep: ArrayLike<number>;
  /** An end that must stay where it is (a corner). */
  fixed: ArrayLike<boolean>;
}

/** A stroke is counted as at least this long, mm. */
const SHORTEST_MM = 0.3;
const ROUNDS = 40;

export function giveWay({ off, length, turn, keep, fixed }: StrokeEnds): void {
  const n = off.length;
  if (n < 4) return;
  const per = Float64Array.from(length, (l) => 1 / Math.max(SHORTEST_MM, l));
  const rules: number[] = [];
  for (let i = 0; i < n; i++) if (!fixed[i] && turn[i] && Number.isFinite(keep[i])) rules.push(i);
  for (let round = 0; round < ROUNDS; round++) {
    let moved = false;
    for (const i of rules) {
      const h = (i + n - 1) % n, j = (i + 1) % n, a = per[h], b = per[i], side = Math.sign(turn[i]);
      const bend = a * (off[i] - off[h]) + b * (off[i] - off[j]); // what the errors add to the turn
      const short = -Math.abs(turn[i]) * (1 - keep[i]) - side * bend;
      if (short <= 1e-3) continue;
      const step = (side * short) / ((a + b) ** 2 + (fixed[h] ? 0 : a * a) + (fixed[j] ? 0 : b * b));
      off[i] += step * (a + b);
      if (!fixed[h]) off[h] -= step * a;
      if (!fixed[j]) off[j] -= step * b;
      moved = true;
    }
    if (!moved) return;
  }
}
