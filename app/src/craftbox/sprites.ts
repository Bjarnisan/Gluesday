/**
 * EXPERIMENT (craft box): each item is built once on the CPU as a small relief "sprite" in canvas px: colour +
 * coverage, a normal, heights (top and underside, mm above what it lies on) and a few material numbers. The shaders
 * (shaders.ts) light it with the card's own light rig and march its heights for the shadows.
 */
import type { CraftItem } from './model';

export interface Sprite {
  /** Canvas px of the sprite's top left corner. */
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
}

type Rgb = [number, number, number];

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function rng(seed: number): () => number {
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
function noise(x: number, y: number, seed: number): number {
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
class Canvas {
  readonly n: number;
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

function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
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
function bleed(col: Float32Array, a: Float32Array, w: number, h: number): void {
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

/** A thin anti-aliased stroke through points (canvas-local px). */
function stroke(cv: Canvas, pts: number[], width: number, paint: (i: number, cov: number, t: number, across: number) => void): void {
  const half = width / 2;
  const segs = pts.length / 2 - 1;
  for (let s = 0; s < segs; s++) {
    const ax = pts[2 * s], ay = pts[2 * s + 1], bx = pts[2 * s + 2], by = pts[2 * s + 3];
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy || 1e-6;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - half - 1)), x1 = Math.min(cv.w - 1, Math.ceil(Math.max(ax, bx) + half + 1));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - half - 1)), y1 = Math.min(cv.h - 1, Math.ceil(Math.max(ay, by) + half + 1));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - ax, py = y + 0.5 - ay;
        let t = (px * dx + py * dy) / l2;
        // half open along the chain: joints are not painted twice
        if (t < 0 && s > 0) continue;
        if (t >= 1 && s < segs - 1) continue;
        t = clamp(t);
        const d = Math.hypot(px - dx * t, py - dy * t);
        const cov = clamp(half + 0.5 - d) * Math.min(1, width);
        if (cov > 0) paint(y * cv.w + x, cov, (s + t) / segs, clamp((px * dy - py * dx) / Math.sqrt(l2) / Math.max(half, 0.5), -1, 1));
      }
  }
}

/** Clear craft glue squeezed out round a thing: a faint wet darkening with a glossy, rounded rim. */
function glueBlob(cv: Canvas, cx: number, cy: number, rx: number, ry: number, seed: number, wobble: number): void {
  const relief = new Float32Array(cv.n);
  const cover = new Float32Array(cv.n);
  const R = Math.max(rx, ry) * (1 + wobble) + 2;
  for (let y = Math.max(0, Math.floor(cy - R)); y < Math.min(cv.h, cy + R); y++)
    for (let x = Math.max(0, Math.floor(cx - R)); x < Math.min(cv.w, cx + R); x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
      const q = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      const edge = 1 + wobble * (noise(Math.cos(ang) * 1.4, Math.sin(ang) * 1.4, seed) + 0.2 * noise(Math.cos(ang) * 3.5, Math.sin(ang) * 3.5, seed + 3));
      const inside = (edge - q) * Math.min(rx, ry); // px
      if (inside <= -1) continue;
      const i = y * cv.w + x;
      cover[i] = clamp(inside + 0.5);
      relief[i] = 0.55 * Math.sqrt(clamp(inside / (1.1 * cv.ppm)));
    }
  cv.normals(1, 1, relief);
  for (let i = 0; i < cv.n; i++) {
    if (cover[i] <= 0) continue;
    const rim = 1 - clamp(relief[i] / 0.3);
    cv.col.set([0.16, 0.13, 0.08], 3 * i);
    cv.a[i] = cover[i] * (0.05 + 0.1 * rim * rim);
    cv.top[i] = relief[i] * 0.4;
    cv.gloss[i] = 0.9;
    cv.rough[i] = 0.12;
  }
}

/* ------------------------------------------------------------------ button */

function button(it: CraftItem, ppm: number): Sprite {
  const R = (it.sizeMm / 2) * ppm;
  const slop = 1 - it.skill;
  const pad = Math.ceil(R * 0.7) + 4;
  const S = Math.ceil(2 * R) + 2 * pad;
  const cv = new Canvas(Math.round(it.x) - S / 2, Math.round(it.y) - S / 2, S + (S % 2), S + (S % 2), ppm);
  const rand = rng(it.seed);
  const c = cv.w / 2;
  const colour = hexRgb(it.color ?? '#c23b33');
  const T = it.sizeMm * 0.19; // thickness mm
  const gap = 0.25;
  const ga = rand() * 7;
  glueBlob(cv, c + Math.cos(ga) * R * 0.5 * slop, c + Math.sin(ga) * R * 0.5 * slop, R * (0.98 + 0.3 * slop), R * (0.95 + 0.25 * slop), it.seed + 11, 0.05 + 0.18 * slop);
  const holeA = (it.angle ?? 0) + (rand() - 0.5) * 2.4 * slop;
  const holeD = R * 0.23;
  const holeR = R * 0.105;
  const holes: [number, number][] = [0, 1, 2, 3].map((k) => {
    const a = holeA + Math.PI / 4 + (k * Math.PI) / 2;
    return [c + Math.cos(a) * holeD, c + Math.sin(a) * holeD];
  });
  const tilt = slop * 0.11 * T;
  const tiltA = rand() * 7;
  const relief = new Float32Array(cv.n);
  const body: [number, number][] = [];
  for (let y = 0; y < cv.h; y++)
    for (let x = 0; x < cv.w; x++) {
      const i = y * cv.w + x;
      const px = x + 0.5 - c, py = y + 0.5 - c;
      const r = Math.hypot(px, py);
      let cov = clamp(R - r + 0.5);
      if (cov <= 0) continue;
      let hole = 1e9;
      for (const [hx, hy] of holes) hole = Math.min(hole, Math.hypot(x + 0.5 - hx, y + 0.5 - hy) - holeR);
      cov *= clamp(hole + 0.5);
      const q = r / R;
      // a fat rounded rim, a step down into a shallow dish
      const rimT = clamp((q - 0.84) / 0.16, -1, 1);
      const rim = 0.62 + 0.38 * Math.sqrt(1 - rimT * rimT);
      const dish = 0.6 + 0.06 * q * q;
      let h = lerp(dish, rim, smooth(0.62, 0.74, q)) * T;
      if (q > 0.84) h = lerp(0.25, 1, Math.sqrt(1 - clamp((q - 0.84) / 0.16) ** 2)) * T;
      h -= (1 - smooth(0, holeR * 0.6, hole)) * T * 0.14;
      const lean = ((px * Math.cos(tiltA) + py * Math.sin(tiltA)) / R) * tilt;
      relief[i] = h;
      body.push([i, cov]);
      const mm = [px / ppm, py / ppm];
      const marble = noise(mm[0] * 0.7, mm[1] * 0.28, it.seed) * 0.09 + noise(mm[0] * 3, mm[1] * 3, it.seed + 5) * 0.025;
      const col: Rgb = [colour[0] * (1 + marble), colour[1] * (1 + marble * 1.3), colour[2] * (1 + marble * 1.3)];
      cv.put(i, cov, col, gap + h + lean + tilt, { gloss: 0.55, rough: 0.22, bot: gap + lean + tilt, occ: hole < holeR ? 0.82 : 1 });
      cv.top[i] = gap + h + lean + tilt;
    }
  // normals of the plastic only (the glue keeps its own outside it)
  const keep = [cv.nx.slice(), cv.ny.slice(), cv.nz.slice(), cv.sx.slice(), cv.sy.slice()];
  cv.normals(1, 1, relief);
  const inBody = new Uint8Array(cv.n);
  for (const [i, cov] of body) if (cov > 0.4) inBody[i] = 1;
  for (let i = 0; i < cv.n; i++)
    if (!inBody[i]) [cv.nx[i], cv.ny[i], cv.nz[i], cv.sx[i], cv.sy[i]] = keep.map((k) => k[i]);
  // thread sewn through two pairs of holes (a button from the sewing box)
  if (rand() < 0.75) {
    const thread: Rgb = rand() < 0.5 ? [0.93, 0.9, 0.82] : [0.2, 0.2, 0.22];
    for (const [a, b] of [[0, 1], [3, 2]] as const) {
      for (let strand = 0; strand < 2; strand++) {
        const pts: number[] = [];
        const j = (strand - 0.5) * 0.3 * ppm;
        for (let k = 0; k <= 10; k++) {
          const t = k / 10;
          const bow = Math.sin(Math.PI * t) * (j + (rand() - 0.5) * slop * ppm);
          const dx = holes[b][0] - holes[a][0], dy = holes[b][1] - holes[a][1];
          const l = Math.hypot(dx, dy);
          pts.push(lerp(holes[a][0], holes[b][0], t) - (dy / l) * bow, lerp(holes[a][1], holes[b][1], t) + (dx / l) * bow);
        }
        const dx = holes[b][0] - holes[a][0], dy = holes[b][1] - holes[a][1];
        const len = Math.hypot(dx, dy);
        stroke(cv, pts, 0.42 * ppm, (i, cov, t, across) => {
          const hump = Math.sin(Math.PI * clamp(t, 0.04, 0.96));
          const round = Math.sqrt(1 - across * across * 0.8);
          const twist = 0.9 + 0.1 * Math.sin(t * 34 + across * 2.5);
          const shade = (0.62 + 0.38 * hump) * twist;
          cv.put(i, cov, [thread[0] * shade, thread[1] * shade, thread[2] * shade], gap + T * (0.55 + 0.22 * hump) + 0.12 * round, { gloss: 0.05, rough: 0.6, occ: 0.6 + 0.4 * round });
          const nx = (dy / len) * across * 0.75, ny = (-dx / len) * across * 0.75;
          const k = cov;
          cv.nx[i] = lerp(cv.nx[i], nx, k);
          cv.ny[i] = lerp(cv.ny[i], ny, k);
          cv.nz[i] = lerp(cv.nz[i], round, k);
          cv.sx[i] = cv.nx[i];
          cv.sy[i] = cv.ny[i];
        });
      }
    }
  }
  return cv.sprite(false);
}

/* ------------------------------------------------------------------ googly eyes */

function eyes(it: CraftItem, ppm: number): Sprite {
  const R = (it.sizeMm / 2) * ppm;
  const slop = 1 - it.skill;
  const rand = rng(it.seed);
  const a = (it.angle ?? 0) + (rand() - 0.5) * 0.5 * slop;
  const dist = R * (2.25 + rand() * 1.1 * slop);
  const off = (rand() - 0.5) * 1.6 * R * slop;
  const centres = [-1, 1].map((s) => [(Math.cos(a) * s * dist) / 2 - Math.sin(a) * (s * off) / 2, (Math.sin(a) * s * dist) / 2 + Math.cos(a) * (s * off) / 2]);
  const reach = Math.ceil(Math.max(...centres.map((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])))) + R * 2.2) + 4;
  const cv = new Canvas(Math.round(it.x) - reach, Math.round(it.y) - reach, reach * 2, reach * 2, ppm);
  // the loose pupils: resting the same way when made with care, anywhere when not
  const gravity = Math.PI / 2 - 0.5;
  const looks = [-1, 1].map((side) => gravity + (slop < 0.3 ? (rand() - 0.5) * 0.25 : side * slop * (0.9 + rand() * 1.6)));
  const stacks = centres.map((p, k) => {
    const cx = reach + p[0], cy = reach + p[1];
    const rr = R * (1 + (k ? (rand() - 0.5) * 0.22 * slop : 0));
    glueBlob(cv, cx + (rand() - 0.5) * R * slop, cy + (rand() - 0.5) * R * slop, rr * (1.02 + 0.3 * slop), rr * (1.02 + 0.2 * slop), it.seed + 7 * k, 0.04 + 0.2 * slop);
    return { cx, cy, rr, look: looks[k] };
  });
  for (const e of stacks) {
    const Rmm = e.rr / ppm;
    const base = 0.2;
    const flange = 0.7; // white card + the welded rim of the clear shell
    const dome = Rmm * 0.56;
    const pr = e.rr * 0.54;
    const room = e.rr * 0.82 - pr;
    const pdx = e.cx + Math.cos(e.look) * room, pdy = e.cy + Math.sin(e.look) * room;
    for (let y = Math.floor(e.cy - e.rr - 1); y <= e.cy + e.rr + 1; y++)
      for (let x = Math.floor(e.cx - e.rr - 1); x <= e.cx + e.rr + 1; x++) {
        const px = x + 0.5 - e.cx, py = y + 0.5 - e.cy;
        const r = Math.hypot(px, py);
        const cov = clamp(e.rr - r + 0.5);
        if (cov <= 0) continue;
        const i = y * cv.w + x;
        const q = r / e.rr;
        const dq = Math.min(q / 0.86, 1);
        const domeH = q < 0.86 ? dome * Math.sqrt(Math.max(0, 1 - dq * dq * 0.92)) - dome * 0.28 : 0;
        const dp = Math.hypot(x + 0.5 - pdx, y + 0.5 - pdy) - pr;
        const pupil = clamp(0.5 - dp);
        let v = 0.95 - 0.2 * smooth(0.66, 0.84, q) * (1 - smooth(0.84, 0.88, q)); // grey where the shell wall turns down
        if (q > 0.86) v = 0.84 + 0.08 * Math.sin((q - 0.86) * 40);
        v *= 1 - 0.28 * (1 - smooth(0, e.rr * 0.16, dp)) * (1 - pupil); // the disc's own soft shade on the card under it
        const white: Rgb = [v, v, v * 0.985];
        const black: Rgb = [0.055, 0.055, 0.062];
        const col: Rgb = [lerp(white[0], black[0], pupil), lerp(white[1], black[1], pupil), lerp(white[2], black[2], pupil)];
        cv.col.set(col, 3 * i);
        cv.a[i] = Math.max(cov, cv.a[i]);
        cv.top[i] = base + flange + Math.max(0, domeH);
        cv.bot[i] = 0;
        cv.op[i] = cov;
        cv.occ[i] = 1;
        cv.wrap[i] = 0.3;
        cv.gloss[i] = 1;
        cv.rough[i] = 0.03;
        // diffuse: what is seen through the clear shell is flat; the highlight rides the dome
        const flat = q > 0.9 ? (q - 0.9) * 5 : 0;
        cv.nx[i] = (px / (r || 1)) * flat;
        cv.ny[i] = (py / (r || 1)) * flat;
        cv.nz[i] = Math.sqrt(Math.max(0, 1 - flat * flat));
        const slope = q < 0.86 ? (dome / Rmm / 0.86) * ((dq * 0.92) / Math.sqrt(Math.max(0.08, 1 - dq * dq * 0.92))) : 0.45 * Math.sin((q - 0.86) * 45);
        const k = 1 / Math.hypot(slope, 1);
        cv.sx[i] = (px / (r || 1)) * slope * k;
        cv.sy[i] = (py / (r || 1)) * slope * k;
      }
  }
  return cv.sprite(false);
}

/* ------------------------------------------------------------------ yarn */

/** Catmull-Rom through the drawn points, sampled every `step` px. */
function resample(path: [number, number][], step: number): [number, number][] {
  const dense: [number, number][] = [];
  const P = (i: number) => path[clamp(i, 0, path.length - 1)];
  for (let s = 0; s < path.length - 1; s++) {
    const [a, b, c, d] = [P(s - 1), P(s), P(s + 1), P(s + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1])));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      dense.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - 3 * c[j] + d[j] - a[j]) * t * t * t)) as [number, number]);
    }
  }
  dense.push(path[path.length - 1]);
  const out: [number, number][] = [dense[0]];
  let acc = 0;
  for (let i = 1; i < dense.length; i++) {
    acc += Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]);
    if (acc >= step) {
      out.push(dense[i]);
      acc = 0;
    }
  }
  return out;
}

function yarn(it: CraftItem, ppm: number): Sprite {
  const path = it.path ?? [[it.x - 100, it.y], [it.x + 100, it.y]];
  const slop = 1 - it.skill;
  const rand = rng(it.seed);
  const r = (it.sizeMm / 2) * ppm;
  const line = resample(path as [number, number][], 0.5 * ppm);
  // how far the hand wandered off the drawn line
  const laid = line.map((p, i) => {
    const q = line[Math.min(line.length - 1, i + 1)], o = line[Math.max(0, i - 1)];
    const dx = q[0] - o[0], dy = q[1] - o[1];
    const l = Math.hypot(dx, dy) || 1;
    const s = i * 0.5; // mm
    const w = (noise(s / 9, 0.3, it.seed) * 5 * slop * slop + noise(s / 3, 0.7, it.seed + 1) * 1.6 * slop * slop + noise(s / 5, 0.1, it.seed + 2) * 0.12) * ppm;
    return [p[0] - (dy / l) * w, p[1] + (dx / l) * w] as [number, number];
  });
  const xs = laid.map((p) => p[0]), ys = laid.map((p) => p[1]);
  const pad = Math.ceil(r * 3 + 3 * ppm);
  const x0 = Math.floor(Math.min(...xs)) - pad, y0 = Math.floor(Math.min(...ys)) - pad;
  const cv = new Canvas(x0, y0, Math.ceil(Math.max(...xs)) + pad - x0, Math.ceil(Math.max(...ys)) + pad - y0, ppm);
  const colour = hexRgb(it.color ?? '#b3262c');
  const total = (laid.length - 1) * 0.5;
  // stretches that never touched the glue stand off the card and throw their own shadow
  const liftAt = (s: number) => slop * slop * it.sizeMm * 1.1 * Math.max(0, noise(s / 14, 2.2, it.seed + 4) * 1.6 - 0.45) + slop * it.sizeMm * 1.2 * smooth(total - 14, total, s) ** 2;
  // glue first: dabs that show past the strand
  const dabs = Math.round(total / 30) + Math.round(slop * total * 0.07);
  for (let k = 0; k < dabs; k++) {
    const i = Math.floor(rand() * (laid.length - 1));
    if (liftAt(i * 0.5) > 0.1) continue;
    glueBlob(cv, laid[i][0] - x0 + (rand() - 0.5) * r * slop * 2, laid[i][1] - y0 + (rand() - 0.5) * r * slop * 2, r * (1.1 + rand() * slop * 1.6), r * (1.05 + rand() * slop), it.seed + 40 + k, 0.15 + 0.2 * slop);
  }
  const zbuf = new Float32Array(cv.n).fill(-1);
  const pitch = it.sizeMm * 1.4; // one ply ridge per this many mm
  for (let s = 0; s < laid.length - 1; s++) {
    const ax = laid[s][0] - x0, ay = laid[s][1] - y0, bx = laid[s + 1][0] - x0, by = laid[s + 1][1] - y0;
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len, ty = dy / len;
    const R = r * 1.2;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - R)); y <= Math.min(cv.h - 1, Math.max(ay, by) + R); y++)
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - R)); x <= Math.min(cv.w - 1, Math.max(ax, bx) + R); x++) {
        const px = x + 0.5 - ax, py = y + 0.5 - ay;
        const t = clamp((px * tx + py * ty) / len);
        const d = Math.hypot(px - dx * t, py - dy * t);
        const sm = (s + t) * 0.5; // mm along the strand
        const side = px * ty - py * tx > 0 ? 1 : -1;
        const endThin = 0.7 + 0.3 * smooth(0, 3, Math.min(sm, total - sm));
        const rr = r * (1 + 0.1 * noise(sm / 1.7, 0.5, it.seed + 3)) * endThin;
        const v = (d * side) / rr;
        // the plies bulge past the round outline, so it scallops
        const ang = Math.asin(clamp(v, -1, 1));
        const ph = ((sm + ang * it.sizeMm * 0.62) / pitch) * Math.PI;
        const ridge = Math.abs(Math.sin(ph));
        const reff = rr * (0.9 + 0.14 * Math.sqrt(ridge));
        const cov = clamp(reff - d + 0.5);
        if (cov <= 0) continue;
        const i = y * cv.w + x;
        const q = clamp(d / reff);
        const round = Math.sqrt(1 - q * q);
        const lift = liftAt(sm);
        const h = lift + (rr / ppm) * (0.85 + round * (0.75 + 0.35 * Math.pow(ridge, 0.5)));
        const z = h + cov * 0.001;
        if (z <= zbuf[i] && cv.a[i] > 0.9) continue;
        zbuf[i] = z;
        // fibres run along each ply, at a slant to the strand
        const fibre = noise((sm - ang * it.sizeMm * 0.62) * 0.9, (sm + ang * it.sizeMm * 0.62) * 9, it.seed + 8) * 0.5 + noise(x / 1.7, y / 1.7, it.seed + 9) * 0.3;
        const tone = (0.9 + 0.13 * Math.pow(ridge, 0.4)) * (1 + 0.24 * fibre);
        const c: Rgb = [colour[0] * tone, colour[1] * tone, colour[2] * tone];
        const prev = cv.a[i];
        cv.col.set([lerp(cv.col[3 * i], c[0], cov / Math.max(cov, cov + prev * (1 - cov))), lerp(cv.col[3 * i + 1], c[1], cov / Math.max(cov, cov + prev * (1 - cov))), lerp(cv.col[3 * i + 2], c[2], cov / Math.max(cov, cov + prev * (1 - cov)))], 3 * i);
        cv.a[i] = Math.max(prev, cov);
        cv.top[i] = h;
        cv.bot[i] = lift + (rr / ppm) * (1 - round) * 0.5;
        cv.op[i] = Math.max(cv.op[i], cov);
        cv.occ[i] = 0.66 + 0.34 * Math.pow(ridge, 0.5) * (0.5 + 0.5 * round);
        cv.gloss[i] = 0.06;
        cv.rough[i] = 0.7;
        cv.wrap[i] = 0.45;
        // across the strand, plus the ply groove's slope along it
        const across = clamp(v, -1, 1) * 0.85;
        const along = (-Math.cos(ph) * Math.sign(Math.sin(ph)) * (1 - ridge * 0.6)) * 0.3;
        const nx = ty * across + tx * along;
        const ny = -tx * across + ty * along;
        const nz = Math.max(0.3, round);
        const k = 1 / Math.hypot(nx, ny, nz);
        cv.nx[i] = nx * k;
        cv.ny[i] = ny * k;
        cv.nz[i] = nz * k;
        cv.sx[i] = nx * k;
        cv.sy[i] = ny * k;
      }
  }
  // the halo of loose fibres, and the frayed ends
  const hair = (px: number, py: number, dir: number, lenMm: number, h: number, alpha: number, wide: number) => {
    const pts = [px, py];
    let a = dir;
    for (let k = 0; k < 7; k++) {
      a += (rand() - 0.5) * 1.1;
      px += Math.cos(a) * (lenMm / 7) * ppm;
      py += Math.sin(a) * (lenMm / 7) * ppm;
      pts.push(px, py);
    }
    const tone = 0.95 + rand() * 0.35;
    stroke(cv, pts, wide, (i, cov) => {
      if (cv.a[i] > 0.95 && rand() > 0.3) return;
      const flat = cv.a[i] < 0.3;
      cv.put(i, cov * alpha, [colour[0] * tone + 0.04, colour[1] * tone + 0.04, colour[2] * tone + 0.04], h, { gloss: 0, rough: 0.8, occ: 0.95, wrap: 0.6, op: 0.6 });
      if (flat) {
        cv.nx[i] = 0;
        cv.ny[i] = 0;
        cv.nz[i] = 1;
      }
    });
  };
  for (let s = 0; s < laid.length - 1; s++) {
    for (let k = 0; k < 12; k++) {
      const t = rand();
      const dx = laid[s + 1][0] - laid[s][0], dy = laid[s + 1][1] - laid[s][1];
      const dir = Math.atan2(dy, dx) + (rand() < 0.5 ? 1 : -1) * (0.35 + rand() * 1.1);
      const px = laid[s][0] - x0 + dx * t + Math.cos(dir) * r * 0.75, py = laid[s][1] - y0 + dy * t + Math.sin(dir) * r * 0.75;
      hair(px, py, dir, 0.35 + rand() ** 3 * 1.6, liftAt(s * 0.5) + (r / ppm) * (0.5 + rand()), 0.25 + rand() * 0.45, 0.6 + rand() * 0.5);
    }
  }
  for (const [end, prev] of [[laid[0], laid[3]], [laid[laid.length - 1], laid[laid.length - 4]]] as const) {
    const dir = Math.atan2(end[1] - prev[1], end[0] - prev[0]);
    for (let k = 0; k < 9 + slop * 14; k++)
      hair(end[0] - x0 + (rand() - 0.5) * r, end[1] - y0 + (rand() - 0.5) * r, dir + (rand() - 0.5) * (0.7 + slop * 1.4), 0.8 + rand() * (1.4 + slop * 3), (r / ppm) * (0.5 + rand()), 0.75, 0.9 + rand() * r * 0.14);
  }
  return cv.sprite(true);
}

/* ------------------------------------------------------------------ cotton wool */

function cotton(it: CraftItem, ppm: number): Sprite {
  const rand = rng(it.seed);
  const slop = 1 - it.skill;
  const W = it.sizeMm;
  // puffs (mm, relative to the item): a clump, or a drift along a line
  const puffs: { x: number; y: number; r: number; h: number }[] = [];
  const at = (x: number, y: number, rr: number) => puffs.push({ x, y, r: rr, h: Math.min(7, rr * (0.75 + rand() * 0.35)) });
  if (it.path) {
    const line = resample(it.path, W * 0.22 * ppm);
    line.forEach((p, i) => {
      const end = 0.65 + 0.35 * Math.sin((Math.PI * (i + 0.5)) / line.length);
      at((p[0] - it.x) / ppm + (rand() - 0.5) * W * (0.08 + 0.3 * slop), (p[1] - it.y) / ppm + (rand() - 0.5) * W * (0.08 + 0.35 * slop), W * 0.22 * end * (1 + (rand() - 0.5) * (0.25 + slop)));
    });
  } else {
    at(0, 0, W * 0.3);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * 6.283 + rand() * 0.7;
      const d = W * (0.2 + rand() * (0.08 + 0.16 * slop));
      at(Math.cos(a) * d, Math.sin(a) * d * 0.75, W * (0.13 + rand() * (0.07 + 0.06 * slop)));
    }
  }
  const stray = 4 + slop * 4;
  const minX = Math.min(...puffs.map((p) => p.x - p.r)) - stray, maxX = Math.max(...puffs.map((p) => p.x + p.r)) + stray;
  const minY = Math.min(...puffs.map((p) => p.y - p.r)) - stray, maxY = Math.max(...puffs.map((p) => p.y + p.r)) + stray;
  const x0 = Math.floor(it.x + minX * ppm), y0 = Math.floor(it.y + minY * ppm);
  const cv = new Canvas(x0, y0, Math.ceil((maxX - minX) * ppm), Math.ceil((maxY - minY) * ppm), ppm);
  const ox = (it.x - x0) / ppm, oy = (it.y - y0) / ppm;
  // the soft volume: rounded puffs with a lumpy, torn outline
  const vol = new Float32Array(cv.n);
  const body = new Float32Array(cv.n);
  for (let y = 0; y < cv.h; y++)
    for (let x = 0; x < cv.w; x++) {
      const i = y * cv.w + x;
      const mx = x / ppm - ox, my = y / ppm - oy;
      const wx = mx + noise(mx / 3.2, my / 3.2, it.seed) * 1.5 + noise(mx / 1.1, my / 1.1, it.seed + 1) * 0.5;
      const wy = my + noise(mx / 3.2, my / 3.2, it.seed + 2) * 1.5 + noise(mx / 1.1, my / 1.1, it.seed + 3) * 0.5;
      let h = 0, d = 0;
      for (const p of puffs) {
        const q = Math.hypot(wx - p.x, wy - p.y) / (p.r * 1.08);
        if (q >= 1) continue;
        h = Math.max(h, p.h * Math.sqrt(1 - q * q));
        d = Math.max(d, 1 - smooth(0.6, 1, q));
      }
      const lumps = 1 + 0.2 * noise(mx / 3.6, my / 3.6, it.seed + 4) + 0.04 * noise(mx / 1.2, my / 1.2, it.seed + 5);
      vol[i] = h * lumps;
      body[i] = d;
    }
  // white glue blob showing where the wool is pressed thin
  if (slop > 0.3) glueBlob(cv, ox * ppm + puffs[0].r * ppm * 0.9, oy * ppm + puffs[0].r * ppm * 0.55, W * ppm * 0.17 * slop, W * ppm * 0.13 * slop, it.seed + 90, 0.35);
  // the dense heart
  for (let i = 0; i < cv.n; i++) {
    if (body[i] <= 0) continue;
    const x = i % cv.w, y = (i / cv.w) | 0;
    const thin = noise(x / ppm / 0.9, y / ppm / 0.9, it.seed + 6);
    const a = clamp(Math.pow(body[i], 0.7) * (1.02 + 0.18 * thin));
    const m = 0.015 * noise(x / ppm / 0.5, y / ppm / 0.5, it.seed + 7);
    cv.put(i, a, [0.885 + m, 0.89 + m, 0.892 + m], vol[i] * 0.92, { gloss: 0, rough: 0.9, occ: 0.95, wrap: 1, op: 1 });
  }
  // fibres, from the bottom of the wool to its top
  const area = puffs.reduce((s, p) => s + p.r * p.r * Math.PI, 0);
  const nf = Math.min(12000, Math.round(area * 9));
  for (let k = 0; k < nf; k++) {
    const layer = (k + 0.5) / nf;
    const p = puffs[Math.floor(rand() * puffs.length)];
    const a0 = rand() * 6.283;
    const escape = rand() < 0.035 + slop * 0.03;
    const d = Math.sqrt(rand()) * p.r * (escape ? 1.15 : 0.92);
    let x = (ox + p.x + Math.cos(a0) * d) * ppm, y = (oy + p.y + Math.sin(a0) * d) * ppm;
    let dir = escape ? a0 + (rand() - 0.5) * 1.6 : rand() * 6.283;
    const curl = (rand() - 0.5) * 1.1;
    const len = (escape ? 1.5 + rand() * (2.5 + slop * 2) : 1.2 + rand() * 2.6) * ppm;
    const pts = [x, y];
    for (let s = 0; s < 8; s++) {
      dir += curl * 0.55 + (rand() - 0.5) * 0.7;
      x += (Math.cos(dir) * len) / 8;
      y += (Math.sin(dir) * len) / 8;
      pts.push(x, y);
    }
    const tone = 0.83 + 0.08 * layer + rand() * 0.1;
    const col: Rgb = [tone, tone, tone * 0.995];
    const alpha = escape ? 0.3 + rand() * 0.3 : 0.16 + rand() * 0.22;
    stroke(cv, pts, escape ? 0.6 : 0.7 + rand() * 0.8, (i, cov) => {
      const h = vol[i] * (0.55 + 0.5 * layer) + 0.25;
      cv.put(i, cov * alpha, col, h, { gloss: 0, rough: 0.9, occ: 0.9 + 0.1 * layer, wrap: 1, op: 0.6 });
    });
  }
  // normals: the broad volume, with a little of the fibre relief
  const soft = boxBlur(boxBlur(vol, cv.w, cv.h, 4), cv.w, cv.h, 4);
  const mix = new Float32Array(cv.n);
  const fine = boxBlur(cv.top, cv.w, cv.h, 1);
  for (let i = 0; i < cv.n; i++) mix[i] = soft[i] * 0.86 + fine[i] * 0.14;
  cv.normals(1, 1.35, mix);
  // crevices between puffs sit in their neighbours' shade
  const broad = boxBlur(boxBlur(vol, cv.w, cv.h, 14), cv.w, cv.h, 14);
  for (let i = 0; i < cv.n; i++) {
    cv.occ[i] = clamp(cv.occ[i] * (1 - 0.17 * clamp((broad[i] - vol[i]) / 1.4) * body[i]) + 0.05 * clamp((vol[i] - broad[i]) / 1.4));
    cv.bot[i] = 0;
  }
  return cv.sprite(false);
}

export function buildSprite(it: CraftItem, pxPerMm: number): Sprite {
  switch (it.kind) {
    case 'button':
      return button(it, pxPerMm);
    case 'eyes':
      return eyes(it, pxPerMm);
    case 'yarn':
      return yarn(it, pxPerMm);
    case 'cotton':
      return cotton(it, pxPerMm);
  }
}
