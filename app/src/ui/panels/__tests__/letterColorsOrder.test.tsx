/**
 * Letter colours in impact order: the letter chips (preview
 * and per-letter editing), then the palette (presets, then its colours and Add), then how letters get their colour,
 * then the one-off actions (Shuffle, One colour…, Clear).
 */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k) },
    configurable: true,
    writable: true,
  });
});
vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: {} }));

import { createProject, createTextLayer } from '../../../model/factory';
import { LetterColors } from '../LetterColors';
import { LevelOverride } from '../../level/useInterfaceLevel';

describe('LetterColors order (P35)', () => {
  it('letters, presets, palette, "How letters get their colour", Shuffle', () => {
    const p = createProject();
    const layer = createTextLayer(p, 'MERRY');
    const h = renderToStaticMarkup(<LevelOverride level="all"><LetterColors project={p} layer={layer} /></LevelOverride>);
    const pos = [
      h.indexOf('aria-label="Colour of each letter"'),
      h.indexOf('>Palette<'),
      h.indexOf('class="pp-presets"'),
      h.indexOf('class="pp-palette"'),
      h.indexOf('>How letters get their colour<'),
      h.indexOf('>Shuffle<'),
      h.indexOf('>One colour…<'),
      h.indexOf('>Clear<'),
    ];
    expect(pos.every((x) => x >= 0)).toBe(true);
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
  });

  it('the palette × buttons are named', () => {
    const p = createProject();
    const layer = { ...createTextLayer(p, 'NOEL'), palette: ['#b3202a', '#1f6b3a'] };
    const h = renderToStaticMarkup(<LevelOverride level="all"><LetterColors project={p} layer={layer} /></LevelOverride>);
    expect(h).toContain('aria-label="Remove palette colour 1"');
  });
});
