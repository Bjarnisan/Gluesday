/**
 * Tape appearance parameters (deterministic from seed): which kind of end (dispenser teeth,
 * scissors, hand-torn), end angles, lifted ends, creases, bubbles. Shared by tape layers and the
 * automatic 'tape-corners' strips.
 */
import type { ProjectStyle, RGB, TapeKind } from '../model/types';
import { Rng, hashSeed } from '../util/random';
import { fbm1, noise1 } from './noise';

export const TAPE_KIND_ID: Record<TapeKind, number> = { clear: 0, masking: 1, washi: 2, duct: 3, electrical: 4 };

/** 0 = scissors, 1 = dispenser teeth, 2 = hand torn, 3 = stretched/torn vinyl. */
export type EndStyle = 0 | 1 | 2 | 3;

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
}

export const DEFAULT_TAPE_COLORS: Record<TapeKind, RGB> = {
  clear: '#f4f1e6',
  masking: '#e6d9b3',
  washi: '#e9a3a8',
  duct: '#a7abb0',
  electrical: '#1c1c1e',
};

export function tapeSpec(kind: TapeKind, lengthMm: number, widthMm: number, color: RGB, pattern: number, seed: number, liftAmount = 0.35): TapeSpec {
  const rng = new Rng(hashSeed(seed, 'tape', kind));
  const end = (): EndStyle => {
    switch (kind) {
      case 'clear':
        return rng.chance(0.72) ? 1 : 0;
      case 'masking':
        return rng.chance(0.9) ? 2 : 0;
      case 'washi':
        return rng.chance(0.8) ? 2 : 0;
      case 'duct':
        return 2;
      case 'electrical':
        return rng.chance(0.5) ? 0 : 3;
    }
  };
  const e0 = end();
  const e1 = end();
  const ang = (e: EndStyle) => rng.gauss() * (e === 0 ? 0.12 : e === 1 ? 0.16 : 0.14);
  const lift = (): [number, number] => (rng.chance(0.25 + liftAmount * 0.5) ? [rng.range(0.1, 0.35 + liftAmount * 0.9), rng.range(3, 9)] : [0, 4]);
  const l0 = lift();
  const l1 = lift();
  const creases: [number, number, number, number][] = [];
  const nC = rng.chance(0.55) ? rng.int(1, 2) : 0;
  for (let i = 0; i < nC; i++) {
    creases.push([rng.range(-lengthMm * 0.45, lengthMm * 0.45), rng.range(-widthMm * 0.3, widthMm * 0.3), rng.range(0.6, 2.5), rng.range(0.25, 0.8)]);
  }
  const bubbles: [number, number, number, number][] = [];
  if (kind === 'clear' || kind === 'electrical' || kind === 'duct') {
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
    lift: [l0[0], l0[1], l1[0], l1[1]],
    creases,
    bubbles,
    matte: kind === 'clear' ? (rng.chance(0.25) ? 0.6 : 0) : 0,
  };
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
    switch (style) {
      case 0:
        return base + (noise1(y * 0.7, s) - 0.5) * 0.12;
      case 1: {
        // dispenser teeth: sharp zig-zag, ~1.15 mm pitch
        const t = Math.abs(((y / 1.15 + (s % 97) * 0.013) % 1 + 1) % 1 - 0.5) * 2;
        return base + t * 0.5 + (noise1(y * 3.0, s + 5) - 0.5) * 0.08;
      }
      case 2:
        return base + (fbm1(y * 0.5, s, 3) - 0.5) * 2.8 + (noise1(y * 3.7, s + 7) - 0.5) * 0.45 + (noise1(y * 14, s + 9) - 0.5) * 0.12;
      default:
        return base + (fbm1(y * 0.8, s + 3, 3) - 0.5) * 1.2;
    }
  };
  // fibres for torn paper ends; threads for duct tape
  const fibres = (style: EndStyle, s: number): Float32Array => {
    const out = new Float32Array(n);
    if (style < 2) return out;
    const r = new Rng(hashSeed(s, 'fibres', spec.kind));
    if (spec.kind === 'duct') {
      const pitch = 0.62;
      for (let i = 0; i < n; i++) {
        const y = -halfH + ((i + 0.5) / n) * 2 * halfH;
        const row = Math.round(y / pitch);
        const d = Math.abs(y - row * pitch);
        const len = hashUnit(row, s) < 0.55 ? Math.pow(hashUnit(row, s + 1), 2) * 1.3 : 0;
        out[i] = d < 0.05 ? len : 0;
      }
    } else if (spec.kind === 'masking' || spec.kind === 'washi') {
      const maxL = spec.kind === 'washi' ? 1.5 : 0.65;
      const prob = spec.kind === 'washi' ? 0.22 : 0.3;
      for (let i = 0; i < n; i++) out[i] = r.chance(prob) ? Math.pow(r.float(), 2) * maxL : 0;
    }
    return out;
  };
  const s0 = iseed, s1 = iseed + 37;
  const f0 = fibres(spec.ends[0], s0);
  const f1 = fibres(spec.ends[1], s1);
  for (let i = 0; i < n; i++) {
    const y = -halfH + ((i + 0.5) / n) * 2 * halfH;
    data[i * 4] = endAt(y, spec.ends[0], spec.endAngles[0], s0);
    data[i * 4 + 1] = endAt(-y, spec.ends[1], spec.endAngles[1], s1);
    data[i * 4 + 2] = f0[i];
    data[i * 4 + 3] = f1[i];
  }
  return { data, n, halfH };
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
