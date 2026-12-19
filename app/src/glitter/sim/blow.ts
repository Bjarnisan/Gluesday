/**
 * The blow (docs/GLITTER.md 1.5, "Blow"): breaths drive every loose flake towards the top of the card.
 *
 * A breath is a sweep: it covers one row of the loose glitter's footprint (about 40 mm wide) and is expanded into
 * stations every 16 mm along the card (the mouth moves up the card), so on A6 a default blow is 4 breaths. A station
 * acts on the flakes in a box downwind of its apex (its reach), in the breath's lean (the skill's aim error). Each loose
 * flake in the box clings through the station with a probability set by the skill, the paper under it and whether it
 * lies alone or in a heap; the others make one hop towards the top, sliding over the card in 0.5 mm samples. A hop ends in
 * one of: stuck in wet glue (grab squared), caught at a seam, lying loose again, or off the card (counted by edge).
 *
 * Seams (seams.ts has the rules): a windward up-step catches a sliding flake with p = clamp((h/L - 0.1) / 0.4) x the
 * level's seam catch, in a small wedge that fills up; a down-step leaves a lee band of 5 h where a flake is caught with
 * 0.12 x seam catch, but only in sparse pockets (7.5 % of the slots), so the line breaks up.
 *
 * Determinism: every decision is `draw(hash4(seed, slot, station, k), n)`; rows are processed top first so a flake
 * moved up lands in a row that was already done this station; the units and their order depend on the input only.
 *
 * Pure and DOM-free.
 */
import { COUNT_MASK, COUNT_SHIFT, SLOT_CAUGHT, SLOT_HELD, type Deposit, type Lattice } from '../deposit/format';
import { CLING_MULT, type GlitterSkillEffects } from '../skill';
import { addLoose, newStats, type SimJob, type SimStats } from './common';
import type { SimField } from './field';
import { draw, hash4, rnd } from './rng';
import { catchWindward, LEE_BAND_PER_MM, LEE_POCKET_FILL, LEE_TRAP_P, STEP_MIN_CENTI, wedgeDepth } from './seams';

export type Strength = 'gentle' | 'normal' | 'hard';
/** Hop length and reach (mm) of one station by strength: Gentle 6, Normal 12, Hard 25 m/s at the mouth. */
export const STRENGTH_MM: Record<Strength, { hop: number; reach: number }> = {
  gentle: { hop: 15, reach: 24 },
  normal: { hop: 30, reach: 48 },
  hard: { hop: 62, reach: 100 },
};
/** One breath covers a row this wide (mm); the stations are this far apart (mm). */
export const ROW_MM = 40;
export const STATION_MM = 16;
/** The apex starts this far upwind (below) of the loose glitter. */
export const APEX_UPWIND_MM = 40;
export const MAX_BREATHS = 6;
export const MAX_STATIONS_PER_BREATH = 24;
/** A flight is looked at this often (mm); busy places are sampled twice as finely. */
const COARSE_MM = 1;
/** A flake in a heap clings less than one lying alone. */
const HEAP_CLING = 0.5;
const FLAKES_PER_UNIT = 1500;
/** Half-width gained per mm downwind of the apex (each side). */
const JET_SPREAD = 0.15;

export interface BlowParams {
  seed: number;
  strength: Strength;
  effects: GlitterSkillEffects;
  /** Test hook: run only the first n breaths. */
  maxBreaths?: number;
}

export interface Breath {
  /** Centre of the row at the apex, mm. */
  cx: number;
  /** Half width of the part of the row this breath really covers, mm. */
  halfW: number;
  /** Lean: x change per mm going up the card. */
  tilt: number;
  /** y of the first station's apex (mm); the stations go up from there. */
  apexY: number;
  stations: number;
}

/** Footprint of the loose flakes of a deposit (mm), or null when nothing is loose. */
export function looseFootprint(d: Deposit): { x0: number; y0: number; x1: number; y1: number; count: number } | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  let count = 0;
  for (const l of d.lattices) {
    const a = l.data;
    const p = l.pitchMm;
    for (let j = 0; j < l.h; j++) {
      const row = j * l.w;
      let first = -1;
      let last = -1;
      for (let i = 0; i < l.w; i++) {
        const c = (a[row + i] & COUNT_MASK) >> COUNT_SHIFT;
        if (c) {
          count += c;
          if (first < 0) first = i;
          last = i;
        }
      }
      if (first >= 0) {
        if (first * p < x0) x0 = first * p;
        if ((last + 1) * p > x1) x1 = (last + 1) * p;
        if (j * p < y0) y0 = j * p;
        if ((j + 1) * p > y1) y1 = (j + 1) * p;
      }
    }
  }
  return count ? { x0, y0, x1, y1, count } : null;
}

/** The breaths of a blow over a footprint (pure of the deposit's contents beyond the footprint). */
export function planBreaths(fp: { x0: number; y0: number; x1: number; y1: number }, p: BlowParams, cardH: number): Breath[] {
  const fpW = Math.max(1, fp.x1 - fp.x0);
  const rows = Math.max(1, Math.ceil(fpW / ROW_MM));
  const n = Math.min(MAX_BREATHS, rows + (rows >= 2 ? 1 : 0), p.maxBreaths ?? MAX_BREATHS);
  const rowW = fpW / rows;
  const apexY = Math.min(cardH + APEX_UPWIND_MM, fp.y1 + APEX_UPWIND_MM);
  const fx = p.effects;
  const out: Breath[] = [];
  for (let b = 0; b < n; b++) {
    const rb = hash4(p.seed, 900 + b, 0, 0);
    // rows first, then breaths on the boundaries between rows
    const cx0 = b < rows ? fp.x0 + (b + 0.5) * rowW : fp.x0 + (b - rows + 1) * rowW;
    const wob = (draw(rb, 1) * 2 - 1) * fx.aimTan * 15;
    const halfW0 = Math.max(10, rowW / 2);
    const tilt = (draw(rb, 0) * 2 - 1) * fx.aimTan;
    const stations = Math.min(MAX_STATIONS_PER_BREATH, Math.max(1, Math.floor(apexY / STATION_MM) + 1));
    out.push({ cx: cx0 + wob, halfW: halfW0 * fx.puffCoverage, tilt, apexY, stations });
  }
  return out;
}

export class BlowJob implements SimJob {
  readonly kind = 'blow' as const;
  readonly deposit: Deposit;
  readonly stats: SimStats = newStats();
  done = false;
  /** The plan (empty when nothing was loose). */
  readonly breaths: Breath[] = [];
  private readonly f: SimField;
  private readonly p: BlowParams;
  private readonly hop: number;
  private readonly reach: number;
  private readonly rowLoose: Int32Array[];
  // cursor
  private b = 0;
  private k = 0;
  private li = 0;
  private j = -1;
  private jEnd = -1;
  private stationActive = false;
  /** Column to resume a row at (-1 = the row starts fresh), so one slice never has to finish a long row. */
  private rowI = -1;
  private totalStations = 0;
  private doneStations = 0;

  constructor(deposit: Deposit, field: SimField, params: BlowParams) {
    this.deposit = deposit;
    this.f = field;
    this.p = params;
    const s = STRENGTH_MM[params.strength] ?? STRENGTH_MM.normal;
    this.hop = s.hop;
    this.reach = s.reach;
    this.rowLoose = deposit.lattices.map((l) => {
      const r = new Int32Array(l.h);
      for (let j = 0; j < l.h; j++) {
        let c = 0;
        const row = j * l.w;
        for (let i = 0; i < l.w; i++) c += (l.data[row + i] & COUNT_MASK) >> COUNT_SHIFT;
        r[j] = c;
      }
      return r;
    });
    const fp = looseFootprint(deposit);
    if (!fp) {
      this.done = true;
      return;
    }
    this.stats.looseAtStart = fp.count;
    this.breaths = planBreaths(fp, params, field.hMm);
    for (const br of this.breaths) this.totalStations += br.stations;
  }

  progress(): number {
    return this.totalStations ? Math.min(1, this.doneStations / this.totalStations) : 1;
  }

  step(maxUnits: number, deadline?: number): boolean {
    if (this.done) return true;
    for (let u = 0; u < maxUnits; u++) {
      this.unit();
      if (this.done) return true;
      if (deadline !== undefined && performance.now() >= deadline) break;
    }
    return this.done;
  }

  /** Station state: the apex of station k of breath b. */
  private apexOf(b: Breath, k: number): number {
    return b.apexY - k * STATION_MM;
  }

  /** Moves the cursor to the next (station, lattice) and sets its row range; returns false when the whole blow is done. */
  private advance(): boolean {
    for (;;) {
      if (this.b >= this.breaths.length) {
        this.done = true;
        return false;
      }
      const br = this.breaths[this.b];
      if (this.k >= br.stations) {
        this.b++;
        this.k = 0;
        this.li = 0;
        continue;
      }
      if (this.li >= this.deposit.lattices.length) {
        this.k++;
        this.li = 0;
        this.doneStations++;
        continue;
      }
      const lat = this.deposit.lattices[this.li];
      const ya = this.apexOf(br, this.k);
      if (ya < 0) {
        // the apex has left the card: the rest of the breath's stations do nothing
        this.doneStations += br.stations - this.k;
        this.b++;
        this.k = 0;
        this.li = 0;
        continue;
      }
      const jTop = Math.max(0, Math.floor((ya - this.reach) / lat.pitchMm));
      const jBot = Math.min(lat.h - 1, Math.floor(ya / lat.pitchMm));
      // inert station: nothing loose in the rows it reaches (an exact skip, it could not change anything)
      let any = false;
      const rl = this.rowLoose[this.li];
      for (let j = jTop; j <= jBot; j++) {
        if (rl[j]) {
          any = true;
          break;
        }
      }
      if (!any) {
        this.li++;
        continue;
      }
      this.j = jTop;
      this.jEnd = jBot;
      this.stationActive = true;
      return true;
    }
  }

  private unit(): void {
    if (!this.stationActive && !this.advance()) return;
    const br = this.breaths[this.b];
    const lat = this.deposit.lattices[this.li];
    const rl = this.rowLoose[this.li];
    const ya = this.apexOf(br, this.k);
    const stationId = this.b * 64 + this.k;
    let budget = FLAKES_PER_UNIT;
    while (this.j <= this.jEnd && budget > 0) {
      const j = this.j;
      if (!rl[j]) {
        this.j++;
        continue;
      }
      budget -= this.row(lat, rl, this.li, j, br, ya, stationId, budget);
      if (this.rowI < 0) this.j++;
    }
    if (this.j > this.jEnd) {
      this.stationActive = false;
      this.li++;
    }
  }

  /** One row of one station. Returns the number of flakes looked at. */
  private row(lat: Lattice, rl: Int32Array, li: number, j: number, br: Breath, ya: number, stationId: number, budget: number): number {
    const p = lat.pitchMm;
    const yRow = (j + 0.5) * p;
    const xc = br.cx + br.tilt * (ya - yRow);
    // the jet widens downwind (design: lateral spread 0.27 of the distance; a share of it is kept here)
    const hw = br.halfW + JET_SPREAD * Math.max(0, ya - yRow);
    const i0 = Math.max(0, Math.floor((xc - hw) / p));
    const i1 = Math.min(lat.w - 1, Math.floor((xc + hw) / p));
    const data = lat.data;
    const base = j * lat.w;
    const fx = this.p.effects;
    const seed = (this.p.seed + Math.imul(li + 1, 0x9e3779b1)) >>> 0;
    const f = this.f;
    let looked = 0;
    for (let i = this.rowI < 0 ? i0 : Math.max(i0, this.rowI); i <= i1; i++) {
      if (looked >= budget) {
        this.rowI = i; // resume here in the next unit (the order of the flakes is the same, so the result is too)
        return looked;
      }
      const idx = base + i;
      const v = data[idx];
      const c = (v & COUNT_MASK) >> COUNT_SHIFT;
      if (!c) continue;
      looked += c;
      let moved = 0;
      let mult = 1;
      if (f.hasMaterial) {
        const ci = Math.min(f.fh - 1, Math.floor(yRow / f.cell)) * f.fw + Math.min(f.fw - 1, Math.floor(((i + 0.5) * p) / f.cell));
        mult = CLING_MULT[f.mat[ci]] ?? 1;
      }
      for (let k = 0; k < c; k++) {
        const fh = hash4(seed, idx, stationId, k);
        const pc = Math.min(0.98, fx.clingP * mult * (k > 0 ? HEAP_CLING : 1));
        if (draw(fh, 0) < pc) continue;
        moved++;
        this.fly(lat, rl, li, (i + draw(fh, 1)) * p, (j + draw(fh, 2)) * p, br.tilt, fh);
      }
      if (moved) {
        // the flight may have changed bits of other slots only; this slot's own count drops by `moved`
        data[idx] = (data[idx] & ~COUNT_MASK) | ((c - moved) << COUNT_SHIFT);
        rl[j] -= moved;
      }
    }
    this.rowI = -1;
    return looked;
  }

  /** One hop of one flake from (x0, y0) mm. */
  private fly(lat: Lattice, rl: Int32Array, li: number, x0: number, y0: number, tilt: number, fh: number): void {
    const f = this.f;
    const st = this.stats;
    const dxs = tilt + (draw(fh, 3) - 0.5) * 0.12;
    const inv = 1 / Math.sqrt(1 + dxs * dxs);
    const ux = dxs * inv;
    const uy = -inv;
    const dist = this.hop * (0.6 + 0.8 * draw(fh, 4));
    const xe = x0 + ux * dist;
    const ye = y0 + uy * dist;
    st.moves++;
    st.sumDx += ux * dist;
    st.sumDy += uy * dist;
    const p = lat.pitchMm;
    if (!f.hasGlue && !f.hasSteps) {
      // bare card: nothing to touch on the way
      if (ye < 0 || xe < 0 || xe >= f.wMm) this.exit(x0, y0, ux, uy, dist);
      else this.land(lat, rl, xe, ye, fh);
      return;
    }
    // coarse samples every ~1 mm: a block that is not busy (no glue or height change within a block of it) is skipped; a
    // busy one is looked at twice, at the middle of the stride and at its end (0.5 mm apart)
    const n = Math.max(1, Math.ceil(dist / COARSE_MM));
    const sx = (xe - x0) / n;
    const sy = (ye - y0) / n;
    const inv4 = 1 / f.cell;
    const fw = f.fw;
    const bw = f.bw;
    const wMm = f.wMm;
    const hMm = f.hMm;
    const cell = f.cell;
    let x = x0;
    let y = y0;
    let hPrev = f.step[((y0 * inv4) | 0) * fw + ((x0 * inv4) | 0)];
    const seam = this.p.effects.seamCatch;
    const hsx = 0.5 * sx;
    const hsy = 0.5 * sy;
    const lw = lat.w;
    const lw1 = lw - 1;
    const lh1 = lat.h - 1;
    const fh1 = f.fh - 1;
    const fw1 = fw - 1;
    const grab = f.grab;
    const data = lat.data;
    for (let m = 1; m <= n; m++) {
      x += sx;
      y += sy;
      if (y < 0 || x < 0 || x >= wMm) {
        this.exit(x0, y0, ux, uy, dist);
        return;
      }
      if (!f.busy[(y | 0) * bw + (x | 0)]) continue;
      for (let u = 0; u < 2; u++) {
        const cx = u === 0 ? x - hsx : x;
        const cy = u === 0 ? y - hsy : y;
        const xp = u === 0 ? x - sx : x - hsx;
        const yp = u === 0 ? y - sy : y - hsy;
        const ms = 2 * m + u;
        const ci = ((cy * inv4) | 0) * fw + ((cx * inv4) | 0);
        if (grab[ci]) {
          const i = Math.min(lw1, (cx / p) | 0);
          const j = Math.min(lh1, (cy / p) | 0);
          const k = j * lw + i;
          // a slot that already holds a flake takes no second one: test that first, it is the common case over a thick pour
          if (!(data[k] & SLOT_HELD)) {
            // the glue is read at the slot's centre, so a held flake always sits on a glue cell
            const g = grab[Math.min(fh1, (((j + 0.5) * p) * inv4) | 0) * fw + Math.min(fw1, (((i + 0.5) * p) * inv4) | 0)];
            if (g && draw(fh, 16 + ms) < (g / 255) * (g / 255)) {
              data[k] |= SLOT_HELD;
              st.stuck++;
              return;
            }
          }
        }
        const hCur = f.step[ci];
        const dh = hCur - hPrev;
        if (dh >= STEP_MIN_CENTI) {
          // windward up-step
          const h = dh / 100;
          if (draw(fh, 300 + ms) < catchWindward(h, p, seam)) {
            const depth = wedgeDepth(h, p);
            for (let q = 0; q < depth; q++) {
              const wx = xp - ux * q * p;
              const wy = yp - uy * q * p;
              if (wx < 0 || wy < 0 || wx >= wMm || wy >= hMm) break;
              const i = Math.min(lat.w - 1, (wx / p) | 0);
              const j = Math.min(lat.h - 1, (wy / p) | 0);
              const k = j * lat.w + i;
              if (!(lat.data[k] & SLOT_CAUGHT) && f.step[((wy * inv4) | 0) * fw + ((wx * inv4) | 0)] < hCur) {
                lat.data[k] |= SLOT_CAUGHT;
                st.windward++;
                return;
              }
            }
          }
        } else if (dh <= -STEP_MIN_CENTI) {
          // lee of a down-step: a flake may stop in the band behind it, in a sparse pocket
          const h = -dh / 100;
          if (draw(fh, 600 + ms) < LEE_TRAP_P * seam) {
            const t = draw(fh, 601 + ms) * LEE_BAND_PER_MM * h;
            const lx = cx + ux * t;
            const ly = cy + uy * t;
            if (lx >= 0 && ly >= 0 && lx < wMm && ly < hMm) {
              const i = Math.min(lat.w - 1, (lx / p) | 0);
              const j = Math.min(lat.h - 1, (ly / p) | 0);
              const k = j * lat.w + i;
              if (!(lat.data[k] & SLOT_CAUGHT) && rnd(this.p.seed, k, li, 77) < LEE_POCKET_FILL) {
                lat.data[k] |= SLOT_CAUGHT;
                st.lee++;
                return;
              }
            }
          }
        }
        hPrev = hCur;
      }
    }    this.land(lat, rl, xe, ye, fh);
  }

  /** The flake lies loose at (x, y). */
  private land(lat: Lattice, rl: Int32Array, x: number, y: number, fh: number): void {
    const p = lat.pitchMm;
    const i = Math.min(lat.w - 1, Math.floor(x / p));
    const j = Math.min(lat.h - 1, Math.floor(y / p));
    if (addLoose(lat, rl, i, j, fh) < 0) this.stats.dropped++;
  }

  /** The flight left the card: which edge it crossed first. */
  private exit(x0: number, y0: number, ux: number, uy: number, dist: number): void {
    const f = this.f;
    let t = Infinity;
    let edge: 'top' | 'left' | 'right' | 'bottom' = 'top';
    if (uy < 0) {
      const tt = y0 / -uy;
      if (tt < t) {
        t = tt;
        edge = 'top';
      }
    }
    if (ux < 0) {
      const tt = x0 / -ux;
      if (tt < t) {
        t = tt;
        edge = 'left';
      }
    } else if (ux > 0) {
      const tt = (f.wMm - x0) / ux;
      if (tt < t) {
        t = tt;
        edge = 'right';
      }
    }
    if (!(t <= dist + 1e-6)) edge = 'top';
    this.stats.exits[edge]++;
    this.stats.offCard++;
  }
}

