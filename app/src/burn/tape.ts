/**
 * Paper tape in a fire (masking and washi, on strips made since TapeLayer.charV): thin paper stuck on paper. Where it is stuck to the card it browns, chars
 * and burns through with it, as any paper glued on (burn/meet.ts); where it hangs free nothing takes the heat from it and it burns a little sooner. What is
 * cut loose and holds on to no paper falls off. Every other tape, and an older strip, is plastic: it shrinks and darkens (burn/result.ts).
 * Pure: no DOM, no store.
 */
import { nearestSeed } from '../geometry/edt';
import { fbm2D } from '../geometry/noise';
import { pointInRing } from '../geometry/polygon';
import type { TapeLayer, Vec2 } from '../model/types';
import type { BurnGrid } from '../model/burn';
import { rimScorch } from './look';
import { ragAt } from './rag';

export const burnsAsPaper = (l: Pick<TapeLayer, 'tape' | 'charV'>): boolean => l.charV === 1 && (l.tape === 'masking' || l.tape === 'washi');

/** How much sooner a strip burns where there is no paper under it. */
export const HANGS = 1.35;
/** So far beside the strip its marks go on as they are at its side, mm: its shadow and its frayed ends go with it. */
export const TAPE_PAD_MM = 5;

/** The brown on a strip reaches so much farther in than on the card: it is thinner, and its glue goes brown and smoky. */
const FARTHER = 1.3;
/** Deeper in than this (mm) nothing is moved. */
const DEEP_MM = 12;
/** Spots round about over which a distance is evened out, mm: heat does not follow every tooth of an edge (build/burnPiece.ts does the same for the card). */
const ROUND = [0.7, 1.4].flatMap((r, n) => Array.from({ length: 8 }, (_, k) => [r * Math.cos(((k + n / 2) * Math.PI) / 4), r * Math.sin(((k + n / 2) * Math.PI) / 4)] as const));
/** And those over which the heat is evened. */
const NEAR = ROUND.slice(0, 8);
const rag = [0, 0, 0, 0];
/**
 * How brown a strip is where it is stuck on the card: it wears the card's own marks (burn/look.ts rimScorch), moved in to where the strip itself ends and
 * drawn out a little, so that the brown and the black run on from the card over the strip and out again. Everything in mm on the card: `far` from the card's
 * hole, `lip` how much further back the strip ends, `brown` how brown the heat made the card; `own`: how brown it made the strip.
 */
export function stripScorch(x: number, y: number, own: number, far: (x: number, y: number) => number, lip: (x: number, y: number) => number, brown: (x: number, y: number) => number): number {
  const d = far(x, y);
  if (d > DEEP_MM) return Math.max(own, brown(x, y));
  let even = 0, deep = 0, gx = 0, gy = 0;
  for (const [u, v] of ROUND) {
    const q = far(x + u, y + v);
    even += Math.max(0, q - lip(x + u, y + v)) / ROUND.length;
    deep += q / ROUND.length;
    gx += q * u;
    gy += q * v;
  }
  const sharp = Math.max(0, d - lip(x, y)), soft = Math.min(1, Math.max(0, (sharp - 0.2) / 1.2)), at = (sharp + (even - sharp) * soft) / FARTHER, len = Math.hypot(gx, gy) || 1, move = Math.max(0, d + (deep - d) * soft - at);
  const px = x - (gx / len) * move, py = y - (gy / len) * move, heat = (brown(px, py) * 2 + NEAR.reduce((n, [u, v]) => n + brown(px + u, py + v), 0)) / (2 + NEAR.length);
  ragAt(x, y, rag);
  return rimScorch(Math.max(own, heat), at, rag[2], Math.min(1, Math.max(0, 0.5 + 0.65 * fbm2D(x, y, 7, 1.6, 2))));
}

/** The strip as its marks are worked out. */
export interface Strip {
  /** Its outline, own units. */
  ring: Vec2[];
  /** Beyond the card it holds on to something that reaches out over the edge. */
  held: boolean;
}

/**
 * The last of a strip's marks: a part that is burnt off and lies on no paper is gone too, and beside the strip its marks go on. `on`: is there paper under a
 * spot (own units), now? Returns how much of the strip is left, 0..1.
 */
export function finishStrip(g: BurnGrid, strip: Strip, on: (x: number, y: number) => boolean): number {
  const { w, h } = g, n = w * h, inside = new Uint8Array(n), part = new Int32Array(n), todo: number[] = [];
  let all = 0, there = 0, burnt = false;
  for (let k = 0; k < n; k++) {
    const x = g.x0 + ((k % w) + 0.5) * g.cell, y = g.y0 + (Math.floor(k / w) + 0.5) * g.cell;
    if (!pointInRing(x, y, strip.ring)) continue;
    inside[k] = 1;
    all++;
    if (g.gone[k] > 127) burnt = true;
    else there++;
  }
  if (!all) return 1;
  if (burnt)
    for (let start = 0, id = 0; start < n; start++) {
      if (!inside[start] || part[start] || g.gone[start] > 127) continue;
      const mine: number[] = [];
      let holds = false;
      part[start] = ++id;
      todo.push(start);
      while (todo.length) {
        const k = todo.pop()!, i = k % w;
        mine.push(k);
        holds ||= on(g.x0 + (i + 0.5) * g.cell, g.y0 + (Math.floor(k / w) + 0.5) * g.cell);
        for (const j of [i > 0 ? k - 1 : -1, i < w - 1 ? k + 1 : -1, k - w, k + w])
          if (j >= 0 && j < n && inside[j] && !part[j] && g.gone[j] <= 127) (part[j] = id), todo.push(j);
      }
      if (holds) continue;
      for (const k of mine) g.gone[k] = 255;
      there -= mine.length;
    }
  const near = nearestSeed(inside, w, h);
  for (let k = 0; k < n; k++) {
    if (inside[k]) continue;
    const from = near[k];
    g.gone[k] = g.gone[from];
    g.scorch[k] = g.scorch[from];
    g.melt[k] = g.melt[from];
  }
  return there / all;
}
