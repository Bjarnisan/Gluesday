/**
 * Tape appearance parameters (deterministic from seed): which kind of end (dispenser teeth,
 * scissors, hand-torn), end angles, lifted ends, creases, bubbles. Shared by tape layers and the
 * automatic 'tape-corners' strips.
 */
import type { ProjectStyle, RGB, TapeKind } from '../model/types';
import { Rng, hashSeed } from '../util/random';
import { fbm1, noise1 } from './noise';
import { MAX_WRINKLES, type TapeHand } from './tapeSkill';
import { kitUse } from '../model/skillTasks';

export const TAPE_KIND_ID: Record<TapeKind, number> = { clear: 0, masking: 1, washi: 2, duct: 3, electrical: 4, glitter: 5 };

/** 0 = scissors, 1 = dispenser teeth, 2 = hand torn, 3 = stretched/torn vinyl, 4 = scrim tear (duct tape). */
export type EndStyle = 0 | 1 | 2 | 3 | 4;

/**
 * Duct tape is polyethylene film on a woven cloth scrim: warp threads run along the tape (x), weft
 * threads across it (y). A hand tear across the width follows one weft thread, so the end is a nearly
 * straight line that steps from one weft thread to the next (one weft pitch in x) and a few broken warp
 * threads stay poking out beyond it. These numbers are shared with the tape shader (shaders.tapeFS).
 * Measured from real photos, see references/28-duct-tape-tears/NOTES.md.
 */
/** Spacing (mm) of the warp threads across the width: the rows poking threads sit on. */
export const DUCT_WARP_MM = 0.95;
/** Spacing (mm) of the weft threads along the length = the size of one step of the tear. */
export const DUCT_WEFT_MM = 1.7;
/** Width (mm) of one broken warp yarn. */
export const DUCT_THREAD_MM = 0.28;
/** Longest poking thread (mm): the fibre length cap of the duct tape shader. */
export const DUCT_FIB_MAX = 1.8;

export interface TapeSpec {
  kind: TapeKind;
  lengthMm: number;
  widthMm: number;
  color: RGB;
  /** Second colour (washi ink). */
  color2: RGB;
  pattern: number;
  seed: number;
  /** The strip shows where it leaves the card (TapeLayer.edgeV, TAP-006). */
  edge?: boolean;
  ends: [EndStyle, EndStyle];
  endAngles: [number, number];
  /** Lift (mm) and lifted length (mm) for each end. */
  lift: [number, number, number, number];
  /** Up to 2 creases: x, y (mm, tape frame), angle, strength. */
  creases: [number, number, number, number][];
  /** Up to 3 bubbles: x, y, rx, ry (mm). */
  bubbles: [number, number, number, number][];
  /** 0 glossy .. 1 matte (clear tape: glossy vs "magic" frosted). */
  matte: number;
  /** Clear tape: how much was never rubbed down and lies loose, milky (tapeSkill tapeLoose; absent = none). */
  loose?: number;
  /** Laid since version 4 (tapeSkill tapeReal): drawn as real tape lies. */
  real?: boolean;
  /** Skill (glue/tapeSkill.ts): torn-end raggedness multiplier (1 = the plain look), scissors cut wobble (mm). The long edges never change: tape comes off a roll at one width. */
  tear?: number;
  waver?: number;
  /** Skill: jaggedness (mm) of cut and torn ends, uneven pressure slope. */
  jag?: number;
  press?: number;
  /**
   * Duct tape only, absent unless the strip was made with the lengthwise-tear flag (GLU-118): which long edges were
   * ripped along the cloth, [edge at y = -width/2, edge at y = +width/2]. Read the edges with tapeLongEdges(spec).
   */
  longTear?: [boolean, boolean];
  /** An end folded in on itself, absent on most strips: the fold line nx*x + ny*y = c (tape mm); what lies beyond it (> c) is turned over onto the strip, sticky side up. */
  fold?: [number, number, number];
}

export const DEFAULT_TAPE_COLORS: Record<TapeKind, RGB> = {
  clear: '#f4f1e6',
  masking: '#e6d9b3',
  washi: '#e9a3a8',
  duct: '#a7abb0',
  electrical: '#1c1c1e',
  glitter: '#57b6cc',
};

/** Does this seed rip its duct strip lengthwise? A small share (about 12 percent) of strips; the caller decides whether to ask at all. */
export function ductLongTearPick(seed: number): boolean {
  return new Rng(hashSeed(seed, 'tape-duct-long-pick')).chance(0.12);
}

/**
 * `longTear` (default false = every look stays as it was): a duct strip whose long edge(s) were ripped along the
 * cloth. Which side(s) comes from its own hash of the seed (one edge 70 percent, both 30 percent), so no other draw moves.
 * Ignored for other kinds. Pass ductLongTearPick(seed) to get the usual small share.
 */
export function tapeSpec(kind: TapeKind, lengthMm: number, widthMm: number, color: RGB, pattern: number, seed: number, liftAmount = 0.35, hand?: TapeHand, longTear = false): TapeSpec {
  const rng = new Rng(hashSeed(seed, 'tape', kind));
  // duct tape draws its end styles from its own generator, so every other draw of `rng` (angles, lifts,
  // creases, bubbles) stays exactly where it was
  const ductRng = kind === 'duct' ? new Rng(hashSeed(seed, 'tape-duct-end')) : null;
  const dispenser = !hand || kitUse(hand.skill, 'tapeDispenser', seed) >= 0.5;
  const end = (): EndStyle => {
    switch (kind) {
      case 'clear':
        // (the teeth are the dispenser's: a hand without one snips the tape off with scissors)
        return rng.chance(0.72) && dispenser ? 1 : 0;
      case 'masking':
        return rng.chance(0.9) ? 2 : 0;
      case 'washi':
        return rng.chance(0.8) ? 2 : 0;
      case 'duct':
        // hand torn along a weft thread; scissors now and then (duct tape cuts too)
        return ductRng!.chance(0.15) ? 0 : 4;
      case 'electrical':
        return rng.chance(0.5) ? 0 : 3;
      case 'glitter':
        // thin paper with flakes on it: cut with scissors, or torn off by hand
        return rng.chance(0.55) ? 0 : 2;
    }
  };
  // (a hand that lays the strip: God-like cuts both ends cleanly with scissors, nothing torn)
  const clean = !!hand?.clean;
  const e0: EndStyle = clean ? (end(), 0) : end();
  const e1: EndStyle = clean ? (end(), 0) : end();
  const skew = hand ? hand.skew : 1;
  // (a scrim tear follows a thread: about 1 degree off square)
  // (a dispenser's cutter lies square across the tape: a strip pulled off it leans half as much as one nobody laid)
  const ang = (e: EndStyle) => rng.gauss() * (e === 0 ? 0.12 : e === 1 ? (hand ? 0.08 : 0.16) : e === 4 ? 0.017 : 0.14) * skew + 0;
  const lift = (): [number, number] => (rng.chance(0.25 + liftAmount * 0.5) ? [rng.range(0.1, 0.35 + liftAmount * 0.9), rng.range(3, 9)] : [0, 4]);
  const l0 = lift();
  const l1 = lift();
  let creases: [number, number, number, number][] = [];
  const nC = rng.chance(0.55) ? rng.int(1, 2) : 0;
  for (let i = 0; i < nC; i++) {
    creases.push([rng.range(-lengthMm * 0.45, lengthMm * 0.45), rng.range(-widthMm * 0.3, widthMm * 0.3), rng.range(0.6, 2.5), rng.range(0.25, 0.8)]);
  }
  if (hand) creases = wrinkles(hand, lengthMm, widthMm, seed, kind);
  const bubbles: [number, number, number, number][] = [];
  if (!clean && (kind === 'clear' || kind === 'electrical' || kind === 'duct')) {
    const nB = rng.chance(0.35) ? rng.int(1, 2) : 0;
    for (let i = 0; i < nB; i++) {
      const r = rng.range(0.4, 1.4);
      bubbles.push([rng.range(-lengthMm * 0.4, lengthMm * 0.4), rng.range(-widthMm * 0.35, widthMm * 0.35), r * rng.range(1, 2.2), r]);
    }
  }
  const lifts: [number, number, number, number] = clean ? [0, 4, 0, 4] : hand ? [l0[0] * hand.curl, l0[1] * (0.8 + 0.2 * hand.curl), l1[0] * hand.curl, l1[1] * (0.8 + 0.2 * hand.curl)] : [l0[0], l0[1], l1[0], l1[1]];
  // (the draws of rng keep their order: ink, sheet seed, end angles)
  const color2 = washiInk(color, rng);
  const sheet = (seed % 997) + rng.float();
  const endAngles: [number, number] = [ang(e0), ang(e1)];
  // (washi torn by hand: a steep tear leaves one long pointed corner, which happens now and then, not on most strips)
  if (hand && kind === 'washi') {
    for (const i of [0, 1] as const) {
      const max = hashUnit(i, (seed | 0) + 91) < WASHI_POINT_CHANCE ? WASHI_POINT_ANGLE : WASHI_TEAR_ANGLE;
      endAngles[i] = Math.max(-max, Math.min(max, endAngles[i]));
    }
  }
  const folded = hand ? endFold(hand, lengthMm, widthMm, seed, kind) : null;
  // (a folded end does not stick: it stands a little off the paper)
  if (folded) {
    const i = folded.end * 2;
    lifts[i] = Math.max(lifts[i], folded.lift);
    lifts[i + 1] = Math.max(lifts[i + 1], folded.reach);
  }
  return {
    kind,
    lengthMm,
    widthMm,
    color,
    color2,
    pattern,
    seed: sheet,
    ends: [e0, e1],
    endAngles,
    lift: lifts,
    ...(folded ? { fold: folded.line } : {}),
    creases,
    bubbles: hand ? handBubbles(hand, lengthMm, widthMm, seed, kind) : bubbles,
    matte: kind === 'clear' ? (rng.chance(0.25) ? 0.6 : 0) : 0,
    ...(hand ? { tear: hand.tear, waver: hand.waver, jag: hand.jag, press: hand.press } : {}),
    ...(longTear && kind === 'duct' ? { longTear: ductLongSides(seed) } : {}),
  };
}

/** A hand-torn washi end leans at most this far off square (rad) ... */
export const WASHI_TEAR_ANGLE = 0.16;
/** ... except for about one end in eight, which may run off into a long pointed corner (rad). */
export const WASHI_POINT_ANGLE = 0.6;
export const WASHI_POINT_CHANCE = 0.12;

/** Chance that a strip has an end folded in on itself, at the ladder knots (Daycare .. God-like). */
export const END_FOLD_CHANCE = [0.25, 0.125, 0, 0, 0] as const;

/**
 * The end a clumsy hand let touch itself (docs/SKILL_MODEL.md C.11): one end only, its last 4 to 12 mm folded under,
 * sticky side to sticky side, a few degrees askew (so a sliver of glue peeks out at one side), only on strips over 25 mm. Its own hash of the seed; the chance falls with the skill,
 * so for one strip a fold only goes away as the hand gets better.
 */
function endFold(hand: TapeHand, lengthMm: number, widthMm: number, seed: number, kind: TapeKind): { line: [number, number, number]; end: 0 | 1; lift: number; reach: number } | null {
  const t = Math.min(1, Math.max(0, hand.skill)) * 4;
  const k = Math.min(3, Math.floor(t));
  const chance = END_FOLD_CHANCE[k] + (END_FOLD_CHANCE[k + 1] - END_FOLD_CHANCE[k]) * (t - k);
  const r = new Rng(hashSeed(seed, 'tape-end-fold', kind));
  if (hand.clean || lengthMm <= 25 || r.float() >= chance) return null;
  const end: 0 | 1 = r.chance(0.5) ? 0 : 1;
  const out = end === 0 ? -1 : 1;
  const a = r.range(4, Math.min(12, lengthMm * 0.25));
  const askew = ((r.range(2.5, 8) * Math.PI) / 180) * (r.chance(0.5) ? 1 : -1);
  // the fold line's normal points at the end that was turned over; it crosses the centre line a mm inside that end
  const nx = out * Math.cos(askew), ny = Math.sin(askew);
  const reach = a + 0.5 * widthMm * Math.abs(Math.tan(askew)) + 2;
  return { line: [nx, ny, nx * out * (lengthMm / 2 - a)], end, lift: r.range(0.35, 0.8), reach };
}

function ductLongSides(seed: number): [boolean, boolean] {
  const r = new Rng(hashSeed(seed, 'tape-duct-long-sides'));
  if (r.chance(0.3)) return [true, true];
  return r.chance(0.5) ? [true, false] : [false, true];
}

/**
 * The wrinkles of a strip laid by `hand`: creases mostly across the strip (angle about square to its length, wandering
 * with the skill), more of them on a longer strip, drawn from their own hash of the seed so the end styles and lifts of
 * the strip do not move. The count is floor(expected + u) with u a fixed hash of the seed: for one strip it is monotone in
 * the skill, and 0 at God-like.
 */
export function wrinkles(hand: TapeHand, lengthMm: number, widthMm: number, seed: number, kind: TapeKind): [number, number, number, number][] {
  if (hand.wrinkles <= 0) return [];
  const r = new Rng(hashSeed(seed, 'tape-wrinkles', kind));
  const expect = hand.wrinkles * Math.min(2.5, Math.max(0.5, lengthMm / 40));
  const n = Math.min(MAX_WRINKLES, Math.floor(expect + r.float()));
  const out: [number, number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const x = r.range(-lengthMm * 0.45, lengthMm * 0.45);
    const y = r.range(-widthMm * 0.3, widthMm * 0.3);
    const a = Math.PI / 2 + r.gauss() * (0.3 + 0.5 * (1 - hand.skill));
    const str = hand.wrinkleStrength * r.range(0.6, 1);
    out.push([x, y, a, str]);
    // bunched film: a clumsy hand leaves a second crease alongside (a fixed draw per wrinkle, so the total only grows as the skill drops)
    const ub = r.float(), dx = r.range(0.8, 2.2) * (r.chance(0.5) ? 1 : -1), da = r.gauss() * 0.15, dy = r.range(-1, 1);
    if (ub < hand.bunch && out.length < MAX_WRINKLES) out.push([x + dx, y + dy, a + da, str * 0.8]);
  }
  return out.slice(0, MAX_WRINKLES);
}

/** Air bubbles trapped by a hand that laid the strip badly (any kind of tape): count floor(expected + u), monotone in the skill. */
export function handBubbles(hand: TapeHand, lengthMm: number, widthMm: number, seed: number, kind: TapeKind): [number, number, number, number][] {
  if (hand.bubbles <= 0) return [];
  const r = new Rng(hashSeed(seed, 'tape-bubbles', kind));
  const n = Math.min(3, Math.floor(hand.bubbles * Math.min(1.5, Math.max(0.5, lengthMm / 40)) + r.float()));
  const out: [number, number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const rad = r.range(0.5, 1.5);
    out.push([r.range(-lengthMm * 0.4, lengthMm * 0.4), r.range(-widthMm * 0.3, widthMm * 0.3), rad * r.range(1, 2.4), rad]);
  }
  return out;
}

/**
 * Cross-width profile of a tape strip, sampled at PROFILE_N points over y in [-halfH, halfH] (mm,
 * tape frame). Per sample (RGBA float):
 *   R = inward offset of the left end at y (left end edge at x = -len/2 + R)
 *   G = inward offset of the right end at y (right end edge at x = len/2 - G)
 *   B = length of fibres / threads poking out beyond the left end (mm, 0 = none)
 *   A = same for the right end.
 * Precomputed on the CPU so the shader does a texture fetch instead of fbm noise per end.
 */
export interface TapeProfile {
  data: Float32Array;
  n: number;
  halfH: number;
}

export const PROFILE_N = 512;

export function tapeProfile(spec: TapeSpec): TapeProfile {
  const n = PROFILE_N;
  const halfH = spec.widthMm / 2 + 0.6;
  const data = new Float32Array(n * 4);
  const iseed = Math.floor(spec.seed * 7919) | 0;
  const endAt = (y: number, style: EndStyle, ang: number, s: number): number => {
    const base = Math.tan(ang) * y;
    const tear = spec.tear ?? 1;
    const waver = spec.waver ?? 0;
    const jag = spec.jag ?? 0;
    const jg = jag > 0 ? jagged(y, s + 21, style === 4 ? 0.6 : 2.4) * jag * (style === 0 ? 1 : 0.6) : 0;
    switch (style) {
      case 0:
        // a scissors cut: nearly straight; a careless hand wobbles the line (spec.waver mm)
        return base + jg + (noise1(y * 0.7, s) - 0.5) * 0.12 * tear + (waver > 0 ? (fbm1(y * 0.3, s + 11, 3) - 0.5) * 2 * waver : 0);
      case 1: {
        // dispenser teeth: sharp zig-zag, ~1.15 mm pitch
        const t = Math.abs(((y / 1.15 + (s % 97) * 0.013) % 1 + 1) % 1 - 0.5) * 2;
        // (no snips here, whoever pulls: spec.jag is a hand with scissors)
        return base + (t * 0.5 + (noise1(y * 3.0, s + 5) - 0.5) * 0.08) * tear;
      }
      case 2:
        // laid by a hand: an uneven tear (a scoop or two, ragged stretches between quieter ones), not a row of even teeth
        if (spec.tear !== undefined) return base + raggedTear(y, s, tear, jag);
        return base + jg + ((fbm1(y * 0.5, s, 3) - 0.5) * 2.8 + (noise1(y * 3.7, s + 7) - 0.5) * 0.45 + (noise1(y * 14, s + 9) - 0.5) * 0.12) * tear;
      default:
        return base + jg + (fbm1(y * 0.8, s + 3, 3) - 0.5) * 1.2 * tear;
    }
  };
  // a scrim tear (duct tape) scaled about its straight line: the steps and lip shrink or grow with spec.tear
  const scaleScrim = (sc: ScrimEnd | null, ang: number): ScrimEnd | null => {
    const tr = spec.tear ?? 1;
    if (!sc || tr === 1) return sc;
    const tan = Math.tan(ang);
    for (let i = 0; i < n; i++) {
      const y = -halfH + ((i + 0.5) / n) * 2 * halfH;
      sc.off[i] = tan * y + (sc.off[i] - tan * y) * tr;
      sc.fib[i] = Math.min(DUCT_FIB_MAX, sc.fib[i] * tr);
    }
    return sc;
  };
  // fibres for torn paper ends (duct tape threads: scrimEnd)
  const fibres = (style: EndStyle, s: number): Float32Array => {
    const out = new Float32Array(n);
    if (style < 2) return out;
    const r = new Rng(hashSeed(s, 'fibres', spec.kind));
    if (spec.kind === 'masking' || spec.kind === 'washi') {
      const maxL = spec.kind === 'washi' ? 1.5 : 0.65;
      const prob = spec.kind === 'washi' ? 0.22 : 0.3;
      for (let i = 0; i < n; i++) out[i] = (r.chance(prob) ? Math.pow(r.float(), 2) * maxL : 0) * Math.min(1.2, spec.tear ?? 1); // (a clumsy tear is more uneven, its fibres are no longer)
    }
    return out;
  };
  const s0 = iseed, s1 = iseed + 37;
  const jagScrim = (y: number, s: number): number => ((spec.jag ?? 0) > 0 ? jagged(y, s + 21, 0.6) * (spec.jag ?? 0) * 0.5 : 0);
  // scrim tears (duct tape) are generated over the physical y of the strip, both ends on the same cloth
  const rowPhase = hashUnit(iseed, 77);
  const sc0 = spec.ends[0] === 4 ? scaleScrim(scrimEnd(n, halfH, spec.endAngles[0], s0, rowPhase), spec.endAngles[0]) : null;
  const sc1 = spec.ends[1] === 4 ? scaleScrim(scrimEnd(n, halfH, spec.endAngles[1], s1, rowPhase), spec.endAngles[1]) : null;
  // (since version 4: not a fringe of them, but none to three thin threads)
  const f0 = sc0 ? (spec.real ? looseThreads(n, halfH, s0, spec.tear) : sc0.fib) : fibres(spec.ends[0], s0);
  const f1 = sc1 ? (spec.real ? looseThreads(n, halfH, s1, spec.tear) : sc1.fib) : fibres(spec.ends[1], s1);
  for (let i = 0; i < n; i++) {
    const y = -halfH + ((i + 0.5) / n) * 2 * halfH;
    data[i * 4] = sc0 ? sc0.off[i] + jagScrim(y, s0) : endAt(y, spec.ends[0], spec.endAngles[0], s0);
    data[i * 4 + 1] = sc1 ? sc1.off[i] + jagScrim(-y, s1) : endAt(-y, spec.ends[1], spec.endAngles[1], s1);
    data[i * 4 + 2] = f0[i];
    data[i * 4 + 3] = f1[i];
  }
  // (glitter tape, TAP-004: where it was nipped off, a small nick at one end, near a corner)
  if (spec.kind === 'glitter') {
    const r = new Rng(hashSeed(iseed, 'glitter-nick'));
    const side = r.chance(0.5) ? 0 : 1, at = (r.chance(0.5) ? 1 : -1) * spec.widthMm * r.range(0.24, 0.4), half = r.range(0.7, 1.2), deep = r.range(0.7, 1.5);
    for (let i = 0; i < n; i++) {
      const y = -halfH + ((i + 0.5) / n) * 2 * halfH;
      // (the far end's offsets are read at the same y)
      const t = 1 - Math.abs(y - at) / half;
      if (t > 0) data[i * 4 + side] += deep * Math.min(1, t * 1.6);
    }
  }
  return { data, n, halfH };
}

export interface ScrimEnd {
  /** Inward offset of the end (mm) per profile sample (physical y, ascending). */
  off: Float32Array;
  /** Length (mm) of the broken warp thread poking out beyond the end at that sample, 0 = none. */
  fib: Float32Array;
}

/**
 * One torn end of duct tape, over the profile's n samples across y in [-halfH, halfH] (mm).
 *  - the end is a straight line a degree or so off square (ang, rad) that jumps from one weft thread to the
 *    next at a few places: piecewise constant steps of one weft pitch (DUCT_WEFT_MM) in a bounded random
 *    walk (|level| <= 2 threads), plus a faint ragged lip of the film (a few hundredths of a mm);
 *  - a handful of warp yarns (DUCT_THREAD_MM wide, on the warp rows DUCT_WARP_MM apart) stay poking out
 *    straight along x: 1..5 clusters of 1..3 neighbours, lengths skewed short (0.5..DUCT_FIB_MAX mm, about 1 mm; the shader curls them).
 * rowPhase [0,1) places the warp rows (shared by both ends of a strip: it is one cloth).
 */
export function scrimEnd(n: number, halfH: number, ang: number, s: number, rowPhase = 0): ScrimEnd {
  const r = new Rng(hashSeed(s, 'scrim-end'));
  const off = new Float32Array(n);
  const fib = new Float32Array(n);
  const dy = (2 * halfH) / n;
  const weftX = (k: number) => k * DUCT_WEFT_MM + (hashUnit(k + 4096, s) - 0.5) * 0.12;
  const tan = Math.tan(ang);
  let level = 0;
  let nextAt = -halfH + 5 + r.float() * 32;
  for (let i = 0; i < n; i++) {
    const y = -halfH + (i + 0.5) * dy;
    while (y >= nextAt) {
      // the tear jumps to a neighbouring weft thread, mostly back towards where it came from
      let dir = level === 0 ? (r.chance(0.5) ? 1 : -1) : r.chance(0.85) ? -Math.sign(level) : Math.sign(level);
      let m = r.chance(0.1) ? 2 : 1;
      if (Math.abs(level + dir * m) > 2) {
        dir = -dir;
        if (Math.abs(level + dir * m) > 2) m = 1;
      }
      level += dir * m;
      nextAt += 6 + -Math.log(1 - r.float() * 0.999) * 18;
    }
    const lip = (noise1(y * 1.7, s + 3) - 0.5) * 0.1 + (noise1(y * 7.3, s + 4) - 0.5) * 0.06;
    off[i] = tan * y + weftX(level) + lip;
  }
  // broken warp threads
  const rows: number[] = [];
  const k0 = Math.floor(-halfH / DUCT_WARP_MM - rowPhase) - 1;
  const k1 = Math.ceil(halfH / DUCT_WARP_MM - rowPhase) + 1;
  for (let k = k0; k <= k1; k++) {
    const yk = (k + rowPhase) * DUCT_WARP_MM + (hashUnit(k + 8192, Math.floor(rowPhase * 1e6)) - 0.5) * 0.1;
    if (Math.abs(yk) < halfH - 0.3) rows.push(yk);
  }
  const u = r.float();
  const nCl = u < 0.06 ? 0 : 1 + Math.floor(((u - 0.06) / 0.94) * 4.999);
  const wT = Math.max(DUCT_THREAD_MM, 2.2 * dy);
  for (let c = 0; c < nCl && rows.length; c++) {
    const v = r.float();
    const size = v < 0.45 ? 1 : v < 0.8 ? 2 : 3;
    const lc = 0.7 + (DUCT_FIB_MAX - 0.7) * Math.pow(r.float(), 1.8);
    const first = r.int(0, rows.length - 1);
    for (let m = 0; m < size && first + m < rows.length; m++) {
      const len = Math.min(DUCT_FIB_MAX, Math.max(0.5, lc * r.range(0.55, 1)));
      const yk = rows[first + m];
      const i0 = Math.max(0, Math.ceil((yk - wT / 2 + halfH) / dy - 0.5));
      const i1 = Math.min(n - 1, Math.floor((yk + wT / 2 + halfH) / dy - 0.5));
      for (let i = i0; i <= i1; i++) fib[i] = Math.max(fib[i], len);
    }
  }
  return { off, fib };
}

/** Width (mm) and longest length (mm) of a loose thread at the torn end of a duct strip laid since version 4. */
export const LOOSE_THREAD_MM = 0.14;
export const LOOSE_THREAD_MAX = 3.5;

/** The threads left hanging at one torn end (strips laid since version 4): 0 to 3, thin, a few mm. Per profile sample as ScrimEnd.fib. */
export function looseThreads(n: number, halfH: number, s: number, tear = 1): Float32Array {
  const fib = new Float32Array(n);
  if (tear <= 0) return fib;
  const r = new Rng(hashSeed(s, 'loose-threads'));
  const count = [0, 1, 1, 2, 2, 3][r.int(0, 5)];
  const dy = (2 * halfH) / n, wide = Math.max(LOOSE_THREAD_MM, 1.5 * dy);
  for (let t = 0; t < count; t++) {
    // (on the strip, clear of its long edges)
    const y = r.range(-halfH + 1.2, halfH - 1.2), len = r.range(1.1, LOOSE_THREAD_MAX);
    const i0 = Math.max(0, Math.ceil((y - wide / 2 + halfH) / dy - 0.5)), i1 = Math.min(n - 1, Math.floor((y + wide / 2 + halfH) / dy - 0.5));
    for (let i = i0; i <= i1; i++) fib[i] = len;
  }
  return fib;
}

/** Longest loose weft stub (mm) on a lengthwise-torn duct edge: "a few mm". */
export const DUCT_LONG_FIB_MAX = 4;
/** Samples along x of a lengthwise-torn edge. */
export const LONG_EDGE_N = 2048;

/** One lengthwise-ripped long edge of a duct strip, sampled at LONG_EDGE_N points over x in [-len/2, len/2]. */
export interface LongEdge {
  /** Inward offset (mm, >= 0) of the edge from the nominal long edge at that x: the film edge is at y = -/+(width/2 - off). */
  off: Float32Array;
  /** Length (mm) of the loose weft thread poking out beyond the film edge at that x (outward, along y); 0 between threads. */
  fib: Float32Array;
}

export interface TapeLongEdges {
  n: number;
  lengthMm: number;
  /** [edge at y = -width/2, edge at y = +width/2]; null where that edge is not torn. */
  edges: [LongEdge | null, LongEdge | null];
}

/**
 * The lengthwise rip of a duct strip (GLU-118), null unless spec.longTear is set.
 *
 * The tear follows a warp yarn, so along x the edge is nearly straight and wanders sideways only by stepping from one
 * warp row to the next (DUCT_WARP_MM, level 0..3, a step every 15..100 mm). The weft yarns it cuts through (one per
 * DUCT_WEFT_MM) leave a dense fringe of loose stubs poking out across the edge: ~85 percent of weft positions carry a
 * stub DUCT_THREAD_MM wide, 0.4..DUCT_LONG_FIB_MAX mm long, skewed short, neighbours alike. spec.tear scales stub length
 * and the steps. Deterministic from spec.seed.
 *
 * How the shader reads it (upload each non-null edge as a 1-D RGBA/RG float texture of LONG_EDGE_N texels over
 * x in [-len/2, len/2], R = off, G = fib, mipmapped like profileMips): for a fragment at (x, y) on the side s,
 *   d = (width/2 - off(x)) - |y|           // > 0 inside the film (|y| measured toward that edge)
 *   film where d >= 0, discard otherwise, except the thread:
 *   thread where -fib(x) <= d < 0 (the stub continues the film outward by fib mm, DUCT_THREAD_MM wide because fib is
 *   only non-zero within the thread's x range); draw it as cloth colour with the warp-weave shading, no film gloss.
 * Samples beyond the nominal half height (halfH = width/2 + 0.6 in tapeProfile) have room for fib up to 0.6 mm only,
 * so the quad must be widened by DUCT_LONG_FIB_MAX when spec.longTear is set.
 */
export function tapeLongEdges(spec: TapeSpec): TapeLongEdges | null {
  if (!spec.longTear || spec.kind !== 'duct') return null;
  const iseed = Math.floor(spec.seed * 7919) | 0;
  const mk = (on: boolean, side: number): LongEdge | null =>
    on ? ductLongEdge(LONG_EDGE_N, spec.lengthMm, iseed + 101 * (side + 1), spec.tear ?? 1) : null;
  return { n: LONG_EDGE_N, lengthMm: spec.lengthMm, edges: [mk(spec.longTear[0], 0), mk(spec.longTear[1], 1)] };
}

/** One lengthwise-torn long edge over n samples across x in [-lengthMm/2, lengthMm/2]; see tapeLongEdges. */
export function ductLongEdge(n: number, lengthMm: number, s: number, tear = 1): LongEdge {
  const r = new Rng(hashSeed(s, 'duct-long-edge'));
  const off = new Float32Array(n);
  const fib = new Float32Array(n);
  const dx = lengthMm / n;
  let level = r.int(0, 1);
  let nextAt = -lengthMm / 2 + 8 + r.float() * 40;
  for (let i = 0; i < n; i++) {
    const x = -lengthMm / 2 + (i + 0.5) * dx;
    while (x >= nextAt) {
      level = level === 0 ? 1 : level === 3 ? 2 : level + (r.chance(0.5) ? 1 : -1);
      nextAt += 15 + -Math.log(1 - r.float() * 0.999) * 30;
    }
    const lip = (noise1(x * 0.9, s + 3) - 0.5) * 0.12 + (noise1(x * 5.1, s + 4) - 0.5) * 0.06;
    off[i] = Math.max(0, (level * DUCT_WARP_MM + lip) * tear);
  }
  // loose weft stubs, one per weft pitch
  const phase = r.float() * DUCT_WEFT_MM;
  const wT = Math.max(DUCT_THREAD_MM, 2.2 * dx);
  const k0 = Math.floor((-lengthMm / 2 - phase) / DUCT_WEFT_MM) - 1;
  const k1 = Math.ceil((lengthMm / 2 - phase) / DUCT_WEFT_MM) + 1;
  for (let k = k0; k <= k1; k++) {
    if (hashUnit(k + 16384, s) > 0.85) continue;
    const xk = phase + k * DUCT_WEFT_MM + (hashUnit(k + 4096, s + 1) - 0.5) * 0.2;
    const mood = 0.65 + 0.55 * noise1(xk * 0.12, s + 6);
    const len = Math.min(DUCT_LONG_FIB_MAX, Math.max(0.4, (0.4 + (DUCT_LONG_FIB_MAX - 0.4) * Math.pow(hashUnit(k + 32768, s + 2), 1.8)) * mood)) * tear;
    const i0 = Math.max(0, Math.ceil((xk - wT / 2 + lengthMm / 2) / dx - 0.5));
    const i1 = Math.min(n - 1, Math.floor((xk + wT / 2 + lengthMm / 2) / dx - 0.5));
    for (let i = i0; i <= i1; i++) fib[i] = Math.max(fib[i], len);
  }
  return { off, fib };
}

/**
 * Mip chain of a profile (box filter, pairs of samples; level 0 = the profile itself, down to 1 sample).
 * The tape shader reads the level of its pixel footprint across the tape: a hand-torn end wiggles and
 * sheds fibres on a scale far finer than a pixel at export scale, and point-sampling the full-resolution
 * profile drew the end as a binary staircase with stray pixels (critic paper-J). Averaged over the
 * footprint, the end's position is pre-filtered and the fibre lengths become their mean (a faint fuzz).
 */
export function profileMips(data: Float32Array, n: number): Float32Array[] {
  const levels: Float32Array[] = [data];
  let prev = data;
  let w = n;
  while (w > 1) {
    const nw = Math.max(1, w >> 1);
    const out = new Float32Array(nw * 4);
    for (let i = 0; i < nw; i++) {
      const a = 2 * i, b = Math.min(w - 1, 2 * i + 1);
      for (let c = 0; c < 4; c++) out[i * 4 + c] = 0.5 * (prev[a * 4 + c] + prev[b * 4 + c]);
    }
    levels.push(out);
    prev = out;
    w = nw;
  }
  return levels;
}

/** A paper tape end torn by a hand (mm inward): tear and jag are the skill's amounts, 0 = a straight line. */
function raggedTear(y: number, s: number, tear: number, jag: number): number {
  const w = y + (noise1(y * 0.31, s + 31) - 0.5) * 3.2; // warped: no even spacing anywhere
  const rough = noise1(y * 0.19, s + 33) ** 2 * 2.2;
  const scoop = (fbm1(w * 0.13, s, 2) - 0.5) * 2.4 * tear + (noise1(w * 0.24, s + 21) - 0.5) * 2.2 * jag;
  const bite = (fbm1(w * 0.62, s + 1, 3) - 0.5) * 1.5 * tear * rough;
  return scoop + bite + ((noise1(w * 3.3, s + 7) - 0.5) * 0.4 + (noise1(w * 13, s + 9) - 0.5) * 0.14) * Math.min(1.4, tear);
}

/** A polyline of straight bits (each seg mm long) with random heights in -0.5..0.5: the snips of a careless cut. */
function jagged(y: number, s: number, seg: number): number {
  const t = y / seg + 100000;
  const i = Math.floor(t);
  const f = t - i;
  return hashUnit(i, s) * (1 - f) + hashUnit(i + 1, s) * f - 0.5;
}

function hashUnit(i: number, s: number): number {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(s, 0xc2b2ae35);
  h ^= h >>> 13;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function rgbToHex(c: [number, number, number]): RGB {
  return '#' + c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');
}

/** Ink colour for washi patterns: white on dark/saturated bases, a deep shade on light ones. */
function washiInk(color: RGB, rng: Rng): RGB {
  const [r, g, b] = hexToRgb(color);
  const l = 0.3 * r + 0.59 * g + 0.11 * b;
  if (l < 0.55) return rng.chance(0.7) ? '#f6f2e8' : '#d8b24a';
  const opts: RGB[] = ['#b3202a', '#1f6b3a', '#f8f5ee', rgbToHex([r * 0.45, g * 0.45, b * 0.45])];
  return rng.pick(opts);
}

/** Tape used for automatic 'tape-corners', from the project style's feel. */
export function cornerTapeFor(style: ProjectStyle, seed: number): { kind: TapeKind; color: RGB; pattern: number } {
  const rng = new Rng(hashSeed(seed, 'corner-tape', style.id));
  const pal = style.palette.length ? style.palette : ['#e9a3a8'];
  switch (style.id) {
    case 'zine':
      return rng.chance(0.62) ? { kind: 'clear', color: DEFAULT_TAPE_COLORS.clear, pattern: 0 } : { kind: 'masking', color: DEFAULT_TAPE_COLORS.masking, pattern: 0 };
    case 'scrapbook':
      return rng.chance(0.5)
        ? { kind: 'washi', color: lighten(rng.pick(pal), 0.35), pattern: rng.int(0, 3) }
        : { kind: 'masking', color: DEFAULT_TAPE_COLORS.masking, pattern: 0 };
    case 'rustic':
      return { kind: 'masking', color: rng.chance(0.5) ? '#ddcfa6' : '#e6d9b3', pattern: 0 };
    case 'kindergarten':
      return rng.chance(0.8) ? { kind: 'clear', color: DEFAULT_TAPE_COLORS.clear, pattern: 0 } : { kind: 'washi', color: lighten(rng.pick(pal), 0.25), pattern: rng.int(0, 3) };
    default:
      return { kind: 'clear', color: DEFAULT_TAPE_COLORS.clear, pattern: 0 };
  }
}

function lighten(c: RGB, t: number): RGB {
  const [r, g, b] = hexToRgb(c);
  return rgbToHex([r + (1 - r) * t, g + (1 - g) * t, b + (1 - b) * t]);
}
