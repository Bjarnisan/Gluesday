/**
 * Tape appearance parameters (deterministic from seed): which kind of end (dispenser teeth,
 * scissors, hand-torn), end angles, lifted ends, creases, bubbles. Shared by tape layers and the
 * automatic 'tape-corners' strips.
 */
import type { ProjectStyle, RGB, TapeKind } from '../model/types';
import { Rng, hashSeed } from '../util/random';
import { fbm1, noise1 } from './noise';
import { MAX_WRINKLES, type TapeHand } from './tapeSkill';

export const TAPE_KIND_ID: Record<TapeKind, number> = { clear: 0, masking: 1, washi: 2, duct: 3, electrical: 4 };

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
export const DUCT_FIB_MAX = 6;

export interface TapeSpec {
  kind: TapeKind;
  lengthMm: number;
  widthMm: number;
  color: RGB;
  /** Second colour (washi ink). */
  color2: RGB;
  pattern: number;
  seed: number;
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
  /** Skill (glue/tapeSkill.ts): torn-end raggedness multiplier (1 = the plain look), scissors cut wobble (mm), long-edge waviness (mm). */
  tear?: number;
  waver?: number;
  wave?: number;
  /** Skill: jaggedness (mm) of cut and torn ends, signed taper (mm) of the half width from one end to the other, uneven pressure slope. */
  jag?: number;
  taper?: number;
  press?: number;
}

export const DEFAULT_TAPE_COLORS: Record<TapeKind, RGB> = {
  clear: '#f4f1e6',
  masking: '#e6d9b3',
  washi: '#e9a3a8',
  duct: '#a7abb0',
  electrical: '#1c1c1e',
};

export function tapeSpec(kind: TapeKind, lengthMm: number, widthMm: number, color: RGB, pattern: number, seed: number, liftAmount = 0.35, hand?: TapeHand): TapeSpec {
  const rng = new Rng(hashSeed(seed, 'tape', kind));
  // duct tape draws its end styles from its own generator, so every other draw of `rng` (angles, lifts,
  // creases, bubbles) stays exactly where it was
  const ductRng = kind === 'duct' ? new Rng(hashSeed(seed, 'tape-duct-end')) : null;
  const end = (): EndStyle => {
    switch (kind) {
      case 'clear':
        return rng.chance(0.72) ? 1 : 0;
      case 'masking':
        return rng.chance(0.9) ? 2 : 0;
      case 'washi':
        return rng.chance(0.8) ? 2 : 0;
      case 'duct':
        // hand torn along a weft thread; scissors now and then (duct tape cuts too)
        return ductRng!.chance(0.15) ? 0 : 4;
      case 'electrical':
        return rng.chance(0.5) ? 0 : 3;
    }
  };
  // (a hand that lays the strip: God-like cuts both ends cleanly with scissors, nothing torn)
  const clean = !!hand?.clean;
  const e0: EndStyle = clean ? (end(), 0) : end();
  const e1: EndStyle = clean ? (end(), 0) : end();
  const skew = hand ? hand.skew : 1;
  // (a scrim tear follows a thread: about 1 degree off square)
  const ang = (e: EndStyle) => rng.gauss() * (e === 0 ? 0.12 : e === 1 ? 0.16 : e === 4 ? 0.017 : 0.14) * skew + 0;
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
  return {
    kind,
    lengthMm,
    widthMm,
    color,
    color2: washiInk(color, rng),
    pattern,
    seed: (seed % 997) + rng.float(),
    ends: [e0, e1],
    endAngles: [ang(e0), ang(e1)],
    lift: clean ? [0, 4, 0, 4] : hand ? [l0[0] * hand.curl, l0[1] * (0.8 + 0.2 * hand.curl), l1[0] * hand.curl, l1[1] * (0.8 + 0.2 * hand.curl)] : [l0[0], l0[1], l1[0], l1[1]],
    creases,
    bubbles: hand ? handBubbles(hand, lengthMm, widthMm, seed, kind) : bubbles,
    matte: kind === 'clear' ? (rng.chance(0.25) ? 0.6 : 0) : 0,
    ...(hand ? { tear: hand.tear, waver: hand.waver, wave: hand.wave, jag: hand.jag, taper: hand.taper === 0 ? 0 : hand.taper * (new Rng(hashSeed(seed, 'tape-lay', kind)).chance(0.5) ? 1 : -1), press: hand.press } : {}),
  };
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
    const jg = jag > 0 ? jagged(y, s + 21, style === 4 ? 0.6 : 2.4) * jag * (style === 0 ? 1 : style === 1 ? 0.5 : 0.6) : 0;
    switch (style) {
      case 0:
        // a scissors cut: nearly straight; a careless hand wobbles the line (spec.waver mm)
        return base + jg + (noise1(y * 0.7, s) - 0.5) * 0.12 * tear + (waver > 0 ? (fbm1(y * 0.3, s + 11, 3) - 0.5) * 2 * waver : 0);
      case 1: {
        // dispenser teeth: sharp zig-zag, ~1.15 mm pitch
        const t = Math.abs(((y / 1.15 + (s % 97) * 0.013) % 1 + 1) % 1 - 0.5) * 2;
        return base + jg + (t * 0.5 + (noise1(y * 3.0, s + 5) - 0.5) * 0.08) * tear;
      }
      case 2:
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
      sc.fib[i] *= tr;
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
      for (let i = 0; i < n; i++) out[i] = (r.chance(prob) ? Math.pow(r.float(), 2) * maxL : 0) * (spec.tear ?? 1);
    }
    return out;
  };
  const s0 = iseed, s1 = iseed + 37;
  const jagScrim = (y: number, s: number): number => ((spec.jag ?? 0) > 0 ? jagged(y, s + 21, 0.6) * (spec.jag ?? 0) * 0.5 : 0);
  // scrim tears (duct tape) are generated over the physical y of the strip, both ends on the same cloth
  const rowPhase = hashUnit(iseed, 77);
  const sc0 = spec.ends[0] === 4 ? scaleScrim(scrimEnd(n, halfH, spec.endAngles[0], s0, rowPhase), spec.endAngles[0]) : null;
  const sc1 = spec.ends[1] === 4 ? scaleScrim(scrimEnd(n, halfH, spec.endAngles[1], s1, rowPhase), spec.endAngles[1]) : null;
  const f0 = sc0 ? sc0.fib : fibres(spec.ends[0], s0);
  const f1 = sc1 ? sc1.fib : fibres(spec.ends[1], s1);
  for (let i = 0; i < n; i++) {
    const y = -halfH + ((i + 0.5) / n) * 2 * halfH;
    data[i * 4] = sc0 ? sc0.off[i] + jagScrim(y, s0) : endAt(y, spec.ends[0], spec.endAngles[0], s0);
    data[i * 4 + 1] = sc1 ? sc1.off[i] + jagScrim(-y, s1) : endAt(-y, spec.ends[1], spec.endAngles[1], s1);
    data[i * 4 + 2] = f0[i];
    data[i * 4 + 3] = f1[i];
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
 *    straight along x: 1..3 clusters of 1..3 neighbours, lengths skewed short (0.5..DUCT_FIB_MAX mm).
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
  const nCl = u < 0.06 ? 0 : u < 0.48 ? 1 : u < 0.84 ? 2 : 3;
  const wT = Math.max(DUCT_THREAD_MM, 2.2 * dy);
  for (let c = 0; c < nCl && rows.length; c++) {
    const v = r.float();
    const size = v < 0.45 ? 1 : v < 0.8 ? 2 : 3;
    const lc = 0.9 + (DUCT_FIB_MAX - 0.9) * Math.pow(r.float(), 2.3);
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
