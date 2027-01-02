/**
 * A photo with the flash ("I think adding an option for photo with flash will make cards look more real", owner, 2 Jan; RND-278): the small light beside the lens of a phone. The room is
 * worked out as for any photo, with its window or lamp and all that keeps the card evenly lit (light.ts, places/limit.ts); this light is added after that, so nothing of it is evened out:
 * bright where the phone is near and dark towards the far corners, narrow sharp shadows on one side, and a small burnt-out spot wherever something that shines faces the phone. The room is
 * what fills the shadows and what mirrors show, and it is nearly dark. The camera sets itself by the flash: white paper is as light as in any photo here where the flash is brightest on the
 * card, and the rest falls off from there.
 *
 * The flash of a camera look (Light tab) is another thing, for Standard and 3D paper. In a photo this one takes its place.
 */
import { captureLighting } from '../../model/capture';
import type { Project } from '../../model/types';
import { renderedCapture } from '../../render/capture/caps';
import { hash01 } from '../../render/util';
import type { PhotoAngle } from './camera';
import { luminance, type RtCamera, type RtLight, type V3 } from '../scene';
import { SHAPE, type Placed } from './light';
import { seenOf } from './places/shade';

/**
 * All there is to set. Measured: a Galaxy S25, 2 Jan 2027, three series of a bare wall and of things on a table, each with the same settings with the flash and without; the one less the other, from
 * the untouched picture of the sensor with the lens's own dark corners taken out.
 */
export const FLASH = {
  /** From the lens to the light, mm, for a phone held upright: to the left and up. On its side the phone is turned to the left. (Galaxy S25, measured 2 Jan 2027, fitted to two views of a wall at once.)
   *  So a shadow falls to the right and down, 7 to 12 % as wide as its piece is high. */
  beside: 13,
  above: 20,
  /** The phone's lens: 5.4 mm before a picture of 8.16 x 6.12 mm (Galaxy S25, measured 2 Jan 2027), so 74 degrees along the long side. Seen so wide, the corners of a picture from above get a good deal
   *  less of the light than its middle. */
  view: 74,
  /** No nearer than this, mm: a hand with a phone stays clear of the card, and zooms. By eye. */
  nearest: 140,
  /** Width of the light, mm. (Not measured: the window over the LED.) */
  size: 4,
  /** The beam: what it gives falls with this power of the cosine off its axis, and with nothing else but the way there and the slant of what it falls on. (Galaxy S25, measured 2 Jan 2027: a bare
   *  matt light would be 1. The corners of a picture from nearly above have a third to two thirds of its brightest place, from the side down to a tenth.) */
  beam: 0.5,
  /** The room's light against all of it, on white paper at the brightest place of the card. By night (Galaxy S25, measured 2 Jan 2027: 1 to 4.5 % in red, 1 to 3 in green, 0.6 to 2 in blue); by day not measured yet. */
  roomByNight: 0.03,
  roomByDay: 0.15,
  /** How much of a lamp's own colour is left: the camera's white goes by the flash, so lamp light is orange beside it. */
  roomColour: 0.8,
  /** Its colour as the camera leaves it, so that white paper (which is a little blue here) comes out neutral with a breath of violet. (Galaxy S25, measured 2 Jan 2027: 1 to 2 % more red and blue than green.) */
  white: [1.03, 1, 0.99],
} as const;

/** How far a phone leans in a photo with the flash, degrees to either side and up or down: nobody holds it dead straight, and by this light it shows, for the brightest place moves with it. */
const LEAN = [6, 3] as const;
/**
 * `a` as shot number `take` of a card is held with the flash, on top of its own way of being held (casual.ts): "Hold the camera differently" gives another one. Close up as it is: that is held
 * in many ways already, and no word may be cut off. From low down never lower.
 */
export function leaned(a: PhotoAngle, id: string, take: number): PhotoAngle {
  if (a.clean || a.at) return a;
  const u = (k: string, step: number): number => (2 * ((hash01(id, 'lean', a.id, k) + take * step) % 1)) - 1, down = LEAN[1] * u('down', 0.754878);
  // (from above only: from the side the far end is dark enough as it is)
  return { ...a, ...(a.tilt < 20 ? { own: { view: FLASH.view, nearest: FLASH.nearest } } : {}), lean: [LEAN[0] * u('side', 0.618034), a.tilt > 45 ? -Math.abs(down) : down] };
}

/** The camera look of this card has a flash of its own, and it is on. */
export const hasFlash = (p: Pick<Project, 'finish'>): boolean => !!captureLighting(renderedCapture(p)).cameraFlash;

/** How much of the light is the room's. `night`: casual.ts nightOf, 0.12 by a window, 0.65 by a lamp, 1 by a candle. */
export const roomShare = (night: number): number => FLASH.roomByDay + (FLASH.roomByNight - FLASH.roomByDay) * Math.min(1, Math.max(0, (night - 0.12) / 0.88));

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: V3): V3 => v.map((x) => x / Math.hypot(...v)) as V3;

/** The light where it is on the phone that `camera` is in, of radiance 1. `upright`: the picture is higher than it is wide. */
export function led(camera: RtCamera, upright: boolean): RtLight {
  const right = unit(camera.right), down = unit(camera.down), dir = unit(camera.forward);
  // (turned to the left, what was on the left is below and what was above is on the left)
  const [x, y] = upright ? [-FLASH.beside, -FLASH.above] : [-FLASH.above, FLASH.beside];
  return {
    center: camera.eye.map((e, i) => e + x * right[i] + y * down[i]) as V3, dir,
    u: right.map((v) => (v * FLASH.size) / 2) as V3, v: down.map((v) => (-v * FLASH.size) / 2) as V3,
    radiance: [1, 1, 1], shape: SHAPE.flash, beam: FLASH.beam, flash: true,
  };
}

/** What a white sheet at p that faces n shows of it. (As good as a point: it is a hundred times as far away as it is wide.) */
export function ofFlash(l: RtLight, p: V3, n: V3 = [0, 0, 1]): number {
  const d = l.center.map((x, i) => x - p[i]) as V3, far = Math.hypot(...d), off = Math.max(0, -dot(d, l.dir) / far), on = Math.max(0, dot(d, n) / far);
  return (4 * Math.hypot(...l.u) * Math.hypot(...l.v) * on * off ** (l.beam ?? 1)) / (far * far * Math.PI);
}

/** A place on the card, and the way it faces. */
export type Spot = readonly [V3, V3];
/** Places all over a page, `n` each way: its middle, the way it faces, how wide and high it is. */
export function spotsOn(mid: V3, face: V3, wide: number, high: number, n = 7): Spot[] {
  const flat = Math.hypot(face[0], face[1]), u: V3 = flat > 1e-3 ? [-face[1] / flat, face[0] / flat, 0] : [1, 0, 0];
  const v: V3 = flat > 1e-3 ? [face[1] * u[2] - face[2] * u[1], face[2] * u[0] - face[0] * u[2], face[0] * u[1] - face[1] * u[0]] : [0, 1, 0];
  const at = Array.from({ length: n }, (_, i) => (i + 0.5) / n - 0.5);
  return at.flatMap((b) => at.map((a): Spot => [mid.map((x, i) => x + a * wide * u[i] + b * high * v[i]) as V3, face]));
}
/** Does the camera see that place? (What may be in the way is not asked.) */
export function inSight(c: RtCamera, [p, n]: Spot): boolean {
  const d = p.map((x, i) => x - c.eye[i]) as V3, f = dot(d, c.forward);
  return f > 0 && dot(d, n) < 0 && Math.abs(dot(d, c.right) / f) <= dot(c.right, c.right) && Math.abs(dot(d, c.down) / f) <= dot(c.down, c.down);
}
/** Where the flash is brightest on what is seen of the card. */
export function brightest(camera: RtCamera, upright: boolean, spots: readonly Spot[]): Spot {
  const l = led(camera, upright), seen = spots.filter((s) => inSight(camera, s));
  return (seen.length ? seen : spots).reduce((a, b) => (ofFlash(l, ...b) > ofFlash(l, ...a) ? b : a));
}

/**
 * Adds the flash to the lamps of a shot that is otherwise finished, so strong that the room has only its share (`share`) there (`at`: brightest). `room`: what a white sheet
 * there shows of the room's own light, each colour; `more`: what the camera takes in more of each colour (light.ts shareOut). Returns how light white paper is there now, as the camera sees it.
 */
export function addFlash(p: Placed, camera: RtCamera, upright: boolean, at: Spot, room: V3, more: V3, share: number): number {
  const l = led(camera, upright), all = luminance(room.map((x, c) => x * more[c]) as V3) / share, white = FLASH.white.map((x) => x / luminance([...FLASH.white]));
  l.radiance = more.map((x, c) => (((1 - share) * all) / Math.max(1e-12, ofFlash(l, ...at)) / x) * white[c]) as V3;
  p.lamps.push(l);
  return all;
}

/** What a white sheet at p that faces n shows of lamps and suns. */
export function ofLamps(p: Placed, at: V3, n: V3): V3 {
  const s: V3 = [0, 0, 0];
  for (const l of p.lamps) { const f = seenOf(l, at, [], n); for (let c = 0; c < 3; c++) s[c] += l.radiance[c] * f; }
  for (const l of p.suns) for (let c = 0; c < 3; c++) s[c] += (l.color[c] * Math.max(0, dot(l.direction, n))) / Math.max(0.05, l.direction[2]);
  return s;
}
