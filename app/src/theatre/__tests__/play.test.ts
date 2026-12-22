import { describe, expect, it } from 'vitest';
import { poseAt, writePlay, type Thing } from '../play';

const thing = (id: string, role: Thing['role'], name: string, x = 0, y = 0): Thing => ({ id, role, name, x, y, w: 60, h: 80 });
const a: Thing[] = [thing('t', 'tree', 'Christmas tree', -20), thing('b', 'prop', 'Bauble', 60), thing('s', 'sky', 'Gold star', 70, 160), thing('l', 'letter', 'M', 0, 60)];
const b: Thing[] = [thing('d', 'figure', 'Dog', 10), thing('r', 'figure', 'Rabbit', -60), thing('h', 'house', 'House', 50), thing('l', 'letter', 'W', 0, 60)];

describe('the little play', () => {
  it('is the same for the same card', () => {
    expect(writePlay(a, 0.5)).toEqual(writePlay(structuredClone(a), 0.5));
  });
  it('differs between cards', () => {
    expect(writePlay(a, 0.5).lines).not.toEqual(writePlay(b, 0.5).lines);
  });
  it('keeps the story at every skill; only the stagehand changes', () => {
    const young = writePlay(a, 0), master = writePlay(a, 0.8), god = writePlay(a, 1);
    expect(young.trouble).toBe(master.trouble);
    expect(young.mistakes).toContain('curtain sticks');
    expect(young.mistakes).toContain('a thread snaps');
    expect(young.mistakes).toContain('a tree falls over');
    expect(master.mistakes).toEqual([]);
    expect(god.mistakes).toEqual([]);
  });
  it('has keys in time order and finite poses', () => {
    for (const skill of [0, 0.5, 1]) {
      const p = writePlay(b, skill);
      for (const tr of p.tracks) {
        for (let i = 1; i < tr.keys.length; i++) expect(tr.keys[i].t).toBeGreaterThan(tr.keys[i - 1].t);
        for (let t = 0; t <= p.duration; t += 0.25) for (const v of Object.values(poseAt(tr, t, p.clumsy))) expect(Number.isNaN(v)).toBe(false);
      }
    }
  });
  it('can play an empty-handed card', () => {
    expect(writePlay([thing('l', 'letter', 'A', 0, 60)], 0).tracks.length).toBe(1);
  });
});
