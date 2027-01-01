/**
 * "Burn the edges": the old treasure map look in one click. The card's own edge, and whatever reaches it, is nibbled and
 * browned. The hand is the skill: a master singes an even border, a small child leaves big bites.
 * A card that folds is held to the flame shut (OpenSides): its three open sides burn, both halves together, and nothing along the fold.
 */
import { fbm } from './noise';
import { HOLE_F, LEVELS, MOST } from './sim';
import type { CardGrid } from './grid';
import { finish } from '../util/steps';

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * A page of a folded card, as the flame sees it: the card is shut, so both halves are asked at the same spots, those of the front, and what one loses the
 * other loses too.
 */
export interface OpenSides {
  /** Which side of this page is the fold, and how large the page is, mm. */
  hinge: 'left' | 'right' | 'top' | 'bottom';
  wide: number;
  high: number;
  /** Along the fold it runs the other way than the front does (the back of a card that opens upwards, which is turned over sideways). */
  turned?: boolean;
  /** This half is nearer the flame: it loses a little more. */
  near: boolean;
  /** An inner face: the other half lies on it, so the heat browns it less far in. */
  inner: boolean;
}
/** The fire goes out towards the fold: nothing within so far of it, all of it from so far on (and up to so much farther, from place to place), mm. */
const FOLD_MM = 1.5, FULL_MM = 24, WANDERS_MM = 8;
/** The nearer half loses this much more, mm, here and there twice that; and how far in an inner face is browned, against an outer one. */
const NEARER_MM = 0.35, INNER = 0.45;

/** A spot of such a page: how far along the fold, how far from it, how far from the nearest open side (rounded at the outer corners), and how much of the fire is there. */
function shutAt(o: OpenSides, x: number, y: number, seed: number): { a: number; f: number; d: number; fire: number } {
  const side = o.hinge === 'left' || o.hinge === 'right', F = side ? o.wide : o.high, A = side ? o.high : o.wide;
  const at = side ? y : x, a = o.turned ? A - at : at, f = o.hinge === 'left' ? x : o.hinge === 'right' ? o.wide - x : o.hinge === 'top' ? y : o.high - y;
  const out = F - f, end = Math.min(a, A - a);
  return { a, f, d: Math.min(out, end) - Math.max(0, 7 - Math.max(out, end)) * 0.45, fire: smooth(FOLD_MM, FULL_MM + WANDERS_MM * fbm(a / 11, 3.5, seed + 11), f) };
}

/**
 * How far every spot is from what has burnt away from the open sides before, mm; null: nothing has. So a second fire goes on from there. (A hole in the middle of a
 * page is no edge: it stays as it is.)
 */
function* burntBack({ sim, cellMm }: Singed, open: OpenSides): Generator<void, Float32Array | null> {
  const { w, h } = sim, n = w * h, far = new Float32Array(n).fill(1e3), gone = (k: number): boolean => !!sim.mat[0][k] && sim.f[0][k] < HOLE_F, todo: number[] = [];
  const add = (k: number): void => { if (far[k] && gone(k)) (far[k] = 0), todo.push(k); };
  for (let k = 0; k < n; k++) {
    const i = k % w, j = (k - i) / w;
    if ((i === 0 && open.hinge !== 'left') || (i === w - 1 && open.hinge !== 'right') || (j === 0 && open.hinge !== 'top') || (j === h - 1 && open.hinge !== 'bottom')) add(k);
    else if (i && j && i < w - 1 && j < h - 1 && [k - 1, k + 1, k - w, k + w].some((q) => !sim.mat[0][q])) add(k);
  }
  if (!todo.length) return null;
  yield;
  for (let q = 0; q < todo.length; q++) {
    const k = todo[q], i = k % w;
    if (i) add(k - 1);
    if (i < w - 1) add(k + 1);
    if (k >= w) add(k - w);
    if (k < n - w) add(k + w);
  }
  yield;
  const a = cellMm, b = 1.414 * cellMm, near = (k: number, i: number, up: number): void => {
    far[k] = Math.min(far[k], far[k - up] + a || 1e3, i ? far[k - up - 1] + b : 1e3, i < w - 1 ? far[k - up + 1] + b : 1e3);
  };
  for (let j = 0; j < h; j++) { for (let i = 0; i < w; i++) { const k = j * w + i; if (i) far[k] = Math.min(far[k], far[k - 1] + a); if (j) near(k, i, w); } }
  yield;
  for (let j = h - 1; j >= 0; j--) { for (let i = w - 1; i >= 0; i--) { const k = j * w + i; if (i < w - 1) far[k] = Math.min(far[k], far[k + 1] + a); if (j < h - 1) near(k, i, -w); } }
  return far.map((v) => v - cellMm / 2);
}

export const singeEdges = (g: Singed, skill: number, seed: number): void => finish(singeSteps(g, skill, seed));

type Singed = Pick<CardGrid, 'sim' | 'cellMm' | 'inMm' | 'out'>;
export function* singeSteps(g: Singed, skill: number, seed: number, open?: OpenSides): Generator<void, void> {
  const { sim, cellMm } = g;
  const { w, h } = sim;
  const wobble = 1 - skill; // 0 = God-like: the same all the way round
  // (click after click must not eat the card either: the same limit as the match)
  let spare = Math.floor((MOST - sim.cardGone()) * sim.cardCells());
  const back = open ? yield* burntBack(g, open) : null;
  for (let j = 0; j < h; j++) {
    if (j % 8 === 0) yield;
    for (let i = 0; i < w; i++) {
      let x = (i + 0.5) * cellMm, y = (j + 0.5) * cellMm;
      const shut = open && shutAt(open, x, y, seed);
      if (shut && shut.fire <= 0) continue;
      const dx = Math.min(x, w * cellMm - x), dy = Math.min(y, h * cellMm - y);
      // (rounded at the corners: paper catches there first)
      const k = j * w + i;
      let d = g.inMm ? g.inMm[k] : shut ? shut.d : Math.min(dx, dy) - Math.max(0, 7 - Math.max(dx, dy)) * 0.45;
      if (back) d = Math.min(d, back[k]);
      if (d > 22 || (g.inMm && !sim.mat[0][k])) continue;
      // (the noise goes by the shut card: the same on both halves, and on both faces of each)
      if (shut) (x = shut.f), (y = shut.a);
      const big = fbm(x / 17, y / 17, seed), small = fbm(x / 3.1, y / 3.1, seed + 3);
      let bite = 0.9 + 2.6 * wobble * (small - 0.3) + 24 * wobble * wobble * Math.max(0, big - 0.42) ** 1.2 + 2 * wobble * (1 - wobble) + 0.3 * skill * small;
      let reach = bite + 3.2 + 3.5 * wobble * fbm(x / 9, y / 9, seed + 5);
      if (shut) {
        // (what goes out grows small and then faint, so there is no line across where it ends)
        const brown = (reach - bite) * (open!.inner ? INNER : 1);
        bite = (bite + (open!.near ? NEARER_MM * (1 + 2 * Math.max(0, fbm(x / 7, y / 7, seed + 13) - 0.4)) : 0)) * shut.fire;
        reach = bite + brown * (0.25 + 0.75 * shut.fire);
      }
      let s = (1 - smooth(bite, reach, d)) * (0.8 + 0.35 * fbm(x / 5, y / 5, seed + 8) * (0.4 + wobble));
      if (shut) s *= smooth(0, 0.45, shut.fire);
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
