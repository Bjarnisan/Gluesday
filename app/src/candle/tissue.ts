/**
 * The scrap of tissue paper behind a window: cut a little larger than the hole, following its shape, by whoever makes the card.
 * Nobody cuts a scrap that ends up behind the card as carefully as the hole itself, so the line keeps its distance only
 * roughly (5 to 10 mm); then the app's own scissors follow it. God-like keeps an even margin. Pure.
 */
import type { Raster } from '../build/types';
import { cutPiece } from '../cut';
import { bounds, rasterizeCoverage, rdp, type Ring } from '../geometry';
import { noise1D } from '../geometry/noise';
import { beyondHumanScale } from '../model/skill';
import { offsetOuter } from '../model/sticker';
import type { PieceLook, Vec2 } from '../model/types';
import { hashSeed } from '../util/random';

/** The margin past the hole, mm. */
export const TISSUE_MIN_MM = 5;
export const TISSUE_MAX_MM = 10;
const NEAT_MM = 6.5;
/** Mask px per mm: the scissors work in mm, this only has to carry the shape. */
const PX = 5;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** `hole`: the window's outline in mm. `skill`: the card's (0 Daycare .. 1 God-like). The scrap in the same mm (it may be more than one, for a window in parts). */
export function tissueRings(hole: readonly Ring[], look: PieceLook, skill: number, seed: number): Ring[] {
  const human = beyondHumanScale(skill); // 0 for God-like
  const rough = human * lerp(1, 0.35, Math.min(1, skill / 0.75));
  const base = offsetOuter(hole, NEAT_MM);
  const out: Ring[] = [];
  base.forEach((ring, n) => {
    const s = hashSeed(seed, 'tissue', n);
    // the line in the head: fewer turns than the hole has, now nearer, now further away
    const turns = rdp(ring, lerp(0.05, 1.6, rough));
    const pts: Vec2[] = [];
    let at = 0;
    for (let i = 0; i < turns.length; i++) {
      const a = turns[i], b = turns[(i + 1) % turns.length], p = turns[(i + turns.length - 1) % turns.length];
      const dx = b[0] - p[0], dy = b[1] - p[1], len = Math.hypot(dx, dy) || 1;
      const off = rough * lerp(TISSUE_MIN_MM - NEAT_MM + 0.8, TISSUE_MAX_MM - NEAT_MM - 0.8, 0.5 + 0.5 * noise1D(at / 14, s));
      // (rings run with a positive area: outwards is to the right of the way)
      pts.push([a[0] + (dy / len) * off, a[1] - (dx / len) * off]);
      at += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    if (pts.length < 3) return;
    out.push(...scissors(pts, look, skill, s));
  });
  return out.length ? out : base;
}

function scissors(ring: Ring, look: PieceLook, skill: number, seed: number): Ring[] {
  const b = bounds([ring]);
  const pad = 4;
  const x0 = b.minX - pad, y0 = b.minY - pad;
  const w = Math.ceil((b.maxX - b.minX + 2 * pad) * PX), h = Math.ceil((b.maxY - b.minY + 2 * pad) * PX);
  const outline: Ring = ring.map(([x, y]) => [(x - x0) * PX, (y - y0) * PX] as Vec2);
  const cov = rasterizeCoverage([outline], w, h);
  const mask: Raster = { width: w, height: h, data: Uint8Array.from(cov, (v) => Math.round(v * 255)) };
  const cut = cutPiece({
    key: 'tissue', mask, outline: [outline], originX: 0, originY: 0, fill: { kind: 'color', color: '#ffffff' }, elevationMm: 0, marginMm: 0, seed,
    look: { ...look, paper: { ...look.paper, type: 'tissue', thicknessMm: undefined }, cut: { ...look.cut, skill, tool: 'scissors', punched: undefined, marginMm: 0, seed } },
  }, PX);
  return cut.rings.filter((r) => r.length >= 3).map((r) => r.map(([x, y]) => [x / PX + x0, y / PX + y0] as Vec2));
}
