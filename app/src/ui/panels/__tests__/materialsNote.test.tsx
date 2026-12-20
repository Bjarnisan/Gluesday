import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MaterialsNote } from '../MaterialsNote';

describe('MaterialsNote', () => {
  it('says plainly what the level gives you, and differs between Daycare and God-like', () => {
    const lo = renderToStaticMarkup(<MaterialsNote skill={0} />);
    const hi = renderToStaticMarkup(<MaterialsNote skill={1} />);
    expect(lo).toContain('Materials:');
    expect(lo).toContain('Blunt safety scissors');
    expect(hi).toContain('Perfect blades');
    expect(lo).not.toBe(hi);
    expect(lo).toContain('still pick any paper');
  });
});
