/**
 * Cocoa on a card, as a grid. Pure (no DOM).
 *
 *   on top:  a thin film of depth h (mm), moved by "virtual pipes" with momentum between neighbour cells; it only wets a
 *            dry cell when it stands higher than a pinning threshold (surface tension), which gives the rounded front
 *            and makes it bank up against the raised edges of glued pieces
 *   in:      paper drinks it (s, mm of water held); inside the paper it creeps by diffusion with a threshold and
 *            fibre noise (Washburn 1921: a capillary front advances like sqrt(t), which diffusion gives for free)
 *   colour:  cocoa (pigment) rides with the water, lags behind it in the paper, and is left where water leaves last:
 *            the drying edge (Deegan et al. 1997, Nature 389: the coffee ring). The sharp dark outline on top of that
 *            is drawn from the furthest reach of the wet (`tide`), because a grid this coarse cannot concentrate
 *            it enough on its own.
 *   dye:     coloured paper and felt tip let go of their colour into the water; wax (crayon) and tape take no water.
 */

/** What a cell of the surface is. */
export interface Ground {
  w: number;
  h: number;
  /** mm per cell, and the mm position of cell (0, 0) relative to the card's top left. */
  cell: number;
  x0: number;
  y0: number;
  /** surface height, mm */
  z: Float32Array;
  /** water the paper can hold (mm of depth); 0 = waterproof (tape, wax, the desk) */
  cap: Float32Array;
  /** share of the free capacity filled per second */
  rate: Float32Array;
  /** 1 = card, 0 = desk */
  onCard: Uint8Array;
  /** wax on top: liquid beads here and does not wet */
  wax: Uint8Array;
  /** dye that can still come off: rgb absorbance and how much */
  dye: Float32Array;
  dyeLeft: Float32Array;
  /** felt tip or paint lies here: it runs far further than the colour of a paper */
  felt: Uint8Array;
}

export const emptyGround = (w: number, h: number, cell: number, x0 = 0, y0 = 0): Ground => ({
  w, h, cell, x0, y0,
  z: new Float32Array(w * h),
  cap: new Float32Array(w * h),
  rate: new Float32Array(w * h),
  onCard: new Uint8Array(w * h),
  wax: new Uint8Array(w * h),
  dye: new Float32Array(w * h * 3),
  dyeLeft: new Float32Array(w * h),
  felt: new Uint8Array(w * h),
});

/** Everything that stays when the card is kept (and comes back on undo). */
export interface Marks {
  s: Float32Array;
  film: Float32Array;
  stain: Float32Array;
  tide: Float32Array;
  wetMax: Float32Array;
  dye: Float32Array;
  pill: Float32Array;
}

const rand = (i: number, seed: number): number => {
  let t = Math.imul(i ^ (seed * 374761393), 668265263);
  t = Math.imul(t ^ (t >>> 15), 2246822519);
  return ((t ^ (t >>> 13)) >>> 0) / 4294967296;
};

/** Smooth value noise, 0..1. */
export function noise(x: number, y: number, seed: number): number {
  const i = Math.floor(x), j = Math.floor(y);
  let fx = x - i, fy = y - j;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const r = (a: number, b: number) => rand(a * 7919 + b * 104729, seed);
  const u = r(i, j) + (r(i + 1, j) - r(i, j)) * fx;
  const v = r(i, j + 1) + (r(i + 1, j + 1) - r(i, j + 1)) * fx;
  return u + (v - u) * fy;
}

const DRY_H = 0.06;

export class Spill {
  readonly n: number;
  /** film depth, mm */
  readonly h: Float32Array;
  /** cocoa in the film (depth x strength) */
  readonly p: Float32Array;
  /** water in the paper, mm */
  readonly s: Float32Array;
  /** cocoa in the paper */
  readonly q: Float32Array;
  /** cocoa left behind, dry */
  readonly d: Float32Array;
  readonly tide: Float32Array;
  /** furthest the paper has been wet, 0..1 */
  readonly wetMax: Float32Array;
  readonly filmMax: Float32Array;
  /** dye adrift in the paper (rgb) and dye put down */
  readonly ink: Float32Array;
  /** clouds of felt tip round the lines that got wet (rgb), made with the tide */
  readonly bloom: Float32Array;
  /** fibres rubbed up by the towel */
  readonly pill: Float32Array;
  private readonly fx: Float32Array;
  private readonly fy: Float32Array;
  private readonly head: Float32Array;
  private readonly out: Float32Array;
  private readonly pin: Float32Array;
  private readonly kx: Float32Array;
  private readonly ky: Float32Array;
  private readonly ds: Float32Array;
  private readonly dq: Float32Array;
  private readonly di: Float32Array;
  private bx0 = 1e9;
  private by0 = 1e9;
  private bx1 = -1;
  private by1 = -1;
  /** tilt: mm of head per mm of way */
  tiltX = 0;
  tiltY = 0;
  private tideStale = false;

  constructor(readonly g: Ground, seed = 5) {
    const n = (this.n = g.w * g.h);
    const f = () => new Float32Array(n);
    this.h = f(); this.p = f(); this.s = f(); this.q = f(); this.d = f(); this.tide = f();
    this.wetMax = f(); this.filmMax = f(); this.pill = f();
    this.ink = new Float32Array(n * 3);
    this.bloom = new Float32Array(n * 3);
    this.fx = f(); this.fy = f(); this.head = f(); this.out = f(); this.ds = f(); this.dq = f();
    this.di = new Float32Array(n * 3);
    this.pin = f(); this.kx = f(); this.ky = f();
    for (let j = 0; j < g.h; j++)
      for (let i = 0; i < g.w; i++) {
        const k = j * g.w + i, x = i * g.cell, y = j * g.cell;
        this.pin[k] = 0.55 + 0.75 * noise(x / 7, y / 7, seed) + 0.1 * noise(x / 2, y / 2, seed + 1);
        // fibres: longer along x than y, clumped
        const a = noise(x / 6, y / 1.1, seed + 2), b = noise(x / 1.2, y / 3.5, seed + 3), c = noise(x / 2.2, y / 2.2, seed + 4);
        this.kx[k] = 0.1 + 1.9 * a * a * (0.4 + 1.2 * c);
        this.ky[k] = 0.1 + 1.5 * b * b * (0.4 + 1.2 * c);
      }
  }

  private grow(i0: number, j0: number, i1: number, j1: number): void {
    this.bx0 = Math.max(1, Math.min(this.bx0, i0));
    this.by0 = Math.max(1, Math.min(this.by0, j0));
    this.bx1 = Math.min(this.g.w - 2, Math.max(this.bx1, i1));
    this.by1 = Math.min(this.g.h - 2, Math.max(this.by1, j1));
  }

  /** Calls `fn` for the cells of a disc (mm, card coordinates). */
  disc(x: number, y: number, r: number, fn: (k: number, q: number) => void): void {
    const { g } = this;
    const ci = (x - g.x0) / g.cell, cj = (y - g.y0) / g.cell, rc = r / g.cell;
    const i0 = Math.max(1, Math.floor(ci - rc - 1)), i1 = Math.min(g.w - 2, Math.ceil(ci + rc + 1));
    const j0 = Math.max(1, Math.floor(cj - rc - 1)), j1 = Math.min(g.h - 2, Math.ceil(cj + rc + 1));
    if (i1 < i0 || j1 < j0) return;
    this.grow(i0 - 1, j0 - 1, i1 + 1, j1 + 1);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const q = Math.hypot(i + 0.5 - ci, j + 0.5 - cj) / rc;
        if (q <= 1) fn(j * g.w + i, q);
      }
  }

  /**
   * Pours `volume` mm^3 round (x, y), with a shove of (vx, vy) mm/s.
   * `strength` = how much cocoa per mm of liquid.
   */
  pour(x: number, y: number, radius: number, volume: number, vx = 0, vy = 0, strength = 1): void {
    let weight = 0;
    this.disc(x, y, radius, (_k, q) => void (weight += 1 - q * q * 0.8));
    if (!weight) return;
    const per = volume / (weight * this.g.cell * this.g.cell);
    this.disc(x, y, radius, (k, q) => {
      const add = per * (1 - q * q * 0.8);
      this.h[k] += add;
      this.p[k] += add * strength;
      const v = 0.0025 * add / Math.max(0.4, this.g.cell);
      this.fx[k] += vx * v;
      this.fy[k] += vy * v;
    });
  }

  /** The base of a mug set down: a thin, broken circle of cocoa. `sloppy` 0 = one perfect ring. */
  ring(cx: number, cy: number, radius: number, sloppy: number, seed = 3): void {
    const width = 1.5 + sloppy * 1.8;
    const rings = sloppy > 0.6 ? 2 : 1;
    for (let r = 0; r < rings; r++) {
      const ox = r * 9 * sloppy, oy = r * 5 * sloppy;
      this.disc(cx + ox, cy + oy, radius + width, (k) => {
        const i = k % this.g.w, j = Math.floor(k / this.g.w);
        const x = this.g.x0 + (i + 0.5) * this.g.cell - cx - ox, y = this.g.y0 + (j + 0.5) * this.g.cell - cy - oy;
        const a = Math.atan2(y, x);
        const off = Math.abs(Math.hypot(x, y) - radius) / (width * (0.75 + 0.5 * noise(a * 3 + 9, r, seed)));
        if (off >= 1) return;
        // the foot of a mug never touches evenly: thick on one side, nearly nothing on another
        const touch = Math.max(0, 1 - 0.45 * sloppy * (1 - Math.cos(a - 2.2)) + (noise(a * 2.2 + 4, r, seed + 1) - 0.5) * (0.25 + sloppy * 2.6));
        const add = (1 - off * off) * Math.min(1, touch * 1.3) * (0.16 + 0.2 * sloppy);
        if (this.g.wax[k]) return;
        const cap = this.g.cap[k];
        const soak = Math.min(add, cap * 0.9 - this.s[k]);
        if (soak > 0) {
          this.s[k] += soak;
          this.q[k] += soak * 2.6;
          this.wetMax[k] = Math.max(this.wetMax[k], Math.min(1, this.s[k] / cap));
        }
        const left = add - Math.max(0, soak);
        this.h[k] += left * 0.7;
        this.p[k] += left * 1.8;
        this.filmMax[k] = 1;
      });
    }
    // a drip that ran down the mug
    if (sloppy > 0.4) this.pour(cx + radius * 0.8, cy + radius * 0.75, 3 + 4 * sloppy, 60 + 400 * sloppy, 0, 0, 1.2);
    this.tideStale = true;
  }

  /** How fast the film moves at a place, mm/s (from the last step). */
  velocity(x: number, y: number): [number, number, number] {
    const { g } = this;
    const i = Math.round((x - g.x0) / g.cell - 0.5), j = Math.round((y - g.y0) / g.cell - 0.5);
    if (i < 1 || j < 1 || i >= g.w - 1 || j >= g.h - 1) return [0, 0, 0];
    const k = j * g.w + i, h = this.h[k];
    if (h < 0.1) return [0, 0, h];
    const s = (240 * g.cell) / (2 * Math.max(0.5, h));
    return [(this.fx[k] + this.fx[k - 1]) * s, (this.fy[k] + this.fy[k - g.w]) * s, h];
  }

  /** One frame: the film flows, the paper drinks. `dt` seconds. */
  step(dt: number): void {
    for (let i = 0; i < 4; i++) this.flow(dt / 4);
    this.drain();
    this.soak(dt);
    this.tideStale = true;
  }

  private drain(): void {
    const { w, h } = this.g;
    const out = (k: number) => (this.h[k] = this.p[k] = 0);
    for (let i = 0; i < w; i++) for (let j = 0; j < 4; j++) out(j * w + i), out((h - 1 - j) * w + i);
    for (let j = 0; j < h; j++) for (let i = 0; i < 4; i++) out(j * w + i), out(j * w + w - 1 - i);
  }

  private flow(dt: number): void {
    const { g, h, p, head, fx, fy, out, pin } = this;
    const W = g.w;
    if (this.bx1 < this.bx0) return;
    const i0 = this.bx0, i1 = this.bx1, j0 = this.by0, j1 = this.by1;
    for (let j = j0 - 1; j <= j1 + 1; j++)
      for (let i = i0 - 1; i <= i1 + 1; i++) {
        const k = j * W + i;
        const lap = h[k] > DRY_H ? h[k - 1] + h[k + 1] + h[k - W] + h[k + W] - 4 * h[k] : 0;
        head[k] = g.z[k] + h[k] - 0.18 * lap - this.tiltX * i * g.cell - this.tiltY * j * g.cell;
      }
    const damp = Math.exp(-dt * 20);
    const tipped = Math.hypot(this.tiltX, this.tiltY);
    const gain = 17 * dt;
    let grew0 = i0, grew1 = i1, grewa = j0, grewb = j1;
    for (let pass = 0; pass < 2; pass++) {
      const f = pass ? fy : fx;
      const to = pass ? W : 1;
      for (let j = j0 - (pass ? 1 : 0); j <= j1; j++)
        for (let i = i0 - (pass ? 0 : 1); i <= i1; i++) {
          const k = j * W + i, m = k + to;
          let dH = head[k] - head[m];
          const src = f[k] + dH > 0 ? k : m;
          const dst = src === k ? m : k;
          const hs = h[src];
          if (hs <= DRY_H) {
            f[k] = 0;
            continue;
          }
          if (h[dst] <= DRY_H) {
            // the front: it has to stand high enough to wet new ground, and wax asks for much more
            let need = (g.wax[dst] ? 2.6 : pin[dst]) * (1 - 0.75 * Math.min(1, this.wetMax[dst])) * (g.onCard[dst] ? 1 : 0.7);
            // tipped, the front breaks into fingers: a few lanes down the slope give way, the rest hold back
            if (tipped) {
              const i = dst % W, j = (dst / W) | 0;
              const across = ((i * this.tiltY - j * this.tiltX) / tipped) * g.cell, along = ((i * this.tiltX + j * this.tiltY) / tipped) * g.cell;
              // the lanes wander, widen and give out
              const lane = noise(across * 0.2 + 1.8 * noise(along / 8, across / 14, 29), along / 26, 23);
              need *= lane > 0.62 ? 0.15 + 1.6 * (noise(i * g.cell * 0.4, j * g.cell * 0.4, 31) - 0.3) : 1.7;
            }
            dH = dH > need ? dH - need : dH < -need ? dH + need : 0;
          }
          let v = f[k] * damp + gain * dH * Math.min(1, hs * 0.9);
          if (h[dst] <= DRY_H && (v > 0 ? dst !== m : dst !== k)) v = 0;
          f[k] = Math.abs(v) < 1e-5 ? 0 : v;
        }
    }
    // never give more than there is
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * W + i;
        const o = Math.max(0, fx[k]) + Math.max(0, -fx[k - 1]) + Math.max(0, fy[k]) + Math.max(0, -fy[k - W]);
        out[k] = o > h[k] * 0.5 ? (h[k] * 0.5) / o : 1;
      }
    for (let pass = 0; pass < 2; pass++) {
      const f = pass ? fy : fx;
      const to = pass ? W : 1;
      for (let j = j0 - (pass ? 1 : 0); j <= j1; j++)
        for (let i = i0 - (pass ? 0 : 1); i <= i1; i++) {
          const k = j * W + i;
          let v = f[k];
          if (!v) continue;
          const m = k + to;
          const src = v > 0 ? k : m;
          v *= out[src];
          f[k] = v;
          const a = Math.abs(v);
          if (h[src] <= 0) continue;
          const c = (p[src] / h[src]) * a;
          const dst = v > 0 ? m : k;
          h[src] -= a;
          h[dst] += a;
          p[src] -= c;
          p[dst] += c;
          if (h[dst] > DRY_H) {
            const di = dst % W, dj = (dst / W) | 0;
            if (di - 1 < grew0) grew0 = di - 1;
            if (di + 1 > grew1) grew1 = di + 1;
            if (dj - 1 < grewa) grewa = dj - 1;
            if (dj + 1 > grewb) grewb = dj + 1;
          }
        }
    }
    this.grow(grew0, grewa, grew1, grewb);
  }

  private soak(dt: number): void {
    const { g, h, p, s, q, d, ink, ds, dq, di, kx, ky } = this;
    const W = g.w;
    if (this.bx1 < this.bx0) return;
    const i0 = this.bx0, i1 = this.bx1, j0 = this.by0, j1 = this.by1;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * W + i;
        const cap = g.cap[k];
        if (h[k] > DRY_H) {
          this.filmMax[k] = Math.max(this.filmMax[k], Math.min(1, h[k]));
          if (cap > 0 && s[k] < cap) {
            const take = Math.min(h[k], g.rate[k] * (cap - s[k]) * dt);
            const c = (p[k] / h[k]) * take;
            h[k] -= take;
            p[k] -= c;
            s[k] += take;
            // the paper sieves: some cocoa stays where it went in
            q[k] += c * 0.55;
            d[k] += c * 0.3;
          }
        }
        if (cap > 0 && s[k] > 0.3 * cap && g.dyeLeft[k] > 0) {
          const r = Math.min(g.dyeLeft[k], dt * 0.4);
          g.dyeLeft[k] -= r;
          for (let c = 0; c < 3; c++) ink[k * 3 + c] += g.dye[k * 3 + c] * r;
        }
        if (cap > 0) this.wetMax[k] = Math.max(this.wetMax[k], Math.min(1, s[k] / cap));
      }
    this.creep(dt, 3.4, 0.3);
    // the wet front grows the box too
    for (let i = i0; i <= i1; i++) {
      if (s[j0 * W + i] > 0.01) this.grow(i0, j0 - 1, i1, j1);
      if (s[j1 * W + i] > 0.01) this.grow(i0, j0, i1, j1 + 1);
    }
    for (let j = j0; j <= j1; j++) {
      if (s[j * W + i0] > 0.01) this.grow(i0 - 1, j0, i1, j1);
      if (s[j * W + i1] > 0.01) this.grow(i0, j0, i1 + 1, j1);
    }
  }

  /** Water moving inside the paper from wet to less wet, taking colour with it. */
  private creep(dt: number, k: number, threshold: number): void {
    const { g, s, q, ink, ds, dq, di, kx, ky } = this;
    const W = g.w, i0 = this.bx0, i1 = this.bx1, j0 = this.by0, j1 = this.by1;
    for (let j = j0 - 1; j <= j1 + 1; j++) {
      const a = j * W + i0 - 1, b = j * W + i1 + 2;
      ds.fill(0, a, b);
      dq.fill(0, a, b);
      di.fill(0, a * 3, b * 3);
    }
    const base = Math.min(0.11, k * dt);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const a = j * W + i;
        if (g.cap[a] <= 0) continue;
        for (let pass = 0; pass < 2; pass++) {
          const b = a + (pass ? W : 1);
          if (g.cap[b] <= 0) continue;
          const wa = s[a] / g.cap[a], wb = s[b] / g.cap[b];
          if (wa > 0.45 && wb > 0.45)
            for (let c = 0; c < 3; c++) {
              const v = (ink[a * 3 + c] - ink[b * 3 + c]) * base * 0.7;
              di[a * 3 + c] -= v;
              di[b * 3 + c] += v;
            }
          if (wa === wb) continue;
          const from = wa > wb ? a : b, to = wa > wb ? b : a;
          // only a cell that is wet enough feeds its neighbour: this is what makes a front and not a fog
          if (Math.max(wa, wb) < threshold) continue;
          let f = base * (pass ? ky[a] : kx[a]) * Math.abs(wa - wb) * Math.min(g.cap[a], g.cap[b]);
          f = Math.min(f, s[from] * 0.2);
          if (f <= 0) continue;
          ds[from] -= f;
          ds[to] += f;
          const share = f / s[from];
          // the brown lags behind the water (paper chromatography); dye runs with it
          const cq = q[from] * share * 0.6;
          dq[from] -= cq;
          dq[to] += cq;
          for (let c = 0; c < 3; c++) {
            const ci = ink[from * 3 + c] * Math.min(0.3, share * 1.8);
            di[from * 3 + c] -= ci;
            di[to * 3 + c] += ci;
          }
        }
      }
    for (let j = j0 - 1; j <= j1 + 1; j++)
      for (let i = i0 - 1; i <= i1 + 1; i++) {
        const a = j * W + i;
        s[a] = Math.max(0, s[a] + ds[a]);
        q[a] = Math.max(0, q[a] + dq[a]);
        ink[a * 3] += di[a * 3];
        ink[a * 3 + 1] += di[a * 3 + 1];
        ink[a * 3 + 2] += di[a * 3 + 2];
      }
  }

  /** Water leaves: fastest at the edges, and what it carried stays there. */
  dry(dt: number): void {
    const { g, h, p, s, q, d, fx, fy } = this;
    const W = g.w;
    if (this.bx1 < this.bx0) return;
    this.creep(dt, 1.2, 0.08);
    for (let j = this.by0; j <= this.by1; j++)
      for (let i = this.bx0; i <= this.bx1; i++) {
        const k = j * W + i;
        fx[k] = fy[k] = 0;
        if (h[k] > 0) {
          const edge = +(h[k - 1] <= DRY_H) + +(h[k + 1] <= DRY_H) + +(h[k - W] <= DRY_H) + +(h[k + W] <= DRY_H);
          if (edge) {
            const left = p[k] * Math.min(1, dt * 0.5 * edge);
            p[k] -= left;
            d[k] += left;
          }
          h[k] -= dt * 0.3 * (1 + edge * 0.8);
          if (h[k] <= DRY_H) {
            d[k] += p[k];
            p[k] = 0;
            h[k] = 0;
          }
        }
        if (s[k] > 0 && h[k] <= DRY_H) {
          const cap = g.cap[k] || 1;
          const edge = +(s[k - 1] < 0.15 * cap) + +(s[k + 1] < 0.15 * cap) + +(s[k - W] < 0.15 * cap) + +(s[k + W] < 0.15 * cap);
          s[k] = Math.max(0, s[k] - dt * 0.045 * (1 + 0.8 * edge));
        }
      }
    this.tideStale = true;
  }

  /** Is anything still wet? 0..1, the share of the wettest cell. */
  wetness(): number {
    let m = 0;
    for (let j = this.by0; j <= this.by1; j++)
      for (let i = this.bx0; i <= this.bx1; i++) {
        const k = j * this.g.w + i;
        if (!this.g.onCard[k]) continue;
        const v = Math.max(this.h[k], this.s[k] * 3);
        if (v > m) m = v;
      }
    return Math.min(1, m);
  }

  get touched(): boolean {
    return this.bx1 >= this.bx0;
  }

  /** The dark outline of a dried stain: along the furthest reach of the wet, strong where there was cocoa. */
  updateTide(): void {
    if (!this.tideStale || !this.touched) return;
    this.tideStale = false;
    const { g, tide } = this;
    const W = g.w;
    tide.fill(0);
    const x0 = this.bx0, x1 = this.bx1, y0 = this.by0, y1 = this.by1;
    const dist = new Float32Array(this.n);
    const amount = new Float32Array(this.n);
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const k = j * W + i;
        amount[k] = this.q[k] + this.d[k] + this.p[k];
      }
    this.updateBloom(x0, y0, x1, y1);
    const soft = blur(amount, W, x0, y0, x1, y1, 4);
    // two outlines: where the paper's wet ended, and (fainter, further in) where the puddle itself lay
    for (const [field, level, strength] of [[this.wetMax, 0.22, 1], [this.filmMax, 0.1, 0.6]] as const) {
      const inside = (k: number) => field[k] > level;
      for (let j = y0 - 1; j <= y1 + 1; j++) for (let i = x0 - 1; i <= x1 + 1; i++) dist[j * W + i] = inside(j * W + i) ? 99 : 0;
      for (let j = y0; j <= y1; j++)
        for (let i = x0; i <= x1; i++) {
          const k = j * W + i;
          dist[k] = Math.min(dist[k], dist[k - 1] + 1, dist[k - W] + 1, dist[k - W - 1] + 1.41, dist[k - W + 1] + 1.41);
        }
      for (let j = y1; j >= y0; j--)
        for (let i = x1; i >= x0; i--) {
          const k = j * W + i;
          dist[k] = Math.min(dist[k], dist[k + 1] + 1, dist[k + W] + 1, dist[k + W + 1] + 1.41, dist[k + W - 1] + 1.41);
          if (!inside(k)) continue;
          const mm = (dist[k] - 0.5) * g.cell;
          const x = i * g.cell, y = j * g.cell;
          const vary = 0.45 + 1.1 * noise(x / 9, y / 9, 31);
          const ring = Math.exp(-((mm / 0.75) ** 2)) + 0.22 * Math.exp(-mm / 3.5);
          tide[k] = Math.max(tide[k], ring * strength * vary * Math.min(1, soft[k] * 6));
        }
    }
  }

  /** Wet felt tip lets its colour out into the paper round it, a few mm, further in some places than others. */
  private updateBloom(x0: number, y0: number, x1: number, y1: number): void {
    const { g, bloom, wetMax, ink } = this;
    const W = g.w;
    bloom.fill(0);
    const source = new Float32Array(this.n);
    const reach = Math.max(2, Math.round(2.6 / g.cell));
    for (let c = 0; c < 3; c++) {
      let any = false;
      for (let j = y0; j <= y1; j++)
        for (let i = x0; i <= x1; i++) {
          const k = j * W + i;
          // what has been let go there, as a share of all it can
          source[k] = g.felt[k] && ink[k * 3 + c] > 0 ? g.dye[k * 3 + c] * Math.min(1, wetMax[k] * 1.6) : 0;
          if (source[k]) any = true;
        }
      if (!any) continue;
      const cloud = blur(source, W, x0, y0, x1, y1, reach);
      for (let j = y0; j <= y1; j++)
        for (let i = x0; i <= x1; i++) {
          const k = j * W + i;
          if (!cloud[k] || g.wax[k] || g.cap[k] <= 0) continue;
          const x = i * g.cell, y = j * g.cell;
          const uneven = 0.3 + 1.9 * noise(x / 3.2, y / 3.2, 37) * noise(x / 1.3, y / 1.3, 39) + 0.4 * noise(x / 7, y / 7, 41);
          // paint clouds pile up at their rim rather than fading evenly
          const v = cloud[k] * 1.7 * uneven * Math.min(1, wetMax[k] * 2.5);
          bloom[k * 3 + c] = Math.min(0.75, v);
        }
    }
  }

  /**
   * A paper towel pressed flat. It drinks what stands on the paper and part of what is in it, so a quick hand leaves
   * a much paler stain; what has dried stays. `rub` (mm) drags what is under it along and roughs up the paper.
   * `took` hears where on the towel (mm from its middle) the brown went. Returns the liquid drunk, mm^3.
   */
  dab(cx: number, cy: number, half: number, rub: { dx: number; dy: number } | null, press: number, rough = 1, took?: (x: number, y: number, amount: number) => void): number {
    const { g, h, p, s, q, d } = this;
    const W = g.w;
    let soaked = 0;
    const cells: number[] = [], weight: number[] = [];
    this.disc(cx, cy, half * 1.3, (k) => {
      const i = k % W, j = (k / W) | 0;
      const x = g.x0 + (i + 0.5) * g.cell - cx, y = g.y0 + (j + 0.5) * g.cell - cy;
      // a crumpled sheet in a hand: no sharp square, and it touches unevenly
      const edge = half * (0.85 + 0.3 * noise(x / 6 + 9, y / 6 + 9, 17)) - Math.max(Math.abs(x), Math.abs(y)) * 0.6 - Math.hypot(x, y) * 0.4;
      if (edge <= 0) return;
      cells.push(k);
      weight.push(Math.min(1, edge / 5) * (0.7 + 0.3 * noise((x + cx) / 2.3, (y + cy) / 2.3, 19)));
    });
    if (rub) {
      const oi = Math.round(rub.dx / g.cell), oj = Math.round(rub.dy / g.cell);
      if (oi || oj) {
        const src = cells.map((k) => [h[k], p[k], q[k], s[k]]);
        cells.forEach((k, n) => {
          const to = k + oi + oj * W;
          if (to < W || to >= this.n - W) return;
          const [a, b, c, e] = src[n], m = weight[n];
          h[k] -= a * 0.75 * m; h[to] += a * 0.75 * m;
          p[k] -= b * 0.75 * m; p[to] += b * 0.75 * m;
          q[k] -= c * 0.45 * m; q[to] += c * 0.45 * m;
          if (g.cap[to] > 0) {
            const move = Math.min(e * 0.25 * m, g.cap[to] - s[to]);
            if (move > 0) {
              s[k] -= move;
              s[to] += move;
              this.wetMax[to] = Math.max(this.wetMax[to], Math.min(1, s[to] / g.cap[to]));
            }
          }
          if (a + e > 0.05) this.filmMax[to] = Math.max(this.filmMax[to], 0.3);
          if (g.onCard[k] && s[k] + h[k] > 0.03) this.pill[k] = Math.min(1, this.pill[k] + 0.12 * rough * m);
        });
        this.grow(this.bx0 + Math.min(0, oi), this.by0 + Math.min(0, oj), this.bx1 + Math.max(0, oi), this.by1 + Math.max(0, oj));
      }
    }
    cells.forEach((k, n) => {
      const a = Math.min(1, press * weight[n]);
      let brown = 0, water = 0;
      if (h[k] > 0) {
        const th = h[k] * a, c = (p[k] / h[k]) * th;
        p[k] -= c;
        h[k] -= th;
        water += th;
        brown += c;
      }
      if (s[k] > 0) {
        const wet = Math.min(1, s[k] * 6);
        // the brown that is still adrift in wet fibres comes out with the water
        const back = q[k] * a * wet * 0.55, dried = d[k] * a * wet * 0.25;
        q[k] -= back;
        d[k] -= dried;
        brown += back + dried;
        const ts = s[k] * a * 0.6;
        s[k] -= ts;
        water += ts;
      }
      soaked += water;
      if (took && brown + water > 0.002) took(g.x0 + ((k % W) + 0.5) * g.cell - cx, g.y0 + (((k / W) | 0) + 0.5) * g.cell - cy, brown * 0.9 + water * 0.25);
      // the furthest reach is what the outline is drawn from: where the towel got there first, it stays faint
      if (a > 0.5 && s[k] < 0.5 * (g.cap[k] || 1)) this.filmMax[k] *= 1 - a * 0.5;
    });
    this.tideStale = true;
    return soaked * g.cell * g.cell;
  }

  snapshot(): Marks {
    this.updateTide();
    const n = this.n;
    const stain = new Float32Array(n), tide = this.tide.slice();
    for (let i = 0; i < n; i++) stain[i] = this.q[i] + this.d[i] + this.p[i];
    return { s: this.s.slice(), film: this.h.slice(), stain, tide, wetMax: this.wetMax.slice(), dye: this.ink.map((v, i) => v + this.bloom[i]), pill: this.pill.slice() };
  }

  /** Puts a kept card back (dry), or a clean one. */
  restore(m: Marks | null): void {
    for (const a of [this.h, this.p, this.s, this.q, this.d, this.tide, this.wetMax, this.filmMax, this.ink, this.bloom, this.pill, this.fx, this.fy]) a.fill(0);
    this.bx0 = this.by0 = 1e9;
    this.bx1 = this.by1 = -1;
    this.tiltX = this.tiltY = 0;
    if (!m || m.stain.length !== this.n) return;
    this.d.set(m.stain);
    this.tide.set(m.tide);
    this.wetMax.set(m.wetMax);
    this.ink.set(m.dye);
    this.pill.set(m.pill);
    this.s.set(m.s);
    this.h.set(m.film);
    this.grow(1, 1, this.g.w - 2, this.g.h - 2);
    this.tideStale = false;
  }
}

/** Box blur over a region, twice. */
export function blur(src: Float32Array, W: number, x0: number, y0: number, x1: number, y1: number, r: number): Float32Array {
  const a = src.slice(), b = src.slice();
  for (let pass = 0; pass < 2; pass++) {
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        let v = 0;
        for (let o = -r; o <= r; o++) v += a[j * W + Math.max(x0, Math.min(x1, i + o))];
        b[j * W + i] = v / (2 * r + 1);
      }
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        let v = 0;
        for (let o = -r; o <= r; o++) v += b[Math.max(y0, Math.min(y1, j + o)) * W + i];
        a[j * W + i] = v / (2 * r + 1);
      }
  }
  return a;
}
