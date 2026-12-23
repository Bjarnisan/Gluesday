/**
 * Hands that hold on to something that moves by itself or with the pointer: the edge of the card, a door, a string. The scene says every
 * picture where each hand should be, or that it has nothing to do; coming, going and letting go is worked out here. Pure but for the canvas:
 * the pages for a receiver use it too, with pictures of the hands (packed.ts, received.ts). In the program: over.ts.
 */
import type { Pt } from '../motion/handMotion';
import { armAt, awayPressed, COME_MS, GO_MS, outsideOf, SeeThrough, type Pose, type Room } from './room';
import type { PoseId } from './shape';

export type Which = 'lead' | 'other';

export interface Grab {
  /** Where the fingers have it, px. */
  at: Pt;
  pose?: PoseId;
  /** To the middle or the far side of the paper it holds: the fingers go under it. Absent = the whole hand is seen. */
  into?: Pt;
  /** The arm comes from this side of the thing (px, any length), so that it does not lie over it. */
  out?: Pt;
  /** The person's own pointer moves it: see-through when it goes slowly. */
  aimed?: boolean;
}

/** Draws one part of one hand. */
export type PaintHand = (x: CanvasRenderingContext2D, left: boolean, room: Room, pose: Pose, part: 'under' | 'over', outside?: Path2D) => void;

interface One { grab: Grab; since: number; letGo: number | null; seen: SeeThrough }

/** The paper on the far side of an edge, as a piece no larger than the paper is and than fingers need. */
export function beyond({ at, into }: Grab, size: number): Pt[][] {
  if (!into) return [];
  const l = Math.hypot(into[0], into[1]) || 1, x = into[0] / l, y = into[1] / l;
  const deep = Math.min(size, l), wide = Math.min(size, l * 1.2);
  const p = (along: number, across: number): Pt => [at[0] + x * along - y * across, at[1] + y * along + x * across];
  return [[p(-size * 0.05, -wide), p(-size * 0.05, wide), p(deep, wide), p(deep, -wide)]];
}

/** The paper lies between the person and its edge: the hand reaches over it and has the edge from above, so nothing of it is hidden. */
export const reachesOver = ({ into }: Grab, back: Pt): boolean => !!into && (into[0] * back[0] + into[1] * back[1]) / (Math.hypot(into[0], into[1]) || 1) > 0.15;

/** The way the fingers point when an arm comes from `out`: as far to the side as an arm goes, never from above. `left`: the hand it is. */
export function turnFrom([x, y]: Pt, left: boolean): number {
  const m = left ? -1 : 1, a = Math.atan2(x * m, y);
  // (straight above: from its own side)
  return m * Math.max(-0.4, Math.min(1.35, a < -2.4 ? 1.35 : a));
}

/** The hand on that side of the thing; the leading one for what comes from below. */
export const handFor = ([x, y]: Pt, left: boolean): Which => (Math.abs(x) < 0.5 * Math.abs(y) || x < 0 === left ? 'lead' : 'other');

/**
 * A door is opened by one finger at its free edge, from the side where it opens, and shut from the other side. It needs no more than a push: when
 * the door stands up the finger lets go, so it never lies over what is behind the door. `hinge`, `edge`: where they are now; `shut`: from the
 * hinge to where the edge lies when the door is shut; px.
 */
export function doorFinger(hinge: Pt, edge: Pt, shut: Pt, opening: boolean): Grab | null {
  const l = shut[0] ** 2 + shut[1] ** 2 || 1, along = ((edge[0] - hinge[0]) * shut[0] + (edge[1] - hinge[1]) * shut[1]) / l;
  if (opening ? along < 0.3 : along > -0.15) return null;
  return { at: edge, pose: 'point', out: opening ? shut : [-shut[0], -shut[1]] };
}

export class Holding {
  private readonly hands = new Map<Which, One>();
  constructor(private readonly left: boolean, private readonly paint: PaintHand) {}

  /** What a hand does now; null = nothing: it lets go and leaves. */
  want(which: Which, grab: Grab | null, now: number, dpr: number): void {
    const h = this.hands.get(which);
    if (!grab) {
      if (h) h.letGo ??= now;
      return;
    }
    if (h && h.letGo !== null) {
      // (one on its way out comes back from where it is)
      h.since = now - COME_MS * (1 - awayPressed(now, h.since, h.letGo));
      h.letGo = null;
    }
    if (h) h.grab = grab;
    else this.hands.set(which, { grab, since: now, letGo: null, seen: new SeeThrough(dpr) });
  }

  /** How far away a hand still is: 0 = it has hold of the thing, 1 = it is out of view. */
  away(which: Which, now: number): number {
    const h = this.hands.get(which);
    return h ? awayPressed(now, h.since, h.letGo) : 1;
  }

  /** No hand is left. */
  over(now: number): boolean {
    for (const [k, h] of this.hands) if (h.letGo !== null && now - h.letGo > 60 + GO_MS) this.hands.delete(k);
    return !this.hands.size;
  }
  drop(): void {
    this.hands.clear();
  }

  draw(x: CanvasRenderingContext2D, room: Room, now: number): void {
    for (const [k, h] of this.hands) {
      const left = (k === 'other') !== this.left, { grab } = h, away = awayPressed(now, h.since, h.letGo);
      if (away >= 1) continue;
      const seen = grab.out ? { ...room, turn: turnFrom(grab.out, left) } : room;
      const p: Pose = { at: grab.at, pose: h.letGo === null || grab.pose === 'point' || grab.pose === 'tips' ? (grab.pose ?? 'pinch') : 'open', lift: 2 * room.dpr, rot: 0, away, alpha: grab.aimed ? h.seen.at(grab.at, now) : 1 };
      x.setTransform(1, 0, 0, 1, 0, 0);
      this.paint(x, left, seen, p, 'under', h.letGo === null && grab.into && !reachesOver(grab, armAt(grab.at, seen, left).back) ? outsideOf(room, beyond(grab, 90 * room.mm)) : undefined);
      this.paint(x, left, seen, p, 'over');
    }
    x.setTransform(1, 0, 0, 1, 0, 0);
  }
}

/** A canvas over a scene that is there for hands only: it draws by itself for as long as one is seen, and is one pixel large otherwise. */
export class HandsCanvas {
  private readonly holding: Holding;
  private raf = 0;
  constructor(private readonly canvas: HTMLCanvasElement, left: boolean, paint: PaintHand, private readonly room: (w: number, h: number, dpr: number) => Room, private readonly ask: (now: number, dpr: number) => { lead?: Grab | null; other?: Grab | null }) {
    this.holding = new Holding(left, paint);
  }
  /** Something has begun to move. */
  wake(): void {
    this.raf ||= requestAnimationFrame(() => this.frame());
  }
  private frame(): void {
    this.raf = 0;
    const { canvas } = this, dpr = window.devicePixelRatio || 1, now = performance.now(), w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    const x = canvas.getContext('2d');
    if (!x || !w || !h) return;
    const want = this.ask(now, dpr);
    this.holding.want('lead', want.lead ?? null, now, dpr);
    this.holding.want('other', want.other ?? null, now, dpr);
    if (this.holding.over(now)) return void ([canvas.width, canvas.height] = [1, 1]);
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    else x.clearRect(0, 0, w, h);
    this.holding.draw(x, this.room(w, h, dpr), now);
    this.wake();
  }
  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.holding.drop();
    [this.canvas.width, this.canvas.height] = [1, 1];
  }
}
