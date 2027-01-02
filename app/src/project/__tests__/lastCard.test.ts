/** "Open your last card?": what is remembered, when it is asked, and when it goes away by itself. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import startup from '../../diag/startup.ts?raw';
import io from '../io.ts?raw';
import frame from '../../../public/frame.js?raw';
import startFrame from '../../ui/startFrame.ts?raw';

const kept = new Map<string, string>();
let full = false;
vi.stubGlobal('localStorage', {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (full) throw new Error('full');
    kept.set(k, v);
  },
  removeItem: (k: string) => void kept.delete(k),
});

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  bytes: vi.fn(),
  load: vi.fn(),
  pick: vi.fn(),
  alive: vi.fn(),
  sessions: vi.fn(),
  ahead: vi.fn(),
  opening: vi.fn(),
  letGo: vi.fn(),
}));
// (a browser that has the drawing programs from before: project/onItsWay.ts)
vi.mock('../../render/screenShown', async (real) => ({ ...(await real<object>()), programsKept: () => true }));
vi.mock('../openAhead', () => ({ workAhead: mocks.ahead, openingNow: mocks.opening, letGo: mocks.letGo }));
vi.mock('../io', () => ({
  cardForBuilding: (b: Uint8Array) => ({ bytes: b }),
  listBackendProjectsDetailed: mocks.list,
  fetchSavedCardBytes: mocks.bytes,
  loadProjectFromBackend: mocks.load,
  pickAndOpenProjectFile: mocks.pick,
  projectThumbnailUrl: (n: string, t: number) => `/thumb/${n}?t=${t}`,
}));
vi.mock('../../diag/session', async (orig) => ({ ...(await orig<object>()), aliveSessionIds: mocks.alive, listSessions: mocks.sessions }));

/** A start of the program. */
async function start(search = '') {
  vi.resetModules();
  vi.stubGlobal('location', { search });
  const q = await import('../lastCardQuestion');
  const { useStore } = await import('../../state/store');
  return { ...q, useStore, ask: () => q.useLastCard.getState().ask, waiting: () => q.useLastCard.getState().waiting };
}
const remember = (c: object): void => void kept.set('gluesday.lastCard', JSON.stringify(c));
const SAVED = { kind: 'saved', name: 'Trees', at: 0 };

beforeEach(() => {
  kept.clear();
  full = false;
  vi.clearAllMocks();
  mocks.alive.mockResolvedValue([]);
  mocks.sessions.mockReturnValue([]);
  mocks.list.mockResolvedValue({ available: true, projects: [{ name: 'Trees', updatedAt: 1000, size: 1 }] });
  mocks.bytes.mockResolvedValue(new Uint8Array(1));
  mocks.load.mockResolvedValue(undefined);
});

describe('what is remembered', () => {
  it('the card opened or saved last, its name and date and nothing else', async () => {
    const m = await import('../lastCard');
    m.rememberCard('saved', 'Trees', 5);
    m.rememberCard('saved', 'trees'); // opened again: when it changed is still known
    expect(m.lastCard()).toEqual({ kind: 'saved', name: 'trees', at: 5 });
    m.rememberCard('file', 'Trees'); // another card with that name
    expect(m.lastCard()).toEqual({ kind: 'file', name: 'Trees', at: 0 });
    m.forgetCard('Trees'); // the saved card of that name is deleted: the file is not
    expect(m.lastCard()?.kind).toBe('file');
    m.rememberCard('saved', 'Trees', 7);
    m.forgetCard('TREES');
    expect(m.lastCard()).toBeNull();
  });

  it('a full storage leaves no older card behind, a broken entry is none', async () => {
    const m = await import('../lastCard');
    m.rememberCard('saved', 'Old', 5);
    full = true;
    m.rememberCard('saved', 'New', 6);
    expect(m.lastCard()).toBeNull();
    for (const bad of ['{', 'null', '{"kind":"saved"}', '{"kind":"x","name":"a"}']) {
      kept.set('gluesday.lastCard', bad);
      expect(m.lastCard()).toBeNull();
    }
  });

  it('every way to open, save, download and delete says so', () => {
    expect(io).toMatch(/finishSaved\(saved, clean, still\);\n\s+if \(still\(\)\) rememberCard\('saved', clean, Date\.now\(\)\)/);
    expect(io).toMatch(/if \(still\(\) && \(st\.dirty \|\| !st\.savedName\)\) rememberCard\('file'/);
    expect(io).toMatch(/fileName: file\.name \}\);\n\s+rememberCard\('file', file\.name, file\.lastModified\)/);
    expect(io).toMatch(/offset: opts\.offset \}\);\n\s+rememberCard\('saved', name\)/);
    expect(io).toMatch(/forgetCard\(name\)/);
  });

  it('it is not a choice that changes the kept frame', () => {
    for (const src of [frame, startFrame]) expect(src).toContain('|lastCard$|');
  });
});

describe('when it is asked', () => {
  it('at once from what the browser knows; the date and the picture come from the helper', async () => {
    remember(SAVED);
    const s = await start();
    expect(s.waiting()).toBe(true);
    await s.askAboutLastCard();
    expect(s.ask()).toEqual({ card: SAVED, picture: null, opening: false, helper: null });
    expect(mocks.list).not.toHaveBeenCalled();
    await s.checkLastCard();
    expect(s.ask()).toMatchObject({ card: { at: 1000 }, picture: '/thumb/Trees?t=1000' });
  });

  it('not without a last card, nor on a link that opens something else', async () => {
    let s = await start();
    expect(s.waiting()).toBe(false);
    await s.askAboutLastCard();
    expect(s.ask()).toBeNull();
    remember(SAVED);
    for (const link of ['?demo=1', '?dialog=export', '?raytest']) {
      s = await start(link);
      await s.askAboutLastCard();
      expect(s.ask(), link).toBeNull();
    }
  });

  it('the empty card is not drawn before it: until it is painted, or it is known that it is not', async () => {
    const first = async () => (await import('../onItsWay')).firstPictureWaits();
    remember(SAVED);
    let s = await start();
    expect(await first()).toBe(true);
    await s.askAboutLastCard();
    expect(await first()).toBe(true); // (asked, and not yet painted: LastCardQuestion.tsx says when)
    (await import('../onItsWay')).questionThere();
    s = await start();
    s.noLastCard();
    expect(await first()).toBe(false);
    kept.clear();
    s = await start();
    expect([s.waiting(), await first()]).toEqual([false, false]);
  });

  it('not when it is open in another window', async () => {
    remember(SAVED);
    mocks.sessions.mockReturnValue([{ id: 'b', project: { savedName: 'trees' } }]);
    let s = await start();
    await s.askAboutLastCard(); // (that window is closed)
    expect(s.ask()).not.toBeNull();
    mocks.alive.mockResolvedValue(['b']);
    s = await start();
    await s.askAboutLastCard();
    expect(s.ask()).toBeNull();
    expect(s.waiting()).toBe(false);
  });

  it('never over work that has begun: before it could be asked, and after', async () => {
    remember(SAVED);
    let s = await start();
    s.useStore.getState().openDialog('open-project');
    await s.askAboutLastCard();
    expect(s.ask()).toBeNull();
    s = await start();
    await s.askAboutLastCard();
    s.useStore.getState().updateProject((d) => void (d.name = 'Mine'));
    expect(s.ask()).toBeNull();
  });

  it('looking through all the cards leaves the question; beginning something else ends it', async () => {
    remember(SAVED);
    const s = await start();
    await s.askAboutLastCard();
    s.useStore.getState().openDialog('open-project');
    expect(s.ask()).not.toBeNull();
    s.useStore.getState().closeDialog();
    expect(s.ask()).not.toBeNull();
    s.useStore.getState().openDialog('export');
    expect(s.ask()).toBeNull();
  });

  it('never after the crash note or unsaved work, and not when nobody can tell in time', async () => {
    remember(SAVED);
    const s = await start();
    s.noLastCard();
    await s.askAboutLastCard();
    expect(s.ask()).toBeNull();
    expect(startup).toMatch(/unsaved \? noLastCard\(\) : askAboutLastCard\(\)/);
    expect(startup).toMatch(/noLastCard\(\);\n\s+\/\/ the crash note owns/);
    vi.useFakeTimers();
    try {
      const late = await start();
      vi.advanceTimersByTime(12_000);
      expect(late.waiting()).toBe(false);
      await late.askAboutLastCard();
      expect(late.ask()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('after it is asked', () => {
  const asked = async (card: object = SAVED) => {
    remember(card);
    const s = await start();
    await s.askAboutLastCard();
    return s;
  };

  it('stays, without date and picture, while the helper is slow or has no list', async () => {
    let s = await asked();
    mocks.list.mockReturnValue(new Promise(() => {}));
    void s.checkLastCard();
    await new Promise((r) => setTimeout(r, 20));
    expect(s.ask()).toMatchObject({ card: SAVED, picture: null });
    s = await asked();
    mocks.list.mockResolvedValue({ available: true, projects: [], error: 'Backend error 500' });
    await s.checkLastCard();
    expect(s.ask()).toMatchObject({ card: SAVED, picture: null });
    expect(kept.has('gluesday.lastCard')).toBe(true);
  });

  it('goes away by itself when the card is deleted, or the helper does not run (then it is asked next time)', async () => {
    let s = await asked();
    mocks.list.mockResolvedValue({ available: false, projects: [], error: 'off' });
    await s.checkLastCard();
    expect(s.ask()).toBeNull();
    expect(kept.has('gluesday.lastCard')).toBe(true);
    s = await asked();
    mocks.list.mockResolvedValue({ available: true, projects: [] });
    await s.checkLastCard();
    expect(s.ask()).toBeNull();
    expect(kept.has('gluesday.lastCard')).toBe(false);
  });

  it('"Open it" before the helper answers is remembered; pressed twice opens once', async () => {
    const s = await asked();
    let come!: (b: Uint8Array) => void;
    mocks.bytes.mockReturnValue(new Promise((r) => (come = r)));
    const opening = s.openLastCard();
    void s.openLastCard();
    expect(s.ask()?.opening).toBe(true);
    await s.checkLastCard();
    expect(s.ask()?.opening).toBe(true);
    come(new Uint8Array(3));
    await opening;
    expect(mocks.bytes).toHaveBeenCalledTimes(1);
    expect(mocks.load).toHaveBeenCalledTimes(1);
    expect(mocks.load).toHaveBeenCalledWith('Trees', { bytes: new Uint8Array(3), skipConfirm: true });
  });

  it('something else begun while the card is on its way: that wins', async () => {
    const s = await asked();
    let come!: (b: Uint8Array) => void;
    mocks.bytes.mockReturnValue(new Promise((r) => (come = r)));
    const opening = s.openLastCard();
    s.useStore.getState().updateProject((d) => void (d.name = 'Mine'));
    come(new Uint8Array(3));
    await opening;
    expect(mocks.load).not.toHaveBeenCalled();
  });

  it('a card that does not open is asked about again', async () => {
    const s = await asked();
    mocks.load.mockRejectedValue(new Error('broken'));
    const way = await import('../onItsWay');
    const opening = s.openLastCard();
    expect(way.onItsWay()).toBe(true);
    await opening;
    expect(way.onItsWay()).toBe(false);
    expect(s.ask()?.opening).toBe(false);
  });

  it('a card from a file: the file chooser, and the question stays when nothing is chosen', async () => {
    const s = await asked({ kind: 'file', name: 'a.gluesday', at: 5 });
    await s.checkLastCard();
    expect(mocks.list).not.toHaveBeenCalled();
    await s.openLastCard();
    expect(mocks.pick).toHaveBeenCalledTimes(1);
    expect(s.ask()).not.toBeNull();
  });

  it('what the AI helper has to say is said in it, and in its own note if the question went away unread', async () => {
    const done = vi.fn();
    let s = await asked();
    expect(s.sayInQuestion({ view: vi.fn(), done })).toBe(true);
    s.startNew();
    expect(done).toHaveBeenLastCalledWith(true);
    expect(s.useLastCard.getState().answered).toBe(true);
    expect(s.sayInQuestion({ view: vi.fn(), done })).toBe(false);
    s = await asked();
    s.sayInQuestion({ view: vi.fn(), done });
    mocks.list.mockResolvedValue({ available: true, projects: [] });
    await s.checkLastCard();
    expect(done).toHaveBeenLastCalledWith(false);
  });

  it('its pieces are made meanwhile: only read, let go with "Start something new", kept for the opening', async () => {
    let s = await asked();
    await s.checkLastCard();
    expect(mocks.ahead).toHaveBeenCalledTimes(1);
    const card = mocks.ahead.mock.calls[0][0] as { key: string; read: (a: AbortSignal) => Promise<unknown> };
    expect(card.key).toBe('saved Trees 1000');
    const before = JSON.stringify([...kept]);
    expect(await card.read(new AbortController().signal)).toEqual({ bytes: new Uint8Array(1) });
    expect(JSON.stringify([...kept])).toBe(before);
    expect(mocks.load).not.toHaveBeenCalled();
    s.startNew();
    expect(mocks.letGo).toHaveBeenCalledTimes(1);
    s = await asked();
    await s.checkLastCard();
    await s.openLastCard();
    expect(mocks.opening).toHaveBeenCalledTimes(1);
    s.useStore.getState().updateProject((d) => void (d.name = 'Trees'));
    expect(s.ask()).toBeNull();
    expect(mocks.letGo).toHaveBeenCalledTimes(1);
  });

  it('none for a card from a file, nor for one that is being opened already', async () => {
    let s = await asked({ kind: 'file', name: 'a.gluesday', at: 5 });
    await s.checkLastCard();
    s = await asked();
    mocks.bytes.mockReturnValue(new Promise(() => {}));
    void s.openLastCard();
    await s.checkLastCard();
    expect(mocks.ahead).not.toHaveBeenCalled();
  });
});
