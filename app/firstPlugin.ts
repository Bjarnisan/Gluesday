import type { Plugin } from 'vite';

/**
 * The page is told at once which files the program (src/program.tsx) is made of. main.tsx asks for it with import(), and without this the
 * browser would hear of those files only when main.tsx runs. They are read beside each other, and run when they are asked for. Their names wait in a
 * <template> that public/frame.js empties when it is done: read from the very beginning, they kept the first page back by 45 ms.
 * Its styles are on the page from the beginning: the frame kept from the last start (public/frame.js) is shown in them before any of it runs.
 */
export function programAhead(entry = /\/src\/program\.tsx$/): Plugin {
  return {
    name: 'gluesday-program-ahead',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle, filename }) {
        if (!bundle || !/[\\/]index\.html$/.test(filename)) return html;
        const chunks = Object.values(bundle).filter((c) => c.type === 'chunk'), by = new Map(chunks.map((c) => [c.fileName, c]));
        const program = chunks.find((c) => c.facadeModuleId && entry.test(c.facadeModuleId.replaceAll('\\', '/')));
        if (!program) throw new Error('the program (src/program.tsx) is not a file of its own any more: the first page would wait for all of it');
        const js = new Set<string>(), css = new Set<string>();
        /** (the styles of what a file imports come before its own, as they would without this) */
        const walk = (f: string): void => {
          const c = by.get(f);
          if (!c || js.has(f)) return;
          js.add(f);
          c.imports.forEach(walk);
          for (const s of c.viteMetadata?.importedCss ?? []) css.add(s);
        };
        walk(program.fileName);
        const fresh = (f: string): boolean => !html.includes(`/${f}"`);
        return [
          // (the styles first: six files are fetched at a time, and the frame of the last start waits for these)
          ...[...css].filter(fresh).map((f) => ({ tag: 'link', attrs: { rel: 'stylesheet', crossorigin: true, href: `/${f}` }, injectTo: 'head' as const })),
          { tag: 'template', attrs: { id: 'program' }, children: [...js].filter(fresh).map((f) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: `/${f}` } })), injectTo: 'body-prepend' as const },
        ];
      },
    },
  };
}
