/**
 * The tools that belong to a card: scissors if it was cut with them, a glue stick or a bottle of white glue if it was glued with one,
 * a crayon if something is drawn on it, a needle if it is sewn. No names and no words on any of them. Each lies on z = 0.
 */
import type { RtMaterial, RtTexture, V3 } from '../../scene';
import { Body, lathe, linear, stuff, sweep, upOf } from './mesh';
import type { Bit } from './bits';

const pick = <T>(rnd: () => number, list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
const plastic = (hex: string): RtMaterial => stuff(linear(hex), 0.14, 0.045);

/** The fine lines a grinding wheel leaves along a blade: light and dark across it (u runs along, v across). */
export function brushed(rnd: () => number): RtTexture {
  const w = 16, h = 128, data = new Uint8Array(w * h * 4);
  const lines = Array.from({ length: h }, () => rnd());
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const g = 255 - 110 * lines[y] * lines[y] - 12 * rnd();
    data.set([g, g, g, 255], (y * w + x) * 4);
  }
  return { width: w, height: h, data };
}

/** Ordinary scissors, lying a little open: two steel blades crossing at a screw, two plastic loops. The pivot is at 0, 0. */
export function scissors(rnd: () => number, grain: number): Bit {
  // (grey, not white: a steel as bright as the real one mirrors this room's ceiling and reads as white plastic)
  const steel = stuff([0.23, 0.24, 0.26], 0.2, 0.04, { metal: 1, texture: grain }), ground = stuff([0.5, 0.51, 0.53], 0.11, 0.04, { metal: 1, texture: grain });
  const side = stuff([0.09, 0.09, 0.1], 0.3, 0.04, { metal: 1 }), dark = stuff([0.03, 0.03, 0.035], 0.45, 0.04, { metal: 1 });
  const grip = plastic(pick(rnd, ['#d9531e', '#1d1f22', '#1f4f8f', '#a8201c', '#17706a']));
  const open = 0.07 + 0.17 * rnd(), body = new Body();
  const cover: [number, number, number][] = [[0, 0, 9]];
  for (const way of [1, -1]) {
    const c = Math.cos(way * open), s = Math.sin(way * open);
    const turned = (x: number, y: number, z: number): V3 => [c * x - s * y, s * x + c * y, z];
    // the blade: its cutting edge near the middle line, its back curving in to the point; it comes down towards the point
    const wide = (x: number): number => 0.8 + 9.2 * (1 - Math.max(0, x / 82) ** 1.7);
    const low = (x: number): number => 0.2 + 2.6 * (1 - Math.max(0, x) / 82) + (way < 0 ? 1.5 * Math.max(0, 1 - Math.max(0, x) / 30) : 0);
    const bevel = (x: number): number => Math.min(3, 0.45 * wide(x));
    // `d` from the edge; the face is a little hollow and leans, each blade its own way, so the two never shine alike
    const at = (u: number, d: number, top: number): V3 => {
      const x = -7 + 89 * u, t = 0.6 + 1.2 * (1 - u), rise = d < bevel(x) ? 0.2 + (0.8 * d) / bevel(x) : 1 - 0.16 * Math.sin((Math.PI * (d - bevel(x))) / (wide(x) - bevel(x)));
      return turned(x, way * (-0.4 + d), low(x) + top * t * rise + (way > 0 ? 0.11 : -0.05) * (d - wide(x) / 2));
    };
    const strips: [(x: number) => number, (x: number) => number, RtMaterial, number][] = [[() => 0, bevel, ground, 3], [bevel, wide, steel, 8]];
    for (const [from, to, look, n] of strips) for (const [top, up] of [[1, 1], [0, -1]]) {
      const face = (u: number, v: number): V3 => at(u, from(-7 + 89 * u) + (to(-7 + 89 * u) - from(-7 + 89 * u)) * v, top);
      body.grid(44, n, (u, v) => ({ p: face(u, v), n: upOf(face, u, v).map((q) => q * up) as V3, t: [u, v] }), () => look);
    }
    for (const v of [0, 1]) body.grid(44, 1, (u, h) => ({ p: at(u, v * wide(-7 + 89 * u), h), n: turned(0.1, way * (v ? 1 : -1), 0) }), () => side);
    // the shank runs back past the screw to the far side, and ends in the loop
    const cx = -74, cy = -way * 15.5, rx = 21, ry = 13.5;
    const bez = (a: number, b: number, d: number, s2: number): number => (1 - s2) * (1 - s2) * a + 2 * s2 * (1 - s2) * b + s2 * s2 * d;
    sweep(body, (t) => turned(bez(-3, -34, cx + rx * 0.8, t), bez(way * 2.5, way * 1, cy + way * ry * 0.6, t), bez(way > 0 ? 2.6 : 4, 3.4, 3.8, t)),
      (t) => (t < 0.32 ? [4.4, 1.1] : [3.6 + t, 1.2 + 2.6 * Math.min(1, (t - 0.32) * 3)]), 20, 40, (t) => (t < 0.33 ? steel : grip));
    sweep(body, (t) => turned(cx + rx * Math.cos(t * 2 * Math.PI), cy + ry * Math.sin(t * 2 * Math.PI), 3.8), () => [4.2, 3.8], 24, 64, () => grip);
    for (const x of [13, 26, 38, 50, 62, 72, 80]) cover.push([...turned(x, way * wide(x) * 0.5, 0).slice(0, 2), wide(x) / 2 + 2] as [number, number, number]);
    for (const x of [-22, -46]) cover.push([...turned(x, -way * (x < -30 ? 8 : 2), 0).slice(0, 2), 8] as [number, number, number]);
    cover.push([...turned(cx, cy, 0).slice(0, 2), 25] as [number, number, number]);
  }
  // the screw, with its slot
  body.grid(32, 4, (u, v) => {
    const q = u * 2 * Math.PI, lean = 0.9 * v ** 3;
    return { p: [3.4 * v * Math.cos(q), 3.4 * v * Math.sin(q), 6.6 - 0.8 * v ** 4], n: [lean * Math.cos(q), lean * Math.sin(q), 1], t: [u, v] };
  }, () => ground);
  const turn = rnd() * 3.1;
  body.grid(1, 1, (u, v) => {
    const a = (u - 0.5) * 5, b = (v - 0.5) * 0.9;
    return { p: [a * Math.cos(turn) - b * Math.sin(turn), a * Math.sin(turn) + b * Math.cos(turn), 6.66], n: [0, 0, 1] };
  }, () => dark);
  return { body, cover, high: 8 };
}

/** A glue stick on its side: white tube with a plain paper sleeve, turning knob at one end, cap at the other. */
export function glueStick(rnd: () => number): Bit {
  const white = stuff([0.72, 0.72, 0.7], 0.16, 0.045), cap = plastic(pick(rnd, ['#e2661f', '#2a6db0', '#2f8f4e', '#c4302b']));
  const sleeve = stuff(linear(pick(rnd, ['#f0d35a', '#9cc4e4', '#e9e4d8', '#f2a477'])), 0.4, 0.04);
  const R = 12.5, body = new Body();
  lathe(body, [[0, 0], [0.2, 9.5], [1.2, 11], [10, 11], [10, 12], [20, 12], [20, 12.35], [68, 12.35], [68, 12], [78, 12], [79, 11], [81, 11], [81, 13], [104, 13], [106, 11.5], [106.4, 0]], 13,
    (i) => (i < 3 || i >= 11 ? cap : i >= 5 && i <= 7 ? sleeve : white));
  // the grip ridges on the knob
  for (let k = 0; k < 20; k++) {
    const a = (k / 20) * 2 * Math.PI;
    sweep(body, (t) => [1.4 + 8 * t, 11 * Math.cos(a), 13 + 11 * Math.sin(a)], () => [0.45, 0.45], 8, 2, () => cap);
  }
  return { body, cover: Array.from({ length: 6 }, (_, i): [number, number, number] => [6 + 19 * i, 0, R + 1]), high: 26 };
}

/** A small bottle of white glue lying down, its pointed cap on. */
export function glueBottle(rnd: () => number): Bit {
  const white = stuff([0.74, 0.74, 0.72], 0.18, 0.045), cap = plastic(pick(rnd, ['#e2661f', '#c4302b', '#2a6db0']));
  const label = stuff(linear(pick(rnd, ['#4f86b8', '#d9b23a', '#5a9a6a'])), 0.35, 0.04);
  const body = new Body();
  lathe(body, [[0, 0], [0.5, 13], [3, 16], [22, 16], [22, 16.2], [62, 16.2], [62, 16], [74, 16], [80, 14], [86, 9], [89, 7], [93, 7], [93, 8], [101, 7.5], [101, 5], [118, 1.4], [119, 0]], 16.3,
    (i) => (i >= 11 ? cap : i >= 3 && i <= 5 ? label : white));
  return { body, cover: Array.from({ length: 6 }, (_, i): [number, number, number] => [7 + 21 * i, 0, i < 4 ? 17 : 9]), high: 33 };
}

/** A crayon that has been used: wax in a paper wrapper, its point worn blunt. */
export function crayon(rnd: () => number, color: V3): Bit {
  const wax = stuff(color, 0.3, 0.035), wrap = stuff(color.map((c) => c * 0.75 + 0.02) as V3, 0.55, 0.03), band = stuff([0.02, 0.02, 0.022], 0.5, 0.03);
  const R = 4.4, long = 62 + 14 * rnd(), body = new Body();
  lathe(body, [[0, 0], [0.3, 3.7], [1.2, 4.1], [7, 4.1], [7, R], [10, R], [11.5, R], [long - 9, R], [long - 7.5, R], [long - 5, R], [long - 5, 4.1], [long, 4.1], [long + 9, 1.9], [long + 10.5, 0.9], [long + 11, 0]], R,
    (i) => (i === 5 || i === 7 ? band : i >= 4 && i <= 8 ? wrap : wax));
  return { body, cover: Array.from({ length: 6 }, (_, i): [number, number, number] => [((long + 11) * i) / 5, 0, R + 1.5]), high: 2 * R };
}

/** A sewing needle, its eye at 0, 0 and its point towards -x (the thread leaves the other way). */
export function needle(rnd: () => number): Bit {
  const steel = stuff([0.6, 0.61, 0.62], 0.2, 0.04, { metal: 1 }), body = new Body(), long = 40 + 12 * rnd();
  sweep(body, (t) => [-1.6 - (long - 1.6) * t, 0, 0.55], (t) => [0.55 * Math.min(1, (1 - t) * 5) + 0.02, 0.55 * Math.min(1, (1 - t) * 5) + 0.02], 10, 30, () => steel);
  sweep(body, (t) => [-0.2 + 1.7 * Math.cos(t * 2 * Math.PI), 0.65 * Math.sin(t * 2 * Math.PI), 0.55], () => [0.28, 0.45], 8, 32, () => steel);
  return { body, cover: Array.from({ length: 6 }, (_, i): [number, number, number] => [-(long * i) / 5, 0, 2.5]), high: 1.1 };
}
