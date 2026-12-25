import { describe, expect, it } from 'vitest';
import { ASK_LOG_QUESTION, ASK_LOG_WHY, autosaveLine, crashNoteCopy, crashNoteVariant, errorDetailsText, regionText } from '../text';
import { countRecords, countsText, lastErrorIndex, levelClass, rawLineClass, sessionLabel, splitHead, visibleSlice } from '../model';
import { chipClip, rng, tornClipPath } from '../paperClip';
import { parseLogLines } from '../../../diag/logSource';
import type { CrashNoteInfo } from '../types';

const T = (h: number, m: number, s = 0) => new Date(2026, 11, 18, h, m, s).getTime();
const NOW = T(22, 0);

function info(p: Partial<CrashNoteInfo> = {}): CrashNoteInfo {
  return {
    stoppedAt: T(21, 42),
    loop: false,
    card: { name: 'Family card', layers: 12, savedAt: T(21, 41, 54) },
    earlier: null,
    savedCard: null,
    sessionCard: { name: 'Family card', layers: 12 },
    ...p,
  };
}

describe('crash note wording (step 1)', () => {
  it('a card to restore: the brief\'s sentence', () => {
    const c = crashNoteCopy(info(), NOW);
    expect(c.variant).toBe('card');
    expect(c.title).toBe('Gluesday closed unexpectedly');
    expect(c.text).toBe('Last time, Gluesday stopped at 21:42 while you were working on “Family card”. Your card was autosaved 6 seconds before that (12 pieces).');
    expect(c.earlierLabel).toBe('');
  });

  it('a new card that was never autosaved: named as the one worked on, and the autosave named as the card before it', () => {
    // crash walk-through 23 Dec: the note called the card before it "the card you were working on"
    const c = crashNoteCopy(info({ lostCard: 'New card', card: { name: 'Old card', layers: 2, savedAt: T(21, 41) } }), NOW);
    expect(c.variant).toBe('card');
    expect(c.text).toBe('Last time, Gluesday stopped at 21:42 while you were working on “New card”, before it was autosaved. The autosave has the card you had open before it: “Old card” (2 pieces).');
    expect(c.restoreLabel).toBe('Restore “Old card”');
    expect(crashNoteCopy(info(), NOW).restoreLabel).toBeUndefined();
  });

  it('the earlier copy link names its time', () => {
    const c = crashNoteCopy(info({ earlier: { name: 'Family card', layers: 9, savedAt: T(21, 35) } }), NOW);
    expect(c.earlierLabel).toBe('Restore the earlier copy (from 21:35)');
  });

  it('crash loop wording', () => {
    const c = crashNoteCopy(info({ loop: true }), NOW);
    expect(c.variant).toBe('loop');
    expect(c.text).toBe('Gluesday closed again soon after restoring “Family card”. The card itself may be causing it.');
  });

  it('a loop without a card to restore is not a loop', () => {
    expect(crashNoteVariant(info({ loop: true, card: null, savedCard: 'Saved one' }))).toBe('saved');
  });

  it('clean card: offers to open it again; only an earlier copy: says so', () => {
    const saved = crashNoteCopy(info({ card: null, savedCard: 'Saved one', sessionCard: { name: 'Saved one', layers: 3 } }), NOW);
    expect(saved.variant).toBe('saved');
    expect(saved.text).toMatch(/working on “Saved one”\. It was saved, so nothing was lost\.$/);
    const earlier = crashNoteCopy(info({ card: null, sessionCard: null, earlier: { name: 'Old', layers: 1, savedAt: T(21, 30) } }), NOW);
    expect(earlier.variant).toBe('earlier');
    expect(earlier.text).toBe('Last time, Gluesday stopped at 21:42 while you were working on “Old”. An earlier autosave of the card was kept (1 piece).');
  });

  it('a change after the save or the autosave is not called saved', () => {
    const gone = crashNoteCopy(info({ card: null, savedCard: 'Saved one', unsaved: true }), NOW).text;
    expect(gone).not.toMatch(/nothing was lost/);
    expect(gone).toMatch(/You changed it after saving/);
    expect(crashNoteCopy(info({ card: null, savedCard: 'Saved one', unsaved: false }), NOW).text).toMatch(/nothing was lost/);
    const steps = { lastNotAutosaved: { action: 'edit' as const, label: 'Move', at: T(21, 41, 59) } } as NonNullable<CrashNoteInfo['steps']>;
    expect(crashNoteCopy(info({ steps }), NOW).text).toMatch(/Your last change came after that and is not in it\.$/);
    expect(crashNoteCopy(info(), NOW).text).not.toMatch(/last change/);
  });

  it('step 2 asks the brief\'s question', () => {
    expect(`${ASK_LOG_QUESTION} ${ASK_LOG_WHY}`).toBe('Do you want to view the log file? It shows what happened, so the crash can be fixed.');
  });
});

describe('crash screen and region wording', () => {
  it('autosave line', () => {
    expect(autosaveLine({ pending: true, autosavedAt: null, savedNow: false })).toBe('Saving a copy of your card…');
    expect(autosaveLine({ pending: false, autosavedAt: T(21, 42, 10), savedNow: true })).toBe('Your work was autosaved at 21:42:10.');
    expect(autosaveLine({ pending: false, autosavedAt: null, savedNow: false })).toMatch(/couldn't autosave/);
  });

  it('error details: error, stacks, session, log tail', () => {
    const t = errorDetailsText({
      error: 'TypeError: x is undefined',
      stack: 'TypeError: x is undefined\n    at a (a.js:1:2)',
      componentStack: '\n    at Panel\n    at App',
      session: 's-abc123',
      build: '0.1.0+abc',
      userAgent: 'UA',
      at: T(21, 42, 10),
      page: '/',
      logTail: 'line 1\nline 2',
    });
    expect(t).toContain('Session: s-abc123');
    expect(t).toContain('Error: TypeError: x is undefined');
    expect(t).toContain('Stack:\n  TypeError: x is undefined\n  at a (a.js:1:2)');
    expect(t).toContain('Component stack:\n  at Panel\n  at App');
    expect(t.endsWith('Last log lines:\nline 1\nline 2')).toBe(true);
  });

  it('region patches', () => {
    expect(regionText('panel', false).title).toBe('This panel came unglued.');
    expect(regionText('viewport', false).text).toMatch(/Your card is safe/);
    expect(regionText('dialog', true).text).toMatch(/came unglued again/);
  });
});

describe('log viewer model', () => {
  const lines = [
    '===== session s-1 started 2026-12-18 21:40:00 · build x =====',
    '2026-12-18 21:40:01.000  INFO   s-1  app  started',
    '2026-12-18 21:41:00.500  WARNING  s-1  gl  WebGL context lost',
    '2026-12-18 21:42:03.123  ERROR  s-1  render  The app crashed: TypeError: boom  {"a":1}',
    '    at x (x.js:1:1)',
    '2026-12-18 21:42:04.000  DEBUG  s-1  perf  memory',
  ];
  const recs = parseLogLines(lines);

  it('splits a line into columns (the raw line stays for copying)', () => {
    expect(splitHead(recs[3].head)).toEqual({ time: '21:42:03.123', stamp: '2026-12-18 21:42:03.123', level: 'ERROR', source: 'render', msg: 'The app crashed: TypeError: boom  {"a":1}' });
    expect(splitHead(recs[2].head)?.level).toBe('WARN');
    expect(splitHead('not a log line')).toBeNull();
  });

  it('counts, classes, last error', () => {
    const c = countRecords(recs);
    expect(c).toEqual({ lines: 5, errors: 1, warnings: 1 });
    expect(countsText(c)).toBe('5 lines · 1 error · 1 warning');
    expect(countsText({ lines: 5000, errors: 0, warnings: 2 })).toBe('5,000 lines · 2 warnings');
    expect(lastErrorIndex(recs)).toBe(3);
    expect(lastErrorIndex(recs.slice(0, 2))).toBe(-1);
    expect(levelClass('CRITICAL')).toBe('is-error');
    expect(levelClass('HEADER')).toBe('is-header');
    expect(rawLineClass('Traceback (most recent call last):')).toBe('is-error');
    expect(rawLineClass('2026-12-18 21:00:00,000 WARNING x')).toBe('is-warn');
    expect(rawLineClass('===== crash.log (last 3 lines) =====')).toBe('is-header');
  });

  it('draws at most the last N lines', () => {
    const many = Array.from({ length: 5000 }, (_, i) => i);
    const v = visibleSlice(many, 2000);
    expect(v.shown.length).toBe(2000);
    expect(v.hidden).toBe(3000);
    expect(v.shown[0]).toBe(3000);
    expect(visibleSlice([1, 2], 2000)).toEqual({ shown: [1, 2], hidden: 0 });
  });

  it('session labels', () => {
    const s = { id: 's-2', startedAt: T(21, 30), state: 'closed' as const };
    expect(sessionLabel(s, 's-2', null, NOW)).toBe('This session');
    expect(sessionLabel(s, 's-9', 's-2', NOW)).toBe('Last session (closed unexpectedly)');
    expect(sessionLabel(s, 's-9', null, NOW)).toBe('Started 21:30 (closed normally)');
    expect(sessionLabel({ ...s, state: 'crashed' }, 's-9', null, NOW)).toBe('Started 21:30 (closed unexpectedly)');
  });
});

describe('crash screen paper', () => {
  it('torn outline: deterministic, every point inside the box', () => {
    const a = tornClipPath(7, { steps: 10, amp: 6 });
    expect(a).toBe(tornClipPath(7, { steps: 10, amp: 6 }));
    expect(a).not.toBe(tornClipPath(8, { steps: 10, amp: 6 }));
    const pts = a.replace(/^polygon\(|\)$/g, '').split(', ');
    expect(pts.length).toBe(40);
    for (const p of pts) {
      // px insets are within [0, amp]; percentages within [0, 100]
      for (const m of p.matchAll(/(-?\d+(?:\.\d+)?)px/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(0), expect(Number(m[1])).toBeLessThanOrEqual(6);
      for (const m of p.matchAll(/(-?\d+(?:\.\d+)?)%/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(0), expect(Number(m[1])).toBeLessThanOrEqual(100);
    }
  });

  it('rng is in [0, 1) and chip outlines are stable', () => {
    const r = rng(1);
    for (let i = 0; i < 1000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    expect(chipClip(3)).toBe(chipClip(3));
    expect(chipClip(3)).toMatch(/^polygon\(/);
  });
});
