/** The mark that the arrow keys move over the photo on the cutting mat (keyMark.ts). In a browser: tests/ui/matkeys.mjs. */
import { describe, expect, it } from 'vitest';
import { bringIn, LEAP_PX, moveMark, placeOf, STEP_PX } from './keyMark';

describe('the mark of the arrow keys', () => {
  it('goes a step on screen, a leap with Shift: zoomed in, so much finer over the photo', () => {
    expect(moveMark([100, 50], 'ArrowRight', false, 1, 400, 300)).toEqual([100 + STEP_PX, 50]);
    expect(moveMark([100, 50], 'ArrowUp', true, 1, 400, 300)).toEqual([100, 50 - LEAP_PX]);
    expect(moveMark([100, 50], 'ArrowDown', false, 4, 400, 300)).toEqual([100, 50 + STEP_PX / 4]);
  });
  it('stays on the photo, and leaves every other key alone', () => {
    expect(moveMark([3, 298], 'ArrowLeft', true, 1, 400, 300)).toEqual([0, 298]);
    expect(moveMark([3, 298], 'ArrowDown', true, 1, 400, 300)).toEqual([3, 299]);
    for (const key of ['a', 'Enter', 'Tab', ' ', 'Home']) expect(moveMark([3, 3], key, false, 1, 400, 300)).toBeNull();
  });
  it('the mat moves along only where the mark would go under what lies over it', () => {
    expect(bringIn(500, 1000, 80, 350)).toBe(0);
    expect(bringIn(60, 1000, 80, 350)).toBe(48);
    expect(bringIn(700, 1000, 80, 350)).toBe(-78);
  });
  it('says where it is, and whether that is selected', () => {
    expect(placeOf([100, 75], 400, 300, true)).toBe('25 percent from the left, 25 percent from the top, selected');
  });
});
