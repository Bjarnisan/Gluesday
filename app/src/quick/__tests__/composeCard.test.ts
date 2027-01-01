import { describe, expect, it, vi } from 'vitest';
import type { LevelId } from '../../model/compositionRecipes';
import { extent, overlapArea } from '../../model/compose';
import { STOCK } from '../../model/occasions';
import { loadFace, setFontBytesLoader } from '../../fonts/fontFiles';
import { ttBox } from '../../fonts/printFonts';
import { colourContrast } from '../../model/styles';
import { CARD_SHAPE_KINDS } from '../../model/cardShapes';
import type { AssetMeta, ImageLayer, ShapeLayer, TextLayer } from '../../model/types';
import { composeCard, cropFor, measureLettering, pickRecipe, type QuickProject } from '../composeCard';
import { measurePuffy, puffyWidth } from '../letterWidths';
import { motifRing } from '../motifs';
import { splitWords } from '../noteText';
import { QUICK_THEMES, themeById, tilesFor } from '../themes';

// Hundreds of cards are laid out here on the same few shapes, and where a layout fits on a shape goes by the shape and the card alone.
vi.mock('../onShape', async (orig) => {
  const real = await orig<typeof import('../onShape')>(), { keptAnswers } = await import('../../util/__tests__/keptAnswers');
  return { ...real, fitOn: keptAnswers(real.fitOn) };
});

const LEVELS: LevelId[] = ['daycare', 'kindergarten', 'weekend', 'master', 'god'];
const IDS = QUICK_THEMES.map((t) => t.occasion.id);
const photo = { id: 'a1', kind: 'source', name: 'dog.jpg', mime: 'image/jpeg', width: 1200, height: 1600, hash: 'h', bytes: 1 } as unknown as AssetMeta;
const texts = (p: QuickProject): TextLayer[] => p.layers.filter((l): l is TextLayer => l.kind === 'text');
const letters = (p: QuickProject): string => texts(p).map((l) => l.text).join('').replace(/\s/g, '').toUpperCase();

describe('themes', () => {
  it('has eleven tiles, each with shapes that exist and greetings in both languages', () => {
    expect(QUICK_THEMES).toHaveLength(11);
    expect(new Set(IDS).size).toBe(11);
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
    expect(tilesFor(new Date(2026, 5, 1)).themes).toHaveLength(11);
    expect(tilesFor(new Date(2027, 4, 17)).soon).toBe('may-17');
    expect(tilesFor(new Date(2027, 4, 18)).soon).toBeNull();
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
        expect(letters(p), where).toBe(p.quick.greeting.replace(/\s/g, '').toUpperCase());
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

  it.each(CARD_SHAPE_KINDS)('%s: on a card with a shape the letters keep off the colour of what lies under them, as on a rectangle', (kind) => {
    for (const theme of IDS) for (const skill of LEVELS) for (const take of [0, 1, 2]) {
      const p = composeCard({ theme, skill, take, edge: { shape: { v: 1, kind } } }), where = `${theme} ${skill} ${take} ${p.quick.recipe}`;
      const strips = p.layers.filter((l): l is ShapeLayer => l.name === 'Paper strip' && l.kind === 'shape');
      for (const l of texts(p)) {
        const on = strips.find((s) => Math.abs(s.transform.y - l.transform.y) < s.height / 2 && Math.abs(s.transform.x - l.transform.x) < s.width / 2);
        const under = (on as { fill?: { color?: string } } | undefined)?.fill?.color ?? p.background.color;
        for (const c of l.palette) expect(colourContrast(c, under), `${where} ${c} on ${under}`).toBeGreaterThanOrEqual(2.9);
      }
    }
  });

  it('uses capitals from Weekend crafter up, also for Norwegian letters', () => {
    expect(letters(composeCard({ theme: 'thinking-of-you', skill: 'master', lang: 'nb' }))).toBe('TENKERPÅDEG');
    expect(texts(composeCard({ theme: 'birthday', skill: 'god', words: 'Kjære Åse' })).map((l) => l.text).join(' ')).toMatch(/KJÆRE\s+ÅSE/);
    expect(texts(composeCard({ theme: 'birthday', skill: 'kindergarten', words: 'Hei du' })).some((l) => /ei/.test(l.text))).toBe(true);
  });

  it('uses a shorter greeting when the long one would be too small, but never changes typed words', () => {
    for (const skill of ['weekend', 'master', 'god'] as const) for (const take of [0, 1, 2, 3]) {
      const p = composeCard({ theme: 'congratulations', skill, take });
      const least = Math.min(...texts(p).map((l) => l.sizeMm));
      if (p.quick.greeting === 'Congratulations') expect(least).toBeGreaterThanOrEqual(10);
      else expect(p.quick.greeting).toBe('Congrats');
    }
    expect(composeCard({ theme: 'congratulations', skill: 'weekend' }).quick.greeting).toBe('Congrats');
    expect(letters(composeCard({ theme: 'congratulations', skill: 'weekend', words: 'Congratulations' }))).toBe('CONGRATULATIONS');
  });

  it('keeps the words free and everything on the card at Kindergarten', () => {
    const MM = 300 / 25.4;
    for (const theme of IDS) for (const take of [0, 1, 2, 3, 4]) {
      const p = composeCard({ theme, skill: 'kindergarten', take });
      const room = (x: number, y: number, w: number, h: number, a: number): number[] => {
        const W = Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a)), H = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a));
        return [x - W / 2, y - H / 2, x + W / 2, y + H / 2];
      };
      const words = texts(p).map((l) => { const m = measureLettering(p, l); return room(l.transform.x, l.transform.y, m.w, m.h, l.transform.rotation); });
      for (const l of p.layers) {
        if (l.kind !== 'shape' || /^(Ground|Paper strip)$/.test(l.name)) continue;
        const b = room(l.transform.x, l.transform.y, l.width, l.height, l.transform.rotation), where = `${theme} ${take} ${p.quick.recipe} ${l.name}`;
        expect(Math.min(b[0], b[1], p.canvas.widthPx - b[2], p.canvas.heightPx - b[3]), where).toBeGreaterThan(MM);
        for (const t of words) expect(Math.min(b[2], t[2]) - Math.max(b[0], t[0]) > 0 && Math.min(b[3], t[3]) - Math.max(b[1], t[1]) > 0, where).toBe(false);
      }
    }
  });

  it('knows how wide the raised letters are without loading the font', async () => {
    const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync(p: string): Uint8Array };
    setFontBytesLoader(async () => {
      const b = fs.readFileSync('node_modules/@fontsource/luckiest-guy/files/luckiest-guy-latin-400-normal.woff');
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    });
    await loadFace('luckiest-guy');
    for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZÆØÅÖÄÜÉ0123456789.,!?&-:') expect(puffyWidth(ch), ch).toBeCloseTo(ttBox('luckiest-guy', ch, 1, 0.07)!.advance, 1);
    expect(measurePuffy('A\nMW', 0, 1.3).w).toBeCloseTo(1.14 + 1.31 + 0.12 + 0.34, 2);
    expect(measurePuffy('', 0, 1.3)).toEqual({ w: 0, h: 0 });
  });

  it('a new baby gets a shorter greeting at Daycare, and only there', () => {
    expect(composeCard({ theme: 'new-baby', skill: 'daycare' }).quick.greeting).toBe('Hello baby');
    expect(composeCard({ theme: 'new-baby', skill: 'daycare', lang: 'nb' }).quick.greeting).toBe('Hei baby');
    expect(composeCard({ theme: 'new-baby', skill: 'kindergarten' }).quick.greeting).toBe('Hello little one');
    expect(letters(composeCard({ theme: 'new-baby', skill: 'daycare', words: 'Hello little one' }))).toBe('HELLOLITTLEONE');
  });

  it('a Norwegian flag is always red, white and blue, at every size and on every card', () => {
    for (const skill of LEVELS) for (const take of [0, 1, 2, 3, 4]) {
      const p = composeCard({ theme: 'may-17', skill, take });
      const flags = p.quick.parts.filter((x) => x.shape === 'flag');
      if (take === 0) expect(flags.length, skill).toBeGreaterThan(0);
      for (const f of flags) {
        const fills = p.layers.filter((l) => f.ids.includes(l.id)).map((l) => (l.kind === 'shape' && (l.fill as { color?: string }).color) || '');
        const wanted = [STOCK.red, STOCK.white, STOCK.white, STOCK.navy, STOCK.navy, STOCK.brown];
        expect(fills.slice(-6), `${skill} ${take}`).toEqual(wanted);
      }
      expect(p.background.color).not.toBe(STOCK.red);
    }
  });

  it('nothing lies on a flag or grows from its pole, from Weekend crafter up', () => {
    const mm = 300 / 25.4;
    for (const skill of ['weekend', 'master', 'god'] as const) for (const lang of ['en', 'nb'] as const) for (let take = 0; take < 6; take++) {
      const p = composeCard({ theme: 'may-17', skill, take, lang });
      const rooms = p.quick.parts.filter((x) => /^(hero|small)/.test(x.role)).map((x) => {
        const b = p.layers.filter((l) => x.ids.includes(l.id)).flatMap((l) => (l.kind === 'shape' ? [extent({ ...l.transform, w: l.width, h: l.height, rot: l.transform.rotation })] : []));
        return { x, x0: Math.min(...b.map((r) => r.x - r.w / 2)), x1: Math.max(...b.map((r) => r.x + r.w / 2)), y0: Math.min(...b.map((r) => r.y - r.h / 2)), y1: Math.max(...b.map((r) => r.y + r.h / 2)) };
      });
      rooms.forEach((a, i) => rooms.slice(i + 1).forEach((b) => {
        // a small flag may lie over the edge of the rosette
        if (a.x.shape !== 'flag' && (b.x.shape !== 'flag' || a.x.role === 'hero')) return;
        const apart = Math.max(b.x0 - a.x1, a.x0 - b.x1, b.y0 - a.y1, a.y0 - b.y1) / mm;
        expect(apart, `${skill} ${lang} ${take} ${p.quick.recipe} ${a.x.role} ${b.x.role}`).toBeGreaterThan(0.5);
      }));
    }
  });

  it('prints a long text on a note under the card, and loses no word', () => {
    const long = 'Dear Grandma, thank you so much for the lovely mittens you knitted for me. They are warm and exactly the right size, and I wear them every single day on the way to school. I hope we see you at Easter! Love from Bjørg and Åse';
    for (const theme of IDS) for (const skill of LEVELS) for (const words of [long, `Hurra!\n${long.slice(0, 200)}`, 'x'.repeat(300), 'a\n'.repeat(150)]) {
      const p = composeCard({ theme, skill, words }), note = p.quick.note!, where = `${theme} ${skill} ${words.slice(0, 12)}`;
      expect(note, where).toBeDefined();
      const all = (texts(p).map((l) => l.text).join('') + note.lines.join('')).replace(/\s/g, '').toUpperCase();
      expect(all, where).toBe(words.replace(/\s/g, '').toUpperCase());
      const l = p.layers.find((x): x is ImageLayer => x.kind === 'image')!, mm = 300 / 25.4;
      expect(l.crop.w * l.sourceScale / mm).toBeCloseTo(note.w, 0);
      expect(note.w, where).toBeLessThanOrEqual(p.canvas.widthPx / mm - 20);
      expect(l.transform.y / mm + note.h / 2, where).toBeLessThan(p.canvas.heightPx / mm - 2);
      expect(p.assets[note.asset]).toMatchObject({ width: l.crop.w, height: l.crop.h });
      if (skill !== 'daycare') for (const t of texts(p)) expect(t.transform.y + measureLettering(p, t).h / 2, where).toBeLessThan(l.transform.y - (note.h / 2 - 3) * mm);
    }
    expect(composeCard({ theme: 'birthday', skill: 'weekend', words: 'Happy birthday Ella' }).quick.note).toBeUndefined();
  });

  it('cuts out the first line or sentence', () => {
    expect(splitWords('Happy birthday!\nMay your day be good')).toEqual({ head: 'Happy birthday!', rest: 'May your day be good' });
    expect(splitWords('Hurra for 17. mai i dag! Vi feirer')).toEqual({ head: 'Hurra for 17. mai i dag!', rest: 'Vi feirer' });
    expect(splitWords('Kjære mormor, tusen takk for')).toEqual({ head: 'Kjære mormor,', rest: 'tusen takk for' });
    expect(splitWords('no stop in here at all')).toEqual({ head: '', rest: 'no stop in here at all' });
  });

  it('gives a small photo a smaller place, never a larger one', () => {
    const wide = (w: number, h: number, whole: boolean): number => {
      const asset = { ...photo, width: w, height: h }, mask = { ...asset, id: 'm1', kind: 'mask' } as AssetMeta;
      const p = composeCard({ theme: 'birthday', skill: 'weekend', photos: [{ asset, ...(whole ? {} : { cutout: { mask, box: { x: 0, y: 0, w, h } } }) }] });
      const l = p.layers.find((x): x is ImageLayer => x.kind === 'image')!;
      return l.crop.w * l.sourceScale;
    };
    for (const whole of [true, false]) {
      expect(wide(120, 160, whole) / wide(1200, 1600, whole)).toBeCloseTo(0.75, 1);
      expect(wide(900, 1200, whole)).toBeCloseTo(wide(1200, 1600, whole), 0);
    }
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
    const print = composeCard({ theme: 'birthday', skill: 'weekend', photos: [{ asset: photo }] });
    expect(print.layers.filter((l) => l.kind === 'image')).toHaveLength(1);
    expect(print.layers.some((l) => l.name === 'Mat')).toBe(true);
    expect(print.assets.a1).toBe(photo);
    const mask = { ...photo, id: 'm1', kind: 'mask' } as AssetMeta;
    const cut = composeCard({ theme: 'birthday', skill: 'weekend', photos: [{ asset: photo, cutout: { mask, box: { x: 100, y: 200, w: 600, h: 1300 } } }] });
    const l = cut.layers.find((x): x is ImageLayer => x.kind === 'image')!;
    expect(l.maskAssetId).toBe('m1');
    expect(cut.layers.some((x) => x.name === 'Mat')).toBe(false);
    expect(cut.assets.m1).toBe(mask);
    // the skilled cut inside the edge: no rim of the background
    for (const skill of ['master', 'god'] as const) {
      const q = composeCard({ theme: 'birthday', skill, photos: [{ asset: photo, cutout: { mask, box: { x: 100, y: 200, w: 600, h: 1300 } } }] });
      expect(q.layers.find((x) => x.kind === 'image')!.look?.cut?.marginMm).toBeLessThan(0);
    }
  });

  it('lays two or three photos on one card at every level: all whole, apart, and off the words', () => {
    const mm = 300 / 25.4;
    const some = (n: number, kinds: string): { asset: AssetMeta; cutout?: { mask: AssetMeta; box: { x: number; y: number; w: number; h: number } } }[] => [[1200, 1600], [1600, 1200], [900, 1600], [800, 800]].slice(0, n).map(([width, height], i) => {
      const asset = { ...photo, id: `p${i}`, width, height } as AssetMeta;
      return kinds === 'cut' || (kinds === 'mixed' && i % 2) ? { asset, cutout: { mask: { ...asset, id: `m${i}`, kind: 'mask' } as AssetMeta, box: { x: 0, y: 0, w: width * 0.6, h: height * 0.9 } } } : { asset };
    });
    const long = 'Dear Grandma, thank you so much for the lovely mittens you knitted for me. They are warm and exactly the right size, and I wear them every single day.';
    for (const theme of ['birthday', 'may-17', 'wedding']) for (const skill of LEVELS) for (const n of [2, 3]) for (const kinds of ['whole', 'cut', 'mixed']) for (const [take, words] of [[0, undefined], [1, undefined], [0, long], [0, '']] as const) {
      const p = composeCard({ theme, skill, take, words, photos: some(n, kinds) }), where = `${theme} ${skill} ${n} ${kinds} ${take} ${p.quick.recipe} ${words?.slice(0, 4)}`;
      expect(p.quick.parts.filter((x) => x.role.startsWith('photo')).map((x) => x.role), where).toEqual(['photo', 'photo1', 'photo2'].slice(0, n));
      expect(p.quick.photos, where).toHaveLength(n);
      const own = p.layers.filter((l): l is ImageLayer => l.kind === 'image' && l.name === 'Photo');
      expect(own.map((l) => l.sourceAssetId), where).toEqual(['p0', 'p1', 'p2'].slice(0, n));
      // with the mats under them
      const rooms = own.map((l) => {
        const mat = p.layers.find((m) => m.name === 'Mat' && m.kind === 'shape' && p.quick.parts.some((x) => x.ids.includes(m.id) && x.ids.includes(l.id)));
        return mat?.kind === 'shape' ? extent({ x: mat.transform.x / mm, y: mat.transform.y / mm, w: mat.width / mm, h: mat.height / mm, rot: mat.transform.rotation }) : extent({ x: l.transform.x / mm, y: l.transform.y / mm, w: (l.crop.w * l.sourceScale) / mm, h: (l.crop.h * l.sourceScale) / mm, rot: l.transform.rotation });
      });
      rooms.forEach((r, i) => {
        expect(Math.max(r.w, r.h), where).toBeGreaterThan(skill === 'daycare' ? 20 : 24); // a child's cut-out has a wide rim besides
        expect(Math.min(r.x - r.w / 2, r.y - r.h / 2, p.canvas.widthPx / mm - r.x - r.w / 2, p.canvas.heightPx / mm - r.y - r.h / 2), where).toBeGreaterThan(skill === 'daycare' ? -3 : 1);
        for (const q of rooms.slice(i + 1)) expect(overlapArea(r, q) / Math.min(r.w * r.h, q.w * q.h), where).toBeLessThan(skill === 'daycare' ? 0.3 : skill === 'kindergarten' ? 0.12 : 0.01);
        if (skill !== 'daycare') for (const t of texts(p)) { const m = measureLettering(p, t); expect(overlapArea(r, extent({ x: t.transform.x / mm, y: t.transform.y / mm, w: m.w / mm, h: m.h / mm, rot: t.transform.rotation })), where).toBeLessThan(3); }
      });
    }
    expect(composeCard({ theme: 'birthday', skill: 'weekend', photos: some(4, 'whole') }).quick.photos).toHaveLength(3);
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
