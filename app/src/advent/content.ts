/** What the program puts behind the doors it fills. Pure: the dialog says it, the maker cuts it. */
import { rng } from './layout';

export type AutoKind = 'flake' | 'ornament' | 'sticker' | 'piece' | 'photo' | 'joke' | 'candle';
export interface Auto {
  kind: AutoKind;
  /** For a joke. */
  joke?: string;
  /** Picks colours and shapes. */
  variant: number;
}

const WINTER_JOKES = [
  'What do you call an elf who sings?\nA wrapper.',
  'What do you get from a snowman and a dog?\nFrostbite.',
  'Why are Christmas trees bad at knitting?\nThey drop their needles.',
  'What do you call a cat on a beach at Christmas?\nSandy claws.',
  'Why did the snowman look through the carrots?\nHe was picking his nose.',
  'What do snowmen eat for breakfast?\nFrosted flakes.',
  'How does a snowman get around?\nBy icicle.',
  'Why was the turkey in the band?\nHe had drumsticks.',
];
const JOKES = [
  'Why did the paper stay calm?\nIt knew when to fold.',
  'What did the glue say to the card?\nI am stuck on you.',
  'Why did the scissors win the race?\nThey took a short cut.',
  'What is a cat’s favourite colour?\nPurr-ple.',
  'Why did the picture go to prison?\nIt was framed.',
  'What has keys but opens no doors?\nA piano.',
  'Why was the calendar worried?\nIts days were numbered.',
  'What did one candle say to the other?\nI am going out tonight.',
];

/** By door, so that a calendar of 24 has a good mix. */
const PLAN: AutoKind[] = ['flake', 'joke', 'sticker', 'candle', 'piece', 'ornament', 'joke', 'photo', 'flake', 'candle', 'sticker', 'joke', 'ornament', 'piece', 'candle', 'flake', 'joke', 'photo', 'sticker', 'candle', 'ornament', 'joke', 'flake'];

/** One entry per door (index 0 = door 1). `shuffled`: how often another surprise was asked for, by door number. */
export function autoFill(o: { seed: number; doors: number; feast: boolean; pictures: boolean; shuffled: (door: number) => number }): Auto[] {
  const jokes = o.feast ? [...WINTER_JOKES, ...JOKES] : JOKES;
  const first = Math.floor(rng(o.seed ^ 0x10be)() * jokes.length);
  let told = 0;
  return Array.from({ length: o.doors }, (_, i) => {
    const door = i + 1;
    const n = o.shuffled(door);
    let kind: AutoKind = door === o.doors ? 'candle' : PLAN[(i + n) % PLAN.length];
    if (!o.pictures && (kind === 'piece' || kind === 'photo')) kind = 'sticker';
    if (!o.feast && (kind === 'flake' || kind === 'ornament')) kind = 'sticker';
    const variant = (o.seed + door * 131 + n * 977) >>> 0;
    const joke = kind === 'joke' ? jokes[(first + told++ + n * 3) % jokes.length] : undefined;
    return { kind, joke, variant };
  });
}

export const AUTO_WORDS: Record<AutoKind, string> = {
  flake: 'a paper snowflake',
  ornament: 'a paper bauble',
  sticker: 'a sticker',
  piece: 'a piece of your card',
  photo: 'one of the card’s pictures, as a little print',
  joke: 'a joke',
  candle: 'a window with candlelight behind it',
};
