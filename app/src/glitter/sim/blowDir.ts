/**
 * The blow's strength and direction as the program names them (docs/GLITTER.md 1.5). The blow itself is in
 * glitter/sim2 (a computed wind); this is what the tools, the recipe and the blow share.
 *
 * Pure and DOM-free; no Math.sin / Math.cos (they may differ between engines).
 */
import { BLOW_DIRS, normBlowAngle, normBlowDir, type BlowDir } from '../model';

export type Strength = 'gentle' | 'normal' | 'hard';

/**
 * The eight blow directions (owner answer glitter-blow-direction, 19 Dec 2026): degrees clockwise from the top of the
 * card, N NE E SE S SW W NW. 0 is towards the top.
 */
export { BLOW_DIRS, normBlowAngle, normBlowDir, type BlowDir };
const R2 = Math.SQRT1_2;
/** Unit wind vector (x right, y down the card) of each direction. */
const WINDS: Record<BlowDir, readonly [number, number]> = {
  0: [0, -1],
  45: [R2, -R2],
  90: [1, 0],
  135: [R2, R2],
  180: [0, 1],
  225: [-R2, R2],
  270: [-1, 0],
  315: [-R2, -R2],
};
/** The unit vector the breath blows along (card mm, y down). */
export function windOf(dirDeg: number): readonly [number, number] {
  const a = normBlowAngle(dirDeg);
  // the eight pad directions have their exact table; any other angle is its own unit vector
  if (a % 45 === 0) return WINDS[a as BlowDir];
  // a series in + - * / only
  const q = Math.floor(a / 90);
  const t = ((a - 90 * q) * 3.141592653589793) / 180; // 0 .. pi/2
  const t2 = t * t;
  let s = t;
  let c = 1;
  let ts = t;
  let tc = 1;
  for (let n = 1; n <= 9; n++) {
    tc = (-tc * t2) / ((2 * n - 1) * (2 * n));
    ts = (-ts * t2) / ((2 * n) * (2 * n + 1));
    c += tc;
    s += ts;
  }
  // sin(90 q + t) and cos(90 q + t)
  const sinA = q === 0 ? s : q === 1 ? c : q === 2 ? -s : -c;
  const cosA = q === 0 ? c : q === 1 ? -s : q === 2 ? -c : s;
  return [sinA, -cosA];
}
/** True for the directions with a component towards the bottom of the card (S, SE, SW: "towards you"). */
export function blowsDown(dirDeg: number): boolean {
  return windOf(dirDeg)[1] > 0;
}
