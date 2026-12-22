/**
 * Test pictures of the wind experiment: a tiny RGB canvas, a PNG writer (fflate), a 5 x 7 letter font, and the top view of
 * a card with its glitter, flying flakes and wind streaks. Only used by the picture tests (Node), never by the program.
 */
import { zlibSync } from 'fflate';
import { COUNT_MASK, COUNT_SHIFT, type Deposit } from '../../deposit/format';
import { hash4, rnd } from '../../sim/rng';
import type { Blow2 } from '../blow2';
import type { Card2 } from '../card';
import { SURFACES } from '../surfaces';
import type { Wind } from '../wind';

export class Pic {
  readonly d: Uint8Array;
  constructor(readonly w: number, readonly h: number, bg: [number, number, number] = [255, 255, 255]) {
    this.d = new Uint8Array(w * h * 3);
    for (let i = 0; i < w * h; i++) this.d.set(bg, i * 3);
  }
  px(x: number, y: number, c: readonly number[], a = 1): void {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const k = (y * this.w + x) * 3;
    this.d[k] += (c[0] - this.d[k]) * a;
    this.d[k + 1] += (c[1] - this.d[k + 1]) * a;
    this.d[k + 2] += (c[2] - this.d[k + 2]) * a;
  }
  rect(x0: number, y0: number, x1: number, y1: number, c: readonly number[], a = 1): void {
    for (let y = Math.max(0, y0 | 0); y < Math.min(this.h, y1); y++) for (let x = Math.max(0, x0 | 0); x < Math.min(this.w, x1); x++) this.px(x, y, c, a);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: readonly number[], a = 1): void {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let k = 0; k <= n; k++) this.px(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n, c, a);
  }
  blit(src: Pic, ox: number, oy: number): void {
    for (let y = 0; y < src.h; y++) {
      if (y + oy < 0 || y + oy >= this.h) continue;
      for (let x = 0; x < src.w; x++) {
        if (x + ox < 0 || x + ox >= this.w) continue;
        const k = (y * src.w + x) * 3;
        this.d.set(src.d.subarray(k, k + 3), ((y + oy) * this.w + x + ox) * 3);
      }
    }
  }
  text(s: string, x: number, y: number, c: readonly number[] = [40, 40, 40], scale = 1): void {
    let cx = x;
    for (const ch of s.toUpperCase()) {
      const g = FONT[ch];
      if (g) {
        for (let r = 0; r < 7; r++) for (let q = 0; q < 5; q++) if (g[r] & (16 >> q)) this.rect(cx + q * scale, y + r * scale, cx + (q + 1) * scale, y + (r + 1) * scale, c);
      }
      cx += 6 * scale;
    }
  }
  png(): Uint8Array {
    const raw = new Uint8Array((this.w * 3 + 1) * this.h);
    for (let y = 0; y < this.h; y++) raw.set(this.d.subarray(y * this.w * 3, (y + 1) * this.w * 3), y * (this.w * 3 + 1) + 1);
    const z = zlibSync(raw, { level: 4 });
    const chunk = (type: string, data: Uint8Array): Uint8Array => {
      const out = new Uint8Array(12 + data.length);
      const dv = new DataView(out.buffer);
      dv.setUint32(0, data.length);
      for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
      out.set(data, 8);
      dv.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
      return out;
    };
    const ihdr = new Uint8Array(13);
    const dv = new DataView(ihdr.buffer);
    dv.setUint32(0, this.w);
    dv.setUint32(4, this.h);
    ihdr[8] = 8;
    ihdr[9] = 2;
    const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', z), chunk('IEND', new Uint8Array(0))];
    const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }
}

let CRC: Uint32Array | null = null;
function crc(a: Uint8Array): number {
  if (!CRC) {
    CRC = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < a.length; i++) c = CRC[(c ^ a[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const F = (s: string): number[] => s.split(' ').map((r) => parseInt(r, 2));
const FONT: Record<string, number[]> = {
  A: F('01110 10001 10001 11111 10001 10001 10001'), B: F('11110 10001 10001 11110 10001 10001 11110'), C: F('01110 10001 10000 10000 10000 10001 01110'),
  D: F('11110 10001 10001 10001 10001 10001 11110'), E: F('11111 10000 10000 11110 10000 10000 11111'), F: F('11111 10000 10000 11110 10000 10000 10000'),
  G: F('01110 10001 10000 10111 10001 10001 01111'), H: F('10001 10001 10001 11111 10001 10001 10001'), I: F('01110 00100 00100 00100 00100 00100 01110'),
  J: F('00111 00010 00010 00010 00010 10010 01100'), K: F('10001 10010 10100 11000 10100 10010 10001'), L: F('10000 10000 10000 10000 10000 10000 11111'),
  M: F('10001 11011 10101 10101 10001 10001 10001'), N: F('10001 11001 10101 10011 10001 10001 10001'), O: F('01110 10001 10001 10001 10001 10001 01110'),
  P: F('11110 10001 10001 11110 10000 10000 10000'), Q: F('01110 10001 10001 10001 10101 10010 01101'), R: F('11110 10001 10001 11110 10100 10010 10001'),
  S: F('01111 10000 10000 01110 00001 00001 11110'), T: F('11111 00100 00100 00100 00100 00100 00100'), U: F('10001 10001 10001 10001 10001 10001 01110'),
  V: F('10001 10001 10001 10001 10001 01010 00100'), W: F('10001 10001 10001 10101 10101 11011 10001'), X: F('10001 10001 01010 00100 01010 10001 10001'),
  Y: F('10001 10001 01010 00100 00100 00100 00100'), Z: F('11111 00001 00010 00100 01000 10000 11111'),
  '0': F('01110 10001 10011 10101 11001 10001 01110'), '1': F('00100 01100 00100 00100 00100 00100 01110'), '2': F('01110 10001 00001 00010 00100 01000 11111'),
  '3': F('11110 00001 00001 01110 00001 00001 11110'), '4': F('00010 00110 01010 10010 11111 00010 00010'), '5': F('11111 10000 11110 00001 00001 10001 01110'),
  '6': F('00110 01000 10000 11110 10001 10001 01110'), '7': F('11111 00001 00010 00100 01000 01000 01000'), '8': F('01110 10001 10001 01110 10001 10001 01110'),
  '9': F('01110 10001 10001 01111 00001 00010 01100'), '.': F('00000 00000 00000 00000 00000 01100 01100'), '%': F('11001 11010 00010 00100 01000 01011 10011'),
  '-': F('00000 00000 00000 11111 00000 00000 00000'), ':': F('00000 01100 01100 00000 01100 01100 00000'), '/': F('00001 00010 00010 00100 01000 01000 10000'),
  ',': F('00000 00000 00000 00000 01100 00100 01000'), '=': F('00000 00000 11111 00000 11111 00000 00000'), '+': F('00000 00100 00100 11111 00100 00100 00000'),
};

/** The card itself (no glitter) at `s` pixels per mm: surface colours, a low lamp from the top left, wet glue as a shine. */
export function cardPic(card: Card2, s: number): Pic {
  const p = new Pic(Math.round(card.wMm * s), Math.round(card.hMm * s));
  const hAt = (x: number, y: number): number => card.h[Math.min(card.fh - 1, Math.max(0, Math.floor(y / card.cell))) * card.fw + Math.min(card.fw - 1, Math.max(0, Math.floor(x / card.cell)))];
  for (let y = 0; y < p.h; y++) {
    for (let x = 0; x < p.w; x++) {
      const mx = (x + 0.5) / s;
      const my = (y + 0.5) / s;
      const fc = Math.min(card.fh - 1, Math.floor(my / card.cell)) * card.fw + Math.min(card.fw - 1, Math.floor(mx / card.cell));
      const c = SURFACES[card.surf[fc]].rgb;
      const slope = (hAt(mx + 0.3, my + 0.3) - hAt(mx - 0.3, my - 0.3)) / 0.6;
      // shadow of something higher towards the lamp
      const h0 = card.h[fc];
      let shadow = 0;
      for (let t = 0.3; t <= 2.4; t += 0.3) if (hAt(mx - t, my - t) - h0 > t * 0.55) shadow = 0.22;
      const sh = Math.max(0.55, Math.min(1.12, 1 - 0.5 * slope - shadow));
      let r = c[0] * sh;
      let g = c[1] * sh;
      let b = c[2] * sh;
      if (card.grab[fc]) {
        r = r * 0.78 + 205 * 0.22;
        g = g * 0.78 + 222 * 0.22;
        b = b * 0.78 + 240 * 0.22;
      }
      p.px(x, y, [Math.min(255, r), Math.min(255, g), Math.min(255, b)]);
    }
  }
  return p;
}

const GOLD: [number, number, number][] = [[196, 150, 38], [150, 108, 22], [236, 202, 96], [255, 244, 190], [112, 80, 16]];

/** The glitter of a deposit drawn over a card picture. */
export function drawDeposit(p: Pic, d: Deposit, s: number): void {
  for (const lat of d.lattices) {
    const sz = Math.max(1, Math.round(lat.pitchMm * s * 0.9));
    for (let j = 0; j < lat.h; j++) {
      for (let i = 0; i < lat.w; i++) {
        const v = lat.data[j * lat.w + i];
        if (!v) continue;
        const h = hash4(77, i, j, 0);
        const cnt = ((v & COUNT_MASK) >> COUNT_SHIFT) + (v & 1) + ((v >> 1) & 1);
        const x = Math.floor((i + 0.5) * lat.pitchMm * s - sz / 2 + ((h >>> 8) & 255) / 255 - 0.5);
        const y = Math.floor((j + 0.5) * lat.pitchMm * s - sz / 2 + ((h >>> 16) & 255) / 255 - 0.5);
        const q = h % 100;
        const c = GOLD[q < 46 ? 0 : q < 70 ? 1 : q < 88 ? 2 : q < 95 ? 3 : 4];
        p.rect(x, y, x + sz, y + sz, c);
        if (cnt > 1) {
          // a heap: more flakes around
          for (let e = 1; e < cnt; e++) {
            const he = hash4(78, i, j, e);
            const ex = x + ((he % 3) - 1) * sz;
            const ey = y + (((he >>> 4) % 3) - 1) * sz;
            p.rect(ex, ey, ex + sz, ey + sz, GOLD[(he >>> 9) % 5]);
          }
        }
      }
    }
  }
}

/** Flakes in the air: a dark-gold streak along the way they go, and a soft shadow that says how high they are. */
export function drawMoving(p: Pic, sim: Blow2, s: number): void {
  for (let k = 0; k < sim.n; k++) {
    const x = sim.px[k] * s;
    const y = sim.py[k] * s;
    const z = Math.max(0, sim.pz[k]);
    p.px(x + z * s * 0.35, y + z * s * 0.35, [90, 90, 100], 0.35);
    const len = Math.min(10, Math.sqrt(sim.vx[k] * sim.vx[k] + sim.vy[k] * sim.vy[k]) * 2.2 * s * 0.25);
    const sp = Math.sqrt(sim.vx[k] * sim.vx[k] + sim.vy[k] * sim.vy[k]) + 1e-6;
    p.line(x - (sim.vx[k] / sp) * len, y - (sim.vy[k] / sp) * len, x, y, [226, 150, 10], 0.75);
    p.px(x, y, [255, 214, 90]);
  }
}

function windAt(w: Wind, x: number, y: number): [number, number] {
  let gx = (x - w.ox) / w.cw - 0.5;
  let gy = (y - w.oy) / w.cw - 0.5;
  gx = Math.max(0, Math.min(w.nx - 1.001, gx));
  gy = Math.max(0, Math.min(w.ny - 1.001, gy));
  const i = gx | 0;
  const j = gy | 0;
  const a = gx - i;
  const b = gy - j;
  const c = j * w.nx + i;
  return [
    (w.ux[c] * (1 - a) + w.ux[c + 1] * a) * (1 - b) + (w.ux[c + w.nx] * (1 - a) + w.ux[c + w.nx + 1] * a) * b,
    (w.uy[c] * (1 - a) + w.uy[c + 1] * a) * (1 - b) + (w.uy[c + w.nx] * (1 - a) + w.uy[c + w.nx + 1] * a) * b,
  ];
}

/** Wind streaks: tracers that drift with the wind (slowed for the eye) and draw a short curved line along it. */
export class Streaks {
  private x: Float32Array;
  private y: Float32Array;
  private age: Uint16Array;
  private frame = 0;
  constructor(private readonly card: Card2, readonly count = 1400) {
    this.x = new Float32Array(count);
    this.y = new Float32Array(count);
    this.age = new Uint16Array(count);
    for (let k = 0; k < count; k++) this.respawn(k);
  }
  private respawn(k: number): void {
    this.x[k] = -6 + rnd(91, k, this.frame, 0) * (this.card.wMm + 12);
    this.y[k] = -6 + rnd(91, k, this.frame, 1) * (this.card.hMm + 12);
    this.age[k] = Math.floor(rnd(91, k, this.frame, 2) * 20);
  }
  draw(p: Pic, w: Wind, s: number, frameMs: number, colour: readonly number[] = [30, 100, 215], gain = 1): void {
    this.frame++;
    for (let k = 0; k < this.count; k++) {
      let x = this.x[k];
      let y = this.y[k];
      const [u0, v0] = windAt(w, x, y);
      const sp = Math.sqrt(u0 * u0 + v0 * v0);
      if (sp > 0.08) {
        // a streak 3 ms of wind long, in four pieces that follow the flow
        const al = Math.min(0.5, 0.07 + sp * 0.07) * gain;
        let sx = x;
        let sy = y;
        for (let q = 0; q < 4; q++) {
          const [u, v] = windAt(w, sx, sy);
          const ex = sx + u * 0.75;
          const ey = sy + v * 0.75;
          p.line(sx * s, sy * s, ex * s, ey * s, colour, al * (0.4 + 0.2 * q));
          sx = ex;
          sy = ey;
        }
      }
      // drift at a sixth of the wind (the film is slowed too)
      x += (u0 * frameMs) / 6;
      y += (v0 * frameMs) / 6;
      this.x[k] = x;
      this.y[k] = y;
      if (++this.age[k] > 40 || x < -8 || y < -8 || x > this.card.wMm + 8 || y > this.card.hMm + 8 || sp < 0.03) this.respawn(k);
    }
  }
}

/** The wind as a picture: speed as a tint (white 0 .. deep blue 6 m/s and more), streamlines on top, obstacles outlined. */
export function windPic(card: Card2, w: Wind, s: number): Pic {
  const p = cardPic(card, s);
  for (let y = 0; y < p.h; y++) {
    for (let x = 0; x < p.w; x++) {
      const [u, v] = windAt(w, (x + 0.5) / s, (y + 0.5) / s);
      const sp = Math.min(1, Math.sqrt(u * u + v * v) / 6);
      p.px(x, y, [255 - 235 * sp, 255 - 150 * sp, 255 - 60 * sp], 0.82);
    }
  }
  for (let gy = 2; gy < card.hMm; gy += 4) {
    for (let gx = 2; gx < card.wMm; gx += 4) {
      let sx = gx + (rnd(5, gx, gy, 0) - 0.5) * 3;
      let sy = gy + (rnd(5, gx, gy, 1) - 0.5) * 3;
      for (let q = 0; q < 10; q++) {
        const [u, v] = windAt(w, sx, sy);
        const sp = Math.sqrt(u * u + v * v);
        if (sp < 0.05) break;
        const ex = sx + (u / sp) * 0.6;
        const ey = sy + (v / sp) * 0.6;
        p.line(sx * s, sy * s, ex * s, ey * s, [10, 20, 60], 0.25 + 0.06 * q);
        sx = ex;
        sy = ey;
      }
    }
  }
  return p;
}
