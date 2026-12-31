/**
 * A saved card is read with pauses (io.ts openProjectBytes): what is opened is what was opened before, and until the new card is ready as
 * a whole the old one is left as it is, its pictures too.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
});
vi.mock('../../ui/project/overlays', () => ({ confirmBox: () => Promise.resolve(true), askText: () => Promise.resolve(null), toast: () => {}, showRestoreNote: () => Promise.resolve('fresh') }));
const kept = vi.hoisted(() => ({ reasons: [] as string[], unsaved: false, seen: null as null | (() => void) }));
vi.mock('../autosave', async (orig) => ({
  ...(await orig<object>()),
  hasUnautosavedChanges: () => kept.unsaved,
  checkpoint: (why: string) => (kept.reasons.push(why), kept.seen?.(), Promise.resolve(true)),
}));

import { allAssetIds, clearAssets, getAssetBlob, hasAsset, registerAsset } from '../../assets/assetStore';
import { createProject } from '../../model/factory';
import type { AssetMeta } from '../../model/types';
import { useStore } from '../../state/store';
import { finish } from '../../util/steps';
import { readFileHistorySteps } from '../history/file';
import { buildProjectZip, openProjectBytes } from '../io';
import { unpackProject, unpackSteps } from '../zip';
import { layWorkedCard, PHOTOS, STEPS } from './workedCard';

const PHOTO = { mime: 'image/jpeg', width: 4000, height: 3000 };
const st = () => useStore.getState();
const meta = (id: string): AssetMeta => ({ id, kind: 'source', name: id, createdAt: 0, ...PHOTO }) as AssetMeta;
const picture = (i: number, size = 5000): Blob => new Blob([new Uint8Array(size).fill(i + 1)], { type: 'image/jpeg' });

/** The worked card as a file. */
async function file(name = 'Worked on', size?: number): Promise<Uint8Array> {
  clearAssets();
  PHOTOS.forEach((id, i) => registerAsset(meta(id), picture(i, size)));
  layWorkedCard(useStore, PHOTO);
  st().updateProject((d) => void (d.name = name), { label: 'Rename' });
  return (await buildProjectZip(st().project, { thumbnail: false })).bytes;
}
/** Another card on the screen, with a picture of its own. */
function other(): void {
  clearAssets();
  registerAsset(meta('a_mine'), picture(0));
  const p = createProject({ name: 'Mine' });
  p.assets.a_mine = meta('a_mine');
  st().setProject(p, { savedName: 'Mine' });
}
beforeEach(() => {
  kept.reasons.length = 0;
  kept.unsaved = false;
  kept.seen = null;
});

describe('opening a card with pauses', () => {
  it('stops after every undo step and every few pictures, and reads the same', async () => {
    const bytes = await file('Large photos', 3_000_000);
    const steps = unpackSteps(bytes);
    let pauses = 0, r = steps.next();
    for (; !r.done; r = steps.next()) pauses++;
    expect(pauses).toBeGreaterThanOrEqual(6); // (four in the description, one for each three photos of 3 MB)
    const up = r.value, whole = unpackProject(bytes);
    expect(JSON.stringify(up.project)).toBe(JSON.stringify(whole.project));
    expect([...up.assets].map(([id, a]) => [id, a.mime, a.bytes.length, a.bytes[9]])).toEqual([...whole.assets].map(([id, a]) => [id, a.mime, a.bytes.length, a.bytes[9]]));
    const hist = readFileHistorySteps(up.raw, up.project, { renamedFrom: null, isRegistered: (id) => up.assets.has(id) });
    pauses = 0;
    let h = hist.next();
    for (; !h.done; h = hist.next()) pauses++;
    expect(pauses).toBeGreaterThan(STEPS);
    expect(h.value.past.length).toBe(STEPS + 1);
    expect(JSON.stringify(h.value)).toBe(JSON.stringify(finish(readFileHistorySteps(whole.raw, whole.project, { renamedFrom: null, isRegistered: (id) => whole.assets.has(id) }))));
  });

  it('the old card, its pictures and its steps stay until the new one is there, all at once', async () => {
    const bytes = await file();
    other();
    const mine = st().project, looks: string[] = [];
    const off = useStore.subscribe((s, was) => {
      if (s.project !== was.project) looks.push(`${s.project.name}: ${allAssetIds().length} pictures`);
    });
    let over = false, looked = 0;
    const opening = openProjectBytes(bytes, { savedName: 'Worked on' }).then(() => (over = true));
    while (!over) {
      if (st().project === mine) expect(allAssetIds()).toEqual(['a_mine']), looked++;
      await new Promise((r) => setTimeout(r, 0));
    }
    await opening;
    off();
    expect(looked).toBeGreaterThan(3);
    expect(looks).toEqual([`Worked on: ${PHOTOS.length} pictures`]);
    expect(st()).toMatchObject({ savedName: 'Worked on', dirty: false });
    expect(st().past.length).toBe(STEPS + 1);
    for (const [i, id] of PHOTOS.entries()) expect(new Uint8Array(await getAssetBlob(id)!.arrayBuffer())[0]).toBe(i + 1);
  });

  it('two cards opened one right after the other: the last one stays, with its own pictures', async () => {
    const bytes = await file('First'), small = createProject({ name: 'Second' });
    clearAssets();
    registerAsset(meta('a_second'), picture(5));
    small.assets.a_second = meta('a_second');
    st().setProject(small);
    const second = (await buildProjectZip(small, { thumbnail: false })).bytes;
    await Promise.all([openProjectBytes(bytes, { savedName: 'First' }), openProjectBytes(second, { savedName: 'Second' })]);
    expect(st()).toMatchObject({ savedName: 'Second' });
    expect(st().project.name).toBe('Second');
    expect(allAssetIds()).toEqual(['a_second']);
  });

  it('a file that cannot be read leaves everything as it is, and the next one opens', async () => {
    const bytes = await file();
    other();
    const mine = st().project;
    await expect(openProjectBytes(bytes.slice(0, bytes.length - 400), { savedName: 'x' })).rejects.toThrow(/damaged/);
    expect(st().project).toBe(mine);
    expect(hasAsset('a_mine')).toBe(true);
    await openProjectBytes(bytes, { savedName: 'Worked on' });
    expect(st().savedName).toBe('Worked on');
  });

  it('what was done on the old card while the new one was read is kept before it goes', async () => {
    const bytes = await file();
    other();
    let there = '';
    kept.seen = () => (there = `${st().project.name}, ${allAssetIds().join()}`);
    const opening = openProjectBytes(bytes, { savedName: 'Worked on' });
    st().updateProject((d) => void (d.background.color = '#123456'), { label: 'Colour' });
    kept.unsaved = true;
    await opening;
    expect(kept.reasons.length).toBe(1);
    expect(there).toBe('Mine, a_mine');
    kept.reasons.length = 0;
    kept.unsaved = false;
    await openProjectBytes(bytes, { savedName: 'Worked on' });
    expect(kept.reasons).toEqual([]);
  });
});
