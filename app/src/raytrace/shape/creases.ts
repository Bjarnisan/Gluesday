/**
 * A crumpled card for the final picture. What is baked (crumple/bake.ts) holds the paper twice: its slopes, with every fold drawn out
 * sharp and the fine line it leaves, which is what the flat view lights; and its height, straight from the simulation's mesh, with
 * the mesh's facets and without those lines. A real sheet built on that height looked like heavy cloth. Here the height is made to
 * fit the slopes: least squares, held to the baked height over anything longer than `HOLD_MM`, so the sheet stands as high as it did.
 * Then its folds are made straight (facets.ts): cloth bends in curves, paper from one corner point to the next.
 */
import { CHIPS, FAINT_MM, nearBits } from '../../crumple/cracks';
import { NO_CRACK_MM, paleMm, type CreaseMap } from '../../crumple/bake';
import { creaseHeights, texelsUnder } from '../../crumple/heights';
import { creaseMap } from '../../crumple/maps';
import { creaseView, inPictures } from '../../crumple/record';
import { getPaperType } from '../../model/papers';
import type { Project } from '../../model/types';
import { toSrgb } from '../../three/render/mixing';
import type { FoldPart, Folds } from '../../three/scene3d/photo';
import { fbm2D } from '../../geometry/noise';
import { mulberry32 } from '../../util/random';
import { fineOf, refolded, type FoldLines } from './facets';
import { onFolds } from './onFoldsV1';

const HOLD_MM = 4;
const ROUNDS = 70, OVER = 1.75;
/** Where the paper turns this fast (slope per mm) there is a fold, and the mesh is fine so far around it (map texels). */
const TURN = 0.22, AROUND = 2;

interface Sharp { map: CreaseMap; folds: Uint8Array; fine: number }
const made = new WeakMap<CreaseMap, Sharp>();

/** The same map with a height that fits its slopes, and where its folds are. `mmPerPx`: of a texel; `fine`: facets.ts fineOf. */
export function* sharpen(m: CreaseMap, mmPerPx: number, fine = 1): Generator<void, Sharp> {
  const old = made.get(m);
  if (old?.fine === fine) return old;
  const { width: w, height: h, data: d } = m, n = w * h, hold = (mmPerPx / HOLD_MM) ** 2;
  const z = new Float32Array(n), want = new Float32Array(n);
  for (let k = 0; k < n; k++) z[k] = d[4 * k + 2];
  yield;
  // (half steps between texels, so that what flows into one flows out of the next)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!x && y % 32 === 31) yield;
    const k = y * w + x;
    let s = hold * z[k];
    if (x + 1 < w) s -= 0.5 * mmPerPx * (d[4 * k] + d[4 * k + 4]);
    if (x > 0) s += 0.5 * mmPerPx * (d[4 * k] + d[4 * k - 4]);
    if (y + 1 < h) s -= 0.5 * mmPerPx * (d[4 * k + 1] + d[4 * (k + w) + 1]);
    if (y > 0) s += 0.5 * mmPerPx * (d[4 * k + 1] + d[4 * (k - w) + 1]);
    want[k] = s;
  }
  for (let r = 0; r < 2 * ROUNDS; r++) {
    if (r % 2 === 0) yield;
    for (let y = 0; y < h; y++) {
      const up = y > 0, low = y + 1 < h;
      for (let x = (y + r) & 1; x < w; x += 2) {
        const k = y * w + x;
        let s = want[k], c = hold;
        if (x > 0) { s += z[k - 1]; c++; }
        if (x + 1 < w) { s += z[k + 1]; c++; }
        if (up) { s += z[k - w]; c++; }
        if (low) { s += z[k + w]; c++; }
        z[k] += OVER * (s / c - z[k]);
      }
    }
  }
  yield;
  const data = d.slice(), folds = new Uint8Array(n);
  yield;
  let f: FoldLines | undefined;
  const paper = yield* refolded(z, w, h, mmPerPx, (x, y) => fbm2D(x, y, 0x3f1, 16, 2), mulberry32(0x5a7), fine, (folds) => (f = folds));
  // (a sheet of version 1.0.0: one number says how near a crack is, or a pale line: they go along each for itself)
  if (!m.bits && f) {
    const crack = new Float32Array(n), pale = new Float32Array(n);
    let anyPale = false;
    for (let k = 0; k < n; k++) {
      const v = d[4 * k + 3];
      crack[k] = Math.min(v, NO_CRACK_MM);
      pale[k] = Math.min(paleMm(v), NO_CRACK_MM);
      anyPale ||= v > NO_CRACK_MM;
    }
    const c = onFolds(crack, f, w, h, mmPerPx), p = anyPale ? onFolds(pale, f, w, h, mmPerPx) : undefined;
    for (let k = 0; k < n; k++) data[4 * k + 3] = p && p[k] < c[k] ? paleMm(p[k]) : c[k];
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x, a = x > 0 ? k - 1 : k, b = x + 1 < w ? k + 1 : k, c = y > 0 ? k - w : k, e = y + 1 < h ? k + w : k;
    data[4 * k] = (paper[b] - paper[a]) / ((b - a || 1) * mmPerPx);
    data[4 * k + 1] = (paper[e] - paper[c]) / (((e - c) / w || 1) * mmPerPx);
    data[4 * k + 2] = paper[k];
    if (x === w - 1 && y % 128 === 127) yield;
  }
  yield;
  const turn = 2 * mmPerPx * TURN;
  for (let y = 1; y + 1 < h; y++) for (let x = 1; x + 1 < w; x++) {
    if (x === 1 && y % 128 === 127) yield;
    const o = 4 * (y * w + x), r = 4 * w;
    if (Math.hypot(data[o + 4] - data[o - 4], data[o + 5] - data[o - 3], data[o + r] - data[o - r], data[o + r + 1] - data[o - r + 1]) < turn) continue;
    for (let b = Math.max(0, y - AROUND); b <= Math.min(h - 1, y + AROUND); b++) folds.fill(1, b * w + Math.max(0, x - AROUND), b * w + Math.min(w, x + AROUND + 1));
  }
  const out = { map: { ...m, data }, folds, fine };
  made.set(m, out);
  return out;
}

const hash = (x: number, y: number): number => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
function noise(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}
/** A sheet of one colour where its fibres let go: they scatter half as much again (raytrace/matter/crease.ts `looser`, Kubelka and Munk). Linear. */
export const paler = (c: readonly number[], more = 1.5): [number, number, number] => {
  const of = (v: number): number => { const r = Math.min(0.999, Math.max(1e-3, v)), q = ((1 - r) * (1 - r)) / (2 * r * more); return 1 + q - Math.sqrt(q * q + 2 * q); };
  return [of(c[0]), of(c[1]), of(c[2])];
};
/** A crease of a ball is bent once and never pulled apart: its fibres are loosened, not open as in a fold that was pressed and torn (`openedFibres`: on orange that is
 *  nearly white). Measured beside the lines of a crumpled kraft sheet (red, green, blue 1.11, 1.17, 1.29 times the paper) and of orange tissue, which stays full orange. */
const LOOSENED = 1.65;
/** What a broken line shows of a crumpled sheet: the paper's own inside under a print (white, or brown in kraft); paper of one colour all through is only a little paler there. (A plain piece keeps its
 *  own colour in `coreColor`: `faceColor` is the stock it was made of, white for most card.) Tissue has little thickness to loosen; in a dark sheet it takes more before the eye sees a line. */
export const brokenColour = (m: { ownColour?: boolean; coreColor: readonly number[]; thicknessMm?: number }): [number, number, number] => (m.ownColour ? paler(m.coreColor, 1 + (LOOSENED * moreOpened(m.coreColor) - 1) * Math.min(1, (m.thicknessMm ?? 1) / 0.1)) : [m.coreColor[0], m.coreColor[1], m.coreColor[2]]);
/** ... and such a line has no edge: it fades out over so many mm to each side. */
const FADES_MM = 0.12;
/** Farther than this from a crack nothing of it shows, however it is chipped. */
const NEAR_MM = 0.35;
/** The fibres that lie open in an old fold scatter so many times as much as the sheet (by eye from folds of red, orange and dark paper, references 05). */
const OPENED = 5;
const luma = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** ... and a part of that light never met the dye: paler and duller at once, never white. */
const DULLER = 0.25;
export function openedFibres(c: readonly number[]): [number, number, number] {
  const p = paler(c, OPENED), y = luma(p);
  return [p[0] + (y - p[0]) * DULLER, p[1] + (y - p[1]) * DULLER, p[2] + (y - p[2]) * DULLER];
}
/** How much more of them must lie open in a dark sheet before the eye finds the line as light as on dark green (CIE L*): 1 on green and on every light sheet, 1.5 on dark red. */
export function moreOpened(c: readonly number[]): number {
  const L = (y: number): number => 116 * Math.cbrt(Math.max(0.0089, y)) - 16, own = L(luma(c)), lift = L(luma(openedFibres(c))) - own;
  return 1 + Math.min(0.6, Math.max(0, 23 / Math.max(1, lift) - 1)) * Math.min(1, Math.max(0, (60 - own) / 15));
}

/** Where the print broke, over the whole card, or paper of one colour was bent as sharply: white times coverage, and coverage, to be multiplied by `brokenColour`.
 *  Null: nowhere. */
const cracked = new WeakMap<CreaseMap, { width: number; height: number; data: Uint8Array } | null>();
/** ... and of cards whose print breaks in their pictures (build/worn.ts): only the paler lines of coloured paper. */
const paled = new WeakMap<CreaseMap, { width: number; height: number; data: Uint8Array } | null>();
export function* cracksOf(maps: readonly CreaseMap[], W: number, fx: boolean, fy: boolean, pale = false): Generator<void, { width: number; height: number; data: Uint8Array } | null> {
  const m = maps[maps.length - 1], kept = pale ? paled : cracked, known = m && kept.get(m);
  if (known !== undefined) return known;
  if (!m) return null;
  const fine = Math.min(2, 3000 / Math.max(m.width, m.height)), w = Math.round(m.width * fine), h = Math.round(m.height * fine), mm = W / w, soft = Math.max(FAINT_MM, 0.6 * mm), data = new Uint8Array(4 * w * h);
  // (how near a crack is, and whether it is only a paler line: drawn from the bits themselves, a hair would not outlive the coarser map)
  const near = new Float64Array(w * h).fill(9), own = new Uint8Array(w * h), H = h * mm;
  for (const { bits } of maps) if (bits) for (const kind of pale ? [2] : [1, 2]) {
    yield;
    const some = (function* () { for (let i = 0; i < bits.length; i += 7) if (bits[i + 6] === kind) yield [fx ? W - bits[i] : bits[i], fy ? H - bits[i + 1] : bits[i + 1], bits[i + 2], fx ? W - bits[i + 3] : bits[i + 3], fy ? H - bits[i + 4] : bits[i + 4], bits[i + 5]] as const; })();
    nearBits(some, w, h, 1 / mm, 1 / mm, (k, d) => { if (d < near[k]) (near[k] = d), (own[k] = kind - 1); }, NEAR_MM);
  }
  const old = maps.filter((q) => !q.bits); // (of version 1.0.0: read from the map, as it was then)
  let any = false;
  for (let y = 0; y < h; y++) {
    if (y % 128 === 127) yield;
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      for (const q of old) {
        const u = ((fx ? w - 1 - x : x) + 0.5) / w, v = ((fy ? h - 1 - y : y) + 0.5) / h, a = Math.min(q.width - 1.001, Math.max(0, u * q.width - 0.5)), b = Math.min(q.height - 1.001, Math.max(0, v * q.height - 0.5)), i = Math.floor(a), j = Math.floor(b), o = 4 * (j * q.width + i) + 3, r = 4 * q.width, s = a - i, t = b - j;
        const e = (q.data[o] * (1 - s) + q.data[o + 4] * s) * (1 - t) + (q.data[o + r] * (1 - s) + q.data[o + r + 4] * s) * t, to = Math.min(e, paleMm(e));
        if (to < near[k] && (e > to || !pale)) (near[k] = to), (own[k] = e > to ? 1 : 0);
      }
      let d = near[k];
      if (d > NEAR_MM) continue;
      // chipped into flakes: gaps along the fold, ragged sides
      const X = ((fx ? w - 1 - x : x) + 0.5) * mm, Y = ((fy ? h - 1 - y : y) + 0.5) * mm;
      d += (noise(X * 6.5, Y * 6.5) - 0.5) * CHIPS[0] + (noise(X * 1.7 + 7, Y * 1.7 + 7) - 0.4) * CHIPS[1];
      const c = Math.min(1, Math.max(0, 0.5 - d / (2 * (own[k] ? Math.max(soft, FADES_MM) : soft))));
      if (c < 0.02) continue;
      const o = 4 * k, tone = 0.88 + 0.2 * noise(X * 11, Y * 11);
      for (let c3 = 0; c3 < 3; c3++) data[o + c3] = Math.round(255 * toSrgb(Math.min(1, own[k] ? 0.96 + 0.2 * (tone - 0.88) : tone) * c));
      data[o + 3] = Math.round(255 * c);
      any = true;
    }
  }
  const out = any ? { width: w, height: h, data } : null;
  kept.set(m, out);
  return out;
}

/** The heights the final picture builds its sheets on; null without creases. */
export function* foldsOf(p: Project): Generator<void, Folds | null> {
  const sharp = new Map<CreaseMap, Sharp>(), W = (p.canvas.widthPx * 25.4) / p.canvas.dpi, H = (p.canvas.heightPx * 25.4) / p.canvas.dpi;
  const { paper } = p.background, fine = fineOf(paper.thicknessMm ?? getPaperType(paper.type).thicknessMm);
  for (const id of p.crease?.sheets ?? []) {
    const m = creaseMap(id);
    if (m) sharp.set(m, yield* sharpen(m, W / m.width, fine));
  }
  const heights = creaseHeights(p, (m) => sharp.get(m)?.map ?? m);
  if (!heights) return null;
  const { fx, fy } = p.crease ? creaseView(p.crease, p.opening?.open, p.opening?.fold) : { fx: false, fy: false };
  const all = [...sharp.values()];
  const cracks = yield* cracksOf(all.map((q) => q.map), W, fx, fy, inPictures(p));
  const whole: FoldPart = { W, H, fx, fy, maps: all.map(({ map: m, folds }) => ({ width: m.width, height: m.height, i0: 0, j0: 0, w: m.width, h: m.height, on: folds })) };
  const { part } = heights;
  return {
    ...heights,
    cracks,
    sharp: foldIn(whole),
    ...(part && {
      piece: (x0, y0, x1, y1) => ({
        heights: part(x0, y0, x1, y1),
        folds: {
          ...whole,
          maps: whole.maps.map((m) => {
            const { i0, j0, w, h } = texelsUnder(m.width, m.height, whole, x0, y0, x1, y1), on = new Uint8Array(w * h);
            for (let j = 0; j < h; j++) on.set(m.on.subarray((j0 + j) * m.width + i0, (j0 + j) * m.width + i0 + w), j * w);
            return { ...m, i0, j0, w, h, on };
          }),
        },
      }),
    }),
  };
}

/** Is there a fold at this place of the card (mm, y down)? In a part of it: as far as the part goes. */
export function foldIn({ W, H, fx, fy, maps }: FoldPart): (x: number, y: number) => boolean {
  return (x, y) => {
    const u = fx ? 1 - x / W : x / W, v = fy ? 1 - y / H : y / H;
    if (!(u >= 0 && v >= 0 && u < 1 && v < 1)) return false;
    for (const m of maps) {
      const i = Math.floor(u * m.width) - m.i0, j = Math.floor(v * m.height) - m.j0;
      if (i >= 0 && j >= 0 && i < m.w && j < m.h && m.on[j * m.w + i]) return true;
    }
    return false;
  };
}
