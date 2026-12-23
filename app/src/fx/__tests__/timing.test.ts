/** DOC-148, 159, 163, 172, 174, 176, 177, 179, 183: when and where. */
import { describe, expect, it } from 'vitest';
import { kinks, putBackDamage } from '../damage';
import { clearance, CLEAR_MM, restOf } from '../rest';
import { FADE_MS, jerky, JUMP_FADE_MS, poseMs, posedTime, reverseMs, reverseTime, stagger, timelineFor } from '../timing';
import { DISPOSALS, REMOVALS, type Outcome } from '../types';
import { mulberry32 } from '../../util/random';

const o = (over: Partial<Outcome> = {}): Outcome => ({ removal: 'peel', disposal: 'aside', seed: 5, corner: 0, scrap: 0, parts: 1, tempo: 0, ...over });

describe('timeline', () => {
  it('DOC-172: off the card within 400 ms, 160-850 ms in all, undo in at most 400 ms, reduced motion in at most 100 ms', () => {
    for (const removal of REMOVALS) for (const disposal of DISPOSALS) for (const diag of [8, 60, 300]) for (const tempo of [0, 1]) for (let seed = 0; seed < 20; seed++)
      for (const kind of ['paper', 'sticker', 'tape'] as const) {
        const t = timelineFor(o({ removal, disposal, seed, tempo }), diag, kind);
        expect(t.removeMs).toBeLessThanOrEqual(400);
        expect(t.totalMs).toBeGreaterThanOrEqual(160);
        expect(t.totalMs).toBeLessThanOrEqual(850);
        expect(reverseMs(t.totalMs)).toBeLessThanOrEqual(400);
      }
    expect(FADE_MS).toBeLessThanOrEqual(100);
    expect(JUMP_FADE_MS).toBe(120);
  });
  it('DOC-159: a brisk hand is never slower', () => {
    for (let seed = 0; seed < 50; seed++) {
      let was = Infinity;
      for (const tempo of [0, 0.3, 0.6, 1]) { const t = timelineFor(o({ removal: 'rip', disposal: 'crumple', seed, tempo }), 80, 'paper').totalMs; expect(t).toBeLessThanOrEqual(was); was = t; }
    }
  });
  it('DOC-148: each stage varies by 8 % at most', () => {
    const l = Array.from({ length: 200 }, (_, seed) => timelineFor(o({ seed }), 80, 'paper').removeMs);
    const mid = 180 + (290 - 180) * 0.4;
    expect(Math.min(...l)).toBeGreaterThanOrEqual(mid * 0.92 - 0.01);
    expect(Math.max(...l)).toBeLessThanOrEqual(mid * 1.08 + 0.01);
    expect(Math.max(...l) / Math.min(...l)).toBeGreaterThan(1.1);
  });
  it('DOC-176: an undo runs from the end back to the start', () => {
    expect(reverseTime(0, 300, 600)).toBe(600);
    expect(reverseTime(300, 300, 600)).toBe(0);
    let was = Infinity;
    for (let t = 0; t <= 300; t += 10) { const v = reverseTime(t, 300, 600); expect(v).toBeLessThanOrEqual(was); was = v; }
  });
  it('DOC-177: in For keeps it comes back in snaps, always forwards', () => {
    let was = 0, still = 0;
    for (let i = 0; i <= 200; i++) { const v = jerky(i / 200, 9); expect(v).toBeGreaterThanOrEqual(was - 1e-12); if (v === was) still++; was = v; }
    expect(was).toBe(1);
    expect(still).toBeGreaterThan(60);
  });
  it('DOC-174: poses of 125, 83 and 42 ms at low skill, smooth above, and the end pose is always reached', () => {
    expect([0, 0.25, 0.5, 0.75, 1].map(poseMs)).toEqual([125, 83, 42, 0, 0]);
    expect(posedTime(130, 125, 400)).toBe(125);
    expect(posedTime(399, 125, 400)).toBe(375);
    expect(posedTime(400, 125, 400)).toBe(400);
    expect(posedTime(130, 0, 400)).toBe(130);
  });
  // stagger() marks up to FULL_MAX (10) pieces full; the delete stage (fx/overlay/stage.ts MOST_FULL) then keeps the 4 largest
  it('DOC-179: top piece first, 25-45 ms apart, last start within 300 ms; stagger() marks the 10 largest full', () => {
    for (const n of [1, 2, 6, 12, 40]) {
      const s = stagger(Array.from({ length: n }, (_, i) => ({ id: `p${i}`, z: i, areaMm2: (i * 7) % 11 })));
      expect(s[0].id).toBe(`p${n - 1}`);
      expect(s[n - 1].startMs).toBeLessThanOrEqual(300);
      for (let i = 1; i < n; i++) { const g = s[i].startMs - s[i - 1].startMs; expect(g).toBeLessThanOrEqual(45); if (s[i].startMs < 300) expect(g).toBeGreaterThanOrEqual(25); }
      expect(s.filter((x) => x.full).length).toBe(Math.min(n, 10));
    }
  });
});

describe('rest', () => {
  it('DOC-183: clear of the card for 300 random pieces, the same every time', () => {
    const rng = mulberry32(4);
    const card = { wMm: 127, hMm: 178 };
    for (let i = 0; i < 300; i++) {
      const from: [number, number] = [rng() * 160 - 15, rng() * 210 - 15];
      const r = 2 + rng() * 120;
      const out = o({ seed: Math.floor(rng() * 1e9), disposal: DISPOSALS[i % 6] });
      const a = restOf(out, from, r, card, i % 4);
      expect(clearance(a.at, r, card)).toBeGreaterThanOrEqual(CLEAR_MM - 1e-9);
      expect(restOf(out, from, r, card, i % 4)).toEqual(a);
    }
  });
});

describe('damage', () => {
  it('DOC-177: each outcome has its damage', () => {
    expect(putBackDamage(o({ removal: 'rip', scrap: 0.2 }), 'printer')).toEqual({ hinge: false, missing: 0.2, crumpleSeed: null, seams: 0 });
    expect(putBackDamage(o({ disposal: 'crumple' }), 'printer').crumpleSeed).toBe(5);
    expect(putBackDamage(o({ disposal: 'tear-up', parts: 4 }), 'printer').seams).toBe(3);
    const bent = Array.from({ length: 100 }, (_, i) => o({ removal: 'bend', seed: i * 9973 }));
    expect(bent.some((b) => kinks(b, 'cardstock'))).toBe(true);
    expect(bent.every((b) => kinks(b, 'cardstock'))).toBe(false);
    expect(bent.some((b) => kinks(b, 'printer'))).toBe(false);
    expect(putBackDamage(o(), 'printer')).toEqual({ hinge: false, missing: 0, crumpleSeed: null, seams: 0 });
  });
});
