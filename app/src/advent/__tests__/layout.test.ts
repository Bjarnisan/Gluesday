import { describe, expect, it } from 'vitest';
import { christmasEve, defaultAdvent, doorDay, normalizeAdvent, openOn, targetDay } from '../../model/advent';
import { createProject } from '../../model/factory';
import { packProject, unpackProject } from '../../project/zip';
import { autoFill } from '../content';
import { layoutDoors, overlap, type Box } from '../layout';
import { wrapLines } from '../slips';

const clear: Box[] = [[10, 8, 117, 40], [45, 48, 82, 95]];
const hiddenPart = (b: Box) => clear.reduce((s, k) => s + overlap(b, k), 0) / ((b[2] - b[0]) * (b[3] - b[1]));
const o = { keepClear: clear, skill: 0.6, seed: 1, doors: 24 };

describe('advent doors', () => {
  it('lays 7, 12 or 24 doors, apart from each other and off the face and the greeting', () => {
    for (const doors of [7, 12, 24]) {
      for (const seed of [1, 7, 20261201]) {
        const plan = layoutDoors(127, 178, { ...o, seed, doors });
        expect(plan.map((d) => d.day)).toEqual(Array.from({ length: doors }, (_, i) => i + 1));
        expect(new Set(plan.map((d) => d.label)).size).toBe(doors);
        for (const d of plan) {
          expect(hiddenPart(d.box)).toBeLessThan(0.17);
          for (const q of plan) if (q !== d) expect(overlap(d.box, q.box)).toBe(0);
        }
      }
    }
  });
  it('moves a dragged door, keeps it on the card, and leaves the others alone', () => {
    const before = layoutDoors(127, 178, o);
    const after = layoutDoors(127, 178, { ...o, moved: { '3': [2, 0.5] } });
    expect(after[2].box[2]).toBeLessThanOrEqual(127);
    expect(after[2].box).not.toEqual(before[2].box);
    expect(after.filter((_, i) => i !== 2).map((d) => d.box)).toEqual(before.filter((_, i) => i !== 2).map((d) => d.box));
  });
  it('at Daycare two doors share a number and one opens the wrong way', () => {
    const plan = layoutDoors(127, 178, { ...o, skill: 0, seed: 5 });
    expect(new Set(plan.map((d) => d.label)).size).toBe(23);
    expect(plan.filter((d) => d.hinge === 'top')).toHaveLength(1);
  });
});

describe('the days', () => {
  it('counts to the coming Christmas Eve, or to the day chosen', () => {
    expect(targetDay({ date: null }, [2026, 12, 22])).toEqual(christmasEve(2026));
    expect(targetDay({ date: null }, [2026, 12, 25])).toEqual(christmasEve(2027));
    expect(targetDay({ date: '2027-03-09' }, [2026, 12, 22])).toEqual([2027, 3, 9]);
  });
  it('opens one door a day, the last on the day', () => {
    expect(openOn([2026, 12, 24], 24, [2026, 12, 22])).toBe(22);
    expect(openOn([2026, 12, 24], 7, [2026, 12, 1])).toBe(0);
    expect(openOn([2026, 12, 24], 7, [2027, 1, 5])).toBe(7);
    expect(doorDay([2027, 3, 3], 7, 1)).toEqual([2027, 2, 25]);
  });
  it('does not trust what a file says', () => {
    const got = normalizeAdvent({ v: 1, date: '2026-02-31', doors: 400, behind: { '1': { kind: 'photo', assetId: 'gone' }, '2': { kind: 'words', text: 'x'.repeat(999) }, '99': { kind: 'words', text: 'no' } }, at: { '1': [5, -1] } }, {})!;
    expect(got.date).toBeNull();
    expect(got.doors).toBe(24);
    expect(Object.keys(got.behind)).toEqual(['2']);
    expect((got.behind['2'] as { text: string }).text).toHaveLength(200);
    expect(got.at['1']).toEqual([1, 0]);
    expect(normalizeAdvent({ v: 2 }, {})).toBeNull();
  });
});

describe('what the program puts behind the doors', () => {
  it('has a candle last, no Christmas things on another day, and shuffles one door only', () => {
    const base = { seed: 9, doors: 24, feast: false, pictures: false, shuffled: () => 0 };
    const a = autoFill(base);
    expect(a[23].kind).toBe('candle');
    expect(a.some((x) => x.kind === 'flake' || x.kind === 'piece' || x.kind === 'photo')).toBe(false);
    const b = autoFill({ ...base, shuffled: (n) => (n === 1 ? 1 : 0) });
    expect(b[0]).not.toEqual(a[0]);
    expect(b[2].kind).toBe(a[2].kind);
  });
  it('wraps words and breaks a word too long for the slip', () => {
    expect(wrapLines('one two three', 7, (s) => s.length)).toEqual(['one two', 'three']);
    expect(wrapLines('abcdefghij', 4, (s) => s.length)).toEqual(['abcd', 'efgh', 'ij']);
  });
});

describe('saved with the project', () => {
  it('keeps the choices through a save and a load, and leaves the key off a card without them', () => {
    const p = createProject();
    expect(unpackProject(packProject(p, [])).project.advent).toBeUndefined();
    p.advent = { ...defaultAdvent(p.id), date: '2027-03-09', doors: 7, behind: { '7': { kind: 'words', text: 'Look up.' }, '2': { kind: 'auto', shuffle: 2 } }, at: { '1': [0.25, 0.5] } };
    expect(unpackProject(packProject(p, [])).project.advent).toEqual(p.advent);
  });
});
