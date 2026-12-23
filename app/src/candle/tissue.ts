/**
 * The scrap of tissue paper behind a window: cut a little larger than the hole, following its shape, by whoever makes the card.
 * Nobody cuts a scrap that ends up behind the card as carefully as the hole itself, so the line keeps its distance only
 * roughly (5 to 10 mm); then the app's own scissors follow it. They slip, a small child's by several mm: whoever sees the cut run far out into
 * the sheet, or up to the hole, turns back in time (`watched`). God-like keeps an even margin. Pure.
 */
import type { Raster } from '../build/types';
import { cutPiece } from '../cut';
import { bounds, pointInRings, rasterizeCoverage, rdp, type Ring } from '../geometry';
import { noise1D } from '../geometry/noise';
import { beyondHumanScale } from '../model/skill';
import { offsetOuter } from '../model/sticker';
import type { PieceLook, Vec2 } from '../model/types';
import { hashSeed } from '../util/random';

/** The margin past the hole, mm. */
export const TISSUE_MIN_MM = 5;
export const TISSUE_MAX_MM = 10;
const NEAT_MM = 6.5;
/** A scrap that runs further out than this past any side of the hole is drawn in: from EASE_MM on ever more, so that it never gets past REACH_MM. */
const REACH_MM = TISSUE_MAX_MM + 1.4;
const EASE_MM = 9.5;
/** Closer to the hole than the first, its edge could show once the scrap is laid a little askew: such a place is cut at the second. */
const TOO_CLOSE_MM = 2.5;
const CLOSE_MM = 3;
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
  return watched(out.length ? out : base, hole);
}

/** The scrap as it is when it keeps to its bounds; else with only the places that do not moved. */
function watched(scrap: Ring[], hole: readonly Ring[]): Ring[] {
  const a = bounds(scrap), b = bounds(hole);
  const far = Math.max(b.minX - a.minX, b.minY - a.minY, a.maxX - b.maxX, a.maxY - b.maxY) > REACH_MM;
  const room = REACH_MM - EASE_MM;
  let moved = false;
  const out = scrap.map((r) => r.map((p) => {
    const { x, y, d } = nearestOn(hole, p), over = pointInRings(p[0], p[1], hole);
    const to = over || d < TOO_CLOSE_MM ? CLOSE_MM : far && d > EASE_MM ? EASE_MM + room * (1 - Math.exp((EASE_MM - d) / room)) : d;
    if (to === d && !over) return p;
    moved = true;
    const f = (over ? -to : to) / (d || 1);
    return [x + (p[0] - x) * f, y + (p[1] - y) * f] as Vec2;
  }));
  return moved ? out : scrap;
}

/** The place on the outline of the hole that is nearest to a point. */
function nearestOn(hole: readonly Ring[], [px, py]: Vec2): { x: number; y: number; d: number } {
  let x = px, y = py, best = Infinity;
  for (const r of hole) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
    const t = l > 0 ? Math.min(1, Math.max(0, ((px - a[0]) * dx + (py - a[1]) * dy) / l)) : 0;
    const qx = a[0] + t * dx, qy = a[1] + t * dy, q = (px - qx) ** 2 + (py - qy) ** 2;
    if (q < best) { best = q; x = qx; y = qy; }
  }
  return { x, y, d: Math.sqrt(best) };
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
