/**
 * Which of the two ways into Gluesday is on screen: the quick card or the full app. Asked once, at the first start; after that the one used
 * last opens. Read before anything else of the program (main.tsx), so nothing of the store or of a card is asked for here (entry.ts has that).
 */
import { create } from 'zustand';

export type StartView = 'ask' | 'quick' | 'full';
export const START_VIEW_KEY = 'gluesday.startView';
const NOTE_KEY = 'gluesday.quickNoteSeen';

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private window: ask again next time */
  }
};

/** The view a page starts with. `?view=` wins and is not remembered. */
export function startView(search: string, remembered: string | null, automated: boolean): StartView {
  const q = new URLSearchParams(search);
  const v = q.get('view');
  if (v === 'ask' || v === 'quick' || v === 'full') return v;
  // links that open something in the full app
  if (q.has('dialog') || q.has('demo')) return 'full';
  if (remembered === 'quick' || remembered === 'full') return remembered;
  return automated ? 'full' : 'ask';
}

interface QuickEntry {
  view: StartView;
  /** The one-time note in the full app, for someone who comes from the quick card. */
  note: boolean;
}

export const useQuickEntry = create<QuickEntry>(() => ({
  // the full app's own browser tests (development server only) open a page as new as a first start; they mean the full app
  view: typeof location === 'undefined' ? 'full' : startView(location.search, read(START_VIEW_KEY), import.meta.env.DEV && navigator.webdriver === true),
  note: false,
}));

/** Switches, and remembers it for the next start. */
export function setStartView(view: 'quick' | 'full'): void {
  write(START_VIEW_KEY, view);
  useQuickEntry.setState({ view });
}

/** The same card with every tool. The note is shown the first time only. */
export function openInFull(): void {
  useQuickEntry.setState({ note: read(NOTE_KEY) === null });
  setStartView('full');
}

export function closeNote(): void {
  write(NOTE_KEY, '1');
  useQuickEntry.setState({ note: false });
}
