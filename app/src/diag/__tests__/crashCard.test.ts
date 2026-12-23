import { describe, expect, it } from 'vitest';
import { belongsToSession, crashNoteCards, noteLead, noteSessionCard } from '../crashCard';
import type { MarkerStep } from '../../project/history/format';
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

describe('noteLead: which autosave the crash note leads with (crash walk-through 23 Dec)', () => {
  const x = { name: 'Old card', layers: 2, savedAt: 1000 };
  const xPrev = { name: 'Old card', layers: 1, savedAt: 500 };
  const marker = (card: string, t: number, o: Partial<MarkerStep> = {}): MarkerStep => ({
    card,
    name: 'Opened card',
    savedName: null,
    fileName: null,
    head: { id: null, label: null, at: null, depth: 0, redo: 0 },
    did: { action: 'load', label: null, t },
    load: { kind: 'open', t, offset: 0, steps: 3 },
    ...o,
  });
  const none = { card: null, earlier: null };

  it('a saved card opened right before the crash leads; the autosave of the card before it is offered beside it', () => {
    const m = marker('p-y', 2000, { savedName: 'Opened card' });
    const lead = noteLead({ kind: 'saved', card: 'p-y', savedName: 'Opened card', name: 'Opened card' }, { card: x, earlier: xPrev, unrelated: false, details: { card: x, earlier: xPrev }, marker: m, recordCard: 'p-x' });
    expect(lead.card).toBeNull();
    expect(lead.earlier).toBeNull();
    expect(lead.also).toMatchObject({ name: 'Old card', which: 'recovery' });
    expect(lead.lostCard).toBeNull();
  });

  it('the same for a card from a file; only an earlier copy left: that one is offered', () => {
    const m = marker('p-y', 2000, { fileName: 'y.gluesday' });
    const lead = noteLead({ kind: 'file', card: 'p-y', fileName: 'y.gluesday', name: 'Opened card', steps: 3 }, { card: null, earlier: xPrev, unrelated: false, details: { card: null, earlier: xPrev }, marker: m, recordCard: null });
    expect(lead.also).toMatchObject({ layers: 1, which: 'recovery-prev' });
    expect(lead.earlier).toBeNull();
  });

  it("the card's own unsaved autosave always leads, even next to a saved file", () => {
    const m = marker('p-x', 900, { savedName: 'Old card', did: { action: 'edit', label: 'Add Star', t: 900 } });
    const lead = noteLead({ kind: 'saved', card: 'p-x', savedName: 'Old card', name: 'Old card' }, { card: x, earlier: null, unrelated: false, details: { card: x, earlier: null }, marker: m, recordCard: 'p-x' });
    expect(lead.card).toBe(x);
    expect(lead.also).toBeNull();
    // not known which card the autosave is: it is not pushed aside
    expect(noteLead({ kind: 'saved', card: 'p-y', savedName: 'Y', name: 'Y' }, { card: x, earlier: null, unrelated: false, details: { card: x, earlier: null }, marker: m, recordCard: null }).card).toBe(x);
  });

  it('a new card that was never autosaved: named, and the autosave is the card before it', () => {
    const lead = noteLead({ kind: 'record' }, { card: x, earlier: null, unrelated: false, details: { card: x, earlier: null }, marker: marker('p-new', 1500, { name: 'New card', did: { action: 'edit', label: 'Add Star', t: 1500 } }), recordCard: 'p-x' });
    expect(lead.card).toBe(x);
    expect(lead.lostCard).toBe('New card');
    // the marker's card is the autosave's: nothing lost
    expect(noteLead({ kind: 'record' }, { card: x, earlier: null, unrelated: false, details: none, marker: marker('p-x', 1500), recordCard: 'p-x' }).lostCard).toBeNull();
    // an older marker than the autosave (cannot be the newer card): not claimed
    expect(noteLead({ kind: 'record' }, { card: x, earlier: null, unrelated: false, details: none, marker: marker('p-new', 800), recordCard: 'p-x' }).lostCard).toBeNull();
  });

  it("another session's card stays beside the note as before", () => {
    const lead = noteLead({ kind: 'saved', card: 'p-y', savedName: 'Y', name: 'Y' }, { card: null, earlier: null, unrelated: true, details: { card: x, earlier: null }, marker: null, recordCard: null });
    expect(lead.also).toMatchObject({ name: 'Old card', which: 'recovery' });
  });
});

describe('noteSessionCard: the name in "while you were working on …"', () => {
  it("the marker's card, not the last autosave's (a card opened seconds before the crash)", () => {
    expect(noteSessionCard({ name: 'Walk K' }, { name: 'My card', layers: 0 })).toEqual({ name: 'Walk K', layers: 0 });
    expect(noteSessionCard(null, { name: 'My card', layers: 2 })).toEqual({ name: 'My card', layers: 2 });
    expect(noteSessionCard(undefined, null)).toBeNull();
  });
});
