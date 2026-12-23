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
/** The maker's two hands in every pose that the page needs. In the file only when the maker had View > Show hands on. */
export interface PackedHands { left: boolean; sets: { pose: PoseId; lead: PackedHand; other: PackedHand }[] }

/** Every picture in it, for a page that lets nothing but pictures in. */
export const packedPictures = (h: PackedHands | undefined): string[] => (h ? h.sets.flatMap((s) => [s.lead.under, s.lead.over, s.other.under, s.other.over]) : []);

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

/** What draws these hands; one that lets go of an edge keeps its shape: the open hand is not in the file. */
export async function received(p: PackedHands): Promise<PaintHand> {
  const both = async (h: PackedHand): Promise<CutHand[]> => [await unpack(h.under, false), await unpack(h.over, true)];
  const sets = await Promise.all(p.sets.map(async (s) => ({ pose: s.pose, lead: await both(s.lead), other: await both(s.other) })));
  return (x, left, room, q, part, outside) => {
    const set = sets.find((s) => s.pose === q.pose) ?? sets.find((s) => s.pose === 'pinch') ?? sets[0], h = set[left === p.left ? 'lead' : 'other'][part === 'under' ? 0 : 1], arm = armAt(q.at, room, left), d = q.away * arm.gone;
    drawFlat(x, h, { at: [q.at[0] + arm.back[0] * d, q.at[1] + arm.back[1] * d], touch: TOUCH[set.pose] as Pt, turn: arm.turn, left, k: sizeOf(room), lift: q.lift + 4 * room.dpr, outside: part === 'under' ? outside : undefined, alpha: q.alpha });
  };
}
