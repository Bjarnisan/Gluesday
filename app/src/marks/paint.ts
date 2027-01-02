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
import { facing, inside, lightOf, offEdge, type Edge, type Lying, type P, type V3 } from './ground';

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
/** The bumps of a sheet take it, its hollows do not. (Three rows of noise, each turned another way: one alone showed its square grid close up.) */
const tooth = (x: number, y: number, seed: number): number => 0.35 + 0.95 * smoothstep(0.36, 0.68, 0.4 * noise2(1.9 * x + 1.3 * y, 1.9 * y - 1.3 * x, seed) + 0.33 * noise2(3.4 * x - 1.5 * y, 3.4 * y + 1.5 * x, seed + 1) + 0.27 * noise2(3.1 * x + 3.7 * y, 3.1 * y - 3.7 * x, seed + 2));

const MILK: V3 = [0.95, 0.94, 0.9];
/** Two colours of one dot: as much of both as they cover together. */
const both = (a: V3, n: number, b: V3, m: number): { color: V3; much: number } => { const t = n + m * (1 - n); return { color: t > 0 ? ([0, 1, 2].map((c) => (m * b[c] + n * (1 - m) * a[c]) / (m + n * (1 - m))) as V3) : a, much: t }; };
/** Paper that dried glue sank into: deeper and a little yellower than the sheet round it (the grain of the sheet stays to be seen). */
const soaked = (under: V3): V3 => { const t = smoothstep(0.2, 0.6, lightOf(under)); return [under[0] * (0.42 + 0.2 * t), under[1] * (0.3 + 0.2 * t), under[2] * (0.06 + 0.12 * t)]; };
/** The colour of what lies under a mark, place by place: glue runs over more than one sheet. */
export type Under = (x: number, y: number) => V3;
/** That sheet soaked, and how dark it is (0 light, 1 dark): worked out once for each sheet. */
function soaking(under: Under): (x: number, y: number) => { paper: V3; pale: number } {
  const known = new Map<V3, { paper: V3; pale: number }>();
  return (x, y) => { const c = under(x, y); let k = known.get(c); if (!k) known.set(c, (k = { paper: soaked(c), pale: 1 - smoothstep(0.12, 0.3, lightOf(c)) })); return k; };
}

/**
 * Glue that came out past the edge and dried: a flat puddle, glossy, its paper a little darker and yellower, with a clear rim where it dried last: dark on light
 * paper, on dark paper a pale line that catches the light. Where it lay thicker than half a mm it stayed milky (`thick`: this one did somewhere).
 */
export function pressedOut(q: Lying, e: Edge, under: Under, mess: number, rng: Rng): Painting {
  const seed = rng.int(0, 1 << 30), big = 0.55 + 1.25 * mess * (1 - 0.42 * mess), long = rng.range(9, 16) * big, wide = rng.range(3.8, 6.6) * big, thick = rng.chance(0.55), sheet = soaking(under);
  return picture('film', round(e.at[0], e.at[1], long + 0.5), (x, y) => {
    const d = -inside(q, x, y), r = Math.hypot(x - e.at[0], y - e.at[1]) / long;
    if (!(d > -0.8) || r >= 1 || !Number.isFinite(d)) return null;
    // (how far it came out: drops that ran together, wide here and hardly there)
    const W = wide * Math.sqrt(1 - r * r) * (0.1 + 1.25 * noise2(x * 0.24, y * 0.24, seed) ** 1.3 + 0.12 * noise2(x * 0.9, y * 0.9, seed + 1)), cover = smoothstep(0, 0.16, W - d);
    if (cover <= 0) return null;
    const { paper, pale } = sheet(x, y), t = clamp01(1 - Math.max(0, d) / W), patch = noise2(x * 0.5, y * 0.5, seed + 3), rim = Math.exp(-(((W - d - 0.28) / (0.16 + 0.14 * noise2(x * 0.5, y * 0.5, seed + 5))) ** 2)) * (0.45 + 0.55 * smoothstep(0.2, 0.6, noise2(x * 0.3, y * 0.3, seed + 4)));
    const core = thick ? smoothstep(0.42, 0.72, t * clamp01(W / 2.2) * (0.55 + 0.75 * noise2(x * 0.45, y * 0.45, seed + 7))) : 0;
    return {
      ...both(paper, cover * ((0.17 + 0.13 * patch) * (1 + 0.7 * pale) + 0.34 * rim * (1 - pale)), MILK, cover * Math.max(0.62 * core, 0.4 * rim * pale)),
      high: cover * (0.16 * Math.sqrt(t) + 0.1 * rim + 0.3 * core + 0.05 * noise2(x * 0.7, y * 0.7, seed + 8)), shine: cover * (0.85 + 0.15 * rim),
    };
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

/**
 * Wet glue wiped away with a finger: a thin film that gets thinner the way the finger went, in a bow, its sides and its end soft. Two or three streaks run
 * along it where the finger left more, each to an end of its own, and there it dried a little milky.
 */
export function wiped(q: Lying, e: Edge, under: Under, mess: number, rng: Rng): Painting {
  const a = Math.atan2(e.out[1], e.out[0]) + rng.range(-0.9, 0.9), c = Math.cos(a), s = Math.sin(a), big = 0.7 + 0.5 * mess, long = rng.range(12, 22) * big, half = rng.range(3.4, 5.2), seed = rng.int(0, 1 << 30), sheet = soaking(under), bow = rng.range(0.008, 0.022) * (rng.chance(0.5) ? 1 : -1);
  const streaks = Array.from({ length: rng.int(2, 3) }, () => ({ v: rng.range(-0.6, 0.6) * half, w: rng.range(0.35, 1), to: rng.range(0.45, 0.95) * long, much: rng.range(0.5, 1), sway: rng.int(0, 999) }));
  return picture('film', round(e.at[0], e.at[1], long + 3), (x, y) => {
    const dx = x - e.at[0], dy = y - e.at[1], t = dx * c + dy * s, v = -dx * s + dy * c - bow * t * t;
    if (t < -2 || t > long || Math.abs(v) > half * 1.2 || inside(q, x, y) > 1.5) return null;
    const wide = half * (0.72 + 0.28 * noise2(t * 0.16, 2, seed)) * (1 - 0.35 * Math.max(0, t / long)), side = smoothstep(1, 0.35, Math.abs(v) / wide), end = smoothstep(1, 0.25, t / long + 0.35 * (noise2(v * 0.55, 7, seed + 1) - 0.5)) * smoothstep(-2, 1, t);
    const film = side * end * (0.55 + 0.45 * noise2(x * 0.22, y * 0.22, seed + 2));
    let ridge = 0;
    for (const k of streaks) ridge = Math.max(ridge, k.much * Math.exp(-(((v - k.v - 0.8 * (noise2(t * 0.14, k.sway, seed + 3) - 0.5)) / k.w) ** 2)) * smoothstep(1, 0.4, t / k.to) * smoothstep(-2, 0.5, t));
    ridge *= side * (0.6 + 0.4 * noise2(t * 0.3, v * 0.8, seed + 4));
    return { ...both(sheet(x, y).paper, 0.2 * film, MILK, 0.36 * ridge), shine: clamp01(0.7 * film + 0.6 * ridge), high: 0.05 * film + 0.12 * ridge };
  });
}

/** What a dark colour is once it has come off: a little of its own hue, and the grey of all dirt. */
const DIRT: V3 = [0.36, 0.31, 0.27];
export const comesOff = (c: V3): V3 => [0, 1, 2].map((i) => 0.68 * c[i] + 0.32 * DIRT[i]) as V3;

/** However often a hand goes over it, rubbed-off colour stays a smudge: never more than `most` of the sheet is covered. */
const smudge = (v: number, most: number): number => most * (1 - Math.exp(-v / most));

/** What came off along an edge: from the rim outwards (or inwards), darkest right at it, in short strokes across it. `far`: mm in which it fades; `off`: mm from the edge. */
function strokes(seed: number, { at }: Edge, [nx, ny]: P, half: number, far: number, slant: number): (x: number, y: number, off: number) => number {
  return (x, y, off) => {
    const d = Math.max(0, off), dx = x - at[0], dy = y - at[1], along = -dx * ny + dy * nx, gone = Math.sqrt(Math.max(0, dx * dx + dy * dy - d * d)), r = (gone / half) ** 2 + (d / (3.6 * far)) ** 2;
    if (r >= 1) return 0;
    const s = along + slant * d, stroke = smoothstep(0.25, 0.8, 0.65 * noise2(s * 1.1, d * 0.14, seed) + 0.35 * noise2(s * 3.1, d * 0.3, seed + 2));
    // (a hand does not go along it evenly: here it bore down, there it hardly touched)
    const press = 0.3 + 1.1 * smoothstep(0.2, 0.75, noise2(along * 0.17, 4, seed + 6));
    return (0.8 * Math.exp(-d / 0.8) + Math.exp(-d / far) * (0.3 + 1.1 * stroke)) * press * (1 - r) ** 0.7 * tooth(x, y, seed);
  };
}

/** Colour of a dark piece on the sheet beside it: 15 to 30 mm of its edge, and 3 to 12 mm out. */
export function rubbed(q: Lying, e: Edge, much: number, rng: Rng): Painting {
  const color = comesOff(q.color), half = rng.range(8, 15), far = rng.range(2.8, 5), by = strokes(rng.int(0, 1 << 30), e, facing(q, e.at), half, far, rng.range(-0.5, 0.5));
  return picture('rub', round(e.at[0], e.at[1], half + 2 * far), (x, y) => {
    const d = -offEdge(q, x, y);
    return d > -0.5 ? { color, much: smudge(0.8 * much * by(x, y, d), 0.82) } : null;
  });
}

/** A light piece that lay on a dark one or was held by a hand that had: its rim has taken the colour, and a breath of it runs into the sheet. */
export function soiledRim(q: Lying, e: Edge, from: V3, much: number, rng: Rng): Painting {
  // (of a small piece a part, never all of it)
  const w = q.box[2] - q.box[0], h = q.box[3] - q.box[1], color = comesOff(from), half = Math.min(rng.range(8, 15), 0.42 * Math.max(w, h)), far = Math.min(rng.range(2.8, 5), 0.13 * Math.min(w, h)), seed = rng.int(0, 1 << 30), out = facing(q, e.at), by = strokes(seed, e, out, half, far, rng.range(-0.5, 0.5));
  return picture('rub', round(e.at[0], e.at[1], half + 2 * far), (x, y) => {
    const d = inside(q, x, y);
    if (d <= 0) return null;
    const along = -(x - e.at[0]) * out[1] + (y - e.at[1]) * out[0], rim = Math.exp(-d / (0.3 + 0.8 * noise2(along * 0.5, 3, seed + 4))) * smoothstep(0.3, 0.5, noise2(along * 0.33, 9, seed + 5)) * clamp01(1.6 - 1.6 * (Math.hypot(x - e.at[0], y - e.at[1]) / half));
    return { color, much: smudge(much * (0.45 * rim + 0.66 * by(x, y, d)), 0.78) };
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
