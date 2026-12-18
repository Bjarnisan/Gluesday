import { describe, expect, it } from 'vitest';
import {
  LARGE_W,
  THUMB_W,
  captureCounts,
  captureGroup,
  captureLabel,
  filterReal,
  hasCaptureInfo,
  isCalibration,
  normalizeCapture,
  normalizeLibrary,
  realismText,
  sizedUrls,
} from './library';

describe('real versus rendered labels', () => {
  const lib = normalizeLibrary({
    categories: [
      {
        slug: '05-folds',
        images: [
          { file: 'a.jpg', capture: 'photo', realism_use: 'ground-truth', capture_note: ' Phone photo. ', capture_disputed: false },
          { file: 'b.jpg', capture: 'Scan', realism_use: 'mood-only', capture_disputed: true, capture_note: 'A: scan / B: photo' },
          { file: 'c.jpg', capture: 'render', realism_use: 'mood-only', capture_note: null, capture_disputed: null },
          { file: 'd.jpg', capture: 'photo composite', realism_use: 'mood-only', capture_disputed: 'auditors disagree' },
          { file: 'e.jpg', capture: '', realism_use: '' },
          { file: 'f.jpg', capture: 'Digital Illustration', realism_use: 'Ground truth' },
          { file: 'g.jpg', capture: 'polaroid-transfer' },
        ],
      },
    ],
  });
  const im = Object.fromEntries(lib[0].images.map((i) => [i.file, i]));

  it('passes the backend fields through, normalised', () => {
    expect(lib[0].hasCaptureInfo).toBe(true);
    expect(im['a.jpg']).toMatchObject({ capture: 'photo', realismUse: 'ground-truth', captureNote: 'Phone photo.', captureDisputed: false, disputedNote: '' });
    expect(im['b.jpg']).toMatchObject({ capture: 'scan', realismUse: 'mood-only', captureDisputed: true });
    expect(im['c.jpg']).toMatchObject({ capture: 'render', captureNote: '', captureDisputed: false });
    expect(im['d.jpg']).toMatchObject({ capture: 'photo-composite', captureDisputed: true, disputedNote: 'auditors disagree' });
    expect(im['e.jpg'].capture).toBe('');
    expect(im['f.jpg']).toMatchObject({ capture: 'digital-illustration', realismUse: 'ground-truth' });
    expect(normalizeCapture('Photograph')).toBe('photo');
    expect(normalizeCapture('AI')).toBe('ai-generated');
    expect(normalizeCapture(undefined)).toBe('');
  });

  it('groups, labels and the calibration rule', () => {
    expect(captureGroup('photo')).toBe('real');
    expect(captureGroup('scan')).toBe('real');
    expect(captureGroup('photo-composite')).toBe('other');
    expect(captureGroup('polaroid-transfer')).toBe('other');
    expect(captureGroup('')).toBe('none');
    expect(captureLabel('photo')).toBe('Real photo');
    expect(captureLabel('ai-generated')).toBe('AI generated');
    expect(captureLabel('polaroid-transfer')).toBe('Polaroid transfer');
    expect(captureLabel('')).toBe('Unlabelled');
    expect(isCalibration(im['a.jpg'])).toBe(true);
    expect(isCalibration(im['b.jpg'])).toBe(false); // real, but mood only
    expect(isCalibration(im['f.jpg'])).toBe(false); // ground truth, but not real
    expect(realismText(im['f.jpg'])).toMatch(/not a real photo/);
    expect(realismText(im['b.jpg'])).toMatch(/^Mood only/);
  });

  it('counts per kind and filters real only', () => {
    const c = captureCounts(lib[0].images);
    expect(c).toMatchObject({ total: 7, real: 2, other: 4, none: 1, calib: 1, mood: 3, disputed: 2 });
    expect(c.kinds.map((k) => k.kind)).toEqual(['photo', 'scan', 'photo-composite', 'render', 'digital-illustration', 'polaroid-transfer', '']);
    expect(filterReal(lib[0].images, true).map((i) => i.file)).toEqual(['a.jpg', 'b.jpg']);
    expect(filterReal(lib[0].images, false)).toHaveLength(7);
  });

  it('an old backend without the fields: unlabelled, badges hidden, filter off', () => {
    const old = normalizeLibrary({ categories: [{ slug: '01-cuts', images: [{ file: 'x.jpg', title: 'X' }] }] });
    expect(old[0].hasCaptureInfo).toBe(false);
    expect(hasCaptureInfo(old)).toBe(false);
    expect(old[0].images[0]).toMatchObject({ capture: '', realismUse: '', captureNote: '', captureDisputed: false });
    // "Real only" never hides everything when nothing is labelled
    expect(filterReal(old[0].images, true, hasCaptureInfo(old))).toHaveLength(1);
  });
});

describe('reference library client', () => {
  it('skips hidden folders and builds resized thumbnail URLs first', () => {
    const cats = normalizeLibrary({
      categories: [
        { slug: '_thumbs', images: [{ file: 'x.jpg' }] },
        { slug: '.cache', images: [{ file: 'y.jpg' }] },
        {
          slug: '03-torn-edges',
          title: 'Torn edges',
          images: [
            {
              file: 'torn__deckle-edge-closeup__commons.jpg',
              url: '/references/03-torn-edges/torn__deckle-edge-closeup__commons.jpg',
              width: 4000,
              height: 3000,
              title: '',
            },
          ],
        },
      ],
    });
    expect(cats.map((c) => c.slug)).toEqual(['03-torn-edges']);
    const im = cats[0].images[0];
    expect(im.title).toBe('Deckle edge closeup');
    expect(im.width).toBe(4000);
    // the backend's own file route first (works with and without the dev proxy's /references alias)
    expect(im.thumbUrls[0]).toBe(`/api/references/files/03-torn-edges/torn__deckle-edge-closeup__commons.jpg?w=${THUMB_W}`);
    // the full-size candidates stay as fallbacks (an old backend ignores ?w)
    expect(im.thumbUrls).toContain(im.urls[0]);
  });

  it('sizedUrls prefers the backend file route, keeps data URLs alone', () => {
    const urls = ['/api/references/files/a/b%20c.jpg', '/references/a/b%20c.jpg'];
    expect(sizedUrls(urls, LARGE_W)[0]).toBe('/api/references/files/a/b%20c.jpg?w=1600');
    expect(sizedUrls(['/references/a/b.jpg?v=2'], 160)[0]).toBe('/references/a/b.jpg?v=2&w=160');
    expect(sizedUrls(['data:image/png;base64,xx'], 160)).toEqual(['data:image/png;base64,xx']);
  });
});
