/**
 * A small round piece cut with scissors (CUT-237; pieces from drawV 9 on): a paw's toe, an eye, a dot of 2.5 to 7 mm. A hand does not cut
 * such a thing as a row of straight snips: it closes the blades a few times while the other hand turns the paper, and what comes off is a
 * round, a little uneven, with one flat place where the last snip meets the first. The snip tables (cut/snips.ts, cut/steered.ts) are
 * made for edges centimetres long, and left these as polygons of five to fourteen sides.
 *
 * From Weekend crafter on (above ladder .25, where the hand starts to steer): Daycare and Kindergarten keep their corners, God-like
 * needs no help (the line comes back exact). Rounds above MOST_MM are cut as before, and so are holes, stars and squares.
 */
import { resample, signedArea, type Ring } from '../geometry/polygon';
import type { CutResult } from '../build/types';
import type { Vec2 } from '../model/types';
import { hashSeed, Rng } from '../util/random';
import { at } from './handSnips';
import { STEER_FROM } from './steered';

/** The longest a round may be across and still be cut in one turn of the paper (mm). */
export const MOST_MM = 7;
/** How far a line may stand off the oval of the same area and spread and still be a round one (share of the radius). */
const OFF_OVAL = 0.06;
/** At Daycare, Kindergarten, Weekend crafter, Master paper artist, God-like: the unevenness (share of the radius)... */
const WAVE = [0.06, 0.06, 0.036, 0.016, 0];
/** ... how deep the flat where start and end meet goes (share of the radius: .05 gives soft corners of 18 degrees)... */
const FLAT = [0.08, 0.075, 0.05, 0.025, 0];
/** ... and by how much the first and last snip miss each other (mm). */
const MISS_MM = [0.15, 0.14, 0.08, 0.025, 0];
const POINTS = 96;

/** The oval of the same area and second moments, if the ring keeps close to it; its middle. Null: not a round. */
function roundMiddle(ring: Ring, pxPerMm: number): Vec2 | null {
  let a = 0, cx = 0, cy = 0, xx = 0, yy = 0, xy = 0;
  const [ox, oy] = ring[0];
  for (let i = 0; i < ring.length; i++) {
    const x0 = ring[i][0] - ox, y0 = ring[i][1] - oy, x1 = ring[(i + 1) % ring.length][0] - ox, y1 = ring[(i + 1) % ring.length][1] - oy;
    const c = x0 * y1 - x1 * y0;
    a += c;
    cx += (x0 + x1) * c;
    cy += (y0 + y1) * c;
    xx += (x0 * x0 + x0 * x1 + x1 * x1) * c;
    yy += (y0 * y0 + y0 * y1 + y1 * y1) * c;
    xy += (x0 * y1 + 2 * x0 * y0 + 2 * x1 * y1 + x1 * y0) * c;
  }
  a /= 2;
  if (!(a > 0)) return null; // (outlines only: a small hole is snipped out by itself, cut/snipHoles.ts)
  cx /= 6 * a;
  cy /= 6 * a;
  xx = xx / (12 * a) - cx * cx;
  yy = yy / (12 * a) - cy * cy;
  xy = xy / (24 * a) - cx * cy;
  const mid = (xx + yy) / 2, half = Math.hypot((xx - yy) / 2, xy), turn = 0.5 * Math.atan2(2 * xy, xx - yy);
  const A = 2 * Math.sqrt(mid + half), B = 2 * Math.sqrt(Math.max(0, mid - half));
  if (!(B > 0.4 * A) || 2 * A > MOST_MM * pxPerMm) return null;
  const cs = Math.cos(turn), sn = Math.sin(turn);
  for (const [px, py] of ring) {
    const x = px - ox - cx, y = py - oy - cy;
    if (Math.abs(Math.hypot((x * cs + y * sn) / A, (y * cs - x * sn) / B) - 1) > OFF_OVAL) return null;
  }
  return [cx + ox, cy + oy];
}

/** The planned line of a small round as the hand cuts it. */
function cutRound(line: Ring, c: Vec2, pxPerMm: number, ladder: number, rough: number, close: boolean, seed: number): Ring {
  const rng = new Rng(seed), share = (close ? 0.5 : 1) * (0.85 + rough);
  const pts = resample(line, resampleStep(line), true);
  // waves of two, three and five to a turn: long ones most
  const waves = [[2, 0.6], [3, 0.55], [5, 0.3]].map(([k, w]) => ({ k, w: w * at(WAVE, ladder) * share * rng.range(0.6, 1.4), p: rng.range(0, 2 * Math.PI) }));
  const start = rng.range(0, 2 * Math.PI), depth = at(FLAT, ladder) * share * rng.range(0.7, 1.25);
  const miss = at(MISS_MM, ladder) * share * pxPerMm * rng.range(0.5, 1.3) * (rng.chance(0.65) ? 1 : -1), run = rng.range(0.7, 1.3);
  const half = Math.acos(1 - Math.min(0.5, depth)); // (the flat's half-width, as an angle)
  const out: Ring = pts.map(([x, y]) => {
    const dx = x - c[0], dy = y - c[1], r = Math.hypot(dx, dy) || 1, th = Math.atan2(dy, dx);
    let f = 1;
    for (const w of waves) f += w.w * Math.cos(w.k * th + w.p);
    // the last snip comes in beside where the first began, at the end of the flat, and runs back into the line
    const after = (((th - start - half) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    // (it comes in over a few degrees, and never by more than a twentieth of the round: a square step would be a corner of its own)
    if (after < run) f += Math.max(-0.045, Math.min(0.045, miss / r)) * Math.min(1, after / 0.4) * (1 - after / run) ** 1.6;
    return [c[0] + dx * f, c[1] + dy * f];
  });
  // the flat: what stands past a straight blade is off
  const ux = Math.cos(start), uy = Math.sin(start);
  let far = 0, sum = 0;
  for (const [x, y] of out) {
    far = Math.max(far, (x - c[0]) * ux + (y - c[1]) * uy);
    sum += Math.hypot(x - c[0], y - c[1]);
  }
  const blade = far - (depth * sum) / out.length;
  return out.map(([x, y]) => {
    const along = (x - c[0]) * ux + (y - c[1]) * uy;
    if (along <= blade) return [x, y];
    return [x - ux * (along - blade), y - uy * (along - blade)];
  });
}

const resampleStep = (ring: Ring): number => {
  let around = 0;
  for (let i = 0; i < ring.length; i++) around += Math.hypot(ring[(i + 1) % ring.length][0] - ring[i][0], ring[(i + 1) % ring.length][1] - ring[i][1]);
  return around / POINTS;
};

/** Swaps the outline of every small round piece in the result for the round cut of its planned line. */
export function cutSmallRounds(res: CutResult, lines: Ring[], o: { pxPerMm: number; ladder: number; rough: number; close: boolean; seed: number }): void {
  if (!(o.ladder > STEER_FROM && o.ladder < 1)) return;
  lines.forEach((line, n) => {
    if (line.length < 8) return;
    const c = roundMiddle(line, o.pxPerMm);
    if (!c) return;
    let best = -1, area = 0;
    for (let i = 0; i < res.rings.length; i++) {
      const r = res.rings[i], a = signedArea(r);
      if (a <= area) continue;
      const mx = r.reduce((s, p) => s + p[0], 0) / r.length, my = r.reduce((s, p) => s + p[1], 0) / r.length;
      if (Math.hypot(mx - c[0], my - c[1]) > MOST_MM * o.pxPerMm / 2) continue;
      best = i;
      area = a;
    }
    if (best < 0) return;
    res.rings[best] = cutRound(line, c, o.pxPerMm, o.ladder, o.rough, o.close, hashSeed(o.seed, n, 'small-round'));
    // what hung on the edge that is gone goes with it
    const near = (p: Vec2): boolean => Math.hypot(p[0] - c[0], p[1] - c[1]) < (MOST_MM / 2 + 1) * o.pxPerMm;
    res.slits = res.slits.filter((s) => !near(s.points[0]));
    res.flaps = res.flaps.filter((f) => !f.some(near));
  });
}
