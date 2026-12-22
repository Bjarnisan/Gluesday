/**
 * How a drawing is stored in the project: per stroke a tool, a colour, a tip width and the path as whole tenths of a
 * millimetre, each point as the step from the one before (small numbers, small files). Versioned.
 */
import type { MarkStroke, MarkTool } from './marks/types';

export interface StoredStroke {
  t: MarkTool;
  c: string;
  /** Tip width, tenths of a mm. */
  w: number;
  /** x0, y0, dx1, dy1, ... in tenths of a mm. */
  p: number[];
  /** Pen pressure 0..99 per point; absent for a mouse (the hand then decides). */
  f?: number[];
  /** Skill of the hand that drew it (0..100) and the seed of its accidents. */
  k: number;
  s: number;
}

export function packStroke(tool: MarkTool, color: string, widthMm: number, points: number[][], skill: number, seed: number): StoredStroke {
  const p: number[] = [];
  const f: number[] = [];
  let lx = 0, ly = 0;
  points.forEach(([x, y, pressure], i) => {
    const ix = Math.round(x * 10), iy = Math.round(y * 10);
    // points closer than 0.3 mm to the last kept one add nothing
    if (i && i < points.length - 1 && Math.abs(ix - lx) < 3 && Math.abs(iy - ly) < 3) return;
    p.push(ix - lx, iy - ly);
    if (pressure !== undefined) f.push(Math.max(1, Math.min(99, Math.round(pressure * 100))));
    lx = ix;
    ly = iy;
  });
  return { t: tool, c: color, w: Math.round(widthMm * 10), p, ...(f.length ? { f } : {}), k: Math.round(skill * 100), s: seed };
}

export function unpackStroke(s: StoredStroke): MarkStroke {
  const points: number[][] = [];
  let x = 0, y = 0;
  for (let i = 0; i + 1 < s.p.length; i += 2) {
    x += s.p[i];
    y += s.p[i + 1];
    const f = s.f?.[i / 2];
    points.push(f === undefined ? [x / 10, y / 10] : [x / 10, y / 10, f / 100]);
  }
  const skill = s.k / 100;
  // a free drawing wobbles with the hand's skill, but a child cannot miss by more than on a letter a finger long
  return { tool: s.t, color: s.c, widthMm: s.w / 10, points, skill, shake: skill >= 0.99 ? 0 : 0.8, seed: s.s, ...(skill >= 0.99 ? { clean: true } : {}) };
}
