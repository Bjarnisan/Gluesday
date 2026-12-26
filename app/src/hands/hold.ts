/** A hand at a point of a flat view: how big it is, from where it comes, and what it holds. Everything that lies over the card uses this. */
import type { Pt } from '../motion/handMotion';
import type { Project } from '../model/types';
import { handsOf } from './cut';
import { drawFlat } from './flat';
import type { HandCard } from './settings';
import { armAt, sizeOf, type Pose, type Room } from './room';
import { TIP, TOUCH } from './shape';
import { ahead, TOOLS, toolOf, type ToolId } from './tools';

export * from './room';

export interface Who { project: Project; skill: number; card: HandCard; left: boolean }
/** Draws the part of a hand that lies under the thing it holds (the thumb), or the part that lies over it (the hand and its fingers). */
export function paint(x: CanvasRenderingContext2D, who: Who, room: Room, p: Pose, part: 'under' | 'over', outside?: Path2D): void {
  if (p.away >= 1) return;
  const arm = armAt(p.at, room, who.left), d = p.away * arm.gone;
  for (const h of handsOf(p.pose, who.left, who.project, who.skill, who.card))
    if (h.over === (part === 'over')) drawFlat(x, h, { at: [p.at[0] + arm.back[0] * d, p.at[1] + arm.back[1] * d], touch: p.touch ?? (TOUCH[p.pose] as Pt), turn: arm.turn - p.rot, left: who.left, k: sizeOf(room), lift: p.lift + 4 * room.dpr, outside, alpha: p.alpha });
}

/** A hand with a tool whose tip is at `tip`. The tool is never see-through: it is what shows where the work is done. */
export function paintTool(x: CanvasRenderingContext2D, who: Who, room: Room, tool: ToolId, colour: string, tip: Pt, q: { lift: number; away: number; alpha: number }): void {
  if (q.away >= 1) return;
  const { grip, lean, pose, front } = TOOLS[tool], k = sizeOf(room), m = who.left ? -1 : 1;
  const arm = armAt(tip, room, who.left, (TIP + grip) * k), d = q.away * arm.gone, turn = arm.turn + m * lean;
  const end: Pt = [tip[0] + arm.back[0] * d, tip[1] + arm.back[1] * d - q.lift];
  const hold: Pose = { at: [end[0] + Math.sin(turn) * grip * k, end[1] + Math.cos(turn) * grip * k], pose, lift: q.lift + 6 * room.dpr, rot: 0, away: 0, alpha: q.alpha };
  // (the hand keeps the arm of the tip, wherever along the tool it is)
  // the thumb and the hand under it, then the tool, then what of the hand lies over the tool
  const [thumb, palm] = handsOf(pose, who.left, who.project, who.skill, who.card);
  const held = { at: hold.at, touch: TOUCH[pose] as Pt, turn: arm.turn, left: who.left, k, lift: hold.lift, alpha: hold.alpha };
  drawFlat(x, thumb, held);
  drawFlat(x, palm, held);
  drawFlat(x, toolOf(tool, colour, who.project, who.skill), { at: end, touch: ahead, turn, left: who.left, k, lift: q.lift + 3 * room.dpr });
  drawFlat(x, palm, { ...held, only: front });
}
