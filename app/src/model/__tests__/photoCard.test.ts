import { describe, expect, it } from 'vitest';
import { framingOf, pictureRect, writeFraming } from '../cardFraming';
import { packProject, unpackProject } from '../../project/zip';
import { MIN_CROP, WHOLE_PHOTO, cardMmForCrop, clampCrop, cropAspect, cropShownBy, dragCrop, framingForCrop, isWholePhoto } from '../photoCard';
import { canvasFromSize, pxToMm } from '../units';
import { createProject } from '../factory';

const close = (a: number, b: number, eps = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(eps);

describe('photo card: the card takes the shape of the photo or of the crop', () => {
  it('the whole photo: the card has the photo shape, long side as asked', () => {
    expect(cardMmForCrop(4000, 3000, WHOLE_PHOTO, 210)).toEqual({ w: 210, h: 157.5 }); // landscape 4:3
    expect(cardMmForCrop(3000, 4000, WHOLE_PHOTO, 210)).toEqual({ w: 157.5, h: 210 }); // portrait
    expect(cardMmForCrop(1000, 1000, WHOLE_PHOTO, 150)).toEqual({ w: 150, h: 150 }); // square
  });

  it('a crop gives the card the crop shape (pixels, not photo fractions)', () => {
    const crop = { x: 0.1, y: 0.2, w: 0.5, h: 0.5 }; // half of each side of a 4:3 photo: still 4:3
    const mm = cardMmForCrop(4000, 3000, crop, 200);
    close(mm.w / mm.h, 4 / 3, 0.01);
    const wide = { x: 0, y: 0.25, w: 1, h: 0.5 }; // full width, half height: 8:3
    close(cardMmForCrop(4000, 3000, wide, 240).h, 90);
  });

  it('a card with a different crop aspect stays within the long side asked', () => {
    for (const c of [{ x: 0, y: 0, w: 0.3, h: 1 }, { x: 0.2, y: 0.2, w: 0.8, h: 0.3 }, WHOLE_PHOTO]) {
      const mm = cardMmForCrop(3000, 2000, clampCrop(c), 177.8);
      expect(Math.max(mm.w, mm.h)).toBeCloseTo(177.8, 1);
    }
  });

  it('bad numbers never give a bad card', () => {
    const mm = cardMmForCrop(0, NaN, WHOLE_PHOTO, NaN);
    expect(Number.isFinite(mm.w) && Number.isFinite(mm.h) && mm.w > 0 && mm.h > 0).toBe(true);
  });
});

describe('clampCrop', () => {
  it('keeps the crop inside the photo and not smaller than a quarter', () => {
    expect(clampCrop({ x: -1, y: 2, w: 5, h: 0.01 })).toEqual({ x: 0, y: 1 - MIN_CROP, w: 1, h: MIN_CROP });
    expect(clampCrop({ x: 0.9, y: 0, w: 0.5, h: 1 })).toEqual({ x: 0.5, y: 0, w: 0.5, h: 1 });
    expect(clampCrop(null)).toEqual(WHOLE_PHOTO);
    expect(clampCrop({ x: NaN, w: Infinity })).toEqual(WHOLE_PHOTO);
    expect(isWholePhoto(clampCrop(undefined))).toBe(true);
  });
});

describe('framingForCrop: the crop fills the card exactly', () => {
  const photos: Array<[number, number]> = [[4000, 3000], [3000, 4000], [2000, 2000], [6000, 1500]];
  const crops = [WHOLE_PHOTO, { x: 0.25, y: 0.1, w: 0.5, h: 0.6 }, { x: 0, y: 0, w: 0.4, h: 0.4 }, { x: 0.6, y: 0.7, w: 0.4, h: 0.3 }, { x: 0.3, y: 0, w: 0.35, h: 1 }];

  it('the whole photo is the plain cover (zoom 1, centred)', () => {
    for (const [iw, ih] of photos) {
      const mm = cardMmForCrop(iw, ih, WHOLE_PHOTO, 200);
      const cv = canvasFromSize(mm.w, mm.h);
      const f = framingForCrop(iw, ih, WHOLE_PHOTO, cv.widthPx, cv.heightPx);
      close(f.zoom, 1, 1e-3);
      close(f.ox, 0, 1e-3);
      close(f.oy, 0, 1e-3);
    }
  });

  it('pictureRect with that framing shows the crop (round trip through cropShownBy), for several photos and crops', () => {
    for (const [iw, ih] of photos) {
      for (const raw of crops) {
        const crop = clampCrop(raw);
        const mm = cardMmForCrop(iw, ih, crop, 177.8);
        const cv = canvasFromSize(mm.w, mm.h);
        const f = framingForCrop(iw, ih, crop, cv.widthPx, cv.heightPx);
        const shown = cropShownBy(iw, ih, cv.widthPx, cv.heightPx, f);
        for (const k of ['x', 'y', 'w', 'h'] as const) close(shown[k], crop[k], 2e-3);
      }
    }
  });

  it('the picture always covers the whole card and the framing is one the Style tab accepts unchanged', () => {
    for (const [iw, ih] of photos) {
      for (const raw of crops) {
        const crop = clampCrop(raw);
        const mm = cardMmForCrop(iw, ih, crop, 148);
        const cv = canvasFromSize(mm.w, mm.h);
        const f = framingForCrop(iw, ih, crop, cv.widthPx, cv.heightPx);
        expect(framingOf({ imageZoom: f.zoom, imageOffset: [f.ox, f.oy] })).toEqual(f);
        const r = pictureRect(iw, ih, cv.widthPx, cv.heightPx, f);
        expect(r.x).toBeLessThanOrEqual(1e-6);
        expect(r.y).toBeLessThanOrEqual(1e-6);
        expect(r.x + r.w).toBeGreaterThanOrEqual(cv.widthPx - 1e-6);
        expect(r.y + r.h).toBeGreaterThanOrEqual(cv.heightPx - 1e-6);
      }
    }
  });

  it('cropAspect is in pixels', () => {
    close(cropAspect(4000, 3000, WHOLE_PHOTO), 4 / 3);
    close(cropAspect(4000, 3000, { x: 0, y: 0, w: 0.5, h: 1 }), 2 / 3);
  });
});

describe('dragCrop: dragging the crop rectangle', () => {
  const c = { x: 0.2, y: 0.2, w: 0.5, h: 0.5 };
  it('a move slides it and stops at the photo edges, keeping its size', () => {
    expect(dragCrop(c, 'move', 0.1, -0.05)).toEqual({ x: 0.30000000000000004, y: 0.15000000000000002, w: 0.5, h: 0.5 });
    expect(dragCrop(c, 'move', 5, 5)).toEqual({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 });
    expect(dragCrop(c, 'move', -5, -5)).toEqual({ x: 0, y: 0, w: 0.5, h: 0.5 });
  });
  it('a handle moves only its own edge; the opposite edge stays where it was', () => {
    const e = dragCrop(c, 'e', 0.1, 0.3);
    expect(e.x).toBe(0.2);
    expect(e.y).toBe(0.2);
    expect(e.h).toBe(0.5);
    expect(e.w).toBeCloseTo(0.6, 9);
    const w = dragCrop(c, 'w', -0.1, 0.3);
    expect(w.x + w.w).toBeCloseTo(0.7, 9);
    expect(w.x).toBeCloseTo(0.1, 9);
    const nw = dragCrop(c, 'nw', 0.05, 0.05);
    expect(nw.x + nw.w).toBeCloseTo(0.7, 9);
    expect(nw.y + nw.h).toBeCloseTo(0.7, 9);
    const se = dragCrop(c, 'se', 0.1, 0.1);
    expect(se.x).toBe(0.2);
    expect(se.y).toBe(0.2);
    expect(se.w).toBeCloseTo(0.6, 9);
    expect(se.h).toBeCloseTo(0.6, 9);
  });
  it('no side shrinks below a quarter of the photo or grows past its edge', () => {
    const small = dragCrop(c, 'w', 5, 0);
    expect(small.w).toBeCloseTo(MIN_CROP, 9);
    expect(small.x + small.w).toBeCloseTo(0.7, 9);
    expect(dragCrop(c, 'e', 5, 0).x + dragCrop(c, 'e', 5, 0).w).toBeCloseTo(1, 9);
    expect(dragCrop(c, 'n', 0, -5).y).toBe(0);
    expect(dragCrop(c, 's', 0, -5).h).toBeCloseTo(MIN_CROP, 9);
  });
  it('whatever the drag, the result is a valid crop', () => {
    for (const g of ['move', 'n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as const) {
      for (const d of [-3, -0.2, 0, 0.2, 3, NaN]) {
        const r = dragCrop(c, g, d, -d);
        expect(r).toEqual(clampCrop(r));
        expect(Object.values(r).every(Number.isFinite)).toBe(true);
      }
    }
  });
});

describe('a photo card survives saving and reopening (the .gluesday file)', () => {
  it('custom size, the picture, and the crop framing come back exactly; the photo bytes too', () => {
    const crop = clampCrop({ x: 0.25, y: 0.1, w: 0.5, h: 0.8 });
    const mm = cardMmForCrop(3000, 2000, crop, 200);
    const p = createProject({ name: 'Beach', sizeMm: mm });
    const f = framingForCrop(3000, 2000, crop, p.canvas.widthPx, p.canvas.heightPx);
    p.assets.a_photo = { id: 'a_photo', kind: 'source', name: 'beach.jpg', mime: 'image/jpeg', width: 3000, height: 2000, createdAt: 1 };
    p.background.imageAssetId = 'a_photo';
    writeFraming(p.background, f);
    const bytes = new Uint8Array([9, 8, 7, 6, 5]);
    const back = unpackProject(packProject(p, [{ id: 'a_photo', mime: 'image/jpeg', bytes }]));
    expect(back.warnings).toEqual([]);
    expect(back.project.canvas).toEqual(p.canvas);
    expect(back.project.canvas.presetId).toBe('custom');
    expect(back.project.background.imageAssetId).toBe('a_photo');
    const g = framingOf(back.project.background);
    close(g.zoom, f.zoom, 1e-9);
    close(g.ox, f.ox, 1e-9);
    close(g.oy, f.oy, 1e-9);
    expect([...back.assets.get('a_photo')!.bytes]).toEqual([9, 8, 7, 6, 5]);
    // and it still shows the same part of the photo
    const shown = cropShownBy(3000, 2000, back.project.canvas.widthPx, back.project.canvas.heightPx, g);
    for (const k of ['x', 'y', 'w', 'h'] as const) close(shown[k], crop[k], 2e-3);
  });
});

describe('a photo card project', () => {
  it('createProject with sizeMm makes a custom card of exactly that size and ignores the preset', () => {
    const p = createProject({ sizeMm: { w: 210, h: 157.5 }, presetId: 'a6-portrait' });
    expect(p.canvas.presetId).toBe('custom');
    close(pxToMm(p.canvas.widthPx, p.canvas.dpi), 210, 0.05);
    close(pxToMm(p.canvas.heightPx, p.canvas.dpi), 157.5, 0.05);
  });
  it('without sizeMm the preset card is made as before', () => {
    expect(createProject({ presetId: 'a5-landscape' }).canvas.presetId).toBe('a5-landscape');
    expect(createProject().canvas.presetId).toBe('5x7-portrait');
  });
});
