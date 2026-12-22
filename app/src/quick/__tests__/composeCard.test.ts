import { describe, expect, it } from 'vitest';
import type { LevelId } from '../../model/compositionRecipes';
import { STOCK } from '../../model/occasions';
import { colourContrast } from '../../model/styles';
import type { AssetMeta, ImageLayer, TextLayer } from '../../model/types';
import { composeCard, cropFor, measureLettering, pickRecipe, type QuickProject } from '../composeCard';
import { motifRing } from '../motifs';
import { QUICK_THEMES, themeById, tilesFor } from '../themes';

const LEVELS: LevelId[] = ['daycare', 'kindergarten', 'weekend', 'master', 'god'];
const IDS = QUICK_THEMES.map((t) => t.occasion.id);
const photo = { id: 'a1', kind: 'source', name: 'dog.jpg', mime: 'image/jpeg', width: 1200, height: 1600, hash: 'h', bytes: 1 } as unknown as AssetMeta;
const texts = (p: QuickProject): TextLayer[] => p.layers.filter((l): l is TextLayer => l.kind === 'text');
const letters = (p: QuickProject): string => texts(p).map((l) => l.text).join('').replace(/\s/g, '').toUpperCase();

describe('themes', () => {
  it('has ten tiles, each with shapes that exist and greetings in both languages', () => {
    expect(QUICK_THEMES).toHaveLength(10);
    expect(new Set(IDS).size).toBe(10);
    for (const t of QUICK_THEMES) {
      expect(t.occasion.en).toHaveLength(3);
      expect(t.occasion.nb).toHaveLength(3);
      for (const m of [...t.heroes, ...t.small]) if (!m.startsWith('app:')) expect(motifRing(m)?.length, m).toBeGreaterThan(5);
    }
  });

  it('puts the occasion that fits the date first', () => {
    expect(tilesFor(new Date(2026, 11, 22)).soon).toBe('christmas');
    expect(tilesFor(new Date(2026, 11, 25)).soon).toBeNull();
    expect(tilesFor(new Date(2026, 5, 1)).themes[0].occasion.id).toBe('birthday');
    expect(tilesFor(new Date(2026, 5, 1)).themes).toHaveLength(10);
  });

  it('keeps thinking of you sober at every level', () => {
    for (const skill of LEVELS) {
      const p = composeCard({ theme: 'thinking-of-you', skill });
      for (const l of p.layers) {
        expect(['foil', 'glitter']).not.toContain(l.look?.paper?.type);
        expect(l.name).not.toMatch(/star|balloon/i);
      }
    }
  });
});

describe('composeCard', () => {
  it('is pure: the same input gives the same project, another take another one', () => {
    const a = composeCard({ theme: 'birthday', skill: 'weekend' });
    expect(composeCard({ theme: 'birthday', skill: 'weekend' })).toEqual(a);
    const b = composeCard({ theme: 'birthday', skill: 'weekend', take: 1 });
    expect(b.quick.recipe).not.toBe(a.quick.recipe);
    expect(b.quick.set).not.toBe(a.quick.set);
  });

  it.each(IDS)('%s: every level and three takes keep all the letters, readable and on the card', (theme) => {
    for (const skill of LEVELS) {
      for (const take of [0, 1, 2]) {
        const p = composeCard({ theme, skill, take });
        const where = `${theme} ${skill} ${take} ${p.quick.recipe}`;
        expect(letters(p), where).toBe(themeById(theme).occasion.en[0].replace(/\s/g, '').toUpperCase());
        expect(new Set(p.layers.map((l) => l.id)).size, where).toBe(p.layers.length);
        const strips = p.layers.filter((l) => l.name === 'Paper strip');
        for (const l of texts(p)) {
          const { w, h } = measureLettering(p, l);
          expect(l.transform.x - w / 2, where).toBeGreaterThan(-6 * 11.8);
          expect(l.transform.x + w / 2, where).toBeLessThan(p.canvas.widthPx + 6 * 11.8);
          expect(l.transform.y - h / 2, where).toBeGreaterThan(-6 * 11.8);
          expect(l.transform.y + h / 2, where).toBeLessThan(p.canvas.heightPx + 6 * 11.8);
          const on = strips.find((s) => Math.abs(s.transform.y - l.transform.y) < (s as { height?: number }).height! / 2 && Math.abs(s.transform.x - l.transform.x) < (s as { width?: number }).width! / 2);
          const under = (on as { fill?: { color?: string } } | undefined)?.fill?.color ?? p.background.color;
          for (const c of l.palette) expect(colourContrast(c, under), `${where} ${c} on ${under}`).toBeGreaterThanOrEqual(2.9);
          // no zigzag letters
          expect(l.fontId).not.toMatch(/pinked/);
        }
      }
    }
  });

  it('uses capitals from Weekend crafter up, also for Norwegian letters', () => {
    expect(letters(composeCard({ theme: 'thinking-of-you', skill: 'master', lang: 'nb' }))).toBe('TENKERPÅDEG');
    expect(texts(composeCard({ theme: 'birthday', skill: 'god', words: 'Kjære Åse' })).map((l) => l.text).join(' ')).toMatch(/KJÆRE\s+ÅSE/);
    expect(texts(composeCard({ theme: 'birthday', skill: 'kindergarten', words: 'Hei du' })).some((l) => /ei/.test(l.text))).toBe(true);
  });

  it('makes a card without words', () => {
    expect(texts(composeCard({ theme: 'wedding', skill: 'weekend', words: '' }))).toHaveLength(0);
  });

  it('gives a God-like card fine work and a panel that no other level has', () => {
    for (const theme of IDS) {
      const count = (skill: LevelId): number => composeCard({ theme, skill }).layers.length;
      expect(count('god'), theme).toBeGreaterThan(count('weekend') + 5);
      expect(composeCard({ theme, skill: 'god' }).layers.some((l) => l.name === 'Fine line'), theme).toBe(true);
      expect(composeCard({ theme, skill: 'master' }).layers.some((l) => l.name === 'Fine line'), theme).toBe(false);
    }
  });

  it('puts a photo in place of the big shape, whole on a mat or cut out', () => {
    const print = composeCard({ theme: 'birthday', skill: 'weekend', photo: { asset: photo } });
    expect(print.layers.filter((l) => l.kind === 'image')).toHaveLength(1);
    expect(print.layers.some((l) => l.name === 'Mat')).toBe(true);
    expect(print.assets.a1).toBe(photo);
    const mask = { ...photo, id: 'm1', kind: 'mask' } as AssetMeta;
    const cut = composeCard({ theme: 'birthday', skill: 'weekend', photo: { asset: photo, cutout: { mask, box: { x: 100, y: 200, w: 600, h: 1300 } } } });
    const l = cut.layers.find((x): x is ImageLayer => x.kind === 'image')!;
    expect(l.maskAssetId).toBe('m1');
    expect(cut.layers.some((x) => x.name === 'Mat')).toBe(false);
    expect(cut.assets.m1).toBe(mask);
  });

  it('never repeats a layout in a row', () => {
    for (const t of QUICK_THEMES) for (const skill of LEVELS) for (let take = 0; take < 12; take++) {
      expect(pickRecipe(t, skill, null, take).id).not.toBe(pickRecipe(t, skill, null, take + 1).id);
    }
  });

  it('crops a photo by at most a third', () => {
    const c = cropFor({ width: 1600, height: 1000 }, 0.6);
    expect(c.w / 1600).toBeGreaterThan(0.66);
    expect(c.h).toBe(1000);
    expect(c.x + c.w).toBeLessThanOrEqual(1600);
  });

  it('knows the colours it names', () => {
    for (const t of QUICK_THEMES) for (const s of t.occasion.sets) for (const c of [s.card, ...s.letters]) expect(STOCK[c]).toMatch(/^#/);
  });
});
