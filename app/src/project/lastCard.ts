/**
 * Which card was opened or saved last, whichever came later: remembered for the question at the next start
 * (lastCardQuestion.ts). Its name and when it last changed, in this browser only; never the card, never a picture of it.
 */
export interface LastCard {
  /** 'saved': one of the program's own saved cards. 'file': a file on the computer; only the person can point to it again. */
  kind: 'saved' | 'file';
  name: string;
  /** When it last changed; 0 = not known. */
  at: number;
}

export const LAST_CARD_KEY = 'gluesday.lastCard';
/** This window only: "Update" is about to load the page again, and this card is to come back without a question (NFR-209). */
export const REOPEN_KEY = 'gluesday.reopen';

/** Names as Windows sees them: large and small letters are the same file. */
export const sameName = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

export function lastCard(): LastCard | null {
  try {
    const c = JSON.parse(localStorage.getItem(LAST_CARD_KEY) ?? 'null') as Partial<LastCard> | null;
    if (!c || (c.kind !== 'saved' && c.kind !== 'file') || typeof c.name !== 'string' || !c.name) return null;
    return { kind: c.kind, name: c.name, at: typeof c.at === 'number' && Number.isFinite(c.at) && c.at > 0 ? c.at : 0 };
  } catch {
    return null; // no storage, or not ours: nothing is asked
  }
}

/** `at` 0: not known now; what was known about the same card stays. */
export function rememberCard(kind: LastCard['kind'], name: string, at = 0): void {
  try {
    const was = at ? null : lastCard();
    localStorage.setItem(LAST_CARD_KEY, JSON.stringify({ kind, name, at: at || (was?.kind === kind && sameName(was.name, name) ? was.at : 0) }));
  } catch {
    try {
      localStorage.removeItem(LAST_CARD_KEY); // full: an older card must not pass for the last one
    } catch {
      /* no storage */
    }
  }
}

/** The saved card is gone. */
export function forgetCard(name: string): void {
  const was = lastCard();
  if (was?.kind !== 'saved' || !sameName(was.name, name)) return;
  try {
    localStorage.removeItem(LAST_CARD_KEY);
  } catch {
    /* no storage */
  }
}
