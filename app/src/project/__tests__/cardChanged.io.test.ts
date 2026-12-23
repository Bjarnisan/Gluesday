/**
 * Another card opened while a save or an import of the card before it still runs: the save finishes for the card it
 * started for (its file is right), and the open card is left alone: no saved name, no clean mark, no rename, no photos.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ui = vi.hoisted(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  return { answer: null as Promise<boolean> | null, toasts: [] as string[] };
});
vi.mock('../../ui/project/overlays', () => ({
  confirmBox: () => ui.answer ?? Promise.resolve(true),
  askText: () => Promise.resolve(null),
  toast: (t: string) => void ui.toasts.push(t),
  showRestoreNote: () => Promise.resolve('fresh'),
}));
vi.mock('../../engine/Engine', () => ({ engine: { getProject: () => null, setProject: () => {}, exportPng: () => Promise.resolve(null) } }));
const photos = vi.hoisted(() => ({ gate: null as Promise<void> | null, started: 0 }));
vi.mock('../photos', async (orig) => ({
  ...(await orig<typeof import('../photos')>()),
  preparePhoto: async () => {
    photos.started++;
    await photos.gate;
    return new Blob(['x']);
  },
}));

import { useStore } from '../../state/store';
import { createProject, startLoose } from '../../model/factory';
import { clearAssets, registerAsset } from '../../assets/assetStore';
import { MAX_FILES } from '../limits';
import { importPhotos, saveProjectAs } from '../io';
import { addFilesToMoodBoard, addLibraryImageToMoodBoard } from '../moodboard';

const st = () => useStore.getState();
const cards = new Map<string, Uint8Array>();
let putGate: Promise<void> | null = null;
let puts = 0;

vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
  if (init?.method === 'PUT') {
    puts++;
    await putGate;
    cards.set(decodeURIComponent(url.split('/').pop()!), init.body as Uint8Array);
    return new Response('{}');
  }
  return new Response(JSON.stringify([...cards.keys()].map((name) => ({ name, updatedAt: 1, size: 1 }))));
});
vi.stubGlobal('document', { createElement: () => ({ style: {}, click() {}, remove() {} }), body: { appendChild() {} }, querySelector: () => null });

function gate(): { wait: Promise<void>; open(): void } {
  let open!: () => void;
  return { wait: new Promise<void>((r) => (open = r)), open: () => open() };
}
const until = async (ok: () => boolean) => {
  for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 5));
  expect(ok()).toBe(true);
};

/** Opens "Garden" (a saved card with a change), as an open from the file list would. */
function openGarden(): void {
  st().setProject(startLoose(createProject({ name: 'Garden' })), { savedName: 'Garden', kind: 'open' });
  st().updateProject((d) => void (d.name = 'Garden'), { label: 'a change' });
  useStore.setState({ dirty: true });
}

beforeEach(() => {
  cards.clear();
  ui.toasts.length = 0;
  ui.answer = null;
  putGate = null;
  puts = 0;
  photos.gate = null;
  photos.started = 0;
  clearAssets();
  st().setProject(startLoose(createProject({ name: 'Family' })));
  useStore.setState({ dirty: true });
});

describe('another card opened while the card before it is saved', () => {
  it('the save says it saved that card, and leaves the open card alone', async () => {
    const held = gate();
    putGate = held.wait;
    const saving = saveProjectAs('Family');
    await until(() => puts === 1);
    openGarden();
    const garden = st().project;
    held.open();
    await saving;
    expect(cards.has('Family')).toBe(true);
    expect(st().project).toBe(garden);
    expect(st()).toMatchObject({ savedName: 'Garden', dirty: true });
    expect(st().ui.status).toMatch(/^Saved “Family”/);
    expect(ui.toasts).toEqual(['Saved “Family”']);
  });

  it('a card too big to open again: the open card keeps its name when the person answers', async () => {
    const p = startLoose(createProject({ name: 'Family' }));
    const empty = new Blob([], { type: 'image/png' });
    for (let i = 1; i <= MAX_FILES; i++) {
      const m = { id: `a${i}`, kind: 'source' as const, name: `Photo ${i}`, mime: 'image/png', width: 1, height: 1, createdAt: 1 };
      p.assets[m.id] = m;
      registerAsset(m, empty);
    }
    st().setProject(p);
    let answer!: (yes: boolean) => void;
    ui.answer = new Promise<boolean>((r) => (answer = r));
    const saving = saveProjectAs('Family again');
    await until(() => st().ui.busy === null && st().project.name === 'Family again');
    await new Promise((r) => setTimeout(r, 20));
    openGarden();
    answer(false);
    await saving;
    expect(st().project.name).toBe('Garden');
    expect(st()).toMatchObject({ savedName: 'Garden', dirty: true });
  });
});

describe('another card opened while photos are imported', () => {
  const files = () => [new File(['1'], 'one.png', { type: 'image/png' }), new File(['2'], 'two.png', { type: 'image/png' })];

  it('the photos do not go to the card that was opened, and the program says so', async () => {
    const held = gate();
    photos.gate = held.wait;
    const importing = importPhotos(files());
    await until(() => photos.started === 1);
    openGarden();
    const garden = st().project;
    const steps = st().past.length;
    held.open();
    expect(await importing).toEqual([]);
    expect(st().project).toBe(garden);
    expect(st().past).toHaveLength(steps);
    expect(ui.toasts.join(' ')).toMatch(/another card was opened/);
  });

  it('the same for pictures pinned to the mood board', async () => {
    const held = gate();
    photos.gate = held.wait;
    const pinning = addFilesToMoodBoard(files());
    await until(() => photos.started === 1);
    openGarden();
    const garden = st().project;
    held.open();
    expect(await pinning).toEqual([]);
    expect(st().project).toBe(garden);
    expect(ui.toasts.join(' ')).toMatch(/another card was opened/);
  });

  it('the same for a picture from the reference library', async () => {
    const held = gate();
    photos.gate = held.wait;
    const pinning = addLibraryImageToMoodBoard(['/library/tree.png'], 'Tree', { category: 'trees', file: 'tree.png' });
    await until(() => photos.started === 1);
    openGarden();
    const garden = st().project;
    held.open();
    expect(await pinning).toBeNull();
    expect(st().project).toBe(garden);
    expect(ui.toasts.join(' ')).toMatch(/another card was opened/);
  });

  it('without another card the photos are imported as before', async () => {
    const out = await importPhotos(files());
    expect(out).toHaveLength(2);
    expect(Object.keys(st().project.assets)).toHaveLength(2);
    expect(st().past.at(-1)?.label).toBe('Import 2 photos');
  });
});
