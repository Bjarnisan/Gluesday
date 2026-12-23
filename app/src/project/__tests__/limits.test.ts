import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import { CANVAS_PRESETS, canvasFromPreset } from '../../model/units';
import { canvasTooLarge, MAX_CANVAS_AREA, MAX_CANVAS_SIDE, MAX_FILES, MAX_PROJECT_JSON_BYTES, MAX_RATIO, MAX_TOTAL_BYTES, RATIO_FROM_BYTES } from '../limits';
import { normalizeProject, packProject, ProjectFileError, unpackProject } from '../zip';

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

  it('a larger one is refused with its size and the largest there is', () => {
    expect(() => card(200_000, 100)).toThrow(/too large to open: 200000 by 100 pixels\. A card can be at most 8192 pixels wide or high/);
    expect(() => card(100, 1e9)).toThrow(ProjectFileError);
    expect(() => card(8000, 8000)).toThrow(/40 million pixels in all/);
    expect(canvasTooLarge(MAX_CANVAS_AREA / 5000, 5000)).toBeNull();
  });
});
