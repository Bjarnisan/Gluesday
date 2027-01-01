/**
 * What every thing of the craft box is drawn with: the sprite it becomes, the working buffers (Canvas) and the random numbers.
 * It knows none of the things: sprites.ts lists those.
 */
export interface Sprite {
  /** Build px of the sprite's top left corner, around the layer's origin. */
  x0: number;
  y0: number;
  w: number;
  h: number;
  /** rgb (sRGB) + coverage. */
  alb: Uint8Array;
  /** diffuse normal (x, y, z; 0.5 = 0) + occlusion. */
  nrm: Uint8Array;
  /** top mm, underside mm, gloss, roughness. */
  geo: Float32Array;
  /** specular normal x, y, shadow opacity, light wrap. */
  ext: Uint8Array;
  /** true: it follows the height under each pixel (yarn drapes over paper edges). */
  drape: boolean;
  /** Holes through the paper, x, y, radius in the sprite's px space (build px): a candle shines through them. */
  holes?: Float32Array;
  /** Cord or wool that has come to rest (rest.ts): the lines it lies along, as yarnLines() gives them, so that who makes a body of it need not work them out on the page. */
  lines?: import('./sprites').YarnLine[];
}

export type Rgb = [number, number, number];

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function rng(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Value noise in [-1, 1]. */
export function noise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const h = (i: number, j: number) => {
    let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed + 1, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1103515245);
    return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1;
  };
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
}

export function hexRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Working buffers: premultiplied-over compositing of fragments, back to front. */
export class Canvas {
  readonly n: number;
  /** Below 1 in a coarse first look: widths given in full-size px shrink with it, so the thing keeps its density. */
  fine = 1;
  col: Float32Array;
  a: Float32Array;
  top: Float32Array;
  bot: Float32Array;
  gloss: Float32Array;
  rough: Float32Array;
  occ: Float32Array;
  nx: Float32Array;
  ny: Float32Array;
  nz: Float32Array;
  sx: Float32Array;
  sy: Float32Array;
  op: Float32Array;
  wrap: Float32Array;
  constructor(
    readonly x0: number,
    readonly y0: number,
    readonly w: number,
    readonly h: number,
    readonly ppm: number,
  ) {
    const n = (this.n = w * h);
    const f = () => new Float32Array(n);
    this.col = new Float32Array(3 * n);
    this.a = f();
    this.top = f();
    this.bot = f();
    this.gloss = f();
    this.rough = f().fill(0.6);
    this.occ = f().fill(1);
    this.nx = f();
    this.ny = f();
    this.nz = f().fill(1);
    this.sx = f();
    this.sy = f();
    this.op = f();
    this.wrap = f().fill(0.15);
  }
  /** Lays a fragment over pixel i. */
  put(i: number, a: number, c: Rgb, top: number, m: { gloss: number; rough: number; occ?: number; bot?: number; op?: number; wrap?: number }): void {
    if (a <= 0) return;
    const prev = this.a[i];
    const out = a + prev * (1 - a);
    const k = a / out;
    for (let j = 0; j < 3; j++) this.col[3 * i + j] = lerp(this.col[3 * i + j], c[j], k);
    this.a[i] = out;
    const s = smooth(0.05, 0.5, a);
    this.top[i] = Math.max(this.top[i], top * s);
    this.gloss[i] = lerp(this.gloss[i], m.gloss, k);
    this.rough[i] = lerp(this.rough[i], m.rough, k);
    this.occ[i] = lerp(this.occ[i], m.occ ?? 1, k);
    this.wrap[i] = lerp(this.wrap[i], m.wrap ?? 0.15, k);
    if (m.bot !== undefined && a > 0.3) this.bot[i] = m.bot;
    this.op[i] = Math.max(this.op[i], (m.op ?? 1) * a);
  }
  /** Diffuse and specular normals from the relief (box-blurred `blur` px first), `gain` exaggerates. */
  normals(blur = 0, gain = 1, src: Float32Array = this.top): void {
    const { w, h, ppm } = this;
    let t = src;
    if (blur > 0) {
      t = boxBlur(boxBlur(src, w, h, blur), w, h, blur);
    }
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const l = t[y * w + Math.max(0, x - 1)];
        const r = t[y * w + Math.min(w - 1, x + 1)];
        const u = t[Math.max(0, y - 1) * w + x];
        const d = t[Math.min(h - 1, y + 1) * w + x];
        const dx = ((r - l) / 2) * ppm * gain;
        const dy = ((d - u) / 2) * ppm * gain;
        const k = 1 / Math.hypot(dx, dy, 1);
        this.nx[i] = -dx * k;
        this.ny[i] = -dy * k;
        this.nz[i] = k;
        this.sx[i] = -dx * k;
        this.sy[i] = -dy * k;
      }
  }
  sprite(drape: boolean): Sprite {
    const n = this.n;
    const alb = new Uint8Array(4 * n);
    const nrm = new Uint8Array(4 * n);
    const geo = new Float32Array(4 * n);
    const ext = new Uint8Array(4 * n);
    const b = (v: number) => Math.round(clamp(v) * 255);
    bleed(this.col, this.a, this.w, this.h);
    for (let i = 0; i < n; i++) {
      alb[4 * i] = b(this.col[3 * i]);
      alb[4 * i + 1] = b(this.col[3 * i + 1]);
      alb[4 * i + 2] = b(this.col[3 * i + 2]);
      alb[4 * i + 3] = b(this.a[i]);
      nrm[4 * i] = b(this.nx[i] * 0.5 + 0.5);
      nrm[4 * i + 1] = b(this.ny[i] * 0.5 + 0.5);
      nrm[4 * i + 2] = b(this.nz[i] * 0.5 + 0.5);
      nrm[4 * i + 3] = b(this.occ[i]);
      geo[4 * i] = this.top[i];
      geo[4 * i + 1] = this.bot[i];
      geo[4 * i + 2] = this.gloss[i];
      geo[4 * i + 3] = this.rough[i];
      ext[4 * i] = b(this.sx[i] * 0.5 + 0.5);
      ext[4 * i + 1] = b(this.sy[i] * 0.5 + 0.5);
      ext[4 * i + 2] = b(this.op[i]);
      ext[4 * i + 3] = b(this.wrap[i]);
    }
    return { x0: this.x0, y0: this.y0, w: this.w, h: this.h, alb, nrm, geo, ext, drape };
  }
}

export function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const pass = (s: Float32Array, d: Float32Array, len: number, lines: number, step: number, line: number) => {
    for (let j = 0; j < lines; j++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += s[j * line + clamp(k, 0, len - 1) * step];
      for (let i = 0; i < len; i++) {
        d[j * line + i * step] = sum / (2 * r + 1);
        sum += s[j * line + Math.min(len - 1, i + r + 1) * step] - s[j * line + Math.max(0, i - r) * step];
      }
    }
  };
  pass(src, tmp, w, h, 1, w);
  pass(tmp, out, h, w, w, 1);
  return out;
}

/** Spreads colour into uncovered neighbours so bilinear / mip reads never pull in black. */
export function bleed(col: Float32Array, a: Float32Array, w: number, h: number): void {
  let done = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) done[i] = a[i] > 0 ? 1 : 0;
  for (let pass = 0; pass < 6; pass++) {
    const next = done.slice();
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (done[i]) continue;
        for (const o of [-1, 1, -w, w])
          if (done[i + o]) {
            col[3 * i] = col[3 * (i + o)];
            col[3 * i + 1] = col[3 * (i + o) + 1];
            col[3 * i + 2] = col[3 * (i + o) + 2];
            next[i] = 1;
            break;
          }
      }
    done = next;
  }
}
