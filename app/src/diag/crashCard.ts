/**
 * Which autosaved card the crash note may call "the card you were working on" (pure, tested).
 *
 * The startup check offers the crashed window's own card first, but when that window left nothing
 * to restore (it crashed before its first autosave, or its card was saved) the offered card may be
 * another window's, or an older one nobody answered. Such a card is NOT named in the crash note: it
 * is offered afterwards with the ordinary "Unsaved work found!" note instead.
 */
import type { SessionRecord } from './session';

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
