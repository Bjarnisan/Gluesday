/**
 * Puts what fire left (layer.burn) on a layer's built pieces: holes become the paper's real outline (so every renderer,
 * the print, hit testing and shadows see them), the printed surface browns and chars, the rim curls. Loaded only for
 * layers that have burnt.
 */
import { sdfFromCoverage } from '../geometry/edt';
import { marchingSquares } from '../geometry/contour';
import { rdp } from '../geometry/polygon';
import { fbm2D } from '../geometry/noise';
import { decodeBurn, sampleBurn, type BurnMap } from '../model/burn';
import { LIGHT, curlAt, rimScorch, scorchTint } from '../burn/look';
import type { Sprite } from '../craftbox/sprites';
import type { BuiltPiece } from './types';
import type { Vec2 } from '../model/types';

/** A burnt edge is brown in the middle of the sheet too: no white core shows. */
const CHAR_CORE = '#2a1a10';
/** The pale strip of a torn edge (G below 0, build/rasterize.ts) is gone where the paper is this brown, or this near (mm) to a hole. */
const STRIP_BURNS = 0.3, STRIP_NEAR_MM = 1.5;

/** fbm as 0..1 (the app's is -1..1), like the noise of the fire and of the live view. */
const noise01 = (x: number, y: number, seed: number, wavelength: number, octaves: number): number =>
  Math.min(1, Math.max(0, 0.5 + 0.65 * fbm2D(x, y, seed, wavelength, octaves)));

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
}

/** The map as seen by a raster whose pixel (0,0) sits at (x, y) in build px. */
function fieldOf(map: BurnMap, x: number, y: number, w: number, h: number, buildScale: number, pxmm: number): Field {
  const g = decodeBurn(map);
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
  const cellAt = (u: number, v: number): number => {
    const cx = Math.floor((u - g.x0) / g.cell) + reach, cy = Math.floor((v - g.y0) / g.cell) + reach;
    return cx < 0 || cy < 0 || cx >= nw || cy >= nh ? nw * nh : cy * nw + cx;
  };
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      if (!near[cellAt((x + i + 0.5) / buildScale, (y + j + 0.5) / buildScale)]) continue;
      const mx = (x + i + 0.5) / pxmm, my = (y + j + 0.5) / pxmm;
      // ragged edges, finer than the simulation's cells
      const jx = (noise01(mx, my, 11, 1.1, 2) - 0.5) * 1.5 * pxmm, jy = (noise01(mx, my, 23, 1.1, 2) - 0.5) * 1.5 * pxmm;
      const u = (x + i + 0.5 + jx) / buildScale, v = (y + j + 0.5 + jy) / buildScale;
      const sc = sampleBurn(g, g.scorch, u, v), gn = sampleBurn(g, g.gone, u, v), ml = sampleBurn(g, g.melt, u, v);
      s[k] = sc;
      melt[k] = ml;
      cov[k] = Math.min(1, Math.max(0, (gn - 0.38) * 4));
      if (cov[k] > 0.5) hole = true;
      if (sc > 0.04 || gn > 0.1 || ml > 0.05) any = true;
    }
  let sdf: Float32Array | null = null;
  if (hole) hole = dropPinholes(cov, w, h, 3 * pxmm * pxmm);
  if (hole) {
    sdf = sdfFromCoverage(cov, w, h, 1);
    for (let k = 0; k < n; k++) dist[k] = Math.max(0, -sdf[k]) / pxmm;
  }
  return { s, melt, cov, dist, sdf, any };
}

/**
 * The ragged edge leaves crumbs of hole beside the real ones, and each would get its own black rim: a rash of dots.
 * Holes under `min` px are closed again (not those on the raster's edge, which may go on beyond it). True = any left.
 */
export function dropPinholes(cov: Float32Array, w: number, h: number, min: number): boolean {
  const seen = new Uint8Array(w * h);
  const stack: number[] = [], part: number[] = [];
  let left = false;
  for (let start = 0; start < w * h; start++) {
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
  // and the soft fringe of what was closed, or of a crumb that never opened
  const keep = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      if (cov[k] <= 0.5 || seen[k] === 2) continue;
      for (let j = Math.max(0, y - 2); j <= Math.min(h - 1, y + 2); j++) keep.fill(1, j * w + Math.max(0, x - 2), j * w + Math.min(w - 1, x + 2) + 1);
    }
  for (let k = 0; k < w * h; k++) if (!keep[k]) cov[k] = 0;
  return left;
}

const tint: [number, number, number] = [1, 1, 1];

/** Browns, chars and curls the colour of one pixel; `o` = byte offset in `d`. */
function colour(d: Uint8ClampedArray | Uint8Array, o: number, f: Field, k: number, w: number, h: number, i: number, j: number, mx: number, my: number, foil: boolean): void {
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
  if (f.s[k] < 0.03 && dist > 6) return;
  const n = noise01(mx, my, 7, 1.6, 2), n2 = noise01(mx, my, 9, 5, 2);
  const sc = rimScorch(f.s[k], dist, n, n2);
  scorchTint(sc, tint);
  // fibre speckle inside the brown, grey ash on the black
  const speck = 1 - 0.2 * Math.min(1, Math.max(0, (sc - 0.3) * 3)) * Math.max(0, noise01(mx, my, 13, 0.8, 2) - 0.5) * 2;
  const ash = sc > 0.9 && dist < 1.4 ? Math.max(0, noise01(mx, my, 40, 0.5, 2) - 0.6) * 2 : 0;
  let lit = 0;
  const curl = curlAt(dist);
  if (curl > 0.01 && f.sdf) {
    const gx = f.sdf[j * w + Math.min(w - 1, i + 2)] - f.sdf[j * w + Math.max(0, i - 2)];
    const gy = f.sdf[Math.min(h - 1, j + 2) * w + i] - f.sdf[Math.max(0, j - 2) * w + i];
    const len = Math.hypot(gx, gy);
    // (-gradient = away from the hole)
    if (len > 0.3) lit = -(gx * LIGHT[0] + gy * LIGHT[1]) / len;
  }
  // the rim rolls up: one side of the hole catches the light, the other is in its own shade
  const roll = 1 + curl * lit * 0.6;
  const shine = 255 * (curl * Math.max(0, lit) * 0.07 + (dist < 0.5 ? Math.max(0, lit) * 0.2 : 0));
  for (let c = 0; c < 3; c++) d[o + c] = (d[o + c] * tint[c] * speck * (1 - ash * 0.6) + 90 * ash * 0.6) * roll + shine;
}

export interface BurnOpts {
  map: BurnMap;
  buildScale: number;
  /** Build px per mm. */
  pxPerMm: number;
  /** Changes with the map (texture cache key). */
  tag: string;
}

export function burnPieces(pieces: BuiltPiece[], o: BurnOpts): BuiltPiece[] {
  const out: BuiltPiece[] = [];
  for (const p of pieces) {
    const w = p.width, h = p.height, n = w * h;
    const f = fieldOf(o.map, p.x, p.y, w, h, o.buildScale, o.pxPerMm);
    if (!f.any) {
      out.push(p);
      continue;
    }
    const albedo = new Uint8ClampedArray(p.albedo.data);
    const fields = new Float32Array(p.fields);
    const glue = p.glue ? new Uint8ClampedArray(p.glue) : null;
    const ink = p.ink ? { ...p.ink, map: new Uint8ClampedArray(p.ink.map) } : undefined;
    let paperLeft = false, holeInPaper = false, torn = false;
    for (let j = 0; j < h; j++)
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
              if (p.albedo.data[a + 3] > albedo[q + 3] + 40) {
                for (let c = 0; c < 4; c++) {
                  albedo[q + c] = p.albedo.data[a + c];
                  ink.map[q + c] = p.ink!.map[a + c];
                }
                break;
              }
            }
          }
          if (gone > 0) {
            albedo[q + 3] *= 1 - gone;
            for (let c = 0; c < 4; c++) ink.map[q + c] *= 1 - gone;
          }
          if (albedo[q + 3] > 20) paperLeft = true;
          colour(albedo, q, f, k, w, h, i, j, mx, my, false);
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
          fields[q + 3] = Math.max(fields[q + 3], curlAt(f.dist[k]) * 0.8);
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
        colour(albedo, q, f, k, w, h, i, j, mx, my, !!p.paper.metallic);
      }
    if (!paperLeft) continue;
    let rings = p.rings;
    if (holeInPaper) {
      const sd = new Float32Array(n);
      for (let k = 0; k < n; k++) sd[k] = fields[4 * k];
      rings = marchingSquares(sd, w, h, 0, { minVertices: 6 })
        .map((r) => rdp(r, 0.6).map(([x, y]) => [x + p.x, y + p.y] as Vec2))
        .filter((r) => r.length > 2);
    }
    out.push({
      ...p,
      albedo: { width: w, height: h, data: albedo },
      fields,
      glue,
      ink,
      rings,
      // (a charred core would blacken the strip of a torn edge all the way round, far from the fire)
      paper: holeInPaper && !torn && !p.paper.dyedThrough ? { ...p.paper, coreColor: CHAR_CORE } : p.paper,
      version: `${p.version}:${o.tag}`,
    });
  }
  return out;
}

/** A craft box thing: cotton and yarn burn away, buttons and eyes only get sooty. */
export function burnSprite(sprite: Sprite, o: BurnOpts, burns: boolean): Sprite {
  const f = fieldOf(o.map, sprite.x0, sprite.y0, sprite.w, sprite.h, o.buildScale, o.pxPerMm);
  if (!f.any) return sprite;
  const alb = new Uint8Array(sprite.alb);
  for (let j = 0; j < sprite.h; j++)
    for (let i = 0; i < sprite.w; i++) {
      const k = j * sprite.w + i;
      colour(alb, 4 * k, f, k, sprite.w, sprite.h, i, j, (sprite.x0 + i) / o.pxPerMm, (sprite.y0 + j) / o.pxPerMm, false);
      if (burns) alb[4 * k + 3] *= 1 - f.cov[k];
      else if (f.s[k] > 0.05) {
        // a button or an eye does not burn: the plastic blisters and goes black
        const blister = noise01((sprite.x0 + i) / o.pxPerMm, (sprite.y0 + j) / o.pxPerMm, 31, 0.9, 2);
        const black = Math.min(1, Math.max(0, f.s[k] * 1.7 + (blister - 0.5) * 0.7 - 0.15));
        for (let c = 0; c < 3; c++) alb[4 * k + c] = alb[4 * k + c] * (1 - 0.93 * black) + 26 * black * Math.max(0, blister - 0.62);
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

/**
 * The card's own burn as pictures of w x h texels: what its colour is multiplied by, what is added, and where it is gone.
 * `paper` (0..1 for each texel): where a card with a shape is; it goes into the alpha of `add`, and beside it nothing is coloured.
 */
export function bakeCardBurn(map: BurnMap, w: number, h: number, texelsPerPx: number, pxPerMm: number, foil: boolean, paper?: ArrayLike<number>): { mul: Uint8ClampedArray; add: Uint8ClampedArray } {
  const mul = new Uint8ClampedArray(w * h * 4).fill(255);
  const add = new Uint8ClampedArray(w * h * 4);
  // (nothing of the card left, what the match's "under" picture asks for: all hole, no paper to colour)
  if (decodeBurn(map).gone.every((v) => v === 255)) {
    for (let q = 3; q < add.length; q += 4) add[q] = 255;
    return { mul, add };
  }
  const f = fieldOf(map, 0, 0, w, h, texelsPerPx, pxPerMm);
  const lo = new Uint8ClampedArray(4), hi = new Uint8ClampedArray(4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i, q = 4 * k;
      mul[q + 3] = f.cov[k] * 255;
      add[q + 3] = paper ? paper[k] * 255 : 255;
      // (nothing to colour: untouched, or burnt away altogether)
      if ((f.s[k] < 0.03 && f.dist[k] > 6) || f.cov[k] > 0.999) continue;
      // the same colouring as a piece, read off a black and a mid grey pixel
      lo.fill(0);
      hi.fill(128);
      const mx = i / pxPerMm, my = j / pxPerMm;
      colour(lo, 0, f, k, w, h, i, j, mx, my, foil);
      colour(hi, 0, f, k, w, h, i, j, mx, my, foil);
      for (let c = 0; c < 3; c++) {
        add[q + c] = lo[c];
        mul[q + c] = ((hi[c] - lo[c]) * 255) / 128;
      }
    }
  return { mul, add };
}