/**
 * Small round holes as scissors really leave them (CutParams.v 2): the blade stabs in the middle and takes the waste out with
 * a few straight snips, so a hole of a few mm is a many-cornered shape, never a circle. The better the hand, the more snips
 * and the more alike; a child runs one snip past its corner. God-like keeps the hole exact.
 *
 * Only holes that were MEANT round are snipped so: the ideal line decides, not what the hand made of it. Petals, hearts,
 * squares and the like keep their shape, and lettering has its own rules (TXT-16; the caller leaves letters out).
 */
import type { CutResult, Ring } from '../build/types';
import type { Vec2 } from '../model/types';
import { area, centroid, nestingDepths, signedArea } from '../geometry/polygon';
import { beyondHumanScale } from '../model/skill';
import { hashSeed, Rng } from '../util/random';

/** Holes up to this across (mm, of a circle of the same area) are snipped out; wider ones the hand cuts round. */
export const SNIP_HOLE_MAX_MM = 9;
/** A hole was meant round when its farthest point from the middle is at most this times as far as its nearest. */
export const ROUND_RATIO = 1.15;
/** Snips at Daycare, Kindergarten, Weekend crafter, Master paper artist. */
const SNIPS = [4, 5, 6, 8];
/** A new corner takes at most this share of the paper left between the hole and the next edge (both sides of it may). */
const ROOM = 0.45;

const farthest = (ring: Ring, c: Vec2): number => ring.reduce((m, q) => Math.max(m, Math.hypot(q[0] - c[0], q[1] - c[1])), 0);

/** Distance from p to the closed ring's edges. */
function nearest(ring: Ring, p: Vec2): number {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
    const t = l > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
    best = Math.min(best, Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]));
  }
  return best;
}

interface Hole {
  c: Vec2;
  r: number;
  round: boolean;
}

const holesOf = (rings: readonly Ring[]): Hole[] => {
  const depth = nestingDepths(rings as Ring[]);
  return rings.flatMap((ring, i) => {
    if (depth[i] % 2 !== 1) return [];
    const c = centroid(ring);
    return [{ c, r: Math.sqrt(area(ring) / Math.PI), round: farthest(ring, c) <= ROUND_RATIO * nearest(ring, c) }];
  });
};

/** The hole of `list` with its middle at this place (of several, one inside the other, the nearest in size). */
const at = (list: readonly Hole[], c: Vec2, r: number): Hole | undefined =>
  list.filter((h) => Math.hypot(h.c[0] - c[0], h.c[1] - c[1]) < 0.6 * Math.max(r, h.r)).sort((a, b) => Math.abs(a.r - r) - Math.abs(b.r - r))[0];

/**
 * `ideal` is the line the hand was to follow; `outline` the exact drawing, where the piece has one (the line may already have
 * rounded the corners of a small shape off, so a hole must be round in both).
 */
export function snipSmallHoles(res: CutResult, ideal: readonly Ring[], outline: readonly Ring[] | undefined, pxPerMm: number, seed: number, ladder: number): void {
  if (ladder >= 1 || !res.rings.length) return;
  const meant = holesOf(ideal);
  if (!meant.some((h) => h.round)) return;
  const drawn = outline?.length ? holesOf(outline) : [];
  const human = beyondHumanScale(ladder), before = res.rings, depth = nestingDepths(before);
  const level = Math.max(0, Math.min(3, Math.round(ladder * 4)));
  res.rings = before.map((ring, i) => {
    if (depth[i] % 2 !== 1) return ring;
    const a = area(ring), c = centroid(ring), r0 = Math.sqrt(a / Math.PI);
    if (2 * r0 > SNIP_HOLE_MAX_MM * pxPerMm) return ring;
    if (!at(meant, c, r0)?.round || at(drawn, c, r0)?.round === false) return ring;
    // the room there is: the nearest other edge (outline or hole) as seen from the middle
    let wall = Infinity;
    for (let j = 0; j < before.length; j++) if (j !== i) wall = Math.min(wall, nearest(before[j], c));
    const own = Math.min(farthest(ring, c), wall);
    const most = own + ROOM * (wall - own);
    const rng = new Rng(hashSeed(seed, 'snip-hole', i));
    const n = SNIPS[level], rough = (1 - Math.min(1, ladder / 0.75) * 0.75) * human;
    const R = Math.sqrt((2 * a) / (n * Math.sin((2 * Math.PI) / n))), turn = rng.range(0, 2 * Math.PI);
    const dir = signedArea(ring) < 0 ? -1 : 1;
    const out: Vec2[] = [];
    for (let j = 0; j < n; j++) {
      const th = turn + dir * ((2 * Math.PI) / n) * (j + rng.range(-0.35, 0.35) * rough);
      const r = Math.min(most, R * (1 + rng.range(-0.2, 0.2) * rough));
      out.push([c[0] + r * Math.cos(th), c[1] + r * Math.sin(th)]);
    }
    if (level <= 1) {
      const j = Math.floor(rng.float() * n), p = out[(j + n - 1) % n], q = out[j];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const past = Math.min(rng.range(0.3, 0.9) * pxPerMm, ROOM * (wall - Math.hypot(q[0] - c[0], q[1] - c[1])));
      if (past > 0) res.slits.push({ points: [q, [q[0] + ((q[0] - p[0]) / l) * past, q[1] + ((q[1] - p[1]) / l) * past]], widthPx: 0.06 * pxPerMm });
    }
    return out;
  });
}
