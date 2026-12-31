/** Another font for a line of letters: it still fits the card, the first size comes back with the first font, one undo step. */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setFontBytesLoader } from '../../../fonts/fontFiles';
import { measureLettering } from '../../../fonts/measure';
import { FONTS, getFont } from '../../../fonts/registry';
import { createProject, createTextLayer } from '../../../model/factory';
import { cardWidthMm, newWrap, wasArranged } from '../../../model/textWrap';
import type { TextLayer } from '../../../model/types';
import { packProject, unpackProject } from '../../../project/zip';
import { useStore } from '../../../state/store';
import { pickFont } from '../fontPick';

// (node reads the font files from disk, as fonts.test.ts)
beforeAll(async () => {
  const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync(p: string): Uint8Array };
  const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  setFontBytesLoader(async (url) => {
    const b = fs.readFileSync(`${cwd}/node_modules/${decodeURIComponent(url.split('?')[0]!.split('/node_modules/').pop()!)}`);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  });
});

const st = () => useStore.getState();
const line = (): TextLayer => st().project.layers[0] as TextLayer;
const widthOf = async (l: TextLayer): Promise<number> => (await measureLettering(st().project, l))!.widthMm;
const card = (): number => cardWidthMm(st().project);

/** The narrowest and the widest font for this word. */
let narrow = '', wide = '', ratio = 1;
const WORD = 'CHRISTMAS';

async function put(sizeMm?: number, share?: number): Promise<TextLayer> {
  const p = createProject();
  const l: TextLayer = { ...createTextLayer(p, WORD), seed: 7, fontId: narrow };
  p.layers = [l];
  st().setProject(p, { resetHistory: true });
  if (share) sizeMm = Math.floor(((l.sizeMm * share * card()) / (await widthOf(l))) * 2) / 2;
  st().setProject({ ...p, layers: [{ ...l, sizeMm: sizeMm ?? l.sizeMm }] }, { resetHistory: true });
  return line();
}

beforeAll(async () => {
  const p = createProject();
  st().setProject(p, { resetHistory: true });
  const all = await Promise.all(FONTS.map(async (f) => ({ id: f.id, w: await widthOf({ ...createTextLayer(p, WORD), seed: 7, fontId: f.id, sizeMm: 10 }) })));
  all.sort((a, b) => a.w - b.w);
  narrow = all[0].id;
  wide = all[all.length - 1].id;
  ratio = all[all.length - 1].w / all[0].w;
});
beforeEach(() => expect(ratio).toBeGreaterThan(1.3));

describe('another font', () => {
  it('a line that would be wider than the card becomes as large as fits, in one undo step', async () => {
    const was = await put(undefined, 0.9);
    expect(await widthOf({ ...was, fontId: wide })).toBeGreaterThan(card());
    await pickFont(was.id, getFont(wide));
    expect(line().fontId).toBe(wide);
    expect(line().sizeMm).toBeLessThan(was.sizeMm);
    const w = await widthOf(line());
    expect(w).toBeLessThanOrEqual(card());
    // (half a millimetre larger, the step of the slider, is more than it had)
    expect(await widthOf({ ...line(), sizeMm: line().sizeMm + 0.5 })).toBeGreaterThan(0.86 * card());
    expect(st().past).toHaveLength(1);
    st().undo();
    expect(line()).toEqual(was);
  });

  it('back in the first font it has its first size, also by way of others and after saving', async () => {
    const was = await put(undefined, 0.9);
    await pickFont(was.id, getFont(wide));
    const small = line().sizeMm;
    st().setProject(unpackProject(packProject(st().project, [])).project, { resetHistory: true });
    expect(line().sizeMm).toBe(small);
    for (const f of FONTS) {
      await pickFont(was.id, f);
      expect(await widthOf(line()), f.id).toBeLessThanOrEqual(card() + 0.5);
    }
    await pickFont(was.id, getFont(narrow));
    expect(line().sizeMm).toBe(was.sizeMm);
    expect(line()).not.toHaveProperty('fontFit');
  });

  it('a line that fits in both keeps its size', async () => {
    const was = await put(5);
    await pickFont(was.id, getFont(wide));
    expect(line().sizeMm).toBe(5);
    expect(line()).not.toHaveProperty('fontFit');
  });

  it('a line the person made wider than the card is left alone, also after it was made to fit', async () => {
    const was = await put(undefined, 1.2);
    await pickFont(was.id, getFont(wide));
    expect(line().sizeMm).toBe(was.sizeMm);

    const again = await put(undefined, 0.9);
    await pickFont(again.id, getFont(wide));
    st().updateLayer(again.id, (l) => void ((l as TextLayer).sizeMm = 40));
    await pickFont(again.id, getFont(narrow));
    expect(line().sizeMm).toBe(40);
  });

  it('a size set by hand since is the one that counts', async () => {
    const was = await put(undefined, 0.9);
    await pickFont(was.id, getFont(wide));
    st().updateLayer(was.id, (l) => void ((l as TextLayer).sizeMm = 5));
    await pickFont(was.id, getFont(narrow));
    expect(line().sizeMm).toBe(5);
  });

  it('smaller by its font is not resized by the person: long text goes on breaking into lines', async () => {
    const was = await put(undefined, 0.9);
    st().updateLayer(was.id, (l) => void ((l as TextLayer).wrap = newWrap(st().project, was)));
    await pickFont(was.id, getFont(wide));
    expect(line().sizeMm).toBeLessThan(was.sizeMm);
    expect(wasArranged(line())).toBe(false);
  });

  it('a mark that makes no sense in a file is not followed', async () => {
    const was = await put(5);
    for (const fontFit of [{ chosenMm: 900, mm: 5 }, { chosenMm: 'x', mm: 5 }, 'no', null, { chosenMm: 9, mm: 7 }]) {
      st().setProject({ ...st().project, layers: [{ ...was, fontFit } as unknown as TextLayer] }, { resetHistory: true });
      await pickFont(was.id, getFont(wide));
      expect(line().sizeMm).toBe(5);
    }
  });

  it('two choices in a row: the last one counts', async () => {
    const was = await put(5);
    await Promise.all([pickFont(was.id, getFont(wide)), pickFont(was.id, getFont('stencil-cut'))]);
    expect(line().fontId).toBe('stencil-cut');
  });
});
