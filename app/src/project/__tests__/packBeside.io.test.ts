/**
 * The card's file is put together in a worker (pack.ts): byte for byte what the page wrote itself before, also when the worker breaks,
 * falls silent or cannot be had; and nothing is lost that is changed or asked for while it works.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { unzipSync } from 'fflate';

vi.hoisted(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
});
const ui = vi.hoisted(() => ({ toasts: [] as string[], name: null as string | null }));
vi.mock('../../ui/project/overlays', () => ({ confirmBox: () => Promise.resolve(true), askText: () => Promise.resolve(ui.name), toast: (t: string) => void ui.toasts.push(t), showRestoreNote: () => Promise.resolve('fresh') }));
vi.mock('../../engine/Engine', () => ({ engine: { getProject: () => null, setProject: () => {}, exportPng: () => Promise.resolve(new Blob([new Uint8Array([137, 80, 78, 71])])) } }));

import { useStore } from '../../state/store';
import { clearAssets, getAssetBlob, registerAsset } from '../../assets/assetStore';
import { cleanedOrSame } from '../../assets/cleanImage';
import type { AssetMeta } from '../../model/types';
import { encodeFileHistory } from '../history/file';
import type { PackAnswer, PackJob } from '../packParts';
import { answer } from '../packParts';
import { docForWrite, packProject, unpackProject } from '../zip';
import { layWorkedCard, PHOTOS, seeded } from './workedCard';

const PHOTO = { mime: 'image/jpeg', width: 4000, height: 3000 };
const st = () => useStore.getState();

/** A worker in this thread: what goes in and out is copied as a browser copies it, and a moved buffer is gone. */
class HereWorker {
  static made: HereWorker[] = [];
  /** What the next jobs meet. */
  static how: 'works' | 'breaks' | 'is silent' | 'says no' | 'cannot start' = 'works';
  /** Holds an answer back until it is let go. */
  static gate: Promise<void> = Promise.resolve();
  onmessage: ((e: { data: PackAnswer }) => void) | null = null;
  onerror: (() => void) | null = null;
  jobs: PackJob[] = [];
  gone = false;
  constructor() {
    if (HereWorker.how === 'cannot start') throw new Error('no workers here');
    HereWorker.made.push(this);
  }
  terminate(): void { this.gone = true; }
  postMessage(job: PackJob, move: Transferable[] = []): void {
    const got = structuredClone(job, { transfer: move as never[] }), how = HereWorker.how;
    this.jobs.push(got);
    if (how === 'is silent') return;
    void HereWorker.gate.then(async () => {
      if (how === 'breaks') return this.onerror?.();
      const a = how === 'says no' ? { no: job.no, error: 'out of memory' } : await answer(got);
      if (!this.gone) this.onmessage?.({ data: structuredClone(a, { transfer: a.bytes ? [a.bytes.buffer as ArrayBuffer] : [] }) });
    });
  }
}

const disk: Uint8Array[] = [];
let failPut = false;
vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
  if (init?.method === 'PUT') {
    if (failPut) return new Response('{"detail":"the disk is full"}', { status: 507 });
    disk.push(init.body as Uint8Array);
    return new Response('{}');
  }
  return new Response(JSON.stringify([]));
});

/** A jpeg as a camera writes it, with notes (Exif) that must not go into the file. */
function photo(i: number): Uint8Array {
  const rnd = seeded(i), notes = new TextEncoder().encode('Exif\0\0where it was taken'), body = Uint8Array.from({ length: 3000 + 97 * i }, () => Math.floor(rnd() * 255));
  return Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0, notes.length + 2, ...notes, 0xff, 0xda, 0, 2, ...body, 0xff, 0xd9]);
}
function lay(): void {
  clearAssets();
  PHOTOS.forEach((id, i) => registerAsset({ id, kind: 'source', name: id, createdAt: 0, ...PHOTO } as AssetMeta, new Blob([photo(i) as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' })));
  layWorkedCard(useStore, PHOTO);
}
/** The file as the page put it together before there was a worker: everything read, cleaned and zipped here. */
async function asBefore(): Promise<Uint8Array> {
  const { project, past, future } = st(), packed = [];
  for (const [id, m] of Object.entries(project.assets)) packed.push({ id, mime: m.mime, bytes: cleanedOrSame(new Uint8Array(await getAssetBlob(id)!.arrayBuffer())) });
  const enc = encodeFileHistory(docForWrite(project), past as never, future as never, {
    maxSteps: 150, keepRemovedPictures: false, packedAssetIds: new Set(packed.map((a) => a.id)), missingAssetIds: new Set(), assetSize: (id) => getAssetBlob(id)?.size ?? null, assetMeta: () => null, now: Date.now(),
  })!;
  return packProject(project, packed, new Uint8Array([137, 80, 78, 71]), (json) => ({ 'history.json': enc.finish(json) }));
}
const change = (x: number): void => st().updateProject((d) => void (d.layers.find((l) => l.id === 's149')!.transform.x = x), { label: 'Move' });
const xOf = (file: Uint8Array): number => unpackProject(file).project.layers.find((l) => l.id === 's149')!.transform.x;
/** (a worker that broke is not tried again: each test has the module anew) */
const io = async () => (vi.resetModules(), vi.doMock('../../state/store', () => ({ ...store })), vi.doMock('../../assets/assetStore', () => ({ ...assets })), import('../io'));
const store = await import('../../state/store'), assets = await import('../../assets/assetStore');

beforeEach(() => {
  vi.stubGlobal('Worker', HereWorker);
  // (the time stands in the file: the same for both)
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T12:00:00') });
  HereWorker.made = [];
  HereWorker.how = 'works';
  HereWorker.gate = Promise.resolve();
  disk.length = ui.toasts.length = 0;
  failPut = false;
  ui.name = null;
  lay();
});
afterEach(() => vi.useRealTimers());

describe('the bytes of a saved card', () => {
  it.each(['works', 'breaks', 'says no', 'cannot start'] as const)('are those of before when the worker %s', async (how) => {
    HereWorker.how = how;
    const { buildProjectZip } = await io();
    const { bytes } = await buildProjectZip(st().project, { thumbnail: new Uint8Array([137, 80, 78, 71]) });
    const before = await asBefore();
    // (not toEqual: millions of numbers one by one)
    expect([bytes.length, bytes.findIndex((b, i) => b !== before[i])]).toEqual([before.length, -1]);
    expect(HereWorker.made.length).toBe(how === 'cannot start' ? 0 : 1);
    // (no notes of the camera in it)
    expect(new TextDecoder('latin1').decode(unzipSync(bytes)[`assets/${PHOTOS[0]}.jpg`])).not.toContain('where it was taken');
    expect(st().past.length).toBe(100);
  });

  it('a worker that falls silent is given up, and the page does it', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: new Date('2026-12-31T12:00:00') });
    HereWorker.how = 'is silent';
    const { buildProjectZip } = await io();
    const saving = buildProjectZip(st().project, { thumbnail: new Uint8Array([137, 80, 78, 71]) });
    await vi.advanceTimersByTimeAsync(60_000);
    const { bytes } = await saving;
    expect(HereWorker.made[0].gone).toBe(true);
    vi.setSystemTime(new Date('2026-12-31T12:00:00'));
    const before = await asBefore();
    expect(bytes.length).toBe(before.length);
    expect(xOf(bytes)).toBe(xOf(before));
  });

  it('the photos go to the worker as they are kept, and the file comes back whole', async () => {
    const { buildProjectZip } = await io();
    await buildProjectZip(st().project, { thumbnail: false });
    const job = HereWorker.made[0].jobs[0];
    expect(job.do === 'pack' && job.parts.filter((p) => p.from instanceof Blob).length).toBe(PHOTOS.length);
    for (const id of PHOTOS) expect(getAssetBlob(id)!.size).toBeGreaterThan(3000);
  });
});

describe('while a card is being saved', () => {
  /** A save that is held in the worker. */
  async function held(): Promise<{ io: Awaited<ReturnType<typeof io>>; saving: Promise<void>; go(): void }> {
    const m = await io();
    let go!: () => void;
    HereWorker.gate = new Promise((r) => (go = r));
    change(100);
    const saving = m.saveProject();
    await vi.waitFor(() => expect(HereWorker.made[0]?.jobs.length).toBe(1));
    return { io: m, saving, go };
  }

  it('a change is not in that file, and the card still counts as not saved', async () => {
    const { saving, go } = await held();
    change(200);
    go();
    await saving;
    expect(disk.map(xOf)).toEqual([100]);
    expect(st().dirty).toBe(true);
  });

  it('a second Ctrl+S after a change saves that change too, once', async () => {
    const { io: m, saving, go } = await held();
    change(200);
    const second = m.saveProject(), third = m.saveProject();
    change(300);
    go();
    await Promise.all([saving, second, third]);
    expect(disk.map(xOf)).toEqual([100, 300]);
    expect(st().dirty).toBe(false);
  });

  it('a second Ctrl+S with nothing changed is the same save', async () => {
    const { io: m, saving, go } = await held(), second = m.saveProject();
    go();
    await Promise.all([saving, second]);
    expect(disk.map(xOf)).toEqual([100]);
  });

  it('a save that failed is not tried again by itself', async () => {
    const { io: m, saving, go } = await held();
    failPut = true;
    change(200);
    const second = m.saveProject();
    go();
    await Promise.all([saving, second]);
    expect(disk).toEqual([]);
    expect(ui.toasts.filter((t) => /failed/.test(t)).length).toBe(1);
    expect(st().dirty).toBe(true);
  });

  it('nor for another card that was opened meanwhile', async () => {
    const { io: m, saving, go } = await held();
    change(200);
    const second = m.saveProject();
    st().setProject({ ...st().project, id: 'p_other', name: 'Other' }, { savedName: 'Other', kind: 'open' });
    change(700);
    go();
    await Promise.all([saving, second]);
    expect(disk.map(xOf)).toEqual([100]);
    expect(st()).toMatchObject({ savedName: 'Other', dirty: true });
  });

  it('Save as asks for its name after it, and then writes under it', async () => {
    const { io: m, saving, go } = await held();
    ui.name = 'A second one';
    const as = m.saveProjectAsInteractive();
    go();
    await Promise.all([saving, as]);
    expect(disk.map((f) => unpackProject(f).project.name)).toEqual(['Worked on', 'A second one']);
    expect(st()).toMatchObject({ savedName: 'A second one', dirty: false });
  });
});
