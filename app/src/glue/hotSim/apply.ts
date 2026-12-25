/**
 * Puts the shapes of the glue gun study into a hot-glue map (glue/field.ts GlueField, coded as hotGlueCodec.ts says): the
 * same map the standard view, the 3D view and the ray tracer already read, so all of them show the same glue.
 * PURE (typed arrays only).
 */
import type { GlueField } from '../field';
import { HOT_DR, HOT_HEIGHT_MM, hotDecodeD, hotEncodeD } from '../hotGlueCodec';
import { atFoot } from './meet';
import type { StrokeShape } from './stroke';

/** A shape and where its grid's corner lies in the field (mm). */
export interface PlacedShape { shape: StrokeShape; x: number; y: number }

/**
 * Glue thinner than this (mm) is outside the map's outline: the thin skirt (0.03 to 0.07 mm, under ten of the map's 255 steps
 * of thickness) is left to the photo, which gets the true heights.
 */
const WET = 0.09;
/** The glue runs out to nothing over this distance from its outline (mm): no step at the rim, whatever the cells. */
export const RUN_OUT = 0.45;
/**
 * A photo has the skirt (0.03 to 0.07 mm) in its mesh as far as it lies within OUT_PHOTO mm of the bead's foot: the outline
 * is the live one moved out by that much, and only the last RUN_OUT_PHOTO mm run out (the photo's glue material draws glue
 * thicker than 0.008 mm that lies more than 0.07 mm inside the outline, raytrace/matter/clear.ts).
 */
export const OUT_PHOTO = 0.25;
export const RUN_OUT_PHOTO = 0.12;

/** Height (mm) of a shape at a point of its own grid (mm), between the cells. */
export function shapeAt(s: StrokeShape, x: number, y: number): number {
  const u = x / s.cell - 0.5, v = y / s.cell - 0.5;
  if (u < 0 || v < 0 || u >= s.w - 1 || v >= s.h - 1) return 0;
  const i = Math.floor(u), j = Math.floor(v), k = j * s.w + i, a = u - i, b = v - j, h = s.height;
  return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + s.w] * (1 - a) + h[k + s.w + 1] * a) * b;
}

/**
 * Height (mm) of all the shapes together at a point of the field (mm). Where two beads cross, the second lies on the first
 * and the two melt into one: higher than either and without a crease between them (the cube root of the sum of cubes: the
 * higher one alone where the other is thin).
 */
export function shapesAt(parts: readonly PlacedShape[], x: number, y: number): number {
  let sum = 0;
  for (const p of parts) { const v = shapeAt(p.shape, x - p.x, y - p.y); sum += v * v * v; }
  return Math.cbrt(sum);
}

/**
 * The map's thickness channel holds 2.4 mm at most (hotGlueCodec.ts HOT_HEIGHT_MM); the study's lumps stand up to 3 mm.
 * Up to 2 mm nothing changes; above, the height bends over so that a lump keeps a round top instead of a flat one.
 * (The photo gets the true heights, see PlacedShape in the map's `sim`.)
 */
export const liveHeight = (h: number): number => (h <= 2 ? h : 2 + (HOT_HEIGHT_MM - 2) * (1 - Math.exp(-(h - 2) / (HOT_HEIGHT_MM - 2))));

/** Distance (cells) of every cell to the nearest cell where `on` is true; 3-4 chamfer, far enough for the code's +-1 mm. */
function chamfer(on: Uint8Array, w: number, h: number): Float32Array {
  const d = new Float32Array(w * h), A = 1, B = Math.SQRT2;
  for (let k = 0; k < d.length; k++) d[k] = on[k] ? 0 : 1e6;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      let v = d[k];
      if (i > 0) v = Math.min(v, d[k - 1] + A);
      if (j > 0) { v = Math.min(v, d[k - w] + A); if (i > 0) v = Math.min(v, d[k - w - 1] + B); if (i < w - 1) v = Math.min(v, d[k - w + 1] + B); }
      d[k] = v;
    }
  for (let j = h - 1; j >= 0; j--)
    for (let i = w - 1; i >= 0; i--) {
      const k = j * w + i;
      let v = d[k];
      if (i < w - 1) v = Math.min(v, d[k + 1] + A);
      if (j < h - 1) { v = Math.min(v, d[k + w] + A); if (i < w - 1) v = Math.min(v, d[k + w + 1] + B); if (i > 0) v = Math.min(v, d[k + w - 1] + B); }
      d[k] = v;
    }
  return d;
}

/**
 * Writes the shapes into the field's outline (surf) and thickness (height) channels.
 * `keep`: per cell, more than 0 outside the beads' own bodies. A piece of today's glue that lies wholly out there (a droplet
 * beside the bead, the blob of a thread) stays and the new glue joins it. Everything else in the field is replaced.
 * Returns false (and changes nothing) when the shapes hold no glue.
 */
export function applyHotSim(f: GlueField, parts: readonly PlacedShape[], keep: Float32Array | null, photo = false, outMm = OUT_PHOTO, warp?: (x: number, y: number) => [number, number]): Float32Array | null {
  const n = f.w * f.h, H = new Float32Array(n), wet = new Uint8Array(n), dry = new Uint8Array(n);
  let any = false;
  for (const p of parts) {
    const s = p.shape;
    const i0 = Math.max(0, Math.floor(p.x / f.mm) - 1), i1 = Math.min(f.w - 1, Math.ceil((p.x + s.w * s.cell) / f.mm) + 1);
    const j0 = Math.max(0, Math.floor(p.y / f.mm) - 1), j1 = Math.min(f.h - 1, Math.ceil((p.y + s.h * s.cell) / f.mm) + 1);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        let x = f.X(i), y = f.Y(j);
        const k = j * f.w + i;
        // (only where there is glue near: asking the paper costs time)
        if (warp && (shapeAt(s, x - p.x, y - p.y) > 0 || shapeAt(s, x - p.x + 0.5, y - p.y) > 0 || shapeAt(s, x - p.x - 0.5, y - p.y) > 0 || shapeAt(s, x - p.x, y - p.y + 0.5) > 0 || shapeAt(s, x - p.x, y - p.y - 0.5) > 0)) { const [dx, dy] = warp(x, y), thin = atFoot(shapeAt(s, x - p.x, y - p.y)); x += dx * thin; y += dy * thin; }
        const v = shapeAt(s, x - p.x, y - p.y);
        H[k] += v * v * v;
      }
  }
  for (let k = 0; k < n; k++) H[k] = Math.cbrt(H[k]);
  // (the photo's outline is the live one moved out by OUT_PHOTO, NOT the outline of the thinnest glue: the skirt comes in
  // patches a few mm apart, and its own outline showed as a row of small bumps along the bead)
  const level = WET, runOut = photo ? RUN_OUT_PHOTO : RUN_OUT;
  for (let k = 0; k < n; k++) { wet[k] = H[k] > level ? 1 : 0; dry[k] = 1 - wet[k]; if (wet[k]) any = true; }
  if (!any) return null;
  // signed distance to the outline (mm, + inside), smoothed once so that the outline does not show the cells
  const din = chamfer(dry, f.w, f.h), dout = chamfer(wet, f.w, f.h), D = new Float32Array(n);
  for (let k = 0; k < n; k++) D[k] = (wet[k] ? din[k] - 0.5 : 0.5 - dout[k]) * f.mm;
  // Next to the outline the cells would show as scallops: there the distance is read from the height itself (how far the
  // glue's surface is from the level that counts as its edge, along its slope), which moves smoothly between the cells.
  for (let j = 1; j < f.h - 1; j++)
    for (let i = 1; i < f.w - 1; i++) {
      const k = j * f.w + i;
      if (Math.abs(D[k]) > 1.01 * f.mm) continue;
      const gx = (H[k + 1] - H[k - 1]) / (2 * f.mm), gy = (H[k + f.w] - H[k - f.w]) / (2 * f.mm), g = Math.hypot(gx, gy);
      if (g > 0.05) D[k] = Math.max(-f.mm, Math.min(f.mm, (H[k] - level) / g));
    }
  // (and smoothed three times, about 0.27 mm: no corner sharper than a molten bead can hold)
  let S = D, T = new Float32Array(n);
  for (let pass = 0; pass < 3; pass++) {
    for (let j = 0; j < f.h; j++)
      for (let i = 0; i < f.w; i++) {
        const k = j * f.w + i, l = i > 0 ? k - 1 : k, r = i < f.w - 1 ? k + 1 : k, u = j > 0 ? -f.w : 0, d = j < f.h - 1 ? f.w : 0;
        T[k] = (4 * S[k] + 2 * (S[l] + S[r] + S[k + u] + S[k + d]) + S[l + u] + S[r + u] + S[l + d] + S[r + d]) / 16;
      }
    const was = S; S = T; T = was === D ? new Float32Array(n) : was;
  }
  // (a photo: the outline lies a little outside the thinnest glue, so that the skirt thins out inside the mesh)
  if (photo) for (let k = 0; k < n; k++) S[k] += outMm;
  // today's glue falls into pieces that hang together; a piece that reaches into a bead's own body IS today's bead (however
  // far a shaky hand let it wander) and goes, a piece that lies wholly beside the beads is a droplet or a thread's blob and stays
  let stays: Uint8Array | null = null;
  if (keep) {
    stays = new Uint8Array(n);
    const seen = new Uint8Array(n), stack: number[] = [], piece: number[] = [];
    for (let k0 = 0; k0 < n; k0++) {
      if (seen[k0] || !(f.surf[k0] > 0) || hotDecodeD(f.surf[k0]) <= 0) continue;
      let bead = false;
      piece.length = 0;
      stack.push(k0);
      seen[k0] = 1;
      while (stack.length) {
        const k = stack.pop()!, i = k % f.w;
        piece.push(k);
        if (!(keep[k] > 0)) bead = true;
        for (const m of [i > 0 ? k - 1 : -1, i < f.w - 1 ? k + 1 : -1, k - f.w, k + f.w]) {
          if (m < 0 || m >= n || seen[m] || !(f.surf[m] > 0) || hotDecodeD(f.surf[m]) <= 0) continue;
          seen[m] = 1;
          stack.push(m);
        }
      }
      if (!bead) for (const k of piece) stays[k] = 1;
    }
    // (and its soft rim, one cell round it)
    const grown = stays.slice();
    for (let k = 0; k < n; k++) if (stays[k]) for (const m of [k - 1, k + 1, k - f.w, k + f.w]) if (m >= 0 && m < n) grown[m] = 1;
    stays = grown;
  }
  for (let k = 0; k < n; k++) {
    let d = Math.max(-HOT_DR, Math.min(HOT_DR, S[k]));
    // the run-out: over the last RUN_OUT mm the glue thins to nothing, smoothly
    const q = Math.min(1, Math.max(0, d / runOut));
    let h = liveHeight(H[k]) * q * q * (3 - 2 * q);
    if (stays && stays[k] && keep![k] > 0 && f.surf[k] > 0) {
      d = Math.max(d, hotDecodeD(f.surf[k]));
      h = Math.max(h, f.height[k] * HOT_HEIGHT_MM);
    }
    f.surf[k] = hotEncodeD(d);
    f.height[k] = Math.min(1, Math.max(0, h / HOT_HEIGHT_MM));
    S[k] = d;
  }
  return S;
}

/**
 * Today's threads hang on the new glue: a thread whose start is not at the outline of the glue is moved, as it is, so that
 * it starts just inside the nearest outline (`d`: what applyHotSim returned, mm, + inside). Threads are 'hotstring' stamps of
 * the field, in mm; their first point is where they leave the glue (hotGlue.ts hotStrings).
 */
const SEEN = 0.2;
export function hangThreads(f: GlueField, d: Float32Array): void {
  const IN = 0.1, at = (x: number, y: number): number => {
    const i = Math.round(x / f.mm - 0.5), j = Math.round(y / f.mm - 0.5);
    return i < 0 || j < 0 || i >= f.w || j >= f.h ? -HOT_DR : d[j * f.w + i];
  };
  // glue that is drawn: a cell with glue at least SEEN mm thick within two cells of it (a bead's rim runs out to nothing,
  // so the rim itself is thin; a film that is thin all over is not seen at all)
  const n = f.w * f.h, body = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    if (f.height[k] * HOT_HEIGHT_MM < SEEN) continue;
    const i = k % f.w, j = (k - i) / f.w;
    for (let v = Math.max(0, j - 2); v <= Math.min(f.h - 1, j + 2); v++) for (let u = Math.max(0, i - 2); u <= Math.min(f.w - 1, i + 2); u++) body[v * f.w + u] = 1;
  }
  const seen = (x: number, y: number): boolean => {
    const i = Math.round(x / f.mm - 0.5), j = Math.round(y / f.mm - 0.5);
    return i >= 0 && j >= 0 && i < f.w && j < f.h && body[j * f.w + i] === 1;
  };
  for (const s of f.stamps) {
    if (s.kind !== 'hotstring' || !s.pts.length) continue;
    const [x0, y0] = s.pts[0];
    if (Math.abs(at(x0, y0) - IN) <= 0.12 && seen(x0, y0)) continue;
    // the nearest cell that lies just inside the outline of glue that is drawn (not of a film too thin to be seen)
    let best = Infinity, bx = x0, by = y0;
    for (let j = 0, k = 0; j < f.h; j++)
      for (let i = 0; i < f.w; i++, k++) {
        if (d[k] < 0.02 || d[k] > 0.2 || !body[k]) continue;
        const x = (i + 0.5) * f.mm, y = (j + 0.5) * f.mm, q = (x - x0) ** 2 + (y - y0) ** 2;
        if (q < best) { best = q; bx = x; by = y; }
      }
    if (best === Infinity) continue;
    const dx = bx - x0, dy = by - y0;
    s.pts = s.pts.map(([x, y]) => [x + dx, y + dy] as [number, number]);
  }
}