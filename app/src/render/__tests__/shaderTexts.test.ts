/** The comments of the drawing programs' texts, taken out when the program is built (glslPlugin.ts). */
import { describe, expect, it } from 'vitest';
import { withoutComments } from '../../../glslPlugin';

const files = Object.entries(import.meta.glob(['/src/**/*.ts', '!/src/**/__tests__/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>).filter(([, t]) => /glsl\s*\*\/\s*`/.test(t));
/** Every glsl template of a file, by a way of its own: the text between the ticks, what is put in left as it is. */
const bare = (t: string): string => t.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ');

describe('the texts of the drawing programs', () => {
  it('keep every line, and all but the comments', () => {
    const t = ['const A = /* glsl */ `', 'float a; // what a is', '/* two', ' lines */ float b = 1.0 / 2.0;', '  // alone', '  #define X ${`y${"}"}`} // kept ${1 + 1} and this', 'float c; ${B} // gone', '// @probe', '}`; // code of ours'];
    expect(withoutComments(t.join('\n')).split('\n')).toEqual(['const A = /* glsl */ `', 'float a;', '', ' float b = 1.0 / 2.0;', '', t[5], 'float c; ${B}', '// @probe', '}`; // code of ours']);
  });
  it('in all of our files: as many lines, nothing but comments gone, and most of those', () => {
    expect(files.length).toBeGreaterThan(40);
    let before = 0, after = 0;
    for (const [f, t] of files) {
      const w = withoutComments(t);
      expect([f, w.split('\n').length]).toEqual([f, t.split('\n').length]);
      expect(bare(w) === bare(t) ? 'same' : f).toBe('same');
      expect(withoutComments(w)).toBe(w);
      (before += t.length), (after += w.length);
    }
    expect(before - after).toBeGreaterThan(130_000);
  });
});
