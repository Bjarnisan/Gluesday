/**
 * Patchy glitter (owner request, 19 Dec 2026, from photos of real glitter): the pour lies in clumps with bare gaps, edge
 * catches are few, clumped and random, a blow from another side shakes caught flakes loose, a hard breath strips the glue
 * in blotches.
 */
import { describe, expect, it } from 'vitest';
import { cloneDeposit, decodeDeposit, depositCounts, encodeDeposit, slotByteOk, SLOT_CAUGHT, SLOT_HELD, CATCH_DIR_MASK, CATCH_DIR_SHIFT, type Deposit } from '../deposit/format';
import { buildField } from '../sim/field';
import { blowNow } from '../sim/run';
import { buildPatchMap, densityOf } from '../sim/patch';
import type { Strength } from '../sim/blowDir';
import { glitterSkillEffects } from '../skill';
import { A6, fx, pourAlong, pourCover, rect, sameBytes } from './simHelpers';

/** A 60 x 60 mm block of glue (horizontal strokes that overlap). */
const glueBlock = () => buildField({ wMm: A6.w, hMm: A6.h, layers: [{ kind: 'glue', grab: 0.95, strokes: [30, 36, 42, 48, 54, 60, 66, 72, 78, 84].map((y) => ({ pts: [20, y + 20, 80, y + 20], widthMm: 7 })) }] });

/** Per 6 mm block of the glue block: the share of its slots that hold a flake. */
function blockShares(d: Deposit): number[] {
  const l = d.lattices[0];
  const out: number[] = [];
  const bs = Math.round(6 / l.pitchMm);
  for (let y0 = 55; y0 + 6 <= 100; y0 += 6) {
    for (let x0 = 22; x0 + 6 <= 78; x0 += 6) {
      let held = 0;
      let n = 0;
      for (let j = Math.floor(y0 / l.pitchMm); j < Math.floor(y0 / l.pitchMm) + bs; j++) {
        for (let i = Math.floor(x0 / l.pitchMm); i < Math.floor(x0 / l.pitchMm) + bs; i++) {
          n++;
          if (l.data[j * l.w + i] & SLOT_HELD) held++;
        }
      }
      out.push(held / n);
    }
  }
  return out;
}
const mean = (a: number[]): number => a.reduce((s, v) => s + v, 0) / a.length;
const sd = (a: number[]): number => { const m = mean(a); return Math.sqrt(mean(a.map((v) => (v - m) ** 2))); };

describe('a patchy pour', () => {
  it('lies in clumps with bare gaps; an even pour (patchiness 0) fills the glue almost completely', () => {
    const f = glueBlock();
    let evenSd = 0;
    let medSd = 0;
    let patchSd = 0;
    let evenMean = 0;
    let patchMean = 0;
    let bare = 0;
    let dense = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const even = blockShares(pourCover(f, seed, { patchiness: 0 }).deposit);
      const patchy = blockShares(pourCover(f, seed, { skill: 0 }).deposit);
      // medium skill is about half as patchy (owner, 20 Dec): its spread sits between the even pour and Daycare
      medSd += sd(blockShares(pourCover(f, seed, { skill: 0.5 }).deposit)) / 4;
      evenSd += sd(even) / 4;
      patchSd += sd(patchy) / 4;
      evenMean += mean(even) / 4;
      patchMean += mean(patchy) / 4;
      bare += patchy.filter((v) => v < 0.35).length;
      dense += patchy.filter((v) => v > 0.8).length;
    }
    expect(evenMean).toBeGreaterThan(0.9);
    expect(evenSd).toBeLessThan(0.05);
    // real glitter: dense in places, mostly covered, with bare stretches
    expect(patchMean).toBeGreaterThan(0.35);
    expect(patchMean).toBeLessThan(0.85);
    expect(patchSd).toBeGreaterThan(0.2);
    expect(medSd).toBeGreaterThan(evenSd);
    expect(medSd).toBeLessThan(patchSd * 0.75);
    expect(bare).toBeGreaterThan(4);
    expect(dense).toBeGreaterThan(4);
  });

  it('is patchier at the lower levels and not at all at God-like', () => {
    const p = [0, 0.25, 0.5, 0.75, 1].map((s) => glitterSkillEffects(s).patchiness);
    for (let i = 1; i < p.length; i++) expect(p[i]).toBeLessThanOrEqual(p[i - 1]);
    expect(p[0]).toBe(1);
    expect(p[4]).toBe(0);
  });

  it('is deterministic, and a God-like pour is the even pour byte for byte', () => {
    const f = glueBlock();
    const a = pourCover(f, 3, { skill: 0.5 }).deposit;
    const b = pourCover(f, 3, { skill: 0.5 }).deposit;
    expect(sameBytes(a.lattices[0].data, b.lattices[0].data)).toBe(true);
    const g = pourCover(f, 3, { skill: 1 }).deposit;
    const e = pourCover(f, 3, { skill: 1, patchiness: 0 }).deposit;
    expect(sameBytes(g.lattices[0].data, e.lattices[0].data)).toBe(true);
    expect(sameBytes(a.lattices[0].data, e.lattices[0].data)).toBe(false);
  });

  it('the patch map: all dense at patchiness 0; at 1 it has bare, sparse-fringe and dense cells', () => {
    const flat = buildPatchMap(7, 0, 0, 0, 60, 60);
    expect(Math.min(...flat.data)).toBe(255);
    const m = buildPatchMap(7, 1, 0, 0, 60, 60);
    const v = Array.from(m.data, (x) => x / 255);
    expect(v.filter((x) => x < 0.1).length / v.length).toBeGreaterThan(0.1);
    expect(v.filter((x) => x > 0.9).length / v.length).toBeGreaterThan(0.1);
    expect(v.filter((x) => x >= 0.1 && x <= 0.9).length / v.length).toBeGreaterThan(0.1);
    expect(densityOf(0.5, 0)).toBe(1);
  });
});

/** A raised piece and a loose pour below its lower edge (the seam rules act on the blow towards the top). */
const seamScene = () => buildField({ wMm: A6.w, hMm: A6.h, layers: [{ kind: 'pieces', pieces: [{ rings: rect(30, 50, 70, 90), stepMm: 0.3, cling: 0 }] }] });
const blowDir = (d: Deposit, f: ReturnType<typeof seamScene>, seed: number, dirDeg: number, strength: Strength = 'normal') =>
  blowNow(d, f, { seed, turbulence: 0, strength, effects: fx(0.5), dirDeg });

describe('catches at an edge', () => {
  it('are few, in clumps with bare stretches, not an even line', () => {
    const f = seamScene();
    const bins: number[] = [];
    let caught = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const p = pourAlong(f, seed, [[32, 115], [68, 115]], { amount: 3, patchiness: 0 });
      const b = blowDir(cloneDeposit(p.deposit), f, seed + 40, 0);
      const l = b.deposit.lattices[0];
      caught += b.stats.windward + b.stats.lee;
      for (let x0 = 30; x0 + 2 <= 70; x0 += 2) {
        let n = 0;
        for (let j = Math.floor(88 / l.pitchMm); j <= Math.floor(91 / l.pitchMm); j++) for (let i = Math.floor(x0 / l.pitchMm); i < Math.floor((x0 + 2) / l.pitchMm); i++) if (l.data[j * l.w + i] & SLOT_CAUGHT) n++;
        bins.push(n);
      }
    }
    expect(caught).toBeGreaterThan(0);
    const empty = bins.filter((n) => n === 0).length / bins.length;
    const cv = sd(bins) / mean(bins);
    expect(empty).toBeGreaterThan(0.1); // bare stretches
    expect(cv).toBeGreaterThan(0.6); // clumped, not an even line
  }, 60000);

  it('store the direction of the blow that caught them, and the file format keeps it', () => {
    const f = seamScene();
    const p = pourAlong(f, 2, [[32, 115], [68, 115]], { amount: 3, patchiness: 0 });
    const b = blowDir(cloneDeposit(p.deposit), f, 3, 0);
    let seen = 0;
    for (const v of b.deposit.lattices[0].data) {
      if (v & SLOT_CAUGHT) {
        seen++;
        expect((v & CATCH_DIR_MASK) >> CATCH_DIR_SHIFT).toBe(0);
      }
    }
    expect(seen).toBeGreaterThan(0);
    const c = blowDir(cloneDeposit(p.deposit), f, 3, 180).deposit.lattices[0].data; // a blow from the other side catches at its own edge
    expect(Array.from(c).every(slotByteOk)).toBe(true);
    const round = decodeDeposit(encodeDeposit(b.deposit));
    expect(sameBytes(round.lattices[0].data, b.deposit.lattices[0].data)).toBe(true);
    expect(slotByteOk(0x20)).toBe(false); // direction bits without a caught flake are still refused
    expect(slotByteOk(0x22)).toBe(true);
  });
});

describe('blowing again', () => {
  /** The pour and the first blow of a seed, and both blows: made once, the tests below only count them. */
  const firsts = new Map<number, ReturnType<typeof firstBlow>>(), runs = new Map<string, ReturnType<typeof secondBlow>>();
  const firstBlow = (seed: number) => {
    const f = seamScene();
    const p = pourAlong(f, seed, [[32, 115], [68, 115]], { amount: 3, patchiness: 0 });
    const b1 = blowDir(cloneDeposit(p.deposit), f, seed + 40, 0);
    return { f, b1, c1: depositCounts(b1.deposit) };
  };
  const run = (dir2: number, seed: number, strength: Strength = 'normal') => {
    const key = `${dir2} ${seed} ${strength}`, r = runs.get(key) ?? secondBlow(dir2, seed, strength);
    runs.set(key, r);
    return r;
  };
  const secondBlow = (dir2: number, seed: number, strength: Strength) => {
    const { f, b1, c1 } = firsts.get(seed) ?? firstBlow(seed);
    firsts.set(seed, { f, b1, c1 });
    const b2 = blowDir(cloneDeposit(b1.deposit), f, seed + 80, dir2, strength);
    return { c1, b2, f, b1 };
  };
  /** Flakes still caught at edges after the second blow (6 seeds). */
  const stillCaught = (dir: number, strength: Strength = 'normal'): number => {
    let n = 0;
    for (let seed = 1; seed <= 6; seed++) n += depositCounts(run(dir, seed, strength).b2.deposit).caught;
    return n;
  };

  it('from the side clears flakes that the same way leaves caught; a hard breath clears more than a gentle one', () => {
    // (straight from the other side clears fewer: what lay in front of an edge then lies in the still air behind it)
    const same = stillCaught(0);
    const side = stillCaught(90);
    expect(same).toBeGreaterThan(0);
    expect(side).toBeLessThan(same * 0.6);
    expect(stillCaught(90, 'hard')).toBeLessThanOrEqual(stillCaught(90, 'gentle'));
  }, 240000);

  it('conserves every flake: held, caught and loose plus the ones that left', () => {
    for (const dir of [0, 90, 180, 270]) {
      const { c1, b2, b1 } = run(dir, 5);
      const c2 = depositCounts(b2.deposit);
      const before = c1.held + c1.caught + c1.loose;
      expect(c2.held + c2.caught + c2.loose + b2.stats.offCard + b2.stats.dropped, `dir ${dir}`).toBe(before);
      void b1;
    }
  }, 60000);

  it('loosens the caught flakes of the first blow so a second blow from the side clears most of them', () => {
    let caught1 = 0;
    let caught2 = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const { c1, b2 } = run(90, seed);
      caught1 += c1.caught;
      caught2 += depositCounts(b2.deposit).caught;
    }
    expect(caught1).toBeGreaterThan(20);
    expect(caught2).toBeLessThan(caught1 * 0.5);
  }, 120000);
});

describe('a hard breath', () => {
  const f = glueBlock();
  const known = new Map<string, ReturnType<typeof blown>>();
  const held = (strength: Strength, seed: number) => {
    const key = `${strength} ${seed}`, h = known.get(key) ?? blown(strength, seed);
    known.set(key, h);
    return h;
  };
  const blown = (strength: Strength, seed: number) => {
    const p = pourCover(f, seed, { patchiness: 0, skill: 0.5 });
    const before = blockShares(p.deposit);
    const b = blowNow(cloneDeposit(p.deposit), f, { seed: seed + 9, turbulence: 0, strength, effects: fx(0.5) });
    return { before, after: blockShares(b.deposit), stats: b.stats };
  };

  it('leaves what is stuck alone when gentle or normal, and strips the glue when hard', () => {
    const n = held('normal', 1);
    expect(n.stats.stripped).toBe(0);
    expect(mean(n.after)).toBeGreaterThan(mean(n.before) - 0.01);
    const h = held('hard', 1);
    expect(h.stats.stripped).toBeGreaterThan(1000);
    expect(mean(h.after)).toBeLessThan(mean(h.before) * 0.9);
    expect(mean(h.after)).toBeGreaterThan(mean(h.before) * 0.4); // but not bare
  }, 60000);

  it('strips in blotches: the glue is much more uneven afterwards', () => {
    let sdBefore = 0;
    let sdAfter = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const h = held('hard', seed);
      sdBefore += sd(h.before) / 4;
      sdAfter += sd(h.after) / 4;
    }
    expect(sdAfter).toBeGreaterThan(sdBefore + 0.04);
  }, 120000);
});
