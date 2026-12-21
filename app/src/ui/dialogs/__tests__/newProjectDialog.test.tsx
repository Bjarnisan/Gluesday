/**
 * The New card dialog:
 * - it asks before it replaces a card that has unsaved work (cancel: nothing changes and the dialog stays open;
 *   confirm: the old card is kept as the earlier autosave copy, then the new card is made);
 * - the style list is a radio group: arrows / Home / End move the choice, only the checked style is a Tab stop;
 * - the name box has the focus when the dialog opens;
 * - size names stay on one line, and "Square 6 × 6 in" reads "6 × 6 in square".
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const storage = vi.hoisted(() => {
  const data = new Map<string, string>();
  const fake = {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true, writable: true });
  return { data };
});

const mocks = vi.hoisted(() => ({
  confirm: vi.fn(async (_o: { title: string; message: string }) => true),
  checkpoint: vi.fn(async (_reason: string, _o?: { keepAsEarlier?: boolean }) => true),
  clearAssets: vi.fn(),
  importImages: vi.fn(),
}));
// the question sheet (the real confirmDiscardChanges decides whether to ask) and the storage-touching modules
vi.mock('../../project/overlays', () => ({ confirmBox: mocks.confirm, askText: async () => null, toast: () => undefined, showRestoreNote: async () => 'later' }));
vi.mock('../../../project/autosave', async (orig) => ({ ...(await orig<typeof import('../../../project/autosave')>()), checkpoint: mocks.checkpoint }));
vi.mock('../../../assets/assetStore', async (orig) => ({ ...(await orig<typeof import('../../../assets/assetStore')>()), clearAssets: mocks.clearAssets }));
vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: {} }));
// the picture import (it talks to the backend and the asset store): a fake that registers the photo like the real one does
vi.mock('../../ai/sources', async (orig) => ({ ...(await orig<typeof import('../../ai/sources')>()), importImages: mocks.importImages }));

import { useStore } from '../../../state/store';
import { createProject, createShapeLayer } from '../../../model/factory';
import { STYLES } from '../../../model/styles';
import { CANVAS_PRESETS } from '../../../model/units';
import { framingOf } from '../../../model/cardFraming';
import { cropShownBy } from '../../../model/photoCard';
import { NewProjectDialog, radioTarget, sizeLabel, sizeName, startNewCard } from '../NewProjectDialog';
import { PhotoCropper } from '../PhotoCropper';
import { LevelOverride } from '../../level/useInterfaceLevel';

const st = () => useStore.getState();
const choice = { name: 'Snow day', styleId: 'diorama', presetId: 'a5-landscape', themeId: null as string | null };

async function readSrc(rel: string): Promise<string> {
  const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync(p: string, e: 'utf8'): string };
  const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
  const src = cwd.endsWith('/src') ? cwd : cwd + '/src';
  return fs.readFileSync(`${src}/${rel}`, 'utf8');
}

/** A card with one piece and unsaved changes. */
function makeDirtyCard() {
  st().setProject(createProject({ name: 'Old card' }), { resetHistory: true });
  const l = createShapeLayer(st().project, 'star');
  st().updateProject((d) => void d.layers.push(l as never), { label: 'Add shape' });
  expect(st().dirty).toBe(true);
}

beforeEach(() => {
  storage.data.clear();
  mocks.confirm.mockReset().mockResolvedValue(true);
  mocks.checkpoint.mockClear();
  mocks.clearAssets.mockClear();
  mocks.importImages.mockReset();
  vi.stubGlobal('requestAnimationFrame', vi.fn());
  st().setProject(createProject(), { resetHistory: true });
  st().setUi({ status: 'Ready', dialog: null });
});

describe('New card asks before it discards unsaved work', () => {
  it('"Keep working": nothing changes and the dialog stays open', async () => {
    makeDirtyCard();
    const before = st().project;
    st().openDialog('new-project');
    mocks.confirm.mockResolvedValue(false);
    expect(await startNewCard(choice)).toBe(false);
    expect(mocks.confirm).toHaveBeenCalledTimes(1);
    expect(mocks.confirm.mock.calls[0][0].title).toBe('Unsaved changes');
    expect(mocks.confirm.mock.calls[0][0].message).toContain('start a new card');
    expect(mocks.confirm.mock.calls[0][0].message).toContain('Old card');
    expect(st().project).toBe(before);
    expect(st().dirty).toBe(true);
    expect(st().ui.dialog).toBe('new-project');
    expect(mocks.clearAssets).not.toHaveBeenCalled();
    expect(mocks.checkpoint).not.toHaveBeenCalled();
  });

  it('"Discard changes": the old card is checkpointed first, then the new card replaces it and the dialog closes', async () => {
    makeDirtyCard();
    st().openDialog('new-project');
    expect(await startNewCard(choice)).toBe(true);
    expect(mocks.checkpoint).toHaveBeenCalledWith('before a new card', { keepAsEarlier: true });
    expect(mocks.clearAssets).toHaveBeenCalledTimes(1);
    expect(mocks.checkpoint.mock.invocationCallOrder[0]).toBeLessThan(mocks.clearAssets.mock.invocationCallOrder[0]);
    const p = st().project;
    expect(p.name).toBe('Snow day');
    expect(p.styleId).toBe('diorama');
    expect(p.canvas.presetId).toBe('a5-landscape');
    expect(p.layers).toHaveLength(0);
    expect(st().dirty).toBe(false);
    expect(st().ui.dialog).toBeNull();
    expect(st().ui.status).toContain('Snow day');
  });

  it('"Card paper": the chosen paper becomes the card, with no dyed tint; none chosen keeps the style\'s own', async () => {
    expect(await startNewCard({ ...choice, paperId: 'glossy-photo' })).toBe(true);
    expect(st().project.background.paper.type).toBe('glossy-photo');
    expect(st().project.background.paper.tint ?? null).toBeNull();
    const own = (await startNewCard({ ...choice, paperId: null })) && st().project.background.paper.type;
    expect(own).not.toBe('glossy-photo');
  });

  it('a card with nothing unsaved is replaced without a question', async () => {
    st().openDialog('new-project');
    expect(await startNewCard({ ...choice, name: '   ' })).toBe(true);
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(mocks.checkpoint).not.toHaveBeenCalled();
    expect(st().project.name).toBe('My card');
    expect(st().ui.dialog).toBeNull();
  });

  it('"Also switch the app to the look" is applied only when it was ticked', async () => {
    const before = st().ui.theme;
    await startNewCard(choice);
    expect(st().ui.theme).toBe(before);
    const other = before === 'midnight' ? 'kraft' : 'midnight';
    await startNewCard({ ...choice, themeId: other });
    expect(st().ui.theme).toBe(other);
  });

  it('a slow autosave cannot hold the new card back for more than about 2 seconds', async () => {
    vi.useFakeTimers();
    try {
      makeDirtyCard();
      mocks.checkpoint.mockImplementation(() => new Promise<boolean>(() => undefined));
      const done = startNewCard(choice);
      await vi.advanceTimersByTimeAsync(2100);
      expect(await done).toBe(true);
      expect(st().project.name).toBe('Snow day');
    } finally {
      mocks.checkpoint.mockImplementation(async () => true);
      vi.useRealTimers();
    }
  });

  it('every way in goes through the same function (Start cutting, Enter in the name box, a double-click on a style)', async () => {
    const src = await readSrc('ui/dialogs/NewProjectDialog.tsx');
    expect(src).toMatch(/if \(!\(await confirmDiscardChanges\('start a new card'\)\)\) return false;/);
    expect(src.match(/void create\(\)/g)?.length).toBe(3);
    // while the question is open a second Enter / double-click must not ask again
    expect(src).toMatch(/if \(starting\.current\) return;/);
  });
});

describe('the style list is a radio group', () => {
  it('arrows move on (wrapping), Home and End jump, other keys do nothing', () => {
    expect(radioTarget('ArrowRight', 0, 11)).toBe(1);
    expect(radioTarget('ArrowDown', 3, 11)).toBe(4);
    expect(radioTarget('ArrowRight', 10, 11)).toBe(0);
    expect(radioTarget('ArrowLeft', 4, 11)).toBe(3);
    expect(radioTarget('ArrowUp', 0, 11)).toBe(10);
    expect(radioTarget('Home', 7, 11)).toBe(0);
    expect(radioTarget('End', 2, 11)).toBe(10);
    for (const k of ['Enter', ' ', 'Tab', 'a', 'PageDown']) expect(radioTarget(k, 2, 11)).toBeNull();
    expect(radioTarget('ArrowRight', 0, 0)).toBeNull();
    expect(radioTarget('ArrowRight', 0, 1)).toBe(0);
  });

  it('only the checked style is a Tab stop (the others are reached with the arrows)', () => {
    const html = renderToStaticMarkup(<NewProjectDialog />);
    const radios = [...html.matchAll(/<button type="button" role="radio" aria-checked="(true|false)" tabindex="(-?\d)" class="pk-style-card/g)]; // (the size tiles are a radio group too now)
    expect(radios).toHaveLength(STYLES.length);
    expect(radios.map((m) => [m[1], m[2]])).toEqual(STYLES.map((_, i) => (i === 0 ? ['true', '0'] : ['false', '-1'])));
    expect(html).toMatch(/role="radiogroup" aria-label="Card style"/);
  });

  it('the group handles the keys, and moves the focus with the choice', async () => {
    const src = await readSrc('ui/dialogs/NewProjectDialog.tsx');
    expect(src).toMatch(/className="pk-style-grid" role="radiogroup" aria-label="Card style" onKeyDown=\{onStyleKey\}/);
    expect(src).toMatch(/setStyle\(STYLES\[to\]\.id\);\s*group\.current\?\.querySelectorAll<HTMLElement>\('\[role="radio"\]'\)\[to\]\?\.focus\(\);/);
    // keys with a modifier belong to the shortcuts
    expect(src).toMatch(/if \(e\.ctrlKey \|\| e\.altKey \|\| e\.metaKey \|\| e\.shiftKey\) return;/);
  });
});

describe('the name box and the size tiles', () => {
  it('the card name box takes the focus when the dialog opens', async () => {
    const src = await readSrc('ui/dialogs/NewProjectDialog.tsx');
    expect(src).toMatch(/<TextInput value=\{name\}.* autoFocus \/>/);
  });

  it('size names stay on one line, and the side column grows past 290px rather than letting them spill over the styles', async () => {
    const css = await readSrc('ui/dialogs/dialogs.css');
    expect(css).toMatch(/\.pk-size-name \{[^}]*white-space: nowrap;/);
    expect(css).toMatch(/\.pk-size-mm \{[^}]*white-space: nowrap;/);
    expect(css).toMatch(/\.pk-np \{[^}]*grid-template-columns: minmax\(min-content, 290px\) 1fr;/);
  });

  it('"Square 6 × 6 in" reads "6 × 6 in square"; orientation is left off the tile but kept in the tooltip', () => {
    const sq = CANVAS_PRESETS.find((c) => c.id === 'square-6')!;
    expect(sizeLabel(sq.name)).toBe('6 × 6 in square');
    expect(sizeLabel('5 × 7 in (portrait)')).toBe('5 × 7 in');
    expect(sizeLabel('A6 postcard (landscape)')).toBe('A6 postcard');
    expect(sizeName('5 × 7 in (portrait)')).toBe('5 × 7 in (portrait)');
    const html = renderToStaticMarkup(<NewProjectDialog />);
    expect(html).toContain('<span class="pk-size-name">6 × 6 in square</span>');
    expect(html).toContain('title="6 × 6 in square — 152.4 × 152.4 mm"');
    expect(html).toContain('title="5 × 7 in (portrait) — 127 × 177.8 mm"');
    expect(html).not.toContain('Square 6');
  });
});

describe('a card that starts from the owner\'s own photo (UI-110)', () => {
  const file = new File([new Uint8Array([1, 2, 3])], 'beach.jpg', { type: 'image/jpeg' });
  /** The fake import: registers a 3000 x 2000 photo in the new card's library, as the real import does. */
  function fakeImport(w = 3000, h = 2000) {
    mocks.importImages.mockImplementation(async (files: File[]) => {
      const meta = { id: 'a_photo', kind: 'source', name: files[0].name, mime: 'image/jpeg', width: w, height: h, createdAt: Date.now() };
      st().updateProject((d) => void (d.assets[meta.id] = meta as never), { label: 'Import beach.jpg' });
      return { metas: [meta], errors: [] };
    });
  }
  const photoChoice = (crop = { x: 0, y: 0, w: 1, h: 1 }, longSideMm = 210) => ({ ...choice, photo: { file, imgW: 3000, imgH: 2000, crop, longSideMm } });

  it('the whole photo: the card has the photo shape, the photo is printed on it, centred and just covering, and there is nothing to undo', async () => {
    fakeImport();
    expect(await startNewCard(photoChoice())).toBe(true);
    const p = st().project;
    expect(p.canvas.presetId).toBe('custom');
    expect(p.canvas.widthPx / p.canvas.heightPx).toBeCloseTo(1.5, 2); // 3:2
    expect(Math.max(p.canvas.widthPx, p.canvas.heightPx)).toBe(Math.round((210 / 25.4) * 300));
    expect(p.background.imageAssetId).toBe('a_photo');
    expect(p.background.imageZoom).toBeUndefined(); // the default framing is stored as no fields
    expect(st().past).toHaveLength(0);
    expect(st().ui.status).toContain('210 × 140 mm');
  });

  it('a crop: the card takes the crop shape and the framing shows exactly the crop', async () => {
    fakeImport();
    const crop = { x: 0.25, y: 0.1, w: 0.5, h: 0.8 }; // 1500 x 1600 px of the photo: a little taller than wide
    expect(await startNewCard(photoChoice(crop, 200))).toBe(true);
    const { canvas, background } = st().project;
    expect(canvas.widthPx / canvas.heightPx).toBeCloseTo(1500 / 1600, 2);
    const f = framingOf(background);
    expect(f.zoom).toBeGreaterThan(1.2); // zoomed in on the crop
    const shown = cropShownBy(3000, 2000, canvas.widthPx, canvas.heightPx, f);
    for (const k of ['x', 'y', 'w', 'h'] as const) expect(shown[k]).toBeCloseTo(crop[k], 2);
  });

  it('without a photo nothing changes: the preset card, no picture', async () => {
    expect(await startNewCard(choice)).toBe(true);
    expect(st().project.canvas.presetId).toBe('a5-landscape');
    expect(st().project.background.imageAssetId).toBeNull();
    expect(mocks.importImages).not.toHaveBeenCalled();
  });

  it('a photo that cannot be read: the card still starts at the chosen size and the status line says what went wrong', async () => {
    mocks.importImages.mockResolvedValue({ metas: [], errors: ['beach.jpg is not a picture.'] });
    expect(await startNewCard(photoChoice())).toBe(true);
    expect(st().project.canvas.presetId).toBe('custom');
    expect(st().project.background.imageAssetId).toBeNull();
    expect(st().ui.status).toBe('beach.jpg is not a picture.');
  });

  it('cancelling the "unsaved changes" question keeps the old card and never imports the photo', async () => {
    makeDirtyCard();
    mocks.confirm.mockResolvedValue(false);
    expect(await startNewCard(photoChoice())).toBe(false);
    expect(mocks.importImages).not.toHaveBeenCalled();
    expect(st().project.name).toBe('Old card');
  });

  it('the dialog offers it, and the crop box and its eight handles are real controls', () => {
    // (behind the Simple chip since the New card budget of 7: shown at All settings)
    const html = renderToStaticMarkup(<LevelOverride level="all"><NewProjectDialog /></LevelOverride>);
    expect(html).toContain('Start from my own photo…');
    const crop = renderToStaticMarkup(<PhotoCropper url="blob:x" imgW={3000} imgH={2000} crop={{ x: 0.1, y: 0.1, w: 0.5, h: 0.5 }} onChange={() => undefined} />);
    expect(crop).toContain('data-crop="0.1000,0.1000,0.5000,0.5000"');
    expect((crop.match(/data-grip=/g) ?? []).length).toBe(8);
    expect(crop).toContain('aspect-ratio:3000 / 2000');
  });
});
