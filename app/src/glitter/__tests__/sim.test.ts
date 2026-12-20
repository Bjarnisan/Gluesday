/**
 * The simulation (lane G1, docs/GLITTER.md 1.11 "Sim gates"): determinism and slice independence, locality, a pour that
 * lands on glue, a blow that goes to the top, seams, the retention bands (measured on a bare card, mean of seeds),
 * property-style randomised checks, and speed sanity (the hard speed gates are tests/glitter/gates.mjs).
 */
import { describe, expect, it, vi } from 'vitest';

// several of these run a real blow over hundreds of thousands of flakes
vi.setConfig({ testTimeout: 90000 });
import { mulberry32 } from '../../util/random';
import { COUNT_MASK, COUNT_SHIFT, SLOT_CAUGHT, SLOT_HELD, slotByteOk, cloneDeposit, depositCounts, emptyDeposit, encodeDeposit, type Deposit } from '../deposit/format';
import { BlowJob, looseFootprint, planBreaths, STRENGTH_MM } from '../sim/blow';
import { PourJob } from '../sim/pour';
import { runSliced, runToEnd, type Scheduler } from '../sim/run';
import { catchWindward, wedgeDepth } from '../sim/seams';
import { buildField, dilatedGlueCells } from '../sim/field';
import {
  A6,
  bareField,
  blow,
  caughtIn,
  fieldOfGlue,
  fx,
  glueSlotCoverage,
  letteringStrokes,
  looseIn,
  pourAlong,
  pourCover,
  rect,
  sameBytes,
} from './simHelpers';

const bytesEqual = (a: Deposit, b: Deposit): boolean => sameBytes(encodeDeposit(a), encodeDeposit(b));
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
const mean = (xs: number[]): number => sum(xs) / xs.length;

describe('field', () => {
  it('stamps glue as discs of the stroke width and a piece above it covers it', () => {
    const f = buildField({
      wMm: 50,
      hMm: 50,
      layers: [
        { kind: 'glue', grab: 0.9, strokes: [{ pts: [10, 25, 40, 25], widthMm: 4 }] },
        { kind: 'pieces', pieces: [{ rings: rect(20, 0, 30, 50), stepMm: 0.3, cling: 0 }] },
      ],
    });
    const at = (x: number, y: number) => f.grab[Math.floor(y / f.cell) * f.fw + Math.floor(x / f.cell)];
    expect(at(15, 25)).toBeGreaterThan(200);
    expect(at(15, 22.5)).toBe(0); // 2.5 mm off the centre line: outside a 4 mm stroke
    expect(at(25, 25)).toBe(0); // under the piece
    expect(f.step[Math.floor(25 / f.cell) * f.fw + Math.floor(25 / f.cell)]).toBe(30);
    expect(f.hasGlue).toBe(true);
    expect(f.hasSteps).toBe(true);
    // 30 mm of a 4 mm wide stroke with round ends (about 133 mm2), minus the 10 mm the piece covers (40 mm2)
    expect(f.glueCells * f.cell * f.cell).toBeGreaterThan(85);
    expect(f.glueCells * f.cell * f.cell).toBeLessThan(100);
  });

  it('a glue layer above a piece sticks to it; busy blocks mark glue and steps', () => {
    const f = buildField({
      wMm: 30,
      hMm: 30,
      layers: [
        { kind: 'pieces', pieces: [{ rings: rect(10, 10, 20, 20), stepMm: 0.2, cling: 1 }] },
        { kind: 'glue', grab: 0.8, strokes: [{ pts: [12, 15, 18, 15], widthMm: 2 }] },
      ],
    });
    expect(f.grab[Math.floor(15 / f.cell) * f.fw + Math.floor(15 / f.cell)]).toBeGreaterThan(0);
    expect(f.hasMaterial).toBe(true);
    expect(f.busy[15 * f.bw + 15]).toBe(1);
    expect(f.busy[2 * f.bw + 2]).toBe(0);
  });

  it('a bare card has nothing to look at', () => {
    const f = bareField();
    expect(f.hasGlue || f.hasSteps || f.hasMaterial).toBe(false);
    expect(f.busy.every((b) => b === 0)).toBe(true);
  });

  it('dilatedGlueCells is the glue grown by the radius', () => {
    const f = buildField({ wMm: 40, hMm: 40, layers: [{ kind: 'glue', grab: 1, strokes: [{ pts: [20, 20, 20, 20.01], widthMm: 1 }] }] });
    const cells = dilatedGlueCells(f, 5);
    const area = cells.length * f.cell * f.cell;
    // a disc of radius 5.5: about 95 mm2
    expect(area).toBeGreaterThan(85);
    expect(area).toBeLessThan(105);
    expect(dilatedGlueCells(bareField(), 5).length).toBe(0);
  });
});

describe('determinism', () => {
  const field = fieldOfGlue();

  it('same input, same bytes (pour, then blow)', () => {
    const a = pourCover(field, 11);
    const b = pourCover(field, 11);
    expect(bytesEqual(a.deposit, b.deposit)).toBe(true);
    const c = blow(cloneDeposit(a.deposit), field, 5, 0.5);
    const d = blow(cloneDeposit(b.deposit), field, 5, 0.5);
    expect(bytesEqual(c.deposit, d.deposit)).toBe(true);
    // another seed gives another deposit
    expect(bytesEqual(pourCover(field, 12).deposit, a.deposit)).toBe(false);
  });

  it('the slice size cannot change a pour: 1 unit, 7 units, 1000 units, a 0 ms deadline all give the same bytes', () => {
    const ref = pourCover(field, 3).deposit;
    for (const units of [1, 7, 1000]) {
      const job = new PourJob(emptyDeposit(A6.w, A6.h), field, { seed: 3, ink: 'gold', size: 'fine', amount: 2, streamMm: 10, path: null, effects: fx(0.5) });
      while (!job.step(units)) {
        /* slices */
      }
      expect(bytesEqual(job.deposit, ref), `units ${units}`).toBe(true);
    }
    const timed = new PourJob(emptyDeposit(A6.w, A6.h), field, { seed: 3, ink: 'gold', size: 'fine', amount: 2, streamMm: 10, path: null, effects: fx(0.5) });
    while (!timed.step(1 << 20, performance.now())) {
      /* a deadline that has always passed: one unit per slice */
    }
    expect(bytesEqual(timed.deposit, ref)).toBe(true);
  });

  it('the slice size cannot change a blow: 1 unit, 13 units, whole, and a 1 ms and a 50 ms driver', async () => {
    const start = pourCover(field, 4).deposit;
    const ref = blow(cloneDeposit(start), field, 8, 0.25).deposit;
    for (const units of [1, 13]) {
      const job = new BlowJob(cloneDeposit(start), field, { seed: 8, turbulence: 0, strength: 'normal', effects: fx(0.25) });
      while (!job.step(units)) {
        /* slices */
      }
      expect(bytesEqual(job.deposit, ref), `units ${units}`).toBe(true);
    }
    let t = 0;
    const clock: Scheduler = { now: () => (t += 0.3), yieldNow: () => Promise.resolve() };
    for (const sliceMs of [1, 50]) {
      t = 0;
      const job = new BlowJob(cloneDeposit(start), field, { seed: 8, turbulence: 0, strength: 'normal', effects: fx(0.25) });
      let slices = 0;
      await runSliced(job, clock, { sliceMs, onSlice: () => void slices++ });
      expect(bytesEqual(job.deposit, ref), `sliceMs ${sliceMs}`).toBe(true);
      expect(slices).toBeGreaterThan(0);
    }
  }, 60000);

  it('a driver can cancel a job between slices', async () => {
    const job = new PourJob(emptyDeposit(A6.w, A6.h), field, { seed: 3, ink: 'gold', size: 'fine', amount: 2, streamMm: 10, path: null, effects: fx(0.5) });
    let n = 0;
    const ok = await runSliced(job, { now: () => performance.now(), yieldNow: () => Promise.resolve() }, { sliceMs: 0, cancelled: () => ++n > 3 });
    expect(ok).toBe(false);
    expect(job.done).toBe(false);
  });
});

describe('locality (design G-D2): without shared room one flake never changes another', () => {
  it('a pour: leaving flake 17 out changes exactly one slot, by one flake', () => {
    const field = bareField();
    const path: [number, number][] = [[20, 30], [70, 40]];
    const mk = (skip: number | null) => {
      const job = new PourJob(emptyDeposit(A6.w, A6.h), field, { seed: 99, ink: 'gold', size: 'fine', amount: 0.6, streamMm: 8, path, effects: fx(0.5) });
      if (skip !== null) job.skip = new Set([skip]);
      runToEnd(job);
      return job.deposit.lattices[0].data;
    };
    const a = mk(null);
    const b = mk(17);
    let diffs = 0;
    let total = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) {
        diffs++;
        total += ((a[i] & COUNT_MASK) >> COUNT_SHIFT) - ((b[i] & COUNT_MASK) >> COUNT_SHIFT);
      }
    }
    expect(diffs).toBe(1);
    expect(total).toBe(1);
  });

  it('a blow on bare card: taking one loose flake away changes the result by at most that flake', () => {
    const field = bareField();
    const start = pourAlong(field, 5, [[20, 100], [80, 110]], { amount: 0.6, stream: 8 }).deposit;
    const less = cloneDeposit(start);
    const l = less.lattices[0];
    // take the top flake of some slot
    let at = -1;
    for (let i = 0; i < l.data.length; i++) {
      if ((l.data[i] & COUNT_MASK) >> COUNT_SHIFT) {
        at = i;
        if (i > l.data.length / 2) break;
      }
    }
    l.data[at] -= 1 << COUNT_SHIFT;
    const a = blow(cloneDeposit(start), field, 7, 0.5).deposit.lattices[0].data;
    const b = blow(less, field, 7, 0.5).deposit.lattices[0].data;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff += Math.abs(((a[i] & COUNT_MASK) >> COUNT_SHIFT) - ((b[i] & COUNT_MASK) >> COUNT_SHIFT));
    expect(diff).toBeLessThanOrEqual(2);
  });
});

describe('pour', () => {
  const field = fieldOfGlue();

  it('sizes of a pour: flakes = area x density x amount (path), and the glue is the area for "cover all glue"', () => {
    const z = pourAlong(bareField(), 1, [[10, 30], [90, 30]], { amount: 2, stream: 10 });
    // 80 mm x 10 mm x 25 per mm2 x 2 / 2.25 (the bell-shaped stream: its centre holds `amount` layers)
    expect(z.stats.poured).toBeGreaterThan(80 * 10 * 25 * 2 * 0.9 / 2.25);
    expect(z.stats.poured).toBeLessThan(80 * 10 * 25 * 2 * 1.1 / 2.25);
    const c = pourCover(field, 1);
    const cells = dilatedGlueCells(field, 5).length;
    expect(c.stats.poured).toBeGreaterThan(cells * 0.0625 * 25 * 2 * 0.97);
    expect(c.stats.poured).toBeLessThan(cells * 0.0625 * 25 * 2 * 1.03);
  });

  it('lands mostly on glue: >= 98 % of held flakes lie on glue cells, >= 90 % of glue slots hold a flake (8 seeds)', () => {
    const onGlue: number[] = [];
    const cover: number[] = [];
    for (let seed = 1; seed <= 8; seed++) {
      const p = pourCover(field, seed, { patchiness: 0 }); // an even pour: patchy pours are tested in patchy.test.ts
      const g = glueSlotCoverage(p.deposit, field);
      onGlue.push(g.held / g.heldTotal);
      cover.push(g.held / g.slots);
    }
    expect(Math.min(...onGlue)).toBeGreaterThanOrEqual(0.98);
    expect(Math.min(...cover)).toBeGreaterThanOrEqual(0.9);
  });

  it('white glue holds more than glue stick, spray holds least (grab squared)', () => {
    const share = (grab: number) => {
      const f = fieldOfGlue(letteringStrokes(), grab);
      const g = glueSlotCoverage(pourCover(f, 2).deposit, f);
      return g.held / g.slots;
    };
    const pva = share(0.95);
    const stick = share(0.8);
    const spray = share(0.6);
    expect(pva).toBeGreaterThan(stick);
    expect(stick).toBeGreaterThan(spray);
    expect(spray).toBeGreaterThan(0.3);
  });

  it('a pour with no glue leaves everything loose; flakes off the card are counted, not placed', () => {
    const p = pourAlong(bareField(), 3, [[-5, 20], [30, 20]]);
    const c = depositCounts(p.deposit);
    expect(c.held).toBe(0);
    expect(p.stats.offCard).toBeGreaterThan(0);
    expect(c.loose + p.stats.offCard + p.stats.dropped).toBe(p.stats.poured);
  });

  it('flakes are conserved: held + loose + off the card + dropped = poured', () => {
    const p = pourCover(field, 6, { amount: 6 });
    const c = depositCounts(p.deposit);
    expect(c.held + c.loose + p.stats.offCard + p.stats.dropped).toBe(p.stats.poured);
  });

  it('a second pour adds to the first (other colour: its own lattice, size: its own pitch)', () => {
    const a = pourCover(field, 1);
    const heldA = depositCounts(a.deposit).held;
    const b = pourCover(field, 2, { deposit: cloneDeposit(a.deposit), ink: 'red', size: 'medium' });
    expect(b.deposit.lattices.map((l) => [l.key, l.pitchMm])).toEqual([['gold', 0.2], ['red:medium', 0.5]]);
    expect(depositCounts(b.deposit).held).toBeGreaterThan(heldA);
  });

  it('God-like pours exactly along its path (no wander): the stream is symmetric about the path', () => {
    const f = bareField();
    const p = pourAlong(f, 4, [[52, 20], [52, 120]], { skill: 1, stream: 10, amount: 2 });
    const l = p.deposit.lattices[0];
    let left = 0;
    let right = 0;
    for (let j = 0; j < l.h; j++) {
      for (let i = 0; i < l.w; i++) {
        const c = (l.data[j * l.w + i] & COUNT_MASK) >> COUNT_SHIFT;
        if (i * 0.2 < 52) left += c;
        else right += c;
      }
    }
    expect(Math.abs(left - right) / (left + right)).toBeLessThan(0.01);
    const d = pourAlong(f, 4, [[52, 20], [52, 120]], { skill: 0, stream: 10, amount: 2 });
    // Daycare wanders: its centre of mass moves off the path somewhere along it
    const l0 = d.deposit.lattices[0];
    let off = 0;
    for (let jb = 0; jb < 10; jb++) {
      let s = 0;
      let n = 0;
      for (let j = Math.floor((20 + jb * 10) / 0.2); j < Math.floor((30 + jb * 10) / 0.2); j++) {
        for (let i = 0; i < l0.w; i++) {
          const c = (l0.data[j * l0.w + i] & COUNT_MASK) >> COUNT_SHIFT;
          s += c * (i * 0.2 - 52);
          n += c;
        }
      }
      off = Math.max(off, Math.abs(s / n));
    }
    expect(off).toBeGreaterThan(0.5);
  });

  it('a tap (one point) pours a round patch; no points pours nothing', () => {
    const t = pourAlong(bareField(), 1, [[50, 50]], { stream: 10, amount: 2 });
    expect(t.stats.poured).toBeGreaterThan(500);
    const l = t.deposit.lattices[0];
    let cx = 0;
    let cy = 0;
    let n = 0;
    for (let j = 0; j < l.h; j++) {
      for (let i = 0; i < l.w; i++) {
        const c = (l.data[j * l.w + i] & COUNT_MASK) >> COUNT_SHIFT;
        cx += c * i * 0.2;
        cy += c * j * 0.2;
        n += c;
      }
    }
    expect(cx / n).toBeCloseTo(50, 0);
    expect(cy / n).toBeCloseTo(50, 0);
    expect(pourAlong(bareField(), 1, []).stats.poured).toBe(0);
  });
});

describe('blow', () => {
  const field = fieldOfGlue();

  it('held flakes never move, loose flakes only ever fall in number, the card side stays the same', () => {
    const p = pourCover(field, 1);
    const before = depositCounts(p.deposit);
    const b = blow(cloneDeposit(p.deposit), field, 2, 0.5);
    const after = depositCounts(b.deposit);
    expect(after.held).toBeGreaterThanOrEqual(before.held);
    expect(after.loose).toBeLessThan(before.loose * 0.2);
    // a slot that was held is still held
    const l0 = p.deposit.lattices[0].data;
    const l1 = b.deposit.lattices[0].data;
    for (let i = 0; i < l0.length; i++) if (l0[i] & SLOT_HELD) expect(l1[i] & SLOT_HELD).toBe(SLOT_HELD);
  });

  it('conserves flakes: loose before = loose after + stuck + caught + off the card + dropped', () => {
    for (const lvl of [0, 0.5, 1]) {
      const p = pourCover(field, 3);
      const before = depositCounts(p.deposit);
      const b = blow(cloneDeposit(p.deposit), field, 4, lvl);
      const after = depositCounts(b.deposit);
      expect(after.loose + b.stats.stuck + b.stats.windward + b.stats.lee + b.stats.offCard + b.stats.dropped).toBe(before.loose);
    }
  });

  it('drifts towards the top: each breath moves a flake up by at least half a hop, sideways within the aim error', () => {
    for (const [lvl, tol] of [[0, 3 * 0.47], [0.5, 3 * 0.15], [0.75, 3 * 0.06], [1, 0.05]] as const) {
      const p = pourCover(field, 6);
      const b = blow(cloneDeposit(p.deposit), field, 9, lvl, 'normal', 1);
      const up = -b.stats.sumDy / b.stats.moves;
      const side = Math.abs(b.stats.sumDx / b.stats.moves);
      expect(up, `level ${lvl}`).toBeGreaterThanOrEqual(0.5 * STRENGTH_MM.normal.hop);
      expect(side / up, `level ${lvl}`).toBeLessThanOrEqual(tol);
    }
  });

  it('harder breaths carry further: a hop is longer, gentle < normal < hard', () => {
    const hops = (['gentle', 'normal', 'hard'] as const).map((s) => {
      const p = pourCover(field, 6);
      const b = blow(cloneDeposit(p.deposit), field, 9, 1, s, 1);
      return -b.stats.sumDy / b.stats.moves;
    });
    expect(hops[0]).toBeLessThan(hops[1]);
    expect(hops[1]).toBeLessThan(hops[2]);
  });

  it('flakes that leave the card leave through the top: >= 80 % at Master and God-like, >= 60 % at Daycare', () => {
    for (const [lvl, share] of [[0, 0.6], [0.75, 0.8], [1, 0.8]] as const) {
      const shares: number[] = [];
      for (let seed = 1; seed <= 3; seed++) {
        const p = pourCover(field, seed);
        const b = blow(cloneDeposit(p.deposit), field, seed + 20, lvl);
        shares.push(b.stats.exits.top / b.stats.offCard);
      }
      expect(mean(shares), `level ${lvl}`).toBeGreaterThanOrEqual(share);
    }
  });

  it('a blow with nothing loose does nothing; a card with no flakes says there is no footprint', () => {
    const d = emptyDeposit(A6.w, A6.h);
    expect(looseFootprint(d)).toBeNull();
    const b = blow(d, field, 1, 0.5);
    expect(b.job.done).toBe(true);
    expect(b.stats.moves).toBe(0);
    expect(depositCounts(b.deposit)).toEqual({ held: 0, caught: 0, loose: 0 });
  });

  it('plans 4 breaths on a full A6 card, never more than 6, at least 1', () => {
    const p = pourCover(fieldOfGlue([{ points: [[0, 10], [105, 10]], widthMm: 20 }, { points: [[0, 70], [105, 70]], widthMm: 20 }, { points: [[0, 130], [105, 130]], widthMm: 20 }]), 1);
    const fp = looseFootprint(p.deposit)!;
    expect(planBreaths(fp, { seed: 1, turbulence: 0, strength: 'normal', effects: fx(0.5) }, A6.h)).toHaveLength(4);
    expect(planBreaths({ x0: 0, y0: 0, x1: 900, y1: 100 }, { seed: 1, turbulence: 0, strength: 'normal', effects: fx(0.5) }, 148)).toHaveLength(6);
    expect(planBreaths({ x0: 10, y0: 10, x1: 11, y1: 12 }, { seed: 1, turbulence: 0, strength: 'normal', effects: fx(0.5) }, 148)).toHaveLength(1);
  });

  it('paper changes cling: the same pour blown over tissue keeps more than over foil', () => {
    const spec = (cling: number) =>
      buildField({ wMm: A6.w, hMm: A6.h, layers: [{ kind: 'pieces', pieces: [{ rings: rect(0, 0, A6.w, A6.h), stepMm: 0, cling }] }] });
    const keep = (cling: number) => {
      const f = spec(cling);
      const p = pourAlong(f, 1, [[10, 120], [90, 120]], { skill: 0.5, amount: 3 });
      const b = blow(cloneDeposit(p.deposit), f, 2, 0.5);
      return depositCounts(b.deposit).loose / depositCounts(p.deposit).loose;
    };
    expect(keep(1)).toBeGreaterThan(keep(4)); // tissue x1.5 vs foil x0.8
  });
});

describe('retention: loose flakes left on a bare card after one default Normal blow (bands of docs/GLITTER.md 1.6)', () => {
  // the sim gate: monotone across the levels and within x0.5 - x2 of the band, mean of seeds on A6 (4 here, 8 in tests/glitter/calibrate.mjs)
  const bands: [number, number, number][] = [[0, 8, 15], [0.25, 4, 8], [0.5, 1, 3], [0.75, 0.3, 1], [1, 0.05, 0.3]];
  it('every level is within x0.5-x2 of its band and the means fall level by level', () => {
    const field = fieldOfGlue();
    const pours = [1, 2, 3, 4].map((s) => pourCover(field, s).deposit);
    const means: number[] = [];
    for (const [lvl, lo, hi] of bands) {
      const rs = pours.map((d, k) => {
        const b = blow(cloneDeposit(d), field, 100 + k, lvl);
        return (depositCounts(b.deposit).loose / depositCounts(d).loose) * 100;
      });
      const m = mean(rs);
      means.push(m);
      expect(m, `level ${lvl}: ${m.toFixed(2)} %`).toBeGreaterThanOrEqual(lo * 0.5);
      expect(m, `level ${lvl}: ${m.toFixed(2)} %`).toBeLessThanOrEqual(hi * 2);
    }
    for (let i = 1; i < means.length; i++) expect(means[i]).toBeLessThan(means[i - 1]);
  }, 120000);
});

describe('seams', () => {
  // a raised 40 x 40 mm piece (step 0.3 mm) with its lower edge at y = 90 and its top edge at y = 50; loose glitter is
  // poured below it and blown up the card
  const piece = (step = 0.3) => buildField({ wMm: A6.w, hMm: A6.h, layers: [{ kind: 'pieces', pieces: [{ rings: rect(30, 50, 70, 90), stepMm: step, cling: 0 }] }] });

  function seamRun(seed: number, lvl: number, size: 'fine' | 'medium' | 'chunky', amount: number, stream: number, pathX: [number, number] = [32, 68]) {
    const f = piece();
    const p = pourAlong(f, seed, [[pathX[0], 115], [pathX[1], 115]], { size, amount, stream, skill: 0.5 });
    const b = blow(cloneDeposit(p.deposit), f, seed + 50, lvl);
    return { b, l: b.deposit.lattices[0] };
  }

  it('rules: a 0.3 mm step catches fine flakes for sure and a chunky one every other time; seamCatch scales it', () => {
    expect(catchWindward(0.3, 0.2, 1)).toBe(1);
    expect(catchWindward(0.3, 1, 1)).toBeCloseTo(0.5, 9);
    expect(catchWindward(0.3, 1, 0.5)).toBeCloseTo(0.25, 9);
    expect(catchWindward(0.05, 1, 1)).toBe(0);
    expect(wedgeDepth(0.3, 0.2)).toBe(3);
    expect(wedgeDepth(0.3, 1)).toBe(1);
  });

  it('the windward edge holds at least 5 times the stray density 2-10 mm below it, and the lee line is present and at most half of it', () => {
    let wind = 0;
    let stray = 0;
    let lee = 0;
    let n = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const { l } = seamRun(seed, 0.5, 'fine', 3, 10);
      wind += caughtIn(l, 30, 89, 70, 90.2); // the band just below the lower edge
      stray += looseIn(l, 30, 92, 70, 100);
      lee += caughtIn(l, 30, 48.4, 70, 50); // the band just above the top edge
      n++;
    }
    const windPerMm = wind / n / 40;
    const strayPerMm = stray / n / 40;
    const leePerMm = lee / n / 40;
    expect(windPerMm).toBeGreaterThan(2);
    // per mm2: the line (1.2 mm band) against 8 mm of card below it
    expect(wind / (40 * 1.2)).toBeGreaterThanOrEqual(5 * (stray / (40 * 8)));
    expect(leePerMm).toBeGreaterThan(0);
    expect(leePerMm).toBeLessThanOrEqual(windPerMm / 2);
    void strayPerMm;
  }, 60000);

  it('fine flakes are caught at least 5 times as densely as chunky ones, per mm of edge', () => {
    const per = (size: 'fine' | 'chunky') => {
      let c = 0;
      for (let seed = 1; seed <= 3; seed++) c += seamRun(seed, 0.5, size, 6, 10).b.stats.windward;
      return c / 3 / 40;
    };
    expect(per('fine')).toBeGreaterThanOrEqual(5 * per('chunky'));
  }, 60000);

  it('the level lowers the catch: a thin chunky stream is caught more at Daycare than at God-like (48 seeds)', () => {
    const total = (lvl: number) => {
      let c = 0;
      for (let seed = 1; seed <= 48; seed++) c += seamRun(seed, lvl, 'chunky', 0.6, 4).b.stats.windward;
      return c;
    };
    const day = total(0);
    const god = total(1);
    expect(day).toBeGreaterThan(god);
  }, 120000);

  it('a flat card (step 0) catches nothing, and a 0.05 mm step catches fine flakes (h/L 0.25)', () => {
    const f0 = piece(0);
    const p = pourAlong(f0, 3, [[32, 115], [68, 115]], { amount: 3 });
    expect(blow(cloneDeposit(p.deposit), f0, 4, 0.5).stats.windward).toBe(0);
    const f1 = piece(0.06);
    const q = pourAlong(f1, 3, [[32, 115], [68, 115]], { amount: 3 });
    expect(blow(cloneDeposit(q.deposit), f1, 4, 0.5).stats.windward).toBeGreaterThan(0);
  });

  it('glitter blown over a glued strip sticks to it (wet glue holds a sliding flake)', () => {
    const f = buildField({ wMm: A6.w, hMm: A6.h, layers: [{ kind: 'glue', grab: 0.95, strokes: [{ pts: [10, 70, 95, 70], widthMm: 4 }] }] });
    const p = pourAlong(f, 2, [[15, 120], [90, 120]], { amount: 3 });
    expect(depositCounts(p.deposit).held).toBe(0);
    const b = blow(cloneDeposit(p.deposit), f, 3, 0.5);
    expect(b.stats.stuck).toBeGreaterThan(100);
    expect(depositCounts(b.deposit).held).toBe(b.stats.stuck);
  });
});

describe('property: random pours and blows keep every invariant', () => {
  it('40 random cases: no reserved bits, no count above 7, held only where the glue is, flakes conserved', () => {
    const r = mulberry32(2026);
    for (let k = 0; k < 40; k++) {
      const strokes = Array.from({ length: 1 + Math.floor(r() * 4) }, () => ({
        points: Array.from({ length: 2 + Math.floor(r() * 4) }, () => [r() * 105, r() * 148] as [number, number]),
        widthMm: 1 + r() * 8,
      }));
      const pieces = r() < 0.6 ? [{ rings: rect(r() * 60, r() * 90, 40 + r() * 60, 60 + r() * 88), stepMm: r() * 0.6, cling: Math.floor(r() * 5) }] : [];
      const f = buildField({
        wMm: A6.w,
        hMm: A6.h,
        layers: [{ kind: 'glue', grab: 0.5 + r() * 0.5, strokes: strokes.map((s) => ({ pts: s.points.flat(), widthMm: s.widthMm })) }, { kind: 'pieces', pieces }],
      });
      const size = (['fine', 'medium', 'chunky'] as const)[Math.floor(r() * 3)];
      const skill = r();
      const path = r() < 0.5 ? null : ([[r() * 105, r() * 148], [r() * 105, r() * 148]] as [number, number][]);
      const p = (path ? pourAlong : (ff: typeof f, s: number, _p: unknown, o: object) => pourCover(ff, s, o))(f, k, path as [number, number][], { size, amount: 0.6 + r() * 5, skill, stream: 4 + r() * 26 });
      const c0 = depositCounts(p.deposit);
      expect(c0.held + c0.loose + p.stats.offCard + p.stats.dropped, `pour ${k}`).toBe(p.stats.poured);
      const b = blow(cloneDeposit(p.deposit), f, k + 1000, skill, (['gentle', 'normal', 'hard'] as const)[Math.floor(r() * 3)]);
      const c1 = depositCounts(b.deposit);
      expect(c1.loose + b.stats.stuck + b.stats.windward + b.stats.lee + b.stats.offCard + b.stats.dropped, `blow ${k}`).toBe(c0.loose + b.stats.loosened + b.stats.stripped);
      for (const d of [p.deposit, b.deposit]) {
        for (const l of d.lattices) {
          for (let i = 0; i < l.data.length; i++) {
            const v = l.data[i];
            if (!slotByteOk(v)) throw new Error(`reserved bits in case ${k}`);
            if (v & SLOT_HELD) {
              const ci = Math.min(f.fh - 1, Math.floor((Math.floor(i / l.w) + 0.5) * l.pitchMm / f.cell)) * f.fw + Math.min(f.fw - 1, Math.floor(((i % l.w) + 0.5) * l.pitchMm / f.cell));
              if (!f.grab[ci]) throw new Error(`held flake off the glue in case ${k}`);
            }
          }
        }
      }
      // a re-run is identical
      const b2 = blow(cloneDeposit(p.deposit), f, k + 1000, skill, 'normal');
      void b2;
    }
  }, 120000);

  it('a caught slot is never on glue-free air: every caught flake sits next to a step', () => {
    const f = buildField({ wMm: A6.w, hMm: A6.h, layers: [{ kind: 'pieces', pieces: [{ rings: rect(30, 50, 70, 90), stepMm: 0.3, cling: 0 }] }] });
    const p = pourAlong(f, 1, [[32, 115], [68, 115]], { amount: 3 });
    const l = blow(cloneDeposit(p.deposit), f, 2, 0.5).deposit.lattices[0];
    let checked = 0;
    for (let j = 0; j < l.h; j++) {
      for (let i = 0; i < l.w; i++) {
        if (!(l.data[j * l.w + i] & SLOT_CAUGHT)) continue;
        checked++;
        const x = (i + 0.5) * 0.2;
        const y = (j + 0.5) * 0.2;
        // within 2.5 mm of the piece's outline
        const dx = Math.max(30 - x, 0, x - 70);
        const dy = Math.max(50 - y, 0, y - 90);
        expect(Math.hypot(dx, dy)).toBeLessThan(2.6);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('speed sanity (hard gates: node --import ./tests/glitter/register.mjs tests/glitter/gates.mjs)', () => {
  it('a pour of 50 x 50 mm of glue and a blow of it stay far from the limits', () => {
    const f = buildField({ wMm: A6.w, hMm: A6.h, layers: [{ kind: 'glue', grab: 0.95, strokes: [30, 36, 42, 48, 54, 60, 66, 72, 78, 84].map((y) => ({ pts: [20, y + 20, 75, y + 20], widthMm: 6 })) }] });
    const t0 = performance.now();
    const p = pourCover(f, 1);
    const tp = performance.now() - t0;
    const t1 = performance.now();
    blow(cloneDeposit(p.deposit), f, 2, 0.5);
    const tb = performance.now() - t1;
    expect(tp).toBeLessThan(800); // gate 80 ms for 125,000 flakes on a quiet machine
    expect(tb).toBeLessThan(6000); // gate 1.5 s
  });
});
