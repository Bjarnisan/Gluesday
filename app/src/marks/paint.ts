/**
 * The marks themselves: small pictures (10 dots a mm) with a colour, a height and a shine, each made for the place it lies at. Two kinds:
 *   'rub'   colour that came off something else and went into the paper: it takes light away (ink.multiply), from white paper most. What was rubbed off lies
 *           on the bumps of its sheet (rub(), Picture.grip)
 *   'film'  dried glue, or the bare core of worn card: it lies on top, and glue has a shine of its own (ink.gloss)
 * Measures: references 06 (squeezed glue 0.5 to 2 mm wide in stretches of 3 to 15 mm, crumbs of 0.5 to 3 mm, whitish where smeared thin), 09 (a wiped
 * smear is 5 to 10 mm wide at 5 to 15 %, and fades the way the finger went), and two real cards the owner named: colour rubs off on what stands out
 * first; the corners of a red card have lost theirs, each another way. Pure, card mm, y down.
 */
import { clamp01, noise2, smoothstep } from '../glue/noise';
import type { Rng } from '../util/random';
import { FELT_FULL, held, reachOf, type Grip } from '../build/marks/bite';
import { facing, inside, lightOf, offEdge, type Edge, type Lying, type P, type Tooth, type V3 } from './ground';

export const DOTS = 10;
export interface Dot { /** sRGB 0..1. */ color: V3; /** How much of it: 0..1. */ much: number; high?: number; shine?: number }
export interface Picture { kind: 'rub' | 'film'; x: number; y: number; w: number; h: number; rgba: Uint8ClampedArray; map: Uint8ClampedArray; /** Colour that lies on the bumps of its sheet only: for a photo, which asks its own bumps. */ grip?: Grip }
/** Colour rubbed off on a sheet: `color` is what it makes of white where all of it is touched, `much` how full that touch is, `share` how much of the sheet it reaches, the highest bumps first. */
export interface Touch { color: V3; much: number; share: number }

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
/**
 * A rub: a dry thing goes over the sheet and leaves its colour on what stands up. How far down it reaches is said for every dot; which dots those are, the bumps
 * of the sheet say, as they do for writing (build/marks/bite.ts): here those Standard draws, in a photo its own. Matt, as dye is: there is no wax in it.
 */
function* rub([x0, y0, x1, y1]: readonly number[], on: (x: number, y: number) => Tooth, of: (x: number, y: number) => Touch | null): Painting {
  const w = Math.ceil((x1 - x0) * DOTS), h = Math.ceil((y1 - y0) * DOTS), rgba = new Uint8ClampedArray(4 * w * h).fill(255), map = new Uint8ClampedArray(4 * w * h), grip: Grip = { tool: 'rub', rgba: new Uint8ClampedArray(4 * w * h), press: new Uint8ClampedArray(w * h) };
  let any = false;
  for (let j = 0, k = 0; j < h; j++, j % 4 || (yield)) for (let i = 0; i < w; i++, k++) {
    const x = x0 + (i + 0.5) / DOTS, y = y0 + (j + 0.5) / DOTS, d = of(x, y);
    if (!d || d.share < 0.01) continue;
    const { rough, high } = on(x, y), press = Math.round(255 * clamp01(d.share / reachOf('rub', 0.5, rough) / 2)), deep = d.much * held('rub', press / 255, rough, high);
    if (!press) continue;
    any = true;
    grip.press[k] = press;
    for (let c = 0; c < 3; c++) (grip.rgba[4 * k + c] = 255 * d.color[c]), (rgba[4 * k + c] = 255 * d.color[c] ** deep);
    grip.rgba[4 * k + 3] = 255 * FELT_FULL * d.much;
    map[4 * k + 3] = 255;
  }
  return any ? { kind: 'rub', x: x0, y: y0, w, h, rgba, map, grip } : null;
}
const round = (x: number, y: number, r: number): number[] => [x - r, y - r, x + r, y + r];
/** The bumps of a sheet take a little more than its hollows. (Two rows of noise, each turned another way: one alone showed its square grid close up.) */
const tooth = (x: number, y: number, seed: number): number => 0.82 + 0.36 * (0.55 * noise2(1.9 * x + 1.3 * y, 1.9 * y - 1.3 * x, seed) + 0.45 * noise2(3.1 * x + 3.7 * y, 3.1 * y - 3.7 * x, seed + 2));

/** Glue that dried thick. Neutral: dried white glue is milky or clear, never amber. */
const MILK: V3 = [0.97, 0.97, 0.965], NOTHING: V3 = [0, 0, 0];
/** Paper with dried glue in it is this much darker, in every colour alike: it keeps its hue. (Browner, a spill read as coffee; with a dark rim, as a cup stain.) */
const WET = 0.035;
/** Dried glue: clear, `thin` 0..1 of it, with a veil of milk (0..1) where it is thick. What gives it away is its shine, and the edge that catches the light. */
function glue(thin: number, milk: number, high: number, shine: number): Dot {
  const dark = WET * thin, much = dark + milk * (1 - dark);
  return { color: much > 0 ? ([0, 1, 2].map((c) => (milk * MILK[c]) / much) as V3) : NOTHING, much, high, shine };
}
/** A drop: round, lower at its rim. d: 0 in the middle, 1 at the edge. */
const dome = (d: number): number => Math.max(0, 1 - d * d);

/**
 * Glue pressed out along an edge and dried: a line 1 to 3 mm wide that swells into beads and thins out between them, clear, a little milky where a bead
 * is high. Sometimes a few drops lie beside it.
 */
export function pressedOut(q: Lying, e: Edge, mess: number, rng: Rng): Painting {
  const seed = rng.int(0, 1 << 30), half = rng.range(4, 8) * (0.7 + 0.5 * mess), wide = rng.range(1, 2.2) * (0.75 + 0.45 * mess), milky = rng.range(0.05, 0.2), [nx, ny] = facing(q, e.at);
  const drops = Array.from({ length: rng.chance(0.5) ? rng.int(1, 3) : 0 }, () => { const s = rng.range(-1.2, 1.2) * half, o = wide + rng.range(1, 5); return { x: e.at[0] - ny * s + nx * o, y: e.at[1] + nx * s + ny * o, r: rng.range(0.45, 1.1) }; });
  return picture('film', round(e.at[0], e.at[1], half + 7), (x, y) => {
    let high = 0, thin = 0;
    const d = -offEdge(q, x, y), gone = Math.hypot(x - e.at[0], y - e.at[1]), r = Math.sqrt(Math.max(0, gone * gone - d * d)) / half;
    if (d > -0.6 && r < 1) {
      // (by the place, not by how far along the edge it is: round a corner that leaps, and the line broke into hard white spikes)
      const W = wide * (1 - r ** 4) * (0.1 + 1.2 * smoothstep(0.25, 0.8, noise2(x * 0.42, y * 0.42, seed))), t = (d - 0.3 * W) / (0.7 * W);
      if (t < 1) (high = (t < 0 ? 1 : dome(t)) * Math.min(1, W / 2)), (thin = smoothstep(1, 0.8, t));
    }
    for (const k of drops) { const t = Math.hypot(x - k.x, y - k.y) / k.r; if (t < 1) (high = Math.max(high, dome(t) * 0.7 * k.r)), (thin = Math.max(thin, smoothstep(1, 0.85, t))); }
    return thin > 0 ? glue(thin, milky * thin * smoothstep(0.35, 0.95, high), 0.36 * high, thin) : null;
  });
}

/** One puddle that nobody wiped up (Daycare, one on a card): a flat clear film with a fine raised edge; the sheet under it buckled a little as it dried. */
export function puddle(q: Lying, e: Edge, rng: Rng): Painting {
  const seed = rng.int(0, 1 << 30), R = rng.range(4.5, 7), [nx, ny] = facing(q, e.at), cx = e.at[0] + nx * 0.45 * R, cy = e.at[1] + ny * 0.45 * R;
  return picture('film', round(cx, cy, 1.5 * R), (x, y) => {
    const a = Math.atan2(y - cy, x - cx), r = Math.hypot(x - cx, y - cy) / (R * (0.72 + 0.5 * noise2(3 + 1.4 * Math.cos(a), 3 + 1.4 * Math.sin(a), seed))), thin = smoothstep(1, 0.95, r);
    if (!(thin > 0)) return null;
    const edge = Math.exp(-(((1 - r) * R - 0.3) ** 2) / 0.04), buckled = noise2(x * 0.32, y * 0.32, seed + 2);
    return glue(thin, 0.03 * edge, 0.1 + 0.16 * edge + 0.22 * buckled, thin);
  });
}

/** Crumbs of a glue stick, or of glue that was rolled off a finger: small white lumps in a corner. */
export function crumbs(e: Edge, mess: number, rng: Rng): Painting {
  const n = rng.int(3, 5 + Math.round(3 * mess)), look = MILK, turn = Math.atan2(e.out[1], e.out[0]);
  const all = Array.from({ length: n }, () => { const a = turn + rng.range(-1.3, 1.3), d = -0.1 + 2.6 * rng.float() ** 2.6, r = 0.1 + 0.42 * rng.float() ** 2; return { x: e.at[0] + Math.cos(a) * d, y: e.at[1] + Math.sin(a) * d, r, k: rng.range(1, 2.1), t: rng.range(0, 3.14), seed: rng.int(0, 1 << 30) }; });
  return picture('film', round(e.at[0], e.at[1], 4.6), (x, y) => {
    let much = 0, high = 0;
    for (const c of all) {
      const dx = x - c.x, dy = y - c.y;
      if (Math.abs(dx) > 1.5 || Math.abs(dy) > 1.5) continue;
      const u = (dx * Math.cos(c.t) + dy * Math.sin(c.t)) / (c.r * c.k), v = (-dx * Math.sin(c.t) + dy * Math.cos(c.t)) / c.r, d = Math.hypot(u, v) * (0.72 + 0.56 * noise2(x * 3.1, y * 3.1, c.seed));
      if (d < 1) (much = Math.max(much, smoothstep(1, 0.7, d))), (high = Math.max(high, 0.35 * c.r * Math.sqrt(1 - d * d) / 0.4));
    }
    return much ? { color: look, much: 0.5 * much, high, shine: 0.3 * much } : null;
  });
}

/** Wet glue wiped away with a thumb: a thin film that shines, gets thinner the way the thumb went and ends softly, with two or three slightly milky streaks along it. */
export function wiped(q: Lying, e: Edge, mess: number, rng: Rng): Painting {
  const a = Math.atan2(e.out[1], e.out[0]) + rng.range(-0.9, 0.9), c = Math.cos(a), s = Math.sin(a), long = rng.range(8, 14) * (0.7 + 0.5 * mess), half = rng.range(3, 4.6), seed = rng.int(0, 1 << 30), bow = rng.range(0.008, 0.022) * (rng.chance(0.5) ? 1 : -1);
  const streaks = Array.from({ length: rng.int(2, 3) }, () => ({ v: rng.range(-0.6, 0.6) * half, w: rng.range(0.35, 0.9), to: rng.range(0.45, 0.95) * long, much: rng.range(0.5, 1), sway: rng.int(0, 999) }));
  return picture('film', round(e.at[0], e.at[1], long + 3), (x, y) => {
    const dx = x - e.at[0], dy = y - e.at[1], t = dx * c + dy * s, v = -dx * s + dy * c - bow * t * t;
    if (t < -2 || t > long || Math.abs(v) > half * 1.2 || inside(q, x, y) > 1.5) return null;
    const wide = half * (0.72 + 0.28 * noise2(t * 0.16, 2, seed)) * (1 - 0.35 * Math.max(0, t / long)), side = smoothstep(1, 0.35, Math.abs(v) / wide), end = smoothstep(1, 0.25, t / long + 0.35 * (noise2(v * 0.55, 7, seed + 1) - 0.5)) * smoothstep(-2, 1, t);
    const film = side * end * (0.55 + 0.45 * noise2(x * 0.22, y * 0.22, seed + 2));
    let ridge = 0;
    for (const k of streaks) ridge = Math.max(ridge, k.much * Math.exp(-(((v - k.v - 0.8 * (noise2(t * 0.14, k.sway, seed + 3) - 0.5)) / k.w) ** 2)) * smoothstep(1, 0.4, t / k.to) * smoothstep(-2, 0.5, t));
    ridge *= side * (0.6 + 0.4 * noise2(t * 0.3, v * 0.8, seed + 4));
    return glue(film, 0.1 * ridge, 0.04 * film + 0.1 * ridge, clamp01(0.75 * film + 0.5 * ridge));
  });
}

/** What a dark colour is once it has come off: a little of its own hue, and the grey of all dirt. */
const DIRT: V3 = [0.36, 0.31, 0.27];
export const comesOff = (c: V3): V3 => [0, 1, 2].map((i) => 0.68 * c[i] + 0.32 * DIRT[i]) as V3;

/** Rubbed-off colour never covers more of a sheet than this, however often a hand goes over it. */
export const MOST_RUBBED = 0.36;
/**
 * Colour that a hand took along, 8 to 15 mm the way the hand went (`way`): most of it where it came from, and then it gets less because fewer and fewer of the
 * paper's bumps take any, not because it gets paler; so its end is ragged. It has no shape of its own beyond that: even soft grey is a cloud on a photo, and
 * strokes are bristles. `from`: where it begins, `much`: 0..1 of the most there is, `off`: mm from the edge it came off.
 */
function smudge(from: P, way: number, much: number, rub: V3, off: (x: number, y: number) => number, rng: Rng): (x: number, y: number) => Touch | null {
  const c = Math.cos(way), s = Math.sin(way), long = rng.range(8, 15), wide = rng.range(5, 9), seed = rng.int(0, 1 << 30), bow = rng.range(-0.015, 0.015), color = rub.map((v) => 1 - MOST_RUBBED * (1 - v)) as V3;
  return (x, y) => {
    const dx = x - from[0], dy = y - from[1], t = dx * c + dy * s, v = -dx * s + dy * c - bow * t * t;
    const side = v / (0.5 * wide * (1 + 0.03 * Math.max(0, t))), end = long * (0.75 + 0.6 * noise2(v * 0.55, 3, seed));
    if (Math.abs(side) > 2.2 || t < -5 || t > 1.5 * end) return null;
    const along = t < 0 ? Math.exp(-((t / 2.2) ** 2)) : Math.exp(-2.1 * (t / end) ** 1.3), cloud = 0.6 + 0.6 * noise2(t * 0.16, v * 0.3, seed + 1), edge = 0.75 + 0.45 * Math.exp(-Math.max(0, off(x, y)) / 2.5);
    // (dragged along: in places the hand lay on a little harder, for a millimetre or three, never as a line)
    const drag = 0.8 + 0.4 * noise2(t * 0.4, v * 1.7, seed + 2);
    return { color, much: 0.85 + 0.15 * along, share: Math.min(0.92, 1.2 * much * along * Math.exp(-(side ** 2)) * cloud * edge * drag) };
  };
}
/** How far a smudge reaches, mm. */
const REACH = 21;

/** Colour of a dark piece on the sheet beside it. */
export function rubbed(q: Lying, e: Edge, way: number, much: number, on: (x: number, y: number) => Tooth, rng: Rng): Painting {
  const by = smudge(e.at, way, much, comesOff(q.color), (x, y) => -offEdge(q, x, y), rng);
  return rub(round(e.at[0], e.at[1], REACH), on, (x, y) => (offEdge(q, x, y) < 0.5 ? by(x, y) : null));
}
/** The same on a light piece that lay on a dark one, or was held by a hand that had: from its edge inwards. */
export function soiled(q: Lying, e: Edge, way: number, from: V3, much: number, on: (x: number, y: number) => Tooth, rng: Rng): Painting {
  const by = smudge(e.at, way, much, comesOff(from), (x, y) => inside(q, x, y), rng);
  return rub(round(e.at[0], e.at[1], REACH), on, (x, y) => (inside(q, x, y) > 0 ? by(x, y) : null));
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
