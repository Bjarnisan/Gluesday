/** How careless a hand is, by its skill (a value of the ladder). */
/** By level: Daycare, Kindergarten, Weekend crafter, Master, God-like. God-like is laid by a perfect hand, but it is still paper. */
const MESSY = [1.8, 1.4, 1, 0.45, 0.1];
export const messOf = (skill: number): number => byLevel(MESSY, skill);
/** Of five numbers, one for each level: that of a skill between them. */
export function byLevel(v: readonly number[], skill: number): number {
  const s = Math.min(4, Math.max(0, skill * 4)), i = Math.min(3, Math.floor(s));
  return v[i] + (v[i + 1] - v[i]) * (s - i);
}
