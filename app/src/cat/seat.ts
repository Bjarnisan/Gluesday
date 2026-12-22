/** Where the cat may sit: on bare desk, never over the card, a piece or a control. Pure. */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Seat {
  /** The ground under the middle of the sitting cat, in desk view px. */
  x: number;
  y: number;
  size: number;
  /** The side it strolls in from and leaves by: -1 left, +1 right. */
  from: -1 | 1;
}

export const SIZES = [0.66, 0.55, 0.45, 0.36];
/** Room for the paper tag under the cat, px (its words take two lines beside a small cat). */
export const TAG_H = 46;
/** Half the width of the sitting cat's place, px. */
export const halfSeat = (size: number): number => Math.max(108 * size, 56);
const STEP = 16;

export interface TagSize {
  w: number;
  h: number;
}
const PLAIN_TAG: TagSize = { w: 112, h: TAG_H - 4 };

/** The sitting cat with its tag, around the ground point. */
export function seatBox(x: number, y: number, size: number, tag: TagSize = PLAIN_TAG): Rect {
  const half = Math.max(halfSeat(size), tag.w / 2);
  return { x0: x - half, y0: y - 270 * size, x1: x + half, y1: y + 22 * size + tag.h + 4 };
}

export const overlaps = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
export const inside = (r: Rect, x: number, y: number): boolean => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;

/**
 * The biggest cat that fits, as low on the desk as it can sit and as near the card as that allows. `keep[0]` is the card;
 * `bare(x, y)` says whether nothing but desk is at that spot (controls and notes lie over the desk too).
 */
export function findSeat(view: { w: number; h: number }, keep: readonly Rect[], bare: (x: number, y: number) => boolean, tagFor: (size: number) => TagSize = () => PLAIN_TAG): Seat | null {
  const card = keep[0];
  const mid = card ? (card.x0 + card.x1) / 2 : view.w / 2;
  for (const size of SIZES) {
    const tag = tagFor(size);
    const probe = seatBox(0, 0, size, tag);
    for (let y = view.h - 6 - probe.y1; y + probe.y0 >= 4; y -= STEP) {
      const free: number[] = [];
      for (let x = 4 - probe.x0; x + probe.x1 <= view.w - 4; x += STEP) {
        const box = seatBox(x, y, size, tag);
        if (keep.some((k) => overlaps(box, k))) continue;
        let ok = true;
        for (let i = 0; ok && i <= 4; i++) for (let j = 0; ok && j <= 4; j++) ok = bare(box.x0 + ((box.x1 - box.x0) * i) / 4, box.y0 + ((box.y1 - box.y0) * j) / 4);
        if (ok) free.push(x);
      }
      if (!free.length) continue;
      const x = free.reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a));
      return { x, y, size, from: x >= mid ? 1 : -1 };
    }
  }
  return null;
}
