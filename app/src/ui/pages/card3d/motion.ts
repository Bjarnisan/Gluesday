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

/** The free edge trails the hand, and sags under its own weight in mid air. */
export const trail = (s: Swing): number => -0.045 * s.speed - 0.07 * Math.cos(s.theta) * Math.sin(s.theta) ** 2;
