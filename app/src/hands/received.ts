/** The hands on a page that a receiver opens: drawn from the pictures that packed.ts put in the file. Small: it is part of every such file. */
import type { Pt } from '../motion/handMotion';
import type { CutHand } from './cut';
import { drawFlat } from './flat';
import type { PaintHand } from './holding';
import { armAt, sizeOf } from './room';
import { PX, SIDE, TOUCH, type PoseId } from './shape';

export { COME_MS, GO_MS, type Room } from './room';
export { doorFinger, handFor, Holding, type Grab } from './holding';

/** One hand: the fingers with the arm, and the thumb that lies over what is held. */
export interface PackedHand { under: string; over: string }
/** `pose`: the only one the page needs. */
export interface PackedHands { left: boolean; pose: PoseId; lead: PackedHand; other: PackedHand }

async function unpack(src: string, over: boolean): Promise<CutHand> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const picture = document.createElement('canvas');
  picture.width = 2 * SIDE * PX;
  picture.height = Math.round((img.naturalHeight * picture.width) / img.naturalWidth);
  picture.getContext('2d')!.drawImage(img, 0, 0, picture.width, picture.height);
  return { picture, below: 0, rings: [], over, shape: { limbs: [], arm: !over, over } };
}

/** What draws these hands; a hand that lets go keeps its shape. */
export async function received(p: PackedHands): Promise<PaintHand> {
  const both = async (h: PackedHand): Promise<CutHand[]> => [await unpack(h.under, false), await unpack(h.over, true)];
  const lead = await both(p.lead), other = await both(p.other);
  return (x, left, room, q, part, outside) => {
    const h = (left === p.left ? lead : other)[part === 'under' ? 0 : 1], arm = armAt(q.at, room, left), d = q.away * arm.gone;
    drawFlat(x, h, { at: [q.at[0] + arm.back[0] * d, q.at[1] + arm.back[1] * d], touch: TOUCH[p.pose] as Pt, turn: arm.turn, left, k: sizeOf(room), lift: q.lift + 4 * room.dpr, outside: part === 'under' ? outside : undefined, alpha: q.alpha });
  };
}
