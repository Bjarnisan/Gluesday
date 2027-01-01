/**
 * GlueField: a low-resolution (~0.25 mm/cell) float workspace over a piece rect in which the
 * glue generators paint, plus "fine stamps" (fingerprints, hot-glue strings) that are applied
 * at full resolution after upsampling. Coordinates of all painting primitives are in mm,
 * relative to the rect's top-left corner.
 */
import { finish } from '../util/steps';
import { footMm, STEP_MM } from './strings/thread';
import type { Ring } from '../build/types';
import { rasterizeRings, signedDistanceSteps } from './sdf';
import { clamp01, fbm2, noise2 } from './noise';
import { HOT_STR_TEXELS } from './hotGlueCodec';

export type Channel = 'under' | 'surf' | 'height' | 'glit';

export interface FingerprintStamp {
  kind: 'fingerprint';
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  angle: number;
  strength: number;
  seed: number;
}

export interface StringStamp {
  kind: 'string';
  /** Polyline in mm. */
  pts: [number, number][];
  widthMm: number;
  surf: number;
  height: number;
}

/**
 * Small elliptical blob (crumb, pellet, droplet) drawn at full resolution so sub-mm features stay
 * crisp whatever the cell size. Dome height profile into B, coverage into G (and A when glit > 0).
 */
export interface BlobStamp {
  kind: 'blob';
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  angle: number;
  /** Peak height (0..1, B channel). */
  h: number;
  surf: number;
  glit: number;
  /** Relative outline irregularity. */
  irr: number;
  seed: number;
}

/**
 * Hot-glue string ("angel hair"): thin polyline written into A as a distance code, A = 1 - d /
 * HOT_STR_TEXELS with d the distance to the line in texels (1 on the line; the GT == 6 shader decodes it),
 * so the thin line keeps a smooth, anti-aliased edge at any zoom. widthMm is only a hint (the shader
 * draws the hair at least about one pixel wide).
 */
export interface HotStringStamp {
  kind: 'hotstring';
  /** Polyline in mm. */
  pts: [number, number][];
  /** Nominal hair width in mm (0.04-0.1; the shader draws at least ~1 px). */
  widthMm: number;
  /** As the melt drew it out (HotStringPath.thread). */
  thread?: import('./hotStringMap').HotStringPath['thread'];
}

export type FineStamp = FingerprintStamp | StringStamp | BlobStamp | HotStringStamp;

export interface FieldOptions {
  /** Full-resolution size (px). */
  width: number;
  height: number;
  pxPerMm: number;
  /** Max cells (performance budget). */
  maxCells?: number;
  /** Desired cell size in mm (default 0.25). */
  cellMm?: number;
}

export class GlueField {
  readonly fullW: number;
  readonly fullH: number;
  readonly pxPerMm: number;
  /** Full-res px per cell. */
  readonly cell: number;
  /** mm per cell. */
  readonly mm: number;
  readonly w: number;
  readonly h: number;
  /** Rect size in mm. */
  readonly widthMm: number;
  readonly heightMm: number;
  inside: Uint8Array;
  /** Signed distance to the cut edge in mm (+ inside). */
  sd: Float32Array;
  nearestInside: Int32Array;
  /** The cut rings in mm relative to the rect's top-left corner (set by setShape; hot glue measures exact edge distances on them). */
  ringsMm: [number, number][][] = [];
  readonly under: Float32Array;
  readonly surf: Float32Array;
  readonly height: Float32Array;
  readonly glit: Float32Array;
  readonly stamps: FineStamp[] = [];
  /** Inside-shape statistics (mm). */
  area = 0;
  cx = 0;
  cy = 0;
  /** Principal axis angle (radians) of the shape. */
  axis = 0;
  minX = 0;
  minY = 0;
  maxX = 0;
  maxY = 0;
  maxInsideSd = 0;

  constructor(o: FieldOptions) {
    this.fullW = o.width;
    this.fullH = o.height;
    this.pxPerMm = o.pxPerMm;
    const want = Math.max(1, (o.cellMm ?? 0.25) * o.pxPerMm);
    const budget = o.maxCells ?? 700_000;
    const minCell = Math.sqrt((o.width * o.height) / budget);
    this.cell = Math.max(1, want, minCell);
    this.mm = this.cell / o.pxPerMm;
    this.w = Math.max(1, Math.ceil(o.width / this.cell));
    this.h = Math.max(1, Math.ceil(o.height / this.cell));
    this.widthMm = o.width / o.pxPerMm;
    this.heightMm = o.height / o.pxPerMm;
    const n = this.w * this.h;
    this.inside = new Uint8Array(n);
    this.sd = new Float32Array(n);
    this.nearestInside = new Int32Array(n);
    this.under = new Float32Array(n);
    this.surf = new Float32Array(n);
    this.height = new Float32Array(n);
    this.glit = new Float32Array(n);
  }

  /** Rasterise the cut rings (given in ring coords whose rect origin is (ox, oy) px). */
  setShape(rings: Ring[], ox: number, oy: number): void {
    finish(this.setShapeSteps(rings, ox, oy));
  }
  /** setShape() in small parts. */
  *setShapeSteps(rings: Ring[], ox: number, oy: number): Generator<void, void> {
    this.ringsMm = rings.filter((r) => r.length >= 3).map((r) => r.map(([x, y]) => [(x - ox) / this.pxPerMm, (y - oy) / this.pxPerMm] as [number, number]));
    this.inside = rasterizeRings(rings, ox, oy, this.cell, this.w, this.h);
    yield;
    const { sd, nearestInside } = yield* signedDistanceSteps(this.inside, this.w, this.h);
    for (let i = 0; i < sd.length; i++) sd[i] *= this.mm;
    this.sd = sd;
    this.nearestInside = nearestInside;
    // statistics
    let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, maxSd = 0;
    for (let j = 0; j < this.h; j++) {
      const y = this.Y(j);
      for (let i = 0; i < this.w; i++) {
        const k = j * this.w + i;
        if (!this.inside[k]) continue;
        const x = this.X(i);
        n++;
        sx += x;
        sy += y;
        sxx += x * x;
        syy += y * y;
        sxy += x * y;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (sd[k] > maxSd) maxSd = sd[k];
      }
    }
    this.area = n * this.mm * this.mm;
    if (n) {
      this.cx = sx / n;
      this.cy = sy / n;
      const cxx = sxx / n - this.cx * this.cx;
      const cyy = syy / n - this.cy * this.cy;
      const cxy = sxy / n - this.cx * this.cy;
      this.axis = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
      this.minX = minX;
      this.minY = minY;
      this.maxX = maxX;
      this.maxY = maxY;
    }
    this.maxInsideSd = maxSd;
  }

  /** Cell centre in mm. */
  X(i: number): number {
    return (i + 0.5) * this.mm;
  }
  Y(j: number): number {
    return (j + 0.5) * this.mm;
  }

  ch(c: Channel): Float32Array {
    return this[c];
  }

  /** Bilinear sample of the signed distance (mm) at a mm position. */
  sdAt(x: number, y: number): number {
    const fx = x / this.mm - 0.5;
    const fy = y / this.mm - 0.5;
    const i0 = Math.max(0, Math.min(this.w - 1, Math.floor(fx)));
    const j0 = Math.max(0, Math.min(this.h - 1, Math.floor(fy)));
    const i1 = Math.min(this.w - 1, i0 + 1);
    const j1 = Math.min(this.h - 1, j0 + 1);
    const tx = Math.max(0, Math.min(1, fx - i0));
    const ty = Math.max(0, Math.min(1, fy - j0));
    const s = this.sd;
    const a = s[j0 * this.w + i0] + (s[j0 * this.w + i1] - s[j0 * this.w + i0]) * tx;
    const b = s[j1 * this.w + i0] + (s[j1 * this.w + i1] - s[j1 * this.w + i0]) * tx;
    return a + (b - a) * ty;
  }

  /** Iterate cells whose centres fall inside the mm box. */
  box(x0: number, y0: number, x1: number, y1: number, fn: (k: number, x: number, y: number) => void): void {
    const i0 = Math.max(0, Math.floor(x0 / this.mm - 0.5));
    const i1 = Math.min(this.w - 1, Math.ceil(x1 / this.mm - 0.5));
    const j0 = Math.max(0, Math.floor(y0 / this.mm - 0.5));
    const j1 = Math.min(this.h - 1, Math.ceil(y1 / this.mm - 0.5));
    for (let j = j0; j <= j1; j++) {
      const y = this.Y(j);
      for (let i = i0; i <= i1; i++) fn(j * this.w + i, this.X(i), y);
    }
  }

  /** Iterate all cells. */
  all(fn: (k: number, x: number, y: number) => void): void {
    for (let j = 0; j < this.h; j++) {
      const y = this.Y(j);
      for (let i = 0; i < this.w; i++) fn(j * this.w + i, this.X(i), y);
    }
  }

  /**
   * Soft irregular disc. value at centre = v, edge softness `soft` mm; irregular outline via noise
   * (irr = relative radius variation). mode 'max' or 'add'.
   */
  disc(c: Channel, cx: number, cy: number, r: number, v: number, soft = 0.3, irr = 0, seed = 0, mode: 'max' | 'add' = 'max'): void {
    const a = this.ch(c);
    const R = r * (1 + irr) + soft;
    this.box(cx - R, cy - R, cx + R, cy + R, (k, x, y) => {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      let rr = r;
      if (irr > 0) {
        const ang = Math.atan2(dy, dx);
        rr = r * (1 + irr * (noise2(Math.cos(ang) * 1.7 + 5, Math.sin(ang) * 1.7 + 5, seed) * 2 - 1));
      }
      const t = clamp01((rr - d) / soft + 0.5);
      if (t <= 0) return;
      const val = v * t * t * (3 - 2 * t);
      if (mode === 'max') {
        if (val > a[k]) a[k] = val;
      } else a[k] += val;
    });
  }

  /** Elliptical dome (height profile sqrt(1 - r^2)) written with max into `height`, coverage into `surf`. */
  dome(cx: number, cy: number, rx: number, ry: number, ang: number, h: number, surf = 1, glit = 0, irr = 0, seed = 0): void {
    const R = Math.max(rx, ry) * (1 + irr) + this.mm;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    this.box(cx - R, cy - R, cx + R, cy + R, (k, x, y) => {
      const dx = x - cx;
      const dy = y - cy;
      const u = (dx * ca + dy * sa) / rx;
      const v = (-dx * sa + dy * ca) / ry;
      let d2 = u * u + v * v;
      if (irr > 0) {
        const ang2 = Math.atan2(v, u);
        const f = 1 + irr * (noise2(Math.cos(ang2) * 1.5 + 3, Math.sin(ang2) * 1.5 + 3, seed) * 2 - 1);
        d2 /= f * f;
      }
      const edge = this.mm / Math.min(rx, ry);
      if (d2 >= (1 + edge) * (1 + edge)) return;
      const prof = Math.sqrt(Math.max(0, 1 - Math.min(1, d2)));
      const cov = clamp01((1 + edge - Math.sqrt(d2)) / (2 * edge));
      if (h * prof > this.height[k]) this.height[k] = h * prof;
      if (surf * cov > this.surf[k]) this.surf[k] = surf * cov;
      if (glit * cov > this.glit[k]) this.glit[k] = glit * cov;
    });
  }

  /** Capsule (segment with radius) written with max; `prof` 'flat' or 'round' (dome profile into height). */
  capsule(ax: number, ay: number, bx: number, by: number, r: number, opts: { surf?: number; height?: number; glit?: number; under?: number; soft?: number }): void {
    const soft = opts.soft ?? Math.max(this.mm, r * 0.25);
    const R = r + soft;
    const x0 = Math.min(ax, bx) - R, x1 = Math.max(ax, bx) + R;
    const y0 = Math.min(ay, by) - R, y1 = Math.max(ay, by) + R;
    const vx = bx - ax, vy = by - ay;
    const L2 = vx * vx + vy * vy || 1e-9;
    this.box(x0, y0, x1, y1, (k, x, y) => {
      let t = ((x - ax) * vx + (y - ay) * vy) / L2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = x - (ax + vx * t);
      const dy = y - (ay + vy * t);
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d >= R) return;
      const cov = clamp01((r - d) / soft + 0.5);
      const prof = Math.sqrt(Math.max(0, 1 - (d / r) * (d / r)));
      if (opts.surf !== undefined && opts.surf * cov > this.surf[k]) this.surf[k] = opts.surf * cov;
      if (opts.under !== undefined && opts.under * cov > this.under[k]) this.under[k] = opts.under * cov;
      if (opts.glit !== undefined && opts.glit * cov > this.glit[k]) this.glit[k] = opts.glit * cov;
      if (opts.height !== undefined && opts.height * prof > this.height[k]) this.height[k] = opts.height * prof;
    });
  }

  /** Zero `surf`, `height`, `glit` near the rect border so nothing ends in a hard rectangular cut. */
  fadeBorder(mm = 2.5): void {
    for (let j = 0; j < this.h; j++) {
      const y = this.Y(j);
      const dy = Math.min(y, this.heightMm - y);
      for (let i = 0; i < this.w; i++) {
        const x = this.X(i);
        const d = Math.min(dy, x, this.widthMm - x);
        if (d >= mm) continue;
        const t = clamp01((d - this.mm) / (mm - this.mm));
        const f = t * t * (3 - 2 * t);
        const k = j * this.w + i;
        this.surf[k] *= f;
        this.height[k] *= f;
        this.glit[k] *= f;
      }
    }
  }

  /**
   * Upsample to full resolution RGBA8: R=under, G=surf, B=height, A=glit. Returns null when empty.
   * `under` is forced to 0 outside the shape (within one cell) and `surf` is kept as painted.
   *
   * Bilinear, span by span: every run of output pixels between two cell centres shares its two
   * end values, so constant runs (most of a big piece's inside: R = 1) are a single fill() and the
   * rest is 4 multiply-adds + one packed 32-bit store per pixel (~4x faster than per-byte writes).
   */
  toRGBA(): Uint8ClampedArray | null {
    const { w, h, fullW, fullH, cell } = this;
    const chans = [this.under, this.surf, this.height, this.glit];
    let any = false;
    for (const c of chans) {
      for (let i = 0; i < c.length; i++) {
        if (c[i] > 0.002) {
          any = true;
          break;
        }
      }
      if (any) break;
    }
    if (!any && !this.stamps.length) return null;
    const out = new Uint8ClampedArray(fullW * fullH * 4);
    if (any) {
      // interleave + quantise low-res to 0..255 floats
      const lo = new Float32Array(w * h * 4);
      for (let k = 0; k < w * h; k++) {
        lo[k * 4] = clamp01(this.under[k]) * 255;
        lo[k * 4 + 1] = clamp01(this.surf[k]) * 255;
        lo[k * 4 + 2] = clamp01(this.height[k]) * 255;
        lo[k * 4 + 3] = clamp01(this.glit[k]) * 255;
      }
      upsampleBilinear(lo, w, h, cell, out, fullW, fullH);
    }
    this.applyStamps(out, fullW, fullH, this.pxPerMm);
    return out;
  }

  private applyStamps(out: Uint8ClampedArray, W: number, H: number, ppm: number): void {
    for (const s of this.stamps) {
      if (s.kind === 'fingerprint') applyFingerprint(out, W, H, ppm, s);
      else if (s.kind === 'string') applyString(out, W, H, ppm, s);
      else if (s.kind === 'hotstring') applyHotString(out, W, H, ppm, s);
      else applyBlob(out, W, H, ppm, s, this.area > 0 ? (x, y) => this.sdAt(x, y) : null);
    }
  }

  /**
   * Smooth low-frequency fbm2(x * freq, y * freq) per cell (mm coordinates), evaluated on a coarse
   * lattice and bilinearly interpolated. For noise whose finest octave is much coarser than a cell
   * (glue patch outlines, spray density, film bands) this is visually identical to evaluating fbm2
   * per cell and 10-50x cheaper.
   */
  lowNoise(freq: number, seed: number, octaves = 3): Float32Array {
    // lattice step: ~1/4 of the finest octave's period, never finer than a cell, at most 2 mm
    const finest = freq * Math.pow(2.03, octaves - 1);
    const step = Math.max(this.mm, Math.min(2, 0.25 / Math.max(finest, 1e-6)));
    const lw = Math.ceil(this.widthMm / step) + 2;
    const lh = Math.ceil(this.heightMm / step) + 2;
    const lat = new Float32Array(lw * lh);
    for (let j = 0; j < lh; j++) for (let i = 0; i < lw; i++) lat[j * lw + i] = fbm2(i * step * freq, j * step * freq, seed, octaves);
    const out = new Float32Array(this.w * this.h);
    const inv = this.mm / step;
    for (let j = 0; j < this.h; j++) {
      const fy = (j + 0.5) * inv;
      const j0 = Math.min(lh - 2, Math.floor(fy));
      const ty = fy - j0;
      const r0 = j0 * lw, r1 = r0 + lw;
      const o = j * this.w;
      for (let i = 0; i < this.w; i++) {
        const fx = (i + 0.5) * inv;
        const i0 = Math.min(lw - 2, Math.floor(fx));
        const tx = fx - i0;
        const a = lat[r0 + i0] + (lat[r0 + i0 + 1] - lat[r0 + i0]) * tx;
        const b = lat[r1 + i0] + (lat[r1 + i0 + 1] - lat[r1 + i0]) * tx;
        out[o + i] = a + (b - a) * ty;
      }
    }
    return out;
  }

  /** Low-resolution RGBA8 (one texel per cell), stamps applied at cell resolution. */
  toRGBALow(): Uint8ClampedArray {
    const n = this.w * this.h;
    const out = new Uint8ClampedArray(n * 4);
    for (let k = 0; k < n; k++) {
      out[k * 4] = clamp01(this.under[k]) * 255;
      out[k * 4 + 1] = clamp01(this.surf[k]) * 255;
      out[k * 4 + 2] = clamp01(this.height[k]) * 255;
      out[k * 4 + 3] = clamp01(this.glit[k]) * 255;
    }
    this.applyStamps(out, this.w, this.h, 1 / this.mm);
    return out;
  }

  /** No paper shape (free glue strokes): everything is "outside". */
  setNoShape(): void {
    this.inside.fill(0);
    this.sd.fill(-1e6);
    this.nearestInside.fill(-1);
    this.area = 0;
  }
}

const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

/**
 * Bilinear upsample of an interleaved 4-channel float image (values 0..255, w x h cells of `cell`
 * output px, cell centres at (i + 0.5) * cell) into RGBA8 `out` (fullW x fullH, zero-initialised).
 */
export function upsampleBilinear(lo: Float32Array, w: number, h: number, cell: number, out: Uint8ClampedArray, fullW: number, fullH: number): void {
  if (!LITTLE_ENDIAN) {
    upsampleBytes(lo, w, h, cell, out, fullW, fullH);
    return;
  }
  const o32 = new Uint32Array(out.buffer, out.byteOffset, fullW * fullH);
  // spans of output x sharing the same pair of cells: [spanX[s], spanX[s + 1]) uses cells (spanA, spanB);
  // per-pixel horizontal weight tw[x] in 0..256
  const spanX: number[] = [];
  const spanA: number[] = [];
  const spanB: number[] = [];
  const tw = new Int32Array(fullW);
  const inv = 1 / cell;
  let x = 0;
  while (x < fullW) {
    const i0 = Math.floor((x + 0.5) * inv - 0.5);
    let a: number, b: number, end: number;
    if (i0 < 0) {
      a = b = 0;
      end = Math.ceil(0.5 * cell - 0.5); // first x whose fx >= 0
    } else if (i0 >= w - 1) {
      a = b = w - 1;
      end = fullW;
    } else {
      a = i0;
      b = i0 + 1;
      end = Math.ceil((i0 + 1.5) * cell - 0.5); // first x with fx >= i0 + 1
    }
    end = Math.min(fullW, Math.max(x + 1, end));
    for (let px = x; px < end; px++) tw[px] = a === b ? 0 : Math.max(0, Math.min(256, Math.round(((px + 0.5) * inv - 0.5 - a) * 256)));
    spanX.push(x);
    spanA.push(a);
    spanB.push(b);
    x = end;
  }
  spanX.push(fullW);
  const nS = spanA.length;
  // one low-res row, vertically interpolated and packed RGBA8 (little endian: R lowest byte)
  const rowP = new Uint32Array(w);
  const W4 = w * 4;
  for (let y = 0; y < fullH; y++) {
    const fy = (y + 0.5) * inv - 0.5;
    let j0 = Math.floor(fy);
    let ty = fy - j0;
    if (j0 < 0) { j0 = 0; ty = 0; }
    if (j0 >= h - 1) { j0 = h - 1; ty = 0; }
    const j1 = Math.min(h - 1, j0 + 1);
    const b0 = j0 * W4;
    const b1 = j1 * W4;
    let rowAny = 0;
    for (let i = 0, k = 0; i < w; i++, k += 4) {
      const r = lo[b0 + k] + (lo[b1 + k] - lo[b0 + k]) * ty + 0.5;
      const g = lo[b0 + k + 1] + (lo[b1 + k + 1] - lo[b0 + k + 1]) * ty + 0.5;
      const c = lo[b0 + k + 2] + (lo[b1 + k + 2] - lo[b0 + k + 2]) * ty + 0.5;
      const q = lo[b0 + k + 3] + (lo[b1 + k + 3] - lo[b0 + k + 3]) * ty + 0.5;
      const v = (r | 0) | ((g | 0) << 8) | ((c | 0) << 16) | ((q | 0) << 24);
      rowP[i] = v;
      rowAny |= v;
    }
    if (!rowAny) continue;
    const base = y * fullW;
    let s = 0;
    while (s < nS) {
      const pa = rowP[spanA[s]], pb = rowP[spanB[s]];
      if (pa === pb) {
        // run of constant spans (empty card, or a uniformly glued inside): one fill
        let e = s + 1;
        while (e < nS && rowP[spanB[e]] === pa && rowP[spanA[e]] === pa) e++;
        if (pa !== 0) {
          const xs = base + spanX[s], xe = base + spanX[e];
          if (xe - xs > 32) o32.fill(pa, xs, xe);
          else for (let o = xs; o < xe; o++) o32[o] = pa;
        }
        s = e;
        continue;
      }
      // SWAR lerp: two 8-bit lanes per 32-bit word, 8-bit weights
      const arb = pa & 0xff00ff, aag = (pa >>> 8) & 0xff00ff;
      const brb = pb & 0xff00ff, bag = (pb >>> 8) & 0xff00ff;
      const x0 = spanX[s], x1 = spanX[s + 1];
      for (let px = x0, o = base + x0; px < x1; px++, o++) {
        const t = tw[px], u = 256 - t;
        o32[o] = (((arb * u + brb * t + 0x800080) >>> 8) & 0xff00ff) | ((aag * u + bag * t + 0x800080) & 0xff00ff00);
      }
      s++;
    }
  }
}

/** Endian-neutral fallback of upsampleBilinear. */
function upsampleBytes(lo: Float32Array, w: number, h: number, cell: number, out: Uint8ClampedArray, fullW: number, fullH: number): void {
  for (let y = 0; y < fullH; y++) {
    let fy = (y + 0.5) / cell - 0.5;
    fy = Math.max(0, Math.min(h - 1, fy));
    const j0 = Math.min(h - 1, Math.floor(fy)), j1 = Math.min(h - 1, j0 + 1), ty = fy - j0;
    for (let x = 0; x < fullW; x++) {
      let fx = (x + 0.5) / cell - 0.5;
      fx = Math.max(0, Math.min(w - 1, fx));
      const i0 = Math.min(w - 1, Math.floor(fx)), i1 = Math.min(w - 1, i0 + 1), tx = fx - i0;
      for (let c = 0; c < 4; c++) {
        const a = lo[(j0 * w + i0) * 4 + c] + (lo[(j0 * w + i1) * 4 + c] - lo[(j0 * w + i0) * 4 + c]) * tx;
        const b = lo[(j1 * w + i0) * 4 + c] + (lo[(j1 * w + i1) * 4 + c] - lo[(j1 * w + i0) * 4 + c]) * tx;
        out[(y * fullW + x) * 4 + c] = a + (b - a) * ty;
      }
    }
  }
}

/** Fingerprint: elliptical whorl/loop ridges (~0.45 mm pitch) printed in glue film (G), partial. */
function applyFingerprint(out: Uint8ClampedArray, W: number, H: number, ppm: number, s: FingerprintStamp): void {
  const R = Math.max(s.rx, s.ry) * 1.1;
  const x0 = Math.max(0, Math.floor((s.cx - R) * ppm));
  const x1 = Math.min(W - 1, Math.ceil((s.cx + R) * ppm));
  const y0 = Math.max(0, Math.floor((s.cy - R) * ppm));
  const y1 = Math.min(H - 1, Math.ceil((s.cy + R) * ppm));
  const ca = Math.cos(s.angle);
  const sa = Math.sin(s.angle);
  const pitch = 0.46;
  // AA: fade ridges when a ridge period is < 3 px
  const ridgeVis = clamp01((pitch * ppm - 2) / 2);
  for (let y = y0; y <= y1; y++) {
    const my = (y + 0.5) / ppm;
    for (let x = x0; x <= x1; x++) {
      const mx = (x + 0.5) / ppm;
      const dx = mx - s.cx;
      const dy = my - s.cy;
      const u = (dx * ca + dy * sa) / s.rx;
      const v = (-dx * sa + dy * ca) / s.ry;
      const r2 = u * u + v * v;
      if (r2 >= 1) continue;
      // ridge coordinate: distance-like value of a loop pattern (core offset downwards)
      const ru = u * s.rx;
      const rv = (v + 0.25) * s.ry;
      const core = Math.sqrt(ru * ru * 1.15 + rv * rv * 0.85) + 0.35 * Math.atan2(rv, ru) / Math.PI;
      const warp = (noise2(mx * 0.6, my * 0.6, s.seed) - 0.5) * 0.5;
      const ridge = 0.5 + 0.5 * Math.cos(((core + warp) / pitch) * Math.PI * 2);
      const env = (1 - r2) * (1 - r2);
      // partial print: pressure varies, broken ridges
      const press = clamp01((noise2(mx * 0.35, my * 0.35, s.seed + 7) - 0.3) * 2.2);
      const broken = noise2(mx * 2.2, my * 2.2, s.seed + 13) > 0.25 ? 1 : 0.35;
      const val = s.strength * env * press * (ridgeVis * ridge * broken + (1 - ridgeVis) * 0.5);
      const o = (y * W + x) * 4;
      const add = val * 255;
      out[o + 1] = Math.max(out[o + 1], add);
      // a hint of height so ridges catch the light
      out[o + 2] = Math.max(out[o + 2], add * 0.08);
    }
  }
}

/**
 * Full-resolution elliptical dome (BlobStamp). Pixels more than 0.3 mm under the paper are skipped
 * (visible glue lives outside the piece), when an sd sampler is given.
 */
function applyBlob(out: Uint8ClampedArray, W: number, H: number, ppm: number, s: BlobStamp, sdAt: ((x: number, y: number) => number) | null): void {
  const NT = 32;
  const tab = new Float32Array(NT + 1);
  for (let i = 0; i <= NT; i++) {
    const a = (i / NT) * 2 * Math.PI - Math.PI;
    tab[i] = 1 + s.irr * (noise2(Math.cos(a) * 1.5 + 3, Math.sin(a) * 1.5 + 3, s.seed) * 2 - 1);
  }
  const ca = Math.cos(s.angle), sa = Math.sin(s.angle);
  const rx = s.rx * ppm, ry = s.ry * ppm;
  const cx = s.cx * ppm, cy = s.cy * ppm;
  const R = Math.max(rx, ry) * (1 + s.irr) + 1.5;
  const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(W - 1, Math.ceil(cx + R));
  const y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(H - 1, Math.ceil(cy + R));
  // AA band ~0.8 px in normalised radius units
  const edge = 0.8 / Math.max(0.5, Math.min(rx, ry));
  const kA = NT / (2 * Math.PI);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const u = (dx * ca + dy * sa) / rx;
      const v = (-dx * sa + dy * ca) / ry;
      let d2 = u * u + v * v;
      if (d2 > (1 + s.irr + edge) ** 2) continue;
      if (s.irr > 0) {
        const t = (Math.atan2(v, u) + Math.PI) * kA;
        const ti = Math.min(NT - 1, t | 0);
        const f = tab[ti] + (tab[ti + 1] - tab[ti]) * (t - ti);
        d2 /= f * f;
      }
      if (d2 >= (1 + edge) * (1 + edge)) continue;
      if (sdAt && sdAt((x + 0.5) / ppm, (y + 0.5) / ppm) > 0.3) continue;
      const d = Math.sqrt(d2);
      const cov = clamp01((1 + edge - d) / (2 * edge));
      const prof = Math.sqrt(Math.max(0, 1 - Math.min(1, d2)));
      const o = (y * W + x) * 4;
      const g = s.surf * cov * 255, b = s.h * prof * 255, a = s.glit * cov * 255;
      if (g > out[o + 1]) out[o + 1] = g;
      if (b > out[o + 2]) out[o + 2] = b;
      if (a > out[o + 3]) out[o + 3] = a;
    }
  }
}

/** So much wider than a hair is a drawn thread at most (HotStringStamp.thread), to each side, mm. */
const FOOT_MM = 0.16;
/** Hot-glue string: A = 1 - d / HOT_STR_R (distance code to the line, 1 on the line, see HotStringStamp), max-blended. */
function applyHotString(out: Uint8ClampedArray, W: number, H: number, ppm: number, s: HotStringStamp): void {
  // the range is in texels (here: px of `out`), as in the shader (hotGlueShader.ts), so coarse maps keep a continuous ramp
  const R = HOT_STR_TEXELS / ppm;
  const th = s.thread?.r, reach = HOT_STR_TEXELS + 1 + (th ? FOOT_MM * ppm : 0);
  const inv = 1 / R;
  for (let k = 0; k + 1 < s.pts.length; k++) {
    const ax = s.pts[k][0] * ppm, ay = s.pts[k][1] * ppm;
    const bx = s.pts[k + 1][0] * ppm, by = s.pts[k + 1][1] * ppm;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - reach));
    const x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + reach));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - reach));
    const y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by) + reach));
    const vx = bx - ax, vy = by - ay;
    const L2 = vx * vx + vy * vy || 1e-9;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        let t = ((px - ax) * vx + (py - ay) * vy) / L2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = px - (ax + vx * t), dy = py - (ay + vy * t);
        // (as thick as the melt left it: it is as near as its line all over its width; seen from above its foot swells out of the glue, it has no blunt end there)
        const wide = th ? Math.min(FOOT_MM, 0.8 * footMm((k + t) * STEP_MM)) * Math.min(1, (k + t) / 2) : 0;
        const d = Math.max(0, Math.sqrt(dx * dx + dy * dy) / ppm - wide);
        const v = 1 - d * inv;
        if (v <= 0) continue;
        const q = v * 255;
        const o = (y * W + x) * 4 + 3;
        if (q > out[o]) out[o] = q;
      }
    }
  }
}

/** Thin AA polyline (hot-glue strings): G = surf, B = height (round profile). */
function applyString(out: Uint8ClampedArray, W: number, H: number, ppm: number, s: StringStamp): void {
  const r = Math.max(0.5 / ppm, (s.widthMm * 0.5));
  const rPx = r * ppm;
  // AA width at least ~0.7px: thinner strings fade instead of aliasing
  const effR = Math.max(rPx, 0.7);
  const vis = Math.min(1, rPx / 0.7);
  for (let k = 0; k + 1 < s.pts.length; k++) {
    const ax = s.pts[k][0] * ppm, ay = s.pts[k][1] * ppm;
    const bx = s.pts[k + 1][0] * ppm, by = s.pts[k + 1][1] * ppm;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - effR - 1));
    const x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + effR + 1));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - effR - 1));
    const y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by) + effR + 1));
    const vx = bx - ax, vy = by - ay;
    const L2 = vx * vx + vy * vy || 1e-9;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        let t = ((px - ax) * vx + (py - ay) * vy) / L2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = px - (ax + vx * t);
        const dy = py - (ay + vy * t);
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > effR + 0.5) continue;
        const cov = clamp01(effR + 0.5 - d) * vis;
        const prof = Math.sqrt(Math.max(0, 1 - (d / (effR + 0.5)) ** 2));
        const o = (y * W + x) * 4;
        out[o + 1] = Math.max(out[o + 1], s.surf * cov * 255);
        out[o + 2] = Math.max(out[o + 2], s.height * prof * cov * 255);
      }
    }
  }
}
