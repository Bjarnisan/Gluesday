/**
 * Paper glued on paper burns as one thicker sheet: where the fire went through both, the two edges nearly coincide. The upper sheet's hole is drawn
 * from the lower one's: a strip of 0 to 1.2 mm of the lower sheet shows, black, and here and there a spot of 2 to 3 mm; a God-like hand leaves both
 * edges the same. Worked out once, when the burn is written (burn/grid.ts), so holes burnt before keep theirs. No DOM.
 */
import { sdfFromCoverage } from '../geometry/edt';
import { fbm2D } from '../geometry/noise';
import { unevenness } from '../cut/eaten';
import { decodeBurn, encodeBurn, type BurnGrid, type BurnMap } from '../model/burn';
import { widened } from './rag';

/** A hole in both sheets counts from this much of the card burnt through under the upper one's hole, mm2. */
const THROUGH_MM2 = 8;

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

export interface Met {
  /** What the upper sheet's map says at a spot (canvas px), made to meet the card's hole. */
  piece(cx: number, cy: number, v: readonly [number, number, number]): readonly [number, number, number];
  /** How many of these cells are still paper. */
  left(cells: readonly number[], gone: (i: number) => boolean): number;
}

/** The fire's cells of one glued layer's holes that go on through the card, a few cells wider. Null: there are none that are new. */
export function throughCells(w: number, h: number, cellMm: number, cells: readonly number[], upper: (i: number) => boolean, lower: (i: number) => boolean, fresh: (i: number) => boolean): Uint8Array | null {
  const left = new Set(cells.filter(upper));
  const out = new Uint8Array(w * h);
  let any = false;
  for (const start of left) {
    const part = [start];
    left.delete(start);
    let through = 0, now = false;
    for (let n = 0; n < part.length; n++) {
      const i = part[n], x = i % w;
      if (lower(i)) through++;
      now ||= fresh(i);
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
        if (left.delete(j)) part.push(j);
    }
    if (!now || through * cellMm * cellMm < THROUGH_MM2) continue;
    any = true;
    for (const i of part) out[i] = 1;
  }
  return any ? widened(out, w, h, 3) : null;
}

/** Distance (mm) from any canvas spot to the card's hole, 0 inside it. Null: the card has no hole. */
export function holeFar(card: BurnMap, mmPerPx: number): ((cx: number, cy: number) => number) | null {
  const g = decodeBurn(card);
  const cov = Float32Array.from(g.gone, (v) => clamp((v / 255 - 0.38) * 4));
  if (!cov.some((v) => v > 0.5)) return null;
  const sdf = sdfFromCoverage(cov, g.w, g.h, 1), mm = g.cell * mmPerPx;
  const at = (i: number, j: number): number => Math.max(0, -sdf[Math.min(g.h - 1, Math.max(0, j)) * g.w + Math.min(g.w - 1, Math.max(0, i))]);
  return (cx, cy) => {
    const fx = (cx - g.x0) / g.cell - 0.5, fy = (cy - g.y0) / g.cell - 0.5, i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j;
    return ((at(i, j) * (1 - tx) + at(i + 1, j) * tx) * (1 - ty) + (at(i, j + 1) * (1 - tx) + at(i + 1, j + 1) * tx) * ty) * mm;
  };
}

export function meet(o: { w: number; cellPx: number; mmPerPx: number; skill: number; seed: number; near: Uint8Array; far: (cx: number, cy: number) => number }): Met {
  const { w, cellPx, mmPerPx, near, far } = o;
  const h = near.length / w;
  const cellAt = (cx: number, cy: number): number => Math.min(h - 1, Math.max(0, Math.floor(cy / cellPx))) * w + Math.min(w - 1, Math.max(0, Math.floor(cx / cellPx)));
  return {
    piece(cx, cy, v) {
      if (!near[cellAt(cx, cy)]) return v;
      const d = far(cx, cy), lip = lipMm(cx * mmPerPx, cy * mmPerPx, o.skill, o.seed);
      // (the edge is soft over a fifth of a mm; the sim's own brown goes: what shows round this edge is drawn from the edge, build/burnPiece.ts)
      const gone = clamp(0.5 + (lip + 0.12 - d) * 4), t = clamp((d - lip - 2) / 3);
      return [v[0] * t * t * (3 - 2 * t), gone, v[2]];
    },
    left: (cells, gone) =>
      cells.filter((i) => (near[i] ? far(((i % w) + 0.5) * cellPx, (Math.floor(i / w) + 0.5) * cellPx) > lipMm((((i % w) + 0.5) * cellPx) * mmPerPx, ((Math.floor(i / w) + 0.5) * cellPx) * mmPerPx, o.skill, o.seed) : !gone(i))).length,
  };
}

/** The card beside its hole is black where a glued sheet was met: the strip between the two edges. */
export function blackStrip(card: BurnMap, near: (cx: number, cy: number) => boolean, far: (cx: number, cy: number) => number, mmPerPx: number, skill: number, seed: number): BurnMap {
  const g: BurnGrid = decodeBurn(card);
  const scorch = g.scorch.slice();
  for (let j = 0; j < g.h; j++)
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
  return encodeBurn({ ...g, scorch });
}
