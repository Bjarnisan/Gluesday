/**
 * The tools that belong to a card: scissors if it was cut with them, a glue stick or a bottle of white glue if it was glued with one,
 * a crayon if something is drawn on it, a needle if it is sewn. No names and no words on any of them. Each lies on z = 0.
 */
import type { RtMaterial, RtTexture, V3 } from '../../scene';
import { Body, lathe, linear, stuff, sweep, upOf } from './mesh';
import type { Bit } from './bits';

const pick = <T>(rnd: () => number, list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
const plastic = (hex: string): RtMaterial => stuff(linear(hex), 0.14, 0.045);

/** A glue stick on its side: white tube with a plain paper sleeve, turning knob at one end, cap at the other. */
export function glueStick(rnd: () => number): Bit {
  const white = stuff([0.72, 0.72, 0.7], 0.16, 0.045), cap = plastic(pick(rnd, ['#e2661f', '#2a6db0', '#2f8f4e', '#c4302b']));
  const sleeve = stuff(linear(pick(rnd, ['#f0d35a', '#9cc4e4', '#e9e4d8', '#f2a477'])), 0.4, 0.04);
  const R = 12.5, body = new Body();
  lathe(body, [[0, 0], [0.2, 9.5], [1.2, 11], [10, 11], [10, 12], [20, 12], [20, 12.35], [68, 12.35], [68, 12], [78, 12], [79, 11], [81, 11], [81, 13], [104, 13], [106, 11.5], [106.4, 0]], 13,
    (i) => (i < 3 || i >= 11 ? cap : i >= 5 && i <= 7 ? sleeve : white));
  // the grip ridges on the knob
  for (let k = 0; k < 20; k++) {
    const a = (k / 20) * 2 * Math.PI;
    sweep(body, (t) => [1.4 + 8 * t, 11 * Math.cos(a), 13 + 11 * Math.sin(a)], () => [0.45, 0.45], 8, 2, () => cap);
  }
  return { body, cover: Array.from({ length: 6 }, (_, i): [number, number, number] => [6 + 19 * i, 0, R + 1]), high: 26 };
}

/** A small bottle of white glue lying down, its pointed cap on. */
export function glueBottle(rnd: () => number): Bit {
  const white = stuff([0.74, 0.74, 0.72], 0.18, 0.045), cap = plastic(pick(rnd, ['#e2661f', '#c4302b', '#2a6db0']));
  const label = stuff(linear(pick(rnd, ['#4f86b8', '#d9b23a', '#5a9a6a'])), 0.35, 0.04);
  const body = new Body();
  lathe(body, [[0, 0], [0.5, 13], [3, 16], [22, 16], [22, 16.2], [62, 16.2], [62, 16], [74, 16], [80, 14], [86, 9], [89, 7], [93, 7], [93, 8], [101, 7.5], [101, 5], [118, 1.4], [119, 0]], 16.3,
    (i) => (i >= 11 ? cap : i >= 3 && i <= 5 ? label : white));
  return { body, cover: Array.from({ length: 6 }, (_, i): [number, number, number] => [7 + 21 * i, 0, i < 4 ? 17 : 9]), high: 33 };
}

/** A crayon that has been used: wax in a paper wrapper, its point worn blunt. */
export function crayon(rnd: () => number, color: V3): Bit {
  const wax = stuff(color, 0.3, 0.035), wrap = stuff(color.map((c) => c * 0.75 + 0.02) as V3, 0.55, 0.03), band = stuff([0.02, 0.02, 0.022], 0.5, 0.03);
  const R = 4.4, long = 62 + 14 * rnd(), body = new Body();
  lathe(body, [[0, 0], [0.3, 3.7], [1.2, 4.1], [7, 4.1], [7, R], [10, R], [11.5, R], [long - 9, R], [long - 7.5, R], [long - 5, R], [long - 5, 4.1], [long, 4.1], [long + 9, 1.9], [long + 10.5, 0.9], [long + 11, 0]], R,
    (i) => (i === 5 || i === 7 ? band : i >= 4 && i <= 8 ? wrap : wax));
  return { body, cover: Array.from({ length: 6 }, (_, i): [number, number, number] => [((long + 11) * i) / 5, 0, R + 1.5]), high: 2 * R };
}

/** A sewing needle, its eye at 0, 0 and its point towards -x (the thread leaves the other way). */
export function needle(rnd: () => number): Bit {
  const steel = stuff([0.6, 0.61, 0.62], 0.2, 0.04, { metal: 1 }), body = new Body(), long = 40 + 12 * rnd();
  sweep(body, (t) => [-1.6 - (long - 1.6) * t, 0, 0.55], (t) => [0.55 * Math.min(1, (1 - t) * 5) + 0.02, 0.55 * Math.min(1, (1 - t) * 5) + 0.02], 10, 30, () => steel);
  sweep(body, (t) => [-0.2 + 1.7 * Math.cos(t * 2 * Math.PI), 0.65 * Math.sin(t * 2 * Math.PI), 0.55], () => [0.28, 0.45], 8, 32, () => steel);
  return { body, cover: Array.from({ length: 6 }, (_, i): [number, number, number] => [-(long * i) / 5, 0, 2.5]), high: 1.1 };
}
