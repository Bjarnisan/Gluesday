/**
 * Saving while the backend is down (crash walk-through 23 Dec): the card goes to the downloads, and stays UNSAVED in
 * Gluesday. Marked saved, its autosave held nothing to recover, and after a crash the note said "It was saved, so
 * nothing was lost" and reopened the older saved card of that name: the newest changes were only in the downloads.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ui = vi.hoisted(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  return { toasts: [] as string[] };
});
vi.mock('../../ui/project/overlays', () => ({
  confirmBox: () => Promise.resolve(true),
  askText: () => Promise.resolve(null),
  toast: (t: string) => void ui.toasts.push(t),
  showRestoreNote: () => Promise.resolve('fresh'),
}));
vi.mock('../../engine/Engine', () => ({ engine: { getProject: () => null, setProject: () => {}, exportPng: () => Promise.resolve(null) } }));

import { useStore } from '../../state/store';
import { createProject, createShapeLayer, startLoose } from '../../model/factory';
import { clearAssets } from '../../assets/assetStore';
import { saveProject } from '../io';

const st = () => useStore.getState();
const cards = new Map<string, unknown>();
const downloads: string[] = [];
let backend: 'on' | 'off' = 'on';

vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
  if (backend === 'off') throw new TypeError('no connection');
  if (init?.method === 'PUT') {
    cards.set(decodeURIComponent(url.split('/').pop()!), init.body);
    return new Response('{}');
  }
  return new Response(JSON.stringify([...cards.keys()].map((name) => ({ name, updatedAt: 1, size: 1 }))));
});
vi.stubGlobal('document', { createElement: () => ({ style: {}, click(this: { download: string }) { downloads.push(this.download); }, remove() {} }), body: { appendChild() {} }, querySelector: () => null });

beforeEach(() => {
  cards.clear();
  downloads.length = ui.toasts.length = 0;
  backend = 'on';
  clearAssets();
  const p = startLoose(createProject({ name: 'Card' }));
  st().setProject(p, { savedName: 'Card' });
  st().addLayer(createShapeLayer(st().project, 'star', '#e8b23a'));
});

describe('saving while the backend is down', () => {
  it('downloads the card and leaves it unsaved (the autosave keeps it for a crash)', async () => {
    expect(st().dirty).toBe(true);
    backend = 'off';
    await saveProject();
    expect(downloads).toEqual(['Card.gluesday']);
    expect(st().dirty).toBe(true);
    expect(st().savedName).toBe('Card');
    expect(ui.toasts.join(' ')).toMatch(/still counts as not saved here/);
  });

  it('once the backend is back, Ctrl+S saves it under its name and it is clean', async () => {
    backend = 'off';
    await saveProject();
    backend = 'on';
    await saveProject();
    expect(cards.has('Card')).toBe(true);
    expect(st().dirty).toBe(false);
  });
});
