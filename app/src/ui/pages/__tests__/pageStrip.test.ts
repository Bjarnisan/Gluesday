import { describe, expect, it } from 'vitest';
import { stripLift } from '../PageStrip';

/** Sizes as measured in the app; `left` is from the left side of the card view. */
const strip = { left: 112, width: 528 };
const controls = (viewWidth: number) => ({ left: viewWidth - 14 - 311, height: 42 });

describe('the page strip and the view controls share the bottom of the card view', () => {
  it('moves up by the height of the controls when both do not fit side by side', () => {
    for (const view of [504, 704, 904, 972]) expect(stripLift(strip, controls(view)), String(view)).toBe(50);
  });
  it('stays at the bottom when they do', () => {
    for (const view of [973, 1104, 1404]) expect(stripLift(strip, controls(view)), String(view)).toBe(0);
  });
});
