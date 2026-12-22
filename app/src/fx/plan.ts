/**
 * The whole course of one leaving piece as plain data (DOC-140, 141, 164, 173, 178, 183): where it is torn, which parts
 * there are, when each is free and where it comes to rest. Pure: the painter (overlay/paint.ts) only draws a plan at a
 * moment, so a delete can be played forwards, backwards or not at all, and the desk hears the same story.
 */
import { convexHull, marchingSquares, rasterizeCoverage, rdp } from '../geometry';
import type { ID, PaperTypeId } from '../model/types';
import { hashSeed, mulberry32 } from '../util/random';
import { crumpleMesh, type CrumpleMesh } from './crumple';
import type { DeskPiece } from './events';
import { paperFx, type PaperFx } from './paperFx';
import { CLEAR_MM, restOf, type Rest } from './rest';
import { areaSamples, crackSteps, FAR_MM, inRings, ringBounds, ripToShare, sidePolygon, type CrackStep } from './rip';
import { fitTimeline, timelineFor, type Timeline } from './timing';
import { clamp, type Corner, type FxKind, type Outcome, type Pt } from './types';

/** One side of a tear. */
export interface Side {
  path: Pt[];
  left: boolean;
}
export interface PartPlan {
  /** Which sides of which tears this part is (none = the whole piece). */
  sides: Side[];
  /** Card mm. */
  outline: Pt[][];
  centre: Pt;
  radiusMm: number;
  rest: Rest;
  mesh: CrumpleMesh | null;
}
export interface PiecePlan {
  id: string;
  layerId: ID;
  kind: FxKind;
  outcome: Outcome;
  paper: PaperFx;
  rings: Pt[][];
  centre: Pt;
  areaMm2: number;
  diagMm: number;
  time: Timeline;
  /** Where it is taken hold of, and the way it is pulled (radians). */
  start: Pt;
  pull: number;
  /** The tear at the card (removal 'rip') or in the hand (disposal 'tear-up'), its length and how the crack runs. */
  tear: { path: Pt[]; lengthMm: number; crack: CrackStep[]; fromMs: number; toMs: number } | null;
  /** What stays glued to the card. */
  scrap: { sides: Side[]; outline: Pt[][]; centre: Pt; radiusMm: number } | null;
  parts: PartPlan[];
  /** A short tear into the piece (a small rip that leaves it whole): from its edge to the tip, card mm. */
  nick: Pt[] | null;
}

export interface PlanArgs {
  id: string;
  layerId: ID;
  kind: FxKind;
  outcome: Outcome;
  paper: PaperTypeId;
  /** Cut outline on the card, mm. */
  rings: Pt[][];
  /** Turn of the piece on the card, radians (its own box is square to this). */
  rotation: number;
  /** Grain on the card, radians. */
  grainAngle: number;
  card: { wMm: number; hMm: number };
  /** The longest this piece may take, ms. */
  maxMs?: number;
  /** Where the desk has put its scraps of this piece (absent, or too few: the plan's own places). */
  lies?: Rest[];
}

/** A corner of the piece's own (turned) box. */
export function cornerPoint(rings: readonly (readonly Pt[])[], rotation: number, corner: Corner): Pt {
  const c = Math.cos(rotation), s = Math.sin(rotation);
  const b = ringBounds(rings.map((r) => r.map(([x, y]): Pt => [x * c + y * s, -x * s + y * c])));
  const u = corner === 0 || corner === 3 ? b.x0 : b.x1, v = corner < 2 ? b.y0 : b.y1;
  return [u * c - v * s, u * s + v * c];
}

/** The outline of the part of `rings` on the given sides (a traced grid: any outline, any tear). */
export function clipOutline(rings: Pt[][], sides: readonly Side[]): Pt[][] {
  if (!sides.length) return rings;
  const b = ringBounds(rings);
  const cell = Math.max(0.12, Math.max(b.x1 - b.x0, b.y1 - b.y0) / 180);
  const x0 = b.x0 - 2 * cell, y0 = b.y0 - 2 * cell;
  const w = Math.ceil((b.x1 - b.x0) / cell) + 4, h = Math.ceil((b.y1 - b.y0) / cell) + 4;
  const local = (r: Pt[]): Pt[] => r.map(([x, y]) => [(x - x0) / cell, (y - y0) / cell]);
  const cov = rasterizeCoverage(rings.map(local), w, h);
  for (const s of sides) {
    const c2 = rasterizeCoverage([local(sidePolygon(s.path, 4 * (w + h) * cell, s.left))], w, h);
    for (let i = 0; i < cov.length; i++) cov[i] = Math.min(cov[i], c2[i]);
  }
  return marchingSquares(cov, w, h, 0.5)
    .map((r) => rdp(r, 0.4).map(([x, y]): Pt => [x0 + x * cell, y0 + y * cell]))
    .filter((r) => r.length > 2);
}

const centreOf = (rings: Pt[][]): { at: Pt; share: number } => {
  const pts = areaSamples(rings, 24);
  const b = ringBounds(rings);
  if (!pts.length) return { at: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], share: 1 };
  return { at: [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length], share: pts.length / 576 };
};
const radiusAround = (rings: Pt[][], c: Pt): number => Math.max(0.5, ...rings.flatMap((r) => r.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))));

/** Cut outlines come with thousands of points; a plan needs none finer than this, mm. */
const FINE_MM = 0.06;
export const thinRings = (rings: Pt[][]): Pt[][] => rings.map((r) => (r.length > 60 ? rdp(r, FINE_MM) : r) as Pt[]);

export function planPiece(args: PlanArgs): PiecePlan {
  const a = { ...args, rings: thinRings(args.rings) };
  const o = a.outcome;
  const paper = paperFx(a.paper);
  const b = ringBounds(a.rings);
  const w = b.x1 - b.x0, h = b.y1 - b.y0;
  const diagMm = Math.hypot(w, h);
  const { at: centre, share } = centreOf(a.rings);
  const areaMm2 = Math.max(1, w * h * share);
  const time = fitTimeline(timelineFor(o, diagMm, a.kind), a.maxMs ?? Infinity);
  const rng = mulberry32(hashSeed(o.seed, 'plan'));
  const start = cornerPoint(a.rings, a.rotation, o.corner);
  const pull = Math.atan2(centre[1] - start[1], centre[0] - start[0]) + (rng() - 0.5) * 0.35;

  const tearAt = (rings: Pt[][], from: Pt, part: number, seed: number): Pt[] => ripToShare({ rings, from, share: part, grainAngle: a.grainAngle, paper, seed });
  const halves = (path: Pt[]): [Side, Side] => [{ path, left: true }, { path, left: false }];
  let sets: Side[][] = [[]];
  let tear: PiecePlan['tear'] = null;
  let scrap: PiecePlan['scrap'] = null;
  const uShare = 0.36 + 0.28 * rng();
  const inHalf = o.removal === 'rip' && o.parts > 1;
  const nick = o.removal === 'rip' && !inHalf && !o.scrap ? nickOf(a.rings, a.rotation, o.corner, start, centre, o.seed) : null;
  if (inHalf || (o.removal === 'rip' && o.scrap > 0) || o.disposal === 'tear-up') {
    // (a piece torn in half tears across its long side, as it lies on the desk afterwards)
    const path = tearAt(a.rings, inHalf ? longEnd(a.rings, a.rotation, start) : start, o.scrap > 0 ? o.scrap : uShare, o.seed);
    const [L, R] = halves(path);
    const inside = path.filter((p) => inRings(a.rings, p[0], p[1])).length;
    const step = path.length > 1 ? Math.hypot(path[path.length >> 1][0] - path[(path.length >> 1) - 1][0], path[path.length >> 1][1] - path[(path.length >> 1) - 1][1]) : 1;
    const lengthMm = clamp(inside * step, 2, 2 * diagMm);
    const [fromMs, toMs] = o.removal === 'rip' ? [0, time.removeMs] : [time.removeMs, time.removeMs + (time.totalMs - time.removeMs) * 0.42];
    tear = { path, lengthMm, crack: crackSteps({ lengthMm, ms: toMs - fromMs, tempo: o.tempo, seed: o.seed }), fromMs, toMs };
    if (o.scrap > 0) {
      const outline = clipOutline(a.rings, [L]);
      const c = centreOf(outline).at;
      scrap = { sides: [L], outline, centre: c, radiusMm: radiusAround(outline, c) };
      sets = [[R]];
    } else sets = [[R], [L]];
    // more parts: tear the largest again, across
    let want = o.parts;
    for (let k = 0; sets.length < want && k < sets.length; k++) {
      const base = clipOutline(a.rings, sets[k]);
      if (!base.length) { want--; continue; }
      const b2 = ringBounds(base);
      const chord = Math.atan2(path[path.length - 1][1] - path[0][1], path[path.length - 1][0] - path[0][0]);
      const c2: Pt = [(b2.x0 + b2.x1) / 2 - Math.cos(chord) * diagMm, (b2.y0 + b2.y1) / 2 - Math.sin(chord) * diagMm];
      const p2 = tearAt(base, c2, 0.4 + 0.2 * rng(), hashSeed(o.seed, 'again', k));
      const [L2, R2] = halves(p2);
      sets.splice(k, 1, [...sets[k], R2], [...sets[k], L2]);
      k++;
    }
  }
  const balls = o.disposal === 'crumple' || o.disposal === 'wad';
  const parts = sets
    .map((sides, i): PartPlan | null => {
      const outline = clipOutline(a.rings, sides);
      if (!outline.length) return null;
      const c = centreOf(outline);
      const pb = ringBounds(outline);
      const pw = pb.x1 - pb.x0, ph = pb.y1 - pb.y0;
      const mesh = balls ? crumpleMesh({ wMm: pw, hMm: ph, areaMm2: Math.max(1, pw * ph * c.share), paper: a.paper, grainAngle: a.grainAngle, seed: i ? hashSeed(o.seed, i) : o.seed, tempo: o.tempo }) : null;
      // (a mesh is centred on the box, not on the weight)
      const at: Pt = mesh ? [(pb.x0 + pb.x1) / 2, (pb.y0 + pb.y1) / 2] : c.at;
      const radiusMm = mesh ? mesh.ballMm / 2 : radiusAround(outline, at);
      return { sides, outline, centre: at, radiusMm, rest: restOf(o, at, radiusMm, a.card, i), mesh };
    })
    .filter((p): p is PartPlan => !!p);
  // the two halves land beside each other
  if (inHalf && parts.length > 1) parts[1].rest = besideRest(parts[0], parts[1], a.card);
  const lies = a.lies;
  if (lies && lies.length >= parts.length) parts.forEach((p, i) => (p.rest = lies[i]));
  return { id: a.id, layerId: a.layerId, kind: a.kind, outcome: o, paper, rings: a.rings, centre, areaMm2, diagMm, time, start, pull, tear, scrap, parts, nick };
}

/** The middle of the end of the piece nearest the corner that is pulled, along its longer side. */
function longEnd(rings: Pt[][], rotation: number, from: Pt): Pt {
  const [a, b, c, d] = ([0, 1, 2, 3] as const).map((k) => cornerPoint(rings, rotation, k));
  const mid = (p: Pt, q: Pt): Pt => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const wide = Math.hypot(b[0] - a[0], b[1] - a[1]) >= Math.hypot(d[0] - a[0], d[1] - a[1]);
  const ends = wide ? [mid(a, d), mid(b, c)] : [mid(a, b), mid(d, c)];
  const far = (p: Pt): number => Math.hypot(p[0] - from[0], p[1] - from[1]);
  return far(ends[0]) <= far(ends[1]) ? ends[0] : ends[1];
}

/** A short, crooked tear from the edge near the pulled corner towards the middle. */
function nickOf(rings: Pt[][], rotation: number, corner: Corner, start: Pt, centre: Pt, seed: number): Pt[] {
  const rng = mulberry32(hashSeed(seed, 'nick'));
  const next = cornerPoint(rings, rotation, ((corner + 1) % 4) as Corner);
  const u = 0.25 + 0.4 * rng();
  const aim: Pt = [start[0] + (next[0] - start[0]) * u, start[1] + (next[1] - start[1]) * u];
  let mouth = rings[0][0], best = Infinity;
  // (the point of the outline nearest to there, edges walked in small steps)
  for (const r of rings)
    r.forEach((p, i) => {
      const q = r[(i + 1) % r.length];
      const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1])));
      for (let k = 0; k < n; k++) {
        const x = p[0] + ((q[0] - p[0]) * k) / n, y = p[1] + ((q[1] - p[1]) * k) / n;
        const d = Math.hypot(x - aim[0], y - aim[1]);
        if (d < best) (best = d), (mouth = [x, y]);
      }
    });
  const b = ringBounds(rings);
  const reach = Math.hypot(centre[0] - mouth[0], centre[1] - mouth[1]);
  const length = Math.min(reach * 0.8, clamp(0.4 * Math.min(b.x1 - b.x0, b.y1 - b.y0), 3, 16));
  const h = Math.atan2(centre[1] - mouth[1], centre[0] - mouth[0]) + (rng() - 0.5) * 0.7;
  return [0, 1, 2, 3, 4, 5].map((i): Pt => {
    const s = (length * i) / 5, side = i && i < 5 ? (rng() - 0.5) * 0.22 * length : 0;
    return [mouth[0] + Math.cos(h) * s - Math.sin(h) * side, mouth[1] + Math.sin(h) * s + Math.cos(h) * side];
  });
}

/** Where the second half lies: next to the first one, along the card's edge, just as clear of the card. */
function besideRest(first: PartPlan, second: PartPlan, card: { wMm: number; hMm: number }): Rest {
  const [x, y] = first.rest.at;
  const beside = x < 0 || x > card.wMm;
  const step = 0.8 * (first.radiusMm + second.radiusMm) + 2;
  const out = second.radiusMm + CLEAR_MM + 6;
  const at: Pt = beside
    ? [x < 0 ? Math.min(x, -out) : Math.max(x, card.wMm + out), y + (y > card.hMm / 2 ? -step : step)]
    : [x + (x > card.wMm / 2 ? -step : step), y < 0 ? Math.min(y, -out) : Math.max(y, card.hMm + out)];
  return { at, turn: first.rest.turn * -0.6 };
}

/** The desk's side of a plan: every part as it will lie (a corner left behind goes with its piece). Nothing for Cut or wiped glue. */
export function deskPieces(p: PiecePlan, stepId: string, paper: PaperTypeId): DeskPiece[] {
  if (p.outcome.disposal === 'hand' || p.outcome.disposal === 'gone') return [];
  const { tempo: _tempo, ...outcome } = p.outcome;
  const around = (rings: Pt[][], c: Pt): Pt[][] => rings.map((r) => r.map(([x, y]) => [x - c[0], y - c[1]]));
  const common = { stepId, layerId: p.layerId, paper, seed: p.outcome.seed, outcome };
  const out = p.parts.map((q, i): DeskPiece => ({
    ...common,
    id: `${stepId}/${p.id}/${i}`,
    form: q.mesh ? 'ball' : p.outcome.disposal === 'fold' ? 'folded' : q.sides.length ? 'torn' : 'flat',
    outline: q.mesh ? [convexHull(q.mesh.ball.map(([x, y]): Pt => [x, y]))] : around(q.outline, q.centre),
    at: q.rest.at,
    turn: q.rest.turn,
    sizeMm: 2 * q.radiusMm,
  }));
  return out;
}
export { FAR_MM };
