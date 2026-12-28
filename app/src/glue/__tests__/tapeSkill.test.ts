/** GLU-135: the skill table of a tape strip and the torn ends / wrinkles it drives. */
import { describe, expect, it } from 'vitest';
import { tapeHand, tapeLaid, tapeLoose, tapeReal, MAX_WRINKLES } from '../tapeSkill';
import { tapeProfile, tapeSpec } from '../tapeLook';
import type { TapeKind } from '../../model/types';
import gluePassSource from '../gluePass.ts?raw';

const LEVELS = [0, 0.25, 0.5, 0.75, 1];
const KEYS = ['tear', 'waver', 'skew', 'wrinkles', 'wrinkleStrength', 'jag', 'press', 'curl', 'bubbles', 'bunch'] as const;

describe('clear tape that was never rubbed down', () => {
  it('lies loose for a child, not from Weekend crafter up, and not on strips laid before', () => {
    expect(tapeLoose(tapeLaid(0))).toBe(1);
    expect(tapeLoose(tapeLaid(0.25))).toBeCloseTo(0.6);
    for (const s of [0.5, 0.75, 1]) expect(tapeLoose(tapeLaid(s)), ``).toBe(0);
    expect(tapeLoose({ v: 2, skill: 0 })).toBe(0);
    expect(tapeLoose(undefined)).toBe(0);
  });
});

describe('tape that lies as real tape does (version 4)', () => {
  it('is only for strips laid since: older ones and ones never laid keep their look', () => {
    expect(tapeReal(tapeLaid(0))).toBe(true);
    for (const v of [1, 2, 3] as const) expect(tapeReal({ v, skill: 0 })).toBe(false);
    expect(tapeReal(undefined)).toBe(false);
  });

  it('changes no wrinkle, bubble, end or outline, only the loose threads of duct tape: none to three of them', () => {
    let some = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const old = tapeSpec('duct', 56, 20, '#a7abb0', 0, seed, 0.3, tapeHand(0.25)), now = { ...old, real: true };
      const a = tapeProfile(old).data, b = tapeProfile(now).data;
      for (let c = 0; c < 2; c++) expect(b.filter((_, i) => i % 4 === c)).toEqual(a.filter((_, i) => i % 4 === c));
      for (const c of [2, 3]) {
        const fib = b.filter((_, i) => i % 4 === c);
        const threads = fib.filter((v, i) => v > 0 && !(fib[i - 1] > 0)).length;
        expect(threads, `seed ${seed}`).toBeLessThanOrEqual(3);
        some += threads;
      }
    }
    expect(some).toBeGreaterThan(0);
  });
});

describe('tape skill table', () => {
  it('never rises with the level and is exactly zero at God-like', () => {
    for (const k of KEYS) {
      const v = LEVELS.map((s) => tapeHand(s)[k]);
      for (let i = 1; i < v.length; i++) expect(v[i]).toBeLessThanOrEqual(v[i - 1]);
      expect(v[0]).toBeGreaterThan(v[3]);
      expect(v[4]).toBe(0);
    }
    expect(LEVELS.map((s) => tapeHand(s).wave + tapeHand(s).taper)).toEqual([0, 0, 0, 0, 0]); // one roll width at every level
    expect(tapeHand(1).clean).toBe(true);
    expect(tapeHand(0.75).clean).toBe(false);
  });

  it('is deterministic and stores a versioned record', () => {
    expect(tapeHand(0.3)).toEqual(tapeHand(0.3));
    expect(tapeLaid(0.5)).toEqual({ v: 4, skill: 0.5 });
    expect(tapeLaid(7).skill).toBe(1);
    expect(tapeLaid(NaN).skill).toBe(0.5);
  });
});

const rough = (spec: ReturnType<typeof tapeSpec>): number => {
  // spread of both end lines about their straight fit-free mean: range of the offsets (mm) averaged over both ends
  const d = tapeProfile(spec).data;
  const range = (c: number) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = c; i < d.length; i += 4) {
      lo = Math.min(lo, d[i]);
      hi = Math.max(hi, d[i]);
    }
    return hi - lo;
  };
  return (range(0) + range(1)) / 2;
};

describe('tape width and folded ends', () => {
  it('folds an end over on some strips only: about a quarter at Daycare, fewer as the hand gets better, never from Master up', () => {
    const count = (s: number): number => {
      let n = 0;
      for (let seed = 1; seed <= 800; seed++) if (tapeSpec('masking', 60, 19, '#e6d9b3', 0, seed, 0.35, tapeHand(s)).fold) n++;
      return n / 800;
    };
    expect(count(0)).toBeGreaterThan(0.19);
    expect(count(0)).toBeLessThan(0.31);
    expect(count(0.25)).toBeGreaterThan(0.06);
    expect(count(0.25)).toBeLessThan(0.14);
    expect(count(0.5)).toBe(0);
    expect(count(0.75)).toBe(0);
    expect(count(1)).toBe(0);
  });

  it('folds 4 to 12 mm under, only a few degrees askew, and never on a short strip', () => {
    for (let seed = 1; seed <= 400; seed++) {
      expect(tapeSpec('masking', 24, 19, '#e6d9b3', 0, seed, 0.35, tapeHand(0)).fold).toBeUndefined();
      const f = tapeSpec('masking', 60, 19, '#e6d9b3', 0, seed, 0.35, tapeHand(0)).fold;
      if (!f) continue;
      const askew = (Math.asin(Math.abs(f[1])) * 180) / Math.PI;
      expect(askew).toBeGreaterThan(2.4);
      expect(askew).toBeLessThan(8.1);
      const depth = 30 - Math.abs(f[2] / f[0]);
      expect(depth).toBeGreaterThan(3.9);
      expect(depth).toBeLessThan(12.1);
    }
  });

  it('never carries a width change: no spec has waviness or taper', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = tapeSpec('duct', 60, 48, '#a7abb0', 0, seed, 0.35, tapeHand(0));
      expect('wave' in s || 'taper' in s || 'longTear' in s).toBe(false);
    }
  });
});

describe('tape laid by a hand', () => {
  const kinds: TapeKind[] = ['masking', 'washi', 'clear', 'duct'];
  const mk = (kind: TapeKind, seed: number, s: number) => tapeSpec(kind, 60, 19, '#e6d9b3', 0, seed, 0.35, tapeHand(s));

  it('has more uneven ends at Daycare than at Master, on average over strips of every kind', () => {
    for (const kind of kinds) {
      let d = 0, m = 0;
      for (let seed = 1; seed <= 24; seed++) {
        d += rough(mk(kind, seed, 0));
        m += rough(mk(kind, seed, 0.75));
      }
      expect(d, kind).toBeGreaterThan(m * 1.5);
    }
  });

  it('is monotone for one torn strip: Daycare > Kindergarten > Weekend > Master', () => {
    const r = [0, 0.25, 0.5, 0.75].map((s) => rough(mk('masking', 5, s)));
    for (let i = 1; i < r.length; i++) expect(r[i]).toBeLessThan(r[i - 1]);
  });

  it('has toothed ends only when the maker has a dispenser, and those are never jagged by snips', () => {
    const ends = (skill: number) => Array.from({ length: 60 }, (_, i) => tapeSpec('clear', 50, 19, '#f4f1e6', 0, 100 + i, 0.35, tapeHand(skill)).ends).flat();
    const toothed = (skill: number) => ends(skill).filter((e) => e === 1).length;
    for (const s of [0, 0.25]) expect(toothed(s)).toBe(0);
    for (const s of [0.5, 0.75]) expect(toothed(s)).toBeGreaterThan(60);
    // in between more and more strips come off one, never all at once
    const rising = [0.25, 0.3, 0.35, 0.4, 0.45, 0.5].map(toothed);
    for (let i = 1; i < rising.length; i++) {
      expect(rising[i]).toBeGreaterThanOrEqual(rising[i - 1]);
      expect(rising[i] - rising[i - 1]).toBeLessThan(0.55 * toothed(0.5));
    }
    expect(rising[2]).toBeGreaterThan(0);
    expect(rising[3]).toBeLessThan(rising[5]);
    const spec = { ...tapeSpec('clear', 50, 19, '#f4f1e6', 0, 7, 0.35, tapeHand(0.5)), ends: [1, 1] as [1, 1] };
    expect(tapeProfile({ ...spec, jag: 2 }).data).toEqual(tapeProfile({ ...spec, jag: 0 }).data);
  });

  it('is exactly straight and square at God-like: no tear, no angle, no wrinkles, no lifted end', () => {
    for (const kind of kinds)
      for (let seed = 1; seed <= 12; seed++) {
        const spec = mk(kind, seed, 1);
        expect(spec.ends).toEqual([0, 0]);
        expect(spec.endAngles).toEqual([0, 0]);
        expect(spec.creases).toEqual([]);
        expect(spec.bubbles).toEqual([]);
        expect(spec.lift[0]).toBe(0);
        expect(spec.lift[2]).toBe(0);
        const d = tapeProfile(spec).data;
        for (let i = 0; i < d.length; i++) expect(d[i]).toBe(0);
      }
  });

  it('shows more and stronger wrinkles the worse the hand, the same wrinkles every time', () => {
    let n0 = 0, n1 = 0, n3 = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const a = mk('masking', seed, 0).creases;
      const b = mk('masking', seed, 0.5).creases;
      const c = mk('masking', seed, 0.75).creases;
      expect(a.length).toBeLessThanOrEqual(MAX_WRINKLES);
      expect(a.length).toBeGreaterThanOrEqual(b.length);
      expect(b.length).toBeGreaterThanOrEqual(c.length);
      expect(mk('masking', seed, 0).creases).toEqual(a);
      n0 += a.length;
      n1 += b.length;
      n3 += c.length;
    }
    expect(n0).toBeGreaterThan(n1);
    expect(n1).toBeGreaterThan(n3);
  });

  it('has more jagged ends, more bubbles, a stronger taper, more pressure unevenness and more curl as the skill drops', () => {
    let j0 = 0, j2 = 0, b0 = 0, b2 = 0, c0 = 0, c2 = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const a = mk('masking', seed, 0), b = mk('masking', seed, 0.5), c = mk('masking', seed, 0.75);
      expect(a.press!).toBeGreaterThan(b.press!);
      expect(a.bubbles.length).toBeGreaterThanOrEqual(b.bubbles.length);
      expect(b.bubbles.length).toBeGreaterThanOrEqual(c.bubbles.length);
      j0 += rough(a); j2 += rough(b);
      b0 += a.bubbles.length; b2 += c.bubbles.length;
      c0 += a.lift[0] + a.lift[2]; c2 += c.lift[0] + c.lift[2];
    }
    expect(j0).toBeGreaterThan(j2);
    expect(b0).toBeGreaterThan(b2);
    expect(c0).toBeGreaterThan(c2);
  });

  it('keeps the same strip, bubbles and taper every time (deterministic) and none at God-like', () => {
    for (let seed = 1; seed <= 10; seed++) {
      expect(mk('clear', seed, 0.2)).toEqual(mk('clear', seed, 0.2));
      const g = mk('clear', seed, 1);
      expect([g.press, g.jag, g.bubbles.length]).toEqual([0, 0, 0]);
    }
  });

  it('leaves a strip without a hand exactly as before (no hand fields at all)', () => {
    const s = tapeSpec('masking', 60, 19, '#e6d9b3', 0, 7);
    expect([s.tear, s.waver, s.fold]).toEqual([undefined, undefined, undefined]);
  });
});

describe('automatic tape-corners strips follow the skill', () => {
  it('are specced with the hand of the piece skill (not the plain look)', () => {
    expect(gluePassSource).toMatch(/tapeHand\(ladder\)/);
    expect(gluePassSource).toMatch(/tapeSpec\(feel\.kind[^\n]*, hand(, ductLongTearPick\(s\.seed\))?\)/);
  });

  it('look rougher at Daycare than at Master and exactly clean at God-like', () => {
    const a = tapeSpec('clear', 30, 12, '#f4f1e6', 0, 9, 0.4, tapeHand(0));
    const m = tapeSpec('clear', 30, 12, '#f4f1e6', 0, 9, 0.4, tapeHand(0.75));
    const g = tapeSpec('clear', 30, 12, '#f4f1e6', 0, 9, 0.4, tapeHand(1));
    expect(rough(a)).toBeGreaterThan(rough(m));
    expect(g.creases).toEqual([]);
    expect(g.endAngles).toEqual([0, 0]);
  });
});
