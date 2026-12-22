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
import { CATCH_DIR_MASK, CATCH_DIR_SHIFT, COUNT_MASK, COUNT_SHIFT, MAX_LOOSE, SLOT_CAUGHT, SLOT_HELD, type Deposit, type Lattice } from '../deposit/format';
import { BLOW_DIRS, normBlowAngle, normBlowDir, type BlowDir } from '../model';
import { CATCH_MULT, CLING_MULT, type GlitterSkillEffects } from '../skill';
import { addLoose, newStats, type SimJob, type SimStats } from './common';
import type { SimField } from './field';
import { draw, hash4, mix32, rnd } from './rng';

const INV_2_32 = 1 / 4294967296;
/** The eight neighbour steps of a slot. */
const AROUND: readonly (readonly [number, number])[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
/** Share of the catch left where the wind grazes a wall, and how much of the old wedge depth a catch uses (thinner build-up). */
const FACE_MIN = 0.12;
const WEDGE_THIN = 0.55;
import { buildPatchMap, featherGlueEdges, luck, patchAt, patchNoise, patchSeedOf, type PatchMap } from './patch';
import { JET_WIDEN_HALF, JET_WIDEN_SPREAD, turbulenceOf, turbulentFlight } from './turbulence';
import { catchWindward, edgeLuck, LEE_BAND_PER_MM, LEE_POCKET_FILL, LEE_SCALE, LEE_TRAP_P, SEAM_SCALE, STEP_MIN_CENTI, wedgeDepth } from './seams';

/**
 * Shaking caught flakes loose (owner request, 19 Dec 2026: "blowing again from a different angle should help loosen some of
 * those"): at the start of a blow every caught flake lets go with a probability that grows with the angle between this
 * blow and the one that caught it (index = steps of 45 degrees apart, 0..4: the same way barely moves it, the other side
 * shakes the most), times the strength. They then lie loose and this blow carries them off like any other loose flake.
 */
const LOOSEN_BY_DIFF = [0.14, 0.3, 0.5, 0.62, 0.68] as const;
/** A blow that starts with flakes already caught at edges (a repeat blow): they are not glued, so new catches stick this much less. */
const REPEAT_CATCH = 0.55;
const LOOSEN_STRENGTH: Record<Strength, number> = { gentle: 0.5, normal: 1, hard: 1.5 };
/**
 * A hard breath also tears flakes off the glue, in blotches (owner request: "blowing hard would make the glitter on the glue
 * more patchy"): the chance is this times 0.2 (bare stretch) to 1 (inside a patch of the patch noise, sim/patch.ts).
 * Gentle and normal breaths leave what is stuck alone.
 */
const STRIP_STRENGTH: Record<Strength, number> = { gentle: 0, normal: 0, hard: 0.5 };
/** A fast flake bounces off wet glue more than a slow one sticks: the stick chance of a flying flake is this times grab squared. */
const STICK_MUL: Record<Strength, number> = { gentle: 1, normal: 1, hard: 0.004 };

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
/** The settle pass (clumps after a careless breath): slots looked at and flakes put down per work unit. */
const SETTLE_SLOTS_PER_UNIT = 6000;
const SETTLE_PUTS_PER_UNIT = 1500;
/** Heaps: one every so many mm across and along the breath; a streak reaches this far back from its head. */
const HEAP_ACROSS_MM = 8;
const HEAP_ALONG_MM = 13;
const STREAK_MM = 7;
/** How far downwind a loose flake is pushed to lie against a glue or paper edge (mm). */
const DRIFT_MM = 4;
/** How much the settle pass does, by the hand's cohesion: full at Daycare and Kindergarten, nothing from Weekend crafter up. */
export const heapStrength = (cohesion: number): number => (cohesion <= 0.25 ? 0 : cohesion < 0.45 ? (cohesion - 0.25) * 2.25 : cohesion);
/** Half-width gained per mm downwind of the apex (each side). */
const JET_SPREAD = 0.15;

/**
 * The eight blow directions (owner answer glitter-blow-direction, 19 Dec 2026): degrees clockwise from the top of the
 * card, N NE E SE S SW W NW. 0 (towards the top) is the original blow and gives exactly the bytes it always gave.
 */
export { BLOW_DIRS, normBlowAngle, normBlowDir, type BlowDir };
const R2 = Math.SQRT1_2;
/** Unit wind vector (x right, y down the card) of each direction. */
const WINDS: Record<BlowDir, readonly [number, number]> = {
  0: [0, -1],
  45: [R2, -R2],
  90: [1, 0],
  135: [R2, R2],
  180: [0, 1],
  225: [-R2, R2],
  270: [-1, 0],
  315: [-R2, -R2],
};
/** The unit vector the breaths blow along (card mm, y down). */
export function windOf(dirDeg: number): readonly [number, number] {
  const a = normBlowAngle(dirDeg);
  // the eight pad directions keep their exact table (so their blows give the bytes they always gave); any other angle is its own unit vector
  if (a % 45 === 0) return WINDS[a as BlowDir];
  // no Math.sin / Math.cos in the sim (they may differ between engines; the gate scans this file): a series in + - * / only
  const q = Math.floor(a / 90);
  const t = ((a - 90 * q) * 3.141592653589793) / 180; // 0 .. pi/2
  const t2 = t * t;
  let s = t;
  let c = 1;
  let ts = t;
  let tc = 1;
  for (let n = 1; n <= 9; n++) {
    tc = (-tc * t2) / ((2 * n - 1) * (2 * n));
    ts = (-ts * t2) / ((2 * n) * (2 * n + 1));
    c += tc;
    s += ts;
  }
  // sin(90 q + t) and cos(90 q + t)
  const sinA = q === 0 ? s : q === 1 ? c : q === 2 ? -s : -c;
  const cosA = q === 0 ? c : q === 1 ? -s : q === 2 ? -c : s;
  return [sinA, -cosA];
}
/** True for the three directions with a component towards the bottom of the card (S, SE, SW: "towards you"). */
export function blowsDown(dirDeg: number): boolean {
  return windOf(dirDeg)[1] > 0;
}

export interface BlowParams {
  seed: number;
  strength: Strength;
  effects: GlitterSkillEffects;
  /** The direction (BLOW_DIRS); missing = 0, towards the top. */
  dirDeg?: number;
  /** How rough the breath is, 0 to 1 (sim/turbulence.ts); missing = DEFAULT_TURBULENCE; 0 = the old straight blow, byte for byte. */
  turbulence?: number;
  /** Test hook: run only the first n breaths. */
  maxBreaths?: number;
}

export interface Breath {
  /** Centre of the row at the apex, mm, across the wind (s = x for the top direction). */
  cx: number;
  /** Half width of the part of the row this breath really covers, mm. */
  halfW: number;
  /** Lean: sideways change per mm downwind. */
  tilt: number;
  /** Position along the wind (t = -y for the top direction) of the first station's apex (mm); the stations go downwind from there. */
  apexT: number;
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

/**
 * The breaths of a blow over a footprint (pure of the deposit's contents beyond the footprint). The wind runs along t,
 * the rows of breaths lie across it along s (for the top direction t = -y and s = x, exactly). `cardW` is only read for
 * the other directions (where the card's far corner decides how long the mouth keeps moving).
 */
export function planBreaths(fp: { x0: number; y0: number; x1: number; y1: number }, p: BlowParams, cardH: number, cardW = 0): Breath[] {
  const [wx, wy] = windOf(p.dirDeg ?? 0);
  const nx = -wy;
  const ny = wx;
  let sMin = Infinity;
  let sMax = -Infinity;
  let tMinFp = Infinity;
  for (const [x, y] of [[fp.x0, fp.y0], [fp.x1, fp.y0], [fp.x0, fp.y1], [fp.x1, fp.y1]]) {
    const s = x * nx + y * ny;
    const t = x * wx + y * wy;
    if (s < sMin) sMin = s;
    if (s > sMax) sMax = s;
    if (t < tMinFp) tMinFp = t;
  }
  let tMinCard = Infinity;
  let tMaxCard = -Infinity;
  for (const [x, y] of [[0, 0], [cardW, 0], [0, cardH], [cardW, cardH]]) {
    const t = x * wx + y * wy;
    if (t < tMinCard) tMinCard = t;
    if (t > tMaxCard) tMaxCard = t;
  }
  const fpW = Math.max(1, sMax - sMin);
  const rows = Math.max(1, Math.ceil(fpW / ROW_MM));
  const n = Math.min(MAX_BREATHS, rows + (rows >= 2 ? 1 : 0), p.maxBreaths ?? MAX_BREATHS);
  const rowW = fpW / rows;
  // the first apex starts APEX_UPWIND_MM upwind of the loose glitter, but never further upwind than that from the card
  const apexT = Math.max(tMinCard - APEX_UPWIND_MM, tMinFp - APEX_UPWIND_MM);
  const fx = p.effects;
  const out: Breath[] = [];
  for (let b = 0; b < n; b++) {
    const rb = hash4(p.seed, 900 + b, 0, 0);
    // rows first, then breaths on the boundaries between rows
    const cx0 = b < rows ? sMin + (b + 0.5) * rowW : sMin + (b - rows + 1) * rowW;
    const wob = (draw(rb, 1) * 2 - 1) * fx.aimTan * 15;
    const halfW0 = Math.max(10, rowW / 2) * (1 + JET_WIDEN_HALF * turbulenceOf(p));
    const tilt = (draw(rb, 0) * 2 - 1) * fx.aimTan;
    const stations = Math.min(MAX_STATIONS_PER_BREATH, Math.max(1, Math.floor((tMaxCard - apexT) / STATION_MM) + 1));
    out.push({ cx: cx0 + wob, halfW: halfW0 * fx.puffCoverage, tilt, apexT, stations });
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
  /** The unit wind vector, and the unit vector across it (n = (-wy, wx)). */
  private readonly wx: number;
  private readonly wy: number;
  private readonly nx: number;
  private readonly ny: number;
  /** The top direction: the original code path (and bytes) are kept for it. */
  private readonly up: boolean;
  /** How rough the breath is (0 = every hop is a straight line along the breath's own heading). */
  private readonly turb: number;
  /** Half-width gained per mm downwind of the apex, each side (JET_SPREAD, wider in a rough breath). */
  private readonly spread: number;
  /** Last position along the wind (t) any corner of the card has; a mouth beyond it has left the card. */
  private readonly tMaxCard: number;
  /** Rows are visited downwind first (a hopped flake then lands in a row that is already done): -1 = bottom row first. */
  private readonly jStep: 1 | -1;
  /** Columns of a row are visited downwind first when the wind is along the row (towards the right = from the right). */
  private readonly colDesc: boolean;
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
  /** Settle pass cursor: lattice, next slot to pick up from, the flakes picked up (target x, y in mm) and the next one to put down. */
  private sl = 0;
  private sk = 0;
  private picked: number[] = [];
  private put = 0;

  constructor(deposit: Deposit, field: SimField, params: BlowParams) {
    this.deposit = deposit;
    this.f = field;
    this.p = params;
    const [wx, wy] = windOf(params.dirDeg ?? 0);
    this.wx = wx;
    this.wy = wy;
    this.nx = -wy;
    this.ny = wx;
    this.up = wx === 0 && wy === -1;
    this.turb = turbulenceOf(params);
    this.spread = JET_SPREAD * (1 + JET_WIDEN_SPREAD * this.turb);
    let tMax = -Infinity;
    for (const [x, y] of [[0, 0], [field.wMm, 0], [0, field.hMm], [field.wMm, field.hMm]]) tMax = Math.max(tMax, x * wx + y * wy);
    this.tMaxCard = tMax;
    this.jStep = wy > 0 ? -1 : 1;
    // (a wind that is nearly along the rows, 60 to 120 degrees, visits columns downwind first too; 90 is exactly as before)
    this.colDesc = wy === 0 ? wx > 0 : normBlowAngle(params.dirDeg ?? 0) % 45 !== 0 && wx > 0 && Math.abs(wy) < 0.5;
    const s = STRENGTH_MM[params.strength] ?? STRENGTH_MM.normal;
    this.hop = s.hop;
    this.reach = s.reach;
    this.dirIdx = (normBlowDir(params.dirDeg ?? 0) / 45) & 7;
    this.stickMul = STICK_MUL[params.strength] ?? 1;
    this.patchiness = params.effects.patchiness ?? 0;
    this.patchSeeds = deposit.lattices.map((l) => patchSeedOf(l.key));
    this.patchSlotSeeds = this.patchSeeds.map((s) => mix32((s ^ 0x2f6b1d93) >>> 0));
    this.patchMaps = deposit.lattices.map(() => null);
    this.catchRepeat = deposit.lattices.some((l) => l.data.some((v) => v & SLOT_CAUGHT)) ? REPEAT_CATCH : 1;
    this.shake(params.strength);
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
    this.breaths = planBreaths(fp, params, field.hMm, field.wMm);
    for (const br of this.breaths) this.totalStations += br.stations;
  }

  /** Where this blow comes from as a catch-direction index 0..7 (45 degree steps). */
  private readonly catchRepeat: number;
  private readonly dirIdx: number;
  private readonly stickMul: number;
  /** How patchy the glue is (the skill's), and the patch seed of each lattice: where a flying flake may not stick (bare patches stay bare). */
  private readonly patchiness: number;
  private readonly patchSeeds: number[];
  private readonly patchMaps: (PatchMap | null)[];
  private readonly patchSlotSeeds: number[];

  /**
   * How square the wind meets the step at (cx, cy): the step height's slope gives the wall's direction, and the share of the
   * wind across it (0 = the wind slides along the wall, 1 = head on) sets the catch, FACE_MIN at the grazing end.
   */
  private faceOn(f: SimField, ci: number, cx: number, cy: number, ux: number, uy: number): number {
    const c = f.cell;
    const ix = Math.min(f.fw - 1, Math.floor(cx / c));
    const iy = Math.min(f.fh - 1, Math.floor(cy / c));
    const s = f.step;
    const gx = s[iy * f.fw + Math.min(f.fw - 1, ix + 2)] - s[iy * f.fw + Math.max(0, ix - 2)];
    const gy = s[Math.min(f.fh - 1, iy + 2) * f.fw + ix] - s[Math.max(0, iy - 2) * f.fw + ix];
    const gl = Math.sqrt(gx * gx + gy * gy);
    if (gl < 1) return 1;
    const across = Math.abs(gx * ux + gy * uy) / gl;
    return FACE_MIN + (1 - FACE_MIN) * across * across;
  }

  /** The pour's own rule (a fixed draw per slot against the baked patch density), read from a baked map: cheap enough for the stick loop. */
  private takes(li: number, x: number, y: number, k: number): boolean {
    let m = this.patchMaps[li];
    if (!m) {
      const lat = this.deposit.lattices[li];
      m = buildPatchMap(this.patchSeeds[li], this.patchiness, 0, 0, lat.w * lat.pitchMm, lat.h * lat.pitchMm);
      featherGlueEdges(m, this.patchSeeds[li], this.f.grab, this.f.fw, this.f.fh, this.f.cell);
      this.patchMaps[li] = m;
    }
    const dens = patchAt(m, x, y);
    return dens >= 1 || mix32(((k ^ this.patchSlotSeeds[li]) >>> 0)) * INV_2_32 < dens;
  }

  /** The start of a blow: caught flakes may let go (by the angle to the blow that caught them), a hard breath strips glue patchily. */
  private shake(strength: Strength): void {
    const kc = LOOSEN_STRENGTH[strength] ?? 1;
    const strip = STRIP_STRENGTH[strength] ?? 0;
    const seed = this.p.seed;
    const dir = this.dirIdx;
    this.deposit.lattices.forEach((lat, li) => {
      const data = lat.data;
      const w = lat.w;
      const ls = (seed + Math.imul(li + 1, 0x2545f491)) >>> 0;
      const ps = lat.pitchMm;
      for (let k = 0; k < data.length; k++) {
        const v0 = data[k];
        if (!v0) continue;
        if (v0 & SLOT_CAUGHT) {
          let diff = Math.abs(((v0 & CATCH_DIR_MASK) >> CATCH_DIR_SHIFT) - dir);
          if (diff > 4) diff = 8 - diff;
          const pl = Math.min(0.9, LOOSEN_BY_DIFF[diff] * kc);
          if (rnd(ls, k, 0, 93) < pl && ((v0 & COUNT_MASK) >> COUNT_SHIFT) < MAX_LOOSE) {
            data[k] = (v0 & ~(SLOT_CAUGHT | CATCH_DIR_MASK)) + (1 << COUNT_SHIFT);
            this.stats.loosened++;
          }
        }
        if (strip > 0 && data[k] & SLOT_HELD) {
          const i = k % w;
          const j = (k - i) / w;
          const s = luck(patchNoise(ls ^ 0x7a3f19c5, (i + 0.5) * ps, (j + 0.5) * ps));
          if (rnd(ls, k, 0, 94) < strip * (0.2 + 0.8 * s)) {
            data[k] &= ~SLOT_HELD;
            if (addLoose(lat, null, i, j, hash4(ls, k, 0, 95)) < 0) data[k] |= SLOT_HELD;
            else this.stats.stripped++;
          }
        }
      }
    });
  }

  private jOk(): boolean {
    return this.jStep > 0 ? this.j <= this.jEnd : this.j >= this.jEnd;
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

  /** Station state: the apex (position along the wind, t) of station k of breath b. */
  private apexOf(b: Breath, k: number): number {
    return b.apexT + k * STATION_MM;
  }

  /** The lattice rows a station can touch (first, last), clipped to the lattice; first > last means none. */
  private stationRows(lat: Lattice, br: Breath, ta: number): [number, number] {
    const p = lat.pitchMm;
    if (this.up) {
      const ya = -ta;
      return [Math.max(0, Math.floor((ya - this.reach) / p)), Math.min(lat.h - 1, Math.floor(ya / p))];
    }
    // the corners of the station's trapezoid (the jet widens downwind and leans by the breath's tilt)
    let yMin = Infinity;
    let yMax = -Infinity;
    for (const d of [0, this.reach]) {
      const tt = ta + d;
      const sc = br.cx + br.tilt * d;
      const hw = br.halfW + this.spread * d;
      for (const s of [sc - hw, sc + hw]) {
        const y = tt * this.wy + s * this.ny;
        if (y < yMin) yMin = y;
        if (y > yMax) yMax = y;
      }
    }
    return [Math.max(0, Math.floor(yMin / p)), Math.min(lat.h - 1, Math.floor(yMax / p))];
  }

  /** The columns of row `yRow` inside a station's trapezoid (i0 > i1 means none). */
  private columnSpan(lat: Lattice, br: Breath, ta: number, yRow: number): [number, number] {
    const p = lat.pitchMm;
    if (this.up) {
      const ya = -ta;
      const xc = br.cx + br.tilt * (ya - yRow);
      const hw = br.halfW + this.spread * Math.max(0, ya - yRow);
      return [Math.max(0, Math.floor((xc - hw) / p)), Math.min(lat.w - 1, Math.floor((xc + hw) / p))];
    }
    // every limit is linear in x on this row: a*x + b >= 0
    let lo = 0;
    let hi = this.f.wMm;
    const { wx, wy, nx, ny } = this;
    const reach = this.reach;
    const clip = (a: number, b: number): void => {
      if (Math.abs(a) < 1e-12) {
        if (b < 0) hi = -Infinity;
        return;
      }
      const x = -b / a;
      if (a > 0) lo = Math.max(lo, x);
      else hi = Math.min(hi, x);
    };
    // d = along the wind from the apex = wx*x + (wy*yRow - ta); s - centre = nx*x + ny*yRow - cx - tilt*d
    const d0 = wy * yRow - ta;
    clip(wx, d0); // d >= 0
    clip(-wx, reach - d0); // d <= reach
    // |s - centre| <= halfW + spread*d  <=>  both of: halfW + spread*d -+ (s - centre) >= 0
    const q0 = ny * yRow - br.cx - br.tilt * d0;
    const qa = nx - br.tilt * wx;
    const sp = this.spread;
    clip(sp * wx - qa, br.halfW + sp * d0 - q0);
    clip(sp * wx + qa, br.halfW + sp * d0 + q0);
    if (hi < lo) return [1, 0];
    return [Math.max(0, Math.floor(lo / p)), Math.min(lat.w - 1, Math.floor(hi / p))];
  }

  /** Moves the cursor to the next (station, lattice) and sets its row range; returns false when the whole blow is done. */
  private advance(): boolean {
    for (;;) {
      if (this.b >= this.breaths.length) return false;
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
      const ta = this.apexOf(br, this.k);
      if (ta > this.tMaxCard) {
        // the apex has left the card: the rest of the breath's stations do nothing
        this.doneStations += br.stations - this.k;
        this.b++;
        this.k = 0;
        this.li = 0;
        continue;
      }
      const [jTop, jBot] = this.stationRows(lat, br, ta);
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
      // downwind rows first: a flake that hops lands in a row that is already done this station
      if (this.jStep > 0) {
        this.j = jTop;
        this.jEnd = jBot;
      } else {
        this.j = jBot;
        this.jEnd = jTop;
      }
      this.stationActive = true;
      return true;
    }
  }

  private unit(): void {
    if (!this.stationActive && !this.advance()) {
      this.settle();
      return;
    }
    const br = this.breaths[this.b];
    const lat = this.deposit.lattices[this.li];
    const rl = this.rowLoose[this.li];
    const ta = this.apexOf(br, this.k);
    const stationId = this.b * 64 + this.k;
    let budget = FLAKES_PER_UNIT;
    while (this.jOk() && budget > 0) {
      const j = this.j;
      if (!rl[j]) {
        this.j += this.jStep;
        continue;
      }
      budget -= this.row(lat, rl, this.li, j, br, ta, stationId, budget);
      if (this.rowI < 0) this.j += this.jStep;
    }
    if (!this.jOk()) {
      this.stationActive = false;
      this.li++;
    }
  }

  /**
   * After the last breath, a careless hand's loose flakes are not spread evenly: they lie in small heaps where the breath
   * stopped, each with a streak back along the way it came, and drifted against glue and paper edges. Sliced like the rest
   * (first every pick of a lattice, then every put), and the flakes are only moved, never made or lost.
   */
  private settle(): void {
    const k = heapStrength(this.p.effects.cohesion ?? 0);
    const lat = this.deposit.lattices[this.sl];
    if (k <= 0 || !lat) {
      this.done = true;
      return;
    }
    const data = lat.data;
    if (this.sk < data.length) {
      const end = Math.min(data.length, this.sk + SETTLE_SLOTS_PER_UNIT);
      for (let idx = this.sk; idx < end; idx++) this.pick(lat, idx, k);
      this.sk = end;
      return;
    }
    const end = Math.min(this.picked.length, this.put + 2 * SETTLE_PUTS_PER_UNIT);
    for (; this.put < end; this.put += 2) this.putDown(lat, this.picked[this.put], this.picked[this.put + 1]);
    if (this.put >= this.picked.length) {
      this.sl++;
      this.sk = 0;
      this.put = 0;
      this.picked = [];
    }
  }

  /** Picks up some of the flakes of one slot and notes where each comes to rest. */
  private pick(lat: Lattice, idx: number, strength: number): void {
    const c = (lat.data[idx] & COUNT_MASK) >> COUNT_SHIFT;
    if (!c) return;
    const f = this.f;
    const p = lat.pitchMm;
    const { wx, wy, nx, ny } = this;
    const i = idx % lat.w;
    const j = (idx - i) / lat.w;
    let moved = 0;
    for (let n = 0; n < c; n++) {
      const h = hash4((this.p.seed ^ 0x51ed270b) >>> 0, idx, this.sl, n);
      if (draw(h, 0) >= 0.3 + strength) continue;
      let x = (i + draw(h, 1)) * p;
      let y = (j + draw(h, 2)) * p;
      // drift: the first glue or raised edge within a few mm downwind stops the flake just short of it
      const h0 = f.step[this.cellAt(x, y)];
      let edge = -1;
      for (let d = 0.5; d <= DRIFT_MM; d += 0.5) {
        const xd = x + wx * d;
        const yd = y + wy * d;
        if (xd < 0 || yd < 0 || xd >= f.wMm || yd >= f.hMm) break;
        const ci = this.cellAt(xd, yd);
        if (f.grab[ci] || f.step[ci] - h0 >= STEP_MIN_CENTI) {
          edge = d;
          break;
        }
      }
      if (edge >= 0) {
        const d = Math.max(0, edge - 0.4 - draw(h, 3) * draw(h, 4) * 1.6);
        x += wx * d;
        y += wy * d;
      } else {
        // heap or streak: towards the heap of this patch of card (in the breath's own frame)
        const s = x * nx + y * ny;
        const t = x * wx + y * wy;
        const cs = Math.floor(s / HEAP_ACROSS_MM);
        const ct = Math.floor(t / HEAP_ALONG_MM);
        const hc = hash4(this.p.seed >>> 0, (cs + 512) * 4096 + (ct + 512), 0, 0x4ea9);
        const head = (ct + 0.55 + 0.4 * draw(hc, 1)) * HEAP_ALONG_MM;
        const mid = (cs + 0.25 + 0.5 * draw(hc, 0)) * HEAP_ACROSS_MM;
        const back = draw(h, 3) < 0.55 ? draw(h, 4) * 1.6 : draw(h, 4) * draw(h, 5) * STREAK_MM;
        const side = (draw(h, 6) + draw(h, 7) - 1) * (1.5 - 0.9 * Math.min(1, back / STREAK_MM));
        const ts = head - back;
        const ss = mid + side;
        const xs = ss * nx + ts * wx;
        const ys = ss * ny + ts * wy;
        // (onto wet glue it would have stuck, off the card it would be gone: such a flake stays where it is)
        if (xs >= 0 && ys >= 0 && xs < f.wMm && ys < f.hMm && !f.grab[this.cellAt(xs, ys)]) {
          x = xs;
          y = ys;
        }
      }
      moved++;
      this.picked.push(x, y);
    }
    if (moved) lat.data[idx] -= moved << COUNT_SHIFT;
  }

  private cellAt(x: number, y: number): number {
    const f = this.f;
    return Math.min(f.fh - 1, Math.floor(y / f.cell)) * f.fw + Math.min(f.fw - 1, Math.floor(x / f.cell));
  }

  /** Into the nearest empty slot around (x, y), so a heap spreads into touching flakes; a full neighbourhood stacks. */
  private putDown(lat: Lattice, x: number, y: number): void {
    const p = lat.pitchMm;
    const i = Math.min(lat.w - 1, Math.max(0, Math.floor(x / p)));
    const j = Math.min(lat.h - 1, Math.max(0, Math.floor(y / p)));
    const h = hash4(this.p.seed >>> 0, j * lat.w + i, this.put, 0x77);
    for (let r = 0; r <= 2; r++) {
      for (let t = 0; t < (r ? 8 : 1); t++) {
        const [di, dj] = r ? AROUND[(h + t) % 8] : [0, 0];
        const ni = i + r * di;
        const nj = j + r * dj;
        if (ni < 0 || nj < 0 || ni >= lat.w || nj >= lat.h || lat.data[nj * lat.w + ni]) continue;
        lat.data[nj * lat.w + ni] = 1 << COUNT_SHIFT;
        return;
      }
    }
    if (addLoose(lat, null, i, j, h) < 0) this.stats.dropped++;
  }

  /** One row of one station. Returns the number of flakes looked at. */
  private row(lat: Lattice, rl: Int32Array, li: number, j: number, br: Breath, ta: number, stationId: number, budget: number): number {
    const p = lat.pitchMm;
    const yRow = (j + 0.5) * p;
    // the jet widens downwind (design: lateral spread 0.27 of the distance; a share of it is kept here)
    const [i0, i1] = this.columnSpan(lat, br, ta, yRow);
    const desc = this.colDesc;
    const data = lat.data;
    const base = j * lat.w;
    const fx = this.p.effects;
    const seed = (this.p.seed + Math.imul(li + 1, 0x9e3779b1)) >>> 0;
    const f = this.f;
    let looked = 0;
    for (let i = this.rowI < 0 ? (desc ? i1 : i0) : desc ? Math.min(i1, this.rowI) : Math.max(i0, this.rowI); desc ? i >= i0 : i <= i1; desc ? i-- : i++) {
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
        this.fly(lat, rl, li, (i + draw(fh, 1)) * p, (j + draw(fh, 2)) * p, br.tilt, fh, stationId);
      }
      if (moved) {
        // this slot's own count drops by `moved`. Read it again: a short turbulent hop (or a neighbour's) can land a flake back in
        // this very slot, and writing back `c - moved` would erase it (a straight hop never does, so the bytes are the same then)
        const now = (data[idx] & COUNT_MASK) >> COUNT_SHIFT;
        data[idx] = (data[idx] & ~COUNT_MASK) | ((now - moved) << COUNT_SHIFT);
        rl[j] -= moved;
      }
    }
    this.rowI = -1;
    return looked;
  }

  /** One hop of one flake from (x0, y0) mm. */
  private fly(lat: Lattice, rl: Int32Array, li: number, x0: number, y0: number, tilt: number, fh: number, stationId: number): void {
    const f = this.f;
    const st = this.stats;
    const dxs = tilt + (draw(fh, 3) - 0.5) * 0.12;
    const inv = 1 / Math.sqrt(1 + dxs * dxs);
    // the flight: `inv` along the wind and `dxs * inv` across it (for the top direction exactly (dxs * inv, -inv))
    let ux = this.wx * inv + this.nx * (dxs * inv);
    let uy = this.wy * inv + this.ny * (dxs * inv);
    let dist = this.hop * (0.6 + 0.8 * draw(fh, 4));
    if (this.turb > 0) {
      // the breath swirls: eddies turn and speed up neighbouring flakes together, each flake gusts on its own
      const tf = turbulentFlight(this.p.seed, x0, y0, stationId, fh, ux, uy, this.turb);
      ux = tf.ux;
      uy = tf.uy;
      dist *= tf.len;
    }
    const xe = x0 + ux * dist;
    const ye = y0 + uy * dist;
    st.moves++;
    st.sumDx += ux * dist;
    st.sumDy += uy * dist;
    const p = lat.pitchMm;
    if (!f.hasGlue && !f.hasSteps) {
      // bare card: nothing to touch on the way
      if (ye < 0 || xe < 0 || xe >= f.wMm || (uy > 0 && ye >= f.hMm)) this.exit(x0, y0, ux, uy, dist);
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
    let hPrevCi = (this.up ? (y0 * inv4) | 0 : Math.min(f.fh - 1, (y0 * inv4) | 0)) * fw + (this.up ? (x0 * inv4) | 0 : Math.min(fw - 1, (x0 * inv4) | 0));
    let hPrev = f.step[hPrevCi];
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
      if (y < 0 || x < 0 || x >= wMm || (uy > 0 && y >= hMm)) {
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
            if (g && draw(fh, 16 + ms) < (g / 255) * (g / 255) * this.stickMul && (this.patchiness <= 0 || this.takes(li, (i + 0.5) * p, (j + 0.5) * p, k))) {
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
          // far fewer catches than the rule alone (SEAM_SCALE), and in clumps with bare stretches between (edgeLuck)
          // and by the angle: a wall facing the wind catches most, one the wind slides along catches little
          const face = this.faceOn(f, ci, cx, cy, ux, uy);
          const pw = catchWindward(h, p, seam) * SEAM_SCALE * face * this.catchRepeat * (CATCH_MULT[f.mat[ci]] ?? 1);
          const rw = draw(fh, 300 + ms);
          if (rw < pw && rw < pw * edgeLuck(this.p.seed, cx, cy)) {
            const depth = Math.max(1, Math.round(wedgeDepth(h, p) * WEDGE_THIN));
            // not a neat line against the edge: a random depth in the wedge (nearer more often) and a random sideways shift
            const q0 = Math.floor(draw(fh, 310 + ms) * draw(fh, 311 + ms) * depth);
            const jit = (draw(fh, 312 + ms) - 0.5) * 3 * p;
            for (let t = 0; t < depth; t++) {
              const q = (q0 + t) % depth;
              const wx = xp - ux * q * p - uy * jit;
              const wy = yp - uy * q * p + ux * jit;
              if (wx < 0 || wy < 0 || wx >= wMm || wy >= hMm) continue;
              const i = Math.min(lat.w - 1, (wx / p) | 0);
              const j = Math.min(lat.h - 1, (wy / p) | 0);
              const k = j * lat.w + i;
              if (!(lat.data[k] & SLOT_CAUGHT) && f.step[((wy * inv4) | 0) * fw + ((wx * inv4) | 0)] < hCur) {
                lat.data[k] |= SLOT_CAUGHT | (this.dirIdx << CATCH_DIR_SHIFT);
                st.windward++;
                return;
              }
            }
          }
        } else if (dh <= -STEP_MIN_CENTI) {
          // lee of a down-step: a flake may stop in the band behind it, in a sparse pocket
          const h = -dh / 100;
          const pl = LEE_TRAP_P * seam * LEE_SCALE * this.catchRepeat * this.faceOn(f, ci, cx, cy, ux, uy) * (CATCH_MULT[f.mat[hPrevCi]] ?? 1);
          const rl2 = draw(fh, 600 + ms);
          if (rl2 < pl && rl2 < pl * edgeLuck(this.p.seed, cx, cy)) {
            const t = draw(fh, 601 + ms) * LEE_BAND_PER_MM * h;
            const lx = cx + ux * t;
            const ly = cy + uy * t;
            if (lx >= 0 && ly >= 0 && lx < wMm && ly < hMm) {
              const i = Math.min(lat.w - 1, (lx / p) | 0);
              const j = Math.min(lat.h - 1, (ly / p) | 0);
              const k = j * lat.w + i;
              if (!(lat.data[k] & SLOT_CAUGHT) && rnd(this.p.seed, k, li, 77) < LEE_POCKET_FILL) {
                lat.data[k] |= SLOT_CAUGHT | (this.dirIdx << CATCH_DIR_SHIFT);
                st.lee++;
                return;
              }
            }
          }
        }
        hPrev = hCur;
        hPrevCi = ci;
      }
    }    this.land(lat, rl, xe, ye, fh);
  }

  /**
   * The flake lies loose at (x, y). Flakes that come down close to each other cling and lie touching in clumps (the skill's
   * cohesion, as in the pour; none at God-like): when another flake lies two slots away, this one settles in the free slot
   * between, so it touches it. (Into the free slot, not onto the pile: a slot draws one flake, a heap would hide it.)
   */
  private land(lat: Lattice, rl: Int32Array, x: number, y: number, fh: number): void {
    const p = lat.pitchMm;
    let i = Math.min(lat.w - 1, Math.floor(x / p));
    let j = Math.min(lat.h - 1, Math.floor(y / p));
    const co = this.p.effects.cohesion ?? 0;
    if (co > 0 && !lat.data[j * lat.w + i] && draw(fh, 900) < co) {
      const start = fh >>> 29;
      for (let t = 0; t < 3; t++) {
        const [di, dj] = AROUND[(start + 3 * t) & 7];
        const ni = i + 2 * di;
        const nj = j + 2 * dj;
        if (ni < 0 || nj < 0 || ni >= lat.w || nj >= lat.h || !lat.data[nj * lat.w + ni] || lat.data[(j + dj) * lat.w + i + di]) continue;
        i += di;
        j += dj;
        break;
      }
    }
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
    if (uy > 0) {
      const tt = (f.hMm - y0) / uy;
      if (tt < t) {
        t = tt;
        edge = 'bottom';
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

