/**
 * Nobody holds a camera twice in the same way. Every card has its own way of being photographed (from its id, so always the same one),
 * and "Another shot" takes the next: a little crooked, off the middle, from higher up or lower down, nearer with a wider view as phones
 * have, and a white that is a trace too warm or too cool. All of the card stays in the picture, and close up no word is cut off.
 */
import type { LightKind } from '../../model/types';
import { hash32 } from '../../cut/scale';
import type { V3 } from '../scene';
import { aim, type PhotoAngle } from './camera';
import type { ShotLight } from './light';

/** Which way of holding the camera (0 is the card's own), and where the words on the card are, mm: x0 y0 x1 y1. */
export interface Take {
  n: number;
  words: readonly (readonly number[])[];
  /** All of the shot but where the camera is: that stays as asked for, to compare with a real photo taken from there. */
  still?: boolean;
}

type Range = readonly [number, number];
interface Hand {
  /** Added to the angle's own turn, lean and crookedness, degrees. */
  yaw: Range;
  tilt: Range;
  roll: Range;
  view: Range;
  margin: Range;
}

const HANDS: Record<string, Hand> = {
  table: { yaw: [-12, 14], tilt: [-17, 13], roll: [-2.8, 5.2], view: [40, 60], margin: [0.04, 0.09] },
  close: { yaw: [-8, 22], tilt: [-12, 3], roll: [-3, 5], view: [36, 52], margin: [0, 0] },
  above: { yaw: [-9, 5], tilt: [0, 11], roll: [-3.5, 3.5], view: [36, 56], margin: [0.05, 0.11] },
};
const HANDS_STANDING: Record<string, Hand> = {
  table: { yaw: [-11, 11], tilt: [-9, 6], roll: [-2, 3.6], view: [28, 42], margin: [0.06, 0.12] },
  close: { yaw: [-6, 12], tilt: [-5, 4], roll: [-2, 3.5], view: [28, 38], margin: [0, 0] },
  inside: { yaw: [-12, 12], tilt: [-14, 5], roll: [-2.5, 2.5], view: [26, 40], margin: [0.06, 0.12] },
  above: { yaw: [-10, 6], tilt: [-8, 6], roll: [-3, 3], view: [30, 44], margin: [0.06, 0.12] },
};

const hashed = (s: string): number => [...s].reduce((h, c) => hash32(h, c.charCodeAt(0)), 7);
const mix = ([a, b]: Range, t: number): number => a + (b - a) * t;
/** Numbers 0..1 of one shot. The next shot of the same card is always clearly another one (golden steps), never nearly the same. */
function dice(seed: number, take: number): (k: number) => number {
  return (k) => (hash32(seed, k) / 4294967296 + take * [0.618034, 0.754878, 0.56984, 0.819173, 0.671044][k % 5]) % 1;
}

/** Air round a word, mm: cut letters stand out a little from where they were typed. */
const AIR = 3;
/** No word is cut by the edge of the picture: each is in it, or not at all. */
export function keepsWords(a: PhotoAngle, w: number, h: number, aspect: number, words: Take['words'], lightX = -1): boolean {
  const c = aim(a, w, h, 0.3, aspect, lightX), dot = (x: V3, y: V3): number => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  return words.every((b) => {
    const [x0, y0, x1, y1] = b.map((v, i) => v + (i < 2 ? -AIR : AIR));
    let inside = 0, n = 0;
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 2; j++, n++) {
      const d: V3 = [x0 + ((x1 - x0) * i) / 8 - c.eye[0], y0 + ((y1 - y0) * j) / 2 - c.eye[1], 0.3 - c.eye[2]], f = dot(d, c.forward);
      if (f > 0 && Math.abs(dot(d, c.right) / f / dot(c.right, c.right)) < 0.98 && Math.abs(dot(d, c.down) / f / dot(c.down, c.down)) < 0.98) inside++;
    }
    return inside === 0 || inside === n;
  });
}

/** Shot number `take` (0, 1, 2…) of a card from an angle. `card`: its size in mm and its words; without words when it is folded up. */
export function casual(a: PhotoAngle, id: string, take: number, card: { w: number; h: number; aspect: number; words?: Take['words']; lightX?: number; standing?: boolean }): PhotoAngle {
  const hand = (card.standing ? HANDS_STANDING : HANDS)[a.id];
  if (!hand || a.clean) return a;
  const seed = hash32(hashed(id), hashed(a.id)), held = (n: number): PhotoAngle => {
    // (the first one, which one gets without asking, is less far off; what the meter makes of the card comes on top: meter.ts)
    const u = dice(seed, n);
    return {
      ...a, yaw: a.yaw + mix(hand.yaw, u(0)), tilt: Math.max(0, a.tilt + mix(hand.tilt, u(1))), roll: a.roll + mix(hand.roll, u(2)), view: mix(hand.view, u(3)), margin: mix(hand.margin, u(4)),
      off: a.at ? undefined : [2 * u(5) - 1, 2 * u(6) - 1], at: a.at && [mix([0.34, 0.66], u(5)), mix([0.34, 0.7], u(6))], span: a.at && mix([0.68, 0.95], u(7)),
      bright: a.bright * (n ? exposed(u(8)) : mix([1.16, 1.24], u(8))), white: [seldom(u(9), 1.2), seldom(u(10))].map((x) => (n ? x : 0.6 * x)) as [number, number],
    };
  };
  const words = card.words ?? [];
  if (!a.at || !words.length) return held(take);
  // close up: of a few ways to hold it, the first that cuts no word; none does: step back until all words are in
  const fine = (x: PhotoAngle): boolean => keepsWords(x, card.w, card.h, card.aspect, words, card.lightX);
  for (let k = 0; k < 40; k++) {
    const x = held(take + 1000 * k);
    if (fine(x)) return x;
  }
  const x = held(take), y0 = Math.min(...words.map((q) => q[1])), y1 = Math.max(...words.map((q) => q[3]));
  for (let span = 1; span < 1.7; span += 0.1) for (const y of [(y0 + y1) / 2 / card.h, 0.5]) {
    const back = { ...x, at: [0.5, y] as [number, number], span };
    if (fine(back)) return back;
  }
  return x;
}

/**
 * The light of one shot. Real photos of a sheet of paper lose anything between next to nothing and 30 % of the light from side to side, and
 * more often little than much; and they have short shadows as often as long ones.
 */
const uneven = (u: number): number => (u < 0.47 ? mix([0.08, 0.4], u / 0.47) : mix([0.5, 0.92], (u - 0.47) / 0.53)); // (the second lamp, places/second.ts, takes some of it back)
/** (What is lost is counted over 150 mm. A sheet larger than this from corner to corner, mm, lost less per mm, so that it kept within MOST_DARKER: the window of a card of 26 by 35 cm stood 5.6 m away and its light was
 *  even, where the real one was twice as bright on one side. places/limit.ts keeps the limit now, so this only holds for posters.) */
const LARGE = 600;
/** Share of the room in the light of a card that stands. It hides a good part of walls and ceiling from the table at its foot: that soft shade is what puts it
 *  on the table, and with as little of the room as lies on a flat card in hard light (2 to 9 %) it seemed to float. */
const STANDS = [0.2, 0.42] as const;
/** How high its lamp stands. One looks down on it at about 45 degrees: a lamp lower than that shines through the slit under the card as far as one can see into it, and the
 *  dark line at its foot is gone (measured: none with the lamp at 27 degrees, there with 48). The first shot, the others. */
const STEEP = [[0.8, 1], [0.5, 1]] as const;
/**
 * The first shot of a card is what somebody takes at a table by a window: shadows with an edge, but they fade. A bare lamp, as it was before (`hard` 0.75 to 1), made shadows
 * like black tape. The other shots are soft or hard, half and half: both are real. FIRST_LOW: how low the light of the first one stands, just as low as with the bare
 * lamp, for that is what shows the surface of the paper (0 to 0.25 of windowHeight; the relief of white card is 86 % of what the bare lamp gave).
 */
const FIRST = [0.35, 0.6] as const, FIRST_LOW = 0.25;
/** What walls and ceiling of the room give back in the first shot, share of all light: a shadow in it is then about as light as in the middle one of the real photos (below). */
const ROOM_FIRST = [0.2, 0.28] as const;
/**
 * And in the others by day. In 16 real photos of paper in clear direct light with a hard shadow, the shadow holds 3.7 to 42 % of the light beside it: half of them 5.6 to
 * 17.5 %, the middle one 10 %. Before the camera's curve that is a room of a tenth to a half, a fifth in the middle. So: least and most, more often little than much.
 */
export const ROOM_LEAST = 0.1;
const ROOM_MOST = 0.5;
/** 0 to 1, evenly spread over the shots, and lower where the light is hard (`b` the hardness, itself even): a bare sun and a bright room seldom go together. */
const between = (a: number, b: number): number => {
  const w = 0.35, x = (1 - w) * a + w * (1 - b), z = Math.min(x, 1 - x), y = z < w ? (z * z) / (2 * w * (1 - w)) : (z - w / 2) / (1 - w);
  return x < 0.5 ? y : 1 - y;
};
const roomOf = (u: number): number => ROOM_LEAST * (ROOM_MOST / ROOM_LEAST) ** (u ** 1.15);
/**
 * Looking into a card that stands: how far round its lamp goes on the side of the right page, radians (at 130 degrees less this: 110 to 124). Between 139 and 149 it shone into the middle of
 * the fold and both pages were alike; in the real photo of a card seen from inside the left page lies half in the shade, darkest at its foot beside the fold. So the first shot, and
 * three of four others.
 */
const ASIDE = [0.105, 0.35] as const;
/** across: the card from corner to corner, mm. */
export function lightOf(id: string, take: number, across = 0, stands = false): ShotLight {
  const u = dice(hash32(hashed(id), 77), take), hard = take ? (u(5) < 0.5 ? mix([0, 0.35], 2 * u(5)) : mix([0.6, 1], 2 * u(5) - 1)) : mix(FIRST, u(5));
  const bare = take ? hard : mix([0.75, 1], u(5)), little = mix([0.18, 0.32], u(3) ** 1.5) * (1 - 0.8 * bare), lying = take ? roomOf(between(u(3), u(5))) : mix(ROOM_FIRST, u(3));
  // (by lamp or candle it is as it was, and the first shot bare: the room and the other lamps are too white there, and more of them made the evening cooler)
  // (a lamp on the table is near: more is lost from side to side than by a window)
  const lost = (take ? uneven(u(1)) : mix([0.42, 0.7], u(1))), size = Math.min(1, LARGE / Math.max(1, across));
  const dusk = { hard: bare, high: mix([0.1, 1], u(0)), loss: (0.4 + 0.6 * lost) * size, room: stands ? mix(STANDS, u(3)) * (1 - 0.35 * bare) : little, lying: stands ? little : undefined };
  return { high: take ? mix([0.1, 1], u(0)) : (mix([0.1, 1], u(0)) * FIRST_LOW * (1 - u(5))) / (1 - hard), loss: lost * size, turn: mix([-0.55, 0.5], u(2)), into: stands && (!take || u(6) < 0.75) ? mix(ASIDE, u(2)) : undefined, room: stands ? Math.max(mix(STANDS, u(3)) * (1 - 0.35 * hard), lying + 0.05) : lying, lying: stands ? lying : undefined, dusk, steep: stands ? mix(STEEP[take ? 1 : 0], u(0)) : undefined, tint: mix([-1.6, 1.4], u(4)), hard };
}

/**
 * How the lens of the phone shifts colours over the picture, for wgsl.ts: red up and blue down by so much at the edge. White paper is never one white from
 * end to end: red against blue changes by 3 to 25 % over real sheets, in most by about 10. An orange lamp from the side does that as well, but then it is all that
 * shadows get, and they came out brown. This way shadows shift with the paper they lie on.
 */
export function lensTint(id: string, take: number): [number, number, number] {
  const u = dice(hash32(hashed(id), 78), take), much = (take ? mix([0.02, 0.2], u(0) ** 1.3) : mix([0.08, 0.13], u(0))) / 4, way = 2 * Math.PI * u(1);
  return [0.9 * much * Math.cos(way), 0.9 * much * Math.sin(way), 0.45 * much * (u(2) < 0.5 ? -1 : 1)];
}

/**
 * By lamp white is not evenly warm: one end of a sheet is yellower than the other, more where less of the lamp comes and more of the warm room. In three photos of
 * white paper by a lamp red against blue changed by 9 to 20 % from end to end; ours, over the white of a card, by 2 to 9 %, 4.5 in the middle shot. So the end that
 * the lights make the warmer one is a little warmer still (wgsl.ts): nothing in the middle of the picture, mostly in the blue, and none of the brightness.
 * warmth: red against blue of the light at a place of the card, mm; key: the way the main lamp's light goes; right, down: the camera's.
 */
export function warmLean(id: string, take: number, card: { w: number; h: number }, warmth: (x: number, y: number) => number, key: V3, right: V3, down: V3): [number, number, number, number] {
  const u = dice(hash32(hashed(id), 79), take), much = take ? mix([0.02, 0.12], u(0)) : mix([0.075, 0.095], u(0));
  const { w, h } = card, lr = (x: number, y: number): number => Math.log(Math.max(1e-6, warmth(x, y)));
  let way: V3 = [(lr(0.85 * w, 0.5 * h) - lr(0.15 * w, 0.5 * h)) / (0.7 * w), (lr(0.5 * w, 0.85 * h) - lr(0.5 * w, 0.15 * h)) / (0.7 * h), 0];
  // (lights of one colour all round: then it goes by the lamp alone, away from it)
  if (Math.hypot(way[0] * w, way[1] * h) < 0.01) way = key;
  const on = (axis: V3): number => (way[0] * axis[0] + way[1] * axis[1]) / Math.hypot(...axis), x = on(right), y = on(down), far = Math.max(1e-9, Math.hypot(x, y));
  return [(much * x) / far, (much * y) / far, 0, 0];
}

/** How little light the phone has to work with: grain. */
const DARK: Partial<Record<LightKind | 'flash', number>> = { window: 0.12, lamp: 0.65, fairy: 0.8, fire: 0.85, candle: 1 };
export const nightOf = (kind?: LightKind | 'flash'): number => (kind && DARK[kind]) ?? 0;

/**
 * A main light that is this much redder than blue (as the camera would leave it, light.ts keptWarmth) is a warm one, whatever it is called: the camera balances it as it balances a lamp
 * (standingWhite.ts aimByLamp), room and all. By its name alone a window of 2800 K was taken for daylight, and white paper came out bluish: the camera took away the lamp's colour but not the
 * blue of a room that it had itself made blue. Daylight by a window is below 1.2 (6000 K: 0.96), a window of 3500 K 1.75, a lamp shade 1.9.
 */
export const WARM_FROM = 1.6;
export const warmLit = (key: V3): boolean => key[0] > WARM_FROM * key[2];

/**
 * How far the camera's white misses, times what it does in real photos: in 286 of them blue/green of white is 0.90 to 1.02 in the middle half and
 * 0.78 to 1.13 in nine of ten, in linear light; red/green less. This one number sets it.
 */
export const WHITE_MISS = 1;
/** How much light a shot takes in, times what the meter says: most a good deal more, since people tap on the card to make white paper white, now and then
 *  one is a little dark (white at 190 to 210). */
const exposed = (u: number): number => (u < 0.22 ? mix([0.96, 1.1], u / 0.22) : mix([1.12, 1.47], (u - 0.22) / 0.78));
/** Most shots miss a little and a few miss much (`more` below 1.7: a few more to the upper side; white is more often too warm than too cool). */
const seldom = (u: number, more = 1.7): number => Math.sign(u - 0.5) * Math.abs(2 * u - 1) ** (u > 0.5 ? more : 1.7);
/**
 * What the camera takes for white in the middle of the card, rgb. In photos of white paper it is never just right: warm or bluish, some a little
 * green or pink. By lamp light it is only ever too warm. (The colour of the light itself, which differs across the sheet, comes from the lamps.)
 */
export function whiteOf(a: Pick<PhotoAngle, 'white'>, night: number): V3 {
  const [warm, green] = a.white ?? [0, 0], lampLit = night > 0.5;
  // (bluish white has less red too, or it would be lilac; that happens in real photos, but as seldom as pink)
  const pink = green < 0 && warm < 0 ? 0 : green;
  // (by day it starts out a little warm: white paper itself is bluish, and in photos of it red and blue are about even)
  const r = (lampLit ? 1.014 : 1.045) + WHITE_MISS * (warm * (lampLit ? 0.044 : warm > 0 ? 0.02 : 0.09) - 0.014 * pink), b = (lampLit ? 0.95 : 0.93) - WHITE_MISS * (warm * (lampLit ? (warm > 0 ? 0.2 : 0.08) : warm > 0 ? 0.155 : 0.125) + 0.013 * pink);
  return [r, 1, b];
}
