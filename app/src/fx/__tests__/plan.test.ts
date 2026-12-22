/** DOC-140, 141, 164, 178, 180, 183: one plan tells the card, the moving picture and the desk the same story. */
import { describe, expect, it } from 'vitest';
import { areaSamples, inRings, ringBounds } from '../rip';
import { clearance } from '../rest';
import { chooseOutcome, letterOutcome } from '../outcome';
import { cornerPoint, deskPieces, planPiece, type PlanArgs } from '../plan';
import { hashSeed } from '../../util/random';
import type { Corner, Outcome, Pt } from '../types';

const card = { wMm: 148, hMm: 210 };
const rect = (x: number, y: number, w: number, h: number): Pt[][] => [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]];
const out = (o: Partial<Outcome>): Outcome => ({ removal: 'peel', disposal: 'aside', seed: 7, corner: 0, scrap: 0, parts: 1, tempo: 0, ...o });
const plan = (o: Partial<Outcome>, more: Partial<PlanArgs> = {}) => planPiece({ id: 'a', layerId: 'a', kind: 'paper', outcome: out(o), paper: 'printer', rings: rect(40, 60, 60, 45), rotation: 0, grainAngle: 0.2, card, ...more });
const share = (part: Pt[][], whole: Pt[][]): number => {
  const all = areaSamples(whole, 60);
  return all.filter(([x, y]) => inRings(part, x, y)).length / all.length;
};

describe('plans', () => {
  it('DOC-140: the scrap has the share that was drawn, and scrap and parts fill the piece without a gap or an overlap', () => {
    for (let i = 0; i < 12; i++) {
      const scrap = 0.08 + 0.03 * i;
      const p = plan({ removal: 'rip', disposal: 'aside', scrap, seed: hashSeed('s', i), corner: (i % 4) as Corner });
      expect(Math.abs(share(p.scrap!.outline, p.rings) - scrap)).toBeLessThan(0.07);
      const pts = areaSamples(p.rings, 50);
      const times = pts.map(([x, y]) => [p.scrap!.outline, ...p.parts.map((q) => q.outline)].filter((r) => inRings(r, x, y)).length);
      expect(times.filter((n) => n !== 1).length / pts.length).toBeLessThan(0.03);
    }
  });

  it('DOC-141: the curl starts at the corner of the outcome, also on a turned piece', () => {
    const a = 0.6;
    const turned = rect(-30, -20, 60, 40).map((r) => r.map(([x, y]): Pt => [70 + x * Math.cos(a) - y * Math.sin(a), 90 + x * Math.sin(a) + y * Math.cos(a)]));
    for (const corner of [0, 1, 2, 3] as const) {
      const want = turned[0][corner];
      const got = cornerPoint(turned, a, corner);
      expect(Math.hypot(got[0] - want[0], got[1] - want[1])).toBeLessThan(1e-6);
      const p = plan({ corner }, { rings: turned, rotation: a });
      expect(p.start).toEqual(got);
      // and it is pulled across the piece
      expect(Math.cos(p.pull - Math.atan2(90 - got[1], 70 - got[0]))).toBeGreaterThan(0.95);
    }
  });

  it('a recorded tear is cut where the piece lies, not at the corner of the card', () => {
    const at: [number, number] = [90, 140];
    const rings: [number, number][][] = [[[60, 120], [120, 120], [120, 160], [60, 160]]];
    const torn: [number, number][] = [[-31, 0], [0, 2], [31, 0]];
    const outcome = { removal: 'rip', disposal: 'aside', seed: 1, corner: 0, scrap: 0, parts: 2, tempo: 0.5 } as const;
    for (const flipX of [false, true]) {
      const p = planPiece({ id: 'a', layerId: 'a', kind: 'paper', outcome, paper: 'cardstock', rings, rotation: 0, grainAngle: 0, card: { wMm: 127, hMm: 178 }, torn, origin: at, flipX });
      expect(p.parts).toHaveLength(2);
      for (const q of p.parts) expect(Math.max(...q.outline[0].map((v) => v[1])) - Math.min(...q.outline[0].map((v) => v[1]))).toBeLessThan(25);
    }
  });

  it('a torn piece has as many parts as its outcome says', () => {
    for (const parts of [2, 3, 4] as const) expect(plan({ disposal: 'tear-up', parts }).parts).toHaveLength(parts);
  });

  it('DOC-183: over 300 random pieces every part comes to rest clear of the card', () => {
    for (let i = 0; i < 300; i++) {
      const u = (k: string): number => (hashSeed('place', k, i) % 1000) / 1000;
      const o = chooseOutcome({ kind: 'paper', mode: 'stuck', glued: true, glue: 'pva', paper: 'magazine', wMm: 40, hMm: 30, skill: 0.4, pace: u('p'), frustration: u('f'), seed: i });
      const p = plan(o, { outcome: o, rings: rect(u('x') * 130 - 10, u('y') * 190 - 10, 15 + 60 * u('w'), 15 + 60 * u('h')) });
      for (const q of p.parts) expect(clearance(q.rest.at, q.radiusMm, card)).toBeGreaterThan(0);
    }
  });

  it('DOC-178, 183: the desk hears of every part with its outline; nothing of a Cut', () => {
    const p = plan({ removal: 'rip', disposal: 'crumple', scrap: 0.2 });
    const d = deskPieces(p, 'step', 'printer');
    expect(d.map((x) => x.form)).toEqual(['ball']);
    expect(d[0].at).toEqual(p.parts[0].rest.at);
    expect(JSON.stringify(d)).not.toMatch(/tempo|pace|frustration/);
    // (the corner that stays behind for a moment goes with its piece: no scrap of its own)
    expect(p.scrap).not.toBeNull();
    expect(deskPieces(plan({ removal: 'lift', disposal: 'hand' }), 'step', 'printer')).toEqual([]);
    expect(deskPieces(plan({ removal: 'wipe', disposal: 'gone' }), 'step', 'printer')).toEqual([]);
  });

  it('DOC-149: the same plan every time', () => {
    const o = { removal: 'rip', disposal: 'crumple', scrap: 0.2, parts: 2 } as const;
    expect(plan(o)).toEqual(plan(o));
  });
});

describe('letters', () => {
  it('DOC-180: each letter varies, none is crumpled, and only some tear in a rip', () => {
    const word = out({ removal: 'rip', disposal: 'crumple', scrap: 0.2 });
    const l = Array.from({ length: 200 }, (_, i) => letterOutcome(word, String(i), 12));
    expect(new Set(l.map((o) => o.seed)).size).toBe(200);
    expect(l.some((o) => o.disposal === 'crumple' || o.disposal === 'tear-up')).toBe(false);
    const torn = l.filter((o) => o.removal === 'rip').length / l.length;
    expect(torn).toBeGreaterThan(0.3);
    expect(torn).toBeLessThan(0.6);
    expect(letterOutcome(word, '3', 12)).toEqual(l[3]);
    expect(letterOutcome(out({ removal: 'lift', disposal: 'hand' }), '1', 12)).toMatchObject({ removal: 'lift', disposal: 'hand' });
  });
});
