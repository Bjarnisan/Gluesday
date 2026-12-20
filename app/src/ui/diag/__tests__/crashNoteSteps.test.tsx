/**
 * The crash note with steps (DOC-020 / 021 / 048): "without the last change" leads when the timing says so and is a link
 * otherwise; a card opened from a file asks to choose the file. Rendered to static markup.
 */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });

import { CrashNoteCard } from '../CrashNote';
import { crashNoteCopy, lastChangeText } from '../text';
import type { CrashNoteInfo } from '../types';
import type { CrashNoteSteps } from '../../../project/history/format';

const T = (h: number, m: number, s = 0) => new Date(2026, 11, 18, h, m, s).getTime();

const steps = (o: Partial<CrashNoteSteps> = {}): CrashNoteSteps => ({
  subject: 'record',
  cardName: 'Family card',
  hasSavedSteps: false,
  last: { action: 'edit', label: 'Change paper', t: T(21, 41, 30) },
  lastNotAutosaved: null,
  without: { kind: 'last-change', label: 'Change paper', at: T(21, 41, 30) },
  recent: true,
  justLoaded: false,
  loadedAgoMs: null,
  recommendWithout: false,
  canChoose: true,
  alsoRecord: null,
  ...o,
});
const info = (p: Partial<CrashNoteInfo> = {}): CrashNoteInfo => ({
  stoppedAt: T(21, 42),
  loop: false,
  card: { name: 'Family card', layers: 12, savedAt: T(21, 41, 54) },
  earlier: null,
  savedCard: null,
  sessionCard: { name: 'Family card', layers: 12 },
  steps: steps(),
  ...p,
});
const html = (i: CrashNoteInfo) => renderToStaticMarkup(<CrashNoteCard info={i} onAnswer={() => {}} />);
const buttons = (h: string) => [...h.matchAll(/<button[^>]*class="([^"]*)"[^>]*>(.*?)<\/button>/g)].map((m) => ({ cls: m[1], text: m[2].replace(/<[^>]*>/g, '') }));

describe('crash note: without the last change', () => {
  it('the wording says what the last change was', () => {
    expect(lastChangeText(info())).toBe('The last thing you did was “Change paper”, 30 seconds before it closed.');
    expect(lastChangeText(info({ steps: steps({ justLoaded: true, loadedAgoMs: 4000 }) }))).toBe('It closed 4 seconds after the card was opened.');
    expect(lastChangeText(info({ steps: null }))).toBe('');
    expect(crashNoteCopy(info(), T(22, 0)).text).toMatch(/^Last time, Gluesday stopped at 21:42/); // the brief's sentence is unchanged
  });

  it('not recommended: Restore my card leads and "without" is a link', () => {
    const b = buttons(html(info()));
    expect(b.find((x) => x.cls.includes('pk-btn-primary'))?.text).toContain('Restore my card');
    const link = b.find((x) => x.text === 'Restore without the last change');
    expect(link?.cls).toContain('dg-link');
  });

  it('recommended (loop, just opened, render error): "without" is the primary button', () => {
    const b = buttons(html(info({ steps: steps({ recommendWithout: true }) })));
    expect(b.find((x) => x.cls.includes('pk-btn-primary'))?.text).toContain('Restore without the last change');
    expect(b.some((x) => x.text.includes('Restore my card'))).toBe(true);
    const loop = buttons(html(info({ loop: true, steps: steps({ recommendWithout: true }) })));
    expect(loop.find((x) => x.cls.includes('pk-btn-primary'))?.text).toContain('Restore without the last change');
    expect(loop.some((x) => x.text.includes('Restore anyway'))).toBe(true);
  });

  it('no "without" in the plan: the plain note, as before', () => {
    const b = buttons(html(info({ steps: steps({ without: null }) })));
    expect(b.some((x) => x.text.includes('without the last change'))).toBe(false);
    expect(b.find((x) => x.cls.includes('pk-btn-primary'))?.text).toContain('Restore my card');
    expect(buttons(html(info({ steps: null }))).find((x) => x.cls.includes('pk-btn-primary'))?.text).toContain('Restore my card');
  });

  it('a saved card: "Open … without the last change"', () => {
    const saved = info({ card: null, savedCard: 'Family card', steps: steps({ subject: 'saved', hasSavedSteps: true, recommendWithout: true }) });
    const b = buttons(html(saved));
    expect(b.find((x) => x.cls.includes('pk-btn-primary'))?.text).toBe('Open without the last change');
    expect(b.some((x) => x.text.startsWith('Open “Family card” again'))).toBe(true);
  });

  it('a card opened from a file: Choose the file…', () => {
    const file = info({ card: null, savedCard: null, sessionCard: null, steps: steps({ subject: 'file', fileName: 'Family.gluesday', without: null, hasSavedSteps: true }) });
    expect(crashNoteCopy(file).variant).toBe('file');
    const h = html(file);
    expect(buttons(h).find((x) => x.cls.includes('pk-btn-primary'))?.text).toContain('Choose the file…');
    expect(h).toContain('Family.gluesday');
  });
});
