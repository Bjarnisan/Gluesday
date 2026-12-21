import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactElement, ReactNode } from 'react';

// node 26 has no usable localStorage: a working in-memory one
const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});

import { HistoryPrefsControls } from '../HistoryPanel';
import { PaperSelect } from '../../kit';
import { getHistoryPrefs, getKeepRemovedPictures, setFileHistorySteps, setKeepRemovedPictures, getFileHistorySteps } from '../../../project/history/prefs';

/** First element in the tree whose type is `type`. */
function find(node: ReactNode, type: unknown): ReactElement<Record<string, unknown>> | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = find(n, type);
      if (f) return f;
    }
    return null;
  }
  const el = node as ReactElement<Record<string, unknown>>;
  if (el.type === type) return el;
  return find(el.props?.children as ReactNode, type);
}

describe('history preferences in the History tab (DOC-054, DOC-056)', () => {
  beforeEach(() => {
    store.clear();
    setFileHistorySteps(150);
    setKeepRemovedPictures(false);
    store.clear();
  });

  it('shows the defaults: 150 steps, removed photos not kept', () => {
    const html = renderToStaticMarkup(<HistoryPrefsControls prefs={getHistoryPrefs()} onSteps={() => {}} onKeepRemoved={() => {}} />);
    expect(html).toContain('Saved cards keep');
    // the paper listbox is closed: its button shows the current value; the rows are listed when opened (PaperSelect tests)
    expect(html).toContain('aria-label="Saved cards keep"');
    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toMatch(/pk-psel-value">150 steps</);
    expect(html).toContain('Also keep photos you removed, so removing them can be undone');
    expect(html).not.toContain('checked');
  });

  it('shows what is stored: 20 steps, photos kept', () => {
    setFileHistorySteps(20);
    setKeepRemovedPictures(true);
    const html = renderToStaticMarkup(<HistoryPrefsControls prefs={getHistoryPrefs()} onSteps={() => {}} onKeepRemoved={() => {}} />);
    expect(html).toMatch(/pk-psel-value">20 steps</);
    expect(html).toContain('checked');
  });

  it('changing the controls calls the handlers with the chosen values', () => {
    const steps: number[] = [];
    const keeps: boolean[] = [];
    const tree = HistoryPrefsControls({ prefs: getHistoryPrefs(), onSteps: (n) => steps.push(n), onKeepRemoved: (b) => keeps.push(b) });
    (find(tree, PaperSelect)!.props.onChange as (v: string) => void)('0');
    (find(tree, 'input')!.props.onChange as (e: unknown) => void)({ target: { checked: true } });
    expect(steps).toEqual([0]);
    expect(keeps).toEqual([true]);
  });

  it('the handlers are the real setters: values land in the preferences the save path reads', () => {
    const tree = HistoryPrefsControls({ prefs: getHistoryPrefs(), onSteps: setFileHistorySteps, onKeepRemoved: setKeepRemovedPictures });
    (find(tree, PaperSelect)!.props.onChange as (v: string) => void)('50');
    (find(tree, 'input')!.props.onChange as (e: unknown) => void)({ target: { checked: true } });
    expect(getFileHistorySteps()).toBe(50);
    expect(getKeepRemovedPictures()).toBe(true);
    expect(store.get('gluesday.historyInFile')).toBe('50');
    expect(store.get('gluesday.historyKeepsRemovedPhotos')).toBe('1');
  });
});
