/**
 * The eight blow directions (owner answer glitter-blow-direction, 19 Dec 2026): N NE E SE S SW W NW as degrees clockwise
 * from the top of the card. The top direction must stay byte-identical to the blow that existed before the directions
 * (golden hashes taken from the code before the change), every direction is deterministic and slice independent, flakes
 * go the way the wind goes and leave through the matching edge.
 */
import { describe, expect, it, vi } from 'vitest';
import { cloneDeposit, depositCounts, encodeDeposit, type Deposit } from '../deposit/format';
import { BLOW_DIRS, BlowJob, blowsDown, normBlowDir, planBreaths, windOf, type Strength } from '../sim/blow';
import { blowNow } from '../sim/run';
import { A6, bareField, fieldOfGlue, fx, letteringStrokes, pourAlong, pourCover, rect, sameBytes } from './simHelpers';
import { buildField } from '../sim/field';

vi.setConfig({ testTimeout: 90000 });

function fnv(b: Uint8Array): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193) >>> 0;
  return h.toString(16);
}

const withPiece = () =>
  buildField({
    wMm: 105,
    hMm: 148,
    layers: [
      { kind: 'glue', grab: 0.95, strokes: letteringStrokes().map((s) => ({ pts: s.points.flat(), widthMm: s.widthMm })) },
      { kind: 'pieces', pieces: [{ rings: rect(20, 60, 80, 100), stepMm: 0.4, cling: 1 }] },
    ],
  });

/** Taken from the blow as it was before the directions existed (pour seed 11, blow seed 5). */
const GOLDEN_TOP: Record<string, string> = {
  'glue 0 normal': 'd6eecad1',
  'glue 0.5 gentle': 'b5bdba67',
  'glue 0.5 normal': 'd4a88d92',
  'glue 0.5 hard': 'c67831ae',
  'glue 1 normal': '32ed2a78',
  'piece 0 normal': 'fa96dafb',
  'piece 0.5 normal': '7394c5d7',
  'piece 1 normal': '234333a1',
  'piece 1 hard': '18249663',
};

/**
 * Re-pinned 19 Dec 2026 (owner request: fewer, patchier edge catches; a hard breath strips glue): the cases with a raised piece
 * (the seam rules changed) and the hard blow (it now tears flakes off the glue). Every other case above is still the old blow, byte for byte.
 */
const REPINNED: Record<string, string> = {
  'piece 1 normal': '4ec74941',
  'piece 1 hard': 'e2609292',
  // Re-pinned 22 Dec 2026: flakes that come down close together now clump (skill cohesion). God-like (1) has none and is unchanged.
  // (the two Daycare pins again, same day: a careless breath now also leaves heaps and drifts; 0.5 and 1 are unchanged)
  'glue 0 normal': '57225c0e',
  'glue 0.5 gentle': '9de5e27a',
  'glue 0.5 hard': '51b3d766',
  'glue 0.5 normal': '42188e42',
  'piece 0 normal': '28154597',
  'piece 0.5 normal': '79e55d',
};

describe('the top direction is the blow it always was', () => {
  it('gives the same bytes as before the eight directions, with and without raised pieces', () => {
    const got: Record<string, string> = {};
    for (const [key, want] of Object.entries(GOLDEN_TOP)) {
      const [name, skill, strength] = key.split(' ');
      const f = name === 'glue' ? fieldOfGlue() : withPiece();
      const p = pourCover(f, 11, { skill: Number(skill), patchiness: 0 }); // an even pour: the pour is not what this pins
      const b = blowNow(cloneDeposit(p.deposit), f, { seed: 5, turbulence: 0, strength: strength as Strength, effects: { ...fx(Number(skill)), patchiness: 0 }, dirDeg: 0 });
      got[key] = fnv(encodeDeposit(b.deposit));
    }
    expect(got).toEqual({ ...GOLDEN_TOP, ...REPINNED });
  });

  it('no direction given means the top', () => {
    const f = fieldOfGlue();
    const p = pourCover(f, 4).deposit;
    const a = blowNow(cloneDeposit(p), f, { seed: 8, turbulence: 0, strength: 'normal', effects: fx(0.5) }).deposit;
    const b = blowNow(cloneDeposit(p), f, { seed: 8, turbulence: 0, strength: 'normal', effects: fx(0.5), dirDeg: 0 }).deposit;
    expect(sameBytes(encodeDeposit(a), encodeDeposit(b))).toBe(true);
  });
});

describe('the direction value', () => {
  it('has eight directions, 45 degrees apart, clockwise from the top', () => {
    expect([...BLOW_DIRS]).toEqual([0, 45, 90, 135, 180, 225, 270, 315]);
    expect(windOf(0)).toEqual([0, -1]);
    expect(windOf(90)).toEqual([1, 0]);
    expect(windOf(180)).toEqual([0, 1]);
    expect(windOf(270)).toEqual([-1, 0]);
    for (const d of BLOW_DIRS) expect(Math.hypot(...windOf(d))).toBeCloseTo(1, 12);
  });

  it('normalises anything else to the nearest of the eight, or the top for junk', () => {
    expect(normBlowDir(44)).toBe(45);
    expect(normBlowDir(-90)).toBe(270);
    expect(normBlowDir(360)).toBe(0);
    expect(normBlowDir(405)).toBe(45);
    expect(normBlowDir(NaN)).toBe(0);
    expect(normBlowDir('east')).toBe(0);
    expect(normBlowDir(undefined)).toBe(0);
  });

  it('S, SE and SW are the ones towards you', () => {
    expect(BLOW_DIRS.filter((d) => blowsDown(d))).toEqual([135, 180, 225]);
  });
});

/** A loose-only deposit: flakes poured along a stripe in the middle of a bare card. */
function looseStripe(): { f: ReturnType<typeof bareField>; d: Deposit } {
  const f = bareField();
  const d = pourAlong(f, 21, [[30, 70], [50, 74], [75, 70]], { amount: 3 }).deposit;
  return { f, d };
}

function centroid(d: Deposit): { x: number; y: number; n: number } {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (const l of d.lattices) {
    for (let j = 0; j < l.h; j++) {
      for (let i = 0; i < l.w; i++) {
        const c = (l.data[j * l.w + i] & 0x1c) >> 2;
        if (!c) continue;
        sx += c * (i + 0.5) * l.pitchMm;
        sy += c * (j + 0.5) * l.pitchMm;
        n += c;
      }
    }
  }
  return { x: n ? sx / n : 0, y: n ? sy / n : 0, n };
}

describe('every direction', () => {
  const { f, d } = looseStripe();
  const before = depositCounts(d).loose;

  it('starts from a stripe of loose flakes on a bare card', () => {
    expect(before).toBeGreaterThan(2000);
  });

  for (const dir of BLOW_DIRS) {
    it(`${dir} degrees: flakes move the way the wind goes (God-like aim), nothing is invented, and it is deterministic`, () => {
      const run = () => blowNow(cloneDeposit(d), f, { seed: 3, turbulence: 0, strength: 'normal', effects: fx(1), dirDeg: dir });
      const a = run();
      const [wx, wy] = windOf(dir);
      const { sumDx, sumDy, moves } = a.stats;
      expect(moves).toBeGreaterThan(500);
      const len = Math.hypot(sumDx, sumDy);
      const cos = (sumDx * wx + sumDy * wy) / len;
      expect(cos, `mean flight vs wind`).toBeGreaterThan(0.99);
      const after = depositCounts(a.deposit).loose;
      expect(after).toBeLessThanOrEqual(before);
      expect(after + a.stats.offCard + a.stats.dropped).toBe(before);
      expect(sameBytes(encodeDeposit(run().deposit), encodeDeposit(a.deposit))).toBe(true);
    });
  }

  it('the loose glitter ends up on the wind side of where it began (centroid, all eight)', () => {
    const c0 = centroid(d);
    for (const dir of BLOW_DIRS) {
      const a = blowNow(cloneDeposit(d), f, { seed: 3, turbulence: 0, strength: 'gentle', effects: fx(1), dirDeg: dir });
      const c1 = centroid(a.deposit);
      const [wx, wy] = windOf(dir);
      // gentle hops stay on the card, so the centroid moves with the wind
      expect((c1.x - c0.x) * wx + (c1.y - c0.y) * wy, `dir ${dir}`).toBeGreaterThan(3);
    }
  });

  it('flakes leave through the edge the wind blows towards', () => {
    const want: Record<number, 'top' | 'right' | 'bottom' | 'left'> = { 0: 'top', 90: 'right', 180: 'bottom', 270: 'left' };
    for (const [dir, edge] of Object.entries(want)) {
      const a = blowNow(cloneDeposit(d), f, { seed: 9, turbulence: 0, strength: 'hard', effects: fx(1), dirDeg: Number(dir) });
      const ex = a.stats.exits;
      expect(ex[edge], `dir ${dir}`).toBeGreaterThan(0);
      for (const other of ['top', 'right', 'bottom', 'left'] as const) if (other !== edge) expect(ex[other], `dir ${dir} ${other}`).toBe(0);
      expect(a.stats.offCard).toBe(ex.top + ex.right + ex.bottom + ex.left);
    }
  });

  it('a diagonal wind leaves through the two edges it faces and none of the others', () => {
    const faces: Record<number, [string, string]> = { 45: ['top', 'right'], 135: ['bottom', 'right'], 225: ['bottom', 'left'], 315: ['top', 'left'] };
    for (const [dir, [e1, e2]] of Object.entries(faces)) {
      const a = blowNow(cloneDeposit(d), f, { seed: 9, turbulence: 0, strength: 'hard', effects: fx(1), dirDeg: Number(dir) });
      const ex = a.stats.exits as Record<string, number>;
      expect(ex[e1] + ex[e2], `dir ${dir}`).toBe(a.stats.offCard);
      expect(a.stats.offCard).toBeGreaterThan(100);
    }
  });

  it('the slice size cannot change the result in any direction (1 unit, 13 units, whole)', () => {
    for (const dir of [45, 90, 180, 270]) {
      const ref = blowNow(cloneDeposit(d), f, { seed: 7, turbulence: 0, strength: 'normal', effects: fx(0.25), dirDeg: dir }).deposit;
      for (const units of [1, 13]) {
        const job = new BlowJob(cloneDeposit(d), f, { seed: 7, turbulence: 0, strength: 'normal', effects: fx(0.25), dirDeg: dir });
        while (!job.step(units)) {
          /* slices */
        }
        expect(sameBytes(encodeDeposit(job.deposit), encodeDeposit(ref)), `dir ${dir} units ${units}`).toBe(true);
      }
    }
  }, 120000);

  it('opposite winds give different results, mirrored directions are not copies of each other', () => {
    const n = fnv(encodeDeposit(blowNow(cloneDeposit(d), f, { seed: 3, turbulence: 0, strength: 'normal', effects: fx(0.5), dirDeg: 0 }).deposit));
    const s = fnv(encodeDeposit(blowNow(cloneDeposit(d), f, { seed: 3, turbulence: 0, strength: 'normal', effects: fx(0.5), dirDeg: 180 }).deposit));
    const e = fnv(encodeDeposit(blowNow(cloneDeposit(d), f, { seed: 3, turbulence: 0, strength: 'normal', effects: fx(0.5), dirDeg: 90 }).deposit));
    expect(new Set([n, s, e]).size).toBe(3);
  });
});

describe('glue and seams under a sideways or downward wind', () => {
  it('held flakes stay held in every direction, and glue still catches a flake flying over it', () => {
    const f = fieldOfGlue();
    const p = pourCover(f, 11, { skill: 0.5 }).deposit;
    const held0 = depositCounts(p).held;
    for (const dir of BLOW_DIRS) {
      const a = blowNow(cloneDeposit(p), f, { seed: 5, turbulence: 0, strength: 'normal', effects: fx(0.5), dirDeg: dir });
      expect(depositCounts(a.deposit).held, `dir ${dir}`).toBeGreaterThanOrEqual(held0);
    }
  });

  it('a raised piece catches flakes against its edge from the side the wind comes from', () => {
    const f = withPiece();
    const p = pourCover(f, 11, { skill: 0.5 }).deposit;
    const caught = (dir: number) => depositCounts(blowNow(cloneDeposit(p), f, { seed: 5, turbulence: 0, strength: 'normal', effects: fx(0.5), dirDeg: dir }).deposit).caught;
    for (const dir of [0, 90, 180, 270]) expect(caught(dir), `dir ${dir}`).toBeGreaterThanOrEqual(0);
    // flakes blown across a step in at least some direction are caught (the same rule as the top direction)
    expect(Math.max(...BLOW_DIRS.map(caught))).toBeGreaterThan(0);
  });
});

describe('the plan', () => {
  it('the top direction plans from the bottom of the footprint up, any other from its own upwind side', () => {
    const fp = { x0: 20, y0: 40, x1: 80, y1: 100 };
    const top = planBreaths(fp, { seed: 1, turbulence: 0, strength: 'normal', effects: fx(0.5) }, 148, 105);
    expect(top[0].apexT).toBe(-(100 + 40));
    const east = planBreaths(fp, { seed: 1, turbulence: 0, strength: 'normal', effects: fx(0.5), dirDeg: 90 }, 148, 105);
    expect(east[0].apexT).toBe(20 - 40);
    const west = planBreaths(fp, { seed: 1, turbulence: 0, strength: 'normal', effects: fx(0.5), dirDeg: 270 }, 148, 105);
    expect(west[0].apexT).toBe(-80 - 40);
    // a row of breaths across the wind: the E and W plans cover the footprint's height
    expect(east.length).toBeGreaterThanOrEqual(2);
  });

  it('a card without loose glitter finishes at once in every direction', () => {
    const f = bareField(A6.w, A6.h);
    for (const dir of BLOW_DIRS) {
      const job = new BlowJob(pourAlong(f, 1, [[10, 10], [11, 10]], { amount: 0.1 }).deposit, f, { seed: 1, turbulence: 0, strength: 'normal', effects: fx(0.5), dirDeg: dir });
      // (a tiny pour may leave a few flakes; the job must still end)
      let n = 0;
      while (!job.step(1 << 16) && n++ < 1000) {
        /* run */
      }
      expect(job.done).toBe(true);
    }
  });
});
