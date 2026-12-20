import { beforeEach, describe, expect, it, vi } from 'vitest';

// node 26 has no usable localStorage
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });

import { useStore, withStepIds } from '../store';
import { createProject, startLoose } from '../../model/factory';
import { docForWrite, packProject, unpackProject } from '../../project/zip';
import { encodeFileHistory } from '../../project/history/file';
import { readFileHistory } from '../../project/history/file';
import { HISTORY_FILE_NAME, type FileEncodeOptions } from '../../project/history/format';
import type { Project } from '../../model/types';

const opts = (o: Partial<FileEncodeOptions> = {}): FileEncodeOptions => ({
  maxSteps: 150,
  keepRemovedPictures: false,
  packedAssetIds: new Set(),
  missingAssetIds: new Set(),
  assetSize: () => null,
  assetMeta: () => null,
  now: 1000,
  ...o,
});

function rename(label: string, name: string): void {
  useStore.getState().updateProject((d) => {
    d.name = name;
  }, { label });
}

/** What io.ts buildProjectZip does with the live store, without pictures. */
function save(o: Partial<FileEncodeOptions> = {}): Uint8Array {
  const { project, past, future } = useStore.getState();
  const enc = encodeFileHistory(docForWrite(project), withStepIds(past), withStepIds(future), opts(o));
  return packProject(project, [], null, enc ? (pj) => ({ [HISTORY_FILE_NAME]: enc.finish(pj) }) : undefined);
}

/** What io.ts openProjectBytes does. */
function open(bytes: Uint8Array): Project {
  const up = unpackProject(bytes);
  const h = readFileHistory(up.raw, up.project, { renamedFrom: null, isRegistered: () => true, now: () => 0 });
  useStore.getState().installHistory(up.project, { past: h.past, future: h.future }, { savedName: 'x', left: h.left });
  return up.project;
}

beforeEach(() => {
  useStore.getState().setProject(startLoose(createProject()));
});

describe('undo history saved in the file', () => {
  it('round-trips the undo and redo steps (labels, ids, order) through packProject / unpackProject', () => {
    rename('Rename A', 'Alpha');
    rename('Rename B', 'Beta');
    rename('Rename C', 'Gamma');
    useStore.getState().undo(); // Beta is current, "Rename C" is a redo step
    const before = useStore.getState();
    const labels = (l: typeof before.past) => l.map((e) => e.label);
    const ids = before.past.map((e) => e.id);
    const bytes = save();

    useStore.getState().setProject(startLoose(createProject())); // another card in between
    expect(useStore.getState().past).toHaveLength(0);
    const p = open(bytes);

    const s = useStore.getState();
    expect(p.name).toBe('Beta');
    expect(labels(s.past)).toEqual(['Rename A', 'Rename B']);
    expect(labels(s.future)).toEqual(['Rename C']);
    expect(s.past.map((e) => e.id)).toEqual(ids);
    expect(s.dirty).toBe(false);
    // the restored steps really undo / redo to the same cards
    s.undo();
    expect(useStore.getState().project.name).toBe('Alpha');
    useStore.getState().redo();
    useStore.getState().redo();
    expect(useStore.getState().project.name).toBe('Gamma');
  });

  it('jumpTo / jumpBy go to a step in one move', () => {
    rename('One', 'n1');
    rename('Two', 'n2');
    rename('Three', 'n3');
    const s = open(save());
    expect(s.name).toBe('n3');
    const st = useStore.getState();
    expect(st.jumpTo({ kind: 'after', stepId: st.past[0].id! })).toBe(true); // after "One" = the state before "Two"
    expect(useStore.getState().project.name).toBe('n1');
    expect(useStore.getState().future.map((e) => e.label)).toEqual(['Two', 'Three']);
    expect(useStore.getState().jumpBy(2)).toBe(true);
    expect(useStore.getState().project.name).toBe('n3');
    expect(useStore.getState().jumpBy(1)).toBe(false); // nothing to redo
    expect(useStore.getState().jumpTo({ kind: 'origin' })).toBe(true);
    expect(useStore.getState().past).toHaveLength(0);
  });

  it('keeps the file small: a size cap leaves the oldest steps out and says so', () => {
    for (let i = 0; i < 60; i++) rename(`Step ${i}`, `name ${i} ${'x'.repeat(2000)}`);
    const bytes = save({ maxJsonBytes: 20_000 });
    open(bytes);
    const s = useStore.getState();
    expect(s.past.length).toBeGreaterThan(0);
    expect(s.past.length).toBeLessThan(60);
    expect(s.past[s.past.length - 1].label).toBe('Step 59'); // the newest steps are the ones kept
    expect(s.historyLeft?.undo).toBe(60 - s.past.length);
    expect(s.historyLeft?.reason).toBe('bytes');
  });

  it('a file without history, or with a damaged history.json, still opens (with no steps)', () => {
    rename('A', 'a');
    const plain = packProject(useStore.getState().project, []);
    expect(open(plain).name).toBe('a');
    expect(useStore.getState().past).toHaveLength(0);

    const damaged = packProject(useStore.getState().project, [], null, () => ({ [HISTORY_FILE_NAME]: new TextEncoder().encode('{ not json') }));
    expect(open(damaged).name).toBe('a');
    expect(useStore.getState().past).toHaveLength(0);
  });

  it('history off (0 steps) writes no history.json', () => {
    rename('A', 'a');
    const { project, past, future } = useStore.getState();
    expect(encodeFileHistory(docForWrite(project), withStepIds(past), withStepIds(future), opts({ maxSteps: 0 }))).toBeNull();
    expect(Object.keys(unpackProject(save({ maxSteps: 0 })).raw.entry(HISTORY_FILE_NAME) ? { x: 1 } : {})).toEqual([]);
  });

  it('new edits get stable ids and times, kept through undo and redo', () => {
    rename('A', 'a');
    const e = useStore.getState().past[0];
    expect(e.id).toMatch(/^h_/);
    expect(e.at).toBeGreaterThan(0);
    useStore.getState().undo();
    expect(useStore.getState().future[0].id).toBe(e.id);
    useStore.getState().redo();
    expect(useStore.getState().past[0]).toMatchObject({ id: e.id, at: e.at, label: 'A' });
  });
});
