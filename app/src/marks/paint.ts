/**
 * The marks themselves: small pictures (10 dots a mm) with a colour, a height and a shine, each made for the place it lies at. Two kinds:
 *   'rub'   colour that came off something else and went into the paper: it takes light away (ink.multiply), from white paper most
 *   'film'  dried glue, or the bare core of worn card: it lies on top, and glue has a shine of its own (ink.gloss)
 * Measures: references 06 (squeezed glue 0.5 to 2 mm wide in stretches of 3 to 15 mm, crumbs of 0.5 to 3 mm, whitish where smeared thin), 09 (a wiped
 * smear is 5 to 10 mm wide at 5 to 15 %, and fades the way the finger went), and two real cards the owner named: colour rubs off on what stands out first,
 * in short strokes across an edge; the corners of a red card have lost theirs, each another way. Pure, card mm, y down.
 */
import { clamp01, noise2, smoothstep } from '../glue/noise';
import type { Rng } from '../util/random';
import { inside, lightOf, type Edge, type Lying, type P, type V3 } from './ground';

export const DOTS = 10;
export interface Dot { /** sRGB 0..1. */ color: V3; /** How much of it: 0..1. */ much: number; high?: number; shine?: number }
export interface Picture { kind: 'rub' | 'film'; x: number; y: number; w: number; h: number; rgba: Uint8ClampedArray; map: Uint8ClampedArray }

/** In steps (util/stepRunner.ts): a row or two at a time. What a mark is made of is drawn by lot when it is asked for, not while it is painted. */
export type Painting = Generator<void, Picture | null>;
/** `of(x, y)`: what is at a card place, or null. */
function* picture(kind: Picture['kind'], [x0, y0, x1, y1]: readonly number[], of: (x: number, y: number) => Dot | null): Painting {
  const w = Math.ceil((x1 - x0) * DOTS), h = Math.ceil((y1 - y0) * DOTS), rgba = new Uint8ClampedArray(4 * w * h), map = new Uint8ClampedArray(4 * w * h);
  let any = false;
  if (kind === 'rub') rgba.fill(255);
  for (let j = 0, i = 0; j < h; j++, j % 8 || (yield)) for (let k = 0; k < w; k++, i += 4) {
    const d = of(x0 + (k + 0.5) / DOTS, y0 + (j + 0.5) / DOTS);
    if (!d || d.much < 0.003 && !(d.shine! > 0.02)) continue;
    any = true;
    const a = clamp01(d.much);
    for (let c = 0; c < 3; c++) rgba[i + c] = 255 * (kind === 'rub' ? 1 - a * (1 - d.color[c]) : a * d.color[c]);
    if (kind === 'film') rgba[i + 3] = 255 * a;
    map[i] = 255 * clamp01(d.high ?? 0);
    map[i + 1] = 255 * clamp01(d.shine ?? 0);
    map[i + 3] = 255;
  }
  return any ? { kind, x: x0, y: y0, w, h, rgba, map } : null;
}
const round = (x: number, y: number, r: number): number[] => [x - r, y - r, x + r, y + r];
/** The bumps of a sheet take it, its hollows do not. */
const tooth = (x: number, y: number, seed: number): number => 0.35 + 0.95 * smoothstep(0.34, 0.72, 0.6 * noise2(x * 2.6, y * 2.6, seed) + 0.4 * noise2(x * 5.5, y * 5.5, seed + 1));

const MILK: V3 = [0.93, 0.92, 0.88], DULL: V3 = [0.66, 0.61, 0.49];
/** On dark paper dried glue is a pale veil; on light paper one sees it by its rim and its shine, a little darker and yellower than the sheet. */
const dried = (under: V3): { color: V3; much: number } => { const t = smoothstep(0.35, 0.65, lightOf(under)); return { color: [0, 1, 2].map((c) => MILK[c] + t * (DULL[c] - MILK[c])) as V3, much: 1 - 0.1 * t }; };

/** Glue that came out past the edge and dried: one thin tongue of it, whitish where it lay thick. */
export function pressedOut(q: Lying, e: Edge, under: V3, mess: number, rng: Rng): Painting {
  const seed = rng.int(0, 1 << 30), long = rng.range(4, 7.5) * (0.75 + 0.5 * mess), wide = rng.range(1.3, 2.4) * (0.75 + 0.55 * mess), look = dried(under);
  return picture('film', round(e.at[0], e.at[1], long + 0.5), (x, y) => {
    const d = -inside(q, x, y), r = Math.hypot(x - e.at[0], y - e.at[1]) / long;
    if (!(d > -0.8) || r >= 1 || !Number.isFinite(d)) return null;
    const W = wide * (1 - r * r) * (0.35 + 1.15 * noise2(x * 0.42, y * 0.42, seed)), cover = smoothstep(0, 0.3, W - d);
    if (cover <= 0) return null;
    const t = clamp01(1 - Math.max(0, d) / W), patch = smoothstep(0.3, 0.75, noise2(x * 0.75, y * 0.75, seed + 3)), rim = Math.exp(-(((W - d - 0.25) / (0.1 + 0.22 * noise2(x * 0.9, y * 0.9, seed + 5))) ** 2)) * smoothstep(0.25, 0.7, noise2(x * 0.6, y * 0.6, seed + 4));
    return { color: look.color, much: cover * look.much * (0.08 + 0.3 * t * patch + 0.2 * rim), high: cover * (0.05 * t + 0.07 * rim), shine: cover * (0.75 + 0.25 * t) };
  });
}

/** Crumbs of a glue stick, or of glue that was rolled off a finger: small white lumps in a corner. */
export function crumbs(e: Edge, under: V3, mess: number, rng: Rng): Painting {
  const n = rng.int(3, 5 + Math.round(4 * mess)), look = lightOf(under) > 0.5 ? ([0.97, 0.96, 0.92] as V3) : MILK, turn = Math.atan2(e.out[1], e.out[0]);
  const all = Array.from({ length: n }, () => { const a = turn + rng.range(-1.3, 1.3), d = -0.1 + 2.6 * rng.float() ** 2.6, r = 0.1 + 0.42 * rng.float() ** 2; return { x: e.at[0] + Math.cos(a) * d, y: e.at[1] + Math.sin(a) * d, r, k: rng.range(1, 2.1), t: rng.range(0, 3.14), seed: rng.int(0, 1 << 30) }; });
  return picture('film', round(e.at[0], e.at[1], 4.6), (x, y) => {
    let much = 0, high = 0;
    for (const c of all) {
      const dx = x - c.x, dy = y - c.y;
      if (Math.abs(dx) > 1.5 || Math.abs(dy) > 1.5) continue;
      const u = (dx * Math.cos(c.t) + dy * Math.sin(c.t)) / (c.r * c.k), v = (-dx * Math.sin(c.t) + dy * Math.cos(c.t)) / c.r, d = Math.hypot(u, v) * (0.72 + 0.56 * noise2(x * 3.1, y * 3.1, c.seed));
      if (d < 1) (much = Math.max(much, smoothstep(1, 0.7, d))), (high = Math.max(high, 0.35 * c.r * Math.sqrt(1 - d * d) / 0.4));
    }
    return much ? { color: look, much: 0.66 * much, high, shine: 0.3 * much } : null;
  });
}

/** Wet glue wiped away with a finger: a thin dull haze with streaks, going out the way the finger went. */
export function wiped(q: Lying, e: Edge, under: V3, mess: number, rng: Rng): Painting {
  const a = Math.atan2(e.out[1], e.out[0]) + rng.range(-0.9, 0.9), c = Math.cos(a), s = Math.sin(a), long = rng.range(8, 15) * (0.7 + 0.5 * mess), half = rng.range(3.2, 4.8), seed = rng.int(0, 1 << 30), look = dried(under), bow = rng.range(-0.02, 0.02);
  return picture('film', round(e.at[0], e.at[1], long + 1), (x, y) => {
    const dx = x - e.at[0], dy = y - e.at[1], t = dx * c + dy * s, v = -dx * s + dy * c + bow * t * t;
    if (t < -1 || t > long || Math.abs(v) > half || inside(q, x, y) > 0.8) return null;
    const side = 1 - (v / half) ** 4, streak = smoothstep(0.25, 0.85, 0.5 * noise2(v * 1.1, t * 0.14, seed) + 0.3 * noise2(v * 3.4, t * 0.25, seed + 1) + 0.2 * noise2(x * 0.5, y * 0.5, seed + 2)), fade = smoothstep(-1, 1.5, t) * (1 - Math.max(0, t) / long) ** 0.8;
    const k = side * streak * fade, end = Math.exp(-(((t - long * 0.82) / 1.2) ** 2)) * side * 0.35 * streak;
    return { color: look.color, much: look.much * (0.24 * k + 0.3 * end), shine: 0.55 * k + 0.3 * end, high: 0.02 * k };
  });
}

/** What a dark colour is once it has come off: a little of its own hue, and the grey of all dirt. */
const DIRT: V3 = [0.36, 0.31, 0.27];
export const comesOff = (c: V3): V3 => [0, 1, 2].map((i) => 0.68 * c[i] + 0.32 * DIRT[i]) as V3;

/** However often a hand goes over it, rubbed-off colour stays a smudge: never more than `most` of the sheet is covered. */
const smudge = (v: number, most: number): number => most * (1 - Math.exp(-v / most));

/** Colour of a dark piece on the sheet beside it: a breath from its rim outwards, in short strokes across the edge. */
export function rubbed(q: Lying, e: Edge, much: number, rng: Rng): Painting {
  const color = comesOff(q.color), seed = rng.int(0, 1 << 30), half = rng.range(5, 10), far = rng.range(1.5, 3), [nx, ny] = e.out, slant = rng.range(-0.5, 0.5);
  return picture('rub', round(e.at[0], e.at[1], half + 3), (x, y) => {
    const d = -inside(q, x, y), dx = x - e.at[0], dy = y - e.at[1], r = Math.hypot(dx, dy) / half;
    if (!(d > -0.5) || r >= 1 || !Number.isFinite(d)) return null;
    const s = -dx * ny + dy * nx + slant * Math.max(0, d), stroke = smoothstep(0.25, 0.8, 0.65 * noise2(s * 1.15, d * 0.16, seed) + 0.35 * noise2(s * 3.1, d * 0.3, seed + 2));
    const near = 0.8 * Math.exp(-Math.max(0, d) / 0.5) + Math.exp(-Math.max(0, d) / far) * (0.25 + 1.1 * stroke);
    return { color, much: smudge(much * 0.3 * near * (1 - r * r) * tooth(x, y, seed), 0.46) };
  });
}

/** A light piece that lay on a dark one, or was held by a hand that had: its rim has taken the colour, and a breath of it runs into the sheet. */
export function soiledRim(q: Lying, e: Edge, from: V3, much: number, rng: Rng): Painting {
  const color = comesOff(from), seed = rng.int(0, 1 << 30), half = rng.range(6, 13), far = rng.range(1.6, 3.2), [nx, ny] = e.out, slant = rng.range(-0.5, 0.5);
  return picture('rub', round(e.at[0], e.at[1], half + 1), (x, y) => {
    const d = inside(q, x, y), dx = x - e.at[0], dy = y - e.at[1], r = Math.hypot(dx, dy) / half;
    if (d <= 0 || r >= 1) return null;
    const s = -dx * ny + dy * nx + slant * d, stroke = smoothstep(0.25, 0.8, 0.65 * noise2(s * 1.1, d * 0.16, seed) + 0.35 * noise2(s * 3, d * 0.3, seed + 2));
    const rim = Math.exp(-d / (0.25 + 0.7 * noise2(s * 0.5, 3, seed + 4))) * smoothstep(0.3, 0.5, noise2(s * 0.33, 9, seed + 5)), breath = Math.exp(-d / far) * (0.15 + 0.9 * stroke);
    return { color, much: smudge(much * (0.42 * rim + 0.26 * breath) * (1 - r * r) * (0.45 + 0.55 * tooth(x, y, seed)), 0.6) };
  });
}

/** The print of a finger: 8 mm wide, its lines half a mm apart, pressed unevenly; `drag`: it slid. */
export function print([cx, cy]: P, turn: number, color: V3, much: number, rng: Rng, o: { drag?: number; pale?: boolean; only?: (x: number, y: number) => boolean } = {}): Painting {
  const seed = rng.int(0, 1 << 30), c = Math.cos(turn), s = Math.sin(turn), a = rng.range(3.6, 4.6), b = a * rng.range(1.25, 1.55), ox = rng.range(-0.8, 0.8), oy = rng.range(0.5, 2), drag = o.drag ?? 0, hard = [rng.range(-0.5, 0.5), rng.range(-0.6, 0.6)];
  return picture(o.pale ? 'film' : 'rub', round(cx, cy, b + drag + 0.5), (x, y) => {
    if (o.only && !o.only(x, y)) return null;
    const dx = x - cx, dy = y - cy, u = dx * c + dy * s, v0 = -dx * s + dy * c, v = v0 - Math.max(0, Math.min(drag, v0 - b * 0.4)), r = Math.hypot(u / a, v / b);
    if (r >= 1) return null;
    // (lines that go round a core and out at the sides)
    const wob = 2.2 * (noise2(x * 0.33, y * 0.33, seed) - 0.5), ring = Math.hypot((u - ox) * 1.25, v - oy > 0 ? (v - oy) * 0.8 : (v - oy) * 1.1) + wob, line = smoothstep(-0.5, 0.8, Math.sin((2 * Math.PI * ring) / 0.5) + 1.3 * (noise2(x * 2.4, y * 2.4, seed + 6) - 0.5));
    // (a whole print is rare: here it is a blot, there one sees its lines, and in places it never touched)
    const lines = smoothstep(0.35, 0.7, noise2(x * 0.3 + 9, y * 0.3, seed + 7)), there = smoothstep(0.28, 0.55, noise2(x * 0.24, y * 0.24 + 5, seed + 8));
    const press = smoothstep(1, 0.55, r) * (0.45 + 0.75 * noise2(x * 0.28, y * 0.28, seed + 1)) * clamp01(1.15 - 0.4 * Math.hypot(u / a - hard[0], v / b - hard[1]));
    const slid = drag ? smoothstep(b * 0.4, b * 0.4 + drag, v0) : 0, k = press * there * ((1 - slid) * (1 - lines * (1 - line) * 0.75) + slid * 0.5 * noise2(u * 1.8, v0 * 0.15, seed + 2)) * (o.pale ? 1 : 0.6 + 0.4 * tooth(x, y, seed));
    return { color, much: much * k, ...(o.pale ? { shine: 0.5 * k } : {}) };
  });
}

/** Writing that a hand went over before it was dry, or wax a sleeve dragged along: what lies at a place is carried on, and gets less. */
export function dragged(of: (x: number, y: number) => Dot | null, [cx, cy]: P, turn: number, rng: Rng): Painting {
  const c = Math.cos(turn), s = Math.sin(turn), long = rng.range(5, 10), half = rng.range(2.5, 4.5), seed = rng.int(0, 1 << 30), STEPS = 14;
  return picture('rub', round(cx, cy, long + 1), (x, y) => {
    const dx = x - cx, dy = y - cy, t = dx * c + dy * s, v = -dx * s + dy * c;
    if (Math.abs(v) >= half || t < -1 || t > long) return null;
    let much = 0, all = 0;
    const color: V3 = [0, 0, 0];
    for (let i = 0; i < STEPS; i++) {
      const back = ((i + 0.5) / STEPS) * long * 0.8, w = Math.exp(-back / (long * 0.3)), d = of(x - c * back, y - s * back);
      all += w;
      if (d) { much += w * d.much; for (let k = 0; k < 3; k++) color[k] += w * d.much * d.color[k]; }
    }
    if (much < 0.01) return null;
    return { color: color.map((k) => k / much) as V3, much: 0.26 * (much / all) * (1 - (v / half) ** 2) * (0.5 + 0.9 * noise2(v * 2, t * 0.12, seed)) * tooth(x, y, seed) };
  });
}

/** One corner of the card itself, with a few mm of its two edges: where it stood out most its colour is gone and the core shows. */
export function wornCorner(w: number, h: number, right: boolean, low: boolean, core: V3, much: number, rng: Rng): Painting {
  const seed = rng.int(0, 1 << 30), at = [rng.range(0.5, 1.3), rng.range(0.5, 1.3)], tip = rng.range(0.6, 1.7) * much, far = [rng.range(1.6, 4.5), rng.range(1.6, 4.5)], R = 13;
  return picture('film', [right ? w - R : 0, low ? h - R : 0, right ? w : R, low ? h : R], (x, y) => {
    const dx = right ? w - x : x, dy = low ? h - y : y, n = noise2(x * 1.9, y * 1.9, seed), fine = noise2(x * 5.5, y * 5.5, seed + 1);
    const off = (e: number, along: number, i: number): number => much * at[i] * (0.46 * Math.exp(-along / far[i]) * smoothstep(0.3, 0.62, noise2(along * 0.9, 5 + 7 * i, seed + 2)) + 0.09 * Math.exp(-along / 8)) * (0.4 + 1.2 * n) - e;
    const gone = Math.max(off(dy, dx, 0), off(dx, dy, 1), tip * (0.5 + 1 * n) - 0.85 * (dx + dy)), k = smoothstep(-0.05, 0.13, gone + 0.16 * (fine - 0.5));
    return k > 0.01 ? { color: core, much: 0.9 * k } : null;
  });
}
