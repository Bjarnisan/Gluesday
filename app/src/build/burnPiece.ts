/**
 * Puts what fire left (layer.burn) on a layer's built pieces: holes become the paper's real outline (so every renderer,
 * the print, hit testing and shadows see them), the printed surface browns and chars, the rim curls. Loaded only for
 * layers that have burnt.
 *
 * It is slow (a tenth of a second and more for a large piece), so the piece workers do it (build/burnJobs.ts). All of it is written in steps
 * (util/steps.ts) for a page without workers: `burnPieces`, `burnSprite` and `bakeCardBurn` are the same steps run to their end at once.
 */
import { sdfFromCoverageSteps } from '../geometry/edt';
import { marchingSquares } from '../geometry/contour';
import { rdp, type Ring } from '../geometry/polygon';
import { fbm2D } from '../geometry/noise';
import { decodeBurn, sampleBurn, type BurnMap } from '../model/burn';
import { CURL_MM, LIGHT, RIM_MM, blackMm, charGrain, curlMm, rimScorch, scorchTint } from '../burn/look';
import { applyCrust, chromaOf, crustAt, type Crust } from '../burn/crust';
import { ragAt } from '../burn/rag';
import type { Sprite } from '../craftbox/canvas';
import { finish } from '../util/steps';
import { heightAt, setHeight } from './marks/dent';
import { drawnGrip, gripAsInk, gripFrom } from './marks/gripParts';
import type { BuiltPiece } from './types';
import type { Vec2 } from '../model/types';

/** A burnt edge is brown in the middle of the sheet too: no white core shows. */
const CHAR_CORE = '#2a1a10';
/** The pale strip of a torn edge (G below 0, build/rasterize.ts) is gone where the paper is this brown, or this near (mm) to a hole. */
const STRIP_BURNS = 0.3, STRIP_NEAR_MM = 1.5;

/** fbm as 0..1 (the app's is -1..1), like the noise of the fire and of the live view. */
const noise01 = (x: number, y: number, seed: number, wavelength: number, octaves: number): number =>
  Math.min(1, Math.max(0, 0.5 + 0.65 * fbm2D(x, y, seed, wavelength, octaves)));

/** So many texels are done between two pauses: a millisecond or two. */
const STEP_TEXELS = 4000;
const stepRows = (w: number): number => Math.max(1, Math.floor(STEP_TEXELS / w));

interface Field {
  s: Float32Array;
  melt: Float32Array;
  /** 1 = burnt away. */
  cov: Float32Array;
  /** mm to the nearest hole (99 = none). */
  dist: Float32Array;
  /** signed distance to the hole's edge, px, + inside the hole; null = no hole here. */
  sdf: Float32Array | null;
  any: boolean;
  /** The map was made to meet the card's hole (burn/meet.ts). */
  met?: boolean;
}

/** The map as seen by a raster whose pixel (0,0) sits at (x, y) in build px. */
function* fieldSteps(map: BurnMap, x: number, y: number, w: number, h: number, buildScale: number, pxmm: number): Generator<void, Field> {
  const g = decodeBurn(map), rows = stepRows(w);
  yield;
  const n = w * h;
  const s = new Float32Array(n), melt = new Float32Array(n), cov = new Float32Array(n), dist = new Float32Array(n).fill(99);
  let any = false, hole = false;
  // most of a burnt thing is untouched: a coarse look first (each cell knows whether anything lies within a few cells)
  const reach = Math.ceil((1.2 * pxmm) / buildScale / g.cell) + 1;
  const nw = g.w + 2 * reach, nh = g.h + 2 * reach;
  const near = new Uint8Array(nw * nh + 1);
  for (let cy = 0; cy < g.h; cy++)
    for (let cx = 0; cx < g.w; cx++) {
      const c = cy * g.w + cx;
      if (g.scorch[c] < 8 && !g.gone[c] && !g.melt[c]) continue;
      for (let dy = 0; dy <= 2 * reach; dy++) near.fill(1, (cy + dy) * nw + cx, (cy + dy) * nw + cx + 2 * reach + 1);
    }
  yield;
  const cellAt = (u: number, v: number): number => {
    const cx = Math.floor((u - g.x0) / g.cell) + reach, cy = Math.floor((v - g.y0) / g.cell) + reach;
    return cx < 0 || cy < 0 || cx >= nw || cy >= nh ? nw * nh : cy * nw + cx;
  };
  for (let j = 0; j < h; j++) {
    if (j % rows === 0) yield;
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      if (!near[cellAt((x + i + 0.5) / buildScale, (y + j + 0.5) / buildScale)]) continue;
      // (the ragged edge is in the map itself: every view has the same one)
      const u = (x + i + 0.5) / buildScale, v = (y + j + 0.5) / buildScale;
      const sc = sampleBurn(g, g.scorch, u, v), gn = sampleBurn(g, g.gone, u, v), ml = sampleBurn(g, g.melt, u, v);
      s[k] = sc;
      melt[k] = ml;
      cov[k] = Math.min(1, Math.max(0, (gn - 0.38) * 4));
      if (cov[k] > 0.5) hole = true;
      if (sc > 0.04 || gn > 0.1 || ml > 0.05) any = true;
    }
  }
  let sdf: Float32Array | null = null;
  if (hole) hole = yield* pinholeSteps(cov, w, h, 3 * pxmm * pxmm);
  if (hole) {
    sdf = yield* sdfFromCoverageSteps(cov, w, h, 1);
    yield;
    for (let k = 0; k < n; k++) dist[k] = Math.max(0, -sdf[k]) / pxmm;
    // (heat does not follow every tooth of the edge: a little way in the brown runs even, or each tooth throws a ray)
    const even = yield* blurred(dist, w, h, Math.max(1, Math.round(0.7 * pxmm)));
    const evener = yield* blurred(even, w, h, Math.max(1, Math.round(1.5 * pxmm)));
    for (let k = 0; k < n; k++) {
      const d = dist[k];
      if (d <= 0.3 || d >= RIM_MM + 2) continue;
      const a = Math.min(1, (d - 0.3) / 1.4), b = Math.min(1, Math.max(0, (d - 1.2) / 2.5));
      dist[k] = d + (Math.max(0.3, even[k] + (evener[k] - even[k]) * b) - d) * a;
    }
  }
  if (map.filled) {
    // (no hole to be seen, and no light on its rim: what draws it has the hole, and a rim that is really bent)
    for (let k = 0; k < n; k++) if (cov[k] > 0) s[k] = Math.max(s[k], cov[k]);
    cov.fill(0);
    sdf = null;
  }
  return { s, melt, cov, dist, sdf, any, met: !!map.met };
}

/** The mean over a square of 2r + 1 texels, twice over: close to round. */
function* blurred(a: Float32Array, w: number, h: number, r: number): Generator<void, Float32Array> {
  const pass = function* (from: Float32Array, len: number, step: number, lines: number, next: number): Generator<void, Float32Array> {
    const to = new Float32Array(from.length);
    const some = 8 * stepRows(len);
    for (let l = 0; l < lines; l++) {
      if (l % some === some - 1) yield;
      const at = (i: number): number => from[l * next + Math.min(len - 1, Math.max(0, i)) * step];
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < len; i++) {
        to[l * next + i * step] = sum / (2 * r + 1);
        sum += at(i + r + 1) - at(i - r);
      }
    }
    return to;
  };
  for (let n = 0; n < 2; n++) a = yield* pass(yield* pass(a, w, 1, h, w), h, w, w, 1);
  return a;
}

/**
 * The ragged edge leaves crumbs of hole beside the real ones, and each would get its own black rim: a rash of dots.
 * Holes under `min` px are closed again (not those on the raster's edge, which may go on beyond it). True = any left.
 */
export const dropPinholes = (cov: Float32Array, w: number, h: number, min: number): boolean => finish(pinholeSteps(cov, w, h, min));

function* pinholeSteps(cov: Float32Array, w: number, h: number, min: number): Generator<void, boolean> {
  const seen = new Uint8Array(w * h);
  const stack: number[] = [], part: number[] = [];
  let left = false;
  const some = 16 * w * stepRows(w);
  for (let start = 0; start < w * h; start++) {
    if (start % some === 0) yield;
    if (seen[start] || cov[start] <= 0.5) continue;
    let edge = false;
    part.length = 0;
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const k = stack.pop()!;
      part.push(k);
      const x = k % w, y = (k - x) / w;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
      for (const j of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, y > 0 ? k - w : -1, y < h - 1 ? k + w : -1])
        if (j >= 0 && !seen[j] && cov[j] > 0.5) {
          seen[j] = 1;
          stack.push(j);
        }
    }
    if (edge || part.length >= min) left = true;
    else for (const k of part) seen[k] = 2;
  }
  yield;
  // and the soft fringe of what was closed, or of a crumb that never opened
  const keep = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    if (y * w % some === 0) yield;
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      if (cov[k] <= 0.5 || seen[k] === 2) continue;
      for (let j = Math.max(0, y - 2); j <= Math.min(h - 1, y + 2); j++) keep.fill(1, j * w + Math.max(0, x - 2), j * w + Math.min(w - 1, x + 2) + 1);
    }
  }
  for (let k = 0; k < w * h; k++) if (!keep[k]) cov[k] = 0;
  return left;
}

const tint: [number, number, number] = [1, 1, 1], rag = [0, 0, 0, 0];
/** The light comes in this steep: for one step sideways it falls so many. */
const FALL = 1.1;

/** The black at the rim of a glued piece (sRGB), and the dark brown beside it. Warm, never grey. */
const RIM_BLACK = [26, 14, 8] as const, RIM_BROWN = [66, 38, 17] as const;

/**
 * The rim of a hole in paper glued on the card (burn/meet.ts), as on real rims: a black line of 0.05 to 0.7 mm that all but vanishes in places, then
 * dark brown that fades into the paper's own colour (on green: olive), wide on the side where the flame stayed and next to nothing on the other.
 */
export function joinedRim(d: Uint8ClampedArray | Uint8Array, o: number, f: Pick<Field, 's' | 'dist'>, k: number, wide: number, mx: number, my: number): void {
  const stayed = Math.min(1, Math.max(0, (noise01(mx, my, 61, 11, 2) - 0.3) * 2.2));
  const black = 0.05 + 0.65 * Math.max(0, noise01(mx, my, 62, 2.4, 2) - 0.2) * (0.6 + 0.8 * stayed), run = 0.15 + (0.35 + 0.8 * wide) * stayed * 1.4;
  const dist = f.dist[k] + 0.12 * (noise01(mx, my, 63, 0.5, 2) - 0.5);
  scorchTint(f.s[k] * (0.55 + 0.75 * stayed), tint);
  const near = Math.min(1, Math.max(0, (dist - black) / 0.12 + 0.5)), t = Math.min(1, Math.max(0, (dist - black) / run));
  const chroma = chromaOf(d[o], d[o + 1], d[o + 2]);
  for (let c = 0; c < 3; c++) {
    const own = d[o + c] * tint[c];
    // (from the black into dark brown, from there into the paper, through a brown shade of its own colour)
    const brown = RIM_BROWN[c] * 0.65 + d[o + c] * [0.8, 0.55, 0.29][c] * 0.35;
    const out = t < 0.3 ? RIM_BLACK[c] + (brown - RIM_BLACK[c]) * (t / 0.3) : brown + (own - brown) * ((t - 0.3) / 0.7) ** 0.8;
    d[o + c] = RIM_BLACK[c] * (1 - near) + Math.min(out, own) * near;
  }
  sparingCrust(d, o, mx, my, f.dist[k], Math.max(black, run * 0.6), chroma);
}

/** Ash, cracks and flakes (burn/crust.ts) round a hole: less of them than along a burnt edge, the plain hole stays what it was. */
const crust: Crust = { ash: 0, crack: 0, flake: 0 };
function sparingCrust(d: Uint8ClampedArray | Uint8Array, o: number, mx: number, my: number, dist: number, black: number, chroma: number): void {
  crustAt(mx, my, dist, black, crust);
  crust.ash *= 0.75;
  crust.flake *= 0.75;
  applyCrust(d, o, crust, chroma);
}

/** Browns, chars and curls the colour of one pixel; `o` = byte offset in `d`. */
function colour(d: Uint8ClampedArray | Uint8Array, o: number, f: Field, k: number, w: number, h: number, i: number, j: number, mx: number, my: number, foil: boolean, pxmm: number, glued = false, fresh = false, narrow = 1): void {
  const dist = f.dist[k];
  if (foil) {
    // kitchen foil does not burn: temper colours and creases
    const hot = f.s[k];
    if (hot < 0.04) return;
    const t = hot + (noise01(mx, my, 5, 4, 2) - 0.5) * 0.35;
    const lum = (d[o] + d[o + 1] + d[o + 2]) / 3;
    const stop = t < 0.35 ? [1.35, 1, 0.55] : t < 0.6 ? [1.05, 0.68, 1.15] : [0.55, 0.95, 1.75];
    const a = Math.min(1, Math.max(0, (t - 0.08) * 4));
    const crease = 1 + (noise01(mx, my, 31, 1.6, 2) - 0.5) * 0.9 * Math.min(1, hot * 1.4);
    for (let c = 0; c < 3; c++) d[o + c] = (d[o + c] * (1 - a) + lum * stop[c] * a) * crease;
    return;
  }
  if (f.s[k] < 0.03 && dist > RIM_MM) return;
  ragAt(mx, my, rag);
  // (only what burnt since the two edges meet: a piece burnt before keeps its look. `glued` false: the card, which is coloured here too)
  if (glued && f.met) return joinedRim(d, o, f, k, rag[2], mx, my);
  const wide = rag[2] * narrow, sc = rimScorch(f.s[k], dist, wide, noise01(mx, my, 7, 1.6, 2));
  scorchTint(sc, tint);
  // fibre speckle inside the brown, and along parts of the very edge a hair of pale ash
  const speck = 1 - 0.2 * Math.min(1, Math.max(0, (sc - 0.3) * 3)) * Math.max(0, noise01(mx, my, 13, 0.8, 2) - 0.5) * 2, grain = sc > 0.6 ? charGrain(noise01(mx, my, 15, 0.35, 2), sc) : 1;
  const ash = dist < 0.4 ? (1 - dist / 0.4) * Math.min(1, Math.max(0, noise01(mx, my, 40, 4, 2) - 0.52) * 5) * noise01(mx, my, 41, 0.6, 2) : 0;
  // the rim bends up or down: one side of the hole catches the light, the other is in its own shade (by its real slope there)
  let lit = 0;
  if (dist < CURL_MM && f.sdf) {
    const r = 3, gx = f.dist[j * w + Math.min(w - 1, i + r)] - f.dist[j * w + Math.max(0, i - r)];
    const gy = f.dist[Math.min(h - 1, j + r) * w + i] - f.dist[Math.max(0, j - r) * w + i];
    // (the gradient points away from the hole; over a corner of it, where that turns, it is short)
    const len = Math.max(Math.hypot(gx, gy), (1.2 * r) / pxmm);
    lit = ((curlMm(dist, rag[3], wide) - curlMm(dist + 0.25, rag[3], wide)) / 0.25) * (gx * LIGHT[0] + gy * LIGHT[1]) / len;
  }
  const roll = Math.min(1.35, Math.max(0.45, (1 + lit * FALL) / Math.sqrt(1 + lit * lit)));
  // (char has a dull shine)
  const shine = sc > 0.8 ? 255 * 0.09 * Math.min(1, Math.max(0, lit)) : 0;
  const chroma = fresh ? chromaOf(d[o], d[o + 1], d[o + 2]) : 0;
  for (let c = 0; c < 3; c++) d[o + c] = (d[o + c] * tint[c] * speck * grain * (1 - ash * 0.6) + 90 * ash * 0.6) * roll + shine;
  if (fresh && f.sdf) sparingCrust(d, o, mx, my, dist, blackMm(wide, noise01(mx, my, 7, 1.6, 2)), chroma);
}

export interface BurnOpts {
  map: BurnMap;
  buildScale: number;
  /** Build px per mm. */
  pxPerMm: number;
  /** Changes with the map (texture cache key). */
  tag: string;
}

export const burnPieces = (pieces: BuiltPiece[], o: BurnOpts): BuiltPiece[] => pieces.flatMap((p) => { const grip = gripToBurn(p); return withGrip(withBurn(p, finish(burnPartsSteps(toBurn(p), o)), o.tag), grip && finish(burnPartsSteps(grip, o))) ?? []; });

/** What fire reads of a piece: numbers only, so that a worker can be handed it. */
export interface ToBurn {
  x: number;
  y: number;
  width: number;
  height: number;
  pad: number;
  albedo: Uint8ClampedArray;
  fields: Float32Array;
  glue: Uint8ClampedArray | null;
  /** Of ink: its relief. */
  ink: Uint8ClampedArray | null;
  /** ... and the pen pressed the sheet (BuiltPiece.ink.dent). */
  dent?: boolean;
  metallic: boolean;
  dyedThrough: boolean;
}
export const toBurn = (p: BuiltPiece): ToBurn => ({
  x: p.x, y: p.y, width: p.width, height: p.height, pad: p.pad, albedo: p.albedo.data, fields: p.fields, glue: p.glue, ink: p.ink?.map ?? null, ...(p.ink?.dent ? { dent: true } : {}), metallic: !!p.paper.metallic, dyedThrough: p.paper.dyedThrough,
});

/** The grip of a drawn stroke, for the same fire (marks/gripParts.ts). */
export function gripToBurn(p: BuiltPiece): ToBurn | null {
  const g = drawnGrip(p);
  if (!g) return null;
  const { albedo, map } = gripAsInk(g);
  return { ...toBurn(p), albedo, ink: map, dent: false };
}
export const withGrip = (p: BuiltPiece | null, parts: BurntParts | 'same' | null): BuiltPiece | null =>
  p && parts && parts !== 'same' && p.ink?.grip ? { ...p, ink: { ...p.ink, grip: gripFrom(p.ink.grip, parts.albedo, parts.ink!) } } : p;

/** What fire made of it. */
export interface BurntParts extends Pick<ToBurn, 'albedo' | 'fields' | 'glue' | 'ink'> {
  /** null: its outline is what it was. */
  rings: Ring[] | null;
  byFire: Float32Array | null;
  /** The sheet is charred in its middle too. */
  core: boolean;
}

/** The burnt piece; `parts` 'same': no fire was at it, null: nothing is left of it. */
export const withBurn = (p: BuiltPiece, parts: BurntParts | 'same' | null, tag: string): BuiltPiece | null =>
  parts === 'same' ? p : parts && {
    ...p,
    albedo: { width: p.width, height: p.height, data: parts.albedo },
    fields: parts.fields,
    glue: parts.glue,
    ink: p.ink && { ...p.ink, map: parts.ink! },
    rings: parts.rings ?? p.rings,
    ...(parts.byFire ? { byFire: parts.byFire } : {}),
    paper: parts.core ? { ...p.paper, coreColor: CHAR_CORE } : p.paper,
    version: `${p.version}:${tag}`,
  };

/** `own`: the pixels of `p` are the caller's own, who needs them no more: they are written in. */
export function* burnPartsSteps(p: ToBurn, o: BurnOpts, own = false): Generator<void, BurntParts | 'same' | null> {
  const w = p.width, h = p.height, n = w * h, rows = stepRows(w);
  const f = yield* fieldSteps(o.map, p.x, p.y, w, h, o.buildScale, o.pxPerMm);
  if (!f.any) return 'same';
  yield;
  // (wax that runs reads the colours as they were: of ink always a copy)
  const albedo = own && !p.ink ? p.albedo : new Uint8ClampedArray(p.albedo);
  yield;
  const fields = own ? p.fields : new Float32Array(p.fields);
  yield;
  const glue = p.glue && (own ? p.glue : new Uint8ClampedArray(p.glue));
  const ink = p.ink && new Uint8ClampedArray(p.ink);
  let paperLeft = false, holeInPaper = false, torn = false;
  for (let j = 0; j < h; j++) {
    if (j % rows === 0) yield;
    for (let i = 0; i < w; i++) {
      const k = j * w + i, q = 4 * k;
      const mx = (p.x + i) / o.pxPerMm, my = (p.y + j) / o.pxPerMm;
      const gone = f.cov[k];
      if (ink) {
        // wax softens and runs down
        if (f.melt[k] > 0.05) {
          const run = Math.round(f.melt[k] * (0.6 + 7 * Math.max(0, noise01(mx, 0, 3, 1.4, 2) - 0.35)) * o.pxPerMm);
          for (let t = 1; t <= run && j - t >= 0; t++) {
            const a = q - 4 * w * t;
            if (p.albedo[a + 3] > albedo[q + 3] + 40) {
              for (let c = 0; c < 4; c++) {
                albedo[q + c] = p.albedo[a + c];
                ink[q + c] = p.ink![a + c];
              }
              break;
            }
          }
        }
        if (gone > 0) {
          albedo[q + 3] *= 1 - gone;
          const pressed = p.dent ? heightAt(ink, k) : 0;
          for (let c = 0; c < 4; c++) ink[q + c] *= 1 - gone;
          if (p.dent) setHeight(ink, k, pressed * (1 - gone));
        }
        if (albedo[q + 3] > 20) paperLeft = true;
        colour(albedo, q, f, k, w, h, i, j, mx, my, false, o.pxPerMm, true);
        continue;
      }
      if (f.sdf) {
        const cut = Math.max(-p.pad, -f.sdf[k]);
        if (cut < fields[q]) {
          if (fields[q] > 0 && cut <= 0) holeInPaper = true;
          fields[q] = cut;
        }
        if (gone > 0.5) {
          fields[q + 1] = Math.min(0, fields[q + 1]);
          if (glue) glue[q] = glue[q + 1] = glue[q + 2] = glue[q + 3] = 0;
        }
        ragAt((p.x + i) / o.pxPerMm, (p.y + j) / o.pxPerMm, rag);
        fields[q + 3] = Math.max(fields[q + 3], (f.met ? 0.15 : 0.8) * Math.min(1, Math.abs(curlMm(f.dist[k], rag[3], rag[2])) / 2));
        // glue smeared out past the paper burns off well before the paper it lies on does: the two edges are not
        // ragged in the same places, and a thread of it must not be left hanging over the hole
        if (glue && fields[q] <= 0 && f.dist[k] < 1.6) glue[q + 1] = glue[q + 2] = 0;
      }
      if (fields[q + 1] < -0.5) {
        // the strip shows the colour of the core, which knows nothing of the fire: there the scorched face goes on to the edge
        torn = true;
        if (f.s[k] > STRIP_BURNS || f.dist[k] < STRIP_NEAR_MM) fields[q + 1] = -1;
      }
      if (fields[q] > 0) paperLeft = true;
      colour(albedo, q, f, k, w, h, i, j, mx, my, p.metallic, o.pxPerMm, true);
    }
  }
  if (!paperLeft) return null;
  let rings: Ring[] | null = null;
  yield;
  if (holeInPaper) {
    const sd = new Float32Array(n);
    for (let k = 0; k < n; k++) sd[k] = fields[4 * k];
    rings = marchingSquares(sd, w, h, 0, { minVertices: 6 })
      .map((r) => rdp(r, 0.6).map(([x, y]) => [x + p.x, y + p.y] as Vec2))
      .filter((r) => r.length > 2);
  }
  // (a charred core would blacken the strip of a torn edge all the way round, far from the fire)
  return { albedo, fields, glue, ink, rings, byFire: f.met && f.sdf ? f.dist : null, core: holeInPaper && !torn && !p.dyedThrough };
}

/** A craft box thing: cotton and yarn burn away, buttons and eyes only get sooty. */
export const burnSprite = (sprite: Sprite, o: BurnOpts, burns: boolean): Sprite => finish(burnSpriteSteps(sprite, o, burns));

/** What burning reads of a sprite. */
export type BurntSprite = Pick<Sprite, 'x0' | 'y0' | 'w' | 'h' | 'alb' | 'holes'>;

export function* burnSpriteSteps<S extends BurntSprite>(sprite: S, o: BurnOpts, burns: boolean): Generator<void, S> {
  const rows = stepRows(sprite.w), f = yield* fieldSteps(o.map, sprite.x0, sprite.y0, sprite.w, sprite.h, o.buildScale, o.pxPerMm);
  if (!f.any) return sprite;
  const alb = new Uint8Array(sprite.alb);
  for (let j = 0; j < sprite.h; j++) {
    if (j % rows === 0) yield;
    for (let i = 0; i < sprite.w; i++) {
      const k = j * sprite.w + i;
      colour(alb, 4 * k, f, k, sprite.w, sprite.h, i, j, (sprite.x0 + i) / o.pxPerMm, (sprite.y0 + j) / o.pxPerMm, false, o.pxPerMm);
      if (burns) alb[4 * k + 3] *= 1 - f.cov[k];
      else if (f.s[k] > 0.05) {
        // a button or an eye does not burn: the plastic blisters and goes black
        const blister = noise01((sprite.x0 + i) / o.pxPerMm, (sprite.y0 + j) / o.pxPerMm, 31, 0.9, 2);
        const black = Math.min(1, Math.max(0, f.s[k] * 1.7 + (blister - 0.5) * 0.7 - 0.15));
        for (let c = 0; c < 3; c++) alb[4 * k + c] = alb[4 * k + c] * (1 - 0.93 * black) + 26 * black * Math.max(0, blister - 0.62);
      }
    }
  }
  // (a hole whose paper is gone is no hole any more: nothing for the candle to outline there)
  let holes = sprite.holes;
  if (burns && holes) {
    const left: number[] = [];
    for (let n = 0; n < holes.length; n += 3) {
      const i = Math.floor(holes[n] - sprite.x0), j = Math.floor(holes[n + 1] - sprite.y0);
      if (i < 0 || j < 0 || i >= sprite.w || j >= sprite.h || f.cov[j * sprite.w + i] < 0.5) left.push(holes[n], holes[n + 1], holes[n + 2]);
    }
    holes = Float32Array.from(left);
  }
  return { ...sprite, alb, ...(holes ? { holes } : {}) };
}

/** What fire left on a strip of paper tape as a picture (burn/tape.ts): what its colour is multiplied by, and what is added. `a` of `add`: how near the hole is. */
export interface StripBurn {
  w: number;
  h: number;
  /** Its corner and size, in the strip's own units. */
  rect: [number, number, number, number];
  mul: Uint8ClampedArray<ArrayBuffer>;
  add: Uint8ClampedArray<ArrayBuffer>;
}
/** Texels a mm at the best, and in all at the most. */
const STRIP_BEST = 8, STRIP_MOST = 400_000;
/** The rim of a burnt strip: so far from the hole `a` of `add` falls to nothing, mm. */
export const STRIP_RIM_MM = 2;
/** The wide black and brown of a strip are in its map, where the card has them (burn/tape.ts stripScorch): here only a narrow rim is added, this share. */
const STRIP_NARROW = 0.35;
/** A dye goes brown with its paper: so much of the tape's hue is lost where it is well browned. */
const DYE_BURNS = 0.5;
/** `own`: the colour of the tape, sRGB 0..255; `pxPerMm`: own units to a mm. */
export function* bakeStripSteps(map: BurnMap, own: readonly number[], pxPerMm: number): Generator<void, StripBurn> {
  const W = map.w * map.cell, H = map.h * map.cell, k = Math.min(STRIP_BEST / pxPerMm, Math.sqrt(STRIP_MOST / (W * H))), w = Math.max(2, Math.round(W * k)), h = Math.max(2, Math.round(H * k)), n = w * h, pxmm = pxPerMm * k;
  const mul = new Uint8ClampedArray(4 * n).fill(255), add = new Uint8ClampedArray(4 * n), rows = stepRows(w);
  const f = yield* fieldSteps(map, map.x0 * k, map.y0 * k, w, h, k, pxmm);
  // (read off a black pixel and one of its own colour, so that the brown is a shade of that)
  const lo = new Uint8ClampedArray(4), hi = new Uint8ClampedArray(4), base = own.map((v) => Math.max(24, v));
  for (let j = 0; j < h; j++) {
    if (j % rows === 0) yield;
    for (let i = 0; i < w; i++) {
      const at = j * w + i, q = 4 * at;
      if (f.s[at] < 0.03 && f.dist[at] > RIM_MM) continue;
      lo.fill(0);
      const gone = DYE_BURNS * Math.min(1, Math.max(0, (f.s[at] - 0.2) / 0.4)), grey = (0.3 * base[0] + 0.59 * base[1] + 0.11 * base[2]) * gone;
      for (let c = 0; c < 3; c++) hi[c] = base[c] * (1 - gone) + grey;
      const mx = (map.x0 * k + i) / pxmm, my = (map.y0 * k + j) / pxmm;
      colour(lo, 0, f, at, w, h, i, j, mx, my, false, pxmm, false, true, STRIP_NARROW);
      colour(hi, 0, f, at, w, h, i, j, mx, my, false, pxmm, false, true, STRIP_NARROW);
      for (let c = 0; c < 3; c++) {
        add[q + c] = lo[c];
        mul[q + c] = (Math.max(0, hi[c] - lo[c]) * 255) / base[c];
      }
      add[q + 3] = 255 * Math.min(1, Math.max(0, 1 - f.dist[at] / STRIP_RIM_MM));
    }
  }
  return { w, h, rect: [map.x0, map.y0, W, H], mul, add };
}

/**
 * The card's own burn as pictures of w x h texels: what its colour is multiplied by, what is added, and where it is gone.
 * `paper` (0..1 for each texel): where a card with a shape is; it goes into the alpha of `add`, and beside it nothing is coloured.
 */
export const bakeCardBurn = (map: BurnMap, w: number, h: number, texelsPerPx: number, pxPerMm: number, foil: boolean, paper?: ArrayLike<number>): CardBurn => finish(bakeCardSteps(map, w, h, texelsPerPx, pxPerMm, foil, paper));

export interface CardBurn {
  mul: Uint8ClampedArray<ArrayBuffer>;
  add: Uint8ClampedArray<ArrayBuffer>;
}

export function* bakeCardSteps(map: BurnMap, w: number, h: number, texelsPerPx: number, pxPerMm: number, foil: boolean, paper?: ArrayLike<number>): Generator<void, CardBurn> {
  const rows = stepRows(w);
  const mul = new Uint8ClampedArray(w * h * 4).fill(255);
  const add = new Uint8ClampedArray(w * h * 4);
  // (nothing of the card left, what the match's "under" picture asks for: all hole, no paper to colour)
  if (!map.filled && decodeBurn(map).gone.every((v) => v === 255)) {
    for (let q = 3; q < add.length; q += 4) add[q] = 255;
    return { mul, add };
  }
  const f = yield* fieldSteps(map, 0, 0, w, h, texelsPerPx, pxPerMm);
  const lo = new Uint8ClampedArray(4), hi = new Uint8ClampedArray(4);
  for (let j = 0; j < h; j++) {
    if (j % rows === 0) yield;
    for (let i = 0; i < w; i++) {
      const k = j * w + i, q = 4 * k;
      mul[q + 3] = f.cov[k] * 255;
      add[q + 3] = paper ? paper[k] * 255 : 255;
      // (nothing to colour: untouched, or burnt away altogether)
      if ((f.s[k] < 0.03 && f.dist[k] > RIM_MM) || f.cov[k] > 0.999) continue;
      // the same colouring as a piece, read off a black and a mid grey pixel
      lo.fill(0);
      hi.fill(128);
      const mx = i / pxPerMm, my = j / pxPerMm;
      // (map.met: burnt since fire leaves ash and cracks too)
      colour(lo, 0, f, k, w, h, i, j, mx, my, foil, pxPerMm, false, f.met);
      colour(hi, 0, f, k, w, h, i, j, mx, my, foil, pxPerMm, false, f.met);
      for (let c = 0; c < 3; c++) {
        add[q + c] = lo[c];
        mul[q + c] = ((hi[c] - lo[c]) * 255) / 128;
      }
    }
  }
  return { mul, add };
}