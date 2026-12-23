/**
 * View > Show hands, on the desk: a hand with the broom tidies up and sweeps clean, and a hand carries a thrown-away piece back to the card.
 * What the scraps do is motion.ts and useTake.ts, as without hands. Loaded only when the switch is on; no hands in the tilted view.
 */
import { CarryingHand } from '../../fx/overlay/placeHands';
import { COME_MS, GO_MS, paintTool, type Room, type Who } from '../../hands/hold';
import { awayAt } from '../../hands/path';
import type { Pt } from '../../motion/handMotion';
import { placedRings } from '../scene';
import type { DeskScene, DeskView, PlacedScrap } from '../types';
import { crossesCard } from './motion';

/** The broom is there before the scraps move. */
export const LEAD_MS = COME_MS;
/** One sweep past everything takes this share of the motion; what it has passed flies off in the rest. */
export const SWEEP = 0.6;
/** Over the card the broom is lifted, mm. */
const OVER_MM = 12;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const middle = (s: PlacedScrap): Pt => (s.discs?.length ? [s.discs[0][0], s.discs[0][1]] : [s.x, s.y]);

/** Past everything that lies there, from the side of the other hand to its own: a few stops, each beside the card. */
export function sweepStops(scene: DeskScene): Pt[] {
  const all = scene.scraps.map(middle).sort((a, b) => (scene.hand === 'right' ? a[0] - b[0] : b[0] - a[0]));
  if (!all.length) return [];
  const first = all[0][0], span = all[all.length - 1][0] - first, bins: Pt[][] = [[], [], [], []];
  for (const p of all) bins[span ? Math.min(3, Math.floor(((p[0] - first) / span) * 4)) : 0].push(p);
  return bins.filter((b) => b.length).map((b) => {
    // (above and below the card at once is not possible: where most of it lies)
    const low = b.filter((p) => p[1] > scene.card.h / 2), here = low.length * 2 >= b.length ? low : b.filter((p) => p[1] <= scene.card.h / 2);
    return [here.reduce((n, p) => n + p[0], 0) / here.length, here.reduce((n, p) => n + p[1], 0) / here.length];
  });
}

/** The longest way that something is pushed to its heap without crossing the card: the broom goes with it. */
export function tidyWay(from: DeskScene, to: DeskScene): [Pt, Pt] | null {
  const was = new Map(from.scraps.map((s) => [s.key, s] as const));
  let best: [Pt, Pt] | null = null, far = 6;
  for (const s of to.scraps) {
    const o = was.get(s.key);
    if (!o || s.discs || crossesCard(o, s, to)) continue;
    const d = Math.hypot(s.x - o.x, s.y - o.y);
    if (d > far) (far = d), (best = [[o.x, o.y], [s.x, s.y]]);
  }
  return best;
}

export class BroomHand {
  private readonly stops: Pt[];
  private readonly clean: boolean;
  constructor(private readonly who: Who, from: DeskScene, to: DeskScene, kind: 'tidy' | 'clean', private readonly start: number, private readonly ms: number) {
    this.clean = kind === 'clean';
    this.stops = this.clean ? sweepStops(from) : (tidyWay(from, to) ?? []);
    this.card = to.card;
  }
  private readonly card: DeskScene['card'];

  /** Nothing to do for a broom. */
  get idle(): boolean {
    return !this.stops.length;
  }
  over(now: number): boolean {
    return now >= this.start + this.ms * (this.clean ? SWEEP : 1) + GO_MS;
  }
  /** Where the bristles are, mm of the card, and how high. */
  at(now: number): { at: Pt; lift: number } {
    const k = Math.min(1, Math.max(0, (now - this.start) / this.ms)), n = this.stops.length - 1;
    const u = (this.clean ? Math.min(1, k / SWEEP) : ease(k)) * n, i = Math.min(Math.floor(u), Math.max(0, n - 1)), a = this.stops[i], b = this.stops[Math.min(n, i + 1)];
    const at: Pt = [lerp(a[0], b[0], u - i), lerp(a[1], b[1], u - i)];
    // (a single spot gets a short stroke of its own)
    if (!n) at[0] += (this.who.left ? -1 : 1) * lerp(-25, 25, k);
    const on = at[0] > 0 && at[1] > 0 && at[0] < this.card.w && at[1] < this.card.h;
    return { at, lift: on ? OVER_MM : 0 };
  }
  draw(x: CanvasRenderingContext2D, room: Room, v: DeskView, now: number): void {
    const { at, lift } = this.at(now), k = v.pxPerMm * v.dpr;
    const away = Math.max(awayAt(now - this.start + COME_MS, COME_MS, Infinity, 1), now < this.start + this.ms * (this.clean ? SWEEP : 1) ? 0 : awayAt(now - this.start - this.ms * (this.clean ? SWEEP : 1), 0, 0, GO_MS));
    paintTool(x, this.who, room, 'broom', '', [at[0] * k + v.x * v.dpr, at[1] * k + v.y * v.dpr], { lift: lift * k, away, alpha: 1 });
  }
}

/** So long at most does the hand wait for the card, ms. */
const HANDOVER_MS = 1500;
/** The hand with a scrap on its way back to the card. */
export class TakingHand {
  private readonly hand: CarryingHand;
  private rings: Pt[][] = [];
  private letGo: number | null = null;
  private onCard = false;
  private got = false;
  private last: PlacedScrap | null = null;
  constructor(who: Who, room: Room, readonly key: string, now: number) {
    this.hand = new CarryingHand(who, room, now);
  }
  move(s: PlacedScrap, v: DeskView): void {
    this.last = s;
    const k = v.pxPerMm * v.dpr;
    this.rings = placedRings(s).map((r) => r.map(([x, y]): Pt => [x * k + v.x * v.dpr, y * k + v.y * v.dpr]));
  }
  /** `onCard`: it is glued down there. The hand over the card goes on with it, this one only fills the time until the card is drawn. */
  release(now: number, onCard = false): void {
    this.letGo ??= now;
    this.onCard ||= onCard;
  }
  /** The card has it. */
  taken(): void {
    this.got = true;
  }
  /** The scrap, for as long as neither the desk nor the card shows it. */
  get still(): PlacedScrap | null {
    return this.onCard ? this.last : null;
  }
  over(now: number): boolean {
    return this.letGo !== null && (this.onCard ? this.got || now - this.letGo >= HANDOVER_MS : now - this.letGo >= 60 + GO_MS);
  }
  draw(x: CanvasRenderingContext2D, dpr: number, now: number): void {
    this.hand.draw(x, this.hand.pose(this.rings, now, 6 * dpr, this.onCard ? null : this.letGo), this.rings);
  }
}
