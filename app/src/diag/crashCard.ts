/**
 * Which autosaved card the crash note may call "the card you were working on" (pure, tested).
 *
 * The startup check offers the crashed window's own card first, but when that window left nothing
 * to restore (it crashed before its first autosave, or its card was saved) the offered card may be
 * another window's, or an older one nobody answered. Such a card is NOT named in the crash note: it
 * is offered afterwards with the ordinary "Unsaved work found!" note instead.
 */
import type { SessionRecord } from './session';
import type { CrashSubject, MarkerStep } from '../project/history/format';

export interface CardInfoLike {
  name: string;
  layers: number;
  savedAt: number;
  /** The window (session) that wrote it; absent in older versions' autosaves. */
  session?: string;
}

/** Whether an autosaved card was written by session `s` (older records: written after it started). */
export function belongsToSession(r: CardInfoLike | null | undefined, s: Pick<SessionRecord, 'id' | 'startedAt'>): boolean {
  if (!r) return false;
  if (r.session) return r.session === s.id;
  return r.savedAt >= s.startedAt;
}

export interface CrashNoteCards<T extends CardInfoLike> {
  /** The crashed window's autosaved card, or null. */
  card: T | null;
  /** Its earlier copy, or null. */
  earlier: T | null;
  /** The crashed window's card was saved and had nothing new: its name (offer to open it again). */
  savedCard: string | null;
  /** The offered card belongs to another (older or other-window) session: offer it separately. */
  unrelated: boolean;
}

export function crashNoteCards<T extends CardInfoLike>(d: { card: T | null; earlier: T | null }, s: SessionRecord): CrashNoteCards<T> {
  const own = belongsToSession(d.card ?? d.earlier, s);
  const card = own ? d.card : null;
  const earlier = own ? d.earlier : null;
  const sp = s.project;
  const savedCard = !card && sp && sp.savedName && !sp.dirty ? sp.savedName : null;
  return { card, earlier, savedCard, unrelated: !own && !!(d.card || d.earlier) };
}

type NoteCard = { name: string; layers: number; savedAt: number };

export interface NoteLead<T extends NoteCard> {
  /** The autosave the note leads with (restore it), or null. */
  card: T | null;
  earlier: T | null;
  /** An unsaved autosave that is not the card the note leads with: "Restore the unsaved X instead", then the corner note. */
  also: (T & { which: 'recovery' | 'recovery-prev' }) | null;
  /** The window had moved on to a new card that was never autosaved (its name): the autosave is the card before it. */
  lostCard: string | null;
}

/**
 * Which autosave the crash note leads with (pure, tested). The step marker is written at every load, the autosave 2.5 s
 * after a change: when the window crashed right after opening a saved card or a file (the open-guard case, DOC-022), the
 * crashed window's autosave is still the card BEFORE it. The note then leads with the opened card (subject 'saved' /
 * 'file') and offers that autosave beside it, like another session's. A new card that was never autosaved cannot be
 * brought back: the note says so and offers the autosave of the card before it.
 */
export function noteLead<T extends NoteCard>(
  subject: CrashSubject,
  a: { card: T | null; earlier: T | null; unrelated: boolean; details: { card: T | null; earlier: T | null }; marker: MarkerStep | null; recordCard: string | null },
): NoteLead<T> {
  const withWhich = (main: T | null, prev: T | null) => (main ? { ...main, which: 'recovery' as const } : prev ? { ...prev, which: 'recovery-prev' as const } : null);
  if (a.unrelated) return { card: a.card, earlier: a.earlier, also: withWhich(a.details.card, a.details.earlier), lostCard: null };
  // (only when the autosave is known to be another card than the marker's: its own unsaved changes always lead)
  const otherCard = a.card ? !!a.marker && !!a.recordCard && a.marker.card !== a.recordCard : !!a.earlier;
  if ((subject.kind === 'saved' || subject.kind === 'file') && otherCard) return { card: null, earlier: null, also: withWhich(a.card, a.earlier), lostCard: null };
  const m = a.marker;
  const lostCard = subject.kind === 'record' && a.card && m && a.recordCard && m.card !== a.recordCard && m.did.t > a.card.savedAt ? m.name : null;
  return { card: a.card, earlier: a.earlier, also: null, lostCard };
}

/**
 * The card the crashed window was on, for the note's "while you were working on …": the step marker's, written at every
 * load and step; session.project only from the next autosave, so right after opening a card it still names the card
 * before it (crash walk-through 23 Dec: "while you were working on “My card”" about a saved card just opened).
 */
export function noteSessionCard(marker: Pick<MarkerStep, 'name'> | null | undefined, sp: { name: string; layers: number } | null | undefined): { name: string; layers: number } | null {
  if (marker) return { name: marker.name, layers: sp?.layers ?? 0 };
  return sp ? { name: sp.name, layers: sp.layers } : null;
}
