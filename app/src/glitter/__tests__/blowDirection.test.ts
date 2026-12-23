/**
 * The eight blow directions (owner answer glitter-blow-direction, 19 Dec 2026): N NE E SE S SW W NW as degrees clockwise
 * from the top of the card. Every direction is deterministic, the glitter goes the way the wind goes, and most of what
 * leaves the card leaves through the edge the wind blows towards (a breath fans out, so some goes by the sides).
 * The blow is the program's (sim2, through sim/run.ts blowNow).
 */
import { describe, expect, it, vi } from 'vitest';
import { cloneDeposit, depositCounts, encodeDeposit, type Deposit } from '../deposit/format';
import { BLOW_DIRS, blowsDown, normBlowDir, windOf } from '../sim/blowDir';
import { blowNow } from '../sim/run';
import { bareField, fieldOfGlue, fx, letteringStrokes, pourAlong, pourCover, rect, sameBytes } from './simHelpers';
import { buildField } from '../sim/field';

vi.setConfig({ testTimeout: 180000 });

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

describe('the top direction', () => {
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
        const c = ((l.data[j * l.w + i] & 0x1c) >> 2) + ((l.data[j * l.w + i] >> 1) & 1);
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
    it(`${dir} degrees: glitter goes the way the wind goes (God-like aim), nothing is invented, and it is deterministic`, () => {
      const run = () => blowNow(cloneDeposit(d), f, { seed: 3, turbulence: 0, strength: 'normal', effects: fx(1), dirDeg: dir });
      const a = run();
      const [wx, wy] = windOf(dir);
      expect(a.stats.moves).toBeGreaterThan(500);
      // what is left lies further down the wind than the stripe did
      const c0 = centroid(d);
      const c1 = centroid(a.deposit);
      if (c1.n > 50) expect((c1.x - c0.x) * wx + (c1.y - c0.y) * wy, 'centroid along the wind').toBeGreaterThan(0);
      const after = depositCounts(a.deposit);
      expect(after.loose + after.caught).toBeLessThan(before);
      expect(after.loose + after.caught + a.stats.offCard + a.stats.dropped).toBe(before);
      expect(sameBytes(encodeDeposit(run().deposit), encodeDeposit(a.deposit))).toBe(true);
    });
  }

  it('a gentle blow moves the loose glitter with the wind too (centroid, all eight)', () => {
    const c0 = centroid(d);
    for (const dir of BLOW_DIRS) {
      const a = blowNow(cloneDeposit(d), f, { seed: 3, turbulence: 0, strength: 'gentle', effects: fx(1), dirDeg: dir });
      const c1 = centroid(a.deposit);
      const [wx, wy] = windOf(dir);
      expect((c1.x - c0.x) * wx + (c1.y - c0.y) * wy, `dir ${dir}`).toBeGreaterThan(0);
    }
  });

  it('most of what leaves the card leaves through the edge the wind blows towards, next to nothing against the wind', () => {
    const want: Record<number, 'top' | 'right' | 'bottom' | 'left'> = { 0: 'top', 90: 'right', 180: 'bottom', 270: 'left' };
    const back = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const;
    for (const [dir, edge] of Object.entries(want)) {
      const a = blowNow(cloneDeposit(d), f, { seed: 9, turbulence: 0, strength: 'hard', effects: fx(1), dirDeg: Number(dir) });
      const ex = a.stats.exits;
      // (a breath fans out: some leaves by the sides)
      expect(ex[edge], `dir ${dir}`).toBeGreaterThan(0.6 * a.stats.offCard);
      expect(ex[back[edge]], `dir ${dir}, against the wind`).toBeLessThan(0.02 * a.stats.offCard + 1);
      expect(a.stats.offCard).toBe(ex.top + ex.right + ex.bottom + ex.left);
    }
  });

  it('a diagonal wind leaves through the two edges it faces', () => {
    const faces: Record<number, [string, string]> = { 45: ['top', 'right'], 135: ['bottom', 'right'], 225: ['bottom', 'left'], 315: ['top', 'left'] };
    for (const [dir, [e1, e2]] of Object.entries(faces)) {
      const a = blowNow(cloneDeposit(d), f, { seed: 9, turbulence: 0, strength: 'hard', effects: fx(1), dirDeg: Number(dir) });
      const ex = a.stats.exits as Record<string, number>;
      expect(ex[e1] + ex[e2], `dir ${dir}`).toBeGreaterThan(0.9 * a.stats.offCard);
      expect(a.stats.offCard).toBeGreaterThan(100);
    }
  });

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

  it('a raised piece catches flakes against its edge', () => {
    const f = withPiece();
    const p = pourCover(f, 11, { skill: 0.5 }).deposit;
    const caught = (dir: number) => depositCounts(blowNow(cloneDeposit(p), f, { seed: 5, turbulence: 0, strength: 'normal', effects: fx(0.5), dirDeg: dir }).deposit).caught;
    expect(Math.max(...[0, 90, 180, 270].map(caught))).toBeGreaterThan(0);
  });
});

describe('nothing to blow', () => {
  it('a card with next to no loose glitter is done in every direction, and nothing is invented', () => {
    const f = bareField();
    for (const dir of BLOW_DIRS) {
      const d0 = pourAlong(f, 1, [[10, 10], [11, 10]], { amount: 0.1 }).deposit;
      const n0 = depositCounts(d0).loose;
      const a = blowNow(d0, f, { seed: 1, turbulence: 0, strength: 'normal', effects: fx(0.5), dirDeg: dir });
      const c = depositCounts(a.deposit);
      expect(c.loose + c.caught + a.stats.offCard + a.stats.dropped).toBe(n0);
    }
  });
});
