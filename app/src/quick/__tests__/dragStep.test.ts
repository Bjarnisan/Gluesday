/**
 * The quick stage's drag (quick/QuickStage.tsx `up`): it writes the card once, at release, through placePart. Each drag is
 * its own undo step (project/history/coalesce.ts): two drags of the same thing one right after the other used to merge
 * into one step, as did a drag right after the arrow keys moved it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { endCoalesce, useStore } from '../../state/store';
import { beginDrag, endDrag } from '../../project/history/coalesce';
import { placePart, setAskFirst, startCard } from '../actions';

vi.mock('../note', () => ({ ensureNote: () => Promise.resolve() })); // it draws, and there is no canvas here

const st = () => useStore.getState();

/** What QuickStage's `up` does for a drag that moved. */
function dragTo(role: string, at: [number, number], k = 1): void {
  const token = beginDrag();
  try {
    placePart(role, at, k);
  } finally {
    endDrag(token);
  }
}

beforeEach(() => {
  setAskFirst(() => Promise.reject(new Error('asked')));
  startCard({ theme: 'birthday', skill: 'weekend', lang: 'en' });
  endCoalesce();
});
afterEach(() => endCoalesce());

describe('a drag on the quick stage is one undo step', () => {
  it('two drags of the same thing, one right after the other, are two steps', () => {
    const before = st().past.length;
    dragTo('hero', [40, 120]);
    dragTo('hero', [60, 100]);
    expect(st().past.length - before).toBe(2);
  });

  it('a drag right after the arrow keys is a step of its own; the arrow keys still merge among themselves', () => {
    const before = st().past.length;
    placePart('hero', [41, 120], 1); // arrow key
    placePart('hero', [42, 120], 1); // arrow key, held
    expect(st().past.length - before).toBe(1);
    dragTo('hero', [80, 80]);
    expect(st().past.length - before).toBe(2);
  });
});
