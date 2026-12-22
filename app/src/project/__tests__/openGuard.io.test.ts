/**
 * DOC-022: the open guard is called from the open path (io.ts openProjectBytes). A card the crash note led with is, on its next
 * open without an explicit offset, offered "Open without the last change?" once; yes opens one step back with the step in Redo.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

// node 26 has no usable localStorage
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });

const ui = vi.hoisted(() => ({ answer: true, asked: [] as { title: string; message: unknown }[] }));
vi.mock('../../ui/project/overlays', () => ({
  confirmBox: (o: { title: string; message: unknown }) => {
    ui.asked.push(o);
    return Promise.resolve(ui.answer);
  },
  askText: () => Promise.resolve(null),
  toast: () => {},
  showRestoreNote: () => Promise.resolve('fresh'),
}));

import { useStore, withStepIds } from '../../state/store';
import { createProject, startLoose } from '../../model/factory';
import { docForWrite, packProject } from '../zip';
import { encodeFileHistory } from '../history/file';
import { HISTORY_FILE_NAME, type CrashContext, type FileEncodeOptions, type MarkerStep } from '../history/format';
import { armOpenGuard, armedOpenGuard } from '../history/openGuard';
import { openGuardWarned, openProjectBytes, peekCardHistory } from '../io';

const opts = (): FileEncodeOptions => ({ maxSteps: 150, keepRemovedPictures: false, packedAssetIds: new Set(), missingAssetIds: new Set(), assetSize: () => null, assetMeta: () => null, now: 1000 });

function rename(label: string, name: string): void {
  useStore.getState().updateProject((d) => {
    d.name = name;
  }, { label });
}

/** A saved card with three steps; returns its bytes and the marker a crash right after the last edit would leave. */
function savedCard(): { bytes: Uint8Array; marker: MarkerStep; card: string } {
  useStore.getState().setProject(startLoose(createProject()));
  rename('Rename A', 'Alpha');
  rename('Rename B', 'Beta');
  rename('Rename C', 'Gamma');
  const { project, past, future } = useStore.getState();
  const enc = encodeFileHistory(docForWrite(project), withStepIds(past), withStepIds(future), opts());
  const bytes = packProject(project, [], null, enc ? (pj) => ({ [HISTORY_FILE_NAME]: enc.finish(pj) }) : undefined);
  const top = past[past.length - 1];
  const prev = past[past.length - 2];
  const marker: MarkerStep = {
    card: project.id,
    name: 'Gamma',
    savedName: 'Gamma',
    fileName: null,
    head: { id: top.id!, label: top.label, at: top.at ?? null, depth: past.length, redo: 0 },
    did: { action: 'edit', label: 'Rename C', t: 5_000, from: prev.id! },
    load: null,
  };
  return { bytes, marker, card: project.id };
}
const ctx = (o: Partial<CrashContext> = {}): CrashContext => ({ loop: false, crashKind: 'process', stoppedAt: 5_500, ...o });

beforeEach(() => {
  ui.answer = true;
  ui.asked = [];
  armOpenGuard(null);
});

describe('the open guard in openProjectBytes (DOC-022)', () => {
  it('asks once and opens one step back, with the crashing step left in Redo', async () => {
    const { bytes, marker, card } = savedCard();
    armOpenGuard({ card, marker, ctx: ctx() });
    useStore.getState().setProject(startLoose(createProject()));
    const p = await openProjectBytes(bytes, { savedName: 'Gamma' });
    expect(ui.asked).toHaveLength(1);
    expect(ui.asked[0].title).toBe('Open without the last change?');
    expect(p.name).toBe('Beta');
    const s = useStore.getState();
    expect(s.project.name).toBe('Beta');
    expect(s.future.map((e) => e.label)).toEqual(['Rename C']);
    expect(s.dirty).toBe(true);
    expect(s.loaded.offset).toBe(-1);
    expect(armedOpenGuard()).toBeNull();
    // redoing the left-out change is the file's state again (DOC-062)
    s.redo();
    expect(useStore.getState().dirty).toBe(false);
    useStore.getState().undo();
    expect(useStore.getState().dirty).toBe(true);
    // the second open of the same card is plain again
    await openProjectBytes(bytes, { savedName: 'Gamma' });
    expect(ui.asked).toHaveLength(1);
    expect(useStore.getState().project.name).toBe('Gamma');
  });

  it('asks once per session: the same card and step is not asked again when the guard is armed again (sessionStorage)', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    const { bytes, marker, card } = savedCard();
    armOpenGuard({ card, marker, ctx: ctx() });
    await openProjectBytes(bytes, { savedName: 'Gamma' });
    expect(ui.asked).toHaveLength(1);
    expect(store.get('gluesday.openGuardWarned')).toContain(card);
    expect(openGuardWarned(`${card}|${marker.head.id}|${marker.did.t}`)).toBe(true);
    // the same crash armed again (e.g. the note shown twice): opens as saved without asking
    armOpenGuard({ card, marker, ctx: ctx() });
    await openProjectBytes(bytes, { savedName: 'Gamma' });
    expect(ui.asked).toHaveLength(1);
    expect(useStore.getState().project.name).toBe('Gamma');
    expect(armedOpenGuard()).toBeNull();
    // a different step of the same card (a new crash) is asked about
    armOpenGuard({ card, marker: { ...marker, did: { ...marker.did, t: 6_000 } }, ctx: ctx({ stoppedAt: 6_500 }) });
    await openProjectBytes(bytes, { savedName: 'Gamma' });
    expect(ui.asked).toHaveLength(2);
    vi.unstubAllGlobals();
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  });

  it('"Open as saved" keeps the card as saved and still uses the guard up', async () => {
    const { bytes, marker, card } = savedCard();
    armOpenGuard({ card, marker, ctx: ctx() });
    ui.answer = false;
    await openProjectBytes(bytes, { savedName: 'Gamma' });
    const s = useStore.getState();
    expect(s.project.name).toBe('Gamma');
    expect(s.future).toHaveLength(0);
    expect(s.dirty).toBe(false);
    expect(armedOpenGuard()).toBeNull();
  });

  it('does not ask for another card, without a guard, or when the caller gives an offset', async () => {
    const { bytes, marker, card } = savedCard();
    await openProjectBytes(bytes, { savedName: 'Gamma' });
    expect(ui.asked).toHaveLength(0);
    armOpenGuard({ card: 'some-other-card', marker: { ...marker, card: 'some-other-card' }, ctx: ctx() });
    await openProjectBytes(bytes, { savedName: 'Gamma' });
    expect(ui.asked).toHaveLength(0);
    expect(armedOpenGuard()?.card).toBe('some-other-card'); // stays armed for its own card
    armOpenGuard({ card, marker, ctx: ctx() });
    await openProjectBytes(bytes, { savedName: 'Gamma', offset: 0 });
    expect(ui.asked).toHaveLength(0);
    expect(useStore.getState().project.name).toBe('Gamma');
    expect(armedOpenGuard()?.card).toBe(card);
  });

  it('asks nothing when the marker step is not in the file (the change was never saved)', async () => {
    const { bytes, marker, card } = savedCard();
    armOpenGuard({ card, marker: { ...marker, head: { ...marker.head, id: 'h_unknown' }, did: { ...marker.did, from: 'h_other' } }, ctx: ctx() });
    await openProjectBytes(bytes, { savedName: 'Gamma' });
    expect(ui.asked).toHaveLength(0);
    expect(useStore.getState().project.name).toBe('Gamma');
  });

  it('peekCardHistory reads the step list without opening, null for junk', () => {
    const { bytes } = savedCard();
    const s = peekCardHistory(bytes);
    expect(s?.undo.map((x) => x.label)).toEqual(['Rename C', 'Rename B', 'Rename A']);
    expect(peekCardHistory(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});
