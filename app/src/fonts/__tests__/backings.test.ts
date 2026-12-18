/** The automatic backing paper of lettering: it must stand out from the card (cream on a cream card was invisible). */
import { describe, expect, it } from 'vitest';
import { autoBackingFor, layerBackingColor, pickBackingColor } from '../backings';
import { contrastRatio, type LetterEnv, type PlacedGlyph } from '../common';
import { createProject, createTextLayer } from '../../model/factory';
import type { Project, TextLayer } from '../../model/types';

const CREAM = '#fbf8f1';
const DARK_GREEN = '#23331f';
const KRAFT = '#b78a58';
const CARD_CREAM = '#f4efe2';

describe('pickBackingColor', () => {
  it('red letters on a cream card: dark green, not cream', () => {
    expect(pickBackingColor(['#b3202a', '#b3202a'], CARD_CREAM)).toBe(DARK_GREEN);
  });

  it('light letters on a cream card: dark green', () => {
    expect(pickBackingColor(['#ffffff', '#f4efe2'], CARD_CREAM)).toBe(DARK_GREEN);
  });

  it('black letters on a cream card: kraft (dark green would melt into the letters, cream into the card)', () => {
    expect(pickBackingColor(['#111111'], CARD_CREAM)).toBe(KRAFT);
  });

  it('white letters on a dark card: kraft', () => {
    expect(pickBackingColor(['#ffffff'], '#0b1d3a')).toBe(KRAFT);
    expect(pickBackingColor(['#ffffff'], '#000000')).toBe(KRAFT);
  });

  it('dark letters on a dark card: cream', () => {
    expect(pickBackingColor(['#111111'], '#23331f')).toBe(CREAM);
  });

  it('never the colour of the card, whatever the card is', () => {
    for (const card of [CARD_CREAM, '#ffffff', CREAM, KRAFT, '#b78a58', DARK_GREEN, '#0b1d3a', '#b3202a', '#2a9d3c', '#e8b23a']) {
      for (const letters of [['#b3202a'], ['#ffffff'], ['#111111'], ['#d62828', '#2a9d3c', '#f4d35e']]) {
        const paper = pickBackingColor(letters, card);
        expect(contrastRatio(paper, card), `${paper} on ${card} with ${letters}`).toBeGreaterThan(1.5);
      }
    }
  });

  it('without a card colour only the letters count; without letters only the card; with neither, cream', () => {
    expect(pickBackingColor(['#111111'], null)).toBe(CREAM);
    expect(pickBackingColor(['#ffffff'], null)).toBe(DARK_GREEN);
    expect(pickBackingColor([], CARD_CREAM)).not.toBe(CREAM);
    expect(pickBackingColor([], null)).toBe(CREAM);
  });
});

function setup(cardColor: string, extra: Partial<TextLayer> = {}): { project: Project; layer: TextLayer } {
  const base = createProject({ styleId: 'cutglue' });
  const layer: TextLayer = { ...createTextLayer(base, 'NOEL', { balance: false }), colorMode: 'single', palette: ['#b3202a'], ...extra };
  const project: Project = { ...base, background: { ...base.background, color: cardColor }, layers: [layer] };
  return { project, layer };
}

describe('autoBackingFor', () => {
  it('uses the letter colours on the card and the project\'s card colour', () => {
    expect(autoBackingFor(setup(CARD_CREAM).layer, setup(CARD_CREAM).project)).toBe(DARK_GREEN);
    const dark = setup('#0b1d3a', { palette: ['#ffffff'] });
    expect(autoBackingFor(dark.layer, dark.project)).toBe(KRAFT);
  });

  it('follows the per-letter colours of a custom colouring and ignores spaces', () => {
    const { layer, project } = setup(CARD_CREAM, { text: 'A B', colorMode: 'custom', letterColors: ['#111111', null, '#111111'] });
    expect(autoBackingFor(layer, project)).toBe(KRAFT);
  });

  it('is never the card colour on the default card', () => {
    const base = createProject({ styleId: 'cutglue' });
    const layer = createTextLayer(base, 'NOEL', { balance: false });
    expect(contrastRatio(autoBackingFor(layer, base), base.background.color)).toBeGreaterThan(1.5);
  });
});

describe('layerBackingColor (what the cut backings use)', () => {
  const glyphs = (color: string) => [{ color }, { color }] as unknown as PlacedGlyph[];
  const env = (layer: TextLayer, project: Project) => ({ layer, ctx: { project } }) as unknown as LetterEnv;

  it('picks the same paper the panel shows for the automatic backing', () => {
    const { layer, project } = setup(CARD_CREAM);
    expect(layerBackingColor(glyphs('#b3202a'), env(layer, project))).toBe(autoBackingFor(layer, project));
  });

  it('a colour the user picked stays, whatever the card', () => {
    const { layer, project } = setup(CARD_CREAM, { backingColor: '#123456' });
    expect(layerBackingColor(glyphs('#b3202a'), env(layer, project))).toBe('#123456');
  });

  it('an environment without a card colour (partial test contexts) still gives a paper', () => {
    const { layer } = setup(CARD_CREAM);
    expect(layerBackingColor(glyphs('#111111'), { layer, ctx: { project: { background: {} } } } as unknown as LetterEnv)).toBe(CREAM);
    expect(layerBackingColor(glyphs('#ffffff'), { layer, ctx: {} } as unknown as LetterEnv)).toBe(DARK_GREEN);
  });
});
