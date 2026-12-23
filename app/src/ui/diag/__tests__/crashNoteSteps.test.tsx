/**
 * The crash note with steps (DOC-020 / 021 / 048): "without the last change" leads when the timing says so and is a link
 * otherwise; a card opened from a file asks to choose the file. Rendered to static markup.
 */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });

import { CrashNoteCard, StepPickerCard } from '../CrashNote';
import { LevelOverride } from '../../level/useInterfaceLevel';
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
// the links are more settings (UI-87): these tests read the note at All settings
const html = (i: CrashNoteInfo) =>
  renderToStaticMarkup(
    <LevelOverride level="all">
      <CrashNoteCard info={i} onAnswer={() => {}} />
    </LevelOverride>,
  );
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

  it('a new card that was never autosaved: the restore button names the card it brings back', () => {
    const b = buttons(html(info({ lostCard: 'New card', card: { name: 'Old card', layers: 2, savedAt: T(21, 41) }, steps: null })));
    expect(b.find((x) => x.cls.includes('pk-btn-primary'))?.text).toContain('Restore “Old card”');
    expect(b.some((x) => x.text.includes('Restore my card'))).toBe(false);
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

  it('Go back further… is a link when there are steps to choose from (DOC-023)', () => {
    const b = buttons(html(info()));
    expect(b.find((x) => x.text === 'Go back further…')?.cls).toContain('dg-link');
    const saved = buttons(html(info({ card: null, savedCard: 'Family card', steps: steps({ subject: 'saved', hasSavedSteps: true }) })));
    expect(saved.some((x) => x.text === 'Go back further…')).toBe(true);
    expect(buttons(html(info({ steps: steps({ canChoose: false }) }))).some((x) => x.text === 'Go back further…')).toBe(false);
    expect(buttons(html(info({ steps: null }))).some((x) => x.text === 'Go back further…')).toBe(false);
  });

  it('Restore the unsaved “X” instead, next to a saved card (DOC-020)', () => {
    const saved = info({ card: null, savedCard: 'Family card', steps: steps({ subject: 'saved', hasSavedSteps: true, alsoRecord: { name: 'Sketch', savedAt: T(21, 30) } }) });
    expect(buttons(html(saved)).some((x) => x.text === 'Restore the unsaved “Sketch” instead')).toBe(true);
    expect(buttons(html(info())).some((x) => x.text.includes('instead'))).toBe(false);
  });

  it('the step picker lists the given rows with the confirm label, newest first', () => {
    const rows = [
      { key: 'p:h4', offset: -1, label: 'Move', at: T(21, 40), state: 'done' as const },
      { key: 'origin', offset: -2, label: 'Start of the undo history', at: null, state: 'done' as const },
    ];
    const h = renderToStaticMarkup(<StepPickerCard rows={rows} opts={{ cardName: 'Family card', confirmLabel: 'Restore this step', tags: { 'p:h4': 'before the crash' } }} onAnswer={() => {}} />);
    expect(h).toContain('Go back further');
    expect(h.indexOf('Move')).toBeLessThan(h.indexOf('Start of the undo history'));
    expect(h).toContain('before the crash');
    expect(h).toContain('Restore this step');
    expect((h.match(/type="radio"/g) ?? []).length).toBe(2);
    expect(h).toMatch(/checked/); // the newest allowed step is preselected
  });

  it('a card opened from a file: Choose the file…', () => {
    const file = info({ card: null, savedCard: null, sessionCard: null, steps: steps({ subject: 'file', fileName: 'Family.gluesday', without: null, hasSavedSteps: true }) });
    expect(crashNoteCopy(file).variant).toBe('file');
    const h = html(file);
    expect(buttons(h).find((x) => x.cls.includes('pk-btn-primary'))?.text).toContain('Choose the file…');
    expect(h).toContain('Family.gluesday');
  });
});
