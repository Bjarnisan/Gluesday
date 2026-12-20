/**
 * SKL-35 / SKL-36 / SKL-37: the five skill level names live in one module (model/skill.ts), the UI reads them from it,
 * and the old pre-rename word never comes back.
 */
import { describe, expect, it } from 'vitest';
import { SKILL_END_NAMES, SKILL_LADDER } from '../skill';
import { walkSrc } from '../../ui/level/__tests__/nodeFs';

describe('skillNames', () => {
  it('SKL-37: exactly five levels, named Daycare / Kindergarten / Weekend crafter / Master paper artist / God-like', () => {
    expect(SKILL_LADDER.map((s) => s.name)).toEqual(['Daycare', 'Kindergarten', 'Weekend crafter', 'Master paper artist', 'God-like']);
    expect(SKILL_END_NAMES).toEqual(['Daycare', 'God-like']);
  });

  it('SKL-36: the slider ends and hints in the UI come from the table, not from typed-in names', async () => {
    for (const f of ['ui/kit/KitGallery.tsx', 'ui/kit/galleryMain.tsx']) {
      const text = (await walkSrc('ui/kit')).find(([p]) => p === f)?.[1] ?? '';
      expect(text, f).toContain('SKILL_END_NAMES');
      expect(text, f).not.toMatch(/ends=\{\['/);
    }
  });

  it('SKL-35: the pre-rename word appears nowhere in app/src (code, comments, test names) except in this file', async () => {
    const word = ['tod', 'dler'].join('');
    const hits: string[] = [];
    for (const [path, text] of await walkSrc('')) {
      if (path.endsWith('skillNames.test.ts')) continue;
      if (text.toLowerCase().includes(word)) hits.push(path);
    }
    expect(hits).toEqual([]);
  });
});