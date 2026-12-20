/**
 * Where the card picture sits (model/cardFraming.ts, owner answer card-picture-move): zoom 1 to 4 and two offsets, one rectangle
 * function for the view, the preview and the export, and the rule that the picture always covers the whole card.
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FRAMING,
  PICTURE_ZOOM_MAX,
  framingOf,
  isDefaultFraming,
  moveFraming,
  normalizeFraming,
  pictureRect,
  writeFraming,
  zoomFraming,
  type Framing,
} from '../cardFraming';
import type { Background } from '../types';

const W = 1500;
const H = 1050;
const SHAPES: [number, number][] = [
  [3000, 2000], // wider than the card
  [1000, 3000], // tall
  [1500, 1050], // the card's own shape
  [64, 64], // tiny and square
];

/** The picture covers the whole card (a sliver of rounding allowed). */
const covers = (r: { x: number; y: number; w: number; h: number }) => r.x <= 1e-6 && r.y <= 1e-6 && r.x + r.w >= W - 1e-6 && r.y + r.h >= H - 1e-6;

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('framingOf: always a clean framing', () => {
  it('absent means zoom 1, centred, and that is what every older card has been drawing', () => {
    expect(framingOf({})).toEqual({ zoom: 1, ox: 0, oy: 0 });
    expect(framingOf(null)).toEqual(DEFAULT_FRAMING);
    expect(isDefaultFraming(framingOf(undefined))).toBe(true);
    for (const [w, h] of SHAPES) {
      const r = pictureRect(w, h, W, H, DEFAULT_FRAMING);
      const s = Math.max(W / w, H / h);
      expect(r).toEqual({ x: (W - w * s) / 2, y: (H - h * s) / 2, w: w * s, h: h * s }); // the old centred cover, exactly
    }
  });

  it('numbers from a file are clamped, and rubbish becomes the default', () => {
    expect(framingOf({ imageZoom: 9, imageOffset: [5, -5] })).toEqual({ zoom: PICTURE_ZOOM_MAX, ox: 1, oy: -1 });
    expect(framingOf({ imageZoom: 0.2, imageOffset: [0.5, 0.25] })).toEqual({ zoom: 1, ox: 0.5, oy: 0.25 });
    expect(framingOf({ imageZoom: NaN, imageOffset: [Infinity, 'x' as unknown as number] })).toEqual(DEFAULT_FRAMING);
    expect(framingOf({ imageZoom: '2' as unknown as number, imageOffset: 'no' as unknown as [number, number] })).toEqual(DEFAULT_FRAMING);
  });

  it('normalizeFraming (the file reader): nothing for the default, clean fields otherwise', () => {
    expect(normalizeFraming(undefined)).toEqual({});
    expect(normalizeFraming({ imageZoom: 1, imageOffset: [0, 0] })).toEqual({});
    expect(normalizeFraming({ imageZoom: 2.5, imageOffset: [0.3, -0.2] })).toEqual({ imageZoom: 2.5, imageOffset: [0.3, -0.2] });
    expect(normalizeFraming({ imageZoom: 99, imageOffset: [9, 9] })).toEqual({ imageZoom: 4, imageOffset: [1, 1] });
    expect(normalizeFraming('junk')).toEqual({});
  });

  it('writeFraming stores nothing for the default (an old file stays byte for byte), and the fields otherwise', () => {
    const bg = { imageZoom: 2, imageOffset: [0.5, 0] as [number, number] } as Pick<Background, 'imageZoom' | 'imageOffset'>;
    writeFraming(bg, DEFAULT_FRAMING);
    expect('imageZoom' in bg || 'imageOffset' in bg).toBe(false);
    writeFraming(bg, { zoom: 1.5, ox: -0.25, oy: 0.5 });
    expect(bg).toEqual({ imageZoom: 1.5, imageOffset: [-0.25, 0.5] });
  });
});

describe('pictureRect: the picture covers the whole card, whatever the numbers', () => {
  it('at every corner of the range, for every shape of picture', () => {
    for (const [w, h] of SHAPES) {
      for (const zoom of [1, 1.7, 4]) {
        for (const ox of [-1, 0, 1]) {
          for (const oy of [-1, 0, 1]) {
            const r = pictureRect(w, h, W, H, { zoom, ox, oy });
            expect(covers(r), `${w}x${h} zoom ${zoom} ${ox},${oy}`).toBe(true);
          }
        }
      }
    }
  });

  it('offset -1 meets the right and bottom edges, +1 the left and top, 0 is centred', () => {
    const f = (ox: number, oy: number): Framing => ({ zoom: 2, ox, oy });
    const r1 = pictureRect(3000, 2000, W, H, f(1, 1));
    expect(r1.x).toBeCloseTo(0, 9);
    expect(r1.y).toBeCloseTo(0, 9);
    const r2 = pictureRect(3000, 2000, W, H, f(-1, -1));
    expect(r2.x + r2.w).toBeCloseTo(W, 9);
    expect(r2.y + r2.h).toBeCloseTo(H, 9);
    const r0 = pictureRect(3000, 2000, W, H, f(0, 0));
    expect(r0.x + r0.w / 2).toBeCloseTo(W / 2, 9);
    expect(r0.y + r0.h / 2).toBeCloseTo(H / 2, 9);
  });

  it('zoom scales the picture about the card: twice the zoom, twice the size', () => {
    const a = pictureRect(3000, 2000, W, H, { zoom: 1, ox: 0, oy: 0 });
    const b = pictureRect(3000, 2000, W, H, { zoom: 2, ox: 0, oy: 0 });
    expect(b.w).toBeCloseTo(a.w * 2, 9);
    expect(b.h).toBeCloseTo(a.h * 2, 9);
  });
});

describe('moveFraming and zoomFraming', () => {
  it('a move by the width of the slack goes edge to edge; never past it (clamped); no slack along an axis = no movement there', () => {
    const f0: Framing = { zoom: 2, ox: 0, oy: 0 };
    const r = pictureRect(3000, 2000, W, H, f0);
    const far = moveFraming(f0, 99999, -99999, 3000, 2000, W, H);
    expect(far).toEqual({ zoom: 2, ox: 1, oy: -1 });
    const exact = moveFraming(f0, (r.w - W) / 2, 0, 3000, 2000, W, H); // from centred to the left edge flush
    expect(exact.ox).toBeCloseTo(1, 9);
    // zoom 1 on a picture the card's own shape: nothing to slide
    expect(moveFraming(DEFAULT_FRAMING, 200, 200, 1500, 1050, W, H)).toEqual(DEFAULT_FRAMING);
    // zoom 1 on a wide picture: it can slide sideways only
    const side = moveFraming(DEFAULT_FRAMING, 40, 40, 3000, 2000, W, H);
    expect(side.oy).toBe(0);
    expect(side.ox).not.toBe(0);
  });

  it('a move shifts the picture by exactly the asked amount while it is in range', () => {
    const f0: Framing = { zoom: 3, ox: 0.2, oy: -0.1 };
    const before = pictureRect(2000, 1500, W, H, f0);
    const after = pictureRect(2000, 1500, W, H, moveFraming(f0, -37, 22, 2000, 1500, W, H));
    expect(after.x - before.x).toBeCloseTo(-37, 6);
    expect(after.y - before.y).toBeCloseTo(22, 6);
  });

  it('a zoom keeps the point under the pointer where it is (while the card stays covered)', () => {
    const f0: Framing = { zoom: 2, ox: 0.1, oy: 0.1 };
    const anchor: [number, number] = [W * 0.4, H * 0.6];
    const r0 = pictureRect(3000, 2000, W, H, f0);
    const u = (anchor[0] - r0.x) / r0.w;
    const v = (anchor[1] - r0.y) / r0.h;
    const f1 = zoomFraming(f0, 2.4, anchor, 3000, 2000, W, H);
    const r1 = pictureRect(3000, 2000, W, H, f1);
    expect(r1.x + u * r1.w).toBeCloseTo(anchor[0], 6);
    expect(r1.y + v * r1.h).toBeCloseTo(anchor[1], 6);
    expect(f1.zoom).toBe(2.4);
  });

  it('zoom is held to 1..4, and zooming out to 1 puts a centred picture back to the plain cover', () => {
    expect(zoomFraming({ zoom: 2, ox: 0, oy: 0 }, 99, [10, 10], 3000, 2000, W, H).zoom).toBe(4);
    const back = zoomFraming({ zoom: 2, ox: 0, oy: 0 }, 0.1, [W / 2, H / 2], 3000, 2000, W, H);
    expect(back.zoom).toBe(1);
    expect(back.ox).toBeCloseTo(0, 9);
    expect(isDefaultFraming({ zoom: back.zoom, ox: Math.abs(back.ox) < 1e-9 ? 0 : back.ox, oy: Math.abs(back.oy) < 1e-9 ? 0 : back.oy })).toBe(true);
  });

  it('property: any run of moves and zooms keeps the card covered and the framing inside its range', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const r = rng(seed);
      const [w, h] = SHAPES[seed % SHAPES.length];
      let f: Framing = { ...DEFAULT_FRAMING };
      for (let i = 0; i < 30; i++) {
        if (r() < 0.5) f = moveFraming(f, (r() - 0.5) * 900, (r() - 0.5) * 900, w, h, W, H);
        else f = zoomFraming(f, f.zoom * (0.6 + r() * 1.2), [r() * W, r() * H], w, h, W, H);
        expect(covers(pictureRect(w, h, W, H, f)), `seed ${seed} step ${i}`).toBe(true);
        expect(f.zoom).toBeGreaterThanOrEqual(1);
        expect(f.zoom).toBeLessThanOrEqual(4);
        expect(Math.abs(f.ox)).toBeLessThanOrEqual(1);
        expect(Math.abs(f.oy)).toBeLessThanOrEqual(1);
      }
    }
  });
});
