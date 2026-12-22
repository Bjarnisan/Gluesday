import { dropPose, stickPose, mannerOf as manner2 } from '../arriveMotion';
import { cardChange } from '../change';
import { describe, expect, it } from 'vitest';
import { arrivals, arrivePose, arriveStarts, carryLift, GLUE_MS, mannerOf, SETTLE_MS, settlePose } from '../arriveMotion';
import type { CardChange } from '../change';

const change = (over: Partial<CardChange>): CardChange => ({ kind: 'edit', stepId: 's', gone: [], back: ['a'], ...over });

describe('placing and moving', () => {
  it('comes in lifted and ends exactly on its spot, at every skill', () => {
    for (const s of [0, 0.5, 1]) {
      const m = mannerOf(s);
      expect(m.ms).toBeGreaterThanOrEqual(400);
      expect(m.ms).toBeLessThanOrEqual(600);
      expect(arrivePose(0, m).lift).toBeGreaterThan(10);
      expect(arrivePose(1, m)).toMatchObject({ dx: 0, dy: 0, lift: 0, rot: 0, push: 0 });
    }
  });

  it('a small child comes down higher, more askew and without settling; a master softly', () => {
    const low = mannerOf(0), high = mannerOf(1);
    expect(low.height).toBeGreaterThan(high.height);
    expect(low.tilt).toBeGreaterThan(high.tilt);
    expect(low.ms).toBeLessThan(high.ms);
    expect(arrivePose(0.61, low).lift).toBe(0);
    expect(arrivePose(0.61, high).lift).toBeGreaterThan(0);
  });

  it('letters follow one another and all are down within a second', () => {
    for (const n of [1, 9, 60]) {
      const starts = arriveStarts(n, mannerOf(1));
      expect(starts[n - 1] + GLUE_MS + mannerOf(1).ms).toBeLessThanOrEqual(1000);
      starts.slice(1).forEach((s, i) => expect(s).toBeGreaterThan(starts[i]));
    }
  });

  it('a carried piece lifts, a stuck one a moment later, and settles flat', () => {
    expect(carryLift(60, false)).toBeGreaterThan(0);
    expect(carryLift(60, true)).toBe(0);
    expect(carryLift(1000, true)).toBe(14);
    expect(settlePose(SETTLE_MS, 14)).toEqual({ lift: 0, push: 0 });
  });

  it('only what a hand just put on the card arrives', () => {
    expect(arrivals(change({}), 'Add shape')).toEqual(['a']);
    expect(arrivals(change({ kind: 'undo' }), 'Delete')).toEqual([]);
    expect(arrivals(change({ stepId: '' }), 'Add shape')).toEqual([]);
    expect(arrivals(change({}), 'Glue smear')).toEqual([]);
    expect(arrivals(change({}), 'Move')).toEqual([]);
    expect(arrivals(change({ back: ['1', '2', '3', '4', '5', '6', '7'] }), 'Paste')).toEqual([]);
  });
});

describe('craft box things, stickers and pages', () => {
  it('a dropped thing and a pressed sticker end exactly flat on their spot', () => {
    for (const skill of [0, 0.5, 1]) {
      expect(dropPose(1, manner2(skill))).toEqual({ lift: 0, rot: 0 });
      expect(dropPose(0, manner2(skill)).lift).toBeGreaterThan(0);
      expect(stickPose(1, manner2(skill))).toMatchObject({ lift: 0, rot: 0, push: 0 });
      expect(stickPose(0.7, manner2(skill)).push).toBeGreaterThan(0.5);
    }
  });

  it('turning the page plays no landing', () => {
    const state = (opening: object, ids: string[]) => ({ project: { id: 'p', opening, layers: ids.map((id) => ({ id })) }, past: [], future: [], loaded: { seq: 1 }, ui: { status: '' } }) as never;
    expect(arrivals(cardChange(state({}, ['a']), state({}, ['b', 'c'])), 'Turn page')).toEqual([]);
  });
});
