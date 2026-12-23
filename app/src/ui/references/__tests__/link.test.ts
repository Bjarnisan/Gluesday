/** The source link under a mood-board picture: web addresses only, and the reader sees where it goes. */
import { describe, expect, it } from 'vitest';
import { webLink } from '../link';

describe('the source link under a picture', () => {
  it('makes a link of a web address and shows the site in full', () => {
    expect(webLink('https://commons.example.org/wiki/File:Card.jpg')).toEqual({ href: 'https://commons.example.org/wiki/File:Card.jpg', shown: 'commons.example.org/wiki/File:Card.jpg' });
    expect(webLink(' http://example.org/ ')).toEqual({ href: 'http://example.org/', shown: 'example.org' });
  });

  it('cuts a long address after the site, never inside its name', () => {
    const l = webLink('https://example.org/' + 'a'.repeat(200))!;
    expect(l.shown.startsWith('example.org/')).toBe(true);
    expect(l.shown.length).toBeLessThanOrEqual(48);
    expect(l.shown.endsWith('…')).toBe(true);
    const long = 'a'.repeat(60) + '.example.org';
    expect(webLink(`https://${long}/x`)!.shown).toBe(long + '/…');
  });

  it('makes no link of anything else', () => {
    for (const a of ['javascript:alert(1)', 'JavaScript://example.org/%0aalert(1)', 'data:text/html,hello', 'file:///C:/x', 'blob:https://example.org/1', 'ftp://example.org/x', '//example.org/x', '/api/projects', 'example.org', 'https://', 'https://user:word@example.org/', 'https://example.org@other.example/', '', null, undefined, 'https://example.org/' + 'a'.repeat(3000)]) {
      expect(webLink(a)).toBeNull();
    }
  });
});
