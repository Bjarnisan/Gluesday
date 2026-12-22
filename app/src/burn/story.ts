/** The film: the same card twice. Who holds the match decides what happens; the fire is the same. */
import { GLUE, TAPE } from './scene';
import type { Flame } from './sim';

export const FPS = 30;
export const MASTER_END = 6.2;
export const END = 14.8;
export const BLOW = 12.6;

type Key = [t: number, x: number, y: number, power: number];

// card corners on the table: (20,8) .. (172,112)
const MASTER_PRE: Key[] = [
  [0, 19.6, 116, 0], [0.1, 19.6, 108, 12], [2.0, 19.6, 10, 12], [2.2, 24, 7.6, 12], [5.2, 170, 7.6, 12], [5.3, 176, 4, 0],
];
const MASTER: Key[] = [
  [0, 205, 135, 0], [0.7, 174, 14, 0], [0.8, 172.3, 14, 12.5], [2.9, 172.3, 106, 12.5], [3.2, 170, 112.3, 12.5],
  [5.0, 24, 112.3, 12.5], [5.2, 20, 116, 0], [5.9, 0, 150, 0], [6.2, 0, 150, 0],
];
const DAYCARE: Key[] = [
  [6.2, 205, 135, 0], [6.8, 172, 74, 0], [6.9, 171, 74, 6], [7.9, 169, 64, 6], // too long at the edge
  [8.35, 134, 59, 4.2], [8.75, 124, 58, 5.6], [9.3, 129, 63, 5.8], // back and forth over Santa's face
  [9.7, 155, 30, 4.0], [10.1, TAPE.x + 9, TAPE.y - 4, 4.0], // tissue, tape
  [10.55, 92, 30, 3.8], [10.95, 89, 33, 3.8], // the foil star
  [11.45, 66, 101, 4.6], [11.85, 88, 99, 4.6], // the crayon lettering
  [12.05, GLUE.x + 1, GLUE.y + 3, 4.2], [12.25, 121, 82, 5.6], [BLOW, 126, 80, 5.8], // and now the beard is alight
  [13.2, 134, 112, 0], [13.7, 215, 150, 0], [END, 215, 150, 0],
];

function at(keys: Key[], t: number): { x: number; y: number; power: number } {
  let i = 0;
  while (i < keys.length - 2 && t >= keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1];
  let u = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0])));
  if (b[0] - a[0] > 0.35) u = u * u * (3 - 2 * u) * 0.5 + u * 0.5;
  return { x: a[1] + (b[1] - a[1]) * u, y: a[2] + (b[2] - a[2]) * u, power: a[3] + (b[3] - a[3]) * u };
}

export interface Beat {
  match: { x: number; y: number; lit: boolean; visible: boolean };
  flames: Flame[];
  wind: number;
}

function beat(keys: Key[], t: number, radius: number): Beat {
  const p = at(keys, t);
  const j = Math.sin(t * 23) * 0.35 + Math.sin(t * 13.7) * 0.3;
  const lit = p.power > 0 || (t > keys[0][0] && t < BLOW && p.x < 190);
  return {
    match: { x: p.x + j * 0.4, y: p.y + j * 0.3, lit, visible: p.x < 200 },
    flames: p.power > 0 ? [{ x: p.x + j, y: p.y, power: p.power, radius }] : [],
    wind: 0,
  };
}

/** The top and left edges the master has already done when the film starts. */
export const PREROLL = 6;
export const preroll = (t: number): Beat => beat(MASTER_PRE, t, 2.6);

export function story(t: number): Beat {
  if (t < MASTER_END) return beat(MASTER, t, 2.6);
  const b = beat(DAYCARE, t, 4.4);
  if (t >= BLOW) {
    b.match.lit = false;
    b.flames = [];
    b.wind = t < BLOW + 1.1 ? 3.2 * Math.min(1, (t - BLOW) * 5) : 0;
  }
  return b;
}
