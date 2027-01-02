import { describe, expect, it } from 'vitest';
import { handOfCard } from '../../fonts/handwriting/hands';
import { adventOf, christmasEve, defaultAdvent, doorDay, normalizeAdvent, openOn, targetDay } from '../../model/advent';
import { createProject } from '../../model/factory';
import type { Project, TextLayer } from '../../model/types';
import { olderLook, toNewestLook } from '../../project/newestLook';
import { packProject, unpackProject } from '../../project/zip';
import { autoFill } from '../content';
import { layoutDoors, overlap, type Box } from '../layout';
import { plainPiece } from '../plan';
import { wrapLines } from '../slips';
import { slipLayers } from '../written';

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
  const apart = (plan: { box: Box }[]) => plan.every((d, i) => plan.every((q, j) => i === j || overlap(d.box, q.box) === 0));
  const middle = (b: Box) => [(b[0] + b[2]) / 2 / 127, (b[1] + b[3]) / 2 / 178] as const;
  it('lays the others out around a dragged door, and moves only those in its way', () => {
    const before = layoutDoors(127, 178, o);
    const after = layoutDoors(127, 178, { ...o, moved: { '3': middle(before[10].box) } });
    expect(apart(after)).toBe(true);
    expect(middle(after[2].box)[0]).toBeCloseTo(middle(before[10].box)[0], 1);
    expect(after[10].box).not.toEqual(before[10].box);
    const shifted = after.filter((d, i) => i !== 2 && d.box.join() !== before[i].box.join());
    expect(shifted.length).toBeLessThanOrEqual(3);
    const off = layoutDoors(127, 178, { ...o, moved: { '3': [2, 0.5] } });
    expect(off[2].box[2]).toBeLessThanOrEqual(127);
  });
  it('never overlaps doors, with several dragged onto one spot, at 24, 12, 7 and 24 again', () => {
    const moved = { '1': [0.5, 0.5], '2': [0.5, 0.5], '7': [0.52, 0.51], '12': [0.1, 0.9], '24': [0.5, 0.45] } as const;
    for (const skill of [0, 0.6]) {
      const first = layoutDoors(127, 178, { ...o, skill, moved });
      for (const doors of [24, 12, 7]) {
        const plan = layoutDoors(127, 178, { ...o, skill, doors, moved });
        expect(plan).toHaveLength(doors);
        expect(apart(plan)).toBe(true);
      }
      expect(layoutDoors(127, 178, { ...o, skill, moved })).toEqual(first);
    }
  });
  it('spreads the doors over the whole card', () => {
    for (const doors of [12, 24]) {
      const plan = layoutDoors(127, 178, { ...o, keepClear: [], doors });
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) expect(plan.some((d) => middle(d.box)[0] > x / 2 && middle(d.box)[0] < (x + 1) / 2 && middle(d.box)[1] > y / 2 && middle(d.box)[1] < (y + 1) / 2)).toBe(true);
    }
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

describe('a plain piece', () => {
  // 100 pixels: these colours inside the cut, `outside` of them cut away
  const picture = (colours: [number, number, number][], outside: number) =>
    new Uint8ClampedArray([...Array.from({ length: 100 - outside }, (_, i) => [...colours[i % colours.length], 255]).flat(), ...new Array<number>(outside * 4).fill(0)]);
  it('is a cut-out of one colour, not a whole photograph and not a cut-out of many', () => {
    expect(plainPiece(picture([[40, 120, 60]], 40))).toBe(true);
    expect(plainPiece(picture([[40, 120, 60]], 0))).toBe(false);
    expect(plainPiece(picture([[40, 120, 60], [200, 150, 90], [20, 20, 20]], 40))).toBe(false);
    // one colour with the grain of a photograph
    expect(plainPiece(picture([[100, 100, 100], [112, 108, 104]], 40))).toBe(false);
  });
});

describe('saved with the project', () => {
  it('keeps the choices through a save and a load, and leaves the key off a card without them', () => {
    const p = createProject();
    expect(unpackProject(packProject(p, [])).project.advent).toBeUndefined();
    p.advent = { ...defaultAdvent(p), date: '2027-03-09', doors: 7, behind: { '7': { kind: 'words', text: 'Look up.' }, '2': { kind: 'auto', shuffle: 2 } }, at: { '1': [0.25, 0.5] } };
    expect(unpackProject(packProject(p, [])).project.advent).toEqual(p.advent);
  });

  it('writes a calendar made now as new writing is, and one saved before that with the pen it had', () => {
    const p = createProject();
    p.advent = { ...defaultAdvent(p), behind: { '1': { kind: 'words', text: 'Look up.' } } };
    expect(p.advent.written).toEqual({ e: 4, flow: 2, bite: 1, dent: 2, hand: handOfCard(p.id) });
    const pen = (q: Project) => (slipLayers(q, adventOf(q), 'Look up.', 200, 200, 400, 300, 3)[1] as TextLayer).written;
    expect(pen(p)).toEqual({ v: 1, tool: 'felt', ...p.advent.written });
    // (a long text on a small slip: with a finer pen, or its letters fill up)
    const small = 'There is hot cocoa waiting for you in the kitchen, and the good biscuits are behind the bread.';
    const tool = (q: Project) => (slipLayers(q, adventOf(q), small, 100, 100, 260, 260, 3)[1] as TextLayer).written!.tool;
    expect(tool(p)).toBe('ballpoint');
    // as an earlier version saved it: no word of how it is written
    const { written: _, ...before } = p.advent, old = unpackProject(packProject({ ...p, advent: before }, [])).project;
    expect(old.advent).toEqual(before);
    expect(pen(old)).toEqual({ v: 1, tool: 'felt' });
    expect(tool(old)).toBe('felt');
    // made as things look now, when asked to; the hand stays the one it had
    expect(olderLook(old).items.map((i) => i.id)).toEqual(['pens']);
    const now = toNewestLook(old);
    expect(now.advent).toEqual({ ...before, written: { e: 4, flow: 2, bite: 1, dent: 2 } });
    expect(toNewestLook(now)).toBe(now);
    // (what this version does not know is left out)
    const odd = { ...p, advent: { ...before, written: { e: 9, flow: 3, bite: 1, dent: 3, hand: 'nobody' } } } as unknown as Project;
    expect(unpackProject(packProject(odd, [])).project.advent!.written).toEqual({ bite: 1 });
  });
});
