/**
 * A real room round the photo ("A room around it" in the photo window, off unless asked for). To the second light of another colour that every shot
 * has (second.ts) it adds bars in the window, somebody who holds the phone and takes light from a corner of the card, and something coloured close
 * by that throws its colour on the nearest edge. All of them are bodies out of the picture: the shader has nothing new, and glue, tape and foil
 * mirror them by themselves. The people and things are the card's own, the light is another one from shot to shot. Loaded when asked for.
 */
import { kelvinLin } from '../../../render/environment';
import { hash01 } from '../../../render/util';
import type { RtCamera, RtLight, RtMaterial, RtMesh, RtScene, V3 } from '../../scene';
import { SHAPE, type Placed } from '../light';
import { Body, linear, stuff, unit } from '../things/mesh';
import { across, byDay, facing, litBy, mainWay, shareWith, wanted, type Settled } from './second';
import { blockers, seenOf, type Blocker } from './shade';
import { add, box, cross, dot, egg, limb, mul } from './shapes';

/** The card's nearest neighbour is at least this far from it, mm. */
const CLEAR = 20;

const SLEEVES = ['#7d2630', '#25365c', '#2f5140', '#8a8780', '#b98a34', '#5b3a63', '#3a3b40'], SKIN = ['#e2b596', '#c98f6b', '#8d5a3c', '#5a3826'];
const THINGS = ['#b3262c', '#1f6a4a', '#2456a0', '#d9962b', '#c65a86', '#c8452a'];

export interface RoomAt {
  /** The box the card takes on the table, and the middle of its face. */
  w: number;
  h: number;
  mid: V3;
  /** Points that hold all of the card. */
  points: readonly V3[];
  lamps: Placed;
  /** Every camera that looks at this scene: nothing of the room is seen by them. The first is held by somebody. */
  cameras: readonly RtCamera[];
  /** What a white sheet shows of the room. */
  haze: V3;
  seed: string;
  /** Number of the shot: the light is another one each time. */
  shot: number;
}

/** Are these points outside the picture: all behind the camera, or all beyond the same side of it? */
export function unseen(points: ArrayLike<number>, c: RtCamera): boolean {
  const rr = dot(c.right, c.right), dd = dot(c.down, c.down), out = [true, true, true, true, true];
  for (let i = 0; i < points.length; i += 3) {
    const d: V3 = [points[i] - c.eye[0], points[i + 1] - c.eye[1], points[i + 2] - c.eye[2]], f = 1.04 * dot(d, c.forward), x = dot(d, c.right) / rr, y = dot(d, c.down) / dd;
    [f <= 0, x > f, x < -f, y > f, y < -f].forEach((o, k) => (out[k] &&= o));
  }
  return out.some(Boolean);
}
const hidden = (m: readonly RtMesh[], cams: readonly RtCamera[]): boolean => m.every((x) => cams.every((c) => unseen(x.positions, c)));

/** Somebody at the camera: a phone, the hand on it, arm, head and chest. */
function holder(c: RtCamera, r: (k: string) => number): { body: Body; phone: V3 } {
  const b = new Body(), out = mul(unit(c.forward), -1), right = unit(c.right), down = unit(c.down);
  const flat = Math.hypot(out[0], out[1]) > 0.1 ? unit([out[0], out[1], 0]) : unit([down[0], down[1], 0]), side = unit(cross([0, 0, 1], flat)), hand = r('hand') < 0.75 ? 1 : -1;
  const skin = stuff(linear(SKIN[Math.floor(r('skin') * SKIN.length)]), 0.5, 0.03), cloth = stuff(linear(SLEEVES[Math.floor(r('sleeve') * SLEEVES.length)]), 1, 0), black = stuff([0.012, 0.012, 0.014], 0.15), hair = stuff([0.03, 0.02, 0.015], 0.6);
  // (the lens is near the top of the phone; nothing stands before it)
  const phone = add(add(c.eye, out, 16), down, 48);
  box(b, phone, mul(right, 37), mul(down, 76), mul(out, 4), black);
  const palm = add(add(add(phone, out, 22), down, 42), right, 22 * hand);
  egg(b, palm, mul(right, 48), mul(down, 40), mul(out, 20), skin);
  for (let k = 0; k < 4; k++) { const y = 8 + 20 * k; limb(b, add(add(palm, right, 25 * hand), down, y - 40), add(add(add(phone, right, 30 * hand), down, y), out, -9), 9, 8, skin, 8); }
  const wrist = add(add(palm, flat, 40), [0, 0, 1], -30), elbow = add(add(add(wrist, flat, 190), side, 120 * hand), [0, 0, 1], -130), shoulder = add(add(add(c.eye, flat, 430), side, 175 * hand), [0, 0, 1], -110);
  limb(b, wrist, elbow, 34, 46, cloth);
  limb(b, elbow, shoulder, 48, 60, cloth);
  const head = add(add(c.eye, flat, 330), [0, 0, 1], 60), foot = -260, chest = add(c.eye, flat, 460);
  egg(b, head, mul(side, 74), mul(flat, 92), [0, 0, 112], skin);
  egg(b, add(add(head, flat, 18), [0, 0, 1], 22), mul(side, 84), mul(flat, 96), [0, 0, 108], hair);
  egg(b, [chest[0], chest[1], (c.eye[2] - 70 + foot) / 2], mul(side, 215), mul(flat, 125), [0, 0, (c.eye[2] - 70 - foot) / 2], cloth, 18, 10);
  return { body: b, phone };
}

/** The frame of a window (a lamp of the shape 'window'), a cross in it, and a blind that is let down a little. */
function frame(l: RtLight, r: (k: string) => number): Body {
  const b = new Body(), wood = stuff([0.5, 0.49, 0.46], 0.4), blind = stuff([0.42, 0.38, 0.3], 1, 0), x = Math.hypot(...l.u), z = Math.hypot(...l.v), u = unit(l.u), v = unit(l.v), at = add(l.center, l.dir, 22);
  const bar = (a: number, c: number, wide: number, tall: number, look: RtMaterial, deep = 12, on = 0): void => box(b, add(add(add(at, u, a), v, c), l.dir, on), mul(u, wide), mul(v, tall), mul(l.dir, deep), look);
  bar(0, 0, 0.055 * x, z, wood);
  for (const s of [-1, 1]) {
    bar(s * x, 0, 0.09 * x, 1.05 * z, wood, 22);
    bar(0, s * z, 1.09 * x, 0.05 * z, wood, 22);
  }
  // (the bar across is where the panes of glow() meet)
  bar(0, z / 3, x, 0.028 * z, wood);
  const drop = 0.08 + 0.3 * r('blind') ** 2;
  bar(0, z * (1 - drop), x, z * drop, blind, 2, 26);
  return b;
}

/** By day, sometimes, the lamp on the ceiling behind whoever holds the phone: it stands so that the shadow of the phone comes to lie over a near corner. */
function overhead({ w, h, mid }: RoomAt, phone: V3, r: (k: string) => number): RtLight {
  const corners = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([x, y]): V3 => [mid[0] + 0.45 * x * w, mid[1] + 0.45 * y * h, mid[2]]).sort((a, b) => Math.hypot(a[0] - phone[0], a[1] - phone[1]) - Math.hypot(b[0] - phone[0], b[1] - phone[1]));
  const way = add(phone, corners[r('corner') < 0.65 ? 0 : 1], -1), up = Math.max(way[2], 0.7 * Math.hypot(way[0], way[1]));
  return facing(add(phone, [way[0], way[1], up], (1250 + 400 * r('high')) / up), mid, 120, 120, SHAPE.round, false, kelvinLin(2750 + 500 * r('warm')));
}

/** Something coloured beside the card, on the side away from the main light, so that its lit side looks at the card: as close as no camera sees it. */
function beside(at: RoomAt, main: V3, r: (k: string) => number): Body | null {
  const look = stuff(linear(THINGS[Math.floor(r('thing') * THINGS.length)]), 0.5, 0.04), kind = r('what'), tall = 42 + 50 * r('tall');
  const [x0, x1, y0, y1] = [0, 1].flatMap((k) => [Math.min(...at.points.map((p) => p[k])), Math.max(...at.points.map((p) => p[k]))]);
  const across = Math.abs(main[0]) * 0.9 > Math.abs(main[1]) || r('side') < 0.3, sx = main[0] > 0 ? 1 : -1, sy = main[1] > 0 ? 1 : -1, slip = (r('slip') - 0.5) * 0.5, skew = (r('skew') - 0.5) * 0.35;
  const n: V3 = across ? unit([sx, skew, 0]) : unit([skew, sy, 0]), t: V3 = [-n[1], n[0], 0];
  for (let gap = CLEAR + 26 * r('gap'); gap < 260; gap += 8) {
    const b = new Body(), foot: V3 = across ? [sx > 0 ? x1 : x0, y0 + (y1 - y0) * (0.55 + slip), 0] : [x0 + (x1 - x0) * (0.5 + slip), sy > 0 ? y1 : y0, 0];
    if (kind < 0.4) box(b, add(add(foot, n, gap + 40), [0, 0, tall / 2]), mul(t, 75), mul(n, 38), [0, 0, tall / 2], look); // a box or a book on its side
    else if (kind < 0.7) limb(b, add(foot, n, gap + 40), add(add(foot, n, gap + 40), [0, 0, 1], 88), 40, 41, look, 20); // a mug
    else limb(b, add(add(add(foot, n, gap + 40), t, -120), [0, 0, 36]), add(add(add(foot, n, gap + 44), t, 130), [0, 0, 44]), 34, 44, look); // a sleeve, an arm resting there
    if (hidden(b.put([], 0, 0, 0, 0), at.cameras)) return b;
  }
  return null;
}

/** Furnishes the scene: its bodies are added to rt, the lamps are changed in place. Returns what the camera has to multiply rgb with (second.ts shareWith). */
export function furnish(rt: RtScene, at: RoomAt): { balance: V3; settled: Settled | null } {
  const r = (k: string): number => hash01(at.seed, 'around', k), light = (k: string): number => hash01(at.seed, 'light', at.shot, k), { lamps, cameras, mid } = at, open = litBy(lamps, mid);
  const put = (b: Body): RtMesh[] => { const m = b.put(rt.materials, 0, 0, 0, 0); rt.meshes.push(...m); return m; };
  const who = holder(cameras[0], r), inWay: Blocker[] = blockers(put(who.body)), near = beside(at, mainWay(lamps), r);
  if (near) inWay.push(...blockers(put(near)));
  const bars = (l: RtLight): Blocker[] => { const b = frame(l, r); return hidden(b.put([], 0, 0, 0, 0), cameras) ? blockers(put(b)) : []; };
  const key = lamps.lamps.find((l) => !l.flash);
  if (key?.shape === SHAPE.window) {
    const was = seenOf(key, mid, []), more = bars(key);
    inWay.push(...more);
    // (as much light on the card as before, through what is left of the window)
    if (more.length) key.radiance = mul(key.radiance, was / Math.max(0.2 * was, seenOf(key, mid, more)));
  }
  const day = byDay(lamps), second = day && at.points.length <= 4 && light('style') < 0.5 ? overhead(at, who.phone, light) : across(lamps, { ...at, eye: cameras[0].eye }, light);
  if (second.shape === SHAPE.window) inWay.push(...bars(second));
  return shareWith(lamps, second, at, at.haze, wanted(light, at.shot), inWay, open);
}
