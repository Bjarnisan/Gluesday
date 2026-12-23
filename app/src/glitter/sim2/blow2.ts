/**
 * The blow with a computed wind (sim2): loose glitter on a card, a breath, and what is left.
 *
 * Every step of a few milliseconds:
 *  1. the wind moves on (wind.ts: the grid flow or the cheap formula);
 *  2. LETTING GO. Every wind cell knows its friction velocity u* = CF_USTAR x speed, times a burst factor (the wall shear
 *     of a turbulent layer flickers by about a third: sweeps that the grid cannot see) and, per flake, the step shelter
 *     (shelter.ts). A resting flake whose hold (surfaces.ts: by surface, flake size, how it lies, its static charge, the
 *     place) is below that lets go. Only the top flake of a slot is exposed; the ones under it wait their turn.
 *  3. FLIGHT. A loose flake is a particle with a height: drag towards the air (response time 30-60 ms), gravity, the jet's
 *     downdraught, random turbulent pushes scaled by u* (so a weak wind makes it hop and a strong one carries it off: the
 *     Rouse criterion falls out of the numbers). It slides along the surface, tumbles over a step down into the calm pocket
 *     behind it, stops against a step up, bounces, knocks the flake it lands on loose, sticks in wet glue, comes to rest
 *     wherever the surface air is too slow for that place, or leaves the card.
 * Nothing is drawn from a clock or Math.random: every random number is a hash of the seed and of where and when, so the
 * same card, deposit and parameters give the same bytes. Pure and DOM-free.
 *
 * The deposit is the program's own (deposit/format.ts): loose counts, held and caught bits. Flakes caught at an edge by an
 * earlier blow start as ordinary resting flakes (a wind from another side finds them unsheltered: that is the whole
 * "blowing again from another side loosens them" rule), and at the end a flake resting against a step is marked caught.
 */
import * as fmt from '../deposit/format';
import type { Deposit, Lattice } from '../deposit/format';
import { normBlowDir } from '../model';
import * as common from '../sim/common';
import * as patch from '../sim/patch';
import * as rng from '../sim/rng';
import { glitterSkillEffects } from '../skill';
import * as breath from './breath';
import type { Blow2Params, BlowPlan, Pose } from './breath';
import type { Card2 } from './card';
import * as det from './det';
import * as shelter from './shelter';
import { Shelter } from './shelter';
import * as surfaces from './surfaces';
import type { FlakeKind } from './surfaces';
export type { Blow2Params } from './breath';
import * as wind from './wind';
import { CheapWind, GridWind } from './wind';
import type { Wind } from './wind';

// Local names for everything used per flake. A test runner that reaches each import through a getter (vitest's module
// runner) would otherwise keep these helpers from being inlined; in the app and in plain Node this changes nothing.
const { CATCH_DIR_MASK, CATCH_DIR_SHIFT, COUNT_MASK, COUNT_SHIFT, MAX_LOOSE, SLOT_CAUGHT, SLOT_HELD } = fmt;
const { addLoose } = common;
const { densityOf, featherAt, luck, patchNoise, patchSeedOf } = patch;
const { draw, hash4 } = rng;
const { COS_A, LIP_D, breathPower, planBlow, poseAt } = breath;
const { gauss } = det;
const { SHELTER_CELL, dirBin } = shelter;
const { CF_USTAR, SURFACES, flakeKind, glueHold, holdOf } = surfaces;
const { BLOCK_MM, LAYER_MM } = wind;

const G_MM = 9.81e-3;
/** How much the wall shear flickers (share of u*, at turbulence 1). PUBLISHED order: tau_w rms is about 0.4 of its mean. */
const BURST = 0.3;
/** Memory of the turbulent pushes on a flying flake (ms). ESTIMATE. */
const T_L = 12;
/** A flake on the thin rim of a glue line is held by this share of the hold in the middle of it. ESTIMATE. */
const RIM_HOLD = 0.95;
/** No glued flake lets go below this friction velocity (m/s). (Only Hard tears glitter off glue at all: `strips`.) */
const GLUE_FLOOR = 0.4;
/** Take-off speed of a flake that the wind tips over or picks up again, as a share of the friction velocity: from, and the span above that. ESTIMATE. */
const HOP_LO = 0.4;
const HOP_SPAN = 1.1;
/** A flake that flies lower than this over wet glue touches it (mm): the wet line is about this high, and a flake tumbles. ESTIMATE. */
const GLUE_REACH = 0.8;
/** How much finer the second pattern of weak glue is than the pour's patches, and the hold a glued flake keeps when nothing held lies before it. ESTIMATES. */
const WEAK_FINE = 3.3;
const WEAK_COARSE = 0.3;
const OPEN_HOLD = 0.75;
/** The hopping layer (mm): below this a flake counts as travelling along the sheet. */
const HOP_LAYER = 4;
/** At most this many flakes fly as one. */
const PARCEL = 12;
const AIR = 0;
const SLIDE = 1;

export interface Blow2Opts {
  wind?: 'grid' | 'cheap';
  /** Wind cell (mm) and time step (ms); defaults 2 mm and 4 ms (grid at 1 mm: 2 ms). */
  cw?: number;
  dtMs?: number;
  /** Called every `frameMs` of simulated time (films). */
  onFrame?: (sim: Blow2) => void;
  frameMs?: number;
  /** Keep a list of the slots whose value changed (dirty: lattice index, slot, ...), for whoever shows the run as it goes. */
  track?: boolean;
}

export interface Blow2Stats {
  looseAtStart: number;
  offCard: number;
  exits: { top: number; left: number; right: number; bottom: number };
  /** Flakes that let go of the surface, that were knocked loose by another, torn off glue, stuck in glue, came to rest. */
  letGo: number;
  knocked: number;
  stripped: number;
  stuck: number;
  rested: number;
  dropped: number;
  /** Flake sub-steps, wind steps, cell scans (cost figures), simulated time. */
  flakeSteps: number;
  windSteps: number;
  scans: number;
  simMs: number;
  /** Most flakes in the air at once. */
  peakMoving: number;
}

export class Blow2 {
  readonly deposit: Deposit;
  readonly plan: BlowPlan;
  readonly wind: Wind;
  readonly shelter: Shelter;
  readonly stats: Blow2Stats = { looseAtStart: 0, offCard: 0, exits: { top: 0, left: 0, right: 0, bottom: 0 }, letGo: 0, knocked: 0, stripped: 0, stuck: 0, rested: 0, dropped: 0, flakeSteps: 0, windSteps: 0, scans: 0, simMs: 0, peakMoving: 0 };
  done = false;
  tMs = 0;
  /** Moving flakes (the first `n` entries). */
  n = 0;
  px = new Float32Array(1024);
  py = new Float32Array(1024);
  pz = new Float32Array(1024);
  vx = new Float32Array(1024);
  vy = new Float32Array(1024);
  private vz = new Float32Array(1024);
  private tw = new Float32Array(1024 * 3);
  /** The flake's own hash: the same number for as long as it moves (a name for whoever draws it). */
  fh = new Uint32Array(1024);
  private fk = new Uint16Array(1024);
  fl = new Uint8Array(1024);
  /** 0 in the air, 1 sliding on the surface. */
  st = new Uint8Array(1024);
  /** With opts.track: (lattice index, slot) pairs changed since the list was last emptied. */
  dirty: number[] = [];
  /** With `opts.track`: flakes that left the card since the list was last emptied (x, y, z, vx, vy, lattice index + 4096 x how many it stood for). */
  gone: number[] = [];
  private readonly track: boolean;
  /** Per lattice, per slot: the hold of the top loose flake (0 = not worked out) and how it lets go. */
  private readonly thr: Float32Array[];
  private readonly thrMode: Uint8Array[];
  /** Slots whose flake this blow tore off the glue: the flake took the skin of the glue with it, nothing sticks there again in this blow. */
  private readonly torn: Uint8Array[];
  /** The hold of the glued flake at each slot, before the wind's side counts (0 = not worked out yet); Hard only. */
  private readonly heldHold: Float32Array[];
  /** A stronger breath comes from a better hand, whose glitter was also pressed in better: the hold of glued glitter follows it (TUNED so that a Hard blow tears about the same share at every level). */
  private readonly holdScale: number;
  /** Field cells at the rim of wet glue (thin film: a flake there is only half in it), and cells damp with spit. */
  private readonly rim: Uint8Array;
  private readonly damp: Uint8Array | null;
  private hmode = 0;
  private readonly ustCap: number;
  private readonly strips: boolean;
  private exitWeight = 1;
  private born = new Float32Array(1024);
  /** How many flakes this one stands for: the flakes of one slot that let go in the same moment fly as one. */
  wt = new Uint8Array(1024);

  private readonly dt: number;
  private readonly kinds: FlakeKind[];
  private readonly patchSeeds: number[];
  private readonly patchiness: number;
  /** Per lattice, per card cell: the thinning of the glue near its rim, worked out when a flake first lands there (-1: not yet). */
  private readonly rims: (Float32Array | null)[];
  private readonly dry: number;
  private readonly seed: number;
  private readonly dirIdx: number;
  /** Per wind cell: resting loose flakes, a lower bound of their holds, the same for held flakes, the direction bin of the last scan. */
  private readonly rest: Int32Array;
  private readonly minThr: Float32Array;
  private readonly minHeld: Float32Array;
  private readonly bin: Uint8Array;
  private stepIdx = 0;
  private nextFrame = 0;
  private readonly endMs: number;

  // (plain fields, not parameter properties: tests/glitter/*.mjs load this file with Node's type stripping)
  readonly card: Card2;
  readonly params: Blow2Params;
  readonly opts: Blow2Opts;

  constructor(deposit: Deposit, card: Card2, params: Blow2Params, opts: Blow2Opts = {}) {
    this.card = card;
    this.params = params;
    this.opts = opts;
    this.deposit = deposit;
    this.plan = planBlow(card.wMm, card.hMm, params);
    const kindOfWind = opts.wind ?? 'grid';
    const cw = opts.cw ?? 2;
    this.dt = opts.dtMs ?? (cw <= 1 ? 2 : 4);
    this.wind = kindOfWind === 'grid' ? new GridWind(card, this.plan, { cw }) : new CheapWind(card, this.plan, { cw });
    // the grid flow resolves part of the wake of tall things itself: the sub-grid shelter is weakened for those
    this.shelter = new Shelter(card, kindOfWind === 'grid' ? (h) => Math.max(0.4, 1 - (0.5 * h) / BLOCK_MM) : () => 1);
    this.kinds = deposit.lattices.map((l) => flakeKind(l.pitchMm));
    this.patchSeeds = deposit.lattices.map((l) => patchSeedOf(l.key));
    this.patchiness = glitterSkillEffects(params.skill).patchiness;
    this.rims = deposit.lattices.map(() => null);
    this.dry = Math.max(0, Math.min(1, params.dryAir ?? 0.6));
    this.seed = params.seed >>> 0;
    this.dirIdx = (normBlowDir(params.dirDeg ?? 0) / 45) & 7;
    this.track = !!opts.track;
    this.strips = params.strength === 'hard';
    this.ustCap = CF_USTAR * 1.5 * this.plan.u0 * ((6.2 * LIP_D) / this.plan.dist) * 0.6 * COS_A;
    this.thr = deposit.lattices.map((l) => new Float32Array(l.w * l.h));
    this.thrMode = deposit.lattices.map((l) => new Uint8Array(l.w * l.h));
    this.torn = deposit.lattices.map((l) => new Uint8Array(this.strips ? l.w * l.h : 0));
    this.heldHold = deposit.lattices.map((l) => new Float32Array(this.strips ? l.w * l.h : 0));
    this.holdScale = breathPower(params.skill) * (params.skill < 0.5 ? 1 - 0.4 * (0.5 - params.skill) : 1 - 0.3 * (params.skill - 0.5));
    this.rim = new Uint8Array(card.fw * card.fh);
    for (let j = 0; j < card.fh; j++) {
      for (let i = 0; i < card.fw; i++) {
        const q = j * card.fw + i;
        if (!card.grab[q]) continue;
        const l = i >= 2 ? card.grab[q - 2] : 0;
        const r = i < card.fw - 2 ? card.grab[q + 2] : 0;
        const u = j >= 2 ? card.grab[q - 2 * card.fw] : 0;
        const d = j < card.fh - 2 ? card.grab[q + 2 * card.fw] : 0;
        if (!l || !r || !u || !d) this.rim[q] = 1;
      }
    }
    let damp: Uint8Array | null = null;
    for (const s of this.plan.spit) {
      damp ??= new Uint8Array(card.fw * card.fh);
      const i0 = Math.max(0, Math.floor((s.x - s.r) / card.cell));
      const i1 = Math.min(card.fw - 1, Math.floor((s.x + s.r) / card.cell));
      const j0 = Math.max(0, Math.floor((s.y - s.r) / card.cell));
      const j1 = Math.min(card.fh - 1, Math.floor((s.y + s.r) / card.cell));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const dx = (i + 0.5) * card.cell - s.x;
          const dy = (j + 0.5) * card.cell - s.y;
          if (dx * dx + dy * dy <= s.r * s.r) damp[j * card.fw + i] = 1;
        }
      }
    }
    this.damp = damp;
    const w = this.wind;
    this.rest = new Int32Array(w.nx * w.ny);
    this.minThr = new Float32Array(w.nx * w.ny).fill(Infinity);
    this.minHeld = new Float32Array(w.nx * w.ny).fill(Infinity);
    this.bin = new Uint8Array(w.nx * w.ny).fill(255);
    this.endMs = this.plan.totalMs + 250;
    // flakes caught by an earlier blow are resting flakes again; count what rests where
    for (const lat of deposit.lattices) {
      const p = lat.pitchMm;
      for (let j = 0; j < lat.h; j++) {
        const cj = Math.floor(((j + 0.5) * p - w.oy) / w.cw);
        for (let i = 0; i < lat.w; i++) {
          const k = j * lat.w + i;
          let v = lat.data[k];
          if (!v) continue;
          if (v & SLOT_CAUGHT) {
            v &= ~(SLOT_CAUGHT | CATCH_DIR_MASK);
            if ((v & COUNT_MASK) >> COUNT_SHIFT < MAX_LOOSE) v += 1 << COUNT_SHIFT;
            lat.data[k] = v;
          }
          const c = cj * w.nx + Math.floor(((i + 0.5) * p - w.ox) / w.cw);
          const cnt = (v & COUNT_MASK) >> COUNT_SHIFT;
          if (cnt) {
            this.rest[c] += cnt;
            // (below the weakest hold a flake can have: the cell is first looked at when real wind reaches it)
            this.minThr[c] = 0.12;
            this.stats.looseAtStart += cnt;
          }
          if (v & SLOT_HELD) this.minHeld[c] = 0.4;
        }
      }
    }
  }

  /** Runs to the end. */
  run(): this {
    while (!this.step()) {
      /* until done */
    }
    return this;
  }

  pose(): Pose | null {
    return poseAt(this.plan, this.tMs);
  }

  /** One time step. Returns true when the blow is over. */
  step(): boolean {
    if (this.done) return true;
    const dt = this.dt;
    if (this.opts.onFrame && this.tMs >= this.nextFrame) {
      this.opts.onFrame(this);
      this.nextFrame += this.opts.frameMs ?? 33;
    }
    this.wind.advance(this.tMs, dt);
    this.stats.windSteps++;
    this.letGo();
    // move: new flakes made during the loop (knocked loose) are appended and get their turn in this same step
    for (let k = 0; k < this.n; ) {
      if (this.move(k, dt)) this.remove(k);
      else k++;
    }
    if (this.n > this.stats.peakMoving) this.stats.peakMoving = this.n;
    this.tMs += dt;
    this.stepIdx++;
    if (this.tMs >= this.endMs && (this.n === 0 || this.tMs >= this.endMs + 400)) this.finish();
    return this.done;
  }

  private finish(): void {
    // whatever still moves comes down where it is
    for (let k = 0; k < this.n; k++) this.settle(k, this.px[k], this.py[k]);
    this.n = 0;
    this.markCaught();
    this.deposit.offCard += this.stats.offCard;
    this.stats.simMs = this.tMs;
    this.done = true;
    this.opts.onFrame?.(this);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // letting go
  // ---------------------------------------------------------------------------------------------------------------

  private letGo(): void {
    const w = this.wind;
    const { nx, ny, ux, uy } = w;
    const turb = this.plan.turb;
    const flat = this.shelter.flat;
    for (let cj = 0; cj < ny; cj++) {
      for (let ci = 0; ci < nx; ci++) {
        const c = cj * nx + ci;
        const lo = this.rest[c] > 0 ? this.minThr[c] : Infinity;
        const loH = this.minHeld[c];
        if (lo === Infinity && loH === Infinity) continue;
        const sp2 = ux[c] * ux[c] + uy[c] * uy[c];
        if (sp2 < 1e-4) continue;
        let ust = CF_USTAR * Math.sqrt(sp2);
        // (air squeezed past something tall is at most half as fast again as the jet's core: the cheap wind overdoes it there)
        if (ust > this.ustCap) ust = this.ustCap;
        if (ust * 1.9 < lo && ust * 1.9 < loH) continue;
        // (a sweep is at most two and a half times the usual flicker: the strongest gust of a blow is bounded)
        ust *= Math.max(0.3, 1 + BURST * turb * Math.min(2.5, gauss(hash4(this.seed, c, this.stepIdx, 0xb5), 0)));
        const b = flat ? 0 : dirBin(ux[c], uy[c]);
        // the stored bound is for the direction of the last scan: a wind from another side must look again
        const again = !flat && b !== this.bin[c];
        if (!again && ust <= lo && ust <= loH) continue;
        this.scan(c, ci, cj, ust, b, ux[c], uy[c]);
      }
    }
  }

  /** Looks at every slot of one wind cell: flakes whose hold is below the wind let go; the cell's bounds are renewed. */
  private scan(c: number, ci: number, cj: number, ust: number, b: number, wx: number, wy: number): void {
    this.stats.scans++;
    const w = this.wind;
    const card = this.card;
    const x0 = ci * w.cw + w.ox;
    const y0 = cj * w.cw + w.oy;
    const sh = this.shelter;
    const smap = !sh.flat;
    let lo = Infinity;
    let loH = Infinity;
    let resting = 0;
    for (let li = 0; li < this.deposit.lattices.length; li++) {
      const lat = this.deposit.lattices[li];
      const p = lat.pitchMm;
      const fk = this.kinds[li];
      const thr = this.thr[li];
      const thrMode = this.thrMode[li];
      const i0 = Math.max(0, Math.ceil(x0 / p - 0.5));
      const i1 = Math.min(lat.w - 1, Math.ceil((x0 + w.cw) / p - 0.5) - 1);
      const j0 = Math.max(0, Math.ceil(y0 / p - 0.5));
      const j1 = Math.min(lat.h - 1, Math.ceil((y0 + w.cw) / p - 0.5) - 1);
      let sW = 0;
      let sH = 0;
      let sX = 0;
      let sY = 0;
      let sFc = 0;
      let aW = 0;
      let aH = 0;
      let aX = 0;
      let aY = 0;
      let aFc = 0;
      let aF = 1;
      let aUp = 0;
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const k = j * lat.w + i;
          let v = lat.data[k];
          if (!v) continue;
          const x = (i + 0.5) * p;
          const y = (j + 0.5) * p;
          let f = 1;
          if (smap) {
            f = sh.at(b, Math.min(sh.sh - 1, Math.floor(y / SHELTER_CELL)) * sh.sw + Math.min(sh.sw - 1, Math.floor(x / SHELTER_CELL))) / 100;
            if (f < 0) f = -f;
          }
          const ue = ust * f;
          const fc = Math.min(card.fh - 1, Math.floor(y / card.cell)) * card.fw + Math.min(card.fw - 1, Math.floor(x / card.cell));
          let cnt = (v & COUNT_MASK) >> COUNT_SHIFT;
          let went = 0;
          let wentMode = 1;
          while (cnt > 0) {
            let hu = thr[k];
            if (hu === 0) {
              hu = this.hold(fc, fk, hash4(this.seed ^ 0x51f7, k, li, cnt - 1), cnt - 1);
              thr[k] = hu;
              thrMode[k] = this.hmode;
            }
            if (ue <= hu) {
              const bound = f > 1e-3 ? hu / f : Infinity;
              if (bound < lo) lo = bound;
              break;
            }
            const mode = thrMode[k];
            cnt--;
            v -= 1 << COUNT_SHIFT;
            lat.data[k] = v;
            thr[k] = 0;
            this.rest[c]--;
            this.stats.letGo++;
            if (went === 0 || mode < wentMode) wentMode = mode;
            went++;
          }
          if (went > 0) {
            // flakes that go in the same moment from the same few millimetres go together, up to PARCEL of them as one
            // (a heap leaves in tongues, not flake by flake); the first of them says where from and how
            this.touch(li, k);
            const fh = hash4(this.seed ^ 0x9d21, k, this.stepIdx, li * 8 + cnt);
            if (wentMode === 1) {
              if (sW === 0) {
                sH = fh;
                sX = (i + draw(fh, 20)) * p;
                sY = (j + draw(fh, 21)) * p;
                sFc = fc;
              }
              sW += went;
              if (sW >= PARCEL) {
                this.spawn(li, sH, sX, sY, card.h[sFc], 0, 0, 0, SLIDE, sW);
                sW = 0;
              }
            } else {
              if (aW === 0) {
                aH = fh;
                aX = (i + draw(fh, 20)) * p;
                aY = (j + draw(fh, 21)) * p;
                aFc = fc;
                aF = f;
                // a tilted flake is tipped over and tumbles off in low hops (about u*: most stay within a few millimetres of the
                // sheet, gusts carry some higher); a flat one that lifts at the front edge only flips over
                aUp = wentMode === 0 ? (HOP_LO + HOP_SPAN * draw(fh, 22)) * ue : (0.3 + 0.5 * draw(fh, 22)) * ue;
              }
              aW += went;
              if (aW >= PARCEL) {
                this.spawn(li, aH, aX, aY, card.h[aFc] + 0.05, 0.3 * wx * aF, 0.3 * wy * aF, aUp, AIR, aW);
                aW = 0;
              }
            }
          }
          resting += cnt;
          if (this.strips && v & SLOT_HELD) {
            // (only a hard blow takes glitter off glue: the rule of the program, whatever a gust does)
            // the glue is weak in small spots (mostly a fine pattern, a little the pour's own large patches); the place
            // decides, so it is worked out once
            const hb = this.heldHold[li];
            let h0 = hb[k];
            if (h0 === 0) {
              const ps = (this.patchSeeds[li] ^ 0x7a3f19c5) >>> 0;
              const lk = WEAK_COARSE * luck(patchNoise(ps, x, y)) + (1 - WEAK_COARSE) * luck(patchNoise((ps ^ 0x3c6ef372) >>> 0, x * WEAK_FINE, y * WEAK_FINE));
              h0 = glueHold(hash4(this.seed ^ 0x77aa, k, li, 3), lk) * this.holdScale * (this.rim[fc] ? RIM_HOLD : 1);
              hb[k] = h0;
            }
            // the flake at the side the breath comes from, with no held flake in the two places before it, takes the wind
            // on its edge
            const along = Math.abs(wx) >= Math.abs(wy);
            const di = along ? (wx > 0 ? -1 : 1) : 0;
            const dj = along ? 0 : wy > 0 ? -1 : 1;
            let open = true;
            for (let q = 1; q <= 2 && open; q++) {
              const ui = i + di * q;
              const uj = j + dj * q;
              if (ui >= 0 && uj >= 0 && ui < lat.w && uj < lat.h && lat.data[uj * lat.w + ui] & SLOT_HELD) open = false;
            }
            const hg = Math.max(GLUE_FLOOR, h0 * (open ? OPEN_HOLD : 1));
            if (ue > hg) {
              lat.data[k] = v & ~SLOT_HELD;
              this.torn[li][k] = 1;
              this.touch(li, k);
              this.stats.stripped++;
              const fh = hash4(this.seed ^ 0x9d22, k, this.stepIdx, li);
              this.spawn(li, fh, x, y, card.h[fc] + 0.05, 0.3 * wx, 0.3 * wy, (0.5 + draw(fh, 22)) * ue, AIR);
            } else if (f > 1e-3 && hg / f < loH) loH = hg / f;
          }
        }
      }
      if (sW > 0) this.spawn(li, sH, sX, sY, card.h[sFc], 0, 0, 0, SLIDE, sW);
      if (aW > 0) this.spawn(li, aH, aX, aY, card.h[aFc] + 0.05, 0.3 * wx * aF, 0.3 * wy * aF, aUp, AIR, aW);
    }
    this.rest[c] = resting;
    this.minThr[c] = lo;
    this.minHeld[c] = loH;
    this.bin[c] = b;
  }

  /** The hold of a loose flake at field cell fc (surfaces.ts), six times that where spit made the paper damp. Sets hmode. */
  private hold(fc: number, fk: FlakeKind, h: number, layer: number): number {
    const o = holdOf(SURFACES[this.card.surf[fc]], fk, h, layer, this.dry);
    this.hmode = o.mode;
    return this.damp && this.damp[fc] ? o.ust * 6 : o.ust;
  }

  private touch(li: number, k: number): void {
    this.thr[li][k] = 0;
    if (this.track) this.dirty.push(li, k);
  }

  private spawn(li: number, fh: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, state: number, weight = 1): void {
    if (this.n >= this.px.length) this.grow();
    const k = this.n++;
    this.px[k] = x;
    this.py[k] = y;
    this.pz[k] = z;
    this.vx[k] = vx;
    this.vy[k] = vy;
    this.vz[k] = vz;
    this.tw[k * 3] = this.tw[k * 3 + 1] = this.tw[k * 3 + 2] = 0;
    this.fh[k] = fh;
    this.fk[k] = 30;
    this.fl[k] = li;
    this.st[k] = state;
    this.born[k] = this.tMs;
    this.wt[k] = weight;
  }

  private grow(): void {
    const g = <T extends Float32Array | Uint32Array | Uint16Array | Uint8Array>(a: T, per = 1): T => {
      const b = new (a.constructor as new (n: number) => T)(a.length * 2);
      b.set(a.subarray(0, this.n * per));
      return b;
    };
    this.px = g(this.px);
    this.py = g(this.py);
    this.pz = g(this.pz);
    this.vx = g(this.vx);
    this.vy = g(this.vy);
    this.vz = g(this.vz);
    this.tw = g(this.tw, 3);
    this.fh = g(this.fh);
    this.fk = g(this.fk);
    this.fl = g(this.fl);
    this.st = g(this.st);
    this.born = g(this.born);
    this.wt = g(this.wt);
  }

  private remove(k: number): void {
    const m = --this.n;
    if (k === m) return;
    this.px[k] = this.px[m];
    this.py[k] = this.py[m];
    this.pz[k] = this.pz[m];
    this.vx[k] = this.vx[m];
    this.vy[k] = this.vy[m];
    this.vz[k] = this.vz[m];
    this.tw[k * 3] = this.tw[m * 3];
    this.tw[k * 3 + 1] = this.tw[m * 3 + 1];
    this.tw[k * 3 + 2] = this.tw[m * 3 + 2];
    this.fh[k] = this.fh[m];
    this.fk[k] = this.fk[m];
    this.fl[k] = this.fl[m];
    this.st[k] = this.st[m];
    this.born[k] = this.born[m];
    this.wt[k] = this.wt[m];
  }

  // ---------------------------------------------------------------------------------------------------------------
  // flight
  // ---------------------------------------------------------------------------------------------------------------

  /** The next random number of flake k. */
  private r(k: number): number {
    return draw(this.fh[k], this.fk[k]++);
  }

  /** Height of the card's surface at (x, y), 0 off the card. */
  groundAt(x: number, y: number): number {
    const c = this.card;
    return x < 0 || y < 0 || x >= c.wMm || y >= c.hMm ? 0 : c.h[Math.floor(y / c.cell) * c.fw + Math.floor(x / c.cell)];
  }

  private exit(x: number, y: number, z: number, vx: number, vy: number, li: number): void {
    if (this.track) this.gone.push(x, y, z, vx, vy, li + 4096 * this.exitWeight);
    const c = this.card;
    const s = this.stats;
    const n = this.exitWeight;
    s.offCard += n;
    // by the edge it is furthest beyond
    const dl = -x;
    const dr = x - c.wMm;
    const dtp = -y;
    const db = y - c.hMm;
    const m = Math.max(dl, dr, dtp, db);
    if (m === dtp) s.exits.top += n;
    else if (m === db) s.exits.bottom += n;
    else if (m === dl) s.exits.left += n;
    else s.exits.right += n;
  }

  /** The flake comes to rest at (x, y): one more loose flake in its slot. */
  private settle(k: number, x: number, y: number): void {
    const lat = this.deposit.lattices[this.fl[k]];
    const p = lat.pitchMm;
    const i = Math.min(lat.w - 1, Math.max(0, Math.floor(x / p)));
    const j = Math.min(lat.h - 1, Math.max(0, Math.floor(y / p)));
    const w = this.wind;
    const many = this.wt[k];
    // flakes that flew together come down beside each other, not on one spot
    const spread = many > 1 ? 0.8 * Math.sqrt(many) : 0;
    for (let q = 0; q < many; q++) {
      const hq = q === 0 ? this.fh[k] : hash4(this.fh[k], q, 0x5e, 0);
      let iq = i;
      let jq = j;
      if (q > 0) {
        iq = Math.min(lat.w - 1, Math.max(0, Math.floor((x + (draw(hq, 1) - 0.5) * spread) / p)));
        jq = Math.min(lat.h - 1, Math.max(0, Math.floor((y + (draw(hq, 2) - 0.5) * spread) / p)));
      }
      const at = addLoose(lat, null, iq, jq, hq);
      if (at < 0) {
        this.stats.dropped++;
        continue;
      }
      this.stats.rested++;
      this.touch(this.fl[k], at);
      const ai = at % lat.w;
      const aj = (at - ai) / lat.w;
      const c = Math.floor(((aj + 0.5) * p - w.oy) / w.cw) * w.nx + Math.floor(((ai + 0.5) * p - w.ox) / w.cw);
      this.rest[c]++;
      // (a cheap, safe bound: the cell is looked at again when the wind there next exceeds the weakest hold a flake can have)
      if (this.minThr[c] > 0.12) this.minThr[c] = 0.12;
    }
  }

  /** Moves flake k over dt. Returns true when it is gone (rested, stuck, off the card). */
  private move(k: number, dt: number): boolean {
    const card = this.card;
    const w = this.wind;
    const li = this.fl[k];
    const lat = this.deposit.lattices[li];
    const fkind = this.kinds[li];
    const sh = this.shelter;
    let x = this.px[k];
    let y = this.py[k];
    let z = this.pz[k];
    let vx = this.vx[k];
    let vy = this.vy[k];
    let vz = this.vz[k];
    let state = this.st[k];
    let left = dt;
    const inv = 1 / w.cw;
    const tau = fkind.tau;
    for (let guard = 0; left > 1e-4 && guard < 48; guard++) {
      this.stats.flakeSteps++;
      // the wind here (bilinear over the cell centres)
      let gx = (x - w.ox) * inv - 0.5;
      let gy = (y - w.oy) * inv - 0.5;
      if (gx < 0) gx = 0;
      else if (gx > w.nx - 1.001) gx = w.nx - 1.001;
      if (gy < 0) gy = 0;
      else if (gy > w.ny - 1.001) gy = w.ny - 1.001;
      const gi = gx | 0;
      const gj = gy | 0;
      const a = gx - gi;
      const b = gy - gj;
      const c0 = gj * w.nx + gi;
      const c1 = c0 + w.nx;
      const w00 = (1 - a) * (1 - b);
      const w10 = a * (1 - b);
      const w01 = (1 - a) * b;
      const w11 = a * b;
      const ax = w.ux[c0] * w00 + w.ux[c0 + 1] * w10 + w.ux[c1] * w01 + w.ux[c1 + 1] * w11;
      const ay = w.uy[c0] * w00 + w.uy[c0 + 1] * w10 + w.uy[c1] * w01 + w.uy[c1 + 1] * w11;
      const dn = w.dn[c0] * w00 + w.dn[c0 + 1] * w10 + w.dn[c1] * w01 + w.dn[c1 + 1] * w11;
      const sp = Math.sqrt(ax * ax + ay * ay);
      const ust = CF_USTAR * sp;
      const fci = Math.min(card.fw - 1, Math.floor(x / card.cell));
      const fcj = Math.min(card.fh - 1, Math.floor(y / card.cell));
      const fc = fcj * card.fw + fci;
      const hz = card.h[fc];
      // the step shelter at the surface (signed), fading out one millimetre up
      let shf = 1;
      if (!sh.flat && z - hz < 1.2 && sp > 0.02) {
        shf = sh.at(dirBin(ax, ay), Math.min(sh.sh - 1, Math.floor(y / SHELTER_CELL)) * sh.sw + Math.min(sh.sw - 1, Math.floor(x / SHELTER_CELL))) / 100;
      }
      if (state === SLIDE) {
        const ue = ust * (shf < 0 ? -shf : shf);
        const slot = Math.min(lat.h - 1, Math.floor(y / lat.pitchMm)) * lat.w + Math.min(lat.w - 1, Math.floor(x / lat.pitchMm));
        if (card.grab[fc] && this.stick(k, li, lat, slot, x, y, 0)) return true;
        const holdU = this.hold(fc, fkind, hash4(this.seed ^ 0x51f7, slot, li, 0), 0);
        const v = Math.sqrt(vx * vx + vy * vy);
        if (ue < 0.75 * holdU) {
          // friction wins: it slows down and stops
          if (v < 0.25) {
            this.settle(k, x, y);
            return true;
          }
          const cut = Math.max(0, 1 - (0.08 * left) / v);
          vx *= cut;
          vy *= cut;
        } else {
          // the surface air (about a third of the layer speed, backwards in a lee pocket) drags it along
          const kd = Math.min(1, left / (0.5 * tau));
          const push = 0.3 * shf * (1 - (0.75 * holdU) / Math.max(ue, 1e-6));
          vx += (ax * push - vx) * kd;
          vy += (ay * push - vy) * kd;
          // now and then an edge catches the wind and it hops
          if (ue > 1.3 * holdU && this.r(k) < 0.02 * left) {
            state = AIR;
            vz = (0.5 + 1.2 * this.r(k)) * ue;
            z = hz + 0.05;
            continue;
          }
        }
        const v2 = Math.sqrt(vx * vx + vy * vy);
        const ds = Math.min(left, 0.5 / Math.max(v2, 0.02));
        const nx2 = x + vx * ds;
        const ny2 = y + vy * ds;
        left -= ds;
        if (nx2 < 0 || ny2 < 0 || nx2 >= card.wMm || ny2 >= card.hMm) {
          this.exitWeight = this.wt[k];
          this.exit(nx2, ny2, z, vx, vy, li);
          return true;
        }
        const hn = card.h[Math.floor(ny2 / card.cell) * card.fw + Math.floor(nx2 / card.cell)];
        if (hn > hz + 0.06) {
          // against a step up: it stays in front of it
          this.settle(k, x, y);
          return true;
        }
        x = nx2;
        y = ny2;
        if (hn < hz - 0.06) {
          // over a step down: it tumbles off the edge into whatever air is there
          state = AIR;
          z = hz;
          vz = 0;
        } else z = hn;
        continue;
      }
      // ---- in the air ----
      const zr = z - hz;
      let prof = zr >= 1 ? (zr < 4 ? 1 : Math.max(0.25, 1 - (zr - 4) / 20)) : 0.1 + 0.9 * Math.sqrt(zr > 0 ? zr : 0);
      if (shf !== 1) prof *= shf + (1 - shf) * Math.min(1, zr / 1.2);
      const v = Math.sqrt(vx * vx + vy * vy + vz * vz);
      // (short steps only where there is something to fly into)
      const lim = zr < 3 ? (!sh.flat && sh.isNear(Math.min(sh.sh - 1, Math.floor(y / SHELTER_CELL)) * sh.sw + Math.min(sh.sw - 1, Math.floor(x / SHELTER_CELL))) ? 1 : 2.5) : 6;
      const ds = Math.max(0.2, Math.min(left, lim / Math.max(v, 0.05)));
      left -= ds;
      // turbulent pushes with a memory of T_L (a first-order random process, strength about u*)
      const keep = 1 - Math.min(1, ds / T_L);
      const kick = Math.sqrt(1 - keep * keep) * 1.2 * ust * prof;
      const h0 = this.fh[k];
      const f0 = this.fk[k];
      this.fk[k] += 9;
      const t3 = k * 3;
      const twx = (this.tw[t3] = this.tw[t3] * keep + kick * gauss(h0, f0));
      const twy = (this.tw[t3 + 1] = this.tw[t3 + 1] * keep + kick * gauss(h0, f0 + 3));
      const twz = (this.tw[t3 + 2] = this.tw[t3 + 2] * keep + kick * gauss(h0, f0 + 6));
      const kd = ds / tau;
      const den = 1 / (1 + kd);
      vx = (vx + kd * (ax * prof + twx)) * den;
      vy = (vy + kd * (ay * prof + twy)) * den;
      vz = (vz + kd * (twz - dn * Math.min(1, zr / LAYER_MM)) - G_MM * ds) * den;
      const nx2 = x + vx * ds;
      const ny2 = y + vy * ds;
      let nz = z + vz * ds;
      if (nx2 < 0 || ny2 < 0 || nx2 >= card.wMm || ny2 >= card.hMm) {
        this.exitWeight = this.wt[k];
        this.exit(nx2, ny2, nz, vx, vy, li);
        return true;
      }
      const nc = Math.floor(ny2 / card.cell) * card.fw + Math.floor(nx2 / card.cell);
      const hn = card.h[nc];
      if (nz > hn) {
        // wet glue stands proud of the paper and is sticky: a flake that skims this low over it touches it. Those that
        // hop along within a few millimetres of the sheet are a loose cloud about as deep as its height: the share of it
        // that is down at the glue touches it.
        if (nz - hn < HOP_LAYER && card.grab[nc]) {
          const slot = Math.min(lat.h - 1, Math.floor(ny2 / lat.pitchMm)) * lat.w + Math.min(lat.w - 1, Math.floor(nx2 / lat.pitchMm));
          const up = nz - hn;
          if (this.stick(k, li, lat, slot, nx2, ny2, v, up <= GLUE_REACH ? 1 : GLUE_REACH / up)) return true;
        }
        x = nx2;
        y = ny2;
        z = nz;
        continue;
      }
      if (hn > hz + 0.06 && z < hn - 0.03) {
        // it flew into the side of something: it drops in front of it
        vx *= -0.15;
        vy *= -0.15;
        if (vz > 0) vz = 0;
        nz = z + vz * ds;
        if (nz <= hz) {
          const ue = ust * (shf < 0 ? -shf : shf);
          this.vx[k] = vx;
          this.vy[k] = vy;
          this.vz[k] = vz;
          if (this.land(k, li, lat, x, y, fc, 0.3, ue)) return true;
          state = this.st[k];
          vx = this.vx[k];
          vy = this.vy[k];
          vz = this.vz[k];
          z = hz + (state === AIR ? 0.02 : 0);
        } else z = nz;
        continue;
      }
      // it comes down on the surface at (nx2, ny2)
      x = nx2;
      y = ny2;
      const ue = ust * (shf < 0 ? -shf : shf);
      this.vx[k] = vx;
      this.vy[k] = vy;
      this.vz[k] = vz;
      if (this.land(k, li, lat, x, y, nc, Math.sqrt(vx * vx + vy * vy + vz * vz), ue)) return true;
      state = this.st[k];
      vx = this.vx[k];
      vy = this.vy[k];
      vz = this.vz[k];
      z = hn + (state === AIR ? 0.02 : 0);
    }
    // safety: nothing flies for ever
    if (this.tMs - this.born[k] > 2500) {
      this.settle(k, x, y);
      return true;
    }
    this.px[k] = x;
    this.py[k] = y;
    this.pz[k] = z;
    this.vx[k] = vx;
    this.vy[k] = vy;
    this.vz[k] = vz;
    this.st[k] = state;
    return false;
  }

  /**
   * Wet glue under flake k (or the several that fly as one): whatever touches bare wet glue nearly always stays (the
   * glue's grab, 0.85 to 0.95 for wet glues, a little less for a fast hit), each on a spot of its own; a spot that is
   * covered holds no second flake, so the rest go on over the glitter that is there. Bare patches of a careless glue
   * line stay bare. Returns true when all of them stuck.
   */
  private stick(k: number, li: number, lat: Lattice, slot: number, x: number, y: number, speed: number, share = 1): boolean {
    const card = this.card;
    const pm = lat.pitchMm;
    const many = this.wt[k];
    const spread = many > 1 ? 0.8 * Math.sqrt(many) : 0;
    const fast = share / (1 + (speed * speed) / 50);
    let stuck = 0;
    for (let q = 0; q < many; q++) {
      let s = slot;
      let sx = x;
      let sy = y;
      if (q > 0) {
        // (those that came together touch down beside each other)
        const hq = hash4(this.fh[k], q, 0x57c, this.fk[k]);
        sx = Math.min(card.wMm - 1e-3, Math.max(0, x + (draw(hq, 1) - 0.5) * spread));
        sy = Math.min(card.hMm - 1e-3, Math.max(0, y + (draw(hq, 2) - 0.5) * spread));
        s = Math.min(lat.h - 1, Math.floor(sy / pm)) * lat.w + Math.min(lat.w - 1, Math.floor(sx / pm));
      }
      if (lat.data[s] & SLOT_HELD) continue;
      if (this.strips && this.torn[li][s]) continue;
      // (glue is asked for at the slot's own middle: a held flake must lie on glue, also a coarse flake at the edge of it)
      const si = s % lat.w;
      const gc = Math.min(card.fh - 1, Math.floor((((s - si) / lat.w + 0.5) * pm) / card.cell)) * card.fw + Math.min(card.fw - 1, Math.floor(((si + 0.5) * pm) / card.cell));
      const g = card.grab[gc] / 255;
      if (g <= 0) continue;
      let p = g * fast;
      // (and glue never ends on a clean line: near its rim it grabs less, unevenly, as under a pour)
      if (this.patchiness > 0) p *= densityOf(patchNoise(this.patchSeeds[li], sx, sy), this.patchiness) * this.rimAt(li, gc);
      if (this.r(k) >= p) continue;
      lat.data[s] |= SLOT_HELD;
      if (this.track) this.dirty.push(li, s);
      this.stats.stuck++;
      stuck++;
      const w = this.wind;
      const c = Math.min(w.ny - 1, Math.max(0, Math.floor((sy - w.oy) / w.cw))) * w.nx + Math.min(w.nx - 1, Math.max(0, Math.floor((sx - w.ox) / w.cw)));
      if (this.minHeld[c] > 0.4) this.minHeld[c] = 0.4;
    }
    if (stuck >= many) return true;
    this.wt[k] = many - stuck;
    return false;
  }
  /** The share of the glue's grab left near its rim at card cell c of lattice li (the pour's featherGlueEdges). */
  private rimAt(li: number, c: number): number {
    const card = this.card;
    let m = this.rims[li];
    if (!m) m = this.rims[li] = new Float32Array(card.fw * card.fh).fill(-1);
    let v = m[c];
    if (v < 0) {
      const i = c % card.fw;
      v = m[c] = featherAt(this.patchSeeds[li], card.grab, card.fw, card.fh, card.cell, (i + 0.5) * card.cell, ((c - i) / card.fw + 0.5) * card.cell);
    }
    return v;
  }
  /**
   * Flake k touches the surface at (x, y) with `speed`; `ue` is the surface friction velocity there. Returns true when the
   * flake is gone (stuck or at rest); otherwise its state and velocity (this.st, this.vx..) say how it goes on.
   */
  private land(k: number, li: number, lat: Lattice, x: number, y: number, fc: number, speed: number, ue: number): boolean {
    const card = this.card;
    const p = lat.pitchMm;
    const si = Math.min(lat.w - 1, Math.floor(x / p));
    const sj = Math.min(lat.h - 1, Math.floor(y / p));
    const slot = sj * lat.w + si;
    if (card.grab[fc] && this.stick(k, li, lat, slot, x, y, speed)) return true;
    const s = SURFACES[card.surf[fc]];
    const v = lat.data[slot];
    const cnt = (v & COUNT_MASK) >> COUNT_SHIFT;
    // it lands on another flake: a hard hit knocks that one loose (the splash of wind-blown sand)
    if (cnt > 0 && speed > 0.5 && this.r(k) < Math.min(0.7, speed / 4)) {
      lat.data[slot] = v - (1 << COUNT_SHIFT);
      this.touch(li, slot);
      const w = this.wind;
      const c = Math.floor(((sj + 0.5) * p - w.oy) / w.cw) * w.nx + Math.floor(((si + 0.5) * p - w.ox) / w.cw);
      this.rest[c]--;
      this.stats.knocked++;
      const fh = hash4(this.fh[k], slot, this.fk[k], 0x6b);
      this.spawn(li, fh, x, y, card.h[fc] + 0.05, 0.2 * this.vx[k], 0.2 * this.vy[k], 0.25 * speed, AIR);
    }
    const vn = -this.vz[k];
    const up = vn * s.bounce * (0.6 + 0.8 * this.r(k));
    if (up > 0.12) {
      this.vz[k] = up;
      this.vx[k] *= 0.6;
      this.vy[k] *= 0.6;
      this.st[k] = AIR;
      return false;
    }
    const hu = this.hold(fc, this.kinds[li], hash4(this.seed ^ 0x51f7, slot, li, cnt), cnt);
    const hmode = this.hmode;
    if (ue < 0.8 * hu) {
      this.settle(k, x, y);
      return true;
    }
    if (cnt === 0 && hmode === 1) {
      this.st[k] = SLIDE;
      this.vx[k] *= 0.5;
      this.vy[k] *= 0.5;
      this.vz[k] = 0;
      return false;
    }
    // the wind takes it straight up again: saltation
    this.vz[k] = (HOP_LO + HOP_SPAN * this.r(k)) * ue;
    this.vx[k] *= 0.5;
    this.vy[k] *= 0.5;
    this.st[k] = AIR;
    return false;
  }

  /** At the end: one loose flake that rests against a step (within a flake's width of something higher) is marked caught. */
  private markCaught(): void {
    const card = this.card;
    if (card.hMax < 0.045) return;
    const hAt = (x: number, y: number): number => (x < 0 || y < 0 || x >= card.wMm || y >= card.hMm ? 0 : card.h[Math.floor(y / card.cell) * card.fw + Math.floor(x / card.cell)]);
    for (const lat of this.deposit.lattices) {
      const p = lat.pitchMm;
      const r = Math.max(p, 0.3);
      for (let j = 0; j < lat.h; j++) {
        for (let i = 0; i < lat.w; i++) {
          const k = j * lat.w + i;
          const v = lat.data[k];
          if (!(v & COUNT_MASK) || v & SLOT_CAUGHT) continue;
          const x = (i + 0.5) * p;
          const y = (j + 0.5) * p;
          const z = hAt(x, y) + 0.045;
          if (hAt(x + r, y) > z || hAt(x - r, y) > z || hAt(x, y + r) > z || hAt(x, y - r) > z) {
            lat.data[k] = (v - (1 << COUNT_SHIFT)) | SLOT_CAUGHT | (this.dirIdx << CATCH_DIR_SHIFT);
          }
        }
      }
    }
  }
}

/** Flakes on the card by surface: [loose + caught, held] per surface index (for the retention table). */
export function countBySurface(d: Deposit, card: Card2): { loose: Int32Array; held: Int32Array } {
  const loose = new Int32Array(SURFACES.length);
  const held = new Int32Array(SURFACES.length);
  for (const lat of d.lattices) {
    const p = lat.pitchMm;
    for (let j = 0; j < lat.h; j++) {
      for (let i = 0; i < lat.w; i++) {
        const v = lat.data[j * lat.w + i];
        if (!v) continue;
        const fc = Math.min(card.fh - 1, Math.floor(((j + 0.5) * p) / card.cell)) * card.fw + Math.min(card.fw - 1, Math.floor(((i + 0.5) * p) / card.cell));
        const s = card.surf[fc];
        loose[s] += ((v & COUNT_MASK) >> COUNT_SHIFT) + ((v >> 1) & 1);
        held[s] += v & SLOT_HELD;
      }
    }
  }
  return { loose, held };
}
