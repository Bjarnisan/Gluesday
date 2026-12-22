/** Keyboard of the kit's radio groups: ChoiceChips and TicketStrip. */
import type React from 'react';

/**
 * Where a key takes the focus in a group of `n` radio buttons from the one at `cur`: the index to go to (the arrow
 * keys step and wrap, Home and End jump), or null for any other key.
 */
export function radioTarget(key: string, cur: number, n: number): number | null {
  if (n <= 0 || cur < 0 || cur >= n) return null;
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (cur + 1) % n;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (cur + n - 1) % n;
    case 'Home':
      return 0;
    case 'End':
      return n - 1;
    default:
      return null;
  }
}

/**
 * Key handling of a ChoiceChips or TicketStrip group: the arrow keys, Home and End move the focus to another chip and pick it.
 * `options` are the group's values in order (the chips are the radio buttons under the event's current target).
 */
export function chipsKeyDown<T extends string>(e: React.KeyboardEvent<HTMLElement>, options: { value: T }[], value: T, onChange: (v: T) => void): void {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const chips = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'));
  const from = chips.indexOf((e.target as HTMLElement).closest<HTMLElement>('[role="radio"]') as HTMLElement);
  const to = radioTarget(e.key, from, chips.length);
  if (to === null) return;
  // (the arrow keys must not also nudge the selected piece on the card)
  e.preventDefault();
  e.stopPropagation();
  if (to === from) return;
  chips[to].focus();
  const v = options[to]?.value;
  if (v !== undefined && v !== value) onChange(v);
}
