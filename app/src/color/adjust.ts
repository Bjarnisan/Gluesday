/**
 * Photo colour adjustments (docs/REQUIREMENTS.md CLR-05, CLR-06, CLR-08): pure maths on RGBA bytes, no DOM, no GL.
 *
 * Seven photo-lab sliders, -100..100, 0 = unchanged. They work on perceptual (Oklab) lightness and colourfulness, so a
 * slider changes what it names and leaves the hue alone:
 *  - Brightness: an exposure-like change with a soft shoulder (white stays white, black stays black);
 *  - Contrast / Shadows / Highlights: a curve on lightness that fixes both ends;
 *  - Colour: colourfulness, dull colours gaining most (vibrance); -100 is black and white;
 *  - Warmth / Colour cast: a printer's filter in linear light that never brightens white.
 * With a print condition (color/media.ts) only the part of the change that survives on that paper is kept. A colour that
 * would leave the file's range stops on the straight Oklab line from where it was, never by clipping channels.
 *
 * The result is computed on a 25-step colour cube and interpolated per pixel. Neutral input is returned untouched.
 */
import type { PhotoAdjust } from '../model/types';
import { linearToOklab, oklabToLinear, type Lab } from './oklab';
import { CONDITIONS, printedChange, type ConditionId } from './media';

export const ADJUST_FIELDS = ['brightness', 'contrast', 'colour', 'warmth', 'shadows', 'highlights', 'cast'] as const;
export type AdjustField = (typeof ADJUST_FIELDS)[number];

const clamp100 = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-100, Math.min(100, Math.round(v))) : 0);

/** Clean a stored value: clamps, drops zeros, undefined when nothing is left (absent = unchanged). */
export function normalizeAdjust(a: PhotoAdjust | null | undefined): PhotoAdjust | undefined {
  if (!a || typeof a !== 'object') return undefined;
  const out: PhotoAdjust = { v: 1 };
  let any = false;
  for (const f of ADJUST_FIELDS) {
    const v = clamp100(a[f]);
    if (v !== 0) {
      out[f] = v;
      any = true;
    }
  }
  return any ? out : undefined;
}

export function isNeutralAdjust(a: PhotoAdjust | null | undefined): boolean {
  return normalizeAdjust(a) === undefined;
}

/** Stable text of the effective values: cache keys and tests. '' = neutral. */
export function adjustKey(a: PhotoAdjust | null | undefined): string {
  const n = normalizeAdjust(a);
  if (!n) return '';
  return ADJUST_FIELDS.map((f) => n[f] ?? 0).join(',');
}

// ---- colour space --------------------------------------------------------------------------------------------------------

export function srgbToLinear(p: number): number {
  return p <= 0.04045 ? p / 12.92 : Math.pow((p + 0.055) / 1.055, 2.4);
}
export function linearToSrgb(l: number): number {
  const c = l <= 0 ? 0 : l >= 1 ? 1 : l;
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

// ---- tone curves on a grey value -----------------------------------------------------------------------------------------

/** Brightness as exposure with a soft shoulder, on an encoded grey value 0..1. */
export function brightnessCurve(p: number, b: number): number {
  if (b === 0) return p;
  const g = Math.pow(2, 1.2 * Math.abs(b));
  const lin = srgbToLinear(p);
  return linearToSrgb(b > 0 ? 1 - Math.pow(1 - lin, g) : Math.pow(lin, g));
}

/** Contrast, shadows and highlights on an encoded grey value 0..1. */
export function shapeCurve(p: number, c: number, s: number, h: number): number {
  if (c !== 0) {
    const k = Math.pow(2, 1.2 * c);
    p = p < 0.5 ? 0.5 * Math.pow(2 * p, k) : 1 - 0.5 * Math.pow(2 * (1 - p), k);
  }
  if (s !== 0 || h !== 0) {
    const q = 1 - p;
    p += 0.14 * 6.75 * (s * p * q * q + h * p * p * q);
  }
  return Math.max(0, Math.min(1, p));
}

/** What a grey byte becomes through brightness, contrast, shadows and highlights (before any paper limit). */
export function toneCurve(a: PhotoAdjust): Uint8Array {
  const lut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const p = shapeCurve(brightnessCurve(i / 255, (a.brightness ?? 0) / 100), (a.contrast ?? 0) / 100, (a.shadows ?? 0) / 100, (a.highlights ?? 0) / 100);
    lut[i] = Math.round(p * 255);
  }
  return lut;
}

/** The warmth / colour-cast filter as linear channel multipliers, normalised so the strongest is 1 (white never brightens). */
export function filterMultipliers(a: PhotoAdjust): [number, number, number] {
  const w = (a.warmth ?? 0) / 100;
  const cast = (a.cast ?? 0) / 100;
  let r = Math.pow(2, 0.4 * w);
  let g = Math.pow(2, -0.3 * cast);
  let bl = Math.pow(2, -0.4 * w);
  const m = Math.max(r, g, bl);
  r /= m;
  g /= m;
  bl /= m;
  return [r, g, bl];
}

// ---- one colour ----------------------------------------------------------------------------------------------------------

// The grey-value curves tabulated on Oklab lightness (for a grey this is exactly the curve), so each cube step only looks them up.
const CURVE_N = 1024;
function curveTable(f: (p: number) => number): Float64Array {
  const t = new Float64Array(CURVE_N + 1);
  for (let i = 0; i <= CURVE_N; i++) {
    const L = i / CURVE_N;
    t[i] = Math.cbrt(srgbToLinear(f(linearToSrgb(L * L * L))));
  }
  return t;
}
function sample(t: Float64Array, L: number): number {
  const x = Math.max(0, Math.min(1, L)) * CURVE_N;
  const i = Math.min(CURVE_N - 1, x | 0);
  return t[i] + (t[i + 1] - t[i]) * (x - i);
}
interface Curves {
  bright: Float64Array | null;
  shape: Float64Array | null;
}

const fits = (lab: Lab) => {
  const c = oklabToLinear(lab[0], lab[1], lab[2]);
  return c[0] >= -1e-4 && c[0] <= 1.0001 && c[1] >= -1e-4 && c[1] <= 1.0001 && c[2] >= -1e-4 && c[2] <= 1.0001;
};

/** One colour (encoded 0..1 in, 0..255 written to out). `a` must be normalised. */
function editColour(a: PhotoAdjust, mul: [number, number, number], cond: ConditionId | null, curves: Curves, from: Lab, out: Float32Array, o: number): void {
  let [L, A, B] = from;
  if (curves.bright && L > 0) {
    const L1 = sample(curves.bright, L);
    A *= L1 / L; // like changing the exposure: colourfulness follows lightness
    B *= L1 / L;
    L = L1;
  }
  if (curves.shape) L = sample(curves.shape, L);
  const sat = (a.colour ?? 0) / 100;
  if (sat !== 0) {
    const m = sat < 0 ? 1 + sat : 1 + sat * 1.2 * (1 - Math.min(1, Math.hypot(A, B) / 0.25));
    A *= m;
    B *= m;
  }
  if (a.warmth || a.cast) {
    const lin = oklabToLinear(L, A, B);
    [L, A, B] = linearToOklab(lin[0] * mul[0], lin[1] * mul[1], lin[2] * mul[2]);
  }
  let to: Lab = [L, A, B];
  if (cond) to = printedChange(CONDITIONS[cond], from, to);
  if (!fits(to)) {
    const at = (t: number): Lab => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t];
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 10; i++) {
      const mid = (lo + hi) / 2;
      if (fits(at(mid))) lo = mid;
      else hi = mid;
    }
    to = at(lo);
  }
  const lin = oklabToLinear(to[0], to[1], to[2]);
  out[o] = linearToSrgb(lin[0]) * 255;
  out[o + 1] = linearToSrgb(lin[1]) * 255;
  out[o + 2] = linearToSrgb(lin[2]) * 255;
}

// ---- the colour cube -----------------------------------------------------------------------------------------------------

const N = 25;
const NN = N * N;
// The cube's steps are packed towards black and white (cosine spacing): the curves are steepest there.
const NODE = Array.from({ length: N }, (_, i) => (1 - Math.cos((Math.PI * i) / (N - 1))) / 2);
// per input byte: the step below it and how far along that step it is (as float32: the tests compare with the old code byte for byte)
const STEP = new Int32Array(256);
const FRAC = new Float32Array(256);
for (let v = 0, i = 0; v < 256; v++) {
  while (i < N - 2 && v / 255 >= NODE[i + 1]) i++;
  STEP[v] = i;
  FRAC[v] = (v / 255 - NODE[i]) / (NODE[i + 1] - NODE[i]);
}
// the same step as a node number per channel: node = R[r] + G[g] + B[b]
const NODE_R = STEP.map((s) => s * NN);
const NODE_G = STEP.map((s) => s * N);

/** The Oklab value of every cube step: the same for all settings, made once. */
let nodeLab: Lab[] | null = null;

/**
 * The cube of one setting. A photo uses only a few of the cube's nodes (1,200 to 2,500 of 15,625 in the sample photos), so a
 * node is computed when a colour first needs it, with exactly the maths the whole cube used to be made with. Kept for the next
 * call with the same setting, partly filled.
 */
interface Cube {
  key: string;
  a: PhotoAdjust;
  cond: ConditionId | null;
  curves: Curves;
  mul: [number, number, number];
  /** RGB result (0..255) per node. */
  data: Float32Array;
  /** 1 = this node is computed. */
  done: Uint8Array;
}

let lastCube: Cube | null = null;

function colourCube(a: PhotoAdjust, cond: ConditionId | null): Cube {
  const key = `${adjustKey(a)}|${cond ?? ''}`;
  if (lastCube?.key === key) return lastCube;
  if (!nodeLab) {
    const lin = NODE.map(srgbToLinear);
    nodeLab = [];
    for (const r of lin) for (const g of lin) for (const b of lin) nodeLab.push(linearToOklab(r, g, b));
  }
  const bright = (a.brightness ?? 0) / 100;
  const c = (a.contrast ?? 0) / 100;
  const s = (a.shadows ?? 0) / 100;
  const h = (a.highlights ?? 0) / 100;
  const curves: Curves = {
    bright: bright !== 0 ? curveTable((p) => brightnessCurve(p, bright)) : null,
    shape: c !== 0 || s !== 0 || h !== 0 ? curveTable((p) => shapeCurve(p, c, s, h)) : null,
  };
  const n = N * N * N;
  lastCube = { key, a, cond, curves, mul: filterMultipliers(a), data: new Float32Array(n * 3), done: new Uint8Array(n) };
  return lastCube;
}

/** Computes node `k` of the cube. */
function fillNode(cube: Cube, k: number): void {
  editColour(cube.a, cube.mul, cube.cond, cube.curves, (nodeLab as Lab[])[k], cube.data, k * 3);
  cube.done[k] = 1;
}

/*
 * One colour through the cube: tetrahedral interpolation from the cell's low corner along the axes, largest fraction first
 * (greys stay grey). The four weights are positive and sum to 1, so each channel stays in 0..255. The sum and its order are
 * those of the old per-pixel loop (the tests hold the result to it byte for byte).
 */

/** The tetrahedron of a colour: its first three nodes to P[3j..] (the fourth is always P[3j] + FAR) and its weights to W[4j..]. */
function corners(r: number, g: number, b: number, P: Int32Array, W: Float64Array, j: number): void {
  const n0 = NODE_R[r] + NODE_G[g] + STEP[b];
  const fx = FRAC[r], fy = FRAC[g], fz = FRAC[b];
  let s1: number, s2: number, f1: number, f2: number, f3: number;
  if (fx >= fy) {
    if (fy >= fz) { s1 = NN; s2 = N; f1 = fx; f2 = fy; f3 = fz; }
    else if (fx >= fz) { s1 = NN; s2 = 1; f1 = fx; f2 = fz; f3 = fy; }
    else { s1 = 1; s2 = NN; f1 = fz; f2 = fx; f3 = fy; }
  } else if (fx >= fz) { s1 = N; s2 = NN; f1 = fy; f2 = fx; f3 = fz; }
  else if (fy >= fz) { s1 = N; s2 = 1; f1 = fy; f2 = fz; f3 = fx; }
  else { s1 = 1; s2 = N; f1 = fz; f2 = fy; f3 = fx; }
  P[3 * j] = n0;
  P[3 * j + 1] = n0 + s1;
  P[3 * j + 2] = n0 + s1 + s2;
  W[4 * j] = 1 - f1;
  W[4 * j + 1] = f1 - f2;
  W[4 * j + 2] = f2 - f3;
  W[4 * j + 3] = f3;
}
/** From a cell's low node to its high one. */
const FAR = NN + N + 1;

/** The blend of tetrahedron j (see corners) in the cube's results: red | green << 8 | blue << 16. Its nodes must be computed. */
function blend(c: Float32Array, P: Int32Array, W: Float64Array, j: number): number {
  const p0 = P[3 * j] * 3, p1 = P[3 * j + 1] * 3, p2 = P[3 * j + 2] * 3, p3 = p0 + FAR * 3;
  const w0 = W[4 * j], w1 = W[4 * j + 1], w2 = W[4 * j + 2], w3 = W[4 * j + 3];
  const R = (w0 * c[p0] + w1 * c[p1] + w2 * c[p2] + w3 * c[p3] + 0.5) | 0;
  const G = (w0 * c[p0 + 1] + w1 * c[p1 + 1] + w2 * c[p2 + 1] + w3 * c[p3 + 1] + 0.5) | 0;
  const B = (w0 * c[p0 + 2] + w1 * c[p1 + 2] + w2 * c[p2 + 2] + w3 * c[p3 + 2] + 0.5) | 0;
  return R | (G << 8) | (B << 16);
}

const ONE_P = new Int32Array(3);
const ONE_W = new Float64Array(4);

/** One colour, computing the nodes it needs: red | green << 8 | blue << 16. */
function lookup(cube: Cube, r: number, g: number, b: number): number {
  corners(r, g, b, ONE_P, ONE_W, 0);
  const done = cube.done;
  const n0 = ONE_P[0], n1 = ONE_P[1], n2 = ONE_P[2], n3 = n0 + FAR;
  if (done[n0] === 0) fillNode(cube, n0);
  if (done[n1] === 0) fillNode(cube, n1);
  if (done[n2] === 0) fillNode(cube, n2);
  if (done[n3] === 0) fillNode(cube, n3);
  return blend(cube.data, ONE_P, ONE_W, 0);
}

// ---- the picture's colours, remembered between steps ---------------------------------------------------------------------

/*
 * A slider drag adjusts the same picture again and again with new values. A photo has far fewer colours than pixels (100,000 to
 * 200,000 in 1.7 to 2.7 million pixels in the sample photos), so the last picture is remembered as a palette of its colours plus,
 * per pixel, the palette slot of its colour. A step then works out each colour once and writes every pixel from the palette.
 * Every pixel is checked against its slot's colour, so another picture, or a changed pixel, never gets a wrong result: it is
 * looked up (and added) the slow way. One picture is remembered, for RELEASE_MS after its last step: 4 bytes per pixel plus
 * about 120 bytes per colour (25 to 31 MB for the sample photos).
 */
interface Memo {
  /** Per pixel: the palette slot of its colour (0 = none yet). */
  slot: Int32Array;
  /** Per slot: [colour, result], both red | green << 8 | blue << 16. Slot 0 matches no colour. */
  pal: Int32Array;
  count: number;
  /**
   * Colour -> slot in two steps: `blocks` gives each 8 x 8 x 8 block of colours (by the top 5 bits of each channel) its place in
   * `slots` (-1 = none yet), where the block's 512 colours have their slot (0 = none yet). Similar colours stay together.
   */
  blocks: Int32Array;
  slots: Int32Array;
  blockCount: number;
  /** Per slot below `prepared`: the tetrahedron of its colour (see corners). */
  P: Int32Array;
  W: Float64Array;
  prepared: number;
  /** 1 = a node one of those tetrahedra needs. */
  used: Uint8Array;
  /** The cube the results in `pal` were worked out with. */
  cube: Cube | null;
  /** The last step found mostly other colours: it was another picture, start again. */
  stale: boolean;
}

let memo: Memo | null = null;
/** Pictures above 4096 x 4096 px, or with more colours than this, are not remembered (photos are imported at 4000 px at most). */
const MEMO_MAX_PX = 1 << 24;
const MEMO_MAX_COLOURS = 1 << 21;
/** The remembered picture is let go this long after its last step. */
const RELEASE_MS = 10_000;
let releaseTimer: ReturnType<typeof setTimeout> | undefined;

function releaseLater(): void {
  if (releaseTimer !== undefined) clearTimeout(releaseTimer);
  releaseTimer = setTimeout(() => {
    memo = null;
    releaseTimer = undefined;
  }, RELEASE_MS);
  // in Node (tests) the timer must not keep the process alive
  (releaseTimer as { unref?: () => void }).unref?.();
}

function newMemo(pixels: number): Memo {
  const pal = new Int32Array(2 * 65536);
  pal[0] = -1;
  return {
    slot: new Int32Array(pixels),
    pal,
    count: 1,
    blocks: new Int32Array(1 << 15).fill(-1),
    slots: new Int32Array(512 * 1024),
    blockCount: 0,
    P: new Int32Array(0),
    W: new Float64Array(0),
    prepared: 1,
    used: new Uint8Array(N * N * N),
    cube: null,
    stale: false,
  };
}

/** Where in `slots` the colour k (red | green << 8 | blue << 16) has its slot; makes room for its block when new. */
function entryOf(m: Memo, k: number): number {
  const block = ((k >>> 3) & 31) | ((k >>> 6) & 0x3e0) | ((k >>> 9) & 0x7c00);
  let base = m.blocks[block];
  if (base < 0) {
    base = m.blockCount++ * 512;
    if (base + 512 > m.slots.length) {
      const slots = new Int32Array(Math.ceil((m.slots.length * 1.5) / 512) * 512);
      slots.set(m.slots);
      m.slots = slots;
    }
    m.blocks[block] = base;
  }
  return base + ((k & 7) | ((k >>> 5) & 0x38) | ((k >>> 10) & 0x1c0));
}

/** Adds colour k to the palette (it must be new; `e` is its entryOf), with its result worked out with `cube` (null: later). */
function addColour(m: Memo, k: number, e: number, cube: Cube | null): number {
  const j = m.count++;
  if (2 * m.count > m.pal.length) {
    const pal = new Int32Array(m.pal.length * 2);
    pal.set(m.pal);
    m.pal = pal;
  }
  m.pal[2 * j] = k;
  if (cube) m.pal[2 * j + 1] = lookup(cube, k & 255, (k >>> 8) & 255, k >>> 16);
  m.slots[e] = j;
  return j;
}

/** Every colour of the palette worked out with `cube`. */
function paletteResults(m: Memo, cube: Cube): void {
  const pal = m.pal;
  if (m.prepared < m.count) {
    // the tetrahedra of the colours added since last time, and the nodes they need
    if (m.P.length < 3 * m.count) {
      const cap = m.count + (m.count >> 3);
      const P = new Int32Array(3 * cap);
      const W = new Float64Array(4 * cap);
      P.set(m.P);
      W.set(m.W);
      m.P = P;
      m.W = W;
    }
    const P = m.P;
    for (let j = m.prepared; j < m.count; j++) {
      const k = pal[2 * j];
      corners(k & 255, (k >>> 8) & 255, k >>> 16, P, m.W, j);
      m.used[P[3 * j]] = m.used[P[3 * j + 1]] = m.used[P[3 * j + 2]] = m.used[P[3 * j] + FAR] = 1;
    }
    m.prepared = m.count;
  }
  const done = cube.done;
  for (let k = 0; k < done.length; k++) if (m.used[k] === 1 && done[k] === 0) fillNode(cube, k);
  const c = cube.data, P = m.P, W = m.W;
  for (let j = 1; j < m.count; j++) pal[2 * j + 1] = blend(c, P, W, j);
}

/** Writes the pixels from i on whose colour is still the one in their slot; returns the first pixel whose is not (or the end). */
function knownColours(px: Uint32Array, slot: Int32Array, pal: Int32Array, i: number): number {
  const n = px.length;
  for (; i < n; i++) {
    const v = px[i];
    const j = slot[i];
    if (pal[2 * j] !== (v & 0xffffff)) return i;
    px[i] = (v & 0xff000000) | pal[2 * j + 1];
  }
  return n;
}

/** The adjustment through the remembered palette. False (nothing written) for a picture with too many colours to remember. */
function adjustRemembered(px: Uint32Array, cube: Cube): boolean {
  const n = px.length;
  let m = memo;
  const fresh = !m || m.slot.length !== n || m.stale;
  if (!m || fresh) {
    m = memo = newMemo(n);
    // a new picture: first its colours, then all their results at once (paletteResults), then the pixels
    const slot = m.slot;
    let slots = m.slots;
    let lastK = -1;
    let lastJ = 0;
    for (let i = 0; i < n; i++) {
      const k = px[i] & 0xffffff;
      if (k !== lastK) {
        // (runs of one colour are common: skies, clipped highlights, flat backgrounds)
        const e = entryOf(m, k);
        if (m.slots !== slots) slots = m.slots;
        const j = slots[e];
        lastJ = j !== 0 ? j : addColour(m, k, e, null);
        lastK = k;
        if (m.count > MEMO_MAX_COLOURS) {
          memo = null;
          return false;
        }
      }
      slot[i] = lastJ;
    }
  }
  if (m.cube !== cube) {
    paletteResults(m, cube);
    m.cube = cube;
  }
  const slot = m.slot;
  let misses = 0;
  for (let i = 0; i < n; ) {
    i = knownColours(px, slot, m.pal, i);
    // pixels whose colour is not the one in their slot (another picture of the same size, or changed pixels): until the next
    // pixel whose is
    let pal = m.pal;
    let slots = m.slots;
    for (; i < n; i++) {
      const v = px[i];
      const k = v & 0xffffff;
      if (pal[2 * slot[i]] === k) break;
      misses++;
      const e = entryOf(m, k);
      if (m.slots !== slots) slots = m.slots;
      let j = slots[e];
      if (j === 0) {
        j = addColour(m, k, e, cube);
        pal = m.pal;
      }
      slot[i] = j;
      px[i] = (v & 0xff000000) | pal[2 * j + 1];
    }
  }
  m.stale = 2 * misses > n || m.count > MEMO_MAX_COLOURS;
  return true;
}

// RGBA bytes read and written as one 32-bit word each (red in the low byte) where the platform is little-endian
const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

/**
 * Apply the adjustments to RGBA bytes IN PLACE (alpha untouched) and return the same array.
 * Neutral values do nothing at all. `condition` is the print the change has to survive on (null = no paper limit).
 * The result is byte for byte that of working out the whole colour cube and interpolating every pixel (as this did before
 * it remembered pictures); color/__tests__/adjustSpeed.test.ts holds it to that.
 */
export function applyAdjust(data: Uint8ClampedArray | Uint8Array, adjust: PhotoAdjust | null | undefined, condition: ConditionId | null = null): typeof data {
  const a = normalizeAdjust(adjust);
  if (!a) return data;
  const cube = colourCube(a, condition);
  const words = data.length >> 2;
  const remembered = LITTLE_ENDIAN && data.byteOffset % 4 === 0 && words <= MEMO_MAX_PX && adjustRemembered(new Uint32Array(data.buffer, data.byteOffset, words), cube);
  if (!remembered) adjustBytes(data, cube);
  releaseLater();
  return data;
}

/** Every pixel on its own: a big-endian platform, an unaligned array, or a picture not remembered. */
function adjustBytes(data: Uint8ClampedArray | Uint8Array, cube: Cube): void {
  for (let i = 0; i + 3 < data.length; i += 4) {
    const o = lookup(cube, data[i], data[i + 1], data[i + 2]);
    data[i] = o & 255;
    data[i + 1] = (o >>> 8) & 255;
    data[i + 2] = o >>> 16;
  }
}

/** For tests: forget the remembered picture (the next call starts from nothing, as for a new picture). */
export function forgetRememberedPicture(): void {
  memo = null;
}
