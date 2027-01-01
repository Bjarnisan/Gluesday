/**
 * The quick view while something waits: a photo being looked at, a picture being saved, a card opened meanwhile. The real
 * QuickApp is mounted on a stand-in for the DOM (fakeDom.ts); the engine, the stage and the photo helper are stand-ins.
 */
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '../../model/types';
import { createProject } from '../../model/factory';
import { keepOldLook, updateCard } from '../../project/updateCard';
import { useStore } from '../../state/store';
import { replaceCard, setAskFirst, startCard } from '../actions';
import { composeCard, type QuickPhoto } from '../composeCard';
import { photosOf, quickOf } from '../meta';
import { QuickApp } from '../QuickApp';
import { useQuickEntry } from '../entry';
import { T } from '../text';
import { themeById } from '../themes';
import { textOf, useFakeDom } from './fakeDom';

const h = vi.hoisted(() => ({ keepable: true, exportBitmap: vi.fn(), takePhoto: vi.fn(), exportPng: vi.fn(), saveProjectAs: vi.fn(), listBackendProjects: vi.fn(), toast: vi.fn() }));
vi.mock('../note', () => ({ ensureNote: () => Promise.resolve() })); // it draws, and there is no canvas here
vi.mock('../photo', () => ({ takePhoto: h.takePhoto }));
vi.mock('../../engine/Engine', () => ({ engine: { attach() {}, detach() {}, setRenderOn() {}, getStatus: () => ({ warming: false, building: 0 }), onStatus: () => () => {}, exportPng: h.exportPng, exportBitmap: h.exportBitmap } }));
vi.mock('../QuickStage', async () => {
  const { useImperativeHandle } = await import('react');
  const meta = await import('../meta');
  return {
    QuickStage: (props: { project: Project; ref: React.Ref<unknown> }) => {
      useImperativeHandle(props.ref, () => ({ thumb: () => h.keepable ? `data:${props.project.id}:${meta.quickOf(props.project)?.take}` : '', focus() {} }));
      return null;
    },
  };
});
vi.mock('../../ui/kit', async () => {
  const { createElement } = await import('react');
  type P = { children?: React.ReactNode; onClick?: () => void; disabled?: boolean };
  return {
    APP_NAME: 'Gluesday',
    APP_LOGO_SEED: 1,
    Button: (p: P) => createElement('button', { type: 'button', disabled: p.disabled, onClick: p.onClick }, p.children),
    CutoutTitle: () => null,
    StickyNote: (p: P) => createElement('p', null, p.children),
  };
});
vi.mock('../../ui/project/overlays', () => ({ confirmBox: () => Promise.resolve(true), toast: h.toast }));
vi.mock('../../project/io', () => ({ confirmDiscardChanges: () => Promise.resolve(true), listBackendProjects: h.listBackendProjects, saveProjectAs: h.saveProjectAs }));
vi.mock('../../ai/status', () => ({ refreshAiStatus: () => Promise.resolve({ state: 'online' }) }));

const st = () => useStore.getState();
const card = (): Project => st().project;
const ids = (): string[] => photosOf(card()).map((p) => p.asset.id);
const photo = (id: string): QuickPhoto => ({ asset: { id, kind: 'source', name: id, mime: 'image/jpeg', createdAt: 0, width: 1600, height: 1200 } });
const file = (id: string): File => new File([new Uint8Array(4)], `${id}.jpg`, { type: 'image/jpeg' });

/** Lets every promise that can go on, go on. */
const settle = (): Promise<void> => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });

let dom: ReturnType<typeof useFakeDom>;
/** Photos being looked at, by name: each is ready when the test says so. */
let looking: Map<string, () => void>;
beforeEach(() => {
  setAskFirst(() => Promise.reject(new Error('asked')));
  vi.clearAllMocks();
  looking = new Map();
  h.takePhoto.mockImplementation((f: File) => new Promise((r) => looking.set(f.name.replace('.jpg', ''), () => r(photo(f.name.replace('.jpg', ''))))));
  h.listBackendProjects.mockResolvedValue([]);
  h.saveProjectAs.mockResolvedValue(undefined);
  h.exportPng.mockResolvedValue(new Blob([]));
  dom = useFakeDom();
});
afterEach(() => dom.done());

const buttons = (text: string) => dom.find((p, n) => n.tag === 'button' && (textOf(p.children) === text || (p as Record<string, unknown>)['aria-label'] === text));
const click = async (text: string): Promise<void> => {
  const b = buttons(text);
  expect(b.length, text).toBeGreaterThan(0);
  await act(async () => void b[0].onClick?.());
};
const tile = async (theme: string): Promise<void> => {
  const name = themeById(theme).occasion.name;
  const b = dom.find((p) => p.className === ('q-tile' as never) && textOf(p.children).startsWith(name));
  expect(b.length, name).toBe(1);
  await act(async () => void b[0].onClick?.());
};
const drop = (...files: File[]): Promise<void> => act(async () => void dom.find((p) => !!p.onDrop)[0].onDrop({ dataTransfer: { files, types: ['Files'] }, preventDefault() {} }));
const ready = async (...names: string[]): Promise<void> => {
  await act(async () => { for (const n of names) looking.get(n)!(); });
  await settle();
};

describe('a photo being looked at', () => {
  it('goes on the card that was made meanwhile, not on the next one', async () => {
    st().setProject(createProject()); // no quick card yet: the occasion is chosen first
    await dom.mount(<QuickApp />);
    await drop(file('a'));
    await tile('birthday');
    expect(quickOf(card())?.theme).toBe('birthday');
    await ready('a');
    expect(ids()).toEqual(['a']);
  });

  it('a second one dropped meanwhile: both are kept', async () => {
    startCard({ theme: 'birthday', skill: 'weekend', lang: 'en' });
    await dom.mount(<QuickApp />);
    await drop(file('a'));
    await drop(file('b'));
    await ready('a', 'b'); // (both at once: the second one is put on the card while the first is still being laid out)
    expect(ids()).toEqual(['a', 'b']);
  });

  it('"No photo" meanwhile: the photo that was taken off does not come back', async () => {
    startCard({ theme: 'birthday', skill: 'weekend', lang: 'en', photos: [photo('p')] });
    await dom.mount(<QuickApp />);
    await drop(file('q'));
    await click(T.photoNone);
    expect(ids()).toEqual([]);
    await ready('q');
    expect(ids()).toEqual(['q']);
  });

  it('another card opened meanwhile: the photo does not go on that one', async () => {
    startCard({ theme: 'birthday', skill: 'weekend', lang: 'en' });
    await dom.mount(<QuickApp />);
    await drop(file('a'));
    const ella = composeCard({ theme: 'christmas', skill: 'weekend', lang: 'en', words: 'Ella', id: 'p_ella', now: 1 }) as unknown as Project;
    await act(async () => st().setProject(ella, { savedName: 'Ella', kind: 'open' }));
    const open = card();
    await ready('a');
    expect(card()).toBe(open);
    expect(ids()).toEqual([]);
  });
});

describe('earlier cards', () => {
  const ella = (): Project => composeCard({ theme: 'christmas', skill: 'weekend', lang: 'en', words: 'Ella', id: 'p_ella', now: 1 }) as unknown as Project;

  it('are gone once a saved card is opened', async () => {
    startCard({ theme: 'birthday', skill: 'weekend', lang: 'en' });
    await dom.mount(<QuickApp />);
    await click(T.another);
    await click(T.another);
    expect(buttons(T.earlierCard(1))).toHaveLength(1);
    await act(async () => st().setProject(ella(), { savedName: 'Ella', kind: 'open' }));
    expect(buttons(T.earlierCard(1))).toHaveLength(0);
  });

  it('put aside while stand-ins draw the screen (a first start): its small picture is made as a file is, not copied from the screen', async () => {
    h.keepable = false;
    let made!: () => void;
    h.exportBitmap.mockImplementation(() => new Promise((r) => (made = () => r({ width: 150, height: 210, close() {} }))));
    const real = document.createElement.bind(document);
    const spy = vi.spyOn(document, 'createElement').mockImplementation(((t: string) => Object.assign(real(t), t === 'canvas' ? { getContext: () => ({ drawImage() {}, isContextLost: () => false }), toDataURL: () => 'data:whole' } : {})) as typeof document.createElement);
    try {
      startCard({ theme: 'birthday', skill: 'weekend', lang: 'en' });
      await dom.mount(<QuickApp />);
      const first = card(), pictures = () => dom.find((_p, n) => n.tag === 'img').map((p) => (p as { src?: string }).src).filter((x) => x?.startsWith('data:'));
      await click(T.another);
      expect(buttons(T.earlierCard(1))).toHaveLength(1); // (it can be brought back at once)
      expect(pictures()).toEqual([]);
      expect(h.exportBitmap.mock.calls[0][1]).toBe(first);
      await act(async () => made());
      await settle();
      expect(pictures()).toEqual(['data:whole']);
    } finally {
      h.keepable = true;
      spy.mockRestore();
    }
  });

  it('an earlier card of another one never takes the place of the open card', () => {
    startCard({ theme: 'birthday', skill: 'weekend', lang: 'en' });
    const a = card();
    st().setProject(ella(), { savedName: 'Ella', kind: 'open' });
    const open = card(), steps = st().past.length;
    replaceCard(a, 'Earlier card');
    expect(card().id).toBe('p_ella');
    expect(card().name).toBe(open.name);
    expect(card()).toBe(open);
    expect(st().past.length).toBe(steps);
  });
});

describe('saving the picture', () => {
  /** The picture is being made until the test says so. */
  const slowPicture = (): (() => void) => {
    let done = (): void => {};
    h.exportPng.mockImplementation(() => new Promise((r) => (done = () => r(new Blob([])))));
    return () => done();
  };

  it('a card changed while its picture is made: no picture, no copy kept, not said to be saved', async () => {
    startCard({ theme: 'birthday', skill: 'weekend', lang: 'en' });
    await dom.mount(<QuickApp />);
    const download = vi.spyOn(URL, 'createObjectURL');
    const clicked = card(), done = slowPicture();
    await click(T.save);
    await click(T.another); // still there while the picture is made
    expect(card()).not.toBe(clicked);
    await act(async () => done());
    await settle();
    expect(h.exportPng).toHaveBeenCalledTimes(1);
    expect(h.exportPng.mock.calls[0][2]).toBe(clicked); // (the card as clicked, not what the engine shows by then)
    expect(download).not.toHaveBeenCalled();
    expect(h.saveProjectAs).not.toHaveBeenCalled();
    expect(buttons(T.makeAnother)).toHaveLength(0);
    expect(h.toast).toHaveBeenCalledWith(T.saveChanged, 'warn');
    download.mockRestore();
  });

  it('a card changed while the saved cards are listed: the picture is saved, the new card is not kept', async () => {
    startCard({ theme: 'birthday', skill: 'weekend', lang: 'en' });
    await dom.mount(<QuickApp />);
    let listed = (): void => {};
    h.listBackendProjects.mockImplementation(() => new Promise((r) => (listed = () => r([]))));
    await click(T.save);
    await settle();
    expect(h.listBackendProjects).toHaveBeenCalledTimes(1);
    await click(T.another);
    await act(async () => listed());
    await settle();
    expect(h.saveProjectAs).not.toHaveBeenCalled();
    expect(buttons(T.makeAnother)).toHaveLength(0);
    expect(h.toast).toHaveBeenCalledWith(T.saveChanged, 'warn');
  });

  it('a card left alone while it is saved is kept and said to be saved', async () => {
    startCard({ theme: 'birthday', skill: 'weekend', lang: 'en' });
    await dom.mount(<QuickApp />);
    const clicked = card();
    await click(T.save);
    await settle();
    expect(h.exportPng.mock.calls[0][2]).toBe(clicked);
    expect(h.saveProjectAs).toHaveBeenCalledTimes(1);
    expect(buttons(T.makeAnother)).toHaveLength(1);
  });
});

describe('a quick card with an older look', () => {
  const quick = (old: boolean): Project => {
    const p = composeCard({ theme: 'birthday', skill: 'weekend', lang: 'en', id: `p_quick_${old ? 'old' : 'new'}`, now: 1 }) as Project;
    return old ? { ...p, layers: p.layers.map((l) => ({ ...l, drawV: undefined, handV: undefined })) as Project['layers'] } : p;
  };
  const told = (): boolean => dom.find((p, n) => n.tag === 'p' && textOf(p.children) === T.older).length > 0;
  // (the rest is as long as it says, whatever else the computer does: its clock goes on only here)
  const rested = (): Promise<void> => act(async () => void (await vi.advanceTimersByTimeAsync(350)));
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] }));
  afterEach(() => void vi.useRealTimers());

  it('is told in this view too, with the window that shows it before and after; a new one, and one that is to stay, say nothing', async () => {
    const box = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) });
    useQuickEntry.setState({ view: 'quick' });
    st().setProject(quick(true), { kind: 'file' } as never);
    await dom.mount(<QuickApp />);
    await rested();
    expect(told()).toBe(true);
    await click(T.olderShow);
    expect(st().ui.dialog).toBe('update-card');
    keepOldLook(card().id);
    await act(async () => st().closeDialog());
    expect(told()).toBe(false);
    // brought up to date
    box.clear();
    await act(async () => updateCard());
    await rested();
    expect(told()).toBe(false);
    expect(quickOf(card())).toBeTruthy(); // (still a card of this view)
    st().undo();
    await rested();
    expect(told()).toBe(true);
    await act(async () => st().setProject(quick(false), { kind: 'file' } as never));
    await rested();
    expect(told()).toBe(false);
    vi.unstubAllGlobals();
  });
});
