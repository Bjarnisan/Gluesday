/**
 * The second light of a shot, from the other side and of another colour: by day a lamp that was left on, in the evening the blue of a screen or
 * a window. Under one lamp and an even haze red against blue changed by 1 % across a white sheet; in real photos of one it is 3 to 25 %. How much it is to be
 * differs from shot to shot, and how strong the lamp has to be for it follows from the light it leaves on the sheet (settle). White paper keeps as
 * much light as it had. Only for a photo that is a shot (`take`) or has a room round it (around.ts): any other is as it was, byte for byte. Pure.
 */
import { kelvinLin } from '../../../render/environment';
import { luminance, type RtLight, type V3 } from '../../scene';
import { flatOf, ROOM_SHARE, SHAPE, type Placed } from '../light';
import { unit } from '../things/mesh';
import { developed, openSky, seenOf, type Blocker } from './shade';
import { add, cross, mul } from './shapes';

/** In the finished picture the darkest place of a flat white card may have this much less light than the brightest; its bend comes on top (light.ts MOST_DARKER). */
export const DARKEST = 0.24;
/** How much red against blue changes across the card in the finished picture: in the calmest shot, in the strongest. */
export const CHANGE = [0.02, 0.3] as const;
/** The share of the light that the second lamp may have for it. */
const SECOND = [0.02, 0.3] as const;
/** Of the cast that it leaves on the middle of the card, the camera takes away this much when it balances the white. */
const BALANCED = 0.8;
/** On a card that stands, the side that faces the second lamp gets at most this much of what the front gets of the main light: it stays the darker side. */
export const SIDE = 0.15;
/** The tracer knows eight lamps. */
const MOST_LAMPS = 8;

export type Dice = (k: string) => number;

export interface Sheet {
  w: number;
  h: number;
  /** The middle of the card's face. */
  mid: V3;
  /** Where the camera is; without it whoever takes the photo sits before the card. */
  eye?: V3;
  /** It stands: its front faces the main light, and one of its sides may face the second one. */
  stands?: boolean;
}

export interface Settled {
  /** The second light's share, how much darker the darkest place of a flat white card is, how much red against blue changes over it. */
  share: number;
  darker: number;
  change: number;
}

/** Is it a light of the day? */
export const byDay = (p: Placed): boolean => !p.key || p.key.kind === 'window' || p.key.kind === 'sun' || p.key.kind === 'softbox';
/** Where the main light comes from: the way it goes, over the table. */
export function mainWay(p: Placed): V3 {
  const l = p.lamps.find((x) => !x.flash), d = l ? l.dir : p.suns[0] ? mul(p.suns[0].direction, -1) : ([0, 1, 0] as V3);
  return Math.hypot(d[0], d[1]) > 1e-3 ? unit([d[0], d[1], 0]) : [0, 1, 0];
}

/** A lamp that looks at the card (upright: a window in its wall). */
export function facing(center: V3, mid: V3, half: number, tall: number, shape: number, upright: boolean, radiance: V3): RtLight {
  const to = unit(add(mid, center, -1)), dir: V3 = upright ? unit([to[0], to[1], 0]) : to, u = unit(cross(dir, [0, 0, 1])), v = unit(cross(u, dir));
  return { center, u: mul(u, half), v: mul(v, tall), dir, radiance, shape };
}

/** The second lamp, before its strength is known (radiance 1 in its colour): across from the main light, but not behind whoever takes the photo. aside: to one side of its way instead (straight across it fills the dark side, and white gets even again). */
export function across(p: Placed, { mid, eye }: Sheet, r: Dice, aside = false): RtLight {
  const main = mainWay(p), day = byDay(p);
  const side = 2 * r('from') - 1;
  let turn = Math.atan2(main[1], main[0]) + (aside ? Math.sign(side || 1) * (1.25 + 0.7 * Math.abs(side)) : 0.45 * side);
  const off = turn - (eye ? Math.atan2(eye[1] - mid[1], eye[0] - mid[0]) : Math.PI / 2), past = Math.atan2(Math.sin(off), Math.cos(off));
  if (Math.abs(past) < 0.75) turn += (past < 0 ? -0.75 : 0.75) - past;
  const from = (far: number, el: number): V3 => add(mid, [Math.cos(turn) * Math.cos(el), Math.sin(turn) * Math.cos(el), Math.sin(el)], far);
  if (day) return facing(from(480 + 260 * r('far'), 0.5 + 0.2 * r('high')), mid, 62, 55, SHAPE.round, false, kelvinLin(2750 + 500 * r('warm')));
  return r('screen') < 0.7
    ? facing(from(330 + 270 * r('far'), 0.3 + 0.15 * r('high')), mid, 165, 100, SHAPE.plain, false, kelvinLin(7800 + 2700 * r('blue')))
    : facing(from(850 + 400 * r('far'), 0.33), mid, 190, 250, SHAPE.window, true, kelvinLin(8200 + 2500 * r('blue')));
}

/**
 * How much of the lamps' light the second one gives: as much as turns the colour by `want` over the card, unless some place got too dark (or the
 * second lamp itself made one side too bright). main, second: what a sheet shows at each place of the lamps there were, and of the second one if it
 * gave all of the light; haze: of the room there.
 */
export function settle(main: readonly V3[], second: readonly V3[], haze: readonly V3[], want: number): Settled {
  const of = (s: number): Settled => {
    const light = main.map((m, i) => [0, 1, 2].map((c) => (1 - s) * m[c] + s * second[i][c] + haze[i][c]) as V3), mid = light[(light.length - 1) / 2], white = luminance(mid);
    // (the camera balances the white by itself: that is counted as done, for the middle)
    const shown = light.map((l) => developed(l.map((x, c) => (x / white) * (white / mid[c]) ** BALANCED) as V3)), y = shown.map(luminance), rb = shown.map((l) => l[0] / Math.max(1e-6, l[2]));
    return { share: s, darker: 1 - Math.min(...y) / Math.max(...y), change: Math.max(...rb) / Math.min(...rb) - 1 };
  };
  let best = of(SECOND[0]);
  for (let s = SECOND[0]; s <= SECOND[1] + 1e-9 && best.change < want; s += 0.01) {
    const now = of(s);
    if (now.darker <= Math.max(DARKEST, best.darker)) best = now;
  }
  return best;
}

/**
 * Adds the second lamp with its share of the light (the others get that much less), given what stands in the way. Returns what the camera has to
 * multiply rgb with to take most of the new cast off the middle of the card again. A card that stands keeps all of the main light: its front gets nothing
 * back from the second lamp and would only turn grey. `haze`: what a white sheet shows of the room; `open`: of the
 * lamps if nothing stood in the way.
 */
export function shareWith(p: Placed, second: RtLight, { w, h, mid, stands }: Sheet, haze: V3, want: number, inWay: readonly Blocker[] = [], open = 0): { balance: V3; settled: Settled | null } {
  const none = { balance: [1, 1, 1] as V3, settled: null }, lamps = p.lamps.filter((l) => !l.flash);
  if (p.lamps.length >= MOST_LAMPS || p.lamps.some((l) => l.flash)) return none; // (a flash outshines it)
  const spots = Array.from({ length: 35 }, (_, i): V3 => [mid[0] + w * (-0.47 + (0.94 * (i % 5)) / 4), mid[1] + h * (-0.47 + (0.94 * Math.floor(i / 5)) / 6), mid[2]]), m = 17;
  const suns = p.suns.reduce<V3>((a, l) => add(a, l.color), [0, 0, 0]);
  const got = spots.map((q) => lamps.reduce<V3>((a, l) => add(a, l.radiance, seenOf(l, q, inWay)), suns)), white = luminance(lamps.reduce<V3>((a, l) => add(a, l.radiance, flatOf(l, mid)), suns));
  if (white < 1e-6) return none;
  // (as strong as all the lamps there were, on the middle of the card; most of a shadow that lies there counts as well)
  const whole = luminance(second.radiance) * Math.max(0.75 * flatOf(second, mid), seenOf(second, mid, inWay, undefined, 18));
  second.radiance = mul(second.radiance, white / Math.max(1e-9, whole));
  const two = spots.map((q) => mul(second.radiance, seenOf(second, q, inWay, undefined, 18))), sky = spots.map((q) => mul(haze, inWay.length ? openSky(q, inWay) : 1));
  const settled = settle(got, two, sky, want), kept = stands ? 1 : 1 - settled.share, s = stands ? Math.min(settled.share / (1 - settled.share), (SIDE * upright(p, mid)) / Math.max(1e-9, luminance(second.radiance) * seenOf(second, mid, [], sideOf(second)))) : settled.share;
  for (const l of lamps) l.radiance = mul(l.radiance, kept);
  for (const l of p.suns) l.color = mul(l.color, kept);
  second.radiance = mul(second.radiance, s);
  p.lamps.push(second);
  const before = add(got[m], sky[m]), after = add(add(mul(got[m], kept), two[m], s), sky[m]);
  // (and it takes in more light when somebody stands in it)
  const more = open ? Math.min(1.6, Math.max(1, (open + luminance(haze)) / luminance(after))) : 1;
  return { balance: before.map((x, c) => more * (x / luminance(before) / (after[c] / luminance(after))) ** BALANCED) as V3, settled };
}

/** The way an upright sheet faces that looks at a lamp. */
export const sideOf = (l: RtLight): V3 => (Math.hypot(l.dir[0], l.dir[1]) > 1e-3 ? unit([-l.dir[0], -l.dir[1], 0]) : [0, -1, 0]);
/** What an upright white sheet shows of the main light if it faces it. */
export function upright(p: Placed, at: V3): number {
  const n = mul(mainWay(p), -1);
  return p.lamps.reduce((a, l) => a + (l.flash ? 0 : luminance(l.radiance) * seenOf(l, at, [], n)), 0)
    + p.suns.reduce((a, l) => a + (luminance(l.color) * Math.max(0, l.direction[0] * n[0] + l.direction[1] * n[1])) / Math.max(0.2, l.direction[2]), 0);
}

/** What a white sheet at p shows of all the lamps. */
export const litBy = (p: Placed, at: V3, inWay: readonly Blocker[] = []): number =>
  p.lamps.reduce((a, l) => a + luminance(l.radiance) * seenOf(l, at, inWay), 0) + p.suns.reduce((a, l) => a + luminance(l.color), 0);

/** What a white sheet shows of the room by its share in this shot, before the lamps are changed against it (light.ts shareOut). warm: keptWarmth. */
export const hazeOf = (p: Placed, mid: V3, warm: V3): V3 => tinted(p.shotTint, warm, (litBy(p, mid) * p.room) / (1 - p.room));
/** And after that: the room picture as it is made. */
export const hazeIn = (p: Placed, warm: V3): V3 => tinted(p.roomTint, warm, (p.white * ROOM_SHARE) / (1 - ROOM_SHARE));
const tinted = (a: V3, b: V3, y: number): V3 => { const c = a.map((x, k) => x * b[k]) as V3; return mul(c, y / Math.max(1e-6, luminance(c))); };

/** How strongly the colour changes over the card in this shot: every size alike, the calmest is nearly even. The first shot of a card shows it clearly, not strongly. */
export const wanted = (r: Dice, shot = 1): number => (shot ? CHANGE[0] + (CHANGE[1] - CHANGE[0]) * r('change') : 0.14 + 0.07 * r('change'));

/** The second light of a shot without a room round it. The camera takes the colour of the middle away by itself (light.ts whiteAt). hard: ShotLight; beside a
 *  hard light it gives less, or it would shine into the shadows and make them pale and orange. */
export function addSecond(p: Placed, at: Sheet, warm: V3, r: Dice, shot = 1, hard = 0): void {
  shareWith(p, across(p, at, r, true), at, hazeOf(p, at.mid, warm), wanted(r, shot) * (0.85 - 0.55 * hard));
}
