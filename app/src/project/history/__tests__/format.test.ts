import { describe, expect, it } from 'vitest';
import {
  FILE_HISTORY_READ_MAX_BYTES,
  MAX_HISTORY,
  MAX_LABEL_CHARS,
  assembleHistoryFile,
  djb2x32,
  fnv1a32,
  historyBaseMatches,
  historyBaseOf,
  mergeLeft,
  parseHistoryFile,
  parseLeft,
  sanitizeStepMeta,
  stepBytes,
  stepJson,
  summarizeSteps,
  utf8Length,
  type StepByteCache,
  type StepRecord,
} from '../format';

const pj = new Uint8Array([123, 34, 105, 100, 34, 58, 34, 112, 34, 125]); // {"id":"p"}
const base = historyBaseOf(pj, 'p', 5);
const steps: StepRecord[] = [{ id: 'h_1', label: 'Move', at: 10, d: { s: { name: 'B' } } }];
const txt = assembleHistoryFile({ base, writtenAt: 9, assets: {}, left: { undo: 3, redo: 0, reason: 'pictures' } }, steps.map(stepJson), []);

describe('contract D: history.json assembly, parsing and the base hash', () => {
  it('D1 file round trip', () => {
    const pf = parseHistoryFile(txt, pj);
    expect(pf.problem).toBeNull();
    expect(pf.file?.undo.length).toBe(1);
    expect(pf.file?.undo[0].label).toBe('Move');
    expect(pf.file?.left).toEqual({ undo: 3, redo: 0, reason: 'pictures' });
    expect(pf.file?.writtenAt).toBe(9);
    expect(JSON.parse(txt).format).toBe('gluesday-history');
  });
  it('D2 an edited project.json is detected', () => {
    const pj2 = pj.slice();
    pj2[8] = 113;
    expect(parseHistoryFile(txt, pj2).problem).toMatch(/another version of this card/);
    expect(parseHistoryFile(txt, pj.slice(0, 9)).problem).not.toBeNull();
  });
  it('D3 a newer version is ignored', () => {
    expect(parseHistoryFile(txt.replace('"v":1', '"v":2'), pj).problem).toMatch(/newer version/);
    expect(parseHistoryFile(txt.replace('"v":1', '"v":0'), pj).problem).not.toBeNull();
  });
  it('D4 junk is ignored', () => {
    expect(parseHistoryFile('{nope', pj).problem).toMatch(/damaged/);
    expect(parseHistoryFile('[]', pj).problem).toMatch(/unknown format/);
    expect(parseHistoryFile(txt.replace('"base":', '"bose":'), pj).problem).toMatch(/no base/);
    expect(parseHistoryFile(txt.replace('"undo":[', '"undo":{"x":[').replace(']],"redo"', ']},"redo"'), pj).problem).not.toBeNull();
  });
  it('refuses a text over 16 MB before parsing it', () => {
    const big = ' '.repeat(FILE_HISTORY_READ_MAX_BYTES + 1);
    expect(parseHistoryFile(big, pj).problem).toBe('the saved history is too big to read');
  });
  it('asset metas: forbidden keys and metas without a mime are dropped; names default to the id', () => {
    const t = assembleHistoryFile({ base, writtenAt: 9, assets: JSON.parse('{"__proto__":{"mime":"image/png"},"a_1":{"mime":"image/png"},"a_2":{"name":"x"},"a_3":{"mime":"image/jpeg","name":"Kept","kind":"source"}}') }, [], []);
    const pf = parseHistoryFile(t, pj);
    expect(Object.keys(pf.file!.assets).sort()).toEqual(['a_1', 'a_3']);
    expect(pf.file!.assets.a_1).toEqual({ id: 'a_1', mime: 'image/png', name: 'a_1' });
    expect(pf.file!.assets.a_3.kind).toBe('source');
    expect(Object.getPrototypeOf(pf.file!.assets)).toBe(Object.prototype);
  });
  it('D6 sanitize meta: duplicate id replaced, long label cut, bad time 0', () => {
    const seen = new Set<string>(['dup']);
    const m = sanitizeStepMeta({ id: 'dup', label: 'x'.repeat(500), at: -1 }, seen, () => 'h_new');
    expect(m.id).toBe('h_new');
    expect(m.label.length).toBe(MAX_LABEL_CHARS);
    expect(m.at).toBe(0);
    expect(sanitizeStepMeta({ id: 'bad id!', label: '  ', at: Number.NaN }, new Set(), () => 'h_x')).toEqual({ id: 'h_x', label: 'Edit', at: 0 });
    expect(sanitizeStepMeta(null, new Set(), () => 'h_y')).toEqual({ id: 'h_y', label: 'Edit', at: 0 });
  });
  it('D7 summary of a parsed file', () => {
    const f = parseHistoryFile(txt, pj).file!;
    const s = summarizeSteps('p', f.writtenAt, f.undo, f.redo, f.left);
    expect(s.savedAt).toBe(9);
    expect(s.undo[0].id).toBe('h_1');
    expect(s.left?.undo).toBe(3);
    expect(s.session).toBeUndefined();
  });
  it('summaries decode at most 150 steps per side and keep valid ids', () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ id: `h_${i}`, label: 'x', at: i + 1, d: null }));
    const s = summarizeSteps('p', 1, many, many.slice(0, 3), undefined, 's-1');
    expect(s.undo.length).toBe(MAX_HISTORY);
    expect(s.undo[149].id).toBe('h_149');
    // ids unique across both sides, the undo side first (as restoreHistory sanitizes them)
    expect(s.redo.map((m) => m.id)).toEqual(['h_peek0', 'h_peek1', 'h_peek2']);
    expect(s.session).toBe('s-1');
  });
  it('C6 utf8 length', () => {
    expect(utf8Length('aé€😀')).toBe(1 + 2 + 3 + 4);
    expect(utf8Length('\ud800x')).toBe(3 + 1);
    const s = 'Grüße 🎄 “quoted”';
    expect(utf8Length(s)).toBe(new TextEncoder().encode(s).length);
  });
  it('hashes are 32-bit and the base matches only the same bytes', () => {
    expect(fnv1a32(new Uint8Array())).toBe(0x811c9dc5);
    expect(djb2x32(new Uint8Array())).toBe(5381);
    expect(base.fnv).toMatch(/^[0-9a-f]{8}$/);
    expect(historyBaseMatches(base, pj)).toBe(true);
    expect(historyBaseMatches({ ...base, len: 11 }, pj)).toBe(false);
  });
  it('stepBytes is cached per diff object and close to the real size', () => {
    const cache: StepByteCache = new WeakMap();
    const r: StepRecord = { id: 'h_1', label: 'Edit text', at: 1, d: { s: { text: 'é'.repeat(1000) } } };
    const n = stepBytes(cache, r);
    expect(cache.has(r.d as object)).toBe(true);
    expect(stepBytes(cache, { ...r })).toBe(n);
    expect(Math.abs(n - utf8Length(stepJson(r)))).toBeLessThan(80);
    expect(stepBytes(cache, { ...r, d: null })).toBe(utf8Length('Edit text') + 68);
  });
  it('parseLeft and mergeLeft', () => {
    expect(parseLeft({ undo: 0, redo: 0, reason: 'steps' })).toBeUndefined();
    expect(parseLeft({ undo: 2.7, redo: -1, reason: 'nope' })).toEqual({ undo: 2, redo: 0, reason: null });
    expect(parseLeft('x')).toBeUndefined();
    expect(mergeLeft({ undo: 0, redo: 0, reason: null }, { undo: 4, redo: 0, reason: 'pictures' })).toEqual({ undo: 4, redo: 0, reason: 'pictures' });
    expect(mergeLeft({ undo: 2, redo: 0, reason: 'missing-picture' }, { undo: 4, redo: 1, reason: 'steps' })).toEqual({ undo: 6, redo: 1, reason: 'missing-picture' });
    expect(mergeLeft({ undo: 0, redo: 1, reason: 'unreadable' }, undefined)).toEqual({ undo: 0, redo: 1, reason: 'unreadable' });
  });
});
