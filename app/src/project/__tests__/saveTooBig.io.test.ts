/**
 * A card that would not open again: the person is asked first, a saved card of that name is never written over, and the
 * open card stays unsaved. Driven through the real save, with a stand-in for the saved cards of the backend.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ui = vi.hoisted(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  return { answer: true, asked: [] as { title: string; message: unknown; confirmLabel?: string }[], toasts: [] as string[] };
});
vi.mock('../../ui/project/overlays', () => ({
  confirmBox: (o: { title: string; message: unknown }) => (ui.asked.push(o), Promise.resolve(ui.answer)),
  askText: () => Promise.resolve(null),
  toast: (t: string) => void ui.toasts.push(t),
  showRestoreNote: () => Promise.resolve('fresh'),
}));
vi.mock('../../engine/Engine', () => ({ engine: { getProject: () => null, setProject: () => {}, exportPng: () => Promise.resolve(null) } }));

import { useStore } from '../../state/store';
import { createProject, startLoose } from '../../model/factory';
import { clearAssets, registerAsset } from '../../assets/assetStore';
import { MAX_FILES } from '../limits';
import { unpackProject } from '../zip';
import { downloadProjectFile, saveProject, saveProjectAs } from '../io';

const st = () => useStore.getState();
const cards = new Map<string, Uint8Array>();
const downloads: string[] = [];
let backend: 'on' | 'off' | 'no list' = 'on';

vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
  if (backend === 'off') throw new TypeError('no connection');
  if (init?.method === 'PUT') {
    cards.set(decodeURIComponent(url.split('/').pop()!), init.body as Uint8Array);
    return new Response('{}');
  }
  if (backend === 'no list') return new Response('{"detail":"no"}', { status: 400 });
  return new Response(JSON.stringify([...cards.keys()].map((name) => ({ name, updatedAt: 1, size: 1 }))));
});
vi.stubGlobal('document', { createElement: () => ({ style: {}, click(this: { download: string }) { downloads.push(this.download); }, remove() {} }), body: { appendChild() {} }, querySelector: () => null });

/** A card with so many pictures that the file holds `files` files (the description is one of them). */
function card(files: number): void {
  clearAssets();
  const p = startLoose(createProject({ name: 'Card' }));
  const empty = new Blob([], { type: 'image/png' });
  for (let i = 1; i < files; i++) {
    const m = { id: `a${i}`, kind: 'source' as const, name: `Photo ${i}`, mime: 'image/png', width: 1, height: 1, createdAt: 1 };
    p.assets[m.id] = m;
    registerAsset(m, empty);
  }
  st().setProject(p, { savedName: 'Card' });
  useStore.setState({ dirty: true });
}
const old = new Uint8Array([1, 2, 3]);

beforeEach(() => {
  cards.clear();
  downloads.length = ui.asked.length = ui.toasts.length = 0;
  ui.answer = true;
  backend = 'on';
});

describe('saving a card that would not open again', () => {
  it('over a saved card: "back" writes nothing', async () => {
    cards.set('Card', old);
    card(MAX_FILES + 1);
    ui.answer = false;
    await saveProject();
    expect(ui.asked).toHaveLength(1);
    expect(ui.asked[0].title).toBe('This card is too big to open again');
    expect(String(ui.asked[0].message)).toMatch(/more than 10000 separate files.*What takes the most room.*Take away pictures.*Your saved card “Card” stays as it was/);
    expect([...cards]).toEqual([['Card', old]]);
    expect(st().dirty).toBe(true);
    expect(st().ui.busy).toBeNull();
  });

  it('over a saved card: a copy goes beside it, and the open card still counts as not saved', async () => {
    cards.set('Card', old);
    cards.set('Card (too big)', old);
    card(MAX_FILES + 1);
    await saveProject();
    expect([...cards.keys()]).toEqual(['Card', 'Card (too big)', 'Card (too big 2)']);
    expect(cards.get('Card')).toBe(old);
    expect(st()).toMatchObject({ dirty: true, savedName: 'Card' });
    expect(st().project.name).toBe('Card');
    expect(ui.toasts.join()).toMatch(/still counts as not saved/);
    expect(st().ui.busy).toBeNull();
  });

  it('a new card: asked too, and a copy gets the name itself', async () => {
    card(MAX_FILES + 1);
    await saveProjectAs('New name');
    expect(String(ui.asked[0].message)).not.toContain('Your saved card');
    expect([...cards.keys()]).toEqual(['New name']);
    expect(st()).toMatchObject({ dirty: true });
    expect(st().project.name).toBe('Card');
  });

  it('when the saved cards cannot be listed the copy is downloaded: nothing can be written over', async () => {
    for (const how of ['no list', 'off'] as const) {
      backend = how;
      card(MAX_FILES + 1);
      await saveProject();
      expect(cards.size).toBe(0);
      expect(st().dirty).toBe(true);
    }
    expect(downloads).toEqual(['Card.gluesday', 'Card.gluesday']);
  });

  it('a download asks as well', async () => {
    card(MAX_FILES + 1);
    ui.answer = false;
    await downloadProjectFile();
    expect(downloads).toEqual([]);
    ui.answer = true;
    await downloadProjectFile();
    expect(downloads).toEqual(['Card.gluesday']);
    expect(st()).toMatchObject({ dirty: true });
    expect(st().ui.busy).toBeNull();
  });

  it('just below the limit it is saved without a question, and opens', async () => {
    cards.set('Card', old);
    card(MAX_FILES - 1); // (and the undo history)
    await saveProject();
    expect(ui.asked).toEqual([]);
    expect(st().dirty).toBe(false);
    expect(unpackProject(cards.get('Card')!).assets.size).toBe(MAX_FILES - 2);
  });
});
