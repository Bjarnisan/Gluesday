import { describe, expect, it } from 'vitest';
import { choose, readCast, suggest, type Item, type Ring } from '../cast';

const rect = (x: number, y: number, w: number, h: number): Ring[] => [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]];
let z = 0;
const item = (layerId: string, kind: Item['kind'], name: string, rings: Ring[], more: Partial<Item> = {}): Item => ({ layerId, kind, name, rings, z: z++, ...more });
const card = [
  item('house', 'shape', 'House', rect(5, 60, 50, 50)),
  item('dog', 'image', 'Dog', rect(40, 50, 50, 100)),
  item('eyes', 'craft', 'Googly eyes', rect(55, 60, 20, 8), { craft: 'eyes' }),
  item('button', 'craft', 'Button', rect(60, 100, 8, 8), { craft: 'button' }),
  item('tape', 'tape', 'Tape', rect(30, 140, 30, 12)),
  item('walltape', 'tape', 'Tape', rect(100, 5, 20, 8)),
  item('hat', 'shape', 'Triangle', rect(55, 52, 18, 14)),
  item('g1', 'shape', 'Tree', rect(95, 70, 25, 60), { group: 'grp' }),
  item('g2', 'shape', 'Bauble', rect(100, 90, 6, 6), { group: 'grp' }),
  item('note', 'text', 'love', rect(58, 120, 20, 8), { written: true }),
  item('words', 'text', 'HELLO', rect(10, 165, 100, 12)),
];

describe('who is on the card', () => {
  const read = readCast(card, 127, 178);
  const of = (id: string) => read.units.find((u) => u.layerIds.includes(id));
  it('keeps what is stuck on a figure with it', () => {
    expect(of('dog')!.layerIds.sort()).toEqual(['button', 'dog', 'eyes', 'hat', 'note', 'tape']);
    expect(read.painted).toContain('walltape');
  });
  it('plays a group as one', () => {
    expect(of('g1')).toBe(of('g2'));
  });
  it('suggests a hero, and takes the person at their word', () => {
    const cast = suggest(read.units);
    expect(cast[of('dog')!.id]).toBe('hero');
    expect(cast[of('house')!.id]).toBe('scenery');
    const mine = suggest(read.units, { v: 1, cast: { [of('house')!.id]: 'hero' } });
    expect(mine[of('house')!.id]).toBe('hero');
    expect(mine[of('dog')!.id]).toBe('actor');
    expect(choose(mine, of('dog')!.id, 'hero')[of('house')!.id]).toBe('actor');
  });
});
