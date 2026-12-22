/**
 * How the card lies on its table (docs/research/REALISM_GAPS.md G3): nobody lays a card square on the planks, and no card is
 * perfectly flat. The table pattern is turned and shifted under the card, and the card's edge stands a little off the table,
 * more at one or two corners. Everything follows from the card's id, in mm, so the viewport, exports and tiles agree.
 */
import { hash01 } from './util';

/** Wood in shaders/surface.ts: plank width (mm). Keep in step with SURFACES kind 1. */
export const PLANK_MM = 150;
/** No seam comes nearer than this to an edge of the card it runs along (mm), as long as the card leaves room for it. */
export const SEAM_CLEAR_MM = 8;
export const TURN_DEG = [4, 12] as const;
/** Height of the card's edge over the table (mm): resting, the wave along the edge, and a lifted corner. */
export const CARD_LIFT_MM = { rest: 0.3, wave: 0.6, corner: 2 } as const;

export interface TablePlacement {
  /** cos, sin of the turn and the shift (mm): table = R (card - centre) + centre + shift. */
  turn: [number, number, number, number];
  /** Extra height (mm) at the corners: top left, top right, bottom left, bottom right. */
  lift: [number, number, number, number];
  /** Phases of the two waves along the edge. */
  wave: [number, number];
}

/** hash42(vec2(plank, 3)).xz of shaders/common.ts, bit for bit: where the butt joints of a plank are. */
function plankHash(plank: number): [number, number] {
  let h = (Math.imul(plank + 1048576, 0x8da6b343) ^ Math.imul(3 + 1048576, 0xd8163841)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  let g = (Math.imul(h, 0x9e3779b9) + 0x7f4a7c15) >>> 0;
  g = Math.imul(g ^ (g >>> 15), 0x2c1b3c6d) >>> 0;
  g = Math.imul(g ^ (g >>> 12), 0x297a2d39) >>> 0;
  g = (g ^ (g >>> 15)) >>> 0;
  return [(h & 0xffff) / 65535, (g & 0xffff) / 65535];
}

/** Card mm -> table mm. */
export function toTable(t: TablePlacement['turn'], x: number, y: number, w: number, h: number): [number, number] {
  const dx = x - w / 2;
  const dy = y - h / 2;
  return [t[0] * dx - t[1] * dy + w / 2 + t[2], t[1] * dx + t[0] * dy + h / 2 + t[3]];
}

/** Distance from the interval lo..hi to the nearest multiple of step (0: one lies inside). */
function toMultiple(lo: number, hi: number, step: number): number {
  const below = lo - Math.floor(lo / step) * step;
  const above = Math.ceil(hi / step) * step - hi;
  return Math.floor(lo / step) !== Math.floor(hi / step) ? 0 : Math.min(below, above);
}

/**
 * Distance (mm) from the card's edges to the nearest seam that runs along them: plank seams for the top and bottom edge, butt
 * joints for the sides. (The turn is small, so a plank seam does cross the sides: that is how a card on planks looks.)
 */
export function seamDistance(t: TablePlacement['turn'], w: number, h: number): number {
  let best = Infinity;
  for (const y of [0, h]) {
    const a = toTable(t, 0, y, w, h)[1];
    const b = toTable(t, w, y, w, h)[1];
    best = Math.min(best, toMultiple(Math.min(a, b), Math.max(a, b), PLANK_MM));
  }
  for (const x of [0, w]) {
    const a = toTable(t, x, 0, w, h);
    const b = toTable(t, x, h, w, h);
    const at = (y: number) => a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]);
    for (let p = Math.floor(a[1] / PLANK_MM); p <= Math.floor(b[1] / PLANK_MM); p++) {
      const [hx, hz] = plankHash(p);
      const u = at(Math.max(a[1], p * PLANK_MM)) + hx * 2000;
      const v = at(Math.min(b[1], (p + 1) * PLANK_MM)) + hx * 2000;
      best = Math.min(best, toMultiple(Math.min(u, v), Math.max(u, v), 1100 + 700 * hz));
    }
  }
  return best;
}

/** The placement of a card of w x h mm. The first seeded try that keeps the seams clear wins, else the best of them. */
export function tablePlacement(id: string, w: number, h: number): TablePlacement {
  const r = (k: string, i = 0) => hash01(id, 'table', k, i);
  const side = r('side') < 0.5 ? -1 : 1;
  let turn: TablePlacement['turn'] = [1, 0, 0, 0];
  let best = -1;
  for (let i = 0; i < 48 && best < SEAM_CLEAR_MM; i++) {
    const a = (side * (TURN_DEG[0] + (TURN_DEG[1] - TURN_DEG[0]) * r('turn', i)) * Math.PI) / 180;
    const t: TablePlacement['turn'] = [Math.cos(a), Math.sin(a), 2000 * r('x', i), 4 * PLANK_MM * r('y', i)];
    const d = seamDistance(t, w, h);
    if (d > best) {
      best = d;
      turn = t;
    }
  }
  const lift: TablePlacement['lift'] = [0, 0, 0, 0];
  const up = CARD_LIFT_MM.corner - CARD_LIFT_MM.rest;
  const first = Math.min(3, Math.floor(4 * r('corner')));
  lift[first] = up;
  if (r('second') < 0.5) lift[3 - first] = up * (0.4 + 0.4 * r('height'));
  return { turn, lift, wave: [2 * Math.PI * r('wave', 0), 2 * Math.PI * r('wave', 1)] };
}
