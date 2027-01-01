/** What falls on the desk may be seen one picture after the card; what leaves it may not (desk/ui/follows.ts). */
import { expect, it } from 'vitest';
import type { Project } from '../../model/types';
import { deskMayFollow } from '../ui/follows';

const card = (id: string, events: string[], tidy = 0): Pick<Project, 'id' | 'desk'> => ({ id, desk: { events: events.map((e) => ({ id: e })), tidy } as never });

it('offcuts that fall, or that changed with their piece, may come a picture later', () => {
  expect(deskMayFollow(card('a', ['s1']), card('a', ['s1', 's2', 's3']))).toBe(true);
  expect(deskMayFollow(card('a', ['s1']), card('a', ['s1']))).toBe(true);
  expect(deskMayFollow({ id: 'a' } as never, card('a', ['s1']))).toBe(true);
});
it('a scrap that goes back on the card, a tidy-up, a desk swept clean and another card come at once', () => {
  expect(deskMayFollow(card('a', ['s1', 's2']), card('a', ['s1']))).toBe(false);
  expect(deskMayFollow(card('a', ['s1', 's2']), card('a', ['s1', 's3', 's4']))).toBe(false);
  expect(deskMayFollow(card('a', ['s1']), card('a', ['s1'], 1))).toBe(false);
  expect(deskMayFollow(card('a', ['s1']), { id: 'a' } as never)).toBe(false);
  expect(deskMayFollow(card('a', ['s1']), card('b', ['s1', 's2']))).toBe(false);
});
