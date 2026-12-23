/**
 * Puts the shapes of the glue gun study into a hot-glue map (glue/field.ts GlueField, coded as hotGlueCodec.ts says): the
 * same map the standard view, the 3D view and the ray tracer already read, so all of them show the same glue.
 * PURE (typed arrays only).
 */
import type { GlueField } from '../field';
import { HOT_DR, HOT_HEIGHT_MM, hotDecodeD, hotEncodeD } from '../hotGlueCodec';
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

/** Height (mm) of a shape at a point of its own grid (mm), between the cells. */
export function shapeAt(s: StrokeShape, x: number, y: number): number {
  const u = x / s.cell - 0.5, v = y / s.cell - 0.5;
  if (u < 0 || v < 0 || u >= s.w - 1 || v >= s.h - 1) return 0;
  const i = Math.floor(u), j = Math.floor(v), k = j * s.w + i, a = u - i, b = v - j, h = s.height;
  return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + s.w] * (1 - a) + h[k + s.w + 1] * a) * b;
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
export function applyHotSim(f: GlueField, parts: readonly PlacedShape[], keep: Float32Array | null): boolean {
  const n = f.w * f.h, H = new Float32Array(n), wet = new Uint8Array(n), dry = new Uint8Array(n);
  let any = false;
  for (const p of parts) {
    const s = p.shape;
    const i0 = Math.max(0, Math.floor(p.x / f.mm) - 1), i1 = Math.min(f.w - 1, Math.ceil((p.x + s.w * s.cell) / f.mm) + 1);
    const j0 = Math.max(0, Math.floor(p.y / f.mm) - 1), j1 = Math.min(f.h - 1, Math.ceil((p.y + s.h * s.cell) / f.mm) + 1);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const v = shapeAt(s, f.X(i) - p.x, f.Y(j) - p.y), k = j * f.w + i;
        if (v > H[k]) H[k] = v;
      }
  }
  for (let k = 0; k < n; k++) { wet[k] = H[k] > WET ? 1 : 0; dry[k] = 1 - wet[k]; if (wet[k]) any = true; }
  if (!any) return false;
  // signed distance to the outline (mm, + inside), smoothed once so that the outline does not show the cells
  const din = chamfer(dry, f.w, f.h), dout = chamfer(wet, f.w, f.h), D = new Float32Array(n);
  for (let k = 0; k < n; k++) D[k] = (wet[k] ? din[k] - 0.5 : 0.5 - dout[k]) * f.mm;
  const S = new Float32Array(n);
  for (let j = 0; j < f.h; j++)
    for (let i = 0; i < f.w; i++) {
      const k = j * f.w + i, l = i > 0 ? k - 1 : k, r = i < f.w - 1 ? k + 1 : k, u = j > 0 ? -f.w : 0, d = j < f.h - 1 ? f.w : 0;
      S[k] = (4 * D[k] + 2 * (D[l] + D[r] + D[k + u] + D[k + d]) + D[l + u] + D[r + u] + D[l + d] + D[r + d]) / 16;
    }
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
    const q = Math.min(1, Math.max(0, d / RUN_OUT));
    let h = liveHeight(H[k]) * q * q * (3 - 2 * q);
    if (stays && stays[k] && keep![k] > 0 && f.surf[k] > 0) {
      d = Math.max(d, hotDecodeD(f.surf[k]));
      h = Math.max(h, f.height[k] * HOT_HEIGHT_MM);
    }
    f.surf[k] = hotEncodeD(d);
    f.height[k] = Math.min(1, Math.max(0, h / HOT_HEIGHT_MM));
  }
  return true;
}
