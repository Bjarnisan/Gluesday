/**
 * The small picture of a card is not ready within a few seconds (glitter being made ready, a busy graphics card): the save
 * does not wait for it, and it is put into the saved card when it comes, unless that card has moved on.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { unzipSync } from 'fflate';

vi.hoisted(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
});
vi.mock('../../ui/project/overlays', () => ({ confirmBox: () => Promise.resolve(true), askText: () => Promise.resolve(null), toast: () => {}, showRestoreNote: () => Promise.resolve('fresh') }));
const pic = vi.hoisted(() => ({ give: [] as ((b: Blob) => void)[] }));
vi.mock('../../engine/Engine', () => ({ engine: { getProject: () => null, setProject: () => {}, exportPng: () => new Promise<Blob>((r) => void pic.give.push(r)) } }));

import { useStore } from '../../state/store';
import { createProject, startLoose } from '../../model/factory';
import { clearAssets } from '../../assets/assetStore';
import { saveProjectAs } from '../io';
import { THUMBNAIL_PATH } from '../zip';

const st = () => useStore.getState();
const disk = new Map<string, Uint8Array>();
let puts = 0;
vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
  if (init?.method === 'PUT') {
    puts++;
    disk.set(decodeURIComponent(url.split('/').pop()!), init.body as Uint8Array);
    return new Response('{}');
  }
  return new Response(JSON.stringify([...disk].map(([name, b]) => ({ name, updatedAt: 1, size: b.length }))));
});
const hasPicture = (name: string) => THUMBNAIL_PATH in unzipSync(disk.get(name)!);
const change = () => st().updateProject((d) => void (d.background.color = '#123456'), { label: 'a change' });
/** The picture arrives now, for everyone who waits. */
const arrive = async () => {
  for (const g of pic.give.splice(0)) g(new Blob([new Uint8Array([1, 2, 3])]));
  await vi.advanceTimersByTimeAsync(100);
};
/** A save whose picture does not come in time. */
async function saveLate(name: string): Promise<void> {
  const saving = saveProjectAs(name);
  await vi.advanceTimersByTimeAsync(4100);
  await saving;
  await vi.advanceTimersByTimeAsync(10);
}

beforeEach(() => {
  vi.useFakeTimers();
  disk.clear();
  puts = 0;
  pic.give.length = 0;
  clearAssets();
  st().setProject(startLoose(createProject({ name: 'Family' })));
  useStore.setState({ dirty: true });
});
afterEach(() => vi.useRealTimers());

describe('the small picture comes after the save', () => {
  it('the card is saved after four seconds without it, and gets it later', async () => {
    await saveLate('Family');
    expect(puts).toBe(1);
    expect(hasPicture('Family')).toBe(false);
    expect(st()).toMatchObject({ savedName: 'Family', dirty: false });
    await arrive();
    expect(puts).toBe(2);
    expect(hasPicture('Family')).toBe(true);
    expect(st()).toMatchObject({ savedName: 'Family', dirty: false });
  });

  it('not once the card was changed: the saved one is left as it is', async () => {
    await saveLate('Family');
    change();
    await arrive();
    expect(puts).toBe(1);
  });

  it('not once another card is open', async () => {
    await saveLate('Family');
    st().setProject(startLoose(createProject({ name: 'Garden' })), { savedName: 'Garden', kind: 'open' });
    await arrive();
    expect(puts).toBe(1);
  });

  it('not over a card that was saved from another window meanwhile', async () => {
    await saveLate('Family');
    const other = new Uint8Array([...disk.get('Family')!, 0]);
    disk.set('Family', other);
    await arrive();
    expect(disk.get('Family')).toBe(other);
  });

  it('a picture that is there in time is in the first save, and nothing is written twice', async () => {
    const saving = saveProjectAs('Family');
    await vi.advanceTimersByTimeAsync(50);
    await arrive();
    await saving;
    await vi.advanceTimersByTimeAsync(200_000);
    expect(puts).toBe(1);
    expect(hasPicture('Family')).toBe(true);
  });
});
