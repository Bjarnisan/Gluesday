/**
 * View > Show hands, at the mug of cocoa: the hand that nudges it by accident, has it by the handle, takes it away and dabs with the towel.
 * Loaded only when the switch is on; it follows what the table does and changes nothing.
 */
import { COME_MS, GO_MS, paint, SeeThrough, type Pose, type Room, type Who } from '../hands/hold';
import type { Pt } from '../motion/handMotion';
import { MUG_H, MUG_R, type MugPose } from './mug';

/** How high the camera is over the desk (mug.ts), mm. */
const EYE = 620;
/** The mug stands with its handle to the hand that will take it. */
export const spinFor = (left: boolean): number => (left ? Math.PI - 0.95 : 0.95);

/** Where the middle of the handle is seen, mm, whichever way the mug leans. */
export function handleAt(m: MugPose, look: Pt): Pt {
  const out = MUG_R + 11, hx = Math.cos(m.spin) * out, hy = Math.sin(m.spin) * out;
  // along the way it leans and across it; it turns over the edge of its foot
  const a = hx * m.dx + hy * m.dy - MUG_R, b = -hx * m.dy + hy * m.dx, z = MUG_H * 0.52;
  const far = MUG_R + a * Math.cos(m.tip) + z * Math.sin(m.tip), up = Math.max(0, z * Math.cos(m.tip) - a * Math.sin(m.tip)) + m.lift;
  const x = m.x + m.dx * far - m.dy * b, y = m.y + m.dy * far + m.dx * b, k = EYE / (EYE - up);
  return [look[0] + (x - look[0]) * k, look[1] + (y - look[1]) * k];
}

export type Doing = 'nudge' | 'hold' | 'dab' | null;
/** What the hand is needed for. `act`: what the table plays, and since how many seconds. */
export function doing(mode: string, act: { kind: 'knock' | 'ring' | 'jolt'; t: number } | null, pointer: boolean): Doing {
  if (act?.kind === 'knock') return act.t < 0.4 ? 'nudge' : act.t > 2.55 && act.t < 3.55 ? 'hold' : null;
  if (act?.kind === 'jolt') return act.t < 1.35 ? 'hold' : null;
  if (act) return 'hold';
  return pointer && mode === 'ring' ? 'hold' : pointer && mode === 'towel' ? 'dab' : null;
}

export class TableHand {
  private was: Doing = null;
  private there = 0;
  private last: Pose | null = null;
  private seen: SeeThrough | null = null;
  private ms = 0;

  draw(g: CanvasRenderingContext2D, who: Who, room: Room, dt: number, q: { what: Doing; mug: MugPose; look: Pt; pointer: Pt | null; pressed: boolean; px: (mm: Pt) => Pt }): void {
    this.ms += dt * 1000;
    // (another thing to do: the hand goes over to it, unless it was away)
    if (q.what) this.was = q.what;
    this.there = Math.min(1, Math.max(0, this.there + (q.what ? (dt * 1000) / COME_MS : (-dt * 1000) / GO_MS)));
    if (!this.there) return void ((this.last = null), (this.seen = null));
    const away = 1 - this.there * this.there * (3 - 2 * this.there), base = { rot: 0, away, alpha: 1 }, { mug } = q;
    if (q.what === 'dab' && q.pointer) {
      const at = q.px(q.pointer);
      this.last = { ...base, pose: 'flat', at, touch: [0, 26], lift: (q.pressed ? 2 : 12) * room.dpr, alpha: (this.seen ??= new SeeThrough(room.dpr)).at(at, this.ms) };
    } else if (q.what === 'nudge') this.last = { ...base, pose: 'flat', at: q.px([mug.x - mug.dx * (MUG_R + 1), mug.y - mug.dy * (MUG_R + 1)]), touch: [-26, 40], lift: 16 * room.dpr };
    else if (q.what) this.last = { ...base, pose: 'grip', at: q.px(handleAt(mug, q.look)), lift: (10 + mug.lift * 0.4) * room.dpr };
    if (!this.last) return;
    const p = { ...this.last, away };
    let round: Path2D | undefined;
    if (this.was === 'hold' && mug.tip < 0.5) {
      // the fingers go through the handle: nothing of the hand is over the mug itself
      const k = EYE / (EYE - MUG_H - mug.lift), [x, y] = q.px([q.look[0] + (mug.x - q.look[0]) * k, q.look[1] + (mug.y - q.look[1]) * k]);
      round = new Path2D();
      round.rect(0, 0, room.w, room.h);
      round.moveTo(x + MUG_R * k * room.mm, y);
      round.arc(x, y, MUG_R * k * room.mm, 0, Math.PI * 2);
    }
    paint(g, who, room, p, 'under', round);
    paint(g, who, room, p, 'over', round);
  }
}
