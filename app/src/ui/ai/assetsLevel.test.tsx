/**
 * The Assets tab at Simple and All settings (ledger UI-86): every control of the tab is basic, so the two levels render the
 * same controls (nothing is hidden and no chip is drawn); each row is declared, so a later control must pick a level.
 */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('./useAiStatus', () => ({ useAiStatus: () => ({ state: 'online', message: 'ready' }) }));
vi.mock('./actions', () => ({ openCuttingMat: () => {}, openGenerate: () => {} }));

import { LevelOverride } from '../level/useInterfaceLevel';
import { AssetsPanel } from './AssetsPanel';

const at = (level: 'simple' | 'all') => renderToStaticMarkup(<LevelOverride level={level}><AssetsPanel /></LevelOverride>);

describe('Assets tab (UI-86)', () => {
  it('Import, AI picture and the AI status are shown at both levels, as declared basic settings', () => {
    for (const level of ['simple', 'all'] as const) {
      const h = at(level);
      expect(h).toContain('>Import<');
      expect(h).toContain('>AI picture<');
      expect(h).toContain('AI ready');
      expect((h.match(/data-level="simple"/g) ?? []).length).toBeGreaterThanOrEqual(3);
      expect(h).not.toMatch(/\d+ more settings?/);
      expect(h).not.toContain('lv-footnote');
    }
  });

  it('the markup is the same at both levels (nothing is hidden)', () => {
    expect(at('simple')).toBe(at('all'));
  });
});
