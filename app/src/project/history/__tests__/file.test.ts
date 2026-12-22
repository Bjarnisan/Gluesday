import { describe, expect, it, vi } from 'vitest';
import { unzipSync, zipSync, strToU8 } from 'fflate';
import { produce } from 'immer';
import { createImageLayer, createTextLayer } from '../../../model/factory';
import type { Project } from '../../../model/types';
import { normalizeProject, unpackProject, type PackedAsset } from '../../zip';
import { countDistinct, deepEqualJson } from '../diff';
import { FILE_HISTORY_MAX_JSON_BYTES, FILE_HISTORY_READ_MAX_BYTES, GATES, MAX_HISTORY, type FileEncodeOptions, type HistoryEntryV2, type UnpackedRaw } from '../format';
import { encodeFileHistory, peekFileHistory, readFileHistory } from '../file';
import { originLabel } from '../nav';
import { encodeRecordHistory, restoreRecordHistory } from '../record';
import { cardAssets, fakeBytes, jsonClone, makeRaw, meta, ordinaryEdits, Sim, smallCard, zipWithHistory, type AnyObj } from './helpers';

function opts(doc: Project, o: Partial<FileEncodeOptions> = {}): FileEncodeOptions {
  return {
    maxSteps: 150,
    keepRemovedPictures: false,
    packedAssetIds: new Set(Object.keys(doc.assets)),
    missingAssetIds: new Set<string>(),
    assetSize: () => 1000,
    assetMeta: () => null,
    now: 1_797_581_300_000,
    build: 'test build',
    ...o,
  };
}

/** What io.ts openProjectBytes will do: unpack, register the card's own pictures, read the history. */
function open(bytes: Uint8Array, o: { renamedFrom?: string | null; registered?: Set<string>; main?: Project } = {}) {
  const up = unpackProject(bytes);
  const raw = makeRaw(bytes);
  const registered = o.registered ?? new Set(up.assets.keys());
  const main = o.main ?? up.project;
  const res = readFileHistory(raw, main, { renamedFrom: o.renamedFrom ?? null, isRegistered: (id) => registered.has(id) });
  return { up, raw, res, main };
}

function edited(n = 30, undos = 3): Sim {
  const sim = new Sim(smallCard());
  ordinaryEdits(sim, n);
  for (let i = 0; i < undos; i++) sim.undo();
  return sim;
}

const sameEntries = (got: HistoryEntryV2<Project>[], want: HistoryEntryV2<Project>[]): void => {
  expect(got.length).toBe(want.length);
  for (let i = 0; i < want.length; i++) {
    expect([got[i].id, got[i].label, got[i].at]).toEqual([want[i].id, want[i].label, want[i].at]);
    expect(deepEqualJson(got[i].project, normalizeProject(jsonClone(want[i].project)))).toBe(true);
  }
};

describe('file codec: save -> zip -> open', () => {
  it('restores past and future equal to normalizeProject of the originals, with the same ids, labels and times', () => {
    const sim = edited(30, 3);
    expect(sim.future.length).toBe(3);
    const enc = encodeFileHistory(sim.project, sim.past, sim.future, opts(sim.project));
    expect(enc).not.toBeNull();
    expect(enc!.kept).toEqual({ undo: sim.past.length, redo: 3 });
    expect(enc!.left).toEqual({ undo: 0, redo: 0, reason: null });
    expect(enc!.extraAssetIds).toEqual([]);
    const bytes = zipWithHistory(sim.project, cardAssets(sim.project), enc);
    const { res, main } = open(bytes);
    expect(res.problems).toEqual([]);
    expect(res.writtenAt).toBe(1_797_581_300_000);
    sameEntries(res.past, sim.past);
    sameEntries(res.future, sim.future);
    expect(res.extraAssets).toEqual([]);
    // sharing rebuilt (gate G6)
    const inSession = countDistinct([sim.project, ...sim.past.map((e) => e.project), ...sim.future.map((e) => e.project)]);
    const restored = countDistinct([main, ...res.past.map((e) => e.project), ...res.future.map((e) => e.project)]);
    expect(restored).toBeLessThanOrEqual(inSession * GATES.distinctObjectsMaxRatioAfterRestore);
  });

  it('sharing is rebuilt against the card io.ts parsed separately (the reshare memo)', () => {
    const p0 = smallCard();
    (p0.layers.find((l) => l.id === 'l_glue') as unknown as AnyObj).strokes = Array.from({ length: 30 }, (_, i) => ({ widthMm: 9, points: Array.from({ length: 40 }, (_, k) => [i, k]) }));
    const sim = new Sim(p0);
    ordinaryEdits(sim, 40, 5);
    const enc = encodeFileHistory(sim.project, sim.past, [], opts(sim.project));
    const { res, main } = open(zipWithHistory(sim.project, cardAssets(sim.project), enc));
    sameEntries(res.past, sim.past);
    const glue = (p: Project) => (p.layers.find((l) => l.id === 'l_glue') as unknown as AnyObj | undefined)?.strokes as unknown;
    // every restored snapshot whose strokes are unchanged holds the main card's very array
    const unchanged = res.past.filter((e) => deepEqualJson(glue(e.project), glue(main)));
    expect(unchanged.length).toBeGreaterThan(0);
    for (const e of unchanged) expect(glue(e.project)).toBe(glue(main));
  });

  it('history.json is small: 50 steps well under gate G1', () => {
    const sim = edited(90, 0);
    expect(sim.past.length).toBeGreaterThan(50);
    const enc = encodeFileHistory(sim.project, sim.past, [], opts(sim.project, { maxSteps: 50 }));
    const bytes = zipWithHistory(sim.project, cardAssets(sim.project), enc);
    const files = unzipSync(bytes);
    const deflated = zipSync({ 'history.json': [files['history.json'], { level: 6 }] }).length;
    expect(deflated).toBeLessThan(GATES.fileHistoryDeflatedMaxBytes50);
    expect(enc!.kept.undo).toBe(50);
    expect(enc!.left).toEqual({ undo: sim.past.length - 50, redo: 0, reason: 'steps' });
    expect(enc!.jsonBytes).toBeGreaterThan(files['history.json'].length - 40);
    expect(enc!.jsonBytes).toBeLessThan(files['history.json'].length + 120);
  });

  it('a wrapped zip (one folder) reads the same', () => {
    const sim = edited(8, 1);
    const enc = encodeFileHistory(sim.project, sim.past, sim.future, opts(sim.project));
    const { res, raw } = open(zipWithHistory(sim.project, cardAssets(sim.project), enc, { prefix: 'Family/' }));
    expect(raw.prefix).toBe('Family/');
    expect(res.problems).toEqual([]);
    expect(res.past.length).toBe(sim.past.length);
    expect(res.future.length).toBe(1);
  });

  it('a file without history.json opens with empty history and no problem', () => {
    const sim = edited(5, 0);
    const { res } = open(zipWithHistory(sim.project, cardAssets(sim.project), null));
    expect(res).toMatchObject({ past: [], future: [], problems: [], writtenAt: 0, left: { undo: 0, redo: 0, reason: null } });
  });

  it('maxSteps 0 (Off) or nothing to write gives null; 20 keeps 20 each way', () => {
    const sim = edited(80, 25);
    expect(sim.past.length).toBeGreaterThan(20);
    expect(encodeFileHistory(sim.project, sim.past, sim.future, opts(sim.project, { maxSteps: 0 }))).toBeNull();
    expect(encodeFileHistory(sim.project, [], [], opts(sim.project))).toBeNull();
    const enc = encodeFileHistory(sim.project, sim.past, sim.future, opts(sim.project, { maxSteps: 20 }))!;
    expect(enc.kept).toEqual({ undo: 20, redo: 20 });
    expect(enc.left).toEqual({ undo: sim.past.length - 20, redo: 5, reason: 'steps' });
  });
});

describe('file codec: damaged, foreign and edited files', () => {
  const sim = edited(20, 2);
  const enc = encodeFileHistory(sim.project, sim.past, sim.future, opts(sim.project))!;
  const assets = cardAssets(sim.project);
  const mutateSteps = (fn: (h: AnyObj) => void) => (text: string) => {
    const h = JSON.parse(text) as AnyObj;
    fn(h);
    return JSON.stringify(h);
  };

  it('an edited project.json gives no history and one problem; the card still opens', () => {
    const bytes = zipWithHistory(sim.project, assets, enc, { mutateProjectJson: (b) => strToU8(new TextDecoder().decode(b).replace('"Family"', '"Famila"')) });
    const { res, up } = open(bytes);
    expect(up.project.name).toBe('Famila');
    expect(res.past).toEqual([]);
    expect(res.problems).toEqual(['the saved history belongs to another version of this card (project.json was changed)']);
  });
  it('v: 2 is ignored', () => {
    const { res } = open(zipWithHistory(sim.project, assets, enc, { mutateHistory: (t) => t.replace('"v":1', '"v":2') }));
    expect(res.past).toEqual([]);
    expect(res.problems).toEqual(['the saved history was written by a newer version of Gluesday']);
  });
  it('JSON junk is ignored', () => {
    const { res } = open(zipWithHistory(sim.project, assets, enc, { mutateHistory: () => '{nope' }));
    expect(res.past).toEqual([]);
    expect(res.problems.length).toBe(1);
  });
  it('a corrupt middle step keeps the nearer steps', () => {
    const mid = 6;
    const { res } = open(zipWithHistory(sim.project, assets, enc, { mutateHistory: mutateSteps((h) => (h.undo[mid].d = { t: 'k', c: { nope: { s: { x: 1 } } } })) }));
    expect(res.past.length).toBe(mid);
    expect(res.future.length).toBe(2);
    expect(res.left).toEqual({ undo: sim.past.length - mid, redo: 0, reason: 'unreadable' });
    expect(res.problems.length).toBe(1);
    // the kept steps are the NEAREST ones
    expect(res.past.map((e) => e.id)).toEqual(sim.past.slice(-mid).map((e) => e.id));
  });
  it('a foreign card id truncates', () => {
    const { res } = open(zipWithHistory(sim.project, assets, enc, { mutateHistory: mutateSteps((h) => (h.undo[2].d = { s: { id: 'p_other' } })) }));
    expect(res.past.length).toBe(2);
    expect(res.problems[0]).toMatch(/another card/);
  });
  it('a step with junk metas keeps its state, with safe metas', () => {
    const { res } = open(zipWithHistory(sim.project, assets, enc, { mutateHistory: mutateSteps((h) => {
      h.undo[0].label = 42;
      h.undo[0].id = 'bad id';
      h.undo[1].id = h.undo[2].id;
    }) }));
    expect(res.past.length).toBe(sim.past.length);
    const top = res.past[res.past.length - 1];
    expect(top.label).toBe('Edit');
    expect(top.id).toMatch(/^h_/);
    expect(new Set([...res.past, ...res.future].map((e) => e.id)).size).toBe(res.past.length + res.future.length);
  });
});

describe('file codec: pictures', () => {
  /** A card with a photo cut-out that is later removed with "Remove picture and cut-out" (its metas deleted). */
  function removedPhoto(): Sim {
    const p = smallCard();
    p.assets.a_photo = meta('a_photo', 'source', 'image/jpeg', 'Photo.jpg');
    p.assets.a_photo_mask = { ...meta('a_photo_mask', 'mask'), parentId: 'a_photo' };
    const l = createImageLayer(p, { sourceAssetId: 'a_photo', maskAssetId: 'a_photo_mask', crop: { x: 0, y: 0, w: 100, h: 80 } });
    l.id = 'l_photo';
    p.layers.push(l);
    const sim = new Sim(p);
    ordinaryEdits(sim, 5, 3);
    sim.edit('Remove picture and 1 cut-out', (d) => {
      d.layers = d.layers.filter((x) => x.id !== 'l_photo');
      delete d.assets.a_photo;
      delete d.assets.a_photo_mask;
    });
    ordinaryEdits(sim, 5, 4);
    return sim;
  }
  const stepsAfterRemoval = (sim: Sim) => sim.past.length - sim.past.findIndex((e) => e.label.startsWith('Remove picture')) - 1;

  it('by default a removed photo is not saved: the undo side ends before the removal', () => {
    const sim = removedPhoto();
    const enc = encodeFileHistory(sim.project, sim.past, sim.future, opts(sim.project))!;
    const after = stepsAfterRemoval(sim);
    expect(enc.kept.undo).toBe(after);
    expect(enc.extraAssetIds).toEqual([]);
    expect(enc.left).toEqual({ undo: sim.past.length - after, redo: 0, reason: 'pictures' });
    const { res } = open(zipWithHistory(sim.project, cardAssets(sim.project), enc));
    expect(res.past.length).toBe(after);
    expect(res.left.reason).toBe('pictures');
    expect(originLabel(res.left)).toBe('Older steps need a photo you removed, so they weren’t saved');
  });

  it('with the opt-in the removed photo travels (undo side) and is handed back to register', () => {
    const sim = removedPhoto();
    const enc = encodeFileHistory(sim.project, sim.past, sim.future, opts(sim.project, { keepRemovedPictures: true, assetSize: (id) => (id === 'a_photo' ? 5000 : 700) }))!;
    expect(enc.kept.undo).toBe(sim.past.length);
    expect(enc.extraAssetIds.sort()).toEqual(['a_photo', 'a_photo_mask']);
    expect(enc.extraPictureBytes).toBe(5700);
    const removedMeta = sim.past[0].project.assets;
    const extra: PackedAsset[] = enc.extraAssetIds.map((id) => ({ id, mime: removedMeta[id].mime, bytes: fakeBytes(50, id.length) }));
    const bytes = zipWithHistory(sim.project, cardAssets(sim.project), enc, { extraAssets: extra });
    const hist = JSON.parse(new TextDecoder().decode(unzipSync(bytes)['history.json'])) as AnyObj;
    expect(hist.assets.a_photo).toMatchObject({ id: 'a_photo', mime: 'image/jpeg', name: 'Photo.jpg', kind: 'source' });
    const { res, up } = open(bytes);
    expect(up.assets.has('a_photo')).toBe(false); // today's reader ignores the unlisted picture
    expect(res.problems).toEqual([]);
    expect(res.past.length).toBe(sim.past.length);
    expect(res.extraAssets.map((a) => [a.meta.id, a.mime, a.bytes.length]).sort()).toEqual([
      ['a_photo', 'image/jpeg', 50],
      ['a_photo_mask', 'image/png', 50],
    ]);
  });

  it('the picture budget ends the undo side even with the opt-in', () => {
    const sim = removedPhoto();
    const enc = encodeFileHistory(sim.project, sim.past, sim.future, opts(sim.project, { keepRemovedPictures: true, assetSize: () => 5 * 1024 * 1024 }))!;
    expect(enc.kept.undo).toBe(stepsAfterRemoval(sim));
    expect(enc.left.reason).toBe('pictures');
  });

  it('a step that needs a picture missing from the file truncates (a hand-edited file)', () => {
    const sim = removedPhoto();
    const enc = encodeFileHistory(sim.project, sim.past, sim.future, opts(sim.project, { keepRemovedPictures: true }))!;
    // the extra pictures are NOT packed
    const { res } = open(zipWithHistory(sim.project, cardAssets(sim.project), enc));
    expect(res.past.length).toBe(stepsAfterRemoval(sim));
    expect(res.left.reason).toBe('missing-picture');
    expect(res.extraAssets).toEqual([]);
  });

  it('a redo step never brings a picture into the file (an import the user undid)', () => {
    const sim = new Sim(smallCard());
    ordinaryEdits(sim, 4);
    sim.edit('Import IMG_2034.jpg', (d) => {
      d.assets.a_new = meta('a_new', 'source', 'image/jpeg');
    });
    sim.edit('Move', (d) => void (d.layers[0].transform.x += 9));
    sim.undo();
    sim.undo();
    const enc = encodeFileHistory(sim.project, sim.past, sim.future, opts(sim.project, { keepRemovedPictures: true }))!;
    expect(enc.kept).toEqual({ undo: sim.past.length, redo: 0 });
    expect(enc.extraAssetIds).toEqual([]);
    expect(enc.left).toEqual({ undo: 0, redo: 2, reason: 'pictures' });
  });

  it('history pictures never overwrite a registered id', () => {
    const sim = removedPhoto();
    const enc = encodeFileHistory(sim.project, sim.past, sim.future, opts(sim.project, { keepRemovedPictures: true }))!;
    const extra: PackedAsset[] = enc.extraAssetIds.map((id) => ({ id, mime: 'image/png', bytes: fakeBytes(10) }));
    const bytes = zipWithHistory(sim.project, cardAssets(sim.project), enc, { extraAssets: extra });
    const up = unpackProject(bytes);
    const { res } = open(bytes, { registered: new Set([...up.assets.keys(), 'a_photo']) });
    expect(res.extraAssets.map((a) => a.meta.id)).toEqual(['a_photo_mask']);
  });

  it('a card with a missing picture keeps its saved history AND its autosave history (F3)', () => {
    const p = smallCard();
    p.assets.a_lost = meta('a_lost', 'source', 'image/jpeg'); // listed, but its blob is gone
    const sim = new Sim(p);
    ordinaryEdits(sim, 12, 5);
    sim.undo();
    const has = (id: string) => id !== 'a_lost';
    const packed = new Set(Object.keys(sim.project.assets).filter(has));
    const enc = encodeFileHistory(sim.project, sim.past, sim.future, opts(sim.project, { packedAssetIds: packed, missingAssetIds: new Set(['a_lost']), assetSize: (id) => (has(id) ? 1000 : null) }))!;
    expect(enc.kept).toEqual({ undo: sim.past.length, redo: 1 });
    const bytes = zipWithHistory(sim.project, cardAssets(sim.project).filter((a) => has(a.id)), enc);
    const { res, up } = open(bytes);
    expect(up.warnings.some((w) => w.includes('a_lost'))).toBe(true);
    expect(res.problems).toEqual([]);
    expect(res.past.length).toBe(sim.past.length);
    expect(res.future.length).toBe(1);
    // the autosave record of the same card
    const rec = encodeRecordHistory(sim.project, sim.past, sim.future, { assetSize: (id) => (has(id) ? 1000 : null) });
    expect(rec.history?.undo.length).toBe(sim.past.length);
    expect(rec.assetIds).not.toContain('a_lost');
    const back = restoreRecordHistory({ project: sim.project, history: structuredClone(rec.history) }, 0, { isRegistered: has });
    expect(back.problems).toEqual([]);
    expect(back.past.length).toBe(sim.past.length);
    expect(back.future.length).toBe(1);
  });
});

describe('file codec: limits', () => {
  it('more than 150 steps per side decode only 150', () => {
    const p = smallCard();
    const states: Project[] = [produce(p, () => undefined)];
    for (let i = 0; i < 200; i++) states.push(produce(states[i], (d) => void (d.layers[1].transform.x = i)));
    const past = states.slice(0, 200).map((s, i) => ({ id: `h_${i}`, label: 'Move', at: 1000 + i, project: s }));
    const doc = states[200];
    const enc = encodeFileHistory(doc, past, [], opts(doc, { maxSteps: 1000 }))!;
    expect(enc.kept.undo).toBe(200);
    const { res } = open(zipWithHistory(doc, cardAssets(doc), enc));
    expect(res.past.length).toBe(MAX_HISTORY);
    expect(res.left).toEqual({ undo: 50, redo: 0, reason: 'steps' });
    expect(res.past[res.past.length - 1].id).toBe('h_199');
  });

  /** A 52 KB lettering rewritten `n` times (a heavy step each: its text is stored per step). */
  function longLettering(n: number): Sim {
    const p = smallCard();
    const t = createTextLayer(p, 'x');
    t.id = 'l_long';
    p.layers.push(t);
    const sim = new Sim(p);
    for (let i = 0; i < n; i++)
      sim.edit('Edit text', (d) => {
        const l = d.layers.find((x) => x.id === 'l_long');
        if (l && l.kind === 'text') l.text = `${i}${'lorem ipsum '.repeat(4400)}`.slice(0, 52_000);
      });
    return sim;
  }

  it('the 4 MB cap: 150 heavy steps (52 KB lettering each) keep the newest ~76, oldest left out, reason bytes', () => {
    const sim = longLettering(150);
    expect(sim.past.length).toBe(150); // the session itself keeps every step
    const enc = encodeFileHistory(sim.project, sim.past, [], opts(sim.project))!;
    expect(enc.left.reason).toBe('bytes');
    expect(enc.kept.undo).toBeGreaterThanOrEqual(70);
    expect(enc.kept.undo).toBeLessThanOrEqual(78);
    expect(enc.kept.undo + enc.left.undo).toBe(150);
    const files = unzipSync(zipWithHistory(sim.project, cardAssets(sim.project), enc));
    expect(files['history.json'].length).toBeLessThanOrEqual(FILE_HISTORY_MAX_JSON_BYTES);
    expect(FILE_HISTORY_MAX_JSON_BYTES).toBe(4_000_000);
    // the newest steps are the ones kept, and the file reopens with them
    const { res } = open(zipWithHistory(sim.project, cardAssets(sim.project), enc));
    expect(res.past.length).toBe(enc.kept.undo);
    expect(res.past[res.past.length - 1].id).toBe(sim.past[sim.past.length - 1].id);
    expect(sim.past.length).toBe(150); // saving did not touch the session's undo
  }, 60000);

  it('40 heavy steps (2 MB) were over the old 1 MB cap and are now all kept; ordinary 150 steps are never trimmed', () => {
    const sim = longLettering(40);
    const enc = encodeFileHistory(sim.project, sim.past, [], opts(sim.project))!;
    expect(enc.left.undo).toBe(0);
    expect(enc.kept.undo).toBe(40);
    const ord = edited(150, 0);
    const e2 = encodeFileHistory(ord.project, ord.past, [], opts(ord.project))!;
    expect(e2.left.reason).toBeNull();
    expect(e2.kept.undo).toBe(150);
  }, 60000);
  it('more than 16 MB is refused before inflating (and by size if a reader inflated it anyway)', () => {
    const sim = edited(3, 0);
    const base = unzipSync(zipWithHistory(sim.project, cardAssets(sim.project), null));
    const huge = new Uint8Array(FILE_HISTORY_READ_MAX_BYTES + 10).fill(0x20);
    const bytes = zipSync({ ...base, 'history.json': [huge, { level: 6 }] });
    const raw = makeRaw(bytes);
    expect(raw.skipped).toEqual(['history.json']);
    const up = unpackProject(bytes);
    const r = readFileHistory(raw, up.project, { renamedFrom: null, isRegistered: () => true });
    expect(r.problems).toEqual(['the saved history is too big to read']);
    expect(r.past).toEqual([]);
    expect(peekFileHistory(raw)).toBeNull();
    const inflated: UnpackedRaw = { ...raw, skipped: [], entry: (path) => (path === 'history.json' ? huge : raw.entry(path)) };
    expect(readFileHistory(inflated, up.project, { renamedFrom: null, isRegistered: () => true }).problems).toEqual(['the saved history is too big to read']);
  });

  it('a 20,000-deep unknown field: readFileHistory returns without throwing', () => {
    let deep: AnyObj = { v: 1 };
    for (let i = 0; i < 20_000; i++) deep = { d: deep };
    const p0 = smallCard();
    (p0.layers[2] as unknown as AnyObj).deep = deep; // shared by every state (immer would freeze it recursively)
    const states: Project[] = [p0];
    for (let i = 0; i < 6; i++) states.push({ ...states[i], updatedAt: 10 + i, layers: states[i].layers.map((l, k) => (k === 1 ? { ...l, transform: { ...l.transform, x: i } } : l)) });
    const past = states.slice(0, 6).map((s, i) => ({ id: `h_${i}`, label: 'Move', at: 1000 + i, project: s }));
    const doc = states[6];
    const enc = encodeFileHistory(doc, past, [], opts(doc));
    expect(enc).not.toBeNull();
    expect(enc!.kept.undo).toBe(6);
    const bytes = zipWithHistory(doc, cardAssets(doc), enc);
    let r: ReturnType<typeof open> | null = null;
    expect(() => (r = open(bytes))).not.toThrow();
    expect(Array.isArray((r as unknown as ReturnType<typeof open>).res.past)).toBe(true);
  });

  it('a computer that is busy for hours loses no step', () => {
    const sim = edited(20, 2);
    const enc = encodeFileHistory(sim.project, sim.past, sim.future, opts(sim.project));
    let t = 0;
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => (t += 3_600_000));
    const { res } = open(zipWithHistory(sim.project, cardAssets(sim.project), enc));
    spy.mockRestore();
    expect(res.problems).toEqual([]);
    expect([res.past.length, res.future.length]).toEqual([sim.past.length, sim.future.length]);
    expect(res.left).toEqual({ undo: 0, redo: 0, reason: null });
  });
});

describe('file codec: names and peeking', () => {
  it('the open rename reaches only snapshots with the raw default name (F12)', () => {
    const p = smallCard('My card');
    const sim = new Sim(p);
    ordinaryEdits(sim, 3, 2);
    sim.edit('Rename card', (d) => void (d.name = 'Draft'));
    ordinaryEdits(sim, 3, 5);
    sim.edit('Rename card', (d) => void (d.name = 'My card'));
    const enc = encodeFileHistory(sim.project, sim.past, [], opts(sim.project));
    const bytes = zipWithHistory(sim.project, cardAssets(sim.project), enc);
    const up = unpackProject(bytes);
    expect(up.project.name).toBe('My card');
    const main = { ...up.project, name: 'Family' }; // io.ts: a default name takes the file's name
    const { res } = open(bytes, { renamedFrom: 'My card', main });
    const names = res.past.map((e) => e.project.name);
    expect(names[names.length - 1]).toBe('Draft'); // before the last "Rename card": Draft, kept
    expect(names[0]).toBe('Family'); // the oldest steps carried the raw default name
    expect(names.includes('My card')).toBe(false);
  });

  it('peekFileHistory: the same ids as the restore, the card id and writtenAt', () => {
    const sim = edited(15, 2);
    const enc = encodeFileHistory(sim.project, sim.past, sim.future, opts(sim.project));
    const bytes = zipWithHistory(sim.project, cardAssets(sim.project), enc);
    const { res, raw } = open(bytes);
    const peek = peekFileHistory(raw)!;
    expect(peek.card).toBe(sim.project.id);
    expect(peek.savedAt).toBe(1_797_581_300_000);
    expect(peek.undo.map((m) => m.id)).toEqual(res.past.map((e) => e.id).reverse());
    expect(peek.redo.map((m) => m.id)).toEqual(res.future.map((e) => e.id));
    expect(peek.undo[0].label).toBe(sim.past[sim.past.length - 1].label);
    expect(peekFileHistory(makeRaw(zipWithHistory(sim.project, cardAssets(sim.project), null)))).toBeNull();
    expect(peekFileHistory(makeRaw(zipWithHistory(sim.project, cardAssets(sim.project), enc, { mutateHistory: () => 'junk' })))).toBeNull();
  });
});
