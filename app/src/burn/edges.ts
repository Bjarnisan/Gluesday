/**
 * "Burn the edges": the old treasure map look in one click. The card's own edge, and whatever reaches it, is nibbled and
 * browned. The hand is the skill: a master singes an even border, a small child leaves big bites.
 */
import { fbm } from './noise';
import { HOLE_F, LEVELS, MOST } from './sim';
import type { CardGrid } from './grid';
import { finish } from '../util/steps';

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const singeEdges = (g: Singed, skill: number, seed: number): void => finish(singeSteps(g, skill, seed));

type Singed = Pick<CardGrid, 'sim' | 'cellMm' | 'inMm' | 'out'>;
export function* singeSteps(g: Singed, skill: number, seed: number): Generator<void, void> {
  const { sim, cellMm } = g;
  const { w, h } = sim;
  const wobble = 1 - skill; // 0 = God-like: the same all the way round
  // (click after click must not eat the card either: the same limit as the match)
  let spare = Math.floor((MOST - sim.cardGone()) * sim.cardCells());
  for (let j = 0; j < h; j++) {
    if (j % 8 === 0) yield;
    for (let i = 0; i < w; i++) {
      const x = (i + 0.5) * cellMm, y = (j + 0.5) * cellMm;
      const dx = Math.min(x, w * cellMm - x), dy = Math.min(y, h * cellMm - y);
      // (rounded at the corners: paper catches there first)
      const k = j * w + i;
      const d = g.inMm ? g.inMm[k] : Math.min(dx, dy) - Math.max(0, 7 - Math.max(dx, dy)) * 0.45;
      if (d > 22 || (g.inMm && !sim.mat[0][k])) continue;
      const big = fbm(x / 17, y / 17, seed), small = fbm(x / 3.1, y / 3.1, seed + 3);
      const bite = 0.9 + 2.6 * wobble * (small - 0.3) + 24 * wobble * wobble * Math.max(0, big - 0.42) ** 1.2 + 2 * wobble * (1 - wobble) + 0.3 * skill * small;
      const reach = bite + 3.2 + 3.5 * wobble * fbm(x / 9, y / 9, seed + 5);
      const s = (1 - smooth(bite, reach, d)) * (0.8 + 0.35 * fbm(x / 5, y / 5, seed + 8) * (0.4 + wobble));
      if (s <= 0) continue;
      sim.Tmax[k] = Math.max(sim.Tmax[k], Math.min(0.9, s * 0.75));
      for (let l = 0; l < LEVELS; l++) {
        // (a piece that sticks out has its own edge elsewhere: a bite where it crosses the card's would cut it in two)
        if (!sim.mat[l][k] || g.out?.has(l * w * h + k)) continue;
        sim.c[l][k] = Math.max(sim.c[l][k], Math.min(1, s));
        sim.had[l][k] = Math.max(sim.had[l][k], 0.85 * Math.min(1, s));
        if (d >= bite) continue;
        if (l === 0 && sim.f[0][k] >= HOLE_F && spare-- <= 0) continue;
        sim.f[l][k] = 0;
      }
    }
  }
}
