/**
 * The copy of a card that is given to somebody: what goes along and what stays behind.
 * The owner's own saved card is not this file's subject (it keeps everything).
 */
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { createImageLayer, createProject, createTextLayer } from '../../model/factory';
import type { AssetMeta, Project } from '../../model/types';
import { giveDoc, giveLine, giveSummary, packGiveCopy } from '../giveCopy';
import { hiddenPixels, keepSpans, paintHidden, trimCandidates, trimMargin } from '../giveTrim';
import { normalizeProject } from '../zip';

const meta = (id: string, kind: AssetMeta['kind'], name: string, extra: Partial<AssetMeta> = {}): AssetMeta => ({ id, kind, name, mime: kind === 'mask' ? 'image/png' : 'image/jpeg', width: 400, height: 300, createdAt: 1_700_000_000_000, ...extra });

/** A card with one cut-out photo on it, and everything around it that a card collects while it is made. */
function busyCard(): Project {
  const p = createProject({ name: 'For Grandma' });
  p.assets = {
    a_used: meta('a_used', 'source', 'IMG_2034 at home'),
    a_mask: meta('a_mask', 'mask', 'IMG_2034 at home cut-out', { parentId: 'a_used' }),
    a_removed: meta('a_removed', 'source', 'the photo we took off again'),
    a_made: meta('a_made', 'generated', 'a made picture.png', { prompt: 'what was asked for' }),
    a_ref: meta('a_ref', 'reference', 'idea from a web page', { source: { pageUrl: 'https://example.com/page', author: 'somebody', file: 'idea.jpg' } }),
    a_fell: meta('a_fell', 'source', 'photo on a piece that fell off'),
  };
  p.referenceAssetIds = ['a_ref'];
  const photo = createImageLayer(p, { sourceAssetId: 'a_used', maskAssetId: 'a_mask', crop: { x: 0, y: 0, w: 400, h: 300 }, name: 'IMG_2034 at home' });
  const words = createTextLayer(p, 'Happy birthday');
  p.layers = [photo, words];
  const fallen = createImageLayer(p, { sourceAssetId: 'a_fell', maskAssetId: null, crop: { x: 0, y: 0, w: 400, h: 300 }, name: 'fell off' });
  p.crease = { v: 1, sheets: [], relief: 1, at: {}, fell: [{ layer: fallen, index: 0 }] } as unknown as Project['crease'];
  p.desk = { v: 1, events: [{ id: 's1', sd: 1, k: 'discard', of: 'gone', src: { ...fallen, name: 'a thrown-away piece with words' } }] } as unknown as Project['desk'];
  p.dryFitMoves = [{ layerId: photo.id, footprint: { x: 1, y: 2, rotation: 0, w: 3, h: 4 } }];
  p.quick = { v: 1, words: 'what the quick card was made from' } as Project['quick'];
  // a part that a later version of the program adds: it is on no list
  (p as unknown as Record<string, unknown>).laterAddition = { text: 'something new that holds removed things' };
  return p;
}

describe('a copy to give to somebody: the card', () => {
  it('carries the card as it is and the pictures it uses', () => {
    const p = busyCard();
    const { doc, assetIds } = giveDoc(p);
    expect(assetIds.sort()).toEqual(['a_mask', 'a_used']);
    expect(doc.layers).toHaveLength(2);
    expect(doc.layers[0]).toMatchObject({ kind: 'image', sourceAssetId: 'a_used', maskAssetId: 'a_mask', crop: p.layers[0].kind === 'image' ? p.layers[0].crop : null, transform: p.layers[0].transform, seed: p.layers[0].seed });
    expect(doc.layers[1]).toEqual(p.layers[1]);
    // what the look is drawn from stays the same
    for (const k of ['id', 'name', 'styleId', 'canvas', 'background', 'lighting', 'finish'] as const) expect(doc[k]).toEqual(p[k]);
  });

  it('leaves behind unused pictures, the mood board, the desk, fallen pieces, moves and the quick card’s notes', () => {
    const { doc } = giveDoc(busyCard());
    const text = JSON.stringify(doc);
    for (const gone of ['a_removed', 'a_made', 'a_ref', 'a_fell', 'took off again', 'what was asked for', 'example.com', 'somebody', 'thrown-away', 'fell off', 'quick card was made from', 'dryFitMoves', 'laterAddition', 'something new']) expect(text.includes(gone), gone).toBe(false);
    expect(doc.referenceAssetIds).toEqual([]);
    expect(doc.desk).toBeUndefined();
    expect(doc.quick).toBeUndefined();
    expect(doc.crease).toEqual({ v: 1, sheets: [], relief: 1, at: {} });
  });

  it('does not carry the names of the picture files, on pictures or on pieces named after them', () => {
    const { doc } = giveDoc(busyCard());
    expect(JSON.stringify(doc).includes('IMG_2034')).toBe(false);
    expect(doc.assets.a_used).toEqual({ id: 'a_used', kind: 'source', mime: 'image/jpeg', width: 400, height: 300, name: 'Photo 1', createdAt: 1 });
    expect(doc.assets.a_mask).toEqual({ id: 'a_mask', kind: 'mask', mime: 'image/png', width: 400, height: 300, parentId: 'a_used', name: 'Cut-out 1', createdAt: 1 });
    expect(doc.layers[0].name).toBe('Photo 1');
    expect(doc.layers[1].name).toBe(busyCard().layers[1].name);
  });

  it('does not change the card it is made from', () => {
    const p = busyCard();
    const before = JSON.stringify(p);
    giveDoc(p);
    expect(JSON.stringify(p)).toBe(before);
  });

  it('opens again as the same card', () => {
    const p = busyCard();
    const { doc } = giveDoc(p);
    const warnings: string[] = [];
    const back = normalizeProject(JSON.parse(JSON.stringify(doc)), warnings);
    expect(back.id).toBe(p.id);
    expect(back.layers.map((l) => [l.id, l.kind, l.transform])).toEqual(p.layers.map((l) => [l.id, l.kind, l.transform]));
    expect(back.canvas).toEqual(p.canvas);
  });

  it('a picture used behind an advent door, as a background or as a filling counts as used', () => {
    const p = busyCard();
    p.background.imageAssetId = 'a_removed';
    p.advent = { v: 1, date: null, doors: 7, seed: 1, behind: { '3': { kind: 'photo', assetId: 'a_made' } }, at: {} } as unknown as Project['advent'];
    expect(giveDoc(p).assetIds.sort()).toEqual(['a_made', 'a_mask', 'a_removed', 'a_used']);
  });
});

describe('a copy to give to somebody: the file', () => {
  it('holds the card, its pictures and the preview, and nothing else', () => {
    const p = busyCard();
    const { doc } = giveDoc(p);
    const bytes = packGiveCopy(
      doc,
      [
        { id: 'a_used', mime: 'image/jpeg', bytes: Uint8Array.from([1, 2, 3]) },
        { id: 'a_mask', mime: 'image/png', bytes: Uint8Array.from([4, 5]) },
        { id: 'a_removed', mime: 'image/jpeg', bytes: Uint8Array.from([6]) }, // handed in by mistake: the card does not list it
      ],
      Uint8Array.from([9]),
    );
    const files = unzipSync(bytes);
    expect(Object.keys(files).sort()).toEqual(['assets/a_mask.png', 'assets/a_used.jpg', 'assets/thumbnail.png', 'project.json']);
    expect(JSON.parse(strFromU8(files['project.json']))).toEqual(JSON.parse(JSON.stringify(doc)));
  });

  it('says in one line what is in it and what is not', () => {
    const s = giveSummary(busyCard(), 12);
    expect(s).toEqual({ pictures: 1, unused: 3, references: 1, steps: 12, scraps: 2 });
    const line = giveLine(s);
    expect(line.inside).toBe('In the file: the card as it is now and the 1 picture on it.');
    expect(line.left).toBe('Left out: your 12 undo steps, 3 pictures that are not on the card, the mood board (1 picture), the scraps on your desk and the names of your photo files.');
    expect(giveLine({ pictures: 0, unused: 0, references: 0, steps: 0, scraps: 0 })).toEqual({ inside: 'In the file: the card as it is now.', left: 'Left out: the names of your photo files.' });
  });
});

describe('a copy to give to somebody: cut-out photos', () => {
  // a 20 x 10 photo; the cut-out is the block x 8..11, y 3..6
  const w = 20;
  const h = 10;
  const mask = new Uint8Array(w * h);
  for (let y = 3; y <= 6; y++) for (let x = 8; x <= 11; x++) mask[y * w + x] = 255;
  const whole = { x: 0, y: 0, w, h };

  it('keeps the cut-out and a border around it, row by row', () => {
    const s = keepSpans(w, h, [{ crop: whole, mask: { width: w, height: h, data: mask }, margin: 2 }]);
    expect([...s.x0].map((a, y) => (s.x1[y] > a ? [a, s.x1[y]] : null))).toEqual([null, [6, 14], [6, 14], [6, 14], [6, 14], [6, 14], [6, 14], [6, 14], [6, 14], null]);
    expect(hiddenPixels(w, s)).toBe(w * h - 8 * 8);
  });

  it('keeps the whole crop of a piece that is not cut out, and everything two pieces need together', () => {
    const s = keepSpans(w, h, [
      { crop: { x: 0, y: 0, w: 4, h: 2 }, margin: 0 },
      { crop: whole, mask: { width: w, height: h, data: mask }, margin: 0 },
    ]);
    expect([s.x0[0], s.x1[0]]).toEqual([0, 4]);
    expect([s.x0[3], s.x1[3]]).toEqual([8, 12]);
    expect(s.x1[8]).toBeLessThanOrEqual(s.x0[8]);
  });

  it('a cut-out of another size than its photo is not trusted: the whole crop stays', () => {
    const s = keepSpans(w, h, [{ crop: whole, mask: { width: 5, height: 5, data: new Uint8Array(25) }, margin: 0 }]);
    expect(hiddenPixels(w, s)).toBe(0);
  });

  it('paints over what cannot show and leaves the rest exactly as it was', () => {
    const px = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < px.length; i++) px[i] = (i * 7) % 251;
    const before = px.slice();
    const s = keepSpans(w, h, [{ crop: whole, mask: { width: w, height: h, data: mask }, margin: 1 }]);
    paintHidden(px, w, s, 244);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const kept = y >= 2 && y <= 7 && x >= 7 && x <= 12;
        if (kept) expect([...px.subarray(i, i + 4)]).toEqual([...before.subarray(i, i + 4)]);
        else expect([px[i], px[i + 1], px[i + 2], px[i + 3]]).toEqual([244, 244, 244, before[i + 3]]);
      }
  });

  it('a photo that is also used whole is left alone', () => {
    const p = busyCard();
    expect([...trimCandidates(giveDoc(p).doc).keys()]).toEqual(['a_used']);
    p.background.imageAssetId = 'a_used';
    expect([...trimCandidates(giveDoc(p).doc).keys()]).toEqual([]);
  });

  it('the border grows with the margin left around the subject and shrinks with how large the photo is printed', () => {
    const p = busyCard();
    const l = p.layers[0];
    if (l.kind !== 'image') throw new Error('test card');
    const base = trimMargin(p, l);
    expect(base).toBeGreaterThan(8);
    expect(trimMargin(p, { ...l, look: { ...l.look, cut: { ...l.look.cut, marginMm: 10 } } })).toBeGreaterThan(base);
    expect(trimMargin(p, { ...l, sourceScale: l.sourceScale * 2 })).toBeLessThan(base);
  });
});
