/**
 * The swinging panel as a body, in nominal radians (0 = closed, PI = lying open; the card's own rest angles are mapped
 * on top): a hand pulls it (a spring to the hand), let go it falls to whichever side it is past; the free edge trails,
 * and it bounces a little where it lands.
 */
export interface Swing {
  theta: number;
  speed: number;
}

export function swingStep(s: Swing, dt: number, hand: number | null): void {
  const n = 8;
  for (let i = 0; i < n; i++) {
    const h = dt / n;
    const force = hand === null ? (s.theta < Math.PI / 2 ? -1 : 1) * (5 + 9 * Math.abs(Math.cos(s.theta))) - 2.2 * s.speed : 90 * (hand - s.theta) - 16 * s.speed;
    s.speed += force * h;
    s.theta += s.speed * h;
    if (s.theta < 0) { s.theta = 0; s.speed = s.speed < -0.6 ? -s.speed * 0.22 : 0; }
    if (s.theta > Math.PI) { s.theta = Math.PI; s.speed = s.speed > 0.6 ? -s.speed * 0.22 : 0; }
  }
}

/**
 * A swing that a button asks for: the hand takes the edge, carries it over and sets it down, as long as that takes a person (a
 * whole half turn SWING_S, a part of one less). The edge that is dragged, and let go, does not go this way.
 */
export const SWING_S = 1.3;
export interface Carried {
  from: number;
  to: number;
  /** So far, and in all, s. */
  t: number;
  long: number;
}
export const carried = (from: number, to: number): Carried => ({ from, to, t: 0, long: Math.max(0.45, SWING_S * Math.sqrt(Math.abs(to - from) / Math.PI)) });
/** One step of it; false: it has arrived. */
export function carryStep(s: Swing, c: Carried, dt: number): boolean {
  c.t += dt;
  const k = Math.min(1, c.t / c.long), before = s.theta;
  s.theta = c.from + (c.to - c.from) * k * k * (3 - 2 * k);
  s.speed = k < 1 ? (s.theta - before) / Math.max(dt, 1e-3) : 0;
  return k < 1;
}

/**
 * The way the fingers of the hand on the edge point (rad, 0 = up, + = to the left), by how far the card is open: from the side
 * it comes from while the card is shut, and into the paper from below when it lies open. It turns with the edge, never in a jump.
 * `m`: 1 the right hand, -1 the left. A card that opens upwards is held from the side all the way.
 */
export const wrist = (theta: number, m: 1 | -1, top: boolean): number => {
  const k = Math.min(1, Math.max(0, theta / Math.PI));
  return m * (top ? 0.95 : 1.15 - 1.5 * k * k * (3 - 2 * k));
};

/** The free edge trails the hand, and sags under its own weight in mid air. */
export const trail = (s: Swing): number => -0.045 * s.speed - 0.07 * Math.cos(s.theta) * Math.sin(s.theta) ** 2;
