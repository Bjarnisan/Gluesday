/**
 * Paper glued on the card burns with it as one thicker sheet: it has a hole only where the card under it has one, and the two edges nearly coincide,
 * a strip of 0 to 1.2 mm of the card showing, black, here and there a spot of 2 to 3 mm; a God-like hand leaves both edges the same. The same rule
 * draws the fire while it burns (burn/view.ts) and writes the hole (burn/grid.ts), so nothing of a piece comes back when the flame goes out. It holds
 * for what burns from now on: a map keeps what it had (burn/grid.ts mapOf). No DOM.
 */
import { sdfFromCoverageSteps } from '../geometry/edt';
import { fbm2D } from '../geometry/noise';
import { unevenness } from '../cut/eaten';
import { decodeBurn, encodeBurn, keepDecoded, type BurnGrid, type BurnMap } from '../model/burn';
import { finish } from '../util/steps';

const clamp = (v: number): number => Math.min(1, Math.max(0, v));

/** How much of the lower sheet shows past the upper one's edge at a spot (mm on the card), mm. */
export function lipMm(x: number, y: number, skill: number, seed: number): number {
  const u = unevenness(skill);
  if (u <= 0) return 0;
  const n = (s: number, wave: number): number => clamp(0.5 + 0.65 * fbm2D(x, y, seed + s, wave, 2));
  const usual = Math.min(1.2, Math.max(0, n(0, 5) - 0.3) * 2.2 * u + Math.max(0, n(1, 1) - 0.5) * 0.5 * u);
  // (now and then the upper sheet went back further)
  return usual + clamp((n(2, 9) - 0.8) * 9) * 1.5 * Math.min(1.2, u);
}

/** As brown as the upper sheet gets from a heat that did not open the card under it: a darker, browner shade of its colour. */
const BROWNED = 0.42;
/**
 * How brown the upper sheet is: as the card under it, and a little more from the flame on itself; full near the card's hole (`farMm`), and only a
 * third of it away from one, or the brown is a wide soft halo. It only ever rises: the card gets no less brown and its hole no farther off.
 */
export const joinedScorch = (card: number, own: number, farMm: number): number => Math.max(card, Math.min(own, BROWNED)) * (0.35 + 0.65 * clamp((3.5 - farMm) / 2.5));
/** Is the upper sheet gone at a spot this far (mm) from the card's hole? The edge is soft over a quarter of a mm. */
export const joinedGone = (farMm: number, lip: number): number => clamp(0.5 + (lip + 0.12 - farMm) * 4);

/** Distance (mm) from any canvas spot to the card's hole, 0 inside it. Null: the card has no hole. */
export const holeFar = (card: BurnMap, mmPerPx: number): ((cx: number, cy: number) => number) | null => finish(holeFarSteps(card, mmPerPx));
export function* holeFarSteps(card: BurnMap, mmPerPx: number): Generator<void, ((cx: number, cy: number) => number) | null> {
  const g = decodeBurn(card);
  const cov = Float32Array.from(g.gone, (v) => clamp((v / 255 - 0.38) * 4));
  if (!cov.some((v) => v > 0.5)) return null;
  const sdf = yield* sdfFromCoverageSteps(cov, g.w, g.h, 1), mm = g.cell * mmPerPx;
  const at = (i: number, j: number): number => Math.max(0, -sdf[Math.min(g.h - 1, Math.max(0, j)) * g.w + Math.min(g.w - 1, Math.max(0, i))]);
  return (cx, cy) => {
    const fx = (cx - g.x0) / g.cell - 0.5, fy = (cy - g.y0) / g.cell - 0.5, i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j;
    return ((at(i, j) * (1 - tx) + at(i + 1, j) * tx) * (1 - ty) + (at(i, j + 1) * (1 - tx) + at(i + 1, j + 1) * tx) * ty) * mm;
  };
}

/** The card beside its hole is black where a glued sheet was met: the strip between the two edges. */
export const blackStrip = (card: BurnMap, near: (cx: number, cy: number) => boolean, far: (cx: number, cy: number) => number, mmPerPx: number, skill: number, seed: number): BurnMap => finish(blackStripSteps(card, near, far, mmPerPx, skill, seed));
export function* blackStripSteps(card: BurnMap, near: (cx: number, cy: number) => boolean, far: (cx: number, cy: number) => number, mmPerPx: number, skill: number, seed: number): Generator<void, BurnMap> {
  const g: BurnGrid = decodeBurn(card);
  const scorch = g.scorch.slice();
  for (let j = 0; j < g.h; j++) {
    if (j % 8 === 0) yield;
    for (let i = 0; i < g.w; i++) {
      const cx = g.x0 + (i + 0.5) * g.cell, cy = g.y0 + (j + 0.5) * g.cell;
      if (!near(cx, cy)) continue;
      const d = far(cx, cy);
      if (d > 4) continue;
      const lip = lipMm(cx * mmPerPx, cy * mmPerPx, skill, seed);
      // (black where it shows; dark brown behind, under the upper sheet's edge)
      const want = d <= lip + 0.3 ? 245 : d <= lip + 0.9 ? 212 : 0;
      if (want > scorch[j * g.w + i]) scorch[j * g.w + i] = want;
    }
  }
  yield;
  const to = { ...g, scorch }, map = encodeBurn(to);
  keepDecoded(map, to);
  return map;
}
