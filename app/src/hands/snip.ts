/**
 * A pair of scissors in a hand, seen from above: two halves cut out of card, one ring for the thumb and one for the forefinger. A paper hand has
 * two layers, and that is enough: the finger comes up through its ring (the near rim lies over it, its tip over the far rim), the thumb goes
 * down through the other (it lies over the near rim, its tip under the far one). The palm lies over the thumb.
 */
import type { Vec2 } from '../model/types';
import type { Pt } from '../motion/handMotion';
import { cutThing, handsOf, type CutHand } from './cut';
import { drawFlat } from './flat';
import type { Who } from './hold';
import { armAt, sizeOf, type Room } from './room';

/** mm at the hand's own scale, y towards the tips: the screw, how far ahead of it the paper is cut, and the rings (behind it, to the side, hole and rim). */
const SCREW: Pt = [0, 26], CUTS = 24, RING: Pt = [17, -34], HOLE: Pt = [10, 11], RIM: Pt = [15.5, 16.5];
/** On the hand: what of the forefinger is in the middle of its ring, where the thumb turns, and what of the thumb is in the middle of the other. */
const FINGER: Pt = [6, 50], ROOT: Pt = [-31, 4], THUMB: Pt = [-36, 50];
/** From the point where the paper is cut to the middle of the rings. */
export const SNIP_LONG = CUTS - RING[1];

const round = (rx: number, ry: number, from: number, to: number, n = 28): Vec2[] => Array.from({ length: n + 1 }, (_, i) => { const a = from + ((to - from) * i) / n; return [rx * Math.cos(a), ry * Math.sin(a)]; });
const FULL = Math.PI * 2;
/** Points about the middle of a ring, as points about the screw. `s`: 1 = the finger's half, -1 = the thumb's. */
const ofRing = (pts: readonly Vec2[], s: number): Vec2[] => pts.map(([x, y]) => [x + s * RING[0], y + RING[1]]);

const made = new Map<string, [CutHand, CutHand]>();
function halves(who: Who): [CutHand, CutHand] {
  const key = String(Math.round(who.skill * 4));
  let h = made.get(key);
  if (!h) {
    const half = (s: number): CutHand => {
      const at = (pts: readonly Vec2[]): Vec2[] => pts.map(([x, y]) => [x + SCREW[0], y + SCREW[1]]);
      const flip = (pts: readonly Vec2[]): Vec2[] => pts.map(([x, y]) => [-s * x, y]);
      const blade = flip([[-1, 46], [5, 32], [7.5, 6], [5, -6], [-6, -16], [-13, -22], [-16, -17], [-6, -4], [-2, 8]]);
      // (a ring as one outline: round the outside, a hair-thin slit in, round the inside the other way)
      const ring = ofRing([...round(RIM[0], RIM[1], 0, FULL - 0.001, 40), ...round(HOLE[0], HOLE[1], FULL - 0.001, 0, 40)], s);
      return cutThing([{ ring: at(blade), colour: '#c3c8d1' }, { ring: at(ring), colour: '#b4372c' }], 40, who.project, who.skill, s > 0 ? 311 : 347);
    };
    made.set(key, (h = [half(1), half(-1)]));
  }
  return h;
}

/** `tip`: where the paper is cut, px; `turn`: which way they point (rad, 0 = up, + = to the left); `open`: each half, rad. */
export interface Snip { tip: Pt; turn: number; open: number; lift: number; away: number }

/** Where everything is, px. Pure. */
export function snipAt(q: Pick<Snip, 'tip' | 'turn' | 'open'>, k: number, left: boolean): { screw: Pt; turns: [number, number]; of(half: 0 | 1, p: Pt): Pt; hand: Pt; root: Pt; thumb: number } {
  const m = left ? -1 : 1;
  const put = (from: Pt, turn: number, [x, y]: Pt): Pt => { const c = Math.cos(turn), s = Math.sin(turn); return [from[0] + (m * x * c - y * s) * k, from[1] + (-m * x * s - y * c) * k]; };
  const screw = put(q.tip, q.turn, [0, -CUTS]), turns: [number, number] = [q.turn + m * q.open, q.turn - m * q.open];
  const of = (half: 0 | 1, p: Pt): Pt => put(screw, turns[half], p);
  const hand = of(0, RING), root = put(hand, q.turn, [ROOT[0] - FINGER[0], ROOT[1] - FINGER[1]]);
  // the thumb turns at its root until it is in its ring
  const [dx, dy] = [of(1, [-RING[0], RING[1]])[0] - root[0], of(1, [-RING[0], RING[1]])[1] - root[1]], c = Math.cos(q.turn), s = Math.sin(q.turn);
  const seen = Math.atan2(-dx * s - dy * c, m * (dx * c - dy * s)), rest = Math.atan2(THUMB[1] - ROOT[1], THUMB[0] - ROOT[0]);
  return { screw, turns, of, hand, root, thumb: q.turn + m * (seen - rest) };
}

export function paintSnip(x: CanvasRenderingContext2D, who: Who, room: Room, q: Snip): void {
  if (q.away >= 1) return;
  const k = sizeOf(room), arm = armAt(q.tip, { ...room, turn: q.turn }, who.left), d = q.away * arm.gone, { left } = who;
  const at = snipAt({ ...q, tip: [q.tip[0] + arm.back[0] * d, q.tip[1] + arm.back[1] * d] }, k, left);
  const [thumb, palm] = handsOf('snip', left, who.project, who.skill, who.card), [a, b] = halves(who), lift = q.lift + 4 * room.dpr;
  const path = (half: 0 | 1, pts: readonly Vec2[], on = new Path2D()): Path2D => { ofRing(pts, half ? -1 : 1).forEach((p, i) => { const [u, v] = at.of(half, p as Pt); on[i ? 'lineTo' : 'moveTo'](u, v); }); on.closePath(); return on; };
  const hand = (outside?: Path2D): void => drawFlat(x, palm, { at: at.hand, touch: FINGER, turn: q.turn, left, k, lift, outside });
  hand();
  drawFlat(x, b, { at: at.screw, touch: SCREW, turn: at.turns[1], left, k, lift: q.lift + 2 * room.dpr });
  drawFlat(x, a, { at: at.screw, touch: SCREW, turn: at.turns[0], left, k, lift: q.lift + 2 * room.dpr });
  x.fillStyle = '#5b5f68';
  x.beginPath();
  x.arc(at.screw[0], at.screw[1], 2.2 * k, 0, FULL);
  x.fill();
  // the finger again: in the hole, and over the far rim
  hand(path(0, [...round(HOLE[0], HOLE[1], Math.PI, FULL), [HOLE[0], 30], [-HOLE[0], 30]]));
  // the thumb: everywhere but under the far rim
  const outside = new Path2D();
  outside.rect(0, 0, room.w, room.h);
  path(1, [...round(RIM[0], RIM[1], 0, Math.PI), ...round(HOLE[0], HOLE[1], Math.PI, 0)], outside);
  drawFlat(x, thumb, { at: at.root, touch: ROOT, turn: at.thumb, left, k, lift, outside });
  // the palm once more, short of the rings: the thumb comes out from under it
  drawFlat(x, palm, { at: at.hand, touch: FINGER, turn: q.turn, left, k, lift, only: [2, -300, 2, -22, 44, 44] });
}
