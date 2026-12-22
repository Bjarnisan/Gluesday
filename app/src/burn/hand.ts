/**
 * The hand that holds the match: the skill ladder is steadiness and how easily the fire is stopped, never chance.
 * God-like burns exactly where it points; Daycare shakes, is slow to follow and holds the match too long. Pure.
 */
import { vnoise } from './noise';

export interface Hand {
  /** How far the hand shakes, mm. */
  tremor: number;
  /** How late the hand follows the pointer, s. */
  lag: number;
  /** How long it goes on holding the match after letting go, s. */
  holds: number;
  /** How far from where the flame has been the fire can spread, mm. */
  spread: number;
  /** How long it smoulders after the match is gone, s. */
  linger: number;
}

const at = (skill: number, v: readonly number[]): number => {
  const x = Math.min(4, Math.max(0, skill * 4));
  const i = Math.min(3, Math.floor(x));
  return v[i] + (v[i + 1] - v[i]) * (x - i);
};

export function handOf(skill: number): Hand {
  return {
    tremor: at(skill, [4.5, 2.8, 1.3, 0.35, 0]),
    lag: at(skill, [0.3, 0.2, 0.1, 0.04, 0]),
    holds: at(skill, [0.9, 0.55, 0.22, 0.05, 0]),
    spread: skill < 0.05 ? Infinity : at(skill, [40, 20, 11, 5.5, 2.6]),
    linger: at(skill, [2.6, 1.8, 1.1, 0.5, 0]),
  };
}

/** The flame this moment, given where it was and where the pointer is (mm). */
export function follow(h: Hand, was: { x: number; y: number }, to: { x: number; y: number }, dt: number): { x: number; y: number } {
  const k = h.lag > 0 ? 1 - Math.exp(-dt / h.lag) : 1;
  return { x: was.x + (to.x - was.x) * k, y: was.y + (to.y - was.y) * k };
}

export function shake(h: Hand, time: number): { x: number; y: number } {
  return { x: (vnoise(time * 2.3, 0.5, 41) - 0.5) * 2.4 * h.tremor, y: (vnoise(time * 2.3, 7.5, 43) - 0.5) * 2.4 * h.tremor };
}
