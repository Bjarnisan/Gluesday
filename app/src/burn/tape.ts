/**
 * Paper tape in a fire (masking and washi, on strips made since TapeLayer.charV): thin paper stuck on paper. Where it is stuck to the card it browns, chars
 * and burns through with it, as any paper glued on (burn/meet.ts); where it hangs free nothing takes the heat from it and it burns a little sooner. What is
 * cut loose and holds on to no paper falls off. Every other tape, and an older strip, is plastic: it shrinks and darkens (burn/result.ts).
 * Pure: no DOM, no store.
 */
import { nearestSeed } from '../geometry/edt';
import { pointInRing } from '../geometry/polygon';
import type { TapeLayer, Vec2 } from '../model/types';
import type { BurnGrid } from '../model/burn';

export const burnsAsPaper = (l: Pick<TapeLayer, 'tape' | 'charV'>): boolean => l.charV === 1 && (l.tape === 'masking' || l.tape === 'washi');

/** How much sooner a strip burns where there is no paper under it. */
export const HANGS = 1.35;
/** So far beside the strip its marks go on as they are at its side, mm: its shadow and its frayed ends go with it. */
export const TAPE_PAD_MM = 5;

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
