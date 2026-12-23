/** The line under a mood-board picture: who made it, and where it is from. */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Credit } from '../ReferenceLibrary';

const html = (sourcePage: string): string => renderToStaticMarkup(<Credit img={{ author: 'A. Maker', license: 'CC0', sourcePage }} />);

describe('the credit under a picture', () => {
  it('writes the address out and opens it apart from the program', () => {
    const h = html('https://commons.example.org/wiki/File:Card.jpg');
    expect(h).toContain('href="https://commons.example.org/wiki/File:Card.jpg"');
    expect(h).toContain('>commons.example.org/wiki/File:Card.jpg</a>');
    expect(h).toContain('rel="noopener noreferrer"');
    expect(h).toContain('target="_blank"');
  });

  it('shows no link for an address that is not a web address', () => {
    for (const a of ['javascript:alert(1)', 'data:text/html,x', 'file:///C:/x', '/api/projects', '']) {
      const h = html(a);
      expect(h).not.toContain('<a');
      expect(h).not.toContain('href');
      expect(h).toContain('A. Maker');
    }
  });
});
