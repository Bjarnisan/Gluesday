/** Printing on the person's own paper: white card stays bare, a coloured card is printed (bare.ts, choices.ts). */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import { foldCard } from '../../model/pages';
import { blankCard, isWhiteCard, seeThrough, whiten } from '../bare';
import { defaultOptions, planExport } from '../choices';
import { messageCapMm } from '../paperDraw';

const px = (...rgb: number[][]) => new Uint8ClampedArray(rgb.flatMap((c) => [...c, 255]));

describe('whiten', () => {
  it('leaves blank card bare and keeps a shadow as dark as it was beside it', () => {
    const blank = px([232, 231, 228], [232, 231, 228], [232, 231, 228]);
    const pic = px([232, 231, 228], [233, 230, 228], [209, 208, 205]);
    whiten(pic, blank, blank);
    expect([...pic.slice(0, 3)]).toEqual([255, 255, 255]);
    expect([...pic.slice(4, 7)]).toEqual([255, 255, 255]);
    expect(pic[8] / 255).toBeCloseTo(209 / 232, 2);
  });

  it('divides a thing on the card by the light, not by the card’s fibres', () => {
    const [pic, fibre, light] = [px([100, 20, 20]), px([200, 200, 200]), px([230, 230, 230])];
    whiten(pic, fibre, light);
    expect(pic[0]).toBe(Math.round((100 * 255) / 230));
  });
});

it('the blank card has no holes: divided by one that has them, a hole would come out as bare paper with a halo', () => {
  const p = createProject({ dpi: 150 });
  p.pokes = { v: 1, list: [{ x: 50, y: 60, d: 6, t: 'punch', s: 1, n: 3 }] };
  expect(blankCard(p).pokes).toBeUndefined();
  expect(p.pokes.list).toHaveLength(1);
});

it('the blank card is not burnt either, or a burnt rim is divided away in print', () => {
  const p = createProject({ dpi: 150 });
  p.burn = { v: 1 } as unknown as NonNullable<typeof p.burn>;
  expect(blankCard(p).burn).toBeUndefined();
});

it('a hole is where white and black behind the card give different pictures, in the shade of its own edge too', () => {
  const white = new Uint8ClampedArray([200, 200, 200, 255, 255, 255, 255, 255, 40, 40, 40, 255]);
  const black = new Uint8ClampedArray([200, 200, 200, 255, 0, 0, 0, 255, 0, 0, 0, 255]);
  expect([...seeThrough(white, black)].filter((_, i) => i % 4 === 3)).toEqual([0, 255, 255]);
});

describe('which cards are white', () => {
  it('white and ivory are; cream paper, kraft and red are not', () => {
    for (const c of ['#ffffff', '#f6f3ea', '#f8f4ea']) expect(isWhiteCard(c), c).toBe(true);
    for (const c of ['#ecd9b0', '#b48958', '#8c2f2f']) expect(isWhiteCard(c), c).toBe(false);
  });
});

describe('a coloured folded card', () => {
  const card = (color: string) => {
    const p = createProject({ name: 'c' });
    p.background.color = color;
    return p;
  };
  const plan = (p: ReturnType<typeof card>, over: object = {}) => planExport(p, 'home', { ...defaultOptions('home', p), make: 'folded', format: 'pdf', ...over });

  it('prints its colour on the empty back and inside, unless ink is saved', () => {
    const p = card('#8c2f2f');
    expect(plan(p).paper!.others.map((f) => [f.face, f.blank])).toEqual([['back', true], ['insideLeft', true], ['insideRight', true]]);
    expect(Object.values(plan(p).faces!).every((f) => f.layers.length === 0 && f.background.color === '#8c2f2f')).toBe(true);
    expect(plan(p, { saveInk: true }).paper!.others).toEqual([]);
    expect(plan(card('#ffffff')).paper!.others).toEqual([]);
  });

  it('keeps the typed message, and does the same for a card with pages', () => {
    expect(plan(card('#8c2f2f'), { message: 'Hi' }).paper!.message?.text).toBe('Hi');
    expect(plan(foldCard(card('#8c2f2f'), 'side')).paper!.others).toHaveLength(3);
  });
});

describe('the size of a typed message', () => {
  it('goes from 5 mm capitals for a few words to 4 mm for a long letter', () => {
    expect(messageCapMm('Happy New Year')).toBe(5);
    expect(messageCapMm('x'.repeat(130))).toBeCloseTo(4.5, 2);
    expect(messageCapMm('x'.repeat(500))).toBe(4);
  });
});
