/** index.html names the two files of a start, so that they are read side by side and at once (firstPlugin.ts). */
import { describe, expect, it } from 'vitest';
import { startAhead } from '../../../firstPlugin';

const chunk = (fileName: string, modules: string[] = [], imports: string[] = [], css: string[] = []) => ({ type: 'chunk', fileName, imports, modules: Object.fromEntries(modules.map((m) => [m, {}])), viteMetadata: { importedCss: new Set(css) } });
type Tag = { attrs: Record<string, unknown> };
const run = (html: string, chunks: object[], filename = '/x/index.html') => {
  const t = startAhead().transformIndexHtml as { handler: (html: string, ctx: object) => string | Tag[] };
  return t.handler(html, { filename, bundle: Object.fromEntries(chunks.map((c) => [(c as { fileName: string }).fileName, c])) });
};

describe('the files of a start in index.html', () => {
  const first = chunk('assets/first.js', ['/x/src/main.tsx'], ['assets/run.js'], ['assets/f.css']), program = chunk('assets/program.js', ['C:\\x\\src\\program.tsx'], ['assets/first.js', 'assets/run.js'], ['assets/p.css']);
  const all = [chunk('assets/main.js', ['/x/src/start.ts']), first, program, chunk('assets/run.js'), chunk('assets/late.js')];
  it('are there, and what they import, none twice; the styles as style sheets, those of the first page before the others', () => {
    const tags = run('<script src="/assets/main.js"></script><link href="/assets/run.js">', all) as Tag[];
    expect(tags.map((t) => `${String(t.attrs.rel)} ${String(t.attrs.href)}`)).toEqual(['stylesheet /assets/f.css', 'stylesheet /assets/p.css', 'modulepreload /assets/first.js', 'modulepreload /assets/program.js']);
    expect(tags.every((t) => t.attrs.crossorigin === true)).toBe(true); // (as the browser asks for them later: otherwise they are read twice)
  });
  it('a build in which the two are one file, or one is missing, is not made', () => {
    expect(() => run('', [chunk('assets/main.js')])).toThrow(/main\\.tsx/);
    expect(() => run('', [first])).toThrow(/program\\.tsx/);
    expect(() => run('', [chunk('assets/one.js', ['/x/src/main.tsx', '/x/src/program.tsx'])])).toThrow(/whole program/);
  });
  it('other pages are left alone', () => {
    expect(run('<p>', all, '/x/harness.html')).toBe('<p>');
  });
});
