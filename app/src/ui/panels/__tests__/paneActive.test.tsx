import { describe, expect, it } from 'vitest';
import rightSrc from '../RightPanel.tsx?raw';
import histSrc from '../HistoryPanel.tsx?raw';
import emptySrc from '../../viewport/EmptyState.tsx?raw';
import vpSrc from '../../viewport/Viewport.tsx?raw';
import { guardSelector } from '../paneActive';

describe('pane active guard', () => {
  it('active: follows the store; hidden: returns the last value without selecting', () => {
    let calls = 0;
    let on = true;
    const last = { has: false, v: undefined as number[] | undefined };
    const sel = guardSelector((s: { a: number[] }) => (calls++, s.a), () => on, last);
    const a1 = [1];
    expect(sel({ a: a1 })).toBe(a1);
    on = false;
    expect(sel({ a: [2] })).toBe(a1);
    expect(calls).toBe(1);
    on = true;
    const a3 = [3];
    expect(sel({ a: a3 })).toBe(a3);
  });
  it('hidden from the first render still reads once', () => {
    const last = { has: false, v: undefined as number | undefined };
    const sel = guardSelector((s: { n: number }) => s.n, () => false, last);
    expect(sel({ n: 7 })).toBe(7);
    expect(sel({ n: 8 })).toBe(7);
  });
  it('wiring: RightPanel provides the context, HistoryPanel subscribes through it', () => {
    const rp = rightSrc;
    const hp = histSrc;
    expect(rp).toMatch(/PaneActiveContext\.Provider value=\{id === tab\}/);
    expect(hp).toMatch(/usePaneStore\(\(s\) => s\.past\)/);
    expect(hp).toMatch(/usePaneStore\(\(s\) => s\.project\)/);
  });
  it('wiring: the closed panes are made once the card is whole, one that is opened before that at once', () => {
    expect(rightSrc).toMatch(/if \(s\.warming \|\| s\.building\) return;/);
    expect(rightSrc).toMatch(/if \(s\.finishing\) rest \|\|= window\.setTimeout\(begin, WARM_AFTER_PIECES_MS\);\s+else begin\(\);/);
    expect(rightSrc).toMatch(/mounted\.has\(id\) \|\| id === tab \?/);
  });
  it('wiring: and none while a card that was asked for is on its way (project/onItsWay.ts)', () => {
    expect(rightSrc).toMatch(/if \(onItsWay\(\)\) return void \(late = window\.setTimeout\(schedule, 50\)\);/);
    expect(rightSrc.match(/window\.clearTimeout\(late\)/g)).toHaveLength(1);
  });
  it('demo chunk is loaded lazily by both call sites', () => {
    for (const src of [emptySrc, vpSrc]) {
      expect(src).not.toMatch(/import \{[^}]*loadDemoProject[^}]*\} from/);
      expect(src).toMatch(/import\('\.\.\/panels\/demo'\)/);
    }
  });
});

