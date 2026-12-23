/**
 * The wind over the card (sim2), two models behind one interface:
 *
 *  GridWind   a real flow on a coarse grid. The air next to the card is one thin layer (thickness LAYER_MM); the jet pours
 *             into it where it hits (a mass source with the jet's own sideways momentum, breath.ts), the layer is kept
 *             incompressible by a pressure solve on a staggered grid, and whatever stands up from the card takes away part
 *             of the layer's cross-section (`cap`), so part of the flow goes round it. MEASURED FAULT: the rest squeezes
 *             through the nearly closed cells faster than the jet itself and there is no calm wake behind. The jet's
 *             swirls are put in at the source and then carried, turned and stretched by the flow itself. Semi-Lagrangian
 *             advection (always stable), red-black SOR with a fixed number of sweeps and a warm start.
 *  CheapWind  no flow solve: the same jet, a formula for the wall jet behind it (it remembers its peak along each ray from
 *             the mouth and decays), a sideways spread round the aim point, curl noise for swirls (divergence-free by
 *             construction, faded out at obstacles: Bridson et al. 2007) and a slip that takes away the part of the wind
 *             that blows into an obstacle.
 *
 * Both give, per cell: the wind along the card `ux, uy` (m/s, the peak speed of the wall jet about 1 mm up) and `dn`, the
 * jet's flux into the layer (m/s; the downdraught that presses flakes on the card where the breath lands).
 * What a thin step does to the air right at the surface (the calm pocket behind a 0.3 mm paper edge) is far below this
 * grid: shelter.ts adds it for both models.
 *
 * Units: mm, ms, m/s (= mm/ms). Pure and DOM-free; arithmetic only; Float32 everywhere, so every engine gives the same bytes.
 */
import type { Card2 } from './card';
import * as breath from './breath';
import type { BlowPlan, Pose } from './breath';
import * as det from './det';

// Local names for helpers called per flake (as in blow2.ts): vitest's module runner reaches imports through getters,
// which would keep them from being inlined. In the app and in plain Node this changes nothing.
const { jetAt, jetGust, poseAt, COS_A, LIP_D } = breath;
const { bell, noise3 } = det;

/** Thickness of the layer the jet pours into (mm): sets how fast a given flux spreads. ESTIMATE (wall jet half height near impact). */
export const LAYER_MM = 6;
/** Something this tall (mm, above its surroundings) blocks the near-surface air as far as the model lets it. */
export const BLOCK_MM = 2;
export const CAP_MIN = 0.12;
/** Decay length of the wall jet by entrainment and friction (mm). ESTIMATE, fitted so the speed halves about 100 mm downwind. */
export const DECAY_MM = 220;
export const MARGIN_MM = 8;

export interface Wind {
  readonly kind: 'grid' | 'cheap';
  cw: number;
  nx: number;
  ny: number;
  /** Card mm of the corner of cell (0, 0). */
  ox: number;
  oy: number;
  ux: Float32Array;
  uy: Float32Array;
  dn: Float32Array;
  /** Open share of each cell, CAP_MIN..1. */
  cap: Float32Array;
  /** Advances the wind over [tMs, tMs + dtMs]. */
  advance(tMs: number, dtMs: number): void;
}

/** Open share of every wind cell: what stands above its surroundings (a 5 mm blur of the height) blocks. */
export function capacityOf(card: Card2, cw: number, nx: number, ny: number, ox: number, oy: number): Float32Array {
  const mean = new Float32Array(nx * ny);
  const per = cw / card.cell;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const x0 = Math.round(((i * cw + ox) / card.cell));
      const y0 = Math.round(((j * cw + oy) / card.cell));
      let s = 0;
      let n = 0;
      for (let b = 0; b < per; b++) {
        const y = y0 + b;
        if (y < 0 || y >= card.fh) continue;
        for (let a = 0; a < per; a++) {
          const x = x0 + a;
          if (x < 0 || x >= card.fw) continue;
          s += card.h[y * card.fw + x];
          n++;
        }
      }
      mean[j * nx + i] = n ? s / n : 0;
    }
  }
  // surroundings: two box blurs of radius about 2.5 mm
  const r = Math.max(1, Math.round(2.5 / cw));
  let a = mean;
  for (let pass = 0; pass < 2; pass++) {
    const tmp = new Float32Array(nx * ny);
    const out = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        let s = 0;
        let n = 0;
        for (let k = Math.max(0, i - r); k <= Math.min(nx - 1, i + r); k++) {
          s += a[j * nx + k];
          n++;
        }
        tmp[j * nx + i] = s / n;
      }
    }
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        let s = 0;
        let n = 0;
        for (let k = Math.max(0, j - r); k <= Math.min(ny - 1, j + r); k++) {
          s += tmp[k * nx + i];
          n++;
        }
        out[j * nx + i] = s / n;
      }
    }
    a = out;
  }
  const cap = new Float32Array(nx * ny);
  for (let i = 0; i < nx * ny; i++) {
    const rel = Math.max(0, mean[i] - a[i]);
    cap[i] = Math.max(CAP_MIN, 1 - rel / BLOCK_MM);
  }
  return cap;
}

function gridDims(card: Card2, cw: number): { nx: number; ny: number; ox: number; oy: number } {
  const m = Math.ceil(MARGIN_MM / cw);
  return { nx: Math.ceil(card.wMm / cw) + 2 * m, ny: Math.ceil(card.hMm / cw) + 2 * m, ox: -m * cw, oy: -m * cw };
}

/** The jet with its swirls on the wind cells: `src` flux (m/s), `jx, jy` velocity along the card. Returns the cell box it touched. */
class JetStamp {
  readonly src: Float32Array;
  readonly jx: Float32Array;
  readonly jy: Float32Array;
  box: [number, number, number, number] = [0, 0, -1, -1];
  private readonly g = new Float32Array(2);
  private gust = new Float32Array(0);
  private readonly w: { cw: number; nx: number; ny: number; ox: number; oy: number };
  private readonly plan: BlowPlan;
  constructor(w: { cw: number; nx: number; ny: number; ox: number; oy: number }, plan: BlowPlan) {
    this.w = w;
    this.plan = plan;
    this.src = new Float32Array(w.nx * w.ny);
    this.jx = new Float32Array(w.nx * w.ny);
    this.jy = new Float32Array(w.nx * w.ny);
  }
  stamp(pose: Pose | null, tMs: number): void {
    const { cw, nx, ny, ox, oy } = this.w;
    const [bi0, bj0, bi1, bj1] = this.box;
    for (let j = bj0; j <= bj1; j++) {
      this.src.fill(0, j * nx + bi0, j * nx + bi1 + 1);
      this.jx.fill(0, j * nx + bi0, j * nx + bi1 + 1);
      this.jy.fill(0, j * nx + bi0, j * nx + bi1 + 1);
    }
    if (!pose || pose.u0 < 0.05) {
      this.box = [0, 0, -1, -1];
      return;
    }
    // the footprint: an ellipse round the aim point, long along the jet (the jet meets the card at 30 degrees)
    const R = 0.107 * pose.dist * 2.6;
    const ex = Math.abs(pose.wx) * R * 2.4 + Math.abs(pose.wy) * R;
    const ey = Math.abs(pose.wy) * R * 2.4 + Math.abs(pose.wx) * R;
    const i0 = Math.max(0, Math.floor((pose.ax - ex - ox) / cw));
    const i1 = Math.min(nx - 1, Math.ceil((pose.ax + ex - ox) / cw));
    const j0 = Math.max(0, Math.floor((pose.ay - ey - oy) / cw));
    const j1 = Math.min(ny - 1, Math.ceil((pose.ay + ey - oy) / cw));
    this.box = [i0, j0, i1, j1];
    if (i1 < i0 || j1 < j0) return;
    // swirls on a coarse lattice (every GN cells), read bilinearly
    const GN = Math.max(1, Math.round(3 / cw));
    const gw = Math.floor((i1 - i0) / GN) + 2;
    const gh = Math.floor((j1 - j0) / GN) + 2;
    if (this.gust.length < gw * gh * 2) this.gust = new Float32Array(gw * gh * 2);
    const gu = this.gust;
    const seed = (this.plan.p.seed ^ Math.imul(pose.b + 1, 0x1b873593)) >>> 0;
    for (let b = 0; b < gh; b++) {
      for (let a = 0; a < gw; a++) {
        jetGust(seed, pose, this.plan.turb, (i0 + a * GN + 0.5) * cw + ox, (j0 + b * GN + 0.5) * cw + oy, tMs, this.g);
        gu[(b * gw + a) * 2] = this.g[0];
        gu[(b * gw + a) * 2 + 1] = this.g[1];
      }
    }
    for (let j = j0; j <= j1; j++) {
      const gy = (j - j0) / GN;
      const b = Math.floor(gy);
      const fy = gy - b;
      for (let i = i0; i <= i1; i++) {
        const hit = jetAt(pose, (i + 0.5) * cw + ox, (j + 0.5) * cw + oy);
        if (hit.s < 0.004) continue;
        const gx = (i - i0) / GN;
        const a = Math.floor(gx);
        const fx = gx - a;
        const k = (b * gw + a) * 2;
        const k2 = k + gw * 2;
        const m = (gu[k] * (1 - fx) + gu[k + 2] * fx) * (1 - fy) + (gu[k2] * (1 - fx) + gu[k2 + 2] * fx) * fy;
        const sd = (gu[k + 1] * (1 - fx) + gu[k + 3] * fx) * (1 - fy) + (gu[k2 + 1] * (1 - fx) + gu[k2 + 3] * fx) * fy;
        const c = j * nx + i;
        this.src[c] = hit.s * m;
        this.jx[c] = (hit.tx - sd * hit.ty) * m;
        this.jy[c] = (hit.ty + sd * hit.tx) * m;
      }
    }
  }
}

export interface GridOpts {
  /** Cell size in mm (1 = the careful one, 2 = quick). */
  cw?: number;
  /** Pressure sweeps per step. */
  sweeps?: number;
  /** One straight step back when carrying the velocity (default for cells above 1 mm). */
  quick?: boolean;
}

export class GridWind implements Wind {
  readonly kind = 'grid' as const;
  cw: number;
  nx: number;
  ny: number;
  ox: number;
  oy: number;
  ux: Float32Array;
  uy: Float32Array;
  dn: Float32Array;
  cap: Float32Array;
  /** Face velocities: u at (i, j + 1/2), v at (i + 1/2, j). */
  u: Float32Array;
  v: Float32Array;
  private u2: Float32Array;
  private v2: Float32Array;
  private p: Float32Array;
  private cu: Float32Array;
  private cv: Float32Array;
  private csum: Float32Array;
  private div: Float32Array;
  private jet: JetStamp;
  private sweeps: number;
  private quick: boolean;
  /** Largest divergence left after the last pressure solve, as a share of the largest source (a health figure). */
  residual = 0;

  private readonly plan: BlowPlan;

  constructor(card: Card2, plan: BlowPlan, opts: GridOpts = {}) {
    this.plan = plan;
    this.cw = opts.cw ?? 1;
    this.sweeps = opts.sweeps ?? 24;
    this.quick = opts.quick ?? this.cw > 1;
    const d = gridDims(card, this.cw);
    const { nx, ny } = d;
    this.nx = nx;
    this.ny = ny;
    this.ox = d.ox;
    this.oy = d.oy;
    this.cap = capacityOf(card, this.cw, nx, ny, d.ox, d.oy);
    this.ux = new Float32Array(nx * ny);
    this.uy = new Float32Array(nx * ny);
    this.u = new Float32Array((nx + 1) * ny);
    this.v = new Float32Array(nx * (ny + 1));
    this.u2 = new Float32Array((nx + 1) * ny);
    this.v2 = new Float32Array(nx * (ny + 1));
    this.p = new Float32Array(nx * ny);
    this.div = new Float32Array(nx * ny);
    this.cu = new Float32Array((nx + 1) * ny).fill(1);
    this.cv = new Float32Array(nx * (ny + 1)).fill(1);
    this.csum = new Float32Array(nx * ny);
    const cap = this.cap;
    for (let j = 0; j < ny; j++) for (let i = 1; i < nx; i++) this.cu[j * (nx + 1) + i] = Math.min(cap[j * nx + i - 1], cap[j * nx + i]);
    for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) this.cv[j * nx + i] = Math.min(cap[(j - 1) * nx + i], cap[j * nx + i]);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        this.csum[j * nx + i] = this.cu[j * (nx + 1) + i] + this.cu[j * (nx + 1) + i + 1] + this.cv[j * nx + i] + this.cv[(j + 1) * nx + i];
      }
    }
    this.jet = new JetStamp(this, plan);
    this.dn = this.jet.src;
  }

  /** u at a point in cell units (x across faces, y in cell rows). */
  private sampleU(x: number, y: number): number {
    const nx1 = this.nx + 1;
    let fx = x;
    let fy = y - 0.5;
    if (fx < 0) fx = 0;
    else if (fx > this.nx) fx = this.nx;
    if (fy < 0) fy = 0;
    else if (fy > this.ny - 1) fy = this.ny - 1;
    let i = fx | 0;
    let j = fy | 0;
    if (i >= this.nx) i = this.nx - 1;
    if (j >= this.ny - 1) j = Math.max(0, this.ny - 2);
    const a = fx - i;
    const b = fy - j;
    const k = j * nx1 + i;
    const u = this.u;
    return (u[k] * (1 - a) + u[k + 1] * a) * (1 - b) + (u[k + nx1] * (1 - a) + u[k + nx1 + 1] * a) * b;
  }
  private sampleV(x: number, y: number): number {
    const nx = this.nx;
    let fx = x - 0.5;
    let fy = y;
    if (fx < 0) fx = 0;
    else if (fx > nx - 1) fx = nx - 1;
    if (fy < 0) fy = 0;
    else if (fy > this.ny) fy = this.ny;
    let i = fx | 0;
    let j = fy | 0;
    if (i >= nx - 1) i = Math.max(0, nx - 2);
    if (j >= this.ny) j = this.ny - 1;
    const a = fx - i;
    const b = fy - j;
    const k = j * nx + i;
    const v = this.v;
    return (v[k] * (1 - a) + v[k + 1] * a) * (1 - b) + (v[k + nx] * (1 - a) + v[k + nx + 1] * a) * b;
  }

  advance(tMs: number, dtMs: number): void {
    const { nx, ny, cw } = this;
    const nx1 = nx + 1;
    const pose = poseAt(this.plan, tMs + dtMs / 2);
    this.jet.stamp(pose, tMs + dtMs / 2);
    const src = this.jet.src;
    const jx = this.jet.jx;
    const jy = this.jet.jy;
    const k = dtMs / cw;
    // 1. carry the velocity along itself
    const u = this.u;
    const v = this.v;
    const u2 = this.u2;
    const v2 = this.v2;
    const cxu = this.ux;
    const cyu = this.uy;
    if (this.quick) {
      // the quick way: one straight step back, with the cross speed read from the cell centres of the last step
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i <= nx; i++) {
          const idx = j * nx1 + i;
          const uu = u[idx];
          const vv = 0.5 * (cyu[j * nx + (i > 0 ? i - 1 : 0)] + cyu[j * nx + (i < nx ? i : nx - 1)]);
          u2[idx] = uu === 0 && vv === 0 ? 0 : this.sampleU(i - k * uu, j + 0.5 - k * vv);
        }
      }
      for (let j = 0; j <= ny; j++) {
        for (let i = 0; i < nx; i++) {
          const idx = j * nx + i;
          const vv = v[idx];
          const uu = 0.5 * (cxu[(j > 0 ? j - 1 : 0) * nx + i] + cxu[(j < ny ? j : ny - 1) * nx + i]);
          v2[idx] = uu === 0 && vv === 0 ? 0 : this.sampleV(i + 0.5 - k * uu, j - k * vv);
        }
      }
    } else this.carry(k);
    // 2. the jet pours in (the new air brings its own sideways speed), and the layer loses speed to the air above and the card
    const kd = dtMs / DECAY_MM;
    const ks = dtMs / LAYER_MM;
    this.pour(src, jx, jy, ks, kd);
    this.project(src, cw);
  }

  /** The careful way of carrying the velocity: trace back half a step, read the velocity there, trace back the whole step. */
  private carry(k: number): void {
    const { nx, ny, u, v, u2, v2 } = this;
    const nx1 = nx + 1;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const idx = j * nx1 + i;
        const x = i;
        const y = j + 0.5;
        const uu = u[idx];
        const vv = this.sampleV(x, y);
        if (uu === 0 && vv === 0) {
          u2[idx] = 0;
          continue;
        }
        const mx = x - 0.5 * k * uu;
        const my = y - 0.5 * k * vv;
        u2[idx] = this.sampleU(x - k * this.sampleU(mx, my), y - k * this.sampleV(mx, my));
      }
    }
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i < nx; i++) {
        const idx = j * nx + i;
        const x = i + 0.5;
        const y = j;
        const vv = v[idx];
        const uu = this.sampleU(x, y);
        if (uu === 0 && vv === 0) {
          v2[idx] = 0;
          continue;
        }
        const mx = x - 0.5 * k * uu;
        const my = y - 0.5 * k * vv;
        v2[idx] = this.sampleV(x - k * this.sampleU(mx, my), y - k * this.sampleV(mx, my));
      }
    }
  }

  private pour(src: Float32Array, jx: Float32Array, jy: Float32Array, ks: number, kd: number): void {
    const { nx, ny, u, v, u2, v2 } = this;
    const nx1 = nx + 1;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const idx = j * nx1 + i;
        let val = u2[idx];
        const cl = j * nx + Math.max(0, i - 1);
        const cr = j * nx + Math.min(nx - 1, i);
        const s = 0.5 * (src[cl] + src[cr]) * ks;
        if (s > 0) val = (val + s * 0.5 * (jx[cl] + jx[cr])) / (1 + s);
        u[idx] = val / (1 + kd * Math.abs(val));
      }
    }
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i < nx; i++) {
        const idx = j * nx + i;
        let val = v2[idx];
        const ca = Math.max(0, j - 1) * nx + i;
        const cb = Math.min(ny - 1, j) * nx + i;
        const s = 0.5 * (src[ca] + src[cb]) * ks;
        if (s > 0) val = (val + s * 0.5 * (jy[ca] + jy[cb])) / (1 + s);
        v[idx] = val / (1 + kd * Math.abs(val));
      }
    }
  }

  /** Pressure: what flows out of every cell through its open faces equals what the jet pours in. */
  private project(src: Float32Array, cw: number): void {
    const { nx, ny, u, v } = this;
    const nx1 = nx + 1;
    const cu = this.cu;
    const cv = this.cv;
    const div = this.div;
    const cap = this.cap;
    const sk = cw / LAYER_MM;
    let srcMax = 1e-6;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const c = j * nx + i;
        const fu = j * nx1 + i;
        const sIn = cap[c] * src[c] * sk;
        if (sIn > srcMax) srcMax = sIn;
        div[c] = cu[fu + 1] * u[fu + 1] - cu[fu] * u[fu] + cv[c + nx] * v[c + nx] - cv[c] * v[c] - sIn;
      }
    }
    const p = this.p;
    const cs = this.csum;
    const om = 1.8;
    for (let it = 0; it < this.sweeps; it++) {
      for (let col = 0; col < 2; col++) {
        for (let j = 0; j < ny; j++) {
          for (let i = (j + col) & 1; i < nx; i += 2) {
            const c = j * nx + i;
            const fu = j * nx1 + i;
            const sum = (i > 0 ? cu[fu] * p[c - 1] : 0) + (i < nx - 1 ? cu[fu + 1] * p[c + 1] : 0) + (j > 0 ? cv[c] * p[c - nx] : 0) + (j < ny - 1 ? cv[c + nx] * p[c + nx] : 0);
            p[c] += om * ((sum - div[c]) / cs[c] - p[c]);
          }
        }
      }
    }
    // (values that have died away are set to exactly 0: numbers near the smallest float are very slow to compute with)
    for (let i = 0; i < nx * ny; i++) if (p[i] < 1e-7 && p[i] > -1e-7) p[i] = 0;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const val = u[j * nx1 + i] - ((i < nx ? p[j * nx + i] : 0) - (i > 0 ? p[j * nx + i - 1] : 0));
        u[j * nx1 + i] = val < 1e-5 && val > -1e-5 ? 0 : val;
      }
    }
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i < nx; i++) {
        const val = v[j * nx + i] - ((j < ny ? p[j * nx + i] : 0) - (j > 0 ? p[(j - 1) * nx + i] : 0));
        v[j * nx + i] = val < 1e-5 && val > -1e-5 ? 0 : val;
      }
    }
    // 4. cell-centre wind for the flakes, and the divergence that is left
    let worst = 0;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const c = j * nx + i;
        const fu = j * nx1 + i;
        this.ux[c] = 0.5 * (u[fu] + u[fu + 1]);
        this.uy[c] = 0.5 * (v[c] + v[c + nx]);
        const d = Math.abs(cu[fu + 1] * u[fu + 1] - cu[fu] * u[fu] + cv[c + nx] * v[c + nx] - cv[c] * v[c] - cap[c] * src[c] * sk);
        if (d > worst) worst = d;
      }
    }
    this.residual = worst / srcMax;
  }
}

/** Flow noise for the cheap wind: two fixed tiles of a stream function, scrolled down the wind and cross-faded in time. */
const TILE = 64;
function makeTile(seed: number): Float32Array {
  const t = new Float32Array(TILE * TILE);
  // periodic: blend the noise with its copy one tile further on
  for (let j = 0; j < TILE; j++) {
    for (let i = 0; i < TILE; i++) {
      const fx = i / TILE;
      const fy = j / TILE;
      const n = (x: number, y: number): number => noise3(seed, x / 11, y / 11, 0) + 0.45 * noise3(seed ^ 77, x / 4.4, y / 4.4, 3);
      const a = n(i, j) * (1 - fx) + n(i - TILE, j) * fx;
      const b = n(i, j - TILE) * (1 - fx) + n(i - TILE, j - TILE) * fx;
      t[j * TILE + i] = a * (1 - fy) + b * fy;
    }
  }
  return t;
}
function tileAt(t: Float32Array, x: number, y: number): number {
  let fx = x - Math.floor(x / TILE) * TILE;
  let fy = y - Math.floor(y / TILE) * TILE;
  if (fx >= TILE) fx = 0;
  if (fy >= TILE) fy = 0;
  const i = fx | 0;
  const j = fy | 0;
  const a = fx - i;
  const b = fy - j;
  const i1 = (i + 1) & (TILE - 1);
  const j1 = (j + 1) & (TILE - 1);
  return (t[j * TILE + i] * (1 - a) + t[j * TILE + i1] * a) * (1 - b) + (t[j1 * TILE + i] * (1 - a) + t[j1 * TILE + i1] * a) * b;
}

export class CheapWind implements Wind {
  readonly kind = 'cheap' as const;
  cw: number;
  nx: number;
  ny: number;
  ox: number;
  oy: number;
  ux: Float32Array;
  uy: Float32Array;
  dn: Float32Array;
  cap: Float32Array;
  private psi: Float32Array;
  private bx: Float32Array;
  private by: Float32Array;
  private tiles: Float32Array[];
  private jet: JetStamp;
  private hasBlock = false;

  private readonly plan: BlowPlan;

  constructor(card: Card2, plan: BlowPlan, opts: { cw?: number } = {}) {
    this.plan = plan;
    this.cw = opts.cw ?? 2;
    const d = gridDims(card, this.cw);
    const { nx, ny } = d;
    this.nx = nx;
    this.ny = ny;
    this.ox = d.ox;
    this.oy = d.oy;
    this.cap = capacityOf(card, this.cw, nx, ny, d.ox, d.oy);
    this.ux = new Float32Array(nx * ny);
    this.uy = new Float32Array(nx * ny);
    this.psi = new Float32Array(nx * ny);
    // the slope of the (blurred) blockage: which way is "into the obstacle", and how strongly
    this.bx = new Float32Array(nx * ny);
    this.by = new Float32Array(nx * ny);
    const blk = new Float32Array(nx * ny);
    for (let i = 0; i < nx * ny; i++) {
      blk[i] = 1 - this.cap[i];
      if (blk[i] > 0.02) this.hasBlock = true;
    }
    const r = Math.max(1, Math.round(2 / this.cw));
    const blur = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        let s = 0;
        let n = 0;
        for (let b = Math.max(0, j - r); b <= Math.min(ny - 1, j + r); b++) for (let a = Math.max(0, i - r); a <= Math.min(nx - 1, i + r); a++) {
          s += blk[b * nx + a];
          n++;
        }
        blur[j * nx + i] = s / n;
      }
    }
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        // points INTO the obstacle; its length is the share of the inflow that is taken away (0..1)
        const gx = (blur[j * nx + i + 1] - blur[j * nx + i - 1]) * r * 1.6;
        const gy = (blur[(j + 1) * nx + i] - blur[(j - 1) * nx + i]) * r * 1.6;
        this.bx[j * nx + i] = gx;
        this.by[j * nx + i] = gy;
      }
    }
    this.tiles = [makeTile(plan.p.seed ^ 0x71e5), makeTile(plan.p.seed ^ 0x71e6)];
    this.jet = new JetStamp(this, { ...plan, turb: 0 });
    this.dn = this.jet.src;
  }

  advance(tMs: number, dtMs: number): void {
    const { nx, ny, cw, ox, oy } = this;
    const t = tMs + dtMs / 2;
    const pose = poseAt(this.plan, t);
    this.jet.stamp(pose, t);
    const ux = this.ux;
    const uy = this.uy;
    if (!pose || pose.u0 < 0.05) {
      // between breaths the air is still within a few tens of ms: let it die away
      const f = 1 / (1 + dtMs / 40);
      for (let i = 0; i < nx * ny; i++) {
        ux[i] = ux[i] < 1e-5 && ux[i] > -1e-5 ? 0 : ux[i] * f;
        uy[i] = uy[i] < 1e-5 && uy[i] > -1e-5 ? 0 : uy[i] * f;
      }
      return;
    }
    const lg = pose.dist * COS_A;
    const uc = pose.u0 * ((6.2 * LIP_D) / pose.dist);
    const bj = 0.107 * pose.dist + 0.3 * LIP_D;
    // total flux of the jet into the layer / (2 pi layer): the speed of an even outflow at radius r is this / r
    const qr = (uc * bj * bj) / (2 * LAYER_MM);
    const turb = this.plan.turb;
    const psi = this.psi;
    const scroll = uc * 0.6 * COS_A * t;
    const ph = t / 60;
    const w1 = ph - Math.floor(ph);
    const fade = w1 * w1 * (3 - 2 * w1);
    const tileA = this.tiles[Math.floor(ph) & 1];
    const tileB = this.tiles[(Math.floor(ph) + 1) & 1];
    const offA = Math.floor(ph) * 17.3;
    const offB = (Math.floor(ph) + 1) * 17.3;
    const jx = this.jet.jx;
    const jy = this.jet.jy;
    for (let j = 0; j < ny; j++) {
      const y = (j + 0.5) * cw + oy;
      for (let i = 0; i < nx; i++) {
        const c = j * nx + i;
        const x = (i + 0.5) * cw + ox;
        const px = x - pose.mx;
        const py = y - pose.my;
        const rho = Math.sqrt(px * px + py * py) + 1e-6;
        const exr = px / rho;
        const eyr = py / rho;
        const cosT = exr * pose.wx + eyr * pose.wy;
        let vx = jx[c];
        let vy = jy[c];
        if (cosT > 0.3) {
          // wall jet: it remembers the jet's peak on this ray (where the ray crosses the line through the aim point) and decays
          const rpk = lg / cosT;
          if (rho > rpk) {
            const hit = jetAt(pose, pose.mx + exr * rpk, pose.my + eyr * rpk);
            const pk = Math.sqrt(hit.tx * hit.tx + hit.ty * hit.ty);
            const wj = (pk * rpk) / (rpk + 1.0 * (rho - rpk)) / (1 + (rho - rpk) / DECAY_MM);
            const loc = Math.sqrt(vx * vx + vy * vy);
            if (wj > loc) {
              vx = exr * wj;
              vy = eyr * wj;
            }
          }
        }
        // the spread round the aim point: sideways and (weakly) back towards the mouth
        const ax = x - pose.ax;
        const ay = y - pose.ay;
        const r2 = ax * ax + ay * ay + 1e-6;
        const r = Math.sqrt(r2);
        const fwd = (ax * pose.wx + ay * pose.wy) / r;
        const vr = (qr / r) * (1 - bell(r2 / (bj * bj))) * (0.35 - 0.25 * fwd) * bell(r2 / (90 * 90));
        vx += (ax / r) * vr;
        vy += (ay / r) * vr;
        ux[c] = vx;
        uy[c] = vy;
        // swirls: a stream function that scales with the local speed and moves down the wind
        if (turb > 0) {
          const sp = Math.sqrt(vx * vx + vy * vy);
          const al = x * pose.wx + y * pose.wy - scroll;
          const ac = -x * pose.wy + y * pose.wx;
          const n = tileAt(tileA, al + offA, ac + offA * 0.7) * (1 - fade) + tileAt(tileB, al + offB, ac + offB * 0.7) * fade;
          psi[c] = n * sp * turb * 6.5 * this.cap[c];
        } else psi[c] = 0;
      }
    }
    const inv = 1 / (2 * cw);
    const hb = this.hasBlock;
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const c = j * nx + i;
        let vx = ux[c] + (psi[c + nx] - psi[c - nx]) * inv;
        let vy = uy[c] - (psi[c + 1] - psi[c - 1]) * inv;
        if (hb) {
          const gx = this.bx[c];
          const gy = this.by[c];
          const g2 = gx * gx + gy * gy;
          if (g2 > 1e-6) {
            const into = (vx * gx + vy * gy) / g2;
            if (into > 0) {
              const take = Math.min(1, Math.sqrt(g2));
              // the part that blows into the obstacle is turned along it (speed is kept, as the flow squeezes past)
              const sp0 = Math.sqrt(vx * vx + vy * vy);
              vx -= take * into * gx;
              vy -= take * into * gy;
              const sp1 = Math.sqrt(vx * vx + vy * vy);
              if (sp1 > 1e-6) {
                const keep = 1 + 0.6 * (sp0 / sp1 - 1) * take;
                vx *= Math.min(1.6, keep);
                vy *= Math.min(1.6, keep);
              }
            }
          }
        }
        ux[c] = vx;
        uy[c] = vy;
      }
    }
  }
}
