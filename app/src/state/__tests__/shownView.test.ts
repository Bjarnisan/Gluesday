/** What the page lays over the card goes with the picture on the screen, not with the wheel (NFR-189). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { followPictures, NO_PICTURE_MS, shownView, viewAsked, viewDrawn } from '../shownView';
import { useStore } from '../store';

const A = { zoom: 1, panX: 10, panY: 20 }, B = { zoom: 1.5, panX: 4, panY: 5 }, C = { zoom: 2, panX: 0, panY: 1 };
const ask = (v: typeof A): void => (useStore.getState().setUi(v), viewAsked());
let off = (): void => {}, can = true;

beforeEach(() => {
  vi.useFakeTimers();
  can = true;
  ask(A);
  off = followPictures(() => can);
});
afterEach(() => (off(), vi.useRealTimers()));

it('stays with the picture until the next one is drawn, and then takes that one, not the newest view', () => {
  ask(B);
  expect(shownView()).toEqual(A);
  ask(C);
  viewDrawn(B);
  expect(shownView()).toEqual(B);
  viewDrawn(C);
  expect(shownView()).toEqual(C);
});

it('is the same object while nothing moves (a page drawn from it is not drawn again)', () => {
  const v = shownView();
  viewDrawn({ ...A });
  expect(shownView()).toBe(v);
});

it('follows the store at once while no picture can be drawn, and when nobody draws', () => {
  can = false;
  ask(B);
  expect(shownView()).toEqual(B);
  off();
  ask(C);
  expect(shownView()).toEqual(C);
});

it('goes on without the picture when none comes', () => {
  ask(B);
  vi.advanceTimersByTime(NO_PICTURE_MS - 1);
  expect(shownView()).toEqual(A);
  vi.advanceTimersByTime(2);
  expect(shownView()).toEqual(B);
});
