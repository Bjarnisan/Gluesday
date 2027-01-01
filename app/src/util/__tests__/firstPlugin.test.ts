/** index.html names every file of the program, so that they are read side by side and at once (firstPlugin.ts). */
import { describe, expect, it } from 'vitest';
import { programAhead } from '../../../firstPlugin';

const chunk = (fileName: string, imports: string[] = [], css: string[] = [], facadeModuleId: string | null = null) => ({ type: 'chunk', fileName, imports, facadeModuleId, viteMetadata: { importedCss: new Set(css) } });
type Tag = { tag: string; attrs: Record<string, unknown>; children?: Tag[] };
const run = (html: string, chunks: object[], filename = '/x/index.html') => {
  const t = programAhead().transformIndexHtml as { handler: (html: string, ctx: object) => string | Tag[] };
  return t.handler(html, { filename, bundle: Object.fromEntries(chunks.map((c) => [(c as { fileName: string }).fileName, c])) });
};

describe('the files of the program in index.html', () => {
  const all = [chunk('assets/main.js'), chunk('assets/program.js', ['assets/a.js', 'assets/main.js'], ['assets/p.css'], 'C:\\x\\src\\program.tsx'), chunk('assets/a.js', ['assets/b.js'], ['assets/a.css']), chunk('assets/b.js', ['assets/a.js']), chunk('assets/late.js')];
  it('are all there, those of their files too, and none twice; the styles as style sheets, those of an imported file before its own', () => {
    const tags = run('<script src="/assets/main.js"></script>', all) as Tag[];
    expect(tags.at(-1)).toMatchObject({ tag: 'template', attrs: { id: 'program' } }); // (until frame.js is done)
    const links = tags.flatMap((t) => t.children ?? [t]);
    expect(links.map((t) => `${String(t.attrs.rel)} ${String(t.attrs.href)}`)).toEqual(['stylesheet /assets/a.css', 'stylesheet /assets/p.css', 'modulepreload /assets/program.js', 'modulepreload /assets/a.js', 'modulepreload /assets/b.js']);
    expect(links.every((t) => t.attrs.crossorigin === true)).toBe(true); // (as the browser asks for them later: otherwise they are read twice)
  });
  it('a build in which the program is no file of its own is not made', () => {
    expect(() => run('', [chunk('assets/main.js')])).toThrow(/program\.tsx/);
  });
  it('other pages are left alone', () => {
    expect(run('<p>', all, '/x/harness.html')).toBe('<p>');
  });
});
