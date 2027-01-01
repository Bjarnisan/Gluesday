// FIRST: session marker (crash detection) + the log, before any other app module is evaluated
import './diag/boot';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './fonts/loadFonts';
import { plainError } from './diag/plainError';
import { AskPage } from './quick/AskPage';
import { useQuickEntry } from './quick/view';
import { dress, dressPapers, rememberedTheme } from './ui/theme/dress';

/**
 * What is read before anything can be seen in a new browser, so it stays small (util/__tests__/later.test.tsx says what may be in it): the log, React,
 * and "How do you want to start?". The program is run behind it. Only where that question is asked: every other start goes to program.tsx (start.ts).
 */
type Program = typeof import('./program');
let program: Program | null = null;
const read = (): Promise<Program> => import('./program').then((p) => (program = p));
const late = (): Promise<typeof import('./quick/AskLast')> => read().then(() => import('./quick/AskLast'));

/** Once what is on the page has been painted (or the page is out of sight, where nothing is). */
function painted(then: () => void): () => void {
  let off = false;
  const go = (): void => void (off || ((off = true), then()));
  const timer = setTimeout(go, 300);
  requestAnimationFrame(() => requestAnimationFrame(go));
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

/** (Called, and nothing happens by itself: this file is built into one with what the program shares with it, and that is read at every start.) */
export function run(): void {
  const root = createRoot(document.getElementById('root')!, {
    onUncaughtError: (error, info) => (program ? program.errors.onUncaughtError(error, info) : setTimeout(plainError, 0, error)),
    onCaughtError: (error, info) => program?.errors.onCaughtError(error, info),
    onRecoverableError: (error, info) => program?.errors.onRecoverableError(error, info),
  });
  const theme = rememberedTheme();
  dress(theme);
  void dressPapers(theme).catch(() => {}); // (the program asks again)
  root.render(<StrictMode><FirstPage /></StrictMode>);
}
