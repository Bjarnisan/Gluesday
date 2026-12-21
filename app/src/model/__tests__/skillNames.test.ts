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

  it('SKL-36: no level name is typed into code outside model/skill.ts (comments and tests aside): it comes from the table', async () => {
    const names = /Daycare|Kindergarten|Weekend crafter|Master paper artist|God-like/;
    // a style's own title, not a level name
    const ALLOWED = [/'Kindergarten Art Time'/];
    // KNOWN DEBT: glitter/text.ts (glitter module, off limits to this job) types 'At Daycare ...' into two UI strings;
    // reword to take the name from SKILL_END_NAMES[0] and delete this entry.
    const DEBT = ['glitter/text.ts'];
    const hits: string[] = [];
    let files = 0;
    for (const [path, text] of await walkSrc('')) {
      if (DEBT.includes(path)) continue;
      if (path === 'model/skill.ts' || path.endsWith('.css') || path.includes('/__tests__/') || /\.test\.tsx?$/.test(path)) continue;
      files++;
      let inBlock = false;
      text.split('\n').forEach((line, i) => {
        let l = line;
        if (inBlock) {
          if (!l.includes('*/')) return;
          l = l.slice(l.indexOf('*/') + 2);
          inBlock = false;
        }
        l = l.replace(/\/\*.*?\*\//g, '');
        if (l.includes('/*')) {
          inBlock = true;
          l = l.slice(0, l.indexOf('/*'));
        }
        l = l.replace(/(^|\s)\/\/.*$/, '');
        if (names.test(l) && !ALLOWED.some((a) => a.test(l))) hits.push(`${path}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(files).toBeGreaterThan(100);
    expect(hits).toEqual([]);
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