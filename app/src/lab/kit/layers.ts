/**
 * The four maps a lab film draws each frame, all the size of the film and all in millimetres from the frame's centre:
 * - alb: the colour of what is seen (sRGB),
 * - hgt: how high its top lies above the desk, 0..hmax mm in red, and where its underside is in green (0: it stands on the
 *   desk; a leaf or a falling card floats, and the lamp shines under it),
 * - det: fine relief that moves with a thing (fibres, brush marks, domes), 128 is flat, +-detail mm at 0 and 255,
 * - mat: what it is made of, 0 matte paper, ~0.45 wet or glossy, 1 gold leaf.
 * relief.ts lights them. A paint names only the maps it changes; the others keep what lies below.
 */
export type Style = string | CanvasGradient | CanvasPattern;
export type Ctx = OffscreenCanvasRenderingContext2D;
export type Channel = 'alb' | 'hgt' | 'det' | 'mat';
export const CHANNELS: readonly Channel[] = ['alb', 'hgt', 'det', 'mat'];

export interface Paint {
  alb?: Style;
  /** Height of the top in mm (or a style already in the height scale, red top and green underside). */
  hgt?: number | Style;
  /** Height of the underside in mm, when the thing floats (default 0: solid down to the desk). */
  floor?: number;
  /** -1..1 of the detail range, or a grey style. */
  det?: number | Style;
  mat?: number;
  /** globalAlpha for every map this paint touches. */
  alpha?: number;
  /** globalAlpha for the colour only (ink that stains without changing the relief). */
  albAlpha?: number;
}

export const grey = (v01: number): string => {
  const g = Math.round(Math.max(0, Math.min(1, v01)) * 255);
  return `rgb(${g},${g},${g})`;
};

export class Layers {
  readonly canvas: Record<Channel, OffscreenCanvas>;
  readonly c: Record<Channel, Ctx>;
  constructor(
    readonly width: number,
    readonly height: number,
    readonly pxPerMm: number,
    readonly hmaxMm: number,
  ) {
    const make = (): [OffscreenCanvas, Ctx] => {
      const cv = new OffscreenCanvas(width, height);
      const ctx = cv.getContext('2d', { willReadFrequently: false }) as Ctx | null;
      if (!ctx) throw new Error('no 2d canvas');
      return [cv, ctx];
    };
    const [a, ac] = make(), [h, hc] = make(), [d, dc] = make(), [m, mc] = make();
    this.canvas = { alb: a, hgt: h, det: d, mat: m };
    this.c = { alb: ac, hgt: hc, det: dc, mat: mc };
    this.reset();
  }
  /** Identity is the frame's centre, x right and y down, in mm. */
  reset(): void {
    for (const ch of CHANNELS) {
      const ctx = this.c[ch];
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.setTransform(this.pxPerMm, 0, 0, this.pxPerMm, this.width / 2, this.height / 2);
    }
  }
  /** Colour of a height in mm (red), with its underside (green). */
  h(mm: number, floorMm = 0): string {
    const v = (x: number) => Math.round(Math.max(0, Math.min(1, x / this.hmaxMm)) * 255);
    return `rgb(${v(mm)},${v(Math.min(floorMm, mm))},0)`;
  }
  each(fn: (ctx: Ctx, ch: Channel) => void): void {
    for (const ch of CHANNELS) fn(this.c[ch], ch);
  }
  save(): void {
    this.each((c) => c.save());
  }
  restore(): void {
    this.each((c) => c.restore());
  }
  translate(x: number, y: number): void {
    this.each((c) => c.translate(x, y));
  }
  rotate(a: number): void {
    this.each((c) => c.rotate(a));
  }
  scale(s: number): void {
    this.each((c) => c.scale(s, s));
  }
  clip(p: Path2D): void {
    this.each((c) => c.clip(p));
  }
  /** Copies another set of maps of the same size over these (a still background drawn once). */
  copy(from: Layers): void {
    this.each((c, ch) => {
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      c.globalCompositeOperation = 'copy';
      c.drawImage(from.canvas[ch], 0, 0);
      c.restore();
    });
  }
  private styleOf(ch: Channel, p: Paint): Style | null {
    switch (ch) {
      case 'alb':
        return p.alb ?? null;
      case 'hgt':
        return p.hgt === undefined ? null : typeof p.hgt === 'number' ? this.h(p.hgt, p.floor) : p.hgt;
      case 'det':
        return p.det === undefined ? null : typeof p.det === 'number' ? grey(0.5 + 0.5 * p.det) : p.det;
      case 'mat':
        return p.mat === undefined ? null : grey(p.mat);
    }
  }
  private paint(p: Paint, draw: (c: Ctx, s: Style) => void): void {
    this.each((c, ch) => {
      const s = this.styleOf(ch, p);
      if (s === null) return;
      const a = ch === 'alb' && p.albAlpha !== undefined ? p.albAlpha : (p.alpha ?? 1);
      if (a <= 0) return;
      const old = c.globalAlpha;
      c.globalAlpha = old * a;
      draw(c, s);
      c.globalAlpha = old;
    });
  }
  fill(path: Path2D, p: Paint): void {
    this.paint(p, (c, s) => {
      c.fillStyle = s;
      c.fill(path);
    });
  }
  stroke(path: Path2D, width: number, p: Paint, cap: CanvasLineCap = 'round'): void {
    this.paint(p, (c, s) => {
      c.strokeStyle = s;
      c.lineWidth = width;
      c.lineCap = cap;
      c.lineJoin = 'round';
      c.stroke(path);
    });
  }
}

export function polyPath(pts: readonly (readonly [number, number])[], close = true): Path2D {
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  if (close) p.closePath();
  return p;
}

/** A pattern from grey values 0..1 (or colours) that moves with whatever transform is current when it is used: 1 texel per `mmPerTexel`. */
export function greyPattern(ctx: Ctx, values: Float32Array, size: number, map: (v: number, i: number) => [number, number, number], mmPerTexel: number): CanvasPattern {
  const cv = new OffscreenCanvas(size, size);
  const c = cv.getContext('2d') as Ctx;
  const img = c.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const [r, g, b] = map(values[i], i);
    img.data[i * 4] = r;
    img.data[i * 4 + 1] = g;
    img.data[i * 4 + 2] = b;
    img.data[i * 4 + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  const pat = ctx.createPattern(cv, 'repeat');
  if (!pat) throw new Error('no pattern');
  pat.setTransform(new DOMMatrix().scale(mmPerTexel));
  return pat;
}
