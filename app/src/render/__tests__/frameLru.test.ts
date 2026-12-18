import { describe, expect, it } from 'vitest';
import { touchLru } from '../frameLru';

describe('viewport frame LRU (R1)', () => {
  it('never evicts the frame just requested, also when three sizes are asked in a row', () => {
    const list: { id: string; used: number }[] = [];
    let n = 0;
    const freed: string[] = [];
    const ask = (id: string) => {
      const f = list.find((x) => x.id === id) ?? { id, used: 0 };
      for (const old of touchLru(list, f, ++n, 2)) freed.push(old.id);
      expect(list).toContain(f);
      return f;
    };
    ask('a');
    ask('b');
    ask('c'); // third size: the oldest ('a') goes, not 'c'
    expect(freed).toEqual(['a']);
    expect(list.map((x) => x.id).sort()).toEqual(['b', 'c']);
    ask('b');
    ask('d'); // 'c' is now the least recently used
    expect(freed).toEqual(['a', 'c']);
    expect(list.map((x) => x.id).sort()).toEqual(['b', 'd']);
  });

  it('keeps everything while under the limit', () => {
    const list: { used: number }[] = [];
    expect(touchLru(list, { used: 0 }, 1, 2)).toEqual([]);
    expect(touchLru(list, { used: 0 }, 2, 2)).toEqual([]);
    expect(list.length).toBe(2);
  });
});
