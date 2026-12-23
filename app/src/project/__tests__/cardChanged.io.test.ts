/**
 * Another card opened while a save or an import of the card before it still runs: the save finishes for the card it
 * started for (its file is right), and the open card is left alone: no saved name, no clean mark, no rename, no photos.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ui = vi.hoisted(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  return { answer: null as Promise<boolean> | null, name: null as Promise<string | null> | null, asked: 0, named: 0, toasts: [] as string[] };
});
vi.mock('../../ui/project/overlays', () => ({
  confirmBox: () => (ui.asked++, ui.answer ?? Promise.resolve(true)),
  askText: () => (ui.named++, ui.name ?? Promise.resolve(null)),
  toast: (t: string) => void ui.toasts.push(t),
  showRestoreNote: () => Promise.resolve('fresh'),
}));
/** The card's preview: `gate` holds it (it can take up to 25 s). */
const thumbs = vi.hoisted(() => ({ gate: null as Promise<null> | null, started: 0 }));
vi.mock('../../engine/Engine', () => ({ engine: { getProject: () => null, setProject: () => {}, exportPng: () => (thumbs.started++, thumbs.gate ?? Promise.resolve(null)) } }));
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
import { downloadProjectFile, importPhotos, saveProject, saveProjectAs, saveProjectAsInteractive } from '../io';
import { addFilesToMoodBoard, addLibraryImageToMoodBoard } from '../moodboard';

const st = () => useStore.getState();
const cards = new Map<string, Uint8Array>();
let putGate: Promise<void> | null = null;
let listGate: Promise<void> | null = null;
let puts = 0;
let lists = 0;

vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
  if (init?.method === 'PUT') {
    puts++;
    await putGate;
    cards.set(decodeURIComponent(url.split('/').pop()!), init.body as Uint8Array);
    return new Response('{}');
  }
  if (url === '/api/projects') {
    lists++;
    await listGate;
  }
  return new Response(JSON.stringify([...cards.keys()].map((name) => ({ name, updatedAt: 1, size: 1 }))));
});
const downloads: string[] = [];
vi.stubGlobal('document', { createElement: () => ({ style: {}, click(this: { download: string }) { downloads.push(this.download); }, remove() {} }), body: { appendChild() {} }, querySelector: () => null });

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
  ui.name = null;
  ui.asked = ui.named = 0;
  putGate = listGate = null;
  puts = lists = 0;
  thumbs.gate = null;
  thumbs.started = 0;
  downloads.length = 0;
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
    bigFamily();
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

  it('a card too big to open again: no question about it once another card is open', async () => {
    bigFamily();
    const held = gate();
    listGate = held.wait;
    const saving = saveProjectAs('Family');
    await until(() => lists === 1);
    openGarden();
    held.open();
    await saving;
    expect(ui.asked).toBe(0);
    expect(cards.size).toBe(0);
    expect(st().ui.status).toBe('Not saved: “Family” is too big to open again');
  });

  it('a card too big to open again: the copy is kept, and the message does not speak of the card opened meanwhile', async () => {
    bigFamily();
    let answer!: (yes: boolean) => void;
    ui.answer = new Promise<boolean>((r) => (answer = r));
    const saving = saveProjectAs('Family');
    await until(() => ui.asked === 1);
    openGarden();
    answer(true);
    await saving;
    expect([...cards.keys()]).toEqual(['Family']);
    expect(st().ui.status).toBe('Kept a copy as “Family”');
    expect(ui.toasts.join(' ')).not.toMatch(/open now/);
    expect(st()).toMatchObject({ savedName: 'Garden', dirty: true });
  });

  it('a download too big to open again: no question about it once another card is open', async () => {
    bigFamily();
    let preview!: (v: null) => void;
    thumbs.gate = new Promise((r) => (preview = r));
    const downloading = downloadProjectFile();
    await until(() => thumbs.started === 1);
    openGarden();
    preview(null);
    await downloading;
    expect(ui.asked).toBe(0);
    expect(downloads).toEqual([]);
    expect(st().ui.status).toBe('Not downloaded: “Family” is too big to open again');
  });

  it('a download too big to open again: kept when asked, and the message does not speak of the card opened meanwhile', async () => {
    bigFamily();
    let answer!: (yes: boolean) => void;
    ui.answer = new Promise<boolean>((r) => (answer = r));
    const downloading = downloadProjectFile();
    await until(() => ui.asked === 1);
    openGarden();
    answer(true);
    await downloading;
    expect(downloads).toEqual(['Family.gluesday']);
    expect(st().ui.status).toBe('Downloaded Family.gluesday: too big to open again');
    expect(st()).toMatchObject({ savedName: 'Garden', dirty: true });
  });

  it('the name question of the first save: another card opened while it shows is not saved under that name', async () => {
    let name!: (v: string | null) => void;
    ui.name = new Promise((r) => (name = r));
    const saving = saveProject();
    await until(() => ui.named === 1);
    openGarden();
    name('Family');
    await saving;
    expect(puts).toBe(0);
    expect(st().project.name).toBe('Garden');
    expect(st().ui.status).toBe('Not saved: another card was opened before you chose a name.');
  });

  it('the same for Save as', async () => {
    let name!: (v: string | null) => void;
    ui.name = new Promise((r) => (name = r));
    const saving = saveProjectAsInteractive();
    await until(() => ui.named === 1);
    openGarden();
    name('Family');
    await saving;
    expect(puts).toBe(0);
    expect(st()).toMatchObject({ savedName: 'Garden', dirty: true });
  });
});

/** "Family" with so many pictures that its file would not open again. */
function bigFamily(): void {
  const p = startLoose(createProject({ name: 'Family' }));
  const empty = new Blob([], { type: 'image/png' });
  for (let i = 1; i <= MAX_FILES; i++) {
    const m = { id: `a${i}`, kind: 'source' as const, name: `Photo ${i}`, mime: 'image/png', width: 1, height: 1, createdAt: 1 };
    p.assets[m.id] = m;
    registerAsset(m, empty);
  }
  st().setProject(p);
}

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
