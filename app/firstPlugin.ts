import type { Plugin } from 'vite';

/**
 * The program of a start in one file. Not one for every part that is shared with something that comes later, as the bundler would have it: a browser reads a file on one
 * thread, and paints on the same few; with four large ones at once the frame kept from the last start came 40 ms later.
 */
export const START_FILES = {
  groups: [
    // (what every import() goes through and the bundler's own few lines. In the program, src/start.ts would bring all of it in before it has said when)
    { name: 'ask', test: /vite[\\/]preload-helper|rolldown[\\/]runtime/, priority: 2 },
    { name: 'program', test: /\/src\/main\.tsx$/, priority: 1 },
  ],
};

/**
 * It is asked for with import() (src/start.ts), so the browser would hear of it only when that runs. Here the page names it from the beginning: it is read at once, and run
 * when it is asked for. Its styles are on the page from the beginning too: the frame kept from the last start (public/frame.js) is shown in them before any of it runs.
 */
export function startAhead(parts: readonly RegExp[] = [/\/src\/main\.tsx$/]): Plugin {
  return {
    name: 'gluesday-start-ahead',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle, filename }) {
        if (!bundle || !/[\\/]index\.html$/.test(filename)) return html;
        const chunks = Object.values(bundle).filter((c) => c.type === 'chunk'), by = new Map(chunks.map((c) => [c.fileName, c]));
        const js = new Set<string>(), css = new Set<string>();
        /** (the styles of what a file imports come before its own, as they would without this) */
        const walk = (f: string): void => {
          const c = by.get(f);
          if (!c || js.has(f)) return;
          js.add(f);
          c.imports.forEach(walk);
          for (const s of c.viteMetadata?.importedCss ?? []) css.add(s);
        };
        for (const part of parts) {
          const c = chunks.find((x) => Object.keys(x.modules).some((m) => part.test(m.replaceAll('\\', '/'))));
          if (!c || js.has(c.fileName)) throw new Error(`${part.source} is not in a file of its own: the first page would wait for the whole program`);
          walk(c.fileName);
        }
        const fresh = (f: string): boolean => !html.includes(`/${f}"`);
        return [
          ...[...css].filter(fresh).map((f) => ({ tag: 'link', attrs: { rel: 'stylesheet', crossorigin: true, href: `/${f}` }, injectTo: 'head' as const })),
          ...[...js].filter(fresh).map((f) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: `/${f}` }, injectTo: 'head' as const })),
        ];
      },
    },
  };
}
