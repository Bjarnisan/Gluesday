// While a card that was said yes to is not on the screen yet, the page does nothing but that (onItsWay.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import autosave from '../autosave.ts?raw';
import question from '../lastCardQuestion.ts?raw';
import { FIRST_PICTURE_MS, LONGEST_MS, cardComes, cardSeen, firstPictureWaits, onItsWay, openingEnded, questionComes, questionThere } from '../onItsWay';

describe('a card is on its way', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['performance'] }));
  afterEach(() => (cardComes('end'), openingEnded('end'), vi.useRealTimers()));

  it('from the press until it is seen: a picture of the card before says nothing', () => {
    expect(onItsWay()).toBe(false);
    cardComes('empty');
    cardSeen(undefined);
    cardSeen('empty');
    expect(onItsWay()).toBe(true);
    openingEnded('trees'); // (it is the card now, but not drawn yet)
    expect(onItsWay()).toBe(true);
    cardSeen('trees');
    expect(onItsWay()).toBe(false);
  });

  it('until nothing came of it', () => {
    cardComes('empty');
    openingEnded('empty');
    expect(onItsWay()).toBe(false);
  });

  it('not for ever, and the first picture of all waits only a moment', () => {
    cardComes('empty');
    expect(firstPictureWaits()).toBe(true);
    vi.advanceTimersByTime(FIRST_PICTURE_MS);
    expect([firstPictureWaits(), onItsWay()]).toEqual([false, true]);
    vi.advanceTimersByTime(LONGEST_MS);
    expect(onItsWay()).toBe(false);
  });

  it('a question that is about to come goes before the picture of the empty card, for a moment at most', () => {
    questionComes();
    expect([firstPictureWaits(), onItsWay()]).toEqual([true, false]);
    questionThere();
    expect(firstPictureWaits()).toBe(false);
    questionComes();
    vi.advanceTimersByTime(FIRST_PICTURE_MS / 2);
    questionComes(); // (said twice: not longer for it)
    vi.advanceTimersByTime(FIRST_PICTURE_MS / 2);
    expect(firstPictureWaits()).toBe(false);
    questionThere();
  });

  it('both questions say so, and that it ended however it ended', () => {
    expect(autosave).toMatch(/cardComes\(.*\);\n.*restoreRecoveryNow\(\)\.finally\(\(\) => openingEnded\(/);
    expect(question).toMatch(/cardComes\(/);
    expect(question).toMatch(/\} finally \{\n\s+openingEnded\(/);
  });
});
