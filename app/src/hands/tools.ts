/**
 * What a hand can hold over the card: cut out of card like the hand itself, with the same scissors at the same skill. The glue tool is only
 * the plain glue of the pointer drawing (ui/craft/cursorArt.ts), whatever glue is picked: how each glue looks belongs to glue/.
 *
 * mm; the tip at (0, 84), the rest below it, as a tool lies in a right hand that points up.
 */
import type { Pt } from '../motion/handMotion';
import type { Project, Vec2 } from '../model/types';
import type { MarkTool } from '../build/marks/types';
import { cutThing, type CutHand } from './cut';
import type { Limb, PoseId } from './shape';

const TOP = 84;
/** The tip of every tool: the point `touch` of flat.ts. */
export const ahead: Pt = [0, TOP];

export type ToolId = 'crayon' | 'felt' | 'pencil' | 'poster' | 'glue' | 'shaker' | 'broom';
/** What a hand holds to write with this. (Cut out of card a ballpoint is as thin a stick as a pencil.) */
export const penOf = (t: MarkTool): ToolId => (t === 'ballpoint' ? 'pencil' : t);

interface Part { ring: readonly Vec2[]; colour: string | null }
interface Tool {
  /** From the tip to where the fingers have it, mm. */
  grip: number;
  /** How far the tip leans from where the hand points, to the thumb's side (rad). */
  lean: number;
  pose: PoseId;
  /** What of the hand lies over the tool, mm on the hand; the rest of the hand lies under it, the thumb beside it. */
  front: Limb;
  /** From the bottom up; colour null = the colour in use. */
  parts: readonly Part[];
}

/** A shape from its tip: pairs of (how far from the tip, half its width). */
const round = (...at: readonly (readonly [number, number])[]): Vec2[] => [...at.map(([d, w]): Vec2 => [-w, TOP - d]), ...[...at].reverse().map(([d, w]): Vec2 => [w, TOP - d])];

/** A thin one lies under the end of the forefinger and on over the hand; a thick one is under the whole hand, only its ends are seen. */
const FINGER: Limb = [-19, 16, -19, 33, 10, 10], ALL: Limb = [0, -300, 0, 20, 90, 90];

const WOOD = '#d9ae74', WHITE = '#f4efe2', STEEL = '#b9bdc4', DARK = '#3b3a3d';

export const TOOLS: Record<ToolId, Tool> = {
  crayon: { grip: 34, lean: 0.3, pose: 'grip', front: FINGER, parts: [{ ring: round([0, 1.6], [10, 5], [92, 5]), colour: null }, { ring: round([17, 5.6], [86, 5.6]), colour: WHITE }, { ring: round([21, 5.7], [25, 5.7]), colour: null }, { ring: round([77, 5.7], [81, 5.7]), colour: null }] },
  felt: { grip: 38, lean: 0.3, pose: 'grip', front: FINGER, parts: [{ ring: round([0, 1.1], [6, 1.6], [8, 1.6]), colour: null }, { ring: round([6, 2.4], [16, 6], [128, 6]), colour: WHITE }, { ring: round([104, 6.2], [130, 6.2]), colour: null }] },
  pencil: { grip: 34, lean: 0.3, pose: 'grip', front: FINGER, parts: [{ ring: round([2, 0.9], [15, 4.4], [18, 4.4]), colour: WOOD }, { ring: round([0, 0.6], [6, 2]), colour: null }, { ring: round([15, 4.4], [138, 4.4]), colour: null }, { ring: round([130, 4.5], [140, 4.5]), colour: '#e59aa0' }] },
  poster: { grip: 44, lean: 0.3, pose: 'grip', front: FINGER, parts: [{ ring: round([20, 3.6], [34, 3.6], [60, 4.6], [150, 1.8]), colour: '#b4372c' }, { ring: round([0, 0.9], [6, 4.4], [18, 4.2]), colour: null }, { ring: round([15, 4.3], [32, 4]), colour: STEEL }] },
  // (the pointer drawing, enlarged: a nozzle, a body and its two lines)
  glue: { grip: 52, lean: 0.35, pose: 'grip', front: ALL, parts: [{ ring: round([0, 1.6], [4, 2.4], [24, 9], [27, 9]), colour: '#d5531f' }, { ring: round([24, 15], [98, 15]), colour: WHITE }, { ring: round([42, 15.2], [82, 15.2]), colour: '#2f6b4f' }] },
  // (a tube of glitter, upside down over the card: the holes at its tip)
  shaker: { grip: 40, lean: 0.35, pose: 'grip', front: ALL, parts: [{ ring: round([6, 13], [74, 13]), colour: null }, { ring: round([0, 11], [2, 14], [16, 14], [17, 13]), colour: WHITE }, { ring: round([26, 13.2], [58, 13.2]), colour: WHITE }, { ring: round([70, 13.4], [78, 12.4]), colour: DARK }] },
  // (the hand brush of the button, desk/ui/DeskBroom.tsx)
  broom: { grip: 62, lean: 0.1, pose: 'grip', front: ALL, parts: [{ ring: [[-34, TOP], [34, TOP], [29, TOP - 22], [-29, TOP - 22]], colour: '#e2bd7a' }, { ring: round([44, 7], [56, 5], [118, 6.4]), colour: '#b4372c' }, { ring: [[-31, TOP - 18], [31, TOP - 18], [27, TOP - 34], [10, TOP - 48], [-10, TOP - 48], [-27, TOP - 34]], colour: '#b4372c' }] },
};

const made = new Map<string, CutHand>();
export function toolOf(tool: ToolId, colour: string, project: Project, skill: number): CutHand {
  const level = Math.round(Math.min(1, Math.max(0, skill)) * 4) / 4, key = [tool, colour, level].join();
  let t = made.get(key);
  if (!t) {
    // (a colour that is being picked runs through many)
    if (made.size > 24) made.clear();
    made.set(key, (t = cutThing(TOOLS[tool].parts.map((p) => ({ ring: p.ring, colour: p.colour ?? colour })), 80, project, level, 7 + tool.length * 31)));
  }
  return t;
}
