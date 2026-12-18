/**
 * The card picture action (ledger UI-101): cancelling changes nothing, a file that is not a picture says so
 * and sets nothing, a good file ends up in the library and on the card in one undo step; cardPictureOf
 * for set, unset and missing asset; the choices list and the empty text.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject } from '../../../model/factory';
import type { AssetMeta } from '../../../model/types';
import { useStore } from '../../../state/store';
import { cardPictureChoices, cardPictureEmptyText, cardPictureOf, chooseCardPicture } from '../cardPicture';
import { importImages as realImportImages } from '../sources';

const st = () => useStore.getState();

function meta(id: string, name: string, createdAt: number, kind: AssetMeta['kind'] = 'source'): AssetMeta {
  return { id, kind, name, mime: 'image/png', width: 600, height: 400, createdAt };
}

/** Same shape of work as the real importImages: registers the asset in the project (one undo step). */
async function fakeImport(files: File[]): Promise<{ metas: AssetMeta[]; errors: string[] }> {
  const m = meta('a_card1', files[0].name, 1000);
  st().updateProject((d) => void (d.assets[m.id] = m), { label: `Import ${m.name}` });
  return { metas: [m], errors: [] };
}

beforeEach(() => {
  st().setProject(createProject({ styleId: 'classic' }), { resetHistory: true });
  st().setUi({ status: 'Ready' });
});

describe('chooseCardPicture', () => {
  it('cancelling the picker changes nothing and writes no status', async () => {
    const before = st().project;
    const said: string[] = [];
    const r = await chooseCardPicture({ pick: async () => [], setStatus: (t) => said.push(t) });
    expect(r).toBe('cancelled');
    expect(st().project).toBe(before);
    expect(st().past.length).toBe(0);
    expect(said).toEqual([]);
    expect(st().ui.status).toBe('Ready');
  });

  it('a file that is not a picture says so in plain words and leaves the card alone', async () => {
    const before = st().project;
    const said: string[] = [];
    const r = await chooseCardPicture({
      pick: async () => [new File(['hello'], 'photo.txt', { type: 'text/plain' })],
      importImages: realImportImages,
      setStatus: (t) => said.push(t),
    });
    expect(r).toBe('error');
    expect(said).toEqual(['photo.txt is not a picture.']);
    expect(st().project).toBe(before);
    expect(st().project.background.imageAssetId).toBeNull();
    expect(st().past.length).toBe(0);
  });

  it('an import that makes nothing and names no problem still gets a message', async () => {
    const said: string[] = [];
    const r = await chooseCardPicture({
      pick: async () => [new File(['x'], 'broken.png', { type: 'image/png' })],
      importImages: async () => ({ metas: [], errors: [] }),
      setStatus: (t) => said.push(t),
    });
    expect(r).toBe('error');
    expect(said[0]).toMatch(/broken\.png/);
    expect(st().project.background.imageAssetId).toBeNull();
  });

  it('a failing picker or import is an error, not an exception', async () => {
    const said: string[] = [];
    expect(await chooseCardPicture({ pick: async () => { throw new Error('no'); }, setStatus: (t) => said.push(t) })).toBe('error');
    expect(
      await chooseCardPicture({
        pick: async () => [new File(['x'], 'a.png', { type: 'image/png' })],
        importImages: async () => { throw new Error('boom'); },
        setStatus: (t) => said.push(t),
      }),
    ).toBe('error');
    expect(said.length).toBe(2);
  });

  it('a good file is registered and printed on the card with the status line', async () => {
    const r = await chooseCardPicture({ pick: async () => [new File(['x'], 'sunset.png', { type: 'image/png' })], importImages: fakeImport });
    expect(r).toBe('set');
    const p = st().project;
    expect(p.background.imageAssetId).toBe('a_card1');
    expect(p.assets['a_card1']?.name).toBe('sunset.png');
    expect(st().ui.status).toMatch(/“sunset” is now printed on the card/);
    expect(cardPictureOf(p)).toEqual({ assetId: 'a_card1', name: 'sunset' });
  });

  it('import and print are ONE undo step: undo takes both back, redo brings both back', async () => {
    await chooseCardPicture({ pick: async () => [new File(['x'], 'sunset.png', { type: 'image/png' })], importImages: fakeImport });
    expect(st().past.length).toBe(1);
    expect(st().past[0].label).toBe('Picture as card background');
    st().undo();
    expect(st().project.background.imageAssetId).toBeNull();
    expect(st().project.assets['a_card1']).toBeUndefined();
    st().redo();
    expect(st().project.background.imageAssetId).toBe('a_card1');
    expect(st().project.assets['a_card1']).toBeDefined();
  });

  it('without the store grouping (other history shape) it keeps both steps instead of guessing', async () => {
    // an import that makes no undo step of its own: only the print is on the stack
    await chooseCardPicture({
      pick: async () => [new File(['x'], 'sunset.png', { type: 'image/png' })],
      importImages: async () => {
        const m = meta('a_card2', 'sunset.png', 1000);
        st().updateProject((d) => void (d.assets[m.id] = m), { noHistory: true });
        return { metas: [m], errors: [] };
      },
    });
    expect(st().past.length).toBe(1);
    st().undo();
    expect(st().project.background.imageAssetId).toBeNull();
  });
});

describe('cardPictureOf', () => {
  it('is null when no picture is set', () => {
    expect(cardPictureOf(st().project)).toBeNull();
  });

  it('gives the asset and its name without the extension', () => {
    st().updateProject((d) => {
      d.assets['a1'] = meta('a1', 'Winter walk.JPG', 5);
      d.background.imageAssetId = 'a1';
    });
    expect(cardPictureOf(st().project)).toEqual({ assetId: 'a1', name: 'Winter walk' });
  });

  it('is null when the asset is missing from the project', () => {
    st().updateProject((d) => void (d.background.imageAssetId = 'gone'));
    expect(cardPictureOf(st().project)).toBeNull();
  });
});

describe('choices and empty text', () => {
  it('lists source and generated pictures newest first, no masks', () => {
    st().updateProject((d) => {
      d.assets['old'] = meta('old', 'old.png', 1);
      d.assets['new'] = meta('new', 'new.png', 9, 'generated');
      d.assets['mask'] = meta('mask', 'mask.png', 20, 'mask');
    });
    expect(cardPictureChoices(st().project).map((a) => a.id)).toEqual(['new', 'old']);
  });

  it('the None option is plain None (no "import first" hint)', () => {
    expect(cardPictureEmptyText(0)).toBe('None');
    expect(cardPictureEmptyText(5)).toBe('None');
  });
});
