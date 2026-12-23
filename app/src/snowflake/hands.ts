/**
 * View > Show hands, at the snipping table: two hands fold the sheet, turn about, and open it out again. While you snip there are none: the
 * pointer is the scissors. Loaded only when the switch is on.
 */
import { COME_MS, GO_MS, paint, type Pose, type Room, type Who } from '../hands/hold';
import { awayAt } from '../hands/path';
import type { Pt } from '../motion/handMotion';
import { FOLD_SECONDS, foldedAt, STAGE, OPEN_SECONDS } from './draw';

/** One hand at one edge: from when it is on its way there until it lets go (s), and the point of the sheet it has (shares of half a side). */
interface Turn { from: number; take: number; drop: number; layer: number; at: Pt; other: boolean }
const TURNS: readonly Turn[] = [
  // in half upwards, the right third over, the left third over, and in half again
  { from: 0, take: 0.25, drop: 0.75, layer: 8, at: [-0.5, -0.96], other: true },
  { from: 0.45, take: 0.8, drop: 1.15, layer: 0, at: [0.95, 0.12], other: false },
  { from: 0.8, take: 1.15, drop: 1.5, layer: 5, at: [-0.95, 0.12], other: true },
  { from: 1.2, take: 1.55, drop: 1.95, layer: 3, at: [-0.5, 0.95], other: false },
];

const mix = (a: Pt, b: Pt, u: number): Pt => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
const ease = (u: number): number => ((u = Math.min(1, Math.max(0, u))), u * u * (3 - 2 * u));

/** Where the hands are while the sheet folds, stage px; `t` in seconds. */
export function foldingHands(sizeMm: number, t: number, left: boolean): { left: boolean; pose: Pose }[] {
  return [false, true].flatMap((other) => {
    const mine = TURNS.filter((q) => q.other === other), last = mine[mine.length - 1];
    const now = mine.find((q) => t < q.drop) ?? last, before = mine[mine.indexOf(now) - 1];
    // (a left-handed person: the same, mirrored, would be another way to fold: only the hands change places where they can)
    const here = foldedAt(sizeMm, now.layer, now.at, Math.max(t, now.take));
    const at = t < now.take && before ? mix(foldedAt(sizeMm, before.layer, before.at, before.drop), here, ease((t - before.drop) / (now.take - before.drop))) : here;
    const away = Math.max(awayAt((t - mine[0].from) * 1000 - (mine[0].take - mine[0].from) * 1000 + COME_MS, COME_MS, Infinity, 1), t < last.drop ? 0 : awayAt((t - last.drop) * 1000, 0, 0, Math.min(GO_MS, (FOLD_SECONDS - last.drop) * 1000)));
    const up = t < now.take ? 10 : 10 * Math.sin((Math.PI * (t - now.take)) / (now.drop - now.take));
    // (the right third is taken by the right hand, whoever leads)
    return away < 1 ? [{ left: other, pose: { pose: 'pinch' as const, at, lift: Math.max(0, up), rot: 0, away, alpha: 1 } }] : [];
  }).sort((a, b) => Number(a.left === left) - Number(b.left === left));
}

/** Seconds that the hands need before and after the sheet is opened out. */
export const BEFORE = COME_MS / 1000, AFTER = GO_MS / 1000;
export function openingHands(t: number): { left: boolean; pose: Pose }[] {
  const open = Math.PI / 12 + (Math.PI - Math.PI / 12) * ease((t - BEFORE) / OPEN_SECONDS), r = (STAGE.w - 90) * 0.42;
  const away = awayAt(t * 1000, COME_MS, (BEFORE + OPEN_SECONDS) * 1000, GO_MS);
  // (they do not cross at the bottom)
  const a = Math.min(open, Math.PI - 0.28);
  return [false, true].map((left) => ({ left, pose: { pose: 'pinch' as const, at: [STAGE.w / 2 + (left ? -1 : 1) * Math.sin(a) * r, STAGE.h / 2 - Math.cos(a) * r] as Pt, lift: 8 * Math.sin(Math.PI * Math.min(1, open / Math.PI)), rot: 0, away, alpha: 1 } }));
}

/** Draws them on what is there: the fingers go under the paper, the thumbs over it. */
export function drawHands(canvas: HTMLCanvasElement, who: Who, hands: { left: boolean; pose: Pose }[]): void {
  const dpr = canvas.width / STAGE.w, g = canvas.getContext('2d')!;
  const room: Room = { w: canvas.width, h: canvas.height, mm: 3 * dpr, dpr, most: 0.3 };
  const px = (p: Pose): Pose => ({ ...p, at: [p.at[0] * dpr, p.at[1] * dpr], lift: p.lift * dpr });
  const under = document.createElement('canvas');
  under.width = canvas.width;
  under.height = canvas.height;
  const u = under.getContext('2d')!;
  for (const h of hands) paint(u, { ...who, left: h.left }, room, px(h.pose), 'under');
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'destination-over';
  g.drawImage(under, 0, 0);
  g.restore();
  for (const h of hands) paint(g, { ...who, left: h.left }, room, px(h.pose), 'over');
}
