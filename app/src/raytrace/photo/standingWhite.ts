/**
 * The white of a card, above all of one that stands. The camera was set by the light on the table; an upright page gets quite another mix (the lamp that was left on shines on the table and past the page,
 * the room gives half), so that by a bluish window white card came out clearly blue (red against green 0.90). A camera goes by what is in its picture: the pages it sees. And the white
 * of every card in the evening: a camera leaves white paper by a lamp a little warm (aimByLamp), never beige. Pure.
 */
import { luminance, type V3 } from '../scene';
import { whiteOf } from './casual';
import { flatOf, type Placed } from './light';
import { blocked, seenOf, type Blocker } from './places/shade';
import { cross } from './places/shapes';
import { unit } from './things/mesh';

/** The middle of a page and where it looks (shape/standing.ts Stood.seen). */
export type Page = readonly [V3, V3];
/** What the table gives an upright page of its own light, and each inside page the other. */
const FLOOR = 0.25, OTHER = 0.35;
/** The owner's limits for white by day: red/green, blue/green, least and most. */
export const WHITE_DAY = [[0.94, 1.08], [0.7, 1.15]] as const;
/** And by lamp, candle or fire. (Until 25 Dec only the camera's own error was held against these; the colour of the lamp that it left in the picture came on top, and white paper was 1.25 and
 *  0.67 by a lamp, 1.42 and 0.61 by a fire: beige.) */
export const WHITE_LAMP = [[0.94, 1.08], [0.7, 1.05]] as const;
type Limits = readonly (readonly [number, number])[];
/** Kept back of them, for what the lens shifts between the middle of the picture and that of a page (casual.ts lensTint), and for what this reckoning leaves out. */
const KEPT_BACK = [0.015, 0.03] as const;
/** White card by itself in a picture, against the colour the camera was set to: a little bluish (measured in lying shots: red/green 0.95 to 0.98, blue/green 1.06 to 1.09 of it). */
const LYING: V3 = [0.97, 1, 1.075];
/** And of one that stands: it sees more of the lower, warmer half of a window (wgsl.ts glow), and is nearly white. */
const STANDING: V3 = [0.99, 1, 1.015];
/** And of any card by lamp light (measured in finished pictures of a bare card at nine places by lamp, candles and fire: 0.96 to 0.98 and 1.07 to 1.08 of it). */
const BY_LAMP: V3 = [0.97, 1, 1.075];
/** And of a card that stands by lamp light: the wood before it is lit from low down and throws its colour on the page (finished pictures, three shots by lamp and three by candles: 1.07 to 1.12 and 0.92 to 0.97 of what was asked). */
const UP_BY_LAMP: V3 = [1.095, 1, 0.95];
/** Up to this share of the way from the middle to a limit a shot keeps its colour; beyond, it is brought down smoothly, so that shots do not gather at the limit. */
const FREE = 0.7;

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], to = (a: V3, b: V3): V3 => [b[0] - a[0], b[1] - a[1], b[2] - a[2]];

/** Spots of a page, in halves of it from its middle. */
const SPOTS = [-0.66, 0, 0.66].flatMap((a) => [-0.75, -0.25, 0.25, 0.75].map((b) => [a, b] as const));
/** A page as a flat board: where its spots are, and two triangles that may be in the way of a lamp. */
const board = ([q, n]: Page, size: readonly [number, number]): { at: (a: number, b: number) => V3; body: Blocker } => {
  const u = unit(Math.hypot(n[0], n[1]) > 1e-3 ? [-n[1], n[0], 0] : [1, 0, 0]), v = cross(n, u), at = (a: number, b: number): V3 => [0, 1, 2].map((k) => q[k] + (a * size[0] * u[k] + b * size[1] * v[k]) / 2) as V3;
  const [a, b, c, d] = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
  return { at, body: { ball: [...q, Math.hypot(...size) / 2 + 0.1], tri: Float64Array.from([...a, ...b, ...c, ...a, ...c, ...d]) } };
};

/** What white paper shows at some spots of each page that is seen from `eye` (a white sheet on the table at `mid`: 1), before shareOut. size: of a page, mm. sky: the room's own
 *  colour from the side a page looks to, against what it is taken for (roomTint): under a snowy sky it is bluer. */
export function onPages(p: Placed, mid: V3, warm: V3, pages: readonly Page[], size: readonly [number, number], eye: V3, sky: (n: V3) => V3 = () => [1, 1, 1]): V3[] {
  const once = pages.filter((q, i) => pages.indexOf(q) === i), boards = once.map((q) => board(q, size)), by = boards.map((b) => b.body), seen = once.map((q, i) => ({ q, at: boards[i].at })).filter(({ q }) => dot(to(q[0], eye), q[1]) > 0);
  const sum = (f: (l: Placed['lamps'][number]) => number, s: (d: V3) => number): V3 => {
    const lamps = p.lamps.map(f), suns = p.suns.map((l) => s(l.direction));
    return [0, 1, 2].map((c) => p.lamps.reduce((a, l, i) => a + l.radiance[c] * lamps[i], 0) + p.suns.reduce((a, l, i) => a + l.color[c] * suns[i], 0)) as V3;
  };
  const table = sum((l) => flatOf(l, mid), () => 1), own = (1 - p.room) / Math.max(1e-9, luminance(table)), rooms = (n: V3): V3 => { const c = p.shotTint.map((x, i) => x * warm[i]) as V3, k = sky(n), t = c.map((x, i) => x * k[i]) as V3, s = (p.room * luminance(c)) / Math.max(1e-9, luminance(t)); return t.map((x) => x * s) as V3; }, flat = rooms([0, 0, 1]);
  const own2 = seen.map(({ q }) => rooms(q[1]));
  const light = seen.map(({ q: [, n], at }, i) => SPOTS.map(([a, b]) => {
    const spot = at(a, b), up = 0.5 + 0.5 * n[2], room = own2[i], far = (d: V3): V3 => d.map((x) => x * 1000) as V3;
    const lamps = sum((l) => seenOf(l, spot, by, n, 8), (d) => (dot(d, n) > 0 && !blocked(spot, far(d), by) ? dot(d, n) / Math.max(0.05, d[2]) : 0));
    return lamps.map((x, c) => own * x + up * room[c] + FLOOR * (1 - up) * (own * table[c] + flat[c])) as V3;
  }));
  const whole = light.map((spots) => [0, 1, 2].map((c) => spots.reduce((a, x) => a + x[c], 0) / spots.length) as V3);
  const faces = (i: number, j: number): boolean => dot(seen[i].q[1], to(seen[i].q[0], seen[j].q[0])) > 1e-6 && dot(seen[j].q[1], to(seen[j].q[0], seen[i].q[0])) > 1e-6;
  return light.flatMap((spots, i) => spots.map((x) => x.map((v, c) => v + whole.reduce((a, y, j) => a + (faces(i, j) ? OTHER * y[c] : 0), 0)) as V3));
}

/** What is at least this much as light as the lightest spot is the white of the picture. Deeper shade has the colour of what lights it: a lamp, the sky. */
const WHITE_FROM = 0.5;
export const inLight = (light: readonly V3[]): V3[] => { const most = Math.max(...light.map(luminance)); return light.filter((l) => luminance(l) >= WHITE_FROM * most); };

/** How near the limits white is where it is worst: 0 in the middle between them, 1 at a limit. */
export const PAPER = { LYING, STANDING, BY_LAMP, UP_BY_LAMP };
export function strayed(white: V3, spots: readonly V3[], back: readonly [number, number] = [0, 0], paper = STANDING, limits: Limits = WHITE_DAY): number {
  return Math.max(...spots.flatMap((q) => [0, 2].map((c, i) => {
    const [a, b] = limits[i], x = (white[c] * q[c] * paper[c]) / (white[1] * q[1]);
    return Math.abs(x - (a + b) / 2) / ((b - a) / 2 - back[i]);
  })));
}

/** Smoothly down: what is above `free` comes ever closer to 1 and never reaches it. */
const eased = (x: number, free: number): number => (x <= free ? x : free + ((1 - free) * (x - free)) / (x - free + 0.5));
/** How far apart two lit places of white may be in colour, against the room between the limits: up to APART[0] as they are, never more than APART[1]. */
const APART = [0.3, 0.75] as const;

/** From this much blue against red on (times) a light by day is a cool one: a snowy sky, not the window. Up to COOL[1] it gets cooler. */
const COOL = [1.1, 1.35] as const;
/** What white is to be under this light (its colour on a sheet, rgb): by a window what whiteOf says, by a snowy sky a little cool, for that is how one knows it. `missed`: how far the
 *  camera misses in this shot; by a cool light less than half as far, or the shot would be of another day. cool: 0..1. */
export function aimOf(light: V3, white: [number, number], stands = false): { aim: V3; missed: V3; cool: number } {
  const cool = Math.min(1, Math.max(0, Math.log(Math.max(1e-6, light[2]) / Math.max(1e-6, light[0]) / COOL[0]) / Math.log(COOL[1] / COOL[0]))), as = (c: number): number => (stands ? (LYING[c] / STANDING[c]) ** cool : 1), by: V3 = [(1 - 0.05 * cool) * as(0), 1, (1 + 0.095 * cool) * as(2)], calm = 1 - 0.9 * cool;
  const of = (k: number): V3 => whiteOf({ white: [white[0] * k, white[1] * k] }, 0).map((x, c) => x * by[c]) as V3;
  return { aim: of(0), missed: of(calm), cool };
}

/** How red the main light is against blue as the camera would leave it (light.ts keptWarmth) for a lamp shade, and for a flame. */
const FLAME = [1.9, 2.9] as const;
/** A window with warm light is not a lamp: halfway between what the camera made of it as daylight (bluish) and as a lamp (owner, 26 Dec: "The card looks too yellow now. Somewhere midway between the before and after"). Times the aim by lamp; and it misses by less, or some shots would be as yellow again. */
const BY_WINDOW: V3 = [0.982, 1, 1.11], WINDOW_MISS = 0.4;
/** The same for a lamp, a candle or a fire. In photos of white paper by lamp light the camera takes most of the colour away: lit paper is at red/green 1.00 to 1.09, blue/green 0.82 to 0.91 in the
 *  ones that look white (references 16 and 20: a letter under a lamp, a notebook, envelopes). So: a warm white, by a flame warmer than under a lamp shade. stands: less of it, for the wood adds the rest. */
export function aimByLamp(light: V3, white: readonly [number, number], stands = false, window = false): { aim: V3; missed: V3 } {
  if (window) white = [white[0] * WINDOW_MISS, white[1] * WINDOW_MISS];
  const flame = Math.min(1, Math.max(0, Math.log(Math.max(1e-6, light[0]) / Math.max(1e-6, light[2]) / FLAME[0]) / Math.log(FLAME[1] / FLAME[0]))), on: V3 = stands ? UP_BY_LAMP : [1, 1, 1], aim: V3 = [(1.032 + 0.016 * flame) / on[0], 1, (0.88 - 0.08 * flame) / on[2]], calm = 1 - 0.3 * flame;
  if (window) for (const c of [0, 2]) aim[c] *= BY_WINDOW[c];
  const none = whiteOf({ white: [0, 0] }, 1), miss = whiteOf({ white: [white[0] * calm, white[1] * calm] }, 1);
  return { aim, missed: aim.map((x, c) => (x * miss[c]) / none[c]) as V3 };
}

/** What the camera makes of white in this shot. */
export interface Balance {
  /** The colour of the light on the pages, which the camera takes away. */
  away: V3;
  /** How far it misses. */
  white: V3;
  /** How much of the colour that lamps and room have against each other is left out (evened). */
  even: number;
}
/** white: how far it would miss, aim: what it is to be without that (aimOf). Every lit spot of the pages stays inside the limits: lamps of very different colours come closer to each other, and the camera misses by less.
 *  takes: what the camera takes away, when that is settled (a card that lies, by day). limits, paper: by lamp others (WHITE_LAMP). */
export function whiteOnPages(light: readonly V3[], white: V3, aim: V3, takes?: V3, limits: Limits = WHITE_DAY, paper = takes ? LYING : STANDING): Balance {
  const lit = inLight(light), all = [0, 1, 2].map((c) => lit.reduce((a, l) => a + l[c], 0)) as V3, y = luminance(all), away = takes ?? (all.map((x) => x / y) as V3);
  const rest = lit.map((l) => { const s = luminance(l); return l.map((x, c) => x / (s * away[c])) as V3; });
  const span = (k: number, c: number): [number, number] => { const x = rest.map((q) => (1 + (q[c] - 1) * k) / (1 + (q[1] - 1) * k)); return [Math.min(...x), Math.max(...x)]; };
  const apart = (k: number): number => Math.max(...[0, 2].map((c, i) => { const [a, b] = span(k, c), [m, n] = limits[i]; return (((b - a) / (b + a)) * (m + n)) / (n - m - 2 * KEPT_BACK[i]); }));
  const most = (f: (k: number) => number, want: number): number => { if (f(1) <= want) return 1; let a = 0, b = 1; for (let i = 0; i < 20; i++) { const k = (a + b) / 2; if (f(k) < want) a = k; else b = k; } return a; };
  const keep = most(apart, APART[1] * eased(apart(1) / APART[1], APART[0] / APART[1])), left = rest.map((q) => q.map((x) => 1 + (x - 1) * keep) as V3);
  // (each light keeps its own aim, moved only as far as its spots need to be well inside; not to the middle between the limits, or every light would have the same white)
  const base = [0, 1, 2].map((c) => {
    if (c === 1) return 1;
    const [a, b] = span(keep, c).map((x) => x * paper[c]), [m, n] = limits[c / 2], in_ = KEPT_BACK[c / 2] + 0.1 * (n - m), least = (m + in_) / a, most = (n - in_) / b;
    return least > most ? (m + n) / (a + b) : Math.min(most, Math.max(least, aim[c] / aim[1]));
  }) as V3;
  const by = (k: number): V3 => base.map((m, c) => m + (white[c] / white[1] - m) * k) as V3, far = strayed(white, left, KEPT_BACK, paper, limits);
  return { away, white: far <= FREE ? white : by(most((k) => strayed(by(k), left, KEPT_BACK, paper, limits), eased(far, FREE))), even: 1 - keep };
}

/** Lamps and room closer to the colour `away`, each as bright as it was: before shareOut. */
export function evened(p: Placed, { away, even }: Balance, warm: V3): void {
  if (!(even > 0)) return;
  const near = (x: V3, to: V3): V3 => { const k = luminance(x) / Math.max(1e-9, luminance(to)); return x.map((v, c) => v + (to[c] * k - v) * even) as V3; };
  for (const l of p.lamps) l.radiance = near(l.radiance, away);
  for (const l of p.suns) l.color = near(l.color, away);
  p.shotTint = near(p.shotTint, away.map((x, c) => x / warm[c]) as V3);
}
