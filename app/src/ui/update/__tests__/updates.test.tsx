/**
 * A newer version (NFR-212, NFR-214): the notice under the version line, "Later" once per version, the switch, and that
 * "Update" saves the card first and does nothing when that fails.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const storage = vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: () => null, length: 0 },
  });
  return data;
});
const did = vi.hoisted(() => ({ log: [] as string[], save: true, autosave: true }));
vi.mock('../../../project/io', async () => {
  const { useStore } = await import('../../../state/store');
  return {
    saveProject: async () => {
      did.log.push('save');
      if (did.save) useStore.setState({ dirty: false });
    },
  };
});
vi.mock('../../../project/autosave', () => ({
  autosaveNow: async () => {
    did.log.push('autosave');
    if (!did.autosave) throw new Error('no room');
    return true;
  },
}));

import { useStore } from '../../../state/store';
import { createProject } from '../../../model/factory';
import { later, lookNow, readyWords, saveFirst, setReload, showAgain, startUpdate, toggleLook, useUpdates, LATER_KEY, LOOK_KEY, type UpdateInfo } from '../updates';
import { UpdateSlip } from '../UpdateSlip';

const info = (over: Partial<UpdateInfo> = {}): UpdateInfo => ({ current: '1.0.0', newer: '1.1.0', can: true, how: 'setup', checking: false, ok: true, phase: 'idle', why: null, run: 'a', ...over });
const answer = (body: object, ok = true): Response => ({ ok, json: async () => body }) as Response;
/** The helper: what each question gets, in turn (the last one stays). */
function helper(start: Response | Error, ...after: (UpdateInfo | Error)[]): void {
  vi.stubGlobal('fetch', async (url: string, o?: RequestInit) => {
    did.log.push(`${o?.method ?? 'GET'} ${url}`);
    const a = o?.method === 'POST' ? start : after.length > 1 ? after.shift()! : after[0];
    if (a instanceof Error) throw a;
    return a && 'json' in a ? a : answer(a as object);
  });
}
const slip = (): string => {
  // (server rendering reads a store's initial state)
  Object.assign(useUpdates.getInitialState(), useUpdates.getState());
  return renderToStaticMarkup(<UpdateSlip />);
};

beforeEach(() => {
  storage.clear();
  did.log = [];
  did.save = did.autosave = true;
  useStore.getState().setProject(createProject(), { resetHistory: true });
  useUpdates.setState({ look: true, later: null, info: info(), step: 'idle', problem: null });
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Lets the waiting and the imports of startUpdate run. */
async function run(p: Promise<unknown>): Promise<void> {
  let done = false;
  void p.then(() => (done = true));
  for (let i = 0; i < 2000 && !done; i++) await vi.advanceTimersByTimeAsync(500);
  await p;
}

describe('the notice', () => {
  it('says the version with Update and Later', () => {
    expect(readyWords('1.1.0')).toBe('Version 1.1 is ready');
    expect(readyWords('1.1.2')).toBe('Version 1.1.2 is ready');
    const html = slip();
    expect(html).toContain('Version 1.1 is ready');
    expect(html).toContain('>Update</button>');
    expect(html).toContain('>Later</button>');
  });
  it('after Later only the quiet line is left, for that version; a newer one is told again', () => {
    later();
    expect(storage.get(LATER_KEY)).toBe('1.1.0');
    expect(slip()).not.toContain('Later');
    expect(slip()).toContain('Version 1.1 is ready');
    useUpdates.setState({ info: info({ newer: '1.2.0' }) });
    expect(slip()).toContain('>Later</button>');
    useUpdates.setState({ info: info() });
    showAgain();
    expect(slip()).toContain('>Later</button>');
  });
  it('a copy from Git is told to use update.bat, with no Update button', () => {
    useUpdates.setState({ info: info({ how: 'git', can: false }) });
    expect(slip()).toContain('double-click update.bat');
    expect(slip()).not.toContain('>Update</button>');
  });
  it('nothing newer, or the switch off: nothing', () => {
    useUpdates.setState({ info: info({ newer: null }) });
    expect(slip()).toBe('');
    useUpdates.setState({ info: info() });
    helper(new Error('unused'), info());
    toggleLook();
    expect(storage.get(LOOK_KEY)).toBe('0');
    expect(slip()).toBe('');
    expect(did.log).toEqual([]);
  });
  it('Look now says what it found', async () => {
    helper(new Error('unused'), info({ newer: null }));
    await run(lookNow());
    expect(did.log).toEqual(['GET /api/update?now=1']);
    expect(useStore.getState().ui.status).toContain('newest');
    helper(new Error('unused'), info({ newer: null, ok: false }));
    await run(lookNow());
    expect(useStore.getState().ui.status).toContain('Could not look');
    helper(new Error('unused'), info({ checking: true, newer: null }), info());
    await run(lookNow());
    expect(useStore.getState().ui.status).toBe('Version 1.1 is ready');
  });
});

describe('Update', () => {
  const dirty = () => useStore.setState({ dirty: true });

  it('saves the card first, then asks the helper, and loads the page again when the new one answers', async () => {
    useStore.setState({ savedName: 'Gran' });
    dirty();
    const session = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { setItem: (k: string, v: string) => void session.set(k, v) });
    const reload = vi.fn(() => did.log.push('reload'));
    setReload(reload);
    helper(answer({ version: '1.1.0', run: 'a' }), new Error('the helper is away'), info({ current: '1.1.0', newer: null, run: 'b' }));
    await run(startUpdate());
    expect(did.log.slice(0, 3)).toEqual(['save', 'autosave', 'POST /api/update/start']);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(did.log.at(-1)).toBe('reload');
    expect(session.get('gluesday.reopen')).toBe('Gran');
  });
  it('a still newer version came out after the notice: the page waits for that one', async () => {
    const reload = vi.fn();
    setReload(reload);
    helper(answer({ version: '1.2.0', run: 'a' }), info({ current: '1.2.0', newer: null, run: 'b' }));
    await run(startUpdate());
    expect(useUpdates.getState().problem).toBeNull();
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it('a card that is not saved: no update', async () => {
    dirty();
    did.save = false;
    helper(answer({ run: 'a' }), info());
    await run(startUpdate());
    expect(did.log).toEqual(['save']);
    expect(useUpdates.getState()).toMatchObject({ step: 'idle', problem: 'The card was not saved, so nothing was updated.' });
    expect(slip()).toContain('was not saved');
  });
  it('an autosave that fails: no update either', async () => {
    did.autosave = false;
    helper(answer({ run: 'a' }), info());
    await run(startUpdate());
    expect(did.log).toEqual(['autosave']);
    expect(await saveFirst()).toBe(false);
  });
  it('a card with nothing unsaved is not asked a name', async () => {
    expect(await saveFirst()).toBe(true);
    expect(did.log).toEqual(['autosave']);
  });
  it('says what the helper says when the download does not fit', async () => {
    helper(answer({ detail: 'The downloaded file is not the one of the release. It was deleted and not started.' }, false), info());
    await run(startUpdate());
    expect(useUpdates.getState().problem).toContain('not the one of the release');
  });
  it('another helper with the old version: the update did not work', async () => {
    helper(answer({ run: 'a' }), info({ run: 'b' }));
    await run(startUpdate());
    expect(useUpdates.getState().problem).toContain('as it was');
  });
  it('a setup that gave up is said', async () => {
    helper(answer({ run: 'a' }), info({ phase: 'failed', why: 'No room on the disk.' }));
    await run(startUpdate());
    expect(useUpdates.getState().problem).toBe('No room on the disk.');
  });
});
