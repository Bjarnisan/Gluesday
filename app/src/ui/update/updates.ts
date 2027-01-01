/**
 * A newer Gluesday (NFR-207): what the helper knows of it (GET /api/update, backend/updates.py; the page itself never goes
 * online), the two settings, and "Update" (NFR-209): the open card is saved first, the helper fetches and starts the new
 * setup, and the page comes back by itself when the new helper answers. Small on purpose: the menu bar reads it at the
 * start, and the words with their buttons (UpdateSlip.tsx) are fetched only once there is something to say.
 */
import { create } from 'zustand';
import { APP_NAME } from '../kit';
import { REOPEN_KEY } from '../../project/lastCard';
import { useStore } from '../../state/store';

/** The helper's answer. */
export interface UpdateInfo {
  current: string;
  newer: string | null;
  /** This copy can fetch and start the new setup itself. */
  can: boolean;
  how: 'setup' | 'git' | 'download';
  checking: boolean;
  ok: boolean | null;
  phase: 'idle' | 'downloading' | 'installing' | 'failed';
  why: string | null;
  /** Another value: another helper answers. */
  run: string;
}

export const LOOK_KEY = 'gluesday.update.look';
export const LATER_KEY = 'gluesday.update.later';
/** The first question waits until the card has long been on the screen. */
export const FIRST_LOOK_MS = 12_000;
const LOOK_AGAIN_MS = 1500;
const COME_BACK_MS = 10 * 60_000;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function keep(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private window: for this time only */
  }
}

export interface UpdateState {
  look: boolean;
  /** The version "Later" was said to. */
  later: string | null;
  info: UpdateInfo | null;
  step: 'idle' | 'saving' | 'updating';
  /** Why the last try did nothing. */
  problem: string | null;
}

export const useUpdates = create<UpdateState>(() => ({ look: read(LOOK_KEY) !== '0', later: read(LATER_KEY), info: null, step: 'idle', problem: null }));

const set = useUpdates.setState;
const say = (status: string): void => useStore.getState().setUi({ status });
const wait = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms));

async function get(now = false): Promise<UpdateInfo | null> {
  try {
    const r = await fetch(`/api/update${now ? '?now=1' : ''}`, { cache: 'no-store' });
    if (!r.ok) return null;
    const a = (await r.json()) as UpdateInfo;
    return typeof a?.current === 'string' ? a : null;
  } catch {
    return null;
  }
}

/** Asks the helper, and once more while it is still looking. */
async function ask(now = false): Promise<UpdateInfo | null> {
  let a = await get(now);
  for (let i = 0; a?.checking && i < 12; i++) {
    await wait(LOOK_AGAIN_MS);
    a = await get();
  }
  if (a) set({ info: a });
  return a;
}

let scheduled = false;
/** Once per page: the quiet question some seconds after the start, and once a day in a window that stays open. */
export function scheduleLook(): void {
  if (scheduled) return;
  scheduled = true;
  const quiet = (): void => {
    if (useUpdates.getState().look) void ask();
  };
  setTimeout(() => {
    quiet();
    setInterval(quiet, 6 * 60 * 60_000);
  }, FIRST_LOOK_MS);
}

export function toggleLook(): void {
  const look = !useUpdates.getState().look;
  keep(LOOK_KEY, look ? '1' : '0');
  set({ look, problem: null, ...(look ? {} : { info: null }) });
  say(look ? 'Gluesday looks for new versions' : 'Gluesday does not look for new versions');
  if (look) void ask();
}

/** Help > Look now: says what it found, also when "Later" was said to it. */
export async function lookNow(): Promise<void> {
  say('Looking for a new version…');
  const a = await ask(true);
  if (a?.newer) {
    keep(LATER_KEY, '');
    set({ later: null, problem: null });
    say(readyWords(a.newer));
  } else say(!a || a.ok === false ? 'Could not look for a new version. Is the computer online?' : `This is the newest ${APP_NAME}`);
}

/** "1.1.0" is said as "1.1". */
export const shortVersion = (v: string): string => v.replace(/^(\d+\.\d+)\.0$/, '$1');
export const readyWords = (v: string): string => `Version ${shortVersion(v)} is ready`;

export function later(): void {
  const v = useUpdates.getState().info?.newer;
  if (!v) return;
  keep(LATER_KEY, v);
  set({ later: v, problem: null });
}

/** The words "Later" was said to, clicked again. */
export function showAgain(): void {
  keep(LATER_KEY, '');
  set({ later: null });
}

/**
 * The open card is safe: saved as the person saves it (a card never saved is asked a name) and copied by the autosave.
 * False: it is not saved, and nothing may be updated.
 */
export async function saveFirst(): Promise<boolean> {
  try {
    if (useStore.getState().dirty) {
      const io = await import('../../project/io');
      await io.saveProject();
      if (useStore.getState().dirty) return false;
    }
    const autosave = await import('../../project/autosave');
    await autosave.autosaveNow(true);
    return true;
  } catch {
    return false;
  }
}

let reload = (): void => location.reload();
/** (the tests have no page to load again) */
export function setReload(f: () => void): void {
  reload = f;
}

/** The saved card that is open comes back by itself once the page is loaded again (project/lastCardQuestion.ts). */
function reopenAfter(): void {
  const name = useStore.getState().savedName;
  try {
    if (name) sessionStorage.setItem(REOPEN_KEY, name);
  } catch {
    /* the page asks instead */
  }
}

const failed = (problem: string): void => set({ step: 'idle', problem });

export async function startUpdate(): Promise<void> {
  const s = useUpdates.getState();
  let to = s.info?.newer;
  if (!to || !s.info?.can || s.step !== 'idle') return;
  set({ step: 'saving', problem: null });
  if (!(await saveFirst())) return failed('The card was not saved, so nothing was updated.');
  set({ step: 'updating' });
  let run: string;
  try {
    const r = await fetch('/api/update/start', { method: 'POST' });
    const a = (await r.json()) as { version?: string; run?: string; detail?: string };
    if (!r.ok || !a.run) return failed(a.detail ?? 'The update did not start.');
    run = a.run;
    to = a.version ?? to;
    // (the helper asks GitHub afresh: it may fetch a newer one than the notice named)
  } catch {
    return failed('The update did not start.');
  }
  for (const until = Date.now() + COME_BACK_MS; Date.now() < until; ) {
    await wait(LOOK_AGAIN_MS);
    const a = await get(); // (nothing answers while the new version is put in place)
    if (!a) continue;
    if (a.current === to) {
      // what was changed while it was away is saved too
      if (!(await saveFirst())) return failed(`${APP_NAME} is updated. Save your card, then close the window and start ${APP_NAME} again.`);
      reopenAfter();
      return reload();
    }
    if (a.phase === 'failed') return failed(a.why ?? 'The update did not work.');
    if (a.run !== run) return failed(`The update did not work. ${APP_NAME} is as it was.`);
  }
  failed(`The update takes long. Close ${APP_NAME} and start it again.`);
}
