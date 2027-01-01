/**
 * Fire on a card as a grid simulation: one temperature field for the glued stack, fuel and char per level
 * (level 0 = the card, then what is stacked on it). Pure (no DOM), so it can be tested in node.
 *
 *   heat: conduction + loss to air + the flame + the heat of what burns
 *   pyrolysis: above the material's browning temperature paper chars (c 0..1)
 *   combustion: charred paper above ignition eats its fuel (f 1..0) and gives off heat; f = 0 is a hole
 */
import { finish } from '../util/steps';
import { fbm, vnoise } from './noise';

export const LEVELS = 4;
export const MAT = { none: 0, card: 1, paper: 2, construction: 3, tissue: 4, foil: 5, tape: 6, plastic: 7 } as const;
/** The whole card must never burn up: the fire goes out by itself while this much of it is still there. */
export const MOST = 0.42;
/** Below this much fuel a spot is drawn as a hole (grid.ts goneAt; build/burnPiece.ts cuts at the same place). */
export const HOLE_F = 0.5;
/** Never burns; heat only darkens and softens it (kitchen foil, buttons, eyes). */
export const incombustible = (mat: number): boolean => mat === MAT.foil || mat === MAT.plastic;

interface Fuel {
  /** browns above this */ tp: number;
  /** chars at this rate */ rp: number;
  /** ignites above this */ ti: number;
  /** burns this fraction of itself per second */ rb: number;
  /** heat given per unit of fuel burnt */ q: number;
}
/** Paper that is slow to burn browns at least this fast: a clump is no pale patch in the brown. */
const BROWNS = 0.5;
const FUEL: (Fuel | null)[] = [
  null,
  { tp: 0.3, rp: 2.4, ti: 0.8, rb: 0.95, q: 0.65 }, // thick card: slow, but a second held still goes through
  { tp: 0.22, rp: 5, ti: 0.48, rb: 2.6, q: 0.55 }, // paper
  { tp: 0.23, rp: 4.2, ti: 0.5, rb: 2.0, q: 0.7 }, // construction paper
  { tp: 0.13, rp: 22, ti: 0.24, rb: 14, q: 0.16 }, // tissue: at once
  null, // foil does not burn
  { tp: 0.45, rp: 1.2, ti: 0.85, rb: 0.8, q: 0.3 }, // tape mostly shrinks
  null, // plastic: melts and blackens (buttons, eyes)
];

export interface Flame {
  x: number; // mm
  y: number;
  power: number; // temperature per second at the centre
  radius: number; // mm
}

export interface SimState {
  Tmax: Float32Array;
  melt: Float32Array;
  c: Float32Array[];
  f: Float32Array[];
  goneCells: number;
}

/** What the marks of a fire are read from: no more than this goes to a worker (burn/result.ts). */
export interface SimParts {
  mat: Uint8Array[];
  c: Float32Array[];
  f: Float32Array[];
  had: Float32Array[];
  Tmax: Float32Array;
  melt: Float32Array;
}

/** A part cut loose that is smaller than this share of the card is a scrap and falls away. */
export const SCRAP = 1 / 8;

/** Each cell becomes the least (`most` = 0) or the greatest (1) within a square of `r` cells; off the card there is nothing. */
function spread(a: Uint8Array, w: number, h: number, r: number, most: 0 | 1): Uint8Array {
  const pass = (from: Uint8Array, dx: 0 | 1): Uint8Array => {
    // (how many of the 2r + 1 cells round each one are there, counted along the line)
    const to = new Uint8Array(w * h), lines = dx ? h : w, len = dx ? w : h, step = dx ? 1 : w, next = dx ? w : 1, enough = most ? 1 : 2 * r + 1;
    for (let l = 0; l < lines; l++) {
      let there = 0;
      for (let i = 0; i < Math.min(r, len); i++) there += from[l * next + i * step];
      for (let i = 0; i < len; i++) {
        if (i + r < len) there += from[l * next + (i + r) * step];
        to[l * next + i * step] = there >= enough ? 1 : 0;
        if (i - r >= 0) there -= from[l * next + (i - r) * step];
      }
    }
    return to;
  };
  return pass(pass(a, 1), 0);
}

export class Sim {
  readonly T: Float32Array;
  readonly Tmax: Float32Array;
  readonly melt: Float32Array;
  readonly mat: Uint8Array[] = [];
  /** how fast this spot burns for its thickness (1 = the reference sheet) */
  readonly rate: Float32Array[] = [];
  readonly c: Float32Array[] = [];
  readonly f: Float32Array[] = [];
  /** how brown an earlier fire left it */
  readonly had: Float32Array[] = [];
  readonly ember: Float32Array[] = [];
  /** 1 = may catch fire (a steady hand keeps the fire where it pointed) */
  readonly allow: Uint8Array;
  /** Card cells that have burnt right through. */
  goneCells = 0;
  /** Something is burning right now. */
  burning = false;
  private readonly next: Float32Array;
  private readonly heat: Float32Array;
  private readonly grain: Float32Array;
  private readonly tough: Float32Array;
  /** The box of cells that are warm: only there is anything to do. */
  private x0 = 1e9;
  private y0 = 1e9;
  private x1 = -1;
  private y1 = -1;

  /** @param cell side of one cell, mm. `seed` null: `uneven` must be run before anything burns. `was`: a fire that is out, to read its
   *  marks and let what hangs loose fall: it cannot burn on. */
  constructor(readonly w: number, readonly h: number, readonly cell: number, seed: number | null = 7, was?: SimParts) {
    const n = w * h, none = new Float32Array(0), burns = was ? 0 : n;
    this.T = new Float32Array(burns);
    this.next = new Float32Array(burns);
    this.heat = new Float32Array(burns);
    this.Tmax = was?.Tmax ?? new Float32Array(n);
    this.melt = was?.melt ?? new Float32Array(n);
    this.grain = new Float32Array(burns);
    this.tough = new Float32Array(burns);
    this.allow = new Uint8Array(burns);
    for (let l = 0; l < LEVELS; l++) {
      this.mat.push(was?.mat[l] ?? new Uint8Array(n));
      this.c.push(was?.c[l] ?? new Float32Array(n));
      this.f.push(was?.f[l] ?? new Float32Array(n).fill(1));
      this.had.push(was?.had[l] ?? new Float32Array(n));
      this.rate.push(was ? none : new Float32Array(n).fill(1));
      this.ember.push(was ? none : new Float32Array(n));
    }
    if (!was && seed !== null) finish(this.uneven(seed));
  }

  /** How the paper burns from spot to spot. */
  *uneven(seed: number): Generator<void, void> {
    const { w, h, cell } = this;
    // paper is never even: thin spots, clumps, sizing. Heat evens out what is small, so the fire's edge runs in long arcs (its fine teeth: burn/rag.ts).
    for (let y = 0; y < h; y++) {
      if (y % 8 === 0) yield;
      for (let x = 0; x < w; x++) {
        const i = y * w + x, mx = x * cell, my = y * cell;
        // (and weak lines here and there, along which it runs ahead: a notch, a corner)
        const weak = Math.max(0, 1 - Math.abs(vnoise(mx / 8, my / 8, seed + 21) - 0.5) * 11) * Math.min(1, Math.max(0, 4 * vnoise(mx / 11, my / 11, seed + 22) - 1.9));
        // (one hole comes out nearly round, the next one lobed)
        const l = Math.min(1, Math.max(0, (vnoise(mx / 24, my / 24, seed + 31) - 0.2) / 0.65)), lobed = l * l * (3 - 2 * l);
        this.grain[i] = Math.max(0.12, 0.95 + 0.4 * fbm(mx / 2.2, my / 2.2, seed) + (0.8 + 4 * lobed) * (fbm(mx / 7, my / 7, seed + 4) - 0.5) + (0.4 + 2.4 * lobed) * weak);
        this.tough[i] = Math.max(0.3, -0.55 + 3 * fbm(mx / 9, my / 9, seed + 9) - 0.45 * weak);
      }
    }
  }

  /** Lets the cells within `r` mm of a point burn (all of them for r = Infinity). */
  permit(x: number, y: number, r: number): void {
    const { w, h, cell, allow } = this;
    if (!Number.isFinite(r)) return void allow.fill(1);
    const cx = x / cell, cy = y / cell, rc = r / cell;
    for (let j = Math.max(0, Math.floor(cy - rc)); j <= Math.min(h - 1, Math.ceil(cy + rc)); j++)
      for (let i = Math.max(0, Math.floor(cx - rc)); i <= Math.min(w - 1, Math.ceil(cx + rc)); i++)
        if ((i - cx) ** 2 + (j - cy) ** 2 <= rc * rc) allow[j * w + i] = 1;
  }

  private covered(l: number, i: number): boolean {
    for (let k = l + 1; k < LEVELS; k++) if (this.mat[k][i] && this.mat[k][i] !== MAT.tape && this.f[k][i] > 0) return true;
    return false;
  }

  private atEdge(l: number, x: number, y: number): boolean {
    if (l !== 0) return false;
    const { w, h } = this;
    const d = Math.round(1 / this.cell);
    for (let k = 0; k < 4; k++) {
      const xx = x + (k === 0 ? d : k === 1 ? -d : 0), yy = y + (k === 2 ? d : k === 3 ? -d : 0);
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) return true;
      const j = yy * w + xx;
      if (!this.mat[0][j] || this.f[0][j] <= 0) return true;
    }
    return false;
  }

  private present(i: number): boolean {
    for (let l = 0; l < LEVELS; l++) if (this.mat[l][i] && this.f[l][i] > 0) return true;
    return false;
  }

  /** `wind` > 0: somebody is blowing (or the flame is being put out). */
  step(dt: number, flames: Flame[], wind = 0): void {
    const { w, h, T, next, heat, cell } = this;
    for (const fl of flames) {
      const r = Math.ceil((fl.radius * 3) / cell), cx = Math.round(fl.x / cell), cy = Math.round(fl.y / cell);
      this.x0 = Math.max(0, Math.min(this.x0, cx - r));
      this.y0 = Math.max(0, Math.min(this.y0, cy - r));
      this.x1 = Math.min(w - 1, Math.max(this.x1, cx + r));
      this.y1 = Math.min(h - 1, Math.max(this.y1, cy + r));
    }
    this.burning = false;
    const bx0 = this.x0, by0 = this.y0, bx1 = this.x1, by1 = this.y1;
    if (bx1 < bx0 || by1 < by0) return;
    for (let y = by0; y <= by1; y++) heat.fill(0, y * w + bx0, y * w + bx1 + 1);
    for (const fl of flames) {
      const r = Math.ceil((fl.radius * 3) / cell), cx = Math.round(fl.x / cell), cy = Math.round(fl.y / cell);
      for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y++)
        for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x++) {
          const dx = x * cell - fl.x, dy = y * cell - fl.y;
          const r2 = (dx * dx + dy * dy) / (fl.radius * fl.radius);
          if (r2 < 9) heat[y * w + x] += fl.power * (Math.exp(-r2 / 2) - 0.011);
        }
    }
    const D = 3.2 / (cell * cell); // mm2/s
    let nx0 = 1e9, ny0 = 1e9, nx1 = -1, ny1 = -1;
    for (let y = by0; y <= by1; y++)
      for (let x = bx0; x <= bx1; x++) {
        const i = y * w + x;
        const t = T[i];
        const lap = (x > 0 ? T[i - 1] : t) + (x < w - 1 ? T[i + 1] : t) + (y > 0 ? T[i - w] : t) + (y < h - 1 ? T[i + w] : t) - 4 * t;
        const has = this.present(i);
        let q = 0;
        for (let l = 0; l < LEVELS; l++) {
          this.ember[l][i] *= 1 - 3.5 * dt;
          const fu = FUEL[this.mat[l][i]];
          if (!fu || this.f[l][i] <= 0 || t < 0.1) continue;
          const tp = fu.tp * (0.8 + 0.2 * this.tough[i]);
          // no air under a piece glued on top; a free edge has air from two sides and catches first
          const covered = this.covered(l, i);
          const edge = !covered && this.atEdge(l, x, y);
          // the glue a piece was stuck with keeps shielding the card after the piece has burnt off it
          const glued = l === 0 && !!this.mat[1][i] && this.mat[1][i] !== MAT.foil;
          const k = this.rate[l][i];
          if (t > tp) this.c[l][i] = Math.min(1, this.c[l][i] + (t - tp) * fu.rp * k * Math.max(BROWNS, this.grain[i]) * dt * (covered || glued ? 0.1 : edge ? 1.6 : 1));
          if (this.allow[i] && !covered && this.c[l][i] > 0.55 && t > fu.ti * this.tough[i] * (edge ? 0.68 : glued ? 1.8 : 1) && wind < 2) {
            const burn = Math.min(this.f[l][i], fu.rb * k * this.grain[i] * Math.min(1.6, t / fu.ti) * dt);
            this.f[l][i] -= burn;
            if (l === 0 && this.f[l][i] <= 0) this.goneCells++;
            q += burn * fu.q;
            this.ember[l][i] = Math.min(1, this.ember[l][i] + burn * 14 + 0.12);
            this.burning = true;
          }
        }
        const loss = (has ? 1.5 : 7) + wind * (1.5 + 2 * (i % 3));
        let v = t + D * lap * dt * (has ? 1 : 0.35) + q + heat[i] * dt * (has ? 1 : 0.4) - loss * t * dt;
        v = v > 1.6 ? 1.6 : v < 0 ? 0 : v;
        next[i] = v;
        if (v > this.Tmax[i]) this.Tmax[i] = v;
        if (v > 0.13) this.melt[i] = Math.min(1, this.melt[i] + (v - 0.13) * 5 * dt);
        if (v > 0.02) {
          if (x < nx0) nx0 = x;
          if (x > nx1) nx1 = x;
          if (y < ny0) ny0 = y;
          if (y > ny1) ny1 = y;
        }
      }
    for (let y = by0; y <= by1; y++) T.set(next.subarray(y * w + bx0, y * w + bx1 + 1), y * w + bx0);
    // the box grows by a cell or two a step, which is faster than heat travels
    this.x0 = nx1 < 0 ? 1e9 : Math.max(0, nx0 - 2);
    this.y0 = nx1 < 0 ? 1e9 : Math.max(0, ny0 - 2);
    this.x1 = nx1 < 0 ? -1 : Math.min(w - 1, nx1 + 2);
    this.y1 = nx1 < 0 ? -1 : Math.min(h - 1, ny1 + 2);
  }

  /** How much of the card itself shows as a hole, 0..1: what the eye would count, not only the fuel used up. */
  cardGone(): number {
    let n = 0;
    for (let i = 0; i < this.w * this.h; i++) if (this.f[0][i] < HOLE_F) n++;
    return n / this.cardCells();
  }

  /** How many cells the card has: fewer than the grid when it is not a rectangle (grid.ts lays it out before the fire starts). */
  cardCells(): number {
    if (!this.cells) for (const m of this.mat[0]) if (m) this.cells++;
    return this.cells || this.w * this.h;
  }
  private cells = 0;

  /** One moment of a match held to the card. Past MOST the fire goes out, whatever the hand does: true = spent. */
  stepHeld(dt: number, flames: Flame[], wind: number): boolean {
    let spent = this.cardGone() >= MOST;
    const steps = Math.max(1, Math.ceil(dt / 0.01));
    for (let i = 0; i < steps; i++) {
      this.step(dt / steps, spent ? [] : flames, spent ? 3.2 : wind);
      spent ||= this.cardGone() >= MOST;
    }
    return spent;
  }

  /**
   * What the fire has left hanging on nothing: charred slivers too thin to stand crumble, and scraps cut loose all
   * round fall away. The whole stack counts as one (a scrap stays while something glued across it still holds it).
   * Called once the fire is out; returns the number of places where something came off.
   */
  crumble(): number {
    const { w, h } = this;
    const n = w * h;
    const there = (l: number, i: number): boolean => this.mat[l][i] !== 0 && (this.f[l][i] >= HOLE_F || incombustible(this.mat[l][i]));
    const solid = new Uint8Array(n);
    let holes = 0;
    for (let i = 0; i < n; i++) {
      let any = false;
      for (let l = 0; l < LEVELS && !any; l++) any = there(l, i);
      if (any) solid[i] = 1;
      else holes++;
    }
    if (!holes) return 0;
    let off = 0;
    const drop = (i: number): void => {
      let any = false;
      for (let l = 0; l < LEVELS; l++) {
        if (!there(l, i) || incombustible(this.mat[l][i])) continue;
        this.f[l][i] = 0;
        if (l === 0) this.goneCells++;
        any = true;
      }
      solid[i] = 0;
      if (any) off++;
    };
    // (what an earlier fire left standing stays, unless this one was at it too)
    // slivers: what a square of about 3.5 mm cannot be laid on without hanging over, and is charred right through
    const r = Math.max(1, Math.round(1.7 / this.cell));
    const core = spread(solid, w, h, r, 0);
    const sound = spread(core, w, h, r, 1);
    for (let i = 0; i < n; i++) if (solid[i] && !sound[i] && (this.Tmax[i] > 0.1 || !this.had.some((a) => a[i] > 0)) && this.mat.every((_, l) => !there(l, i) || this.c[l][i] > 0.55)) drop(i);
    // scraps: everything not joined to the largest part, when it is a scrap (not half of the card)
    const part = new Int32Array(n);
    const sizes = [0];
    const todo: number[] = [];
    for (let start = 0; start < n; start++) {
      if (!solid[start] || part[start]) continue;
      const id = sizes.length;
      let size = 0;
      part[start] = id;
      todo.push(start);
      while (todo.length) {
        const i = todo.pop()!;
        size++;
        const x = i % w;
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
          if (j >= 0 && j < n && solid[j] && !part[j]) {
            part[j] = id;
            todo.push(j);
          }
      }
      sizes.push(size);
    }
    const largest = sizes.indexOf(Math.max(...sizes));
    for (let i = 0; i < n; i++) if (part[i] && part[i] !== largest && sizes[part[i]] < n * SCRAP) drop(i);
    return off;
  }

  /** What the fire has done so far, to put back after an undo. */
  snapshot(): SimState {
    return { Tmax: this.Tmax.slice(), melt: this.melt.slice(), c: this.c.map((a) => a.slice()), f: this.f.map((a) => a.slice()), goneCells: this.goneCells };
  }

  /** The fire as it was, stone cold. */
  restore(s: SimState): void {
    this.Tmax.set(s.Tmax);
    this.melt.set(s.melt);
    s.c.forEach((a, l) => this.c[l].set(a));
    s.f.forEach((a, l) => this.f[l].set(a));
    this.goneCells = s.goneCells;
    this.cool();
  }

  /** Cold again: a new match starts from the marks alone. */
  cool(): void {
    this.T.fill(0);
    this.allow.fill(0);
    for (const e of this.ember) e.fill(0);
    this.burning = false;
    this.x0 = this.y0 = 1e9;
    this.x1 = this.y1 = -1;
  }

  gone(l: number, i: number): boolean {
    return this.mat[l][i] !== 0 && this.f[l][i] <= 0;
  }

  /** How brown a spot is, 0..1: what stays on the card (the live view and the saved picture both read it). */
  scorch(l: number, i: number): number {
    const t = this.Tmax[i];
    if (this.mat[l][i] === MAT.foil) return Math.min(1, Math.max(0, (t - 0.12) * 1.3));
    if (this.mat[l][i] === MAT.plastic) return Math.min(1, Math.max(0, (t - 0.18) * 1.8));
    // (what charred right through is not all one brown: the hotter it was, the darker)
    const tp = FUEL[this.mat[l][i]]?.tp ?? 0.3;
    return Math.min(1, Math.max(0, this.had[l][i], Math.min(this.c[l][i] * 0.85, (0.24 * (t - 0.5 * tp)) / tp), Math.min(0.4, (t - 0.16) * 0.9 * 0.5)));
  }

  /** Distance (mm) from every cell to the edge of the nearest hole of level `l`, capped. */
  holeDistance(l: number, out: Float32Array): void {
    const { w, h } = this;
    const far = 40, a = this.cell, d = a * 1.414;
    // (from where it is drawn as a hole; half a cell of that is the hole's)
    for (let i = 0; i < w * h; i++) out[i] = this.mat[l][i] && this.f[l][i] < HOLE_F ? -a / 2 : far;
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
