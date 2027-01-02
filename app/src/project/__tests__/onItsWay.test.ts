// While a card that was said yes to is not on the screen yet, the page does nothing but that (onItsWay.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import autosave from '../autosave.ts?raw';
import question from '../lastCardQuestion.ts?raw';
import { FIRST_PICTURE_MS, LONGEST_MS, cardComes, cardSeen, firstPictureWaits, onItsWay, openingEnded, questionComes, questionThere } from '../onItsWay';

// (a browser that has the drawing programs from before; otherwise all of this is silent)
const here = vi.hoisted(() => ({ kept: true }));
vi.mock('../../render/screenShown', async (real) => ({ ...(await real<object>()), programsKept: () => here.kept }));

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

  it('where the drawing programs are made for the first time nothing waits for it', () => {
    here.kept = false;
    questionComes();
    cardComes('empty');
    expect([firstPictureWaits(), onItsWay()]).toEqual([false, false]);
    here.kept = true;
  });

  it('both questions say so, and that it ended however it ended', () => {
    expect(autosave).toMatch(/cardComes\(.*\);\n.*restoreRecoveryNow\(\)\.finally\(\(\) => openingEnded\(/);
    expect(question).toMatch(/cardComes\(/);
    expect(question).toMatch(/\} finally \{\n\s+openingEnded\(/);
  });
});
