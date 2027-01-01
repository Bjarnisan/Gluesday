/** Which view a page starts with (view.ts keeps it). By itself and without an import: start.ts asks before anything of the program is there. */
export type StartView = 'ask' | 'quick' | 'full';
export const START_VIEW_KEY = 'gluesday.startView';

export const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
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

/** For this page. */
export const firstView = (): StartView =>
  // the full app's own browser tests (development server only) open a page as new as a first start; they mean the full app
  typeof location === 'undefined' ? 'full' : startView(location.search, read(START_VIEW_KEY), import.meta.env.DEV && navigator.webdriver === true);

/** "How do you want to start?" is what this page shows first. */
export const asksFirst = (): boolean => firstView() === 'ask' && !new URLSearchParams(location.search).has('raytest');
