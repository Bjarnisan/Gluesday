import { describe, expect, it } from 'vitest';
import { belongsToSession, crashNoteCards } from '../crashCard';
import type { SessionRecord } from '../session';

const NOW = 1_800_000_000_000;
const crashed: SessionRecord = { id: 's-crash', startedAt: NOW - 600_000, lastBeat: NOW - 1000, state: 'crashed', project: { name: 'Foo', layers: 3, savedName: 'Foo', dirty: false } };
const card = (name: string, session?: string, savedAt = NOW - 5000) => ({ name, layers: 2, savedAt, session });

describe('crash note: whose card is it (critic F4 / E2E-1)', () => {
  it('the crashed window’s own card is named', () => {
    const c = crashNoteCards({ card: card('Mine', 's-crash'), earlier: card('Mine', 's-crash') }, crashed);
    expect(c.card?.name).toBe('Mine');
    expect(c.earlier?.name).toBe('Mine');
    expect(c.unrelated).toBe(false);
  });

  it('another window’s (or an old) card is not called “the card you were working on”; the saved card is offered instead', () => {
    const c = crashNoteCards({ card: card('Bar (two days ago)', 's-old'), earlier: null }, crashed);
    expect(c.card).toBeNull();
    expect(c.savedCard).toBe('Foo');
    expect(c.unrelated).toBe(true);
  });

  it('older versions’ records (no session) count when written after the session started', () => {
    expect(belongsToSession(card('x', undefined, NOW - 1000), crashed)).toBe(true);
    expect(belongsToSession(card('x', undefined, NOW - 9_000_000), crashed)).toBe(false);
    expect(belongsToSession(null, crashed)).toBe(false);
  });

  it('nothing autosaved and nothing saved: nothing to offer', () => {
    const c = crashNoteCards({ card: null, earlier: null }, { ...crashed, project: { name: 'New', layers: 0, savedName: null, dirty: true } });
    expect(c).toEqual({ card: null, earlier: null, savedCard: null, unrelated: false });
  });
});
