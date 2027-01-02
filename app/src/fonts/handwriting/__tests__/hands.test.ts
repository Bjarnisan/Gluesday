/** Whose handwriting it is (WrittenText.hand): each hand has every character, looks like itself, and a card keeps to one. */
import { describe, expect, it } from 'vitest';
import { createProject, createTextLayer } from '../../../model/factory';
import type { HandId, Project } from '../../../model/types';
import { packProject, unpackProject } from '../../../project/zip';
import { expand } from '../alphabet';
import { HAND_IDS, HANDS, handOfCard, nextHand } from '../hands';
import { writeText, type WriteOptions } from '../write';

const ALL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZÆØÅÄÖÜÉ abcdefghijklmnopqrstuvwxyzæøåäöüéß 0123456789 .,!?\'-&:;"()/+=…';
const opts = (text: string, hand: HandId | undefined, skill = 0.5, seed = 1): WriteOptions => ({
  text, skill, seed, handSeed: 7, tool: 'felt', sizeMm: 8, maxWidthMm: 170, align: 'left', letterSpacing: 0, lineSpacing: 1.6, wonkiness: 0.4, colorOf: () => '#222222', flow: 1, hand,
});
const typed = (t: string) => [...t.normalize('NFC')].map((c) => expand(c)).join('').replace(/\s/g, '');
const wide = (w: ReturnType<typeof writeText>) => w.box[2] - w.box[0];
/** Mean lean of the long down strokes, mm to the right per mm up. */
const lean = (hand: HandId) => {
  const s = writeText(opts('l l l l l l', hand, 1)).strokes.map((q) => q.points);
  return s.reduce((a, p) => a + (p[0][0] - p[Math.floor(p.length * 0.6)][0]) / (p[Math.floor(p.length * 0.6)][1] - p[0][1]), 0) / s.length;
};

describe('the hands', () => {
  it('have every character, at any skill', () => {
    for (const hand of HAND_IDS) for (const skill of [0, 0.25, 0.5, 1]) {
      const w = writeText(opts(ALL, hand, skill));
      expect(w.lines.join(''), hand).toBe(typed(ALL));
      for (const s of w.strokes) for (const p of s.points) expect(p.every(Number.isFinite), hand).toBe(true);
    }
  });

  it('leave ink for every letter by itself, within its line', () => {
    for (const hand of HAND_IDS) for (const ch of ALL.replace(/\s/g, '')) {
      const w = writeText(opts(ch, hand, 1));
      expect(w.strokes.length, `${hand} ${ch}`).toBeGreaterThan(0);
      expect(w.box[3] - w.box[1], `${hand} ${ch}`).toBeLessThan(8 * 2.1);
      expect(wide(w), `${hand} ${ch}`).toBeLessThan(8 * 2);
    }
  });

  it('put no dot under an accent', () => {
    // (the letter and its accent; a dot would be a third stroke)
    for (const hand of HAND_IDS) expect(writeText(opts('í', hand, 1)).strokes.length, hand).toBe(2);
  });

  it('look like themselves: narrow and leaning, round and upright, joined, capitals', () => {
    const line = (h: HandId) => writeText(opts('minimum hello', h, 1));
    expect(wide(line('narrow'))).toBeLessThan(0.85 * wide(line('round')));
    expect(lean('narrow')).toBeGreaterThan(lean('round') + 0.15);
    expect(writeText(opts('minimum', 'school', 1)).strokes.length).toBeLessThan(writeText(opts('minimum', 'round', 1)).strokes.length / 2 + 2);
    // small capitals: a small e has as many strokes as a big one, and is lower
    const small = writeText(opts('e', 'capitals', 1)), big = writeText(opts('E', 'capitals', 1));
    expect(small.strokes.length).toBe(big.strokes.length);
    expect((small.box[3] - small.box[1]) / (big.box[3] - big.box[1])).toBeLessThan(0.85);
  });

  it('are hardly told apart in a child, who prints', () => {
    const strokes = (h: HandId) => writeText(opts('minimum', h, 0.2)).strokes.length;
    expect(strokes('school')).toBe(strokes('round'));
  });

  it('has shapes only for letters that are one character', () => {
    for (const h of Object.values(HANDS)) for (const k of Object.keys(h.own)) expect([...k].length).toBe(1);
  });

  it('writing without a hand, and the plain one, is the writing there was', () => {
    for (const skill of [0, 0.5, 1]) expect(writeText(opts('Hei på deg, gran', 'plain', skill))).toEqual(writeText(opts('Hei på deg, gran', undefined, skill)));
  });
});

describe('a card', () => {
  const written = (p: Project, hand?: HandId) => {
    const l = createTextLayer(p, 'Hi');
    l.written = { v: 1, tool: 'felt', flow: 1, bite: 1, ...(hand ? { hand } : {}) };
    return l;
  };
  it('has a hand of its own, always the same one, and all of them come up', () => {
    const got = new Map<HandId, number>();
    for (let i = 0; i < 500; i++) got.set(handOfCard(`card${i}`), (got.get(handOfCard(`card${i}`)) ?? 0) + 1);
    expect([...got.keys()].sort()).toEqual([...HAND_IDS].sort());
    for (const n of got.values()) expect(n).toBeGreaterThan(60);
    expect(handOfCard('card1')).toBe(handOfCard('card1'));
  });
  it('is written on by whoever wrote on it before', () => {
    const p = createProject();
    expect(nextHand(p)).toBe(handOfCard(p.id));
    p.layers = [written(p, 'narrow'), written(p, 'school')];
    expect(nextHand(p)).toBe('school');
    // (a card with writing from before the hands goes on in that hand)
    p.layers = [written(p)];
    expect(nextHand(p)).toBe('plain');
  });
  it('keeps the hand when it is saved, and lets go of one it does not know', () => {
    const p = createProject();
    p.layers = [written(p, 'hurried'), written(p, 'nobody' as HandId), written(p)];
    // (and the mark of a pen that takes hold of its sheet: only those there are)
    for (const bite of [2, 3]) p.layers.push({ ...written(p), written: { v: 1, tool: 'felt', bite: bite as 1 } });
    const back = unpackProject(packProject(p, [])).project.layers.map((l) => (l.kind === 'text' ? [l.written?.hand, l.written?.bite] : []));
    expect(back).toEqual([['hurried', 1], [undefined, 1], [undefined, 1], [undefined, 2], [undefined, undefined]]);
  });
});
