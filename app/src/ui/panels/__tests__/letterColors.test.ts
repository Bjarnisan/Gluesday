import { describe, expect, it } from 'vitest';
import type { TextLayer } from '../../../model/types';
import { createProject, createTextLayer } from '../../../model/factory';
import { LETTER_PRESETS, materializedLetterColors, remapToPalette, shuffledLetterColors, withLetterColor } from '../letterColorOps';
import { fontOverride } from '../layerOps';

const R = '#b3202a';
const G = '#1f6b3a';
const Y = '#e8b23a';

function lettering(text: string, over: Partial<TextLayer> = {}): TextLayer {
  return { ...createTextLayer(createProject(), text), palette: [R, G, Y], colorMode: 'alternate', letterColors: [], ...over };
}

describe('per-letter colours', () => {
  it('colouring one letter keeps every other letter as it was', () => {
    const l = lettering('NOEL NOEL');
    const before = materializedLetterColors(l);
    expect(before).toEqual([R, G, Y, R, null, G, Y, R, G]);
    const after = withLetterColor(l, [2], '#ffffff');
    expect(after).toEqual([R, G, '#ffffff', R, null, G, Y, R, G]);
  });

  it('ignores stale per-letter picks outside per-letter mode (as the renderer does)', () => {
    const l = lettering('NOEL', { colorMode: 'single', letterColors: ['#000000', '#000000', '#000000', '#000000'] });
    expect(materializedLetterColors(l)).toEqual([R, R, R, R]);
    expect(withLetterColor(l, [0], G)).toEqual([G, R, R, R]);
  });

  it('per-letter mode shows the picks and falls back to the palette cycle', () => {
    const l = lettering('JOY', { colorMode: 'custom', letterColors: [null, '#ffffff'] });
    expect(materializedLetterColors(l)).toEqual([R, '#ffffff', Y]);
  });

  it('palette swaps carry letters by slot; hand-picked colours stay', () => {
    expect(remapToPalette([R, G, '#ffffff', null], [R, G, Y], ['#111111', '#222222'])).toEqual(['#111111', '#222222', '#ffffff', null]);
    expect(remapToPalette([R.toUpperCase()], [R], [G])).toEqual([G]);
  });

  it('shuffle never repeats a colour on neighbouring letters and skips spaces', () => {
    for (let seed = 1; seed < 40; seed++) {
      const out = shuffledLetterColors('MERRY CHRISTMAS', [R, G, Y], seed);
      expect(out[5]).toBeNull();
      for (let i = 1; i < out.length; i++) if (out[i] && out[i - 1]) expect(out[i]).not.toBe(out[i - 1]);
    }
    expect(shuffledLetterColors('AB', [R], 3)).toEqual([R, R]);
  });

  it('the palette names are not skill level names; the stored ids stay', () => {
    const levels = ['Daycare', 'Kindergarten', 'Weekend crafter', 'Master paper artist', 'God-like'];
    for (const p of LETTER_PRESETS) expect(levels, p.name).not.toContain(p.name);
    expect(LETTER_PRESETS.find((p) => p.id === 'kids')?.name).toBe('Crayon box');
  });
});

describe('picking a font only writes overrides that change something', () => {
  it('drops a suggestion the style already gives', () => expect(fontOverride(undefined, undefined, 'scissors', 'scissors')).toBeUndefined());
  it('writes a suggestion that differs from the style', () => expect(fontOverride(undefined, undefined, 'scissors', 'knife')).toBe('scissors'));
  it("replaces the previous font's suggestion", () => {
    expect(fontOverride('scissors', 'scissors', 'deckle', 'knife')).toBe('deckle');
    expect(fontOverride('scissors', 'scissors', undefined, 'knife')).toBeUndefined();
  });
  it('keeps a tool the user picked by hand', () => expect(fontOverride('torn', 'scissors', 'deckle', 'knife')).toBe('torn'));
});
