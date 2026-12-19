/**
 * The pour (docs/GLITTER.md 1.5): flakes fall on the card along a dragged path, or over all the glue.
 *
 * A flake lands at a position drawn from the stream (a bell-shaped spread across the stream width, centred on the path
 * with the skill's wander; or uniform over the glue dilated by half the stream width for "cover all glue"). If it lands
 * on glue where no flake is held yet it sticks with probability grab squared; one that does not stick rolls a little
 * (two more tries on glue slots within two slots) before it lies loose. Loose flakes pile up in the slot (0..7, a
 * deeper pile spreads to the neighbours). Every decision is `rnd(seed, flake, ...)`, so the result does not depend on how
 * the work is sliced and one flake never changes another flake's path (only the glue's room is shared).
 *
 * Pure and DOM-free.
 */
import { SLOT_HELD, SIZE_PITCH_MM, latticeKey, addLattice, type Deposit, type FlakeSize, type Lattice } from '../deposit/format';
import { BELL3_PEAK, bell3, draw, hash4, noise1 } from './rng';
import { addLoose, newStats, type SimJob, type SimStats } from './common';
import { dilatedGlueCells, type SimField } from './field';
import type { GlitterSkillEffects } from '../skill';

/** Flakes per mm2 of one full layer, by size (pitch 0.2 / 0.5 / 1.0 mm). */
export const MONOLAYER_PER_MM2: Record<FlakeSize, number> = { fine: 25, medium: 4, chunky: 1 };
/** One action never pours more than this many flakes. */
export const MAX_POUR_FLAKES = 4_000_000;
const PATH_FLAKES_PER_UNIT = 4096;
const COVER_CELLS_PER_UNIT = 1024;
/** Features of the wander noise along the path (mm). */
const WANDER_PERIOD_MM = 14;
/** Distance a rolling flake may travel to find free glue, in slots. */
const ROLL_SLOTS = 2;
const ROLL_TRIES = 2;

export interface PourParams {
  seed: number;
  ink: string;
  size: FlakeSize;
  /** Layers of flakes at the stream centre (0.6..6). */
  amount: number;
  streamMm: number;
  /** Path in card mm; null = over all the glue. */
  path: [number, number][] | null;
  effects: GlitterSkillEffects;
}

// squared grab as a probability, per glue byte
const GRAB2 = new Float64Array(256);
for (let i = 0; i < 256; i++) GRAB2[i] = (i / 255) * (i / 255);

export class PourJob implements SimJob {
  readonly kind = 'pour' as const;
  readonly deposit: Deposit;
  readonly stats: SimStats = newStats();
  done = false;
  private readonly p: PourParams;
  private readonly f: SimField;
  private readonly lat: Lattice;
  private readonly invP: number;
  private readonly mode: 'path' | 'disc' | 'cover';
  private next = 0;
  private total = 0;
  // path mode
  private px: number[] = [];
  private py: number[] = [];
  private cum: number[] = [];
  private nx: number[] = [];
  private ny: number[] = [];
  private len = 0;
  private radius: number;
  // cover mode
  private cells: Int32Array = new Int32Array(0);
  private perCell = 0;
  /** Test hook: flake indices to leave out (locality tests). */
  skip: ReadonlySet<number> | null = null;

  constructor(deposit: Deposit, field: SimField, params: PourParams) {
    this.deposit = deposit;
    this.f = field;
    this.p = params;
    const key = latticeKey(params.ink, params.size);
    let lat = deposit.lattices.find((l) => l.key === key);
    if (!lat) lat = addLattice(deposit, key, params.ink, SIZE_PITCH_MM[params.size]);
    this.lat = lat;
    this.invP = 1 / lat.pitchMm;
    this.radius = params.streamMm / 2;
    const mono = MONOLAYER_PER_MM2[params.size];
    const path = params.path;
    if (path === null) {
      this.mode = 'cover';
      this.cells = dilatedGlueCells(field, this.radius);
      this.perCell = params.amount * mono * field.cell * field.cell;
      this.total = this.cells.length;
    } else {
      const pts = path.filter((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]));
      this.px = pts.map((q) => q[0]);
      this.py = pts.map((q) => q[1]);
      this.cum = [0];
      for (let k = 1; k < pts.length; k++) {
        const dx = this.px[k] - this.px[k - 1];
        const dy = this.py[k] - this.py[k - 1];
        const l = Math.sqrt(dx * dx + dy * dy);
        this.cum.push(this.cum[k - 1] + l);
        this.nx.push(l > 0 ? -dy / l : 0);
        this.ny.push(l > 0 ? dx / l : 1);
      }
      this.len = this.cum.length ? this.cum[this.cum.length - 1] : 0;
      if (pts.length === 0) {
        this.mode = 'disc';
        this.total = 0;
      } else if (this.len < 1) {
        this.mode = 'disc';
        const r = this.radius;
        this.total = Math.min(MAX_POUR_FLAKES, Math.round((params.amount * mono * r * r) / (BELL3_PEAK * BELL3_PEAK)));
      } else {
        this.mode = 'path';
        this.total = Math.min(MAX_POUR_FLAKES, Math.round((params.amount * mono * this.len * params.streamMm) / (2 * BELL3_PEAK)));
      }
    }
    this.stats.poured = 0;
  }

  progress(): number {
    return this.total ? Math.min(1, this.next / this.total) : 1;
  }

  step(maxUnits: number, deadline?: number): boolean {
    if (this.done) return true;
    for (let u = 0; u < maxUnits; u++) {
      if (this.next >= this.total) {
        this.done = true;
        return true;
      }
      if (this.mode === 'cover') this.coverUnit();
      else this.pathUnit();
      if (deadline !== undefined && performance.now() >= deadline) break;
    }
    if (this.next >= this.total) this.done = true;
    return this.done;
  }

  private pathUnit(): void {
    const end = Math.min(this.total, this.next + PATH_FLAKES_PER_UNIT);
    const seed = this.p.seed;
    const R = this.radius;
    const wander = this.p.effects.wanderMm;
    for (let i = this.next; i < end; i++) {
      if (this.skip && this.skip.has(i)) continue;
      const h = hash4(seed, i, 0, 0);
      let x: number;
      let y: number;
      if (this.mode === 'disc') {
        x = this.px[0] + R * bell3(h, 0);
        y = this.py[0] + R * bell3(h, 3);
      } else {
        const s = draw(h, 0) * this.len;
        // segment of arc position s
        let lo = 0;
        let hi = this.cum.length - 2;
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (this.cum[mid] <= s) lo = mid;
          else hi = mid - 1;
        }
        const segLen = this.cum[lo + 1] - this.cum[lo];
        const t = segLen > 0 ? (s - this.cum[lo]) / segLen : 0;
        const cx = this.px[lo] + (this.px[lo + 1] - this.px[lo]) * t;
        const cy = this.py[lo] + (this.py[lo + 1] - this.py[lo]) * t;
        const lateral = R * bell3(h, 1) + (wander > 0 ? wander * noise1(seed, s, WANDER_PERIOD_MM) : 0);
        x = cx + this.nx[lo] * lateral;
        y = cy + this.ny[lo] * lateral;
      }
      this.land(h, x, y);
    }
    this.stats.poured += end - this.next;
    this.next = end;
  }

  private coverUnit(): void {
    const end = Math.min(this.total, this.next + COVER_CELLS_PER_UNIT);
    const f = this.f;
    const seed = this.p.seed;
    const c = f.cell;
    for (let q = this.next; q < end; q++) {
      const ci = this.cells[q];
      const hc = hash4(seed, ci, 5, 0);
      const e = this.perCell;
      let n = Math.floor(e);
      if (draw(hc, 0) < e - n) n++;
      const cx = ci % f.fw;
      const cy = (ci - cx) / f.fw;
      for (let k = 0; k < n; k++) {
        const h = (hc + Math.imul(k + 1, 0x632be5ab)) >>> 0;
        this.land(h, (cx + draw(h, 0)) * c, (cy + draw(h, 1)) * c);
      }
      this.stats.poured += n;
    }
    this.next = end;
  }

  /** One flake lands at (x, y) mm. */
  private land(h: number, x: number, y: number): void {
    const lat = this.lat;
    const f = this.f;
    if (!(x >= 0 && y >= 0 && x < f.wMm && y < f.hMm)) {
      this.stats.offCard++;
      return;
    }
    const inv = this.invP;
    const i = Math.min(lat.w - 1, Math.floor(x * inv));
    const j = Math.min(lat.h - 1, Math.floor(y * inv));
    const d = lat.data;
    // the glue is read at the slot's centre, so a held flake always sits on a glue cell
    const ci = Math.min(f.fh - 1, Math.floor(((j + 0.5) * lat.pitchMm) / f.cell)) * f.fw + Math.min(f.fw - 1, Math.floor(((i + 0.5) * lat.pitchMm) / f.cell));
    const g = f.grab[ci];
    if (g) {
      if (!(d[j * lat.w + i] & SLOT_HELD) && draw(h, 6) < GRAB2[g]) {
        d[j * lat.w + i] |= SLOT_HELD;
        this.stats.stuck++;
        return;
      }
      // it did not stick: it rolls a little and may find free glue next to it
      for (let t = 0; t < ROLL_TRIES; t++) {
        const di = Math.floor(draw(h, 8 + 3 * t) * (2 * ROLL_SLOTS + 1)) - ROLL_SLOTS;
        const dj = Math.floor(draw(h, 9 + 3 * t) * (2 * ROLL_SLOTS + 1)) - ROLL_SLOTS;
        const i2 = i + di;
        const j2 = j + dj;
        if (i2 < 0 || j2 < 0 || i2 >= lat.w || j2 >= lat.h) continue;
        const k2 = j2 * lat.w + i2;
        if (d[k2] & SLOT_HELD) continue;
        const cx = Math.floor(((i2 + 0.5) * lat.pitchMm) / f.cell);
        const cy = Math.floor(((j2 + 0.5) * lat.pitchMm) / f.cell);
        const g2 = f.grab[Math.min(f.fh - 1, cy) * f.fw + Math.min(f.fw - 1, cx)];
        if (g2 && draw(h, 10 + 3 * t) < GRAB2[g2]) {
          d[k2] |= SLOT_HELD;
          this.stats.stuck++;
          return;
        }
      }
    }
    if (addLoose(lat, null, i, j, h) < 0) this.stats.dropped++;
  }
}
