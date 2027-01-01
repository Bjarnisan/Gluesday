// FIRST: session marker (crash detection) + the log, before any other app module is evaluated
import './diag/boot';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './fonts/loadFonts';
import { getLogger, stackOf } from './diag/log';
import { AskPage } from './quick/AskPage';
import { useQuickEntry } from './quick/view';
import { dress, dressPapers, rememberedTheme } from './ui/theme/dress';

/**
 * What is read before anything can be seen, so it stays small (util/__tests__/later.test.tsx says what may be in it): the log, React, and
 * "How do you want to start?". All else is program.tsx. A new browser sees the question first and the program is run behind it; everybody
 * else waits for the program, whose files are on their way from the beginning.
 */
type Program = typeof import('./program');
let program: Program | null = null;
const read = (): Promise<Program> => import('./program').then((p) => (program = p));
const late = (): Promise<typeof import('./quick/AskLast')> => read().then(() => import('./quick/AskLast'));

/** Once what is on the page has been painted (or the page is out of sight, where nothing is). */
function painted(then: () => void, frames = 2): () => void {
  let off = false;
  const go = (): void => void (off || ((off = true), then()));
  const timer = setTimeout(go, 300);
  const next = (left: number): void => void requestAnimationFrame(() => (left > 1 ? next(left - 1) : setTimeout(go, 0)));
  next(frames);
  return () => void ((off = true), clearTimeout(timer));
}

/** The question, for as long as it stands, and the program beside it: nothing on the page is put there a second time when that comes. */
function FirstPage() {
  const view = useQuickEntry((s) => s.view);
  const [theme] = useState(rememberedTheme);
  const [there, setThere] = useState<{ Program: Program['Program']; ask: Awaited<ReturnType<typeof late>> } | null>(null);
  const [failed, fail] = useState<{ error: unknown } | null>(null);
  if (failed) throw failed.error; // (the program did not come: the page says so)
  useEffect(() => painted(() => void late().then((ask) => setThere({ Program: program!.Program, ask }), (error: unknown) => fail({ error }))), []);
  return (
    <>
      {view === 'ask' && <AskPage theme={theme} more={there?.ask ?? null} choose={(v) => void late().then((ask) => ask.begin(v), (error: unknown) => fail({ error }))} />}
      {there && view === 'ask' && <there.ask.BehindAsk />}
      {there && <there.Program />}
    </>
  );
}

/** An error before the program is there to say it well. */
function plainError(error: unknown): void {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  getLogger().write('error', 'render', `The program did not start: ${text}`, undefined, { stack: stackOf(error) });
  const p = document.createElement('p');
  p.setAttribute('role', 'alert');
  p.style.cssText = 'padding: 24px; font: 20px/1.4 sans-serif';
  p.textContent = `Gluesday could not start. Close this page, start Gluesday again, and it goes on where it was. (${text})`;
  document.getElementById('root')!.replaceChildren(p);
}

const root = createRoot(document.getElementById('root')!, {
  onUncaughtError: (error, info) => (program ? program.errors.onUncaughtError(error, info) : setTimeout(plainError, 0, error)),
  onCaughtError: (error, info) => program?.errors.onCaughtError(error, info),
  onRecoverableError: (error, info) => program?.errors.onRecoverableError(error, info),
});
if (useQuickEntry.getState().view === 'ask' && !new URLSearchParams(location.search).has('raytest')) {
  const theme = rememberedTheme();
  dress(theme);
  void dressPapers(theme).catch(() => {}); // (the program asks again)
  root.render(<StrictMode><FirstPage /></StrictMode>);
} else {
  const begin = (): void => void read().then(async (p) => {
    await p.prepare();
    root.render(<StrictMode><p.Program /></StrictMode>);
  }).catch(plainError);
  // (the frame of the last start is seen first: run at once, the program took the page's time before the browser had painted it, in one start of two)
  if (document.querySelector('[data-shell]')) painted(begin, 1);
  else begin();
}
