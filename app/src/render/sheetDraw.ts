/** Draws the shape of the card's sheet (sheet/card.ts) into the light on it. Its picture is uploaded once per sheet. */
import type { CardSheet } from '../sheet/card';
import { LIGHT_AT, lightSlopes, type LiftedCorner, type SheetAtRest } from '../sheet/sheet';
import type { RigGpu } from './contracts';
import type { GLKit, Mat3, Program } from './glkit';

export interface SheetFrame {
  view: Mat3;
  widthPx: number;
  heightPx: number;
  pxPerMm: number;
  /** Thickness of the bare card, mm. */
  cardH: number;
  /** Heights so far, up to date. */
  heights: WebGLTexture;
  /** How much of the light on the bend is seen, and what evens it out along x and y (sheetLight). */
  light: SheetLight;
  /** The outline, with a table around it (null: the whole rectangle is card). */
  corner: LiftedCorner | null;
  setRig(p: Program): void;
}

export interface SheetLight {
  gain: number;
  ramp: [number, number];
}

/**
 * How much a sheet changes when it leans towards the light, (relative light) per (mm per mm): 0.4 in our softest rooms, 1.5 by a candle.
 * Real rooms are lit more from one side than ours, so a soft one is taken as at least LEAN; and every slope is shown a quarter stronger than
 * it is, at most 2.2 times (creaseDraw.ts: 1.6 for the waves of a wet card).
 */
const LEAN = 1.15, GAIN_LEAST = 1.25, GAIN_MOST = 2.2;
/** From side to side a sheet by a window changes by 6-14 % in photos: the bend may take the lamp's own change neither over nor under. */
const MOST = 0.14, LEAST = 0.1;

/** How much of the bend's light the Evenness setting leaves: none on a perfectly even card. Most of it comes back early. */
export const bendLight = (unevenness: number): number => unevenness * (2 - unevenness);

const lum = (a: ArrayLike<number>, o: number): number => 0.2126 * a[o] + 0.7152 * a[o + 1] + 0.0722 * a[o + 2];
const range = (v: readonly number[]): number => Math.abs(v[0]) + Math.abs(v[1]);

/**
 * The bend is seen in how the light changes over it, and most of that is one steady change from side to side. The lamp makes one of its
 * own (capped by the setting Evenness), so together they can be far too much, or cancel and leave a dead flat sheet. This finds how much
 * of the bend's steady part to take out for that, and leaves the rest of its light, which is what looks like paper, as it is.
 */
/** `slopes`: those of lightSlopes(s), where they are known already. */
export function sheetLight(s: SheetAtRest, r: RigGpu, unevenness: number, slopes?: readonly number[]): SheetLight {
  const amount = bendLight(unevenness), [NX, NY] = LIGHT_AT;
  if (amount <= 0) return { gain: 0, ramp: [0, 0] };
  slopes ??= lightSlopes(s);
  const flat: number[] = [], bent: number[] = [];
  let leanX = 0, leanY = 0, all = 0;
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const x = ((i + 0.5) / NX) * s.w, y = ((j + 0.5) / NY) * s.h, a = slopes[2 * (j * NX + i)], b = slopes[2 * (j * NX + i) + 1], n = 1 / Math.sqrt(1 + a * a + b * b), N = [-a * n, -b * n, n];
    const sh = (v: readonly number[]): number => {
      const [p, q, z] = v, f = [1, q, z, p, p * q, q * z, 3 * z * z - 1, p * z, p * p - q * q];
      return f.reduce((t, k, m) => t + k * lum(r.sh, 3 * m), 0);
    };
    let e0 = sh([0, 0, 1]), e1 = sh(N);
    for (let k = 0; k < r.n; k++) {
      const w = r.pos[4 * k + 3], d = [r.pos[4 * k] - x * w, r.pos[4 * k + 1] - y * w, r.pos[4 * k + 2]], r2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, one = 1 / Math.sqrt(r2);
      const L = d.map((v) => v * one), up = Math.max(L[2], 1e-3), [d2, a2, back, tau] = r.fall.subarray(4 * k, 4 * k + 4);
      const e = lum(r.col, 4 * k) * ((up * back * d2) / (r2 + a2)) ** tau;
      e0 += e;
      leanX += (e * L[0]) / Math.max(L[2], 0.05);
      leanY += (e * L[1]) / Math.max(L[2], 0.05);
      e1 += (e * Math.max(0, N[0] * L[0] + N[1] * L[1] + N[2] * L[2])) / Math.max(L[2], 0.05);
    }
    const occ = 1 - r.occ[3] * Math.exp(-((x - r.occ[0]) ** 2 + (y - r.occ[1]) ** 2) * r.occ[2]);
    all += e0;
    flat.push(e0 * occ);
    bent.push(e1 / Math.max(e0, 1e-3) - 1);
  }
  const lean = Math.hypot(leanX, leanY) / Math.max(all, 1e-3), gain = amount * Math.min(GAIN_MOST, Math.max(GAIN_LEAST, LEAN / Math.max(lean, 1e-3)));
  // the steady change along x and y, as a share of the mean, over the whole sheet
  const fit = (f: (k: number) => number): [number, number] => {
    let gx = 0, gy = 0, xx = 0, yy = 0;
    for (let k = 0; k < NX * NY; k++) {
      const u = ((k % NX) + 0.5) / NX - 0.5, v = (Math.floor(k / NX) + 0.5) / NY - 0.5, z = f(k);
      gx += u * z; gy += v * z; xx += u * u; yy += v * v;
    }
    return [gx / xx, gy / yy];
  };
  const mean = flat.reduce((t, v) => t + v, 0) / flat.length || 1;
  const lamp = fit((k) => flat[k] / mean), bend = fit((k) => gain * bent[k]);
  const with_ = (q: number): number => range([lamp[0] + q * bend[0], lamp[1] + q * bend[1]]);
  // (a lamp that changes more by itself keeps its own: that is what was asked of it)
  const own = range(lamp), most = Math.max(MOST, own), least = Math.min(LEAST, own);
  let keep = 1;
  while (keep > 0 && (with_(keep) > most || with_(keep) < least)) keep -= 1 / 32;
  keep = Math.max(0, keep);
  return { gain, ramp: [(1 - keep) * bend[0], (1 - keep) * bend[1]] };
}

/** Height of the edge as the uniforms of SHEET_RIM. A card that lies flat has none. */
export function setRim(p: Program, sheet: CardSheet | null): void {
  const r = sheet?.rim ?? FLAT;
  for (let k = 0; k < 4; k++) p.f(`u_rim${k}`, r[4 * k], r[4 * k + 1], r[4 * k + 2], r[4 * k + 3]);
}
/** The outline of a card in this light: it follows the setting Evenness as the light on the bend does (null: a plain rectangle). */
export function cornerOf(sheet: CardSheet | null, unevenness: number): LiftedCorner | null {
  const inMm = sheet ? sheet.corner.inMm * bendLight(unevenness) : 0;
  return sheet && inMm > 0 ? { ...sheet.corner, inMm } : null;
}

/** The drawn back corner as the uniform of SHEET_CORNER. */
export function setCorner(p: Program, c: LiftedCorner | null, pxPerMm: number): Program {
  return p.f('u_corner', c ? c.x * pxPerMm : 0, c ? c.y * pxPerMm : 0, c ? c.run * pxPerMm : 0, c?.inMm ?? 0);
}
const FLAT = new Array<number>(16).fill(0);

export class SheetPass {
  private made: { key: string; tex: WebGLTexture } | null = null;

  constructor(private readonly kit: GLKit) {}

  private texture(s: CardSheet): WebGLTexture {
    if (this.made?.key === s.key) return this.made.tex;
    const { gl } = this.kit;
    if (this.made) gl.deleteTexture(this.made.tex);
    const m = s.map();
    const tex = this.kit.texture({ width: m.width, height: m.height, internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.FLOAT, data: m.data, filter: gl.LINEAR });
    this.made = { key: s.key, tex };
    return tex;
  }

  draw(p: Program, s: CardSheet, f: SheetFrame): void {
    const { gl } = this.kit;
    const map = this.texture(s);
    p.use();
    f.setRig(p);
    setCorner(p, f.corner, f.pxPerMm);
    p.tex('u_map', map).tex('u_hread', f.heights).mat3('u_view', f.view).f('u_size', f.widthPx, f.heightPx).f('u_pxPerMm', f.pxPerMm).f('u_cardH', f.cardH)
      .f('u_gain', f.light.gain).f('u_even', ...f.light.ramp);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.DST_COLOR, gl.SRC_COLOR, gl.ZERO, gl.ONE);
    this.kit.drawQuad();
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  rest(): void {
    if (this.made) this.kit.gl.deleteTexture(this.made.tex);
    this.made = null;
  }
}
