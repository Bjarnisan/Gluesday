/**
 * How uneven the light on a card may be in the finished picture. A window or a lamp stands as near as a real one does (light.ts FALL_OFF), and together with the bend of the
 * card, the second lamp and the colour of the paper that may come to more than the owner allows. Then the main light goes further away, just as far as it takes: a white
 * sheet in the middle of the card keeps its light, and every shadow its place and its edge. Of a card that stands each page is looked at by itself: that its pages are not alike, and that one shades the other, is what makes it stand. Pure.
 */
import type { Project } from '../../../model/types';
import { hexToRgb } from '../../../render/util';
import { luminance, type RtLight, type V3 } from '../../scene';
import { MOST_DARKER, type Placed } from '../light';
import { metered } from '../meter';
import { developed, seenOf, type Blocker } from './shade';
import type { Sheet } from './second';

/** This much is kept back for what is not reckoned here: the grain, where in the picture the card lies, light that comes back from the table. (With 0.02 five of 34 finished photos by lamp were at 31 and 32 %, with 0.05 one at 30.) */
const KEPT_BACK = 0.06;
/** The lens takes so much of the light from the corners of the card (device.ts corner; the card fills three quarters of the picture). */
const LENS = 0.07;
/** Places looked at, each way; the slope of the sheet there is that over so many mm to either side. */
const N = 7, OVER = 9;
/** The main light goes no further away than this many times. */
const FURTHEST = 12;
/** Where that is not enough, the slope of a bent card is what is dark: then the light comes from higher up, by so much at a time, at most so often. */
const HIGHER = (2 * Math.PI) / 180, STEPS = 10;

/** The same light from k times as far: as bright in the middle, and as large as seen from there. */
export function further(l: RtLight, mid: V3, k: number): RtLight {
  const by = (v: V3): V3 => v.map((x) => x * k) as V3;
  return { ...l, center: l.center.map((x, i) => mid[i] + (x - mid[i]) * k) as V3, u: by(l.u), v: by(l.v) };
}

/** The same light from higher up, by so many radians: as bright in the middle. */
export function higher(l: RtLight, mid: V3, by: number): RtLight {
  const d = l.center.map((x, i) => x - mid[i]) as V3, flat = Math.max(1e-6, Math.hypot(d[0], d[1])), hx = d[0] / flat, hy = d[1] / flat, c = Math.cos(by), s = Math.sin(by);
  const up = (v: V3): V3 => { const h = v[0] * hx + v[1] * hy, k = h * c - v[2] * s - h; return [v[0] + k * hx, v[1] + k * hy, v[2] * c + h * s]; };
  const at = up(d), to: RtLight = { ...l, center: [mid[0] + at[0], mid[1] + at[1], mid[2] + at[2]], u: up(l.u), v: up(l.v), dir: up(l.dir) }, k = seenOf(l, mid, [], [0, 0, 1], 8) / Math.max(1e-12, seenOf(to, mid, [], [0, 0, 1], 8));
  return { ...to, radiance: l.radiance.map((x) => x * k) as V3 };
}

/** The colour of the card, linear. One with a picture on it counts as white. */
export function paperOf({ background: b }: Pick<Project, 'background'>): V3 {
  return b.imageAssetId ? [0.85, 0.85, 0.85] : (hexToRgb(b.paper.tint ?? b.color).map((v) => Math.min(0.85, v ** 2.2)) as V3);
}

/** How much of the light a photo of this card takes in, about: by day, by lamp (night 0..1, exposure: light.ts exposureOf). */
export const takenIn = (paper: V3, night: number, exposure: number): number => Math.min(0.97, 0.89 * metered(luminance(paper), night) * exposure);

/** A page of a card that stands: its middle and where it looks (shape/standing.ts Stood.seen). */
export type Page = readonly [V3, V3];
/** The same for the pages that the main light falls on: the darkest ninth against the lightest one of each, and the worst of them. size: of a page, mm. What the pages take from each other is not in it. */
export function darkerPages(p: Placed, pages: readonly Page[], [wide, tall]: readonly [number, number], haze: V3, paper?: V3, bright?: number): number {
  const main = p.lamps.find((l) => !l.flash), room = luminance(haze);
  return pages.reduce((worst, [mid, n]) => {
    if (!main || (main.center[0] - mid[0]) * n[0] + (main.center[1] - mid[1]) * n[1] + (main.center[2] - mid[2]) * n[2] <= 0) return worst;
    const flat = Math.hypot(n[0], n[1]), u: V3 = flat > 1e-3 ? [-n[1] / flat, n[0] / flat, 0] : [1, 0, 0], v: V3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const light = [-0.66, 0, 0.66].flatMap((b) => [-0.66, 0, 0.66].map((a) => { const q = mid.map((x, i) => x + (a * wide * u[i] + b * tall * v[i]) / 2) as V3; return 0.6 * room + p.lamps.reduce((s, l) => s + luminance(l.radiance) * seenOf(l, q, [], n, 8), 0); })), most = Math.max(...light, 1e-9);
    const shown = light.map((x) => luminance(developed((paper ?? [0.85, 0.85, 0.85]).map((c) => (c / 0.85) * (x / most)) as V3, bright)));
    return Math.max(worst, 1 - (Math.min(...shown) / Math.max(...shown)) * (1 - LENS / 2));
  }, 0);
}

/** The darkest place of a sheet against its lightest one, in real photos of sheets that lie: of 19 by day, of 14 by lamp, from the calmest to the most uneven one (one in ten each way is left out). */
const REAL_DAY = [0.09, 0.15, 0.26, 0.31, 0.55] as const, REAL_LAMP = [0.1, 0.23, 0.38, 0.57, 0.64] as const;
/** The most one side of a card may be darker in this photo: u 0..1 is one throw for the shot. As often calm and as often uneven as real photos. */
export function mostDarker(day: boolean, u: number): number {
  const real = day ? REAL_DAY : REAL_LAMP, x = Math.min(0.9999, Math.max(0, u)) * (real.length - 1), i = Math.floor(x);
  // (by day the light falls off less by itself: a calm limit as well would make our days calmer than real ones)
  return Math.max(day ? MOST_DARKER : 0.18, real[i] + (real[i + 1] - real[i]) * (x - i));
}

/** So much of it is kept for a shadow that comes on top (shadow.ts). */
const FOR_SHADOW = 0.1;
/** The most one side of a lying card may be darker than another by this reckoning, and before something takes light from it. */
export const leftOf = (most: number, shadow = false): number => most - (shadow ? FOR_SHADOW : KEPT_BACK);

export type Up = ((x: number, y: number) => number) | null;

/**
 * How much darker the darkest ninth of the card (a side or a corner of it) is than the lightest one, in the finished picture: 0..1. haze: what a white sheet shows of the room;
 * up: how high the sheet lies at x, y, mm from its top left corner; paper: its colour, linear; bright: how much of the light the camera takes in (developed): the darker the photo, the less its curve hides; by: what is in the way of the main light.
 */
export function darker(p: Placed, at: Sheet, haze: V3, up: Up = null, paper: V3 = [0.85, 0.85, 0.85], bright?: number, by: readonly Blocker[] = []): number {
  const main = p.lamps.find((l) => !l.flash), { w, h, mid } = at, sums = new Float64Array(9), counts = new Float64Array(9), light: number[] = [], room = luminance(haze);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = w * (0.04 + (0.92 * i) / (N - 1)), y = h * (0.04 + (0.92 * j) / (N - 1)), x0 = Math.max(0, x - OVER), x1 = Math.min(w, x + OVER), y0 = Math.max(0, y - OVER), y1 = Math.min(h, y + OVER);
    const dx = up ? (up(x1, y) - up(x0, y)) / (x1 - x0) : 0, dy = up ? (up(x, y1) - up(x, y0)) / (y1 - y0) : 0, k = Math.hypot(dx, dy, 1), n: V3 = [-dx / k, -dy / k, 1 / k], q: V3 = [mid[0] - w / 2 + x, mid[1] - h / 2 + y, mid[2]];
    let v = room;
    for (const l of p.lamps) v += luminance(l.radiance) * seenOf(l, q, l === main ? by : [], n, 8);
    for (const l of p.suns) v += (luminance(l.color) * Math.max(0, l.direction[0] * n[0] + l.direction[1] * n[1] + l.direction[2] * n[2])) / Math.max(0.05, l.direction[2]);
    light.push(v * (1 - 0.5 * LENS * ((2 * x / w - 1) ** 2 + (2 * y / h - 1) ** 2)));
  }
  const most = Math.max(...light, 1e-9), third = (i: number): number => Math.min(2, Math.floor((3 * i) / N));
  light.forEach((v, i) => {
    const k = 3 * third(Math.floor(i / N)) + third(i % N);
    sums[k] += luminance(developed(paper.map((c) => (c / 0.85) * (v / most)) as V3, bright));
    counts[k]++;
  });
  const parts = Array.from(sums, (s, k) => s / counts[k]);
  return 1 - Math.min(...parts) / Math.max(...parts, 1e-9);
}

/** Moves the main light away until no side or corner of the card is darker than `limit` (mostDarker) allows. Returns how much darker one is then. */
export function within(p: Placed, at: Sheet, haze: V3, up: Up = null, paper?: V3, bright?: number, shadow = false, pages?: readonly Page[], size: readonly [number, number] = [at.w, at.h], limit = MOST_DARKER): number {
  const most = leftOf(limit, shadow), look = (): number => (pages ? darkerPages(p, pages, size, haze, paper, bright) : darker(p, at, haze, up, paper, bright));
  const i = p.lamps.findIndex((l) => !l.flash), now = look();
  if ((at.stands && !pages) || i < 0 || now <= most) return now;
  const was = p.lamps[i], to = (k: number): number => {
    p.lamps[i] = further(was, at.mid, k);
    return look();
  };
  let near = 1, far = FURTHEST;
  const least = to(far);
  if (least > most) {
    // (seldom: about one shot in a hundred)
    let now = least;
    for (let n = 1; n <= STEPS && now > most; n++) {
      p.lamps[i] = higher(further(was, at.mid, far), at.mid, n * HIGHER);
      now = look();
    }
    return now;
  }
  for (let n = 0; n < 7; n++) {
    const k = Math.sqrt(near * far);
    if (to(k) > most) near = k; else far = k;
  }
  return to(far);
}
