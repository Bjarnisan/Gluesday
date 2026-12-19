import { describe, expect, it } from 'vitest';
import { VIEW_FRAME_BUCKET, VIEW_FRAME_LINGER_MS, VIEW_FRAME_SHRINK_MS, bucketDims, touchLru, viewFrameDims, viewFrameExpired } from '../frameLru';
import { VIEW_FRAME_MAX_PX } from '../viewRegion';

describe('the view frame (lane W2): bucketed, grown at once, shrunk late, disposed after view mode', () => {
  const B = VIEW_FRAME_MAX_PX;
  it('buckets to 256 px while that fits the budget, else to the 64 px need', () => {
    expect(bucketDims({ w: 1792, h: 1472 }, B)).toEqual({ w: 1792, h: 1536 });
    expect(VIEW_FRAME_BUCKET).toBe(256);
    // the dpr 2 harness window: the 256 px bucket (2560 x 2048) is over the budget
    const d = bucketDims({ w: 2496, h: 1856 }, B);
    expect(d.w * d.h).toBeLessThanOrEqual(B);
    expect(d.w).toBeGreaterThanOrEqual(2496);
    expect(d.h).toBeGreaterThanOrEqual(1856);
  });
  it('keeps the frame while it holds the need (no allocation while panning or zooming a little)', () => {
    const cur = { w: 1792, h: 1536 };
    for (const need of [{ w: 1792, h: 1472 }, { w: 1600, h: 1400 }, { w: 1792, h: 1536 }]) {
      const d = viewFrameDims(cur, need, B, 1000, null);
      expect(d.realloc).toBe(false);
      expect(d.dims).toBe(cur);
    }
  });
  it('grows at once', () => {
    const d = viewFrameDims({ w: 1536, h: 1280 }, { w: 1600, h: 1280 }, B, 0, null);
    expect(d.realloc).toBe(true);
    expect(d.dims).toEqual({ w: 1792, h: 1280 });
    expect(viewFrameDims(null, { w: 640, h: 640 }, B, 0, null)).toEqual({ dims: { w: 768, h: 768 }, realloc: true, oversizeSince: null });
  });
  it('shrinks only after it has been too big for 5 s', () => {
    const cur = { w: 2304, h: 2048 };
    const need = { w: 1024, h: 768 };
    let d = viewFrameDims(cur, need, B, 10_000, null);
    expect(d.realloc).toBe(false);
    expect(d.oversizeSince).toBe(10_000);
    d = viewFrameDims(cur, need, B, 10_000 + VIEW_FRAME_SHRINK_MS - 1, d.oversizeSince);
    expect(d.realloc).toBe(false);
    d = viewFrameDims(cur, need, B, 10_000 + VIEW_FRAME_SHRINK_MS, d.oversizeSince);
    expect(d.realloc).toBe(true);
    expect(d.dims).toEqual({ w: 1024, h: 768 });
    // a frame that fits again forgets the clock
    expect(viewFrameDims({ w: 1024, h: 768 }, need, B, 99_999, 1).oversizeSince).toBeNull();
  });
  it('is disposed VIEW_FRAME_LINGER_MS (3 s) after the last view-mode frame, never while in view mode', () => {
    expect(VIEW_FRAME_LINGER_MS).toBe(3000);
    expect(viewFrameExpired(0, 2999, false)).toBe(false);
    expect(viewFrameExpired(0, 3000, false)).toBe(true);
    expect(viewFrameExpired(0, 1e9, true)).toBe(false);
  });
});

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
