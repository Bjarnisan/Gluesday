import { describe, expect, it } from 'vitest';
import { applyStyle, balanceTitle, createProject, createTextLayer, DEFAULT_LETTERING, fitLetteringSize, letteringName, printableCardPaper } from '../factory';

describe('new lettering is sized for the card', () => {
  const p = createProject({ styleId: 'diorama' }); // 5x7 in portrait

  it('default text is two short lines with 10-12 mm caps on a 5x7 card', () => {
    const t = createTextLayer(p);
    expect(t.text).toBe(DEFAULT_LETTERING);
    expect(t.text.split('\n')).toHaveLength(2);
    expect(t.sizeMm).toBeGreaterThanOrEqual(10);
    expect(t.sizeMm).toBeLessThanOrEqual(12);
    expect(t.name).toBe('Merry Christmas');
  });

  it('a 10-letter line fits across the card', () => {
    const t = createTextLayer(p, 'MERRY XMAS');
    expect(t.text).toBe('MERRY XMAS'); // given text is not re-broken unless asked
    expect(t.sizeMm).toBe(10);
    // ~1.08 em per capital: the line stays inside 86% of the card width
    expect(10 * t.sizeMm * 1.08).toBeLessThanOrEqual(127 * 0.86 + 1);
  });

  it('short words do not grow past the cap', () => {
    expect(createTextLayer(p, 'NOEL').sizeMm).toBeLessThanOrEqual(12);
    expect(fitLetteringSize(p, 'JOY')).toBeLessThanOrEqual(12);
  });

  it('long one-line titles are balanced over two lines when asked', () => {
    const long = 'Merry Christmas and a Happy New Year';
    const two = balanceTitle(p, long);
    expect(two.split('\n')).toHaveLength(2);
    const [a, b] = two.split('\n');
    expect(Math.abs(a.length - b.length)).toBeLessThanOrEqual(8);
    expect(fitLetteringSize(p, two)).toBeGreaterThan(fitLetteringSize(p, long));
    const t = createTextLayer(p, long, { balance: true });
    expect(t.text).toBe(two);
    // short titles and text with own line breaks stay as typed
    expect(balanceTitle(p, 'Joy')).toBe('Joy');
    expect(balanceTitle(p, 'Peace\non Earth')).toBe('Peace\non Earth');
  });

  it('bigger cards allow bigger letters', () => {
    const a4 = createProject({ presetId: 'a4-portrait' });
    if (a4.canvas.widthPx > p.canvas.widthPx) expect(fitLetteringSize(a4, 'NOEL')).toBeGreaterThan(fitLetteringSize(p, 'NOEL'));
  });

  it('names lettering after its text', () => {
    expect(letteringName('Peace\non Earth')).toBe('Peace on Earth');
    expect(letteringName('   ')).toBe('Lettering');
    expect(letteringName('A very long greeting that goes on and on').length).toBeLessThanOrEqual(24);
  });
});

describe('a card picture stays printable across style switches', () => {
  it('swaps dark or dyed card for white cardstock only when a picture is printed on it', () => {
    expect(printableCardPaper({ type: 'construction', tint: '#123456', printMode: 'none', halftoneLpi: 85, wrinkle: 0, aging: 0 })).toMatchObject({ type: 'cardstock', tint: null });
    const plain = { type: 'cardstock' as const, tint: '#f4efe2', printMode: 'none' as const, halftoneLpi: 85, wrinkle: 0, aging: 0 };
    expect(printableCardPaper(plain)).toBe(plain);
    const p = createProject({ styleId: 'diorama' });
    p.background.imageAssetId = 'a_pic';
    for (const id of ['silhouette', 'zine', 'kindergarten']) {
      const q = applyStyle(p, id);
      expect(q.background.imageAssetId).toBe('a_pic');
      expect(printableCardPaper(q.background.paper)).toEqual(q.background.paper);
    }
  });
});
