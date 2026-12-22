/**
 * EXPERIMENT (paper mill): the tub. Pure: no DOM. Scraps are flakes with their true outline and a picture they carry;
 * a 2D flow driven by the stirring moves them, tears them apart and turns them into fibres. Lengths are mm in the tub.
 */
export type RGB = [number, number, number];
export type Pt = [number, number];
export type Kind = 'card' | 'paper' | 'tissue' | 'foil' | 'glitter' | 'yarn' | 'petal';

/** How a kind of scrap soaks: the stirring it stands before it tears, and the size under which it is only fibres. */
export const SOAK: Record<Kind, { tough: number; gone: number }> = {
  tissue: { tough: 0.25, gone: 90 },
  paper: { tough: 1.0, gone: 34 },
  card: { tough: 2.4, gone: 30 },
  petal: { tough: 2.0, gone: 14 },
  yarn: { tough: Infinity, gone: 0 },
  foil: { tough: Infinity, gone: 0 },
  glitter: { tough: Infinity, gone: 0 },
};

export interface Flake {
  id: number;
  kind: Kind;
  /** Outline round the flake's own middle. */
  ring: Pt[];
  x: number;
  y: number;
  a: number;
  vx: number;
  vy: number;
  spin: number;
  /** Which picture it carries, and where in that picture (mm) the flake's (0, 0) is. */
  tex: number;
  u: number;
  v: number;
  colour: RGB;
  /** Stirring taken up so far. */
  worn: number;
  /** A fragment that never dissolves (the red fleck, the half letter). */
  keep?: string;
  /** 0 = on the water, 1 = at the bottom: how cloudy the pulp over it is. */
  depth: number;
}
export interface Fibre {
  x: number;
  y: number;
  a: number;
  len: number;
  colour: RGB;
}

export const seeded = (seed: number): (() => number) => {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// ---------------- colour: dyed pulp, not light ----------------
const lin = (c: number): number => Math.pow(c / 255, 2.2);
const enc = (l: number): number => Math.round(255 * Math.pow(Math.min(1, Math.max(0, l)), 1 / 2.2));
const ks = (r: number): number => ((1 - r) * (1 - r)) / (2 * r);

/**
 * Mix of dyed pulps, weighted by mass: red with green gives brown-grey, mostly white a pale tint. Pure Kubelka-Munk is for
 * dye dissolved evenly and lets a little dark colour swallow the white; coloured FIBRES lie side by side, so their light is
 * partly just averaged. 0.4 of the one, 0.6 of the other.
 */
export function mixPulp(parts: readonly { colour: RGB; mass: number }[]): RGB {
  const sum = [0, 0, 0], flat = [0, 0, 0];
  let n = 0;
  for (const p of parts) {
    if (p.mass <= 0) continue;
    for (let c = 0; c < 3; c++) {
      const r = Math.min(0.93, Math.max(0.025, lin(p.colour[c])));
      sum[c] += ks(r) * p.mass;
      flat[c] += r * p.mass;
    }
    n += p.mass;
  }
  if (!n) return [236, 231, 218];
  return sum.map((s, c) => {
    const k = s / n;
    return enc(0.4 * (1 + k - Math.sqrt(k * k + 2 * k)) + (0.6 * flat[c]) / n);
  }) as RGB;
}

// ---------------- outlines ----------------
export const area = (r: readonly Pt[]): number => Math.abs(r.reduce((s, p, i) => s + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0)) / 2;

export function middle(r: readonly Pt[]): Pt {
  let x = 0, y = 0;
  for (const p of r) (x += p[0]), (y += p[1]);
  return [x / r.length, y / r.length];
}

/** The part of a ring on one side of a line, the new edge ragged: a wet tear. */
export function half(ring: readonly Pt[], at: Pt, n: Pt, side: 1 | -1, ragged: () => number): Pt[] {
  const d = (p: Pt): number => ((p[0] - at[0]) * n[0] + (p[1] - at[1]) * n[1]) * side;
  const out: Pt[] = [];
  const cuts: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const da = d(a), db = d(b);
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      cuts.push(out.length);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  // fibres stand out of the torn edge: points along it, pushed to and fro
  for (let k = cuts.length - 2; k >= 0; k -= 2) {
    const i = cuts[k], j = cuts[k + 1];
    if (j !== i + 1) continue;
    const a = out[i], b = out[j];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.min(14, Math.floor(len / 1.1));
    const add: Pt[] = [];
    for (let s = 1; s < steps; s++) {
      const t = s / steps, off = (ragged() - 0.5) * 1.8;
      add.push([a[0] + (b[0] - a[0]) * t + n[0] * off, a[1] + (b[1] - a[1]) * t + n[1] * off]);
    }
    out.splice(j, 0, ...add);
  }
  return out;
}

// ---------------- the tub ----------------
export interface Stirrer {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export class Tub {
  flakes: Flake[] = [];
  fibres: Fibre[] = [];
  /** Angular speed of the whole water (rad/s). */
  swirl = 0;
  stirrer: Stirrer | null = null;
  time = 0;
  private next = 1;
  readonly rnd: () => number;
  constructor(readonly w: number, readonly h: number, seed = 1) {
    this.rnd = seeded(seed);
  }

  add(f: Omit<Flake, 'id' | 'worn' | 'vx' | 'vy' | 'spin' | 'depth'> & Partial<Pick<Flake, 'vx' | 'vy' | 'spin' | 'depth'>>): Flake {
    const out: Flake = { vx: 0, vy: 0, spin: 0, depth: this.rnd() * 0.35, ...f, id: this.next++, worn: 0 };
    this.flakes.push(out);
    return out;
  }

  /** The water's speed at a point (mm/s). */
  flow(x: number, y: number): Pt {
    const cx = this.w / 2, cy = this.h / 2;
    const rx = (x - cx) / cx, ry = (y - cy) / cy;
    // the swirl dies towards the walls; two slow counter eddies keep the corners from standing still
    const wall = Math.max(0, 1 - Math.pow(Math.max(Math.abs(rx), Math.abs(ry)), 4));
    let vx = -ry * cy * this.swirl * wall * 1.25, vy = rx * cx * this.swirl * wall * 0.8;
    const t = this.time, e = Math.min(1, Math.abs(this.swirl));
    vx += e * 14 * Math.sin(y * 0.071 + t * 1.3) * Math.cos(x * 0.043 - t * 0.7);
    vy += e * 14 * Math.cos(x * 0.063 - t * 1.1) * Math.sin(y * 0.052 + t * 0.9);
    // near the wall the water turns back in (else everything ends up lying round the rim)
    const out = Math.max(0, Math.hypot(rx, ry) - 0.55) * e * 34;
    vx -= rx * out;
    vy -= ry * out;
    const s = this.stirrer;
    if (s) {
      const q = ((x - s.x) ** 2 + (y - s.y) ** 2) / (2 * 22 * 22);
      if (q < 6) {
        const k = Math.exp(-q);
        vx += (s.vx - vx) * k * 0.85;
        vy += (s.vy - vy) * k * 0.85;
      }
    }
    return [vx, vy];
  }

  /** `wear` scales how fast things come apart (1 = the film's pace). */
  step(dt: number, wear = 1): void {
    this.time += dt;
    const born: Flake[] = [];
    const follow = 1 - Math.exp(-dt * 5);
    for (const f of this.flakes) {
      const [ux, uy] = this.flow(f.x, f.y);
      f.vx += (ux - f.vx) * follow;
      f.vy += (uy - f.vy) * follow;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      // vorticity turns it
      const [, vyr] = this.flow(f.x + 3, f.y);
      const [vxu] = this.flow(f.x, f.y + 3);
      const curl = (vyr - uy - (vxu - ux)) / 6;
      f.spin += (curl * 0.8 - f.spin) * follow;
      f.a += f.spin * dt;
      this.wall(f, 6);
      const speed = Math.hypot(ux, uy);
      f.depth = Math.min(1, Math.max(0, f.depth + (this.rnd() - 0.5) * dt * speed * 0.012));
      f.worn += (dt * wear * speed) / 90;
      const soak = SOAK[f.kind];
      const a = area(f.ring);
      if (f.keep) continue;
      if (f.worn > soak.tough * (0.7 + 0.6 * ((f.id * 0.618) % 1))) {
        if (a > soak.gone * 2) {
          const [c, s] = [Math.cos(this.rnd() * 7), Math.sin(this.rnd() * 7)];
          const nl = Math.hypot(c, s) || 1;
          const n: Pt = [c / nl, s / nl];
          const at: Pt = [(this.rnd() - 0.5) * 3, (this.rnd() - 0.5) * 3];
          for (const side of [1, -1] as const) {
            const ring = half(f.ring, at, n, side, this.rnd);
            if (ring.length < 3 || area(ring) < 4) continue;
            const [mx, my] = middle(ring);
            const ca = Math.cos(f.a), sa = Math.sin(f.a);
            born.push({
              ...f,
              id: this.next++,
              worn: 0,
              keep: f.keep && area(ring) >= area(f.ring) / 2 ? f.keep : undefined,
              ring: ring.map(([x, y]) => [x - mx, y - my] as Pt),
              x: f.x + mx * ca - my * sa + n[0] * side * 0.8,
              y: f.y + mx * sa + my * ca + n[1] * side * 0.8,
              u: f.u + mx,
              v: f.v + my,
              vx: f.vx + n[0] * side * 7,
              vy: f.vy + n[1] * side * 7,
              spin: f.spin + side * this.rnd(),
            });
          }
          this.shed(f, a * 0.12);
          f.ring = [];
        } else if (!f.keep) {
          this.shed(f, a);
          f.ring = [];
        }
      }
    }
    this.flakes = this.flakes.filter((f) => f.ring.length).concat(born);
    for (const p of this.fibres) {
      const [ux, uy] = this.flow(p.x, p.y);
      p.x += (ux + (this.rnd() - 0.5) * 120) * dt;
      p.y += (uy + (this.rnd() - 0.5) * 120) * dt;
      const sp = Math.hypot(ux, uy);
      if (sp > 4) p.a += Math.sin(Math.atan2(uy, ux) - p.a) * Math.cos(Math.atan2(uy, ux) - p.a) * dt * 2;
      this.wall(p, 1.5);
    }
    this.swirl *= Math.exp(-dt * (this.stirrer ? 0.1 : 0.55));
  }

  private wall(p: { x: number; y: number }, m: number): void {
    p.x = Math.min(this.w - m, Math.max(m, p.x));
    p.y = Math.min(this.h - m, Math.max(m, p.y));
  }

  /** Turns `mm2` of a flake into fibres of its colour. */
  shed(f: Flake, mm2: number): void {
    const n = Math.round(mm2 / 4);
    const r = Math.sqrt(Math.max(1, area(f.ring)));
    for (let i = 0; i < n; i++) {
      this.fibres.push({ x: f.x + (this.rnd() - 0.5) * r, y: f.y + (this.rnd() - 0.5) * r, a: this.rnd() * 6.283, len: 1 + this.rnd() * this.rnd() * 5, colour: f.colour });
    }
  }

  /** The colour of everything in the tub, dissolved or not (the sheet's ground colour). Foil, glitter and yarn give no dye. */
  dye(): RGB {
    const parts = new Map<string, { colour: RGB; mass: number }>();
    const put = (colour: RGB, mass: number): void => {
      const k = colour.join();
      const p = parts.get(k);
      if (p) p.mass += mass;
      else parts.set(k, { colour, mass });
    };
    for (const p of this.fibres) put(p.colour, 4);
    for (const f of this.flakes) if (SOAK[f.kind].tough !== Infinity) put(f.colour, area(f.ring) * (f.kind === 'tissue' ? 0.4 : 1));
    return mixPulp([...parts.values()]);
  }
}
