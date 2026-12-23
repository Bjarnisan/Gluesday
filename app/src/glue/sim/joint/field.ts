/**
 * The carrier of the joint hot glue: one thickness per cell, worked out only where glue is young (the 2-3 s behind the nozzle).
 *
 *  - Rest shape instead of a flow solve: molten glue moves towards  gamma * laplace(surface) - weight * surface = constant
 *    (a cap where it is small, a puddle about 2 mm high where it is large). What a cell gives up is handed to the molten
 *    cells within about a bead width, so volume is kept exactly and two blobs that do not touch do not trade glue.
 *    Nine-point laplacian (film: four neighbours make diamonds).
 *  - Contact line as in exp/glue-film: dry cells are exactly dry; glue enters one only when it stands steeper than thetaE
 *    over its last cell, at the speed of Cox and Voinov with the viscosity of that column; much steeper, it rolls over at
 *    once. It never draws back. So the cold foot stops the glue, not a width rule.
 *  - Old glue: a cell keeps when it last got hot glue and how hot. New glue on glue that is still soft makes all of it
 *    molten again (melts in); on set glue the old stays as ground and the new lies on top.
 *  - A piece pressed on: Reynolds squeeze under a flat plate (pressure solved under the plate, zero at its free edge),
 *    force limited to a hand's; glue that leaves under the edge of the piece is free again and rolls up as a rim.
 * PURE: no clock, no randomness.
 */
import { JP, PRESS_FLAT_SECONDS, SPREAD_SECONDS, tempAfter, viscosity } from './params';

const smooth = (a: number, b: number, x: number): number => {
  const q = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return q * q * (3 - 2 * q);
};

export class JointField {
  readonly n: number;
  /** Ground (mm), set glue that counts as ground (mm), glue that may still move (mm). */
  readonly b: Float32Array;
  readonly base: Float32Array;
  readonly h: Float32Array;
  /** When the cell last got molten glue (s), its landing temperature (C), and the volume that temperature is the mean of. */
  readonly born: Float32Array;
  readonly t0: Float32Array;
  private tv: Float32Array;
  readonly wet: Uint8Array;
  private prog: Float32Array;
  private m: Float32Array;
  private d: Float32Array;
  private give: Float32Array;
  private run: Float64Array;
  /** 1 where the pressed piece is; height of its underside (mm, absolute), 1e30 before it comes. */
  area: Uint8Array | null = null;
  plate = 1e30;
  /** Largest force the piece took (N) and whether set glue stopped it. */
  force = 0;
  held = false;
  /** Volume clipped away or added by rounding (mm3). */
  mended = 0;
  top = 0;
  private boxes: { t: number; x0: number; y0: number; x1: number; y1: number }[] = [];

  constructor(readonly w: number, readonly hh: number, readonly cell: number, ground?: (x: number, y: number) => number) {
    const n = (this.n = w * hh);
    this.b = new Float32Array(n);
    this.base = new Float32Array(n);
    this.h = new Float32Array(n);
    this.born = new Float32Array(n).fill(-1e9);
    this.t0 = new Float32Array(n);
    this.tv = new Float32Array(n);
    this.wet = new Uint8Array(n);
    this.prog = new Float32Array(n);
    this.m = new Float32Array(n);
    this.d = new Float32Array(n);
    this.give = new Float32Array(n);
    this.run = new Float64Array(Math.max(w, hh) + 1);
    if (ground) for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) this.b[j * w + i] = ground((i + 0.5) * cell, (j + 0.5) * cell);
  }

  private at(x: number, y: number): number {
    const i = Math.min(this.w - 1, Math.max(0, Math.floor(x / this.cell))), j = Math.min(this.hh - 1, Math.max(0, Math.floor(y / this.cell)));
    return j * this.w + i;
  }
  inside(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w * this.cell && y < this.hh * this.cell;
  }
  surfaceAt(x: number, y: number): number {
    const k = this.at(x, y);
    return this.b[k] + this.base[k] + this.h[k];
  }
  tempAt(k: number, now: number): number {
    return tempAfter(this.t0[k], now - this.born[k], this.base[k] + this.h[k]);
  }
  /** 0..1: how molten the glue at a place is. */
  hotAt(x: number, y: number, now: number): number {
    const k = this.at(x, y);
    return this.base[k] + this.h[k] > 0.02 ? smooth(JP.tSoft, JP.tSoft + 40, this.tempAt(k, now)) : 0;
  }
  volume(): number {
    let v = 0;
    for (let k = 0; k < this.n; k++) v += this.base[k] + this.h[k];
    return v * this.cell * this.cell;
  }

  private touch(x0: number, y0: number, x1: number, y1: number, now: number): void {
    const c = this.cell, pad = JP.reach + 2 * c;
    const bx = { t: now, x0: Math.max(0, Math.floor((x0 - pad) / c)), y0: Math.max(0, Math.floor((y0 - pad) / c)), x1: Math.min(this.w - 1, Math.ceil((x1 + pad) / c)), y1: Math.min(this.hh - 1, Math.ceil((y1 + pad) / c)) };
    const last = this.boxes[this.boxes.length - 1];
    if (last && now - last.t < 0.1) {
last.x0 = Math.min(last.x0, bx.x0); last.y0 = Math.min(last.y0, bx.y0); last.x1 = Math.max(last.x1, bx.x1); last.y1 = Math.max(last.y1, bx.y1);
    } else this.boxes.push(bx);
  }

  /** Molten glue arrives: `vol` mm3 at T degrees as a cap of radius r around (x, y). Returns what fell beside the sheet. */
  deposit(x: number, y: number, r: number, vol: number, T: number, now: number): number {
    if (vol <= 0) return 0;
    if (!this.inside(x, y)) return vol;
    const c = this.cell, R = Math.max(r, 0.75 * c), w = this.w;
    const i0 = Math.max(0, Math.floor((x - R) / c)), i1 = Math.min(w - 1, Math.floor((x + R) / c)), j0 = Math.max(0, Math.floor((y - R) / c)), j1 = Math.min(this.hh - 1, Math.floor((y + R) / c));
    let sum = 0;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const q = 1 - (((i + 0.5) * c - x) ** 2 + ((j + 0.5) * c - y) ** 2) / (R * R);
        if (q > 0) sum += q;
      }
    const one = sum <= 0;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * w + i;
        let q = one ? (k === this.at(x, y) ? 1 : 0) : (1 - (((i + 0.5) * c - x) ** 2 + ((j + 0.5) * c - y) ** 2) / (R * R)) / sum;
        if (q <= 0) continue;
        q = (q * vol) / (c * c);
        this.heat(k, q, T, now);
        this.h[k] += q;
        if (this.b[k] + this.base[k] + this.h[k] > this.top) this.top = this.b[k] + this.base[k] + this.h[k];
      }
    this.touch(x - R, y - R, x + R, y + R, now);
    return 0;
  }

  /** A cell is about to get `q` mm of glue at T: what is there melts in if it is still soft, otherwise it becomes ground. */
  private heat(k: number, q: number, T: number, now: number): void {
    const old = this.h[k];
    if (old > 0.02 && now - this.born[k] > 0.5) {
      if (this.tempAt(k, now) < JP.tSoft) {
        this.base[k] += old; this.h[k] = 0; this.tv[k] = 0;
      } else {
        // (the old glue comes back at what it has cooled to)
        this.t0[k] = this.tempAt(k, now);
      }
    }
    const v = this.tv[k];
    this.t0[k] = v + q > 0 ? (this.t0[k] * v + T * q) / (v + q) : T;
    this.tv[k] = v + q;
    this.born[k] = now;
    this.wet[k] = 1;
  }

  /** The flat face of the nozzle (radius R, underside at z): molten glue under it that stands higher goes to its rim. */
  nozzle(x: number, y: number, z: number, R: number, now: number): void {
    const c = this.cell, w = this.w, Ro = R + 1.5 * c + 0.4;
    const i0 = Math.max(0, Math.floor((x - Ro) / c)), i1 = Math.min(w - 1, Math.floor((x + Ro) / c)), j0 = Math.max(0, Math.floor((y - Ro) / c)), j1 = Math.min(this.hh - 1, Math.floor((y + Ro) / c));
    let excess = 0, ring = 0, T = 0;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * w + i, d2 = ((i + 0.5) * c - x) ** 2 + ((j + 0.5) * c - y) ** 2;
        if (d2 < R * R) {
          const over = this.b[k] + this.base[k] + this.h[k] - z;
          if (over > 0 && this.h[k] > 0 && now - this.born[k] < SPREAD_SECONDS) {
            const take = Math.min(over, this.h[k]);
            this.h[k] -= take; excess += take; T += take * this.t0[k];
          }
        } else if (d2 < Ro * Ro && this.b[k] + this.base[k] < z + 1) ring++;
      }
    if (excess <= 0) return;
    if (ring === 0) { this.mended -= excess * c * c; return; }
    T /= excess;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * w + i, d2 = ((i + 0.5) * c - x) ** 2 + ((j + 0.5) * c - y) ** 2;
        if (d2 >= R * R && d2 < Ro * Ro && this.b[k] + this.base[k] < z + 1) {
          this.heat(k, excess / ring, T, now);
          this.h[k] += excess / ring;
        }
      }
  }

  /** The cells that may still be moving at `now`: null when everything stands. */
  private active(now: number, keep: number): { x0: number; y0: number; x1: number; y1: number } | null {
    while (this.boxes.length && now - this.boxes[0].t > keep) this.boxes.shift();
    if (!this.boxes.length) return null;
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (const q of this.boxes) { x0 = Math.min(x0, q.x0); y0 = Math.min(y0, q.y0); x1 = Math.max(x1, q.x1); y1 = Math.max(y1, q.y1); }
    return { x0, y0, x1, y1 };
  }

  /** One step of `dt` seconds for everything young enough to move. Returns false when nothing was. */
  step(now: number, dt: number): boolean {
    const keep = SPREAD_SECONDS * 1.6 + 0.2;
    const A = this.active(now, keep);
    if (!A) return false;
    const { w, cell: c, h, b, base, wet, m, d, give, run } = this;
    let { x0, y0, x1, y1 } = A;
    const lc2 = JP.gamma / JP.weight, plate = this.plate, area = this.area;
    // how much each cell may move: by its age (and thickness), nothing under the pressed piece
    let any = false, tx0 = w, ty0 = this.hh, tx1 = -1, ty1 = -1;
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const k = j * w + i;
        let mk = 0;
        if (wet[k]) {
          const H = base[k] + h[k], S = SPREAD_SECONDS * Math.min(1.6, Math.max(0.6, H / 1.5));
          mk = 1 - smooth(0.4 * S, S, now - this.born[k]);
          if (mk > 0 && area && area[k] && b[k] + H >= plate - 1e-4) mk = 0;
        }
        m[k] = mk;
        if (mk > 0) {
          any = true;
          if (i < tx0) tx0 = i; if (i > tx1) tx1 = i; if (j < ty0) ty0 = j; if (j > ty1) ty1 = j;
        }
      }
    if (!any) return true;
    // (only the cells that move, and those within reach of them)
    const rr = Math.max(1, Math.round(JP.reach / c)), cap = 0.2 * c * c;
    x0 = Math.max(x0, tx0 - rr - 1); y0 = Math.max(y0, ty0 - rr - 1); x1 = Math.min(x1, tx1 + rr + 1); y1 = Math.min(y1, ty1 + rr + 1);
    const its = Math.min(10, Math.max(1, Math.ceil((JP.relax * dt) / cap))), tau = Math.min(cap, (JP.relax * dt) / its);
    const s = (k: number): number => b[k] + base[k] + h[k];
    for (let it = 0; it < its; it++) {
      for (let j = y0; j <= y1; j++)
        for (let i = x0; i <= x1; i++) {
          const k = j * w + i;
          d[k] = 0;
          if (m[k] <= 0) continue;
          const il = i > 0 ? k - 1 : k, ir = i < w - 1 ? k + 1 : k, ju = j > 0 ? -w : 0, jd = j < this.hh - 1 ? w : 0;
          const sc = b[k] + base[k] + h[k], a1 = il, a2 = ir, a3 = k + ju, a4 = k + jd, a5 = il + ju, a6 = ir + ju, a7 = il + jd, a8 = ir + jd;
          const lap = (4 * (b[a1] + base[a1] + h[a1] + b[a2] + base[a2] + h[a2] + b[a3] + base[a3] + h[a3] + b[a4] + base[a4] + h[a4]) + b[a5] + base[a5] + h[a5] + b[a6] + base[a6] + h[a6] + b[a7] + base[a7] + h[a7] + b[a8] + base[a8] + h[a8] - 20 * sc) / (6 * c * c);
          d[k] = m[k] * (lap - sc / lc2);
        }
      // what the cells give up goes to the molten cells within reach, in proportion to how freely they move (two box sums)
      this.box(m, give, x0, y0, x1, y1, rr, run);
      for (let j = y0; j <= y1; j++)
        for (let i = x0; i <= x1; i++) {
          const k = j * w + i;
          give[k] = m[k] > 0 && give[k] > 0 ? -d[k] / give[k] : 0;
        }
      this.box(give, give, x0, y0, x1, y1, rr, run);
      for (let j = y0; j <= y1; j++)
        for (let i = x0; i <= x1; i++) {
          const k = j * w + i;
          if (m[k] <= 0) continue;
          let v = h[k] + tau * (d[k] + m[k] * give[k]);
          if (area && area[k] && b[k] + base[k] + v > plate) { this.mended -= (b[k] + base[k] + v - plate) * c * c; v = plate - b[k] - base[k]; }
          if (v < 0) { this.mended += -v * c * c; v = 0; }
          h[k] = v;
        }
    }
    // the contact line
    const lim = Math.tan(JP.thetaE), e3 = JP.thetaE ** 3;
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const k = j * w + i;
        if (wet[k]) continue;
        let best = 0, from = -1;
        for (let q = 0; q < 8; q++) {
          const di = q === 0 || q === 4 || q === 6 ? -1 : q === 1 || q === 5 || q === 7 ? 1 : 0, dj = q === 2 || q === 4 || q === 5 ? -1 : q === 3 || q === 6 || q === 7 ? 1 : 0;
          const a = i + di, e = j + dj;
          if (a < 0 || e < 0 || a >= w || e >= this.hh) continue;
          const o = e * w + a;
          if (!wet[o] || m[o] <= 0) continue;
          const slope = (s(o) - b[k] - base[k]) / (q < 4 ? c : c * Math.SQRT2);
          if (slope > best) { best = slope; from = o; }
        }
        if (from < 0 || best <= lim) continue;
        if (best < JP.tanRoll) {
          const th = Math.atan(best), U = ((JP.gamma / viscosity(this.tempAt(from, now))) * (th ** 3 - e3)) / (9 * JP.coxLog);
          this.prog[k] += (U * dt) / c;
          if (this.prog[k] < 1) continue;
        }
        wet[k] = 1; this.born[k] = this.born[from]; this.t0[k] = this.t0[from]; this.tv[k] = 1e-6;
      }
    return true;
  }

  /** out = sum of src over a square of +-r cells, inside the box. (src and out may be the same array.) */
  private box(src: Float32Array, out: Float32Array, x0: number, y0: number, x1: number, y1: number, r: number, run: Float64Array): void {
    const w = this.w, t = this.d2 ?? (this.d2 = new Float32Array(this.n));
    for (let j = y0; j <= y1; j++) {
      run[0] = 0;
      for (let i = x0; i <= x1; i++) run[i - x0 + 1] = run[i - x0] + src[j * w + i];
      for (let i = x0; i <= x1; i++) t[j * w + i] = run[Math.min(x1, i + r) - x0 + 1] - run[Math.max(x0, i - r) - x0];
    }
    for (let i = x0; i <= x1; i++) {
      run[0] = 0;
      for (let j = y0; j <= y1; j++) run[j - y0 + 1] = run[j - y0] + t[j * w + i];
      for (let j = y0; j <= y1; j++) out[j * w + i] = run[Math.min(y1, j + r) - y0 + 1] - run[Math.max(y0, j - r) - y0];
    }
  }
  private d2: Float32Array | null = null;

  /**
   * A flat piece is pressed on, down to `gap` over the paper within `over` seconds, where `under(x, y)` says the piece is.
   * Returns the height its underside came to rest at (mm over the paper).
   */
  press(now: number, gap: number, over: number, under: (x: number, y: number) => boolean): number {
    const { w, hh, cell: c, h, b, base, wet, n } = this;
    const area = (this.area = new Uint8Array(n));
    let top = 0, lowGround = 1e9;
    for (let j = 0; j < hh; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i;
        if (!under((i + 0.5) * c, (j + 0.5) * c)) continue;
        area[k] = 1;
        if (b[k] < lowGround) lowGround = b[k];
        if (b[k] + base[k] + h[k] > top) top = b[k] + base[k] + h[k];
      }
    if (top <= 0) return gap;
    const target = lowGround + gap;
    // what has set holds the piece up
    // (a bead sets as a whole: its thin flanks are judged by the thickest glue within 2 mm)
    const thick = new Float32Array(n), tmp = new Float32Array(n), rr = Math.max(1, Math.round(2 / c));
    for (let j = 0; j < hh; j++)
      for (let i = 0; i < w; i++) {
        let v = 0;
        for (let a = Math.max(0, i - rr); a <= Math.min(w - 1, i + rr); a++) v = Math.max(v, base[j * w + a] + h[j * w + a]);
        tmp[j * w + i] = v;
      }
    for (let j = 0; j < hh; j++)
      for (let i = 0; i < w; i++) {
        let v = 0;
        for (let a = Math.max(0, j - rr); a <= Math.min(hh - 1, j + rr); a++) v = Math.max(v, tmp[a * w + i]);
        thick[j * w + i] = v;
      }
    let stop = target, squeeze = 0, muSum = 0;
    for (let k = 0; k < n; k++) {
      if (!area[k]) continue;
      const H = base[k] + h[k];
      if (H <= 0) continue;
      const soft = now - this.born[k] < PRESS_FLAT_SECONDS * Math.max(0.2, (thick[k] / 1.5) ** 2);
      const stiff = b[k] + base[k] + (soft ? 0 : h[k]);
      if (stiff > stop) { stop = stiff; this.held = true; }
      if (soft && b[k] + H > target) { squeeze += h[k]; muSum += h[k] * viscosity(this.tempAt(k, now)); }
    }
    const mu = squeeze > 0 ? muSum / squeeze : JP.mu0;
    const p = new Float32Array(n), e = new Float32Array(n);
    const steps = 40;
    let z = Math.max(stop, top), spent = 0;
    const dz = (z - stop) / steps, dt0 = over / steps;
    // (after the last step down, or when the hand gives up, the plate stays and the rest of the excess is worked off)
    let fixed = -1;
    for (let st = 0; st < steps + 40; st++) {
      if (fixed < 0 && (st >= steps || z <= stop + 1e-6)) fixed = z;
      const zn = fixed >= 0 ? fixed : Math.max(stop, z - dz);
      // cells that touch the plate and how much they have too much
      let count = 0, worst = 0;
      for (let k = 0; k < n; k++) {
        e[k] = 0;
        if (!area[k]) { p[k] = 0; continue; }
        const x = b[k] + base[k] + h[k] - zn;
        if (x > 0 && h[k] > 0) { e[k] = Math.min(x, h[k]); count++; if (x > worst) worst = x; } else p[k] = 0;
      }
      if (!count || worst < 1e-3) { z = zn; if (fixed >= 0) break; continue; }
      // pressure under the plate: sum over neighbours (p - p_neighbour) = excess, zero where the glue is free
      for (let it = 0; it < 50; it++)
        for (let j = 0; j < hh; j++)
          for (let i = 0; i < w; i++) {
            const k = j * w + i;
            if (e[k] <= 0) continue;
            let sum = 0, cnt = 0;
            if (i > 0 && this.open(k - 1, zn)) { sum += p[k - 1]; cnt++; }
            if (i < w - 1 && this.open(k + 1, zn)) { sum += p[k + 1]; cnt++; }
            if (j > 0 && this.open(k - w, zn)) { sum += p[k - w]; cnt++; }
            if (j < hh - 1 && this.open(k + w, zn)) { sum += p[k + w]; cnt++; }
            if (cnt) p[k] += 1.75 * ((e[k] + sum) / cnt - p[k]);
          }
      // the force that takes: a hand has no more than pressForce, then it takes longer (and at some point gives up)
      if (fixed < 0) {
        let ps = 0;
        for (let k = 0; k < n; k++) if (e[k] > 0) ps += p[k];
        const g = Math.max(0.05, zn - lowGround);
        const F = (ps * 12 * mu * c * c * c * c) / (g * g * g * dt0) * 1e-6;
        const need = F > JP.pressForce ? (dt0 * F) / JP.pressForce : dt0;
        this.force = Math.max(this.force, Math.min(F, JP.pressForce));
        if (spent + need > over + 4) { this.held = true; fixed = z; continue; }
        spent += need;
      }
      // move the glue along the pressure
      for (let j = 0; j < hh; j++)
        for (let i = 0; i < w; i++) {
          const k = j * w + i;
          if (e[k] <= 0 || p[k] <= 0) continue;
          let out = 0;
          const f: number[] = [0, 0, 0, 0], o = [k - 1, k + 1, k - w, k + w], ok = [i > 0, i < w - 1, j > 0, j < hh - 1];
          for (let q = 0; q < 4; q++)
            if (ok[q] && this.open(o[q], zn) && p[k] > p[o[q]]) { f[q] = p[k] - p[o[q]]; out += f[q]; }
          if (out <= 0) continue;
          const scale = Math.min(1, h[k] / out);
          for (let q = 0; q < 4; q++) {
            if (f[q] <= 0) continue;
            const v = f[q] * scale, t = o[q];
            const tvv = this.tv[t];
            this.t0[t] = (this.t0[t] * tvv + this.t0[k] * v) / (tvv + v); this.tv[t] = tvv + v;
            if (this.born[k] > this.born[t]) this.born[t] = this.born[k];
            wet[t] = 1; h[t] += v; h[k] -= v;
          }
        }
      z = zn;
    }
    // what is still too high (rounding of the solve) is cut and counted
    this.plate = z;
    for (let k = 0; k < n; k++)
      if (area[k] && b[k] + base[k] + h[k] > z + 1e-6 && h[k] > 0) {
        const cut = Math.min(h[k], b[k] + base[k] + h[k] - z);
        h[k] -= cut; this.mended -= cut * c * c;
      }
    // the glue that came out from under the piece is free: it rolls up along the edge
    let x0 = w, y0 = hh, x1 = -1, y1 = -1;
    for (let j = 0; j < hh; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i;
        if (area[k] || !wet[k] || h[k] <= 0) continue;
        let near = false;
        for (let q = -3; q <= 3 && !near; q++) for (let r = -3; r <= 3; r++) {
          const a = i + r, f = j + q;
          if (a >= 0 && f >= 0 && a < w && f < hh && area[f * w + a] && wet[f * w + a]) { near = true; break; }
        }
        if (!near) continue;
        this.born[k] = now + spent;
        if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j;
      }
    if (x1 >= 0) this.touch(x0 * c, y0 * c, (x1 + 1) * c, (y1 + 1) * c, now + spent);
    return z - lowGround;
  }

  /** May glue be pushed into this cell under a plate at z: not into a wall. */
  private open(k: number, z: number): boolean {
    return this.b[k] + this.base[k] < z - 1e-4 || !this.area![k];
  }
}
