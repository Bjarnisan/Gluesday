/** How the pieces move, picture by picture: for the check that nothing jumps or jerks. Pure. */
import { poseAt, type Play, type Track } from './play';

export interface Motion {
  id: string;
  /** Fastest speed, mm in a second. */
  top: number;
  /** Largest move and largest turn between two pictures, and when. */
  step: number;
  stepAt: number;
  turn: number;
  turnAt: number;
  /** Largest change of speed between two pictures, mm in a second, outside falls. */
  jerk: number;
  jerkAt: number;
}

const wrap = (a: number): number => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

export function motionOf(play: Play, tr: Track, fps = 30): Motion {
  const out: Motion = { id: tr.id, top: 0, step: 0, stepAt: 0, turn: 0, turnAt: 0, jerk: 0, jerkAt: 0 };
  let last = poseAt(tr, 0, play.clumsy), speed = 0;
  for (let i = 1; i <= Math.round(play.duration * fps); i++) {
    const t = i / fps;
    const p = poseAt(tr, t, play.clumsy);
    const step = Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z);
    const turn = Math.max(Math.abs(wrap(p.roll - last.roll)), Math.abs(wrap(p.yaw - last.yaw)), Math.abs(wrap(p.pitch - last.pitch)));
    const v = step * fps;
    if (step > out.step) (out.step = step), (out.stepAt = t);
    if (turn > out.turn) (out.turn = turn), (out.turnAt = t);
    // (a fall is meant to stop dead)
    const falls = tr.keys.some((k) => k.snap && Math.abs(k.t - t) < 2.5 / fps);
    if (!falls && Math.abs(v - speed) > out.jerk) (out.jerk = Math.abs(v - speed)), (out.jerkAt = t);
    out.top = Math.max(out.top, v);
    speed = v;
    last = p;
  }
  return out;
}

export const motionTable = (play: Play, fps = 30): Motion[] => play.tracks.map((t) => motionOf(play, t, fps));
