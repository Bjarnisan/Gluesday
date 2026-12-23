import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import { CANVAS_PRESETS, canvasFromPreset } from '../../model/units';
import { canvasTooLarge, MAX_CANVAS_AREA, MAX_CANVAS_SIDE, MAX_DPI, MAX_FILES, MAX_JSON_DEPTH, MAX_PROJECT_JSON_BYTES, MAX_RATIO, MAX_TOTAL_BYTES, nestedDeeperThan, RATIO_FROM_BYTES, tooHeavy } from '../limits';
import { normalizeProject, packProject, ProjectFileError, tooBigToOpen, unpackProject } from '../zip';

const noise = (n: number) => { const b = new Uint8Array(n); for (let i = 0, s = 1; i < n; i++) b[i] = (s = (Math.imul(s, 1103515245) + 12345) >>> 0) >>> 16; return b; };
const json = () => strToU8(JSON.stringify(createProject()));

/** The same zip, with another unpacked size written in the entry of one of its files (both places). */
function saying(zip: Uint8Array, name: string, bytes: number): Uint8Array<ArrayBuffer> {
  const out = Uint8Array.from(zip), v = new DataView(out.buffer);
  const isName = (at: number, len: number) => new TextDecoder().decode(out.subarray(at, at + len)) === name;
  let found = 0;
  for (let i = 0; i + 46 < out.length; i++) {
    const sig = v.getUint32(i, true);
    if (sig === 0x04034b50 && isName(i + 30, v.getUint16(i + 26, true))) (v.setUint32(i + 22, bytes, true), found++);
    if (sig === 0x02014b50 && isName(i + 46, v.getUint16(i + 28, true))) (v.setUint32(i + 24, bytes, true), found++);
  }
  expect(found).toBe(2);
  return out;
}
const refused = (zip: Uint8Array, why: RegExp) => {
  const t = performance.now();
  expect(() => unpackProject(zip)).toThrow(why);
  expect(() => unpackProject(zip)).toThrow(ProjectFileError);
  expect(performance.now() - t, 'refused before anything is unpacked').toBeLessThan(2000);
};

describe('how much a card file may hold', () => {
  it('an ordinary card opens', () => {
    const p = createProject();
    expect(unpackProject(packProject(p, [])).project.id).toBe(p.id);
  });

  it('how deep a description goes: words are not counted, whatever brackets they hold', () => {
    expect(nestedDeeperThan('[[1]]', 2)).toBe(false);
    expect(nestedDeeperThan('[[[1]]]', 2)).toBe(true);
    expect(nestedDeeperThan('{"a":{"b":[1]}}', 2)).toBe(true);
    expect(nestedDeeperThan('["[[[[{{{{", "\\"[[[[", "\\\\", "]]]]"]', 1)).toBe(false);
    expect(nestedDeeperThan('[] [] [] []', 1)).toBe(false);
    // (the program's own cards stay far below the limit)
    expect(nestedDeeperThan(JSON.stringify(createProject()), MAX_JSON_DEPTH / 16)).toBe(false);
  });

  it('a description nested deeper than any card (here 20,000 levels in a field nobody knows) is refused before it is read', () => {
    const p = createProject();
    const text = JSON.stringify({ ...p, layers: [{ ...createShapeLayer(p, 'star'), more: '@' }] });
    const nested = (n: number) => '{"d":'.repeat(n) + '1' + '}'.repeat(n);
    refused(zipSync({ 'project.json': strToU8(text.replace('"@"', nested(20_000))) }), /cannot be opened: its description is nested more than \d+ levels deep/);
    refused(zipSync({ 'project.json': strToU8(text.replace('"@"', nested(MAX_JSON_DEPTH))) }), /nested more than/);
    // (just inside the limit it opens, and the field is kept as it was)
    const ok = unpackProject(zipSync({ 'project.json': strToU8(text.replace('"@"', nested(MAX_JSON_DEPTH - 8))) })).project;
    expect('more' in ok.layers[0]).toBe(true);
  });

  it('a description that is too long', () => {
    const long = strToU8(JSON.stringify({ ...createProject(), name: Array.from(noise(200_000), (n) => (n & 63) + 100).join('') }));
    refused(saying(zipSync({ 'project.json': long }), 'project.json', MAX_PROJECT_JSON_BYTES + 1), /too large to open: its description alone is 101 MB \(at most 100 MB\)/);
  });

  it('pictures that are too large together', () => {
    const part = Math.floor(MAX_TOTAL_BYTES / 2);
    const body = noise(6 * 1024 ** 2);
    const zip = zipSync({ 'project.json': json(), 'assets/a.png': [body, { level: 0 }], 'assets/b.png': [body, { level: 0 }] });
    refused(saying(saying(zip, 'assets/b.png', part), 'assets/a.png', part), /too large to open: unpacked it takes more than 1\.0 GB/);
  });

  it('a file that would grow out of all proportion', () => {
    refused(zipSync({ 'project.json': json(), 'assets/a.png': new Uint8Array(RATIO_FROM_BYTES + 1) }), /a part of it would grow from 1 MB to 33 MB/);
    // the same picture with something in it is fine, and so is a small empty one
    expect(MAX_RATIO).toBeGreaterThan(50);
    expect(() => unpackProject(zipSync({ 'project.json': json(), 'assets/a.bin': new Uint8Array(1024 ** 2) }))).not.toThrow();
  });

  it('many parts that each shrink a lot are counted together', () => {
    const files: Record<string, Uint8Array> = { 'project.json': json() };
    for (let i = 0; i < 5; i++) files[`assets/${i}.png`] = new Uint8Array(8 * 1024 ** 2);
    refused(zipSync(files), /it would grow from 1 MB to more than \d+ MB/);
  });

  it('a picture the card does not name is not unpacked, but its undo history can still ask for it', () => {
    const p = createProject();
    p.assets.a = { id: 'a', kind: 'source', name: 'A', mime: 'image/png', width: 1, height: 1, createdAt: 1 };
    const zip = zipSync({ 'project.json': strToU8(JSON.stringify(p)), 'assets/a.png': noise(100), 'assets/old.png': noise(5000) });
    const up = unpackProject(zip);
    expect([...up.assets.keys()]).toEqual(['a']);
    expect(up.raw.entry('assets/old.png')).toBeNull();
    expect(up.raw.assetFile('old')).toEqual({ ext: 'png', bytes: noise(5000) });
    expect(up.raw.assetFile('nothing')).toBeNull();
  });

  it('the largest and most even cards the program can make are saved so that they open', () => {
    const big = (over: Partial<ReturnType<typeof createProject>>, assets: Parameters<typeof packProject>[1] = []) => {
      const p = { ...createProject(), ...over };
      const zip = packProject(p, assets);
      expect(tooBigToOpen(zip, p)).toBeNull();
      return unpackProject(zip);
    };
    // thousands of copies of one star, a page of 600 dpi
    const star = createShapeLayer(createProject(), 'star');
    expect(big({ layers: Array.from({ length: 9000 }, (_, i) => ({ ...star, id: `s${i}` })) }).project.layers).toHaveLength(9000);
    // blank sheets: glitter, creases, sound and flat pictures with nothing in them, 48 MB together
    const meta = (id: string, mime: string) => ({ id, kind: 'texture' as const, name: id, mime, width: 1, height: 1, createdAt: 1 });
    const mimes = ['application/x-unknown', 'audio/wav', 'image/bmp', 'image/png', 'application/x-unknown', 'audio/wav'];
    const assets = mimes.map((mime, i) => ({ id: `b${i}`, mime, bytes: new Uint8Array(8 * 1024 ** 2) }));
    expect(big({ assets: Object.fromEntries(assets.map((a) => [a.id, meta(a.id, a.mime)])) }, assets).assets.size).toBe(6);
  });

  it('a picture whose id would be a path is left out, and said', () => {
    const p = createProject();
    const meta = { kind: 'source' as const, name: 'A', mime: 'image/png', width: 1, height: 1, createdAt: 1 };
    for (const id of ['../../x', 'a/b', 'a\\b', '..', '.x', 'c:x', '', 'a_1x-Y.2']) p.assets[id] = { ...meta, id };
    const up = unpackProject(packProject(p, Object.keys(p.assets).map((id) => ({ id, mime: 'image/png', bytes: noise(10) }))));
    expect(Object.keys(up.project.assets)).toEqual(['a_1x-Y.2']);
    expect(up.warnings.filter((w) => w.includes('left out'))).toHaveLength(7);
  });

  it('too many files', () => {
    const files: Record<string, Uint8Array> = { 'project.json': json() };
    for (let i = 0; i < MAX_FILES; i++) files[`assets/${i}.png`] = new Uint8Array(0);
    refused(zipSync(files, { level: 0 }), /holds more than 10000 separate files/);
  });

  it('a damaged file still says that it is damaged', () => {
    const zip = zipSync({ 'project.json': json() });
    expect(() => unpackProject(zip.slice(0, zip.length - 30))).toThrow(/damaged/);
  });
});

describe('whether a finished file would open again', () => {
  const card = () => {
    const p = createProject();
    for (const id of ['a', 'b']) p.assets[id] = { id, kind: 'source', name: `Photo ${id}`, mime: 'image/png', width: 1, height: 1, createdAt: 1 };
    return p;
  };
  const file = (p = card()) => packProject(p, ['a', 'b'].map((id) => ({ id, mime: 'image/png', bytes: noise(100) })));

  it('says exactly what opening says, and what takes the most room', () => {
    const p = card();
    expect(tooBigToOpen(file(p), p)).toBeNull();
    const big = saying(saying(file(p), 'assets/a.png', MAX_TOTAL_BYTES / 4), 'assets/b.png', MAX_TOTAL_BYTES);
    const t = tooBigToOpen(big, p)!;
    expect(t.largest.map((x) => x.name)).toEqual(['“Photo b”', '“Photo a”', 'the pieces themselves']);
    expect(t.advice).toMatch(/Take away pictures/);
    expect(() => unpackProject(big)).toThrow(t.why);
    p.name = Array.from(noise(200_000), (n) => (n & 63) + 100).join('');
    expect(tooBigToOpen(saying(file(p), 'project.json', MAX_PROJECT_JSON_BYTES + 1), p)!.advice).toMatch(/drawing, glue or cutting/);
  });

  it('up to the limit itself it opens', () => {
    expect(tooHeavy(MAX_FILES, MAX_TOTAL_BYTES)).toBeNull();
    expect(tooHeavy(MAX_FILES + 1, 1)).toMatch(/separate files/);
    expect(tooHeavy(1, MAX_TOTAL_BYTES + 1)).toMatch(/more than 1\.0 GB/);
  });

  it('a card with too many pixels', () => {
    const p = card();
    p.canvas = { ...p.canvas, widthPx: MAX_CANVAS_SIDE + 1, heightPx: 100 };
    expect(tooBigToOpen(file(p), p)!.why).toMatch(/8193 by 100 pixels/);
  });

  it('a very large, very even part is stored so that it opens', () => {
    const p = card();
    p.assets.a.mime = 'audio/wav';
    const zip = packProject(p, [{ id: 'a', mime: 'audio/wav', bytes: new Uint8Array(RATIO_FROM_BYTES + 1) }]);
    expect(tooBigToOpen(zip, p)).toBeNull();
    expect(unpackProject(zip).assets.get('a')!.bytes.length).toBe(RATIO_FROM_BYTES + 1);
  });
});

describe('how large a card may be', () => {
  const card = (widthPx: number, heightPx: number) => normalizeProject({ ...createProject(), canvas: { widthPx, heightPx, dpi: 300, presetId: 'custom' } });

  it('every size the program offers opens, also at 600 dpi', () => {
    for (const c of CANVAS_PRESETS) {
      for (const dpi of [150, 300, 600]) {
        const { widthPx, heightPx } = canvasFromPreset(c.id, dpi);
        expect(card(widthPx, heightPx).canvas).toMatchObject({ widthPx, heightPx });
      }
    }
    expect(card(MAX_CANVAS_SIDE, 4000).canvas.widthPx).toBe(MAX_CANVAS_SIDE);
  });

  it('dots per inch have a ceiling', () => {
    const dpi = (n: number) => normalizeProject({ ...createProject(), canvas: { widthPx: 1000, heightPx: 1000, dpi: n, presetId: 'custom' } }).canvas.dpi;
    expect([600, 1200, 1e9, 1].map(dpi)).toEqual([600, 1200, MAX_DPI, 30]);
  });

  it('a larger one is refused with its size and the largest there is', () => {
    expect(() => card(200_000, 100)).toThrow(/too large to open: 200000 by 100 pixels\. A card can be at most 8192 pixels wide or high/);
    expect(() => card(100, 1e9)).toThrow(ProjectFileError);
    expect(() => card(8000, 8000)).toThrow(/40 million pixels in all/);
    expect(canvasTooLarge(MAX_CANVAS_AREA / 5000, 5000)).toBeNull();
  });
});
