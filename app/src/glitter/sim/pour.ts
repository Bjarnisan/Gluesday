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
import { BELL3_PEAK, bell3, draw, hash4, mix32, noise1 } from './rng';

const INV_2_32 = 1 / 4294967296;
import { addLoose, newStats, type SimJob, type SimStats } from './common';
import { dilatedGlueCells, type SimField } from './field';
import type { GlitterSkillEffects } from '../skill';
import { buildPatchMap, featherGlueEdges, patchAt, patchSeedOf, type PatchMap } from './patch';

/** Flakes per mm2 of one full layer, by size (pitch 0.2 / 0.5 / 1.0 mm). */
export const MONOLAYER_PER_MM2: Record<FlakeSize, number> = { ultrafine: 100, fine: 25, medium: 4, chunky: 1 };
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
  /** A second colour in the same pour: `share` of the flakes (a per-flake draw) go in its lattice. Absent = one colour, byte for byte as before. */
  mix?: { ink: string; share: number };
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
  /** The lattice of the second colour of a mix (same pitch as `lat`, so a slot index means the same place in both), and its share of the flakes. */
  private lat2: Lattice | null = null;
  private share2 = 0;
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
  /** Where the glue holds glitter thickly or hardly at all (null = evenly: patchiness 0). */
  private patch: PatchMap | null = null;
  private slotSeed = 0;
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
    const mix = params.mix;
    if (mix && mix.ink !== params.ink && mix.share > 0) {
      const key2 = latticeKey(mix.ink, params.size);
      this.lat2 = deposit.lattices.find((l) => l.key === key2) ?? addLattice(deposit, key2, mix.ink, SIZE_PITCH_MM[params.size]);
      this.share2 = Math.min(1, mix.share);
    }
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
    this.bakePatches();
  }

  /** Bakes the patch map over the part of the card this pour can reach (nothing when the pour is not patchy). */
  private bakePatches(): void {
    const patchiness = this.p.effects.patchiness ?? 0;
    if (!(patchiness > 0)) return;
    const f = this.f;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    if (this.mode === 'cover') {
      for (let q = 0; q < this.cells.length; q++) {
        const ci = this.cells[q];
        const cx = ci % f.fw;
        const cy = (ci - cx) / f.fw;
        if (cx < x0) x0 = cx;
        if (cx > x1) x1 = cx;
        if (cy < y0) y0 = cy;
        if (cy > y1) y1 = cy;
      }
      x0 *= f.cell;
      y0 *= f.cell;
      x1 = (x1 + 1) * f.cell;
      y1 = (y1 + 1) * f.cell;
    } else {
      const m = this.radius + this.p.effects.wanderMm + 2;
      for (let k = 0; k < this.px.length; k++) {
        x0 = Math.min(x0, this.px[k] - m);
        x1 = Math.max(x1, this.px[k] + m);
        y0 = Math.min(y0, this.py[k] - m);
        y1 = Math.max(y1, this.py[k] + m);
      }
    }
    if (!(x1 > x0 && y1 > y0)) return;
    x0 = Math.max(0, x0);
    y0 = Math.max(0, y0);
    x1 = Math.min(f.wMm, x1);
    y1 = Math.min(f.hMm, y1);
    if (!(x1 > x0 && y1 > y0)) return;
    const ps = patchSeedOf(this.lat.key);
    this.slotSeed = mix32((ps ^ 0x2f6b1d93) >>> 0);
    this.patch = buildPatchMap(ps, patchiness, x0, y0, x1, y1);
    featherGlueEdges(this.patch, ps, f.grab, f.fw, f.fh, f.cell);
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

  /**
   * Whether slot (i, j) can hold a flake at all in this pour: a fixed draw of the slot against the patch density there, so
   * a bare patch stays bare however many flakes fall on it (a per-flake chance would fill every gap with the surplus).
   */
  private takes(patch: PatchMap, i: number, j: number, lat: Lattice): boolean {
    const dens = patchAt(patch, (i + 0.5) * lat.pitchMm, (j + 0.5) * lat.pitchMm);
    return dens >= 1 || mix32(((j * lat.w + i) ^ this.slotSeed) >>> 0) * INV_2_32 < dens;
  }

  /** One flake lands at (x, y) mm. */
  private land(h: number, x: number, y: number): void {
    const f = this.f;
    if (!(x >= 0 && y >= 0 && x < f.wMm && y < f.hMm)) {
      this.stats.offCard++;
      return;
    }
    // a mix: this flake is the second colour with the share's chance (one draw of the flake, so slicing never changes it)
    const second = this.lat2 !== null && draw(h, 20) < this.share2;
    const lat = second ? (this.lat2 as Lattice) : this.lat;
    // the other colour's flake at the same slot also holds the glue's room there
    const other = this.lat2 === null ? null : second ? this.lat : this.lat2;
    const inv = this.invP;
    const i = Math.min(lat.w - 1, Math.floor(x * inv));
    const j = Math.min(lat.h - 1, Math.floor(y * inv));
    const d = lat.data;
    // the glue is read at the slot's centre, so a held flake always sits on a glue cell
    const ci = Math.min(f.fh - 1, Math.floor(((j + 0.5) * lat.pitchMm) / f.cell)) * f.fw + Math.min(f.fw - 1, Math.floor(((i + 0.5) * lat.pitchMm) / f.cell));
    const g = f.grab[ci];
    const patch = this.patch;
    if (g) {
      if (!(d[j * lat.w + i] & SLOT_HELD) && !(other && other.data[j * lat.w + i] & SLOT_HELD) && draw(h, 6) < GRAB2[g] && (!patch || this.takes(patch, i, j, lat))) {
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
        if (d[k2] & SLOT_HELD || (other && other.data[k2] & SLOT_HELD)) continue;
        const cx = Math.floor(((i2 + 0.5) * lat.pitchMm) / f.cell);
        const cy = Math.floor(((j2 + 0.5) * lat.pitchMm) / f.cell);
        const g2 = f.grab[Math.min(f.fh - 1, cy) * f.fw + Math.min(f.fw - 1, cx)];
        if (g2 && draw(h, 10 + 3 * t) < GRAB2[g2] && (!patch || this.takes(patch, i2, j2, lat))) {
          d[k2] |= SLOT_HELD;
          this.stats.stuck++;
          return;
        }
      }
      if (patch && this.clump(h, lat, other, i, j)) return;
    }
    if (addLoose(lat, null, i, j, h) < 0) this.stats.dropped++;
  }

  /**
   * Cohesion (flakes clump): a flake that did not stick may cling to a free glue slot that touches a held flake, with the
   * skill's cohesion times that glue's grab. Tries two opposite slots of the 8 around its own, from a start drawn from the flake, so it is
   * deterministic and independent of slicing; only a patchy pour clumps (God-like and even pours are untouched).
   */
  private clump(h: number, lat: Lattice, other: Lattice | null, i: number, j: number): boolean {
    const co = this.p.effects.cohesion ?? 0;
    if (!(co > 0) || !(draw(h, 30) < co)) return false;
    const f = this.f;
    const d = lat.data;
    const start = Math.floor(draw(h, 31) * 8);
    for (let n = 0; n < 2; n++) {
      const q = (start + n * 4) & 7;
      const i2 = i + (q < 3 ? q - 1 : q === 3 ? -1 : q === 4 ? 1 : q - 6);
      const j2 = j + (q < 3 ? -1 : q < 5 ? 0 : 1);
      if (i2 < 0 || j2 < 0 || i2 >= lat.w || j2 >= lat.h) continue;
      const k2 = j2 * lat.w + i2;
      if (d[k2] & SLOT_HELD || (other && other.data[k2] & SLOT_HELD)) continue;
      // the target must touch a held flake (it clumps), not just be free
      let touch = false;
      for (let dj = -1; dj <= 1 && !touch; dj++) {
        for (let di = -1; di <= 1; di++) {
          const a = i2 + di;
          const b = j2 + dj;
          if ((di || dj) && a >= 0 && b >= 0 && a < lat.w && b < lat.h && d[b * lat.w + a] & SLOT_HELD) {
            touch = true;
            break;
          }
        }
      }
      if (!touch) continue;
      const cx = Math.floor(((i2 + 0.5) * lat.pitchMm) / f.cell);
      const cy = Math.floor(((j2 + 0.5) * lat.pitchMm) / f.cell);
      const g2 = f.grab[Math.min(f.fh - 1, cy) * f.fw + Math.min(f.fw - 1, cx)];
      if (g2 && draw(h, 32) < GRAB2[g2] && this.patch && this.takes(this.patch, i2, j2, lat)) {
        d[k2] |= SLOT_HELD;
        this.stats.stuck++;
        return true;
      }
    }
    return false;
  }
}
