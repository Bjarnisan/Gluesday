/**
 * Fire on a card as a grid simulation: one temperature field for the glued stack, fuel and char per level.
 * Pure (no DOM), so it can be tuned in node. Cell size CELL mm.
 *
 *   heat: conduction + loss to air + the flame + the heat of what burns
 *   pyrolysis: above the material's browning temperature paper chars (c 0..1)
 *   combustion: charred paper above ignition eats its fuel (f 1..0) and gives off heat; f = 0 is a hole
 */
import { fbm } from './noise';

export const CELL = 0.5;
export const MAT = { none: 0, card: 1, paper: 2, construction: 3, tissue: 4, foil: 5, tape: 6 } as const;

interface Fuel {
  /** browns above this */ tp: number;
  /** chars at this rate */ rp: number;
  /** ignites above this */ ti: number;
  /** burns this fraction of itself per second */ rb: number;
  /** heat given per unit of fuel burnt */ q: number;
}
const FUEL: Record<number, Fuel | null> = {
  0: null,
  1: { tp: 0.3, rp: 2.0, ti: 0.86, rb: 0.95, q: 0.65 }, // thick card: slow
  2: { tp: 0.22, rp: 5, ti: 0.48, rb: 2.6, q: 0.55 }, // paper
  3: { tp: 0.23, rp: 4.2, ti: 0.5, rb: 2.0, q: 0.7 }, // construction paper
  4: { tp: 0.13, rp: 22, ti: 0.24, rb: 14, q: 0.16 }, // tissue: at once
  5: null, // foil does not burn
  6: { tp: 0.45, rp: 1.2, ti: 0.85, rb: 0.8, q: 0.3 }, // tape mostly shrinks, drawn by the shader
};

export interface Flame {
  x: number; // mm
  y: number;
  power: number; // temperature per second at the centre
  radius: number; // mm
}

export class Sim {
  readonly T: Float32Array;
  readonly Tmax: Float32Array;
  readonly stain: Float32Array;
  readonly melt: Float32Array;
  readonly c: Float32Array[] = [];
  readonly f: Float32Array[] = [];
  readonly ember: Float32Array[] = [];
  private readonly next: Float32Array;
  private readonly heat: Float32Array;
  private readonly grain: Float32Array;
  private readonly tough: Float32Array;
  readonly w: number;
  readonly h: number;
  readonly mat: Uint8Array[];

  constructor(w: number, h: number, mat: Uint8Array[], seed = 7) {
    this.w = w;
    this.h = h;
    this.mat = mat;
    const n = w * h;
    this.T = new Float32Array(n);
    this.next = new Float32Array(n);
    this.heat = new Float32Array(n);
    this.Tmax = new Float32Array(n);
    this.stain = new Float32Array(n);
    this.melt = new Float32Array(n);
    this.grain = new Float32Array(n);
    this.tough = new Float32Array(n);
    for (let l = 0; l < mat.length; l++) {
      this.c.push(new Float32Array(n));
      this.f.push(new Float32Array(n).fill(1));
      this.ember.push(new Float32Array(n));
    }
    // paper is never even: thin spots, clumps, sizing. This is what makes the bites uneven.
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x, mx = x * CELL, my = y * CELL;
        this.grain[i] = 0.25 + 1.5 * fbm(mx / 2.2, my / 2.2, seed);
        this.tough[i] = 0.55 + 0.9 * fbm(mx / 7, my / 7, seed + 9);
      }
  }

  private covered(l: number, i: number): boolean {
    for (let k = l + 1; k < this.mat.length; k++) if (this.mat[k][i] && this.mat[k][i] !== MAT.tape && this.f[k][i] > 0) return true;
    return false;
  }

  private atEdge(l: number, x: number, y: number): boolean {
    if (l !== 0) return false;
    const { w, h } = this;
    for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const j = yy * w + xx;
      if (!this.mat[0][j] || this.f[0][j] <= 0) return true;
    }
    return false;
  }

  private present(i: number): boolean {
    for (let l = 0; l < this.mat.length; l++) if (this.mat[l][i] && this.f[l][i] > 0) return true;
    return false;
  }

  /** `wind` > 0: somebody is blowing. */
  step(dt: number, flames: Flame[], wind = 0): void {
    const { w, h, T, next, heat } = this;
    heat.fill(0);
    for (const fl of flames) {
      const r = Math.ceil((fl.radius * 3) / CELL), cx = Math.round(fl.x / CELL), cy = Math.round(fl.y / CELL);
      for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y++)
        for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x++) {
          const dx = x * CELL - fl.x, dy = y * CELL - fl.y;
          const r2 = (dx * dx + dy * dy) / (fl.radius * fl.radius);
          if (r2 < 9) heat[y * w + x] += fl.power * (Math.exp(-r2 / 2) - 0.011);
        }
    }
    const D = 3.2 / (CELL * CELL); // mm2/s
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const t = T[i];
        const lap = (x > 0 ? T[i - 1] : t) + (x < w - 1 ? T[i + 1] : t) + (y > 0 ? T[i - w] : t) + (y < h - 1 ? T[i + w] : t) - 4 * t;
        const has = this.present(i);
        let q = 0;
        for (let l = 0; l < this.mat.length; l++) {
          this.ember[l][i] *= 1 - 3.5 * dt;
          const fu = FUEL[this.mat[l][i]];
          if (!fu || this.f[l][i] <= 0) continue;
          const tp = fu.tp * (0.8 + 0.2 * this.tough[i]);
          // no air under a piece glued on top; a free edge has air from two sides and catches first
          const covered = this.covered(l, i);
          const edge = !covered && this.atEdge(l, x, y);
          // the glue a piece was stuck with keeps shielding the card after the piece has burnt off it
          const glued = l === 0 && !!this.mat[1][i] && this.mat[1][i] !== MAT.foil;
          if (t > tp) this.c[l][i] = Math.min(1, this.c[l][i] + (t - tp) * fu.rp * this.grain[i] * dt * (covered || glued ? 0.1 : edge ? 1.6 : 1));
          if (!covered && this.c[l][i] > 0.55 && t > fu.ti * this.tough[i] * (edge ? 0.68 : glued ? 1.8 : 1) && wind < 2) {
            const burn = Math.min(this.f[l][i], fu.rb * this.grain[i] * Math.min(1.6, t / fu.ti) * dt);
            this.f[l][i] -= burn;
            q += burn * fu.q;
            this.ember[l][i] = Math.min(1, this.ember[l][i] + burn * 14 + 0.12);
          }
        }
        const loss = (has ? 1.5 : 7) + wind * (1.5 + 2 * (i % 3));
        let v = t + D * lap * dt * (has ? 1 : 0.35) + q + heat[i] * dt * (has ? 1 : 0.4) - loss * t * dt;
        v = v > 1.6 ? 1.6 : v < 0 ? 0 : v;
        next[i] = v;
        if (v > this.Tmax[i]) this.Tmax[i] = v;
        if (v > 0.13) this.melt[i] = Math.min(1, this.melt[i] + (v - 0.13) * 5 * dt);
      }
    T.set(next);
  }

  /** Smoke rises (towards the top of the picture) from what burns or chars, and leaves a brown bloom. */
  smoke(dt: number, time: number): void {
    const { w, h, stain } = this;
    for (let y = 0; y < h; y += 1)
      for (let x = 0; x < w; x += 1) {
        const i = y * w + x;
        const src = this.T[i] - 0.34;
        if (src <= 0 || !this.present(i)) continue;
        for (let k = 3; k <= 21; k += 3) {
          const xx = Math.round(x + (fbm(y / 14 + time, k / 9, 3) - 0.5) * k * 1.1), yy = y - k;
          if (xx < 0 || yy < 0 || xx >= w) continue;
          stain[yy * w + xx] = Math.min(1, stain[yy * w + xx] + src * dt * 0.09 * (1 - k / 24));
        }
      }
  }

  gone(l: number, i: number): boolean {
    return this.mat[l][i] !== 0 && this.f[l][i] <= 0;
  }

  /** Distance (mm) from every cell to the nearest hole of level `l`, capped. */
  holeDistance(l: number, out: Float32Array): void {
    const { w, h } = this;
    const far = 40, a = CELL, d = CELL * 1.414;
    for (let i = 0; i < w * h; i++) out[i] = this.gone(l, i) ? 0 : far;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        let v = out[i];
        if (x > 0) v = Math.min(v, out[i - 1] + a);
        if (y > 0) {
          v = Math.min(v, out[i - w] + a);
          if (x > 0) v = Math.min(v, out[i - w - 1] + d);
          if (x < w - 1) v = Math.min(v, out[i - w + 1] + d);
        }
        out[i] = v;
      }
    for (let y = h - 1; y >= 0; y--)
      for (let x = w - 1; x >= 0; x--) {
        const i = y * w + x;
        let v = out[i];
        if (x < w - 1) v = Math.min(v, out[i + 1] + a);
        if (y < h - 1) {
          v = Math.min(v, out[i + w] + a);
          if (x < w - 1) v = Math.min(v, out[i + w + 1] + d);
          if (x > 0) v = Math.min(v, out[i + w - 1] + d);
        }
        out[i] = v;
      }
  }
}
