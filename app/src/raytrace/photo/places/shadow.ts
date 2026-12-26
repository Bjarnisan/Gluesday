/**
 * What takes light from the card in about half of the shots: somebody who bends over from one side, an upright bar between window and card, a few
 * leaves. Without it light goes over white paper in one smooth sweep, which no snapshot has. It is a real body on the way of the main light, never
 * in the picture, and so far from the card that no edge of its shadow is narrower than SOFT. How dark it gets follows from the light that is left at
 * places on the card, not from the size of the body. Shadow, not colour: the bodies are dull and dark, and far away. Pure.
 */
import { hash01 } from '../../../render/util';
import { luminance, type RtCamera, type V3 } from '../../scene';
import { Body, linear, stuff, unit } from '../things/mesh';
import { DARKEST, mainWay, type Dice } from './second';
import { blockers, developed, seenOf, type Blocker } from './shade';
import { add, cross, dot, egg, limb, mul } from './shapes';
import type { Placed } from '../light';

/** How wide the shadow's edge is at least, mm on the card: nobody can point at it. */
export const SOFT = 125;
/** How much of the light it takes at the darkest place, against the lightest: from hardly to clearly. */
export const DEPTH = [0.2, 0.36] as const;
/** So much of what the light would lose over the card by itself is left in such a shot: the rest is the shadow's. */
export const SHADED = 0.85;
/** How much darker the darker quarter of the card is to be than the lighter one in the picture, all light together: a shadow in one corner is not seen, and one
 *  that evens out what the lamp loses by itself does harm. */
const BROAD = [0.14, 0.2] as const;
/** The camera makes up for this much at most: a body that shades all of the card brings nothing. */
const MOST_GAIN = 1.25;
/** Below this it is not worth a body. */
const LEAST = 0.05;

/** Has shot n of this card one? */
export const shaded = (id: string, n: number): boolean => hash01(id, 'shadow', n) < 0.5;

/** The face of the card that is photographed: its middle, half of it across and half of it down as vectors, and the way it looks. */
export interface Face {
  mid: V3;
  x: V3;
  y: V3;
  n: V3;
  /** How high the highest part of it reaches that stands up from it (an open door), when that is above the face. */
  top?: number;
}
export const lying = (w: number, h: number, mid: V3): Face => ({ mid, x: [w / 2, 0, 0], y: [0, h / 2, 0], n: [0, 0, 1] });
/** Of a card that stands the side that gets most of the main light. sides: the middle of each and where it looks (standing.ts). */
export function standing(sides: readonly (readonly [V3, V3])[], wide: number, tall: number, p: Placed): Face {
  const from = mul(mainWay(p), -1), [mid, n] = sides.reduce((a, b) => (dot(b[1], from) > dot(a[1], from) ? b : a)), across = unit([-n[1], n[0], 0]);
  return { mid, x: mul(across, wide / 2), y: mul(cross(n, across), tall / 2), n };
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

export interface Shadow {
  body: Body;
  /** The camera takes in this much more light, so that the lightest place stays as light as it was. */
  gain: number;
  /** What the body takes at the darkest place against the lightest, and how much darker the darkest place of the whole card is then in the picture. */
  depth: number;
  darker: number;
  /** The same for the darker quarter of it against the lighter one. */
  broad: number;
}

const CLOTH = stuff(linear('#4a4b50'), 1, 0), HAIR = stuff([0.03, 0.022, 0.017], 0.6), WOOD = stuff(linear('#6e675c'), 0.7), LEAF = stuff(linear('#4c5a44'), 0.6);

/** The shadow of a shot, or null if none fits (a flash, the sun alone, a lamp too close). haze: what a white sheet shows of the room; cams: every camera of this scene; paper: the colour of the card, linear; fits: is no
 *  side of the card darker than is allowed with these bodies in the way (limit.ts). */
export function shadowOn(...of: Parameters<typeof shadowSteps>): Shadow | null {
  for (const steps = shadowSteps(...of); ; ) { const s = steps.next(); if (s.done) return s.value; }
}
/** The same in small steps, so that the window stays awake. */
export function* shadowSteps(p: Placed, face: Face, haze: V3, cams: readonly RtCamera[], r: Dice, paper: V3 = [0.85, 0.85, 0.85], fits?: (by: readonly Blocker[]) => boolean): Generator<void, Shadow | null> {
  const l = p.lamps.find((x) => !x.flash);
  if (!l || p.lamps.some((x) => x.flash)) return null;
  const { mid, x, y, n } = face, way = add(l.center, mid, -1), far = Math.hypot(...way), to = unit(way), t = unit(cross([0, 0, 1], to)), up = cross(to, t);
  // (a lamp of this width draws an edge of `soft` from here: the nearer to the lamp, the softer)
  const wide = 1.6 * Math.min(Math.hypot(...l.u), Math.hypot(...l.v)), soft = SOFT + 90 * r('soft'), first = soft / (soft + wide);
  const on = (a: number, b: number): V3 => add(add(mid, x, a), y, b), spots = Array.from({ length: 35 }, (_, i) => on(-0.94 + (0.47 * (i % 5)), -0.94 + (0.94 * Math.floor(i / 5)) / 3));
  const suns = luminance(haze) + p.suns.reduce((a, s) => a + luminance(s.color), 0);
  // (it stands in the way of the main lamp; what it takes from the others is next to nothing)
  const rest = spots.map((q) => suns + p.lamps.reduce((a, s) => a + (s === l ? 0 : luminance(s.radiance) * seenOf(s, q, [], n, 10)), 0)), own = luminance(l.radiance);
  const light = (by: readonly Blocker[]): number[] => spots.map((q, i) => rest[i] + own * seenOf(l, q, by, n, 10));
  const open = light([]), most = Math.max(...open), shown = (y: number[]): [darker: number, broad: number] => {
    const s = y.map((v) => luminance(developed(paper.map((c) => (c / 0.85) * (v / most)) as V3))).sort((a, b) => a - b), sum = (v: number[]): number => v.reduce((a, b) => a + b, 0);
    return [1 - s[0] / s[34], 1 - sum(s.slice(0, 9)) / sum(s.slice(-9))];
  };
  if (most < 1e-6) return null;
  const [bare] = shown(open), cap = Math.max(DARKEST, bare), want = DEPTH[0] + (DEPTH[1] - DEPTH[0]) * r('depth'), enough = BROAD[0] + (BROAD[1] - BROAD[0]) * r('broad'), half = Math.max(Math.hypot(...x), Math.hypot(...y));

  for (let k = first; k <= 0.8; k += 0.08) {
    const from = (q: V3): V3 => add(q, add(l.center, q, -1), k), size = 0.5 * wide * k, slip = r('slip') - 0.5, side = r('side') < 0.5 ? 1 : -1;
    // each of them for s from 0, no shadow, to 1, much too much; hand: over which side of the card
    const somebody = (hand: number) => (s: number): Body => {
      const b = new Body(), at = add(add(mid, to, far * k), t, hand * (95 + (half + soft) * (1.25 - 1.25 * s))), z = add(at, up, 60 * slip);
      egg(b, z, mul(t, 82), mul(to, 98), mul(up, 118), HAIR, 12, 7);
      egg(b, add(add(z, up, -290), t, hand * 40), mul(t, 215), mul(to, 120), mul(up, 200), CLOTH, 14, 8);
      return b;
    };
    const bar = (hand: number) => (s: number): Body => {
      const b = new Body(), at = from(on(0.9 * hand * slip, 0)), lean = unit(add(up, t, 0.5 * (r('lean') - 0.5))), thick = Math.max(0.5, size * s);
      limb(b, add(at, lean, -420), add(at, lean, 700), thick, thick, WOOD, 10);
      return b;
    };
    const leaves = (hand: number) => (s: number): Body => {
      const b = new Body();
      for (let i = 0; i < 5; i++) {
        const at = from(on(hand * (1.4 * r(`x${i}`) - 0.4), 1.7 * (r(`y${i}`) - 0.5))), a = Math.PI * r(`a${i}`), e = unit(add(mul(t, Math.cos(a)), up, Math.sin(a))), long = Math.max(0.5, size * s * (0.7 + 0.6 * r(`s${i}`)));
        egg(b, at, mul(e, 1.5 * long), mul(cross(to, e), 0.8 * long), mul(to, 0.15 * long), LEAF, 10, 6);
      }
      return b;
    };
    const kinds = [somebody, bar, leaves], pick = r('kind') < 0.45 ? 0 : r('kind') < 0.7 ? 1 : 2, found: Shadow[] = [];
    for (let i = 0; i < 6; i++) {
      const make = kinds[(pick + (i >> 1)) % 3](i % 2 ? -side : side), judge = (s: number): Shadow => {
        const body = make(s), after = light(blockers(body.put([], 0, 0, 0, 0))), left = after.map((v, j) => v / open[j]), [darker, broad] = shown(after);
        return { body, gain: most / Math.max(...after), depth: 1 - Math.min(...left) / Math.max(...left), darker, broad };
      };
      const hidden = (b: Body): boolean => b.put([], 0, 0, 0, 0).every((m) => cams.every((c) => unseen(m.positions, c)) && clear(m.positions, face));
      if (!hidden(make(0.4))) continue;
      let low = 0, high = 1, best: Shadow | null = null;
      for (let j = 0; j < 7; j++) {
        yield;
        const s = (low + high) / 2, now = judge(s);
        if (now.depth <= want && now.darker <= cap && now.gain <= MOST_GAIN) { low = s; best = now; } else high = s;
      }
      // (the bend of the card is counted only here)
      for (let s = low; best && fits && !fits(blockers(best.body.put([], 0, 0, 0, 0))); s *= 0.85) {
        yield;
        best = s > 0.1 * low ? judge(0.85 * s) : null;
      }
      if (!best || best.depth < LEAST) continue;
      if (!hidden(best.body)) continue;
      if (best.broad >= enough) return best;
      found.push(best);
    }
    // (or what comes nearest to it)
    if (found.length) return found.reduce((a, b) => (b.broad > a.broad ? b : a));
  }
  return null;
}

/** It does not touch the card: 60 mm from its middle's reach, whatever is lower than the card's top. */
function clear(p: ArrayLike<number>, { mid, x, y, top: high = 0 }: Face): boolean {
  const reach = Math.hypot(...x) + Math.hypot(...y) + 60, top = Math.max(mid[2] + Math.abs(y[2]), high) + 20;
  for (let i = 0; i < p.length; i += 3) if (p[i + 2] < top && Math.hypot(p[i] - mid[0], p[i + 1] - mid[1]) < reach) return false;
  return true;
}
