/**
 * View > Show hands, while pieces are taken off the card: where the hands are at every moment of a delete. The plan (fx/plan.ts) decides what
 * the paper does, as without hands; the hands take hold where it is pulled, rip, squeeze or carry it, and leave. Loaded only when the switch
 * is on. An undo plays backwards and has none.
 */
import { armAt, COME_MS, GO_MS, paint, sizeOf, type Pose, type Room, type Who } from '../../hands/hold';
import { acrossOf, awayAt, gripOf } from '../../hands/path';
import { handFor, turnFrom } from '../../hands/holding';
import { takes, type PoseId } from '../../hands/shape';
import type { PiecePlan } from '../plan';
import { poseFromAngles } from '../pose';
import { crackAt, ringBounds } from '../rip';
import { clamp01, lerp, smooth, type Pt } from '../types';
import { EYE_MM, removalAngles, stripsFor } from './paint';
import { pickHeld, pickMs, type CraftPlay } from './pickOff';
import type { Bar, View } from './sprites';

/** The hand is there before the paper moves, and gone a moment after it lies still. */
export const LEAD_MS = COME_MS, TAIL_MS = GO_MS;

/** What of a leaving piece the hands need. */
export interface Leaver {
  plan: PiecePlan;
  startMs: number;
  bar(which: 'pull' | 'second'): Pick<Bar, 'o' | 'L' | 'W' | 'angle'>;
}

/** Where a hand is, card mm. `over`: all of it lies over the paper (else its thumb is under it, as it always is where it pinches an edge). */
interface Hold { at: Pt; z: number; pose: PoseId; over?: boolean; touch?: Pt; /** The arm comes from this side (as Grab.out), as far as `turned` says (0..1). */ out?: Pt; turned?: number }
/** One hand: from when it is there until it lets go, and what it does. */
interface Work { other: boolean; from: number; until: number; at(t: number): Hold }

const mix = (a: Pt, b: Pt, u: number): Pt => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
const turned = ([x, y]: Pt, a: number): Pt => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
/** The flat of a hand that presses, and the palm that closes over a thing: mm on the hand. */
const PRESS: Pt = [0, 48], CLOSE: Pt = [0, 34];

/** The edge that is pulled, `u` of the way off the card. */
function edge(p: PiecePlan, b: ReturnType<Leaver['bar']>, u: number): { at: Pt; z: number } {
  const r = removalAngles(p, b.L, clamp01(u)), n = stripsFor(b.L), s = poseFromAngles(r.angles, b.L, r.anchor)[0];
  // (a little in from the very edge)
  const d = s.x0 + (b.L / n) * 1.2 * Math.cos(s.angle);
  return { at: [b.o[0] + Math.cos(b.angle) * d, b.o[1] + Math.sin(b.angle) * d], z: Math.max(0, r.z + s.z0) };
}

/** A sheet that is carried to its place by the edge it was pulled at: `v` 0..1 from the card to where it lies. */
function carried(p: PiecePlan, i: number, b: ReturnType<Leaver['bar']>, v: number, go: number, spot?: Spot): { at: Pt; z: number } {
  const part = p.parts[i], off = spot ? spotAt(p, b, spot, 1) : edge(p, b, 1), held: Pt = spot?.flat ?? [b.o[0] + Math.cos(b.angle) * 3, b.o[1] + Math.sin(b.angle) * 3], k = p.outcome.disposal === 'hand' && !p.toDesk ? 0 : go;
  const flat = turned([held[0] - part.centre[0], held[1] - part.centre[1]], part.rest.turn * k);
  const c = mix(part.centre, part.rest.at, k), u = smooth(v * 2.4);
  return { at: mix(off.at, [c[0] + flat[0], c[1] + flat[1]], u), z: lerp(off.z, 0, u) + (p.outcome.disposal === 'flick' ? 45 : 14) * Math.sin(Math.PI * v) };
}

/** A point of the paper itself: how far along the bar and to which side of its middle, and where it lies flat on the card. */
interface Spot { s: number; w: number; flat: Pt }

/** Where a part is held while it is torn from the other: at its outer edge towards `out` (a direction), `inside` mm in from it. */
function outerEdge(part: PiecePlan['parts'][number], b: ReturnType<Leaver['bar']>, out: Pt, inside: number, tear: readonly Pt[]): Spot {
  const c = Math.cos(b.angle), s = Math.sin(b.angle), along = ([x, y]: Pt): number => (x - b.o[0]) * c + (y - b.o[1]) * s;
  let best = part.centre, most = -Infinity;
  // (rather where the sheet comes off first, there the hand moves with the lift from the start; and well clear of where the tear ends)
  for (const r of part.outline) for (const q of r) { const v = q[0] * out[0] + q[1] * out[1] - 0.3 * along(q) + 1.5 * Math.min(15, ...tear.map(([x, y]) => Math.hypot(x - q[0], y - q[1]))); if (v > most) (most = v), (best = q); }
  const d = Math.hypot(part.centre[0] - best[0], part.centre[1] - best[1]) || 1, flat = mix(best, part.centre, Math.min(inside / d, 0.3));
  return { s: Math.min(b.L, Math.max(0, along(flat))), w: (flat[1] - b.o[1]) * c - (flat[0] - b.o[0]) * s, flat };
}

/** That point, `u` of the way off the card. */
function spotAt(p: PiecePlan, b: ReturnType<Leaver['bar']>, m: Spot, u: number): { at: Pt; z: number } {
  const r = removalAngles(p, b.L, clamp01(u)), n = stripsFor(b.L), q = poseFromAngles(r.angles, b.L, r.anchor)[Math.min(n - 1, Math.floor((m.s / b.L) * n))];
  const f = clamp01((m.s - q.s0) / (q.s1 - q.s0)), d = lerp(q.x0, q.x1, f), c = Math.cos(b.angle), s = Math.sin(b.angle);
  return { at: [b.o[0] + c * d - s * m.w, b.o[1] + s * d + c * m.w], z: Math.max(0, r.z + lerp(q.z0, q.z1, f)) };
}

/** Two hands that tear a sheet apart: each has its own part by the outer edge, from its own side, so that the tear runs free between them. */
function apart(q: Leaver, mm: number, left: boolean): Work[] | null {
  const p = q.plan, o = p.outcome, { removeMs, totalMs } = p.time;
  if (p.parts.length < 2) return null;
  const inHalf = o.removal === 'rip' && o.parts > 1;
  if (!inHalf && !(o.disposal === 'tear-up' && p.tear)) return null;
  const inside = 4 * mm, line = p.tear?.path ?? [], pull = q.bar('pull'), a = p.parts[0], b = p.parts[inHalf ? 1 : p.parts.length - 1];
  const d = Math.hypot(a.centre[0] - b.centre[0], a.centre[1] - b.centre[1]) || 1, n: Pt = [(a.centre[0] - b.centre[0]) / d, (a.centre[1] - b.centre[1]) / d];
  // the part that lies more to the right is the right hand's; an arm comes in from the side, never from above
  const m = n[0] >= 0 ? 1 : -1;
  const hold = (first: boolean) => { const k = first ? 1 : -1, side = k * m; return { other: side > 0 === left, to: [k * n[0] + 0.9 * side, k * n[1]] as Pt, how: { pose: 'tips' as const, out: [side, Math.max(0.3, k * n[1])] as Pt, turned: 1 } }; };
  const one = hold(true), two = hold(false);
  if (inHalf) {
    const from2 = removeMs + 0.08 * totalMs, peel2 = 0.2 * totalMs, second = q.bar('second');
    // (what goes to lie on the other hand's side is thrown there: arms do not cross while that hand still holds its part)
    const end1 = removeMs + ((a.rest.at[0] - p.centre[0]) * one.how.out[0] < 0 ? 0.03 : 0.3) * totalMs;
    const off = (t: number): number => (p.tear ? lerp(clamp01(t / removeMs), crackAt(p.tear.crack, t) / p.tear.lengthMm, 0.2) : clamp01(t / removeMs));
    const s1 = outerEdge(a, pull, one.to, inside, line), s2 = outerEdge(b, second, two.to, inside, line);
    const v1 = (t: number): number => clamp01((t - removeMs) / (0.3 * totalMs)), v2 = (t: number): number => clamp01((t - from2 - peel2) / (totalMs - from2 - peel2));
    return [
      { other: one.other, from: 0, until: end1, at: (t) => ({ ...(t < removeMs ? spotAt(p, pull, s1, off(t)) : carried(p, 0, pull, v1(t), smooth(v1(t)), s1)), ...one.how }) },
      { other: two.other, from: 0, until: totalMs, at: (t) => ({ ...(t < from2 + peel2 ? spotAt(p, second, s2, (t - from2) / peel2) : carried(p, 1, second, v2(t), smooth(v2(t)), s2)), ...two.how }) },
    ];
  }
  // in the air: the hand on whose side it is pulled off holds it alone until the other one has come
  const f = clamp01((p.tear!.toMs - removeMs) / (totalMs - removeMs)), letGo = removeMs + (totalMs - removeMs) * lerp(f, 1, 0.6);
  const v = (t: number): number => clamp01((t - removeMs) / (totalMs - removeMs));
  const torn = (part: typeof a, h: typeof one) => {
    const rim = outerEdge(part, pull, h.to, inside, line).flat;
    return (t: number): { at: Pt; z: number } => { const u = v(t), go = smooth((u - f) / (1 - f)), c = mix(part.centre, part.rest.at, go), more = 1.5 * smooth(u / f), k = Math.hypot(...h.to) || 1; return { at: [c[0] + rim[0] - part.centre[0] + (h.to[0] / k) * more, c[1] + rim[1] - part.centre[1] + (h.to[1] / k) * more], z: lerp(14, 4, go) }; };
  };
  const e0 = edge(p, pull, 0).at, first = (e0[0] - p.centre[0]) * n[0] + (e0[1] - p.centre[1]) * n[1] >= 0, [lead, help] = first ? [one, two] : [two, one], [mine, theirs] = first ? [a, b] : [b, a];
  const start = outerEdge({ ...mine, outline: p.rings, centre: p.centre }, pull, lead.to, inside, line), does = torn(mine, lead), helps = torn(theirs, help);
  return [
    { other: lead.other, from: 0, until: letGo, at: (t) => { if (t < removeMs) return { ...spotAt(p, pull, start, t / removeMs), ...lead.how }; const e = spotAt(p, pull, start, 1), h = does(t), u = smooth(v(t) / 0.12); return { at: mix(e.at, h.at, u), z: lerp(e.z, h.z, u), ...lead.how }; } },
    { other: help.other, from: removeMs * 0.7, until: letGo, at: (t) => ({ ...helps(Math.max(t, removeMs)), ...help.how }) },
  ];
}

/** What the hands do with one piece; times from the moment it begins to move. `backOf`: where the arm of the leading (or the other) hand comes from. */
export function handle(q: Leaver, backOf: (at: Pt, other: boolean) => Pt, mmOfHand = 1, left = false): Work[] {
  const two = apart(q, mmOfHand, left);
  if (two) return two;
  const p = q.plan, o = p.outcome, { removeMs, totalMs } = p.time, main = totalMs - (p.time.pullMs ?? 0);
  // (a thumb goes under an edge on its own side; at the far side the whole hand lies over the paper)
  const ahead = (at: Pt, other: boolean): number => { const [bx, by] = backOf(p.centre, other); return (at[0] - p.centre[0]) * bx + (at[1] - p.centre[1]) * by; };
  // the hand on whose side the edge lies takes it, so that its arm does not go over the piece
  const at = o.removal === 'wipe' ? p.centre : edge(p, q.bar('pull'), 0).at, out: Pt = [at[0] - p.centre[0], at[1] - p.centre[1]];
  const mine = ahead(at, false) > -1, theirs = !mine && ahead(at, true) > 1, beyond = !mine && !theirs;
  const swap = theirs || (beyond && handFor(out, left) === 'other');
  const work = plan(q, p, o, removeMs, totalMs, main, (e, other) => (beyond && !other) || ahead(e, other !== swap) > -1, takes(acrossOf(p.rings) / mmOfHand).pose);
  // (an edge at the top: the arm comes from the side until the paper is off)
  if (beyond) work.filter((w) => !w.other).forEach((w) => { const { at: does } = w; w.at = (t) => ({ ...does(t), out, turned: 1 - smooth((t - removeMs) / (0.4 * Math.max(1, main - removeMs))) }); });
  return swap ? work.map((w) => ({ ...w, other: !w.other })) : work;
}

function plan(q: Leaver, p: PiecePlan, o: PiecePlan['outcome'], removeMs: number, totalMs: number, main: number, near: (at: Pt, other: boolean) => boolean, pose: PoseId): Work[] {
  if (o.removal === 'wipe') {
    const b = ringBounds(p.rings), mid: Pt = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], reach = p.diagMm / 2 + 3;
    return [{ other: false, from: 0, until: totalMs, at: (t) => { const d = lerp(-reach, reach + 14, clamp01(t / totalMs)); return { at: [mid[0] + Math.cos(p.pull) * d, mid[1] + Math.sin(p.pull) * d], z: 0, pose: 'flat', touch: PRESS, over: true }; } }];
  }
  const pull = q.bar('pull'), over = !near(edge(p, pull, 0).at, false);
  const v = (t: number): number => clamp01((t - removeMs) / (main - removeMs));
  const off = (t: number): number => (o.removal === 'rip' && p.tear ? lerp(clamp01(t / removeMs), crackAt(p.tear.crack, t) / p.tear.lengthMm, 0.2) : clamp01(t / removeMs));
  const taking = (t: number): Hold => ({ ...edge(p, pull, off(t)), pose, over });
  const lead = (until: number, after: (t: number) => Hold): Work => ({ other: false, from: 0, until, at: (t) => (t < removeMs ? taking(t) : after(t)) });

  const work: Work[] = [];
  if (p.scrap) {
    // the corner that stays: held down while the piece is torn away, then it is pulled off too
    const { scrap } = p, to = p.parts[0].rest.at, pullMs = totalMs - main;
    work.push({ other: true, from: 0, until: totalMs, at: (t) => { const u = clamp01((t - main) / pullMs), go = smooth((u - 0.35) / 0.65); return { at: mix(scrap.centre, to, go), z: 6 * Math.sin(Math.PI * go), pose: t < main ? 'point' : 'pinch', over: true }; } });
  }
  if (o.disposal === 'crumple' || o.disposal === 'wad') {
    // it closes round it, carries the ball a little and throws it
    const part = p.parts[0];
    work.push(lead(removeMs + (main - removeMs) * 0.72, (t) => {
      const u = clamp01((v(t) - 0.1) / 0.9), go = smooth((u - 0.42) / 0.58), e = edge(p, pull, 1), k = smooth(v(t) / 0.14), at = mix(e.at, mix(part.centre, part.rest.at, go), k);
      return u < 0.3 ? { at, z: lerp(e.z, 22, k), pose: 'open', touch: CLOSE, over: true } : { at, z: 14 + 30 * Math.sin(Math.PI * go), pose: 'grip', touch: [-6, 26], over: u < 0.5 };
    }));
    return work;
  }
  if (o.disposal === 'flick' || o.disposal === 'fold') {
    // thrown: the hand opens and stays behind
    const free = o.disposal === 'flick' ? 0.12 : 0.36, letGo = removeMs + (main - removeMs) * free;
    work.push(lead(letGo, (t) => (t < letGo ? { ...carried(p, 0, pull, v(t), o.disposal === 'flick' ? 1 - (1 - v(t)) ** 2 : smooth((v(t) - 0.3) / 0.7)), pose, over } : { ...carried(p, 0, pull, free, 0), pose: 'open', over: true })));
    return work;
  }
  work.push(lead(main, (t) => ({ ...carried(p, 0, pull, v(t), smooth(v(t))), pose, over })));
  return work;
}

/** One hand that goes over several things that leave at once: past each of them as it goes. */
export function sweep(stops: readonly { at: Pt; ms: number }[]): Work {
  const s = [...stops].sort((a, b) => a.ms - b.ms), end = s[s.length - 1].ms;
  return {
    other: false, from: s[0].ms, until: end,
    at: (t) => {
      const n = Math.max(1, s.findIndex((q) => q.ms > t)), a = s[t >= end ? s.length - 1 : n - 1], b = s[t >= end ? s.length - 1 : n];
      return { at: mix(a.at, b.at, b.ms > a.ms ? smooth((t - a.ms) / (b.ms - a.ms)) : 1), z: 6, pose: 'flat', touch: PRESS, over: true };
    },
  };
}

export class LeaveHands {
  private readonly work: Work[];
  readonly endMs: number;

  constructor(private readonly who: Who, room: Room, view: View, plays: readonly Leaver[], picks: readonly CraftPlay[]) {
    const backOf = (at: Pt, other = false): Pt => armAt([at[0] * view.k + view.ox, at[1] * view.k + view.oy], room, who.left !== other).back, mm = sizeOf(room) / view.k;
    const [one] = plays;
    if (plays.length + picks.length > 1) this.work = [sweep([...plays.map((q) => ({ at: q.plan.centre, ms: q.startMs + q.plan.time.removeMs * 0.5 })), ...picks.map((q, i) => { const b = ringBounds(q.rings); return { at: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2] as Pt, ms: pickMs(q.holds) * 0.4 + i * 30 }; })])];
    else if (one) this.work = handle(one, backOf, mm, who.left).map((w) => ({ ...w, from: w.from + one.startMs, until: w.until + one.startMs, at: (t) => w.at(t - one.startMs) }));
    else this.work = picks.map((q) => {
      const b = ringBounds(q.rings), c: Pt = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], how = takes(acrossOf(q.rings) / mm), g = gripOf(q.rings, backOf(c), how.inside * mm) ?? c;
      return { other: false, from: 0, until: pickMs(q.holds) * 0.75, at: (t) => { const h = pickHeld(q, view, room.w, t); return { at: q.line ? h.at : [h.at[0] + g[0] - c[0], h.at[1] + g[1] - c[1]], z: h.lift, pose: q.line ? 'tips' : how.pose, touch: q.line ? [-11, 69] : undefined }; } };
    });
    this.endMs = Math.max(0, ...this.work.map((w) => w.until)) + TAIL_MS;
  }

  /** Where they are, px; `t`: ms since the paper began to move (below 0: they are coming). */
  poses(t: number, view: View, centre: Pt, dpr: number): { left: boolean; over: boolean; pose: Pose; out?: Pt; turned?: number }[] {
    return this.work.flatMap((w) => {
      const away = Math.max(awayAt(t - w.from + COME_MS, COME_MS, Infinity, 1), t < w.until ? 0 : awayAt(t - w.until, 0, 0, GO_MS));
      if (away >= 1) return [];
      const h = w.at(Math.min(Math.max(t, w.from), w.until)), q = EYE_MM / (EYE_MM - Math.min(h.z, EYE_MM * 0.6));
      const at: Pt = [(centre[0] + (h.at[0] - centre[0]) * q) * view.k + view.ox, (centre[1] + (h.at[1] - centre[1]) * q) * view.k + view.oy];
      return [{ left: w.other !== this.who.left, over: !!h.over, out: h.out, turned: h.turned, pose: { pose: h.pose, touch: h.touch, at, lift: h.z * 0.5 * dpr, rot: 0, away, alpha: 1 } }];
    });
  }

  /** `below`: the thumbs that are under the paper, before it is drawn; else what lies over it. */
  draw(x: CanvasRenderingContext2D, room: Room, view: View, centre: Pt, t: number, below: boolean): void {
    for (const h of this.poses(t, view, centre, room.dpr)) {
      const who = { ...this.who, left: h.left }, own = h.out && h.turned ? armAt(h.pose.at, room, h.left).turn : 0;
      const seen = h.out && h.turned ? { ...room, turn: lerp(own, turnFrom(h.out, h.left), h.turned) } : room;
      const held = !h.over || h.pose.pose === 'pinch' || h.pose.pose === 'tips';
      if (below === held) paint(x, who, seen, h.pose, 'under');
      if (!below) paint(x, who, seen, h.pose, 'over');
    }
  }
}
