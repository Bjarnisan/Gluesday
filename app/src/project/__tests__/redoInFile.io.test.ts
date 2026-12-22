/**
 * Redo steps in the saved file (owner, DOC-062): they are written and read through the real save and open code
 * (buildProjectZip / openProjectBytes), and a card is unchanged only when its state AND its redo list are what was saved.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const prefStore = vi.hoisted(() => {
  const m = new Map<string, string>();
  // node 26 has no usable localStorage
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  return m;
});

vi.mock('../../ui/project/overlays', () => ({
  confirmBox: () => Promise.resolve(true),
  askText: () => Promise.resolve(null),
  toast: () => {},
  showRestoreNote: () => Promise.resolve('fresh'),
}));

import { useStore } from '../../state/store';
import { groupSelection, renameGroup } from '../../state/groupOps';
import { createProject, createShapeLayer, startLoose } from '../../model/factory';
import { clearAssets, getAssetBlob, registerAsset } from '../../assets/assetStore';
import { unpackProject } from '../zip';
import { peekFileHistory } from '../history/file';
import { setFileHistorySteps } from '../history/prefs';
import { buildProjectZip, openProjectBytes } from '../io';
import type { AssetMeta } from '../../model/types';

const st = () => useStore.getState();
const rename = (name: string): void => st().updateProject((d) => void (d.name = name), { label: `Rename ${name}` });
const redoLabels = () => st().future.map((e) => e.label);

/** What a save does: build the file, then mark exactly what was written as saved. */
async function save(): Promise<Uint8Array> {
  const { bytes, saved } = await buildProjectZip(st().project, { thumbnail: false });
  st().markSaved('Card', saved);
  return bytes;
}
async function reopen(bytes: Uint8Array): Promise<void> {
  st().setProject(startLoose(createProject()));
  await openProjectBytes(bytes, { savedName: 'Card' });
}
const redoInFile = (bytes: Uint8Array): string[] => peekFileHistory(unpackProject(bytes).raw)?.redo.map((x) => x.label) ?? [];

beforeEach(() => {
  prefStore.clear();
  setFileHistorySteps(150);
  clearAssets();
  st().setProject(startLoose(createProject({ name: 'Card' })), { savedName: 'Card' });
});

describe('redo steps survive save and open', () => {
  it('the file holds them, and Redo works after reopening', async () => {
    rename('one');
    rename('two');
    rename('three');
    st().undo();
    st().undo();
    const bytes = await save();
    expect(redoInFile(bytes)).toEqual(['Rename two', 'Rename three']);
    await reopen(bytes);
    expect(st().project.name).toBe('one');
    expect(redoLabels()).toEqual(['Rename two', 'Rename three']);
    expect(st().dirty).toBe(false);
    st().redo();
    st().redo();
    expect(st().project.name).toBe('three');
  });

  it('"Saved cards keep: 20" keeps the 20 nearest redo steps; the card is clean after the save', async () => {
    setFileHistorySteps(20);
    for (let i = 0; i < 30; i++) rename(`n${i}`);
    st().jumpBy(-30);
    const bytes = await save();
    expect(st().dirty).toBe(false);
    expect(st().future).toHaveLength(30); // only the file is trimmed
    await reopen(bytes);
    expect(st().future).toHaveLength(20);
    expect(st().future[0].label).toBe('Rename n0');
  });

  it('a redo step that would bring back a photo the card no longer has is not saved (nor its picture)', async () => {
    rename('one');
    const meta: AssetMeta = { id: 'private', kind: 'source', name: 'private photo', mime: 'image/png', width: 1, height: 1, createdAt: 1 };
    registerAsset(meta, new Blob(['secret'], { type: 'image/png' }));
    st().updateProject((d) => void (d.assets.private = meta), { label: 'Import photo' });
    st().undo();
    const bytes = await save();
    const up = unpackProject(bytes);
    expect([...up.assets.keys()]).toEqual([]);
    expect(redoInFile(bytes)).toEqual([]);
    expect(new TextDecoder().decode(up.raw.entry('history.json') ?? undefined)).not.toContain('private');
    expect(st().dirty).toBe(false); // saved: the step the file cannot hold does not keep the card "unsaved"
    expect(getAssetBlob('private')).toBeDefined(); // still redoable in this window
    await reopen(bytes);
    expect(redoLabels()).toEqual([]);
  });
});

describe('a card with a group, saved and opened again', () => {
  it('is the same card, clean, with its undo steps (they are saved by default)', async () => {
    for (const shape of ['star', 'heart'] as const) st().addLayer(createShapeLayer(st().project, shape, '#000'));
    st().select(st().project.layers.map((l) => l.id));
    groupSelection();
    renameGroup('g_1', 'Pair');
    const card = () => JSON.parse(JSON.stringify({ ...st().project, updatedAt: 0 }));
    const was = card();
    const labels = st().past.map((e) => e.label);
    expect(was.groups.list[0].name).toBe('Pair');
    await reopen(await save());
    expect(card()).toEqual(was);
    expect(st().dirty).toBe(false);
    expect(st().past.map((e) => e.label)).toEqual(labels);
  });
});

describe('unchanged only when the state and the redo list are as saved', () => {
  const addStar = () => st().addLayer(createShapeLayer(st().project, 'star', '#000'));

  it('save, edit, undo: unsaved (a redo step the file lacks); save again: clean, and Redo works after reopening', async () => {
    addStar();
    await save();
    rename('edited');
    st().undo();
    expect(st().dirty).toBe(true);
    const bytes = await save();
    expect(st().dirty).toBe(false);
    await reopen(bytes);
    expect(st().dirty).toBe(false);
    st().redo();
    expect(st().project.name).toBe('edited');
  });

  it('saved at an earlier step: redo and back is clean, a different redo list is not', async () => {
    rename('one');
    rename('two');
    st().undo();
    await save();
    st().redo();
    expect(st().dirty).toBe(true);
    st().undo();
    expect(st().dirty).toBe(false);
    rename('other');
    st().undo();
    expect(st().project.name).toBe('one');
    expect(st().dirty).toBe(true);
  });

  it('the whole redo list counts, not only its first step', async () => {
    rename('a');
    rename('b');
    st().jumpBy(-2);
    const bytes = await save(); // redo list: a, b
    await reopen(bytes);
    st().redo();
    rename('c'); // b is gone
    st().jumpBy(-2); // redo list: a, c
    expect(st().dirty).toBe(true);
  });

  it('jumping through the History tab and back is clean', async () => {
    rename('one');
    rename('two');
    rename('three');
    st().undo();
    await save();
    st().jumpTo({ kind: 'origin' });
    expect(st().dirty).toBe(true);
    st().jumpBy(2);
    expect(st().dirty).toBe(false);
    st().jumpBy(1);
    expect(st().dirty).toBe(true);
    st().jumpBy(-1);
    expect(st().dirty).toBe(false);
  });

  it('a drag right after a save is its own step, so one Undo is back on the saved card', async () => {
    const move = (name: string) => st().updateProject((d) => void (d.name = name), { label: 'Move', coalesce: 'k' });
    move('x1');
    await save();
    move('x2'); // within the merge window of the drag before the save
    st().undo();
    expect(st().project.name).toBe('x1');
  });

  it('a change that is not an undo step keeps the card unsaved', async () => {
    rename('one');
    await save();
    st().updateProject((d) => void (d.name = 'quiet'), { noHistory: true });
    expect(st().dirty).toBe(true);
    st().undo();
    expect(st().dirty).toBe(true);
    st().redo();
    expect(st().dirty).toBe(true); // Redo brings the quiet change back with the step
  });

  it('edit and undo while the file is being written: unsaved', async () => {
    rename('one');
    const building = buildProjectZip(st().project, { thumbnail: false });
    rename('during');
    st().undo();
    st().markSaved('Card', (await building).saved);
    expect(st().dirty).toBe(true);
    st().redo();
    expect(st().dirty).toBe(true);
  });

  it('history Off: the file has no redo steps, so undo back to the saved card is clean', async () => {
    setFileHistorySteps(0);
    rename('one');
    const bytes = await save();
    expect(unpackProject(bytes).raw.entry('history.json')).toBeFalsy();
    rename('two');
    expect(st().dirty).toBe(true);
    st().undo();
    expect(st().dirty).toBe(false);
    setFileHistorySteps(150); // the file is still the one without steps
    st().redo();
    st().undo();
    expect(st().dirty).toBe(false);
    setFileHistorySteps(0);
    await reopen(bytes);
    rename('three');
    st().undo();
    expect(st().dirty).toBe(false);
  });

  it('a new, never saved card is clean again after undo (there is no file to differ from)', () => {
    st().setProject(startLoose(createProject()));
    rename('x');
    st().undo();
    expect(st().dirty).toBe(false);
  });
});
