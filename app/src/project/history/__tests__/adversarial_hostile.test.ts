/**
 * h1-verify (adversarial): hostile, corrupt, truncated, oversized and absurd history.json files and
 * autosave records. readFileHistory / peekFileHistory / restoreRecordHistory / summarizeRecordHistory
 * must never throw, must never pollute prototypes, and the card must still open.
 *
 * DEFECT REPRODUCTIONS are marked `it.fails` (they fail today, which keeps the suite green); when a
 * defect is fixed vitest flags the test: change `it.fails` back to `it`.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import type { Project } from '../../../model/types';
import { normalizeProject, unpackProject } from '../../zip';
import { historyBaseOf, type FileEncodeOptions, type UnpackedRaw } from '../format';
import { encodeFileHistory, peekFileHistory, readFileHistory } from '../file';
import { encodeRecordHistory, restoreRecordHistory, summarizeRecordHistory } from '../record';
import { CARD_LAYER_KINDS, pinRawSnapshot, restoreHistory } from '../restore';
import { cardAssets, makeRaw, ordinaryEdits, Sim, smallCard, zipWithHistory } from './helpers';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

function opts(doc: Project, o: Partial<FileEncodeOptions> = {}): FileEncodeOptions {
  return { maxSteps: 150, keepRemovedPictures: false, packedAssetIds: new Set(Object.keys(doc.assets)), missingAssetIds: new Set(), assetSize: () => 1000, assetMeta: () => null, now: 1_797_581_300_000, ...o };
}

const sim = new Sim(smallCard());
ordinaryEdits(sim, 30);
sim.undo();
sim.undo();
const good = zipWithHistory(sim.project, cardAssets(sim.project), encodeFileHistory(sim.project, sim.past, sim.future, opts(sim.project)));
const goodFiles = unzipSync(good);
const projectJson = goodFiles['project.json'];
const head = JSON.parse(new TextDecoder().decode(goodFiles['history.json'])) as Any;

/** A zip with the card and the given history.json text (or bytes). */
function withHistory(h: string | Uint8Array): Uint8Array {
  const files: Zippable = {};
  for (const [k, v] of Object.entries(goodFiles)) if (k !== 'history.json') files[k] = v;
  files['history.json'] = [typeof h === 'string' ? strToU8(h) : h, { level: 6 }];
  return zipSync(files);
}
/** history.json text with this file's real base and the given steps / fields. */
function hist(fields: Record<string, unknown>): string {
  return JSON.stringify({ format: 'gluesday-history', v: 1, base: head.base, writtenAt: head.writtenAt, assets: {}, undo: [], redo: [], ...fields });
}
function read(bytes: Uint8Array) {
  const up = unpackProject(bytes);
  const raw = makeRaw(bytes);
  const reg = new Set(up.assets.keys());
  return { up, raw, res: readFileHistory(raw, up.project, { renamedFrom: null, isRegistered: (id) => reg.has(id), now: () => performance.now() }), peek: peekFileHistory(raw) };
}
const step = (d: unknown, i = 0) => ({ id: `h_x${i}`, label: 'Hostile', at: 1, d });

afterEach(() => {
  // nothing may have touched Object.prototype
  expect(({} as Any).polluted).toBeUndefined();
  expect(({} as Any).x).toBeUndefined();
  expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted')).toBe(false);
});

describe('h1-verify: hostile history.json never throws and the card still opens', () => {
  const texts: [string, string | Uint8Array][] = [
    ['empty', ''],
    ['null', 'null'],
    ['array', '[]'],
    ['number', '1e999'],
    ['string', '"gluesday-history"'],
    ['truncated', hist({ undo: [step({ s: { name: 'x' } })] }).slice(0, 120)],
    ['BOM + junk', '﻿{"format":'],
    ['invalid UTF-8', new Uint8Array([0x7b, 0xff, 0xfe, 0xc0, 0x80, 0x7d])],
    ['deep arrays (200k)', '['.repeat(200_000) + ']'.repeat(200_000)],
    ['deep objects (100k)', '{"a":'.repeat(100_000) + '1' + '}'.repeat(100_000)],
    ['base as string', hist({ base: 'x' })],
    ['base len as string', hist({ base: { ...head.base, len: String(head.base.len) } })],
    ['v NaN-ish', hist({ v: '1' })],
    ['v 0.5', hist({ v: 0.5 })],
    ['undo not an array', hist({ undo: { length: 3, 0: step(null) } })],
    ['steps of every wrong type', hist({ undo: [null, 1, 'x', [], true, {}, { d: 5 }, { d: [] }, { d: 'r' }], redo: [{ d: { r: null } }, { d: { t: 'z' } }] })],
    ['__proto__ in s', `{"format":"gluesday-history","v":1,"base":${JSON.stringify(head.base)},"assets":{},"undo":[{"id":"h1","label":"x","at":1,"d":{"s":{"__proto__":{"polluted":1}}}}],"redo":[]}`],
    ['__proto__ nested in a set value', `{"format":"gluesday-history","v":1,"base":${JSON.stringify(head.base)},"assets":{},"undo":[{"id":"h1","label":"x","at":1,"d":{"s":{"name":{"a":{"__proto__":{"polluted":1}}}}}}],"redo":[]}`],
    ['__proto__ as a step key', `{"format":"gluesday-history","v":1,"base":${JSON.stringify(head.base)},"assets":{"__proto__":{"mime":"image/png","polluted":1}},"undo":[{"__proto__":{"polluted":1},"id":"h1","label":"x","at":1,"d":null}],"redo":[]}`],
    ['constructor / prototype keys', hist({ undo: [step({ s: { constructor: { prototype: { polluted: 1 } } } }), step({ c: { constructor: { s: { prototype: 1 } } } }, 1)] })],
    ['keyed node with __proto__ id', `{"format":"gluesday-history","v":1,"base":${JSON.stringify(head.base)},"assets":{},"undo":[{"id":"h1","label":"x","at":1,"d":{"c":{"layers":{"t":"k","k":["__proto__"],"s":{"__proto__":{"id":"__proto__"}}}}}}],"redo":[]}`],
    ['index node: huge length', hist({ undo: [step({ c: { layers: { t: 'i', n: 1e12 } } })] })],
    ['index node: negative / fractional index', hist({ undo: [step({ c: { layers: { t: 'i', s: { '-1': 1, '1.5': 2 } } } })] })],
    ['index node: gap', hist({ undo: [step({ c: { layers: { t: 'i', n: 50 } } })] })],
    ['append to an object', hist({ undo: [step({ c: { canvas: { t: 'a', v: [1] } } })] })],
    ['keyed on a non-keyed list', hist({ undo: [step({ c: { referenceAssetIds: { t: 'k', k: ['a'] } } })] })],
    ['change a missing key', hist({ undo: [step({ c: { nope: { s: { a: 1 } } } })] })],
    ['huge numbers / wrong types in the card', hist({ undo: [step({ s: { name: 1e400, canvas: 'x', createdAt: 'yesterday', layers: 'no', version: -1 } })] })],
    ['a newer card version inside a step', hist({ undo: [step({ s: { version: 2 } }), step({ s: { name: 'after' } }, 1)] })],
    ['another card format inside a step', hist({ undo: [step({ s: { format: 'evil' } })] })],
    ['another card id', hist({ undo: [step({ s: { id: 'p_other' } })] })],
    ['pieces without ids', hist({ undo: [step({ s: { layers: [{ kind: 'shape' }, { kind: 'shape' }] } })] })],
    ['duplicate step ids, junk labels and times', hist({ undo: Array.from({ length: 10 }, () => ({ id: 'same', label: 'x'.repeat(100_000), at: -5, d: null })), redo: [{ id: '../../etc', label: 5, at: 'now', d: null }] })],
    ['left / assets / writtenAt junk', hist({ left: { undo: 1e300, redo: -4, reason: 'pwned' }, writtenAt: 'x', build: { a: 1 }, assets: { a_x: 'no', constructor: { mime: 'image/png', name: 7 } } })],
    ['10,000 steps', hist({ undo: Array.from({ length: 10_000 }, (_, i) => step(null, i)), redo: Array.from({ length: 10_000 }, (_, i) => step(null, 20_000 + i)) })],
  ];
  for (const [name, text] of texts)
    it(name, () => {
      const t0 = performance.now();
      const { up, res, peek } = read(withHistory(text));
      expect(up.project.id).toBe(normalizeProject(JSON.parse(new TextDecoder().decode(projectJson))).id);
      expect(Array.isArray(res.past) && Array.isArray(res.future)).toBe(true);
      expect(res.past.length).toBeLessThanOrEqual(150);
      expect(res.future.length).toBeLessThanOrEqual(150);
      for (const e of [...res.past, ...res.future]) {
        expect(e.project.id).toBe(up.project.id);
        expect(e.label.length).toBeLessThanOrEqual(200);
        expect(/^[A-Za-z0-9_-]{1,64}$/.test(e.id)).toBe(true);
      }
      expect(new Set([...res.past, ...res.future].map((e) => e.id)).size).toBe(res.past.length + res.future.length);
      if (peek) expect(peek.undo.length + peek.redo.length).toBeGreaterThan(0);
      expect(performance.now() - t0).toBeLessThan(10_000);
    });

  it('a history.json over 16 MB that a reader inflated anyway is refused by size', () => {
    const big = hist({ undo: [step({ s: { name: 'x'.repeat(17 * 1024 * 1024) } })] });
    const { res, peek } = read(withHistory(big));
    expect(res.past).toEqual([]);
    expect(res.problems[0]).toMatch(/too big/);
    expect(peek).toBeNull();
  });
});

describe('h1-verify: absurd but well-formed steps are cut by time, not left to block opening', () => {
  it('one step that adds 400,000 pieces (fits 16 MB, under the per-step node limit)', () => {
    const layers = Array.from({ length: 400_000 }, (_, i) => ({ id: `l${i}`, kind: 'tape' }));
    const text = hist({ undo: [step({ c: { layers: { t: 'a', v: layers } } }), step({ s: { name: 'B' } }, 1), step({ s: { name: 'C' } }, 2)], redo: [step({ s: { name: 'R' } }, 3)] });
    expect(text.length).toBeLessThan(16 * 1024 * 1024);
    const t0 = performance.now();
    const { res } = read(withHistory(text));
    const ms = performance.now() - t0;
    // the budget is 1.5 s for the whole restore; one step may overrun it, but not by an order of magnitude
    console.log(`400k-piece step: ${ms.toFixed(0)} ms, kept ${res.past.length}+${res.future.length}, problems ${JSON.stringify(res.problems)}`);
    expect(ms).toBeLessThan(20_000); // 2.4 s on the verify machine: one step is not bounded by the 1.5 s budget
    // h1-fix (H1V-5): when that one step alone overran the budget it is not kept as an undo step
    if (res.past.length === 0) expect(res.problems[0]).toMatch(/undo step 1: restoring this step took too long/);
    // building + zipping + reading 16 MB takes 5+ s when the whole suite runs in parallel: not the 5 s default
  }, 60_000);

  it('a single step that alone overruns the time budget is dropped, not installed one Undo from the engine (fake clock)', () => {
    const text = hist({ undo: [step({ s: { name: 'A' } }), step({ s: { name: 'B' } }, 1), step({ s: { name: 'C' } }, 2)], redo: [step({ s: { name: 'R' } }, 3)] });
    const bytes = withHistory(text);
    const up = unpackProject(bytes);
    const raw = makeRaw(bytes);
    const parsed = JSON.parse(text) as Any;
    let clock = 0;
    const deps = {
      // restoring the state named "B" takes 2 s (as the 400,000-piece step did); everything else 1 ms
      normalize: (r: unknown, w: string[]) => {
        const p = normalizeProject(r, w);
        clock += p.name === 'B' ? 2000 : 1;
        return p;
      },
      pin: (r: unknown) => pinRawSnapshot(r, up.project.id, CARD_LAYER_KINDS),
      newStepId: () => `h_n${clock}`,
      now: () => clock,
    };
    const r = restoreHistory(JSON.parse(raw.projectJsonText), up.project, parsed.undo, parsed.redo, deps);
    expect(r.past.map((e) => e.project.name)).toEqual(['A']);
    expect(r.left).toEqual({ undo: 2, redo: 1, reason: 'time' });
    expect(r.problems[0]).toMatch(/^undo step 2: restoring this step took too long/);
    expect(r.problems[1]).toMatch(/^redo step 1: restoring took too long/);
    // a step just under the budget is kept
    clock = 0;
    const r2 = restoreHistory(JSON.parse(raw.projectJsonText), up.project, parsed.undo.slice(0, 2), [], {
      ...deps,
      normalize: (x: unknown, w: string[]) => {
        const p = normalizeProject(x, w);
        clock += p.name === 'B' ? 1400 : 1;
        return p;
      },
    });
    expect(r2.past.map((e) => e.project.name)).toEqual(['B', 'A']);
    expect(r2.left).toEqual({ undo: 0, redo: 0, reason: null });
  });
});

describe('h1-verify: hostile autosave records never throw', () => {
  const base = sim.project;
  const records: [string, Any][] = [
    ['no project', { history: { v: 1, undo: [], redo: [] } }],
    ['project null', { project: null, history: { v: 1, undo: [step(null)], redo: [] } }],
    ['project is a string', { project: 'card', history: { v: 1, undo: [], redo: [] } }],
    ['project of a newer version', { project: { ...base, version: 9 }, history: { v: 1, undo: [step(null)], redo: [] } }],
    ['history junk', { project: base, history: 'x' }],
    ['history with getters-free junk steps', { project: base, history: { v: 1, undo: [null, { d: { c: { layers: { t: 'i', n: -1 } } } }], redo: 7 } }],
    ['history Map / Date values (structured clone keeps them)', { project: base, history: { v: 1, undo: [step(new Map([['s', { name: 'x' }]])), step({ s: { name: new Date(0) } }, 1)], redo: [] } }],
    ['history v 2', { project: base, history: { v: 2, undo: [step(null)], redo: [] } }],
    ['__proto__ step', { project: base, history: { v: 1, undo: [step(JSON.parse('{"s":{"__proto__":{"polluted":1}}}'))], redo: [] } }],
  ];
  for (const [name, rec] of records)
    it(name, () => {
      const r = restoreRecordHistory(rec, -1, { isRegistered: () => true });
      expect(Array.isArray(r.past) && Array.isArray(r.future)).toBe(true);
      expect(() => summarizeRecordHistory({ ...rec, savedAt: 1 })).not.toThrow();
    });

  it('a null record (caller passes what IndexedDB returned) does not throw either', () => {
    expect(() => restoreRecordHistory(null as never, 0, { isRegistered: () => true })).not.toThrow();
    for (const rec of [null, undefined]) {
      const r = restoreRecordHistory(rec, 2, { isRegistered: () => true });
      expect(r).toMatchObject({ past: [], future: [], offset: 0, clamped: true, left: { undo: 0, redo: 0, reason: null } });
      expect(r.problems[0]).toMatch(/could not be updated/);
      expect(summarizeRecordHistory(rec)).toBeNull();
    }
  });

  it('an absurd record history (151 steps per side) restores at most 150 per side', () => {
    const h = encodeRecordHistory(sim.project, sim.past, sim.future, { assetSize: () => 10 }).history!;
    const undo = Array.from({ length: 400 }, (_, i) => ({ ...h.undo[i % h.undo.length], id: `h_u${i}`, d: null }));
    const r = restoreRecordHistory({ project: sim.project, history: { v: 1, undo, redo: [] } }, 0, { isRegistered: () => true });
    expect(r.past.length).toBe(150);
    expect(r.left.undo).toBe(250);
  });
});

describe('h1-verify: what was left out survives when nothing could be kept', () => {
  it('file: kept 0 + 0 still records left (the History end row can say so)', () => {
    const s = new Sim(smallCard());
    ordinaryEdits(s, 10);
    s.edit('Remove picture', (d) => {
      d.layers = d.layers.filter((l) => l.kind !== 'image');
      delete d.assets.a_src;
      delete d.assets.a_mask;
    });
    const enc = encodeFileHistory(s.project, s.past, [], opts(s.project, { packedAssetIds: new Set() }))!;
    expect(enc.kept).toEqual({ undo: 0, redo: 0 });
    expect(enc.left.undo).toBe(s.past.length);
  });
  it('record: kept 0 + 0 keeps history with its left, so a restore says the history was cut (not "Start of the undo history")', () => {
    const s = new Sim(smallCard());
    ordinaryEdits(s, 10);
    s.edit('Remove picture', (d) => {
      d.layers = d.layers.filter((l) => l.kind !== 'image');
      delete d.assets.a_src;
      delete d.assets.a_mask;
    });
    // the removed photo's blob is gone (assetSize null): the newest undo step cannot be kept
    const out = encodeRecordHistory(s.project, s.past, [], { assetSize: (id) => (id === 'a_src' || id === 'a_mask' ? null : 10) });
    const r = restoreRecordHistory(structuredClone({ project: s.project, history: out.history }), 0, { isRegistered: () => true });
    expect(out.history).toEqual({ v: 1, undo: [], redo: [], left: { undo: s.past.length, redo: 0, reason: 'missing-picture' } });
    expect(r.past.length).toBe(0);
    expect(r.left.undo).toBe(s.past.length); // was 0 before h1-fix: history undefined, left lost (H1V-3)
    expect(r.left.reason).toBe('missing-picture');
    // the crash note's summary carries it too
    const sum = summarizeRecordHistory({ project: s.project, history: out.history, savedAt: 1 });
    expect(sum?.undo).toEqual([]);
    expect(sum?.left).toEqual({ undo: s.past.length, redo: 0, reason: 'missing-picture' });
  });
});

describe('h1-verify: the base check', () => {
  it('history.json moved onto another card (same length, different bytes) is refused', () => {
    const other = new Uint8Array(projectJson);
    other[other.length - 3] ^= 1;
    const raw: UnpackedRaw = { ...makeRaw(good), projectJson: other };
    const res = readFileHistory(raw, unpackProject(good).project, { renamedFrom: null, isRegistered: () => true, now: () => performance.now() });
    expect(res.past).toEqual([]);
    expect(res.problems[0]).toMatch(/another version of this card/);
    expect(historyBaseOf(projectJson, 'x', 0).fnv).not.toBe(historyBaseOf(other, 'x', 0).fnv);
  });
});
