/**
 * Hot glue as a flowing layer that cools (exp/glue-film). PURE: no DOM, no clock, no randomness.
 *
 * State on a grid of square cells: the thickness h of the glue, its temperature in a few layers through the thickness, and the
 * temperature of the card and the mat below it. One step does:
 *
 *  1. FLOW with a free surface. Thin-film (lubrication) equation  dh/dt = div( M grad p ),
 *       p = weight * (ground + h) - gamma * curvature(ground + h)
 *     with the FULL curvature div( grad s / sqrt(1 + |grad s|^2) ), so that a resting drop has the exact shape (a cap, a
 *     puddle) also when it is steep; and the mobility of a column whose viscosity changes with height,
 *       M = integral (h - z)^2 / mu(T(z)) dz     ( = h^3 / (3 mu) when it is all one temperature ).
 *     A cold foot therefore does not move while the warm glue above it still does.
 *     Fourth order and stiff: stepped implicitly, the linear part (weight - gamma * laplace) on both sides with frozen
 *     mobility, factored into one banded solve per row and one per column (ADI, after Witelski and Bowen 2003). The
 *     divergence is nine-point (straight and diagonal faces) so that glue spreads the same in every direction. What stays
 *     explicit is the change of the mobility with the thickness: a wave, and the step is cut so that it crosses at most
 *     half a cell.
 *  2. The CONTACT LINE is not resolved (cells are 0.1-0.25 mm, the wedge that decides is micrometres). Model: the line moves
 *     over dry paper with the speed of Cox-Voinov for the angle the glue stands at in its last cell,
 *     U = gamma / mu (theta^3 - thetaE^3) / (9 ln), not at all below thetaE; glue that is pushed harder than a 90 degree
 *     front can follow rolls over itself and is not held back. It never retreats: hot glue does not dewet paper.
 *  3. TOOLS (the nozzle's face, a piece pressed on): a ceiling the glue may not pass. The pressure that keeps it under is
 *     solved for (Reynolds squeeze-film equation as a complementarity problem, projected SOR): pressed glue goes sideways.
 *  4. HEAT: layers are carried along with the flow (each layer with its share of the lubrication profile, so the hot top
 *     overtakes the foot), then conduction up and down each column, implicit: into the card and mat, and to the air; and
 *     sideways between neighbouring columns.
 *
 * Volume is kept to rounding (all transport is face fluxes; the factored solve keeps the sum too).
 */
import { DEFAULT_PARAMS, fluidityTable, type FilmParams } from './params';

const INF = 1e30;
/** Cells along the border of the area that stay dry (the stencils reach this far). */
const EDGE = 6;
/** Weights of the nine-point divergence: straight faces, diagonal faces. */
const WGT = [2 / 3, 2 / 3, 1 / 6, 1 / 6];
/** A column whose mobility over its thickness is below this (mm2/(Pa s)) stands still: under 1e-3 mm/s at 100 Pa/mm. */
const STILL = 1e-5;

export class Film {
  readonly nx: number;
  readonly ny: number;
  readonly dx: number;
  readonly n: number;
  readonly P: FilmParams;
  readonly NZ: number;
  readonly NS: number;
  /** Ground height (mm). */
  readonly b: Float32Array;
  /** Glue thickness (mm). */
  readonly h: Float64Array;
  /** Glue temperature, NZ per cell, foot first. */
  readonly T: Float32Array;
  /** Card and mat temperature, NS per cell, deepest first. */
  readonly Ts: Float32Array;
  /** Ceiling over each cell from a small tool (mm above the sheet), INF = none. */
  readonly ceil: Float32Array;
  /** A flat piece at this height (mm), INF = none; over everything, or only where plateMask is set. */
  plate = INF;
  plateMask: Uint8Array | null = null;
  /**
   * The hardest the hand leans on the flat piece (N). The pressure under it is capped at three times the mean this gives
   * over the glue it touches; glue that this cannot move in the step lifts the piece back up (read `plate` after the step).
   */
  pressMax = 20;
  /** Force (N) the tools needed in the last step. */
  force = 0;
  /** Largest change of thickness per second in the last step (mm/s): how alive the flow is. */
  rate = 0;
  /**
   * Book-keeping of the volume (mm3): taken from a neighbour to keep a cell from going below zero (nothing lost); made out of
   * nothing because no neighbour had it to give (an error, small); and laid down beside the sheet (really gone).
   */
  mended = 0;
  made = 0;
  lost = 0;
  /** Time simulated (s); how many pieces the last step was cut into, and all pieces so far. */
  time = 0;
  substeps = 0;
  pieces = 0;

  private readonly fl: Float64Array;
  private readonly hot: Uint8Array;
  private readonly eta: Float64Array;
  private readonly p: Float64Array;
  /** Mobility of a cell = K h^3 (K from the layer temperatures, once per step), and the layers' shares of a flux. */
  private readonly K: Float64Array;
  private readonly Mc: Float64Array;
  private readonly W: Float32Array;
  /** Per kind of face (right, down, down-right, down-left): mobility, and the thickness that crossed it in this step. */
  private readonly Mf: Float64Array[];
  private readonly Af: Float64Array[];
  private readonly off: number[];
  /** Per row: the stretch of cells that can move (rowA..rowB, none when rowB < 0), and widened by m cells (Lo[m], Hi[m]). */
  private readonly rowA: Int32Array;
  private readonly rowB: Int32Array;
  private readonly Lo: Int32Array[];
  private readonly Hi: Int32Array[];
  private readonly boxL: Int32Array;
  private readonly boxH: Int32Array;
  private readonly nfx: Float64Array;
  private readonly nfy: Float64Array;
  private readonly del: Float64Array;
  private readonly tmp: Float64Array;
  private readonly Pc: Float64Array;
  /** Thickness at the start of the step. */
  private readonly h0: Float64Array;
  private readonly V: Float64Array;
  /** Scratch for the heat that goes sideways (kept at zero between uses). */
  private readonly D: Float64Array;
  private readonly E: Float64Array;
  private readonly touched: Uint8Array;
  private readonly tanE: number;
  private readonly thE: number;
  // wet extent (cells), empty when wi1 < wi0
  private wi0 = 1e9;
  private wj0 = 1e9;
  private wi1 = -1;
  private wj1 = -1;
  // extent of the small tool's ceiling
  private ci0 = 0;
  private cj0 = 0;
  private ci1 = -1;
  private cj1 = -1;
  // scratch for the line solves and the columns
  private readonly band: Float64Array;
  private readonly lr: Float64Array;
  private readonly sT: Float64Array;
  private readonly sD: Float64Array;
  private readonly capS: Float64Array;
  private readonly gS: Float64Array;
  private readonly ca: Float64Array;
  private readonly cb: Float64Array;
  private readonly cc: Float64Array;
  private readonly cr: Float64Array;

  constructor(nx: number, ny: number, dx: number, ground?: (x: number, y: number) => number, params: Partial<FilmParams> = {}) {
    this.nx = nx;
    this.ny = ny;
    this.dx = dx;
    const n = (this.n = nx * ny);
    const P = (this.P = { ...DEFAULT_PARAMS, ...params });
    const NZ = (this.NZ = P.layers), NS = (this.NS = P.substrate.length);
    this.fl = fluidityTable(P);
    this.thE = (P.thetaE * Math.PI) / 180;
    this.tanE = Math.tan(this.thE);
    this.b = new Float32Array(n);
    if (ground) for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) this.b[k] = ground((i + 0.5) * dx, (j + 0.5) * dx);
    this.h = new Float64Array(n);
    this.h0 = new Float64Array(n);
    this.T = new Float32Array(n * NZ).fill(P.tAmbient);
    this.Ts = new Float32Array(n * NS).fill(P.tAmbient);
    this.ceil = new Float32Array(n).fill(INF);
    this.hot = new Uint8Array(n);
    this.eta = new Float64Array(n);
    this.eta.set(this.b);
    this.p = new Float64Array(n);
    this.K = new Float64Array(n);
    this.Mc = new Float64Array(n);
    this.W = new Float32Array(n * NZ);
    this.Mf = [0, 1, 2, 3].map(() => new Float64Array(n));
    this.Af = [0, 1, 2, 3].map(() => new Float64Array(n));
    this.off = [1, nx, nx + 1, nx - 1];
    this.rowA = new Int32Array(ny).fill(1e9);
    this.rowB = new Int32Array(ny).fill(-1);
    this.Lo = [0, 1, 2, 3, 4].map(() => new Int32Array(ny).fill(1));
    this.Hi = [0, 1, 2, 3, 4].map(() => new Int32Array(ny));
    this.boxL = new Int32Array(ny);
    this.boxH = new Int32Array(ny);
    this.nfx = new Float64Array(n);
    this.nfy = new Float64Array(n);
    this.del = new Float64Array(n);
    this.tmp = new Float64Array(n);
    this.Pc = new Float64Array(n);
    this.V = new Float64Array(n * NZ);
    this.D = new Float64Array(n * NZ);
    this.E = new Float64Array(n * NZ);
    this.touched = new Uint8Array(n);
    const m = Math.max(nx, ny) + 8;
    this.band = new Float64Array(m * 7);
    this.lr = new Float64Array(m);
    this.sT = new Float64Array(NZ + 2);
    this.sD = new Float64Array(NZ + 2);
    // substrate nodes, deepest first
    this.capS = new Float64Array(NS);
    this.gS = new Float64Array(NS);
    for (let i = 0; i < NS; i++) {
      const L = P.substrate[NS - 1 - i];
      this.capS[i] = L.rc * L.d;
      if (i < NS - 1) {
        const U = P.substrate[NS - 2 - i];
        this.gS[i] = 1 / (L.d / (2 * L.k) + U.d / (2 * U.k));
      }
    }
    this.ca = new Float64Array(NS + NZ);
    this.cb = new Float64Array(NS + NZ);
    this.cc = new Float64Array(NS + NZ);
    this.cr = new Float64Array(NS + NZ);
  }

  /** Volume of glue on the sheet (mm3). */
  volume(): number {
    let s = 0;
    for (let k = 0; k < this.n; k++) s += this.h[k];
    return s * this.dx * this.dx;
  }

  /** Mean temperature of the glue in a cell. */
  meanT(k: number): number {
    let s = 0;
    for (let l = 0; l < this.NZ; l++) s += this.T[k * this.NZ + l];
    return s / this.NZ;
  }

  /** Height of the glue's surface above the sheet at a point (mm), nearest cell. */
  surfaceAt(x: number, y: number): number {
    const i = Math.max(0, Math.min(this.nx - 1, Math.floor(x / this.dx))), j = Math.max(0, Math.min(this.ny - 1, Math.floor(y / this.dx)));
    return this.b[j * this.nx + i] + this.h[j * this.nx + i];
  }

  /** The flat piece is only where `inside` says so (default: everywhere). */
  setPlateArea(inside: (x: number, y: number) => boolean): void {
    this.plateMask = new Uint8Array(this.n);
    for (let j = 0, k = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++, k++) this.plateMask[k] = inside((i + 0.5) * this.dx, (j + 0.5) * this.dx) ? 1 : 0;
  }

  /** Take the small tool's ceiling away. */
  clearCeil(): void {
    for (let j = this.cj0; j <= this.cj1; j++)
      for (let i = this.ci0; i <= this.ci1; i++) {
        this.ceil[j * this.nx + i] = INF;
        if (this.plate >= INF) this.Pc[j * this.nx + i] = 0;
      }
    this.ci1 = this.cj1 = -1;
    this.ci0 = this.cj0 = 0;
  }

  /** A tool over the box (mm): `fn` gives the height of its underside above the sheet, or a huge number where it is not. */
  setCeil(x0: number, y0: number, x1: number, y1: number, fn: (x: number, y: number) => number): void {
    this.clearCeil();
    const dx = this.dx;
    this.ci0 = Math.max(EDGE, Math.floor(x0 / dx));
    this.cj0 = Math.max(EDGE, Math.floor(y0 / dx));
    this.ci1 = Math.min(this.nx - 1 - EDGE, Math.ceil(x1 / dx));
    this.cj1 = Math.min(this.ny - 1 - EDGE, Math.ceil(y1 / dx));
    for (let j = this.cj0; j <= this.cj1; j++) for (let i = this.ci0; i <= this.ci1; i++) this.ceil[j * this.nx + i] = Math.min(INF, fn((i + 0.5) * dx, (j + 0.5) * dx));
  }

  /** Lay `vol` mm3 of glue at temperature `temp` on top of what is there, over a disc of radius r (mm). */
  deposit(x: number, y: number, r: number, vol: number, temp: number): void {
    if (vol <= 0) return;
    const { dx, nx, ny } = this;
    const rr = Math.max(r, dx * 0.75);
    const i0 = Math.max(EDGE, Math.floor((x - rr) / dx)), i1 = Math.min(nx - 1 - EDGE, Math.floor((x + rr) / dx));
    const j0 = Math.max(EDGE, Math.floor((y - rr) / dx)), j1 = Math.min(ny - 1 - EDGE, Math.floor((y + rr) / dx));
    let sum = 0;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const q = 1 - (((i + 0.5) * dx - x) ** 2 + ((j + 0.5) * dx - y) ** 2) / (rr * rr);
        if (q > 0) sum += q;
      }
    if (sum <= 0) {
      this.lost += vol;
      return;
    }
    const f = vol / (sum * dx * dx);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const q = 1 - (((i + 0.5) * dx - x) ** 2 + ((j + 0.5) * dx - y) ** 2) / (rr * rr);
        if (q > 0) this.addOnTop(j * nx + i, q * f, temp);
      }
    if (i0 < this.wi0) this.wi0 = i0;
    if (j0 < this.wj0) this.wj0 = j0;
    if (i1 > this.wi1) this.wi1 = i1;
    if (j1 > this.wj1) this.wj1 = j1;
  }

  private addOnTop(k: number, dh: number, temp: number): void {
    const NZ = this.NZ, h = this.h[k], T = this.T, o = k * NZ;
    if (h <= this.P.dry) {
      for (let l = 0; l < NZ; l++) T[o + l] = temp;
    } else {
      const d = h / NZ;
      for (let l = 0; l < NZ; l++) {
        this.sT[l] = T[o + l];
        this.sD[l] = d;
      }
      this.sT[NZ] = temp;
      this.sD[NZ] = dh;
      this.remap(o, NZ + 1, h + dh);
    }
    this.h[k] = h + dh;
    this.hot[k] = 1;
  }

  /** Spread the source layers sT/sD (n of them, foot first, total H) over NZ equal layers at T[o..]. */
  private remap(o: number, n: number, H: number): void {
    const NZ = this.NZ, T = this.T, sT = this.sT, sD = this.sD;
    if (!(H > 0)) return;
    const tgt = H / NZ;
    let si = 0, rem = sD[0], last = sT[0];
    for (let l = 0; l < NZ; l++) {
      let need = tgt, acc = 0;
      while (si < n) {
        if (rem <= 1e-14) {
          si++;
          if (si < n) rem = sD[si];
          continue;
        }
        const take = rem < need ? rem : need;
        acc += take * sT[si];
        last = sT[si];
        need -= take;
        rem -= take;
        if (need <= tgt * 1e-9) break;
      }
      const got = tgt - need;
      T[o + l] = got > tgt * 1e-6 ? acc / got : last;
    }
  }

  /** One time step (s). Read `rate` and `force` afterwards. */
  step(dt: number): void {
    this.force = 0;
    this.rate = 0;
    this.substeps = 0;
    this.time += dt;
    if (this.wi1 < this.wi0) return;
    const { nx, ny, h, h0, b, eta } = this;
    const R = 3;
    let i0 = Math.max(EDGE, this.wi0 - R), i1 = Math.min(nx - 1 - EDGE, this.wi1 + R);
    let j0 = Math.max(EDGE, this.wj0 - R), j1 = Math.min(ny - 1 - EDGE, this.wj1 + R);
    for (let j = j0 - 3; j <= j1 + 3; j++) for (let i = i0 - 3; i <= i1 + 3; i++) h0[j * nx + i] = h[j * nx + i];
    if (this.thermal(i0, j0, i1, j1)) {
      // the flow, in as many pieces as the wave of the mobility asks for
      let left = dt;
      const dtMin = Math.max(dt / 256, 2e-5);
      while (left > 1e-12) {
        const took = this.advance(left, dtMin, i0, j0, i1, j1);
        left -= took;
        this.substeps++;
        this.pieces++;
      }
    }
    // tools, then the heat: carried with everything that crossed a face in this step, then conducted
    this.squeeze(dt, i0, j0, i1, j1);
    this.rest(i0, j0, i1, j1);
    this.transport(i0, j0, i1, j1);
    i0 = Math.max(EDGE, this.wi0 - R);
    i1 = Math.min(nx - 1 - EDGE, this.wi1 + R);
    j0 = Math.max(EDGE, this.wj0 - R);
    j1 = Math.min(ny - 1 - EDGE, this.wj1 + R);
    this.conduct(dt, i0, j0, i1, j1);
    this.sideways(dt, i0, j0, i1, j1);
    for (let j = j0 - 3; j <= j1 + 3; j++) for (let i = i0 - 3; i <= i1 + 3; i++) eta[j * nx + i] = b[j * nx + i] + h[j * nx + i];
  }

  /**
   * From the layer temperatures of every warm wet cell: K (mobility = K h^3; with equal layers the thickness comes out as
   * a plain factor) and the layers' shares of whatever flows. False when nothing in the box is warm enough to move.
   */
  private thermal(i0: number, j0: number, i1: number, j1: number): boolean {
    const { nx, h, T, K, W, fl, NZ, hot } = this;
    const dry = this.P.dry, d = 1 / NZ;
    let any = false;
    for (let j = j0 - 3; j <= j1 + 3; j++)
      for (let i = i0 - 3; i <= i1 + 3; i++) {
        const k = j * nx + i;
        if (h[k] <= dry || !hot[k]) {
          K[k] = 0;
          continue;
        }
        const o = k * NZ;
        let phi = 0, M = 0;
        for (let l = 0; l < NZ; l++) {
          const t = T[o + l];
          const f = fl[t <= 0 ? 0 : t >= 260 ? 520 : (t * 2 + 0.5) | 0];
          const top = 1 - l * d;
          const q = phi * d + f * (top * d * d * 0.5 - (d * d * d) / 6);
          phi += f * (top * d - d * d * 0.5);
          W[o + l] = q;
          M += q;
        }
        K[k] = M;
        if (M > 0) {
          const inv = 1 / M;
          for (let l = 0; l < NZ; l++) W[o + l] *= inv;
          any = true;
        }
      }
    return any;
  }

  /**
   * Advance the flow by at most `dt`; returns the time actually taken. The mobility is frozen during the solve, and its
   * change with the thickness makes a wave that travels at about 3 M |grad p| / h: the step may not let it cross more than
   * half a cell.
   */
  private advance(dt: number, dtMin: number, i0: number, j0: number, i1: number, j1: number): number {
    const { nx, dx, h, p, del, tmp, P, Mf, Af, off, Lo, Hi } = this;
    // Everything below runs only on the rows' stretches of glue that can still move, widened by m cells: Lo[m][j]..Hi[m][j].
    if (!this.spans(i0, j0, i1, j1)) return dt;
    this.pressure(j0, j1);
    // Face mobilities. Four kinds of face per cell: to the right, down, and the two diagonals down (nine-point
    // divergence, weights 2/3 and 1/6); Mf[d][k] is the face from k to k + off[d].
    let any = false, wave = 0;
    const L2 = Lo[2], H2 = Hi[2], L1 = Lo[1], H1 = Hi[1], L3 = Lo[3], H3 = Hi[3];
    for (let d = 0; d < 4; d++) {
      const M = Mf[d], o = off[d], dist = d < 2 ? dx : dx * Math.SQRT2;
      for (let j = j0 - 2; j <= j1 + 2; j++)
        for (let i = L2[j], e = H2[j]; i <= e; i++) {
          const k = j * nx + i, kb = k + o;
          const m = this.face(k, kb, dist);
          M[k] = m;
          if (m > 0) {
            any = true;
            const dp = p[k] - p[kb], hm = h[k] > h[kb] ? h[k] : h[kb];
            const w = (m * (dp < 0 ? -dp : dp)) / hm;
            if (w > wave) wave = w;
          }
        }
    }
    if (!any) return dt;
    // (wave speed 3 w / dx, half a cell per step)
    if (wave > 0) dt = Math.max(dtMin, Math.min(dt, (dx * dx) / (6 * wave)));
    // explicit part: del = dt * div( M grad p )
    const c = dt / (dx * dx);
    const M0 = Mf[0], M1 = Mf[1], M2 = Mf[2], M3 = Mf[3], o2 = off[2], o3 = off[3], wa = WGT[0], wd = WGT[2];
    for (let j = j0 - 1; j <= j1 + 1; j++)
      for (let i = L1[j], e = H1[j]; i <= e; i++) {
        const k = j * nx + i, pk = p[k];
        del[k] = c * (wa * (M0[k] * (p[k + 1] - pk) - M0[k - 1] * (pk - p[k - 1]) + M1[k] * (p[k + nx] - pk) - M1[k - nx] * (pk - p[k - nx]))
          + wd * (M2[k] * (p[k + o2] - pk) - M2[k - o2] * (pk - p[k - o2]) + M3[k] * (p[k + o3] - pk) - M3[k - o3] * (pk - p[k - o3])));
      }
    this.adi(dt, j0, j1);
    // what crossed each face, with the implicit correction: p* = p + weight * del - gamma * laplace(del)
    const g = P.gamma / (dx * dx), A = P.weight;
    for (let j = j0 - 3; j <= j1 + 3; j++)
      for (let i = L3[j], e = H3[j]; i <= e; i++) {
        const k = j * nx + i;
        tmp[k] = p[k] + A * del[k] - g * (del[k + 1] + del[k - 1] + del[k + nx] + del[k - nx] - 4 * del[k]);
      }
    const inv = dt / (dx * dx);
    for (let d = 0; d < 4; d++) {
      const M = Mf[d], Acc = Af[d], o = off[d], w = WGT[d] * inv;
      for (let j = j0 - 2; j <= j1 + 2; j++)
        for (let i = L2[j], e = H2[j]; i <= e; i++) {
          const k = j * nx + i;
          if (M[k]) Acc[k] -= w * M[k] * (tmp[k + o] - tmp[k]);
        }
    }
    this.lift(dt, j0 - 1, j1 + 1, L1, H1);
    return dt;
  }

  /**
   * Cell mobilities for the thickness of now, and per row the stretch that can still move (and those widened). False when
   * nothing can.
   */
  private spans(i0: number, j0: number, i1: number, j1: number): boolean {
    const { nx, h, K, Mc, eta, b, rowA, rowB, Lo, Hi } = this;
    let any = false;
    for (let j = j0 - 3; j <= j1 + 3; j++) {
      let a = 1e9, z = -1;
      for (let i = i0 - 3; i <= i1 + 3; i++) {
        const k = j * nx + i, hk = h[k];
        eta[k] = b[k] + hk;
        const kk = K[k] * hk * hk;
        // (slower than STILL it creeps less than a hundredth of a mm in the seconds that are left)
        if (kk < STILL) {
          Mc[k] = 0;
          continue;
        }
        Mc[k] = kk * hk;
        if (i < a) a = i;
        z = i;
      }
      rowA[j] = a;
      rowB[j] = z;
      if (z >= 0) any = true;
    }
    if (!any) return false;
    const lo = EDGE - 2, hi = nx - 1 - (EDGE - 2);
    for (let m = 1; m <= 4; m++) {
      const L = Lo[m], H = Hi[m];
      for (let j = j0 - 4; j <= j1 + 4; j++) {
        let a = 1e9, z = -1;
        for (let q = j - m; q <= j + m; q++) {
          if (q < j0 - 3 || q > j1 + 3 || rowB[q] < 0) continue;
          if (rowA[q] < a) a = rowA[q];
          if (rowB[q] > z) z = rowB[q];
        }
        L[j] = z < 0 ? 1 : Math.max(lo, a - m);
        H[j] = z < 0 ? 0 : Math.min(hi, z + m);
      }
    }
    return true;
  }

  /** Mobility of the face between cells k and kb, `dist` apart, for the flow the pressures now drive. */
  private face(k: number, kb: number, dist: number): number {
    const Mc = this.Mc;
    if (Mc[k] <= 0 && Mc[kb] <= 0) return 0;
    const p = this.p, h = this.h, b = this.b;
    const don = p[k] >= p[kb] ? k : kb, rec = don === k ? kb : k;
    const Md = Mc[don];
    if (Md <= 0) return 0;
    const hd = h[don], hr = h[rec];
    // only the part of the giver that stands above the taker's ground can cross
    const over = hd + b[don] - b[rec];
    if (over <= 0) return 0;
    let m: number;
    if (hr <= this.P.dry) {
      // A contact line. Hydrodynamics alone would let half the giver's height cross (1/8 of its mobility). The line itself
      // allows the speed of Cox-Voinov for the angle the glue stands at here, U = gamma / mu (theta^3 - thetaE^3) / (9 ln);
      // only when the glue is pushed harder than a 90 degree front can follow does the nose roll over itself, unhindered.
      const s = hd / dist;
      if (s <= this.tanE) return 0;
      const th = Math.atan(s), tE = this.thE;
      const kk = (this.P.gamma * 3 * Md) / (hd * hd * hd * 9 * this.P.slipLog);
      const uLine = kk * (th * th * th - tE * tE * tE), u90 = kk * (3.8758 - tE * tE * tE);
      const dp = p[don] - p[rec];
      const uHyd = (0.125 * Md * dp) / (dist * hd);
      if (uHyd <= 0) return 0;
      const u = Math.min(uHyd, uLine + 2 * Math.max(0, uHyd - u90));
      m = (0.125 * Md * u) / uHyd;
    } else {
      // both wet: the mobility of the height at the face
      const q = hr >= hd ? 1 : hr / hd, f = 0.5 * (1 + q);
      m = f * f * f * (Md * (1 - 0.5 * q) + Mc[rec] * 0.5 * q);
    }
    if (over < hd) m *= (over / hd) ** 3;
    return m;
  }

  /** p = weight * surface - gamma * (full curvature of the surface). */
  private pressure(j0: number, j1: number): void {
    const { nx, dx, eta, p, nfx, nfy } = this;
    const inv = 1 / dx, q = 0.25 / dx, w = this.P.weight, g = this.P.gamma;
    const L4 = this.Lo[4], H4 = this.Hi[4], L3 = this.Lo[3], H3 = this.Hi[3];
    for (let j = j0 - 4; j <= j1 + 4; j++)
      for (let i = L4[j], e = H4[j]; i <= e; i++) {
        const k = j * nx + i;
        let ex = (eta[k + 1] - eta[k]) * inv;
        let ey = (eta[k + nx] - eta[k - nx] + eta[k + 1 + nx] - eta[k + 1 - nx]) * q;
        nfx[k] = ex / Math.sqrt(1 + ex * ex + ey * ey);
        ey = (eta[k + nx] - eta[k]) * inv;
        ex = (eta[k + 1] - eta[k - 1] + eta[k + nx + 1] - eta[k + nx - 1]) * q;
        nfy[k] = ey / Math.sqrt(1 + ex * ex + ey * ey);
      }
    for (let j = j0 - 3; j <= j1 + 3; j++)
      for (let i = L3[j], e = H3[j]; i <= e; i++) {
        const k = j * nx + i;
        p[k] = w * eta[k] - g * (nfx[k] - nfx[k - 1] + nfy[k] - nfy[k - nx]) * inv;
      }
  }

  /**
   * (I - dt Lx)(I - dt Ly) del = del, with Lx u = d/dx( M d/dx( weight u - gamma d2u/dx2 ) ): a five-diagonal system per
   * row, then per column.
   */
  private adi(dt: number, j0: number, j1: number): void {
    const { nx, dx, del, lr } = this, B = this.band, Mx = this.Mf[0], My = this.Mf[1];
    const c = dt / (dx * dx), g = this.P.gamma / (dx * dx), A3 = this.P.weight + 3 * g;
    const L1 = this.Lo[1], H1 = this.Hi[1], L2 = this.Lo[2], H2 = this.Hi[2];
    // the columns that hold something movable
    let c0 = 1e9, c1 = -1;
    for (let j = j0 - 1; j <= j1 + 1; j++)
      if (H1[j] >= L1[j]) {
        if (L1[j] < c0) c0 = L1[j];
        if (H1[j] > c1) c1 = H1[j];
      }
    for (let pass = 0; pass < 2; pass++) {
      const M = pass ? My : Mx, stride = pass ? nx : 1;
      const a0 = pass ? c0 : j0 - 1, a1 = pass ? c1 : j1 + 1;
      for (let a = a0; a <= a1; a++) {
        const base = pass ? a : a * nx;
        // the stretch of this line that can move (a column also crosses rows where it lies outside their stretch:
        // the mobilities there are old and count as none)
        let lo = -1, hi = -1;
        if (pass) {
          for (let s = j0 - 2; s <= j1 + 1; s++)
            if (a >= L2[s] && a <= H2[s] && M[a + s * nx] > 0) {
              if (lo < 0) lo = s;
              hi = s;
            }
        } else
          for (let s = L1[a] - 1, e = H1[a]; s <= e; s++)
            if (M[base + s] > 0) {
              if (lo < 0) lo = s;
              hi = s;
            }
        if (lo < 0) continue;
        lo = lo - 1;
        hi = hi + 2;
        const n = hi - lo + 1;
        for (let q = 0; q < n; q++) {
          const k = base + (lo + q) * stride;
          let mp = M[k], mm = M[k - stride];
          if (pass) {
            const s = lo + q;
            if (a < L2[s] || a > H2[s]) mp = 0;
            if (a < L2[s - 1] || a > H2[s - 1]) mm = 0;
          }
          const o = q * 7;
          B[o] = c * mm * g;
          B[o + 1] = -c * (mp * g + mm * A3);
          B[o + 2] = 1 + c * (mp + mm) * A3;
          B[o + 3] = -c * (mp * A3 + mm * g);
          B[o + 4] = c * mp * g;
          B[o + 5] = 0;
          B[o + 6] = 0;
          lr[q] = del[k];
        }
        bandSolve(n, B, lr);
        for (let q = 0; q < n; q++) del[base + (lo + q) * stride] = lr[q];
      }
    }
  }

  /** h += del on the given stretches; a cell that would go below zero takes the rest back from its fullest neighbour. */
  private lift(dt: number, j0: number, j1: number, L: Int32Array, H: Int32Array): void {
    const { nx, dx, h, del } = this;
    const area = dx * dx;
    let rate = this.rate;
    for (let j = j0; j <= j1; j++)
      for (let i = L[j], e = H[j]; i <= e; i++) {
        const k = j * nx + i, d = del[k];
        if (d === 0) continue;
        del[k] = 0;
        let hn = h[k] + d;
        const r = (d < 0 ? -d : d) / dt;
        if (r > rate) rate = r;
        if (hn < 0) {
          // (rare: the frozen mobility let more out than there was)
          let best = -1, most = -hn;
          for (let q = 0; q < 4; q++) {
            const kn = q === 0 ? k - 1 : q === 1 ? k + 1 : q === 2 ? k - nx : k + nx;
            const v = h[kn] + del[kn];
            if (v > most) {
              most = v;
              best = kn;
            }
          }
          if (best >= 0) {
            h[best] += hn;
            this.mended -= hn * area;
          } else this.made -= hn * area;
          hn = 0;
        }
        h[k] = hn;
      }
    this.rate = rate;
  }

  /**
   * The heat goes with the glue. Af holds the thickness that crossed each face during the step; each layer of the giving
   * cell gives its share of the lubrication profile to the same layer of the taker, then every column that took part is
   * cut into equal layers again (its thickness is already the new one).
   */
  private transport(i0: number, j0: number, i1: number, j1: number): void {
    const { nx, h, h0, T, W, V, E, Af, off, touched, NZ, sT, sD, hot } = this;
    const dry = this.P.dry;
    for (let dir = 0; dir < 4; dir++) {
      const A = Af[dir], o = off[dir];
      for (let j = j0 - 3; j <= j1 + 3; j++)
        for (let i = i0 - 3; i <= i1 + 3; i++) {
          const k = j * nx + i, F = A[k];
          if (F === 0) continue;
          A[k] = 0;
          const kb = k + o;
          const don = F > 0 ? k : kb, rec = F > 0 ? kb : k;
          const v = F > 0 ? F : -F;
          const od = don * NZ, or = rec * NZ;
          if (!touched[don]) {
            touched[don] = 1;
            const d = h0[don] > dry ? h0[don] / NZ : 0;
            for (let l = 0; l < NZ; l++) {
              V[od + l] = d;
              E[od + l] = d * T[od + l];
            }
          }
          if (!touched[rec]) {
            touched[rec] = 1;
            const d = h0[rec] > dry ? h0[rec] / NZ : 0;
            for (let l = 0; l < NZ; l++) {
              V[or + l] = d;
              E[or + l] = d * T[or + l];
            }
          }
          for (let l = 0; l < NZ; l++) {
            let dv = v * W[od + l];
            const have = V[od + l] * 0.5;
            if (dv > have) dv = have;
            if (dv <= 0) continue;
            const t = T[od + l];
            V[od + l] -= dv;
            E[od + l] -= dv * t;
            V[or + l] += dv;
            E[or + l] += dv * t;
          }
        }
    }
    let wi0 = this.wi0, wi1 = this.wi1, wj0 = this.wj0, wj1 = this.wj1;
    for (let j = j0 - 3; j <= j1 + 3; j++)
      for (let i = i0 - 3; i <= i1 + 3; i++) {
        const k = j * nx + i;
        if (!touched[k]) continue;
        touched[k] = 0;
        const hn = h[k];
        if (hn <= dry) continue;
        if (i < wi0) wi0 = i;
        if (i > wi1) wi1 = i;
        if (j < wj0) wj0 = j;
        if (j > wj1) wj1 = j;
        const o = k * NZ;
        let sum = 0;
        for (let l = 0; l < NZ; l++) sum += V[o + l];
        if (sum <= 0) {
          // (glue arrived but the limiter gave it no heat: it comes from the warmest neighbour)
          let best = -1, warm = -1e9;
          for (let q = 0; q < 4; q++) {
            const kn = q === 0 ? k - 1 : q === 1 ? k + 1 : q === 2 ? k - nx : k + nx;
            if (h0[kn] > dry && T[kn * NZ + NZ - 1] > warm) {
              warm = T[kn * NZ + NZ - 1];
              best = kn;
            }
          }
          if (best >= 0) for (let l = 0; l < NZ; l++) T[o + l] = T[best * NZ + l];
          hot[k] = 1;
          continue;
        }
        const s = hn / sum;
        for (let l = 0; l < NZ; l++) {
          const v = V[o + l];
          sD[l] = v * s;
          sT[l] = v > 1e-14 ? E[o + l] / v : T[o + l];
        }
        this.remap(o, NZ, hn);
        hot[k] = 1;
      }
    this.wi0 = wi0;
    this.wi1 = wi1;
    this.wj0 = wj0;
    this.wj1 = wj1;
  }

  /**
   * Tools. Where the glue would stand above a ceiling, find the pressure Pc >= 0 that pushes exactly enough of it sideways
   * in this step (squeeze film between two walls: a quarter of the free mobility), and move it.
   */
  private squeeze(dt: number, wi0: number, wj0: number, wi1: number, wj1: number): void {
    const { nx, dx, h, b, ceil, K, Mf, Af, off, Pc, del } = this;
    const plate = this.plate;
    let i0 = wi0, j0 = wj0, i1 = wi1, j1 = wj1;
    if (plate >= INF) {
      if (this.ci1 < this.ci0) return;
      i0 = Math.max(i0, this.ci0);
      j0 = Math.max(j0, this.cj0);
      i1 = Math.min(i1, this.ci1);
      j1 = Math.min(j1, this.cj1);
      if (i1 < i0 || j1 < j0) return;
    }
    const mask = this.plateMask;
    const cOf = (k: number) => {
      const pl = mask && !mask[k] ? INF : plate;
      return ceil[k] < pl ? ceil[k] : pl;
    };
    let over = false;
    for (let j = j0; j <= j1 && !over; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * nx + i;
        if (b[k] + h[k] > cOf(k) + 1e-9 && K[k] > 0) {
          over = true;
          break;
        }
      }
    if (!over) return;
    const dry = this.P.dry, a = dt / (dx * dx);
    // face coefficients, the same for both directions of flow
    const touch = (k: number) => b[k] + h[k] >= cOf(k) - 1e-6;
    const mob = (k: number) => K[k] * h[k] * h[k] * h[k];
    for (let d = 0; d < 4; d++) {
      const M = Mf[d], o = off[d], w = WGT[d];
      for (let j = j0 - 2; j <= j1 + 2; j++)
        for (let i = i0 - 2; i <= i1 + 2; i++) {
          const k = j * nx + i, kb = k + o;
          let m = 0;
          const wa = h[k] > dry, wb = h[kb] > dry;
          if (wa && wb) m = 0.5 * (mob(k) + mob(kb)) * (touch(k) && touch(kb) ? 0.25 : 1);
          else if (wa && touch(k)) m = 0.5 * mob(k);
          else if (wb && touch(kb)) m = 0.5 * mob(kb);
          M[k] = m * w;
        }
    }
    for (let j = j0 - 3; j <= j1 + 3; j++) for (let i = i0 - 3; i <= i1 + 3; i++) if (i < i0 || i > i1 || j < j0 || j > j1) Pc[j * nx + i] = 0;
    // no hand pushes without limit: under the piece three times the mean pressure of its largest force over the glue it
    // touches, under the nozzle 2 MPa (16 N on its face)
    let touching = 0;
    if (plate < INF) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (h[j * nx + i] > dry && touch(j * nx + i)) touching++;
    const cap = plate < INF ? (3 * this.pressMax * 1e6) / (Math.max(touching, 16) * dx * dx) : 2e6;
    const M0 = Mf[0], M1 = Mf[1], M2 = Mf[2], M3 = Mf[3], o2 = off[2], o3 = off[3];
    const om = 1.6;
    let top = 0;
    for (let it = 0; it < 80; it++) {
      let change = 0;
      top = 0;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const k = j * nx + i;
          const c = cOf(k);
          if (c >= INF) continue;
          const ml = M0[k - 1], mr = M0[k], mu = M1[k - nx], md = M1[k], ma = M2[k - o2], mb = M2[k], mc = M3[k - o3], me = M3[k];
          const diag = a * (ml + mr + mu + md + ma + mb + mc + me);
          if (diag <= 0) continue;
          const want = (b[k] + h[k] - c + a * (ml * Pc[k - 1] + mr * Pc[k + 1] + mu * Pc[k - nx] + md * Pc[k + nx] + ma * Pc[k - o2] + mb * Pc[k + o2] + mc * Pc[k - o3] + me * Pc[k + o3])) / diag;
          let v = Pc[k] + om * (want - Pc[k]);
          if (v < 0) v = 0;
          else if (v > cap) v = cap;
          const d = v > Pc[k] ? v - Pc[k] : Pc[k] - v;
          if (d > change) change = d;
          if (v > top) top = v;
          Pc[k] = v;
        }
      if (change <= 1e-4 * top + 1e-9) break;
    }
    if (top <= 0) return;
    let force = 0;
    for (let j = j0 - 1; j <= j1 + 1; j++)
      for (let i = i0 - 1; i <= i1 + 1; i++) {
        const k = j * nx + i;
        force += Pc[k];
        let s = 0;
        for (let d = 0; d < 4; d++) {
          const M = Mf[d], o = off[d];
          s += M[k] * (Pc[k + o] - Pc[k]) - M[k - o] * (Pc[k] - Pc[k - o]);
        }
        del[k] = a * s;
      }
    for (let d = 0; d < 4; d++) {
      const M = Mf[d], Acc = Af[d], o = off[d];
      for (let j = j0 - 2; j <= j1 + 2; j++)
        for (let i = i0 - 2; i <= i1 + 2; i++) {
          const k = j * nx + i;
          if (M[k]) Acc[k] -= a * M[k] * (Pc[k + o] - Pc[k]);
        }
    }
    this.force = force * dx * dx * 1e-6;
    const LB = this.boxL, HB = this.boxH;
    LB.fill(i0 - 2, j0 - 2, j1 + 3);
    HB.fill(i1 + 2, j0 - 2, j1 + 3);
    this.lift(dt, j0 - 2, j1 + 2, LB, HB);
  }

  /**
   * Heat sideways from column to column through the glue (layer to the layer at the same share of the height, over the
   * thinner of the two). Small next to the heat that goes down, but it is what keeps a thin foot beside a thick body warm.
   */
  private sideways(dt: number, i0: number, j0: number, i1: number, j1: number): void {
    const { nx, dx, h, T, hot, NZ, P, D } = this;
    const dry = P.dry;
    const a = (P.kSide * P.kGlue) / P.rcGlue / (dx * dx);
    if (a <= 0) return;
    const rounds = Math.max(1, Math.ceil((a * dt) / 0.2));
    const c = (a * dt) / rounds;
    for (let r = 0; r < rounds; r++) {
      for (let dir = 0; dir < 2; dir++) {
        const o = dir ? nx : 1;
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const k = j * nx + i, kb = k + o;
            if (!(hot[k] || hot[kb]) || h[k] <= dry || h[kb] <= dry) continue;
            const ha = h[k], hb = h[kb], lo = ha < hb ? ha : hb;
            const fa = (c * lo) / ha, fb = (c * lo) / hb;
            const oa = k * NZ, ob = kb * NZ;
            for (let l = 0; l < NZ; l++) {
              const dT = T[ob + l] - T[oa + l];
              D[oa + l] += fa * dT;
              D[ob + l] -= fb * dT;
            }
            hot[k] = hot[kb] = 1;
          }
      }
      for (let j = j0; j <= j1 + 1; j++)
        for (let i = i0; i <= i1 + 1; i++) {
          const k = j * nx + i;
          if (h[k] <= dry) continue;
          const o = k * NZ;
          for (let l = 0; l < NZ; l++) {
            T[o + l] += D[o + l];
            D[o + l] = 0;
          }
        }
    }
  }

  /** Glue that would not give way carries the flat piece: it comes to rest on the highest glue under it. */
  private rest(i0: number, j0: number, i1: number, j1: number): void {
    const { nx, h, b, plate } = this, mask = this.plateMask, dry = this.P.dry;
    if (plate >= INF) return;
    let up = 0;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * nx + i;
        if (mask && !mask[k]) continue;
        const o = b[k] + h[k] - plate;
        if (h[k] > dry && o > up) up = o;
      }
    if (up > 1e-9) this.plate = plate + up;
  }

  /** Conduction through each warm column: mat, card, glue layers, air. Backward Euler, one tridiagonal solve per column. */
  private conduct(dt: number, i0: number, j0: number, i1: number, j1: number): void {
    const { nx, h, T, Ts, hot, NZ, NS, capS, gS, ca, cb, cc, cr, P } = this;
    const dry = P.dry, amb = P.tAmbient, idt = 1 / dt;
    const top = P.substrate[0];
    const plate = this.plate;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * nx + i;
        if (!hot[k]) continue;
        const wet = h[k] > dry, m = wet ? NS + NZ : NS, os = k * NS, og = k * NZ;
        for (let q = 0; q < NS; q++) {
          const gd = q > 0 ? gS[q - 1] : 0, gu = q < NS - 1 ? gS[q] : 0;
          ca[q] = -gd;
          cc[q] = -gu;
          cb[q] = capS[q] * idt + gd + gu;
          cr[q] = capS[q] * idt * Ts[os + q];
        }
        if (wet) {
          const d = h[k] / NZ, gg = P.kGlue / d, cap = P.rcGlue * d;
          const gi = 1 / (top.d / (2 * top.k) + P.rContact + d / (2 * P.kGlue));
          // under a piece pressed on, the card above takes the place of the air: a poor sink, like still air
          const pl = this.plateMask && !this.plateMask[k] ? INF : plate;
          const covered = this.b[k] + h[k] >= (this.ceil[k] < pl ? this.ceil[k] : pl) - 1e-3;
          const ga = 1 / (d / (2 * P.kGlue) + 1 / (covered ? P.hAir * 0.5 : P.hAir));
          cc[NS - 1] = -gi;
          cb[NS - 1] += gi;
          for (let l = 0; l < NZ; l++) {
            const q = NS + l;
            const gd = l === 0 ? gi : gg, gu = l === NZ - 1 ? 0 : gg;
            ca[q] = -gd;
            cc[q] = -gu;
            cb[q] = cap * idt + gd + gu;
            cr[q] = cap * idt * T[og + l];
          }
          cb[m - 1] += ga;
          cr[m - 1] += ga * amb;
        } else {
          const ga = 1 / (top.d / (2 * top.k) + 1 / P.hAir);
          cb[NS - 1] += ga;
          cr[NS - 1] += ga * amb;
        }
        // Thomas
        for (let q = 1; q < m; q++) {
          const w = ca[q] / cb[q - 1];
          cb[q] -= w * cc[q - 1];
          cr[q] -= w * cr[q - 1];
        }
        let x = cr[m - 1] / cb[m - 1];
        let warm = x - amb > 0.3 || amb - x > 0.3;
        if (wet) T[og + NZ - 1] = x;
        else Ts[os + NS - 1] = x;
        for (let q = m - 2; q >= 0; q--) {
          x = (cr[q] - cc[q] * x) / cb[q];
          if (x - amb > 0.3) warm = true;
          if (q >= NS) T[og + q - NS] = x;
          else Ts[os + q] = x;
        }
        if (!warm) hot[k] = 0;
      }
  }
}

/**
 * Solve a system with two diagonals below and two above the main one, in place, with row pivoting (the matrix is not
 * symmetric and not diagonally dominant: mobility times a fourth difference).
 * B holds 7 numbers per row: the columns row-2 .. row+4 (the last two are room for the pivoting). r in, x out.
 */
function bandSolve(n: number, B: Float64Array, r: Float64Array): void {
  for (let i = 0; i < n; i++) {
    // pivot among rows i, i+1, i+2 in column i
    let pr = i, best = Math.abs(B[i * 7 + 2]);
    if (i + 1 < n && Math.abs(B[(i + 1) * 7 + 1]) > best) {
      pr = i + 1;
      best = Math.abs(B[(i + 1) * 7 + 1]);
    }
    if (i + 2 < n && Math.abs(B[(i + 2) * 7]) > best) pr = i + 2;
    if (pr !== i) {
      const s = pr - i;
      for (let q = 0; q < 5; q++) {
        const t = B[i * 7 + 2 + q];
        B[i * 7 + 2 + q] = B[pr * 7 + 2 - s + q];
        B[pr * 7 + 2 - s + q] = t;
      }
      const t = r[i];
      r[i] = r[pr];
      r[pr] = t;
    }
    const inv = 1 / B[i * 7 + 2];
    for (let s = 1; s <= 2 && i + s < n; s++) {
      const o = (i + s) * 7 + 2 - s;
      const f = B[o] * inv;
      if (f === 0) continue;
      B[o] = 0;
      for (let q = 1; q < 5; q++) B[o + q] -= f * B[i * 7 + 2 + q];
      r[i + s] -= f * r[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = r[i];
    for (let q = 1; q < 5 && i + q < n; q++) s -= B[i * 7 + 2 + q] * r[i + q];
    r[i] = s / B[i * 7 + 2];
  }
}
