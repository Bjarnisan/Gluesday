/** Update the card: one undo step, nothing by itself, and the old file is kept the first time it would be written over. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const storage = vi.hoisted(() => {
  const data = new Map<string, string>();
  const fake = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: () => null, length: 0 };
  Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true, writable: true });
  return { data };
});

import { useStore } from '../../state/store';
import { versionWords } from '../../ui/version/VersionLine';
import { olderLook } from '../newestLook';
import { keepOldLook, keepOlderFile, keptOld, updateCard, type OlderFileStore } from '../updateCard';
import { packProject, unpackProject } from '../zip';

const fsName = 'node:fs';
const fs = (await import(/* @vite-ignore */ fsName)) as { readFileSync(p: string): Uint8Array };
const bytes = new Uint8Array(fs.readFileSync(decodeURIComponent(new URL('./samples/1.0.0-demo.gluesday', import.meta.url).pathname).replace(/^\/(?=[A-Za-z]:)/, '')));
const old = () => unpackProject(bytes).project;

const folder = (files: Record<string, Uint8Array>): OlderFileStore & { files: Map<string, Uint8Array> } => {
  const map = new Map(Object.entries(files));
  return { files: map, names: async () => [...map.keys()], read: async (n) => map.get(n)!, write: async (n, b) => void map.set(n, b) };
};

beforeEach(() => {
  storage.data.clear();
  useStore.getState().setProject(old(), { resetHistory: true });
});

describe('updateCard', () => {
  it('is one undo step, and Undo gives the very card back', () => {
    const was = useStore.getState().project;
    updateCard();
    expect(useStore.getState().past).toHaveLength(1);
    expect(useStore.getState().past[0].label).toBe('Update the card');
    expect(olderLook(useStore.getState().project).items).toEqual([]);
    useStore.getState().undo();
    expect(useStore.getState().project).toBe(was);
  });

  it('keeps the old file beside the card the first time it is saved over, and only then', async () => {
    const disk = folder({ Tree: bytes });
    expect(await keepOlderFile('Tree', useStore.getState().project, disk)).toBeNull(); // not updated: nothing to keep
    updateCard();
    const now = useStore.getState().project;
    expect(await keepOlderFile('Tree', now, disk)).toBe('Tree (older look)');
    expect(disk.files.get('Tree (older look)')).toEqual(bytes);
    disk.files.set('Tree', packProject(now, []));
    expect(await keepOlderFile('Tree', now, disk)).toBeNull();
    expect(disk.files.size).toBe(2);
  });

  it('never writes over a copy kept before', async () => {
    const other = new Uint8Array([1]);
    const disk = folder({ Tree: bytes, 'Tree (older look)': other });
    updateCard();
    expect(await keepOlderFile('Tree', useStore.getState().project, disk)).toBe('Tree (older look 2)');
    expect(disk.files.get('Tree (older look)')).toBe(other);
  });

  it('has nothing to keep under a new name, for another card, or when the update was undone', async () => {
    updateCard();
    const now = useStore.getState().project;
    expect(await keepOlderFile('New name', now, folder({ Tree: bytes }))).toBeNull();
    expect(await keepOlderFile('Tree', { ...now, id: 'p_other' }, folder({ Tree: bytes }))).toBeNull();
    useStore.getState().undo();
    expect(await keepOlderFile('Tree', useStore.getState().project, folder({ Tree: bytes }))).toBeNull();
  });

  it('says so when the old file cannot be read or copied, so that nothing is written over it', async () => {
    updateCard();
    const disk = folder({ Tree: bytes });
    disk.write = async () => Promise.reject(new Error('disk full'));
    await expect(keepOlderFile('Tree', useStore.getState().project, disk)).rejects.toThrow('disk full');
  });

  it('"Keep the old look" is remembered for that card', () => {
    const id = useStore.getState().project.id;
    expect(keptOld(id)).toBe(false);
    keepOldLook(id);
    expect(keptOld(id)).toBe(true);
    expect(keptOld('p_other')).toBe(false);
    updateCard();
    expect(keptOld(id)).toBe(false);
  });
});

it('the version is said with the day it was built', () => {
  expect(versionWords({ version: '1.0.0', time: '2026-12-28 18:05', git: 'abc1234' })).toBe('Gluesday 1.0.0, 28 December 18:05');
  expect(versionWords({ version: 'unknown', time: 'unknown', git: 'unknown' })).toBe('Gluesday');
});
