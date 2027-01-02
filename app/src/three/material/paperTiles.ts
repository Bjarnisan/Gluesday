/**
 * Papers whose own structure is what one knows them by: the strands of washi, the ridges of crepe, the flecks of recycled paper and grey board,
 * the speckle and shives of kraft, the lines of laid paper, the weave of linen card. Each has a tile of its own instead of the shared one; Standard
 * and 3D paper draw the same tile, at the same size in mm and in the same places of the sheet (OWN_TAPS_GLSL). Pure, seeded, made when the paper
 * is first drawn. x = along the grain (crepe: along the ridges).
 */
import { EMBOSS_MM, EMBOSS_SPREADS, getPaperType, isEmbossed } from '../../model/papers';
import type { PaperTypeId } from '../../model/types';
import { FELT_TILE_MM, FELT_TONE, feltTile } from './feltTile';
import { addNoise, blur, mulberry32, packRelief, packScalar } from './noise';

export interface PaperTile {
  /** What the tile is wide, mm. */
  mm: number;
  n: number;
  /** Height, mean 0, SD 1. */
  h: Float32Array;
  /** Paler and darker than the sheet, 0..1: strands, ridge tops and troughs, flecks. */
  pale: Float32Array;
  dark: Float32Array;
  /** Means of the two as they are drawn (as two copies over each other, if they are): the sheet as a whole keeps its colour. */
  paleMean: number;
  darkMean: number;
  /** Ruled lines: drawn once. Two copies, one a little turned and smaller, would make a moire of them. */
  single: boolean;
  /** Its textures, where a worker made them already (textures.ts readyTile): a page has better things to do. */
  ready?: { relief: Uint8Array<ArrayBuffer>; form: Uint8Array<ArrayBuffer>; /** The clouds `form` was made with (formTile), if it is not for all. */ flocMm?: number; standard?: Uint8Array<ArrayBuffer> };
}

type Rnd = () => number;
const between = (r: Rnd, a: number, b: number): number => a + (b - a) * r();
const gauss = (r: Rnd): number => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185307 * r());

interface Strands {
  count: number;
  /** All in px. */
  len: [number, number];
  radius: [number, number];
  alpha: [number, number];
  /** Spread of the direction round the grain, rad, and how much one turns over its length. */
  spread: number;
  curl: number;
}

/** Long fibres, each with its own width, strength and wandering course; thinner towards its ends. */
function strands(out: Float32Array, n: number, o: Strands, r: Rnd): void {
  const m = n - 1;
  // (they lie in loose bunches)
  const knots = Array.from({ length: 12 }, () => [r() * n, r() * n]);
  for (let i = 0; i < o.count; i++) {
    let x = r() * n, y = r() * n, a = gauss(r) * o.spread;
    if (r() < 0.55) [x, y] = [knots[i % 12][0] + gauss(r) * 0.09 * n, knots[i % 12][1] + gauss(r) * 0.05 * n];
    const len = between(r, ...o.len) * (0.4 + 0.6 * r()), rad = o.radius[0] + (o.radius[1] - o.radius[0]) * r() * r(), al = between(r, ...o.alpha);
    const steps = Math.ceil(len);
    const mean = a;
    let bend = (gauss(r) * o.curl) / len, turnAt = steps * between(r, 0.1, 0.4);
    for (let s = 0; s < steps; s++) {
      // (and wander, but keep to their way)
      if (s > turnAt) {
        bend = (gauss(r) * o.curl * 1.6 - 0.9 * (a - mean)) / len;
        turnAt = s + steps * between(r, 0.12, 0.35);
      }
      a += bend;
      x += Math.cos(a);
      y += Math.sin(a);
      const t = Math.min(1, (4 * Math.min(s, steps - s)) / steps), w = rad * (0.45 + 0.55 * t), R = Math.ceil(w + 0.7);
      const cx = Math.round(x), cy = Math.round(y);
      for (let dy = -R; dy <= R; dy++) {
        for (let dx = -R; dx <= R; dx++) {
          const c = Math.min(1, Math.max(0, w + 0.5 - Math.hypot(cx + dx - x, cy + dy - y))) * al * (0.35 + 0.65 * t);
          const p = ((cy + dy) & m) * n + ((cx + dx) & m);
          if (c > out[p]) out[p] = c;
        }
      }
    }
  }
}

/** Bits of other paper in the pulp: longish, with a ragged outline. Radii in px. */
function flecks(out: Float32Array, n: number, count: number, radius: [number, number], alpha: [number, number], r: Rnd): void {
  const m = n - 1;
  for (let i = 0; i < count; i++) {
    const x = r() * n, y = r() * n, a = r() * Math.PI, rad = radius[0] + (radius[1] - radius[0]) * r() * r(), k = between(r, 0.35, 0.95), al = between(r, ...alpha);
    const w = [gauss(r) * 0.14, gauss(r) * 0.12, gauss(r) * 0.08], f = [r() * 6.28, r() * 6.28, r() * 6.28], R = Math.ceil(rad * 1.5) + 1;
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const u = dx * Math.cos(a) + dy * Math.sin(a), v = (dy * Math.cos(a) - dx * Math.sin(a)) / k, q = Math.atan2(v, u);
        const edge = rad * (1 + w[0] * Math.cos(2 * q + f[0]) + w[1] * Math.cos(3 * q + f[1]) + w[2] * Math.cos(5 * q + f[2]));
        const c = Math.min(1, Math.max(0, (edge - Math.hypot(u, v)) * k + 0.5)) * al;
        const p = ((Math.round(y) + dy) & m) * n + ((Math.round(x) + dx) & m);
        if (c > out[p]) out[p] = c;
      }
    }
  }
}

function unit(h: Float32Array): Float32Array {
  let s = 0, q = 0;
  for (const v of h) s += v;
  s /= h.length;
  for (const v of h) q += (v - s) ** 2;
  const k = 1 / (Math.sqrt(q / h.length) || 1);
  return h.map((v) => (v - s) * k);
}
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

type Fields = Pick<PaperTile, 'h' | 'pale' | 'dark'>;
const field = (n: number): Float32Array => new Float32Array(n * n);

/** Unryu washi: long strands of mulberry bark that curl over a thin, soft sheet (references/14 washi__unryu-heavy-scan, washi__white-green-fibres-crinkle-scan). */
function washi(n: number, px: number): Fields {
  const r = mulberry32(71), h = field(n), pale = field(n), dark = field(n);
  const long = { len: [7 * px, 30 * px] as [number, number], spread: 0.42, curl: 2.2 };
  strands(dark, n, { ...long, count: 170, radius: [0.03 * px, 0.11 * px], alpha: [0.15, 0.55] }, r);
  strands(dark, n, { count: 8, len: [4 * px, 11 * px], radius: [0.06 * px, 0.13 * px], alpha: [0.7, 1], spread: 0.9, curl: 2.4 }, r);
  strands(pale, n, { ...long, count: 170, radius: [0.03 * px, 0.13 * px], alpha: [0.2, 0.9] }, r);
  // the ground: finer fibres, hardly to be seen one by one
  strands(dark, n, { count: 1300, len: [3 * px, 12 * px], radius: [0.3, 0.8], alpha: [0.1, 0.42], spread: 0.7, curl: 1.2 }, r);
  strands(pale, n, { count: 1000, len: [3 * px, 12 * px], radius: [0.3, 0.8], alpha: [0.1, 0.45], spread: 0.7, curl: 1.2 }, r);
  // it dries into small soft wrinkles, longer along the grain
  addNoise(h, n, 22, 42, 1, r);
  addNoise(h, n, 48, 90, 0.5, r);
  addNoise(h, n, 110, 170, 0.25, r);
  const base = unit(h);
  for (let i = 0; i < base.length; i++) base[i] += 1.5 * Math.max(pale[i], dark[i]);
  return { h: base, pale, dark };
}

/**
 * Crepe: scraped off the drying drum in small sharp folds, close and nearly parallel, that run into each other (references/14
 * crepe__orange-crepe-flat, crepe__yellow-blue-crepe-sheets). A fold is a thin groove with one steep and one gentle side.
 */
function crepe(n: number, px: number): Fields {
  const r = mulberry32(83), h = field(n), wave = field(n), pale = field(n), dark = field(n), m = n - 1;
  const rows = Math.round(n / px / CREPE_PITCH), pitch = n / rows, steep = 0.045 * px, gentle = 0.5 * pitch, line = 0.034 * px;
  // the folds do not run straight, and neighbours bend together; in one place they lie deeper and closer than in another, over some millimetres
  const lie = field(n);
  addNoise(lie, n, 2, 3, 1, r);
  addNoise(lie, n, 5, 7, 0.75, r);
  addNoise(lie, n, 11, 17, 0.4, r);
  const place = unit(lie);
  addNoise(wave, n, 5, 9, 1, r);
  addNoise(wave, n, 13, 26, 0.4, r);
  const up = Math.ceil(steep * 5), down = Math.ceil(gentle * 2.6);
  const fold = (at: number, k: number): void => {
    // (one line right across the tile: how far it strays and how deep it is change as it goes)
    const waves = (fs: readonly number[]): ((x: number) => number) => {
      const w = fs.map((f) => [Math.round(f * between(r, 0.7, 1.4)), r() * 6.2831853, gauss(r) / Math.sqrt(fs.length)]);
      return (x) => w.reduce((s, [f, p, a]) => s + a * Math.sin((6.2831853 * f * x) / n + p), 0);
    };
    const stray = waves([2, 5, 9, 13]), depth = waves([4, 7, 12, 18]), kink = waves([31, 47, 70]);
    for (let x = 0; x < n; x++) {
      const y = at + pitch * (0.27 * stray(x) + 0.012 * kink(x)) + 0.45 * px * wave[(Math.round(at) & m) * n + x], d = Math.min(1.5, k * smooth(-2.4, 0.6, depth(x)) * Math.max(0.35, 1 + 0.27 * place[(Math.round(at) & m) * n + x]));
      if (d < 0.02) continue;
      const y0 = Math.floor(y);
      for (let i = -up; i <= down; i++) {
        const v = y0 + i - y, p = ((y0 + i) & m) * n + x;
        h[p] -= d * (v < 0 ? Math.exp(v / steep) : Math.exp(-v / gentle));
        if (v > 3 * line) continue;
        dark[p] = Math.max(dark[p], d * Math.exp(-((v / line) ** 2)));
        pale[p] = Math.max(pale[p], 0.6 * d * Math.exp(-(((v + 2.4 * steep) / (1.5 * steep)) ** 2)));
      }
    }
  };
  for (let i = 0; i < rows; i++) {
    // (some are deep, some hardly there)
    fold((i + 0.5) * pitch, Math.min(1.4, Math.max(0.55, 1 + 0.2 * gauss(r))));
    fold((i + between(r, -0.2, 0.2)) * pitch, between(r, 0.25, 0.7));
  }
  // (and where they lie deeper the sheet is darker as a whole: patches, over millimetres and centimetres)
  for (let p = 0; p < n * n; p++) dark[p] = Math.min(1, dark[p] + PATCHES * Math.max(0, 1 + 0.6 * place[p]));
  return { h: unit(blur(h, n, 1)), pale, dark };
}
/** From one fold to the next, mm. */
const CREPE_PITCH = 0.64;
/** How much darker the patches of crepe are, on average. */
const PATCHES = 0.09;
/** How strong the two tones of grey board are, 0..1 for one standard deviation. Weak: most of its grain is in its height, where two copies add up. */
const PEPPER = 0.14;
const GREY_FELT = 0.18, KRAFT_FELT = 0.1;
/** In grey board the strong flecks are bits of other paper: a white one where the tile is very pale, an ochre one where it is pale and dark at once (both shaders). */
export const BITS_GLSL = /* glsl */ `
float ochreBit( float pale, float dark ) { return smoothstep( 0.25, 0.55, min( pale, dark ) ); }
/** The darkest are nearly black: on top of the fleck's own tint. */
float darkBit( float dark ) { return 1.0 - 0.5 * smoothstep( 0.68, 0.84, dark ); }
vec3 paperBits( vec3 col, float pale, float ochre ) {
  return mix( mix( col, vec3( 0.78, 0.76, 0.70 ), smoothstep( 0.64, 0.76, pale ) ), vec3( 0.42, 0.33, 0.18 ), ochre );
}`;
/** A felt of paler and darker fibres (grey board, kraft): how much lighter the high ones are, per standard deviation (both shaders). */
const FELT: Partial<Record<PaperTypeId, number>> = { greyboard: GREY_FELT, kraft: KRAFT_FELT, felt: FELT_TONE };
export const feltTone = (id: PaperTypeId): number => FELT[id] ?? 0;
/**
 * Where both shaders read a tile of this file. q: mm on the sheet as in sheet/flocs.ts. Two copies, the second smaller and turned a little (strands and
 * ridges keep their direction). First slid along its ridges, some millimetres over a card, so that no two of its repeats stand in a row; the
 * ridges stay as they are, for each slides along itself. Not where it is drawn once: ruled lines are straight.
 */
export const OWN_TAPS_GLSL = /* glsl */ `
const mat2 OWN_TURN = mat2( 0.9945, 0.1045, -0.1045, 0.9945 );
const float OWN_SECOND = 0.77;
vec2 ownSlide( vec2 q ) { return q + vec2( 5.0 * sin( q.y * 0.061 + 1.0 ) + 2.0 * sin( q.y * 0.147 + 2.6 ), 0.8 * sin( q.x * 0.058 + 4.0 ) ); }
vec2 ownTap2( vec2 q, float tile ) { return OWN_TURN * q / ( tile * OWN_SECOND ) + vec2( 0.31, 0.57 ); }
`;
export const warmSpecks = (id: PaperTypeId): boolean => id === 'greyboard';

/** Recycled paper: an even ground with bits of what it was before (references/14 cardboard__chipboard-flecks: about 4 dark and 3 light ones per cm2, 0.3 to 0.6 mm). */
function recycled(n: number, px: number): Fields {
  const r = mulberry32(97), h = field(n), pale = field(n), dark = field(n), cm2 = (n / px / 10) ** 2;
  // (each renderer lays two copies of the tile over each other: a little over half of what is to be seen)
  flecks(dark, n, Math.round(1.9 * cm2), [0.1 * px, 0.27 * px], [0.5, 1], r);
  flecks(dark, n, Math.round(45 * cm2), [0.04 * px, 0.11 * px], [0.3, 0.95], r);
  flecks(pale, n, Math.round(2 * cm2), [0.12 * px, 0.3 * px], [0.4, 0.95], r);
  flecks(pale, n, Math.round(34 * cm2), [0.04 * px, 0.11 * px], [0.35, 0.95], r);
  strands(dark, n, { count: Math.round(1.6 * cm2), len: [0.8 * px, 3 * px], radius: [0.02 * px, 0.045 * px], alpha: [0.3, 0.85], spread: 1.2, curl: 0.9 }, r);
  strands(pale, n, { count: Math.round(5 * cm2), len: [0.8 * px, 3 * px], radius: [0.02 * px, 0.04 * px], alpha: [0.3, 0.8], spread: 1.2, curl: 0.9 }, r);
  addNoise(h, n, 28, 34, 0.7, r);
  addNoise(h, n, 60, 72, 1, r);
  addNoise(h, n, 128, 150, 0.6, r);
  return { h: unit(h), pale, dark };
}

/** Short fibres over and under each other, paler and darker, in no bunches: a felt. Lengths in px; the sum, to be brought to scale. */
function felt(n: number, count: number, len: [number, number], spread: number, r: Rnd): Float32Array {
  const out = field(n), m = n - 1;
  for (let i = 0; i < count; i++) {
    const a = gauss(r) * spread, c = Math.cos(a), s = Math.sin(a), steps = Math.round(between(r, ...len)), v = gauss(r);
    let x = r() * n, y = r() * n;
    for (let k = 0; k < steps; k++, x += c, y += s) {
      const i0 = Math.floor(x), j0 = Math.floor(y), fx = x - i0, fy = y - j0;
      out[(j0 & m) * n + (i0 & m)] += v * (1 - fx) * (1 - fy);
      out[(j0 & m) * n + ((i0 + 1) & m)] += v * fx * (1 - fy);
      out[((j0 + 1) & m) * n + (i0 & m)] += v * (1 - fx) * fy;
      out[((j0 + 1) & m) * n + ((i0 + 1) & m)] += v * fx * fy;
    }
  }
  return out;
}

/**
 * Grey board: old paper of every kind, beaten grey. Pale and dark fibres lie in a felt, one tone running into the other, and in it a few small, sharp
 * bits: white ones, fewer ochre and black ones, and pale hairs (references/14 cardboard__grey-board-recycled).
 */
function greyboard(n: number, px: number): Fields {
  const r = mulberry32(109), h = field(n), pale = field(n), dark = field(n), cm2 = (n / px / 10) ** 2;
  const tones = unit(felt(n, Math.round(30000 * cm2), [0.05 * px, 0.22 * px], 0.9, r));
  addNoise(tones, n, 90, 110, 0.3, r);
  addNoise(tones, n, 330, 400, 0.5, r);
  const grain = unit(tones);
  for (let p = 0; p < n * n; p++) {
    if (grain[p] > 0) pale[p] = Math.min(0.6, PEPPER * grain[p]);
    else dark[p] = Math.min(0.6, -PEPPER * grain[p]);
  }
  flecks(pale, n, Math.round(3.5 * cm2), [0.08 * px, 0.17 * px], [0.75, 0.86], r);
  flecks(pale, n, Math.round(14 * cm2), [0.045 * px, 0.08 * px], [0.6, 0.86], r);
  flecks(dark, n, Math.round(2.2 * cm2), [0.055 * px, 0.12 * px], [0.95, 1], r);
  flecks(dark, n, Math.round(6 * cm2), [0.04 * px, 0.08 * px], [0.35, 0.7], r);
  strands(pale, n, { count: Math.round(7 * cm2), len: [0.5 * px, 2 * px], radius: [0.02 * px, 0.045 * px], alpha: [0.45, 0.72], spread: 1.3, curl: 1.2 }, r);
  // (pale over dark is pale: both at once means ochre, BITS_GLSL)
  for (let p = 0; p < n * n; p++) {
    if (pale[p] > dark[p]) dark[p] = Math.min(dark[p], 0.2);
    else pale[p] = Math.min(pale[p], 0.2);
  }
  const ochre = field(n);
  flecks(ochre, n, Math.round(2 * cm2), [0.08 * px, 0.16 * px], [0.9, 1], r);
  for (let p = 0; p < n * n; p++) {
    if (!ochre[p]) continue;
    pale[p] = Math.max(pale[p], ochre[p]);
    dark[p] = Math.max(dark[p], ochre[p]);
  }
  addNoise(h, n, 40, 56, 0.25, r);
  addNoise(h, n, 160, 210, 0.3, r);
  const fine = unit(h);
  for (let p = 0; p < n * n; p++) h[p] = grain[p] + 0.35 * fine[p];
  return { h: unit(h), pale, dark };
}

/**
 * Kraft: raw brown pulp, a fine close speckle of paler and darker fibres, hardly longer one way than the other; in it small sharp shives (bits of
 * wood), and here and there a thin pale hair. Measured on references/14 cardboard__kraft-liner-surface and kraft__kraft-strip-flat (no ruler: 10 and
 * 6 px/mm assumed): 1 to 3 shives per cm2 half as light as the sheet and some 10 fainter ones, 0.1 mm wide and 0.2 to 0.4 long.
 */
function kraft(n: number, px: number): Fields {
  const r = mulberry32(131), h = field(n), pale = field(n), dark = field(n), cm2 = (n / px / 10) ** 2;
  const tones = unit(felt(n, Math.round(24000 * cm2), [0.06 * px, 0.34 * px], 0.9, r));
  addNoise(tones, n, 60, 72, 0.4, r);
  addNoise(tones, n, 330, 400, 0.45, r);
  const grain = unit(tones);
  for (let p = 0; p < n * n; p++) {
    if (grain[p] > 0) pale[p] = Math.min(0.4, 0.04 * grain[p]);
    else dark[p] = Math.min(0.3, -0.03 * grain[p]);
  }
  // (two copies over each other: a little over half of what is to be seen)
  flecks(dark, n, Math.round(2.6 * cm2), [0.08 * px, 0.15 * px], [0.9, 1], r);
  flecks(dark, n, Math.round(14 * cm2), [0.055 * px, 0.09 * px], [0.35, 0.9], r);
  strands(dark, n, { count: Math.round(1.2 * cm2), len: [0.3 * px, 0.8 * px], radius: [0.04 * px, 0.065 * px], alpha: [0.6, 1], spread: 0.9, curl: 0.4 }, r);
  flecks(pale, n, Math.round(12 * cm2), [0.05 * px, 0.09 * px], [0.5, 1], r);
  strands(pale, n, { count: Math.round(2.5 * cm2), len: [0.8 * px, 4 * px], radius: [0.02 * px, 0.045 * px], alpha: [0.35, 0.9], spread: 1.1, curl: 1.3 }, r);
  addNoise(h, n, 60, 80, 0.3, r);
  const slow = unit(h);
  for (let p = 0; p < n * n; p++) h[p] = grain[p] + 0.3 * slow[p];
  return { h: unit(h), pale, dark };
}

/**
 * Laid paper: the pulp lay on a screen of wires, thinner over each wire and thinnest over the chains that held them (references/14
 * transmitted-light__laid-chain-lines). Lines across the grain, chains along it. `dark` = where the sheet is thick: it holds back light from behind,
 * and is hardly to be seen from the front.
 */
function laid(n: number, px: number): Fields {
  const r = mulberry32(113), h = field(n), wave = field(n), thick = field(n), pale = field(n);
  const lines = Math.round(n / px / LAID_PITCH), pitch = n / lines, chain = n / CHAINS;
  addNoise(wave, n, 9, 14, 1, r);
  addNoise(wave, n, 40, 60, 0.6, r);
  const wire = Array.from({ length: lines }, () => [(r() - 0.5) * 0.16 * pitch, 0.75 + 0.5 * r()]);
  for (let y = 0; y < n; y++) {
    const c = ((y / chain) % 1) - 0.5, over = Math.exp(-(((c * chain) / (0.32 * px)) ** 2)), near = Math.exp(-(((c * chain) / (1.6 * px)) ** 2));
    for (let x = 0; x < n; x++) {
      const p = y * n + x, i = Math.floor(x / pitch), [off, deep] = wire[i], u = (x - (i + 0.5) * pitch - off) / pitch;
      const v = Math.min(1, Math.max(0, 0.5 - 0.5 * deep * Math.cos(6.2831853 * u) + 0.09 * wave[p])) * (1 - 0.85 * over);
      thick[p] = Math.min(1, v + 0.22 * near * (1 - over));
      h[p] = v;
    }
  }
  return { h: unit(blur(h, n, 1)), pale, dark: thick };
}
const LAID_PITCH = 0.9;
const CHAINS = 2;

/** Linen card: the weave of a cloth pressed into it. Every thread has its own width and strength, and fades and comes back; one way they are stronger (references/14 cardstock__white-linen-emboss). */
function linen(n: number, px: number): Fields {
  const r = mulberry32(127), h = field(n), dark = field(n), pale = field(n), slub = field(n);
  const threads = Math.round(n / px / LINEN_PITCH), pitch = n / threads;
  addNoise(slub, n, 24, 24, 1, r);
  const bell = Float32Array.from({ length: 512 }, (_, i) => Math.exp(-((i / 128) ** 2)));
  /** All threads one way: over[across * n + along]. Each comes and goes, wanders a little, and has a width and strength of its own. */
  const lay = (): Float32Array => {
    const over = field(n), reach = Math.ceil(1.5 * pitch);
    for (let i = 0; i < threads; i++) {
      const at = (i + 0.5) * pitch + (r() - 0.5) * 0.3 * pitch, k = Math.max(0.15, 0.85 + 0.42 * gauss(r)), turns = 2 + Math.floor(5 * r()), a = r() * 6.2831853, b = r() * 6.2831853, w = (0.34 + 0.12 * r()) * pitch;
      for (let s = 0; s < n; s++) {
        const q = (6.2831853 * s) / n, mid = at + 0.1 * pitch * Math.sin(2 * q + b), here = k * (0.72 + 0.28 * Math.sin(turns * q + a));
        for (let y = Math.round(mid) - reach; y <= mid + reach; y++) {
          const d = (Math.abs(y - mid) / w) * 128;
          if (d < 512) over[(y & (n - 1)) * n + s] += here * bell[d | 0];
        }
      }
    }
    return over;
  };
  const warp = lay(), weft = lay();
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const p = y * n + x, a = warp[p], b = 0.78 * weft[x * n + y];
      // (over and under: the higher of the two shows, the other presses on it a little)
      h[p] = (Math.max(a, b) + 0.35 * (a + b)) * (1 + 0.1 * slub[p]);
    }
  }
  const out = unit(h);
  for (let i = 0; i < out.length; i++) dark[i] = smooth(0.2, 2.2, -out[i]);
  return { h: out, pale, dark };
}
const LINEN_PITCH = 0.72;

/** The card's own fine tooth between and on what is pressed into it, in spreads of the pattern: card stock stays card stock. */
const CARD_TOOTH = 0.16;
/** `h` with the tooth of card stock in it. */
function onCard(h: Float32Array, n: number, r: Rnd): Float32Array {
  const fine = field(n);
  addNoise(fine, n, 90, 110, 0.8, r);
  addNoise(fine, n, 190, 230, 1, r);
  const t = unit(fine), p = unit(blur(h, n, 1));
  for (let i = 0; i < p.length; i++) p[i] += CARD_TOOTH * t[i];
  return p;
}
/** A slow wave that comes round after the tile: a few sines of whole numbers of turns, about 1 at the most. */
function wander(n: number, turns: readonly number[], r: Rnd): Float32Array {
  const w = turns.map((k) => [k, 6.2831853 * r(), 0.6 + 0.4 * r()]), all = w.reduce((s, q) => s + q[2], 0);
  return Float32Array.from({ length: n }, (_, x) => w.reduce((s, [k, a, b]) => s + b * Math.sin((6.2831853 * k * x) / n + a), 0) / all);
}

/**
 * Ribbed card stock: soft round ribs side by side along the grain, 0.6 to 1 mm from one to the next. No two are as wide or as high, they do not run
 * quite straight, and here and there one fades for a centimetre: the roller did not press everywhere alike.
 */
function ribbed(n: number, px: number): Fields {
  const r = mulberry32(139), h = field(n), count = Math.round(n / px / RIB_PITCH);
  const wide = Array.from({ length: count }, () => 0.78 + 0.5 * r()), all = wide.reduce((a, b) => a + b, 0), tops = wide.map((w) => (w * n) / all);
  const starts = tops.map((_, i) => tops.slice(0, i).reduce((a, b) => a + b, 0)), sway = wander(n, [1, 2, 3], r);
  const ribs = tops.map(() => ({ high: 0.8 + 0.35 * r(), own: wander(n, [2, 5, 9], r), fade: wander(n, [1, 3, 4, 7], r) }));
  const pressed = field(n);
  addNoise(pressed, n, 3, 4, 1, r);
  const place = unit(pressed);
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) {
      // (they all sway together, and each a little by itself)
      const at = (((y + 0.16 * px * sway[x]) % n) + n) % n;
      let i = Math.min(count - 1, Math.floor((at / n) * count));
      while (i > 0 && at < starts[i]) i--;
      while (i < count - 1 && at >= starts[i] + tops[i]) i++;
      const q = ribs[i], u = Math.min(1, Math.max(0, (at - starts[i]) / tops[i] + 0.06 * q.own[x]));
      h[y * n + x] = Math.sin(Math.PI * u) ** 1.3 * q.high * (1 - 0.75 * smooth(0.25, 0.75, q.fade[x])) * Math.max(0.45, 1 + 0.16 * place[y * n + x]);
    }
  }
  return { h: onCard(h, n, r), pale: field(n), dark: field(n) };
}
const RIB_PITCH = 0.74;

/**
 * Canvas card stock: a plain weave, each thread going over one and under the next, 0.5 to 0.8 mm from thread to thread. Threads are thick and thin, and the
 * ones along the grain stand a little higher.
 */
function canvas(n: number, px: number): Fields {
  const r = mulberry32(149), h = field(n), count = 2 * Math.round(n / px / CANVAS_PITCH / 2);
  const lay = () => {
    const wide = Array.from({ length: count }, () => 0.7 + 0.6 * r()), all = wide.reduce((a, b) => a + b, 0), w = wide.map((v) => (v * n) / all);
    // (which thread lies at a place, and how far from its middle, in half widths)
    const no = new Uint16Array(n), off = new Float32Array(n), high = wide.map((v) => 0.55 + 0.45 * v), own = wide.map(() => wander(n, [2, 5, 11], r));
    let i = 0, from = 0;
    for (let y = 0; y < n; y++) { while (y + 0.5 >= from + w[i] && i < count - 1) from += w[i++]; no[y] = i; off[y] = (2 * (y + 0.5 - from)) / w[i] - 1; }
    return { no, off, high, own };
  };
  const A = lay(), B = lay(), sway = [wander(n, [1, 2, 4], r), wander(n, [1, 3, 4], r)], m = n - 1;
  const round = (u: number): number => Math.sqrt(Math.max(0, 1 - 0.92 * u * u));
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const ya = (y + Math.round(0.25 * px * sway[0][x]) + n) & m, xb = (x + Math.round(0.25 * px * sway[1][y]) + n) & m, a = A.no[ya], b = B.no[xb], over = (a + b) & 1 ? 1 : -1;
      // (a thread rises where it goes over: highest in the middle of the crossing)
      const up = Math.cos((Math.PI / 2) * B.off[xb]), down = Math.cos((Math.PI / 2) * A.off[ya]);
      const along = A.high[a] * round(A.off[ya]) * (1 + 0.14 * A.own[a][x]) + 0.75 * over * up, across = 0.92 * B.high[b] * round(B.off[xb]) * (1 + 0.14 * B.own[b][y]) - 0.75 * over * down;
      h[y * n + x] = Math.max(along, across);
    }
  }
  return { h: onCard(h, n, r), pale: field(n), dark: field(n) };
}
const CANVAS_PITCH = 0.64;
/** How steep these two are (RMS slope) for a spread of 1 mm: measured on the tiles, paperTiles' own test holds them. */
const STEEP: Partial<Record<string, number>> = { 'cardstock-ribbed': 7.6, 'cardstock-canvas': 9.5 };
/** The slope of a pattern pressed into card stock, as deep as it is (papers.ts EMBOSS_MM). Undefined: nothing is pressed into this paper. */
export const embossSlope = (id: string): number | undefined => (STEEP[id] ? (STEEP[id]! * EMBOSS_MM[id]!) / EMBOSS_SPREADS : undefined);

const MAKE: Partial<Record<PaperTypeId, { mm: number; make: (n: number, px: number) => Fields; single?: boolean }>> = {
  washi: { mm: 57.6, make: washi },
  crepe: { mm: 38.4, make: crepe },
  recycled: { mm: 38.4, make: recycled },
  greyboard: { mm: 38.4, make: greyboard },
  kraft: { mm: 38.4, make: kraft },
  laid: { mm: 50.4, make: laid, single: true },
  linen: { mm: 57.6, make: linen, single: true },
  'cardstock-ribbed': { mm: 51.2, make: ribbed, single: true },
  'cardstock-canvas': { mm: 51.2, make: canvas, single: true },
  felt: { mm: FELT_TILE_MM, make: feltTile },
};
const N = 1024;

const made = new Map<PaperTypeId, PaperTile>();
/** Which of these papers have a tile of their own that has not been made yet; and one that a worker made (raytrace/photo/heavy.ts). */
export const tilesToMake = (ids: Iterable<PaperTypeId>): PaperTypeId[] => [...new Set(ids)].filter((id) => MAKE[id] && !made.has(id));
export const keepTile = (id: PaperTypeId, t: PaperTile): void => {
  const had = made.get(id);
  // (the page has the tile itself by now: its textures serve that one as well)
  if (!had) made.set(id, t);
  else had.ready ??= t.ready;
};
export const hasTile = (id: PaperTypeId): boolean => !!MAKE[id];
export const tileMade = (id: PaperTypeId): PaperTile | undefined => made.get(id);
/** Whether this paper's tile is drawn once (PaperTile.single). */
export const drawnOnce = (id: PaperTypeId): boolean => !!MAKE[id]?.single;
/** The tile of this paper, or null for a paper that uses the shared ones. */
export function paperTile(id: PaperTypeId): PaperTile | null {
  const k = MAKE[id];
  if (!k) return null;
  let t = made.get(id);
  if (!t) {
    const f = k.make(N, N / k.mm), under = k.single ? 0 : 0.85;
    // (the darker of two copies, the second at 0.85, counted: taken for specks that seldom meet, crepe came out 7 % too light)
    const mean = (a: Float32Array): number => {
      let s = 0;
      for (let i = 0; i < a.length; i += 3) s += Math.max(a[i], under * a[(i * 7919 + 4321) % a.length]);
      return (3 * s) / a.length;
    };
    made.set(id, (t = { mm: k.mm, n: N, ...f, paleMean: mean(f.pale), darkMean: mean(f.dark), single: !!k.single }));
  }
  return t;
}

/** The tile Standard draws a paper with is 48 of these wide, mm: the size of its fibres, by which the other tiles here were made; what is pressed into card stock has a size of its own. */
export const standardTileScale = (id: PaperTypeId): number => (isEmbossed(id) ? MAKE[id]!.mm / 48 : getPaperType(id).fiberScaleMm);

const luma = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** Means of the shared tile, which Standard's shader takes off by itself (render/shaders/paper.ts FIBL_MEAN, FIBD_MEAN). */
const SHARED = [0.048, 0.015];
/** How light a pale fibre is on a sheet as light as L: in 3D paper (glsl.ts), and in Standard (piece.ts lightC). */
export const paler3d = (L: number): number => L ** 0.75;
const lessDyed = (L: number): number => {
  const ks = (((1 - L) ** 2) / (2 * L)) * 0.22;
  return 0.88 / (1 + ks + Math.sqrt(ks * ks + 2 * ks)) + 0.12;
};

/**
 * How light a sheet with this tile comes out beside its own colour (linear): the renderers divide by it. `paleK`, `darkK`: how much of the
 * strands shows; `less`: the means that are taken off already; `paler`: how light a pale fibre is.
 */
export function tileTone(id: PaperTypeId, colour: readonly [number, number, number], tint: readonly [number, number, number], paleK: number, darkK: number, less: readonly number[] = SHARED, paler: (L: number) => number = lessDyed): number {
  const t = paperTile(id);
  if (!t) return 1;
  const L = Math.max(luma(colour), 1e-3), up = paler(L) / L - 1, down = 1 - luma(tint);
  return (1 + up * paleK * (t.paleMean - less[0])) * ((1 - down * darkK * t.darkMean) / (1 - down * darkK * less[1]));
}

const byte = (v: number): number => Math.round(255 * Math.min(1, Math.max(0, v)));

/** As Standard's own paper tile (render/shaders/finish.ts BAKE_FS): R height, G pale, B dark, A cells (none). */
export function standardTile(t: PaperTile): Uint8Array<ArrayBuffer> {
  if (t.ready?.standard) return t.ready.standard;
  const out = new Uint8Array(t.n * t.n * 4);
  packScalar(t.h, out, 0);
  for (let i = 0; i < t.h.length; i++) {
    out[4 * i + 1] = byte(t.pale[i]);
    out[4 * i + 2] = byte(t.dark[i]);
    out[4 * i + 3] = 128;
  }
  return out;
}

/** As 3D paper's tooth and formation textures (textures.ts). `flocMm`: size of the clouds. */
export function reliefTile(t: PaperTile): Uint8Array<ArrayBuffer> {
  return t.ready?.relief ?? packRelief(t.h, t.n);
}
export function formTile(t: PaperTile, flocMm: number): Uint8Array<ArrayBuffer> {
  const r = mulberry32(37), out = new Uint8Array(t.n * t.n * 4), f = field(t.n), m = field(t.n), cells = Math.max(3, Math.round(t.mm / flocMm));
  for (const [k, a] of [[1, 1], [2, 0.8], [4, 0.8], [8, 0.8]]) addNoise(f, t.n, cells * k, cells * k, a, r);
  addNoise(m, t.n, 3, 3, 1, r);
  addNoise(m, t.n, 7, 7, 0.7, r);
  packScalar(f, out, 0);
  packScalar(m, out, 3);
  for (let i = 0; i < f.length; i++) {
    out[4 * i + 1] = byte(t.pale[i]);
    out[4 * i + 2] = byte(t.dark[i]);
  }
  return out;
}
