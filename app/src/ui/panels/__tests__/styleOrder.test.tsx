/**
 * The Style tab's card section in impact order (Card colour,
 * Picture, Card paper, Age, Wrinkles, Card edge), its hints and ends, the card-edge note when nothing lies around the
 * card, the picked style's full description, and "Reset to style" enabled only when the card differs from its style.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
// These tests pin the ALL SETTINGS panel (every row, in order); Simple hides some rows by design (UI-79), covered by simpleSweep.test.tsx.
import { LevelOverride } from '../../level/useInterfaceLevel';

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

vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: {} }));
vi.mock('../../ai/actions', () => ({ openCuttingMat: () => {}, openGenerate: () => {} }));
// zustand renders the store's INITIAL state on the server (getServerSnapshot): read the current state instead
vi.mock('../../../state/store', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../../state/store')>();
  const real = m.useStore;
  const hook = ((sel?: (s: ReturnType<typeof real.getState>) => unknown) => (sel ? sel(real.getState()) : real.getState())) as typeof real;
  Object.assign(hook, real);
  return { ...m, useStore: hook };
});

import { useStore } from '../../../state/store';
import { createProject } from '../../../model/factory';
import { captureFor, withCapture } from '../../../model/capture';
import { getStyle } from '../../../model/styles';
import { StylePanel, cardDiffersFromStyle, sameJson } from '../StylePanel';

const at = (h: string, text: string) => h.indexOf(`>${text}<`);
const inOrder = (h: string, ...texts: string[]) => {
  const pos = texts.map((t) => at(h, t));
  return pos.every((p) => p >= 0) && pos.every((p, i) => i === 0 || p > pos[i - 1]);
};
const unescape = (s: string) => s.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
/** From the card section's title on. */
const cardSection = (h: string): string => h.slice(Math.max(0, h.indexOf('The card</button>')));

beforeEach(() => {
  storage.data.clear();
  useStore.getState().setProject(createProject(), { resetHistory: true });
});

describe('Style › The card (P23-P26)', () => {
  it('order: Card colour, Picture printed on the card, Card paper, Age, Wrinkles, Card edge', () => {
    const h = renderToStaticMarkup(<LevelOverride level="all"><StylePanel /></LevelOverride>);
    expect(inOrder(h, 'Card colour', 'Picture printed on the card', 'Card paper', 'Age', 'Wrinkles', 'Card edge')).toBe(true);
  });

  it('Age and Wrinkles carry hints; Age ends New … Old; readouts in %', () => {
    const h = cardSection(renderToStaticMarkup(<LevelOverride level="all"><StylePanel /></LevelOverride>));
    expect(h).toContain('title="Yellowing, fading and wear"');
    expect(h).toContain('title="Crumples and handling creases"');
    expect(inOrder(h, 'Age', 'New', 'Old', 'Wrinkles', 'Flat', 'Crumpled')).toBe(true);
    expect(h).toMatch(/>Age<\/span><span class="pk-slider-value">\d+%</);
    expect(h).toMatch(/>Wrinkles<\/span><span class="pk-slider-value">\d+%</);
  });

  it('the card edge says when it can show; a non-clean edge that is not seen gets a note', () => {
    const html = () => unescape(renderToStaticMarkup(<LevelOverride level="all"><StylePanel /></LevelOverride>));
    useStore.getState().updateProject((d) => void (d.finish = { ...d.finish, showSurface: false }));
    useStore.getState().updateProject((d) => void (d.background.edge = 'torn'));
    let h = html();
    // (a new card shows its edge without a table: Project.edgeSeen)
    expect(h).toContain('title="How the card itself was cut"');
    expect(h).not.toContain('sp-edge-note');
    // a card from before is drawn as it was, and can be told to show it
    useStore.getState().updateProject((d) => void delete d.edgeSeen);
    h = html();
    expect(h).toContain('Not visible now');
    expect(h).toContain('Show the edge without a table');
    // a video camera's picture is full: there only a table shows the edge
    useStore.getState().updateProject((d) => void ((d.edgeSeen = 1), (d.finish = withCapture(d.finish, captureFor('vhs')))));
    h = html();
    expect(h).toContain('Shows only when the card lies on the table or the scanner bed');
    expect(h).toContain('Not visible now');
    expect(h).not.toContain('Show the edge without a table');
    useStore.getState().updateProject((d) => void (d.finish = { ...d.finish, showSurface: true }));
    h = html();
    expect(h).toContain('title="How the card itself was cut"');
    expect(h).not.toContain('sp-edge-note');
  });

  it('"Reset to style" is disabled on a fresh card and enabled after the card colour changes', () => {
    const reset = (h: string) => /<button[^>]*title="Use the style&#x27;s card colour[^"]*"[^>]*>/.exec(h)?.[0] ?? '';
    expect(cardDiffersFromStyle(useStore.getState().project)).toBe(false);
    expect(reset(renderToStaticMarkup(<LevelOverride level="all"><StylePanel /></LevelOverride>))).toContain('disabled');
    useStore.getState().updateProject((d) => void (d.background.color = '#123456'));
    expect(cardDiffersFromStyle(useStore.getState().project)).toBe(true);
    expect(reset(renderToStaticMarkup(<LevelOverride level="all"><StylePanel /></LevelOverride>))).not.toContain('disabled');
  });

  it('sameJson ignores key order and undefined keys', () => {
    expect(sameJson({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 })).toBe(true);
    expect(sameJson({ a: 1, x: undefined }, { a: 1 })).toBe(true);
    expect(sameJson({ a: 1 }, { a: 2 })).toBe(false);
  });
});

describe('Project style (P27)', () => {
  it('the picked style\'s description is shown once in full under the cards', () => {
    const h = unescape(renderToStaticMarkup(<LevelOverride level="all"><StylePanel /></LevelOverride>));
    const style = getStyle(useStore.getState().project.styleId);
    const m = /<p class="pp-desc sp-active-desc"><b>([^<]*):<\/b> ([^<]*)<\/p>/.exec(h);
    expect(m?.[1]).toBe(style.name);
    expect(m?.[2]).toBe(style.description);
    expect(h.match(/sp-active-desc/g)).toHaveLength(1);
  });
});
