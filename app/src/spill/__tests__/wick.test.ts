import { describe, expect, it } from 'vitest';
import { blankCard } from '../../export/bare';
import { CHANNELS, SCALE } from '../../model/spill';
import { onSurface, type Sheet } from '../wick';
import type { Project } from '../../model/types';

const W = 80, CELL = 0.5;
const BROWN = CHANNELS.indexOf('brown'), WET = CHANNELS.indexOf('wet');

/** A square piece in the middle of a small card, with cocoa standing 2 mm short of its left side only. */
function sheet(stainedTo = 26): Sheet {
  const n = W * W;
  const owner = new Int32Array(n).fill(-1);
  const marks = new Uint8Array(n * CHANNELS.length);
  for (let j = 0; j < W; j++)
    for (let i = 0; i < W; i++) {
      const c = j * W + i;
      if (i >= 30 && i < 50 && j >= 30 && j < 50) owner[c] = 0;
      if (i < stainedTo) {
        marks[BROWN * n + c] = SCALE.brown;
        marks[WET * n + c] = SCALE.wet;
      }
    }
  return { w: W, h: W, cell: CELL, owner, over: owner.slice(), marks };
}

describe('the gap under a paper edge', () => {
  const card = onSurface(sheet(), -1);
  const brown = (i: number, j: number) => card[BROWN * W * W + j * W + i];

  it('lets the stain touch the piece on the near side and run round to the far one', () => {
    expect(brown(29, 40)).toBeGreaterThan(40);
    expect(brown(50, 40)).toBeGreaterThan(40);
    expect(brown(40, 29)).toBeGreaterThan(40);
  });

  it('leaves the middle of what is covered clean, and the card further off untouched', () => {
    expect(brown(40, 40)).toBe(0);
    expect(brown(70, 40)).toBe(0);
  });

  it('wets what a slid piece leaves bare', () => {
    const s = sheet(30);
    // the piece has moved 2 mm to the right
    for (let c = 0; c < s.over.length; c++) s.over[c] = -1;
    for (let j = 30; j < 50; j++) for (let i = 34; i < 54; i++) s.over[j * W + i] = 0;
    const out = onSurface(s, -1);
    expect(out[BROWN * W * W + 40 * W + 31]).toBeGreaterThan(40);
  });
});

describe('printing a white card', () => {
  it('keeps the stain: the blank sheet it is divided by has none', () => {
    const p = { layers: [], background: {}, spill: { v: 1 } } as unknown as Project;
    expect(blankCard(p).spill).toBeUndefined();
  });
});
