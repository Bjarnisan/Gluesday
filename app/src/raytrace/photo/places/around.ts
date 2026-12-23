/**
 * A real room round the photo ("A room around it" in the photo window, off unless asked for): what makes the light on plain paper differ from one
 * end to the other. Across one white sheet in a real photo red against blue changes by 9 to 25 %, and it gets 15 to 30 % darker to one side; under
 * one lamp and an even haze the colour changed by 1 %. So there is a second light of another colour (by day a lamp that was left on, in the evening
 * the blue of the window), bars in the window, somebody who holds the phone, whose hands take that second light from a corner of the card, and
 * something coloured close by that throws its colour on the nearest edge. All of them are bodies and lamps out of the picture: the shader has
 * nothing new, and glue, tape and foil mirror them by themselves. How strong the second light is follows from the light it leaves (settle).
 * The lamps of the Light tab stay the main light, and a white card gets as much light as before. All from the card's id. Loaded when asked for.
 */
import { kelvinLin } from '../../../render/environment';
import { hash01 } from '../../../render/util';
import { luminance, type RtCamera, type RtLight, type RtMaterial, type RtMesh, type RtScene, type V3 } from '../../scene';
import { flatOf, SHAPE, type Placed } from '../light';
import { Body, linear, stuff, unit } from '../things/mesh';
import { blockers, developed, openSky, seenOf, type Blocker } from './shade';
import { add, box, cross, dot, egg, limb, mul } from './shapes';

/** Share of the light that comes back from the room (without: light.ts ROOM_SHARE, 0.13): near walls and people give more of it. */
export const AROUND_SHARE = 0.2;
/** In the finished picture the darkest place of a flat white card may have this much less light than the brightest; its bend comes on top (light.ts MOST_DARKER). */
export const DARKEST = 0.24;
/** How much red against blue should change across the card in the finished picture, and what share of the light the second lamp may have for it. */
const CHANGE = [0.09, 0.2] as const, SECOND = [0.05, 0.3] as const;
/** Of the cast that the second light leaves on the middle of the card, the camera takes away this much when it balances the white. */
const BALANCED = 0.7;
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
  /** The room picture (rgba), multiplied with the camera's white balance. */
  haze: Float32Array;
  seed: string;
}

export interface Settled {
  /** The second light's share, how much darker the darkest place of a flat white card is, how much red against blue changes over it. */
  share: number;
  darker: number;
  change: number;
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

/** A lamp for the second light, before its strength is known (radiance 1 in its colour). */
function other(at: RoomAt, day: boolean, main: V3, phone: V3, r: (k: string) => number): RtLight {
  const { w, h, mid } = at, eye = at.cameras[0].eye, across = Math.atan2(main[1], main[0]);
  // (across from the main light, but not behind whoever holds the phone)
  let turn = across + (r('from') - 0.5) * 0.9;
  const off = turn - Math.atan2(eye[1] - mid[1], eye[0] - mid[0]), past = Math.atan2(Math.sin(off), Math.cos(off));
  if (Math.abs(past) < 0.75) turn += (past < 0 ? -0.75 : 0.75) - past;
  const facing = (center: V3, half: number, tall: number, shape: number, upright: boolean, color: V3): RtLight => {
    const to = unit(add(mid, center, -1)), dir: V3 = upright ? unit([to[0], to[1], 0]) : to, u = unit(cross(dir, [0, 0, 1])), v = unit(cross(u, dir));
    return { center, u: mul(u, half), v: mul(v, tall), dir, radiance: color, shape };
  };
  const from = (far: number, el: number): V3 => add(mid, [Math.cos(turn) * Math.cos(el), Math.sin(turn) * Math.cos(el), Math.sin(el)], far);
  if (!day) return facing(from(850 + 400 * r('far'), 0.33), 190, 250, SHAPE.window, true, kelvinLin(8200 + 2500 * r('blue')));
  const warm = kelvinLin(2750 + 500 * r('warm'));
  if (at.points.length > 4 || r('style') < 0.4) return facing(from(480 + 260 * r('far'), 0.5 + 0.2 * r('high')), 62, 55, SHAPE.round, false, warm); // a lamp on the table, across from the window
  // or the one on the ceiling, behind whoever holds the phone: it stands so that the shadow of the phone comes to lie over a near corner
  const corners = ([[0, 0], [w, 0], [w, h], [0, h]] as const).map(([x, y]): V3 => [x + (w / 2 - x) * 0.1, y + (h / 2 - y) * 0.1, mid[2]]).sort((a, b) => Math.hypot(a[0] - phone[0], a[1] - phone[1]) - Math.hypot(b[0] - phone[0], b[1] - phone[1]));
  const way = add(phone, corners[r('corner') < 0.65 ? 0 : 1], -1), up = Math.max(way[2], 0.7 * Math.hypot(way[0], way[1]));
  return facing(add(phone, [way[0], way[1], up], (1250 + 400 * r('high')) / up), 120, 120, SHAPE.round, false, warm);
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

/**
 * How much of the light the second lamp gives: as much as turns the colour by `want` over the card, unless some place got too dark (or the second lamp
 * itself made one side too bright). main, second: what the sheet shows at each point of the lamps there were, and of the second one if it gave all of the light; sky: how much of the haze.
 */
export function settle(main: readonly V3[], second: readonly V3[], sky: readonly number[], haze: V3, want: number): Settled {
  const of = (s: number): Settled => {
    const light = main.map((m, i) => [0, 1, 2].map((c) => (1 - s) * m[c] + s * second[i][c] + sky[i] * haze[c]) as V3), mid = light[(light.length - 1) / 2], white = luminance(mid);
    // (the camera balances the white by itself: that is counted as done, for the middle)
    const shown = light.map((l) => developed(l.map((x, c) => x / white * (white / mid[c]) ** BALANCED) as V3)), y = shown.map(luminance), rb = shown.map((l) => l[0] / Math.max(1e-6, l[2]));
    return { share: s, darker: 1 - Math.min(...y) / Math.max(...y), change: Math.max(...rb) / Math.min(...rb) - 1 };
  };
  let best = of(SECOND[0]);
  for (let s = SECOND[0]; s <= SECOND[1] + 1e-9; s += 0.01) {
    const now = of(s);
    if (now.darker > Math.max(DARKEST, best.darker)) continue;
    best = now;
    if (now.change >= want) break;
  }
  return best;
}

/** Furnishes the scene: its bodies are added to rt, the lamps and the haze are changed in place. Returns the share of the light that the haze is to give. */
export function furnish(rt: RtScene, at: RoomAt): { haze: number; settled: Settled | null } {
  const r = (k: string): number => hash01(at.seed, 'around', k), { lamps, cameras, mid, w, h } = at, key = lamps.lamps[0] ?? null, kind = lamps.key?.kind;
  const put = (b: Body): RtMesh[] => { const m = b.put(rt.materials, 0, 0, 0, 0); rt.meshes.push(...m); return m; };
  const main: V3 = key ? unit([key.dir[0], key.dir[1], 0]) : lamps.suns[0] ? unit(mul([lamps.suns[0].direction[0], lamps.suns[0].direction[1], 0], -1)) : [0, 1, 0];
  const day = kind === 'window' || kind === 'sun' || kind === 'softbox' || kind === 'flash' || !kind;
  const who = holder(cameras[0], r), inWay: Blocker[] = blockers(put(who.body));
  const near = beside(at, main, r);
  if (near) inWay.push(...blockers(put(near)));
  // what the card gets of each lamp now, at 5 x 7 places
  const spots = Array.from({ length: 35 }, (_, i): V3 => [w * (0.03 + (0.94 * (i % 5)) / 4), h * (0.03 + (0.94 * Math.floor(i / 5)) / 6), mid[2]]);
  if (key?.shape === SHAPE.window) {
    const was = seenOf(key, mid, []), bars = frame(key, r), made = bars.put([], 0, 0, 0, 0);
    if (hidden(made, cameras)) {
      const more = blockers(put(bars));
      inWay.push(...more);
      // (as much light on the card as before, through what is left of the window)
      key.radiance = mul(key.radiance, was / Math.max(0.2 * was, seenOf(key, mid, more)));
    }
  }
  // (the tracer knows eight lamps at most)
  if (lamps.lamps.length > 7) return { haze: AROUND_SHARE, settled: null };
  const second = other(at, day, main, who.phone, r);
  if (!day) {
    const bars = frame(second, r);
    if (hidden(bars.put([], 0, 0, 0, 0), cameras)) inWay.push(...blockers(put(bars)));
  }
  const suns = lamps.suns.reduce<V3>((a, l) => add(a, l.color), [0, 0, 0]);
  // (as strong as all the light there was, on the middle of the card; most of a shadow that lies there counts as well)
  const { white } = lamps, all = luminance(second.radiance) * Math.max(0.75 * flatOf(second, mid), seenOf(second, mid, inWay, undefined, 18));
  second.radiance = mul(second.radiance, white / Math.max(1e-9, all));
  const got = spots.map((p) => lamps.lamps.reduce<V3>((a, l) => add(a, l.radiance, seenOf(l, p, inWay)), suns)), two = spots.map((p) => mul(second.radiance, seenOf(second, p, inWay, undefined, 18)));
  const sky = spots.map((p) => openSky(p, inWay)), haze = mul(lamps.roomTint, (AROUND_SHARE / (1 - AROUND_SHARE)) * white);
  const settled = settle(got, two, sky, haze, CHANGE[0] + (CHANGE[1] - CHANGE[0]) * r('change'));
  const s = settled.share;
  for (const l of lamps.lamps) l.radiance = mul(l.radiance, 1 - s);
  for (const l of lamps.suns) l.color = mul(l.color, 1 - s);
  second.radiance = mul(second.radiance, s);
  lamps.lamps.push(second);
  // the camera balances the white: most of what the second light did to the middle of the card is taken away again, everywhere
  const m = 17, before = add(got[m], haze), after = [0, 1, 2].map((c) => (1 - s) * got[m][c] + s * two[m][c] + haze[c]) as V3;
  const cast = before.map((x, c) => ((x / luminance(before)) / (after[c] / luminance(after))) ** BALANCED) as V3;
  for (const l of lamps.lamps) l.radiance = l.radiance.map((x, c) => x * cast[c]) as V3;
  for (const l of lamps.suns) l.color = l.color.map((x, c) => x * cast[c]) as V3;
  for (let i = 0; i < at.haze.length; i++) if (i % 4 < 3) at.haze[i] *= cast[i % 4];
  return { haze: AROUND_SHARE, settled };
}
