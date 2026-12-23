/**
 * Windows (model/candle.ts) as real holes: the card and every piece under the window end at its outline, with a cut wall, and the table or a
 * scrap of tissue paper is seen through it. The live pictures have them painted over the finished card (candle/pass.ts); a photo is
 * traced once, so they have to be there. World millimetres, y up.
 */
import { effectiveDefault } from '../../state/pieceDefaults';
import { taskSkill } from '../../model/skillTasks';
import { tissueRings } from '../../candle/tissue';
import { marchingSquares } from '../../geometry/contour';
import { sdfFromCoverage } from '../../geometry/edt';
import { fbm2D } from '../../geometry/noise';
import { bounds, nestingDepths, orient, pointInRings, segmentIntersection, type Ring } from '../../geometry/polygon';
import { rasterizeCoverage } from '../../geometry/raster';
import type { Project } from '../../model/types';
import type { Hole, Opening } from '../../three/scene3d/photo';
import { hashSeed, Rng } from '../../util/random';

/** Samples per mm: of the distance to an outline, and of an outline that a hole breaks open (its corners are rounded by less than that). */
const NEAR_PX = 4, CUT_PX = 10;
/** No more samples than this, whatever the size. */
const MOST = 5e6;
/** Distances are told this far out, mm. */
const FAR_MM = 8;

/** Does the hole lie in the paper with all of its outline? */
function within(hole: readonly Ring[], paper: readonly Ring[]): boolean {
  for (const h of hole) for (const [x, y] of h) if (!pointInRings(x, y, paper)) return false;
  for (const r of paper) for (const [x, y] of r) if (pointInRings(x, y, hole)) return false;
  for (const h of hole) {
    const b = bounds([h]);
    for (const r of paper) for (let i = 0; i < r.length; i++) {
      const p = r[i], q = r[(i + 1) % r.length];
      if (Math.max(p[0], q[0]) < b.minX || Math.min(p[0], q[0]) > b.maxX || Math.max(p[1], q[1]) < b.minY || Math.min(p[1], q[1]) > b.maxY) continue;
      for (let k = 0; k < h.length; k++) if (segmentIntersection(p, q, h[k], h[(k + 1) % h.length])) return false;
    }
  }
  return true;
}

/** The hole runs over the paper's edge: what is left, as new outlines. */
function broken(hole: readonly Ring[], paper: readonly Ring[]): Ring[] {
  const b = bounds(paper), k = Math.min(CUT_PX, Math.sqrt(MOST / Math.max(1, (b.maxX - b.minX + 1) * (b.maxY - b.minY + 1))));
  const x0 = b.minX - 2 / k, y0 = b.minY - 2 / k, w = Math.ceil((b.maxX - x0) * k) + 2, h = Math.ceil((b.maxY - y0) * k) + 2;
  const px = (rings: readonly Ring[]): Ring[] => rings.map((r) => r.map(([x, y]) => [(x - x0) * k, (y - y0) * k]));
  const left = rasterizeCoverage(px(paper), w, h), gone = rasterizeCoverage(px(hole), w, h);
  for (let i = 0; i < left.length; i++) left[i] = Math.min(left[i], 1 - gone[i]);
  return marchingSquares(left, w, h, 0.5, { minVertices: 4 }).map((r) => r.map(([x, y]) => [x / k + x0, y / k + y0]));
}

/** Distance to the outlines, mm, + outside them. The field is made when it is first asked. */
function distanceTo(rings: readonly Ring[]): (X: number, Y: number) => number {
  if (!rings.length) return () => FAR_MM;
  const b = bounds(rings), x0 = b.minX - FAR_MM, y0 = b.minY - FAR_MM, W = b.maxX - b.minX + 2 * FAR_MM, H = b.maxY - b.minY + 2 * FAR_MM;
  const n = Math.min(NEAR_PX, Math.sqrt(MOST / (W * H)));
  let near: { d: Float32Array; w: number; h: number } | null = null;
  return (X, Y) => {
    if (X < x0 || Y < y0 || X > x0 + W || Y > y0 + H) return FAR_MM;
    if (!near) {
      const w = Math.ceil(W * n) + 2, h = Math.ceil(H * n) + 2;
      near = { d: sdfFromCoverage(rasterizeCoverage(rings.map((r) => r.map(([x, y]) => [(x - x0) * n, (y - y0) * n])), w, h), w, h), w, h };
    }
    const { d, w, h } = near, fx = Math.min(w - 1.001, Math.max(0, (X - x0) * n - 0.5)), fy = Math.min(h - 1.001, Math.max(0, (Y - y0) * n - 0.5));
    const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, k = j * w + i;
    return Math.min(FAR_MM, -((d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + w] * (1 - u) + d[k + w + 1] * u) * v) / n);
  };
}

/** The scrap behind it: cut and laid as candle/pass.ts scrap() does, from the same seeds. */
function scrapOf(o: Opening, project: Project): Ring[] {
  if (!o.tissue || !o.look) return [];
  const skill = effectiveDefault(project, 'skill'), seed = hashSeed(o.seed, 'tissue');
  const rings = tissueRings(o.rings.map((r) => r.map(([x, y]) => [x, -y])), o.look, skill, seed);
  if (!rings.length) return [];
  const b = bounds(rings), cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  const most = 2.5 / (0.5 * Math.hypot(b.maxX - b.minX + 1, b.maxY - b.minY + 1)), sd = taskSkill(skill, 'place.piece').measures.rotSdDeg.value;
  const turn = Math.min(most, Math.max(-most, (new Rng(seed).float() * 2 - 1) * 1.5 * sd * (Math.PI / 180))), c = Math.cos(turn), s = Math.sin(turn);
  return rings.map((r) => r.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, -(cy + (x - cx) * s + (y - cy) * c)]));
}

export function holeOf(o: Opening, project: Project): Hole {
  // (what stood free inside the hole has fallen out)
  const all = o.rings.filter((r) => r.length > 2), depth = nestingDepths(all), rings = all.filter((_, i) => depth[i] === 0).map((r) => orient([...r], true));
  const b = bounds(rings), outside = distanceTo(rings), scrap = scrapOf({ ...o, rings }, project), seed = hashSeed(o.seed, 'tissue-lies');
  return {
    ...o, rings, outside, scrap: scrap.length ? { rings: scrap, outside: distanceTo(scrap), z: (X, Y) => {
      // (tissue is never quite flat: where the card does not press on it, long soft creases)
      const d = -outside(X, Y);
      return d <= 0 ? 0 : Math.min(1, d / 3) * 0.16 * Math.max(0, 0.4 + fbm2D(X, Y, seed, 13, 2));
    } } : null,
    key: String(hashSeed(o.at, o.tissue ?? '', ...rings.flat(2), ...scrap.flat(2))),
    cut(paper) {
      if (!rings.length || !paper.length) return null;
      const p = bounds(paper);
      if (p.maxX <= b.minX || p.minX >= b.maxX || p.maxY <= b.minY || p.minY >= b.maxY) return null;
      return within(rings, paper) ? [...paper, ...rings.map((r) => orient([...r], false))] : broken(rings, paper);
    },
  };
}
