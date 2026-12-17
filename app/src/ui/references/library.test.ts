import { describe, expect, it } from 'vitest';
import { LARGE_W, THUMB_W, normalizeLibrary, sizedUrls } from './library';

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
